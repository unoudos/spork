"""
spkui.py — GUI nativa para Python usando spkui/Spork como WebView.

Uso:
    import spkui

    app = spkui.App("Contador", width=400, height=300)
    count = app.state("count", 0)

    app.add(
        spkui.Col(
            spkui.H1(count),
            spkui.P("Clicks totales"),
            spkui.Row(
                spkui.Button("+1", on_click=lambda: count.set(count.get() + 1)),
                spkui.Button("Reset", on_click=lambda: count.set(0)),
            ),
        )
    )

    app.run()
"""

from __future__ import annotations
import builtins
builtins_open = builtins.open
import json
import os
import platform
import socket
import subprocess
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Any, Callable, Optional
from urllib.parse import parse_qs, urlparse

# ── CDN de Spork UI ──────────────────────────────────────────────────────────

_SPORK_CSS = "https://cdn.jsdelivr.net/gh/unoudos/spork-ui@main/spork.css"
_SPORK_JS  = "https://cdn.jsdelivr.net/gh/unoudos/spork-ui@main/spork.js"

# ── IPC ──────────────────────────────────────────────────────────────────────

_SOCK_UNIX    = "/tmp/spkui.sock"
_PIPE_WINDOWS = r"\\.\pipe\spkui"

def _is_windows() -> bool:
    return platform.system() == "Windows"

# ── Buscar ejecutable spkui ────────────────────────────────────────────────────

def _find_spkui() -> str:
    """
    Busca spkui.exe en este orden:
    1. Junto al script que llama (carpeta del __main__)
    2. Junto a spkui.py
    3. En el PATH del sistema
    """
    candidates = []

    # 1. Junto al script principal
    import __main__
    if hasattr(__main__, '__file__'):
        script_dir = Path(__main__.__file__).resolve().parent
        candidates.append(script_dir / ("spkui.exe" if _is_windows() else "spkui"))

    # 2. Junto a spkui.py
    lib_dir = Path(__file__).resolve().parent
    candidates.append(lib_dir / ("spkui.exe" if _is_windows() else "spkui"))

    # 3. PATH del sistema
    import shutil
    found = shutil.which("spkui")
    if found:
        candidates.append(Path(found))

    for c in candidates:
        if c.exists():
            return str(c)

    # Fallback — dejar que el SO lo resuelva y falle con mensaje claro
    return "spkui"


def _ipc_send(msg: dict) -> Optional[dict]:
    line = json.dumps(msg) + "\n"
    try:
        if _is_windows():
            with open(_PIPE_WINDOWS, "r+b", buffering=0) as pipe:
                pipe.write(line.encode())
                resp = b""
                while not resp.endswith(b"\n"):
                    resp += pipe.read(1)
                return json.loads(resp.decode().strip())
        else:
            with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
                s.connect(_SOCK_UNIX)
                s.sendall(line.encode())
                resp = b""
                while not resp.endswith(b"\n"):
                    chunk = s.recv(4096)
                    if not chunk:
                        break
                    resp += chunk
                return json.loads(resp.decode().strip())
    except Exception:
        return None

# ── Estado reactivo ───────────────────────────────────────────────────────────

class State:
    """
    Variable reactiva. Cuando cambia con .set(), la UI se actualiza
    automáticamente sin recargar la ventana.

    Creada con app.state("nombre", valor_inicial):
        count = app.state("count", 0)
        count.set(count.get() + 1)  # actualiza la UI al instante
    """

    def __init__(self, name: str, value: Any, app: "App"):
        self._name  = name
        self._value = value
        self._app   = app

    def get(self) -> Any:
        return self._value

    def set(self, value: Any) -> None:
        self._value = value
        # Notificar al WebView via endpoint /state
        self._app._push_state(self._name, value)

    # Permite usar el State directamente como contenido de un widget
    def __str__(self) -> str:
        return self._name  # los widgets reconocen esto como referencia reactiva

    @property
    def name(self) -> str:
        return self._name

# ── Callbacks ─────────────────────────────────────────────────────────────────

_cb_registry: dict[str, Callable] = {}
_cb_counter  = 0

def _new_cb_id() -> str:
    global _cb_counter
    _cb_counter += 1
    return f"__cb_{_cb_counter}"

def _register_cb(fn: Callable) -> str:
    cb_id = _new_cb_id()
    _cb_registry[cb_id] = fn
    return cb_id

# ── Base Widget ───────────────────────────────────────────────────────────────

class Widget:
    """Base de todos los widgets. Genera HTML compatible con spork.css."""

    tag:     str = "div"
    classes: str = ""

    def __init__(self, *children, **props):
        self._style: str = props.pop("style", "")
        self._class: str = props.pop("cls",   "")
        self._id:    str = props.pop("id",    "")
        self.children: list = list(children)
        self.props = props
        self._extra_attrs: dict[str, str] = {}

    def _render_attrs(self) -> str:
        attrs = []
        if self._id:
            attrs.append(f'id="{self._id}"')
        cls = (f"{self.classes} {self._class}").strip()
        if cls:
            attrs.append(f'class="{cls}"')
        if self._style:
            attrs.append(f'style="{self._style}"')
        for k, v in self._extra_attrs.items():
            attrs.append(f'{k}="{v}"')
        return (" " + " ".join(attrs)) if attrs else ""

    def _render_child(self, c) -> str:
        if isinstance(c, Widget):
            return c.render()
        if isinstance(c, State):
            # Texto reactivo: span con data-spork-text
            return f'<span data-spork-text="window.__state.{c.name}"></span>'
        return str(c) if c is not None else ""

    def _render_children(self) -> str:
        return "\n".join(self._render_child(c) for c in self.children)

    def render(self) -> str:
        attrs = self._render_attrs()
        inner = self._render_children()
        if inner:
            return f"<{self.tag}{attrs}>\n{inner}\n</{self.tag}>"
        return f"<{self.tag}{attrs}></{self.tag}>"

    def add(self, *widgets) -> "Widget":
        self.children.extend(widgets)
        return self

# ── Layout ────────────────────────────────────────────────────────────────────

class Row(Widget):
    tag = "div"; classes = "sz-row"

class Col(Widget):
    tag = "div"; classes = "sz-col sz-center"

class Grid(Widget):
    tag = "div"; classes = "sz-grid"

class Card(Widget):
    tag = "div"; classes = "sz-card"

class Container(Widget):
    tag = "div"; classes = "sz-container"

class Section(Widget):
    tag = "section"

class Header(Widget):
    tag = "header"

class Footer(Widget):
    tag = "footer"; classes = "sz-footer"

class Nav(Widget):
    tag = "nav"; classes = "sz-nav"

class Main(Widget):
    tag = "main"

class Aside(Widget):
    tag = "aside"

class Article(Widget):
    tag = "article"

class Gap(Widget):
    tag = "div"
    def __init__(self, size: str = "1rem"):
        super().__init__()
        self._style = f"height:{size}"

class Hr(Widget):
    tag = "hr"; classes = "sz-divider"
    def render(self) -> str:
        return f"<hr{self._render_attrs()}>"

# ── Texto ─────────────────────────────────────────────────────────────────────

class H1(Widget):
    tag = "h1"; classes = "sz-h1"
    def __init__(self, text="", **props): super().__init__(text, **props)

class H2(Widget):
    tag = "h2"; classes = "sz-h2"
    def __init__(self, text="", **props): super().__init__(text, **props)

class H3(Widget):
    tag = "h3"; classes = "sz-h3"
    def __init__(self, text="", **props): super().__init__(text, **props)

class H4(Widget):
    tag = "h4"; classes = "sz-h4"
    def __init__(self, text="", **props): super().__init__(text, **props)

class P(Widget):
    tag = "p"; classes = "sz-p"
    def __init__(self, text="", **props): super().__init__(text, **props)

class Span(Widget):
    tag = "span"
    def __init__(self, text="", **props): super().__init__(text, **props)

class Label(Widget):
    tag = "label"; classes = "sz-label"
    def __init__(self, text="", **props): super().__init__(text, **props)

class Strong(Widget):
    tag = "strong"; classes = "sz-bold"
    def __init__(self, text="", **props): super().__init__(text, **props)

class Badge(Widget):
    tag = "span"; classes = "sz-badge"
    def __init__(self, text="", **props): super().__init__(text, **props)

class Text(Widget):
    tag = "span"
    def __init__(self, text="", **props): super().__init__(text, **props)

# ── Interacción ───────────────────────────────────────────────────────────────

class Button(Widget):
    tag = "button"; classes = "sz-btn sz-btn-filled"

    def __init__(self, text: str = "", *,
                 on_click: Optional[Callable] = None,
                 **props):
        super().__init__(text, **props)
        if on_click:
            cb_id = _register_cb(on_click)
            self._extra_attrs["onclick"] = f"fetch('/cb/{cb_id}')"
        self._extra_attrs["data-ripple"] = ""

class Input(Widget):
    tag = "input"; classes = "sz-input"

    def __init__(self, *,
                 placeholder: str = "",
                 value:       str = "",
                 type:        str = "text",
                 bind:        Optional[State] = None,
                 on_change:   Optional[Callable[[str], None]] = None,
                 **props):
        super().__init__(**props)
        if placeholder: self._extra_attrs["placeholder"] = placeholder
        if type != "text": self._extra_attrs["type"] = type

        if bind:
            # Enlace bidireccional con un State
            self._extra_attrs["data-spork-bind"] = bind.name
            self._extra_attrs["oninput"] = (
                f"__set('{bind.name}',this.value);"
                f"fetch('/state/{bind.name}?v='+encodeURIComponent(this.value))"
            )
            self._extra_attrs["value"] = ""
        elif value:
            self._extra_attrs["value"] = value

        if on_change and not bind:
            cb_id = _register_cb(on_change)
            self._extra_attrs["oninput"] = (
                f"fetch('/cb/{cb_id}?v='+encodeURIComponent(this.value))"
            )

    def render(self) -> str:
        return f"<input{self._render_attrs()}>"

class Textarea(Widget):
    tag = "textarea"; classes = "sz-textarea"

    def __init__(self, value: str = "", *,
                 placeholder: str = "",
                 rows:        int  = 4,
                 bind:        Optional[State] = None,
                 on_change:   Optional[Callable[[str], None]] = None,
                 **props):
        super().__init__(**props)
        self._value = value
        if placeholder: self._extra_attrs["placeholder"] = placeholder
        self._extra_attrs["rows"] = str(rows)
        if bind:
            self._extra_attrs["data-spork-bind"] = bind.name
            self._extra_attrs["oninput"] = (
                f"__set('{bind.name}',this.value);"
                f"fetch('/state/{bind.name}?v='+encodeURIComponent(this.value))"
            )
        elif on_change:
            cb_id = _register_cb(on_change)
            self._extra_attrs["oninput"] = (
                f"fetch('/cb/{cb_id}?v='+encodeURIComponent(this.value))"
            )

    def render(self) -> str:
        return f"<textarea{self._render_attrs()}>{self._value}</textarea>"

class Select(Widget):
    tag = "select"; classes = "sz-select"

    def __init__(self, options: list, *,
                 value:     str = "",
                 bind:      Optional[State] = None,
                 on_change: Optional[Callable[[str], None]] = None,
                 **props):
        super().__init__(**props)
        self._options = options
        self._value   = value
        if bind:
            self._extra_attrs["onchange"] = (
                f"__set('{bind.name}',this.value);"
                f"fetch('/state/{bind.name}?v='+encodeURIComponent(this.value))"
            )
        elif on_change:
            cb_id = _register_cb(on_change)
            self._extra_attrs["onchange"] = (
                f"fetch('/cb/{cb_id}?v='+encodeURIComponent(this.value))"
            )

    def render(self) -> str:
        attrs = self._render_attrs()
        opts  = []
        for o in self._options:
            v, label = o if isinstance(o, tuple) else (o, o)
            sel = " selected" if v == self._value else ""
            opts.append(f'  <option value="{v}"{sel}>{label}</option>')
        return f"<select{attrs}>\n" + "\n".join(opts) + "\n</select>"

class Checkbox(Widget):
    tag = "label"; classes = "sz-label"

    def __init__(self, label: str = "", *,
                 checked:   bool = False,
                 bind:      Optional[State] = None,
                 on_change: Optional[Callable[[bool], None]] = None,
                 **props):
        super().__init__(**props)
        self._label   = label
        self._checked = checked
        self._bind    = bind
        self._on_change = on_change

    def render(self) -> str:
        cb_attrs = ['type="checkbox"', 'class="sz-input"']
        if self._checked:
            cb_attrs.append("checked")
        if self._bind:
            cb_attrs.append(f'data-spork-bind="{self._bind.name}"')
            cb_attrs.append(
                f"oninput=\"__set('{self._bind.name}',this.checked);"
                f"fetch('/state/{self._bind.name}?v='+this.checked)\""
            )
        elif self._on_change:
            cb_id = _register_cb(self._on_change)
            cb_attrs.append(
                f"oninput=\"fetch('/cb/{cb_id}?v='+this.checked)\""
            )
        cb = f"<input {' '.join(cb_attrs)}>"
        attrs = self._render_attrs()
        return f"<label{attrs}>{cb} {self._label}</label>"

# ── Media ─────────────────────────────────────────────────────────────────────

class Img(Widget):
    tag = "img"; classes = "sz-img"
    def __init__(self, src: str, alt: str = "", **props):
        super().__init__(**props)
        self._extra_attrs["src"] = src
        self._extra_attrs["alt"] = alt
    def render(self) -> str:
        return f"<img{self._render_attrs()}>"

class Video(Widget):
    tag = "video"; classes = "sz-video"
    def __init__(self, src: str, *, controls: bool = True, **props):
        super().__init__(**props)
        self._extra_attrs["src"] = src
        if controls: self._extra_attrs["controls"] = "controls"

class Audio(Widget):
    tag = "audio"; classes = "sz-audio"
    def __init__(self, src: str, *, controls: bool = True, **props):
        super().__init__(**props)
        self._extra_attrs["src"] = src
        if controls: self._extra_attrs["controls"] = "controls"

# ── Listas ────────────────────────────────────────────────────────────────────

class Ul(Widget):
    tag = "ul"; classes = "sz-ul"

class Ol(Widget):
    tag = "ol"; classes = "sz-ol"

class Li(Widget):
    tag = "li"; classes = "sz-li"
    def __init__(self, text="", **props): super().__init__(text, **props)

class Link(Widget):
    tag = "a"
    def __init__(self, text="", href="#", **props):
        super().__init__(text, **props)
        self._extra_attrs["href"] = href

# ── App ───────────────────────────────────────────────────────────────────────

class App:
    """
    Punto de entrada. Crea la ventana, define el estado reactivo
    y corre la aplicación.

    Ejemplo completo:
        app = spkui.App("Mi App", width=800, height=600)

        nombre = app.state("nombre", "")
        saludo = app.state("saludo", "Hola!")

        def saludar():
            saludo.set(f"Hola, {nombre.get()}!")

        app.add(
            spkui.Col(
                spkui.H1(saludo),          # se actualiza reactivamente
                spkui.Input(bind=nombre, placeholder="Tu nombre"),
                spkui.Button("Saludar", on_click=saludar),
            )
        )

        app.run()
    """

    def __init__(self,
                 title:    str = "App",
                 *,
                 width:    int = 1024,
                 height:   int = 768,
                 bg_color: str = "#f6f8fa",
                 color:    str = "#6750A4",
                 spkui_exe: str = None):
        self.title    = title
        self.width    = width
        self.height   = height
        self.bg_color = bg_color
        self.color    = color
        self.spkui_exe = spkui_exe if spkui_exe is not None else _find_spkui()
        self._root    = Col()
        self._states: dict[str, State] = {}
        self._server: Optional[HTTPServer] = None
        self._port:   int = 0

        # SSE clients — para notificar cambios de estado sin recargar
        self._sse_clients: list = []
        self._sse_lock = threading.Lock()

    # ── Estado reactivo ───────────────────────────────────────────────────────

    def state(self, name: str, initial: Any) -> State:
        """
        Crea una variable de estado reactiva.
        Cuando cambia con .set(), la UI se actualiza sin recargar.
        """
        s = State(name, initial, self)
        self._states[name] = s
        return s

    def _push_state(self, name: str, value: Any) -> None:
        """Envía un cambio de estado a todos los clientes SSE conectados."""
        data = json.dumps({"type": "state", "key": name, "value": value})
        msg  = f"data: {data}\n\n"
        with self._sse_lock:
            dead = []
            for client in self._sse_clients:
                try:
                    client.wfile.write(msg.encode())
                    client.wfile.flush()
                except Exception:
                    dead.append(client)
            for d in dead:
                self._sse_clients.remove(d)

    # ── Widgets ───────────────────────────────────────────────────────────────

    def add(self, *widgets) -> "App":
        self._root.add(*widgets)
        return self

    # ── HTML ──────────────────────────────────────────────────────────────────

    def _build_state_init(self) -> str:
        """Genera el JS de inicialización del estado reactivo."""
        entries = ", ".join(
            f"{json.dumps(name)}: {json.dumps(s.get())}"
            for name, s in self._states.items()
        )
        return f"Object.assign(window.__state, {{{entries}}});"

    def _build_html(self) -> str:
        body       = self._root.render()
        state_init = self._build_state_init()

        return f"""<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{self.title}</title>
  <link rel="stylesheet" href="{_SPORK_CSS}">
  <style>
    * {{ box-sizing: border-box; margin: 0; padding: 0; }}
    body {{ background: {self.bg_color}; min-height: 100vh; }}
    #app {{ display: flex; flex-direction: column; align-items: center;
             padding: 2rem; min-height: 100vh; }}
  </style>
</head>
<body>
  <div id="app" class="sz-page">
{body}
  </div>

  <!-- Estado reactivo -->
  <script>
  window.__state = {{}};
  window.__set = function(k, v) {{
    window.__state[k] = v;
    if (window.Spork) Spork.set(k, v);
  }};
  window.__eval = function(expr) {{
    try {{ return Function('__state', 'with(__state){{return('+expr+')}}')(window.__state); }}
    catch(e) {{ return null; }}
  }};
  {state_init}
  </script>

  <!-- SSE: recibir cambios de estado desde Python -->
  <script>
  (function() {{
    const es = new EventSource('/events');
    es.onmessage = function(e) {{
      const msg = JSON.parse(e.data);
      if (msg.type === 'state') {{
        window.__set(msg.key, msg.value);
        if (window.Spork) Spork.set(msg.key, msg.value);
      }}
    }};
    es.onerror = function() {{
      setTimeout(function() {{
        window.location.reload();
      }}, 2000);
    }};
  }})();
  </script>

  <script src="{_SPORK_JS}"></script>
  <script>
    if (window.Spork) Spork.init(window.__state);
  </script>
</body>
</html>"""

    # ── Servidor HTTP + SSE ───────────────────────────────────────────────────

    def _start_server(self) -> int:
        app_ref = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args): pass

            def do_GET(self):
                parsed = urlparse(self.path)
                path   = parsed.path
                params = parse_qs(parsed.query)

                # ── HTML principal ────────────────────────────────────────────
                if path in ("/", "/index.html"):
                    html = app_ref._build_html().encode("utf-8")
                    self.send_response(200)
                    self.send_header("Content-Type", "text/html; charset=utf-8")
                    self.send_header("Content-Length", str(len(html)))
                    self.end_headers()
                    self.wfile.write(html)

                # ── SSE — stream de eventos de estado ─────────────────────────
                elif path == "/events":
                    self.send_response(200)
                    self.send_header("Content-Type", "text/event-stream")
                    self.send_header("Cache-Control", "no-cache")
                    self.send_header("Connection", "keep-alive")
                    self.end_headers()

                    with app_ref._sse_lock:
                        app_ref._sse_clients.append(self)

                    # Enviar estado inicial
                    for name, s in app_ref._states.items():
                        data = json.dumps({"type": "state", "key": name, "value": s.get()})
                        try:
                            self.wfile.write(f"data: {data}\n\n".encode())
                            self.wfile.flush()
                        except Exception:
                            break

                    # Mantener conexión abierta hasta que la ventana cierre
                    try:
                        while True:
                            time.sleep(0.5)
                            self.wfile.write(b": ping\n\n")
                            self.wfile.flush()
                    except Exception:
                        with app_ref._sse_lock:
                            if self in app_ref._sse_clients:
                                app_ref._sse_clients.remove(self)

                # ── Callbacks de botones ──────────────────────────────────────
                elif path.startswith("/cb/"):
                    cb_id = path[4:]
                    value = params.get("v", [None])[0]
                    cb    = _cb_registry.get(cb_id)
                    if cb:
                        try:
                            cb(value) if value is not None else cb()
                        except Exception as e:
                            print(f"[spkui] error en callback: {e}")
                    self.send_response(204)
                    self.end_headers()

                # ── Actualización de estado desde input/select bindeado ────────
                elif path.startswith("/state/"):
                    name  = path[7:]
                    value = params.get("v", [None])[0]
                    s     = app_ref._states.get(name)
                    if s and value is not None:
                        # Convertir al tipo original
                        orig = s.get()
                        if isinstance(orig, bool):
                            s._value = value.lower() == "true"
                        elif isinstance(orig, int):
                            try: s._value = int(value)
                            except ValueError: s._value = value
                        elif isinstance(orig, float):
                            try: s._value = float(value)
                            except ValueError: s._value = value
                        else:
                            s._value = value
                    self.send_response(204)
                    self.end_headers()

                else:
                    self.send_response(404)
                    self.end_headers()

        server = HTTPServer(("127.0.0.1", 0), Handler)
        self._server = server
        self._port   = server.server_address[1]

        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        return self._port

    # ── run() ─────────────────────────────────────────────────────────────────

    def on_event(self, event: str, handler: Callable[[Any], None]) -> None:
        """
        Escucha eventos emitidos desde el JS del .htv via:
            window.ipc.postMessage(JSON.stringify({
                cmd: "emit",
                event: "mi_evento",
                payload: { dato: 42 }
            }))

        Ejemplo:
            @app.on_event("boton_click")
            def on_click(payload):
                print(payload["dato"])
        """
        if not hasattr(self, "_event_handlers"):
            self._event_handlers: dict[str, list[Callable]] = {}
        self._event_handlers.setdefault(event, []).append(handler)

        # Arrancar el listener IPC si no está corriendo
        if not hasattr(self, "_ipc_thread") or not self._ipc_thread.is_alive():
            self._ipc_thread = threading.Thread(
                target=self._listen_ipc, daemon=True
            )
            self._ipc_thread.start()

    def _listen_ipc(self) -> None:
        """Escucha el socket IPC de spkui y despacha eventos a los handlers."""
        import time
        while True:
            try:
                if _is_windows():
                    self._listen_ipc_windows()
                else:
                    self._listen_ipc_unix()
            except Exception:
                time.sleep(0.5)

    def _listen_ipc_unix(self) -> None:
        import socket as _socket
        with _socket.socket(_socket.AF_UNIX, _socket.SOCK_STREAM) as s:
            s.connect(_SOCK_UNIX)
            buf = b""
            while True:
                chunk = s.recv(4096)
                if not chunk:
                    break
                buf += chunk
                while b"\n" in buf:
                    line, buf = buf.split(b"\n", 1)
                    self._dispatch_ipc(line.decode().strip())

    def _listen_ipc_windows(self) -> None:
        with open(_PIPE_WINDOWS, "r+b", buffering=0) as pipe:
            buf = b""
            while True:
                chunk = pipe.read(4096)
                if not chunk:
                    break
                buf += chunk
                while b"\n" in buf:
                    line, buf = buf.split(b"\n", 1)
                    self._dispatch_ipc(line.decode().strip())

    def _dispatch_ipc(self, line: str) -> None:
        if not line:
            return
        try:
            msg = json.loads(line)
        except json.JSONDecodeError:
            return

        if not msg.get("__spkui_emit"):
            return

        event   = msg.get("event", "")
        payload = msg.get("payload")
        handlers = getattr(self, "_event_handlers", {}).get(event, [])
        for handler in handlers:
            try:
                handler(payload)
            except Exception as e:
                print(f"[spkui] error en handler '{event}': {e}")

    def run(self) -> None:
        """
        Lanza la ventana nativa y bloquea hasta que el usuario la cierra.
        """
        port = self._start_server()
        url  = f"http://127.0.0.1:{port}"

        cmd = [
            self.spkui_exe,
            url,
            f"--title={self.title}",
            f"--window-size={self.width}x{self.height}",
        ]

        kwargs = dict(stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if platform.system() == "Windows":
            kwargs["creationflags"] = 0x08000000  # CREATE_NO_WINDOW
        process = subprocess.Popen(cmd, **kwargs)

        process.wait()

        if self._server:
            self._server.shutdown()


# ── Window — para uso con spkui.open() ────────────────────────────────────────

class Window:
    """Representa una ventana spkui abierta con un archivo .htv."""

    def __init__(self, id: int, process: subprocess.Popen):
        self._id      = id
        self._process = process

    @property
    def id(self) -> int:
        return self._id

    def send(self, payload: Any) -> bool:
        """Envía un mensaje JSON a esta ventana via IPC."""
        result = _ipc_send({"cmd": "send", "to": self._id, "payload": payload})
        return bool(result and result.get("ok"))

    def broadcast(self, payload: Any) -> bool:
        """Envía un mensaje a todas las ventanas abiertas."""
        result = _ipc_send({"cmd": "broadcast", "payload": payload})
        return bool(result and result.get("ok"))

    def focus(self) -> bool:
        result = _ipc_send({"cmd": "focus", "id": self._id})
        return bool(result and result.get("ok"))

    def move(self, x: int, y: int) -> bool:
        result = _ipc_send({"cmd": "move", "id": self._id, "x": x, "y": y})
        return bool(result and result.get("ok"))

    def resize(self, w: int, h: int) -> bool:
        result = _ipc_send({"cmd": "resize", "id": self._id, "w": w, "h": h})
        return bool(result and result.get("ok"))

    def close(self) -> None:
        self._process.terminate()

    def wait(self) -> int:
        return self._process.wait()

    def is_open(self) -> bool:
        return self._process.poll() is None

    # ── Escuchar eventos desde el JS ──────────────────────────────────────────

    def on(self, event: str):
        """
        Decorador para escuchar eventos emitidos desde el JS del .htv via:
            window.ipc.postMessage(JSON.stringify({
                cmd: "emit", event: "nombre", payload: { ... }
            }))

        Ejemplo:
            @win.on("boton_click")
            def handler(payload):
                print(payload)
        """
        def decorator(fn: Callable[[Any], None]):
            if not hasattr(self, "_handlers"):
                self._handlers: dict[str, list[Callable]] = {}
                self._ipc_thread = threading.Thread(
                    target=self._listen_ipc, daemon=True
                )
                self._ipc_thread.start()
            self._handlers.setdefault(event, []).append(fn)
            return fn
        return decorator

    def _listen_ipc(self) -> None:
        IS_WINDOWS = platform.system() == "Windows"
        while True:
            try:
                if IS_WINDOWS:
                    with builtins_open(r"\\.\pipe\spkui", "r+b", buffering=0) as pipe:
                        buf = b""
                        while True:
                            chunk = pipe.read(4096)
                            if not chunk:
                                break
                            buf += chunk
                            while b"\n" in buf:
                                line, buf = buf.split(b"\n", 1)
                                self._dispatch_ipc(line.decode().strip())
                else:
                    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
                        s.connect(_SOCK_UNIX)
                        buf = b""
                        while True:
                            chunk = s.recv(4096)
                            if not chunk:
                                break
                            buf += chunk
                            while b"\n" in buf:
                                line, buf = buf.split(b"\n", 1)
                                self._dispatch_ipc(line.decode().strip())
            except Exception:
                time.sleep(0.5)

    def _dispatch_ipc(self, line: str) -> None:
        if not line:
            return
        try:
            msg = json.loads(line)
        except json.JSONDecodeError:
            return
        if not msg.get("__spkui_emit"):
            return
        event   = msg.get("event", "")
        payload = msg.get("payload")
        for fn in getattr(self, "_handlers", {}).get(event, []):
            try:
                fn(payload)
            except Exception as e:
                print(f"[spkui] error en handler '{event}': {e}")

    def __repr__(self):
        status = "abierta" if self.is_open() else "cerrada"
        return f"<Window id={self._id} {status}>"


# ── open() — abrir un archivo .htv directamente ───────────────────────────────

def open(
    file: str,
    *,
    title:        Optional[str] = None,
    width:        Optional[int] = None,
    height:       Optional[int] = None,
    spkui_exe:     str           = "spkui",
    wait_timeout: float         = 5.0,
) -> Window:
    """
    Abre un archivo .htv en una ventana nativa spkui.

    Ejemplo:
        win = spkui.open("mi_app.htv")
        win.send({"dato": 42})
        win.wait()
    """
    import tempfile as _tempfile

    if spkui_exe is None: spkui_exe = _find_spkui()
    file_path = Path(file)
    if not file_path.exists():
        raise FileNotFoundError(f"Archivo no encontrado: {file}")

    if title or width or height:
        config = {"file": str(file_path.resolve())}
        if title:  config["title"]  = title
        if width:  config["width"]  = width
        if height: config["height"] = height
        tmp = _tempfile.NamedTemporaryFile(
            mode="w", suffix=".json", delete=False, encoding="utf-8"
        )
        json.dump(config, tmp)
        tmp.close()
        cmd = [spkui_exe, "--config", tmp.name]
    else:
        cmd = [spkui_exe, str(file_path)]

    kwargs = dict(stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if platform.system() == "Windows":
        kwargs["creationflags"] = 0x08000000  # CREATE_NO_WINDOW
    process = subprocess.Popen(cmd, **kwargs)

    # Esperar a que el socket IPC esté disponible
    deadline = time.monotonic() + wait_timeout
    while time.monotonic() < deadline:
        result = _ipc_send({"cmd": "list"})
        if result is not None:
            break
        time.sleep(0.05)

    # Obtener el ID de la ventana recién abierta
    win_id = 0
    result = _ipc_send({"cmd": "list"})
    if result and result.get("windows"):
        win_id = max(w["id"] for w in result["windows"])

    return Window(id=win_id, process=process)


def list_windows() -> list:
    result = _ipc_send({"cmd": "list"})
    if result and result.get("ok"):
        return result.get("windows", [])
    return []


def broadcast(payload: Any) -> bool:
    result = _ipc_send({"cmd": "broadcast", "payload": payload})
    return bool(result and result.get("ok"))
