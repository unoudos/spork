// tipos.wasm.js — generado por Spork, no editar manualmente
const __wasmUrl = new URL("./tipos.wasm", import.meta.url);
const __wasmBuf = typeof Bun !== "undefined"
  ? await Bun.file(__wasmUrl).arrayBuffer()
  : await fetch(__wasmUrl).then(r => r.arrayBuffer());
const __wasm = await WebAssembly.instantiate(__wasmBuf);
const __exports = __wasm.instance.exports;
const __mem = () => new Uint8Array(__exports.memory.buffer);
const __dec = new TextDecoder();
function __readStr(ptr, len) { return __dec.decode(__mem().subarray(ptr, ptr + len)); }
const __enc = new TextEncoder();
// Copia una cadena JS (UTF-8) a la memoria wasm y devuelve [puntero, longitud en bytes].
function __writeStr(s) {
  const b = __enc.encode(String(s));
  const p = __exports.__alloc_u8(b.length);
  new Uint8Array(__exports.memory.buffer, p, b.length).set(b);
  return [p, b.length];
}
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
 * @param {string} s
 * @param {number} n
 * @returns {string}
 */
export function repetir(s, n) {
  const __in_s = __writeStr(s);
  try {
    __exports.repetir(__in_s[0], __in_s[1], n);
    return __readStr(__exports.__repetir_ptr(), __exports.__repetir_len());
  } finally { __exports.__free_inputs(); }
}

/**
 * @param {Float64Array} v
 * @returns {number}
 */
export function promedio(v) {
  const __in_v = __writeF64Array(v);
  try {
    return __exports.promedio(__in_v[0], __in_v[1]);
  } finally { __exports.__free_inputs(); }
}

/**
 * @param {Float64Array} v
 * @param {number} k
 * @returns {Float64Array}
 */
export function escalar(v, k) {
  const __in_v = __writeF64Array(v);
  try {
    __exports.escalar(__in_v[0], __in_v[1], k);
    return __readF64Array(__exports.__escalar_ptr(), __exports.__escalar_len());
  } finally { __exports.__free_inputs(); }
}

/**
 * @param {any} a
 * @param {any} b
 * @returns {any}
 */
export function suma(a, b) {
  __exports.suma(a.x, a.y, b.x, b.y);
  const __r = __readF64Array(__exports.__suma_ptr(), __exports.__suma_len());
  return { x: __r[0], y: __r[1] };
}

/**
 * @param {number} n
 * @returns {number}
 */
export function es_par(n) {
  return __exports.es_par(n);
}