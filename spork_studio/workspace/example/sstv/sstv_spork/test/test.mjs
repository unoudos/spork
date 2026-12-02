import fs from 'node:fs'; import vm from 'node:vm';
import * as REF from './ref.ts';
const dir = new URL('../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const ctx = vm.createContext({ console, Math, Float32Array, Float64Array, Uint8ClampedArray, Uint8Array, Number, String, Array, Object, JSON, Promise, setTimeout, Map, Set });
ctx.window = ctx; ctx.document = { getElementById: () => null };
let rowsS = [], modoS = null, ev = { fin: 0, ab: 0, log: [] };
ctx.ev_modo = m => { modoS = m; rowsS = []; };
ctx.ev_fila = (y, px) => { rowsS[y] = Uint8ClampedArray.from(px); };
ctx.ev_fin = () => { ev.fin++; }; ctx.ev_aborta = () => { ev.ab++; }; ctx.ev_log = t => { ev.log.push(t); };
vm.runInContext(fs.readFileSync(dir + 'test/dsp.js', 'utf8'), ctx);

const t0 = Date.now();
// 1) tablas de modos iguales
let okm = ctx.MODOS.length === REF.MODOS.length;
for (let i = 0; i < REF.MODOS.length && okm; i++) { const a = REF.MODOS[i], b = ctx.MODOS[i];
  for (const k of ['nombre','vis','w','h','tipo','sync','scan','linea','rows','first','fin','ini']) if (a[k] !== b[k]) { okm = false; console.log('modo', a.nombre, k, a[k], b[k]); }
  if (JSON.stringify(a.off) !== JSON.stringify(Array.from(b.off))) { okm = false; console.log('off', a.nombre); } }
console.log(okm ? '✔ tabla de modos idéntica (' + REF.MODOS.length + ')' : '✘ tabla de modos distinta');

// 2) FFT
{ const x = new Float32Array(4096); for (let i = 0; i < 4096; i++) x[i] = Math.sin(i * 0.3) + 0.2 * Math.sin(i * 1.1);
  const a = REF.fftMag(x, 4096), b = ctx.fft_mag(x, 4096); let d = 0; for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i]));
  console.log(d < 1e-6 ? '✔' : '✘', 'fft máx diff', d); }

function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
function ruido(sig, amp, seed) { const r = rng(seed), o = new Float32Array(sig.length); for (let i = 0; i < sig.length; i++) o[i] = sig[i] + amp * (r() + r() + r() - 1.5) * 1.15; return o; }

function corre(nombre, sig, fs, forzar, esperaModo) {
  // referencia
  const rowsR = []; let modoR = null, finR = 0, abR = 0;
  const dR = REF.makeSstv(fs, { onMode: m => { modoR = m; rowsR.length = 0; }, onRow: (y, px) => { rowsR[y] = Uint8ClampedArray.from(px); }, onDone: () => finR++, onAbort: () => abR++, onLog: () => {} });
  if (forzar) dR.forzar(REF.MODOS.find(m => m.nombre === forzar));
  // spork
  rowsS = []; modoS = null; ev = { fin: 0, ab: 0, log: [] };
  ctx.dec_init(fs);
  if (forzar) ctx.dec_forzar(ctx.MODOS.find(m => m.nombre === forzar));
  const B = 4096; let tR = 0, tS = 0;
  for (let i = 0; i < sig.length; i += B) {
    const blk = sig.subarray(i, Math.min(sig.length, i + B));
    let a = Date.now(); dR.process(blk); tR += Date.now() - a;
    a = Date.now(); ctx.dec_process(blk); tS += Date.now() - a;
  }
  let nOk = 0, nBad = 0, falta = 0;
  const n = Math.max(rowsR.length, rowsS.length);
  for (let y = 0; y < n; y++) { const a = rowsR[y], b = rowsS[y]; if (!a || !b) { if (a || b) falta++; continue; }
    let same = a.length === b.length; for (let k = 0; same && k < a.length; k++) if (a[k] !== b[k]) same = false; same ? nOk++ : nBad++; }
  const mR = modoR && modoR.nombre, mS = modoS && modoS.nombre;
  const ok = mR === mS && nBad === 0 && falta === 0 && finR === ev.fin && abR === ev.ab && (!esperaModo || mS === esperaModo);
  console.log((ok ? '✔' : '✘') + ' ' + nombre.padEnd(34) + ' modo ' + mR + '/' + mS + ' filas ok ' + nOk + ' dif ' + nBad + ' falta ' + falta + ' fin ' + finR + '/' + ev.fin + ' ab ' + abR + '/' + ev.ab + '  ref ' + tR + ' ms · spork ' + tS + ' ms');
  return ok;
}

let todo = okm;
const casos = [['Robot 36', 320, 240], ['Martin M2', 320, 256], ['Scottie S2', 320, 256], ['PD 50', 320, 256]];
for (const [nom, w, h] of casos) {
  const mR = REF.MODOS.find(m => m.nombre === nom), mS = ctx.MODOS.find(m => m.nombre === nom);
  const img = REF.imagenSintetica(w, h);
  const imgS = ctx.imagen_sintetica(w, h);
  if (Buffer.compare(Buffer.from(img), Buffer.from(imgS)) !== 0) { console.log('✘ imagen sintética distinta', nom); todo = false; }
  const sigR = REF.sstvCodifica(mR, img, 48000), sigS = ctx.sstv_codifica(mS, imgS, 48000);
  let d = 0; if (sigR.length !== sigS.length) { console.log('✘ longitud señal', nom, sigR.length, sigS.length); todo = false; } else { for (let i = 0; i < sigR.length; i++) d = Math.max(d, Math.abs(sigR[i] - sigS[i])); console.log(d < 1e-5 ? '✔' : '✘', 'codificador', nom, 'máx diff', d); if (d >= 1e-5) todo = false; }
  todo = corre(nom + ' limpio 48k VIS', sigR, 48000, null, nom) && todo;
  todo = corre(nom + ' ruido 0.15', ruido(sigR, 0.15, 7), 48000, null, nom) && todo;
  if (nom === 'Robot 36' || nom === 'PD 50') { const cut = sigR.subarray(Math.round(0.95 * 48000)); todo = corre(nom + ' sin VIS (cadencia)', cut, 48000, null, nom) && todo; todo = corre(nom + ' sin VIS (modo elegido)', cut, 48000, nom, nom) && todo; }
}
{ const mR = REF.MODOS.find(m => m.nombre === 'Martin M2'); const sig = REF.sstvCodifica(mR, REF.imagenSintetica(320, 256), 44100);
  todo = corre('Martin M2 limpio 44.1k', sig, 44100, null, 'Martin M2') && todo;
  const lo = ruido(sig, 0.5, 3); for (let i = 0; i < lo.length; i++) lo[i] *= 0.25; todo = corre('Martin M2 flojo+ruido 44.1k', lo, 44100, null, 'Martin M2') && todo; }
console.log(todo ? '\nTODO IGUAL' : '\nHAY DIFERENCIAS', (Date.now() - t0) / 1000 + ' s');
