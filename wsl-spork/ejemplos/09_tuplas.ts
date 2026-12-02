const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

function min_max(arr) {
  return [((__a) => { let __m = Infinity; for (const __x of __a) { const __v = Number(__x); if (__v !== __v) return NaN; if (__v < __m) __m = __v; } return __m; })(arr), ((__a) => { let __m = -Infinity; for (const __x of __a) { const __v = Number(__x); if (__v !== __v) return NaN; if (__v > __m) __m = __v; } return __m; })(arr)];
}

var punto = [10, 20];

var color = [255, 128, 0];

var x, y;
[x, y] = [10, 20];

var r, g, b;
[r, g, b] = [255, 128, 0];

__out(`x=${x} y=${y}`);

var minimo, maximo;
[minimo, maximo] = min_max([3, 1, 4, 1, 5, 9]);

__out(`Min: ${minimo}, Max: ${maximo}`);

