// spkui_run_wasm_patch.rs
//
// Patch para añadir "spkui run-wasm <archivo.wasm> [args...]" a spkui.
//
// ── 1. Cargo.toml — añadir en [dependencies] ─────────────────────────────────
//
// wasmtime = "21"
// anyhow   = "1"
//
//
// ── 2. src/binaryen/mod.rs — crear este archivo nuevo ────────────────────────
//
// pub mod prelude;   // prelude_binaryen.rs
// pub mod runner;    // binaryen_runner.rs
//
//
// ── 3. src/main.rs — añadir el módulo y el dispatch ──────────────────────────
//
// Al principio del archivo, junto al resto de mods:
//
//   mod binaryen;
//
// En la función main(), dentro del match de args/subcomandos.
// Busca el bloque donde se despachan los subcomandos de spkui
// (probablemente algo como match args[0].as_str() { ... })
// y añade ANTES del arm catch-all (_) o del arm de ayuda:

/*
    // ── run-wasm: ejecutar un .wasm generado por emitter_binaryen ────────────
    // Comando: spkui run-wasm <archivo.wasm> [args para el programa...]
    // Ejemplo: spkui run-wasm app.wasm arg1 arg2
    //
    // Este es el runner nativo que reemplaza a "bun prelude_binaryen.ts".
    // Lo invoca spork_binaryen.ts cuando detecta que spkui está disponible.
    ["run-wasm", rest @ ..] => {
        let wasm_path = match rest.first() {
            Some(p) => p.as_str(),
            None => {
                eprintln!("\x1b[31m✘\x1b[0m Uso: spkui run-wasm <archivo.wasm> [args...]");
                std::process::exit(1);
            }
        };
        let prog_args: Vec<String> = rest[1..].to_vec();
        if let Err(e) = binaryen::runner::run(wasm_path, prog_args) {
            eprintln!("\x1b[31m✘\x1b[0m {}", e);
            std::process::exit(1);
        }
    }
*/

// ── Forma alternativa si spkui usa clap o una estructura diferente ─────────────
//
// Si spkui tiene clap, añadir el subcomando así:
//
//   .subcommand(
//       Command::new("run-wasm")
//           .about("Ejecutar un .wasm generado por Spork Binaryen")
//           .arg(Arg::new("wasm").required(true).help("Ruta al .wasm"))
//           .arg(Arg::new("args").num_args(0..).last(true))
//   )
//
// Y en el dispatch:
//
//   ("run-wasm", Some(sub)) => {
//       let path = sub.get_one::<String>("wasm").unwrap();
//       let args: Vec<String> = sub
//           .get_many::<String>("args")
//           .unwrap_or_default()
//           .cloned()
//           .collect();
//       binaryen::runner::run(path, args)?;
//   }

// ── Verificar que funciona ────────────────────────────────────────────────────
//
//   cargo build --release
//   ./target/release/spkui run-wasm app.wasm
//   # debe ejecutar el programa Spork y salir con código 0
//
//   # Desde spork:
//   spork run binaryen app.spk
//   # Ahora usa spkui en vez de Bun para ejecutar
