# /// script
# dependencies = ["pytubefix"]
# ///
# Servidor para proc(): lee UNA línea  "url"  o  "url|carpeta"  y va contestando una línea por mensaje:
#   estado:<texto>   progreso
#   ok:<ruta.mp3>    terminado
#   error:<texto>    fallo
# Necesita ffmpeg instalado en el PATH (convierte el audio a MP3).
import sys, os, subprocess
sys.stdout.reconfigure(encoding='utf-8')
sys.stdin.reconfigure(encoding='utf-8')

def say(s):
    print(s, flush=True)

linea = sys.stdin.readline().strip()
url, _, carpeta = linea.rpartition("|") if "|" in linea else (linea, "", "")
carpeta = carpeta.strip() or os.path.join(os.path.expanduser("~"), "Downloads")

try:
    from pytubefix import YouTube
    say("estado:Descargando audio...")
    descargado = YouTube(url).streams.get_audio_only().download(output_path=carpeta)
    say("estado:Convirtiendo a MP3...")
    mp3 = os.path.splitext(descargado)[0].rstrip(". ") + ".mp3"   # sin punto/espacio final: evita "titulo..mp3"
    try:
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", descargado, "-vn", "-codec:a", "libmp3lame", "-q:a", "2", mp3],
                       check=True, capture_output=True, text=True)
    except FileNotFoundError:
        raise RuntimeError("ffmpeg no está instalado o no está en el PATH")
    except subprocess.CalledProcessError as e:
        raise RuntimeError("ffmpeg falló: " + (e.stderr or "").strip()[:200])
    os.remove(descargado)
    say("ok:" + mp3)
except Exception as e:
    say("error:" + str(e))
