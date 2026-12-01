#!/usr/bin/env bun
// spork.ts — CLI mínimo de Spork:  spork run archivo.spk
//
// · Script normal → compila a JS (emitter_js) y lo ejecuta con Bun.
// · App visual (app / page / component) → ventana de spkui; si no hay spkui, Chrome --app; si no, el navegador.
//   (`--chrome` fuerza Chrome; SPORK_SPKUI=ruta indica dónde está spkui)
// Cabeceras de la primera zona de comentarios que cambian el target:
//   #@kt   → Kotlin  (spork_kt.ts)         #@rs / #@rust → Rust (spork_rs.ts)
//   #@wasi → Rust → WASM/WASI (spork_wasi.ts)
//   #@pwa  → app visual como PWA instalable (carpeta archivo_pwa/, servida en localhost)
//   #@worker → Web Worker (assets/archivo.worker.js; se usa con worker("archivo.htx") desde una app; ver worker.ts)
// Modos internos para spkui: --print-html archivo.spk  y  --run-ws archivo.spk
// Solo APIs de Bun.
import './host_bun';
import './assets_bun';   // registran el Host y los assets de Bun antes de cargar core/ (antes lo hacían los puentes lexer.ts, parser.ts…)
import { tokenize } from './core/lexer';
import { Parser } from './core/parser';
import { emitJs } from './core/emitter_js';
import { JS_MAPPING } from './core/prelude_js';
import { isVisual, normalizeImports, parseVisual, parseMeta, emitWeb, genPwa, WS_PLACEHOLDER, type WebResult } from './core/emitter_web';
import { parseParserError, translateRuntimeError, formatErrors, emitError, sporkError, type SporkError } from './core/diagnostics';
import { checkTypes } from './core/checker';
import { formatSporkSource } from './core/format_safe';
import { dirname, resolve, join, basename } from 'path';
import { existsSync, readdirSync, statSync, readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from 'fs';
import { parseImportSpec, takeWasm, wasmMetaFor } from './core/import_spec';
import { resolveNamedArgs } from './core/named_args';

const PRELUDE_NAMES = Object.keys(JS_MAPPING);
const C = { red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', cyan: '\x1b[36m', reset: '\x1b[0m' };
const err  = (m: string) => console.error(`${C.red}✘${C.reset} ${m}`);
const warn = (m: string) => console.error(`${C.yellow}⚠${C.reset} ${m}`);
const info = (m: string) => console.log(`${C.cyan}ℹ${C.reset} ${m}`);
const ok   = (m: string) => console.log(`${C.green}✔${C.reset} ${m}`);

// ── Cabeceras de target ─────────────────────────────────────────────────────

export type Target = 'kt' | 'rs' | 'wasi' | 'wasm' | 'pwa' | 'worker' | 'dex' | 'bun' | 'rsn' | 'wasin' | 'wasmn' | 'py';

/** Busca #@kt / #@rs / #@rust / #@wasi / #@pwa / #@worker en la cabecera (hasta la primera línea que no sea comentario). */
export function detectTarget(source: string): Target {
  for (const line of source.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    if (!t.startsWith('#')) break;
    // #@rs / #@rust / #@wasi / #@wasm = Rust NATIVO escrito a mano; #@rs-spk / #@wasi-spk / #@wasm-spk (y #@wasi-web) = Spork compilado a Rust
    const m = t.match(/^#\s*@(rs-spk|rust-spk|wasi-spk|wasm-spk|wasi-web|kt|rs|rust|wasi|wasm|pwa|worker|dex|py|python)\b/);
    if (m) {
      const k = m[1];
      if (k === 'rs-spk' || k === 'rust-spk') return 'rs';
      if (k === 'wasi-spk' || k === 'wasi-web') return 'wasi';
      if (k === 'wasm-spk') return 'wasm';
      if (k === 'rs' || k === 'rust') return 'rsn';
      if (k === 'wasi') return 'wasin';
      if (k === 'wasm') return 'wasmn';
      if (k === 'py' || k === 'python') return 'py';   // Python nativo con #uv (spork_native_py.ts)
      return k as Target;
    }
  }
  return 'bun';
}

// ── Carga: parsear e inlinear libs ──────────────────────────────────────────

async function findLib(name: string, spkDir: string): Promise<string | null> {
  const n0 = name.replace(/\.spk$/, '');
  const r = await findLib1(n0, spkDir); if (r) return r;
  const alt = n0 === 'spkui' ? 'vspk' : n0 === 'vspk' ? 'spkui' : '';   // spkui = nombre actual de spkui
  return alt ? findLib1(alt, spkDir) : null;
}
async function findLib1(name: string, spkDir: string): Promise<string | null> {
  const n = name;
  if (n.startsWith('.')) { const p = resolve(spkDir, n + '.spk'); return (await Bun.file(p).exists()) ? p : null; }
  for (let dir = spkDir; ; dir = dirname(dir)) {
    for (const p of [join(dir, 'libs', n + '.spk'), join(dir, n + '.spk')]) if (await Bun.file(p).exists()) return p;
    if (dirname(dir) === dir) break;
  }
  for (const d of compilerDirs()) { const p = join(d, 'libs', n + '.spk'); if (await Bun.file(p).exists()) return p; }   // respaldo: libs/ junto al compilador
  return null;
}

/** Carpetas del compilador donde buscar libs/ si no hay ninguna junto al .spk: SPORK_DIR / SPKUI_DIR (las pone spork.exe / spkui) y la del propio compilador. */
function compilerDirs(): string[] {
  const out: string[] = [];
  for (const d of [Bun.env.SPORK_DIR, Bun.env.SPKUI_DIR, Bun.env.SPKUI_DIR, (import.meta as any).dir]) if (d && !out.includes(d)) out.push(d);
  return out;
}

/** Igual que findLib pero síncrono (lo usan spork_rs.ts y spork_wasi.ts). */
export function findLibSync(name: string, spkDir: string, _root?: string): string | null {
  const n0 = name.replace(/\.spk$/, '');
  const r = findLibSync1(n0, spkDir); if (r) return r;
  const alt = n0 === 'spkui' ? 'vspk' : n0 === 'vspk' ? 'spkui' : '';
  return alt ? findLibSync1(alt, spkDir) : null;
}
function findLibSync1(name: string, spkDir: string): string | null {
  const n = name;
  if (n.startsWith('.')) { const p = resolve(spkDir, n + '.spk'); return existsSync(p) ? p : null; }
  for (let dir = spkDir; ; dir = dirname(dir)) {
    for (const p of [join(dir, 'libs', n + '.spk'), join(dir, n + '.spk')]) if (existsSync(p)) return p;
    if (dirname(dir) === dir) break;
  }
  for (const d of compilerDirs()) { const p = join(d, 'libs', n + '.spk'); if (existsSync(p)) return p; }
  return null;
}

/** Nombres de las funciones definidas (también anidadas) en una lista de nodos. */
export function collectUserFuncs(nodes: any[]): Set<string> {
  const names = new Set<string>();
  const walk = (ns: any[]) => {
    for (const n of ns) {
      if (!n || typeof n !== 'object') continue;
      if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') { names.add(n.name); walk(n.body ?? []); }
      for (const k of ['body', 'consequent', 'alternate', 'rescue', 'ensure']) if (Array.isArray(n[k])) walk(n[k]);
    }
  };
  walk(nodes);
  return names;
}

const parseScript = (source: string) => {
  const userFns = new Set([...source.matchAll(/\b(?:def|fn)\s+([A-Za-z_]\w*[?!]?)/g)].map(m => m[1]));
  const ast: any = new Parser(tokenize(source), new Set([...PRELUDE_NAMES, ...userFns]), new Set(PRELUDE_NAMES), true).parse();
  return { nodes: (ast.body ?? []) as any[], errors: (ast.__parseErrors__ ?? []) as string[] };
};

/** `python { use: "x.py" }` / `bun { use: "x.ts" }`: lee el fichero y rellena n.code (los emisores solo miran n.code). */
async function resolveUse(node: any, dir: string, warnings: string[]): Promise<void> {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const x of node) await resolveUse(x, dir, warnings); return; }
  if (typeof node.useFile === 'string' && !node.code) {
    const p = resolve(dir, node.useFile);
    if (await Bun.file(p).exists()) node.code = await Bun.file(p).text();
    else warnings.push(`use: "${node.useFile}" no encontrado (${dir})`);
  }
  for (const k in node) if (k !== 'type' && typeof node[k] === 'object') await resolveUse(node[k], dir, warnings);
}

/** Parsea el archivo y sustituye cada `import "lib"` (un .spk local) por el contenido de la lib, una sola vez. */

/** HTML crudo (<pre>, <script type="module">, <div>…) escrito tal cual al nivel superior de un archivo visual (.htx/.htv/.spk):
 *  se saca del fuente (dejando líneas en blanco para no mover los números de línea) y se devuelve aparte para añadirlo como RawHtml.
 *  Solo mira líneas a profundidad 0 de llaves, así que no toca el HTML/JS que va dentro de html { } / js { } / page { }. */
export function extractRawHtml(src: string): { source: string; blocks: string[] } {
  const lines = src.split('\n'), blocks: string[] = [];
  let depth = 0;
  const braceDelta = (l: string): number => {
    const t = l.replace(/\\./g, '').replace(/"[^"]*"|'[^']*'|`[^`]*`/g, '').replace(/#.*$/, '');
    let d = 0; for (const c of t) { if (c === '{') d++; else if (c === '}') d--; }
    return d;
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const t = l.trimStart();
    if (depth === 0 && t.startsWith('<')) {
      let m = t.match(/^<([a-zA-Z][\w-]*)\b/), end = i;
      const isComment = t.startsWith('<!--');
      if (m || isComment) {
        if (isComment) { while (end < lines.length && !lines[end].includes('-->')) end++; }
        else {
          const tag = m![1].toLowerCase();
          const VOID = /^(br|hr|img|input|meta|link|source|area|base|col|embed|param|track|wbr)$/;
          const opens = (x: string) => (x.match(new RegExp('<' + tag + '(?=[\\s>/])', 'gi')) ?? []).length;
          const closes = (x: string) => (x.match(new RegExp('</' + tag + '\\s*>', 'gi')) ?? []).length;
          if (!VOID.test(tag) && !/\/>\s*$/.test(t)) {
            let bal = 0; end = i;
            for (; end < lines.length; end++) { bal += opens(lines[end]) - closes(lines[end]); if (bal <= 0) break; }
          }
        }
        if (end >= lines.length) end = lines.length - 1;
        blocks.push(lines.slice(i, end + 1).join('\n'));
        for (let k = i; k <= end; k++) lines[k] = '';
        i = end; continue;
      }
    }
    depth = Math.max(0, depth + braceDelta(l));
  }
  return { source: lines.join('\n'), blocks };
}

export async function load(file: string, visited: Set<string>, errors: string[], warnings: string[], visual: boolean, isLib = false, xform?: (s: string) => string): Promise<any[]> {
  let source = normalizeImports(await Bun.file(file).text());   // import plot, web  /  import "plot" ; "web"
  if (xform) source = xform(source);
  // import "js=x.js" / "cdn=…" sin ningún import de librería visual (web/gui…): se añade `import "web"` en esa misma línea
  if (visual && !isLib && !/^[ \t]*import[ \t]+["'](web|gui|spkui|vspk|plot|graphics|canvas|turtle)["']/m.test(source) && /^[ \t]*import[ \t]+["'](?:js|cdn|wasm)=/m.test(source))
    source = source.replace(/^([ \t]*import[ \t]+["'](?:js|cdn|wasm)=[^\n]*?)([ \t]+#.*)?$/m, (_m, a, c) => `${a}; import "web"${c ?? ''}`);
  let rawBlocks: string[] = [];
  if (visual && !isLib) ({ source, blocks: rawBlocks } = extractRawHtml(source));   // <pre>/<script>… al nivel superior pasan tal cual a la página
  const { nodes, errors: perr } = visual ? parseVisual(source) : parseScript(source);
  errors.push(...perr);
  for (const code of rawBlocks) nodes.push({ type: 'RawHtml', code });
  await resolveUse(nodes, dirname(file), warnings);
  const out: any[] = [];
  for (const node of nodes) {
    if (node.type !== 'Import') { out.push(isLib ? { ...node, __lib: true } : node); continue; }
    const p = String(node.path);
    // import "cdn=…" / import "js=…" (y las formas antiguas https://… y x.js en páginas): librerías JS externas, ver import_spec.ts
    const spec = parseImportSpec(p, visual);
    if (spec) {
      if (spec.error) { errors.push(spec.error); continue; }
      if (spec.warning) warnings.push(spec.warning);
      if (spec.kind === 'cdn' && /\/\+esm\b|\.mjs$/.test(spec.src) && !(node.alias || node.names?.length))
        warnings.push(`import "${p}": es un módulo ES — impórtalo con nombre: import * as lib from "${p}"`);
      if (spec.kind === 'wasm') {
        const r = wasmMetaFor(spec.file!, rel => { const f = resolve(dirname(file), rel); return existsSync(f) ? readFileSync(f, 'utf8') : null; }, rel => existsSync(resolve(dirname(file), rel)), node.alias);
        if (r.error) { errors.push(r.error); continue; }
        out.push({ type: 'WasmImport', file: spec.file, meta: r.meta }); continue;
      }
      if (spec.kind === 'js' && spec.file && !existsSync(resolve(dirname(file), 'assets', spec.file))) warnings.push(`import "js=${spec.file}": no existe assets/${spec.file}`);
      out.push({ ...node, kind: spec.kind, src: spec.src, file: spec.file });
      continue;
    }
    if (p === 'pixi' || p === 'zero' || ((visual || isLib) && /^(web|gui|spkui|vspk)$/.test(p))) continue;   // marcadores (pixi: lo aporta spork_zero.ts)
    if (/^(https?|node|bun):/.test(p) || p.endsWith('.js') || p.endsWith('.ts')) { out.push(node); continue; }
    const lib = await findLib(p, dirname(file));
    if (!lib) { if (!/^(web|gui|spkui|vspk)$/.test(p)) warnings.push(`import "${p}": lib no encontrada — se omite`); continue; }   // web/gui/spkui: marcadores históricos, sin aviso
    if (visited.has(lib)) continue;
    visited.add(lib);
    out.push(...await load(lib, visited, errors, warnings, visual, true));
  }
  if (!isLib) resolveNamedArgs(out, errors);   // P(ok: true, …) → posicional, con los structs de las libs ya cargados
  return out;
}

export async function compile(file: string, xform?: (s: string) => string): Promise<{ code: string; errors: string[]; warnings: string[]; lineMap: Map<number, number> }> {
  const errors: string[] = [], warnings: string[] = [];
  const abs = resolve(file);
  const body = await load(abs, new Set([abs]), errors, warnings, false, false, xform);
  if (errors.length) return { code: '', errors, warnings, lineMap: new Map() };
  const r = emitJs({ type: 'Program', body } as any, { cwd: dirname(abs), lineMap: true });
  return { code: r.code, errors: r.errors, warnings: [...warnings, ...r.warnings], lineMap: r.lineMap };
}

/** Errores de compilación (parser / emisor) con el formato de diagnostics.ts. */
function showErrors(errors: string[], warnings: string[], file: string, source: string, kind: 'parse' | 'emit'): void {
  const lines = source.split('\n'), base = basename(file);
  const list: SporkError[] = errors.map(e => kind === 'parse' ? parseParserError(e, base, lines) : emitError(e, base, undefined, lines));
  console.error(formatErrors(list, warnings, lines));
}


// ── wasm{} propio en apps visuales: compilar (wasm-pack) si hace falta e incrustar el pkg en el HTML ──
export async function ensureWasmPkg(abs: string, src: string): Promise<boolean> {
  const { hasWasmBlock, compileWasm } = await import('./spork_rs');
  if (!hasWasmBlock(src)) return true;
  const pkgDir = join(dirname(abs), 'wasm_out', 'pkg');
  const find = () => existsSync(pkgDir) ? readdirSync(pkgDir).find(f => f.endsWith('_bg.wasm')) : undefined;
  const w = find();
  const stale = !w || (() => { try { return statSync(abs).mtimeMs > statSync(join(pkgDir, w)).mtimeMs; } catch { return true; } })();
  if (stale) {
    info('wasm{} detectado — compilando con wasm-pack...');
    await compileWasm(abs, dirname(abs));
    if (!find()) { err('No se pudo compilar wasm{} (¿está instalado wasm-pack?)'); return false; }
  }
  return true;
}

function wasmPkgFiles(abs: string): { dir: string; js: string; wasm: string } | undefined {
  const dir = join(dirname(abs), 'wasm_out', 'pkg');
  if (!existsSync(dir)) return undefined;
  const wasm = readdirSync(dir).find(f => f.endsWith('_bg.wasm'));
  if (!wasm) return undefined;
  const js = wasm.replace(/_bg\.wasm$/, '.js');
  return existsSync(join(dir, js)) ? { dir, js, wasm } : undefined;
}

/** copia el pkg de wasm-pack a la carpeta `out` (el HTML lo carga de ahí, sin incrustar nada). Devuelve false si no hay pkg o el .spk no tiene wasm{} propio */
export function copyWasmPkgTo(abs: string, src: string, out: string): boolean {
  const f = wasmPkgFiles(abs);
  if (!f || !hasOwnWasm(src)) return false;
  mkdirSync(out, { recursive: true });
  for (const n of [f.js, f.wasm]) copyFileSync(join(f.dir, n), join(out, n));
  return true;
}
/** compat: <dest>/assets/ */
function copyWasmAssets(abs: string, src: string, dest = dirname(abs)): void { copyWasmPkgTo(abs, src, join(dest, 'assets')); }

function hasOwnWasm(src: string): boolean {
  return /^[ \t]*wasm[ \t]*\{/m.test(src.replace(/^[ \t]*#.*$/gm, '')) && !/wasm[ \t]*\{[ \t]*use\s*[:=]/.test(src);
}

function wasmBootFor(abs: string, src: string, prefix = './assets/'): string | undefined {
  const f = wasmPkgFiles(abs);
  if (!f || !hasOwnWasm(src)) return undefined;
  const glue = readFileSync(join(f.dir, f.js), 'utf8');
  const fns: string[] = [];
  for (const m of glue.matchAll(/^export\s+(?:async\s+)?(?:function\*?|class)\s+(\w+)/gm)) if (m[1] !== 'initSync') fns.push(m[1]);
  if (prefix === './assets/') copyWasmAssets(abs, src);   // con prefijo './' (APK) el pkg lo copia el emisor kt junto a index.html
  const exp = fns.map(n => `window.${n}=m.${n};`).join('');
  return `window.__spkWasmReady=(async function(){if(location.protocol==='file:')throw new Error('abre la página por http (Ejecutar o spork web), no con doble clic: el navegador bloquea cargar wasm desde file://');var m=await import('${prefix}${f.js}');var ex=await m.default('${prefix}${f.wasm}');`
    + `${exp}window.__spkWasm={__mem:ex.memory,mem:ex.memory,u8:function(p,l){return new Uint8Array(ex.memory.buffer,p,l)},f64:function(p,l){return new Float64Array(ex.memory.buffer,p,l)},i32:function(p,l){return new Int32Array(ex.memory.buffer,p,l)}};})();`;
}


/** wasmc{} dentro de una app visual: compila el bloque a <nombre>_wasmc.wasm (cargo, wasm32-unknown-unknown), lo deja en assets/ junto al .spk y devuelve el arranque que lo carga con fetch.
 *  Cada función exportada queda como window.<nombre>(…): float_array = Float64Array/array (puntero+longitud), el resto, escalares. El .wasm viaja en assets/ (el target kt copia esa carpeta al APK). */
async function wasmcBootFor(abs: string, src: string, prefix = './assets/'): Promise<string | undefined> {
  const { hasWasmcBlock, compileWasmc } = await import('./spork_rs');
  if (!hasWasmcBlock(src) || !isSpk(abs)) return undefined;
  // el wasmc{} se compila aparte, en un .spk que solo contiene ese bloque (el compilador de Rust no entiende app/page): <nombre>_wasmc.spk → <nombre>_wasmc.wasm
  const code = src.split('\n').map(l => l.trimStart().startsWith('#') ? '' : l).join('\n');
  const m0 = /\bwasmc\s*\{/.exec(code);
  if (!m0) return undefined;
  let d = 0, end = -1;
  for (let i = code.indexOf('{', m0.index); i < code.length; i++) { if (code[i] === '{') d++; else if (code[i] === '}' && --d === 0) { end = i + 1; break; } }
  if (end < 0) { err('wasmc{} sin cerrar'); return undefined; }
  const block = code.slice(m0.index, end);
  const base = abs.replace(/\.spk$/, '') + '_wasmc', tmpSpk = base + '.spk', wasmF = base + '.wasm', jsonF = base + '.wasm.json';
  const stale = !existsSync(wasmF) || !existsSync(jsonF) || statSync(abs).mtimeMs > statSync(wasmF).mtimeMs;
  if (stale) {
    info('wasmc{} detectado — compilando a .wasm...');
    await Bun.write(tmpSpk, '#@rs-spk\n' + block + '\n');
    await compileWasmc(basename(tmpSpk), dirname(abs));
  }
  if (!existsSync(wasmF) || !existsSync(jsonF)) { err('No se pudo compilar wasmc{} (¿cargo y el target wasm32-unknown-unknown?)'); return undefined; }
  const meta = JSON.parse(readFileSync(jsonF, 'utf8'));
  // el .wasm va como fichero en assets/ junto al .spk (navegador, spkui, .wsk y APK lo cogen de ahí; el kt copia assets/ entero al APK)
  const wasmName = basename(wasmF);
  mkdirSync(join(dirname(abs), 'assets'), { recursive: true });
  copyFileSync(wasmF, join(dirname(abs), 'assets', wasmName));
  for (const side of [base + '.wasm.js', jsonF]) if (existsSync(side)) copyFileSync(side, join(dirname(abs), 'assets', basename(side)));   // el glue .wasm.js y el manifiesto .wasm.json también van en assets/ (workers, spkui, APK)
  const fns = (meta.exports ?? []).map((e: any) => {
    const ps: string[] = (e.params ?? []).map((q: any) => q.name);
    const call = (e.params ?? []).map((q: any, i: number) => q.type === 'float_array' ? `p${i},${q.name}.length` : q.name).join(',');
    const puts = (e.params ?? []).map((q: any, i: number) => q.type === 'float_array' ? `var p${i}=put(${q.name});` : '').join('');
    const ret = e.returns === 'float_array'
      ? `ex.${e.name}(${call});return new Float64Array(ex.memory.buffer,ex.__${e.name}_ptr(),ex.__${e.name}_len()).slice();`
      : `var r=ex.${e.name}(${call});return typeof r==='bigint'?Number(r):r;`;
    return `window.${e.name}=function(${ps.join(',')}){try{${puts}${ret}}finally{if(ex.__free_inputs)ex.__free_inputs();}};`;
  }).join('');
  return `window.__spkWasmReady=(function(){if(location.protocol==='file:')return Promise.reject(new Error('abre la página por http (spork web, p. ej. http://localhost:3001), no con doble clic: el navegador bloquea cargar ${wasmName} desde file://'));`
    + `return fetch('${prefix}${wasmName}').then(function(r){if(!r.ok)throw new Error('no se pudo cargar ${prefix}${wasmName} ('+r.status+')');return r.arrayBuffer();}).then(function(b){return WebAssembly.instantiate(b);}).then(function(r){var ex=r.instance.exports;`
    + `function put(a){var f=a instanceof Float64Array?a:Float64Array.from(a);var p=ex.__alloc_f64(f.length);new Float64Array(ex.memory.buffer,p,f.length).set(f);return p}`
    + `${fns}window.__spkWasm={mem:ex.memory,exports:ex};});})();`;
}

/** apps con wasm{}: escribe <nombre>_server.ts junto al .spk, un servidor Bun mínimo para ver la página (bun <nombre>_server.ts) */
async function writeWasmServer(abs: string, html: string): Promise<void> {
  if (!html.includes('__spkWasmReady') || !html.includes("await import('") || !isSpk(abs)) return;   // solo el wasm-pack (módulo ES, no vale en file://); wasmc{} va en assets/ y se carga con fetch
  const base = basename(abs).replace(/\.spk$/, '');
  const code = `// Generado por Spork — servidor para ver ${base}.html con su wasm (el navegador no carga wasm desde file://)
// Uso: bun ${base}_server.ts [puerto] [--no-open]      → http://localhost:3100 (abre el navegador)
import { join, resolve } from 'path';
const dir = import.meta.dir;
const wanted = Number(process.argv.slice(2).find(a => /^\\d+$/.test(a)) ?? 3100);
const handler = async (req: Request) => {
  const path = decodeURIComponent(new URL(req.url).pathname);
  const rel = path === '/' ? '${base}.html' : path.slice(1);
  const f = resolve(dir, rel);
  if (f.startsWith(dir) && await Bun.file(f).exists()) return new Response(Bun.file(f));   // .js y .wasm con su MIME
  return new Response('not found', { status: 404 });
};
// si el puerto está ocupado prueba los siguientes (hasta 20); si no hay ninguno, muestra el error y espera Enter
let srv: ReturnType<typeof Bun.serve> | null = null, lastErr: any = null;
for (let p = wanted; p < wanted + 20 && !srv; p++) { try { srv = Bun.serve({ port: p, fetch: handler }); } catch (e) { lastErr = e; } }
if (!srv) {
  console.error('No se pudo arrancar el servidor:', lastErr?.message ?? lastErr);
  console.error('Pulsa Enter para cerrar…'); await new Promise(r => process.stdin.once('data', r)); process.exit(1);
}
if (srv.port !== wanted) console.log(\`El puerto \${wanted} estaba ocupado, uso el \${srv.port}\`);
console.log(\`${base} → http://localhost:\${srv.port}\`);
// abre el navegador (--no-open para no abrirlo)
if (!process.argv.includes('--no-open')) {
  const url = \`http://localhost:\${srv.port}\`;
  Bun.spawn(process.platform === 'win32' ? ['cmd', '/c', 'start', '', url] : process.platform === 'darwin' ? ['open', url] : ['xdg-open', url], { stdout: 'ignore', stderr: 'ignore' });
}
`;
  await Bun.write(join(dirname(abs), base + '_server.ts'), code);
}

export async function compileVisual(file: string, source?: string, ext?: { assetsPrefix: string }): Promise<WebResult & { nodes: any[] }> {
  const abs = resolve(file), cwd = dirname(abs);
  const src0 = source ?? await Bun.file(abs).text();
  const stripped = src0.replace(/^[ \t]*#.*$/gm, '');
  if (/^[ \t]*window[ \t]+["']/m.test(stripped)) return (await import('./core/window')).compileWindow(abs, src0) as any;   // window "Título" { … }: ver core/window.ts
  if (/^[ \t]*import[ \t]+["']pixi["']/m.test(stripped)) return (await import('./spork_zero')).compilePixi(abs, src0);              // PixiJS
  if (/^[ \t]*#?[ \t]*@mode[ \t]+["']?three/m.test(src0) && /^[ \t]*import[ \t]+["']zero["']/m.test(stripped)) return (await import('./spork_zero')).compileThreeZero(abs, src0);   // SporkZero + Three.js local
  if ((/^[ \t]*import[ \t]+["']zero["']/m.test(stripped) && !/^[ \t]*#?[ \t]*@mode[ \t]+["']?three/m.test(src0)) || /^[ \t]*#?[ \t]*@mode[ \t]+["']?webgl/m.test(src0)) return (await import('./spork_zero')).compileZero(abs, src0);   // SporkZero clásico (Canvas2D)
  if (/^[ \t]*import[ \t]+["'](q5|three)["']/m.test(stripped)) return (await import('./sketch')).compileSketch(abs, src0);       // q5 / three (+ p5sound)
  const errors: string[] = [], warnings: string[] = [];
  const nodes = await load(abs, new Set([abs]), errors, warnings, true);
  // bun{ use: "x.ts" } / python{ use: "x.py" }: se leen aquí (emitWeb no hace I/O)
  const files = new Map<string, string>();
  for (const n of nodes) {
    const m = (n.type === 'RawBun' || n.type === 'RawPython') && String(n.code ?? '').trim().match(/^use\s*[:=]\s*["']([^"']+)["']$/);
    if (m && await Bun.file(resolve(cwd, m[1])).exists()) files.set(m[1], await Bun.file(resolve(cwd, m[1])).text());
  }
  const meta = parseMeta(source ?? await Bun.file(abs).text(), basename(abs).replace(/\.spk$/, ''));
  const inlineWasm = process.env.SPORK_WASM_INLINE === '1';   // compilar wasm{}/wasmc{} dentro de la app: obsoleto, ahora un fichero #@wasm + import "wasm=x.wasm"
  if (!inlineWasm && /^[ \t]*wasmc?[ \t]*\{/m.test(src0.replace(/^[ \t]*#.*$/gm, '')) && !/wasm[ \t]*\{[ \t]*use\s*[:=]/.test(src0))
    warn('wasm{}/wasmc{} dentro de la app ya no se compila: crea un fichero #@wasm, ejecútalo una vez y usa import "wasm=nombre.wasm" (o SPORK_WASM_INLINE=1 para el modo antiguo)');
  const importBoot = takeWasm(nodes, ext?.assetsPrefix === '' ? './' : './assets/');
  const wasmBoot = importBoot ?? (inlineWasm ? (wasmBootFor(abs, src0, ext?.assetsPrefix === '' ? './' : './assets/') ?? await wasmcBootFor(abs, src0, ext?.assetsPrefix === '' ? './' : './assets/')) : undefined);
  const r = emitWeb(nodes, meta, { cwd, assetsPrefix: ext?.assetsPrefix, read: p => files.get(p) ?? null, serverless: /^[ \t]*#[ \t]*@kt\b/m.test(src0), wasmBoot });   // #@kt (APK): no hay Bun, load_server corre en el WebView
  // worker("x.htx") con ruta literal: se compila a assets/x.worker.js junto al .spk (archivo real, lo carga new Worker en la página)
  const wk = /\b(?:worker|pool)\(/.test(stripped) ? await (await import('./worker')).buildWorkers(abs, src0) : { errors: [], warnings: [] };
  return { ...r, nodes, errors: [...errors, ...r.errors, ...wk.errors], warnings: [...warnings, ...r.warnings, ...wk.warnings] };
}

// ── spork run (script) ──────────────────────────────────────────────────────

async function runBun(file: string): Promise<number> {
  const abs = resolve(file);
  const source = await Bun.file(abs).text();
  const { code, errors, warnings, lineMap } = await compile(abs);
  if (errors.length) { showErrors(errors, warnings, abs, source, code === '' && !lineMap.size ? 'parse' : 'emit'); return 1; }
  warnings.forEach(warn);

  // El .ts generado vive junto al fuente (archivo.spk → archivo.ts) y se conserva:
  // así Bun resuelve node_modules, import.meta.dir apunta a su carpeta y puedes inspeccionarlo.
  // Sin source map incrustado (base64): los errores de Bun se traducen a líneas del .spk con lineMap.
  const tmp = genPath(abs, '.ts');
  await Bun.write(tmp, code + '\n');
  const proc = Bun.spawn(['bun', 'run', tmp], { stdin: 'inherit', stdout: 'inherit', stderr: 'pipe', cwd: process.cwd(), windowsHide: true } as any);
  const onSig = () => { try { proc.kill(); } catch {} };
  process.on('SIGINT', onSig); process.on('SIGTERM', onSig);
  const [stderr, exit] = await Promise.all([new Response(proc.stderr).text(), proc.exited]);
  await rmGen(abs, tmp);
  if (exit === 0) { if (stderr) process.stderr.write(stderr); return 0; }
  const errs = translateRuntimeError(stderr, lineMap, abs, source.split('\n'));
  if (errs.length) console.error(formatErrors(errs, [], source.split('\n')));
  else process.stderr.write(stderr);
  if (isSpk(abs)) warn(`archivo generado para depurar: ${tmp}`);
  return exit;
}

// ── spork run (app visual) ──────────────────────────────────────────────────

async function findChrome(): Promise<string | null> {
  const w = process.platform === 'win32', env = process.env;
  const known = w ? [
    `${env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe']
    : process.platform === 'darwin' ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
    : [];
  for (const p of known) if (await Bun.file(p).exists()) return p;
  for (const n of ['google-chrome', 'chromium', 'chromium-browser', 'chrome', 'msedge']) { const p = Bun.which(n); if (p) return p; }
  return null;
}

async function b64(path: string): Promise<string> {
  const bytes = await Bun.file(path).bytes();
  let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** icono de la app: @icon, archivo.png/.ico, icon.png/.ico, favicon.png/.ico (junto al .spk). null si no tiene. */
export async function findIcon(abs: string, metaIcon: string): Promise<string | null> {
  const dir = dirname(abs), base = basename(abs).replace(/\.spk$/, '');
  for (const n of [metaIcon, `${base}.png`, `${base}.ico`, 'icon.png', 'icon.ico', 'favicon.png', 'favicon.ico'].filter(Boolean)) {
    const p = resolve(dir, n); if (await Bun.file(p).exists()) return p;
  }
  return null;
}

/** Icono por defecto: junto a spkui.exe (p. ej. C:\spork\spkui.ico). Sirve de icono de la ventana y de favicon cuando la app no tiene el suyo. */
async function defaultIcon(names: string[]): Promise<string | null> {
  const spkui = await findSpkui();
  if (!spkui) return null;
  for (const n of names) { const p = join(dirname(spkui), n); if (await Bun.file(p).exists()) return p; }
  return null;
}

async function withFavicon(html: string, icon: string | null): Promise<string> {
  icon ??= await defaultIcon(['spkui.ico', 'spkui.png']);                       // sin icono propio: el de spkui también como favicon (evita el 404 de /favicon.ico)
  if (!icon) return html.replace('<!--HEAD-->', `<link rel="icon" href="data:,">\n<!--HEAD-->`);   // sin icono: que el navegador no pida /favicon.ico (404)
  const mime = icon.endsWith('.ico') ? 'image/x-icon' : 'image/png';
  const data = mime === 'image/x-icon' ? Buffer.from(shrinkIco(new Uint8Array(await Bun.file(icon).arrayBuffer()))).toString('base64') : await b64(icon);
  return html.replace('<!--HEAD-->', `<link rel="icon" type="${mime}" href="data:${mime};base64,${data}">\n<!--HEAD-->`);
}

/** Como withFavicon, pero el icono va como archivo (assets/favicon.ico|png junto al HTML) y la página lo enlaza: sin base64 en el HTML. */
async function withFaviconFile(html: string, icon: string | null, outDir: string): Promise<string> {
  icon ??= await defaultIcon(['spkui.ico', 'spkui.png']);
  if (!icon) return html.replace('<!--HEAD-->', `<link rel="icon" href="data:,">\n<!--HEAD-->`);
  const isIco = icon.endsWith('.ico'), name = isIco ? 'favicon.ico' : 'favicon.png', mime = isIco ? 'image/x-icon' : 'image/png';
  mkdirSync(join(outDir, 'assets'), { recursive: true });
  await Bun.write(join(outDir, 'assets', name), isIco ? shrinkIco(new Uint8Array(await Bun.file(icon).arrayBuffer())) : Bun.file(icon));
  return html.replace('<!--HEAD-->', `<link rel="icon" type="${mime}" href="assets/${name}">\n<!--HEAD-->`);
}

/** Un .ico suele traer 256 px (la mayor parte del peso); como favicon basta con ≤ 48 px. Si algo no cuadra devuelve el original. */
function shrinkIco(b: Uint8Array): Uint8Array {
  try {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (dv.getUint16(0, true) !== 0 || dv.getUint16(2, true) !== 1) return b;
    const n = dv.getUint16(4, true), ents: { o: number; size: number; off: number }[] = [];
    for (let i = 0; i < n; i++) {
      const o = 6 + i * 16, w = b[o] || 256, size = dv.getUint32(o + 8, true), off = dv.getUint32(o + 12, true);
      if (off + size > b.length) return b;
      if (w <= 48) ents.push({ o, size, off });
    }
    if (!ents.length || ents.length === n) return b;
    const hdr = 6 + ents.length * 16, out = new Uint8Array(hdr + ents.reduce((a, e) => a + e.size, 0)), ov = new DataView(out.buffer);
    ov.setUint16(2, 1, true); ov.setUint16(4, ents.length, true);
    let pos = hdr;
    ents.forEach((e, i) => { const o = 6 + i * 16; out.set(b.subarray(e.o, e.o + 12), o); ov.setUint32(o + 12, pos, true); out.set(b.subarray(e.off, e.off + e.size), pos); pos += e.size; });
    return out;
  } catch { return b; }
}

/** Escribe archivo.backend.ts junto al fuente (se conserva, como archivo.ts) y lo arranca en este proceso. Devuelve el puerto WS. */
async function startBackend(abs: string, backend: string): Promise<number> {
  const file = genPath(abs, '.backend.ts');
  await Bun.write(file, backend);
  await import(file);
  await rmGen(abs, file);
  return (globalThis as any).__sporkWsPort as number;
}

/** Sirve el HTML en "/" y, si existen, los demás ficheros de `dir` (imágenes, etc.). */
function serve(dir: string, index: () => string | Promise<string>, port = 0, alias = '', extra: Record<string, string> = {}) {
  return Bun.serve({
    hostname: '127.0.0.1', port,
    async fetch(req) {
      const path = decodeURIComponent(new URL(req.url).pathname);
      if (path === '/' || path === '/index.html' || (alias && path === '/' + alias)) return new Response(await index(), { headers: { 'content-type': 'text/html; charset=utf-8' } });
      if (extra[path.slice(1)] !== undefined) return new Response(extra[path.slice(1)], { headers: { 'content-type': path.endsWith('.json') ? 'application/json' : path.endsWith('.js') ? 'text/javascript' : 'text/plain' } });
      const f = resolve(dir, '.' + path);
      if (f.startsWith(resolve(dir)) && await Bun.file(f).exists()) return new Response(Bun.file(f));
      return new Response('not found', { status: 404 });
    },
  });
}

/** spkui: junto a spork (o a bun/el ejecutable), en el directorio actual, en SPORK_SPKUI o en el PATH. */
async function findSpkui(): Promise<string | null> {
  // spkui (nombre actual) primero; spkui = nombre antiguo
  for (const name of ['spkui', 'vspk']) {
    const exe = process.platform === 'win32' ? name + '.exe' : name;
    for (const p of [Bun.env.SPORK_SPKUI, Bun.env.SPORK_SPKUI, join(dirname(process.execPath), exe), join(import.meta.dir, exe), join(process.cwd(), exe)])
      if (p && await Bun.file(p).exists()) return p;
    const w = Bun.which(name); if (w) return w;
  }
  return null;
}

/**
 * Abre la app en spkui con `spkui --config ventana.json` ({ file, title, width, height, icon }). El HTML ya está compilado AQUÍ
 * (con este compilador): spkui solo lo muestra, así no depende de ningún spork.exe/sporkc.js viejo y pone el icono de la ventana (tao).
 * Se escribe como archivo.html junto al .spk (para que carguen sus assets) y se conserva, igual que archivo.ts. Se usa --config y no `spkui app.spk` porque este
 * último solo abre ventana con `import "gui"`. Devuelve true si la ventana se usó y se cerró; false → usar Chrome.
 */
const isSpk = (f: string): boolean => /\.spk$/i.test(f);
/** Ruta del archivo generado junto al fuente. .spk → archivo.ext (se conserva). .htv/.htx → temporal oculto en la misma carpeta (se borra al terminar). */
const genPath = (abs: string, ext: string): string => isSpk(abs) ? abs.replace(/\.spk$/, '') + ext : join(dirname(abs), `.${basename(abs).replace(/\./g, '_')}.${process.pid}${ext}`);
async function rmGen(abs: string, file: string): Promise<void> { if (isSpk(abs)) return; try { (await import('fs')).unlinkSync(file); } catch {} }

/** Windows: trae al frente la ventana de un proceso recién lanzado (ShowWindow + TOPMOST/NOTOPMOST + SetForegroundWindow). Sin esperar y sin consola visible; si falla, no pasa nada. */
function bringToFront(pid: number, tmp: string): void {
  try {
    const ps = [
      'Add-Type -TypeDefinition @"',
      'using System; using System.Runtime.InteropServices;',
      'public class SporkFg {',
      '  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);',
      '  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);',
      '  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);',
      '}',
      '"@',
      `for ($i = 0; $i -lt 60; $i++) {`,
      `  $p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue`,
      `  if (-not $p) { break }`,
      `  if ($p.MainWindowHandle -ne 0) {`,
      `    $h = $p.MainWindowHandle`,
      `    [SporkFg]::ShowWindow($h, 9) | Out-Null`,
      `    [SporkFg]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 0x43) | Out-Null`,
      `    [SporkFg]::SetWindowPos($h, [IntPtr](-2), 0, 0, 0, 0, 0x43) | Out-Null`,
      `    [SporkFg]::SetForegroundWindow($h) | Out-Null`,
      `    break`,
      `  }`,
      `  Start-Sleep -Milliseconds 200`,
      `}`,
    ].join('\r\n');
    const f = join(tmp, `spork-fg-${pid}.ps1`);
    Bun.write(f, ps).then(() => {
      const c = Bun.spawn(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', f], { stdin: 'ignore', stdout: 'ignore', stderr: 'ignore', windowsHide: true } as any);
      c.exited.finally(() => { import('fs').then(fs => { try { fs.unlinkSync(f); } catch {} }); });
    }).catch(() => {});
  } catch {}
}

async function openInSpkui(abs: string, html: string, meta: { title: string; windowW: number; windowH: number }, icon: string | null, devtools: boolean): Promise<boolean> {
  const spkui = await findSpkui();
  if (!spkui) return false;
  const tmp = Bun.env.TEMP ?? Bun.env.TMPDIR ?? '/tmp';
  const page = isSpk(abs) ? abs.replace(/\.spk$/, '') + '.html' : abs, cfg = join(tmp, `spork-spkui-${process.pid}.json`);
  icon ??= await defaultIcon(['spkui.ico', 'spkui.png']);                       // sin icono propio: el de spkui
  await Bun.write(cfg, JSON.stringify({ file: page, title: meta.title, width: meta.windowW, height: meta.windowH, ...(icon ? { icon } : {}), ...(devtools ? { devtools: true } : {}) }));
  const t0 = Date.now();
  try {
    const p = Bun.spawn([spkui, '--config', cfg], { stdin: 'ignore', stdout: 'ignore', stderr: 'pipe', cwd: dirname(abs), windowsHide: true } as any);
    if (process.platform === 'win32') bringToFront(p.pid, tmp);   // la ventana nace detrás de la que tiene el foco (Windows no deja a un proceso en segundo plano robarlo)
    const [code, msg] = await Promise.all([p.exited, new Response(p.stderr).text()]);
    if (code === 0 || Date.now() - t0 > 3000) return true;                      // ventana usada y cerrada
    warn(`spkui terminó con código ${code} nada más abrir${msg.trim() ? `: ${msg.trim().split('\n')[0]}` : ''} — pruebo con Chrome`);
  } catch (e: any) { warn(`no se pudo lanzar spkui (${e?.message ?? e}) — pruebo con Chrome`); }
  finally { const fs = await import('fs'); try { fs.unlinkSync(cfg); } catch {} }
  return false;
}

/** Chrome en modo app (ventana sin barra); si no hay Chrome, el navegador por defecto. */
async function openWindow(url: string, meta: { title: string; windowW: number; windowH: number }): Promise<void> {
  const chrome = await findChrome();
  if (chrome) {
    const profile = `${Bun.env.TEMP ?? Bun.env.TMPDIR ?? '/tmp'}/spork-app-${meta.title.replace(/[^\w-]/g, '_')}`;
    const p = Bun.spawn([chrome, `--app=${url}`, `--window-size=${meta.windowW},${meta.windowH}`, '--no-first-run', '--disable-extensions', `--user-data-dir=${profile}`],
      { stdout: 'ignore', stderr: 'ignore', windowsHide: true } as any);
    await p.exited;
    return;
  }
  const opener = process.platform === 'win32' ? ['cmd', '/c', 'start', '', url] : process.platform === 'darwin' ? ['open', url] : ['xdg-open', url];
  Bun.spawn(opener, { stdout: 'ignore', stderr: 'ignore' });
  warn('spkui ni Chrome encontrados: abierto en el navegador (Ctrl+C para cerrar)');
  await new Promise(() => {});
}

async function runVisual(file: string, flags: string[], pwa: boolean): Promise<number> {
  const abs = resolve(file), dir = dirname(abs);
  if (!await ensureWasmPkg(abs, await Bun.file(abs).text())) return 1;
  const r = await compileVisual(abs, undefined, { assetsPrefix: 'assets/' });
  r.warnings.forEach(warn);
  if (r.errors.length) { r.errors.forEach(err); return 1; }
  const icon = await findIcon(abs, r.meta.icon);
  if (!pwa) for (const [name, text] of Object.entries(r.assets ?? {})) await Bun.write(join(dir, name), text);   // assets/spork.min.js|css junto al HTML

  const port = r.backend ? await startBackend(abs, r.backend) : 0;
  const html = (h: string) => h.replace(`window.__bunPort = ${WS_PLACEHOLDER}`, `window.__bunPort = ${port}`);

  if (pwa) {
    const out = abs.replace(/\.spk$/, '') + '_pwa';
    const files = genPwa(await withFavicon(r.html, icon), r.meta, !!icon, Object.keys(r.assets ?? {}));
    for (const [name, text] of Object.entries(files)) await Bun.write(join(out, name), name === 'index.html' ? html(text) : text);
    for (const [name, text] of Object.entries(r.assets ?? {})) await Bun.write(join(out, name), text);
    copyWasmAssets(abs, await Bun.file(abs).text(), out);
    if (icon) await Bun.write(join(out, 'icon.png'), Bun.file(icon));
    const srv = serve(out, () => Bun.file(join(out, 'index.html')).text());
    ok(`PWA generada en ${out}`);
    ok(`Sirviendo en http://localhost:${srv.port}  (instálala desde el navegador: "Instalar app")`);
    await openWindow(`http://localhost:${srv.port}`, r.meta);
    return 0;
  }

  const body = html(await withFaviconFile(r.html, icon, dir));
  await writeWasmServer(abs, body);
  if (isSpk(abs)) await Bun.write(abs.replace(/\.spk$/, '') + '.html', body);   // se conserva junto al .spk (como archivo.ts); .htv/.htx no generan copia
  // spkui primero (solo muestra el HTML ya compilado y pone el icono); Chrome y el navegador son el respaldo.
  // con wasm la página carga assets/*.js|wasm: necesita http (en file:// el navegador bloquea import/fetch). spkui ya sirve la carpeta por http
  // (start_asset_server, con el MIME de .wasm), así que va primero igual; el servidor propio y su consola oculta solo son el respaldo
  const needsHttp = r.html.includes('__spkWasmReady');
  if (!flags.includes('--chrome') && await openInSpkui(abs, body, r.meta, icon, flags.includes('--devtools'))) return 0;
  // Windows: la consola solo sirve de anfitriona del servidor → se relanza oculta (windowsHide) y esta se cierra.
  // `--console` o SPORK_DETACHED=1 lo evitan (útil para ver errores del servidor).
  if (process.platform === 'win32' && needsHttp && !flags.includes('--console') && !Bun.env.SPORK_DETACHED) {
    try {
      Bun.spawn([process.execPath, ...process.argv.slice(1)], { env: { ...process.env, SPORK_DETACHED: '1' }, detached: true, windowsHide: true, stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' }).unref();
      info('Servidor en segundo plano (se cierra al cerrar la ventana). Usa --console para verlo en esta consola.');
      return 0;
    } catch { /* si no se puede, sigue en esta consola */ }
  }
  const srv = serve(dir, () => body);
  await openWindow(`http://localhost:${srv.port}`, r.meta);
  return 0;
}

// ── spork run web / spork web / spork watch: HTML + servidor con live-reload ────
// Igual que el `run web` de siempre: genera archivo.html junto al fuente, lo sirve en el primer puerto libre
// desde 3001 (3000 lo usa Spork Studio) y recarga el navegador al guardar el .spk. No abre nada por sí solo
// (Studio lo muestra en su iframe); `--open` abre el navegador, `--port=N` fija el puerto.

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  ico: 'image/x-icon', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', mp4: 'video/mp4', webm: 'video/webm', woff2: 'font/woff2', woff: 'font/woff',
  ttf: 'font/ttf', json: 'application/json', js: 'application/javascript', mjs: 'application/javascript', css: 'text/css', wasm: 'application/wasm' };
const RELOAD_JS = `<script>
(function(){
  const es = new EventSource('/reload');
  es.onmessage = function(e) { if (e.data.trim() === 'reload') location.reload(); };
  es.onerror   = function()  { setTimeout(function(){ location.reload(); }, 1000); };
})();
</script>`;

async function web(file: string, flags: string[]): Promise<number> {
  const abs = resolve(file), dir = dirname(abs);
  if (!(await Bun.file(abs).exists())) { err(`No encontrado: ${abs}`); return 1; }
  const out = abs.replace(/\.spk$/, '') + '.html';
  let html = '', title = basename(abs), wsPort = 0, backendSrc: string | null = null;

  const build = async (): Promise<boolean> => {
    if (!await ensureWasmPkg(abs, await Bun.file(abs).text())) return false;
    const r = await compileVisual(abs, undefined, { assetsPrefix: 'assets/' });
    r.warnings.forEach(warn);
    if (r.errors.length) { r.errors.forEach(err); return false; }
    for (const [name, text] of Object.entries(r.assets ?? {})) await Bun.write(join(dir, name), text);   // assets/spork.min.js y .css junto al HTML
    title = r.meta.title;
    if (r.backend) {
      if (!wsPort) { wsPort = await startBackend(abs, r.backend); backendSrc = r.backend; }
      else if (r.backend !== backendSrc) { warn('el backend (bun{}/python{}) cambió: reinicia spork para aplicarlo'); }
    }
    html = (await withFaviconFile(r.html, await findIcon(abs, r.meta.icon), dir)).replace(`window.__bunPort = ${WS_PLACEHOLDER}`, `window.__bunPort = ${wsPort}`);
    await writeWasmServer(abs, html);
    if (isSpk(abs)) await Bun.write(out, html);                              // solo .spk deja archivo.html junto al fuente
    return true;
  };
  if (!await build()) return 1;

  const clients = new Set<ReadableStreamDefaultController>();
  const handler = async (req: Request): Promise<Response> => {
    const path = decodeURIComponent(new URL(req.url).pathname);
    if (path === '/reload') {
      let c!: ReadableStreamDefaultController;
      return new Response(new ReadableStream({ start(x) { c = x; clients.add(c); }, cancel() { clients.delete(c); } }),
        { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' } });
    }
    if (path === '/' || path === '/index.html' || path === '/' + basename(out))
      return new Response(html.replace('</body>', RELOAD_JS + '\n</body>'), { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    const f = resolve(dir, '.' + path);                        // imágenes, audio, etc. junto al .spk
    if (f.startsWith(dir) && await Bun.file(f).exists()) {
      const mime = MIME[f.split('.').pop()!.toLowerCase()];
      return new Response(Bun.file(f), mime ? { headers: { 'Content-Type': mime } } : undefined);
    }
    return new Response('not found', { status: 404 });
  };
  const want = Number(flags.find(f => f.startsWith('--port='))?.slice(7)) || 0;
  let srv: ReturnType<typeof Bun.serve> | undefined;
  for (const p of want ? [want] : Array.from({ length: 50 }, (_, i) => 3001 + i)) {
    try { srv = Bun.serve({ hostname: '127.0.0.1', port: p, idleTimeout: 0, fetch: handler }); break; } catch {}
  }
  if (!srv) { err(want ? `puerto ${want} ocupado` : 'no hay puerto libre entre 3001 y 3050'); return 1; }
  const url = `http://localhost:${srv.port}`;
  ok(`Servidor en ${C.cyan}${url}${C.reset}`);
  console.log(`ℹ HTML generado en ${C.cyan}${out}${C.reset}\nCtrl+C para detener\n`);
  if (flags.includes('--open')) Bun.spawn(process.platform === 'win32' ? ['cmd', '/c', 'start', '', url] : process.platform === 'darwin' ? ['open', url] : ['xdg-open', url], { stdout: 'ignore', stderr: 'ignore' });

  // live-reload: vigila el .spk (y recompila al guardar)
  let last = Bun.file(abs).lastModified;
  setInterval(async () => {
    const m = Bun.file(abs).lastModified;
    if (m === last) return;
    last = m;
    console.log(`\n${C.cyan}⟳ Cambio detectado — recompilando...${C.reset}`);
    if (!await build()) return;
    ok('Recargado ⟳');
    for (const c of clients) { try { c.enqueue('data: reload\n\n'); } catch { clients.delete(c); } }
  }, 300);
  await new Promise(() => {});
  return 0;
}

// ── Modos internos para spkui ────────────────────────────────────────────────

async function printHtml(file: string): Promise<number> {
  const abs = resolve(file);
  const r = await compileVisual(abs);
  r.warnings.forEach(warn);                                                   // stderr: p. ej. 'import "q5": lib no encontrada' (stdout es solo el HTML)
  if (r.errors.length) { r.errors.forEach(err); return 1; }
  await Bun.write(Bun.stdout, await withFavicon(r.html, await findIcon(abs, r.meta.icon)));
  return 0;
}

async function runWs(file: string): Promise<number> {
  const abs = resolve(file);
  const r = await compileVisual(abs);
  if (r.errors.length) { r.errors.forEach(e => Bun.write(Bun.stderr, e + '\n')); return 1; }
  if (!r.backend) { await Bun.write(Bun.stderr, 'WS_PORT=0\n'); return 0; }   // sin backend: spkui no abre WS
  await startBackend(abs, r.backend);                                          // imprime WS_PORT=<n> en stderr
  await new Promise(() => {});                                                // vivo hasta que spkui lo mate
  return 0;
}

// ── Dispatch ────────────────────────────────────────────────────────────────

/** Verificación de tipos (checker.ts, solo análisis): error en #@rs/#@kt/#@wasi/#@wasm/#@dex, aviso resumido en Bun/web.
 *  `--check` muestra todos los problemas y no ejecuta; `--no-check` se la salta. Devuelve un código de salida si hay que parar, o null. */
async function typeCheck(abs: string, source: string, target: Target, visual: boolean, flags: string[]): Promise<number | null> {
  if (flags.includes('--no-check')) return null;
  const only = flags.includes('--check');
  const errs: string[] = [], warns: string[] = [];
  let nodes: any[];
  try { nodes = (await load(abs, new Set([abs]), errs, warns, visual)).filter(n => !n.__lib); } catch { return null; }
  if (errs.length) return null;   // los errores de sintaxis los da el compilador del target
  // #@rs-spk / #@rust-spk compilan por la ruta tipada (rs_typed.ts) salvo `# TYPED: false`
  const typedRs = (/^\s*#\s*@(rs-spk|rust-spk)\b/im.test(source) && !/^\s*#\s*TYPED:\s*false\b/im.test(source)) || /^\s*#\s*TYPED:\s*true\b/im.test(source);
  const { issues } = checkTypes(nodes, { typed: typedRs });
  const base = basename(abs);
  if (!issues.length) { if (only) { console.error(`${C.green ?? ''}✔${C.reset} ${base}: sin problemas de tipos`); return 0; } return null; }
  // #@rs-spk / #@wasi-spk / #@wasm-spk sin `# TYPED: true` compilan con Any (dinámico): los tipos solo avisan, no paran.
  const dynSpk = /^\s*#\s*@(rs-spk|rust-spk|wasi-spk|wasm-spk)\b/im.test(source) && !typedRs;
  // #@kt sin `import web` = Kotlin JVM: el emisor trata lo no deducible como dinámico (Any?), así que los tipos no paran la compilación.
  const ktJvm = target === 'kt' && !/^\s*import\s+["']?web["']?\s*$/m.test(source);
  const strict = ['rs', 'kt', 'wasi', 'wasm', 'dex'].includes(target) && !dynSpk && !ktJvm;
  if (strict || only) {
    const lines = source.split('\n');
    const list = issues.map(i => sporkError('type', i.message, { file: base, line: i.line, source: i.line ? lines[i.line - 1] : undefined, hint: i.hint }));
    console.error(formatErrors(list, [], lines));
    console.error(`\n${issues.length} problema(s) de tipos${strict ? ' — con #@' + target + ' los tipos deben cuadrar (--no-check para saltarlo)' : ''}`);
    return 1;
  }
  // SporkZero (import "zero" / @mode webgl|three) es código dinámico sobre un runtime JS (hashes de opciones, e.target…): sin aviso de tipos (solo con --check)
  const zeroDyn = /^[ \t]*import[ \t]+["']zero["']/m.test(source) || /^[ \t]*#?[ \t]*@mode[ \t]+["']?(webgl|three)/m.test(source);
  if (ktJvm || dynSpk || zeroDyn) return null;   // Kotlin JVM y rs/wasi/wasm-spk dinámicos: lo no tipado va como Any, sin aviso (solo con --check)
  warn(`${issues.length} aviso(s) de tipos — 'spork run --check ${base}' para verlos`);
  return null;
}

/** `spork run x.wasm [args…] [-- args…]`: ejecuta un módulo WASI ya compilado. wasmtime/wasmer con `--dir=.` (si no, WASI no ve ningún archivo:
 *  "f_read error: No such file (os error 44)"); sin ellos, Bun/Node WASI con el directorio actual montado como ".". */
async function runWasmFile(abs: string, fileArg: string): Promise<number> {
  const raw = process.argv.slice(2);
  const fi = raw.findIndex(a => a === fileArg || resolve(a) === abs);
  const after = fi >= 0 ? raw.slice(fi + 1) : [];
  const dd = after.indexOf('--');
  const progArgs = dd >= 0 ? [...after.slice(0, dd).filter(a => !a.startsWith('--')), ...after.slice(dd + 1)] : after.filter(a => !a.startsWith('--'));
  for (const rt of ['wasmtime', 'wasmer']) {
    try {
      if (Bun.spawnSync([rt, '--version'], { stdout: 'pipe', stderr: 'pipe' }).exitCode !== 0) continue;
      const cmd = rt === 'wasmtime' ? [rt, '--dir=.', abs, ...progArgs] : [rt, 'run', '--dir=.', abs, ...progArgs];   // sin `--`: tras el módulo, todo va al programa (igual que runWasi)
      return await Bun.spawn(cmd, { stdin: 'inherit', stdout: 'inherit', stderr: 'inherit', cwd: process.cwd() }).exited;
    } catch {}
  }
  // Respaldo: WASI de Bun/Node con el directorio actual preabierto
  const tmp = join(dirname(abs), '.spork_runwasm.mjs');
  await Bun.write(tmp, `import { WASI } from 'node:wasi'; import { readFileSync } from 'node:fs';
const [,, wasmPath, ...args] = process.argv;
const wasi = new WASI({ version: 'preview1', args: [wasmPath, ...args], env: process.env, preopens: { '.': process.cwd() }, returnOnExit: true });
const mod = await WebAssembly.compile(readFileSync(wasmPath));
const inst = await WebAssembly.instantiate(mod, { wasi_snapshot_preview1: wasi.wasiImport });
process.exit(wasi.start(inst) ?? 0);
`);
  try { return await Bun.spawn([process.execPath, 'run', tmp, abs, ...progArgs], { stdin: 'inherit', stdout: 'inherit', stderr: 'inherit', cwd: process.cwd() }).exited; }
  finally { try { require('node:fs').rmSync(tmp); } catch {} }
}

/** `spork run x.js|x.ts [args…]`: ejecuta el script con Bun, sin compilar nada (no es Spork). Argumentos tras el archivo, o tras `--`.
 *  Sin consola propia en Windows (windowsHide): al abrirlo con doble clic / «Abrir con» no sale una ventana negra detrás. */
async function runScriptFile(abs: string, fileArg: string): Promise<number> {
  const raw = process.argv.slice(2);
  const fi = raw.findIndex(a => a === fileArg || resolve(a) === abs);
  const after = fi >= 0 ? raw.slice(fi + 1) : [];
  const dd = after.indexOf('--');
  const progArgs = dd >= 0 ? [...after.slice(0, dd).filter(a => !a.startsWith('--')), ...after.slice(dd + 1)] : after.filter(a => !a.startsWith('--'));
  const bun = Bun.which('bun');
  if (!bun) { err('No se encontró `bun` en el PATH: hace falta para ejecutar .js/.ts'); return 1; }
  const proc = Bun.spawn([bun, 'run', abs, ...progArgs], { stdin: 'inherit', stdout: 'inherit', stderr: 'inherit', cwd: process.cwd(), windowsHide: true } as any);
  const onSig = () => { try { proc.kill(); } catch {} };
  process.on('SIGINT', onSig); process.on('SIGTERM', onSig);
  return await proc.exited;
}

async function run(file: string, flags: string[]): Promise<number> {
  const abs = resolve(file);
  // Guarda anti-recursión: si algo (spkui, un .cmd, un .spk con spawn/run) vuelve a llamar a `spork run` en cadena, se corta aquí.
  const depth = Number(process.env.SPORK_RUN_DEPTH ?? 0);
  if (depth >= 3) {
    err(`Recursión detectada: 'spork run' se está relanzando a sí mismo (nivel ${depth}). Se aborta para no abrir ventanas sin fin.`);
    console.error(`  archivo: ${abs}\n  argv: ${JSON.stringify(process.argv)}\n  execPath: ${process.execPath}\n  (revisa spkui, spork.cmd/.bat en el PATH o llamadas a spork desde el .spk)`);
    return 1;
  }
  process.env.SPORK_RUN_DEPTH = String(depth + 1);   // los procesos hijos (spkui, bun run, …) lo heredan
  if (!(await Bun.file(abs).exists())) { err(`No encontrado: ${abs}`); return 1; }
  if (/\.(m?js|cjs|m?ts|cts)$/i.test(abs)) return runScriptFile(abs, file);   // .js/.ts: script de Bun tal cual (no es Spork)
  if (/\.wasm$/i.test(abs)) return runWasmFile(abs, file);   // módulo WASI ya compilado: se ejecuta con acceso al directorio actual
  const source = await Bun.file(abs).text();
  // .html/.htm (o un .spk que en realidad contiene HTML): no es Spork → se abre tal cual en spkui (sin compilar)
  if (/\.html?$/i.test(abs) || (isSpk(abs) && /^\s*(<!doctype\s+html|<html[\s>])/i.test(source))) {
    const title = source.match(/<title>([^<]*)<\/title>/i)?.[1]?.trim() || basename(abs).replace(/\.[^.]+$/, '');
    const meta = { title, windowW: 1024, windowH: 720 };
    if (isSpk(abs)) await Bun.write(abs.replace(/\.spk$/i, '.html'), source);
    if (await openInSpkui(isSpk(abs) ? abs.replace(/\.spk$/i, '.html') : abs, source, meta, null, flags.includes('--devtools'))) return 0;
    await openWindow('file:///' + abs.replace(/\\/g, '/'), meta);
    return 0;
  }
  // --target=rs|kt|dex: compila el mismo .spk para otro target sin tocar su cabecera (p. ej. el .exe para el PC y el .dex para Android)
  const ovr = flags.find(f => /^--target=(rs|kt|dex)$/.test(f))?.slice(9) as Target | undefined;
  const target = ovr ?? detectTarget(source);
  // .htx y .htv = web/visual SIEMPRE (el cálculo nativo va en un exe aparte que la página lanza); en .spk el import decide
  const visual = /\.(htx|htv)$/i.test(abs) || isVisual(source, dirname(abs));
  if (Bun.env.SPORK_DEBUG) console.error(`[spork] ${import.meta.path} · target=${target} · visual=${visual} · ${abs}`);
  // Rust nativo (#@rs / #@wasi / #@wasm sin rust{}): el fichero es Rust, no Spork → sin verificador de tipos de Spork
  const nativeRust = target === 'rsn' || target === 'wasin' || target === 'py' || (target === 'wasmn' && !/\brust\s*\{/.test(source));
  const tgt: Target = target === 'wasmn' ? 'wasm' : target;
  if (target !== 'worker' && !nativeRust) { const tc = await typeCheck(abs, source, tgt, visual, flags); if (tc !== null) return tc; }
  if (target === 'worker') return (await import('./worker')).runWorker(file, flags);
  if (target === 'pwa') return visual ? runVisual(file, flags, true) : (err('#@pwa necesita una app visual (app / page)'), 1);
  if (target === 'bun') return visual ? runVisual(file, flags, false) : runBun(file);
  // `import "spkui"`: el código corre FUERA del WebView (Rust de consola) y spkui solo es la ventana → no es el camino wry
  const usesSpkui = /^[ \t]*import[ \t]+["'](?:spkui|vspk)(\.spk)?["']/m.test(source);
  if (target === 'rs' && visual && !usesSpkui) {   // app visual + #@rs → ventana nativa Rust (wry/tao)
    try { await (await import('./emitter_gui_rs')).runGuiRust(file, process.cwd(), flags); return 0; }
    catch (e: any) { if (String(e?.message).includes('Cannot find module')) { err('target #@rs visual: falta emitter_gui_rs.ts junto a spork.ts'); return 1; } throw e; }
  }
  if (target === 'py') return (await import('./spork_native_py')).runPythonNative(file, process.cwd());
  if (target === 'rsn') { await (await import('./spork_native_rs')).runRustNative(file, process.cwd()); return 0; }
  if (target === 'wasin') { const w = await import('./spork_wasi'); await (await import('./spork_native_rs')).runWasiNative(file, process.cwd(), w.ensureWasiTarget()); return 0; }
  if (target === 'wasm') return runWasmTarget(abs, false);
  if (target === 'wasmn') return runWasmTarget(abs, true);
  if (target === 'dex') {   // #@dex: módulo Kotlin como .dex para proc() en Android (kotlinc + d8)
    try { await (await import('./spork_kt')).runDexTarget(file, process.cwd()); return 0; }
    catch (e: any) { if (String(e?.message).includes('Cannot find module')) { err('target #@dex: falta spork_kt.ts'); return 1; } throw e; }
  }
  const mod = { kt: './spork_kt', rs: './spork_rs', wasi: './spork_wasi' }[target];
  try {
    // imports con literal (no con variable): así `bun build --compile` incluye el target dentro del ejecutable
    const m: any = target === 'kt' ? await import('./spork_kt') : target === 'rs' ? await import('./spork_rs') : await import('./spork_wasi');
    await (target === 'kt' ? m.runKtTarget : target === 'rs' ? m.runRust : m.runWasi)(file, process.cwd());
    return 0;
  } catch (e: any) {
    if (String(e?.message).includes('Cannot find module')) { err(`target #@${target}: no se pudo cargar un módulo (${mod}.ts o algo que importa): ${String(e?.message).split('\n')[0]}`); return 1; }
    throw e;
  }
}


/** #@wasm: el .spk entero es el cuerpo de un wasmc{} (rust{} dentro equivale a wasm{ rust{} }). Se compila una vez con cargo y deja
 *  assets/<nombre>.wasm (+ .wasm.json, .wasm.js); las apps lo usan con import "wasm=<nombre>.wasm". */
async function runWasmTarget(abs: string, native = false): Promise<number> {
  if (!isSpk(abs)) { err('#@wasm solo en ficheros .spk'); return 1; }
  const src = await Bun.file(abs).text();
  let body = src.split('\n').map(l => /^\s*#(?![\[!])/.test(l) ? '' : l).join('\n');   // quita la cabecera #@wasm y comentarios, pero NO atributos Rust (#[wasm_bindgen], #![…])
  let crateDecls = '';
  if (native && !/\brust\s*\{/.test(body)) {
    // #@wasm nativo: el fichero entero es Rust con wasm-bindgen → equivale a rust { … }; los @crate van antes del bloque
    body = body.replace(/@crate\s+"[^"]+"\s*\{[^}]*\}|^[ \t]*@crate\s+"[^"]+"\s+"[^"]+"[ \t]*$/gms, d => { crateDecls += d.trim() + '\n'; return ''; });
    body = 'rust {\n' + body + '\n}';
  }
  const name = basename(abs).replace(/\.spk$/, '').replace(/[-_.]wasm$/i, ''), dir = dirname(abs);   // ajedrez-wasm.spk → «ajedrez» (el sufijo wasm sobra)
  const out = join(dir, 'assets');
  const tmpBase = join(dir, '__tmp_' + name + (/\brust\s*\{/.test(body) ? '_wasm' : '_wasmc')), tmpSpk = tmpBase + '.spk';
  const cleanup = () => { for (const f of [tmpSpk, tmpBase + '.wasm', tmpBase + '.wasm.json', tmpBase + '.wasm.js']) try { rmSync(f); } catch {} };
  if (/\brust\s*\{/.test(body)) {
    // rust{} = wasm{ rust{} }: Rust con wasm-bindgen → wasm-pack → assets/<nombre>.wasm + <nombre>.js (pegamento ES) + <nombre>.wasm.json
    const { compileWasm } = await import('./spork_rs');
    const pkgDir = join(dir, 'wasm_out', 'pkg');
    try { rmSync(pkgDir, { recursive: true, force: true }); } catch {}
    await Bun.write(tmpSpk, '#@rs-spk\n' + crateDecls + 'wasm {\n' + body + '\n}\n');
    info(`#@wasm ${name} — compilando con wasm-pack (wasm-bindgen)...`);
    try { await compileWasm(tmpSpk, dir); } catch (e: any) { err('No se pudo compilar: ' + (e?.message ?? e)); }
    const f = wasmPkgFiles(tmpSpk);
    cleanup();
    if (!f) { err('No se generó el pkg (¿está instalado wasm-pack?: cargo install wasm-pack)'); return 1; }
    const glue = readFileSync(join(f.dir, f.js), 'utf8'), exports: string[] = [];
    for (const m of glue.matchAll(/^export\s+(?:async\s+)?(?:function\*?|class)\s+(\w+)/gm)) if (m[1] !== 'initSync') exports.push(m[1]);
    mkdirSync(out, { recursive: true });
    copyFileSync(join(f.dir, f.wasm), join(out, name + '.wasm'));
    copyFileSync(join(f.dir, f.js), join(out, name + '.wasm.js'));
    await Bun.write(join(out, name + '.wasm.json'), JSON.stringify({ kind: 'bindgen', glue: name + '.wasm.js', module: name + '.wasm', exports }, null, 2));
    info(`✓ assets/${name}.wasm (+ ${name}.wasm.js) — exporta: ${exports.join(', ') || '(nada)'} — úsalo con: import "wasm=${name}"`);
    return 0;
  }
  // sin rust{}: el .spk entero es un wasmc{} (Spork → Rust puro → .wasm sin wasm-bindgen)
  const { compileWasmc } = await import('./spork_rs');
  await Bun.write(tmpSpk, '#@rs-spk\nwasmc {\n' + body + '\n}\n');
  info(`#@wasm ${name} — compilando a .wasm (cargo, wasm32-unknown-unknown)...`);
  try { await compileWasmc(basename(tmpSpk), dir); } catch (e: any) { err('No se pudo compilar: ' + (e?.message ?? e)); }
  if (!existsSync(tmpBase + '.wasm') || !existsSync(tmpBase + '.wasm.json')) { err('No se generó el .wasm (¿cargo y el target wasm32-unknown-unknown?)'); cleanup(); return 1; }
  mkdirSync(out, { recursive: true });
  copyFileSync(tmpBase + '.wasm', join(out, name + '.wasm'));
  const meta = JSON.parse(readFileSync(tmpBase + '.wasm.json', 'utf8')); meta.module = name + '.wasm';
  await Bun.write(join(out, name + '.wasm.json'), JSON.stringify(meta, null, 2));
  cleanup();
  if (!(meta.exports ?? []).length) warn('el módulo no exporta ninguna función (¿falta `fn` pública o rust{} con #[wasm_bindgen]?)');
  info(`✓ assets/${name}.wasm — úsalo con: import "wasm=${name}"`);
  return 0;
}

// ── --print-bundle: lo que necesita `spork pack` (en Rust) para armar el .wsk ───────────
// Imprime un JSON: html (runtime enlazado en assets/, icono como archivo), assets {ruta: texto}, backend (bun{}/load_server{}),
// icon {name, b64} y files (rutas relativas al .spk: las que referencia la página + assets/ + pkg/). El ZIP lo escribe spork.exe.

function walkFiles(root: string, rel = ''): string[] {
  const out: string[] = [];
  for (const n of readdirSync(join(root, rel))) {
    if (n.startsWith('.') || n === 'node_modules') continue;
    const r = rel ? rel + '/' + n : n;
    statSync(join(root, r)).isDirectory() ? out.push(...walkFiles(root, r)) : out.push(r);
  }
  return out;
}

async function printBundle(file: string): Promise<number> {
  const abs = resolve(file), dir = dirname(abs);
  if (!(await Bun.file(abs).exists())) { err(`No encontrado: ${abs}`); return 1; }
  const src = await Bun.file(abs).text();
  if (!await ensureWasmPkg(abs, src)) return 1;
  const r = await compileVisual(abs, undefined, { assetsPrefix: 'assets/' });
  r.warnings.forEach(warn);
  if (r.errors.length) { r.errors.forEach(err); return 1; }
  const icon = await findIcon(abs, r.meta.icon) ?? await defaultIcon(['spkui.ico', 'spkui.png']);
  let html = r.html, iconOut: { name: string; b64: string } | null = null;
  if (icon) {
    const isIco = icon.endsWith('.ico'), name = isIco ? 'favicon.ico' : 'favicon.png', mime = isIco ? 'image/x-icon' : 'image/png';
    const bytes = isIco ? shrinkIco(new Uint8Array(await Bun.file(icon).arrayBuffer())) : new Uint8Array(await Bun.file(icon).arrayBuffer());
    iconOut = { name: 'assets/' + name, b64: Buffer.from(bytes).toString('base64') };
    html = html.replace('<!--HEAD-->', `<link rel="icon" type="${mime}" href="assets/${name}">\n<!--HEAD-->`);
  } else html = html.replace('<!--HEAD-->', `<link rel="icon" href="data:,">\n<!--HEAD-->`);
  html = html.replace(`window.__bunPort = ${WS_PLACEHOLDER}`, 'window.__bunPort = 0');
  const local = new Set<string>();
  for (const m of html.matchAll(/(?:src|href)=["']([^"'#?]+)["']/g)) {
    const u = decodeURIComponent(m[1]);
    if (/^([a-z]+:|\/\/|\/)/i.test(u) || u.includes('..')) continue;
    local.add(u);
  }
  for (const root of ['assets', 'pkg']) if (existsSync(join(dir, root))) for (const f of walkFiles(dir, root)) local.add(f);
  const files = [...local].filter(u => { const f = resolve(dir, u); return f.startsWith(dir) && existsSync(f) && statSync(f).isFile() && !(r.assets ?? {})[u] && u !== iconOut?.name; });
  await Bun.write(Bun.stdout, JSON.stringify({ html, assets: r.assets ?? {}, backend: r.backend ?? null, icon: iconOut, files }));
  return 0;
}

/** `spork fmt archivo.spk... [--check] [--stdout]`: formato canónico; la lógica (y sus comprobaciones de seguridad) vive en el core. */
function fmtCmd(files: string[], flags: string[]): number {
  const only = flags.includes('--check'), toStdout = flags.includes('--stdout');
  if (!files.length) { err('Falta el archivo: spork fmt archivo.spk [--check] [--stdout]'); return 1; }
  let bad = 0, pending = 0;
  for (const f of files) {
    const abs = resolve(f);
    if (!existsSync(abs)) { err(`No existe: ${f}`); bad++; continue; }
    const src = readFileSync(abs, 'utf8');
    const r = formatSporkSource(src);
    if (!r.ok) { warn(`${f}: no se formatea (${r.reason})`); bad++; continue; }
    if (toStdout) { process.stdout.write(r.text); continue; }
    if (!r.changed) continue;
    if (only) { console.log(`${f}: necesita formato`); pending++; continue; }
    writeFileSync(abs, r.text); console.log(`${f}: formateado`);
  }
  return bad || pending ? 1 : 0;
}

const HELP = `${C.cyan}spork${C.reset} — lenguaje Spork

  spork run archivo.spk      compila y ejecuta
                             · script       → Bun
                             · app visual   → ventana spkui; si no, Chrome --app; si no, el navegador (--chrome fuerza Chrome)
  spork fmt archivo.spk      formatea (--check solo comprueba, --stdout imprime); no toca el archivo si no es seguro
  spork run web archivo.spk  app visual → archivo.html + servidor (desde :3001) con live-reload
  (también: spork web, spork watch)   --open abre el navegador, --port=N

Cabeceras de target (primeras líneas de comentario del .spk):
  #@kt   Kotlin   #@rs   Rust nativo (a mano)   #@py   Python nativo (a mano, #uv paquetes)   #@wasi   Rust nativo → WASI   #@wasm   Rust nativo → módulo .wasm en assets/   #@rs-spk / #@wasi-spk / #@wasm-spk   Spork compilado a Rust   #@pwa   app visual como PWA
  #@worker   Web Worker (assets/x.worker.js); se usa con worker("x.htx") desde una app visual

by @uno_u_dos  ·  x.com/uno_u_dos  ·  github.com/unoudos
`;

// OJO: main() NO se espera (sin `await` a nivel superior). Con TLA, el módulo seguiría "evaluándose" mientras corre main, y los
// `await import('./sketch' | './spork_zero' | …)` — que importan de vuelta './spork' — se quedaban esperando para siempre
// en el bundle (sporkc.js dentro de spork.exe): spkui veía spork.exe colgado y nunca abría la ventana de un .htv con q5/pixi.
async function main(): Promise<number> {
  const [cmd, ...args] = process.argv.slice(2);
  // Los flags (--check, --no-check, --target=…, --port=…) valen en cualquier posición: `spork run --check x.spk` = `spork run x.spk --check`
  const norm = cmd === 'run' || cmd === 'web' || cmd === 'watch';
  const [file, ...rest0] = norm ? args.filter(a => !a.startsWith('--')) : args;
  const rest = norm ? [...rest0, ...args.filter(a => a.startsWith('--'))] : rest0;
  if (cmd === '--print-html' && file) return printHtml(file);
  if (cmd === '--run-ws' && file) return runWs(file);
  if (cmd === '--print-bundle' && file) return printBundle(file);
  if ((cmd === 'web' || cmd === 'watch') && file) return web(file, rest);
  if (cmd === 'check') return (await import('./spork_check')).checkCmd([file, ...rest].filter(a => a && !a.startsWith('--')), [file, ...rest].filter(a => a?.startsWith('--')));
  if (cmd === 'fmt') return fmtCmd([file, ...rest].filter(a => a && !a.startsWith('--')), [file, ...rest].filter(a => a?.startsWith('--')));
  if (cmd === 'run' && file === 'web' && rest[0]) return web(rest[0], rest.slice(1));
  if (cmd === 'run' && file === 'gui' && rest[0]) return run(rest[0], rest.slice(1));
  if (cmd === 'run' && file) return run(file, rest);
  if (cmd === 'run') { err('Falta el archivo'); return 1; }
  // «Abrir con → spork.exe» / doble clic: Windows pasa solo la ruta → equivale a `spork run <ruta>`
  if (cmd && !cmd.startsWith('-') && (await Bun.file(resolve(cmd)).exists())) return run(cmd, args);
  console.log(HELP);
  return cmd && cmd !== 'help' && cmd !== '--help' && cmd !== '-h' ? 1 : 0;
}

if (import.meta.main) main().then(c => process.exit(c), e => { console.error(e?.stack ?? e); process.exit(1); });
