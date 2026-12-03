// emitter_web.ts — Spork visual (app / page / component) → HTML autónomo, PWA y backend bun{}/python{}.
//
// Cómo funciona (todo cabe en este fichero):
//   · La UI se emite como HTML con los atributos data-spork-* del runtime OFICIAL (spork.js) y las clases sz-* de spork.css.
//   · Las expresiones y los handlers NO se traducen aquí: se pasan a emitter_js (emitJs con `frags` y target 'web'),
//     así que el código de la UI y el de las funciones usa exactamente el mismo emisor, con el prelude del navegador
//     (prelude_web.ts: print → consola, f_read → localStorage, sleep → setTimeout…).
//   · Sin bloque app/page, un `import "web"` + código Spork es un SCRIPT: se ejecuta en el navegador y print/write
//     salen por la consola y por un <pre id="spork-console"> en la página.
//   · El estado (`state { ... }`) vive en window.__state; cada variable es una propiedad global (get/set → Spork.set):
//     `count = count + 1` en una función o handler repinta. Los handlers van hoisteados como funciones y al acabar
//     llaman a Spork.refresh(), así que `items.push(x)` también repinta.
//   · spork.js y spork.css (los tuyos, sin tocar) se incrustan en el HTML: autónomo y offline.
//   · bun{} / python{} se ejecutan en un servidor WebSocket local; en la UI se llaman con `await $backend.fn(a, b)`.
import { existsSync, transformSync } from './host';
import { resolve as pathResolve, join as pathJoin, dirname as pathDirname } from './path';
import { tokenize } from './lexer';
import { Parser, UIParser } from './parser';
import { emitJs, emitPythonBlock, detectUsedVars, detectPyAssignedVars, type Frag } from './emitter_js';
import { JS_MAPPING } from './prelude_js';
import { WEB_RUNTIME } from './prelude_web';
// Los ficheros oficiales se importan como texto: también quedan dentro de un ejecutable `bun build --compile`.
// @ts-ignore
// @ts-ignore
// @ts-ignore
import { A } from './assets';
import { minifyJs } from './jsmin';

/** Chart.js sin red: cambia la URL del CDN por un fichero local (`chart.umd.min.js`) y lo devuelve como asset. Si la página no usa Chart.js, no toca nada. */
export function chartOffline(html: string): { html: string; assets: Record<string, string> } {
  const cdn = /https:\/\/cdn\.jsdelivr\.net\/npm\/chart\.js@4[^'"`\s)]*/g;
  if (!cdn.test(html)) return { html, assets: {} };
  return { html: html.replace(cdn, 'chart.umd.min.js'), assets: { 'chart.umd.min.js': A.chart } };
}

// Copias minificadas (solo las que se incrustan en el HTML; spork.js/spork.css originales no se tocan). Si algo falla se usa el original.
function minJs(src: string): string {
  try { return transformSync(src, 'js', 'full'); } catch { return src; }
}
function minCss(src: string): string {
  try {
    const keep: string[] = [];
    let s = src.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|url\([^)]*\)/g, m => { keep.push(m); return `\u0001${keep.length - 1}\u0002`; });
    s = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*([{};,>~])\s*/g, '$1').replace(/:\s+/g, ':').replace(/;}/g, '}').trim();
    return s.replace(/\u0001(\d+)\u0002/g, (_, i) => keep[+i]);
  } catch { return src; }
}
let _jsMin: string | undefined, _cssMin: string | undefined;
export const jsMin = (): string => _jsMin ??= minJs(A.sporkJs);
export const cssMin = (): string => _cssMin ??= minCss(A.sporkCss);


// ── Recorte de CSS: solo las reglas cuyas clases aparecen en la página ─────────────────────────────────────────
// `corpus` = todo el texto de la página (HTML, spork.js, runtime, código del usuario). Una regla se conserva si TODAS las
// clases de al menos uno de sus selectores aparecen en él; los selectores sin clases (*, :root, body, [data-theme]…) se
// conservan siempre. Prefijos construidos con concatenación ("sz-btn-" + v) conservan todas las clases que empiezan así.
function shakeCss(css: string, corpus: string): string {
  const words = new Set(corpus.match(/[\w-]+/g) ?? []);
  const prefixes = [...new Set([...corpus.matchAll(/([A-Za-z_][\w-]*-)(?=['"`])/g)].map(m => m[1]))];
  const used = (cls: string) => words.has(cls) || prefixes.some(pf => cls.startsWith(pf));
  const blocks = (src: string): { head: string; body: string | null }[] => {
    const out: { head: string; body: string | null }[] = [];
    let i = 0;
    while (i < src.length) {
      let j = i, depth = 0, q = '', headEnd = -1;
      for (; j < src.length; j++) {
        const ch = src[j];
        if (q) { if (ch === '\\') j++; else if (ch === q) q = ''; continue; }
        if (ch === '"' || ch === "'") { q = ch; continue; }
        if (ch === '(') depth++; else if (ch === ')') depth--;
        else if (depth === 0 && ch === '{') { headEnd = j; break; }
        else if (depth === 0 && ch === ';') break;
      }
      if (headEnd < 0) { const t = src.slice(i, j + 1).trim(); if (t) out.push({ head: t, body: null }); i = j + 1; continue; }
      let d = 1, k = headEnd + 1; q = '';
      for (; k < src.length && d > 0; k++) {
        const ch = src[k];
        if (q) { if (ch === '\\') k++; else if (ch === q) q = ''; continue; }
        if (ch === '"' || ch === "'") q = ch; else if (ch === '{') d++; else if (ch === '}') d--;
      }
      out.push({ head: src.slice(i, headEnd).trim(), body: src.slice(headEnd + 1, k - 1) });
      i = k;
    }
    return out;
  };
  const splitSel = (h: string) => {
    const r: string[] = []; let d = 0, q = '', cur = '';
    for (let i = 0; i < h.length; i++) {
      const ch = h[i];
      if (q) { cur += ch; if (ch === '\\') cur += h[++i] ?? ''; else if (ch === q) q = ''; continue; }
      if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
      if (ch === '(' || ch === '[') d++; else if (ch === ')' || ch === ']') d--;
      if (ch === ',' && d === 0) { r.push(cur); cur = ''; } else cur += ch;
    }
    r.push(cur); return r;
  };
  const keyframes: { name: string; text: string }[] = [];
  const shake = (src: string): string => {
    let out = '';
    for (const b of blocks(src)) {
      if (b.body === null) { out += b.head + ';'; continue; }
      if (/^@keyframes|^@-webkit-keyframes/i.test(b.head)) { keyframes.push({ name: b.head.replace(/^@\S+\s+/, ''), text: `${b.head}{${b.body}}` }); continue; }
      if (b.head.startsWith('@')) {
        if (/^@(media|supports|layer|container)/i.test(b.head)) { const inner = shake(b.body); if (inner) out += `${b.head}{${inner}}`; }
        else out += `${b.head}{${b.body}}`;
        continue;
      }
      const keep = splitSel(b.head).filter(sel => {
        const clean = sel.replace(/\[[^\]]*\]|"[^"]*"|'[^']*'/g, '');
        for (const m of clean.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) if (!used(m[1])) return false;
        return true;
      });
      if (keep.length) out += `${keep.join(',')}{${b.body}}`;
    }
    return out;
  };
  let out = shake(css);
  for (const k of keyframes) if (out.includes(k.name)) out += k.text;
  return out;
}

export interface Meta {
  title: string; description: string; color: string; bgColor: string; icon: string;
  windowW: number; windowH: number; fullscreen: boolean; orientation: string;
}
export interface WebResult {
  html: string;                 // HTML completo (puerto WS provisional: ver WS_PLACEHOLDER)
  backend: string | null;       // módulo TypeScript del backend (null si no hay bun{}/python{})
  meta: Meta; errors: string[]; warnings: string[];
  /** ficheros que el HTML enlaza (ruta relativa al HTML → contenido); solo con WebOpts.assetsPrefix */
  assets?: Record<string, string>;
}
export const WS_PLACEHOLDER = 59999;   // spkui lo sustituye por el puerto real del sidecar

// ── Detección, parseo y metadatos ────────────────────────────────────────────────────
/** ¿Es un fichero de Spork visual? (bloque app / page / component a nivel superior) */
/** `import "spkui"` + un spkui.spk (la LIBRERÍA que llama a spkui.exe) en la carpeta del fuente, en libs/ o en una carpeta superior:
 *  ahí `spkui` no es el marcador de app visual sino una lib normal que se inlinea (App, state, Col… las define ella). */
function importsSpkuiLib(s: string, dir: string): boolean {
  if (!/^[ \t]*import[ \t]+["'](?:spkui|vspk)["']/m.test(s)) return false;
  let d = pathResolve(dir);
  for (let i = 0; i < 8; i++) {
    for (const n of ['spkui.spk', 'vspk.spk']) if (existsSync(pathJoin(d, n)) || existsSync(pathJoin(d, 'libs', n))) return true;
    const up = pathDirname(d); if (up === d) break; d = up;
  }
  return false;
}

/** `import plot` · `import plot, web` · `import "plot" ; "web"` → una sentencia `import "x"` por librería (misma línea, sin mover números de línea).
 *  Solo toca líneas cuyos elementos son nombres simples o strings; `as`, `from`, `{ }`, `*`, `:` y las URLs con comas quedan igual. */
export function normalizeImports(source: string): string {
  // Solo se normalizan los import de nivel superior: dentro de un bloque { } (python{ }, bun{ }, js{ }…)
  // el código es de otro lenguaje y `import sys, clr` es un import de Python, no de Spork.
  let depth = 0;
  return source.split('\n').map((line) => {
    const out = depth === 0 ? normalizeImportLine(line) : line;
    const code = line.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '').replace(/(^|\s)#.*$/, '').replace(/\/\/.*$/, '');
    for (const ch of code) { if (ch === '{') depth++; else if (ch === '}' && depth > 0) depth--; }
    return out;
  }).join('\n');
}
function normalizeImportLine(line: string): string {
  return line.replace(/^([ \t]*)import[ \t]+(.+?)[ \t]*$/, (m, ind, rest) => {
    let tail = '';
    const c = rest.match(/^(.*?)([ \t]+#.*)$/); if (c) { rest = c[1]; tail = c[2]; }
    const segs = rest.split(/[;,]/).map((x: string) => x.trim());
    const ok = segs.every((x: string) => /^(?:"[^"\s;,]+"|'[^'\s;,]+'|[A-Za-z_][\w.-]*(?:=[\w.@/:+~-]+)?)$/.test(x));   // admite js=brain.js / cdn=lib@1.0.0 sin comillas
    if (!ok || (segs.length === 1 && /^["']/.test(segs[0]))) return m;
    return ind + segs.map((x: string) => `import "${x.replace(/^["']|["']$/g, '')}"`).join('; ') + tail;
  });
}

export function isVisual(source: string, dir?: string): boolean {
  const s = normalizeImports(source).replace(/^[ \t]*#.*$/gm, '');
  if (/^[ \t]*window[ \t]+["']/m.test(s)) return true;   // window "Título" { … }: ver window.ts
  const hasBlock = /^[ \t]*(app[ \t]+["']|page[ \t]+\w+[ \t]+["']|component[ \t]+\w+[ \t]*[({])/m.test(s);
  if (dir && !hasBlock && importsSpkuiLib(s, dir)) return false;
  if (/^[ \t]*import[ \t]+["']wasm=/m.test(s)) return true;   // import "wasm=x": módulo wasm para la página
  return /^(?:[^\n#]*;)?[ \t]*import[ \t]+["'](web|gui|spkui|pixi|zero|q5|three|three2|turtle|plot|graphics|canvas)["']/m.test(s) || /;[ \t]*import[ \t]+["'](web|gui|spkui|pixi|zero|q5|three|three2|turtle|plot|graphics|canvas)["']/.test(s) || /^[ \t]*(app[ \t]+["']|page[ \t]+\w+[ \t]+["']|component[ \t]+\w+[ \t]*[({])/m.test(s);
}

export function parseVisual(source: string): { nodes: any[]; errors: string[] } {
  const names = Object.keys(JS_MAPPING);
  const userFns = new Set([...source.matchAll(/\b(?:def|fn)\s+([A-Za-z_]\w*[?!]?)/g)].map(m => m[1]));
  const known = new Set([...names, ...userFns, '$backend']);
  const webFns = new Set(names);
  const errors: string[] = [];
  const parseExpr = (toks: any[]) => {
    try {
      const ast: any = new Parser(toks, known, webFns, true).parse();
      // errores de sintaxis dentro de un def/bloque: antes se descartaban y la función desaparecía sin aviso
      for (const pe of (ast.__parseErrors__ ?? []) as string[]) if (!errors.includes(pe)) errors.push(pe);
      return ast.body[0] ?? { type: 'Literal', value: 'null' };
    }
    catch { return { type: 'Literal', value: 'null' }; }
  };
  try { return { nodes: new UIParser(tokenize(source), parseExpr, known, webFns).parse() as any[], errors }; }
  catch (e: any) { return { nodes: [], errors: [String(e?.message ?? e)] }; }
}

/** `# @title "Mi app"`, `# @color #6750A4`, … en comentarios del fichero. */
export function parseMeta(source: string, fallbackTitle = 'Spork App'): Meta {
  const m: Record<string, string> = {};
  for (const l of source.split('\n')) { const x = l.match(/^#\s*@(\w+)\s+(.+)$/); if (x) m[x[1]] = x[2].trim().replace(/^["']|["']$/g, ''); }
  return {
    title: m.title ?? fallbackTitle, description: m.description ?? 'App creada con Spork',
    color: m.color ?? '#6750A4', bgColor: m.bgColor ?? '#f6f8fa', icon: m.icon ?? '',
    windowW: parseInt(m.windowW) || 900, windowH: parseInt(m.windowH) || 600,
    fullscreen: m.fullscreen === 'true', orientation: ['landscape', 'portrait'].includes(m.orientation) ? m.orientation : 'any',
  };
}

// ── Utilidades ───────────────────────────────────────────────────────────────────────
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s: string) => esc(s).replace(/"/g, '&quot;');
const unq = (v: any) => String(v ?? '').replace(/^["']|["']$/g, '');
const isLit = (n: any) => n?.type === 'Literal';
const kebab = (s: string) => s.replace(/([A-Z])/g, '-$1').toLowerCase();

const TAG: Record<string, string> = { text: 'span', row: 'div', col: 'div', stack: 'div', card: 'div', hstack: 'div', vstack: 'div', grid: 'div',
  badge: 'span', container: 'div', surface: 'div', divider: 'hr', link: 'a', gap: 'div', spacer: 'div' };
const CLS: Record<string, string> = { card: 'sz-card sz-center', container: 'sz-container', row: 'sz-row', hstack: 'sz-row', col: 'sz-col', stack: 'sz-col',
  vstack: 'sz-col', grid: 'sz-grid', h1: 'sz-h1', h2: 'sz-h2', h3: 'sz-h3', h4: 'sz-h4', p: 'sz-p', label: 'sz-label', strong: 'sz-bold',
  button: 'sz-btn sz-btn-filled', input: 'sz-input', textarea: 'sz-textarea', select: 'sz-select', badge: 'sz-badge', ul: 'sz-ul', ol: 'sz-ol',
  li: 'sz-li', img: 'sz-img', hr: 'sz-divider', divider: 'sz-divider', nav: 'sz-nav', footer: 'sz-footer' };
const VARIANT: Record<string, string> = { filled: 'sz-btn-filled', outline: 'sz-btn-outlined', outlined: 'sz-btn-outlined', text: 'sz-btn-text', danger: 'sz-btn-danger' };
const VOID = new Set(['input', 'img', 'br', 'hr']);
const RADIUS: Record<string, string> = { full: '99px', lg: '16px', md: '12px', sm: '8px', none: '0' };
const PAD: Record<string, string> = { compact: '6px 12px', normal: '11px 24px', spacious: '14px 28px' };

// ── Emisión de la UI ─────────────────────────────────────────────────────────────────
interface Ctx {
  frags: Frag[]; locals: string[]; comps: Map<string, any>; warnings: string[];
  subst?: Map<string, any>;             // parámetros de componente → expresión del que llama
  slot?: { nodes: any[]; ctx: Ctx };    // hijos de la llamada al componente en curso + el contexto del que llama (para emitirlos allí)
  state?: Map<string, { value: any; computed: boolean }>;   // el estado global de la página: aquí se registra el state{} local de cada instancia
  inst?: { n: number };                 // contador de instancias de componente (compartido entre contextos)
}

/** Sustituye los parámetros de un componente por las expresiones que recibió (reactivo sin coste). */
function sub(n: any, s?: Map<string, any>): any {
  if (!s || !n || typeof n !== 'object') return n;
  if (Array.isArray(n)) return n.map(x => sub(x, s));
  if (n.type === 'Identifier' && s.has(n.name)) return s.get(n.name);
  const o: any = {};
  for (const k in n) o[k] = sub(n[k], s);
  // `abierto = true` / `n += 1`: el destino de la asignación es un nombre (no un Identifier), así que se renombra aparte
  // (estado local del componente, o una prop que quien llama pasó como variable suya)
  if ((n.type === 'Assign' || n.type === 'TypedAssign' || n.type === 'CompoundAssign') && typeof n.name === 'string') {
    const r = s.get(n.name);
    if (r && r.type === 'Identifier') o.name = r.name;
  }
  return o;
}

const ref = (c: Ctx, f: Frag & { hand?: boolean }) => { c.frags.push({ ...f, locals: c.locals }); return `@@F${c.frags.length - 1}@@`; };
const expr = (c: Ctx, n: any) => ref(c, { expr: sub(n, c.subst) });
const handler = (c: Ctx, n: any) => ref(c, { stmts: sub((n?.type === 'Lambda' || n?.type === 'Block') ? n.body : [n], c.subst), hand: true } as any);

let forId = 0;
function ui(n: any, c: Ctx): string {
  switch (n?.type) {
    case 'UIText': return uiText(n.value, c);
    case 'UIElement': return element(n, c);
    case 'UIIf': {
      const alt = n.alternate?.length
        ? `<div class="sz-contents" data-spork-if="${expr(c, { type: 'UnaryOp', op: 'not', argument: n.test })}">${uiList(n.alternate, c)}</div>` : '';
      return `<div class="sz-contents" data-spork-if="${expr(c, n.test)}">${uiList(n.consequent, c)}</div>${alt}`;
    }
    case 'UIFor': {
      const inner: Ctx = { ...c, locals: [...c.locals, n.var] };
      const id = `__for${++forId}`;
      return `<div id="${id}" class="sz-contents" data-spork-for-src="${expr(c, n.iterable)}" data-spork-for-var="${escAttr(n.var)}"></div><template data-spork-for-template="${id}">${uiList(n.body, inner)}</template>`;
    }
    case 'ComponentCall': {
      const comp = c.comps.get(n.name);
      if (!comp) { c.warnings.push(`componente '${n.name}' no definido`); return ''; }
      const s = new Map<string, any>();
      for (const p of comp.params ?? []) s.set(p, { type: 'Literal', value: 'null' });
      for (const p of n.props ?? []) s.set(p.name, sub(p.value, c.subst));
      // state { x = 0 } dentro del componente: una variable de estado propia por instancia (Nombre_N_x), registrada en el estado global
      const localDefs = (comp.body ?? []).filter((x: any) => x?.type === 'StateDef').flatMap((x: any) => x.vars ?? []);
      if (localDefs.length && c.state && c.inst) {
        const id = ++c.inst.n;
        for (const v of localDefs) s.set(v.name, { type: 'Identifier', name: `${n.name}_${id}_${v.name}` });
        for (const v of localDefs) c.state.set((s.get(v.name) as any).name, { value: sub(v.value, s), computed: !!v.computed });
      } else if (localDefs.length) c.warnings.push(`state{} dentro del componente '${n.name}' no se puede usar aquí`);
      // los hijos de la llamada se emiten con el contexto de QUIEN LLAMA (sus parámetros, sus variables de for), no el del componente
      return uiList(comp.body, { ...c, subst: s, slot: { nodes: n.children ?? [], ctx: c } });
    }
    case 'UISlot': {
      if (!c.slot) { c.warnings.push(`'slot' solo tiene sentido dentro de un component`); return ''; }
      return uiList(c.slot.nodes, c.slot.ctx);
    }
    case 'RawHtml': return (n.code ?? '').trim();
    case 'RawJs': return `<script>${n.code}</script>`;
    case 'RawTs': { let js = n.code; try { js = transformSync(n.code, 'ts'); } catch {} return `<script>${js}</script>`; }
    case 'Literal': case 'InterpolatedString': case 'Identifier': case 'BinaryOp': case 'Call': case 'PropAccess': case 'IndexAccess':
    case 'Ternary': case 'RawExpr': return uiText(n, c);              // `p { "texto #{x}" }`: hijo que es una expresión
    case 'RawKotlin': return '';                                      // lo compila el target #@kt
    case 'StateDef': case 'StateLoadDef': case 'FunctionDef': case 'AsyncFunctionDef': case 'Assign': case 'TypedAssign': return '';
    default: if (n?.type) c.warnings.push(`'${n.type}' no se admite dentro de la UI`); return '';
  }
}
const TEXTY = new Set(['Literal', 'InterpolatedString', 'RawExpr']);
const uiList = (ns: any[], c: Ctx) => (ns ?? []).map(n => ui(n, c)).join('');

function uiText(v: any, c: Ctx): string {
  if (isLit(v)) return `<span>${esc(unq(v.value))}</span>`;
  if (v?.type === 'RawExpr') return `<span>${esc(unq(v.code))}</span>`;
  return `<span data-spork-text="${expr(c, v)}"></span>`;
}

// ── chart { type: "bar" label: "Ventas" xs: [...] ys: [...] title: "" xlabel: "" ylabel: "" } ──────────────
// Emite <div class="sz-chart" data-type/data-xs/data-ys…>. Los valores literales van fijos; los que dependen del estado
// (type: tipo, ys: datos…) van por data-spork-attrs, así que spork.js los reescribe al repintar y el renderer redibuja.
// El renderer (Chart.js desde jsdelivr, como libs/graphics.spk) se incrusta una sola vez por página.
const CHART_PROPS = ['type', 'label', 'title', 'xlabel', 'ylabel', 'xs', 'ys'];
const CHART_JS = `<script>(function(){if(window.__sporkChart)return;window.__sporkChart=1;
var COLORS=['#4d96ff','#ff6b6b','#6bcb77','#ffd93d','#ff922b','#cc5de8','#20c997','#f06595','#03dac6','#a78bfa'];
function load(cb){if(window.Chart)return cb();var q=window.__sporkChartQ;if(q){q.push(cb);return}window.__sporkChartQ=[cb];var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js';s.onload=function(){var l=window.__sporkChartQ;window.__sporkChartQ=null;l.forEach(function(f){f()})};document.head.appendChild(s)}
function arr(v){if(v==null||v==='')return[];if(Array.isArray(v))return v;v=String(v);if(v.charAt(0)==='['){try{return JSON.parse(v)}catch(e){}}return v.split(',')}
function draw(el){
  var g=function(k){return el.getAttribute('data-'+k)};
  var type=g('type')||'bar',label=g('label')||'',title=g('title')||'',xl=g('xlabel')||'',yl=g('ylabel')||'';
  var xs=arr(g('xs')),ys=arr(g('ys')).map(Number);
  var key=[type,label,title,xl,yl,g('xs'),g('ys')].join('|');
  if(el.__ck===key)return;el.__ck=key;
  load(function(){
    var cv=el.querySelector('canvas');if(!cv){cv=document.createElement('canvas');el.appendChild(cv)}
    if(cv.__c)cv.__c.destroy();
    var round=type==='pie'||type==='doughnut',col=COLORS[0];
    var data=type==='scatter'?ys.map(function(y,i){return{x:Number(xs[i]),y:y}}):ys;
    var ds={label:label,data:data,borderColor:col,borderWidth:2,fill:type==='line',tension:0.3,
      backgroundColor:round?ys.map(function(_,i){return COLORS[i%COLORS.length]}):col+(type==='line'?'33':'99')};
    cv.__c=new Chart(cv,{type:type,data:{labels:type==='scatter'?undefined:xs,datasets:[ds]},
      options:{responsive:true,plugins:{title:{display:!!title,text:title},legend:{display:round}},
        scales:round?{}:{x:{title:{display:!!xl,text:xl}},y:{title:{display:!!yl,text:yl}}}}});
  });
}
var t=0;function scan(){if(t)return;t=requestAnimationFrame(function(){t=0;document.querySelectorAll('.sz-chart').forEach(draw)})}
new MutationObserver(scan).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['data-type','data-label','data-title','data-xlabel','data-ylabel','data-xs','data-ys']});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',scan);else scan();
})();</script>`;

/** Valor fijo de una propiedad: texto/número, o array de ellos (como JSON); null si depende del estado. */
function staticChartVal(v: any): string | null {
  if (isLit(v)) return unq(v.value);
  if (v?.type === 'ArrayLiteral' && (v.elements ?? []).every(isLit)) return JSON.stringify(v.elements.map((e: any) => unq(e.value)));
  return null;
}

function chartEl(n: any, c: Ctx): string {
  const attrs: string[] = [], reactive: string[] = [];
  let style = 'max-width:600px;margin:16px auto;width:100%';
  for (const p of n.props ?? []) {
    if (CHART_PROPS.includes(p.name)) {
      const sv = staticChartVal(p.value);
      if (sv !== null) attrs.push(`data-${p.name}="${escAttr(sv)}"`);
      else reactive.push(`${JSON.stringify('data-' + p.name)}:${expr(c, p.value)}`);
    } else if (p.name === 'width' && isLit(p.value)) style = style.replace('max-width:600px', `max-width:${/^\d+$/.test(unq(p.value.value)) ? unq(p.value.value) + 'px' : unq(p.value.value)}`);
    else c.warnings.push(`<chart>: propiedad '${p.name}' no reconocida (usa ${CHART_PROPS.join(', ')})`);
  }
  if (n.id) attrs.unshift(`id="${escAttr(n.id)}"`);
  if (reactive.length) attrs.push(`data-spork-attrs="${escAttr(`{${reactive.join(',')}}`)}"`);
  const once = !(c.frags as any).__chartJs; (c.frags as any).__chartJs = true;
  return `<div class="sz-chart" style="${escAttr(style)}" ${attrs.join(' ')}></div>${once ? CHART_JS : ''}`;
}

function element(n: any, c: Ctx): string {
  if (n.tag === 'chart') return chartEl(n, c);
  if (n.tag === 'sketch') { c.warnings.push(`<${n.tag}> no está soportado en esta versión`); return ''; }
  const tag = TAG[n.tag] ?? n.tag;
  const attrs: string[] = [], onAttr: string[] = [], reactive: string[] = [], style: string[] = [], props: any[] = n.props ?? [];
  let cls = CLS[n.tag] ?? '', dynCls = '', inner: string | null = null;
  const prop = (name: string) => props.find(p => p.name === name)?.value;
  const lit = (name: string) => { const v = prop(name); return isLit(v) ? unq(v.value) : null; };
  const on = (evt: string, v: any) => onAttr.push(`${evt.replace(/^@|^on/i, '').toLowerCase()}:${handler(c, v)}`);
  if (n.id) attrs.push(`id="${escAttr(n.id)}"`);

  for (const p of props) {
    const name: string = p.name, v = p.value;
    if (name.startsWith('@') || /^on[A-Z]/.test(name)) on(name, v);
    else if (name === 'x-show' || name === 'x-if') attrs.push(`data-spork-if="${expr(c, v)}"`);
    else if (name === 'x-text' || (name === 'text' && !isLit(v) && v?.type !== 'RawExpr')) attrs.push(`data-spork-text="${expr(c, v)}"`);
    else if (name === 'text') inner = esc(unq(isLit(v) ? v.value : v.code));
    else if (name === 'bind') attrs.push(`data-spork-bind="${expr(c, isLit(v) ? { type: 'Identifier', name: unq(v.value) } : v)}"`);
    else if (name === 'class') { if (isLit(v)) cls = (cls + ' ' + unq(v.value)).trim(); else dynCls = expr(c, v); }
    else if (name === 'style') {
      if (isLit(v)) style.push(unq(v.value));
      else if (v?.type === 'HashLiteral' && v.pairs.every(([, x]: any) => isLit(x)))
        style.push(v.pairs.map(([k, x]: any) => `${kebab(unq(k.value ?? k.name))}:${unq(x.value)}`).join(';'));
      else attrs.push(`data-spork-style="${expr(c, v)}"`);
    }
    else if (name === 'bgColor' && isLit(v)) style.push(`background:${unq(v.value)}`);
    else if (name === 'textColor' && isLit(v)) style.push(`color:${unq(v.value)}`);
    else if (name === 'borderWidth' && isLit(v)) style.push(`border:${unq(v.value)} solid ${lit('borderColor') ?? '#ccc'}`);
    else if (name === 'borderRadius' && isLit(v)) style.push(`border-radius:${RADIUS[unq(v.value)] ?? unq(v.value)}`);
    else if (name === 'align' && isLit(v) && ['col', 'row', 'card', 'page'].includes(n.tag)) { const a = unq(v.value); style.push(a === 'center' ? 'align-items:center;text-align:center' : a === 'end' || a === 'right' ? 'align-items:flex-end;text-align:right' : 'align-items:flex-start;text-align:left'); }
    else if (name === 'padding' && isLit(v)) style.push(`padding:${PAD[unq(v.value)] ?? unq(v.value)}`);
    else if (name === 'borderColor' || name === 'label' || (name === 'size' && (n.tag === 'gap' || n.tag === 'spacer'))) continue;
    else if (name.startsWith('x-')) reactive.push(`${JSON.stringify(name.slice(2))}:${expr(c, v)}`);
    else if (name === 'variant' && n.tag === 'button' && isLit(v)) cls = cls.replace('sz-btn-filled', '') + ' ' + (VARIANT[unq(v.value)] ?? 'sz-btn-filled');
    else if (isLit(v)) { const s = unq(v.value); if (s === 'true') attrs.push(escAttr(name)); else if (s !== 'false') attrs.push(`${escAttr(name)}="${escAttr(s)}"`); }
    else reactive.push(`${JSON.stringify(name)}:${expr(c, v)}`);
  }
  for (const e of n.events ?? []) on(e.name, e.value);

  if (n.tag === 'gap' || n.tag === 'spacer') {
    // tamaño: `gap 32`, `gap 1.5rem`, `gap { size: "48px" }`; sin tamaño 2rem (spacer es alias de gap, según el manual)
    const k = n.children ?? [], k0 = k.length === 1 ? (k[0]?.type === 'UIText' ? k[0].value : k[0]) : null;
    const pos = isLit(k0) ? unq(k0.value) : k0?.type === 'RawExpr' ? unq(k0.code) : null;
    const s = lit('size') ?? pos;
    const z = s ? (/^\d+(\.\d+)?$/.test(s) ? s + 'px' : s) : '2rem';
    style.push(`width:${z};height:${z};flex:none`);
    inner = '';
  }
  if (cls) attrs.push(`class="${escAttr(cls)}"`);
  if (dynCls) reactive.push(`"class":${JSON.stringify(cls.replace(/\s+/g, ' ').trim() + ' ')} + (${dynCls})`);
  if (onAttr.length) attrs.push(`data-spork-on="${onAttr.join(';')}"`);
  if (style.length) attrs.push(`style="${escAttr(style.join(';'))}"`);
  if (reactive.length) attrs.push(`data-spork-attrs="${escAttr(`{${reactive.join(',')}}`)}"`);   // las comillas del JSON van como &quot; (si no, el atributo se corta y src/href dinámicos no se aplican)
  const open = `<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''}>`;

  if (VOID.has(tag)) { const l = lit('label'); return l ? `<label class="sz-field"><span class="sz-label">${esc(l)}</span>${open}</label>` : open; }
  if (inner === null) {
    const kids = n.children ?? [];
    const only = kids.length === 1 ? (kids[0]?.type === 'UIText' ? kids[0].value : TEXTY.has(kids[0]?.type) ? kids[0] : null) : null;
    if (only && isLit(only)) inner = esc(unq(only.value));
    else if (only?.type === 'RawExpr') inner = esc(unq(only.code));
    else inner = uiList(kids, c);
  }
  return `${open}${inner}</${tag}>`;
}

// proc("assets/x.exe" | "x.py" | "x.js"): la página lanza un proceso hijo y habla con él por líneas (stdin/stdout). Solo ficheros bajo la carpeta de la página.
const PROC_SERVER = `const __procs = new Map<number, any>(); let __pn = 0;
const __procBase = (Bun.env.SPORK_SCRIPT_DIR || import.meta.dir) as string;
const __procPush = (o: any) => { try { (globalThis as any).__ws?.send(JSON.stringify(o)); } catch {} };
async function spk_proc_open(path: string) {
  const { resolve, sep } = await import('node:path');
  let f = resolve(__procBase, String(path));
  if (!/\\.[A-Za-z0-9]+$/.test(f)) { const t = [process.platform === 'win32' ? f + '.exe' : f, f + '.py']; for (const c of t) if (await Bun.file(c).exists()) { f = c; break; } }   // sin extensión: .exe / binario / .py
  if (f !== __procBase && !f.startsWith(__procBase + sep)) throw new Error('proc: solo ficheros dentro de la carpeta de la app: ' + path);
  if (!(await Bun.file(f).exists())) throw new Error('proc: no existe ' + path);
  const ext = f.split('.').pop()!.toLowerCase();
  const cmd = ext === 'py' ? (Bun.which('uv') ? [Bun.which('uv')!, 'run', '-q', '--no-project', f] : [Bun.which('python3') ?? Bun.which('python') ?? 'python', '-u', f]) : (ext === 'js' || ext === 'ts' || ext === 'mjs') ? [process.execPath, 'run', f] : [f];
  const id = ++__pn;
  const p = Bun.spawn(cmd, { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe', cwd: __procBase, env: { ...process.env, SPORK_SCRIPT_DIR: __procBase }, windowsHide: true });
  __procs.set(id, p);
  const pump = async (s: ReadableStream<Uint8Array>, k: string) => {
    const dec = new TextDecoder(); let buf = '';
    for await (const ch of s as any) { buf += dec.decode(ch, { stream: true }); let i; while ((i = buf.indexOf('\\n')) >= 0) { __procPush({ ev: 'proc', pid: id, k, line: buf.slice(0, i).replace(/\\r$/, '') }); buf = buf.slice(i + 1); } }
    if (buf) __procPush({ ev: 'proc', pid: id, k, line: buf });
  };
  const o = pump(p.stdout, 'out'), e = pump(p.stderr, 'err');
  p.exited.then(async c => { await Promise.all([o, e]); __procs.delete(id); __procPush({ ev: 'proc', pid: id, k: 'exit', code: c }); });
  return id;
}
function spk_proc_send(id: number, line: string) { const p = __procs.get(id); if (!p) return false; p.stdin.write(String(line).endsWith('\\n') ? String(line) : line + '\\n'); p.stdin.flush(); return true; }
function spk_proc_close(id: number) { const p = __procs.get(id); if (p) { try { p.kill(); } catch {} __procs.delete(id); } return true; }
process.on('exit', () => { for (const p of __procs.values()) { try { p.kill(); } catch {} } });`;
const PROC_FNS = ['spk_proc_open', 'spk_proc_send', 'spk_proc_close'];

function usesProcCall(n: any): boolean {
  if (!n || typeof n !== 'object') return false;
  if (Array.isArray(n)) return n.some(usesProcCall);
  if (n.type === 'Call' && !n.isMethod && n.name === 'proc') return true;
  for (const k in n) if (k !== 'type' && usesProcCall(n[k])) return true;
  return false;
}

// ── Backend: bun{} y python{} → módulo TypeScript con servidor WebSocket ───────────────
function rawCode(n: any, cwd: string, warnings: string[], read: (p: string) => string | null): string {
  const code: string = n.code ?? '';
  const m = code.trim().match(/^use\s*[:=]\s*["']([^"']+)["']$/);
  if (!m) return code;
  const text = read(m[1]);
  if (text === null) { warnings.push(`use: "${m[1]}" no encontrado (${cwd})`); return ''; }
  return text;
}

function backendCalls(nodes: any): { fn: string; args: (string | null)[]; result: string | null }[] {
  const out: { fn: string; args: (string | null)[]; result: string | null }[] = [];
  const isB = (n: any) => n?.type === 'Call' && n.isMethod && n.object?.type === 'Identifier' && n.object.name === '$backend';
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    const v = n.type === 'Assign' ? (n.value?.type === 'Await' ? n.value.argument : n.value) : (n.type === 'Await' ? n.argument : n);
    if (isB(v)) { out.push({ fn: v.name, args: (v.args ?? []).map((a: any) => a?.type === 'Identifier' ? a.name : null), result: n.type === 'Assign' ? n.name : null }); n.args && walk(n.args); return; }
    for (const k in n) if (k !== 'type') walk(n[k]);
  };
  walk(nodes);
  return out;
}

function buildBackend(bun: any[], py: any[], all: any, globals: Set<string>, cwd: string, warnings: string[], errors: string[], read: (p: string) => string | null, extra: { code: string; fns: string[] } = { code: '', fns: [] }): string | null {
  if (!bun.length && !py.length && !extra.fns.length) return null;
  const parts: string[] = [], fns: string[] = [...extra.fns];
  if (extra.code) parts.push(extra.code);
  for (const n of bun) {
    const code = rawCode(n, cwd, warnings, read); parts.push(code);
    for (const m of code.matchAll(/(?:^|\n)\s*(?:export\s+)?(?:async\s+)?function\s+(\w+)\s*\(/g)) fns.push(m[1]);
    for (const m of code.matchAll(/(?:^|\n)\s*(?:export\s+)?const\s+(\w+)\s*=\s*(?:async\s*)?(?:\(|function\b|\w+\s*=>)/g)) fns.push(m[1]);
  }
  const calls = backendCalls(all); let ci = 0, inl = 0;
  for (const n of py) {
    try {
      const code = rawCode(n, cwd, warnings, read);
      const def = code.match(/^\s*def\s+(\w+)\s*\(([^)]*)\)/m);
      let name: string, params: string[], out: string[] | undefined;
      if (def) { name = def[1]; params = def[2].split(',').map(p => p.trim().split(':')[0].trim().split('=')[0].trim()).filter(Boolean); }
      else {
        const site = calls[ci++];
        if (!site) {
          // bloque suelto (sin def ni $backend.x()): se ejecuta en el servidor con las variables globales que usa y devuelve las que asigna
          const used = detectUsedVars(code, globals), fn = `py_blk${++inl}`;
          parts.push(`async function ${fn}(${used.join(', ')}) {\n  ${emitPythonBlock(code, new Set(used), n.line ?? 0, undefined, true)}\n  const __vars: Record<string, any> = {};\n  for (const k of ${JSON.stringify([...new Set([...used, ...detectPyAssignedVars(code)])])}) if ((globalThis as any)[k] !== undefined) __vars[k] = (globalThis as any)[k];\n  return { vars: __vars, out: (globalThis as any).__pyOut ?? '' };\n}`);
          fns.push(fn);
          if ((n as any).__slot) (n as any).__slot.code = `{ const __r = await $backend.${fn}(${used.map(u => `typeof ${u} !== 'undefined' ? ${u} : null`).join(', ')}); Object.assign(globalThis, __r.vars); __spkWeb.write(__r.out); }`;
          continue;
        }
        name = site.fn; params = site.args.map((a, i) => a ?? `__arg${i}`); out = site.result ? [site.result] : undefined;
      }
      const res = def || !out ? 'globalThis.__result__' : `globalThis[${JSON.stringify(out[0])}]`;
      parts.push(`async function ${name}(${params.join(', ')}) {\n  ${params.map(p => `globalThis[${JSON.stringify(p)}] = ${p};`).join(' ')}\n  ${emitPythonBlock(code, new Set(params), n.line ?? 0, out)}\n  return ${res};\n}`);
      fns.push(name);
    } catch (e: any) { errors.push(String(e?.message ?? e)); }
  }
  const names = [...new Set(fns)].filter(f => !f.startsWith('__'));
  return `// backend generado por spork (bun{} / python{})
${parts.join('\n\n')}

const __fns: Record<string, Function> = { ${names.join(', ')} };
const __okOrigin = (o: string | null) => { if (!o || o === 'null') return true; try { const h = new URL(o).hostname; return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.localhost'); } catch { return false; } };
const __srv = Bun.serve({
  hostname: '127.0.0.1', port: Number(Bun.env.SPORK_WS_PORT ?? 0),
  fetch(req, server) {
    if (!__okOrigin(req.headers.get('origin'))) return new Response('forbidden', { status: 403 });
    return server.upgrade(req) ? undefined : new Response('WS only', { status: 400 });
  },
  websocket: { async message(ws, msg) {
    (globalThis as any).__ws = ws;
    const { id, fn, args } = JSON.parse(String(msg));
    try { ws.send(JSON.stringify({ id, result: (await __fns[fn]?.(...(args ?? []))) ?? null })); }
    catch (e: any) { ws.send(JSON.stringify({ id, error: String(e?.message ?? e) })); }
  } },
});
(globalThis as any).__sporkWsPort = __srv.port;
Bun.write(Bun.stderr, 'WS_PORT=' + __srv.port + '\\n');
`;
}

// ── Emisión principal ────────────────────────────────────────────────────────────────
export interface WebOpts { /** modo script: el programa espera a window.__spkWasmReady sin incrustar el arranque (lo antepone el llamador) */ awaitWasm?: boolean; /** si está definido (p. ej. 'assets/' o ''), spork.min.js/css se enlazan como ficheros en ese prefijo y se devuelven en WebResult.assets, en vez de incrustarse */ assetsPrefix?: string; cwd: string; read?: (p: string) => string | null; pwa?: boolean; /** sin backend Bun (APK Android): load_server { } se ejecuta en el propio WebView como state_load */ serverless?: boolean; /** script de arranque de un wasm{} propio (glue + .wasm en base64); el rawJs espera a que cargue */ wasmBoot?: string }

export function emitWeb(nodes: any[], meta: Meta, opts: WebOpts): WebResult {
  const errors: string[] = [], warnings: string[] = [];
  const read = opts.read ?? (() => null);
  const comps = new Map<string, any>(), prog: any[] = [], bun: any[] = [], py: any[] = [], headHtml: string[] = [], bodyHtml: string[] = [], rawJs: string[] = [];
  const pages: any[] = []; let app: any;
  const SKIP = new Set(['RawExpr', 'Import', '_ResolvedImport']);
  const take = (n: any, lib: boolean) => {
    switch (n?.type) {
      case 'AppDef': app = n; (n.components ?? []).forEach((x: any) => comps.set(x.name, x)); break;
      case 'PageDef': pages.push(n); break;
      case 'ComponentDef': comps.set(n.name, n); break;
      case 'RawBun': bun.push(n); break;
      case 'IfStatement':
        if (lib && n.test?.type === 'Identifier' && n.test.name === '__main__') break;   // `if __main__ { … }` de una lib: solo cuando se ejecuta ella sola
        prog.push(n); break;
      case 'FunctionDef': case 'AsyncFunctionDef': {
        // def f(a, b) { bun { … return x } }: en el navegador un bun{} no corre, así que la función pasa al servidor (bun) y aquí queda
        // una función que la llama con $backend. Así la misma lib sirve como script de bun y como página.
        const only = (n.body ?? []).length === 1 && n.body[0]?.type === 'RawBun' ? n.body[0] : null;
        if (!only || !n.name) { prog.push(n); break; }
        const ps = (n.params ?? []).map((q: any) => typeof q === 'string' ? q : q?.name).filter(Boolean).join(', ');
        bun.push({ ...only, code: `async function ${n.name}(${ps}) {\n${only.code ?? ''}\n}` });
        prog.push({ ...n, body: [{ type: 'RawJs', code: `return $backend.${n.name}(${ps});` }] });   // sigue siendo una FunctionDef: se iza con las demás y la ven todas
        break;
      }
      case 'RawPython':
        py.push(n);
        // python{} sin def: bloque que corre en el punto exacto del programa; buildBackend rellena este hueco con la llamada al backend
        if (!/^\s*def\s+\w+\s*\(/m.test(n.code ?? '')) { (n as any).__slot = { type: 'RawJs', code: '' }; prog.push((n as any).__slot); }
        break;
      case 'RawHtml': (lib ? headHtml : bodyHtml).push(minHtmlScripts((n.code ?? '').trim())); break;
      case 'RawJs': rawJs.push(minLib(n.code ?? '', 'js')); break;
      case 'RawTs': { try { rawJs.push(minLib(transformSync(n.code ?? '', 'ts'), 'js')); } catch { rawJs.push(n.code ?? ''); } break; }
      case 'RawKotlin': break;                                     // lo compila el target #@kt
      case 'WasmcBlock': break;                                    // wasmc{}: lo compila spork.ts (wasmcBootFor) y llega como wasmBoot
      case 'Import':                                               // import "cdn=…" / "js=…": <script src> en el <head> (antes del programa y de los ts{})
        if (n.kind && n.src && (n.alias || n.names?.length)) { prog.push(n); break; }   // módulo ES (import * as x / { a, b } from "cdn=…"): import() dentro del programa
        if (n.kind && n.src) { const tag = `<script src="${escAttr(n.src)}"></script>`; if (!headHtml.includes(tag)) headHtml.push(tag); }
        break;
      case 'RawRust': case 'WasiBlock': case 'WasmBlock': if (n.type === 'WasmBlock' && opts.wasmBoot) break; warnings.push(`${n.type}: ignorado en Spork web`); break;
      case 'TargetBlock':                                          // @if target == "web" { … } (libs): se aplana, así sus funciones se izan como las demás; los bloques de otros targets no corren aquí
        if (n.target === 'web') (n.body ?? []).forEach((x: any) => take(x, lib));
        break;
      case undefined: break;
      default: if (!SKIP.has(n.type) && !(n.type === 'Literal' && n.value === 'null')) prog.push(n);
    }
  };
  // con wasm{} propio: los js{} que viven DENTRO de app/page/componentes esperan a que cargue el wasm (los de nivel superior ya los envuelve el arranque)
  if (opts.wasmBoot) {
    headHtml.push(`<script>${safeInline(opts.wasmBoot)}</script>`);   // arranca la carga ya en el <head>: los js{} de la página (inline en el body) la esperan
    const seen = new Set<any>();
    const wrap = (x: any): void => {
      if (!x || typeof x !== 'object' || seen.has(x)) return; seen.add(x);
      if (Array.isArray(x)) { x.forEach(wrap); return; }
      if (x.type === 'RawJs' && typeof x.code === 'string' && !x.__wasmWrapped) { x.code = `window.__spkWasmReady.then(function(){\n${x.code}\n});`; x.__wasmWrapped = true; return; }
      for (const k of Object.keys(x)) if (k !== 'parent') wrap(x[k]);
    };
    for (const n of nodes) if (n && n.type !== 'RawJs') wrap(n);
  }
  for (const n of nodes) take(n, !!n.__lib);

  // Cuerpos de página/app: estado, state_load, funciones y UI
  const bodies: { node: any; page: boolean }[] = [];
  if (app) { bodies.push({ node: { body: app.body ?? [] }, page: false }); }
  for (const p of [...(app?.pages ?? []), ...pages]) bodies.push({ node: p, page: true });
  const script = !bodies.length;                                  // sin app/page: solo código Spork para el navegador
  if (script && !prog.length && !rawJs.length && !bodyHtml.length && !headHtml.length) errors.push('No hay ningún bloque app ni page ni código en el archivo');

  const state = new Map<string, { value: any; computed: boolean }>();
  const loads: any[] = [], servers: any[] = [], uiBodies: { route: string | null; nodes: any[] }[] = [];
  const multi = (app?.pages ?? []).length + pages.length > 1;
  for (const { node, page } of bodies) {
    const body: any[] = node.body ?? [];
    const sd = body.filter(x => x.type === 'StateDef');
    const vars: any[] = sd.length ? sd.flatMap(x => x.vars) : body.filter(x => x.type === 'Assign' || x.type === 'TypedAssign').map(x => ({ name: x.name, value: x.value, computed: false }));
    for (const v of vars) state.set(v.name, { value: v.value, computed: !!v.computed });
    for (const x of body) {
      if (x.type === 'StateLoadDef') loads.push(x);
      else if (x.type === 'LoadServerDef') (opts.serverless ? loads : servers).push(x);
      else if (x.type === 'FunctionDef' || x.type === 'AsyncFunctionDef' || x.type === 'StructDef' || x.type === 'EnumDef') prog.push(x);
    }
    const ui = body.filter(x => !['StateDef', 'StateLoadDef', 'LoadServerDef', 'Assign', 'TypedAssign', 'FunctionDef', 'AsyncFunctionDef', 'StructDef', 'EnumDef'].includes(x.type));
    uiBodies.push({ route: page && multi ? (node.route ?? '/') : null, nodes: ui });
  }
  if (multi) state.set('__route', { value: { type: 'Literal', value: `"${(app?.pages?.[0] ?? pages[0]).route ?? '/'}"` }, computed: false });

  // UI
  const ctx: Ctx = { frags: [], locals: [], comps, warnings, state, inst: { n: 0 } };
  const html = uiBodies.map(b => {
    const inner = uiList(b.nodes, ctx);
    return b.route === null ? inner
      : `<div class="sz-contents" data-spork-if="${ref(ctx, { expr: { type: 'BinaryOp', op: '==', left: { type: 'Identifier', name: '__route' }, right: { type: 'Literal', value: JSON.stringify(b.route) } } })}">${inner}</div>`;
  }).join('\n');

  // Estado y state_load también pasan por emitJs
  const names = [...state.keys()];
  const initIdx = names.map(n => ctx.frags.push({ expr: state.get(n)!.value, locals: [] }) - 1);
  const loadIdx = loads.map(l => ctx.frags.push({ stmts: l.body ?? [], locals: [] }) - 1);

  const topNames = new Set<string>([...names, ...prog.filter(x => x.type === 'Assign' || x.type === 'TypedAssign').map(x => x.name)]);
  // load_server { }: el cuerpo (Spork) se compila para Bun como una función del backend que devuelve las variables de state que asigna;
  // la página la llama al cargar y vuelca el resultado en el state (igual que state_load, pero el fetch ocurre en el servidor: sin CORS).
  const assignedIn = (n: any, out: Set<string>): Set<string> => { if (!n || typeof n !== 'object') return out; if (Array.isArray(n)) { n.forEach(x => assignedIn(x, out)); return out; } if ((n.type === 'Assign' || n.type === 'TypedAssign') && typeof n.name === 'string') out.add(n.name); for (const k in n) if (k !== 'type') assignedIn(n[k], out); return out; };
  const srvAssigned = servers.map(l => [...assignedIn(l.body ?? [], new Set())].filter(v => state.has(v)));
  const srvGlobals = [...new Set(srvAssigned.flat())];
  let extra: { code: string; fns: string[] } = { code: '', fns: [] };
  if (servers.length) {
    const rr = emitJs({ type: 'Program', body: [] } as any, { cwd: opts.cwd, globals: srvGlobals, frags: servers.map(l => ({ stmts: l.body ?? [], locals: [] })) });
    errors.push(...rr.errors); warnings.push(...rr.warnings);
    const fnCode = servers.map((_, k) => { const f = rr.frags[k] ?? '', vs = srvAssigned[k].join(', ');
      return `async function spk_load_${k}() {\n  ${vs ? `let ${vs};\n  ` : ''}${/^\(async \(\) =>/.test(f) ? 'await ' + f : f}\n  return { ${vs} };\n}`; });
    extra = { code: [rr.code.trim(), ...fnCode].filter(Boolean).join('\n\n'), fns: servers.map((_, k) => `spk_load_${k}`) };
  }
  const usesProc = usesProcCall([prog, bodies.map(b => b.node)]);
  if (usesProc) extra = { code: [extra.code, PROC_SERVER].filter(Boolean).join('\n\n'), fns: [...extra.fns, ...PROC_FNS] };
  const backend = buildBackend(bun, py, [prog, bodies.map(b => b.node)], topNames, opts.cwd, warnings, errors, read, extra);
  const r = emitJs({ type: 'Program', body: prog } as any, { cwd: opts.cwd, globals: names, frags: ctx.frags, target: 'web', scoped: script, rawText: [...rawJs, ...bodyHtml, ...headHtml].join('\n'), awaitWasm: !!(opts.wasmBoot || opts.awaitWasm) });
  errors.push(...r.errors); warnings.push(...r.warnings, ...ctx.warnings);
  const F = (i: number) => r.frags[i] ?? 'null';
  // Handlers → funciones globales hoisteadas (`__hN($event, fila…)`); el resto de frags son expresiones para el intérprete de spork.js.
  const hoisted: string[] = [];
  const callOf = (i: number) => {
    const f: any = ctx.frags[i];
    if (!f.hand) return F(i);
    const code = F(i).replace(/^\(async \(\) => \{/, 'return (async () => {');
    const loc = (f.locals ?? []) as string[];
    hoisted.push(`function __h${i}(event${loc.map(l => ', ' + l).join('')}) {
  if (event && event.type === 'submit') event.preventDefault();
  let __r; try { __r = (() => { ${code} })(); } catch (__e) { console.error('[handler]', __e); throw __e; } finally { Spork.refresh(); }
  if (__r && __r.then) __r.then(Spork.refresh, Spork.refresh);
  return __r;
}`);
    return `__h${i}($event${loc.map(l => ', ' + l).join('')})`;
  };
  const attrOf = (s: string) => s.replace(/@@F(\d+)@@/g, (_, i) => escAttr(callOf(+i)));
  const body = attrOf(html);

  const hasComputed = names.some(n => state.get(n)!.computed);
  const stateJs = `window.__state = {};
` + names.map(n => state.get(n)!.computed
    ? ''
    : `Object.defineProperty(window, ${JSON.stringify(n)}, { configurable: true, enumerable: true, get: () => __state[${JSON.stringify(n)}], set: v => { Spork.set(${JSON.stringify(n)}, v); } });`).filter(Boolean).join('\n');
  const computedJs = names.map((n, k) => state.get(n)!.computed
    ? `Object.defineProperty(window, ${JSON.stringify(n)}, { configurable: true, enumerable: true, get: () => (${F(initIdx[k])}) });` : '').filter(Boolean).join('\n');
  const stateInit = names.map((n, k) => state.get(n)!.computed ? '' : `Spork.init({ ${JSON.stringify(n)}: (${F(initIdx[k])}) });`).filter(Boolean).join('\n');
  const watchJs = hasComputed ? names.filter(n => !state.get(n)!.computed).map(n => `Spork.watch(${JSON.stringify(n)}, () => Spork.refresh());`).join('\n') : '';
  const loadJs = loadIdx.map(i => `(async () => { try { ${F(i)} } catch (e) { console.error('[state_load]', e); } finally { Spork.refresh(); } })();`).join('\n');

  const serverLoadJs = servers.map((_, k) => `(async () => { try { const __r = await $backend.spk_load_${k}(); Object.assign(globalThis, __r); } catch (e) { console.error('[load_server]', e); } finally { Spork.refresh(); } })();`).join('\n');

  const usesBackend = backend !== null || /\$backend\b/.test(JSON.stringify(ctx.frags));

  // runtime reactivo (spork.js, ~20 KB): solo si la página lo usa (data-spork-*, estado, Spork.*, state/watch/batch, router, backend)
  const rtCorpus = [body, bodyHtml.join('\n'), headHtml.join('\n'), r.code, hoisted.join('\n'), rawJs.join('\n'), computedJs, stateInit, watchJs, loadJs, serverLoadJs, multi ? ROUTER : '', usesBackend ? BACKEND_CLIENT : ''].join('\n');
  const needsRt = !script && (names.length > 0 || /\bSpork\b|data-spork-|\b(state|batch|watch)\s*\(|__state\b/.test(rtCorpus));
  const RT_JS = needsRt ? jsMin() : '';
  let doc = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="theme-color" content="${escAttr(meta.color)}">
<title>${esc(meta.title)}</title>
<!--HEAD-->
${script ? '' : (opts.assetsPrefix !== undefined ? `<link rel="stylesheet" href="${opts.assetsPrefix}spork.min.css">\n` : `<style>${safeInline(shakeCss(cssMin(), ['<div class="sz-page"><pre class="sz-console">', body, bodyHtml.join('\n'), headHtml.join('\n'), r.code, hoisted.join('\n'), rawJs.join('\n'), WEB_RUNTIME, RT_JS, ROUTER, BACKEND_CLIENT].join('\n')))}</style>\n`)}<style>${script ? ((rawJs.length || headHtml.some(h => h.includes('<script>')) || /\bdocument\.(createElement|getElementById|querySelector|body)|\bcanvas\b/.test(r.code)) ? CONSOLE_CSS.replace(/html,body\{margin:0;height:100%;background:#111\}/, 'html,body{margin:0;height:100%;background:#f6f8fa}') : CONSOLE_CSS) : theme(meta)}</style>${headHtml.length ? '\n' + headHtml.join('\n') : ''}
</head>
<body>
<div id="app"><div class="sz-page">
${body}
${script ? '<pre id="spork-console" class="sz-console"></pre>\n<script>(function(){var a=document.getElementById("app"),h=document.documentElement;function f(){var c=!!a.querySelector("canvas");a.classList.toggle("sz-hc",c);h.classList.toggle("sz-hc",c)}f();new MutationObserver(f).observe(a,{childList:true,subtree:true})})()</script>' : ''}
${bodyHtml.join('\n')}
</div></div>
${usesBackend ? `<script>window.__bunPort = ${WS_PLACEHOLDER};\n${BACKEND_CLIENT}</script>\n` : ''}${(script || !needsRt) ? '' : (opts.assetsPrefix !== undefined ? `<script src="${opts.assetsPrefix}spork.min.js"></script>\n` : `<script>${safeInline(jsMin())}</script>\n`)}<script>/*@@MAIN@@*/
${script ? WEB_RUNTIME : '/*@@RT@@*/'}${stateJs}
${safeInline(r.code)}
${safeInline(hoisted.join('\n'))}
${computedJs}
${stateInit}
${watchJs}
${opts.wasmBoot ? safeInline(`window.__spkWasmReady.then(function(){\n${rawJs.join('\n')}\nwindow.__spkWasmIsReady=true;window.dispatchEvent(new Event('spork-wasm-ready'));\n}).catch(function(e){console.error('wasm:',e);var d=document.createElement('pre');d.style.color='#c00';d.textContent='Error cargando wasm: '+e;document.body.prepend(d);});`) : safeInline(rawJs.join('\n'))}
${multi ? ROUTER : ''}
${loadJs}
${serverLoadJs}
</script>
</body>
</html>
`;
  // WEB_RUNTIME (__spkWeb: print, input, workers, ficheros…) solo si el código de la página lo referencia
  doc = doc.replace('/*@@RT@@*/', () => doc.includes('__spkWeb') ? WEB_RUNTIME : '');
  // el <script> principal (runtime + programa) sin sangrías, comentarios ni espacios de más: jsmin.ts (no renombra nada)
  { const m = '<script>/*@@MAIN@@*/', a = doc.indexOf(m), z = doc.lastIndexOf('</script>\n</body>');
    if (a >= 0 && z > a) doc = doc.slice(0, a) + '<script>\n' + minifyJs(doc.slice(a + m.length, z)) + '\n' + doc.slice(z); }
  return { html: doc, backend, meta, errors, warnings, ...(opts.assetsPrefix !== undefined && !script ? { assets: { ...(needsRt ? { [`${opts.assetsPrefix}spork.min.js`]: jsMin() } : {}), [`${opts.assetsPrefix}spork.min.css`]: shakeCss(cssMin(), doc + '\n' + RT_JS) } } : {}) };
}

// ── PWA ──────────────────────────────────────────────────────────────────────────────
/** Ficheros de una PWA: index.html (con manifest + service worker), manifest.json y sw.js. */
export function genPwa(html: string, meta: Meta, hasIcon: boolean, extraAssets: string[] = []): Record<string, string> {
  const head = `<link rel="manifest" href="manifest.json">
<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="${escAttr(meta.title)}">${hasIcon ? '\n<link rel="apple-touch-icon" href="icon.png">' : ''}`;
  const reg = `<script>if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});</script>\n</body>`;
  const cache = `spork-${meta.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return {
    'index.html': html.replace('<!--HEAD-->', head).replace('</body>', reg),
    'manifest.json': JSON.stringify({
      name: meta.title, short_name: meta.title, description: meta.description, start_url: './', scope: './',
      display: meta.fullscreen ? 'fullscreen' : 'standalone', orientation: meta.orientation,
      background_color: meta.bgColor, theme_color: meta.color,
      icons: hasIcon ? [192, 512].map(s => ({ src: 'icon.png', sizes: `${s}x${s}`, type: 'image/png', purpose: 'any maskable' })) : [],
    }, null, 2),
    'sw.js': `const CACHE = '${cache}', ASSETS = ['./', 'index.html', 'manifest.json'${hasIcon ? ", 'icon.png'" : ''}${extraAssets.map(a => `, '${a}'`).join('')}];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim())));
self.addEventListener('fetch', e => { if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request))); });
`,
  };
}

// ── Tema, CSS y runtime de cliente ───────────────────────────────────────────────────
function theme(m: Meta): string {
  const rgb = (h: string) => { const x = h.replace('#', '').padEnd(6, '0'); return [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16) || 0); };
  const [r, g, b] = rgb(m.bgColor), dark = (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.4;
  const surface = dark ? '#' + [r, g, b].map(v => Math.round(v * 0.9).toString(16).padStart(2, '0')).join('') : '#ffffff';
  // Solo se sobrescriben los tokens de spork.css con los de `# @color` / `# @bgColor`.
  return `:root{--sz-primary:${m.color};--sz-bg:${m.bgColor};--sz-surface:${surface};--sz-on-surface:${dark ? '#e6e1e5' : '#1c1b1f'}}`;
}

const ROUTER = `window.go = p => { __route = p; location.hash = p; };
window.__sporkGo = window.go;   // nombre antiguo (ejemplos anteriores)
Spork.set('__route', location.hash.slice(1) || __route);
addEventListener('hashchange', () => { __route = location.hash.slice(1) || '/'; });`;
const CONSOLE_CSS = 'html,body{margin:0;height:100%;background:#111}#spork-console{position:fixed;inset:0;box-sizing:border-box;margin:0;padding:12px 16px;overflow:auto;background:#111;color:#e6e6e6;font:14px/1.45 ui-monospace,Consolas,monospace;white-space:pre-wrap;word-break:break-word}#spork-console:empty{display:none}html:has(canvas),html:has(canvas) body{background:#f6f8fa}#app:has(canvas) #spork-console{top:auto;max-height:30vh;border-top:1px solid #333}html.sz-hc,html.sz-hc body{background:#f6f8fa}#app.sz-hc #spork-console{top:auto;max-height:30vh;border-top:1px solid #333}';
// Quita comentarios y espacios del JS incrustado (librerías js{}); sin renombrar ni reordenar. Si falla, devuelve el original.
const minLib = (code: string, loader: 'js' | 'ts'): string => {
  if (!code || code.length < 2000) return code;
  if (/\btypeof\s+(exports|module|define)\b/.test(code)) return code;   // UMD: Bun reescribe exports/module y rompe la librería (p. ej. Chart.js)
  try { const out = transformSync(code, loader, 'ws'); return out && out.length ? out : code; } catch { return code; }
};
// <script> inline (sin src) dentro de un html { } de librería: mismo recorte de comentarios/espacios
const minHtmlScripts = (html: string): string => html.replace(/<script>([\s\S]*?)<\/script>/g, (m, js) => { const o = minLib(js, 'js'); return o === js ? m : '<script>' + o + '</script>'; });
const safeInline = (code: string) => code.replace(/<\/script/gi, '<\\/script');

const BACKEND_CLIENT = `(() => {
  let ws, id = 0; const P = {}, Q = [];
  const open = () => { if (ws && ws.readyState < 2) return;
    ws = new WebSocket('ws://127.0.0.1:' + window.__bunPort);
    ws.onopen = () => Q.splice(0).forEach(m => ws.send(m));
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.ev) { (window.__bkEv || []).forEach(f => f(m)); return; } const p = P[m.id]; if (!p) return; delete P[m.id]; m.error ? p.rej(new Error(m.error)) : p.res(m.result); };
    ws.onclose = () => { ws = null; }; };
  window.$backend = new Proxy({}, { get: (_, fn) => (...a) => new Promise((res, rej) => {
    const i = ++id; P[i] = { res, rej }; const m = JSON.stringify({ id: i, fn, args: a });
    open(); ws.readyState === 1 ? ws.send(m) : Q.push(m); }) });
})();`;
