// backend generado por spork (bun{} / python{})

    const brain = require('./brain.js');
    const net = new brain.NeuralNetwork();

    net.train([
        { input: [0, 0], output: [0] },
        { input: [1, 1], output: [1] }
    ]);

    const resultado = net.run([1, 1]);
    console.log("IA resultado: " + resultado[0]);
    document.getElementById("out").textContent = "IA resultado: " + r[0];


const __fns: Record<string, Function> = {  };
const __okOrigin = (o: string | null) => { if (!o || o === 'null') return true; try { const h = new URL(o).hostname; return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.localhost'); } catch { return false; } };
const __srv = Bun.serve({
  hostname: '127.0.0.1', port: Number(Bun.env.SPORK_WS_PORT ?? 0),
  fetch(req, server) {
    if (!__okOrigin(req.headers.get('origin'))) return new Response('forbidden', { status: 403 });
    return server.upgrade(req) ? undefined : new Response('WS only', { status: 400 });
  },
  websocket: { async message(ws, msg) {
    (globalThis as any).__ws = ws;
    const { id, fn, args } = JSON.parse(String(msg));
    try { ws.send(JSON.stringify({ id, result: (await __fns[fn]?.(...(args ?? []))) ?? null })); }
    catch (e: any) { ws.send(JSON.stringify({ id, error: String(e?.message ?? e) })); }
  } },
});
(globalThis as any).__sporkWsPort = __srv.port;
Bun.write(Bun.stderr, 'WS_PORT=' + __srv.port + '\n');
