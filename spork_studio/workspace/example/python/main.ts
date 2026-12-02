await (async () => {
  const __ok = c => { try { return Bun.spawnSync([...c, "--version"], { stdout: "pipe", stderr: "pipe" }).exitCode === 0; } catch { return false; } };
  const __uvLocal = process.platform === "win32" ? (Bun.env.APPDATA ?? "") + "\\spork\\uv.exe" : (Bun.env.HOME ?? "") + "/.spork/uv";
  const __uv = [["run","--no-project","--with","opencv-python"]][0];
  const __cmd = __ok([__uvLocal]) ? [__uvLocal, ...__uv] : __ok(["uv"]) ? ["uv", ...__uv]
              : __ok(["python3"]) ? ["python3"] : __ok(["python"]) ? ["python"] : ["py"];
  const __tmp = (Bun.env.TMPDIR ?? Bun.env.TEMP ?? "/tmp") + "/._spork_py_" + Date.now() + "_" + Math.random().toString(36).slice(2);
  await Bun.write(__tmp + ".py", "import json as __json, sys as __sys, io as __io, os as __os\n__sys.stdout = __io.TextIOWrapper(__sys.stdout.buffer, encoding='utf-8')\n__sys.stderr = __io.TextIOWrapper(__sys.stderr.buffer, encoding='utf-8')\n__in = __json.loads(__os.environ.get('SPORK_IN') or '{}')\ndef __default(o):\n    return o.tolist() if hasattr(o, 'tolist') else str(o)\n\n\n\n#uv: opencv-python\nimport cv2\n\ncv2.namedWindow(\"preview\")\nvc = cv2.VideoCapture(0)  # 0 para la webcam por defecto\n\nif vc.isOpened():\n    rval, frame = vc.read()\nelse:\n    rval = False\n\nwhile rval:\n    cv2.imshow(\"preview\", frame)\n    rval, frame = vc.read()\n    key = cv2.waitKey(20)\n    # Si se presiona ESC o se cierra la ventana con la X\n    if key == 27 or cv2.getWindowProperty(\"preview\", cv2.WND_PROP_VISIBLE) < 1:\n        break\n\nvc.release()\ncv2.destroyAllWindows()\n\nopen(__os.environ['SPORK_OUT'], 'w', encoding='utf-8').write(__json.dumps({k: v for k, v in [(\"vc\", globals().get(\"vc\"))]}, default=__default))");
  const __p = Bun.spawn([...__cmd, __tmp + ".py"], {
    stdout: "inherit", stderr: "pipe",
    env: { ...process.env, SPORK_IN: JSON.stringify({  }), SPORK_OUT: __tmp + ".out.json" },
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

