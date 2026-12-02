const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

var i;
for (i = 1; i <= 5; i++) {
  __out(i);
}

for (i = 1; i < 5; i++) {
  __out(i);
}

for (i = 5; i >= 1; i--) {
  __out(i);
}

for (i = 5; i > 1; i--) {
  __out(i);
}

for (i of ((__f, __t, __s) => {
  __f = Number(__f); __t = Number(__t); __s = Number(__s);
  if (!__s) throw new Error('range: el paso no puede ser 0');
  const __n = Math.max(0, Math.ceil((__t - __f) / __s)) || 0;
  const __at = (i) => __f + i * __s;
  if (__n <= 5e6) return Array.from({ length: __n }, (_, i) => __at(i));
  const __g = function* () { for (let i = 0; i < __n; i++) yield __at(i); };
  return new Proxy([], { get(_, k) {
    if (k === 'length') return __n;
    if (k === Symbol.iterator) return __g;
    if (typeof k === 'string' && /^\d+$/.test(k)) { const i = +k; return i < __n ? __at(i) : undefined; }
    const a = Array.from(__g()); const v = a[k]; return typeof v === 'function' ? v.bind(a) : v;
  } });
})(0, 5, 1)) {
  __out(i);
}

for (i of ((__f, __t, __s) => {
  __f = Number(__f); __t = Number(__t); __s = Number(__s);
  if (!__s) throw new Error('range: el paso no puede ser 0');
  const __n = Math.max(0, Math.ceil((__t - __f) / __s)) || 0;
  const __at = (i) => __f + i * __s;
  if (__n <= 5e6) return Array.from({ length: __n }, (_, i) => __at(i));
  const __g = function* () { for (let i = 0; i < __n; i++) yield __at(i); };
  return new Proxy([], { get(_, k) {
    if (k === 'length') return __n;
    if (k === Symbol.iterator) return __g;
    if (typeof k === 'string' && /^\d+$/.test(k)) { const i = +k; return i < __n ? __at(i) : undefined; }
    const a = Array.from(__g()); const v = a[k]; return typeof v === 'function' ? v.bind(a) : v;
  } });
})(1, 6, 1)) {
  __out(i);
}

for (i of ((__f, __t, __s) => {
  __f = Number(__f); __t = Number(__t); __s = Number(__s);
  if (!__s) throw new Error('range: el paso no puede ser 0');
  const __n = Math.max(0, Math.ceil((__t - __f) / __s)) || 0;
  const __at = (i) => __f + i * __s;
  if (__n <= 5e6) return Array.from({ length: __n }, (_, i) => __at(i));
  const __g = function* () { for (let i = 0; i < __n; i++) yield __at(i); };
  return new Proxy([], { get(_, k) {
    if (k === 'length') return __n;
    if (k === Symbol.iterator) return __g;
    if (typeof k === 'string' && /^\d+$/.test(k)) { const i = +k; return i < __n ? __at(i) : undefined; }
    const a = Array.from(__g()); const v = a[k]; return typeof v === 'function' ? v.bind(a) : v;
  } });
})(0, 10, 2)) {
  __out(i);
}

for (i of ((__f, __t, __s) => {
  __f = Number(__f); __t = Number(__t); __s = Number(__s);
  if (!__s) throw new Error('range: el paso no puede ser 0');
  const __n = Math.max(0, Math.ceil((__t - __f) / __s)) || 0;
  const __at = (i) => __f + i * __s;
  if (__n <= 5e6) return Array.from({ length: __n }, (_, i) => __at(i));
  const __g = function* () { for (let i = 0; i < __n; i++) yield __at(i); };
  return new Proxy([], { get(_, k) {
    if (k === 'length') return __n;
    if (k === Symbol.iterator) return __g;
    if (typeof k === 'string' && /^\d+$/.test(k)) { const i = +k; return i < __n ? __at(i) : undefined; }
    const a = Array.from(__g()); const v = a[k]; return typeof v === 'function' ? v.bind(a) : v;
  } });
})(5, 0, (-1))) {
  __out(i);
}

var item;
for (item of ["a", "b", "c"]) {
  __out(item);
}

i = 0;

while ((i < 5)) {
  __out(i);
  i += 1;
}

while (true) {
  var linea = (await (async (__p) => {
    if (__p) process.stdout.write(String(__p));
    const __it = (globalThis.__spk_stdin ??= console[Symbol.asyncIterator]());
    const __r = await __it.next();
    return __r.done ? "" : String(__r.value).replace(/\r$/, "");
  })("> "));
  if ((linea === "salir")) {
    break;
  } else {

  }
}

var n;
for (n = 1; n <= 10; n++) {
  if ((n === 3)) {
    continue;
  } else {

  }
  if ((n === 7)) {
    break;
  } else {

  }
  __out(n);
}

for (n = 1; n <= 10; n++) {
  if ((n === 3)) {
    continue;
  }
  if ((n === 7)) {
    break;
  }
  __out(n);
}

