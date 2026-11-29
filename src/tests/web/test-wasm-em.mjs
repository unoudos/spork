// import "wasm=x" sin .json: detecta un módulo Emscripten (assets/x.js + assets/x.wasm) y lo carga como script
import vm from 'node:vm'; import fs from 'node:fs';
const code = fs.readFileSync(new URL('../../dist/core/sporkc.core.js', import.meta.url), 'utf8');
const js = fs.readFileSync(process.env.CK ?? '/dev/null', 'utf8');
const files = { 'assets/ck.js': 'var FooInit = (() => {\n return (async function(a={}){ return {hi:(n)=>"hola "+n, loc:a.locateFile("ck.wasm")}; });\n})();\nif (typeof exports === "object") module.exports = FooInit;' , 'assets/ck.wasm': 'x' };
const ctx = { console }; vm.createContext(ctx); vm.runInContext(code + '\n;globalThis.SporkCore=SporkCore', ctx);
const host = { readText: p => files[p.replace(/^\/__inline\//, '')] ?? null, readBytes: () => null, exists: p => p.replace(/^\/__inline\//, '') in files, cwd: '/', libDirs: [], transform: c => c, stderr: () => {} };
const core = ctx.SporkCore.createCompiler(host);
for (const src of ['import "wasm=ck"\nprint(Foo.hi("x"))\n', 'import "wasm=ck" as ck\nprint(ck.hi("x"))\n']) {
  const r = core.compileScript(src, 't'); console.log(r.ok, r.errors, r.js.match(/window\.(\w+)=await/)?.[0]);
}
process.exit(0);
