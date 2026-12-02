# Servidor para proc(): lee una línea JSON {"a":3,"b":2,"d":0.5,"n":800} y contesta otra línea JSON con la curva de Lissajous:
#   {"pts":[[x,y],...], "largo":<longitud>, "cruces":<n de puntos casi repetidos>, "ms":<tiempo en Python>}
# x = sin(a·t + d), y = sin(b·t), t en [0, 2π]. Solo librería estándar.
import sys, json, math, time
sys.stdout.reconfigure(encoding='utf-8')
sys.stdin.reconfigure(encoding='utf-8')

for linea in sys.stdin:
    linea = linea.strip()
    if not linea:
        continue
    try:
        t0 = time.perf_counter()
        p = json.loads(linea)
        a, b, d = float(p.get("a", 3)), float(p.get("b", 2)), float(p.get("d", 0.5))
        n = max(10, min(int(p.get("n", 800)), 20000))
        pts = []
        for i in range(n + 1):
            t = 2 * math.pi * i / n
            pts.append([round(math.sin(a * t + d), 4), round(math.sin(b * t), 4)])
        largo = sum(math.dist(pts[i], pts[i + 1]) for i in range(n))
        vistos, cruces = set(), 0
        for x, y in pts:
            k = (round(x * 20), round(y * 20))
            if k in vistos: cruces += 1
            vistos.add(k)
        print(json.dumps({"pts": pts, "largo": round(largo, 3), "cruces": cruces, "ms": round((time.perf_counter() - t0) * 1000, 2)}), flush=True)
    except Exception as e:
        print(json.dumps({"error": str(e)}), flush=True)
