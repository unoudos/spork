// spork_core.ts — compilador de apps visuales (.spk / .htv / .htx) SIN Bun. Todo el I/O pasa por el Host (host.ts).
// Sacado de spork.ts: detectTarget, load, parseScript, extractRawHtml y compileVisual; sin CLI, sin targets rs/kt/wasi.
import { tokenize } from './lexer';
import { Parser } from './parser';
import { JS_MAPPING } from './prelude_js';
import { isVisual, normalizeImports, parseVisual, parseMeta, emitWeb, type WebResult } from './emitter_web';
import { emitJs } from './emitter_js';
import { dirname, resolve, join, basename } from './path';
import { parseImportSpec, takeWasm, wasmMetaFor } from './import_spec';
import { resolveNamedArgs } from './named_args';
import { getHost, setHost, type Host } from './host';

export type { Host } from './host';
export { isVisual, normalizeImports, parseVisual, parseMeta };
const PRELUDE_NAMES = Object.keys(JS_MAPPING);
const exists = (p: string): boolean => getHost().exists(p);
const readText = (p: string): string => { const t = getHost().readText(p); if (t == null) throw new Error('no se puede leer ' + p); return t; };

export type Target = 'kt' | 'rs' | 'wasi' | 'pwa' | 'worker' | 'bun';

/** Busca #@kt / #@rs / #@rust / #@wasi / #@pwa / #@worker en la cabecera (hasta la primera línea que no sea comentario). */
export function detectTarget(source: string): Target {
  for (const line of source.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    if (!t.startsWith('#')) break;
    const m = t.match(/^#\s*@(kt|rs|rust|wasi|pwa|worker)\b/);
    if (m) return m[1] === 'kt' ? 'kt' : m[1] === 'wasi' ? 'wasi' : m[1] === 'pwa' ? 'pwa' : m[1] === 'worker' ? 'worker' : 'rs';
  }
  return 'bun';
}

// ── Carga: parsear e inlinear libs ──────────────────────────────────────────

// ── Carga: parsear e inlinear libs ──
function findLib(name: string, spkDir: string): string | null {
  const n0 = name.replace(/\.spk$/, '');
  const r = findLib1(n0, spkDir); if (r) return r;
  const alt = n0 === 'spkui' ? 'vspk' : n0 === 'vspk' ? 'spkui' : '';   // spkui = nombre actual de spkui
  return alt ? findLib1(alt, spkDir) : null;
}
function findLib1(n: string, spkDir: string): string | null {
  if (n.startsWith('.')) { const p = resolve(spkDir, n + '.spk'); return exists(p) ? p : null; }
  for (let dir = spkDir; ; dir = dirname(dir)) {
    for (const p of [join(dir, 'libs', n + '.spk'), join(dir, n + '.spk')]) if (exists(p)) return p;
    if (dirname(dir) === dir) break;
  }
  for (const d of getHost().libDirs ?? ['/spork']) { const p = join(d, 'libs', n + '.spk'); if (exists(p)) return p; }   // respaldo: libs/ del compilador
  return null;
}

const parseScript = (source: string) => {
  const userFns = new Set([...source.matchAll(/\b(?:def|fn)\s+([A-Za-z_]\w*[?!]?)/g)].map(m => m[1]));
  const ast: any = new Parser(tokenize(source), new Set([...PRELUDE_NAMES, ...userFns]), new Set(PRELUDE_NAMES), true).parse();
  return { nodes: (ast.body ?? []) as any[], errors: (ast.__parseErrors__ ?? []) as string[] };
};


function resolveUse(node: any, dir: string, warnings: string[]): Promise<void> {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const x of node) resolveUse(x, dir, warnings); return; }
  if (typeof node.useFile === 'string' && !node.code) {
    const p = resolve(dir, node.useFile);
    if (exists(p)) node.code = readText(p);
    else warnings.push(`use: "${node.useFile}" no encontrado (${dir})`);
  }
  for (const k in node) if (k !== 'type' && typeof node[k] === 'object') resolveUse(node[k], dir, warnings);
}

/** Parsea el archivo y sustituye cada `import "lib"` (un .spk local) por el contenido de la lib, una sola vez. */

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

export function load(file: string, visited: Set<string>, errors: string[], warnings: string[], visual: boolean, isLib = false): any[] {
  let source = normalizeImports(readText(file));   // import plot, web  /  import "plot" ; "web"
  // import "js=x.js" / "cdn=…" sin ningún import de librería visual (web/gui…): se añade `import "web"` en esa misma línea
  if (visual && !isLib && !/^[ \t]*import[ \t]+["'](web|gui|spkui|plot|graphics|canvas|turtle)["']/m.test(source) && /^[ \t]*import[ \t]+["'](?:js|cdn|wasm)=/m.test(source))
    source = source.replace(/^([ \t]*import[ \t]+["'](?:js|cdn|wasm)=[^\n]*?)([ \t]+#.*)?$/m, (_m, a, c) => `${a}; import "web"${c ?? ''}`);
  let rawBlocks: string[] = [];
  if (visual && !isLib) ({ source, blocks: rawBlocks } = extractRawHtml(source));   // <pre>/<script>… al nivel superior pasan tal cual a la página
  const { nodes, errors: perr } = visual ? parseVisual(source) : parseScript(source);
  errors.push(...perr);
  for (const code of rawBlocks) nodes.push({ type: 'RawHtml', code });
  resolveUse(nodes, dirname(file), warnings);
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
        const r = wasmMetaFor(spec.file!, rel => getHost().readText(resolve(dirname(file), rel)), rel => exists(resolve(dirname(file), rel)), node.alias);
        if (r.error) { errors.push(r.error); continue; }
        out.push({ type: 'WasmImport', file: spec.file, meta: r.meta }); continue;
      }
      if (spec.kind === 'js' && spec.file && !exists(resolve(dirname(file), 'assets', spec.file))) warnings.push(`import "js=${spec.file}": no existe assets/${spec.file}`);
      out.push({ ...node, kind: spec.kind, src: spec.src, file: spec.file });
      continue;
    }
    if (p === 'pixi' || ((visual || isLib) && /^(web|gui|spkui|vspk)$/.test(p))) continue;   // marcadores (pixi: lo aporta spork_zero.ts)
    if (/^(https?|node|bun):/.test(p) || p.endsWith('.js') || p.endsWith('.ts')) { out.push(node); continue; }
    const lib = findLib(p, dirname(file));
    if (!lib) { if (!/^(web|gui|spkui|vspk)$/.test(p)) warnings.push(`import "${p}": lib no encontrada — se omite`); continue; }   // web/gui/spkui: marcadores históricos, sin aviso
    if (visited.has(lib)) continue;
    visited.add(lib);
    out.push(...load(lib, visited, errors, warnings, visual, true));
  }
  if (!isLib) resolveNamedArgs(out, errors);   // P(ok: true, …) → posicional, con los structs de las libs ya cargados
  return out;
}


export function compileVisual(file: string, source?: string, ext?: { assetsPrefix?: string; serverless?: boolean }): WebResult & { nodes: any[] } {
  const abs = resolve(file), cwd = dirname(abs);
  const src0 = source ?? readText(abs);
  const stripped = src0.replace(/^[ \t]*#.*$/gm, '');
  if (/^[ \t]*import[ \t]+["']pixi["']/m.test(stripped)) throw new Error('import "pixi" no está disponible en el compilador web (usa spork.exe)');
  if (/^[ \t]*window[ \t]+["']/m.test(stripped)) return compileWindow(abs, src0) as any;                  // window "Título" { … }: ver window.ts
  if (/^[ \t]*import[ \t]+["'](q5|three)["']/m.test(stripped)) return compileSketch(abs, src0) as any;       // q5 / three (+ p5sound)
  const errors: string[] = [], warnings: string[] = [];
  const nodes = load(abs, new Set([abs]), errors, warnings, true);
  // bun{ use: "x.ts" } / python{ use: "x.py" }: se leen aquí (emitWeb no hace I/O)
  const files = new Map<string, string>();
  for (const n of nodes) {
    const m = (n.type === 'RawBun' || n.type === 'RawPython') && String(n.code ?? '').trim().match(/^use\s*[:=]\s*["']([^"']+)["']$/);
    if (m && exists(resolve(cwd, m[1]))) files.set(m[1], readText(resolve(cwd, m[1])));
  }
  const meta = parseMeta(src0, basename(abs).replace(/\.spk$/, ''));
  const wasmBoot = takeWasm(nodes, ext?.assetsPrefix ? ext.assetsPrefix + 'assets/' : 'assets/');
  const r = emitWeb(nodes, meta, { cwd, wasmBoot, assetsPrefix: ext?.assetsPrefix, read: p => files.get(p) ?? null, serverless: !!ext?.serverless || /^[ \t]*#[ \t]*@kt\b/m.test(src0) });   // serverless: load_server{} se ejecuta en el WebView (spkui escritorio / Android)
  return { ...r, nodes, errors: [...errors, ...r.errors], warnings: [...warnings, ...r.warnings] };
}


/** Brython-style: un trozo de código Spork (sin app/page) → JS para el navegador. Lo que va dentro de un <script type="text/spork">.
 *  `js` incluye el runtime (__spkWeb) solo si el código lo usa. Los `import "lib"` se resuelven con el host (libDirs); `import "cdn=…"`/RawHtml se ignoran aquí. */
export function compileScript(src: string, name = 'inline'): { ok: boolean; js: string; errors: string[]; warnings: string[] } {
  const h = getHost(), file = '/__inline/' + name.replace(/[^\w.-]/g, '_') + '.spk';
  setHost({ ...h, readText: (p) => p === file ? src : h.readText(p), readBytes: (p) => p === file ? null : h.readBytes(p), exists: (p) => p === file || h.exists(p) });
  try {
    if (hasWindow(src)) return compileWindowJs(file, src);   // window "Título" { … } en <script type="text/spork">: ver window.ts
    const errors: string[] = [], warnings: string[] = [];
    const nodes = load(file, new Set([file]), errors, warnings, true);
    const wasmBoot = takeWasm(nodes, 'assets/');
    const r = emitWeb(nodes, parseMeta(src, name), { cwd: dirname(file), awaitWasm: !!wasmBoot });
    const all = [...errors, ...r.errors];
    if (all.length) return { ok: false, js: '', errors: all.map(String), warnings: [...warnings, ...r.warnings].map(String) };
    const a = r.html.lastIndexOf('<script>'), b = r.html.lastIndexOf('</script>');
    let js = a >= 0 && b > a ? r.html.slice(a + 8, b).trim() : '';
    if (wasmBoot) js = wasmBoot + '\n' + js;   // el programa ya espera a __spkWasmReady (emitJs awaitWasm)
    return { ok: true, js, errors: [], warnings: [...warnings, ...r.warnings].map(String) };
  } finally { setHost(h); }
}

/** favicon: sin iconos propios, que el navegador no pida /favicon.ico (404). */
export function withFavicon(html: string, _icon: string | null = null): string {
  return html.replace('<!--HEAD-->', `<link rel="icon" href="data:,">\n<!--HEAD-->`);
}

/** API para spkui (escritorio y Android): una sola entrada, sin shim de Bun. */
export function createCompiler(host: Host) {
  setHost(host);
  return {
    isVisual: (source: string, dir: string) => isVisual(source, dir),
    compileScript,
    compileVisual(file: string, opts?: { serverless?: boolean }) {
      const r = compileVisual(resolve(file), undefined, opts);
      const warnings = (r.warnings || []).map(String);
      if (r.errors && r.errors.length) return { ok: false as const, errors: r.errors.map(String), warnings };
      const html = withFavicon(r.html);
      return { ok: true as const, html, assets: (r as any).assets || {}, backend: (r as any).backend || null, meta: (r as any).meta || null, warnings };
    },
  };
}

import { compileSketch } from './sketch';
import { compileWindow, compileWindowJs, hasWindow } from './window';
export { formatSporkSource, type FormatResult } from './format_safe';
