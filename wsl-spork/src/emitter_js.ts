import { resolve as resolvePath } from 'path';
// emitter_js.ts — único emitter de Spork: AST → JavaScript para Bun (target 'bun') o para el navegador (target 'web').
// Trabaja directamente sobre el AST (JS es dinámico: no necesita tipos).
// Solo APIs de Bun. Incluye el puente python{} (uv) al principio del fichero.
import type { Node, ParamDef } from './node';
import { JS_MAPPING } from './prelude_js';
import { WEB_MAPPING, WEB_UNSUPPORTED } from './prelude_web';

// ═══ Puente python{} ejecutado con uv ═══════════════════════════════════════════════
// Entrada: JSON por variable de entorno. Salida: JSON en fichero temporal que lee el padre.
export function dedentPython(code: string): string {
  const lines = code.split('\n');
  const ne = lines.filter(l => l.trim());
  if (!ne.length) return '';
  const min = Math.min(...ne.map(l => l.match(/^\s*/)![0].length));
  return lines.map(l => l.slice(min)).join('\n').trim();
}

/** Palabras del bloque que coinciden con variables globales del programa → se pasan como entrada. */
export function detectUsedVars(code: string, globals: Set<string>): string[] {
  const words = new Set(code.match(/\b[a-zA-Z_]\w*\b/g) ?? []);
  return [...globals].filter(v => words.has(v));
}

/** Variables que el bloque asigna a nivel superior (no empiezan por _) → se devuelven al padre. */
export function detectPyAssignedVars(code: string): string[] {
  const out = new Set<string>();
  for (const m of code.matchAll(/^([a-zA-Z_]\w*)\s*=/gm)) if (!m[1].startsWith('_')) out.add(m[1]);
  return [...out];
}

const PRELUDE = `import json as __json, sys as __sys, io as __io, os as __os
__sys.stdout = __io.TextIOWrapper(__sys.stdout.buffer, encoding='utf-8')
__sys.stderr = __io.TextIOWrapper(__sys.stderr.buffer, encoding='utf-8')
__in = __json.loads(__os.environ.get('SPORK_IN') or '{}')
def __default(o):
    return o.tolist() if hasattr(o, 'tolist') else str(o)
`;

export function buildPythonWrapper(userCode: string, inputVars: string[], outputVars?: string[]): string {
  const code = dedentPython(userCode);
  const reads = inputVars.map(v => `${v} = __in.get(${JSON.stringify(v)})`).join('\n');
  const def = code.match(/^def\s+(\w+)\s*\(([^)]*)\)/m);
  let body: string, out: string;
  if (def) {
    const params = def[2].split(',').map(p => p.trim().split(':')[0].trim().split('=')[0].trim()).filter(Boolean);
    body = `${code}\n\n__result__ = ${def[1]}(${params.map(p => `__in.get(${JSON.stringify(p)})`).join(', ')})`;
    out = `{"__result__": __result__}`;
  } else {
    body = code;
    const exp = outputVars?.length ? outputVars : [...new Set([...inputVars, ...detectPyAssignedVars(code)])];
    out = exp.length
      ? `{k: v for k, v in [${exp.map(v => `(${JSON.stringify(v)}, globals().get(${JSON.stringify(v)}))`).join(', ')}]}`
      : `{k: v for k, v in globals().items() if not k.startswith('_') and isinstance(v, (str, int, float, bool, list, dict, type(None)))}`;
  }
  return [PRELUDE, reads, '', body, '',
    `open(__os.environ['SPORK_OUT'], 'w', encoding='utf-8').write(__json.dumps(${out}, default=__default))`,
  ].filter(s => s !== undefined).join('\n');
}

// ── Compilación: validar sintaxis con python/uv si hay (sin ficheros: código por stdin) ──

function pythonCmd(): string[] {
  const ok = (c: string[]) => { try { return Bun.spawnSync([...c, '--version'], { stdout: 'pipe', stderr: 'pipe' }).exitCode === 0; } catch { return false; } };
  const uvLocal = process.platform === 'win32' ? (Bun.env.APPDATA ?? '') + '\\spork\\uv.exe' : (Bun.env.HOME ?? '') + '/.spork/uv';
  for (const c of [[uvLocal], ['uv'], ['python3'], ['python'], ['py']]) if (ok(c)) return c[0].includes('uv') ? [...c, 'run', '--no-project', 'python'] : c;
  return [];
}

export function checkPythonSyntax(userCode: string, closingLine = 0): string | null {
  const cmd = pythonCmd();
  if (!cmd.length) return null;
  const chk = `import ast,sys\ntry:\n    ast.parse(sys.stdin.read())\nexcept SyntaxError as e:\n    sys.stderr.write('SyntaxError: '+e.msg+' (linea '+str(e.lineno)+')')\n    sys.exit(1)\n`;
  // El bloque python { } suele ir sangrado dentro del .spk: se quita la sangría común (sin perder líneas, para que el número de línea siga siendo válido)
  const ne = userCode.split('\n').filter(l => l.trim());
  const min = ne.length ? Math.min(...ne.map(l => l.match(/^\s*/)![0].length)) : 0;
  const code = min > 0 ? userCode.split('\n').map(l => l.slice(Math.min(min, l.match(/^\s*/)![0].length))).join('\n') : userCode;
  const r = Bun.spawnSync([...cmd, '-c', chk], { stdin: new TextEncoder().encode(code), stdout: 'pipe', stderr: 'pipe' });
  if (r.exitCode === 0) return null;
  const raw = new TextDecoder().decode(r.stderr).trim();
  const m = raw.match(/\(linea (\d+)\)/);
  if (m && closingLine > 0) return raw.replace(/\(linea \d+\)/, `(linea ${closingLine - userCode.split('\n').length + +m[1]})`);
  return raw || 'SyntaxError en el bloque python';
}

// ── Detección de paquetes (uv --with) ──
const PY_MODULE_TO_PKG: Record<string, string> = {
  PIL:        'Pillow',
  cv2:        'opencv-python',
  sklearn:    'scikit-learn',
  skimage:    'scikit-image',
  bs4:        'beautifulsoup4',
  yaml:       'PyYAML',
  dotenv:     'python-dotenv',
  dateutil:   'python-dateutil',
  pydantic:   'pydantic',
  aiohttp:    'aiohttp',
  httpx:      'httpx',
  flask:      'Flask',
  fastapi:    'fastapi',
  uvicorn:    'uvicorn',
  tzdata:     'tzdata',
};

// Módulos de la stdlib de Python — no se pasan a uv --with
const PY_STDLIB = new Set([
  'json','sys','os','io','glob','re','math','time','datetime','collections',
  'itertools','functools','pathlib','shutil','subprocess','threading','queue',
  'socket','http','urllib','email','html','xml','csv','sqlite3','hashlib',
  'hmac','base64','struct','copy','pprint','typing','abc','enum','dataclasses',
  'contextlib','warnings','logging','traceback','inspect','ast','dis','gc',
  'weakref','array','heapq','bisect','random','statistics','decimal','fractions',
  'cmath','string','textwrap','unicodedata','codecs','locale','gettext',
  'argparse','optparse','configparser','tomllib','zipfile','tarfile','gzip',
  'bz2','lzma','zlib','pickle','shelve','dbm','tempfile','fnmatch','linecache',
  'tokenize','keyword','token','platform','signal','ctypes','multiprocessing',
  'concurrent','asyncio','selectors','ssl','imaplib','smtplib','ftplib',
  'xmlrpc','uuid','secrets','unittest','doctest','pdb','profile','timeit',
  'trace','sys','builtins','importlib','pkgutil','types','operator','numbers',
  '__future__','__main__',
  '__json','__sys','__io','__os','__glob',
]);




// Dependencias que un paquete necesita según la versión de Python (uv elige la última: hoy 3.13).
// pydub usa `audioop`, que Python 3.13 eliminó → `audioop-lts` (solo se instala en 3.13+).
const PY_EXTRA_DEPS: Record<string, string> = { pydub: "audioop-lts; python_version >= '3.13'" };
const withExtras = (pkgs: string[]): string[] => {
  const out = [...pkgs];
  for (const [pkg, extra] of Object.entries(PY_EXTRA_DEPS)) if (pkgs.some(p => p.toLowerCase().split(/[<>=!~\[ ;]/)[0] === pkg)) out.push(extra);
  return out;
};

export function detectPythonPackages(userCode: string): string[] {
  const uvAnnotation = userCode.match(/^\s*#\s*uv\s*:\s*(.+)$/m);
  if (uvAnnotation) {
    return withExtras(uvAnnotation[1].split(',').map(p => p.trim()).filter(Boolean));
  }

  const pkgs = new Set<string>();
  // Los import pueden ir sangrados (dentro de def, try, if…) y ser listas: `import os, requests`
  const importRe = /^[ \t]*(?:from[ \t]+([a-zA-Z_]\w*)|import[ \t]+([a-zA-Z_][\w .,]*))/gm;
  let m: RegExpExecArray | null;
  while ((m = importRe.exec(userCode)) !== null) {
    const mods = m[1] ? [m[1]] : m[2].split(',').map(x => x.trim().split(/[ .]/)[0]).filter(Boolean);
    for (const mod of mods) {
      if (PY_STDLIB.has(mod)) continue;
      if (mod.startsWith('__')) continue;
      pkgs.add(PY_MODULE_TO_PKG[mod] ?? mod);
    }
  }
  return withExtras([...pkgs]);
}

/** Código JS (Bun) que ejecuta el bloque en runtime y vuelca las variables resultantes en globalThis. */
/** kotlin { ... } en Bun: se ejecuta como un script Kotlin. Si el bloque no define `fun main`, todo el contenido se envuelve en un main()
 *  (las `fun` quedan locales y las llamadas sueltas son válidas). Se compila con el target #@kt (kotlinc + java) llamando a spork.ts. */
export function emitKotlinBlock(code: string, cwd: string): string {
  const lines = code.trim().split('\n');
  const imports = lines.filter(l => /^\s*import\s+/.test(l));
  const rest = lines.filter(l => !/^\s*import\s+/.test(l)).join('\n');
  const hasMain = /\bfun\s+main\s*\(/.test(rest);
  const kt = [...imports, hasMain ? rest : `fun main() {\n${rest}\n}`].join('\n');
  const spk = `#@kt\nkotlin{\n${kt}\n}\n`;
  const cli = resolvePath(import.meta.dir, 'spork.ts');
  return `await (async () => {
  const __d = (Bun.env.TMPDIR ?? Bun.env.TEMP ?? "/tmp") + "/._spork_kt_" + Date.now() + "_" + Math.random().toString(36).slice(2);
  const __f = __d + "/bloque.spk";
  await Bun.write(__f, ${JSON.stringify(spk)});
  const __p = Bun.spawn([process.execPath, ${JSON.stringify(cli)}, "run", __f], { cwd: __d, stdout: "inherit", stderr: "inherit", env: process.env });
  const __c = await __p.exited;
  try { (await import("fs")).rmSync(__d, { recursive: true, force: true }); } catch {}
  if (__c !== 0) throw new Error("[spork:kotlin] falló (exit " + __c + ")");
})();`;
}

export function emitPythonBlock(userCode: string, globals: Set<string>, closingLine = 0, outputVars?: string[], capture = false): string {
  const err = checkPythonSyntax(userCode, closingLine);
  if (err) throw new Error(err);
  const used = detectUsedVars(userCode, globals);
  const wrapper = buildPythonWrapper(userCode, used, outputVars);
  const pkgs = detectPythonPackages(userCode);
  const withArgs = pkgs.length ? `,"--with",${JSON.stringify(pkgs.join(','))}` : '';
  const inObj = used.map(v => `${JSON.stringify(v)}: typeof ${v} !== 'undefined' ? ${v} : null`).join(', ');
  const sync = used.map(v => `if (globalThis[${JSON.stringify(v)}] !== undefined) ${v} = globalThis[${JSON.stringify(v)}];`).join('\n');
  return `await (async () => {
  const __ok = c => { try { return Bun.spawnSync([...c, "--version"], { stdout: "pipe", stderr: "pipe" }).exitCode === 0; } catch { return false; } };
  const __uvLocal = process.platform === "win32" ? (Bun.env.APPDATA ?? "") + "\\\\spork\\\\uv.exe" : (Bun.env.HOME ?? "") + "/.spork/uv";
  const __uv = [["run","--no-project"${withArgs}]][0];
  const __cmd = __ok([__uvLocal]) ? [__uvLocal, ...__uv] : __ok(["uv"]) ? ["uv", ...__uv]
              : __ok(["python3"]) ? ["python3"] : __ok(["python"]) ? ["python"] : ["py"];
  const __tmp = (Bun.env.TMPDIR ?? Bun.env.TEMP ?? "/tmp") + "/._spork_py_" + Date.now() + "_" + Math.random().toString(36).slice(2);
  await Bun.write(__tmp + ".py", ${JSON.stringify(wrapper)});
  const __p = Bun.spawn([...__cmd, __tmp + ".py"], {
    stdout: ${capture ? '"pipe"' : '"inherit"'}, stderr: "pipe",
    env: { ...process.env, SPORK_IN: JSON.stringify({ ${inObj} }), SPORK_OUT: __tmp + ".out.json" },
  });
  ${capture ? 'const [__so, __err] = await Promise.all([new Response(__p.stdout).text(), new Response(__p.stderr).text()]); globalThis.__pyOut = __so;' : 'const __err = await new Response(__p.stderr).text();'}
  const __code = await __p.exited;
  await Bun.file(__tmp + ".py").delete().catch(() => {});
  if (__code !== 0) throw new Error("[spork:python] " + (__err.trim() || "falló (exit " + __code + ")"));
  const __of = Bun.file(__tmp + ".out.json");
  if (await __of.exists()) {
    const __vars = JSON.parse(await __of.text() || "{}");
    for (const [k, v] of Object.entries(__vars)) globalThis[k] = v;
    await __of.delete().catch(() => {});
  }
})();${sync ? '\n' + sync : ''}`;
}

// ═══ Emitter ═════════════════════════════════════════════════════════════════════════
export interface EmitResult { code: string; errors: string[]; warnings: string[] }

const RESERVED = new Set(['var','let','const','function','class','return','if','else','while','for','of','in','new','this',
  'import','export','default','try','catch','finally','throw','typeof','instanceof','delete','void','yield','async','await',
  'static','extends','switch','case','break','continue','debugger','with','arguments','eval','null','undefined','true','false',
  'NaN','Infinity']);
const san = (n: string) => n === 'undefined' || n === 'NaN' || n === 'Infinity' ? n : n === 'True' ? 'true' : n === 'False' ? 'false' : n === 'None' ? 'null' : n === 'super' ? n : RESERVED.has(n) ? `_spk_${n}` : n;

// Métodos nativos de Array/String/Object: no se redirigen al prelude aunque coincida el nombre.
const GLOBAL_NS = new Set(['Math', 'JSON', 'Object', 'Array', 'Number', 'String', 'Boolean', 'Date', 'Promise', 'Reflect', 'Intl', 'Symbol', 'Atomics', 'BigInt', 'console']);
const NATIVE = new Set(['push','pop','shift','unshift','slice','splice','map','filter','reduce','reduceRight','forEach','join',
  'concat','indexOf','lastIndexOf','includes','find','findIndex','findLast','findLastIndex','sort','reverse','flat','flatMap',
  'some','every','fill','copyWithin','keys','values','entries','at','charAt','charCodeAt','codePointAt','endsWith','match',
  'matchAll','normalize','padEnd','padStart','repeat','replace','replaceAll','search','startsWith','substring','substr',
  'toLowerCase','toUpperCase','trim','trimStart','trimEnd','starts_with','ends_with','exec','test','toString','valueOf',
  'hasOwnProperty','constructor','run']);
const ALIAS: Record<string, string> = { append: 'push', starts_with: 'startsWith', ends_with: 'endsWith' };
const BINOP: Record<string, string> = { '==': '===', '!=': '!==', and: '&&', or: '||', is: '===', 'is not': '!==', strcat: '+' };
const BIG_FNS = new Set(['bigint', 'big', 'int64', 'long']);
const PRINT_FNS = new Set(['print', 'printn', 'p', 'puts']);

const ind = (s: string, n = 1) => s.split('\n').map(l => l ? '  '.repeat(n) + l : l).join('\n');

// Helpers de runtime que solo se emiten si se usan.
const HELPERS: Record<string, string> = {
  __range: `const __range = (f, t, inc) => { f = Number(f); t = Number(t); const r = [];
  if (f <= t) for (let i = f; inc ? i <= t : i < t; i++) r.push(i); else for (let i = f; inc ? i >= t : i > t; i--) r.push(i); return r; };`,
  __slice: `const __slice = (a, f, t, s) => { s ??= 1; const n = a.length;
  let i = f ?? (s < 0 ? n - 1 : 0); const e = t ?? (s < 0 ? -1 : n); const r = [];
  if (s > 0) for (; i < e; i += s) r.push(a[i]); else for (; i > e; i += s) r.push(a[i]); return r; };`,
  __out: `const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));`,
  __memo: `const __memo = f => { const c = new Map(); return (...a) => { const k = JSON.stringify(a, (_, v) => typeof v === 'bigint' ? String(v) : v); if (c.has(k)) return c.get(k); const r = f(...a); c.set(k, r); return r; }; };`,
};

interface Scope { locals: Set<string>; fn: boolean }

class Emitter {
  errors: string[] = [];
  warnings: string[] = [];
  helpers = new Set<string>();
  imports: string[] = [];
  awaits = 0;                     // nº de await emitidos en la función/lambda actual
  userFns = new Set<string>();    // funciones y structs del usuario
  asyncFns = new Set<string>();
  globals = new Set<string>();    // variables de nivel superior
  scope: Scope = { locals: new Set(), fn: false };
  tmp = 0;
  cwd: string;

  /** Prelude en uso: JS_MAPPING (Bun) o WEB_MAPPING (navegador). */
  map: Record<string, (args: string[]) => string> = JS_MAPPING;
  web = false;
  /** target web: variables de nivel superior (se declaran con `var` fuera de la IIFE async que envuelve el programa). */
  topVars = new Set<string>();

  constructor(cwd = '.') { this.cwd = cwd; }

  private warnWeb(name: string) {
    if (this.web && WEB_UNSUPPORTED.has(name)) this.warnings.push(`${name}(): no existe en el navegador (import "web")`);
  }

  // ── análisis previo ────────────────────────────────────────────────────
  isAsyncPrelude(name: string, nargs: number): boolean {
    const m = this.map[name];
    if (!m) return false;
    try { return m(Array.from({ length: Math.max(nargs, 2) }, () => '_')).includes('await'); } catch { return false; }
  }

  /** ¿Contiene el cuerpo un await propio (sin entrar en lambdas ni funciones anidadas)? */
  hasAwait(nodes: any[]): boolean {
    const walk = (n: any): boolean => {
      if (!n || typeof n !== 'object') return false;
      if (Array.isArray(n)) return n.some(walk);
      if (n.type === 'Lambda' || n.type === 'Block' || n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') return false;
      if (n.type === 'Await') return true;
      if (n.type === 'Call' && !n.callee) {
        if (n.isMethod && n.object) { /* método: puede ser prelude */ }
        if (this.asyncFns.has(n.name) && !n.isMethod) return true;
        if (!this.userFns.has(n.name) && this.isAsyncPrelude(n.name, (n.args ?? []).length)) return true;
      }
      if (n.type === 'Pipe') {
        const r = n.right; const nm = r?.type === 'Identifier' ? r.name : r?.type === 'Call' ? r.name : null;
        if (nm && (this.asyncFns.has(nm) || (!this.userFns.has(nm) && this.isAsyncPrelude(nm, 1)))) return true;
      }
      return Object.entries(n).some(([k, v]) => k !== 'type' && k !== 'line' && walk(v));
    };
    return walk(nodes);
  }

  prescan(body: Node[]) {
    const fns: any[] = [];
    const visit = (nodes: any[]) => { for (const n of nodes) {
      if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') { this.userFns.add(n.name); fns.push(n); if (n.type === 'AsyncFunctionDef') this.asyncFns.add(n.name); }
      else if (n.type === 'StructDef') this.userFns.add(n.name);
      else if (n.type === 'TargetBlock' && n.target === 'bun') visit(n.body ?? []);
    } };
    visit(body);
    for (let changed = true; changed;) {
      changed = false;
      for (const f of fns) if (!this.asyncFns.has(f.name) && this.hasAwait(f.body)) { this.asyncFns.add(f.name); changed = true; }
    }
    for (const n of this.assignedNames(body)) this.globals.add(n);
  }

  /** Nombres asignados en este nivel (no entra en funciones/lambdas). */
  assignedNames(nodes: any[], out = new Set<string>(), loops?: Set<string>): Set<string> {
    for (const n of nodes ?? []) {
      switch (n.type) {
        case 'Assign': case 'TypedAssign': case 'LocalVar': out.add(n.name); break;
        case 'DestructureAssign': (n.names as string[]).forEach(x => out.add(x)); break;
        case 'ForLoop': if (typeof n.var === 'string') (n.var.startsWith('[') ? n.var.slice(1, -1).split(',').map((s: string) => s.trim()) : [n.var]).forEach((x: string) => { out.add(x); loops?.add(x); }); this.assignedNames(n.body, out, loops); break;
        case 'IfStatement': this.assignedNames(n.consequent, out, loops); this.assignedNames(n.alternate ?? [], out, loops); break;
        case 'WhileLoop': case 'InfiniteLoop': this.assignedNames(n.body, out, loops); break;
        case 'BeginRescue': this.assignedNames(n.body, out, loops); this.assignedNames(n.rescue ?? [], out, loops); this.assignedNames(n.ensure ?? [], out, loops); break;
        case 'CaseStatement': for (const w of n.whens) this.assignedNames(w.body, out, loops); this.assignedNames(n.otherwise ?? [], out, loops); break;
        case 'TargetBlock': if (n.target === 'bun') this.assignedNames(n.body, out, loops); break;
      }
    }
    return out;
  }

  // ── expresiones ─────────────────────────────────────────────────────────
  lit(v: unknown): string {
    const s = String(v);
    if (s === 'true' || s === 'false') return s;
    if (s === '$null' || s === 'nil' || s === 'null' || s === 'None') return 'null';
    if (/^-?\d+n$/.test(s) || /^-?\d+(\.\d+)?$/.test(s)) return s;
    if (s.startsWith("'") && s.endsWith("'")) return JSON.stringify(s.slice(1, -1).replace(/\\'/g, "'"));
    if (s.startsWith('"') && s.endsWith('"') && s.includes('\n')) return '`' + s.slice(1, -1).replace(/`/g, '\\`').replace(/\$\{/g, '\\${') + '`';
    return s;
  }

  expr(n: any): string {
    if (!n) return '""';
    switch (n.type) {
      case 'Literal': return this.lit(n.value);
      case 'Identifier': return this.ident(n.name);
      case 'InterpolatedString': {
        const parts = n.spans.map((s: any) => s.kind === 'text'
          ? s.raw.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${').replace(/\\\\(["nt])/g, '\\$1')
          : '${' + this.expr(s.node) + '}').join('');
        return '`' + parts + '`';
      }
      case 'ArrayLiteral': case 'TupleLiteral': return `[${(n.elements ?? []).map((e: any) => this.expr(e)).join(', ')}]`;
      case 'Spread': return `...${this.expr(n.argument)}`;
      case 'KwargsSpread': return this.expr(n.argument);
      case 'HashLiteral': return `{ ${(n.pairs ?? []).map(([k, v]: [any, any]) => {
        const key = this.expr(k);
        const un = (key.startsWith('"') || key.startsWith("'")) ? key.slice(1, -1) : null;
        const ck = un !== null ? (/^[A-Za-z_$][\w$]*$/.test(un) ? un : key) : `[${key}]`;
        return `${ck}: ${this.expr(v)}`;
      }).join(', ')} }`;
      case 'ListComp': {
        const v = n.extraVars?.length ? `[${[n.var, ...n.extraVars].join(', ')}]` : n.var;
        const it = this.expr(n.iterable);
        return `${it}${n.cond ? `.filter((${v}) => ${this.expr(n.cond)})` : ''}.map((${v}) => ${this.expr(n.expr)})`;
      }
      case 'DictComp': {
        const it = this.expr(n.iterable);
        return `Object.fromEntries(${it}${n.cond ? `.filter((${n.var}) => ${this.expr(n.cond)})` : ''}.map((${n.var}) => [${this.expr(n.key)}, ${this.expr(n.value)}]))`;
      }
      case 'BinaryOp': return this.binary(n);
      case 'UnaryOp': {
        const op = n.op === 'not' ? '!' : n.op;
        const a = this.expr(n.argument);
        return op === '-' && n.argument.type === 'BinaryOp' && n.argument.op === '**' ? `-(${a})` : `(${op}${a})`;
      }
      case 'PostfixOp': return `${this.expr(n.argument)}${n.op}`;
      case 'PrefixIncDec': return `${n.op}${this.expr(n.argument)}`;
      case 'Ternary': return `(${this.expr(n.test)} ? ${this.expr(n.consequent)} : ${this.expr(n.alternate)})`;
      case 'RawExpr': if (/^(nil|None|null|\$null)$/.test(String(n.code ?? '').trim())) return 'null'; this.warnings.push('nodo no soportado como expresión: RawExpr'); return 'undefined';   // `state { x = nil }` llega como RawExpr("nil")
      case 'NewInstance': return `new ${n.className}(${(n.args ?? []).map((a: any) => this.expr(a)).join(', ')})`;   // new Foo(x) / new ns.Foo(x)
      case 'RangeOp': this.helpers.add('__range'); return `__range(${this.expr(n.from)}, ${this.expr(n.to)}, ${n.op === '..'})`;
      case 'IndexAccess': return `${this.expr(n.object)}[${this.expr(n.key)}]`;
      case 'SliceAccess': {
        const o = this.expr(n.object);
        if (n.step) { this.helpers.add('__slice'); return `__slice(${o}, ${n.from ? this.expr(n.from) : 'undefined'}, ${n.to ? this.expr(n.to) : 'undefined'}, ${this.expr(n.step)})`; }
        return `${o}.slice(${n.from ? this.expr(n.from) : '0'}${n.to ? ', ' + this.expr(n.to) : ''})`;
      }
      case 'PropAccess': return `${this.expr(n.object)}.${n.prop === 'len' ? 'length' : n.prop}`;
      case 'Await': this.awaits++; return `(await ${this.expr(n.argument)})`;
      case 'Lambda': return this.closure(n.params.filter((p: ParamDef) => p.name !== 'self'), n.body);
      case 'Block': return this.closure(n.params.map((name: string) => ({ name })), n.body);
      case 'FunctionExpr': return this.closure(n.params ?? [], n.body ?? []);
      case 'Pipe': return this.pipe(n);
      case 'Call': return this.call(n);
      case 'Return': return n.value ? `return ${this.expr(n.value)}` : 'return';
      case 'Break': return 'break';
      case 'Continue': return 'continue';
      case 'Yield': return n.value ? `yield ${this.expr(n.value)}` : 'yield';
      case 'IfStatement': case 'BeginRescue': case 'CaseStatement': {
        const body = this.injectReturn([n]);
        return `(() => {\n${ind(this.stmts(body))}\n})()`;
      }
      case 'RawJs': return (n.code ?? '').trim();
      case 'RawBun': return this.rawBun(n);
      default: this.warnings.push(`nodo no soportado como expresión: ${n.type}`); return 'undefined';
    }
  }

  ident(name: string): string {
    if (name === 'bun') return 'Bun';
    if (name === 'import') return 'import';
    if (this.map[name] && !this.scope.locals.has(name) && !this.globals.has(name) && !this.userFns.has(name)) {
      const probe = this.map[name]([]);
      if (!probe.includes('undefined')) { if (probe.includes('await')) this.awaits++; return probe; }
      return `((__a0) => ${this.map[name](['__a0'])})`;   // función del prelude usada como valor
    }
    return san(name);
  }

  binary(n: any): string {
    const l = this.expr(n.left), r = this.expr(n.right);
    if (n.op === 'in') return `(Array.isArray(${r}) ? ${r}.includes(${l}) : ${l} in ${r})`;
    if (n.op === 'not in') return `!(Array.isArray(${r}) ? ${r}.includes(${l}) : ${l} in ${r})`;
    if (n.op === '//') return `Math.trunc((${l}) / (${r}))`;
    const op = BINOP[n.op] ?? n.op;
    const isBig = (x: any) => (x.type === 'Literal' && /^-?\d+n$/.test(String(x.value))) || (x.type === 'Call' && BIG_FNS.has(x.name) && !x.isMethod);
    const isInt = (x: any) => x.type === 'Literal' && /^-?\d+$/.test(String(x.value));
    if (isBig(n.left) && isInt(n.right)) return `(${l} ${op} ${n.right.value}n)`;
    if (isBig(n.right) && isInt(n.left)) return `(${n.left.value}n ${op} ${r})`;
    return `(${l} ${op} ${r})`;
  }

  params(ps: ParamDef[]): string {
    return ps.filter(p => p.name !== 'self').map(p => {
      const nm = san(p.name);
      if ((p as any).kwargs) return nm;
      if (p.splat) return `...${nm}`;
      return p.defaultValue ? `${nm} = ${this.expr(p.defaultValue)}` : nm;
    }).join(', ');
  }

  usesImplicit(nodes: any): boolean {
    const w = (n: any): boolean => !!n && typeof n === 'object' &&
      ((n.type === 'Identifier' && (n.name === '_' || n.name === 'it')) || Object.values(n).some((v: any) => Array.isArray(v) ? v.some(w) : w(v)));
    return w(nodes);
  }

  closure(ps: ParamDef[], body: any[]): string {
    const saved = { scope: this.scope, awaits: this.awaits };
    const locals = new Set(this.scope.locals);
    for (const p of ps) locals.add(p.name);
    let params = this.params(ps);
    if (!params && this.usesImplicit(body)) { params = '_'; locals.add('_'); }
    this.scope = { locals, fn: true }; this.awaits = 0;
    const simple = body.length === 1 && !['Assign', 'CompoundAssign', 'IfStatement', 'WhileLoop', 'ForLoop', 'InfiniteLoop', 'FunctionDef', 'BeginRescue', 'DestructureAssign', 'TypedAssign', 'LocalVar', 'CaseStatement', 'Return', 'PropAssign', 'IndexAssign', 'InfiniteLoop'].includes(body[0].type);
    let out: string;
    if (simple) { const e = this.expr(body[0]); out = `${this.awaits ? 'async ' : ''}(${params}) => ${e.startsWith('{') ? `(${e})` : e}`; }
    else out = `${'\0ASYNC'}(${params}) => ${this.fnBody(body, new Set(ps.map(p => p.name)))}`;
    const isAsync = this.awaits > 0;
    this.scope = saved.scope; this.awaits = saved.awaits;
    return out.replace('\0ASYNC', isAsync ? 'async ' : '');
  }

  /** `{ let a, b; ...cuerpo con return implícito }` */
  fnBody(body: any[], params: Set<string>): string {
    const loops = new Set<string>();
    const own = [...this.assignedNames(body, new Set(), loops)].filter(v => !params.has(v) && (!this.globals.has(v) || loops.has(v) || this.isLocalVarDecl(body, v)));
    own.forEach(v => this.scope.locals.add(v));
    const decl = own.length ? `let ${own.map(san).join(', ')};\n` : '';
    return `{\n${ind(decl + this.stmts(this.injectReturn(body)))}\n}`;
  }
  isLocalVarDecl(body: any[], v: string): boolean { return body.some(s => s.type === 'LocalVar' && s.name === v); }

  pipe(n: any): string {
    const l = this.expr(n.left);
    const r = n.right;
    if (r.type === 'Identifier') return this.callByName(r.name, [l]);
    if (r.type === 'Call' && !r.isMethod) return this.callByName(r.name, [l, ...(r.args ?? []).map((a: any) => this.expr(a))]);
    return `(${this.expr(r)})(${l})`;
  }

  callByName(name: string, args: string[]): string {
    if (this.map[name] && !this.userFns.has(name) && !this.scope.locals.has(name) && !this.globals.has(name)) {
      this.warnWeb(name);
      const out = this.map[name](args);
      if (out.includes('await') || this.map[name](args.map(() => '_')).includes('await')) this.awaits++;
      return out;
    }
    const c = `${san(name)}(${args.join(', ')})`;
    if (this.asyncFns.has(name)) { this.awaits++; return `(await ${c})`; }
    return c;
  }

  call(n: any): string {
    if (!n.name && n.callee) return `(${this.expr(n.callee)})(${(n.args ?? []).map((a: any) => this.expr(a)).join(', ')})`;
    const raw: any[] = n.args ?? [];

    if (PRINT_FNS.has(n.name) && !n.isMethod) {
      const ei = raw.findIndex(a => a?.type === 'HashLiteral' && a.pairs?.some(([k]: any) => k.type === 'Literal' && String(k.value).replace(/[^a-z]/g, '') === 'end'));
      if (ei !== -1) {
        const pair = raw[ei].pairs.find(([k]: any) => String(k.value).replace(/[^a-z]/g, '') === 'end');
        const msg = raw.filter((_, i) => i !== ei).map(a => this.expr(a)).join(' + " " + ') || '""';
        return this.web ? `__spkWeb.write(String(${msg}) + ${this.expr(pair[1])})` : `void process.stdout.write(String(${msg}) + ${this.expr(pair[1])})`;
      }
      if (this.web) return `__spkWeb.print(${raw.map(a => this.expr(a)).join(', ')})`;
      this.helpers.add('__out');
      return `__out(${raw.map(a => this.expr(a)).join(', ')})`;
    }

    if ((n.name === 'bigint' || n.name === 'big') && !n.isMethod) {
      const a = raw[0];
      if (a?.type === 'Literal') { const v = String(a.value).replace(/[^0-9\-]/g, ''); if (v) return `${v}n`; }
      return `BigInt(${raw[0] ? this.expr(raw[0]) : 0})`;
    }

    const args = raw.map(a => this.expr(a));

    if (n.isMethod && n.object) {
      const o = n.object;
      // Struct.new(...) → Struct(...)
      if (n.name === 'new' && o.type === 'Identifier') return this.callByName(o.name, args);
      // spk.X(...)
      if (o.type === 'Identifier' && o.name === 'spk' && this.map[`spk.${n.name}`]) { this.warnWeb(`spk.${n.name}`); return this.map[`spk.${n.name}`](args); }
      if (n.name === 'entries' && !args.length) return `Object.entries(${this.expr(o)})`;
      // Espacios de nombres globales de JS (Math.sin(x), JSON.stringify(x), Object.keys(o)…): llamada nativa, no azúcar de prelude
      if (o.type === 'Identifier' && GLOBAL_NS.has(o.name) && !this.scope.locals.has(o.name) && !this.globals.has(o.name) && !this.userFns.has(o.name)) return `${o.name}.${n.name}(${args.join(', ')})`;
      // obj.f(args) → f(obj, args) si f es del prelude o función del usuario cuyo primer parámetro es el objeto
      if (!NATIVE.has(n.name) && this.map[n.name] && !this.userFns.has(n.name)) return this.callByName(n.name, [this.expr(o), ...args]);
      if (this.userFns.has(n.name)) {
        const ufcs = this.callByName(n.name, [this.expr(o), ...args]);
        // Patrón módulo: un hash con una FUNCIÓN como campo del mismo nombre que una función global (`app.state(...)`,
        // `app.add(...)` de vspk.spk, donde App() devuelve { state, add, run, … } y esas funciones también existen sueltas).
        // En ese caso `obj.f(args)` llama al campo; si no, se mantiene el azúcar f(obj, args). Solo para identificadores simples.
        if (o.type === 'Identifier') {
          const ov = this.expr(o), mem = `${ov}.${n.name}(${args.join(', ')})`;
          const memCall = this.asyncFns.has(n.name) ? (this.awaits++, `(await ${mem})`) : mem;
          return `((typeof ${ov} === 'object' && ${ov} !== null && !Array.isArray(${ov}) && typeof ${ov}.${n.name} === 'function') ? ${memCall} : ${ufcs})`;
        }
        return ufcs;
      }
      let m = ALIAS[n.name] ?? n.name;
      if (m === 'replace' && args.length === 2 && /^["'`]/.test(args[0])) m = 'replaceAll';
      return `${this.expr(o)}.${m}(${args.join(', ')})`;
    }

    if (/^[A-Z]/.test(n.name) && !this.userFns.has(n.name)) return `new ${san(n.name)}(${args.join(', ')})`;
    return this.callByName(n.name, args);
  }

  // ── bloques raw ─────────────────────────────────────────────────────────
  rawBun(n: any): string {
    if (this.web) { this.warnings.push(`${n.type === 'RawDeno' ? 'deno' : 'bun'}{}: no se ejecuta en el navegador (usa un bloque bun{} de nivel superior y llámalo con $backend)`); return ''; }
    const src = (n.code ?? '').trim();
    let js = src;
    try { js = new Bun.Transpiler({ loader: 'ts' }).transformSync(src); } catch (e) { this.warnings.push(`bun{}: no se pudo transpilar (${e}); se emite tal cual`); }
    const keep: string[] = [];
    for (const l of js.split('\n')) { if (/^\s*import\s/.test(l)) this.imports.push(l.trim()); else keep.push(l); }
    return keep.join('\n').trim();
  }

  rawBlock(n: any, target = 'bun'): string {
    switch (n.type) {
      case 'RawPython': if (this.web) { this.warnings.push('python{}: no se ejecuta en el navegador (usa un bloque python{} de nivel superior y llámalo con $backend)'); return ''; } return emitPythonBlock(n.code ?? '', this.globals, n.line ?? 0);
      case 'RawBun': case 'RawDeno': return this.rawBun(n);
      case 'RawJs': return (n.code ?? '').trim();
      case 'RawTs': { try { return new Bun.Transpiler({ loader: 'ts' }).transformSync((n.code ?? '').trim()); } catch { return (n.code ?? '').trim(); } }
      case 'RawKotlin': if (this.web) { this.warnings.push('kotlin{}: no se ejecuta en el navegador'); return ''; } return emitKotlinBlock(n.code ?? '', this.cwd);
      default: this.warnings.push(`${n.type}: ignorado en el target ${target}`); return '';
    }
  }

  // ── sentencias ──────────────────────────────────────────────────────────
  injectReturn(nodes: any[]): any[] {
    if (!nodes.length) return nodes;
    const out = [...nodes]; const last = out[out.length - 1];
    const T = last.type;
    if (['Return', 'Break', 'Continue'].includes(T)) return out;
    if (T === 'IfStatement') { if (last.alternate?.length) out[out.length - 1] = { ...last, consequent: this.injectReturn(last.consequent ?? []), alternate: this.injectReturn(last.alternate) }; return out; }
    if (T === 'CaseStatement') { out[out.length - 1] = { ...last, whens: last.whens.map((w: any) => ({ ...w, body: this.injectReturn(w.body ?? []) })), otherwise: last.otherwise?.length ? this.injectReturn(last.otherwise) : last.otherwise }; return out; }
    if (T === 'BeginRescue') { out[out.length - 1] = { ...last, body: this.injectReturn(last.body ?? []), rescue: this.injectReturn(last.rescue ?? []) }; return out; }
    if (['Assign', 'TypedAssign', 'LocalVar', 'CompoundAssign', 'IndexAssign', 'DestructureAssign', 'PropAssign', 'WhileLoop', 'ForLoop', 'InfiniteLoop', 'FunctionDef', 'AsyncFunctionDef', 'StructDef', 'GlobalDecl', 'TargetBlock', 'RawPython', 'RawBun', 'RawJs', 'RawTs', 'RawRust', 'Import'].includes(T)) return out;
    out[out.length - 1] = { type: 'Return', value: last, line: last.line };
    return out;
  }

  stmts(nodes: any[]): string { return nodes.map(s => this.stmt(s)).filter(Boolean).join('\n'); }

  assign(name: string, val: string): string { return `${san(name)} = ${val};`; }

  topDecl(name: string, val: string): string {
    if (this.web) { this.topVars.add(san(name)); return `${san(name)} = ${val};`; }
    return `var ${san(name)} = ${val};`;
  }

  marks = false;
  stmt(n: any): string {
    const code = this.stmt0(n);
    return this.marks && code && n?.line ? `/*@L${n.line}*/${code}` : code;
  }
  stmt0(n: any): string {
    if (!n) return '';
    const top = !this.scope.fn;
    switch (n.type) {
      case 'Assign': case 'TypedAssign': case 'LocalVar': {
        const v = this.expr(n.value);
        if (top && !this.declared.has(n.name)) { this.declared.add(n.name); return this.topDecl(n.name, v); }
        return this.assign(n.name, v);
      }
      case 'CompoundAssign': {
        const v = this.expr(n.value), ref = san(n.name);
        if (n.op === '//=') return `${ref} = Math.trunc((${ref}) / (${v}));`;
        return `${ref} ${n.op} ${v};`;
      }
      case 'DestructureAssign': {
        const names: string[] = n.names;
        if (top) { const fresh = names.filter(x => !this.declared.has(x)); fresh.forEach(x => this.declared.add(x)); if (this.web) fresh.forEach(x => this.topVars.add(san(x))); return `${fresh.length && !this.web ? `var ${fresh.map(san).join(', ')};\n` : ''}[${names.map(san).join(', ')}] = ${this.expr(n.value)};`; }
        return `[${names.map(san).join(', ')}] = ${this.expr(n.value)};`;
      }
      case 'IndexAssign': {
        if (n._compoundKey && n.value.type === 'BinaryOp') {
          const k = `__k${++this.tmp}`;
          const patched = { ...n.value, left: { type: 'IndexAccess', object: n.object, key: { type: 'Identifier', name: k } } };
          return `{ const ${k} = ${this.expr(n.key)}; ${this.expr(n.object)}[${k}] = ${this.expr(patched)}; }`;
        }
        return `${this.expr(n.object)}[${this.expr(n.key)}] = ${this.expr(n.value)};`;
      }
      case 'PropAssign': return `${this.expr(n.object)}.${n.prop} = ${this.expr(n.value)};`;
      case 'GlobalDecl': return '';
      case 'Return': return n.value ? `return ${this.expr(n.value)};` : 'return;';
      case 'Break': return 'break;';
      case 'Continue': return 'continue;';
      case 'Yield': return n.value ? `yield ${this.expr(n.value)};` : 'yield;';
      case 'FunctionDef': case 'AsyncFunctionDef': return this.funcDef(n);
      case 'StructDef': return this.structDef(n);
      case 'IfStatement': {
        const isMain = n.test?.type === 'Identifier' && n.test.name === '__main__';
        const test = isMain ? (this.web ? 'true' : 'import.meta.main') : this.expr(n.test);
        let out = `if (${test}) {\n${ind(this.stmts(n.consequent))}\n}`;
        if (n.alternate) out += n.alternate.length === 1 && n.alternate[0].type === 'IfStatement'
          ? ` else ${this.stmt(n.alternate[0])}`
          : ` else {\n${ind(this.stmts(n.alternate))}\n}`;
        return out;
      }
      case 'WhileLoop': return `while (${this.expr(n.test)}) {\n${ind(this.stmts(n.body))}\n}`;
      case 'InfiniteLoop': return `while (true) {\n${ind(this.stmts(n.body))}\n}`;
      case 'ForLoop': return this.forLoop(n);
      case 'BeginRescue': {
        const ev = n.rescueVar ? san(n.rescueVar) : '_e';
        let out = `try {\n${ind(this.stmts(n.body))}\n} catch (${ev}) {\n${ind(this.stmts(n.rescue ?? []))}\n}`;
        if (n.ensure) out += ` finally {\n${ind(this.stmts(n.ensure))}\n}`;
        return out;
      }
      case 'CaseStatement': return this.caseStmt(n);
      case 'Import': return this.importStmt(n);
      case 'TargetBlock': return n.target === 'bun' ? this.stmts(n.body ?? []) : '';
      case 'RawPython': case 'RawBun': case 'RawDeno': case 'RawJs': case 'RawTs': case 'RawRust': case 'RawKotlin': case 'RawHtml': case 'RawCpp': return this.rawBlock(n);
      case 'WasiBlock': this.errors.push('wasi{} requiere el target wasm/wasi, no Bun'); return '';
      case 'WasmcBlock': return '';   // wasmc{} es el origen del .wasm (se compila aparte); en Bun no emite nada
      case 'WasmBlock': return this.wasmLoad(n);
      case '_ResolvedImport': return '';
      default: { const e = this.expr(n); return e ? e + ';' : ''; }
    }
  }
  declared = new Set<string>();

  /** wasm "app.wasm" { def f(a: int) -> int ... } en Bun: carga el .wasm real y declara f() como wrappers (int/i64 ↔ BigInt) */
  wasmN = 0;
  wasmLoad(n: any): string {
    if (this.web) return '';   // en el navegador lo gestiona emitter_web
    if (!n.wasmSrc) { this.errors.push('wasm{} propio (wasm-pack) solo funciona en apps visuales (import "web"); en Bun usa wasm "archivo.wasm" { def ... }'); return ''; }
    if (n.jsSrc) { this.errors.push('wasm {use:…, js:…} (módulo con glue JS) no está soportado en Bun'); return ''; }
    const file = resolvePath(this.cwd, n.wasmSrc);
    const mod = `__wasm${++this.wasmN}`;
    const BIG = new Set(['int', 'i64', 'u64']);
    const out: string[] = [
      `const ${mod} = await (async () => { const f = Bun.file(${JSON.stringify(file)}); if (!(await f.exists())) throw new Error(${JSON.stringify(`No se encuentra ${n.wasmSrc} (compílalo antes con wasmc{})`)}); return (await WebAssembly.instantiate(await f.arrayBuffer(), {})).instance.exports as any; })();`,
    ];
    for (const fn of (n.body ?? []).filter((x: any) => x?.type === 'FunctionDef')) {
      const names = (fn.params ?? []).map((p: any) => san(p.name));
      const args = (fn.params ?? []).map((p: any, i: number) => BIG.has(p.typeName) ? `BigInt(${names[i]})` : names[i]);
      const call = `${mod}.${fn.name}(${args.join(', ')})`;
      const body = BIG.has(fn.returnType)
        ? `{ const r = ${call}; return typeof r === 'bigint' && r >= -9007199254740991n && r <= 9007199254740991n ? Number(r) : r; }`
        : `${call}`;
      out.push(`const ${san(fn.name)} = (${names.join(', ')}) => ${body};`);
    }
    return out.join('\n');
  }

  forLoop(n: any): string {
    const v: string = n.var;
    const body = this.stmts(n.body);
    const sv = v.startsWith('[') ? v : san(v);
    const top = !this.scope.fn;
    let decl = '';
    if (top && !v.startsWith('[') && !this.declared.has(v)) { this.declared.add(v); if (this.web) this.topVars.add(sv); else decl = `var ${sv};\n`; }
    if (v.startsWith('[')) return `for (const ${sv} of ${this.expr(n.iterable)}) {\n${ind(body)}\n}`;
    const it = n.iterable;
    if (it.type === 'RangeOp') {
      const inc = it.op === '..';
      const f = this.expr(it.from), t = this.expr(it.to);
      const up = inc ? '<=' : '<', down = inc ? '>=' : '>';
      const lits = it.from.type === 'Literal' && it.to.type === 'Literal' && Number.isFinite(+it.from.value) && Number.isFinite(+it.to.value);
      if (lits) { const asc = +it.from.value <= +it.to.value; return `${decl}for (${sv} = ${f}; ${sv} ${asc ? up : down} ${t}; ${sv}${asc ? '++' : '--'}) {\n${ind(body)}\n}`; }
      const k = ++this.tmp;
      return `${decl}{ const __f${k} = ${f}, __t${k} = ${t};\nif (__f${k} <= __t${k}) { for (${sv} = __f${k}; ${sv} ${up} __t${k}; ${sv}++) {\n${ind(body)}\n} }\nelse { for (${sv} = __f${k}; ${sv} ${down} __t${k}; ${sv}--) {\n${ind(body)}\n} } }`;
    }
    return `${decl}for (${sv} of ${this.expr(it)}) {\n${ind(body)}\n}`;
  }

  caseStmt(n: any): string {
    const id = `__sw${++this.tmp}`;
    const arms = n.whens.map((w: any) => {
      const conds = w.ranges.map((r: any) => r.type === 'RangeOp'
        ? `(${id} >= ${this.expr(r.from)} && ${id} ${r.op === '..' ? '<=' : '<'} ${this.expr(r.to)})`
        : `${id} === ${this.expr(r)}`).join(' || ');
      return `if (${conds}) {\n${ind(this.stmts(w.body))}\n}`;
    });
    if (n.otherwise) arms.push(`{\n${ind(this.stmts(n.otherwise))}\n}`);
    return `{ const ${id} = ${this.expr(n.subject)};\n${arms.join(' else ')} }`;
  }

  importStmt(n: any): string {
    if (n.kind) {
      if (!this.web) { this.warnings.push(`import "${n.kind}=${n.file ?? n.src}": solo en páginas (app/page) y workers — se ignora`); return ''; }
      // módulo ES desde un CDN o desde assets/: import() dinámico (la ruta relativa se resuelve contra la página, o contra assets/ en un worker)
      const u = /^(https?:|\.{0,2}\/)/.test(n.src) ? n.src : './' + n.src;
      // se dejan como globales (globalThis): los manejadores de la página viven fuera del ámbito del programa
      if (n.alias) return `globalThis.${n.alias} = await import('${u}');`;
      if (n.names?.length) return `{ const __m = await import('${u}'); for (const k of ${JSON.stringify(n.names)}) { if (!(k in __m)) throw new Error('import: "' + k + '" no existe en ${u}'); globalThis[k] = __m[k]; } }`;
      return '';
    }
    if (n.assembly) { this.warnings.push('import assembly ignorado'); return ''; }
    const p = String(n.path).replace(/\.spk$/, '.js');
    if (/^https?:/.test(p)) return n.alias ? `const ${n.alias} = await import('${p}');` : n.names?.length ? `const { ${n.names.join(', ')} } = await import('${p}');` : `await import('${p}');`;
    const rel = p.startsWith('.') || p.startsWith('/') ? p : `./${p}`;
    this.imports.push(n.names?.length ? `import { ${n.names.join(', ')} } from '${rel}';` : n.alias ? `import * as ${n.alias} from '${rel}';` : `import '${rel}';`);
    return '';
  }

  funcDef(n: any): string {
    const saved = { scope: this.scope, awaits: this.awaits };
    const locals = new Set<string>(); for (const p of n.params) locals.add(p.name);
    this.scope = { locals, fn: true }; this.awaits = 0;
    const params = this.params(n.params);
    const body = this.fnBody(n.body, new Set(n.params.map((p: ParamDef) => p.name)));
    const isAsync = n.type === 'AsyncFunctionDef' || this.asyncFns.has(n.name) || this.awaits > 0;
    this.scope = saved.scope; this.awaits = saved.awaits;
    let out = `${isAsync ? 'async ' : ''}function ${san(n.name)}(${params}) ${body}`;
    if ((n.decorators ?? []).some((d: string) => d === '@memo' || d === 'memo')) {
      this.helpers.add('__memo');
      out += `\n${san(n.name)} = __memo(${san(n.name)});`;
    }
    return out;
  }

  structDef(n: any): string {
    const fields = n.fields ?? [];
    const params = fields.map((f: any) => f.defaultValue != null ? `${san(f.name)} = ${this.expr(f.defaultValue)}` : san(f.name)).join(', ');
    const freeze = fields.every((f: any) => !f.mutable) ? '  Object.freeze(__o);\n' : '';
    return `function ${n.name}(${params}) {\n  const __o = { ${fields.map((f: any) => san(f.name)).join(', ')} };\n` +
      `  Object.defineProperty(__o, '__sporkType', { value: ${JSON.stringify(n.name)}, enumerable: false });\n${freeze}  return __o;\n}`;
  }
}

/** Fragmento a compilar junto al programa (para el target web): una expresión o una lista de sentencias. */
export interface Frag { expr?: any; stmts?: any[]; /** nombres locales (variable de fila, parámetros de componente) */ locals?: string[] }
export interface EmitOpts { cwd?: string; /** nombres que son globales (p. ej. estado de la UI): nunca se hoistean como locales */ globals?: string[]; frags?: Frag[]; /** generar lineMap (JS→.spk) */ lineMap?: boolean; /** 'bun' (por defecto) o 'web': JS para el navegador (prelude_web.ts) */ target?: 'bun' | 'web' }
export interface EmitResult2 extends EmitResult { frags: string[]; /** línea JS (1-based) → línea .spk (1-based) */ lineMap: Map<number, number> }

export function emitJs(ast: Node, opts: EmitOpts = {}): EmitResult & { frags: string[]; lineMap: Map<number, number> } {
  const em = new Emitter(opts.cwd); em.marks = !!opts.lineMap;
  if (opts.target === 'web') { em.web = true; em.map = WEB_MAPPING; }
  if (ast.type !== 'Program') return { code: '', errors: ['Se esperaba un nodo Program'], warnings: [], frags: [], lineMap: new Map() };
  const body: any[] = (ast as any).body;
  try {
    em.prescan(body);
    (opts.globals ?? []).forEach(g => em.globals.add(g));
    const defs: string[] = [], inits: string[] = [];
    for (const s of body) {
      const code = em.stmt(s);
      if (!code) continue;
      (s.type === 'FunctionDef' || s.type === 'AsyncFunctionDef' || s.type === 'StructDef' ? defs : inits).push(code);
    }
    // Fragmentos (handlers / bindings de la UI): se compilan como cuerpo de función, sin return implícito.
    const frags = (opts.frags ?? []).map(f => {
      em.scope = { locals: new Set(f.locals ?? []), fn: true }; em.awaits = 0;
      if (f.expr !== undefined) return em.expr(f.expr);
      const nodes = f.stmts ?? [];
      const own = [...em.assignedNames(nodes)].filter(v => !em.globals.has(v));
      own.forEach(v => em.scope.locals.add(v));
      const code = (own.length ? `let ${own.map(san).join(', ')}; ` : '') + em.stmts(nodes).replace(/\n\s*/g, ' ');
      return em.awaits > 0 || em.hasAwait(nodes) ? `(async () => { ${code} })();` : code;
    });
    const helpers = [...em.helpers].map(h => HELPERS[h]);
    // Navegador: un <script> clásico no admite `await` suelto. El programa va en una IIFE async y sus variables de
    // nivel superior se declaran antes con `var` (globales, como siempre); las funciones siguen siendo globales.
    if (em.web && inits.length) {
      const vars = [...em.topVars];
      const wrapped = `${vars.length ? `var ${vars.join(', ')};\n` : ''}(async () => {\n${ind(inits.join('\n'))}\n})().catch(__spkWeb.fail);`;
      inits.splice(0, inits.length, wrapped);
    }
    const parts = [...em.imports, ...helpers, ...defs, ...inits].filter(Boolean);
    let code = parts.join('\n\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
    const lineMap = new Map<number, number>();
    if (em.marks) {                       // quita los marcadores /*@L<n>*/ y apunta cada línea JS a su línea .spk
      let cur = 0;
      code = code.split('\n').map((l, i) => {
        l = l.replace(/\/\*@L(\d+)\*\//g, (_, n) => { cur = +n; return ''; });
        if (cur) lineMap.set(i + 1, cur);
        return l;
      }).join('\n');
    }
    return { code, errors: em.errors, warnings: em.warnings, frags, lineMap };
  } catch (e: any) {
    return { code: '', errors: [String(e?.message ?? e)], warnings: em.warnings, frags: [], lineMap: new Map() };
  }
}
