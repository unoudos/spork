"""vspk — ventanas de escritorio con HTML/CSS/JS desde Python (WebView nativo). Sin vspk.exe, sin servidor HTTP.

    import vspk
    def on_msg(name, data): print(name, data)
    vspk.on_message(on_msg)
    vspk.run("<h1>Hola</h1>", title="Demo", width=400, height=300)   # bloquea hasta cerrar (hilo principal)

Desde la página:  vspk_emit("clic", {n: 1})  →  on_msg("clic", '{"n":1}')
Desde Python:     vspk.eval("document.title = 'x'")   (también desde dentro de on_msg)
"""
import ctypes
import os, sys

DEVTOOLS, FRAMELESS, ALWAYS_ON_TOP, NO_DMABUF = 1, 2, 4, 8   # NO_DMABUF: solo Linux (pantalla en blanco con algunas NVIDIA)

def _find():
    here = os.path.dirname(os.path.abspath(__file__))
    names = {"win32": ["vspk.dll"], "darwin": ["libvspk.dylib"]}.get(sys.platform, ["libvspk.so"])
    env = os.environ.get("VSPK_DLL")
    cands = ([env] if env else []) + [os.path.join(here, "_lib", n) for n in names] + \
            [os.path.join(here, n) for n in names] + \
            [os.path.join(here, "..", "..", "..", "target", "release", n) for n in names]   # desarrollo: cargo build
    for base in ("C:\\00\\spork\\vspk", "C:\\00\\spork\\run"):
        cands += [os.path.join(base, "target", "release", n) for n in names]   # donde cargo build deja la DLL
    cands += [os.path.join(os.getcwd(), n) for n in names]
    cands += [os.path.join(d, n) for d in os.environ.get("PATH", "").split(os.pathsep) if d for n in names]
    for c in cands:
        if c and os.path.exists(c):
            return c
    raise FileNotFoundError("No encuentro la librería de vspk; pon VSPK_DLL=ruta (o instala la wheel de tu sistema)")

_lib = ctypes.CDLL(_find())
_CB = ctypes.CFUNCTYPE(None, ctypes.c_char_p, ctypes.c_char_p, ctypes.c_void_p)
_lib.vspk_version.restype = ctypes.c_char_p
_lib.vspk_set_message_callback.argtypes = [_CB, ctypes.c_void_p]
_lib.vspk_eval.argtypes = [ctypes.c_char_p]
_lib.vspk_run_html.argtypes = [ctypes.c_char_p, ctypes.c_char_p, ctypes.c_uint32, ctypes.c_uint32,
                               ctypes.c_char_p, ctypes.c_uint32]
_lib.vspk_open.argtypes = [ctypes.c_char_p, ctypes.c_uint32]
_keep = []   # el callback tiene que seguir vivo mientras la librería lo pueda llamar

def version():
    return _lib.vspk_version().decode()

def on_message(fn):
    """fn(nombre: str, datos: str). Se llama en el hilo del bucle de la ventana."""
    cb = _CB(lambda n, d, _u: fn(n.decode("utf-8", "replace"), d.decode("utf-8", "replace")))
    _keep.append(cb)
    _lib.vspk_set_message_callback(cb, None)

def eval(js):
    return _lib.vspk_eval(js.encode("utf-8"))

def close():
    return _lib.vspk_close()

def run(html, title="vspk", width=800, height=600, base_dir=".", flags=0):
    """Abre la ventana y NO vuelve hasta que se cierra. Llamar desde el hilo principal."""
    return _lib.vspk_run_html(html.encode("utf-8"), title.encode("utf-8"), width, height,
                              base_dir.encode("utf-8"), flags)


def open(path, flags=0):
    """Abre un .htv / .spk / .wsk en este proceso (sin vspk.exe) y NO vuelve hasta que se cierra.
    Si el archivo trae código Spork hace falta spork.exe en el PATH o SPORK_EXE=ruta."""
    return _lib.vspk_open(os.fspath(path).encode("utf-8"), flags)
