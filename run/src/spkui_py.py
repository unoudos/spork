"""spkui — ventanas de escritorio con HTML/CSS/JS desde Python (WebView nativo). Sin spkui.exe, sin servidor HTTP.

    import spkui
    def on_msg(name, data): print(name, data)
    spkui.on_message(on_msg)
    spkui.run("<h1>Hola</h1>", title="Demo", width=400, height=300)   # bloquea hasta cerrar (hilo principal)

Desde la página:  spkui_emit("clic", {n: 1})  →  on_msg("clic", '{"n":1}')
Desde Python:     spkui.eval("document.title = 'x'")   (también desde dentro de on_msg)
"""
import ctypes
import os, sys

DEVTOOLS, FRAMELESS, ALWAYS_ON_TOP, NO_DMABUF = 1, 2, 4, 8   # NO_DMABUF: solo Linux (pantalla en blanco con algunas NVIDIA)

def _find():
    here = os.path.dirname(os.path.abspath(__file__))
    names = {"win32": ["spkui.dll"], "darwin": ["libspkui.dylib"]}.get(sys.platform, ["libspkui.so"])
    env = os.environ.get("SPKUI_DLL")
    cands = ([env] if env else []) + [os.path.join(here, "_lib", n) for n in names] + \
            [os.path.join(here, n) for n in names] + \
            [os.path.join(here, "..", "..", "..", "target", "release", n) for n in names]   # desarrollo: cargo build
    if sys.platform == 'win32': cands += [os.path.join(d, 'spkui.dll') for d in (r'C:\spork', r'C:\spork_studio')]   # instalación habitual
    cands.append(os.environ.get("VSPK_DLL"))   # alias antiguo: el último, por si apunta a una librería vieja
    for c in cands:
        if c and os.path.exists(c):
            return c
    raise FileNotFoundError("No encuentro la librería de spkui; pon SPKUI_DLL=ruta (o instala la wheel de tu sistema)")

try:
    _lib = ctypes.CDLL(_find()); _err = None
except FileNotFoundError as e:   # sin librería no se pueden abrir ventanas (se avisa al llamar a run)
    _lib = None; _err = e
if _lib:
    _CB = ctypes.CFUNCTYPE(None, ctypes.c_char_p, ctypes.c_char_p, ctypes.c_void_p)
    _lib.spkui_version.restype = ctypes.c_char_p
    _lib.spkui_set_message_callback.argtypes = [_CB, ctypes.c_void_p]
    _lib.spkui_eval.argtypes = [ctypes.c_char_p]
    _lib.spkui_run_html.argtypes = [ctypes.c_char_p, ctypes.c_char_p, ctypes.c_uint32, ctypes.c_uint32,
                                   ctypes.c_char_p, ctypes.c_uint32]
_keep = []   # el callback tiene que seguir vivo mientras la librería lo pueda llamar

def _need():
    if _lib is None: raise _err
    return _lib

def version():
    _need()
    return _lib.spkui_version().decode()

def on_message(fn):
    """fn(nombre: str, datos: str). Se llama en el hilo del bucle de la ventana."""
    _need()
    cb = _CB(lambda n, d, _u: fn(n.decode("utf-8", "replace"), d.decode("utf-8", "replace")))
    _keep.append(cb)
    _lib.spkui_set_message_callback(cb, None)

def eval(js):
    _need()
    return _lib.spkui_eval(js.encode("utf-8"))

def close():
    _need()
    return _lib.spkui_close()

def run(html, title="spkui", width=800, height=600, base_dir=".", flags=0):
    """Abre la ventana y NO vuelve hasta que se cierra. Llamar desde el hilo principal."""
    _need()
    return _lib.spkui_run_html(html.encode("utf-8"), title.encode("utf-8"), width, height,
                              base_dir.encode("utf-8"), flags)

