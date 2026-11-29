// browser.ts — sporkc.js "tipo Brython": <script src="sporkc.js"></script> + <script type="text/spork">…</script>
// Compila el Spork de la página a JS en el propio navegador (sin servidor, sin Bun) y lo ejecuta, en orden.
import './assets_web';
import { compileScript } from './spork_core';
import { setHost, type Host } from './host';

declare const document: any, window: any, XMLHttpRequest: any;

const get = (url: string): string | null => {
  try { const x = new XMLHttpRequest(); x.open('GET', url, false); x.send(); return (x.status === 200 || (x.status === 0 && x.responseText)) ? x.responseText : null; } catch { return null; }
};
const base = (): string => document.baseURI;
const abs = (p: string): string => new URL(p.replace(/^\/__inline\//, ''), base()).href;   // compileScript usa /__inline/ como carpeta virtual: = la de la página

const host: Host = {
  readText: (p) => get(abs(p.replace(/^\/+/, ''))),
  readBytes: () => null,
  exists: (p) => get(abs(p.replace(/^\/+/, ''))) !== null,
  transform: (code, loader) => {
    if (loader === 'js') return String(code);
    const sc = window.__sucrase;                                      // ts{}: ts-strip.js opcional (<script src="ts-strip.js">)
    if (!sc) throw new Error('ts{} necesita ts-strip.js cargado antes que sporkc.js');
    return sc.transform(String(code), { transforms: ['typescript'], disableESTransforms: true }).code;
  },
  cwd: '/', libDirs: ['/spork-libs'],
  stderr: (s) => console.error(s.replace(/\n$/, '')),
};

function ensureConsole(): void {
  if (document.getElementById('spork-console')) return;
  const pre = document.createElement('pre');
  pre.id = 'spork-console';
  pre.style.cssText = 'white-space:pre-wrap;font:14px/1.4 monospace;margin:8px;';
  document.body.appendChild(pre);
}

function fail(name: string, errors: string[]): void {
  const msg = `Spork (${name}):\n` + errors.join('\n');
  console.error(msg);
  ensureConsole();
  const pre = document.getElementById('spork-console'); if (pre) { const d = document.createElement('div'); d.style.color = '#c33'; d.textContent = msg; pre.appendChild(d); }
}

/** Compila y ejecuta un trozo de Spork. Devuelve el JS generado (o null si hubo errores). */
export function run(src: string, name = 'inline'): string | null {
  const r = compileScript(src, name);
  r.warnings.forEach((w) => console.warn('Spork:', w));
  if (!r.ok) { fail(name, r.errors); return null; }
  if (r.js.includes('__spkWeb')) ensureConsole();
  const el = document.createElement('script');
  el.textContent = r.js + `\n//# sourceURL=spork:${name}.js`;
  document.head.appendChild(el);
  return r.js;
}

export function compile(src: string, name = 'inline'): { ok: boolean; js: string; errors: string[]; warnings: string[] } { return compileScript(src, name); }

function start(): void {
  setHost(host);
  const tags: any[] = Array.from(document.querySelectorAll('script[type="text/spork"]'));
  tags.forEach((t, i) => {
    const src = t.getAttribute('src');
    const code = src ? get(abs(src)) : t.textContent;
    if (code == null) { fail(src ?? 'inline', [`no se pudo cargar ${src}`]); return; }
    run(code, src ? src.split('/').pop()!.replace(/\.spk$/, '') : `inline${i}`);
  });
}

if (typeof document !== 'undefined') {
  setHost(host);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
}
