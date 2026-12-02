const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

var nota = "";

{ const __sw1 = nota;
if ((__sw1 >= 9 && __sw1 <= 10)) {
  __out("Sobresaliente");
} else if ((__sw1 >= 7 && __sw1 <= 8)) {
  __out("Notable");
} else if ((__sw1 >= 5 && __sw1 <= 6)) {
  __out("Aprobado");
} else {
  __out("Suspenso");
} }

