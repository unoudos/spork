# python_grafico — interfaz HTML (spork.css) con el cálculo en Python

- `grafico.htv`: HTML con `assets/spork.min.css` (si no está, carga `spork.css` del CDN de spork-ui). Sliders → Python → lienzo.
- `assets/curvas.py`: lee una línea JSON con `a`, `b`, `d`, `n` y contesta otra línea JSON con los puntos de la curva de Lissajous. Solo librería estándar.

La página usa `__spkui.invoke('procOpen' | 'procSend')` (el mismo protocolo que `proc()` del DSL) y recibe las respuestas por `postMessage`.
Cada cambio de slider manda una petición; si Python aún está respondiendo, solo se encola la última, así el arrastre va fluido.
Ejecuta: `spork run grafico.htv` o **Ejecutar** en Studio. Necesita Python en el PATH.
