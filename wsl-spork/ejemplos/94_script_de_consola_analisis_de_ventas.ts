const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

var filas = ((__s) => {
  __s = String(__s ?? '');
  const __rows = []; let __row = [], __f = '', __q = false;
  const __end = () => { __row.push(__f); __f = ''; if (!(__row.length === 1 && __row[0] === '')) __rows.push(__row); __row = []; };
  for (let __i = 0; __i < __s.length; __i++) {
    const __c = __s[__i];
    if (__q) { if (__c === '"') { if (__s[__i + 1] === '"') { __f += '"'; __i++; } else __q = false; } else __f += __c; }
    else if (__c === '"' && __f === '') __q = true;
    else if (__c === ',') { __row.push(__f); __f = ''; }
    else if (__c === '\n') __end();
    else if (__c !== '\r') __f += __c;
  }
  if (__f !== '' || __row.length) __end();
  const [__h, ...__body] = __rows;
  return __h ? __body.map((__r) => Object.fromEntries(__h.map((__k, __j) => [__k, __r[__j] ?? null]))) : [];
})(await Bun.file("ventas.csv").text());

var total = ((__o1) => (filas.reduce((__s, __x) => __s + __o1(__x), 0)))((_) => Number(_.importe));

var promedio = ((__o1) => ((filas.reduce((__s, __x) => __s + __o1(__x), 0) / filas.length)))((_) => Number(_.importe));

var top3 = ([...(((__a, __f) => Array.from(__a, (__x) => [__f(__x), __x]).sort((__p, __q) => __p[0] < __q[0] ? -1 : __p[0] > __q[0] ? 1 : 0).map((__p) => __p[1]))(filas, (_) => Number(_.importe)))].reverse()).slice(0, 3);

__out(`Total de ventas: ${Math.round(total)}€`);

__out(`Promedio: ${Math.round(promedio)}€`);

__out("");

__out("Top 3:");

var f;
for (f of top3) {
  __out(`  ${f["producto"]}: ${f["importe"]}€`);
}

