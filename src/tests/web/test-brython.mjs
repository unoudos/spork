// test-brython.mjs — carga una página con <script src="spork.js"> + <script type="text/spork"> en jsdom y mira la salida.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const { JSDOM } = createRequire(path.join(here, '../../../spkui-android/tools/package.json'))('jsdom');
const js = fs.readFileSync(path.join(here, '../../dist/core/sporkc.js'), 'utf8');
const page = (body) => `<!doctype html><html><head></head><body>${body}</body></html>`;
async function t(name, body, check) {
  const errs = []; const dom = new JSDOM(page(body), { runScripts: 'dangerously', url: 'http://localhost/', pretendToBeVisual: true });
  dom.window.console.error = (...a) => errs.push(a.join(' ')); dom.window.console.warn = () => {};
  dom.window.eval(js); await new Promise((r) => setTimeout(r, 50));
  const out = dom.window.document.getElementById('spork-console')?.textContent ?? '';
  const ok = check(out, errs, dom.window); console.log((ok ? '✔' : '✘') + ' ' + name + '  → ' + JSON.stringify(out.slice(0, 80)) + (errs.length ? ' ERR:' + errs[0].slice(0, 120) : ''));
}
await t('print', '<script type="text/spork">\nputs "hola desde Spork"\n</script>', (o) => o.includes('hola desde Spork'));
await t('funciones+bucle', '<script type="text/spork">\ndef suma(a, b) { a + b }\nputs suma(2, 3)\n</script>', (o) => o.includes('5'));
await t('DOM', '<div id="x"></div><script type="text/spork">\nputs "ok"\n</script>', (o) => o.includes('ok'));
await t('error de sintaxis', '<script type="text/spork">\ndef (((\n</script>', (o, e) => e.length > 0);
