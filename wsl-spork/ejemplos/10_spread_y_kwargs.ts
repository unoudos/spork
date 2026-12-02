const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

function configurar(nombre, opts) {
  return __out(`${nombre}: modo ${opts["modo"]}`);
}

var nums = [1, 2, 3];

var todos = [0, ...nums, 4];

configurar("app", { modo: "dev" });

