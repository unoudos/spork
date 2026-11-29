import './host_bun';
import './assets_bun';   // registran el Host y los assets de Bun antes de cargar core/ (antes lo hacían los puentes lexer.ts, parser.ts…)
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import { spawnSync } from 'node:child_process';
import { tokenize } from './core/lexer'; import { Parser } from './core/parser'; import { emitJs } from './core/emitter_js';
import { JS_MAPPING } from './core/prelude_js';
const PRELUDE_NAMES = Object.keys(JS_MAPPING);
const norm = (t: string) => t.split('\n').map(l => l.replace(/\s*([\[\],])\s*/g, '$1').trimEnd()).filter(l => l.length).join('\n');
const loose = (t: string) => t.replace(/[\s"',]/g, '');
const expected = (src: string) => { const i = src.indexOf('# EXPECT:'); if (i < 0) return null; return src.slice(i + 9).split('\n').filter(l => l.startsWith('#')).map(l => l.replace(/^# ?/, '')).join('\n').trim(); };
const files: string[] = [];
const collect = (p: string) => { if (statSync(p).isDirectory()) { for (const f of readdirSync(p)) if (!f.startsWith('.') && f !== 'src' && !f.endsWith('_out')) collect(join(p, f)); } else if (p.endsWith('.spk')) files.push(p); };
collect(process.argv[2]); mkdirSync('/tmp/js_new', { recursive: true });
let ok = 0, emitted = 0, withExp = 0, same = 0, crash = 0;
for (const f of files) {
  const src = readFileSync(f, 'utf8'); const name = basename(f, '.spk');
  const userFns = new Set([...src.matchAll(/\b(?:def|fn)\s+([A-Za-z_]\w*[?!]?)/g)].map(m => m[1]));
  try {
    const ast = new Parser(tokenize(src), new Set([...PRELUDE_NAMES, ...userFns]), new Set(PRELUDE_NAMES), true).parse();
    const r = emitJs(ast as any);
    if (r.errors.length) { console.log(`· ${name}: emit errors ${r.errors[0].slice(0, 80)}`); continue; }
    emitted++;
    const p = `/tmp/js_new/${name}.js`; writeFileSync(p, r.code);
    const ex = expected(src);
    const run = spawnSync('bun', [p], { encoding: 'utf8', timeout: 15000, input: '' });
    if (ex === null) { console.log(`✔ ${name} (sin EXPECT, exit ${run.status})`); continue; }
    withExp++; const got = (run.stdout ?? '').trim();
    if (norm(got) === norm(ex) || loose(got) === loose(ex)) { same++; console.log(`✔ ${name}`); }
    else console.log(`≠ ${name}\n   esperado: ${JSON.stringify(ex.slice(0, 100))}\n   obtenido: ${JSON.stringify(got.slice(0, 100))}${run.stderr ? '\n   stderr: ' + run.stderr.split('\n')[0].slice(0, 100) : ''}`);
  } catch (e: any) { crash++; console.log(`✘ ${name}: ${String(e.message).slice(0, 90)}`); }
}
console.log(`\nemitter nuevo: emitidos ${emitted}/${files.length}, con EXPECT ${withExp}, coinciden ${same}, fallos del emisor ${crash}`);
