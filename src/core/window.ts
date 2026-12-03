// window.ts — azúcar `window "Título", ancho, alto { … }`: ventanas con widgets sin escribir HTML (misma capa que
// spkui_ui.h de C, spkui.ui de Python, Ui.jl de Julia…; los nombres son los de ui/UI.md).
//
//   import "web"
//
//   window "Contador", 360, 260 {
//     h1 "Contador"
//     bind "n", "Valor: {}"                  # texto enlazado al estado `n`
//     row {
//       button "mas", "+1"
//       button "reset", "Reset", variant: "outlined"
//     }
//     state "n", 0                           # estado inicial que no es de ningún widget
//   }
//
//   n = 0
//   ui.on("mas",   fn() { n = n + 1; ui.set("n", n) })
//   ui.on("reset", fn() { n = 0;     ui.set("n", n) })
//
// El bloque `window` se lee aquí (no en parser.ts): se recorta del fuente (conservando los números de línea), se convierte
// en el árbol JSON que pinta ui.js, y el resto del fichero se compila como Spork normal (emitJs) en la misma página.
// A diferencia de los demás lenguajes, el programa corre DENTRO de la página: los eventos llegan por `ui.on(id, fn)` sin
// pasar por spkui_emit. `ui` ofrece: on · set · every · cancel · plot_data · push · build. Los atributos mal escritos los
// avisa ui.js por la consola, igual que en los otros lenguajes.
//
// Línea de cabecera:  window "Título"[, ancho[, alto]][, theme: "dark"][, primary: "#7c3aed"] {
// Cada línea del cuerpo:  etiqueta arg1, arg2, nombre: valor … [{ hijos }]   (argumentos posicionales como en UI.md)
// Solo valores literales (texto, número, true/false/nil); la lógica va fuera del bloque, con ui.set / ui.on.
import { load } from './spork_core';
import { emitJs } from './emitter_js';
import { parseMeta, jsMin, cssMin, type WebResult } from './emitter_web';
import { A } from './assets';
import { getHost, setHost } from './host';
import { basename, dirname } from './path';

/** `window "…"` al nivel superior (sin contar comentarios). */
export const WINDOW_RE = /^[ \t]*window[ \t]+["']/m;
export const hasWindow = (src: string): boolean => WINDOW_RE.test(src.replace(/^[ \t]*#.*$/gm, ''));

interface Tok { k: 'id' | 'str' | 'num' | 'sym' | 'nl' | 'eof'; v: string; line: number; s: number; e: number }

function tokenize(src: string, from: number, line0: number): Tok[] {
  const out: Tok[] = [];
  let i = from, line = line0;
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { out.push({ k: 'nl', v: '\n', line, s: i, e: i + 1 }); line++; i++; }
    else if (c === ' ' || c === '\t' || c === '\r') i++;
    else if (c === '#') { while (i < src.length && src[i] !== '\n') i++; }
    else if (c === '"' || c === "'") {
      const s = i, l0 = line; let v = ''; i++;
      while (i < src.length && src[i] !== c) {
        if (src[i] === '\\' && i + 1 < src.length) {
          const n = src[i + 1]; i += 2;
          v += n === 'n' ? '\n' : n === 't' ? '\t' : n;
        } else { if (src[i] === '\n') line++; v += src[i++]; }
      }
      i++;
      out.push({ k: 'str', v, line: l0, s, e: i });
    }
    else if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      const s = i;
      while (i < src.length && /[0-9._]/.test(src[i])) i++;
      if (/[eE]/.test(src[i] ?? '') && /[-+0-9]/.test(src[i + 1] ?? '')) { i += 2; while (i < src.length && /[0-9]/.test(src[i])) i++; }
      out.push({ k: 'num', v: src.slice(s, i).replace(/_/g, ''), line, s, e: i });
    }
    else if (/[A-Za-z_]/.test(c)) {
      const s = i;
      while (i < src.length && (/\w/.test(src[i]) || (src[i] === '-' && /[A-Za-z]/.test(src[i + 1] ?? '')))) i++;
      out.push({ k: 'id', v: src.slice(s, i), line, s, e: i });
    }
    else { out.push({ k: 'sym', v: c, line, s: i, e: i + 1 }); i++; }
  }
  out.push({ k: 'eof', v: '', line, s: src.length, e: src.length });
  return out;
}

// ── Vocabulario (el de ui/UI.md): argumentos posicionales y valores por defecto ────────────────────────────────────
const BOX = new Set(['div', 'row', 'col', 'card']);
const POS: Record<string, string[]> = {
  div: [], row: [], col: [], card: [], h1: ['text'], h2: ['text'], h3: ['text'], p: ['text'], span: ['text'], hr: [],
  bind: ['bind', 'text'], button: ['id', 'text'], slider: ['id', 'min', 'max'], input: ['id', 'placeholder'], checkbox: ['id', 'text'],
  select: ['id', 'options'], progress: ['bind', 'min', 'max'], alert: ['text'], plot: ['id'], canvas: ['id', 'width', 'height'],
  html: ['html'], tag: ['t', 'text'],
};
const KNOWN = Object.keys(POS);

function lev(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const suggest = (w: string): string => {
  let best = '', bd = 3;
  for (const k of KNOWN) { const d = lev(w, k); if (d < bd) { bd = d; best = k; } }
  return best ? ` ¿quisiste decir «${best}»?` : '';
};

export interface WinSpec { title: string; w: number; h: number; theme: string; primary: string; tree: any[]; state: Record<string, any> }

type Val = string | number | boolean | null;
interface Args { pos: Val[]; named: Record<string, Val>; line: number }

class P {
  i = 0;
  constructor(public t: Tok[], public errors: string[]) {}
  get cur(): Tok { return this.t[this.i]; }
  err(line: number, msg: string): void { this.errors.push(`línea ${line}: ${msg}`); }
  skipNl(): void { while (this.cur.k === 'nl' || (this.cur.k === 'sym' && (this.cur.v === ';'))) this.i++; }

  value(): Val | undefined {
    const t = this.cur;
    if (t.k === 'str') { this.i++; return t.v; }
    if (t.k === 'num') { this.i++; return Number(t.v); }
    if (t.k === 'sym' && t.v === '-' && this.t[this.i + 1].k === 'num') { this.i += 2; return -Number(this.t[this.i - 1].v); }
    if (t.k === 'id' && (t.v === 'true' || t.v === 'false')) { this.i++; return t.v === 'true'; }
    if (t.k === 'id' && (t.v === 'nil' || t.v === 'null')) { this.i++; return null; }
    this.err(t.line, `valor no válido «${t.v}» (solo texto, número, true/false o nil; la lógica va fuera del bloque window)`);
    return undefined;
  }

  /** argumentos de una línea: `a, b, nombre: c` (la coma al final de línea continúa en la siguiente). */
  args(): Args {
    const line = this.cur.line, pos: Val[] = [], named: Record<string, Val> = {};
    for (;;) {
      const t = this.cur;
      if (t.k === 'nl' || t.k === 'eof' || (t.k === 'sym' && (t.v === '{' || t.v === '}' || t.v === ';'))) break;
      if (t.k === 'id' && this.t[this.i + 1].k === 'sym' && this.t[this.i + 1].v === ':') {
        this.i += 2;
        const v = this.value();
        if (v !== undefined) named[t.v.replace(/_$/, '')] = v;
      } else {
        const v = this.value();
        if (v === undefined) { this.i++; } else pos.push(v);
      }
      if (this.cur.k === 'sym' && this.cur.v === ',') { this.i++; while (this.cur.k === 'nl') this.i++; } else break;
    }
    return { pos, named, line };
  }

  /** cuerpo de un bloque hasta su `}` (ya consumida la `{`). */
  block(spec: WinSpec, top: boolean): any[] {
    const nodes: any[] = [];
    for (;;) {
      this.skipNl();
      while (this.cur.k === 'sym' && this.cur.v === ',') { this.i++; this.skipNl(); }
      const t = this.cur;
      if (t.k === 'eof') { this.err(t.line, 'falta «}» al final del bloque'); break; }
      if (t.k === 'sym' && t.v === '}') { this.i++; break; }
      if (t.k !== 'id') { this.err(t.line, `se esperaba una etiqueta, no «${t.v}»`); this.i++; continue; }
      this.i++;
      const a = this.args();
      let kids: any[] | null = null;
      if (this.cur.k === 'sym' && this.cur.v === '{') { this.i++; kids = this.block(spec, false); }
      if (t.v === 'state') {
        if (!top) this.err(t.line, '«state» va en el nivel superior del bloque window');
        else if (typeof a.pos[0] === 'string') spec.state[a.pos[0]] = a.pos.length > 1 ? a.pos[1] : null;
        else this.err(t.line, 'state "clave", valor');
        continue;
      }
      const n = toNode(t.v, a, kids, this.errors);
      if (n) nodes.push(n);
    }
    return nodes;
  }
}

/** etiqueta + argumentos → nodo del árbol de ui.js (mismos valores por defecto que los bindings de Python/Julia/Go). */
function toNode(tag: string, a: Args, kids: any[] | null, errors: string[]): any | null {
  const names = POS[tag];
  if (!names) { errors.push(`línea ${a.line}: etiqueta desconocida «${tag}».${suggest(tag)}`); return null; }
  if (a.pos.length > names.length) errors.push(`línea ${a.line}: «${tag}» admite ${names.length} argumento(s) posicional(es) (${names.join(', ') || 'ninguno'}) y recibe ${a.pos.length}`);
  const at: Record<string, any> = {};
  names.forEach((nm, i) => { if (i < a.pos.length && a.pos[i] !== null) at[nm] = a.pos[i]; });
  for (const [k, v] of Object.entries(a.named)) if (v !== null) at[k === 'class_' ? 'class' : k] = v;
  const n: any = { ...at };
  switch (tag) {
    case 'tag': { n.t = String(at.t ?? ''); if (!n.t) errors.push(`línea ${a.line}: tag "etiqueta", …`); break; }
    case 'bind': n.t = 'p'; break;
    case 'slider': n.t = 'input'; n.type = 'range'; n.live ??= true; n.value ??= n.min; break;
    case 'checkbox': n.t = 'input'; n.type = 'checkbox'; break;
    case 'input': n.t = 'input'; n.type ??= 'text'; n.value ??= ''; break;
    case 'progress': n.t = 'progress'; n.min ??= 0; n.max ??= 100; break;
    case 'plot': n.t = 'plot'; n.height ??= 160; n.ymin ??= 0; n.ymax ??= 0; n.points ??= 512; break;
    case 'canvas': n.t = 'canvas'; n.width ??= 300; n.height ??= 150; break;
    default: n.t = tag;
  }
  if (BOX.has(tag) || tag === 'tag') { if (kids) n.c = kids; else if (BOX.has(tag)) n.c = []; }
  else if (kids) errors.push(`línea ${a.line}: «${tag}» no admite hijos { … }`);
  return n;
}

/** Busca el bloque `window`, lo lee y devuelve el fuente sin él (mismos números de línea). */
export function extractWindow(src: string): { rest: string; spec: WinSpec | null; errors: string[] } {
  const errors: string[] = [];
  const blank = src.replace(/^[ \t]*#.*$/gm, m => ' '.repeat(m.length));   // mismos desplazamientos, sin comentarios de línea
  const m = WINDOW_RE.exec(blank);
  if (!m) return { rest: src, spec: null, errors };
  const start = m.index + m[0].indexOf('window');
  const line0 = src.slice(0, start).split('\n').length;
  const toks = tokenize(src, start + 'window'.length, line0);
  const p = new P(toks, errors);
  const h = p.args();
  const spec: WinSpec = { title: String(h.pos[0] ?? 'Spork App'), w: Number(h.pos[1] ?? 0) || 0, h: Number(h.pos[2] ?? 0) || 0,
    theme: String(h.named.theme ?? 'light'), primary: String(h.named.primary ?? ''), tree: [], state: {} };
  if (!(p.cur.k === 'sym' && p.cur.v === '{')) { errors.push(`línea ${p.cur.line}: falta «{» tras la cabecera de window`); return { rest: src, spec, errors }; }
  p.i++;
  spec.tree = p.block(spec, true);
  const end = p.t[p.i - 1].e;
  const second = WINDOW_RE.exec(blank.slice(end));
  if (second) errors.push('solo se admite un bloque window por fichero');
  const ls = src.lastIndexOf('\n', start) + 1;                                   // desde el principio de la línea
  const rest = src.slice(0, ls) + src.slice(ls, end).replace(/[^\n]/g, '') + src.slice(end);
  return { rest, spec, errors };
}

const safeJson = (v: any): string => JSON.stringify(v)
  .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

export function compileWindow(abs: string, source: string): WebResult & { nodes: any[] } {
  const { rest, spec, errors: werr } = extractWindow(source);
  const meta = parseMeta(source, basename(abs).replace(/\.spk$/, ''));
  if (spec) { meta.title = spec.title; if (spec.w) meta.windowW = spec.w; if (spec.h) meta.windowH = spec.h; }
  const errors: string[] = [...werr], warnings: string[] = [];

  // el resto del fichero se compila como Spork normal: se lee con el fuente ya recortado
  const h = getHost();
  setHost({ ...h, readText: p => p === abs ? rest : h.readText(p), exists: p => p === abs || h.exists(p) });
  let nodes: any[] = [];
  try { nodes = load(abs, new Set([abs]), errors, warnings, false); } finally { setHost(h); }

  const head: string[] = [], body: string[] = [], rawJs: string[] = [], prog: any[] = [];
  for (const n of nodes) {
    switch (n?.type) {
      case 'RawHtml': body.push((n.code ?? '').trim()); break;
      case 'RawJs': rawJs.push(n.code ?? ''); break;
      case 'RawBun': case 'RawPython': case 'RawRust': case 'RawKotlin': case 'WasiBlock': case 'WasmBlock':
        warnings.push(`${n.type}: ignorado en una ventana window`); break;
      case undefined: break;
      default: prog.push(n);
    }
  }
  const r = emitJs({ type: 'Program', body: prog } as any, { cwd: dirname(abs), globals: ['ui'] });
  errors.push(...r.errors); warnings.push(...r.warnings);

  const tree = spec ? { theme: spec.theme, primary: spec.primary, state: spec.state, c: spec.tree } : { theme: 'light', primary: '', state: {}, c: [] };
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const user = [r.code, ...rawJs].join('\n').replace(/<\/script/gi, '<\\/script');
  const lib = (s: string) => s.replace(/<\/script/gi, '<\\/script');

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="theme-color" content="${meta.color}">
<title>${esc(meta.title)}</title>
<!--HEAD-->
<style>${cssMin()}</style>
${head.join('\n')}
</head>
<body>
<div id="app"></div>
${body.join('\n')}
<script>${lib(jsMin())}</script>
<script>${lib(A.uiJs)}</script>
<script>var ui = { on: Ui.on, set: Ui.set, get: Ui.get, every: Ui.every, cancel: Ui.cancel, plot_data: Ui.plot, push: Ui.push, build: Ui.build };</script>
<script>
${user}
</script>
<script>Ui.build(${safeJson(tree)});</script>
</body>
</html>
`;
  return { html, backend: null, meta, errors, warnings, nodes: [] };
}

/** Navegador (sporkw.js tipo Brython, `<script type="text/spork">`): el mismo `window "…" { … }`, pero como JS que se ejecuta
 *  en la página que ya existe. Mete spork.css, spork.js y ui.js (los incrustados, salvo que la página ya cargue los suyos),
 *  crea #app si falta, define `ui`, ejecuta el programa y pinta el árbol con Ui.build. */
export function compileWindowJs(abs: string, source: string): { ok: boolean; js: string; errors: string[]; warnings: string[] } {
  // import "web" / "gui" / "spkui" no aporta nada en la página (ya es web) y haría pedir web.spk al servidor: se quita (mismas líneas)
  source = source.replace(/^[ \t]*import[ \t]+["'](web|gui|spkui)["'][ \t]*$/gm, '');
  const r = compileWindow(abs, source) as any;
  const errors = (r.errors || []).map(String), warnings = (r.warnings || []).map(String);
  if (errors.length) return { ok: false, js: '', errors, warnings };
  const html: string = r.html;
  // el programa y el árbol salen del HTML ya montado: los dos últimos <script> son el código del usuario y Ui.build(…)
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const build = scripts[scripts.length - 1] ?? '', user = scripts[scripts.length - 2] ?? '';
  const bodyHtml = (/<div id="app"><\/div>\n([\s\S]*?)<script>/.exec(html)?.[1] ?? '').trim();
  const J = JSON.stringify;
  const js = `(function(){var d=document;
if(!d.querySelector('style[data-spk-ui],link[href*="spork"]')){var s=d.createElement('style');s.setAttribute('data-spk-ui','');s.textContent=${J(cssMin())};d.head.appendChild(s);}
if(!d.title)d.title=${J(r.meta?.title ?? '')};
if(!d.getElementById('app')){var a=d.createElement('div');a.id='app';d.body.insertBefore(a,d.body.firstChild);}
${bodyHtml ? `d.body.insertAdjacentHTML('beforeend',${J(bodyHtml)});` : ''}})();
if(!window.Spork){${jsMin()}
}
if(!window.Ui){${A.uiJs}
}
var ui = { on: Ui.on, set: Ui.set, get: Ui.get, every: Ui.every, cancel: Ui.cancel, plot_data: Ui.plot, push: Ui.push, build: Ui.build };
${user}
${build}`;
  return { ok: true, js, errors: [], warnings };
}
