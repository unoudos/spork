// spork.exe — CLI de Spork
//
// Filosofía:
//   • sporkc.js embebido en el binario via include_str! — spork.exe es autosuficiente
//   • Lo ejecuta con Bun (bun en PATH) — sin rquickjs, sin shim
//   • pack genera el .wsk (ZIP) en Rust puro; el compilador solo aporta html/assets/backend
//   • run-wasm llama a wasmtime/wasmer/wasm3 directamente
//
// Distribución:
//   spork.exe  (sporkc.js dentro)  +  bun en PATH del usuario
//   Opcional: sporkc.js suelto junto a spork.exe sobrescribe el embebido
//
// Uso:
//   spork --print-html app.htv        → HTML compilado en stdout (para spkui)
//   spork run   app.spk               → compila + ejecuta (Bun)
//   spork run   app.wasm              → wasmtime/wasmer/wasm3 directo
//   spork build app.spk [--target X]  → compila al target
//   spork pack  app.spk               → genera app.wsk (ZIP en Rust)
//   spork watch app.spk               → hot reload (Bun)
//   spork ispk                        → REPL (Bun)

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
#[cfg(windows)]
use std::os::windows::process::CommandExt;

mod ext;
mod host;
mod htv;
mod htx_pty;
mod opener;
mod webcompile;
mod daemon;   // spork run --daemon / stop / logs / ps: servicios en segundo plano sin ventana

// sporkc.js embebido en el binario
static SPORKC_EMBEDDED: &str = include_str!("sporkc.js");

// ── Helpers de búsqueda ───────────────────────────────────────────────────────

pub fn spork_exe_dir() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|p| p.to_path_buf()))
        .unwrap_or_else(|| PathBuf::from("."))
}

fn find_bun() -> Result<PathBuf, String> {
    let names: &[&str] = if cfg!(windows) { &["bun.exe", "bun"] } else { &["bun"] };
    let path_var = std::env::var("PATH").unwrap_or_default();
    for name in names {
        for dir in path_var.split(if cfg!(windows) { ';' } else { ':' }) {
            let p = Path::new(dir).join(name);
            if p.exists() { return Ok(p); }
        }
    }
    Err("bun no encontrado en PATH. Instálalo desde https://bun.sh".into())
}

/// Devuelve la ruta a sporkc.js:
///   1. SPORKC= variable de entorno
///   2. sporkc.js junto al ejecutable (sobrescribe el embebido)
///   3. Extrae el embebido a un temporal y devuelve esa ruta
fn get_sporkc() -> PathBuf {
    // 1. Variable de entorno
    if let Ok(p) = std::env::var("SPORKC") {
        let p = PathBuf::from(p);
        if p.exists() { return p; }
    }
    // 2. Junto al ejecutable (permite actualizarlo sin recompilar spork.exe)
    let local = spork_exe_dir().join("sporkc.js");
    if local.exists() { return local; }
    // 3. Extraer el embebido a un temporal
    let tmp = std::env::temp_dir().join(
        format!("sporkc_{}.js", std::process::id())
    );
    std::fs::write(&tmp, SPORKC_EMBEDDED).unwrap_or_else(|e| {
        err(&format!("Error extrayendo sporkc.js: {e}")); std::process::exit(1);
    });
    tmp
}

// ── Sin ventana de consola ───────────────────────────────────────────────────
//
// `spork.exe` es una app de consola: con doble clic / «Abrir con» Windows le crea una ventana negra.
// `sporkw.exe` (mismo código, subsistema «windows») no tiene consola: los procesos de consola que lanza
// (bun) crearían una propia → se les pone CREATE_NO_WINDOW. Con consola (terminal) no se toca nada.
#[cfg(windows)]
fn sin_consola() -> bool {
    extern "system" { fn GetConsoleWindow() -> *mut std::ffi::c_void; }
    unsafe { GetConsoleWindow().is_null() }
}
#[cfg(not(windows))]
#[allow(dead_code)]
fn sin_consola() -> bool { false }

fn sin_ventana(cmd: &mut std::process::Command) -> &mut std::process::Command {
    #[cfg(windows)]
    if sin_consola() { cmd.creation_flags(0x0800_0000); }   // CREATE_NO_WINDOW
    cmd
}

fn err(msg: &str) { eprintln!("\x1b[31m✘\x1b[0m {msg}"); }
fn ok (msg: &str) { eprintln!("\x1b[32m✔\x1b[0m {msg}"); }
fn inf(msg: &str) { eprintln!("\x1b[36m·\x1b[0m {msg}"); }

// ── Delegar en bun sporkc.js ──────────────────────────────────────────────────
//
// Para cualquier comando que no sea pack ni run-wasm:
// simplemente lanza `bun sporkc.js <args...>` y hereda stdio.

fn delegate_to_bun(sporkc_args: &[String]) -> ! {
    let bun = find_bun().unwrap_or_else(|e| { err(&e); std::process::exit(1); });
    let sporkc = get_sporkc();

    let exe_dir = spork_exe_dir();

    let mut cmd = std::process::Command::new(&bun);
    cmd.arg(&sporkc)
        .args(sporkc_args)
        .env("SPKUI_DIR", &exe_dir)
        .env("SPORK_DIR", &exe_dir);
    let status = sin_ventana(&mut cmd)
        .status()
        .unwrap_or_else(|e| {
            err(&format!("Error ejecutando bun sporkc.js: {e}"));
            std::process::exit(1);
        });

    std::process::exit(status.code().unwrap_or(1));
}

// ── run de scripts .js/.ts: Bun directo (no son Spork, no hace falta sporkc.js) ──────────

fn es_script_js(file: &str) -> bool {
    let ext = Path::new(file).extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    matches!(ext.as_str(), "js" | "mjs" | "cjs" | "ts" | "mts" | "cts")
}

fn run_script(file: &str, extra_args: &[String]) -> ! {
    let bun = find_bun().unwrap_or_else(|e| { err(&e); std::process::exit(1); });
    if !Path::new(file).is_file() { err(&format!("No encontrado: {file}")); std::process::exit(1); }
    let mut cmd = std::process::Command::new(&bun);
    cmd.arg("run").arg(file).args(extra_args.iter().filter(|a| a.as_str() != "--"));
    let status = sin_ventana(&mut cmd).status().unwrap_or_else(|e| {
        err(&format!("Error ejecutando bun: {e}")); std::process::exit(1);
    });
    std::process::exit(status.code().unwrap_or(1));
}

// ── run-wasm: wasmtime / wasmer / wasm3 ──────────────────────────────────────

fn run_wasm(wasm_path: &str, extra_args: &[String]) -> ! {
    for rt in &["wasmtime", "wasmer", "wasm3"] {
        let ok = std::process::Command::new(rt)
            .arg("--version")
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status().is_ok();
        if ok {
            // WASI no ve ningún archivo salvo los directorios preabiertos: sin --dir=. el programa
            // falla al abrir cualquier ruta ("No such file or directory (os error 44)")
            let mut cmd = std::process::Command::new(rt);
            match *rt {
                "wasmtime" => { cmd.arg("--dir=.").arg(wasm_path).args(extra_args); }
                "wasmer"   => { cmd.arg("run").arg("--dir=.").arg(wasm_path).arg("--").args(extra_args); }
                _          => { cmd.arg(wasm_path).args(extra_args); }
            }
            let status = cmd
                .status()
                .unwrap_or_else(|e| {
                    err(&format!("Error ejecutando {rt}: {e}"));
                    std::process::exit(1);
                });
            std::process::exit(status.code().unwrap_or(1));
        }
    }
    err("wasmtime/wasmer/wasm3 no encontrados en PATH");
    err("Instalar: https://wasmtime.dev");
    std::process::exit(1);
}

// ── pack: genera .wsk (ZIP en Rust puro) ──────────────────────────────────────
//
// Estructura del .wsk (ZIP):
//   app.htv / app.htx   → entry point (el frontmatter / cabecera hace de manifest)
//   assets/             → runtime (spork.min.js/css), icono, imágenes, audio, datos
//   pkg/                → salida de wasm-pack, si la app usa wasm{}
//   backend.ts          → si la app tiene bun{} / load_server{}
//
// Para un .spk visual, el compilador (bun sporkc.js --print-bundle) entrega html + assets + backend como JSON;
// el ZIP lo escribe este binario. .htv y .htx se empaquetan tal cual, junto a assets/ y pkg/.

fn b64_decode(s: &str) -> Vec<u8> {
    let mut out = Vec::new();
    let (mut buf, mut bits) = (0u32, 0u32);
    for c in s.bytes() {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => continue,
        };
        buf = (buf << 6) | v as u32;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
            buf &= (1u32 << bits) - 1;
        }
    }
    out
}

fn cmd_pack(args: &[String]) {
    // -o=x / --out=x / -o x / --out x ;  --exe → ejecutable autónomo (stub + spkui.dll + .wsk)
    let mut out_val: Option<String> = None;
    let mut want_exe = false;
    let mut positional: Vec<String> = Vec::new();
    {
        let mut i = 0;
        while i < args.len() {
            let a = &args[i];
            if let Some(v) = a.strip_prefix("-o=").or_else(|| a.strip_prefix("--out=")) { out_val = Some(v.to_string()); }
            else if (a == "-o" || a == "--out") && i + 1 < args.len() { out_val = Some(args[i + 1].clone()); i += 1; }
            else if a == "--exe" { want_exe = true; }
            else if !a.starts_with('-') { positional.push(a.clone()); }
            i += 1;
        }
    }
    let out_flag: Option<&str> = out_val.as_deref();
    if out_flag.map_or(false, |o| o.to_ascii_lowercase().ends_with(".exe")) { want_exe = true; }
    let spk_arg = positional.first().cloned().unwrap_or_else(|| {
        err("Uso: spork pack <archivo.spk|.htv|.htx|.py|.php|.ts|.js|.wsk> [-o=salida.wsk|salida.exe] [--exe]");
        std::process::exit(1);
    });

    let spk_abs = {
        let p = Path::new(&spk_arg);
        std::fs::canonicalize(p)
            .unwrap_or_else(|_| std::env::current_dir().unwrap_or_default().join(p))
    };
    if !spk_abs.exists() {
        err(&format!("No encontrado: {}", spk_abs.display()));
        std::process::exit(1);
    }

    let spk_dir = spk_abs.parent().unwrap_or(Path::new(".")).to_path_buf();
    let base    = spk_abs.file_stem().unwrap_or_default().to_string_lossy().into_owned();
    let ext     = spk_abs.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    let out_wsk = match out_flag {
        Some(o) if !want_exe => PathBuf::from(o),
        _ => spk_dir.join(format!("{base}.wsk")),
    };
    let out_exe = match out_flag {
        Some(o) if want_exe && o.to_ascii_lowercase().ends_with(".exe") => PathBuf::from(o),
        _ => spk_dir.join(format!("{base}{}", if cfg!(windows) { ".exe" } else { "" })),
    };
    // spork pack app.wsk -o app.exe : el .wsk ya existe, solo se empaqueta
    if ext == "wsk" {
        if !want_exe { err("Un .wsk ya está empaquetado. Para un ejecutable: spork pack app.wsk -o app.exe"); std::process::exit(1); }
        let zip = std::fs::read(&spk_abs).unwrap_or_else(|e| { err(&format!("Error leyendo {}: {e}", spk_abs.display())); std::process::exit(1); });
        write_exe(&zip, &out_exe);
        return;
    }

    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    const SKIP_DIRS: &[&str] = &["node_modules", "dist", ".git", "wasm_out", "rust_out"];

    let read = |p: &Path| -> Vec<u8> {
        std::fs::read(p).unwrap_or_else(|e| {
            err(&format!("Error leyendo {}: {e}", p.display())); std::process::exit(1);
        })
    };

    // spork pack app.py|app.php|app.ts|app.js [--exe]: app en otro lenguaje con ventana spkui (ver «apps de Python/PHP/JS» más abajo)
    if matches!(ext.as_str(), "py" | "php" | "ts" | "js" | "mjs" | "jl") {
        let lang = match ext.as_str() { "py" => "py", "php" => "php", "jl" => "jl", _ => "js" };
        // py: app.py en la raíz con el paquete spkui/. php y js: app/app.<ext> con src/ al lado, para que `require __DIR__.'/../src/Spkui.php'` / `import "../src/index.ts"` (como en los ejemplos) funcionen tal cual
        let (entry, sib) = if lang == "py" { (format!("app.{ext}"), String::new()) } else { (format!("app/app.{ext}"), "app/".to_string()) };
        files.insert(entry.clone(), read(&spk_abs));
        match lang {
            "py" => { files.insert("spkui/__init__.py".to_string(), SPKUI_PY.as_bytes().to_vec()); files.insert("spkui/ui.py".to_string(), SPKUI_PY_UI.as_bytes().to_vec()); }
            "php" => { files.insert("src/Spkui.php".to_string(), SPKUI_PHP.as_bytes().to_vec()); files.insert("src/Ui.php".to_string(), SPKUI_PHP_UI.as_bytes().to_vec()); files.insert("app/vendor/autoload.php".to_string(), PHP_AUTOLOAD.as_bytes().to_vec()); }
            "jl" => { files.insert("src/Spkui.jl".to_string(), SPKUI_JL.as_bytes().to_vec()); files.insert("src/Ui.jl".to_string(), SPKUI_JL_UI.as_bytes().to_vec()); }
            _ => { for (n, c) in SPKUI_TS { files.insert(format!("src/{n}"), c.as_bytes().to_vec()); files.insert(format!("node_modules/spkui/src/{n}"), c.as_bytes().to_vec()); } files.insert("node_modules/spkui/package.json".to_string(), SPKUI_NPM_PKG.as_bytes().to_vec()); }
        }
        files.insert("run.json".to_string(), format!(r#"{{"lang":"{lang}","entry":"{entry}"}}"#).into_bytes());
        let sib_exts: &[&str] = match lang { "py" => &["py"], "php" => &["php"], "jl" => &["jl"], _ => &["ts", "js", "mjs"] };
        if let Ok(rd) = std::fs::read_dir(&spk_dir) {
            for e in rd.flatten() {
                let n = e.file_name().to_string_lossy().into_owned();
                let es_mod = e.path().extension().and_then(|x| x.to_str()).map_or(false, |x| sib_exts.contains(&x));
                if es_mod && n != format!("{base}.{ext}") && !n.starts_with('.') && e.path().is_file() { files.insert(format!("{sib}{n}"), read(&e.path())); }
            }
        }
        for ic in [format!("{base}.ico"), "icon.ico".to_string(), "favicon.ico".to_string()] {
            let ip = spk_dir.join(&ic);
            if ip.is_file() { files.insert("app.ico".to_string(), read(&ip)); break; }
        }
        let d = spk_dir.join("assets");
        if d.is_dir() { collect_dir(&d, &format!("{sib}assets"), &mut files, SKIP_DIRS); }
        finish_pack(files, want_exe, &out_exe, &out_wsk);
        return;
    }

    // ── Entry point ────────────────────────────────────────────────
    let is_gui_spk = ext == "spk" && {
        let source = std::fs::read_to_string(&spk_abs).unwrap_or_default();
        source.lines().any(|l| { let l = l.trim_start(); l.starts_with("import \"gui\"") || l.starts_with("import \"web\"") })
    };

    // Para un .exe autónomo el .wsk debe llevar la página YA compilada (app.htv = HTML + assets): así no hace falta spork ni Bun al ejecutarlo.
    // Vale también para .htx/.htv (la consola es parte de la página). Los #@wasi mantienen el camino de siempre.
    // (sin Bun en este PC se empaqueta el fuente tal cual: la DLL lo compila al abrirlo, dentro del WebView)
    let precompilar = want_exe && matches!(ext.as_str(), "htv" | "htx" | "spk") && find_bun().is_ok() && {
        let src = std::fs::read_to_string(&spk_abs).unwrap_or_default();
        !src.lines().any(|l| { let t = l.trim_start().trim_start_matches('#').trim_start(); t.starts_with("@wasi") })
    };

    if is_gui_spk || precompilar {
        inf("Compilando a HTML…");
        let bun     = find_bun().unwrap_or_else(|e| { err(&e); std::process::exit(1); });
        let sporkc  = get_sporkc();
        let exe_dir = spork_exe_dir();

        let out = std::process::Command::new(&bun)
            .arg(&sporkc)
            .arg("--print-bundle")
            .arg(&spk_abs)
            .env("SPKUI_DIR", &exe_dir)
            .current_dir(&spk_dir)
            .output()
            .unwrap_or_else(|e| {
                err(&format!("Error ejecutando bun sporkc.js: {e}")); std::process::exit(1);
            });
        if !out.status.success() {
            err("Error compilando:");
            eprintln!("{}", String::from_utf8_lossy(&out.stderr));
            std::process::exit(1);
        }
        let v: serde_json::Value = serde_json::from_slice(&out.stdout).unwrap_or_else(|e| {
            err(&format!("sporkc.js --print-bundle no devolvió un JSON válido ({e}). ¿Regeneraste sporkc.js con el spork.ts nuevo?"));
            std::process::exit(1);
        });

        let html = v["html"].as_str().unwrap_or("");
        if html.is_empty() {
            err(&format!("--print-bundle no produjo HTML para {}", spk_abs.display()));
            std::process::exit(1);
        }
        files.insert("app.htv".to_string(), html.as_bytes().to_vec());

        if let Some(assets) = v["assets"].as_object() {
            for (name, text) in assets {
                files.insert(name.clone(), text.as_str().unwrap_or("").as_bytes().to_vec());
            }
        }
        if let Some(b) = v["backend"].as_str() {
            files.insert("backend.ts".to_string(), b.as_bytes().to_vec());
        }
        if let (Some(name), Some(b64)) = (v["icon"]["name"].as_str(), v["icon"]["b64"].as_str()) {
            files.insert(name.to_string(), b64_decode(b64));
        }
        if let Some(list) = v["files"].as_array() {
            for rel in list.iter().filter_map(|x| x.as_str()) {
                let rel_path = Path::new(rel);
                // nunca salir de la carpeta del proyecto
                if rel_path.is_absolute() || rel.split(|c| c == '/' || c == '\\').any(|c| c == "..") { continue; }
                let f = spk_dir.join(rel_path);
                if f.is_file() { files.entry(rel.replace('\\', "/")).or_insert_with(|| read(&f)); }
            }
        }
    } else {
        let mut entry_name = match ext.as_str() {
            "htv" => "app.htv",
            _     => "app.htx",     // .htx, o .spk de consola
        };
        let mut entry_src = spk_abs.clone();

        // #@wasi / #@wasi-web: el .wasm compilado va dentro del .wsk; con #@wasi-web la entrada es la página generada
        let head_src = if ext == "spk" { std::fs::read_to_string(&spk_abs).unwrap_or_default() } else { String::new() };
        let has_tag = |tag: &str| head_src.lines().any(|l| {
            let t = l.trim_start().trim_start_matches('#').trim_start();
            t.starts_with(tag) && t[tag.len()..].chars().next().map_or(true, |c| !(c.is_alphanumeric() || c == '-'))
        });
        if has_tag("@wasi") || has_tag("@wasi-web") {
            if has_tag("@wasi-web") {
                for (e, n) in [("htx", "app.htx"), ("htv", "app.htv")] {
                    let page = spk_dir.join(format!("{base}.{e}"));
                    if page.is_file() { entry_src = page; entry_name = n; break; }
                }
            }
            let w_assets = spk_dir.join("assets").join(format!("{base}.wasm"));
            let w = spk_dir.join(format!("{base}.wasm"));
            if w_assets.is_file() { files.insert(format!("assets/{base}.wasm"), read(&w_assets)); }
            else if w.is_file() { files.insert(format!("assets/{base}.wasm"), read(&w)); }
            else { err(&format!("falta {base}.wasm: compílalo antes con `spork build {base}.spk`")); std::process::exit(1); }
        }
        files.insert(entry_name.to_string(), read(&entry_src));

        // Icono junto al fuente
        let icon_candidates = [
            spk_dir.join(format!("{base}.ico")),
            spk_dir.join(format!("{base}.png")),
            spk_dir.join("icon.ico"),
            spk_dir.join("icon.png"),
            spk_dir.join("favicon.ico"),
            spk_dir.join("favicon.png"),
        ];
        if let Some(icon_path) = icon_candidates.iter().find(|p| p.exists()) {
            let icon_ext = icon_path.extension().and_then(|e| e.to_str()).unwrap_or("ico");
            files.insert(format!("app.{icon_ext}"), read(icon_path));
        }
        // Solo assets/ y pkg/ (no toda la carpeta del proyecto)
        for sub in ["assets", "pkg"] {
            let d = spk_dir.join(sub);
            if d.is_dir() { collect_dir(&d, sub, &mut files, SKIP_DIRS); }
        }
    }

    // ── Construir ZIP ───────────────────────────────────────────────
    for (name, data) in &files { inf(&format!("  {name}  {} B", data.len())); }
    let entries: Vec<(String, Vec<u8>)> = files.into_iter().collect();
    let n   = entries.len();
    let zip = build_zip_buffer(entries);
    let kb  = zip.len() as f64 / 1024.0;

    if want_exe {
        write_exe(&zip, &out_exe);
        return;
    }
    std::fs::write(&out_wsk, &zip).unwrap_or_else(|e| {
        err(&format!("Error escribiendo {}: {e}", out_wsk.display()));
        std::process::exit(1);
    });

    ok(&format!("WSK creado: {} ({:.1} KB, {} archivos)", out_wsk.display(), kb, n));
}

// ── .exe autónomo: stub (sporkw.exe/spork.exe) + spkui.dll + .wsk + pie ──────────
// Layout:  [stub][spkui.dll][app.wsk][u64 dll_len][u64 wsk_len]["SPKPACK1"]
const PACK_MAGIC: &[u8; 8] = b"SPKPACK1";

fn lib_file_name() -> &'static str {
    if cfg!(windows) { "spkui.dll" } else if cfg!(target_os = "macos") { "libspkui.dylib" } else { "libspkui.so" }
}

// ── apps de Python: spork pack app.py [--exe] ──────────────────────────────────
// El .wsk lleva app.py + el paquete `spkui` (Python puro, usa ctypes) + run.json {"python":"app.py"}. Al abrirlo (o su .exe) se extrae a %TEMP%
// y se lanza con `uv run` (uv baja Python y las dependencias PEP 723 si hacen falta) o, si no hay uv, con `py -3` / `python`. SPKUI_DLL apunta a la DLL.
const SPKUI_PY: &str = include_str!("spkui_py.py");
const SPKUI_PY_UI: &str = include_str!("spkui_py_ui.py");
const SPKUI_PHP: &str = include_str!("bindings/Spkui.php");
const SPKUI_JL: &str = include_str!("bindings/Spkui.jl");
const SPKUI_JL_UI: &str = include_str!("bindings/Ui.jl");
const SPKUI_PHP_UI: &str = include_str!("bindings/Ui.php");
// vendor/autoload.php mínimo para el código generado por Studio (require_once __DIR__.'/vendor/autoload.php'; use Spkui\Ui;)
const PHP_AUTOLOAD: &str = "<?php\nspl_autoload_register(function ($c) {\n    if (strpos($c, 'Spkui\\\\') === 0) { $f = __DIR__ . '/../../src/' . substr($c, 6) . '.php'; if (is_file($f)) require_once $f; }\n});\n";
// package.json de node_modules/spkui: `import * as ui from "spkui/ui"` (Bun/Deno leen el .ts directamente)
const SPKUI_NPM_PKG: &str = r#"{"name":"spkui","version":"0.2.0-beta.1","type":"module","exports":{".":"./src/index.ts","./ui":"./src/ui.ts"}}"#;
const SPKUI_TS: &[(&str, &str)] = &[
    ("index.ts", include_str!("bindings/ts/index.ts")), ("bun.ts", include_str!("bindings/ts/bun.ts")), ("deno.ts", include_str!("bindings/ts/deno.ts")),
    ("node.ts", include_str!("bindings/ts/node.ts")), ("ui.ts", include_str!("bindings/ts/ui.ts")), ("find.ts", include_str!("bindings/ts/find.ts")), ("types.ts", include_str!("bindings/ts/types.ts")),
];

/// Extrae un ZIP "store" (como el de build_zip_buffer) a `dir`. Ignora rutas sospechosas (.., absolutas).
fn unzip_stored(zip: &[u8], dir: &Path) -> bool {
    let u16le = |o: usize| u16::from_le_bytes([zip[o], zip[o + 1]]) as usize;
    let u32le = |o: usize| u32::from_le_bytes([zip[o], zip[o + 1], zip[o + 2], zip[o + 3]]) as usize;
    let mut p = 0usize;
    while p + 30 <= zip.len() && zip[p..p + 4] == [0x50, 0x4b, 0x03, 0x04] {
        let method = u16le(p + 8);
        let csz = u32le(p + 18);
        let nl = u16le(p + 26);
        let el = u16le(p + 28);
        let ns = p + 30;
        let ds = ns + nl + el;
        if ds + csz > zip.len() { return false; }
        let name = String::from_utf8_lossy(&zip[ns..ns + nl]).into_owned();
        p = ds + csz;
        if method != 0 { continue; }
        if name.is_empty() || name.ends_with('/') || name.contains("..") || name.starts_with('/') || name.contains(':') || name.contains('\\') { continue; }
        let dest = dir.join(&name);
        if let Some(par) = dest.parent() { let _ = std::fs::create_dir_all(par); }
        if std::fs::write(&dest, &zip[ds..ds + csz]).is_err() { return false; }
    }
    true
}

fn find_in_path(names: &[&str], extra: &[PathBuf]) -> Option<PathBuf> {
    let mut dirs: Vec<PathBuf> = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect()).unwrap_or_default();
    dirs.extend(extra.iter().cloned());
    for d in dirs { for n in names { let c = d.join(n); if c.is_file() { return Some(c); } } }
    None
}

#[cfg(windows)]
fn msgbox(text: &str) {
    use std::os::windows::ffi::OsStrExt;
    #[link(name = "user32")]
    extern "system" { fn MessageBoxW(h: *mut std::ffi::c_void, t: *const u16, c: *const u16, f: u32) -> i32; }
    let t: Vec<u16> = std::ffi::OsStr::new(text).encode_wide().chain(std::iter::once(0)).collect();
    let c: Vec<u16> = std::ffi::OsStr::new("Spork").encode_wide().chain(std::iter::once(0)).collect();
    unsafe { MessageBoxW(std::ptr::null_mut(), t.as_ptr(), c.as_ptr(), 0x10); }
}
#[cfg(not(windows))]
fn msgbox(_: &str) {}

/// Extrae (una vez) el .wsk de Python a %TEMP%\<prefijo>-<crc> y devuelve la carpeta.
fn extraer_app_python(zip: &[u8], prefijo: &str) -> Option<PathBuf> {
    let tag = format!("{:08x}{:x}", wax_crc32(zip), zip.len());
    let dir = std::env::temp_dir().join(format!("{prefijo}-{tag}"));
    if !dir.join(".ok").is_file() {
        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::create_dir_all(&dir);
        if !unzip_stored(zip, &dir) { return None; }
        let _ = std::fs::write(dir.join(".ok"), b"1");
    }
    Some(dir)
}

/// Lanza la app (Python, PHP o JS/TS) de `dir` y devuelve su código de salida. `hidden`: sin consola (exe empaquetado).
/// py → uv run (o py -3 / python); php → php con FFI; js → bun (o node + koffi).
fn run_script_app(dir: &Path, dll: &Path, hidden: bool) -> i32 {
    // Si esta consola es nuestra (doble clic en el .wsk/.exe), la cerramos: la app tiene su propia ventana
    #[cfg(windows)]
    let hidden = {
        #[link(name = "kernel32")]
        extern "system" { fn GetConsoleProcessList(l: *mut u32, n: u32) -> u32; fn FreeConsole() -> i32; }
        let mut l = [0u32; 4];
        let n = unsafe { GetConsoleProcessList(l.as_mut_ptr(), 4) };
        if n == 1 { unsafe { FreeConsole(); } true } else { hidden }
    };
    let cfg = std::fs::read_to_string(dir.join("run.json")).ok().and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok());
    let lang = cfg.as_ref().and_then(|v| v["lang"].as_str().map(String::from)).unwrap_or_else(|| "py".to_string());
    let entry = cfg.as_ref().and_then(|v| v["entry"].as_str().or_else(|| v["python"].as_str()).map(String::from)).unwrap_or_else(|| "app.py".to_string());
    let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")).map(PathBuf::from);
    let sub = |a: &str, b: &str| -> Vec<PathBuf> { home.iter().map(|h| h.join(a).join(b)).collect() };
    let falta = match lang.as_str() {
        "php" => "Esta app está hecha en PHP y no encuentro php en este PC.\n\nInstala PHP 7.4 o superior con la extensión FFI activa (ffi.enable=1) y vuelve a abrirla.",
        "jl" => "Esta app está hecha en Julia y no encuentro julia en este PC.\n\nInstala Julia (https://julialang.org) y vuelve a abrirla.",
        "js" => "Esta app está hecha en JavaScript/TypeScript y no encuentro Bun ni Node en este PC.\n\nInstala Bun (https://bun.sh) o Node 22 o superior (https://nodejs.org) y vuelve a abrirla.",
        _ => "Esta app está hecha en Python y no encuentro uv ni Python en este PC.\n\nInstala uv (https://docs.astral.sh/uv/) o Python 3 y vuelve a abrirla.",
    };
    let cmd = match lang.as_str() {
        "php" => find_in_path(&["php.exe", "php"], &[]).map(|php| {
            let mut c = std::process::Command::new(php);
            c.args(["-d", "ffi.enable=1"]);
            if cfg!(windows) { c.args(["-d", "extension=ffi"]); }
            c.arg(&entry);
            c
        }),
        "jl" => find_in_path(&["julia.exe", "julia"], &{ let mut v = sub(".juliaup", "bin"); v.extend(sub("AppData\\Local\\Programs\\Julia", "bin")); v }).map(|jl| {
            let mut c = std::process::Command::new(jl);
            c.args(["--startup-file=no", entry.as_str()]);
            c
        }),
        "js" => {
            if let Ok(bun) = find_bun() {
                let mut c = std::process::Command::new(bun); c.args(["run", entry.as_str()]); Some(c)
            } else {
                // Sin Bun: Node. Hace falta el paquete koffi (FFI); se instala una vez junto a la app. Los .ts los ejecuta Node ≥ 22.6.
                find_in_path(&["node.exe", "node"], &[]).map(|node| {
                    if !dir.join("node_modules").join("koffi").exists() {
                        dll_log("node: instalando koffi (npm install koffi)");
                        if let Some(npm) = find_in_path(&["npm.cmd", "npm.exe", "npm"], &[]) {
                            let mut n = std::process::Command::new(npm);
                            n.args(["install", "--no-save", "--no-audit", "--no-fund", "--prefix"]).arg(dir).arg("koffi");
                            #[cfg(windows)]
                            { if hidden { n.creation_flags(0x0800_0000); } }
                            let _ = n.status();
                        }
                    }
                    let mut c = std::process::Command::new(node);
                    if entry.ends_with(".ts") { c.arg("--experimental-strip-types"); }
                    c.arg("--no-warnings").arg(entry.as_str());
                    c
                })
            }
        }
        _ => {
            if let Some(uv) = find_in_path(&["uv.exe", "uv"], &{ let mut v = sub(".local", "bin"); v.extend(sub(".cargo", "bin")); v }) {
                let mut c = std::process::Command::new(uv);
                c.args(["run", "--no-project", "--quiet", entry.as_str()]);
                Some(c)
            } else if let Some(py) = find_in_path(&["py.exe"], &[]) {
                let mut c = std::process::Command::new(py); c.args(["-3", entry.as_str()]); Some(c)
            } else {
                find_in_path(&["python.exe", "python3", "python"], &[]).map(|py| { let mut c = std::process::Command::new(py); c.arg(&entry); c })
            }
        }
    };
    let Some(mut cmd) = cmd else {
        dll_log(&format!("app {lang}: falta el intérprete")); eprintln!("[spork] {falta}");
        if hidden { msgbox(falta); }
        return 1;
    };
    let sep = if cfg!(windows) { ";" } else { ":" };
    let pp = match std::env::var("PYTHONPATH") { Ok(v) if !v.is_empty() => format!("{}{sep}{v}", dir.display()), _ => dir.display().to_string() };
    cmd.current_dir(dir).env("PYTHONPATH", pp).env("SPKUI_DLL", dll).env("PYTHONUTF8", "1");
    #[cfg(windows)]
    {
        if hidden { cmd.creation_flags(0x0800_0000); }
    }
    match cmd.status() {
        Ok(st) => { let c = st.code().unwrap_or(1); dll_log(&format!("app {lang} terminó con código {c}")); c }
        Err(e) => { dll_log(&format!("app {lang}: {e}")); eprintln!("[spork] no se pudo lanzar el intérprete: {e}"); if hidden { msgbox(&format!("No se pudo lanzar el intérprete: {e}")); } 1 }
    }
}

fn finish_pack(files: BTreeMap<String, Vec<u8>>, want_exe: bool, out_exe: &Path, out_wsk: &Path) {
    for (name, data) in &files { inf(&format!("  {name}  {} B", data.len())); }
    let entries: Vec<(String, Vec<u8>)> = files.into_iter().collect();
    let n = entries.len();
    let zip = build_zip_buffer(entries);
    if want_exe { write_exe(&zip, out_exe); return; }
    std::fs::write(out_wsk, &zip).unwrap_or_else(|e| { err(&format!("Error escribiendo {}: {e}", out_wsk.display())); std::process::exit(1); });
    ok(&format!("WSK creado: {} ({:.1} KB, {} archivos)", out_wsk.display(), zip.len() as f64 / 1024.0, n));
}

/// Archivo `want` de un ZIP "store" (como el que escribe build_zip_buffer).
fn zip_stored_file(zip: &[u8], want: &str) -> Option<Vec<u8>> {
    let u16le = |o: usize| u16::from_le_bytes([zip[o], zip[o + 1]]) as usize;
    let u32le = |o: usize| u32::from_le_bytes([zip[o], zip[o + 1], zip[o + 2], zip[o + 3]]) as usize;
    let mut p = 0usize;
    while p + 30 <= zip.len() && zip[p..p + 4] == [0x50, 0x4b, 0x03, 0x04] {
        let method = u16le(p + 8);
        let csz = u32le(p + 18);
        let nl = u16le(p + 26);
        let el = u16le(p + 28);
        let ns = p + 30;
        let ds = ns + nl + el;
        if ds + csz > zip.len() { break; }
        if method == 0 && &zip[ns..ns + nl] == want.as_bytes() { return Some(zip[ds..ds + csz].to_vec()); }
        p = ds + csz;
    }
    None
}

/// Pone `ico` como icono del .exe (recursos RT_ICON + RT_GROUP_ICON). Borra los recursos anteriores del exe (icono ⚡, versión).
#[cfg(windows)]
fn set_exe_icon(exe: &Path, ico: &[u8]) -> bool {
    use std::ffi::c_void;
    use std::os::windows::ffi::OsStrExt;
    #[link(name = "kernel32")]
    extern "system" {
        fn BeginUpdateResourceW(file: *const u16, delete_existing: i32) -> *mut c_void;
        fn UpdateResourceW(h: *mut c_void, ty: *const u16, name: *const u16, lang: u16, data: *const c_void, cb: u32) -> i32;
        fn EndUpdateResourceW(h: *mut c_void, discard: i32) -> i32;
    }
    if ico.len() < 22 || ico[0] != 0 || ico[1] != 0 || ico[2] != 1 || ico[3] != 0 { return false; }
    let n = u16::from_le_bytes([ico[4], ico[5]]) as usize;
    if n == 0 || n > 32 || ico.len() < 6 + 16 * n { return false; }
    let mut group: Vec<u8> = vec![0, 0, 1, 0];
    group.extend_from_slice(&(n as u16).to_le_bytes());
    let mut imgs: Vec<&[u8]> = Vec::new();
    for i in 0..n {
        let b = 6 + 16 * i;
        let size = u32::from_le_bytes([ico[b + 8], ico[b + 9], ico[b + 10], ico[b + 11]]) as usize;
        let off = u32::from_le_bytes([ico[b + 12], ico[b + 13], ico[b + 14], ico[b + 15]]) as usize;
        if off + size > ico.len() { return false; }
        imgs.push(&ico[off..off + size]);
        group.extend_from_slice(&ico[b..b + 12]);                  // w,h,colores,0,planos,bits,tamaño
        group.extend_from_slice(&((i + 1) as u16).to_le_bytes());  // id del RT_ICON
    }
    let path: Vec<u16> = exe.as_os_str().encode_wide().chain(std::iter::once(0)).collect();
    unsafe {
        let h = BeginUpdateResourceW(path.as_ptr(), 1);
        if h.is_null() { return false; }
        let mut good = true;
        for (i, d) in imgs.iter().enumerate() {
            good &= UpdateResourceW(h, 3 as *const u16, (i + 1) as *const u16, 0, d.as_ptr() as *const c_void, d.len() as u32) != 0;
        }
        good &= UpdateResourceW(h, 14 as *const u16, 1 as *const u16, 0, group.as_ptr() as *const c_void, group.len() as u32) != 0;
        let fin = EndUpdateResourceW(h, if good { 0 } else { 1 }) != 0;
        good && fin
    }
}

fn write_exe(zip: &[u8], out: &Path) {
    let dir = spork_exe_dir();
    let dll_path = std::env::var_os("SPKUI_DLL").map(PathBuf::from)
        .into_iter().chain(std::iter::once(dir.join(lib_file_name()))).find(|p| p.is_file())
        .unwrap_or_else(|| { err(&format!("no encuentro {} junto a spork (ni en SPKUI_DLL)", lib_file_name())); std::process::exit(1); });
    // sin consola si existe sporkw; si no, el propio spork
    let w = dir.join(if cfg!(windows) { "sporkw.exe" } else { "spork" });
    let stub_path = if w.is_file() { w } else { std::env::current_exe().unwrap_or_else(|_| PathBuf::from("spork")) };
    let stub = std::fs::read(&stub_path).unwrap_or_else(|e| { err(&format!("Error leyendo {}: {e}", stub_path.display())); std::process::exit(1); });
    if stub.len() >= 24 && &stub[stub.len() - 8..] == PACK_MAGIC {
        err("el stub ya lleva datos empaquetados"); std::process::exit(1);
    }
    let dll = std::fs::read(&dll_path).unwrap_or_else(|e| { err(&format!("Error leyendo {}: {e}", dll_path.display())); std::process::exit(1); });

    // Icono del .exe = app.ico del .wsk (se cambia en el stub ANTES de añadirle datos: UpdateResource reescribe el PE)
    #[cfg(windows)]
    let stub = {
        let mut stub = stub;
        if let Some(ico) = zip_stored_file(zip, "app.ico") {
            if std::fs::write(out, &stub).is_ok() && set_exe_icon(out, &ico) {
                if let Ok(b) = std::fs::read(out) { stub = b; inf("icono del exe: app.ico"); }
            } else { inf("aviso: no se pudo poner app.ico como icono del exe (se queda el icono de spork)"); }
        }
        stub
    };

    let has = |needle: &[u8]| zip.windows(needle.len()).any(|w| w == needle);
    if has(b"app.htx") { inf("aviso: el .wsk es una app de consola (app.htx): al abrirla necesitará spork.exe instalado"); }
    if has(b"run.json") { inf("aviso: app Python/PHP/JS: en el PC donde se ejecute hará falta uv o Python 3 / php con FFI / Bun o Node 22+ (con npm, para koffi), según el lenguaje"); }
    if has(b"backend.ts") { inf("aviso: el .wsk lleva un backend Bun (backend.ts): necesitará Bun instalado"); }

    let mut buf: Vec<u8> = Vec::with_capacity(stub.len() + dll.len() + zip.len() + 24);
    buf.extend_from_slice(&stub);
    buf.extend_from_slice(&dll);
    buf.extend_from_slice(zip);
    buf.extend_from_slice(&(dll.len() as u64).to_le_bytes());
    buf.extend_from_slice(&(zip.len() as u64).to_le_bytes());
    buf.extend_from_slice(PACK_MAGIC);
    std::fs::write(out, &buf).unwrap_or_else(|e| { err(&format!("Error escribiendo {}: {e}", out.display())); std::process::exit(1); });
    ok(&format!("EXE creado: {} ({:.1} MB; incluye {} y el .wsk)", out.display(), buf.len() as f64 / 1_048_576.0, lib_file_name()));
}

/// Si este ejecutable lleva datos empaquetados (ver write_exe), los extrae a %TEMP% y abre la ventana con la DLL. No vuelve.
/// spork.exe REAL (no este .exe empaquetado): SPORK_EXE si apunta a otro archivo, junto a este exe, en PATH, o C:\spork.
fn find_real_spork(me: &Path) -> Option<PathBuf> {
    let name = if cfg!(windows) { "spork.exe" } else { "spork" };
    let es_me = |p: &Path| std::fs::canonicalize(p).ok() == std::fs::canonicalize(me).ok();
    let mut cands: Vec<PathBuf> = Vec::new();
    if let Some(v) = std::env::var_os("SPORK_EXE") { cands.push(PathBuf::from(v)); }
    if let Some(d) = me.parent() { cands.push(d.join(name)); }
    if let Some(path) = std::env::var_os("PATH") { for d in std::env::split_paths(&path) { cands.push(d.join(name)); } }
    if cfg!(windows) { cands.push(PathBuf::from(r"C:\spork\spork.exe")); }
    cands.into_iter().find(|p| p.is_file() && !es_me(p))
}

fn run_embedded() {
    use std::io::{Read, Seek, SeekFrom};
    // si se invoca como compilador/herramienta (`x.exe run …`, `--print-html …`, `pack`…), no es la app: se comporta como spork
    if let Some(a1) = std::env::args().nth(1) {
        const CMDS: &[&str] = &["pack", "daemon", "stop", "logs", "ps", "run", "build", "watch", "web", "fmt", "ispk", "repl", "check", "compile", "help"];
        if a1.starts_with('-') || CMDS.contains(&a1.as_str()) { return; }
    }
    // FUSIBLE: si ya estamos dentro de una app empaquetada (variable heredada por los procesos hijos), nunca se relanza el modo
    // empaquetado: un hijo que sea este mismo .exe se comporta como spork normal. Evita bucles de procesos.
    if std::env::var_os("SPORK_PACK_ACTIVE").is_some() { return; }
    let Ok(me) = std::env::current_exe() else { return };
    let Ok(mut f) = std::fs::File::open(&me) else { return };
    let Ok(len) = f.metadata().map(|m| m.len()) else { return };
    if len < 24 { return; }
    let mut foot = [0u8; 24];
    if f.seek(SeekFrom::Start(len - 24)).is_err() || f.read_exact(&mut foot).is_err() { return; }
    if &foot[16..24] != PACK_MAGIC { return; }
    let dll_len = u64::from_le_bytes(foot[0..8].try_into().unwrap());
    let zip_len = u64::from_le_bytes(foot[8..16].try_into().unwrap());
    if dll_len + zip_len + 24 > len { dll_log("datos empaquetados corruptos"); return; }
    let start = len - 24 - zip_len - dll_len;
    let mut dll = vec![0u8; dll_len as usize];
    let mut zip = vec![0u8; zip_len as usize];
    if f.seek(SeekFrom::Start(start)).is_err() || f.read_exact(&mut dll).is_err() || f.read_exact(&mut zip).is_err() {
        dll_log("no puedo leer los datos empaquetados"); std::process::exit(1);
    }
    let tag = format!("{:08x}{:x}", wax_crc32(&zip), zip_len);
    let dir = std::env::temp_dir().join(format!("spork-app-{tag}"));
    let _ = std::fs::create_dir_all(&dir);
    let dll_out = dir.join(lib_file_name());
    let wsk_out = dir.join("app.wsk");
    let same = |p: &Path, n: usize| std::fs::metadata(p).map(|m| m.len() == n as u64).unwrap_or(false);
    if !same(&dll_out, dll.len()) { if let Err(e) = std::fs::write(&dll_out, &dll) { dll_log(&format!("escribiendo DLL: {e}")); eprintln!("[spork] {e}"); std::process::exit(1); } }
    if !same(&wsk_out, zip.len()) { if let Err(e) = std::fs::write(&wsk_out, &zip) { dll_log(&format!("escribiendo wsk: {e}")); eprintln!("[spork] {e}"); std::process::exit(1); } }
    std::env::set_var("SPORK_PACK_ACTIVE", "1");
    std::env::set_var("SPKUI_DLL", &dll_out);
    match find_real_spork(&me) {
        Some(sp) => { std::env::set_var("SPORK_EXE", &sp); }
        None => { std::env::remove_var("SPORK_EXE"); }
    }
    std::env::remove_var("SPORK_SPKUI");   // que ningún proceso hijo use este .exe como «spkui»
    std::env::remove_var("SPKUI_NO_DLL");
    if zip_stored_file(&zip, "run.json").is_some() {
        let Some(app_dir) = extraer_app_python(&zip, "spork-py") else { dll_log("no puedo extraer la app de Python"); std::process::exit(1) };
        std::process::exit(run_script_app(&app_dir, &dll_out, true));
    }
    match host::open(&wsk_out.to_string_lossy(), 0) {
        Ok(0) => { dll_log("app empaquetada: OK"); std::process::exit(0) }
        Ok(code) => { dll_log(&format!("app empaquetada: ventana devolvió {code}")); eprintln!("[app] ventana devolvió {code}"); std::process::exit(1) }
        Err(e) => { dll_log(&format!("app empaquetada: {e}")); eprintln!("[app] {e}"); std::process::exit(1) }
    }
}

fn collect_dir(dir: &Path, prefix: &str, files: &mut BTreeMap<String, Vec<u8>>, skip_dirs: &[&str]) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let path = entry.path();
        if name.starts_with('.') || name.starts_with("_spork_") { continue; }
        let key = format!("{prefix}/{name}");
        if path.is_dir() {
            if skip_dirs.contains(&name.as_str()) { continue; }
            collect_dir(&path, &key, files, skip_dirs);
        } else if let Ok(data) = std::fs::read(&path) {
            files.insert(key, data);
        }
    }
}

// ── ZIP store (sin compresión, sin deps) ──────────────────────────────────────

fn build_zip_buffer(entries: Vec<(String, Vec<u8>)>) -> Vec<u8> {
    let mut out:     Vec<u8> = Vec::new();
    let mut central: Vec<u8> = Vec::new();
    let mut offset:  u32     = 0;
    let mut count:   u16     = 0;

    for (name, data) in &entries {
        let name_bytes = name.as_bytes();
        let crc        = wax_crc32(data);
        let size       = data.len() as u32;
        let local_len  = (30 + name_bytes.len()) as u32;

        // Local file header
        out.extend_from_slice(&0x04034b50u32.to_le_bytes()); // signature
        out.extend_from_slice(&20u16.to_le_bytes());          // version needed
        out.extend_from_slice(&0u16.to_le_bytes());           // flags
        out.extend_from_slice(&0u16.to_le_bytes());           // compression: store
        out.extend_from_slice(&0u16.to_le_bytes());           // mod time
        out.extend_from_slice(&0u16.to_le_bytes());           // mod date
        out.extend_from_slice(&crc.to_le_bytes());
        out.extend_from_slice(&size.to_le_bytes());           // compressed size
        out.extend_from_slice(&size.to_le_bytes());           // uncompressed size
        out.extend_from_slice(&(name_bytes.len() as u16).to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes());           // extra length
        out.extend_from_slice(name_bytes);
        out.extend_from_slice(data);

        // Central directory entry
        central.extend_from_slice(&0x02014b50u32.to_le_bytes());
        central.extend_from_slice(&20u16.to_le_bytes());      // version made by
        central.extend_from_slice(&20u16.to_le_bytes());      // version needed
        central.extend_from_slice(&0u16.to_le_bytes());       // flags
        central.extend_from_slice(&0u16.to_le_bytes());       // compression
        central.extend_from_slice(&0u16.to_le_bytes());       // mod time
        central.extend_from_slice(&0u16.to_le_bytes());       // mod date
        central.extend_from_slice(&crc.to_le_bytes());
        central.extend_from_slice(&size.to_le_bytes());
        central.extend_from_slice(&size.to_le_bytes());
        central.extend_from_slice(&(name_bytes.len() as u16).to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes());       // extra
        central.extend_from_slice(&0u16.to_le_bytes());       // comment
        central.extend_from_slice(&0u16.to_le_bytes());       // disk start
        central.extend_from_slice(&0u16.to_le_bytes());       // int attribs
        central.extend_from_slice(&0u32.to_le_bytes());       // ext attribs
        central.extend_from_slice(&offset.to_le_bytes());     // local header offset
        central.extend_from_slice(name_bytes);

        offset += local_len + size;
        count  += 1;
    }

    let cd_offset = offset;
    let cd_size   = central.len() as u32;
    out.extend_from_slice(&central);

    // End of central directory
    out.extend_from_slice(&0x06054b50u32.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes());               // disk number
    out.extend_from_slice(&0u16.to_le_bytes());               // disk with CD
    out.extend_from_slice(&count.to_le_bytes());              // entries on disk
    out.extend_from_slice(&count.to_le_bytes());              // total entries
    out.extend_from_slice(&cd_size.to_le_bytes());
    out.extend_from_slice(&cd_offset.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes());               // comment length

    out
}

fn wax_crc32(data: &[u8]) -> u32 {
    let mut crc: u32 = 0xFFFF_FFFF;
    for &byte in data {
        crc ^= byte as u32;
        for _ in 0..8 {
            let mask = (crc & 1).wrapping_neg();
            crc = (crc >> 1) ^ (0xEDB8_8320 & mask);
        }
    }
    !crc
}

// ── spkui.dll: ventanas en este proceso ─────────────────────────────────────────
//
// Busca spkui.dll (SPKUI_DLL, o junto a spork.exe) y llama a spkui_open(ruta, 0). Bloquea hasta que se cierra la
// ventana y termina el proceso con código 0. Si no hay DLL, no carga o falla, vuelve y sigue el camino de siempre
// (bun sporkc.js → spkui.exe). SPKUI_NO_DLL=1 lo desactiva.

/// Traza en %TEMP%\spork-dll.log (con doble clic la consola se cierra y no se vería el error).
fn dll_log(msg: &str) {
    use std::io::Write;
    let f = std::env::temp_dir().join("spork-dll.log");
    if let Ok(mut fh) = std::fs::OpenOptions::new().create(true).append(true).open(f) {
        let exe = std::env::current_exe().map(|p| p.display().to_string()).unwrap_or_default();
        let _ = writeln!(fh, "[{}] exe={exe} cwd={:?} args={:?} :: {msg}",
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0),
            std::env::current_dir().ok(), std::env::args().skip(1).collect::<Vec<_>>());
    }
}

fn path_sin_unc(p: &str) -> String {
    let abs = std::fs::canonicalize(p).unwrap_or_else(|_| PathBuf::from(p));
    abs.to_string_lossy().trim_start_matches(r"\\?\").to_string()
}

/// `spork <archivo.htv|wsk|html>`: abre en este proceso con spkui_open. Si la DLL no está o falla, vuelve y sigue el camino de siempre.
fn try_spkui_dll(file: &str) {
    if !Path::new(file).is_file() { return; }
    if file.to_ascii_lowercase().ends_with(".wsk") {
        if let Ok(zip) = std::fs::read(file) {
            if zip_stored_file(&zip, "run.json").is_some() {
                let Some(app_dir) = extraer_app_python(&zip, "spork-py") else { eprintln!("[spork] no puedo extraer la app de Python"); std::process::exit(1) };
                std::process::exit(run_script_app(&app_dir, &spork_exe_dir().join(lib_file_name()), false));
            }
        }
    }
    match host::open(&path_sin_unc(file), 0) {
        Ok(0) => { dll_log("ventana OK (ventana cerrada)"); std::process::exit(0) }
        Ok(code) => { dll_log(&format!("ventana devolvió {code}")); eprintln!("[spork] spkui.dll devolvió {code}; pruebo con spkui.exe"); }
        Err(e) => { dll_log(&format!("DLL no usable: {e}")); if !e.contains("SPKUI_NO_DLL") { eprintln!("[spork] {e}"); } }
    }
}

/// `spork --config ventana.json`: lo que el compilador (spork.ts → openInSpkui) espera de «spkui». Apuntando SPORK_SPKUI a spork.exe,
/// las ventanas de las apps visuales las abre la DLL y no hace falta spkui.exe. Si falla, sale con error y el compilador cae a Chrome.
fn run_config_con_dll(cfg: &str) -> ! {
    match host::open_config(&path_sin_unc(cfg)) {
        Ok(code) => { dll_log(&format!("--config devolvió {code}")); std::process::exit(if code == 0 { 0 } else { 1 }) }
        Err(e) => { dll_log(&format!("--config: DLL no usable: {e}")); eprintln!("[spork] {e}"); std::process::exit(1); }
    }
}

// ── main ──────────────────────────────────────────────────────────────────────

pub fn main() {
    run_embedded();   // .exe autónomo creado con `spork pack … --exe`: abre su app empaquetada y termina
    let args: Vec<String> = std::env::args().collect();

    if args.len() < 2 {
        print_help();
        std::process::exit(0);
    }

    let subcmd = args[1].as_str();

    // Con spkui.dll junto a spork, el compilador (Bun) usa ESTE exe como «spkui» (`spork --config`): sin spkui.exe ni Chrome de respaldo.
    if std::env::var_os("SPORK_SPKUI").is_none() && std::env::var_os("SPKUI_NO_DLL").is_none() {
        let lib = if cfg!(windows) { "spkui.dll" } else if cfg!(target_os = "macos") { "libspkui.dylib" } else { "libspkui.so" };
        if spork_exe_dir().join(lib).is_file() {
            if let Ok(me) = std::env::current_exe() { std::env::set_var("SPORK_SPKUI", me); }
        }
    }

    // spork --config ventana.json → como spkui.exe (ver run_config_con_dll)
    if subcmd == "--config" && args.len() >= 3 { run_config_con_dll(&args[2]); }

    // «Abrir con → spork.exe» / doble clic: Windows pasa solo la ruta del archivo → equivale a `spork run <archivo>`
    const COMANDOS: &[&str] = &["pack", "daemon", "stop", "logs", "ps", "run", "build", "watch", "web", "fmt", "ispk", "repl", "check", "compile", "help"];
    if !subcmd.starts_with('-') && !COMANDOS.contains(&subcmd) && Path::new(subcmd).is_file() {
        let mut nuevo = vec![args[0].clone(), "run".to_string()];
        nuevo.extend(args[1..].iter().cloned());
        return dispatch(&nuevo);
    }
    dispatch(&args)
}

fn dispatch(args: &[String]) {
    let subcmd = args[1].as_str();

    match subcmd {

        // ── pack: ZIP en Rust (el .spk visual se compila con bun sporkc.js --print-bundle) ──
        "pack" => {
            cmd_pack(&args[2..]);
        }

        // ── segundo plano: sin ventana de consola, con log y reintentos ──────────
        "daemon" => daemon::cmd_start(&args[2..]),
        "stop"   => daemon::cmd_stop(&args[2..]),
        "logs"   => daemon::cmd_logs(&args[2..]),
        "ps"     => daemon::cmd_ps(),
        "__supervise" => daemon::cmd_supervise(&args[2..]),   // interno: lo lanza `run --daemon`

        // ── run: .wasm → wasmtime directo; resto → Bun ───────────────────────
        "run" => {
            if args[2..].iter().any(|a| a == "--daemon") {
                daemon::cmd_start(&args[2..]);
            }
            let file = args.get(2).cloned().unwrap_or_else(|| {
                err("Uso: spork run <archivo.spk|.wasm|.htx>");
                std::process::exit(1);
            });
            let ext = Path::new(&file)
                .extension().and_then(|e| e.to_str()).unwrap_or("");
            if matches!(ext.to_ascii_lowercase().as_str(), "htv" | "wsk" | "wax" | "html" | "htm") {
                // spkui como librería: abre la ventana en este mismo proceso (sin spkui.exe). Si no hay DLL, sigue el camino de siempre.
                try_spkui_dll(&file);
            }
            if ext == "wasm" {
                run_wasm(&file, &args[3..].to_vec());
            } else if es_script_js(&file) {
                run_script(&file, &args[3..].to_vec());
            } else {
                // Delegar en bun sporkc.js: spork run app.spk ...
                delegate_to_bun(&args[1..].to_vec());
            }
        }

        // ── Todos los demás: delegar en bun sporkc.js ─────────────────────────
        // --print-html, build, watch, ispk, repl, check, compile, …
        _ => {
            delegate_to_bun(&args[1..].to_vec());
        }
    }
}

fn print_help() {
    eprintln!("spork — compilador Spork");
    eprintln!();
    eprintln!("  spork --print-html <archivo>        HTML en stdout (para spkui)");
    eprintln!("  spork <archivo>                     ejecuta según la extensión (run es opcional): .spk .htx .htv .wsk .ts .js .wasm");
    eprintln!("  spork run   <archivo.spk>           compila + ejecuta");
    eprintln!("  spork run   <archivo.ts|.js>        script con Bun, sin compilar");
    eprintln!("  spork run   <archivo.wasm>          wasmtime directo");
    eprintln!("  spork run --daemon <archivo.spk> [--name=N] [--no-restart]   en segundo plano, sin ventana");
    eprintln!("  spork ps                            servicios en segundo plano");
    eprintln!("  spork logs  <nombre> [-n=40] [-f]   registro de un servicio");
    eprintln!("  spork stop  <nombre>                para un servicio");
    eprintln!("  spork build <archivo.spk> [-t X]   compila al target");
    eprintln!("  spork pack  <archivo.spk|.htv|.htx> [-o=x.wsk]   genera .wsk");
    eprintln!("  spork pack  <archivo.spk|.htv|.htx|.wsk> --exe | -o x.exe   genera un .exe autónomo (con spkui.dll dentro)");
    eprintln!("  spork watch <archivo.spk>           hot reload");
    eprintln!("  spork ispk                          REPL");
    eprintln!();
    eprintln!("Targets (cabecera del .spk): #@kt, #@rs, #@wasi, #@pwa, #@worker; por defecto Bun");
    eprintln!();
    eprintln!("Requiere: bun en PATH + sporkc.js junto a spork.exe (o SPORKC=ruta)");
    eprintln!();
    eprintln!("by @uno_u_dos  ·  x.com/uno_u_dos  ·  github.com/unoudos");
}
