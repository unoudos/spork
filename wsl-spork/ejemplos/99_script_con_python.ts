const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

var archivo = (await (async (__p) => {
  if (__p) process.stdout.write(String(__p));
  const __it = (globalThis.__spk_stdin ??= console[Symbol.asyncIterator]());
  const __r = await __it.next();
  return __r.done ? "" : String(__r.value).replace(/\r$/, "");
})("Archivo CSV: "));

await (async () => {
  const __ok = c => { try { return Bun.spawnSync([...c, "--version"], { stdout: "pipe", stderr: "pipe" }).exitCode === 0; } catch { return false; } };
  const __uvLocal = process.platform === "win32" ? (Bun.env.APPDATA ?? "") + "\\spork\\uv.exe" : (Bun.env.HOME ?? "") + "/.spork/uv";
  const __uv = [["run","--no-project","--with","pandas"]][0];
  const __cmd = __ok([__uvLocal]) ? [__uvLocal, ...__uv] : __ok(["uv"]) ? ["uv", ...__uv]
              : __ok(["python3"]) ? ["python3"] : __ok(["python"]) ? ["python"] : ["py"];
  const __tmp = (Bun.env.TMPDIR ?? Bun.env.TEMP ?? "/tmp") + "/._spork_py_" + Date.now() + "_" + Math.random().toString(36).slice(2);
  await Bun.write(__tmp + ".py", "import json as __json, sys as __sys, io as __io, os as __os\n__sys.stdout = __io.TextIOWrapper(__sys.stdout.buffer, encoding='utf-8')\n__sys.stderr = __io.TextIOWrapper(__sys.stderr.buffer, encoding='utf-8')\n__in = __json.loads(__os.environ.get('SPORK_IN') or '{}')\ndef __default(o):\n    return o.tolist() if hasattr(o, 'tolist') else str(o)\n\narchivo = __in.get(\"archivo\")\n\nimport pandas as pd\nimport json\n\ndf = pd.read_csv(archivo)\nstats = {\n  \"filas\":    int(len(df)),\n  \"columnas\": int(len(df.columns)),\n  \"total\":    float(df.select_dtypes(\"number\").sum().sum()),\n}\n\nopen(__os.environ['SPORK_OUT'], 'w', encoding='utf-8').write(__json.dumps({k: v for k, v in [(\"archivo\", globals().get(\"archivo\")), (\"df\", globals().get(\"df\")), (\"stats\", globals().get(\"stats\"))]}, default=__default))");
  const __p = Bun.spawn([...__cmd, __tmp + ".py"], {
    stdout: "inherit", stderr: "pipe",
    env: { ...process.env, SPORK_IN: JSON.stringify({ "archivo": typeof archivo !== 'undefined' ? archivo : null }), SPORK_OUT: __tmp + ".out.json" },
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
if (globalThis["archivo"] !== undefined) archivo = globalThis["archivo"];

__out(`Filas:    ${stats["filas"]}`);

__out(`Columnas: ${stats["columnas"]}`);

__out(`Total:    ${parseFloat((stats["total"]).toFixed(2))}`);

