#![windows_subsystem = "windows"]
#![allow(dead_code, unused)]

// vspk — launcher de ventanas nativas para Spork
//
// Filosofía:
//   • vspk hace UNA cosa: mostrar HTML en una ventana nativa (wry/tao)
//   • bun sporkc.js compila el .spk/.htv a HTML via `--print-html`
//   • vspk sirve ese HTML localmente (sin CORS, archivos del disco accesibles)
//   • La API nativa (dialogs, clipboard, notify, watch) se inyecta via JS
//
// Compilador: bun sporkc.js (bun en PATH + sporkc.js junto a vspk o en SPORKC=ruta)
//
// Uso:
//   vspk archivo.htv          → ventana nativa (Spork GUI)
//   vspk archivo.spk          → ventana nativa (Spork GUI, si tiene import "gui")
//   vspk --config win.json    → ventana desde configuración JSON

mod htv;
mod nativemenu;
mod htx_pty;
use htx_pty::launch_htx_pty;
mod vspk_api;
mod vspk_ipc;


use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder},
    window::WindowBuilder,
};
use wry::WebViewBuilder;

// ── Crear el WebView según plataforma ───────────────────────
// En Linux (X11 y Wayland/WSLg) wry no puede usar el handle de tao: hay que montarlo
// sobre el contenedor GTK de la ventana (build_gtk). En Windows/macOS se usa build().
trait BuildAny {
    fn build_any(self, window: &tao::window::Window) -> wry::Result<wry::WebView>;
}
impl BuildAny for WebViewBuilder<'_> {
    #[cfg(target_os = "linux")]
    fn build_any(self, window: &tao::window::Window) -> wry::Result<wry::WebView> {
        use tao::platform::unix::WindowExtUnix;
        use wry::WebViewBuilderExtUnix;
        let vbox = window.default_vbox().expect("la ventana tao no tiene contenedor GTK");
        self.build_gtk(vbox)
    }
    #[cfg(not(target_os = "linux"))]
    fn build_any(self, window: &tao::window::Window) -> wry::Result<wry::WebView> {
        self.build(window)
    }
}
use std::sync::{Arc, Mutex};
use serde_json::Value;

// ── Configuración de ventana ──────────────────────────────────────────────────

#[derive(Debug)]
struct WinConfig {
    title:         String,
    width:         u32,
    height:        u32,
    min_width:     u32,
    min_height:    u32,
    x:             Option<i32>,
    y:             Option<i32>,
    fullscreen:    bool,
    frameless:     bool,
    always_on_top: bool,
    transparent:   bool,
    devtools:      bool,
    on_close:      String,
    spk_dir:       std::path::PathBuf,  // directorio del .htv/.spk — para servir assets
    icon_path:     Option<std::path::PathBuf>, // icono de ventana
}

impl Default for WinConfig {
    fn default() -> Self {
        WinConfig {
            title:         "vspk".into(),
            width:         1024,
            height:        768,
            min_width:     0,
            min_height:    0,
            x:             None,
            y:             None,
            fullscreen:    false,
            frameless:     false,
            always_on_top: false,
            transparent:   false,
            devtools:      false,
            on_close:      String::new(),
            spk_dir:       std::path::PathBuf::from("."),
            icon_path:     None,
        }
    }
}

// ── Encontrar spork.exe ──────────────────────────────────────────────────────

/// Busca spork.exe en:
///   1. Junto al ejecutable vspk
///   2. En PATH
fn find_spork() -> Result<std::path::PathBuf, String> {
    let exe_name = if cfg!(windows) { "spork.exe" } else { "spork" };
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let p = dir.join(exe_name);
            if p.exists() { return Ok(p); }
        }
    }
    let path_var = std::env::var("PATH").unwrap_or_default();
    for dir in path_var.split(if cfg!(windows) { ';' } else { ':' }) {
        let p = std::path::Path::new(dir).join(exe_name);
        if p.exists() { return Ok(p); }
    }
    Err(format!("{exe_name} no encontrado junto a vspk ni en PATH"))
}

fn which(name: &str) -> Result<std::path::PathBuf, ()> {
    let path_var = std::env::var("PATH").unwrap_or_default();
    for dir in path_var.split(if cfg!(windows) { ';' } else { ':' }) {
        let p = std::path::Path::new(dir).join(name);
        if p.exists() { return Ok(p); }
    }
    Err(())
}

// ── Compilar .htv/.spk → HTML via spork.exe ───────────────────────────────────

fn compile_to_html(spk_file: &std::path::Path) -> Result<(String, WinConfig), String> {
    let spk_file_abs = std::fs::canonicalize(spk_file)
        .unwrap_or_else(|_| std::env::current_dir().unwrap_or_default().join(spk_file));
    let spk_dir = spk_file_abs.parent()
        .unwrap_or(std::path::Path::new("."))
        .to_path_buf();
    let spk_file = spk_file_abs.as_path();

    // Si el archivo ya es HTML puro, servirlo directamente sin compilar
    let raw_src = std::fs::read_to_string(spk_file)
        .map_err(|e| format!("Error leyendo archivo: {e}"))?;
    let trimmed = raw_src.trim_start();

    // Detectar HTML puro también después del frontmatter del .htv
    // El frontmatter son líneas "clave: valor" o comentarios "#".
    // Ignorar líneas vacías — pueden separar el frontmatter del HTML.
    let is_html_after_frontmatter = raw_src.lines()
        .filter(|l| {
            let l = l.trim();
            !l.is_empty() && !l.starts_with('#')  // saltar vacías y comentarios
        })
        .find(|l| {
            let l = l.trim();
            // Si la línea no tiene ':' o empieza con '<', es el primer contenido real
            // Una línea "key: value" tiene ':' y no empieza con '<' → es frontmatter
            // Excepción: una URL como http://... tiene ':' pero empieza con '<' no aplica
            !l.contains(':') || l.starts_with('<') || l.starts_with("<!DOCTYPE") || l.starts_with("<!doctype")
        })
        .map(|l| {
            let l = l.trim();
            l.starts_with("<!DOCTYPE") || l.starts_with("<!doctype") || l.starts_with("<html") || l.starts_with("<!")
        })
        .unwrap_or(false);

    if trimmed.starts_with("<!DOCTYPE") || trimmed.starts_with("<html") || trimmed.starts_with("<!doctype") || is_html_after_frontmatter {
        let title = spk_file.file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("vspk")
            .to_string();
        // Leer config de ventana del frontmatter si es .htv
        let cfg = if spk_file.extension().map(|e| e == "htv").unwrap_or(false) {
            let htv_cfg = htv::parse_htv_config(&raw_src);
            WinConfig {
                title:         if htv_cfg.title != "vspk" { htv_cfg.title } else { title.clone() },
                width:         htv_cfg.width,
                height:        htv_cfg.height,
                min_width:     htv_cfg.min_width,
                min_height:    htv_cfg.min_height,
                x:             htv_cfg.x,
                y:             htv_cfg.y,
                fullscreen:    htv_cfg.fullscreen,
                frameless:     htv_cfg.frameless,
                always_on_top: htv_cfg.always_on_top,
                transparent:   htv_cfg.transparent,
                devtools:      htv_cfg.devtools,
                on_close:      htv_cfg.on_close,
                icon_path: htv_cfg.icon.as_deref()
                    .map(|p| spk_dir.join(p))
                    .or_else(|| find_icon(&spk_dir, &title)),
                spk_dir,
            }
        } else {
            let (w, h) = parse_html_window_size(&raw_src);
            WinConfig {
                title,
                width:  if w > 0 { w } else { 1024 },
                height: if h > 0 { h } else { 768 },
                spk_dir,
                icon_path: None,
                ..Default::default()
            }
        };
        // Stripear el frontmatter — devolver solo el HTML puro
        let html = if is_html_after_frontmatter {
            let mut past_frontmatter = false;
            raw_src.lines()
                .filter(|l| {
                    if past_frontmatter { return true; }
                    let t = l.trim();
                    if t.starts_with("<!DOCTYPE") || t.starts_with("<!doctype") || t.starts_with("<html") {
                        past_frontmatter = true;
                        return true;
                    }
                    false
                })
                .collect::<Vec<_>>()
                .join("\n")
        } else {
            raw_src.clone()
        };
        return Ok((html, cfg));
    }

    // VSPK_DIR: directorio de vspk.exe
    let vspk_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|p| p.to_path_buf()))
        .unwrap_or_default();

    let spork = find_spork()
        .map_err(|e| format!("Compilador no disponible: {e}"))?;

    let mut spork_cmd = std::process::Command::new(&spork);
    spork_cmd
        .arg("--print-html")
        .arg(spk_file.to_str().unwrap_or(""))
        .env("VSPK_DIR", &vspk_dir)
        .current_dir(&spk_dir);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        spork_cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW: sin parpadeo de consola al compilar
    }
    let output = spork_cmd
        .output()
        .map_err(|e| format!("Error ejecutando spork --print-html: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Error compilando:\n{stderr}"));
    }

    let html = String::from_utf8_lossy(&output.stdout).to_string();
    if html.trim().is_empty() {
        return Err("El compilador no generó HTML".into());
    }

    // Leer configuración de ventana del frontmatter .htv si existe
    let cfg = if spk_file.extension().map(|e| e == "htv").unwrap_or(false) {
        let src = std::fs::read_to_string(spk_file).unwrap_or_default();
        let htv_cfg = htv::parse_htv_config(&src);
        WinConfig {
            title:         htv_cfg.title,
            width:         htv_cfg.width,
            height:        htv_cfg.height,
            min_width:     htv_cfg.min_width,
            min_height:    htv_cfg.min_height,
            x:             htv_cfg.x,
            y:             htv_cfg.y,
            fullscreen:    htv_cfg.fullscreen,
            frameless:     htv_cfg.frameless,
            always_on_top: htv_cfg.always_on_top,
            transparent:   htv_cfg.transparent,
            devtools:      htv_cfg.devtools,
            on_close:      htv_cfg.on_close,
            icon_path: htv_cfg.icon.as_deref()
                .map(|p| spk_dir.join(p))
                .or_else(|| {
                    // Buscar por stem del archivo (demo.htv → "demo"), no por el title
                    // que puede tener espacios o ser distinto del nombre del archivo
                    find_icon(&spk_dir, spk_file.file_stem().and_then(|s| s.to_str()).unwrap_or(""))
                }),
            spk_dir,
        }
    } else {
        // .spk — leer título y tamaño de los metadatos del HTML generado
        let title = spk_file.file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("vspk")
            .to_string();
        let (w, h) = parse_html_window_size(&html);
        let icon_path = find_icon(&spk_dir, &title);
        WinConfig {
            title,
            width:  if w > 0 { w } else { 1024 },
            height: if h > 0 { h } else { 768 },
            spk_dir,
            icon_path,
            ..Default::default()
        }
    };

    Ok((html, cfg))
}

// Leer # @windowW / # @windowH del HTML generado (están en comentarios o meta)
fn parse_html_window_size(html: &str) -> (u32, u32) {
    let (mut w, mut h) = (0u32, 0u32);
    for line in html.lines() {
        if line.contains("windowW") {
            if let Some(v) = extract_meta_value(line, "windowW") { w = v; }
        }
        if line.contains("windowH") {
            if let Some(v) = extract_meta_value(line, "windowH") { h = v; }
        }
    }
    (w, h)
}

fn extract_meta_value(line: &str, key: &str) -> Option<u32> {
    let idx = line.find(key)?;
    let rest = &line[idx + key.len()..];
    let digits: String = rest.chars()
        .skip_while(|c| !c.is_ascii_digit())
        .take_while(|c| c.is_ascii_digit())
        .collect();
    digits.parse().ok()
}

/// Extrae el puerto del servidor vspk_bridge embebido en el HTML generado.
/// Busca la primera ocurrencia de "localhost:<PUERTO>" en el HTML
/// (el EventSource de SSE usa http://localhost:PORT/events).
fn parse_bridge_port(html: &str) -> Option<u16> {
    for line in html.lines() {
        if let Some(idx) = line.find("localhost:") {
            let rest = &line[idx + "localhost:".len()..];
            let digits: String = rest.chars()
                .take_while(|c| c.is_ascii_digit())
                .collect();
            if let Ok(p) = digits.parse::<u16>() {
                if p > 1024 { return Some(p); }
            }
        }
    }
    None
}

// ── Servidor local de assets ──────────────────────────────────────────────────
//
// Sirve archivos del directorio del .htv/.spk sin CORS.
// El WebView carga el HTML desde http://127.0.0.1:PORT/
// Las rutas relativas (<img src="foto.png">) resuelven contra ese servidor.

fn start_asset_server(spk_dir: std::path::PathBuf, html: Arc<Vec<u8>>, bridge_port: Option<u16>,
                      icon_path: Option<std::path::PathBuf>) -> u16 {
    use std::io::{Read, Write};
    use std::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();

    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(mut stream) = stream else { continue; };
            let spk_dir   = spk_dir.clone();
            let html      = html.clone();
            let icon_path = icon_path.clone();

            std::thread::spawn(move || {
                let mut buf = [0u8; 8192];
                let _ = stream.read(&mut buf);
                let req = String::from_utf8_lossy(&buf);

                // Extraer path completo con query string para el proxy
                let full_path = req.lines().next()
                    .and_then(|l| l.split_whitespace().nth(1))
                    .unwrap_or("/")
                    .to_string();

                let path = full_path.split('?').next().unwrap_or("/");

                // GET /cb/* → proxy al servidor vspk_bridge del proceso Spork
                if let Some(bp) = bridge_port {
                    if path.starts_with("/cb/") {
                        let target = format!("http://127.0.0.1:{}{}", bp, path);
                        match proxy_fetch(&target) {
                            Ok((ct, body)) => {
                                let header = format!(
                                    "HTTP/1.1 200 OK\r\nContent-Type: {}\r\n\
                                     Access-Control-Allow-Origin: *\r\n\
                                     Content-Length: {}\r\n\r\n",
                                    ct, body.len()
                                );
                                let _ = stream.write_all(header.as_bytes());
                                let _ = stream.write_all(&body);
                            }
                            Err(_) => {
                                let body = b"bridge unavailable";
                                let header = format!(
                                    "HTTP/1.1 502 Bad Gateway\r\nContent-Type: text/plain\r\n\
                                     Access-Control-Allow-Origin: *\r\n\
                                     Content-Length: {}\r\n\r\n",
                                    body.len()
                                );
                                let _ = stream.write_all(header.as_bytes());
                                let _ = stream.write_all(body);
                            }
                        }
                        return;
                    }

                    // GET /events → proxy SSE streaming al vspk_bridge
                    if path == "/events" {
                        if let Ok(mut upstream) = std::net::TcpStream::connect(
                            format!("127.0.0.1:{}", bp)
                        ) {
                            let req = "GET /events HTTP/1.1\r\nHost: localhost\r\n\
                                       Accept: text/event-stream\r\nCache-Control: no-cache\r\n\
                                       Connection: keep-alive\r\n\r\n";
                            let _ = upstream.write_all(req.as_bytes());
                            if let Ok(mut stream2) = stream.try_clone() {
                                let _ = std::io::copy(&mut upstream, &mut stream2);
                            }
                        }
                        return;
                    }
                }

                // GET /proxy?url=https://... → proxy HTTP sin CORS
                if path == "/proxy" {
                    let url = full_path
                        .splitn(2, "?url=")
                        .nth(1)
                        .map(|u| u.to_string())
                        .unwrap_or_default();
                    let url = urlenc_decode(&url);

                    if url.is_empty() {
                        let body = b"missing url";
                        let _ = stream.write_all(
                            format!("HTTP/1.1 400 Bad Request\r\nContent-Length: {}\r\n\r\n", body.len()).as_bytes()
                        );
                        let _ = stream.write_all(body);
                        return;
                    }

                    match proxy_fetch(&url) {
                        Ok((ct, body)) => {
                            let header = format!(
                                "HTTP/1.1 200 OK\r\nContent-Type: {}\r\n\
                                 Access-Control-Allow-Origin: *\r\n\
                                 Content-Length: {}\r\n\r\n",
                                ct, body.len()
                            );
                            let _ = stream.write_all(header.as_bytes());
                            let _ = stream.write_all(&body);
                        }
                        Err(e) => {
                            let body = format!("proxy error: {e}").into_bytes();
                            let header = format!(
                                "HTTP/1.1 502 Bad Gateway\r\nContent-Type: text/plain\r\n\
                                 Access-Control-Allow-Origin: *\r\n\
                                 Content-Length: {}\r\n\r\n",
                                body.len()
                            );
                            let _ = stream.write_all(header.as_bytes());
                            let _ = stream.write_all(&body);
                        }
                    }
                    return;
                }

                // GET /spork.css y /spork.js (también .min) → incrustados en el exe (los usa Spork Studio)
                if matches!(path, "/spork.css" | "/spork.min.css" | "/spork.js" | "/spork.min.js") {
                    let (ct, body): (&str, &str) = if path.ends_with(".css") {
                        ("text/css; charset=utf-8", include_str!("spork.min.css"))
                    } else {
                        ("application/javascript; charset=utf-8", include_str!("spork.min.js"))
                    };
                    let header = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: {}\r\nCache-Control: no-store\r\n\
                         Access-Control-Allow-Origin: *\r\nContent-Length: {}\r\n\r\n",
                        ct, body.len()
                    );
                    let _ = stream.write_all(header.as_bytes());
                    let _ = stream.write_all(body.as_bytes());
                    return;
                }

                // GET / → HTML principal (reescribir spk://proxy/ → /proxy?url=)
                if path == "/" || path.is_empty() {
                    let html_str = String::from_utf8_lossy(&html);
                    let html_patched = html_str.replace("spk://proxy/", "/proxy?url=");
                    let bytes = html_patched.as_bytes();
                    let header = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\n\
                         Access-Control-Allow-Origin: *\r\nContent-Length: {}\r\n\r\n",
                        bytes.len()
                    );
                    let _ = stream.write_all(header.as_bytes());
                    let _ = stream.write_all(bytes);
                    return;
                }

                // GET /archivo.png etc → servir desde spk_dir (con fallback a icon_path para favicon)
                let rel = path.trim_start_matches('/');
                let safe = rel.replace("../", "").replace("..\\", "");
                let file_path_primary = spk_dir.join(&safe);

                // Fallback al icono configurado cuando el navegador pide /favicon.*
                // y el archivo no existe en spk_dir (p.ej. cuando spk_dir es un tmpdir).
                let is_favicon = safe == "favicon.ico" || safe == "favicon.png"
                              || safe == "icon.ico"    || safe == "icon.png";
                let file_path = if is_favicon && !file_path_primary.exists() {
                    icon_path.clone().unwrap_or(file_path_primary)
                } else {
                    file_path_primary
                };
                eprintln!("[vspk] serving: {:?}", file_path);

                match std::fs::read(&file_path) {
                    Ok(bytes) => {
                        let mime = mime_for_ext(
                            file_path.extension()
                                .and_then(|e| e.to_str())
                                .unwrap_or("")
                        );
                        let header = format!(
                            "HTTP/1.1 200 OK\r\nContent-Type: {}\r\n\
                             Access-Control-Allow-Origin: *\r\n\
                             Cross-Origin-Resource-Policy: cross-origin\r\n\
                             Content-Length: {}\r\n\r\n",
                            mime, bytes.len()
                        );
                        let _ = stream.write_all(header.as_bytes());
                        let _ = stream.write_all(&bytes);
                    }
                    Err(_) => {
                        let body = b"not found";
                        let header = format!(
                            "HTTP/1.1 404 Not Found\r\nContent-Type: text/plain\r\n\
                             Content-Length: {}\r\n\r\n",
                            body.len()
                        );
                        let _ = stream.write_all(header.as_bytes());
                        let _ = stream.write_all(body);
                    }
                }
            });
        }
    });

    port
}

fn urlenc_decode(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut bytes = s.bytes().peekable();
    while let Some(b) = bytes.next() {
        if b == b'%' {
            let h1 = bytes.next().unwrap_or(b'0');
            let h2 = bytes.next().unwrap_or(b'0');
            let hex = format!("{}{}", h1 as char, h2 as char);
            if let Ok(n) = u8::from_str_radix(&hex, 16) {
                out.push(n as char);
            }
        } else if b == b'+' {
            out.push(' ');
        } else {
            out.push(b as char);
        }
    }
    out
}

/// Proxy HTTP/HTTPS via reqwest — soporta TLS sin configuración extra.
fn proxy_fetch(url: &str) -> Result<(String, Vec<u8>), String> {
    let resp = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?
        .get(url)
        .header("User-Agent", "vspk/1.0")
        .send()
        .map_err(|e| e.to_string())?;

    let ct = resp.headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("application/octet-stream")
        .to_string();

    let body = resp.bytes().map_err(|e| e.to_string())?.to_vec();
    Ok((ct, body))
}

fn mime_for_ext(ext: &str) -> &'static str {
    match ext {
        "html"|"htm"  => "text/html; charset=utf-8",
        "js"|"mjs"    => "text/javascript",
        "css"         => "text/css",
        "json"        => "application/json",
        "wasm"        => "application/wasm",
        "png"         => "image/png",
        "jpg"|"jpeg"  => "image/jpeg",
        "gif"         => "image/gif",
        "svg"         => "image/svg+xml",
        "ico"         => "image/x-icon",
        "webp"        => "image/webp",
        "mp3"         => "audio/mpeg",
        "ogg"         => "audio/ogg",
        "mp4"         => "video/mp4",
        "webm"        => "video/webm",
        "ttf"         => "font/ttf",
        "woff"        => "font/woff",
        "woff2"       => "font/woff2",
        "xml"         => "application/xml",
        "txt"         => "text/plain",
        _             => "application/octet-stream",
    }
}

// ── Script de inicialización — API nativa vspk ────────────────────────────────

fn make_init_script(ipc_port: u16, ws_port: u16) -> String {
    let dialogs_js = include_str!("dialogs.js");
    format!(r#"
// ── Puerto del servidor HTTP IPC ─────────────────────────────────────────────
window.__vspk_ipc_port = {ipc_port};
window.__vspk_ws_port  = {ws_port};

// ── Dialogs — diferido hasta que el DOM esté listo ───────────────────────────
(function() {{
  function __initDialogs() {{
    {dialogs_js}
  }}
  if (document.head) {{
    __initDialogs();
  }} else {{
    document.addEventListener('DOMContentLoaded', __initDialogs);
  }}
}})();

// ── API nativa vspk ──────────────────────────────────────────────────────────
//
// __vspk.invoke(cmd, args?) → Promise<result>
//
//   IPC bidireccional real: POST http://127.0.0.1:<puerto>/invoke
//   La respuesta llega directamente en el await — sin postMessage de vuelta,
//   sin eval_tx, sin event loop intermedio.
//
//   Comandos: setTitle, close, dialog, notify, clipboardRead, clipboardWrite,
//             watch, watchStop, fetch, env, readFile, writeFile, exists, readDir,
//             toggleFullscreen, openDevtools, confirmClose, cancelClose, emit

window.__vspk = {{

    // ── Núcleo IPC — fetch() real al servidor HTTP local ─────────────────────
    invoke: function(cmd, args) {{
        return fetch(
            'http://127.0.0.1:' + window.__vspk_ipc_port + '/invoke',
            {{
                method:  'POST',
                headers: {{ 'Content-Type': 'application/json' }},
                body:    JSON.stringify(Object.assign({{ cmd: cmd }}, args || {{}}))
            }}
        ).then(function(r) {{
            return r.json();
        }}).then(function(d) {{
            if (d.ok === false) {{ throw new Error(d.error || 'IPC error'); }}
            return d.result !== undefined ? d.result : d;
        }});
    }},

    // ── Aliases de conveniencia ───────────────────────────────────────────────
    setTitle:     function(t)            {{ return __vspk.invoke('setTitle',      {{ value: t }}); }},
    close:        function()             {{ window.ipc.postMessage('{{"cmd":"close"}}'); }},
    notify:       function(title, body)  {{ return __vspk.invoke('notify',        {{ title: title, body: body }}); }},
    confirmClose: function()             {{ window.ipc.postMessage('{{"cmd":"confirmClose"}}'); }},
    cancelClose:  function()             {{ window.ipc.postMessage('{{"cmd":"cancelClose"}}'); }},

    clipboard: {{
        write: function(text) {{ return __vspk.invoke('clipboardWrite', {{ text: text }}); }},
        read:  function()     {{ return __vspk.invoke('clipboardRead'); }},
    }},

    // fetch nativo sin restricciones CORS
    // opts: {{ method, headers, body, timeout, redirect }}
    fetch: function(url, opts) {{
        opts = opts || {{}};
        var args = {{
            url:      url,
            method:   opts.method   || 'GET',
            headers:  opts.headers  || {{}},
            timeout:  opts.timeout  || 15,
            redirect: opts.redirect || 'follow',
        }};
        if (opts.body != null) {{
            args.body = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
        }}
        return __vspk.invoke('fetch', args);
    }},

    dialog:    function(opts)                {{ return __vspk.invoke('dialog',    opts); }},
    watchStop: function(id)                  {{ return __vspk.invoke('watchStop', {{ watchId: id }}); }},
    env:       function(key)                 {{ return __vspk.invoke('env',       key ? {{ key: key }} : {{}}); }},
    readFile:  function(path, enc)           {{ return __vspk.invoke('readFile',  {{ path: path, encoding: enc || 'utf8' }}); }},
    writeFile: function(path, data, enc)     {{ return __vspk.invoke('writeFile', {{ path: path, data: data, encoding: enc || 'utf8' }}); }},
    exists:    function(path)                {{ return __vspk.invoke('exists',    {{ path: path }}); }},
    readDir:   function(path)                {{ return __vspk.invoke('readDir',   {{ path: path }}); }},
    emit:      function(event, payload)      {{ return __vspk.invoke('emit',      {{ event: event, payload: payload }}); }},

    // watch: push desde Rust — sigue usando postMessage porque es un evento async
    // que Rust emite cuando el archivo cambia, no una respuesta a una petición.
    watch: function(path, cb) {{
        var id = ++window.__vspk._cbId;
        window.__vspk._cbs[id] = cb;
        __vspk.invoke('watch', {{ path: path, __cb: id }});
        return id;
    }},

    _cbId: 0,
    _cbs:  {{}}
}};

// ── Eventos push de Rust → JS (watch, on_close:confirm) ──────────────────────
// Solo se usa para eventos que Rust inicia (no respuestas a peticiones).
window.addEventListener('message', function(e) {{
    var d = e.data;

    // Notificación de cambio de archivo (watch)
    if (d && d.__vspk_reply != null) {{
        var cb = window.__vspk._cbs[d.__vspk_reply];
        if (cb) {{
            if (!d.__watch_keep) delete window.__vspk._cbs[d.__vspk_reply];
            cb(d.result);
        }}
    }}

    // on_close: confirm — Rust pide permiso para cerrar
    if (d && d.__vspk_wm === 'closeRequested') {{
        window.dispatchEvent(new CustomEvent('vspk:closeRequested'));
    }}
}});

// ── WebSocket — canal bidireccional con procesos externos ────────────────────
// window.__vspk_ws_port contiene el puerto del servidor WS de vspk.
// __vspk.ws() devuelve una Promise<WebSocket> ya conectado.
// Uso:
//   const ws = await __vspk.ws();
//   ws.send(JSON.stringify({{ cmd: 'eval', js: 'alert("hola")' }}));
//   ws.onmessage = e => console.log(JSON.parse(e.data));
(function() {{
    var _ws = null;
    var _pending = [];

    window.__vspk.ws = function() {{
        return new Promise(function(resolve, reject) {{
            if (_ws && _ws.readyState === 1) {{ resolve(_ws); return; }}
            if (_ws && _ws.readyState === 0) {{
                _pending.push({{ resolve: resolve, reject: reject }});
                return;
            }}
            _ws = new WebSocket('ws://127.0.0.1:' + window.__vspk_ws_port);
            _pending.push({{ resolve: resolve, reject: reject }});
            _ws.onopen  = function() {{
                _pending.forEach(function(p) {{ p.resolve(_ws); }});
                _pending = [];
            }};
            _ws.onerror = function(e) {{
                _pending.forEach(function(p) {{ p.reject(e); }});
                _pending = [];
                _ws = null;
            }};
            _ws.onclose = function() {{ _ws = null; }};
        }});
    }};

    // Shorthand: __vspk.wsSend(msg) — conecta si no está conectado
    window.__vspk.wsSend = function(msg) {{
        return window.__vspk.ws().then(function(ws) {{
            ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
        }});
    }};
}})();

// ── F11 / F12 — fire-and-forget al ipc_handler de wry ────────────────────────
document.addEventListener('keydown', function(e) {{
    if (e.key === 'F11') {{
        e.preventDefault();
        window.ipc.postMessage(JSON.stringify({{ cmd: 'toggleFullscreen' }}));
    }}
    if (e.key === 'F12') {{
        e.preventDefault();
        window.ipc.postMessage(JSON.stringify({{ cmd: 'openDevtools' }}));
    }}
}});
"#, ipc_port = ipc_port, ws_port = ws_port, dialogs_js = dialogs_js)
}

// ── Lanzar ventana ────────────────────────────────────────────────────────────


// ── Icono de ventana ──────────────────────────────────────────────────────────

fn load_icon(path: &std::path::Path) -> Option<tao::window::Icon> {
    let bytes = std::fs::read(path).ok()?;
    // Si es .ico, extraer la imagen más grande embebida (igual que emitter_gui_rs)
    let payload: &[u8] = if bytes.len() > 6
        && bytes[0] == 0 && bytes[1] == 0
        && bytes[2] == 1 && bytes[3] == 0
    {
        let n = u16::from_le_bytes([bytes[4], bytes[5]]) as usize;
        let mut best_off = 0usize;
        let mut best_sz  = 0usize;
        for i in 0..n {
            let b = 6 + i * 16;
            if b + 16 > bytes.len() { break; }
            let sz  = u32::from_le_bytes(bytes[b+8..b+12].try_into().unwrap_or([0;4])) as usize;
            let off = u32::from_le_bytes(bytes[b+12..b+16].try_into().unwrap_or([0;4])) as usize;
            if sz > best_sz && off + sz <= bytes.len() { best_sz = sz; best_off = off; }
        }
        if best_sz > 0 { &bytes[best_off..best_off + best_sz] } else { &bytes }
    } else {
        &bytes
    };
    let img = image::load_from_memory(payload)
        .or_else(|_| image::load_from_memory(&bytes))
        .ok()?
        .into_rgba8();
    let (w, h) = img.dimensions();
    tao::window::Icon::from_rgba(img.into_raw(), w, h).ok()
}

fn find_icon(spk_dir: &std::path::Path, base: &str) -> Option<std::path::PathBuf> {
    // Candidatos por nombre exacto del archivo
    let mut candidates: Vec<std::path::PathBuf> = vec![
        spk_dir.join(format!("{}.png", base)),
        spk_dir.join(format!("{}.ico", base)),
    ];
    // Si el nombre tiene guiones (ej. "demo-gui"), probar también el prefijo
    // antes del primer guion (ej. "demo") — cubre el caso demo-gui.htv → demo.ico
    if let Some(prefix) = base.split('-').next() {
        if prefix != base {
            candidates.push(spk_dir.join(format!("{}.png", prefix)));
            candidates.push(spk_dir.join(format!("{}.ico", prefix)));
        }
    }
    // Nombres genéricos de icono en la carpeta del proyecto
    candidates.push(spk_dir.join("icon.png"));
    candidates.push(spk_dir.join("icon.ico"));
    candidates.push(spk_dir.join("favicon.png"));
    candidates.push(spk_dir.join("favicon.ico"));
    // Fallback: vspk.ico / vspk.png junto al ejecutable
    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            candidates.push(exe_dir.join("vspk.ico"));
            candidates.push(exe_dir.join("vspk.png"));
        }
    }
    candidates.into_iter().find(|p| p.exists())
}


/// Detecta si el .spk usa load_server{}, server_push{} o bun{} — necesita sidecar Bun
fn needs_bun_backend(src: &str) -> bool {
    let re_load   = regex_match(src, r"^\s*load_server\s*\{");
    let re_push   = regex_match(src, r"^\s*server_push");
    let re_bun    = regex_match(src, r"^\s*bun\s*\{");
    let re_python = regex_match(src, r"^\s*python\s*\{");
    re_load || re_push || re_bun || re_python
}

/// Como needs_bun_backend pero recorre imports recursivamente.
/// Detecta bun{} aunque esté en un módulo importado, no solo en el archivo raíz.
fn needs_bun_backend_recursive(src: &str, spk_dir: &std::path::Path, depth: u32) -> bool {
    if depth > 8 { return false; } // evitar ciclos / imports muy profundos

    if needs_bun_backend(src) { return true; }

    for line in src.lines() {
        let line = line.trim();
        if !line.starts_with("import ") { continue; }

        // import "modulo" → modulo
        let module = line
            .trim_start_matches("import")
            .trim()
            .trim_matches('"')
            .trim_matches('\'');

        // Solo imports locales (sin / ni ..), no stdlib
        if module.contains('/') || module.contains('\\') || module.contains("..") {
            continue;
        }

        let module_path = spk_dir.join(format!("{}.spk", module));
        if let Ok(module_src) = std::fs::read_to_string(&module_path) {
            if needs_bun_backend_recursive(&module_src, spk_dir, depth + 1) {
                return true;
            }
        }
    }

    false
}

fn regex_match(src: &str, pattern: &str) -> bool {
    src.lines().any(|l| {
        let l = l.trim();
        match pattern {
            r"^\s*load_server\s*\{" => l.starts_with("load_server") && l.contains('{'),
            r"^\s*server_push"    => l.starts_with("server_push"),
            r"^\s*bun\s*\{"         => l.starts_with("bun") && (l == "bun {" || l == "bun{" || l.starts_with("bun {")),
            r"^\s*python\s*\{"      => l.starts_with("python") && (l == "python {" || l == "python{" || l.starts_with("python {") || l.starts_with("python{")),
            _ => false,
        }
    })
}



/// Lanza `spork --run-ws <archivo>` como sidecar WS.
/// Lee stderr buscando "WS_PORT=<n>"; sigue drenando para que el pipe no se bloquee.
fn launch_ws_sidecar(
    spork:    &std::path::Path,
    spk_file: &std::path::Path,
) -> Option<(u16, std::process::Child)> {
    use std::io::{BufRead, BufReader};
    use std::sync::mpsc;

    let vspk_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|p| p.to_path_buf()))
        .unwrap_or_default();

    #[cfg(windows)]
    let mut child = {
        use std::os::windows::process::CommandExt;
        std::process::Command::new(spork)
            .arg("--run-ws")
            .arg(spk_file)
            .env("VSPK_DIR", &vspk_dir)
            .current_dir(spk_file.parent().unwrap_or(std::path::Path::new(".")))
            .stderr(std::process::Stdio::piped())
            .stdout(std::process::Stdio::inherit())
            .creation_flags(0x08000000)
            .spawn()
            .ok()?
    };
    #[cfg(not(windows))]
    let mut child = std::process::Command::new(spork)
        .arg("--run-ws")
        .arg(spk_file)
        .env("VSPK_DIR", &vspk_dir)
        .current_dir(spk_file.parent().unwrap_or(std::path::Path::new(".")))
        .stderr(std::process::Stdio::piped())
        .stdout(std::process::Stdio::inherit())
        .spawn()
        .ok()?;

    let stderr = child.stderr.take()?;
    let (tx, rx) = mpsc::channel::<u16>();
    std::thread::spawn(move || {
        let reader = BufReader::new(stderr);
        let mut sent = false;
        for line in reader.lines() {
            let Ok(line) = line else { break };
            if !sent {
                if let Some(rest) = line.strip_prefix("WS_PORT=") {
                    if let Ok(p) = rest.trim().parse::<u16>() {
                        let _ = tx.send(p);
                        sent = true;
                        continue;
                    }
                }
                if !line.trim().is_empty() {
                    eprintln!("[spork-ws] {}", line);
                }
            }
        }
    });
    match rx.recv_timeout(std::time::Duration::from_secs(10)) {
        Ok(port) if port > 0 => Some((port, child)),
        _ => { let _ = child.kill(); None }
    }
}

fn launch_url(url: String, title: &str, width: u32, height: u32, devtools: bool) -> wry::Result<()> {
    let event_loop = EventLoopBuilder::<()>::with_user_event().build();

    let window = WindowBuilder::new()
        .with_title(title)
        .with_inner_size(LogicalSize::new(width, height))
        .build(&event_loop)
        .unwrap();

    let _wv2_dir = std::env::var("LOCALAPPDATA")
        .ok()
        .map(|p| std::path::PathBuf::from(p).join("vspk").join("WebView2"));
    // Bypass CORS y deshabilitar tracking prevention en WebView2.
    // WebView2 lee WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS al crear el environment.
    #[cfg(target_os = "windows")]
    std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
        "--disable-web-security --allow-running-insecure-content \
         --disable-features=IsolateOrigins,site-per-process,msEdgeTrackingPrevention");
    let mut web_ctx = wry::WebContext::new(_wv2_dir);

    let webview = WebViewBuilder::new_with_web_context(&mut web_ctx)
        .with_devtools(devtools)
        .with_permission_handler(|kind| {
            use wry::{PermissionKind, PermissionResponse};
            match kind {
                PermissionKind::Camera | PermissionKind::Microphone => PermissionResponse::Allow,
                _ => PermissionResponse::Default,
            }
        })
        .with_url(&url)
        .build_any(&window)?;

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        match event {
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => {
                *control_flow = ControlFlow::Exit;
            }
            Event::UserEvent(_) => {}
            _ => {}
        }
        let _ = &webview;
    });
}

/// Limpieza al cerrar: matar sidecar WS si existe.
fn do_close(ws_child_kill: &Arc<Mutex<Option<std::process::Child>>>) {
    if let Ok(mut guard) = ws_child_kill.lock() {
        if let Some(ref mut child) = *guard {
            let _ = child.kill();
        }
    }
}

/// vspk no tiene consola (windows_subsystem): un error de compilación en stderr no lo ve nadie y parece que "no abre".
/// Se muestra en una ventana propia con el mensaje.
fn show_error_window(msg: &str, file: &std::path::Path) -> wry::Result<()> {
    eprintln!("[vspk] {}", msg);
    let esc = |t: &str| t.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
    let name = file.file_name().and_then(|n| n.to_str()).unwrap_or("archivo");
    let html = format!(
        "<!DOCTYPE html><html><head><meta charset=\"UTF-8\"><title>vspk - error</title><style>body{{font-family:system-ui,sans-serif;background:#1e1e24;color:#eee;margin:24px}}h2{{color:#ff6b6b;margin-top:0}}pre{{white-space:pre-wrap;background:#111;padding:14px;border-radius:8px;font-size:13px}}</style></head><body><h2>No se pudo abrir {}</h2><pre>{}</pre></body></html>",
        esc(name), esc(msg)
    );
    let cfg = WinConfig {
        title: "vspk - error".into(),
        width: 820,
        height: 520,
        spk_dir: file.parent().map(|p| p.to_path_buf()).unwrap_or_default(),
        icon_path: None,
        ..Default::default()
    };
    launch_window(html, cfg, None)
}

fn launch_window(mut html: String, mut cfg: WinConfig, spk_file: Option<&std::path::Path>) -> wry::Result<()> {
    // --devtools desde línea de comandos sobrescribe el frontmatter
    if std::env::args().any(|a| a == "--devtools") { cfg.devtools = true; }

    // ── Sidecar WS para load_server{}/server_push{}/bun{} ──────────────────
    let ws_child_kill: std::sync::Arc<std::sync::Mutex<Option<std::process::Child>>>
        = std::sync::Arc::new(std::sync::Mutex::new(None));
    if let Some(spk) = spk_file {
        let src = std::fs::read_to_string(spk).unwrap_or_default();
        let spk_dir_for_bun = spk.parent().unwrap_or(std::path::Path::new("."));
        if needs_bun_backend_recursive(&src, spk_dir_for_bun, 0) {
            match find_spork() {
                Ok(spork) => {
                    match launch_ws_sidecar(&spork, spk) {
                        Some((ws_port, child)) => {
                            eprintln!("[vspk] Backend WS activo en puerto {}", ws_port);
                            *ws_child_kill.lock().unwrap() = Some(child);
                            html = html.replace("59999", &ws_port.to_string());
                        }
                        None => {
                            eprintln!("[vspk] Advertencia: no se pudo arrancar el backend WS");
                        }
                    }
                }
                Err(e) => eprintln!("[vspk] Advertencia: {e}"),
            }
        }
    }

    let bridge_port = parse_bridge_port(&html);
    let html_bytes = Arc::new(html.into_bytes());
    let port = start_asset_server(cfg.spk_dir.clone(), html_bytes, bridge_port, cfg.icon_path.clone());

    let event_loop = EventLoopBuilder::<()>::with_user_event().build();

    let mut wb = WindowBuilder::new()
        .with_title(&cfg.title)
        .with_inner_size(LogicalSize::new(cfg.width, cfg.height))
        .with_decorations(!cfg.frameless)
        .with_always_on_top(cfg.always_on_top)
        .with_transparent(cfg.transparent);

    if let Some(ref icon_path) = cfg.icon_path {
        if let Some(icon) = load_icon(icon_path) {
            wb = wb.with_window_icon(Some(icon));
        }
    }

    if cfg.min_width > 0 || cfg.min_height > 0 {
        wb = wb.with_min_inner_size(LogicalSize::new(cfg.min_width, cfg.min_height));
    }
    if let (Some(x), Some(y)) = (cfg.x, cfg.y) {
        wb = wb.with_position(tao::dpi::LogicalPosition::new(x, y));
    }
    if cfg.fullscreen {
        wb = wb.with_fullscreen(Some(tao::window::Fullscreen::Borderless(None)));
    }

    let window = wb.build(&event_loop).unwrap();

    let on_close        = cfg.on_close.clone();
    let should_close    = Arc::new(Mutex::new(false));
    let sc_ipc          = should_close.clone();
    let is_fullscreen   = Arc::new(Mutex::new(cfg.fullscreen));
    let is_fs_ipc       = is_fullscreen.clone();
    // Canal de señales de cierre — capacidad 1, try_send no bloquea
    let (close_tx, close_rx) = std::sync::mpsc::sync_channel::<vspk_api::CloseSignal>(1);
    let close_tx_ipc    = close_tx.clone();
    let (eval_tx, eval_rx) = std::sync::mpsc::channel::<String>();
    // Menú nativo (muda): la página manda el árbol de menús por IPC y el bucle de eventos lo construye
    // (los menús de muda no son Send: tienen que crearse en el hilo del bucle).
    let (menu_tx, menu_rx) = std::sync::mpsc::channel::<Value>();
    let menu_tx_ipc   = menu_tx.clone();
    let proxy         = event_loop.create_proxy();
    let proxy_ipc     = proxy.clone();
    let eval_tx_ipc   = eval_tx.clone();
    let ws_child_kill = ws_child_kill.clone();

    let watchers: Arc<Mutex<std::collections::HashMap<u64, notify::RecommendedWatcher>>>
        = Arc::new(Mutex::new(std::collections::HashMap::new()));

    // ── Servidor IPC — canal genérico para cualquier lenguaje ─────────────────
    // Arranca el socket /tmp/vspk.sock (Unix) o \\.\pipe\vspk (Windows).
    // Cualquier proceso externo (Python, Ruby, YaBasic, etc.) puede:
    //   - Mandar comandos a la ventana (send, broadcast, move, resize...)
    //   - Recibir eventos emitidos desde el JS via cmd:"emit"
    let ipc_registry = vspk_ipc::new_registry();
    let ipc_channels = vspk_ipc::new_notify_channels();
    let ipc_channels_emit = ipc_channels.clone();
    vspk_ipc::start_server(ipc_registry, ipc_channels, eval_tx.clone());

    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|p| p.to_path_buf()))
        .unwrap_or_default();

    // ── Servidor HTTP IPC — canal bidireccional real JS ↔ Rust ──────────────
    // Puerto aleatorio en 127.0.0.1 — se inyecta en el JS como __vspk_ipc_port.
    // Comandos de ventana van por eval_tx; todo lo demás resuelve aquí directamente.
    // ── Servidor WebSocket bidireccional ──────────────────────────────────
    // Puerto aleatorio — inyectado en JS como window.__vspk_ws_port.
    // Clientes externos (Python, Go, C) se conectan aquí en lugar del socket.
    let ws_clients   = vspk_api::new_ws_clients();
    let ws_port      = vspk_api::start_ws_server(
        eval_tx.clone(),
        ws_clients.clone(),
        ipc_channels_emit.clone(),
    );

    let ipc_http_cfg = vspk_api::IpcServerConfig {
        eval_tx:         eval_tx.clone(),
        exe_dir:         exe_dir.clone(),
        watchers:        watchers.clone(),
        close_tx:        close_tx.clone(),
        ipc_emit:        ipc_channels_emit.clone(),
        should_close:    should_close.clone(),
        is_fullscreen:   is_fullscreen.clone(),
        devtools_enabled: cfg.devtools,
        ws_clients:      ws_clients.clone(),
    };
    let ipc_http_port = vspk_api::start_ipc_http_server(ipc_http_cfg);

    let init_script = make_init_script(ipc_http_port, ws_port);
    // Avisa a la página de que este vspk sabe poner el menú nativo (ver nativemenu.rs)
    // VSPK_NO_NATIVE_MENU=1 desactiva el menú nativo (la página usa su barra HTML de siempre)
    let init_script = if std::env::var("VSPK_NO_NATIVE_MENU").is_ok() {
        init_script
    } else {
        format!("{init_script}\nwindow.__vspk_native_menu_ok = true;\n")
    };
    // Directorio de datos de WebView2 — AppData\Local\vspk\WebView2
    // Evita que wry cree "vspk.exe.WebView2" junto al ejecutable.
    let _wv2_dir = std::env::var("LOCALAPPDATA")
        .ok()
        .map(|p| std::path::PathBuf::from(p).join("vspk").join("WebView2"));
    // Bypass CORS y deshabilitar tracking prevention en WebView2.
    // WebView2 lee WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS al crear el environment.
    #[cfg(target_os = "windows")]
    std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
        "--disable-web-security --allow-running-insecure-content \
         --disable-features=IsolateOrigins,site-per-process,msEdgeTrackingPrevention");
    let mut web_ctx = wry::WebContext::new(_wv2_dir);

    let devtools_enabled = cfg.devtools;

    let webview = WebViewBuilder::new_with_web_context(&mut web_ctx)
        .with_devtools(cfg.devtools)
        .with_initialization_script(&init_script)
        .with_ipc_handler(move |msg| {
            // El IPC HTTP server maneja todo invoke() bidireccional.
            // Este handler solo recibe comandos de ventana fire-and-forget
            // (F11, F12, on_close confirm/cancel) — sin respuesta al JS.
            let Ok(v) = serde_json::from_str::<Value>(msg.body()) else { return; };
            match v["cmd"].as_str().unwrap_or("") {
                "close" => {
                    *sc_ipc.lock().unwrap() = true;
                }
                "setMenu" => {
                    let _ = menu_tx_ipc.send(v["menu"].clone());
                    let _ = proxy_ipc.send_event(());   // despierta el bucle de eventos
                }
                "confirmClose" => {
                    let _ = close_tx_ipc.try_send(vspk_api::CloseSignal::Confirm);
                }
                "cancelClose" => {
                    let _ = close_tx_ipc.try_send(vspk_api::CloseSignal::Cancel);
                }
                "toggleFullscreen" => {
                    let mut fs = is_fs_ipc.lock().unwrap();
                    *fs = !*fs;
                    let _ = eval_tx_ipc.send(format!("window.__vspk_fs_req = {};", *fs));
                }
                "openDevtools" => {
                    if devtools_enabled {
                        let _ = eval_tx_ipc.send("window.__vspk_devtools_req = true;".into());
                    }
                }
                _ => {}
            }
        })
        .with_permission_handler(|kind| {
            use wry::{PermissionKind, PermissionResponse};
            match kind {
                PermissionKind::Camera | PermissionKind::Microphone => PermissionResponse::Allow,
                _ => PermissionResponse::Default,
            }
        })
        .with_url(&format!("http://127.0.0.1:{}/", port))
        .build_any(&window)?;

    // Clic en un elemento del menú nativo → la página ejecuta el callback del botón original
    {
        let eval_tx_menu = Mutex::new(eval_tx.clone());
        let proxy_menu   = Mutex::new(proxy.clone());
        muda::MenuEvent::set_event_handler(Some(move |e: muda::MenuEvent| {
            let id = serde_json::to_string(&e.id.0).unwrap_or_default();
            let _ = eval_tx_menu.lock().unwrap().send(format!("window.__vspk_menu_click&&window.__vspk_menu_click({id})"));
            let _ = proxy_menu.lock().unwrap().send_event(());
        }));
    }
    let mut native_menu: Option<muda::Menu> = None;

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::WaitUntil(std::time::Instant::now() + std::time::Duration::from_millis(20));

        let _ = &native_menu;

        // ── Menú nativo pedido por la página ──────────────────────────────
        while let Ok(spec) = menu_rx.try_recv() {
            eprintln!("[vspk] menú nativo: la página envió {} menús", spec.as_array().map(|a| a.len()).unwrap_or(0));
            if let Some(m) = nativemenu::build(&spec) {
                if nativemenu::attach(&m, &window) {
                    eprintln!("[vspk] menú nativo: enganchado a la ventana");
                    native_menu = Some(m);   // el menú debe seguir vivo mientras exista la ventana
                    let _ = webview.evaluate_script("window.__vspk_menu_ok&&window.__vspk_menu_ok()");
                } else {
                    eprintln!("[vspk] menú nativo: no se pudo enganchar (se queda la barra HTML)");
                }
            }
        }

        // ── Despachar JS pendiente hacia el WebView ───────────────────────
        while let Ok(js) = eval_rx.try_recv() {
            if js.contains("__vspk_fs_req") {
                let fs = *is_fullscreen.lock().unwrap();
                if fs {
                    window.set_fullscreen(Some(tao::window::Fullscreen::Borderless(None)));
                } else {
                    window.set_fullscreen(None);
                }
            } else if js.contains("__vspk_devtools_req") {
                webview.open_devtools();
            } else if let Some(rest) = js.strip_prefix("document.title = ") {
                // __vspk.setTitle(): además de document.title, cambia el título real de la ventana.
                let lit = rest.trim_end().trim_end_matches(';');
                if let Ok(t) = serde_json::from_str::<String>(lit) {
                    window.set_title(&t);
                }
                let _ = webview.evaluate_script(&js);
            } else {
                let _ = webview.evaluate_script(&js);
            }
        }

        // ── Cierre por __vspk.close() desde JS ───────────────────────────
        if *should_close.lock().unwrap() {
            do_close(&ws_child_kill);
            *control_flow = ControlFlow::Exit;
            return;
        }

        // ── Señal de cierre desde close_rx (confirmClose / cancelClose) ──
        if let Ok(signal) = close_rx.try_recv() {
            if let vspk_api::CloseSignal::Confirm = signal {
                do_close(&ws_child_kill);
                *control_flow = ControlFlow::Exit;
                return;
            }
            // Cancel: no hacer nada — la ventana sigue abierta
        }

        // ── Botón X de la ventana ─────────────────────────────────────────
        if let Event::WindowEvent { event: WindowEvent::CloseRequested, .. } = event {
            match on_close.trim() {
                "hide" => {
                    window.set_visible(false);
                }
                "minimize" => {
                    window.set_minimized(true);
                }
                // El JS recibe vspk:closeRequested y llama confirmClose/cancelClose
                "confirm" => {
                    let _ = eval_tx.send(
                        "window.postMessage({__vspk_wm:'closeRequested'},'*')".to_string()
                    );
                }
                cmd if cmd.starts_with("exec:") => {
                    let shell_cmd = cmd.trim_start_matches("exec:").trim().to_string();
                    if !shell_cmd.is_empty() {
                        #[cfg(windows)]
                        let _ = std::process::Command::new("cmd")
                            .args(["/C", &shell_cmd])
                            .spawn();
                        #[cfg(not(windows))]
                        let _ = std::process::Command::new("sh")
                            .args(["-c", &shell_cmd])
                            .spawn();
                    }
                    do_close(&ws_child_kill);
                    *control_flow = ControlFlow::Exit;
                }
                _ => {
                    do_close(&ws_child_kill);
                    *control_flow = ControlFlow::Exit;
                }
            }
        }
    })
}

// ── HTX terminal web ──────────────────────────────────────────────────────────


fn extract_script_body(html: &str) -> Option<String> {
    // Buscar el último <script> sin atributo src y extraer su contenido.
    let lower = html.to_lowercase();
    let mut last_start = None;
    let mut search_from = 0usize;
    while let Some(pos) = lower[search_from..].find("<script") {
        let abs_pos = search_from + pos;
        let after = lower[abs_pos + 7..].trim_start_matches(|c: char| c == ' ' || c == '\t');
        if after.starts_with('>') || after.starts_with('\n') || after.starts_with('\r') {
            last_start = Some(abs_pos);
        }
        search_from = abs_pos + 7;
    }
    let tag_pos    = last_start?;
    let body_start = html[tag_pos..].find('>')? + tag_pos + 1;
    let body_end   = html[body_start..].find("</script>")? + body_start;
    let js = html[body_start..body_end].trim();
    if js.is_empty() { return None; }

    // Eliminar __input de sporkc (busca getElementById('app') que no existe en xterm).
    // Nuestro polyfill window.__input lo reemplaza con xterm.
    let js = strip_fn_def(js, "__input");
    // Eliminar __render (no-op en consola, puede fallar si accede al DOM)
    let js = strip_fn_def(&js, "__render");

    Some(js.trim().to_string())
}

/// Elimina la definición top-level `function <name>(...) { ... }` del JS.
fn strip_fn_def(js: &str, name: &str) -> String {
    let marker = format!("function {}(", name);
    let Some(start) = js.find(&marker) else { return js.to_string(); };
    let real_start = js[..start].rfind(|c: char| !c.is_whitespace())
        .map(|p| p + 1)
        .unwrap_or(start);
    let Some(brace_rel) = js[start..].find('{') else { return js.to_string(); };
    let brace_pos = start + brace_rel;
    let mut depth = 0usize;
    let mut end = brace_pos;
    for (i, ch) in js[brace_pos..].char_indices() {
        match ch {
            '{' => depth += 1,
            '}' => {
                depth -= 1;
                if depth == 0 { end = brace_pos + i + 1; break; }
            }
            _ => {}
        }
    }
    format!("{}{}", &js[..real_start], &js[end..])
}




// ── main ──────────────────────────────────────────────────────────────────────

fn main() -> wry::Result<()> {
    #[cfg(windows)]
    unsafe {
        // Adjuntar a la consola del padre si existe (ej. PowerShell).
        // Sin AllocConsole: si no hay padre con consola no se crea ventana cmd.
        winapi::um::wincon::AttachConsole(winapi::um::wincon::ATTACH_PARENT_PROCESS);
    }

    // Deshabilitar Tracking Prevention de Edge/WebView2 — bloquea fetch() y storage
    // en 127.0.0.1, lo que impide que librerías WASM como OpenCV carguen correctamente.
    // NOTA: En WebView2 Runtime ≥150, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS es ignorado
    // en hosts elevados. wry 0.57+ lo pasa via ICoreWebView2EnvironmentOptions internamente.
    // No añadir --remote-debugging-port aquí; open_devtools() funciona solo con el feature "devtools".
    std::env::set_var(
        "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
        "--disable-features=msTrackingPrevention",
    );

    let args: Vec<String> = std::env::args().collect();
    // Limpiar el primer argumento: quitar comillas y prefijo \?\ de Windows
    let arg1_owned = args.get(1)
        .map(|s| {
            let s = s.trim_matches('"').to_string();
            // Prefijo UNC extendido que canonicalize añade en Windows
            if s.starts_with(r"\?") { s[4..].to_string() } else { s }
        })
        .unwrap_or_default();
    let arg1 = arg1_owned.as_str();
    let arg1_lower = arg1.to_lowercase();

    // ── vspk archivo.htx — app CLI ───────────────────────────────────────────────
    // Sin flags  → spork run en ventana cmd (comportamiento por defecto)
    // Con --v    → compilar a HTML y abrir en ventana vspk (modo vista web)

    // ── vspk archivo.php — app PHP (lanza php sin consola) ─────────────────────
    if arg1_lower.ends_with(".php") {
        let php_path = std::path::Path::new(arg1);
        if !php_path.exists() {
            eprintln!("[vspk] No encontrado: {}", arg1);
            std::process::exit(1);
        }
        let php_abs = std::fs::canonicalize(php_path)
            .unwrap_or_else(|_| std::env::current_dir().unwrap_or_default().join(php_path));
        let php_dir = php_abs.parent().unwrap_or(std::path::Path::new("."));

        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            let _ = std::process::Command::new("php")
                .arg(&php_abs)
                .current_dir(php_dir)
                .creation_flags(0x08000000) // CREATE_NO_WINDOW
                .spawn();
        }
        #[cfg(not(windows))]
        {
            let _ = std::process::Command::new("php")
                .arg(&php_abs)
                .current_dir(php_dir)
                .spawn();
        }
        std::process::exit(0);
    }

    // ── vspk archivo.wsk — paquete distribuible (también .wax, el nombre anterior) ──────────────────────────────
    if arg1_lower.ends_with(".wsk") || arg1_lower.ends_with(".wax") {
        let wax_path = std::path::Path::new(arg1);
        if !wax_path.exists() {
            eprintln!("[vspk] No encontrado: {}", arg1);
            std::process::exit(1);
        }
        let wax_abs = std::fs::canonicalize(wax_path)
            .unwrap_or_else(|_| std::env::current_dir().unwrap_or_default().join(wax_path));
        run_wax(&wax_abs);
        std::process::exit(0);
    }

    // ── vspk build …  →  ahora lo hace spork.exe ─────────────────────────────
    if args.len() >= 2 && args[1] == "build" {
        eprintln!("[vspk] El empaquetado se hace con spork.exe:  spork pack <archivo.spk|.htv|.htx>   (genera .wsk)");
        std::process::exit(1);
    }

    if arg1_lower.ends_with(".htx") {
        let htx_path = std::path::Path::new(arg1);
        if !htx_path.exists() {
            eprintln!("[vspk] No encontrado: {}", arg1);
            std::process::exit(1);
        }
        let htx_abs = {
            let p = std::fs::canonicalize(htx_path)
                .unwrap_or_else(|_| std::env::current_dir().unwrap_or_default().join(htx_path));
            let s = p.to_string_lossy().into_owned();
            let s = if s.starts_with(r"\\?\") { s[4..].to_string() } else { s };
            std::path::PathBuf::from(s)
        };
        let _htx_dir = htx_abs.parent().unwrap_or(std::path::Path::new("."));

        let title  = args.iter().find(|a| a.starts_with("--title="))
            .map(|a| a.trim_start_matches("--title=").to_string())
            .unwrap_or_else(|| htx_abs.file_stem()
                .and_then(|s| s.to_str()).unwrap_or("vspk").to_string());
        let width  = args.iter().find(|a| a.starts_with("--width="))
            .and_then(|a| a.trim_start_matches("--width=").parse::<u32>().ok())
            .unwrap_or(900);
        let height = args.iter().find(|a| a.starts_with("--height="))
            .and_then(|a| a.trim_start_matches("--height=").parse::<u32>().ok())
            .unwrap_or(600);

        // HTX → PTY nativa via htx_pty
        launch_htx_pty(&htx_abs, &title, width, height);
        return Ok(());
    }

    // ── vspk archivo.htv / archivo.html ────────────────────────────────────────
    // .htv y .html → ventana nativa directa (wry).
    // .spk con import "gui" → compilar a HTML → ventana nativa.
    let file_arg = args.get(1).filter(|a| {
        a.ends_with(".htv") || a.ends_with(".html") || a.ends_with(".htm")
    });

    if let Some(file) = file_arg {
        let spk_path = std::path::Path::new(file);
        if !spk_path.exists() {
            eprintln!("[vspk] No encontrado: {}", file);
            std::process::exit(1);
        }

        match compile_to_html(spk_path) {
            Ok((mut html, mut cfg)) => {
                // --devtools desde CLI sobrescribe el frontmatter
                if args.iter().any(|a| a == "--devtools") { cfg.devtools = true; }

                // Args extra (args[2], args[3], ...) → window.__vspk_args
                // Resolvemos rutas absolutas para que readFile funcione desde cualquier cwd
                let extra_args: Vec<String> = args.iter().skip(2)
                    .filter(|a| !a.starts_with("--"))
                    .map(|a| {
                        let p = std::path::Path::new(a.as_str());
                        if p.exists() {
                            std::fs::canonicalize(p)
                                .map(|abs| {
                                    let s = abs.to_string_lossy().into_owned();
                                    if s.starts_with(r"\\?\") { s[4..].to_string() } else { s }
                                })
                                .unwrap_or_else(|_| a.clone())
                        } else {
                            a.clone()
                        }
                    })
                    .collect();
                if !extra_args.is_empty() {
                    let json_args = extra_args.iter()
                        .map(|a| format!("\"{}\"", a.replace('\\', "\\\\").replace('"', "\\\"")))
                        .collect::<Vec<_>>()
                        .join(", ");
                    let inject = format!(
                        "<script>window.__vspk_args = ['{}', {}];</script>",
                        file, json_args
                    );
                    html = html.replacen("<head>", &format!("<head>{}", inject), 1);
                }

                return launch_window(html, cfg, Some(spk_path));
            }
            Err(e) => {
                return show_error_window(&e, spk_path);
            }
        }
    }

    // ── vspk --config ventana.json ────────────────────────────────────────────
    if args.get(1).map(|a| a == "--config").unwrap_or(false) {
        if let Some(config_file) = args.get(2) {
            if let Ok(text) = std::fs::read_to_string(config_file) {
                if let Ok(v) = serde_json::from_str::<Value>(&text) {
                    if let Some(file) = v["file"].as_str() {
                        let spk_path = std::path::Path::new(file);
                        match compile_to_html(spk_path) {
                            Ok((html, mut cfg)) => {
                                if let Some(t) = v["title"].as_str()        { cfg.title        = t.into(); }
                                if let Some(w) = v["width"].as_u64()         { cfg.width        = w as u32; }
                                if let Some(h) = v["height"].as_u64()        { cfg.height       = h as u32; }
                                if let Some(w) = v["min_width"].as_u64()     { cfg.min_width    = w as u32; }
                                if let Some(h) = v["min_height"].as_u64()    { cfg.min_height   = h as u32; }
                                if let Some(b) = v["fullscreen"].as_bool()   { cfg.fullscreen   = b; }
                                if let Some(b) = v["frameless"].as_bool()    { cfg.frameless    = b; }
                                if let Some(b) = v["always_on_top"].as_bool(){ cfg.always_on_top= b; }
                                if let Some(b) = v["transparent"].as_bool()  { cfg.transparent  = b; }
                                if let Some(b) = v["devtools"].as_bool()     { cfg.devtools     = b; }
                                if let Some(s) = v["on_close"].as_str()      { cfg.on_close     = s.into(); }
                                if let Some(s) = v["icon"].as_str() {
                                    let icon_abs = std::path::Path::new(file)
                                        .parent().unwrap_or(std::path::Path::new("."))
                                        .join(s);
                                    cfg.icon_path = Some(icon_abs);
                                }
                                return launch_window(html, cfg, Some(spk_path));
                            }
                            Err(e) => { eprintln!("[vspk] {}", e); std::process::exit(1); }
                        }
                    }
                }
            }
        }
    }

    // ── vspk archivo.spk — solo si tiene import "gui" ──────────────────────
    // Sin import "gui"/"zero" → ejecutar como script de consola via bun sporkc.js run

    if arg1_lower.ends_with(".spk") {
        let spk_path = std::path::Path::new(arg1);
        if !spk_path.exists() {
            eprintln!("[vspk] No encontrado: {}", arg1);
            std::process::exit(1);
        }

        let src = std::fs::read_to_string(spk_path).unwrap_or_default();

        // Única regla: import "gui" → ventana. Sin él → consola.
        let has_gui = src.lines().any(|l| { let l = l.trim(); l.starts_with("import \"gui\"") || l.starts_with("import \"web\"") });

        let spk_path_abs = std::fs::canonicalize(spk_path)
            .unwrap_or_else(|_| std::env::current_dir().unwrap_or_default().join(spk_path));

        if has_gui {
            // App visual — compilar a HTML y abrir en ventana nativa
            match compile_to_html(&spk_path_abs) {
                Ok((html, mut cfg)) => {
                    if args.iter().any(|a| a == "--devtools") { cfg.devtools = true; }
                    return launch_window(html, cfg, Some(&spk_path_abs));
                }
                Err(e) => {
                    return show_error_window(&e, &spk_path_abs);
                }
            }
        } else {
            // Script de consola — lanzar en PTY nativa vspk
            let title = spk_path_abs
                .file_stem().and_then(|s| s.to_str()).unwrap_or("spork")
                .to_string();
            launch_htx_pty(&spk_path_abs, &title, 900, 600);
            return Ok(());
        }
    }

    // ── vspk http://... o https://... — abrir URL en ventana nativa ──────────
    if arg1.starts_with("http://") || arg1.starts_with("https://") {
        let url   = arg1.to_string();
        let devtools = args.iter().any(|a| a == "--devtools");
        // Tamaño de ventana opcional: --window-size=WxH o --window-size=W,H
        let (w, h) = args.iter()
            .find(|a| a.starts_with("--window-size="))
            .and_then(|a| {
                let v = a.trim_start_matches("--window-size=");
                let parts: Vec<&str> = if v.contains('x') { v.splitn(2,'x').collect() }
                                       else { v.splitn(2,',').collect() };
                if parts.len() == 2 {
                    let w = parts[0].parse::<u32>().ok()?;
                    let h = parts[1].parse::<u32>().ok()?;
                    Some((w, h))
                } else { None }
            })
            .unwrap_or((900, 700));
        let title = args.iter()
            .find(|a| a.starts_with("--title="))
            .map(|a| a.trim_start_matches("--title=").to_string())
            .unwrap_or_else(|| url.clone());
        return launch_url(url, &title, w, h, devtools);
    }

    eprintln!("Uso: vspk archivo.htv          -> ventana nativa");
    eprintln!("     vspk archivo.whtv         -> escritorio");
    eprintln!("     vspk archivo.wsk          -> extraer y ejecutar paquete distribuible");
    eprintln!("     (empaquetar: spork pack <archivo>  -> .wsk)");
    eprintln!("     vspk archivo.htx          -> app CLI (lanza PTY nativa)");
    eprintln!("     vspk archivo.htx --v      -> app CLI abierta como ventana web");
    eprintln!("     vspk archivo.spk          -> ventana GUI (requiere import \"gui\")");
    eprintln!("     vspk http://localhost:PORT -> abrir URL local en ventana nativa");
    eprintln!("     vspk https://url          -> abrir URL en ventana nativa");
    eprintln!();
    eprintln!("by @uno_u_dos  ·  x.com/uno_u_dos  ·  github.com/unoudos");
    std::process::exit(1);
}

// ── WSK — paquete ZIP distribuible (.wsk) ────────────────────────────────────
//
// Estructura del .wsk (ZIP):
//   app.htv / app.htx   → entry point
//   *.wasm              → módulos WASM
//   assets/             → imágenes, audio, datos
//   icon.ico / icon.png → icono de la app
//
// El frontmatter del .htv/.htx hace de manifest (title, width, height, icon...).

/// Extrae un .wsk (ZIP store) en un directorio temporal y lanza la app con vspk.
fn run_wax(wax_abs: &std::path::Path) {
    use std::path::Path;

    let base = wax_abs.file_stem().unwrap_or_default().to_string_lossy();
    let wax_hash: String = wax_abs.to_string_lossy()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .rev()
        .take(32)
        .collect::<String>()
        .chars()
        .rev()
        .collect();
    let extract_dir = std::env::temp_dir()
        .join(format!("spork-wax-{}-{}", base, wax_hash));

    // Siempre borrar y re-extraer — evita reusar contenido de un .wsk anterior
    if extract_dir.exists() {
        let _ = std::fs::remove_dir_all(&extract_dir);
    }
    std::fs::create_dir_all(&extract_dir).unwrap_or_else(|e| {
        eprintln!("[vspk] Error creando directorio temporal: {}", e);
        std::process::exit(1);
    });

    let zip_data = std::fs::read(wax_abs).unwrap_or_else(|e| {
        eprintln!("[vspk] Error leyendo {}: {}", wax_abs.display(), e);
        std::process::exit(1);
    });

    extract_zip(&zip_data, &extract_dir);

    // Buscar entry point: app.htv o app.htx en la raíz
    let entry = ["app.htv", "app.htx"].iter()
        .map(|n| extract_dir.join(n))
        .find(|p| p.exists())
        .or_else(|| {
            std::fs::read_dir(&extract_dir).ok()?.flatten()
                .map(|e| e.path())
                .find(|p| matches!(p.extension().and_then(|e| e.to_str()), Some("htv") | Some("htx")))
        });

    let entry = entry.unwrap_or_else(|| {
        eprintln!("[vspk] No se encontró entry point (.htv/.htx) en el .wsk");
        std::process::exit(1);
    });

    let entry_ext = entry.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();

    eprintln!("[vspk] WAX: ejecutando {} desde {}",
        entry.file_name().unwrap_or_default().to_string_lossy(),
        extract_dir.display());

    if entry_ext == "htx" {
        // App CLI → PTY nativa via htx_pty
        let title = entry.file_stem().and_then(|s| s.to_str()).unwrap_or("vspk").to_string();
        launch_htx_pty(&entry, &title, 900, 600);
        return;
        // (código anterior de cmd.exe eliminado — launch_htx_pty hace el return arriba)
    } else {
        // App GUI (.htv) → lanzar vspk con ventana nativa
        let vspk_exe = std::env::current_exe().unwrap_or_else(|_| Path::new("vspk").to_path_buf());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            let _ = std::process::Command::new(&vspk_exe)
                .arg(&entry)
                .current_dir(&extract_dir)
                .creation_flags(0x08000000) // CREATE_NO_WINDOW
                .spawn();
        }
        #[cfg(not(windows))]
        {
            let _ = std::process::Command::new(&vspk_exe)
                .arg(&entry)
                .current_dir(&extract_dir)
                .spawn();
        }
    }
}

fn extract_zip(data: &[u8], out_dir: &std::path::Path) {
    let mut pos = 0usize;
    while pos + 4 <= data.len() {
        let sig = u32::from_le_bytes([data[pos], data[pos+1], data[pos+2], data[pos+3]]);
        if sig != 0x04034b50 { break; }

        if pos + 30 > data.len() { break; }
        let method    = u16::from_le_bytes([data[pos+8], data[pos+9]]);
        let comp_size = u32::from_le_bytes([data[pos+18], data[pos+19], data[pos+20], data[pos+21]]) as usize;
        let name_len  = u16::from_le_bytes([data[pos+26], data[pos+27]]) as usize;
        let extra_len = u16::from_le_bytes([data[pos+28], data[pos+29]]) as usize;

        let name_start = pos + 30;
        let name_end   = name_start + name_len;
        let data_start = name_end + extra_len;
        let data_end   = data_start + comp_size;

        if data_end > data.len() { break; }

        let name = std::str::from_utf8(&data[name_start..name_end]).unwrap_or("file").replace('\\', "/");
        pos = data_end;

        // solo ZIP sin compresión (el que genera spork pack)
        if method != 0 {
            eprintln!("[vspk] {}: compresión no soportada (método {}), se omite", name, method);
            continue;
        }
        // nada de rutas absolutas ni salir de la carpeta (zip slip)
        if name.starts_with('/') || name.contains(':') || name.split('/').any(|c| c == "..") {
            eprintln!("[vspk] ruta no permitida en el paquete, se omite: {}", name);
            continue;
        }
        if name.ends_with('/') { continue; }

        let out_path = out_dir.join(&name);
        if let Some(parent) = out_path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let _ = std::fs::write(&out_path, &data[data_start..data_end]);
    }
}
