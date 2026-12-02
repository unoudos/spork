const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

__out("Comprobando entorno...");

(await (async (__u, __f) => { const __r = await fetch(__u); if (!__r.ok) throw new Error('download ' + __r.status + ': ' + __u); await Bun.write(__f, __r); })("https://unpkg.com/brain.js@2.0.0-beta.2/dist/brain-browser.min.js", "brain.js"));

__out("Entrenando red neuronal...");

const brain = require("./brain.js");
const net = new brain.NeuralNetwork;
net.train([
  { input: [0, 0], output: [0] },
  { input: [1, 1], output: [1] }
]);
const resultado = net.run([1, 1]);
console.log("IA resultado: " + resultado[0]);

