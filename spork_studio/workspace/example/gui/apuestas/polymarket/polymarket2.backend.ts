// backend generado por spork (bun{} / python{})
async function spk_load_0() {
  let oportunidades, cargando, ultima_act, error;
  let results; try { results = ""; const __res = await fetch("https://gamma-api.polymarket.com/markets?closed=false&limit=100&order=volume&ascending=false", { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" } }); if (!__res.ok) throw new Error(`HTTP ${__res.status}`); const __markets = await __res.json(); const __ops = []; for (const m of __markets) { let prices = m["outcomePrices"]; if (typeof prices === "string") { try { prices = JSON.parse(prices); } catch { continue; } } if (!Array.isArray(prices) || prices.length < 2) continue; const yes_price = parseFloat(prices[0]) * 100; const no_price = parseFloat(prices[1]) * 100; if (isNaN(yes_price) || isNaN(no_price)) continue; if (yes_price <= 1 || yes_price >= 99) continue; const lado = yes_price <= 50 ? "SI" : "NO"; const precio = yes_price <= 50 ? yes_price : no_price; const ganancia = 100 - precio; const ratio = ganancia / precio; const ineficiencia = 100 - (yes_price + no_price); const score = ratio * 10 + Math.abs(ineficiencia); const vol = parseFloat(m["volume"] ?? "0"); __ops.push({ ticker: String(m["conditionId"] ?? "").slice(0, 10), title: m["question"] ?? "Sin titulo", lado, precio: precio.toFixed(1), ganancia: ganancia.toFixed(1), ratio: ratio.toFixed(2), ineficiencia: ineficiencia.toFixed(1), score, vol: vol > 1000 ? (vol / 1000).toFixed(1) + "K" : vol.toFixed(0) }); } __ops.sort((a, b) => b.score - a.score); results = JSON.stringify(__ops.slice(0, 10)); oportunidades = JSON.parse(results); cargando = false; ultima_act = `${typeof oportunidades === 'string' || Array.isArray(oportunidades) ? oportunidades.length : oportunidades == null ? 0 : typeof oportunidades === 'object' ? Object.keys(oportunidades).length : String(oportunidades).length} oportunidades encontradas.`; } catch (e) { cargando = false; error = `Error: ${e}`; }
  return { oportunidades, cargando, ultima_act, error };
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
