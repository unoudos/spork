const __memo = f => { const c = new Map(); return (...a) => { const k = JSON.stringify(a, (_, v) => typeof v === 'bigint' ? String(v) : v); if (c.has(k)) return c.get(k); const r = f(...a); c.set(k, r); return r; }; };

const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

function fib(n) {
  if (n < 3) {
    return 1;
  } else {
    return fib(n - 1) + fib(n - 2);
  }
}
fib = __memo(fib);

__out(fib(64));

