// mates.wasm.js — generado por Spork, no editar manualmente
const __wasmUrl = new URL("./mates.wasm", import.meta.url);
const __wasmBuf = typeof Bun !== "undefined"
  ? await Bun.file(__wasmUrl).arrayBuffer()
  : await fetch(__wasmUrl).then(r => r.arrayBuffer());
const __wasm = await WebAssembly.instantiate(__wasmBuf);
const __exports = __wasm.instance.exports;
/**
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
export function suma(a, b) {
  return Number(__exports.suma(BigInt(a), BigInt(b)));
}

/**
 * @param {number} n
 * @returns {number}
 */
export function fibonacci(n) {
  return Number(__exports.fibonacci(BigInt(n)));
}