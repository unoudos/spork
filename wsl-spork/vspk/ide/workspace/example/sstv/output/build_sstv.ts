// SSTV con el demodulador FM en wasm: genera TODO en un solo comando.
//   bun build_sstv.ts            (desde la carpeta que contiene sstv.spk, sstv_fm.spk y sstv_app.spk)
//
// Pasos:
//   1) assets/sstv_dsp.js        ← bloque DSP-START/END de sstv.spk, transpilado a JS
//   2) assets/sstv_fm.wasm       ← sstv_fm.spk (#@rs, wasmc{}) compilado con rustc/cargo (opt-level 3 + lto)
//   3) assets/sstv_fm_wasm.js y assets/sstv_dsp_wasm.js ← build_fm_wasm.ts (wasm en base64 + push() sustituido)
//   4) sstv_app.html            ← la app (spork web); sin worker
// Requisitos: bun y Rust (rustup, con el target wasm32-unknown-unknown).
import { existsSync, mkdirSync, copyFileSync, readdirSync, statSync } from 'fs';
import { join, dirname, resolve } from 'path';

const here = process.cwd();
const sporkTs = [join(here, '..', 'spork.ts'), join(here, '..', '..', 'spork.ts'), join(here, 'spork.ts'), 'C:/00/spork/src/spork.ts'].find(existsSync);
if (!sporkTs) throw new Error('no encuentro spork.ts (pásalo con SPORK_TS=ruta bun build_sstv.ts)');
const SPORK = process.env.SPORK_TS ? resolve(process.env.SPORK_TS) : sporkTs;

async function sh(titulo: string, cmd: string[]) {
  console.log('\n▶ ' + titulo + '\n  ' + cmd.join(' '));
  const p = Bun.spawn(cmd, { cwd: here, stdout: 'inherit', stderr: 'inherit' });
  if ((await p.exited) !== 0) throw new Error('falló: ' + titulo);
}
for (const f of ['sstv.spk', 'sstv_fm.spk', 'sstv_app.spk', 'build_fm_wasm.ts'])
  if (!existsSync(join(here, f))) throw new Error('falta ' + f + ' en ' + here);
mkdirSync(join(here, 'assets'), { recursive: true });

// 1) DSP en JS
{
  const src = await Bun.file('sstv.spk').text();
  const a = src.indexOf('// ==DSP-START=='), b = src.indexOf('// ==DSP-END==');
  if (a < 0 || b < 0) throw new Error('faltan los marcadores DSP-START/DSP-END en sstv.spk');
  const js = new Bun.Transpiler({ loader: 'ts' }).transformSync(src.slice(src.indexOf('\n', a) + 1, b));
  await Bun.write('assets/sstv_dsp.js', '// GENERADO desde sstv.spk (bloque DSP-START/END) por build_sstv.ts — no editar a mano.\n' + js);
  console.log('▶ assets/sstv_dsp.js', js.length, 'bytes');
}

// 2) wasm: compila y localiza el .wasm resultante (el más reciente que se llame sstv_fm*.wasm)
const t0 = Date.now() - 1000;
await sh('compilar sstv_fm.spk → .wasm', ['bun', SPORK, 'run', 'sstv_fm.spk']);
function busca(dir: string, prof = 0): string[] {
  if (prof > 6 || !existsSync(dir)) return [];
  const r: string[] = [];
  for (const n of readdirSync(dir)) {
    if (n === 'node_modules' || n === '.git') continue;
    const p = join(dir, n);
    let s; try { s = statSync(p); } catch { continue; }
    if (s.isDirectory()) r.push(...busca(p, prof + 1));
    else if (/^sstv_fm.*\.wasm$/.test(n) && s.mtimeMs >= t0) r.push(p);
  }
  return r;
}
const cand = busca(here).filter(p => !/[\\/]assets[\\/]/.test(p)).sort((x, y) => statSync(y).mtimeMs - statSync(x).mtimeMs);
if (cand.length) copyFileSync(cand[0], 'assets/sstv_fm.wasm');
else if (!(existsSync('assets/sstv_fm.wasm') && statSync('assets/sstv_fm.wasm').mtimeMs >= t0))
  throw new Error('la compilación no ha generado ningún sstv_fm.wasm nuevo (¿rustc/cargo instalados? ¿target wasm32-unknown-unknown?)');
console.log('▶ assets/sstv_fm.wasm', statSync('assets/sstv_fm.wasm').size, 'bytes');

// 3) envoltorio JS (base64) y DSP con push() en wasm
await sh('build_fm_wasm.ts', ['bun', 'build_fm_wasm.ts']);

// 4) la app (worker + wasm)
// 4) `spork web` genera el HTML y se queda sirviéndolo: se espera a que el HTML esté escrito y se detiene el servidor
{
  console.log('\n▶ compilar sstv_app.spk\n  bun ' + SPORK + ' web sstv_app.spk');
  const t1 = Date.now() - 1000;
  const p = Bun.spawn(['bun', SPORK, 'web', 'sstv_app.spk'], { cwd: here, stdout: 'inherit', stderr: 'inherit' });
  const listo = () => existsSync('sstv_app.html') && statSync('sstv_app.html').mtimeMs >= t1;
  for (let i = 0; i < 300 && !listo(); i++) await Bun.sleep(100);
  await Bun.sleep(500);
  p.kill();
  if (!listo()) throw new Error('spork web no generó sstv_app.html');
}
console.log('\n✔ listo: sstv_app.html + assets/ (sstv_fm.wasm, sstv_fm_wasm.js, sstv_dsp_wasm.js)');
