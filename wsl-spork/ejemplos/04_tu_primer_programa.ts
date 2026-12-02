const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

function factorial(n) {
  if ((n <= 1)) {
    return 1;
  }
  return (n * factorial((n - 1)));
}

var numeros = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

var n;
for (n of numeros) {
  __out(`${n}! = ${factorial(n)}`);
}

