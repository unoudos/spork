"""spkui.ui — ventanas con widgets desde Python, sin escribir HTML (misma capa que spkui_ui.h de C).

    from spkui import ui

    ui.window("Contador", 360, 260)
    ui.h1("Contador")
    ui.bind("n", "Valor: {}")
    with ui.row():
        ui.button("mas", "+1")
        ui.button("reset", "Reset", variant="outlined")
    ui.state("n", 0)

    n = 0
    @ui.on("mas")
    def _():
        global n; n += 1; ui.set("n", n)
    @ui.on("reset")
    def _():
        global n; n = 0; ui.set("n", n)

    ui.run()          # bloquea hasta cerrar la ventana

Los nombres de etiquetas y atributos son los de HTML (input type=range, select, progress…); ver UI.md.
Forma genérica:  ui.tag("input", id="freq", type="range", min=430, max=440)   ·   ui.tag("button", "+1", id="mas")
Contenedores como bloque:  with ui.row(): …   (también ui.col(), ui.card(), ui.div(), ui.box("row", class_="x"))
Palabras reservadas de Python: usa class_ (el guion bajo final se quita).

Eventos: @ui.on("id") → fn(valor) para sliders/inputs/selects/checkbox, fn() para botones.
         @ui.on("*") → fn(id, valor) para todos los demás; "ui:ready" = ventana construida (carga aquí los datos).
Un atributo mal escrito se avisa por stderr al abrir la ventana ("[spkui-ui] warn: … ¿quisiste decir "step"?").
"""
import json
import math
import sys
import traceback

from . import on_message as _on_message, eval as _eval, close as _close, run as _run
from . import DEVTOOLS, FRAMELESS, ALWAYS_ON_TOP, NO_DMABUF   # noqa: F401  (se reexportan)

__all__ = ["window", "theme", "run", "on", "state", "set", "every", "cancel", "plot_data", "push", "eval", "close",
           "div", "row", "col", "card", "box", "h1", "h2", "h3", "p", "span", "hr", "bind", "button",
           "slider", "input", "checkbox", "select", "progress", "alert", "plot", "canvas", "html", "tag",
           "DEVTOOLS", "FRAMELESS", "ALWAYS_ON_TOP", "NO_DMABUF"]

_MAXDEPTH = 32


class _Ctx:
    def __init__(self):
        self.title, self.w, self.h, self.flags = "spkui", 480, 360, 0
        self.theme, self.primary = "light", ""
        self.root = []            # hijos de primer nivel
        self.stack = [self.root]  # lista donde se añade el siguiente hijo
        self.state = {}
        self.handlers = {}


_g = _Ctx()


def window(title="spkui", width=480, height=360, theme_="light", primary="", flags=0):
    """Empieza una ventana nueva (descarta lo anterior)."""
    global _g
    handlers = _g.handlers
    _g = _Ctx()
    _g.handlers = handlers      # los @ui.on ya registrados se conservan
    _g.title, _g.w, _g.h, _g.flags = str(title), int(width), int(height), int(flags)
    _g.theme, _g.primary = theme_, primary or ""


def theme(name="light", primary=""):
    """'light' | 'dark' y, opcional, color primario ('#7c3aed')."""
    _g.theme, _g.primary = name, primary or ""


def _attrs(kw):
    out = {}
    for k, v in kw.items():
        if k.endswith("_") and len(k) > 1:
            k = k[:-1]
        if k in ("t", "c") or not k or not all(ch.isalnum() or ch in "_-" for ch in k):
            print(f'[spkui-ui] atributo ignorado: nombre no válido "{k}"', file=sys.stderr)
            continue
        if v is None:
            continue
        if isinstance(v, float) and not math.isfinite(v):
            v = 0
        out[k] = v
    return out


def _add(tag, text=None, **kw):
    node = {"t": tag}
    node.update(_attrs(kw))
    if text is not None:
        node["text"] = str(text)
    _g.stack[-1].append(node)
    return node


class _Block:
    """Contenedor usable como `with ui.row():` (o sin with: ui.row() añade el nodo vacío)."""
    def __init__(self, node):
        self.node = node

    def __enter__(self):
        if len(_g.stack) >= _MAXDEPTH:
            raise RuntimeError("spkui.ui: demasiados contenedores anidados")
        _g.stack.append(self.node["c"])
        return self

    def __exit__(self, *exc):
        _g.stack.pop()
        return False


def box(tag, **attrs):
    node = _add(tag, None, **attrs)
    node["c"] = []
    return _Block(node)


def div(**attrs):  return box("div", **attrs)
def row(**attrs):  return box("row", **attrs)
def col(**attrs):  return box("col", **attrs)
def card(**attrs): return box("card", **attrs)


def tag(name, text=None, **attrs):
    """Forma genérica: cualquier etiqueta de UI.md."""
    return _add(name, text, **attrs)


# texto
def h1(text, **kw):   return _add("h1", text, **kw)
def h2(text, **kw):   return _add("h2", text, **kw)
def h3(text, **kw):   return _add("h3", text, **kw)
def p(text, **kw):    return _add("p", text, **kw)
def span(text, **kw): return _add("span", text, **kw)
def hr(**kw):         return _add("hr", None, **kw)


def bind(key, fmt="{}", dec=None, **kw):
    """Texto que lee el estado `key`; en fmt, {} es el valor."""
    return _add("p", fmt, bind=key, dec=dec, **kw)


# controles
def button(id, text, variant=None, **kw):
    return _add("button", text, id=id, variant=variant, **kw)


def slider(id, min, max, value=None, step=None, live=True, **kw):
    return _add("input", None, id=id, type="range", min=min, max=max,
                value=min if value is None else value, step=step, live=live, **kw)


def input(id, placeholder=None, value="", type="text", **kw):   # noqa: A001
    return _add("input", None, id=id, type=type, placeholder=placeholder, value=value, **kw)


def checkbox(id, text=None, checked=False, **kw):
    return _add("input", text, id=id, type="checkbox", checked=checked, **kw)


def select(id, options, value=None, **kw):
    """options: "a=Uno|b=Dos", ["Uno", "Dos"], [("a", "Uno"), …] o {"a": "Uno", …}."""
    if isinstance(options, dict):
        options = options.items()
    if not isinstance(options, str):
        options = "|".join(o if isinstance(o, str) else f"{o[0]}={o[1]}" for o in options)
    return _add("select", None, id=id, options=options, value=value, **kw)


def progress(bind, min=0, max=100, **kw):
    return _add("progress", None, bind=bind, min=min, max=max, **kw)


def alert(text, variant=None, **kw):
    return _add("alert", text, variant=variant, **kw)


def plot(id, height=160, ymin=0, ymax=0, points=512, **kw):
    """Gráfica de líneas; ymin == ymax → autoescala."""
    return _add("plot", None, id=id, height=height, ymin=ymin, ymax=ymax, points=points, **kw)


def canvas(id, width=300, height=150, **kw):
    return _add("canvas", None, id=id, width=width, height=height, **kw)


def html(code, **kw):
    """Escape: HTML propio, tal cual."""
    return _add("html", None, html=code, **kw)


def state(key, value):
    """Estado inicial que no es de ningún widget."""
    _g.state[str(key)] = value


# eventos
def on(id, fn=None):
    """ui.on("freq", fn)  ·  @ui.on("freq")  ·  @ui.on("*") para todos los eventos sin manejador propio."""
    def reg(f):
        _g.handlers[id] = f
        return f
    return reg(fn) if fn is not None else reg


def _call(f, args):
    try:
        f(*args)
    except Exception:
        traceback.print_exc()


def _dispatch(name, data):
    if name.startswith("ui:") and name != "ui:ready":
        try:
            m = json.loads(data).get("v", "")
        except ValueError:
            m = data
        print(f"[spkui-ui] {name[3:]}: {m}", file=sys.stderr)
        return
    try:
        v = json.loads(data) if data else {}
    except ValueError:
        v = {}
    has_v = isinstance(v, dict) and "v" in v
    val = v["v"] if has_v else None
    f = _g.handlers.get(name)
    if f is not None:
        _call(f, (val,) if has_v else ())
    elif "*" in _g.handlers:
        _call(_g.handlers["*"], (name, val))


# ejecución
def _json(obj):
    s = json.dumps(obj, ensure_ascii=True, separators=(",", ":"), allow_nan=False)
    return s.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")


def page():
    """El HTML de la ventana (para depurar). Necesita ui.js junto a la página o servido por la DLL."""
    tree = {"theme": _g.theme, "primary": _g.primary, "state": _g.state, "c": _g.root}
    return ("<!doctype html><meta charset=utf-8><meta name=viewport content=\"width=device-width,initial-scale=1\">"
            "<link rel=stylesheet href=\"spork.min.css\"><body><div id=app></div>"
            "<script src=\"spork.min.js\"></script><script src=\"ui.js\"></script>"
            "<script>Ui.build(" + _json(tree) + ");</script>")


def run(base_dir="."):
    """Arma la página y abre la ventana (hilo principal; bloquea hasta cerrarla). Devuelve el código de salida."""
    _on_message(_dispatch)
    return _run(page(), title=_g.title, width=_g.w, height=_g.h, base_dir=base_dir, flags=_g.flags)


# cambios en la ventana abierta (desde un manejador o desde otro hilo)
def eval(js):   # noqa: A001
    return _eval(js)


def close():
    return _close()


def set(key, value):   # noqa: A001
    if isinstance(value, float) and not math.isfinite(value):
        value = 0
    return _eval(f"Ui.set({json.dumps(str(key))},{json.dumps(value)})")


def _plot_call(fn, id, data):
    vals = [0 if (isinstance(v, float) and not math.isfinite(v)) else v for v in data]
    return _eval(f"Ui.{fn}({json.dumps(str(id))},{json.dumps(vals)})")


def every(name, ms):
    """Temporizador en la página: cada `ms` llega el evento `name` (sin datos) a @ui.on(name)."""
    return _eval(f"Ui.every({json.dumps(str(name))},{int(ms)})")


def cancel(name):
    return _eval(f"Ui.cancel({json.dumps(str(name))})")


def plot_data(id, data):
    """Sustituye los datos de una gráfica."""
    return _plot_call("plot", id, data)


def push(id, data):
    """Añade un valor o una lista a una gráfica (se desplaza)."""
    return _plot_call("push", id, [data] if isinstance(data, (int, float)) else data)
