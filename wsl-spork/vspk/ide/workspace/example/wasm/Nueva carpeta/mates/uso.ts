const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

const __wasm1 = await (async () => { const f = Bun.file("C:\\00\\spork_studio\\workspace\\example\\wasm\\Nueva carpeta\\mates\\mates.wasm"); if (!(await f.exists())) throw new Error("No se encuentra mates.wasm (compílalo antes con wasmc{})"); return (await WebAssembly.instantiate(await f.arrayBuffer(), {})).instance.exports as any; })();
const suma = (a, b) => { const r = __wasm1.suma(BigInt(a), BigInt(b)); return typeof r === 'bigint' && r >= -9007199254740991n && r <= 9007199254740991n ? Number(r) : r; };
const fibonacci = (n) => { const r = __wasm1.fibonacci(BigInt(n)); return typeof r === 'bigint' && r >= -9007199254740991n && r <= 9007199254740991n ? Number(r) : r; };

__out(fibonacci(45));

__out(suma(3, 4));

