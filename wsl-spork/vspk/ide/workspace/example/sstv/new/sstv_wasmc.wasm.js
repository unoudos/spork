// sstv_wasmc.wasm.js — generado por Spork, no editar manualmente
const __wasmUrl = new URL("./sstv_wasmc.wasm", import.meta.url);
const __wasmBuf = typeof Bun !== "undefined"
  ? await Bun.file(__wasmUrl).arrayBuffer()
  : await fetch(__wasmUrl).then(r => r.arrayBuffer());
const __wasm = await WebAssembly.instantiate(__wasmBuf);
const __exports = __wasm.instance.exports;
const __mem = () => new Uint8Array(__exports.memory.buffer);
// Copia un array de JS a la memoria wasm y devuelve [puntero, longitud].
function __writeF64Array(a) {
  const f = a instanceof Float64Array ? a : Float64Array.from(a);
  const p = __exports.__alloc_f64(f.length);
  new Float64Array(__exports.memory.buffer, p, f.length).set(f);
  return [p, f.length];
}
function __readF64Array(ptr, len) {
  return new Float64Array(__exports.memory.buffer, ptr, len).slice();
}
/**
 * @param {Float64Array} x
 * @param {Float64Array} st
 * @param {number} L
 * @param {number} D
 * @param {number} cr
 * @param {number} ci
 * @returns {Float64Array}
 */
export function fm_push(x, st, L, D, cr, ci) {
  const __in_x = __writeF64Array(x);
  const __in_st = __writeF64Array(st);
  try {
    __exports.fm_push(__in_x[0], __in_x[1], __in_st[0], __in_st[1], L, D, cr, ci);
    return __readF64Array(__exports.__fm_push_ptr(), __exports.__fm_push_len());
  } finally { __exports.__free_inputs(); }
}