const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

__out("Comprobando entorno...");

__out("Entrenando red neuronal con Synaptic...");

const synaptic = require("synaptic");
const { Layer, Network, Trainer } = synaptic;
const input = new Layer(2);
const hidden = new Layer(4);
const output = new Layer(1);
input.project(hidden);
hidden.project(output);
const net = new Network({ input, hidden: [hidden], output });
const trainer = new Trainer(net);
trainer.train([
  { input: [0, 0], output: [0] },
  { input: [1, 1], output: [1] }
], { iterations: 1000, rate: 0.1 });
console.log("IA resultado: " + net.activate([1, 1]));

