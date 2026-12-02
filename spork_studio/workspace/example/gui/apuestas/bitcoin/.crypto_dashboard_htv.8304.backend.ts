// backend generado por spork (bun{} / python{})
async function spk_load_0() {
  let btc, eth, sol, ultima;
  await (async () => { let data, parsed; data = await (async()=>{const __r=await fetch("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd");if(!__r.ok)throw new Error('http_get '+__r.status+': '+await __r.text().catch(()=>''));return __r.text();})(); parsed = JSON.parse(data); btc = `$ ${parsed["bitcoin"]["usd"]}`; eth = `$ ${parsed["ethereum"]["usd"]}`; sol = `$ ${parsed["solana"]["usd"]}`; ultima = "Carga inicial"; })();
  return { btc, eth, sol, ultima };
}

const __fns: Record<string, Function> = { spk_load_0 };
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
