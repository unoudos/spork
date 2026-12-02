const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

var usuarios = (await fetch("https://jsonplaceholder.typicode.com/users").then(r=>r.json()));

var resumen = ((((__a, __f) => Array.from(__a, (__x) => [__f(__x), __x]).sort((__p, __q) => __p[0] < __q[0] ? -1 : __p[0] > __q[0] ? 1 : 0).map((__p) => __p[1]))((usuarios).filter((_) => (_.email).includes(".com")), (_) => _.name)).map((_) => `${_.name} — ${_.email}`)).join("\n");

__out(resumen);

