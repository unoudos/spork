const __wasm1 = await (async () => { const f = Bun.file("C:\\00\\spork\\vspk\\vspk\\ajedrez.wasm"); if (!(await f.exists())) throw new Error("No se encuentra ajedrez.wasm (compílalo antes con wasmc{})"); return (await WebAssembly.instantiate(await f.arrayBuffer(), {})).instance.exports as any; })();
const granos_en_escaque = (escaque) => __wasm1.granos_en_escaque(BigInt(escaque));

let texto = "";
      for (let i = 1; i <= 64; i++) {
        texto += `Escaque ${i}: ${granos_en_escaque(i)} granos\n`;
      }

