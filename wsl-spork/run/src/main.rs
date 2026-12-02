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
//   spork --print-html app.htv        → HTML compilado en stdout (para vspk)
//   spork run   app.spk               → compila + ejecuta (Bun)
//   spork run   app.wasm              → wasmtime/wasmer/wasm3 directo
//   spork build app.spk [--target X]  → compila al target
//   spork pack  app.spk               → genera app.wsk (ZIP en Rust)
//   spork watch app.spk               → hot reload (Bun)
//   spork ispk                        → REPL (Bun)

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

// sporkc.js embebido en el binario
static SPORKC_EMBEDDED: &str = include_str!("sporkc.js");

// ── Helpers de búsqueda ───────────────────────────────────────────────────────

fn spork_exe_dir() -> PathBuf {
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

    let status = std::process::Command::new(&bun)
        .arg(&sporkc)
        .args(sporkc_args)
        .env("VSPK_DIR", &exe_dir)
        .env("SPORK_DIR", &exe_dir)
        .status()
        .unwrap_or_else(|e| {
            err(&format!("Error ejecutando bun sporkc.js: {e}"));
            std::process::exit(1);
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
            let status = std::process::Command::new(rt)
                .arg(wasm_path)
                .args(extra_args)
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
    let spk_arg = args.iter().find(|a| !a.starts_with('-')).cloned().unwrap_or_else(|| {
        err("Uso: spork pack <archivo.spk|.htv|.htx> [-o=salida.wsk]");
        std::process::exit(1);
    });
    let out_flag = args.iter().find_map(|a| a.strip_prefix("-o=").or_else(|| a.strip_prefix("--out=")));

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
        Some(o) => PathBuf::from(o),
        None    => spk_dir.join(format!("{base}.wsk")),
    };

    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    const SKIP_DIRS: &[&str] = &["node_modules", "dist", ".git", "wasm_out", "rust_out"];

    let read = |p: &Path| -> Vec<u8> {
        std::fs::read(p).unwrap_or_else(|e| {
            err(&format!("Error leyendo {}: {e}", p.display())); std::process::exit(1);
        })
    };

    // ── Entry point ────────────────────────────────────────────────
    let is_gui_spk = ext == "spk" && {
        let source = std::fs::read_to_string(&spk_abs).unwrap_or_default();
        source.lines().any(|l| { let l = l.trim_start(); l.starts_with("import \"gui\"") || l.starts_with("import \"web\"") })
    };

    if is_gui_spk {
        inf("Compilando a HTML…");
        let bun     = find_bun().unwrap_or_else(|e| { err(&e); std::process::exit(1); });
        let sporkc  = get_sporkc();
        let exe_dir = spork_exe_dir();

        let out = std::process::Command::new(&bun)
            .arg(&sporkc)
            .arg("--print-bundle")
            .arg(&spk_abs)
            .env("VSPK_DIR", &exe_dir)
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
        let entry_name = match ext.as_str() {
            "htv" => "app.htv",
            _     => "app.htx",     // .htx, o .spk de consola
        };
        files.insert(entry_name.to_string(), read(&spk_abs));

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

    std::fs::write(&out_wsk, &zip).unwrap_or_else(|e| {
        err(&format!("Error escribiendo {}: {e}", out_wsk.display()));
        std::process::exit(1);
    });

    ok(&format!("WSK creado: {} ({:.1} KB, {} archivos)", out_wsk.display(), kb, n));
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

// ── main ──────────────────────────────────────────────────────────────────────

fn main() {
    let args: Vec<String> = std::env::args().collect();

    if args.len() < 2 {
        print_help();
        std::process::exit(0);
    }

    let subcmd = args[1].as_str();

    match subcmd {

        // ── pack: ZIP en Rust (el .spk visual se compila con bun sporkc.js --print-bundle) ──
        "pack" => {
            cmd_pack(&args[2..]);
        }

        // ── run: .wasm → wasmtime directo; resto → Bun ───────────────────────
        "run" => {
            let file = args.get(2).cloned().unwrap_or_else(|| {
                err("Uso: spork run <archivo.spk|.wasm|.htx>");
                std::process::exit(1);
            });
            let ext = Path::new(&file)
                .extension().and_then(|e| e.to_str()).unwrap_or("");
            if ext == "wasm" {
                run_wasm(&file, &args[3..].to_vec());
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
    eprintln!("  spork --print-html <archivo>        HTML en stdout (para vspk)");
    eprintln!("  spork run   <archivo.spk>           compila + ejecuta");
    eprintln!("  spork run   <archivo.wasm>          wasmtime directo");
    eprintln!("  spork build <archivo.spk> [-t X]   compila al target");
    eprintln!("  spork pack  <archivo.spk|.htv|.htx> [-o=x.wsk]   genera .wsk");
    eprintln!("  spork watch <archivo.spk>           hot reload");
    eprintln!("  spork ispk                          REPL");
    eprintln!();
    eprintln!("Targets (cabecera del .spk): #@kt, #@rs, #@wasi, #@pwa, #@worker; por defecto Bun");
    eprintln!();
    eprintln!("Requiere: bun en PATH + sporkc.js junto a spork.exe (o SPORKC=ruta)");
    eprintln!();
    eprintln!("by @uno_u_dos  ·  x.com/uno_u_dos  ·  github.com/unoudos");
}
