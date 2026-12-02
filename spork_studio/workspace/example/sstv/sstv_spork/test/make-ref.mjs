// Extrae el DSP de referencia (TypeScript) de ../../sstv_js/sstv.spk → ref.ts
import fs from 'node:fs';
const s = fs.readFileSync(new URL('../../sstv_js/sstv.spk', import.meta.url), 'utf8');
const a = s.indexOf('// ==DSP-START=='), b = s.indexOf('// ==DSP-END==');
fs.writeFileSync(new URL('./ref.ts', import.meta.url), s.slice(a, b) + '\nexport { MODOS, makeSstv, sstvCodifica, imagenSintetica, fftMag };\n');
console.log('ref.ts escrito');
