// test-htx-all.mjs — ¿qué .htx arrancan con la plantilla (sporkc.js + código en línea)? Los ejecuta en jsdom y muestra la primera salida/error.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const { JSDOM } = createRequire(path.join(here, '../../../spkui-android/tools/package.json'))('jsdom');
const js = fs.readFileSync(path.join(here, '../../dist/core/sporkc.js'), 'utf8');
const walk = (d, o = [], k = 0) => { if (k < 4 && fs.existsSync(d)) for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith('.') || ['node_modules', 'wasm_out', 'pkg', 'target', 'rust_out', 'assets', 'dist', 'ejemplo-htx'].includes(e.name)) continue; const f = path.join(d, e.name); e.isDirectory() ? walk(f, o, k + 1) : /\.htx$/i.test(e.name) && o.push(f); } return o; };
const files = ['old/ejemplos', 'src/tests', 'libs'].flatMap((d) => walk(path.join(root, d)));
let ok = 0, bad = 0;
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8').replace(/<\/script/gi, '<\\/script');
  const html = `<!doctype html><html><body><div id="app"><pre id="spork-console"></pre></div><script type="text/spork">\n${src}\n</script></body></html>`;
  const errs = []; const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'http://localhost/', pretendToBeVisual: true });
  dom.window.console.error = (...a) => errs.push(a.join(' ')); dom.window.console.warn = () => {}; dom.window.console.log = () => {};
  try { dom.window.eval(js); } catch (e) { errs.push('EXC ' + e.message); }
  await new Promise((r) => setTimeout(r, 300));
  const out = (dom.window.document.getElementById('spork-console')?.textContent ?? '').trim();
  const rel = path.relative(root, f).replace(/\\/g, '/');
  const e = errs.find((x) => !/^Spork:/.test(x));
  if (e) { bad++; console.log('✘', rel, '→', e.replace(/\s+/g, ' ').slice(0, 150)); } else { ok++; console.log('✔', rel, '→', JSON.stringify(out.split('\n')[0].slice(0, 60))); }
}
console.log(`\n${ok} arrancan · ${bad} con error · de ${files.length} .htx`);
process.exit(0);
