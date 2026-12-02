// #![windows_subsystem = "windows"]  // DEBUG: comentado para ver errores
#[allow(dead_code, unused)]

// vspk — launcher de ventanas nativas para Spork
//
// Filosofía:
//   • vspk hace UNA cosa: mostrar HTML en una ventana nativa (wry/tao)
//   • spork.exe compila el .spk/.htv a HTML via `spork.exe --print-html`
//   • vspk sirve ese HTML localmente (sin CORS, archivos del disco accesibles)
//   • La API nativa (dialogs, clipboard, notify, watch) se inyecta via JS
//
// Uso:
//   vspk archivo.htv          → ventana nativa (Spork GUI)
//   vspk archivo.spk          → ventana nativa (Spork GUI, si tiene import "gui")
//   vspk --config win.json    → ventana desde configuración JSON

mod htv;
mod vspk_api;
mod vspk_ipc;
mod vspk_server;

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
        }
    }
}

// ── Encontrar spork.exe ───────────────────────────────────────────────────────

fn find_spork_executable(spk_dir: &std::path::Path) -> Result<std::path::PathBuf, String> {
    // 1. Variable de entorno SPORK_STUDIO
    if let Ok(studio) = std::env::var("SPORK_STUDIO") {
        for sub in &["spork.exe", "src/spork.exe"] {
            let p = std::path::Path::new(&studio).join(sub);
            if p.exists() { return Ok(p); }
        }
    }

    // 2. Directorio actual
    if let Ok(cwd) = std::env::current_dir() {
        for sub in &["spork.exe", "src/spork.exe"] {
            let p = cwd.join(sub);
            if p.exists() { return Ok(p); }
        }
    }

    // 3. Junto al ejecutable vspk
    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            let p = exe_dir.join("spork.exe");
            if p.exists() { return Ok(p); }
        }
    }

    // 4. Subir árbol desde el directorio del .spk
    let mut dir = spk_dir.to_path_buf();
    loop {
        for sub in &["spork.exe", "src/spork.exe"] {
            let p = dir.join(sub);
            if p.exists() { return Ok(p); }
        }
        let parent = dir.parent().map(|p| p.to_path_buf());
        match parent {
            Some(p) if p != dir => dir = p,
            _ => break,
        }
    }

    // 5. Por defecto en el PATH
    let default_path = std::path::PathBuf::from("spork.exe");
    if default_path.exists() {
        return Ok(default_path);
    }

    Err("spork.exe no encontrado. Define SPORK_STUDIO=<ruta> o colócalo junto a vspk.".to_string())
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
    if trimmed.starts_with("<!DOCTYPE") || trimmed.starts_with("<html") || trimmed.starts_with("<!doctype") {
        let title = spk_file.file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("vspk")
            .to_string();
        // Leer config de ventana del frontmatter si es .htv
        let cfg = if spk_file.extension().map(|e| e == "htv").unwrap_or(false) {
            let htv_cfg = htv::parse_htv_config(&raw_src);
            WinConfig {
                title:         if htv_cfg.title != "vspk" { htv_cfg.title } else { title },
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
                spk_dir,
            }
        } else {
            let (w, h) = parse_html_window_size(&raw_src);
            WinConfig {
                title,
                width:  if w > 0 { w } else { 1024 },
                height: if h > 0 { h } else { 768 },
                spk_dir,
                ..Default::default()
            }
        };
        return Ok((raw_src, cfg));
    }

    let spork_exe = find_spork_executable(&spk_dir)?;

    // Llamar a spork.exe para compilar a HTML
    eprintln!("[vspk debug] spork_exe: {}", spork_exe.display());
    eprintln!("[vspk debug] spk_file: {}", spk_file.display());
    eprintln!("[vspk debug] spk_dir: {}", spk_dir.display());

    let output = std::process::Command::new(&spork_exe)
        .arg("--print-html")
        .arg(spk_file.to_str().unwrap_or(""))
        .current_dir(&spk_dir)
        .output()
        .map_err(|e| format!("Error ejecutando spork.exe: {e}"))?;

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
            spk_dir,
        }
    } else {
        // .spk — leer título y tamaño de los metadatos del HTML generado
        let title = spk_file.file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("vspk")
            .to_string();
        let (w, h) = parse_html_window_size(&html);
        WinConfig {
            title,
            width:  if w > 0 { w } else { 1024 },
            height: if h > 0 { h } else { 768 },
            spk_dir,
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

// ── Servidor local de assets ──────────────────────────────────────────────────
//
// Sirve archivos del directorio del .htv/.spk sin CORS.
// El WebView carga el HTML desde http://127.0.0.1:PORT/
// Las rutas relativas (<img src="foto.png">) resuelven contra ese servidor.

fn start_asset_server(spk_dir: std::path::PathBuf, html: Arc<Vec<u8>>) -> u16 {
    use std::io::{Read, Write};
    use std::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();

    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(mut stream) = stream else { continue; };
            let spk_dir = spk_dir.clone();
            let html    = html.clone();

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

                // GET /archivo.png etc → servir desde spk_dir
                let rel = path.trim_start_matches('/');
                let safe = rel.replace("../", "").replace("..\\", "");
                let file_path = spk_dir.join(&safe);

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

fn make_init_script() -> String {
    let dialogs_js = include_str!("dialogs.js");
    format!(r#"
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
window.__vspk = {{
    setTitle: function(t) {{
        window.ipc.postMessage(JSON.stringify({{ cmd: 'setTitle', value: t }}));
    }},
    close: function() {{
        window.ipc.postMessage(JSON.stringify({{ cmd: 'close' }}));
    }},
    dialog: function(opts) {{
        return new Promise(function(resolve) {{
            var id = ++window.__vspk._cbId;
            window.__vspk._cbs[id] = resolve;
            window.ipc.postMessage(JSON.stringify({{ cmd: 'dialog', __cb: id, ...opts }}));
        }});
    }},
    notify: function(title, body) {{
        window.ipc.postMessage(JSON.stringify({{ cmd: 'notify', title, body }}));
    }},
    clipboard: {{
        write: function(text) {{
            window.ipc.postMessage(JSON.stringify({{ cmd: 'clipboardWrite', text }}));
        }},
        read: function() {{
            return new Promise(function(resolve) {{
                var id = ++window.__vspk._cbId;
                window.__vspk._cbs[id] = resolve;
                window.ipc.postMessage(JSON.stringify({{ cmd: 'clipboardRead', __cb: id }}));
            }});
        }}
    }},
    watch: function(path, cb) {{
        var id = ++window.__vspk._cbId;
        window.__vspk._cbs[id] = cb;
        window.ipc.postMessage(JSON.stringify({{ cmd: 'watch', __cb: id, path }}));
        return id;
    }},
    watchStop: function(id) {{
        window.ipc.postMessage(JSON.stringify({{ cmd: 'watchStop', watchId: id }}));
    }},
    _cbId: 0,
    _cbs: {{}}
}};

// Recibir respuestas de callbacks nativos
window.addEventListener('message', function(e) {{
    var d = e.data;
    if (d && d.__vspk_reply != null) {{
        var cb = window.__vspk._cbs[d.__vspk_reply];
        if (cb) {{
            if (!d.__watch_keep) delete window.__vspk._cbs[d.__vspk_reply];
            cb(d.result);
        }}
    }}
}});

// ── F11 / F12 — capturar en el WebView y delegar a Rust via IPC ──────────────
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
"#, dialogs_js = dialogs_js)
}

// ── Lanzar ventana ────────────────────────────────────────────────────────────

fn launch_window(html: String, mut cfg: WinConfig) -> wry::Result<()> {
    // --devtools desde línea de comandos sobrescribe el frontmatter
    if std::env::args().any(|a| a == "--devtools") { cfg.devtools = true; }

    let html_bytes = Arc::new(html.into_bytes());
    let port = start_asset_server(cfg.spk_dir, html_bytes);

    let event_loop = EventLoopBuilder::<()>::with_user_event().build();

    let mut wb = WindowBuilder::new()
        .with_title(&cfg.title)
        .with_inner_size(LogicalSize::new(cfg.width, cfg.height))
        .with_decorations(!cfg.frameless)
        .with_always_on_top(cfg.always_on_top)
        .with_transparent(cfg.transparent);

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

    let should_close  = Arc::new(Mutex::new(false));
    let sc_ipc        = should_close.clone();
    let (eval_tx, eval_rx) = std::sync::mpsc::channel::<String>();
    let eval_tx_ipc   = eval_tx.clone();

    let watchers: Arc<Mutex<std::collections::HashMap<u64, notify::RecommendedWatcher>>>
        = Arc::new(Mutex::new(std::collections::HashMap::new()));
    let watchers_ipc  = watchers.clone();

    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|p| p.to_path_buf()))
        .unwrap_or_default();

    let init_script = make_init_script();
    let mut web_ctx = wry::WebContext::new(None);

    let devtools_enabled = cfg.devtools;
    let is_fullscreen = Arc::new(Mutex::new(cfg.fullscreen));
    let is_fullscreen_ipc = is_fullscreen.clone();

    let webview = WebViewBuilder::new_with_web_context(&mut web_ctx)
        .with_devtools(cfg.devtools)
        .with_initialization_script(&init_script)
        .with_ipc_handler(move |msg| {
            let Ok(v) = serde_json::from_str::<Value>(msg.body()) else { return; };
            match v["cmd"].as_str().unwrap_or("") {
                "close" => {
                    *sc_ipc.lock().unwrap() = true;
                }
                "setTitle" => {
                    if let Some(t) = v["value"].as_str() {
                        let _ = eval_tx_ipc.send(format!("document.title = {:?};", t));
                    }
                }
                "toggleFullscreen" => {
                    let mut fs = is_fullscreen_ipc.lock().unwrap();
                    *fs = !*fs;
                    let _ = eval_tx_ipc.send(format!("window.__vspk_fs_req = {};", *fs));
                }
                "openDevtools" => {
                    if devtools_enabled {
                        let _ = eval_tx_ipc.send("window.__vspk_devtools_req = true;".to_string());
                    }
                }
                "dialog" => {
                    vspk_api::handle_dialog(&v, &eval_tx_ipc);
                }
                "notify" => {
                    vspk_api::handle_notify(&v);
                }
                "clipboardWrite" => {
                    vspk_api::handle_clipboard_write(&v);
                }
                "clipboardRead" => {
                    vspk_api::handle_clipboard_read(&v, &eval_tx_ipc);
                }
                "watch" => {
                    let mut ws = watchers_ipc.lock().unwrap();
                    vspk_api::handle_watch(&v, &eval_tx_ipc, &exe_dir, &mut ws);
                }
                "watchStop" => {
                    let mut ws = watchers_ipc.lock().unwrap();
                    vspk_api::handle_watch_stop(&v, &mut ws);
                }
                _ => {}
            }
        })
        .with_url(&format!("http://127.0.0.1:{}/", port))
        .build_any(&window)?;

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;

        while let Ok(js) = eval_rx.try_recv() {
            if js.contains("__vspk_fs_req") {
                let fs = *is_fullscreen.lock().unwrap();
                if fs {
                    window.set_fullscreen(Some(tao::window::Fullscreen::Borderless(None)));
                } else {
                    window.set_fullscreen(None);
                }
            } else if js.contains("__vspk_devtools_req") {
                #[cfg(any(debug_assertions, feature = "devtools"))]
                webview.open_devtools();
            } else {
                let _ = webview.evaluate_script(&js);
            }
        }

        if *should_close.lock().unwrap() {
            *control_flow = ControlFlow::Exit;
            return;
        }
        if let Event::WindowEvent { event: WindowEvent::CloseRequested, .. } = event {
            *control_flow = ControlFlow::Exit;
        }
    })
}

// ── main ──────────────────────────────────────────────────────────────────────

fn main() -> wry::Result<()> {
    #[cfg(windows)]
    unsafe {
        if winapi::um::wincon::AttachConsole(winapi::um::wincon::ATTACH_PARENT_PROCESS) == 0 {
            winapi::um::consoleapi::AllocConsole();
        }
    }

    let args: Vec<String> = std::env::args().collect();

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
            Ok((html, cfg)) => return launch_window(html, cfg),
            Err(e) => {
                eprintln!("[vspk] {}", e);
                std::process::exit(1);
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
                                if let Some(t) = v["title"].as_str() { cfg.title = t.into(); }
                                if let Some(w) = v["width"].as_u64()  { cfg.width  = w as u32; }
                                if let Some(h) = v["height"].as_u64() { cfg.height = h as u32; }
                                return launch_window(html, cfg);
                            }
                            Err(e) => { eprintln!("[vspk] {}", e); std::process::exit(1); }
                        }
                    }
                }
            }
        }
    }

    // ── vspk archivo.spk — solo si tiene import "gui" ──────────────────────
    // Sin import "gui" → error claro. vspk run eliminado (falla con input()).
    let arg1 = args.get(1).map(|s| s.as_str()).unwrap_or("");

    if arg1.ends_with(".spk") {
        let spk_path = std::path::Path::new(arg1);
        if !spk_path.exists() {
            eprintln!("[vspk] No encontrado: {}", arg1);
            std::process::exit(1);
        }

        let src = std::fs::read_to_string(spk_path).unwrap_or_default();
        let has_gui = src.lines().any(|l| {
            let l = l.trim();
            l.starts_with("import") && l.contains("\"gui\"")
        });

        if !has_gui {
            eprintln!("[vspk] '{}' no tiene import \"gui\".", arg1);
            eprintln!("       Para archivos de consola usa: spork run {}", arg1);
            std::process::exit(1);
        }

        let spk_path_abs = std::fs::canonicalize(spk_path)
            .unwrap_or_else(|_| std::env::current_dir().unwrap_or_default().join(spk_path));

        match compile_to_html(&spk_path_abs) {
            Ok((html, cfg)) => return launch_window(html, cfg),
            Err(e) => {
                eprintln!("[vspk] {}", e);
                std::process::exit(1);
            }
        }
    }

    // ── Sin argumentos → Spork Studio IDE ──────────────────────────────────
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|p| p.to_path_buf()))
        .unwrap_or_else(|| std::path::PathBuf::from("."));

    let cfg = vspk_server::ServerConfig::from_root(exe_dir.clone(), 7821);
    let port = vspk_server::start(cfg);

    let url = format!("http://127.0.0.1:{}/", port);
    let win_cfg = WinConfig {
        title:   "Spork Studio".into(),
        width:   1280,
        height:  800,
        devtools: true,
        spk_dir: exe_dir,
        ..Default::default()
    };
    // Abrir ventana apuntando al servidor HTTP local
    launch_studio(url, win_cfg)
}

fn launch_studio(url: String, cfg: WinConfig) -> wry::Result<()> {
    use tao::{
        dpi::LogicalSize,
        event::{Event, WindowEvent},
        event_loop::{ControlFlow, EventLoopBuilder},
        window::WindowBuilder,
    };
    use wry::WebViewBuilder;

    let event_loop = EventLoopBuilder::<()>::with_user_event().build();
    let mut wb = WindowBuilder::new()
        .with_title(&cfg.title)
        .with_inner_size(LogicalSize::new(cfg.width, cfg.height));
    if cfg.min_width > 0 || cfg.min_height > 0 {
        wb = wb.with_min_inner_size(LogicalSize::new(cfg.min_width, cfg.min_height));
    }
    let window = wb.build(&event_loop).unwrap();

    let init_script = make_init_script();
    let mut web_ctx = wry::WebContext::new(None);

    let _webview = WebViewBuilder::new_with_web_context(&mut web_ctx)
        .with_devtools(cfg.devtools)
        .with_initialization_script(&init_script)
        .with_url(&url)
        .build_any(&window)?;

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        if let Event::WindowEvent { event: WindowEvent::CloseRequested, .. } = event {
            *control_flow = ControlFlow::Exit;
        }
    });
}