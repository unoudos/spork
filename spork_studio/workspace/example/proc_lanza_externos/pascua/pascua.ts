const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

while (true) {
  const s = (await (async (__p) => {
    if (__p) process.stdout.write(String(__p));
    const __it = (globalThis.__spk_stdin ??= console[Symbol.asyncIterator]());
    const __r = await __it.next();
    return __r.done ? "" : String(__r.value).replace(/\r$/, "");
  })(""));
  if (s === "") {
    process.exit(0);
  }
  const anio = Math.trunc(Number(s));
  if (anio < 1583 || anio > 2299) {
    __out("Error: el algoritmo de Gauss solo vale para 1583-2299");
    continue;
  }
  { const __sw1 = anio;
  if ((__sw1 >= 1583 && __sw1 < 1700)) {
    var M = 22;
    var N = 2;
  } else if ((__sw1 >= 1700 && __sw1 < 1800)) {
    M = 23;
    N = 3;
  } else if ((__sw1 >= 1800 && __sw1 < 1900)) {
    M = 23;
    N = 4;
  } else if ((__sw1 >= 1900 && __sw1 < 2100)) {
    M = 24;
    N = 5;
  } else if ((__sw1 >= 2100 && __sw1 < 2200)) {
    M = 24;
    N = 6;
  } else {
    M = 25;
    N = 0;
  } }
  const a = anio % 19;
  const b = anio % 4;
  const c = anio % 7;
  const d = (19 * a + M) % 30;
  const e = (2 * b + 4 * c + 6 * d + N) % 7;
  if (d + e < 10) {
    var dia = d + e + 22;
    var mes = "Marzo";
  } else {
    dia = d + e - 9;
    mes = "Abril";
  }
  if (d + e - 9 === 25 && mes === "Abril" && d === 28 && e === 6 && a > 10) {
    dia = 18;
  }
  if (d + e - 9 === 26 && mes === "Abril") {
    dia = 19;
  }
  __out(`${dia} de ${mes}`);
}

