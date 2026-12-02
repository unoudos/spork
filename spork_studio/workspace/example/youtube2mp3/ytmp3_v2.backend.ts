// backend generado por spork (bun{} / python{})
async function descargarAudio(url, carpeta) {
  globalThis["url"] = url; globalThis["carpeta"] = carpeta;
  await (async () => {
  const __ok = c => { try { return Bun.spawnSync([...c, "--version"], { stdout: "pipe", stderr: "pipe" }).exitCode === 0; } catch { return false; } };
  const __uvLocal = process.platform === "win32" ? (Bun.env.APPDATA ?? "") + "\\spork\\uv.exe" : (Bun.env.HOME ?? "") + "/.spork/uv";
  const __uv = [["run","--no-project","--with","pytubefix,pydub,audioop-lts; python_version >= '3.13'"]][0];
  const __cmd = __ok([__uvLocal]) ? [__uvLocal, ...__uv] : __ok(["uv"]) ? ["uv", ...__uv]
              : __ok(["python3"]) ? ["python3"] : __ok(["python"]) ? ["python"] : ["py"];
  const __tmp = (Bun.env.TMPDIR ?? Bun.env.TEMP ?? "/tmp") + "/._spork_py_" + Date.now() + "_" + Math.random().toString(36).slice(2);
  await Bun.write(__tmp + ".py", "import json as __json, sys as __sys, io as __io, os as __os\n__sys.stdout = __io.TextIOWrapper(__sys.stdout.buffer, encoding='utf-8')\n__sys.stderr = __io.TextIOWrapper(__sys.stderr.buffer, encoding='utf-8')\n__in = __json.loads(__os.environ.get('SPORK_IN') or '{}')\ndef __default(o):\n    return o.tolist() if hasattr(o, 'tolist') else str(o)\n\nurl = __in.get(\"url\")\ncarpeta = __in.get(\"carpeta\")\n\n# uv: pytubefix, pydub\ndef descargarAudio(url: str, carpeta: str) -> str:\n  import os\n  try:\n    from pytubefix import YouTube\n    from pydub import AudioSegment\n\n    directorio = carpeta.strip() if carpeta.strip() else os.path.join(os.path.expanduser(\"~\"), \"Downloads\")\n    os.makedirs(directorio, exist_ok=True)\n\n    yt = YouTube(url)\n    stream = yt.streams.get_audio_only()\n    descargado = stream.download(output_path=directorio)\n    mp3 = os.path.splitext(descargado)[0] + \".mp3\"\n    AudioSegment.from_file(descargado).export(mp3, format=\"mp3\")\n    os.remove(descargado)\n\n    return mp3\n  except Exception as e:\n    return \"ERROR: \" + type(e).__name__ + \": \" + str(e)\n\n__result__ = descargarAudio(__in.get(\"url\"), __in.get(\"carpeta\"))\n\nopen(__os.environ['SPORK_OUT'], 'w', encoding='utf-8').write(__json.dumps({\"__result__\": __result__}, default=__default))");
  const __p = Bun.spawn([...__cmd, __tmp + ".py"], {
    stdout: "inherit", stderr: "pipe",
    env: { ...process.env, SPORK_IN: JSON.stringify({ "url": typeof url !== 'undefined' ? url : null, "carpeta": typeof carpeta !== 'undefined' ? carpeta : null }), SPORK_OUT: __tmp + ".out.json" },
  });
  const __err = await new Response(__p.stderr).text();
  const __code = await __p.exited;
  await Bun.file(__tmp + ".py").delete().catch(() => {});
  if (__code !== 0) throw new Error("[spork:python] " + (__err.trim() || "falló (exit " + __code + ")"));
  const __of = Bun.file(__tmp + ".out.json");
  if (await __of.exists()) {
    const __vars = JSON.parse(await __of.text() || "{}");
    for (const [k, v] of Object.entries(__vars)) globalThis[k] = v;
    await __of.delete().catch(() => {});
  }
})();
if (globalThis["url"] !== undefined) url = globalThis["url"];
if (globalThis["carpeta"] !== undefined) carpeta = globalThis["carpeta"];
  return globalThis.__result__;
}

const __fns: Record<string, Function> = { descargarAudio };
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
