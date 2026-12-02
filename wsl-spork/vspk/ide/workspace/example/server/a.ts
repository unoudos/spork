Bun.serve({
  port: 3000,
  async fetch(req) {
    if (new URL(req.url).pathname !== "/audio")
      return new Response("no encontrado", { status: 404 });
    const headers = { "User-Agent": "SporkAudio/1.0 (https://github.com/uno_u_dos)" };
    const range = req.headers.get("range");
    if (range)
      headers["Range"] = range;
    const res = await fetch("https://tinyurl.com/bach-cello-suite-1-ogg", { headers });
    if (!res.ok)
      return new Response("Error remoto " + res.status, { status: 502 });
    const out = new Headers({ "Content-Type": "audio/ogg", "Accept-Ranges": "bytes" });
    for (const h of ["content-length", "content-range"])
      if (res.headers.get(h))
        out.set(h, res.headers.get(h));
    return new Response(res.body, { status: res.status, headers: out });
  }
});
console.log("Servidor en http://localhost:3000/audio");

