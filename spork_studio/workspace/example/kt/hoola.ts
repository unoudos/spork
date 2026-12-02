const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

await (async () => {
  const __d = (Bun.env.TMPDIR ?? Bun.env.TEMP ?? "/tmp") + "/._spork_kt_" + Date.now() + "_" + Math.random().toString(36).slice(2);
  const __f = __d + "/bloque.spk";
  await Bun.write(__f, "#@kt\nkotlin{\nfun main() {\nfun saludar(nombre: String) {\n    println(\"Hola, $nombre\")\n}\nsaludar(\"pepe\")\n}\n}\n");
  const __p = Bun.spawn([process.execPath, "C:\\00\\spork\\src\\spork.ts", "run", __f], { cwd: __d, stdout: "inherit", stderr: "inherit", env: process.env });
  const __c = await __p.exited;
  try { (await import("fs")).rmSync(__d, { recursive: true, force: true }); } catch {}
  if (__c !== 0) throw new Error("[spork:kotlin] falló (exit " + __c + ")");
})();

__out("inicio");

