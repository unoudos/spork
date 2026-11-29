// test_targets.ts — pruebas de regresión por target (ts / rs / kt).
//
// Para cada ejemplo .spk fuerza el target, lo compila y lo ejecuta, y compara lo que imprime:
//   · contra un compilador de referencia:  bun test_targets.ts --ref ../src            (p. ej. src antes de los cambios)
//   · contra resultados guardados:         bun test_targets.ts                         (tests/golden/<nombre>.<target>.txt)
//   · para guardar/actualizar esos resultados:  bun test_targets.ts --update
//
// Opciones:  --dir <carpeta con .spk>  (por defecto ../ejemplos)   --targets ts,rs,kt   --only <texto en el nombre>
//            --shard i/n (solo la parte i de n, para tandas cortas)   --jobs N (paralelo, por defecto 4)   --timeout S (por ejemplo, por defecto 60)   --keep (no borrar /tmp/spk_tests)
//
// Un target se omite si falta su toolchain (kotlinc para kt, cargo para rs).
// Se omiten los ejemplos no deterministas (rand, tiempo, red, entrada, ventanas…) salvo que pongas `#@test` en su cabecera.
import './host_bun';
import './assets_bun';   // registran el Host y los assets de Bun antes de cargar core/ (antes lo hacían los puentes lexer.ts, parser.ts…)
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const argv = process.argv.slice(2);
const opt = (n: string, d?: string) => { const i = argv.indexOf('--' + n); return i >= 0 ? (argv[i + 1] ?? 'true') : d; };
const flag = (n: string) => argv.includes('--' + n);
const here = import.meta.dir;
const dir = resolve(opt('dir', join(here, '..', 'ejemplos'))!);
const targets = (opt('targets', 'ts,rs,kt')!).split(',');
const only = opt('only');
const jobs = Number(opt('jobs', '4'));
const timeoutS = Number(opt('timeout', '60'));
const ref = opt('ref') ? resolve(opt('ref')!) : null;
const update = flag('update');
const goldenDir = join(here, 'tests', 'golden');
const work = join(process.env.TEMP ?? process.env.TMPDIR ?? '/tmp', 'spk_tests');

const home = process.env.USERPROFILE ?? process.env.HOME ?? '';
const has = (cmd: string) => spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd]).status === 0 ||
  existsSync(join(home, '.cargo', 'bin', cmd + (process.platform === 'win32' ? '.exe' : '')));
const tool: Record<string, boolean> = { ts: has('bun'), rs: has('cargo'), kt: has('kotlinc') || !!process.env.KOTLIN_HOME };

// Heurística de no determinismo (salida que cambia entre ejecuciones o depende del entorno).
const NONDET = /\b(rand|random|random_int|now|time|date|sleep|input|read_line|http_get|fetch|fetch_all|spawn|exec|shell|env|pid|uuid|tmpdir|window|worker|wasm)\b|import\s+(web|gui)/;
const skipReason = (src: string): string | null => /^\s*#@test\b/m.test(src) ? null : NONDET.test(src.replace(/#.*$/gm, '')) ? 'no determinista' : null;

const ANSI = /\x1b\[[0-9;]*m/g;
// Líneas que son del compilador/herramientas, no de la salida del programa.
const NOISE = /^\s*(✔|✘|ℹ|⚠|Compiling |Finished |Running |Locking |Updating |Downloading |Downloaded |Blocking |Adding |Fresh |Unpacking |warning:|-->|\s*\||=\s+note|help:|\d+\s*[|+~-])/;
const clean = (t: string, name: string) => t.replace(ANSI, '').split('\n')
  .filter(l => !NOISE.test(l) && !/archivo generado para depurar|Generado:|Transpilado|Compilado|Ejecutando|kotlinc|cargo run|java -jar/.test(l))
  .map(l => l.split(work + '/new').join('<tmp>').split(work + '/ref').join('<tmp>').split(work).join('<tmp>').replace(new RegExp(name + '\\.(ts|kt|rs)', 'g'), name + '.<ext>').trimEnd())
  .join('\n').trim();

function runOne(compilerDir: string, tag: string, file: string, target: string): Promise<{ out: string; rc: number | null }> {
  const name = basename(file, '.spk');
  const d = join(work, tag, target, name); rmSync(d, { recursive: true, force: true }); mkdirSync(d, { recursive: true });
  const body = readFileSync(file, 'utf8').split('\n').filter(l => !/^#@(kt|rs|wasi|pwa|worker)\b/.test(l)).join('\n');
  writeFileSync(join(d, name + '.spk'), (target === 'ts' ? '' : `#@${target}\n`) + body);
  return new Promise(res => {
    const p = spawn('bun', [join(compilerDir, 'spork.ts'), 'run', name + '.spk'], { cwd: d, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    let out = '', done = false;
    const finish = (rc: number | null) => { if (done) return; done = true; clearTimeout(t); res({ out: clean(out, name) + (rc === null ? '\n[TIMEOUT]' : ''), rc }); };
    p.stdout.on('data', c => out += c); p.stderr.on('data', c => out += c);
    // Si un ejemplo deja procesos hijos vivos (servidores…) 'close' no llega nunca: se mata el grupo entero y se sigue.
    const t = setTimeout(() => { try { process.platform === 'win32' ? spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F']) : process.kill(-p.pid!, 'SIGKILL'); } catch {} finish(null); }, timeoutS * 1000);
    p.on('exit', rc => setTimeout(() => finish(rc), 300));
  });
}

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const x = items[i++]; await fn(x); } }));
}

const shard = (opt('shard') ?? '').match(/^(\d+)\/(\d+)$/);
const files = readdirSync(dir).filter(f => f.endsWith('.spk') && (!only || f.includes(only))).sort()
  .filter((_, i) => !shard || i % Number(shard[2]) === Number(shard[1]) - 1).map(f => join(dir, f));
mkdirSync(goldenDir, { recursive: true });
const rows: { name: string; target: string; status: 'ok' | 'FALLA' | 'omitido' | 'nuevo'; note?: string }[] = [];

for (const target of targets) {
  if (!tool[target]) { console.log(`· target ${target}: omitido (falta ${target === 'kt' ? 'kotlinc' : target === 'rs' ? 'cargo' : 'bun'})`); continue; }
  const todo: string[] = [];
  for (const f of files) {
    const why = skipReason(readFileSync(f, 'utf8'));
    if (why) rows.push({ name: basename(f, '.spk'), target, status: 'omitido', note: why }); else todo.push(f);
  }
  console.log(`· target ${target}: ${todo.length} ejemplos…`);
  await pool(todo, target === 'ts' ? jobs : target === 'rs' ? 1 : Math.max(1, Math.min(jobs, 2)), async f => {
    const name = basename(f, '.spk');
    const cur = await runOne(here, 'new', f, target);
    const gfile = join(goldenDir, `${name}.${target}.txt`);
    if (update) { writeFileSync(gfile, cur.out + '\n'); rows.push({ name, target, status: 'nuevo' }); return; }
    let want: string | null = null;
    if (ref) want = (await runOne(ref, 'ref', f, target)).out;
    else if (existsSync(gfile)) want = readFileSync(gfile, 'utf8').trim();
    if (want === null) { rows.push({ name, target, status: 'omitido', note: 'sin resultado guardado (usa --update o --ref)' }); return; }
    if (cur.out === want) rows.push({ name, target, status: 'ok' });
    else {
      const a = want.split('\n'), b = cur.out.split('\n'); let k = 0; while (k < a.length && a[k] === b[k]) k++;
      rows.push({ name, target, status: 'FALLA', note: `línea ${k + 1}: esperado «${(a[k] ?? '').slice(0, 70)}» · obtenido «${(b[k] ?? '').slice(0, 70)}»` });
    }
  });
}

const by = (s: string) => rows.filter(r => r.status === s);
for (const r of by('FALLA').sort((x, y) => x.name.localeCompare(y.name))) console.log(`✘ [${r.target}] ${r.name} — ${r.note}`);
console.log(`\nok ${by('ok').length} · FALLA ${by('FALLA').length} · omitidos ${by('omitido').length}${update ? ` · guardados ${by('nuevo').length}` : ''}` + (ref ? `  (referencia: ${ref})` : ''));
if (!flag('keep')) rmSync(work, { recursive: true, force: true });
process.exit(by('FALLA').length ? 1 : 0);
