// backend generado por spork (bun{} / python{})
const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

async function spk_load_0() {
  let ciudad, fecha, temp, pronostico, max_temp, min_temp, humedad, viento, dviento, img_dia, img_hora, img_luna;
  await (async () => { let xml, localidad, dia, hora; try { xml = (await (await (async()=>{const __r=await fetch("https://xml.tutiempo.net/xml/3589.xml");if(!__r.ok)throw new Error('http_get '+__r.status+': '+await __r.text().catch(()=>''));return __r.text();})())); localidad = (((__s, __t) => { const __m = String(__s).match(new RegExp('<' + __t + '(?:\\s[^>]*)?>[\\s\\S]*?<\\/' + __t + '>')); return __m ? __m[0] : ""; })(xml, "localidad")); dia = (((__s, __t) => { const __m = String(__s).match(new RegExp('<' + __t + '(?:\\s[^>]*)?>[\\s\\S]*?<\\/' + __t + '>')); return __m ? __m[0] : ""; })(xml, "dia")); hora = (((__s, __t) => { const __m = String(__s).match(new RegExp('<' + __t + '(?:\\s[^>]*)?>[\\s\\S]*?<\\/' + __t + '>')); return __m ? __m[0] : ""; })(xml, "hora")); ciudad = (((__s, __t) => { const __m = String(__s).match(new RegExp('<' + __t + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + __t + '>')); return __m ? __m[1].trim() : "N/A"; })(localidad, "nombre")); fecha = (((__s, __t) => { const __m = String(__s).match(new RegExp('<' + __t + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + __t + '>')); return __m ? __m[1].trim() : "N/A"; })(dia, "fecha_larga")); temp = (((__s, __t) => { const __m = String(__s).match(new RegExp('<' + __t + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + __t + '>')); return __m ? __m[1].trim() : "N/A"; })(hora, "temperatura")); pronostico = (((__s, __t) => { const __m = String(__s).match(new RegExp('<' + __t + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + __t + '>')); return __m ? __m[1].trim() : "N/A"; })(dia, "texto")); max_temp = (((__s, __t) => { const __m = String(__s).match(new RegExp('<' + __t + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + __t + '>')); return __m ? __m[1].trim() : "N/A"; })(dia, "temp_maxima")); min_temp = (((__s, __t) => { const __m = String(__s).match(new RegExp('<' + __t + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + __t + '>')); return __m ? __m[1].trim() : "N/A"; })(dia, "temp_minima")); humedad = (((__s, __t) => { const __m = String(__s).match(new RegExp('<' + __t + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + __t + '>')); return __m ? __m[1].trim() : "N/A"; })(hora, "humedad")); viento = (((__s, __t) => { const __m = String(__s).match(new RegExp('<' + __t + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + __t + '>')); return __m ? __m[1].trim() : "N/A"; })(hora, "viento")); dviento = (((__s, __t) => { const __m = String(__s).match(new RegExp('<' + __t + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + __t + '>')); return __m ? __m[1].trim() : "N/A"; })(hora, "dir_viento")); img_dia = ((((__s, __t) => { const __m = String(__s).match(new RegExp('<' + __t + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + __t + '>')); return __m ? __m[1].trim() : "N/A"; })(dia, "icono"))).replaceAll("http://", () => "https://"); img_hora = ((((__s, __t) => { const __m = String(__s).match(new RegExp('<' + __t + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + __t + '>')); return __m ? __m[1].trim() : "N/A"; })(hora, "icono"))).replaceAll("http://", () => "https://"); img_luna = ((((__s, __t) => { const __m = String(__s).match(new RegExp('<' + __t + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + __t + '>')); return __m ? __m[1].trim() : "N/A"; })(dia, "ico_fase_luna"))).replaceAll("http://", () => "https://"); } catch (e) { __out("Error al cargar los datos del clima:", e); } })();
  return { ciudad, fecha, temp, pronostico, max_temp, min_temp, humedad, viento, dviento, img_dia, img_hora, img_luna };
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
    const { id, fn, args } = JSON.parse(String(msg));
    try { ws.send(JSON.stringify({ id, result: (await __fns[fn]?.(...(args ?? []))) ?? null })); }
    catch (e: any) { ws.send(JSON.stringify({ id, error: String(e?.message ?? e) })); }
  } },
});
(globalThis as any).__sporkWsPort = __srv.port;
Bun.write(Bun.stderr, 'WS_PORT=' + __srv.port + '\n');
