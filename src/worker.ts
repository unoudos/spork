// worker.ts — cabecera `#@worker`: un .htx / .spk que se compila a un Web Worker (archivo real assets/<nombre>.worker.js).
//
//   #@worker
//   on_message(fn(m) { send(m * 2) })      ← send(x) y on_message(fn) hablan con la página; print() sale en la página
//
//   En la app (import "web"):   val w = worker("calc.htx")      → lee assets/calc.worker.js (lo genera el compilador)
//                               w.on_message(fn(r) { print r })    w.send(21)    w.close()
//
// · `spork run calc.htx` (con #@worker): compila, deja assets/calc.worker.js y lo prueba en consola con un Worker de Bun
//   (cada línea de stdin → un mensaje; send() se muestra como `◂ valor`). Termina solo cuando el worker queda ocioso.
// · `import "https://…"` o `import "x.js"` dentro de un worker → importScripts (síncrono, antes del programa; un .js relativo se resuelve junto al worker, en assets/). En la consola de Bun no existe
//   importScripts: ahí solo se prueba lo que no dependa de librerías externas.
// · `worker("x.wasm")` (desde la página): worker genérico que carga x.wasm + x.wasm.json (de `spork compile wasmc`); `await w.call("suma", 2, 3)`.
// · Un worker no tiene DOM ni teclado: input(), download(), html{} y document/window/localStorage son error de compilación.
import './host_bun';
import './assets_bun';   // registran el Host y los assets de Bun antes de cargar core/ (antes lo hacían los puentes lexer.ts, parser.ts…)
import { load } from './spork';
import { emitJs } from './core/emitter_js';
import { dirname, resolve, join, basename } from 'path';
import { existsSync, mkdirSync } from 'fs';
import { pathToFileURL } from 'url';

const C = { red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', cyan: '\x1b[36m', reset: '\x1b[0m' };
const err  = (m: string) => console.error(`${C.red}✘${C.reset} ${m}`);
const warn = (m: string) => console.error(`${C.yellow}⚠${C.reset} ${m}`);
const ok   = (m: string) => console.log(`${C.green}✔${C.reset} ${m}`);

/** Runtime del worker: mismo contrato `__spkWeb` que WEB_RUNTIME (lo usa el código que emite emitJs en modo web), pero hablando por postMessage. */
export const WORKER_RUNTIME = String.raw`const __spkWeb = (() => {
  const mem = new Map();
  const str = x => typeof x === 'string' ? x : (x !== null && typeof x === 'object'
    ? (() => { try { return JSON.stringify(x, (_, v) => typeof v === 'bigint' ? String(v) : v); } catch { return String(x); } })() : String(x));
  const post = m => self.postMessage(m);
  let handler = null, got = 0, inflight = 0, up = false;
  const queue = [];
  // 'idle' (n = mensajes recibidos): programa arrancado, sin manejadores en curso y cola vacía. Solo lo usa la consola de pruebas.
  const idle = () => { if (up && !inflight && !queue.length) post({ t: 'idle', n: got }); };
  const run = d => { inflight++; let r; try { r = handler(d); } catch (e) { W.fail(e); }
    Promise.resolve(r).catch(W.fail).finally(() => { inflight--; idle(); }); };
  self.onmessage = e => { got++; handler ? run(e.data) : queue.push(e.data); };   // lo que llega antes de on_message() se guarda
  const W = {
    print: (...a) => post({ t: 'out', s: a.map(str).join(' ') }),
    write: s => post({ t: 'w', s: String(s) }),
    err: s => post({ t: 'err', s: String(s) }),
    fail: e => post({ t: 'fail', s: String((e && e.stack) || e) }),
    clear: () => post({ t: 'clear' }),
    exit: c => { post({ t: 'exit', c: c == null ? 0 : c }); self.close(); throw new Error('exit(' + (c == null ? 0 : c) + ')'); },
    nope: n => { throw new Error(n + '() no existe en un worker'); },
    send: x => post({ t: 'msg', d: x }),
    onMessage: f => { handler = f; while (queue.length) run(queue.shift()); return f; },
    booted: () => { up = true; if (!handler) queue.length = 0; idle(); },
    bootFail: e => { W.fail(e); W.booted(); },
    input: () => W.nope('input'), save: () => W.nope('download'), download: () => W.nope('download'), worker: () => W.nope('worker'), pool: () => W.nope('pool'),
    fread: p => { if (!mem.has(p)) throw new Error('f_read: no existe ' + p); return mem.get(p); },
    fwrite: (p, v) => { mem.set(p, str(v)); },
    fappend: (p, v) => { mem.set(p, (mem.get(p) ?? '') + String(v)); },
    fhas: p => mem.has(p),
    fdel: p => { mem.delete(p); },
    hash: async (alg, s) => Array.from(new Uint8Array(await crypto.subtle.digest(alg, new TextEncoder().encode(String(s))))).map(b => b.toString(16).padStart(2, '0')).join(''),
    b64e: s => { let r = ''; new TextEncoder().encode(String(s)).forEach(x => { r += String.fromCharCode(x); }); return btoa(r); },
    b64d: s => new TextDecoder().decode(Uint8Array.from(atob(String(s)), c => c.charCodeAt(0))),
  };
  return W;
})();
`;

/** Worker genérico para `worker("x.wasm")`: carga x.wasm + x.wasm.json (manifiesto de wasmc{}) y llama a las exportaciones con la misma convención que x.wasm.js
 *  (i64/u64 ↔ BigInt/Number; str y float_array se leen de la memoria con __<fn>_ptr / __<fn>_len; el float_array se devuelve como Float64Array transferido). */
export const WASM_WORKER = String.raw`// worker genérico de Spork para worker("x.wasm") — generado, no editar a mano
let ex = null, man = null;
const dec = new TextDecoder();
function llama(fn, args) {
  const meta = man.exports.find(e => e.name === fn);
  if (!meta) throw new Error('wasm: no existe la función ' + fn + ' (hay: ' + man.exports.map(e => e.name).join(', ') + ')');
  if (args.length !== meta.params.length) throw new Error('wasm: ' + fn + ' espera ' + meta.params.length + ' argumento(s) y recibió ' + args.length);
  const a = [];
  meta.params.forEach((pm, i) => {
    const v = args[i], t = pm.type;
    if (t === 'float_array') {
      const f = v instanceof Float64Array ? v : Float64Array.from(v);
      const ptr = ex.__alloc_f64(f.length);
      new Float64Array(ex.memory.buffer, ptr, f.length).set(f);
      a.push(ptr, f.length);
    } else a.push((t === 'i64' || t === 'u64') ? BigInt(v) : v);
  });
  let r;
  try { r = ex[fn](...a); } finally { if (ex.__free_inputs) ex.__free_inputs(); }
  if (meta.returns === 'float_array') return new Float64Array(ex.memory.buffer, ex['__' + fn + '_ptr'](), ex['__' + fn + '_len']()).slice();
  if (meta.returns === 'str') { const p = ex['__' + fn + '_ptr'](); return dec.decode(new Uint8Array(ex.memory.buffer).subarray(p, p + ex['__' + fn + '_len']())); }
  return (meta.returns === 'i64' || meta.returns === 'u64') ? Number(r) : r;
}
self.onmessage = async e => {
  const m = e.data;
  try {
    if (m.init) {
      const [buf, js] = await Promise.all([fetch(m.init.wasm).then(r => { if (!r.ok) throw new Error('no se pudo cargar ' + m.init.wasm + ' (' + r.status + ')'); return r.arrayBuffer(); }),
                                          fetch(m.init.manifest).then(r => { if (!r.ok) throw new Error('no se pudo cargar ' + m.init.manifest + ' (' + r.status + '): ¿has ejecutado spork compile wasmc?'); return r.json(); })]);
      man = js; ex = (await WebAssembly.instantiate(buf)).instance.exports;
      self.postMessage({ id: m.id, result: man.exports.map(x => x.name) });
      return;
    }
    const res = llama(m.fn, m.args || []);
    self.postMessage({ id: m.id, result: res }, res instanceof Float64Array ? [res.buffer] : []);
  } catch (er) { self.postMessage({ id: m.id, error: String((er && er.message) || er) }); }
};
`;

/** Funciones que no tienen sentido en un worker (no hay teclado ni DOM). cls()/clear() sí valen: mandan "clear" a la página. */
const FORBIDDEN: Record<string, string> = {
  input: 'input() no existe en un #@worker (no hay teclado): recibe los datos con on_message(fn)',
  download: 'download() no existe en un #@worker (no hay DOM): manda el contenido con send() y descárgalo desde la página',
};

function check(nodes: any[], file: string): string[] {
  const errors: string[] = [];
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (n.type === 'Call' && !n.isMethod && FORBIDDEN[n.name]) errors.push(`${file}: ${FORBIDDEN[n.name]}`);
    if (n.type === 'RawHtml') errors.push(`${file}: html{} no existe en un #@worker (no hay DOM)`);
    if (n.type === 'RawJs' && /\b(document|window|localStorage|sessionStorage)\b/.test(String(n.code ?? '')))
      errors.push(`${file}: js{} usa document/window/localStorage, que no existen en un #@worker`);
    for (const k in n) if (k !== 'type' && typeof n[k] === 'object') walk(n[k]);
  };
  walk(nodes);
  return [...new Set(errors)];
}

export interface WorkerResult { code: string; errors: string[]; warnings: string[]; imports: string[] }

/** Compila un fuente `#@worker` a JS de worker clásico (importScripts + runtime + programa). */
export async function compileWorker(abs: string): Promise<WorkerResult> {
  const errors: string[] = [], warnings: string[] = [];
  const nodes = await load(abs, new Set([abs]), errors, warnings, false);
  if (errors.length) return { code: '', errors, warnings, imports: [] };
  const imports: string[] = [], prog: any[] = [];
  for (const n of nodes) {
    if (n?.type === 'Import' && n.kind && (n.alias || n.names?.length)) prog.push({ ...n, src: n.kind === 'js' ? './' + n.file : n.src });   // módulo ES: import() dentro del worker
    else if (n?.type === 'Import' && n.kind) imports.push(n.kind === 'js' ? String(n.file) : String(n.src));          // cdn= → URL · js= → archivo de assets/ (relativo al worker)
    else if (n?.type === 'Import' && /^https?:|\.js$/.test(String(n.path))) imports.push(String(n.path));   // URL o .js (relativo al worker, es decir a assets/)
    else prog.push(n);
  }
  errors.push(...check(prog, basename(abs)));
  if (errors.length) return { code: '', errors, warnings, imports };
  const r = emitJs({ type: 'Program', body: prog } as any, { cwd: dirname(abs), target: 'web' });
  errors.push(...r.errors); warnings.push(...r.warnings);
  let body = r.code;
  // El emitter web envuelve el programa en una IIFE async terminada en `.catch(__spkWeb.fail)`: ahí colgamos "arrancado".
  const tail = '})().catch(__spkWeb.fail);';
  const i = body.lastIndexOf(tail);
  if (i >= 0) body = body.slice(0, i) + '})().then(__spkWeb.booted, __spkWeb.bootFail);' + body.slice(i + tail.length);
  else body += '\n__spkWeb.booted();\n';
  const head = imports.length ? `importScripts(${imports.map(u => JSON.stringify(u)).join(', ')});\n\n` : '';
  const code = `// worker generado por Spork desde ${basename(abs)} — no editar a mano\n${head}${WORKER_RUNTIME}\n${body}`;
  return { code, errors, warnings, imports };
}

/** assets/<nombre>.worker.js junto al fuente (archivo real: sin Blob ni base64). Devuelve la ruta escrita. */
export async function writeWorker(abs: string, code: string): Promise<string> {
  const dir = join(dirname(abs), 'assets');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const out = join(dir, basename(abs).replace(/\.(htx|htv|spk)$/i, '') + '.worker.js');
  await Bun.write(out, code);
  return out;
}

/** App visual: cada `worker("x.htx")` con ruta literal se compila a assets/x.worker.js junto al .spk. */
export async function buildWorkers(abs: string, source: string): Promise<{ errors: string[]; warnings: string[] }> {
  const errors: string[] = [], warnings: string[] = [];
  const stripped = source.replace(/^[ \t]*#.*$/gm, '');
  const seen = new Set<string>();
  for (const m of stripped.matchAll(/\b(?:worker|pool)\(\s*["']([^"']+\.(?:htx|htv|spk|wasm))["']\s*[,)]/g)) {
    const src = resolve(dirname(abs), m[1]);
    if (seen.has(src)) continue;
    seen.add(src);
    if (/\.wasm$/i.test(src)) {   // x.wasm + x.wasm.json los genera `spork compile wasmc`; el worker genérico es siempre el mismo archivo
      if (!existsSync(src) || !existsSync(src + '.json')) warnings.push(`worker("${m[1]}"): falta ${basename(src)}${existsSync(src) ? '.json' : ''} junto al .spk — genéralos con: spork compile wasmc <archivo>.spk`);
      const dir = join(dirname(abs), 'assets');
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      await Bun.write(join(dir, 'spork.wasm.worker.js'), WASM_WORKER);
      continue;
    }
    if (!existsSync(src)) { warnings.push(`worker("${m[1]}"): no existe ${src}`); continue; }
    const r = await compileWorker(src);
    warnings.push(...r.warnings.map(w => `${basename(src)}: ${w}`));
    if (r.errors.length) { errors.push(...r.errors.map(e => (/^[^:]+\.(htx|htv|spk):/.test(e) ? e : `${basename(src)}: ${e}`))); continue; }
    await writeWorker(src, r.code);
  }
  return { errors, warnings };
}

const show = (v: unknown): string => typeof v === 'string' ? v : JSON.stringify(v, (_, x) => typeof x === 'bigint' ? String(x) : x);

/** `spork run x.htx` con #@worker: lo compila y lo prueba en consola con un Worker de Bun. */
export async function runWorker(file: string, flags: string[]): Promise<number> {
  const abs = resolve(file);
  const r = await compileWorker(abs);
  r.warnings.forEach(warn);
  if (r.errors.length) { r.errors.forEach(err); return 1; }
  const out = await writeWorker(abs, r.code);
  ok(`worker generado: ${C.cyan}${out}${C.reset}`);
  if (r.imports.length) warn('import "https://…" / "x.js": en la consola de Bun no existe importScripts; solo se cargará en el navegador/spkui');
  const timeout = Number(flags.find(f => f.startsWith('--timeout='))?.slice(10)) || 0;

  const w = new Worker(pathToFileURL(out).href);
  let sent = 0, idleN = -1, eof = false, code = 0;
  let done!: (c: number) => void;
  const finished = new Promise<number>(res => { done = res; });
  const finish = (c: number) => { try { w.terminate(); } catch {} done(c); };
  const maybeEnd = () => { if (eof && idleN === sent) finish(code); };

  w.onmessage = (e: MessageEvent) => {
    const m: any = e.data;
    if (!m || typeof m !== 'object' || !('t' in m)) { console.log(`${C.cyan}◂${C.reset} ${show(m)}`); return; }
    switch (m.t) {
      case 'out': console.log(m.s); break;
      case 'w': process.stdout.write(m.s); break;
      case 'err': console.error(m.s); break;
      case 'fail': console.error(`${C.red}✘${C.reset} ${m.s}`); code = 1; break;
      case 'clear': console.clear(); break;
      case 'msg': console.log(`${C.cyan}◂${C.reset} ${show(m.d)}`); break;
      case 'exit': finish(m.c ?? 0); break;
      case 'idle': idleN = m.n; maybeEnd(); break;
    }
  };
  w.onerror = (e: any) => { console.error(`${C.red}✘${C.reset} worker: ${e?.message ?? e}`); code = 1; finish(1); };
  if (timeout) setTimeout(() => { warn(`timeout (${timeout} ms)`); finish(124); }, timeout);

  // stdin → mensajes (una línea = un mensaje; si es JSON se manda ya convertido)
  (async () => {
    try {
      for await (const raw of console as any) {
        const line = String(raw).replace(/\r$/, '');
        if (!line.trim()) continue;
        let v: unknown = line; try { v = JSON.parse(line); } catch {}
        sent++; w.postMessage(v);
      }
    } catch {}
    eof = true; maybeEnd();
  })();
  return finished;
}
