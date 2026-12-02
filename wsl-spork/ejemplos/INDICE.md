# Ejemplos del manual

Cada archivo es un bloque de código del manual, sin cambios (nº = orden de aparición). Probados en Linux con Bun; los de ventana, Rust, Kotlin, Python, red e `input()` **no** se han podido probar.

| nº | archivo | sección | estado de la prueba |
|---|---|---|---|
| 1 | 01_instalacion.txt | Instalación | comandos de shell (no es Spork) |
| 2 | 02_tu_primer_programa.spk | Tu primer programa | no probado (entorno) |
| 3 | 03_tu_primer_programa.txt | Tu primer programa | comandos de shell (no es Spork) |
| 4 | 04_tu_primer_programa.spk | Tu primer programa | ejecuta sin error |
| 5 | 05_variables.spk | Variables | ejecuta sin error |
| 6 | 06_strings_e_interpolacion.spk | Strings e interpolación | ejecuta; salida revisada a mano ✔ |
| 7 | 07_comentarios.spk | Comentarios | ejecuta sin error |
| 8 | 08_print_variantes.spk | Print — variantes | ejecuta; salida revisada a mano ✔ |
| 9 | 09_tuplas.spk | Tuplas | ejecuta sin error |
| 10 | 10_spread_y_kwargs.spk | Spread y kwargs | ejecuta sin error |
| 11 | 11_punto_de_entrada_if_main.spk | Punto de entrada — if __main__ | ✔ coincide con el manual |
| 12 | 12_if_elif_else.spk | If / elif / else | ejecuta sin error |
| 13 | 13_case_when.spk | Case / when | fragmento: necesita variables/archivos de otros ejemplos |
| 14 | 14_bucles.spk | Bucles | no probado (entorno) |
| 15 | 15_manejo_de_errores.spk | Manejo de errores | no probado (entorno) |
| 16 | 16_definicion_basica.spk | Definición básica | ✔ coincide con el manual |
| 17 | 17_parametros_tipados_splat_y_kwargs.spk | Parámetros tipados, splat y kwargs | ejecuta; salida revisada a mano ✔ |
| 18 | 18_funciones_async.spk | Funciones async | no probado (entorno) |
| 19 | 19_lambdas.spk | Lambdas | ✔ coincide con el manual |
| 20 | 20_strings.spk | Strings | ejecuta sin error |
| 21 | 21_arrays.spk | Arrays | ejecuta sin error |
| 22 | 22_hashes.spk | Hashes | fragmento: necesita variables/archivos de otros ejemplos |
| 23 | 23_conversiones.spk | Conversiones | fragmento: necesita variables/archivos de otros ejemplos |
| 24 | 24_destructuring.spk | Destructuring | ejecuta sin error |
| 25 | 25_pipeline.spk | Pipeline | | ✔ coincide con el manual |
| 26 | 26_utilidades.spk | Utilidades | fragmento: necesita variables/archivos de otros ejemplos |
| 27 | 27_colecciones_nuevas_funciones.spk | Colecciones — nuevas funciones | fragmento: necesita variables/archivos de otros ejemplos |
| 28 | 28_composicion_de_funciones.spk | Composición de funciones | ejecuta; salida revisada a mano ✔ |
| 29 | 29_pipelines_asincronos.spk | Pipelines asíncronos | no probado (entorno) |
| 30 | 30_definir_y_usar_un_struct.spk | Definir y usar un struct | ✔ coincide con el manual |
| 31 | 31_migrar_de_clases_a_structs.spk | Migrar de clases a structs | ejecuta sin error |
| 32 | 32_comparar_arrays_con.spk | Comparar arrays con == | contraejemplo ❌ (falla a propósito) |
| 33 | 33_multilinea.spk | Multilínea | ejecuta sin error |
| 34 | 34_multilinea.spk | Multilínea | contraejemplo ❌ (falla a propósito) |
| 35 | 35_reduce_con_dos_parametros.spk | reduce con dos parámetros | contraejemplo ❌ (falla a propósito) |
| 36 | 36_claves_reservadas_en_hashes.spk | Claves reservadas en hashes | contraejemplo ❌ (falla a propósito) |
| 37 | 37_crash_now_depuracion_de_bloqueos_del_com.spk | #crash_now() — depuración de bloqueos del compilador | ejecuta sin error |
| 38 | 38_crash_now_depuracion_de_bloqueos_del_com.spk | #crash_now() — depuración de bloqueos del compilador | no probado (entorno) |
| 39 | 39_bloques_raw.spk | Bloques raw | no probado (entorno) |
| 40 | 40_bloque_python_python_con_uv.spk | Bloque python{} — Python con uv | no probado (entorno) |
| 41 | 41_paquetes.spk | Paquetes | no probado (entorno) |
| 42 | 42_referencia_a_archivo_externo_use.spk | Referencia a archivo externo — use: | no probado (entorno) |
| 43 | 43_bloque_rust_computo_de_alto_rendimiento.spk | Bloque rust{} — cómputo de alto rendimiento | no probado (entorno) |
| 44 | 44_wasm_wasm_bindgen_wasm_pack.spk | wasm{} — wasm-bindgen / wasm-pack | no probado (entorno) |
| 45 | 45_rust_crudo_y_crates.spk | Rust crudo y crates | no probado (entorno) |
| 46 | 46_wasmc_wasm_puro_sin_glue_js.spk | wasmc{} — WASM puro, sin glue JS | no probado (entorno) |
| 47 | 47_usarlo_desde_un_script_bun.spk | Usarlo desde un script Bun | fragmento: necesita variables/archivos de otros ejemplos |
| 48 | 48_memoria_zero_copy_float_array.spk | Memoria zero-copy — float_array | no probado (entorno) |
| 49 | 49_on_wasm_ready_javascript_cuando_el_wasm_.spk | on_wasm_ready{} — JavaScript cuando el wasm{} está listo | no probado (entorno) |
| 50 | 50_wasi_programas_completos.spk | wasi{} — programas completos | no probado (entorno) |
| 51 | 51_crate_dependencias_de_crates_io.spk | @crate — dependencias de crates.io | no probado (entorno) |
| 52 | 52_ejemplo_completo_descarga_paralela_con_t.spk | Ejemplo completo — descarga paralela con tokio | no probado (entorno) |
| 53 | 53_formato_de_strings.spk | Formato de strings | ejecuta sin error |
| 54 | 54_consola.spk | Consola | no probado (entorno) |
| 55 | 55_ficheros_de_texto.spk | Ficheros de texto | no probado (entorno) |
| 56 | 56_json_y_csv.spk | JSON y CSV | no probado (entorno) |
| 57 | 57_rutas.spk | Rutas | fragmento: necesita variables/archivos de otros ejemplos |
| 58 | 58_http.spk | HTTP | no probado (entorno) |
| 59 | 59_criptografia_y_zip.spk | Criptografía y ZIP | fragmento: necesita variables/archivos de otros ejemplos |
| 60 | 60_sistema_y_procesos.spk | Sistema y procesos | fragmento: necesita variables/archivos de otros ejemplos |
| 61 | 61_matematicas.spk | Matemáticas | fragmento: necesita variables/archivos de otros ejemplos |
| 62 | 62_fechas.spk | Fechas | fragmento: necesita variables/archivos de otros ejemplos |
| 63 | 63_imports.spk | Imports | no probado (entorno) |
| 64 | 64_import_web_e_import_gui.spk | import "web" e import "gui" | no probado (entorno) |
| 65 | 65_q5_js_graficos_2d_estilo_p5.spk | Q5.js — gráficos 2D estilo p5 | no probado (entorno) |
| 66 | 66_q5_js_graficos_2d_estilo_p5.spk | Q5.js — gráficos 2D estilo p5 | fragmento: necesita variables/archivos de otros ejemplos |
| 67 | 67_three_js_graficos_3d.spk | Three.js — gráficos 3D | no probado (entorno) |
| 68 | 68_cargar_un_modelo_gltf_glb.spk | Cargar un modelo GLTF/GLB | no probado (entorno) |
| 69 | 69_cargar_un_entorno_hdri.spk | Cargar un entorno HDRI | no probado (entorno) |
| 70 | 70_turtle_graphics.spk | Turtle graphics | no probado (entorno) |
| 71 | 71_ejemplo_espiral_de_colores.spk | Ejemplo — espiral de colores | no probado (entorno) |
| 72 | 72_uso_en_visual_spork_tag_chart.spk | Uso en Visual Spork — tag chart{} | no probado (entorno) |
| 73 | 73_api_imperativa_plt.spk | API imperativa — plt.* | no probado (entorno) |
| 74 | 74_multiples_datasets_en_un_chart.spk | Múltiples datasets en un chart{} | no probado (entorno) |
| 75 | 75_animaciones.spk | Animaciones | no probado (entorno) |
| 76 | 76_estructura_basica.spk | Estructura básica | no probado (entorno) |
| 77 | 77_paginas_y_componentes.spk | Páginas y componentes | no probado (entorno) |
| 78 | 78_graficos.spk | Gráficos | no probado (entorno) |
| 79 | 79_gap_spacer_separacion_visual.spk | gap / spacer — separación visual | no probado (entorno) |
| 80 | 80_con_def_explicito.spk | Con def explícito | no probado (entorno) |
| 81 | 81_codigo_suelto_sin_def.spk | Código suelto (sin def) | no probado (entorno) |
| 82 | 82_codigo_suelto_sin_def.spk | Código suelto (sin def) | no probado (entorno) |
| 83 | 83_server_push_push_automatico_desde_el_ser.spk | server_push{} — push automático desde el servidor | no probado (entorno) |
| 84 | 84_reload_server_re_ejecutar_load_server_de.spk | reload_server() — re-ejecutar load_server{} desde el cliente | no probado (entorno) |
| 85 | 85_handlers_de_evento_sintaxis_completa.spk | Handlers de evento — sintaxis completa | no probado (entorno) |
| 86 | 86_camara_y_microfono_getusermedia.spk | Cámara y micrófono (getUserMedia) | no probado (entorno) |
| 87 | 87_target_kt_kotlin_android.spk | Target kt (Kotlin / Android) | no probado (entorno) |
| 88 | 88_tui_interfaces_de_terminal.spk | TUI — interfaces de terminal | no probado (entorno) |
| 89 | 89_tui_interfaces_de_terminal.txt | TUI — interfaces de terminal | comandos de shell (no es Spork) |
| 90 | 90_estructura_de_proyecto.txt | Estructura de proyecto | comandos de shell (no es Spork) |
| 91 | 91_spork_json.txt | spork.json | comandos de shell (no es Spork) |
| 92 | 92_tests_con_expect.spk | Tests con # EXPECT: | ejecuta sin error |
| 93 | 93_tests_con_expect.spk | Tests con # EXPECT: | ejecuta sin error |
| 94 | 94_script_de_consola_analisis_de_ventas.spk | Script de consola — análisis de ventas | no probado (entorno) |
| 95 | 95_app_web_con_grafico_dinamico.spk | App web con gráfico dinámico | no probado (entorno) |
| 96 | 96_struct_con_persistencia.spk | Struct con persistencia | no probado (entorno) |
| 97 | 97_peticion_http_con_pipeline.spk | Petición HTTP con pipeline | no probado (entorno) |
| 98 | 98_app_gui_nativa_youtube_a_mp3.spk | App GUI nativa — YouTube a MP3 | no probado (entorno) |
| 99 | 99_script_con_python.spk | Script con Python | no probado (entorno) |
