const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

var ssid_buscada = "MiRedWiFi";

var password = "MiPasswordSecreto";

__out("Escaneando redes Wi-Fi...");

await (async () => {
  const __ok = c => { try { return Bun.spawnSync([...c, "--version"], { stdout: "pipe", stderr: "pipe" }).exitCode === 0; } catch { return false; } };
  const __uvLocal = process.platform === "win32" ? (Bun.env.APPDATA ?? "") + "\\spork\\uv.exe" : (Bun.env.HOME ?? "") + "/.spork/uv";
  const __uv = [["run","--no-project","--with","pywifi,comtypes"]][0];
  const __cmd = __ok([__uvLocal]) ? [__uvLocal, ...__uv] : __ok(["uv"]) ? ["uv", ...__uv]
              : __ok(["python3"]) ? ["python3"] : __ok(["python"]) ? ["python"] : ["py"];
  const __tmp = (Bun.env.TMPDIR ?? Bun.env.TEMP ?? "/tmp") + "/._spork_py_" + Date.now() + "_" + Math.random().toString(36).slice(2);
  await Bun.write(__tmp + ".py", "import json as __json, sys as __sys, io as __io, os as __os\n__sys.stdout = __io.TextIOWrapper(__sys.stdout.buffer, encoding='utf-8')\n__sys.stderr = __io.TextIOWrapper(__sys.stderr.buffer, encoding='utf-8')\n__in = __json.loads(__os.environ.get('SPORK_IN') or '{}')\ndef __default(o):\n    return o.tolist() if hasattr(o, 'tolist') else str(o)\n\nssid_buscada = __in.get(\"ssid_buscada\")\npassword = __in.get(\"password\")\n\n# uv: pywifi, comtypes\nimport pywifi\nimport time\nfrom pywifi import const\n\nwifi  = pywifi.PyWiFi()\niface = wifi.interfaces()[0]\n\niface.scan()\ntime.sleep(2)\nredes = iface.scan_results()\n\nencontrada = False\nconectado  = False\n\nfor red in redes:\n    ssid = red.ssid\n    print(f\"Red encontrada: {ssid}\")\n    if ssid == ssid_buscada:\n        encontrada = True\n        profile          = iface.add_network_profile()\n        profile.ssid     = ssid_buscada\n        profile.auth     = const.AUTH_ALG_OPEN\n        profile.akm.append(const.AKM_TYPE_WPA2PSK)\n        profile.cipher   = const.CIPHER_TYPE_CCMP\n        profile.key      = password\n\n        iface.remove_all_network_profiles()\n        tmp = iface.add_network_profile(profile)\n        iface.connect(tmp)\n        time.sleep(5)\n        conectado = iface.status() == const.IFACE_CONNECTED\n        break\n\nopen(__os.environ['SPORK_OUT'], 'w', encoding='utf-8').write(__json.dumps({k: v for k, v in [(\"ssid_buscada\", globals().get(\"ssid_buscada\")), (\"password\", globals().get(\"password\")), (\"wifi\", globals().get(\"wifi\")), (\"iface\", globals().get(\"iface\")), (\"redes\", globals().get(\"redes\")), (\"encontrada\", globals().get(\"encontrada\")), (\"conectado\", globals().get(\"conectado\"))]}, default=__default))");
  const __p = Bun.spawn([...__cmd, __tmp + ".py"], {
    stdout: "inherit", stderr: "pipe",
    env: { ...process.env, SPORK_IN: JSON.stringify({ "ssid_buscada": typeof ssid_buscada !== 'undefined' ? ssid_buscada : null, "password": typeof password !== 'undefined' ? password : null }), SPORK_OUT: __tmp + ".out.json" },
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
if (globalThis["ssid_buscada"] !== undefined) ssid_buscada = globalThis["ssid_buscada"];
if (globalThis["password"] !== undefined) password = globalThis["password"];

if (conectado) {
  __out((("¡Conectado exitosamente a " + ssid_buscada) + "!"));
} else if (encontrada) {
  __out((("Se encontró " + ssid_buscada) + " pero falló la conexión."));
} else {
  __out((("No se encontró la red " + ssid_buscada) + "."));
}

