// scripts/build-core.mjs — empaqueta core/ para el navegador, run y spkui Android (sin Bun):
//   dist/core/sporkc.core.js  (IIFE → globalThis.SporkCore)   ← entry_web.ts: lo usan run (webcompile.rs) y spkui Android
//   dist/core/sporkc.js       (IIFE → modo Brython: <script type="text/spork">)   ← browser.ts
//   dist/core/libs/           libs .spk y assets que el core necesita en el navegador (se copian de ../libs)
// Uso:  bun scripts/build-core.mjs [--no-minify] [--out=carpeta]
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = await (async () => {
  try { return await import('esbuild'); } catch {}
  try { return createRequire(path.join(root, '../spkui-android/tools/package.json'))('esbuild'); } catch {}
  throw new Error('no encuentro esbuild: ejecuta «bun install» en src/');
})();
const arg = n => (process.argv.find(a => a.startsWith('--' + n + '=')) || '').split('=')[1];
const min = !process.argv.includes('--no-minify');
const out = path.resolve(arg('out') || path.join(root, 'dist', 'core')); fs.mkdirSync(out, { recursive: true });
const common = { bundle: true, platform: 'neutral', format: 'iife', target: 'es2022', loader: { '.css': 'text', '.js': 'text' },
  minifyWhitespace: min, minifySyntax: min, logLevel: 'warning', define: { 'import.meta.dir': '"."' } };
await esbuild.build({ ...common, entryPoints: [path.join(root, 'core/entry_web.ts')], globalName: 'SporkCore', outfile: path.join(out, 'sporkc.core.js') });
await esbuild.build({ ...common, entryPoints: [path.join(root, 'core/browser.ts')], globalName: 'Spork_', outfile: path.join(out, 'sporkc.js') });
// libs que el navegador/spkui pueden pedir (las mismas que antes tenía core/libs)
const LIBS = ['chartjs.spk', 'cheerio.spk', 'p5sound.spk', 'q5.spk', 'sqlite.spk', 'three.spk', 'assets/spork.js', 'assets/spork.css'];
for (const l of LIBS) { const dst = path.join(out, 'libs', l); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(path.join(root, 'libs', l), dst); }
const kb = f => (fs.statSync(path.join(out, f)).size / 1024).toFixed(0) + ' KB';
console.log('sporkc.js:', kb('sporkc.js')); console.log('core:', kb('sporkc.core.js'), '→', out);
