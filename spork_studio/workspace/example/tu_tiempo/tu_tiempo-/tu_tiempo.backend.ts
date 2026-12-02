// backend generado por spork (bun{} / python{})
async function spk_load_0() {
  let ciudad, fecha, temp, pronostico, max_temp, min_temp, humedad, viento, dviento, img_dia, img_hora, img_luna;
  await (async () => { let d; d = await clima(); ciudad = d["ciudad"]; fecha = d["fecha"]; temp = d["temp"]; pronostico = d["pronostico"]; max_temp = d["max_temp"]; min_temp = d["min_temp"]; humedad = d["humedad"]; viento = d["viento"]; dviento = d["dviento"]; img_dia = d["img_dia"]; img_hora = d["img_hora"]; img_luna = d["img_luna"]; })();
  return { ciudad, fecha, temp, pronostico, max_temp, min_temp, humedad, viento, dviento, img_dia, img_hora, img_luna };
}


  // Bun.XML.parse (Bun 1.4+) devuelve objetos; las etiquetas repetidas pasan a ser arrays.
  // Busca la primera etiqueta con ese nombre en cualquier nivel (como getElementsByTagName(tag)[0]).
  function buscar(nodo, tag) {
    if (nodo === null || typeof nodo !== "object") return undefined;
    if (Array.isArray(nodo)) {
      for (const x of nodo) { const r = buscar(x, tag); if (r !== undefined) return r; }
      return undefined;
    }
    for (const [k, v] of Object.entries(nodo)) {
      if (k === tag) return Array.isArray(v) ? v[0] : v;
      const r = buscar(v, tag);
      if (r !== undefined) return r;
    }
    return undefined;
  }

  const firstText = (nodo, tag) => {
    const v = buscar(nodo, tag);
    const t = v !== null && typeof v === "object" ? v["#text"] : v;
    return t === undefined || t === null ? "N/A" : String(t).trim();
  };

  async function clima() {
    try {
      const res = await fetch("http://xml.tutiempo.net/xml/3589.xml");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const xml = Bun.XML.parse(await res.text());

      const localidad = buscar(xml, "localidad");
      const dia  = buscar(xml, "dia");
      const hora = buscar(xml, "hora");

      return {
        ciudad:     firstText(localidad, "nombre"),
        fecha:      firstText(dia, "fecha_larga"),
        temp:       firstText(hora, "temperatura"),
        pronostico: firstText(dia, "texto"),
        max_temp:   firstText(dia, "temp_maxima"),
        min_temp:   firstText(dia, "temp_minima"),
        humedad:    firstText(hora, "humedad"),
        viento:     firstText(hora, "viento"),
        dviento:    firstText(hora, "dir_viento"),
        img_dia:    firstText(dia, "icono").replace("http://", "https://"),
        img_hora:   firstText(hora, "icono").replace("http://", "https://"),
        img_luna:   firstText(dia, "ico_fase_luna").replace("http://", "https://"),
      };
    } catch (e) {
      console.error("Error al cargar los datos del clima:", e);
      return {};
    }
  }


const __fns: Record<string, Function> = { spk_load_0, buscar, clima, firstText };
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
