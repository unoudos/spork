# Plantilla de servidor para proc(): una línea de entrada (JSON o texto) → UNA línea de salida.
# Edita solo responde(). Solo hace falta la librería estándar; con `# /// script` puedes declarar dependencias para uv.
import sys, json
sys.stdout.reconfigure(encoding='utf-8')
sys.stdin.reconfigure(encoding='utf-8')

def responde(msg):
    # msg es lo que mandó la página con py.send(...): un dict si era JSON, si no un str.
    # Devuelve lo que quieras (dict/list/str/número); la página lo recibe en onMessage.
    texto = msg.get("texto", "") if isinstance(msg, dict) else str(msg)
    return {"mayusculas": texto.upper(), "letras": len(texto), "palabras": len(texto.split()), "invertido": texto[::-1]}

for linea in sys.stdin:
    linea = linea.strip()
    if not linea:
        continue
    try:
        try: entrada = json.loads(linea)
        except ValueError: entrada = linea
        print(json.dumps(responde(entrada), ensure_ascii=False), flush=True)
    except Exception as e:
        print(json.dumps({"error": str(e)}), flush=True)
