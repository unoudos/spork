const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

function Contacto(nombre, email) {
  const __o = { nombre, email };
  Object.defineProperty(__o, '__sporkType', { value: "Contacto", enumerable: false });
  return __o;
}

function contacto_a_hash(c) {
  return { nombre: c.nombre, email: c.email };
}

var archivo = "agenda.json";

var agenda = ((await Bun.file(archivo).exists()) ? (await Bun.file(archivo).json()) : []);

(agenda.push(contacto_a_hash(Contacto("Victor", "victor@ejemplo.com"))), agenda);

(agenda.push(contacto_a_hash(Contacto("Ana", "ana@ejemplo.com"))), agenda);

(await Bun.write(archivo, JSON.stringify(agenda, null, 2)));

__out(`Guardados ${(Array.isArray(agenda) ? agenda.filter(x => x != null).length : 0)} contactos`);

