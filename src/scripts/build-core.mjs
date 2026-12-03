// scripts/build-core.mjs — empaqueta core/ para el navegador, run y spkui Android (sin Bun):
//   dist/core/sporkc.core.js  (IIFE → globalThis.SporkCore)   ← entry_web.ts: lo usan run (webcompile.rs) y spkui Android
//   dist/core/sporkw.js       (IIFE → modo Brython: <script type="text/spork">)   ← browser.ts
//   dist/core/libs/           libs .spk y assets que el core necesita en el navegador (se copian de ../libs)
// Uso:  bun scripts/build-core.mjs [--no-minify] [--out=carpeta]
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = await (async () => {
  try { return await import('esbuild'); } catch {}
  try { return createRequire(path.join(root, '../spkui-android/tools/package.json'))('esbuild'); } catch {}
  throw new Error('no encuentro esbuild: ejecuta «bun install» en src/');
})();
// spork-ui (../../spork-ui) es el ORIGINAL de spork.js y spork.css: se copian a libs/assets antes de compilar,
// y al final se le devuelven spork.min.js y spork.min.css regenerados. Si la carpeta no existe, se usa libs/assets tal cual.
const SPORK_UI = path.resolve(root, '..', 'spork-ui');
const hasUi = fs.existsSync(path.join(SPORK_UI, 'spork.js'));
if (hasUi) for (const f of ['spork.js', 'spork.css']) {
  const a = fs.readFileSync(path.join(SPORK_UI, f)), dst = path.join(root, 'libs/assets', f);
  if (!fs.existsSync(dst) || !a.equals(fs.readFileSync(dst))) { fs.writeFileSync(dst, a); console.log('spork-ui →', 'libs/assets/' + f); }
}
const arg = n => (process.argv.find(a => a.startsWith('--' + n + '=')) || '').split('=')[1];
const min = !process.argv.includes('--no-minify');
const out = path.resolve(arg('out') || path.join(root, 'dist', 'core')); fs.mkdirSync(out, { recursive: true });
// libs/assets (spork.js, spork.css, ui.js) se incrustan como texto: se minifican antes, también renombrando variables
// (spork.js no usa eval/new Function: tiene su propio intérprete). Aligera sporkc.core.js, sporkw.js y el html generado.
const minText = { name: 'min-text', setup(b) {
  b.onLoad({ filter: /[\\/]libs[\\/].*\.(css|js)$/ }, async a => {
    const src = fs.readFileSync(a.path, 'utf8');
    try {
      const { code } = await esbuild.transform(src, { loader: a.path.endsWith('.css') ? 'css' : 'js', minify: true, legalComments: 'none' });
      return { contents: code, loader: 'text' };
    } catch (e) { console.warn('min-text: lo dejo sin minificar', a.path, e.message); return { contents: src, loader: 'text' }; }
  });
} };
const common = { bundle: true, platform: 'neutral', format: 'iife', target: 'es2022', loader: { '.css': 'text', '.js': 'text' },
  minify: min, logLevel: 'warning', define: { 'import.meta.dir': '"."' }, plugins: min ? [minText] : [] };
await esbuild.build({ ...common, entryPoints: [path.join(root, 'core/entry_web.ts')], globalName: 'SporkCore', outfile: path.join(out, 'sporkc.core.js') });
await esbuild.build({ ...common, entryPoints: [path.join(root, 'core/browser.ts')], globalName: 'Spork_', outfile: path.join(out, 'sporkw.js') });
// libs que el navegador/spkui pueden pedir (las mismas que antes tenía core/libs)
const LIBS = ['chartjs.spk', 'cheerio.spk', 'p5sound.spk', 'q5.spk', 'sqlite.spk', 'three.spk', 'assets/spork.js', 'assets/spork.css'];
for (const l of LIBS) { const dst = path.join(out, 'libs', l); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(path.join(root, 'libs', l), dst); }
// versiones .min sueltas para páginas que las enlazan a mano (plantilla/ui.html): ui.min.js, spork.min.js, spork.min.css
if (min) for (const [src, dst] of [['ui.js', 'ui.min.js'], ['spork.js', 'spork.min.js'], ['spork.css', 'spork.min.css']]) {
  const code = fs.readFileSync(path.join(root, 'libs/assets', src), 'utf8');
  const r = await esbuild.transform(code, { loader: src.endsWith('.css') ? 'css' : 'js', minify: true, legalComments: 'none' });
  fs.writeFileSync(path.join(out, 'libs/assets', dst), r.code);
  if (hasUi && dst.startsWith('spork.')) fs.writeFileSync(path.join(SPORK_UI, dst), r.code);   // spork.min.js / spork.min.css
}
const kb = f => (fs.statSync(path.join(out, f)).size / 1024).toFixed(0) + ' KB';
console.log('sporkw.js:', kb('sporkw.js')); console.log('core:', kb('sporkc.core.js'), '→', out);
