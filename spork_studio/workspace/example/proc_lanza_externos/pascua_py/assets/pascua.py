# Servidor para proc(): lee un año por línea y contesta UNA línea:  "<día> de <mes>"  o  "error:<texto>".
# Un año por línea; si la línea empieza por "una:" contesta y termina (lo usa la página gráfica, un proceso por consulta).
# Domingo de Pascua (calendario gregoriano, 1583-2299). Solo usa la librería estándar.
import sys
sys.stdout.reconfigure(encoding='utf-8')
sys.stdin.reconfigure(encoding='utf-8')

def pascua(y):
    # Algoritmo anónimo gregoriano (Meeus/Jones/Butcher): exacto para todo el calendario gregoriano
    a, b, c = y % 19, y // 100, y % 100
    d, e = b // 4, b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = c // 4, c % 4
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    mes = (h + l - 7 * m + 114) // 31
    dia = (h + l - 7 * m + 114) % 31 + 1
    return dia, "Marzo" if mes == 3 else "Abril"

for linea in sys.stdin:
    t = linea.strip()
    una = t.startswith("una:")
    if una:
        t = t[4:].strip()
    if not t:
        continue
    try:
        y = int(t)
        if not 1583 <= y <= 2299:
            print("error:el año debe estar entre 1583 y 2299", flush=True)
            if una: break
            continue
        dia, mes = pascua(y)
        print(f"{dia} de {mes}", flush=True)
    except ValueError:
        print("error:escribe un año, por ejemplo 2026", flush=True)
    if una:
        break
