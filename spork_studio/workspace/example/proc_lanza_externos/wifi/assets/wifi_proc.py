# /// script
# dependencies = ["pywifi", "comtypes"]
# ///
# Escanea las redes Wi-Fi y las imprime, una por línea. No se conecta a nada ni toca las redes guardadas.
# Con uv instalado, proc() lo lanza con `uv run` y baja pywifi/comtypes solo. No existe en Android.
import sys, time
sys.stdout.reconfigure(encoding='utf-8')   # en tubería Windows usaría cp1252; la página habla UTF-8
import pywifi

def say(s):
    print(s, flush=True)

say("Escaneando redes Wi-Fi...")
iface = pywifi.PyWiFi().interfaces()[0]
iface.scan()
time.sleep(3)

vistas = {}
for r in iface.scan_results():
    if r.ssid and (r.ssid not in vistas or r.signal > vistas[r.ssid]):
        vistas[r.ssid] = r.signal          # dBm: más cerca de 0 = más señal

if not vistas:
    say("No se ha encontrado ninguna red.")
for ssid, dbm in sorted(vistas.items(), key=lambda kv: -kv[1]):
    say(f"{ssid}   ({dbm} dBm)")
say(f"{len(vistas)} redes.")
