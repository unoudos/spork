// lint_generated.ts — analiza el código que genera Spork: busca "fugas" (código emitido que el programa no usa)
// y comprueba que compila.
//
//   bun lint_generated.ts                       # todos los ejemplos, los tres targets
//   bun lint_generated.ts --targets ts,kt --only 12 --shard 2/6 --verbose
//
// Qué mide por target:
//   ts  bloques de nivel superior (const/function/class…) sin ninguna referencia desde el resto del programa, marcas
//       sueltas (/*@L, RawExpr…) y sintaxis válida (Bun.Transpiler).
//   kt  declaraciones de nivel superior del runtime (private fun, object, SporkError…) sin referencias, y compilación
//       con kotlinc si está instalado.
//   rs  warnings de `dead_code` del compilador sobre main.rs + prelude.rs + runtime.rs, y `cargo check`.
// "Muerto" se calcula por punto fijo: un bloque que solo usan otros bloques muertos también cuenta.
import './host_bun';
import './assets_bun';   // registran el Host y los assets de Bun antes de cargar core/ (antes lo hacían los puentes lexer.ts, parser.ts…)
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { tokenize } from './core/lexer'; import { Parser } from './core/parser'; import { emitJs } from './core/emitter_js';
import { JS_MAPPING } from './core/prelude_js';

const argv = process.argv.slice(2);
const opt = (n: string, d?: string) => { const i = argv.indexOf('--' + n); return i >= 0 ? (argv[i + 1] ?? 'true') : d; };
const flag = (n: string) => argv.includes('--' + n);
const here = import.meta.dir;
const dir = resolve(opt('dir', join(here, '..', 'ejemplos'))!);
const targets = (opt('targets', 'ts,kt,rs')!).split(',');
const only = opt('only'); const verbose = flag('verbose');
const shard = (opt('shard') ?? '').match(/^(\d+)\/(\d+)$/);
const work = join(process.env.TEMP ?? process.env.TMPDIR ?? '/tmp', 'spk_lint');
const home = process.env.USERPROFILE ?? process.env.HOME ?? '';
const has = (cmd: string) => spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd]).status === 0 ||
  existsSync(join(home, '.cargo', 'bin', cmd + (process.platform === 'win32' ? '.exe' : '')));

import { blocks, dead, KT_DECL, KT_RUNTIME_NAME } from './deadcode';

interface Row { name: string; target: string; srcLines: number; outLines: number; deadLines: number; deadNames: string[]; compile: 'ok' | 'ERROR' | 'omitido'; note?: string }
const rows: Row[] = [];

function lintTs(file: string, src: string): Row {
  const name = basename(file, '.spk');
  const names = new Set(Object.keys(JS_MAPPING));
  const userFns = new Set([...src.matchAll(/\b(?:def|fn)\s+([A-Za-z_]\w*[?!]?)/g)].map(m => m[1]));
  const ast = new Parser(tokenize(src), new Set([...names, ...userFns]), new Set(names), true).parse();
  const r = emitJs(ast as any);
  if (r.errors.length) return { name, target: 'ts', srcLines: src.split('\n').length, outLines: 0, deadLines: 0, deadNames: [], compile: 'ERROR', note: 'emit: ' + r.errors[0].slice(0, 80) };
  const bs = blocks(r.code, /^(?:export\s+)?(?:async\s+)?(?:const|let|var|function\*?|class)\s+([A-Za-z_$][\w$]*)/, n => n.startsWith('__'));
  const d = dead(bs);
  let compile: Row['compile'] = 'ok'; let note = '';
  try { new Bun.Transpiler({ loader: 'ts' }).transformSync(r.code); } catch (e: any) { compile = 'ERROR'; note = String(e.message).split('\n')[0].slice(0, 100); }
  const marks = r.code.match(/\/\*@L|RawExpr|nodo no soportado/g);
  if (marks) note += ` marcas sueltas: ${marks.length}`;
  return { name, target: 'ts', srcLines: src.split('\n').length, outLines: r.code.split('\n').length, deadLines: d.reduce((s, b) => s + b.lines.length, 0), deadNames: d.map(b => b.name!), compile, note: note.trim() || undefined };
}

async function lintKt(file: string, src: string): Promise<Row> {
  const name = basename(file, '.spk'); const d = join(work, 'kt', name); rmSync(d, { recursive: true, force: true }); mkdirSync(d, { recursive: true });
  writeFileSync(join(d, name + '.spk'), '#@kt\n' + src.split('\n').filter(l => !/^#@(kt|rs|rust|wasi|wasm|pwa|worker)(-spk|-web)?\b/.test(l)).join('\n'));
  const { compileKtTarget } = await import('./spork_kt');
  const log = console.log; console.log = () => {};                       // el compilador es ruidoso
  try { await compileKtTarget(join(d, name + '.spk'), d); } catch { /* sin kotlinc: el .kt ya está escrito */ } finally { console.log = log; }
  const kt = join(d, name + '.kt');
  if (!existsSync(kt)) return { name, target: 'kt', srcLines: src.split('\n').length, outLines: 0, deadLines: 0, deadNames: [], compile: 'ERROR', note: 'no se generó el .kt' };
  const code = readFileSync(kt, 'utf8').split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
  const bs = blocks(code, KT_DECL, KT_RUNTIME_NAME);
  const dd = dead(bs).filter(b => b.name !== 'main');
  let compile: Row['compile'] = 'omitido'; let note: string | undefined;
  if (has('kotlinc')) {
    const k = spawnSync('kotlinc', [kt, '-d', join(d, 'out')], { encoding: 'utf8', timeout: 180000, shell: process.platform === 'win32' });
    compile = k.status === 0 ? 'ok' : 'ERROR'; if (k.status !== 0) note = ((k.stderr || '') + (k.stdout || '')).split('\n').find(l => /error:/.test(l))?.slice(0, 120);
  }
  return { name, target: 'kt', srcLines: src.split('\n').length, outLines: code.split('\n').length, deadLines: dd.reduce((s, b) => s + b.lines.length, 0), deadNames: dd.map(b => b.name!), compile, note };
}

async function lintRs(file: string, src: string): Promise<Row> {
  const name = basename(file, '.spk'); const d = join(work, 'rs', name); rmSync(d, { recursive: true, force: true }); mkdirSync(d, { recursive: true });
  writeFileSync(join(d, name + '.spk'), '#@rs-spk\n' + src.split('\n').filter(l => !/^#@(kt|rs|rust|wasi|wasm|pwa|worker)(-spk|-web)?\b/.test(l)).join('\n'));
  const { compileToRust } = await import('./spork_rs');
  const log = console.log; console.log = () => {};
  try { await compileToRust(join(d, name + '.spk'), d); } catch { /* */ } finally { console.log = log; }
  const sd = join(d, 'rust_out', 'src'); const mainRs = join(sd, 'main.rs');
  if (!existsSync(mainRs)) return { name, target: 'rs', srcLines: src.split('\n').length, outLines: 0, deadLines: 0, deadNames: [], compile: 'ERROR', note: 'no se generó main.rs' };
  const lines = (f: string) => existsSync(join(sd, f)) ? readFileSync(join(sd, f), 'utf8').split('\n').length : 0;
  const outLines = lines('main.rs') + lines('prelude.rs') + lines('runtime.rs');
  let compile: Row['compile'] = 'omitido'; let note: string | undefined; const deadNames: string[] = []; let deadLines = 0;
  if (has('cargo')) {
    writeFileSync(mainRs, readFileSync(mainRs, 'utf8').replace(/dead_code,\s*/g, '').replace(/,\s*dead_code/g, ''));   // que el compilador sí avise
    const env = { ...process.env, PATH: `${process.env.PATH}${process.platform === 'win32' ? ';' : ':'}${join(home, '.cargo', 'bin')}`, CARGO_TERM_COLOR: 'never' };
    const c = spawnSync('cargo', ['check', '--message-format', 'short', '--manifest-path', join(d, 'rust_out', 'Cargo.toml')], { encoding: 'utf8', timeout: 240000, env, shell: process.platform === 'win32' });
    const out = (c.stderr || '') + (c.stdout || '');
    compile = c.status === 0 ? 'ok' : 'ERROR';
    if (c.status !== 0) note = out.split('\n').find(l => /error/.test(l))?.slice(0, 120);
    for (const l of out.split('\n')) {
      const m = /(function|method|struct|enum|constant|static|type alias|trait)s? `?([\w:]+)`? (?:is|are) never (?:used|constructed)/.exec(l) ?? /warning: .*\b(?:function|struct|enum|constant|static) `([\w]+)` is never used/.exec(l);
      if (m) { deadNames.push(m[2] ?? m[1]); }
      const m2 = /multiple (?:associated items|methods|functions) are never used/.exec(l); if (m2) deadNames.push('(varios)');
    }
    deadLines = (lines('prelude.rs') + lines('runtime.rs')) ? deadNames.length : 0;     // en rs se cuentan elementos, no líneas
  }
  return { name, target: 'rs', srcLines: src.split('\n').length, outLines, deadLines, deadNames, compile, note };
}

// Ejemplos que no son un script de Bun (apps visuales, wasm, TUI…) no se analizan en el target ts.
const notScript = (src: string) => /import\s+(web|gui)|\bwasm\s*\{|^\s*#@(pwa|worker)|\btui\b/m.test(src.replace(/#(?!@).*$/gm, ''));
const files = readdirSync(dir).filter(f => f.endsWith('.spk') && (!only || f.includes(only))).sort()
  .filter((_, i) => !shard || i % Number(shard[2]) === Number(shard[1]) - 1).map(f => join(dir, f));
mkdirSync(work, { recursive: true });

for (const t of targets) {
  if (t === 'kt' && !has('kotlinc')) console.log('· kt: sin kotlinc → solo análisis de fugas, no se comprueba la compilación');
  if (t === 'rs' && !has('cargo')) console.log('· rs: sin cargo → no hay avisos de código muerto ni cargo check');
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    if (t === 'ts' && notScript(src)) continue;
    try { rows.push(t === 'ts' ? lintTs(f, src) : t === 'kt' ? await lintKt(f, src) : await lintRs(f, src)); }
    catch (e: any) { rows.push({ name: basename(f, '.spk'), target: t, srcLines: 0, outLines: 0, deadLines: 0, deadNames: [], compile: 'ERROR', note: 'lint: ' + String(e.message).slice(0, 80) }); }
  }
}

for (const t of targets) {
  const rs = rows.filter(r => r.target === t); if (!rs.length) continue;
  const unit = t === 'rs' ? 'elem. sin usar' : 'líneas sin usar';
  console.log(`\n══ ${t.toUpperCase()} — ${rs.length} ejemplos ══`);
  if (verbose) for (const r of rs) console.log(`${r.compile === 'ERROR' ? '✘' : r.compile === 'ok' ? '✔' : '·'} ${r.name.padEnd(46)} spk ${String(r.srcLines).padStart(4)} → ${String(r.outLines).padStart(5)} líneas · ${r.deadLines} ${unit}${r.note ? ' · ' + r.note : ''}`);
  const tot = (k: 'srcLines' | 'outLines' | 'deadLines') => rs.reduce((s, r) => s + r[k], 0);
  console.log(`líneas: spk ${tot('srcLines')} → generadas ${tot('outLines')}  (×${(tot('outLines') / Math.max(1, tot('srcLines'))).toFixed(1)})   ${unit}: ${tot('deadLines')}`);
  const freq = new Map<string, number>(); for (const r of rs) for (const n of new Set(r.deadNames)) freq.set(n, (freq.get(n) ?? 0) + 1);
  const top = [...freq].sort((a, b) => b[1] - a[1]).slice(0, 12);
  if (top.length) console.log('fugas más repetidas: ' + top.map(([n, c]) => `${n}×${c}`).join(' · '));
  const bad = rs.filter(r => r.compile === 'ERROR');
  console.log(`compilación: ok ${rs.filter(r => r.compile === 'ok').length} · ERROR ${bad.length} · omitido ${rs.filter(r => r.compile === 'omitido').length}`);
  for (const r of bad.slice(0, 15)) console.log(`  ✘ ${r.name}: ${r.note ?? ''}`);
}
if (!flag('keep')) rmSync(work, { recursive: true, force: true });
process.exit(rows.some(r => r.compile === 'ERROR') ? 1 : 0);
