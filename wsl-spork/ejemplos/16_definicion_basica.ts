const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

function saludar(nombre = "mundo") {
  return __out(`Hola, ${nombre}`);
}

function saludar(nombre = "mundo") {
  return __out(`Hola, ${nombre}`);
}

saludar("Victor");

saludar();

