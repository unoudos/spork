const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

function suma(a, b) {
  return (a + b);
}

function resta(a, b) {
  return (a - b);
}

if (import.meta.main) {
  __out(suma(3, 4));
  __out(resta(10, 3));
}

