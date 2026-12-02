const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

var edad = 0;

if ((edad >= 18)) {
  __out("Mayor de edad");
} else if ((edad >= 16)) {
  __out("Casi mayor");
} else {
  __out("Menor de edad");
}

var estado = ((edad >= 18) ? "adulto" : "menor");

