const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

const __wasm1 = await (async () => { const f = Bun.file("C:\\00\\spork_studio\\workspace\\example\\wasm\\suma_tipada\\mates.wasm"); if (!(await f.exists())) throw new Error("No se encuentra mates.wasm (compílalo antes con wasmc{})"); return (await WebAssembly.instantiate(await f.arrayBuffer(), {})).instance.exports as any; })();
const suma_cuadrados = (n) => { const r = __wasm1.suma_cuadrados(BigInt(n)); return typeof r === 'bigint' && r >= -9007199254740991n && r <= 9007199254740991n ? Number(r) : r; };
const hipotenusa = (a, b) => __wasm1.hipotenusa(a, b);

__out(`suma de cuadrados 1..1000 = ${suma_cuadrados(1000)}`);
__out(`hipotenusa(3, 4)          = ${hipotenusa(3.0, 4.0)}`);

