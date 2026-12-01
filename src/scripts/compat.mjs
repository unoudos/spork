// scripts/compat.mjs — comprueba que lo que genera Spork para el navegador/spkui cabe en el motor más antiguo que queremos soportar.
// Uso:  bun scripts/compat.mjs [safari15]      (por defecto safari15 ≈ WebKitGTK 2.38 / Ubuntu 22.04)
import esbuild from 'esbuild'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = process.argv[2] || 'safari15';
let bad = 0;
const files = ['libs/assets/spork.js', 'libs/assets/spork.css', 'dist/core/sporkc.core.js'];
for (const rel of files) {
  const f = path.join(root, rel); if (!fs.existsSync(f)) { console.log('omitido:', rel); continue; }
  try {
    const r = esbuild.transformSync(fs.readFileSync(f, 'utf8'), { loader: rel.endsWith('.css') ? 'css' : 'js', target, logLevel: 'silent' });
    console.log('OK     ', rel, '→', target);
  } catch (e) { bad++; console.log('FALLA  ', rel, '→', target); const u = new Map(); for (const m of e.errors || []) u.set(m.text, (u.get(m.text) || 0) + 1); for (const [t, n] of u) console.log('   ', n + '×', t); }
}
// CSS/JS que el motor viejo no entiende y esbuild no baja (se cubren en spkui/src/compat.js)
const risky = { 'libs/assets/spork.css': [/color-mix\(/g, /:has\(/g, /@container/g, /scrollbar-width/g, /dvh|svh/g],
                'libs/assets/spork.js': [/showOpenFilePicker|showSaveFilePicker|showDirectoryPicker/g, /navigator\.(serial|usb|bluetooth)/g, /structuredClone|\.at\(-?\d|replaceAll|Object\.hasOwn|findLast|toSorted/g] };
for (const [rel, res] of Object.entries(risky)) {
  const f = path.join(root, rel); if (!fs.existsSync(f)) continue; const t = fs.readFileSync(f, 'utf8');
  for (const re of res) { const n = (t.match(re) || []).length; if (n) console.log(`AVISO  ${rel}: ${n}× ${re.source}`); }
}
process.exit(bad ? 1 : 0);
