// SSTV con el demodulador FM en wasm (sstv_fm.spk, bloque wasmc{}).
//   1) compilar a wasm:   spork wasm sstv_fm.spk   → sstv_fm.wasm  (aquí se guarda en assets/sstv_fm.wasm)
//   2) bun build_fm_wasm.ts
//        assets/sstv_fm_wasm.js   el .wasm en base64 + función __fmPush (instancia síncrona: vale dentro de un worker sin fetch)
//        assets/sstv_dsp_wasm.js  assets/sstv_dsp.js con makeFm.push() sustituido por una llamada a __fmPush
import { readFileSync } from 'fs';
const wasm = readFileSync('assets/sstv_fm.wasm');
await Bun.write('assets/sstv_fm_wasm.js', `// GENERADO por build_fm_wasm.ts desde sstv_fm.spk — no editar a mano.
(function () {
  const bin = Uint8Array.from(atob("${wasm.toString('base64')}"), c => c.charCodeAt(0));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bin)).exports;
  const put = a => { const p = ex.__alloc_f64(a.length); new Float64Array(ex.memory.buffer, p, a.length).set(a); return p; };
  // fm_push(x, st, L, D, cr, ci) → [estado nuevo…, re, im, zr, zi, …]  (convención de wasmc{}: arrays entran como puntero+longitud)
  self.__fmPush = function (x, st, L, D, cr, ci) {
    try {
      const px = put(x), ps = put(st);
      ex.fm_push(px, x.length, ps, st.length, L, D, cr, ci);
      return new Float64Array(ex.memory.buffer, ex.__fm_push_ptr(), ex.__fm_push_len()).slice();
    } finally { ex.__free_inputs(); }
  };
})();
`);
const src = await Bun.file('assets/sstv_dsp.js').text();
const a = src.indexOf('function push(x) {'), b = src.indexOf('function dropBefore');
if (a < 0 || b < 0) throw new Error('no encuentro push()/dropBefore() en sstv_dsp.js');
let out = src.slice(0, a) + `function push(x) {   // sustituido: la demodulación corre en wasm (sstv_fm.spk); el estado viaja en ST
          const r = __fmPush(x, ST, L, D, cr, ci);
          ST.set(r.subarray(0, ST.length));
          for (let o = ST.length; o < r.length; o += 4) append(r[o], r[o + 1], r[o + 2], r[o + 3]);
        }
        ` + src.slice(b);
if (!/const cr = [^\n]*\n/.test(out)) throw new Error('no encuentro "const cr" en makeFm');
out = out.replace(/(const cr = [^\n]*\n)/, '$1        const ST = new Float64Array(12 + 4 * L); ST[0] = 1;   // [pr, pi, k, s1r, s1i, s2r, s2i, zr0, zi0, ar, ai, ac, b1r, b1i, b2r, b2i]\n');
await Bun.write('assets/sstv_dsp_wasm.js', '// GENERADO por build_fm_wasm.ts desde assets/sstv_dsp.js — no editar a mano.\n' + out);
console.log('ok: assets/sstv_fm_wasm.js', (wasm.length * 4 / 3 | 0) + ' bytes b64, assets/sstv_dsp_wasm.js');
