var ventana = new Screen();

ventana.bgcolor("black");

ventana.title("Ejemplo Turtle");

var t = new Turtle();

t.shape("turtle");

t.color("white");

t.pensize(1);

t.speed(0);

var _;
for (_ of ((__f, __t, __s) => {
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
})(0, 4, 1)) {
  t.forward(100);
  t.left(90);
}

