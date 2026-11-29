// Compila los runtimes de SporkZero (TS → JS autónomo) a ../ . Uso:  bun libs/assets/src/build.ts
import { $ } from 'bun';
import { dirname, join } from 'path';
const dir = dirname(import.meta.path), out = join(dir, '..');
for (const n of ['SporkZero', 'SporkZeroWebGL'])
  await $`bun build ${join(dir, n + '.runtime.ts')} --format=iife --minify --outfile=${join(out, n + '.runtime.js')}`;
