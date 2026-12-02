const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

function calcular_bonificacion(nivel, base) {
  if ((nivel > 10)) {
    return (base * 1.5);
  } else {
    return (base * 1.1);
  }
}

var puntos = calcular_bonificacion(12, 100);

__out(`Puntos totales: ${puntos}`);

