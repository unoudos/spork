const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

try {
  var contenido = (await Bun.file("datos.txt").text());
  __out(contenido);
} catch (e) {
  __out(`Error: ${e}`);
} finally {
  __out("Siempre se ejecuta");
}

