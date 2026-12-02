const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

const limite = Math.trunc(Number((await (async (__p) => {
  if (__p) process.stdout.write(String(__p));
  const __it = (globalThis.__spk_stdin ??= console[Symbol.asyncIterator]());
  const __r = await __it.next();
  return __r.done ? "" : String(__r.value).replace(/\r$/, "");
})("Dime el número máximo: "))));

const primos = [2];

for (let i = 2, __t1 = Number(limite + 1); i < __t1; i++) {
  for (const j of primos) {
    if (i % j === 0) {
      break;
    } else if (Math.trunc((i) / (j)) < j) {
      primos.push(i);
      break;
    }
  }
}

__out(primos);

