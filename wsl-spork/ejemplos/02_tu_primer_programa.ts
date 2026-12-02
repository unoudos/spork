const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

var nombre = (await (async (__p) => {
  if (__p) process.stdout.write(String(__p));
  const __it = (globalThis.__spk_stdin ??= console[Symbol.asyncIterator]());
  const __r = await __it.next();
  return __r.done ? "" : String(__r.value).replace(/\r$/, "");
})("¿Cómo te llamas? "));

__out(`Hola, ${nombre}!`);

__out(`Tienes ${(typeof nombre === 'string' || Array.isArray(nombre) ? nombre.length : nombre == null ? 0 : typeof nombre === 'object' ? Object.keys(nombre).length : String(nombre).length)} letras en tu nombre.`);

