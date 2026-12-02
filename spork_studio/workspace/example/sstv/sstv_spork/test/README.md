# Test: DSP en Spork vs. referencia TypeScript

Compara fila a fila (píxeles idénticos) el decodificador de `dsp.spk` con el de `../../sstv_js/sstv.spk`.

    node make-ref.mjs                  # extrae el DSP de sstv_js → ref.ts
    EXPOSE=MODOS,dec_init,dec_forzar,dec_process,fft_mag,imagen_sintetica,sstv_codifica node c.mjs ../dsp.spk dsp.js
                                       # compila dsp.spk con el core de Spork (SPORK_DIR=… si no está en ../../../../../../spork);
                                       # EXPOSE = lo que el test necesita ver desde fuera (el compilador solo expone en window lo que el HTML crudo menciona)
    node --experimental-strip-types test.mjs

Casos: tabla de modos, FFT, codificador, y decodificación de Robot 36 / Martin M2 / Scottie S2 / PD 50 limpios y con ruido,
sin VIS (cadencia de sync y modo elegido), a 48 y 44,1 kHz y con señal floja.
