# SSTV con el decodificador en V

La página (`sstv.htv`, igual que la de `sstv_spork` salvo `import "./dsp_v"`) captura el audio del micrófono y lo manda a V
con `spkui_emit`. El decodificador en V (`spkui\v\sstv`) devuelve las filas con `eval`. Todo el DSP corre en V compilado a C.

Archivos:
- `sstv.htv`, `dsp_v.spk`: página y puente (API de dsp.spk, pero dec_init/dec_process/dec_forzar mandan a V).
- `sstv_v.html`: la página ya compilada (generada con `spork web sstv.htv`, sin el bloque de live-reload).
- Programa V: `spkui\v\examples\sstv_app.v`; módulo: `spkui\v\sstv\` (dsp.v, enc.v, puente.v).

Compilar y ejecutar (desde `C:\00\spork\spkui\v`, con spkui.dll en `..\target\release`):

    v -enable-globals -path ".|@vlib|@vmodules" -prod -no-bounds-checking -o sstv_app examples/sstv_app.v
    sstv_app ..\..\spork_studio\workspace\example\sstv\sstv_v\sstv_v.html

Si cambias `sstv.htv` o `dsp_v.spk`, regenera `sstv_v.html` con `spork web sstv.htv` y quita el `<script>` de EventSource del final.
