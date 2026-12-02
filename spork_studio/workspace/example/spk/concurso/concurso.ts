const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

let sc = 0.0;

let nc = 0.0;

for (let i = 0; i < 1000000; i++) {
  var premio = Math.floor(Math.random() * 3);
  var elec = Math.floor(Math.random() * 3);
  if ((premio === elec)) {
    nc = (nc + 1);
  } else {
    sc = (sc + 1);
  }
}

const total = (sc + nc);

const asc = ((100 * sc) / total);

const anc = ((100 * nc) / total);

__out(`La probabilidad de ganar cambiando es aprox. un ${asc} %, y sin cambiar ${anc} %.`);

__out(`La probabilidad de ganar cambiando es aprox. un ${Math.round(asc)} %, y sin cambiar ${Math.round(anc)} %.`);

