// Uso: bun prueba.mjs   (tras `spork run tipos.spk`, que genera tipos.wasm y tipos.wasm.js junto a este fichero)
import { repetir, promedio, escalar, suma, es_par } from "./tipos.wasm.js";

console.log("repetir('ab', 3)       =", repetir("ab", 3));                       // ababab
console.log("promedio([1,2,3,4])    =", promedio([1, 2, 3, 4]));                 // 2.5
console.log("escalar([1,2,3], 10)   =", Array.from(escalar([1, 2, 3], 10)));     // [10, 20, 30]
console.log("suma({1,2},{3,4})      =", suma({ x: 1, y: 2 }, { x: 3, y: 4 }));   // { x: 4, y: 6 }
console.log("es_par(4), es_par(7)   =", es_par(4), es_par(7));                   // 1 0
