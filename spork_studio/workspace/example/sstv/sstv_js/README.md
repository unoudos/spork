# SSTV Micro — versión JS

Un solo archivo, `sstv.spk`. Todo el DSP (demodulador FM, decodificador de modos, espectro) está en JavaScript (`ts { }`).

    spork run sstv.spk          # ventana de escritorio (spkui)
    # Android: abrir en Spork Studio → Kotlin (#@kt) → APK

Sin wasm, sin workers, sin pasos manuales.
