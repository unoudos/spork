// scripts/sync.mjs — copia dist/core/sporkc.core.js a donde se usa: spkui (webcompile.rs lo incrusta) y spkui Android (assets).
// Uso:  bun scripts/sync.mjs         (después de «bun run build:core»)
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'dist/core/sporkc.core.js');
if (!fs.existsSync(src)) { console.error('falta dist/core/sporkc.core.js: ejecuta «bun run build:core»'); process.exit(1); }
for (const d of ['../spkui/src/web', '../spkui-android/app/src/main/assets/spork']) {
  const dir = path.resolve(root, d);
  if (!fs.existsSync(dir)) { console.log('omitido (no existe):', d); continue; }
  fs.copyFileSync(src, path.join(dir, 'sporkc.core.js')); console.log('copiado →', d + '/sporkc.core.js');
}
