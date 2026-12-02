// backend generado por spork (bun{} / python{})
async function spk_load_0() {
  let oportunidades, cargando, ultima_act, error;
  let results; try { results = ""; let __allMarkets = []; let __cursor = null; for (let __page = 0;__page < 5; __page++) { const __url = "https://external-api.kalshi.com/trade-api/v2/markets?status=open&limit=100" + (__cursor ? "&cursor=" + encodeURIComponent(__cursor) : ""); const __res = await fetch(__url, { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" } }); if (!__res.ok) break; const __data = JSON.parse(await __res.text()); const __batch = __data["markets"] ?? []; __allMarkets = __allMarkets.concat(__batch); __cursor = __data["cursor"] ?? null; if (!__cursor || __batch.length === 0) break; } const __ops = []; for (const m of __allMarkets) { const yes_ask = parseFloat(m["yes_ask_dollars"]) * 100; const no_ask = parseFloat(m["no_ask_dollars"]) * 100; const yes_ok = !isNaN(yes_ask) && yes_ask > 1 && yes_ask < 99; const no_ok = !isNaN(no_ask) && no_ask > 1 && no_ask < 99; if (!yes_ok && !no_ok) continue; const ya = yes_ok ? yes_ask : 100 - no_ask; const na = no_ok ? no_ask : 100 - yes_ask; const lado = ya < na ? "SÍ" : "NO"; const precio = ya < na ? ya : na; const ganancia = 100 - precio; const ratio = ganancia / precio; const ineficiencia = 100 - (ya + na); const score = ratio * 10 + Math.abs(ineficiencia); __ops.push({ ticker: m["ticker"], title: m["title"], lado, precio: precio.toFixed(1), ganancia: ganancia.toFixed(1), ratio: ratio.toFixed(2), ineficiencia: ineficiencia.toFixed(1), score, vol: m["volume_fp"] ?? "0" }); } __ops.sort((a, b) => b.score - a.score); console.log("Total mercados:", __allMarkets.length, "| Con precio:", __ops.length); results = JSON.stringify(__ops.slice(0, 10)); oportunidades = JSON.parse(results); cargando = false; ultima_act = `Datos actualizados. (${typeof oportunidades === 'string' || Array.isArray(oportunidades) ? oportunidades.length : oportunidades == null ? 0 : typeof oportunidades === 'object' ? Object.keys(oportunidades).length : String(oportunidades).length} oportunidades)`; } catch (e) { cargando = false; error = `Error: ${e}`; }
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
