// Comprueba si hay una versión nueva de @bjorn3/browser_wasi_shim y la descarga.
//   bun src/vendor/update-wasi-shim.ts          → comprueba y actualiza si hay nueva
//   bun src/vendor/update-wasi-shim.ts --check  → solo comprueba
// Tras actualizar: regenera run/src/sporkc.js (bun build) y recompila spork.exe (cargo build --release) y recompila los .spk con #@wasi-web.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PKG  = '@bjorn3/browser_wasi_shim';
const FILE = join(import.meta.dir, 'browser_wasi_shim.js');
const checkOnly = process.argv.includes('--check');

const cur = readFileSync(FILE, 'utf8').match(/browser_wasi_shim@([\d.]+[^\s/]*)\//)?.[1] ?? '?';
const reg = await fetch(`https://registry.npmjs.org/${PKG}/latest`);
if (!reg.ok) { console.error(`✘ npm respondió ${reg.status}`); process.exit(1); }
const latest = ((await reg.json()) as { version: string }).version;

console.log(`vendorizada: ${cur}  ·  última en npm: ${latest}`);
if (cur === latest) { console.log('✔ ya está al día'); process.exit(0); }
if (checkOnly) { console.log(`⚠ hay versión nueva (${latest}); ejecuta sin --check para descargarla`); process.exit(2); }

const r = await fetch(`https://cdn.jsdelivr.net/npm/${PKG}@${latest}/+esm`);
if (!r.ok) { console.error(`✘ jsDelivr respondió ${r.status}`); process.exit(1); }
const src = (await r.text()).replace(/^\/\/# sourceMappingURL=.*$/m, '');
if (!/export\s*\{/.test(src) || !src.includes('WASI')) { console.error('✘ el fichero descargado no parece el shim; no se toca nada'); process.exit(1); }
writeFileSync(FILE + '.bak', readFileSync(FILE));
writeFileSync(FILE, src, 'utf8');
console.log(`✔ actualizado ${cur} → ${latest} (copia anterior: browser_wasi_shim.js.bak)`);
console.log('  Ahora: regenera sporkc.js (y spork.exe) y prueba un #@wasi-web antes de dar por buena la subida.');
