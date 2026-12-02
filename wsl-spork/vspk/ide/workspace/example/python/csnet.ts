await (async () => {
  const __ok = c => { try { return Bun.spawnSync([...c, "--version"], { stdout: "pipe", stderr: "pipe" }).exitCode === 0; } catch { return false; } };
  const __uvLocal = process.platform === "win32" ? (Bun.env.APPDATA ?? "") + "\\spork\\uv.exe" : (Bun.env.HOME ?? "") + "/.spork/uv";
  const __uv = [["run","--no-project","--with","pythonnet"]][0];
  const __cmd = __ok([__uvLocal]) ? [__uvLocal, ...__uv] : __ok(["uv"]) ? ["uv", ...__uv]
              : __ok(["python3"]) ? ["python3"] : __ok(["python"]) ? ["python"] : ["py"];
  const __tmp = (Bun.env.TMPDIR ?? Bun.env.TEMP ?? "/tmp") + "/._spork_py_" + Date.now() + "_" + Math.random().toString(36).slice(2);
  await Bun.write(__tmp + ".py", "import json as __json, sys as __sys, io as __io, os as __os\n__sys.stdout = __io.TextIOWrapper(__sys.stdout.buffer, encoding='utf-8')\n__sys.stderr = __io.TextIOWrapper(__sys.stderr.buffer, encoding='utf-8')\n__in = __json.loads(__os.environ.get('SPORK_IN') or '{}')\ndef __default(o):\n    return o.tolist() if hasattr(o, 'tolist') else str(o)\n\n\n\n# uv: pythonnet\nimport sys, clr\n\nclr.AddReference('System.Windows.Forms')\nclr.AddReference('System.Drawing')\n\nfrom System.Windows.Forms import *\nfrom System.Drawing import *\n\nclass MainForm(Form):\n    def __init__(self):\n        Form.__init__(self)\n        self.Text = 'Mi App'\n        self.Icon = Icon.ExtractAssociatedIcon(sys.executable)\n        self.ClientSize = Size(300, 100)\n        self.MaximizeBox = False\n        self.FormBorderStyle = FormBorderStyle.FixedSingle\n        self.add_controls()\n\n    def add_controls(self):\n        button = Button()\n        button.Text = 'Un botón'\n\n        button.Size = Size(100, 50)\n\n        x = int((self.ClientSize.Width - button.Size.Width) / 2)\n        y = int((self.ClientSize.Height - button.Size.Height) / 2)\n\n        button.Location = Point(x, y) # x e y pueden ser <float> o <int> en ironpython, pero en pythonnet tienen que ser <int>\n\n        self.Controls.Add(button)\n\n\nif __name__ == '__main__':\n\n    Application.EnableVisualStyles()\n    Application.Run(MainForm())\n\nopen(__os.environ['SPORK_OUT'], 'w', encoding='utf-8').write(__json.dumps({k: v for k, v in globals().items() if not k.startswith('_') and isinstance(v, (str, int, float, bool, list, dict, type(None)))}, default=__default))");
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

