"""
test_emit.py — prueba del canal genérico JS ↔ Python

Corre junto a test_emit.htv:
    spkui test_emit.htv   (en una terminal)
    python test_emit.py  (en otra terminal)

O con el wrapper spkui.py:
    python test_emit.py  (lanza spkui automáticamente)
"""

import sys
import os
sys.path.insert(0, os.path.dirname(__file__))

import spkui
import json

# ── Abrir la ventana ──────────────────────────────────────────────────────────
win = spkui.open("test_emit.htv")
print(f"[Python] Ventana abierta — ID: {win.id}")

# ── Escuchar eventos desde el JS ──────────────────────────────────────────────

def on_boton_a(payload):
    print(f"[Python] boton_a recibido: {payload}")
    # Responder a la ventana
    win.send({"desde": "python", "respuesta": f"recibí boton_a!", "payload": payload})

def on_boton_b(payload):
    print(f"[Python] boton_b recibido: {payload}")
    win.send({"desde": "python", "respuesta": f"recibí boton_b con ts={payload.get('ts')}"})

def on_texto(payload):
    valor = payload.get("valor", "")
    print(f"[Python] texto recibido: '{valor}'")
    # Eco con transformación
    win.send({"desde": "python", "respuesta": f"Echo: {valor.upper()}"})

# Registrar handlers
# Nota: estos usan el socket IPC directo — no el servidor HTTP
import socket
import threading
import time

def escuchar_ipc():
    """Escucha el socket IPC y despacha eventos __spkui_emit."""
    handlers = {
        "boton_a": on_boton_a,
        "boton_b": on_boton_b,
        "texto":   on_texto,
    }

    while True:
        try:
            with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
                s.connect("/tmp/spkui.sock")
                print("[Python] Conectado al socket IPC")
                buf = b""
                while True:
                    chunk = s.recv(4096)
                    if not chunk:
                        break
                    buf += chunk
                    while b"\n" in buf:
                        line, buf = buf.split(b"\n", 1)
                        line = line.decode().strip()
                        if not line:
                            continue
                        try:
                            msg = json.loads(line)
                            if msg.get("__spkui_emit"):
                                event   = msg.get("event", "")
                                payload = msg.get("payload", {})
                                if event in handlers:
                                    handlers[event](payload)
                        except json.JSONDecodeError:
                            pass
        except Exception as e:
            print(f"[Python] Socket desconectado: {e} — reintentando...")
            time.sleep(0.5)

# Arrancar listener en hilo separado
t = threading.Thread(target=escuchar_ipc, daemon=True)
t.start()

# Esperar a que la ventana se cierre
print("[Python] Esperando eventos... (cerrá la ventana para salir)")
win.wait()
print("[Python] Ventana cerrada.")
