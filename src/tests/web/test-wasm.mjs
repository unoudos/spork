// prueba import "wasm=…" en modo script con un .wasm mínimo (add i32) escrito a mano
import { createRequire } from 'node:module'; import vm from 'node:vm'; import fs from 'node:fs';
const require = createRequire(import.meta.url);
const code = fs.readFileSync(new URL('../../dist/core/sporkc.core.js', import.meta.url), 'utf8');
const wasm = Buffer.from('0061736d0100000001070160027f7f017f03020100070701036164640000' + '0a09010700200020016a0b'.replace(/^/, ''), 'hex');
const files = { '/__none': '', 'assets/m.wasm.json': JSON.stringify({ exports: [{ name: 'add', params: [{ name: 'a', type: 'i32' }, { name: 'b', type: 'i32' }], returns: 'i32' }] }) };
const ctx = { console, WebAssembly, Uint8Array, Float64Array, Promise };
vm.createContext(ctx); vm.runInContext(code + '\n;globalThis.SporkCore=SporkCore', ctx);
const host = { readText: p => files[p.replace(/^\/__inline\//, '')] ?? null, readBytes: () => null, exists: p => (p.replace(/^\/__inline\//, '') in files), cwd: '/', libDirs: [], transform: (c) => c, stderr: () => {} };
const core = ctx.SporkCore.createCompiler(host);
const r = core.compileScript('import "wasm=m"\nprint(add(2, 3))\n', 't');
console.log(r.ok, r.errors, r.warnings); console.log(r.js.slice(0, 200) + ' …\n' + r.js.slice(-300));
if (r.ok) {
  const out = [];
  const w = { location: { protocol: 'http:' }, console: { log: (...a) => out.push(a.join(' ')), error: console.error } };
  w.window = w; w.fetch = async () => ({ ok: true, arrayBuffer: async () => wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.length) });
  Object.assign(w, { WebAssembly, Float64Array, Promise, document: { getElementById: () => ({ appendChild(t) { out.push('DOM:' + t.data) }, append(t) { out.push('DOM:' + (t.data ?? t)) }, textContent: '' }), createTextNode: d => ({ data: d }), createElement: () => ({ style: {}, appendChild() {} }), body: { appendChild() {} } } });
  vm.createContext(w); vm.runInContext(r.js, w); setTimeout(() => { console.log('salida:', out); process.exit(0); }, 200);
}
