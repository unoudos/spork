// vspk_api.rs — soporte de diálogos y utilidades

#![allow(dead_code, unused)]

use serde_json::Value;
use std::path::PathBuf;
use std::sync::mpsc::Sender;

pub fn handle_dialog(v: &Value, eval_tx: &Sender<String>) {
    let cb_id  = v["__cb"].as_u64();
    let kind   = v["kind"].as_str().unwrap_or("open").to_string();
    let title  = v["title"].as_str().unwrap_or("").to_string();
    let _filter = v["filter"].as_str().unwrap_or("").to_string();
    let tx     = eval_tx.clone();

    std::thread::spawn(move || {
        let result: Option<String> = match kind.as_str() {
            "open" => {
                let mut d = rfd::FileDialog::new();
                if !title.is_empty()  { d = d.set_title(&title); }
                d.pick_file().map(|p| p.to_string_lossy().to_string())
            }
            "save" => {
                let mut d = rfd::FileDialog::new();
                if !title.is_empty()  { d = d.set_title(&title); }
                d.save_file().map(|p| p.to_string_lossy().to_string())
            }
            "folder" => {
                let mut d = rfd::FileDialog::new();
                if !title.is_empty() { d = d.set_title(&title); }
                d.pick_folder().map(|p| p.to_string_lossy().to_string())
            }
            _ => None,
        };

        let json_result = match result {
            Some(ref s) => serde_json::to_string(s).unwrap_or("null".into()),
            None        => "null".into(),
        };

        if let Some(id) = cb_id {
            let js = format!("window.postMessage({{__vspk_reply:{},result:{}}},'*')", id, json_result);
            let _ = tx.send(js);
        }
    });
}

pub fn handle_notify(v: &Value) {
    let title = v["title"].as_str().unwrap_or("vspk").to_string();
    let body  = v["body"].as_str().unwrap_or("").to_string();
    std::thread::spawn(move || {
        let mut n = notify_rust::Notification::new();
        n.summary(&title).body(&body);
        // Windows: sin app_id propio el aviso sale como "Windows PowerShell". Registramos un AppUserModelId
        // "vspk" (solo una clave HKCU con el nombre visible) y lo usamos.
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            // Cambia SOLO esta constante para poner otro nombre a las notificaciones.
            const NOMBRE: &str = "Nota";
            static REGISTERED: std::sync::Once = std::sync::Once::new();
            REGISTERED.call_once(|| {
                let _ = std::process::Command::new("reg")
                    .args(["add", &format!(r"HKCU\Software\Classes\AppUserModelId\{}", NOMBRE),
                           "/v", "DisplayName", "/t", "REG_SZ", "/d", NOMBRE, "/f"])
                    .creation_flags(0x0800_0000) // CREATE_NO_WINDOW
                    .output();
            });
            n.app_id(NOMBRE);
        }
        let _ = n.show();
    });
}

pub fn handle_clipboard_write(v: &Value) {
    let text = v["text"].as_str().unwrap_or("").to_string();
    std::thread::spawn(move || {
        if let Ok(mut cb) = arboard::Clipboard::new() {
            let _ = cb.set_text(text);
        }
    });
}

pub fn handle_clipboard_read(v: &Value, eval_tx: &Sender<String>) {
    let cb_id = v["__cb"].as_u64();
    let tx    = eval_tx.clone();
    std::thread::spawn(move || {
        let text = arboard::Clipboard::new().ok().and_then(|mut cb| cb.get_text().ok()).unwrap_or_default();
        if let Some(id) = cb_id {
            let js = format!("window.postMessage({{__vspk_reply:{},result:{}}},'*')", id, serde_json::to_string(&text).unwrap());
            let _ = tx.send(js);
        }
    });
}

pub fn handle_watch(
    v:        &Value,
    eval_tx:  &Sender<String>,
    exe_dir:  &PathBuf,
    watchers: &mut std::collections::HashMap<u64, notify::RecommendedWatcher>,
) {
    use notify::{RecursiveMode, Watcher};

    let cb_id    = match v["__cb"].as_u64() { Some(id) => id, None => return };
    let path_str = match v["path"].as_str()  { Some(p)  => p.to_string(), None => return };
    let tx       = eval_tx.clone();

    // Resolver ruta relativa al directorio del ejecutable
    let watch_path = {
        let p = std::path::Path::new(&path_str);
        if p.is_absolute() { p.to_path_buf() } else { exe_dir.join(p) }
    };

    let mut watcher = match notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        if let Ok(event) = res {
            // Solo notificar en eventos de modificación/creación/borrado
            use notify::EventKind::*;
            let relevant = matches!(event.kind, Modify(_) | Create(_) | Remove(_));
            if !relevant { return; }

            for path in &event.paths {
                let path_json = serde_json::to_string(&path.to_string_lossy().to_string())
                    .unwrap_or("\"\"".into());
                // Devolver con __watch_keep: true para que el callback no se elimine
                let js = format!(
                    "window.postMessage({{__vspk_reply:{cb},result:{p},__watch_keep:true}},'*')",
                    cb = cb_id,
                    p  = path_json,
                );
                let _ = tx.send(js);
            }
        }
    }) {
        Ok(w)  => w,
        Err(e) => {
            eprintln!("[vspk] watch error creando watcher: {}", e);
            return;
        }
    };

    if let Err(e) = watcher.watch(&watch_path, RecursiveMode::Recursive) {
        eprintln!("[vspk] watch error iniciando: {}", e);
        return;
    }

    // Guardar el watcher — si se pierde aquí se destruye y deja de funcionar
    watchers.insert(cb_id, watcher);
}

pub fn handle_watch_stop(
    v:        &Value,
    watchers: &mut std::collections::HashMap<u64, notify::RecommendedWatcher>,
) {
    if let Some(id) = v["watchId"].as_u64() {
        watchers.remove(&id); // drop del watcher → deja de observar
    }
}

/// Proxy fetch completo: método, cabeceras, body, timeout, redirecciones.
///
/// Mensaje JS esperado (cmd: "fetch") — también acepta "fetchAll" por compatibilidad:
/// ```json
/// {
///   "cmd":     "fetch",
///   "__cb":    42,
///   "url":     "https://api.ejemplo.com/datos",
///   "method":  "POST",               // opcional, default "GET"
///   "headers": { "Authorization": "Bearer TOKEN" },  // opcional
///   "body":    "{\"clave\":\"valor\"}",               // opcional
///   "timeout": 30,                   // segundos, opcional, default 15
///   "redirect": "follow"             // "follow" | "manual" | "error", default "follow"
/// }
/// ```
///
/// Respuesta enviada al WebView vía postMessage:
/// ```json
/// {
///   "__vspk_reply": 42,
///   "result": {
///     "ok":      true,
///     "status":  200,
///     "headers": { "content-type": "application/json" },
///     "body":    "...",   // texto plano (UTF-8 lossy); binario → base64
///     "binary":  false
///   }
/// }
/// ```
/// En caso de error de red:
/// ```json
/// { "__vspk_reply": 42, "result": { "ok": false, "error": "mensaje" } }
/// ```
pub fn handle_fetch_all(v: &Value, eval_tx: &Sender<String>) {
    let cb_id = match v["__cb"].as_u64() {
        Some(id) => id,
        None     => return,   // sin callback no hay a dónde mandar la respuesta
    };

    // ── Parámetros de la petición ──────────────────────────────────────────
    let url    = v["url"].as_str().unwrap_or("").to_string();
    let method = v["method"].as_str().unwrap_or("GET").to_uppercase();
    let timeout_secs = v["timeout"].as_u64().unwrap_or(15);
    let redirect_policy = v["redirect"].as_str().unwrap_or("follow").to_string();

    // Cabeceras personalizadas: objeto JSON → Vec<(String, String)>
    let custom_headers: Vec<(String, String)> = v["headers"]
        .as_object()
        .map(|obj| {
            obj.iter()
                .filter_map(|(k, val)| val.as_str().map(|s| (k.clone(), s.to_string())))
                .collect()
        })
        .unwrap_or_default();

    // Body: string o null
    let body_bytes: Option<Vec<u8>> = match &v["body"] {
        Value::String(s) => Some(s.as_bytes().to_vec()),
        Value::Array(_) | Value::Object(_) => {
            // Aceptar objeto/array JSON serializado directamente
            serde_json::to_vec(&v["body"]).ok()
        }
        _ => None,
    };

    let tx = eval_tx.clone();

    std::thread::spawn(move || {
        // ── Construir cliente reqwest ──────────────────────────────────────
        use reqwest::blocking::ClientBuilder;
        use reqwest::redirect::Policy;

        let redirect = match redirect_policy.as_str() {
            "manual" | "error" => Policy::none(),
            _                  => Policy::limited(10),
        };

        let client = match ClientBuilder::new()
            .timeout(std::time::Duration::from_secs(timeout_secs))
            .redirect(redirect)
            .build()
        {
            Ok(c)  => c,
            Err(e) => {
                send_fetch_error(&tx, cb_id, &format!("build error: {e}"));
                return;
            }
        };

        // ── Método ────────────────────────────────────────────────────────
        use reqwest::Method;
        let req_method = match method.as_str() {
            "GET"     => Method::GET,
            "POST"    => Method::POST,
            "PUT"     => Method::PUT,
            "PATCH"   => Method::PATCH,
            "DELETE"  => Method::DELETE,
            "HEAD"    => Method::HEAD,
            "OPTIONS" => Method::OPTIONS,
            other     => match other.parse::<Method>() {
                Ok(m)  => m,
                Err(_) => {
                    send_fetch_error(&tx, cb_id, &format!("método HTTP desconocido: {other}"));
                    return;
                }
            },
        };

        // ── Construir request ─────────────────────────────────────────────
        let mut req = client.request(req_method, &url);

        // User-Agent por defecto (se puede sobreescribir vía custom_headers)
        req = req.header("User-Agent", "vspk/1.0");

        for (k, val) in &custom_headers {
            req = req.header(k.as_str(), val.as_str());
        }

        if let Some(b) = body_bytes {
            req = req.body(b);
        }

        // ── Ejecutar ──────────────────────────────────────────────────────
        let resp = match req.send() {
            Ok(r)  => r,
            Err(e) => {
                send_fetch_error(&tx, cb_id, &e.to_string());
                return;
            }
        };

        let status = resp.status().as_u16();

        // Recopilar cabeceras de respuesta
        let resp_headers: serde_json::Map<String, Value> = resp.headers()
            .iter()
            .filter_map(|(k, v)| {
                v.to_str().ok().map(|s| (k.as_str().to_string(), Value::String(s.to_string())))
            })
            .collect();

        // ── Leer cuerpo ───────────────────────────────────────────────────
        // Intentar UTF-8; si falla → base64 para que el JS lo maneje como binario
        let raw_bytes = match resp.bytes() {
            Ok(b)  => b.to_vec(),
            Err(e) => {
                send_fetch_error(&tx, cb_id, &format!("leyendo body: {e}"));
                return;
            }
        };

        let (body_value, is_binary) = match String::from_utf8(raw_bytes.clone()) {
            Ok(text) => (Value::String(text), false),
            Err(_)   => {
                let b64 = base64_encode(&raw_bytes);
                (Value::String(b64), true)
            }
        };

        // ── Construir resultado ───────────────────────────────────────────
        let result = serde_json::json!({
            "ok":      status >= 200 && status < 300,
            "status":  status,
            "headers": resp_headers,
            "body":    body_value,
            "binary":  is_binary,
        });

        let js = format!(
            "window.postMessage({{__vspk_reply:{},result:{}}}, '*')",
            cb_id,
            serde_json::to_string(&result).unwrap_or("null".into()),
        );
        let _ = tx.send(js);
    });
}

/// Envía un error de red al WebView
fn send_fetch_error(tx: &Sender<String>, cb_id: u64, err: &str) {
    let result = serde_json::json!({ "ok": false, "error": err });
    let js = format!(
        "window.postMessage({{__vspk_reply:{},result:{}}}, '*')",
        cb_id,
        serde_json::to_string(&result).unwrap_or("null".into()),
    );
    let _ = tx.send(js);
}


#[allow(dead_code)]
pub fn start_server_with_headers(
    port:    u16,
    cors:    bool,
    headers: std::collections::HashMap<String, String>,
    routes:  std::collections::HashMap<String, RouteConfigExt>,
    exe_dir: PathBuf,
) {
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;

    std::thread::spawn(move || {
        let listener = match TcpListener::bind(format!("0.0.0.0:{}", port)) {
            Ok(l) => l,
            Err(_) => return,
        };
        for stream in listener.incoming() {
            let Ok(mut stream) = stream else { continue; };
            let routes = routes.clone();
            let exe_dir = exe_dir.clone();
            let headers = headers.clone();

            std::thread::spawn(move || {
                let mut reader = BufReader::new(&stream);
                let mut req_line = String::new();
                if reader.read_line(&mut req_line).is_err() { return; }
                let path = req_line.split_whitespace().nth(1).unwrap_or("/").to_string();
                let path_clean = path.split('?').next().unwrap_or(&path).to_string();
                loop {
                    let mut line = String::new();
                    if reader.read_line(&mut line).is_err() { break; }
                    if line == "\r\n" || line.is_empty() { break; }
                }

                let route = routes.get(&path_clean).or_else(|| routes.get("/"));
                let mut resp_headers = String::new();
                if cors {
                    resp_headers.push_str("Access-Control-Allow-Origin: *\r\n");
                }
                for (k, v) in &headers {
                    resp_headers.push_str(&format!("{}: {}\r\n", k, v));
                }

                if let Some(cfg) = route {
                    let (status, body, ct) = if let Some(ref file) = cfg.file {
                        let safe = file.replace("../", "");
                        match std::fs::read(exe_dir.join(&safe)) {
                            Ok(b) => (200u16, b, cfg.content_type.clone()),
                            Err(_) => (404, b"not found".to_vec(), "text/plain".into()),
                        }
                    } else if let Some(ref b) = cfg.body {
                        (200, b.as_bytes().to_vec(), cfg.content_type.clone())
                    } else {
                        (404, b"not found".to_vec(), "text/plain".into())
                    };

                    let header = format!("HTTP/1.1 {}\r\nContent-Type: {}\r\nContent-Length: {}\r\n{}\r\n", status, ct, body.len(), resp_headers);
                    let _ = stream.write_all(header.as_bytes());
                    let _ = stream.write_all(&body);
                }
            });
        }
    });
}

#[derive(Clone)]
#[allow(dead_code)]
pub struct RouteConfigExt {
    pub file:         Option<String>,
    pub body:         Option<String>,
    pub content_type: String,
}

// ── IPC HTTP server — canal bidireccional real JS ↔ Rust ─────────────────────
//
// Arranca un TcpListener en un puerto aleatorio.
// El JS llama:
//   POST http://127.0.0.1:<ipc_port>/invoke
//   Body: { "cmd": "readFile", "path": "/foo/bar.txt" }
//   → { "ok": true, "result": "...contenido..." }
//   → { "ok": false, "error": "No such file" }
//
// Comandos de ventana (setTitle, close, toggleFullscreen, openDevtools,
// confirmClose, cancelClose) se despachan por eval_tx al event loop de tao
// y responden inmediatamente con { "ok": true }.
//
// Todos los demás comandos resuelven en el hilo del servidor HTTP:
// sin eval_tx, sin event loop, sin postMessage de vuelta.

#[derive(Debug)]
pub enum CloseSignal {
    Confirm,
    Cancel,
}

/// Configuración compartida del servidor IPC HTTP.
/// Cloneable — se pasa a cada hilo de conexión.
#[derive(Clone)]
pub struct IpcServerConfig {
    pub eval_tx:      std::sync::mpsc::Sender<String>,
    pub exe_dir:      std::path::PathBuf,
    pub watchers:     std::sync::Arc<std::sync::Mutex<std::collections::HashMap<u64, notify::RecommendedWatcher>>>,
    pub close_tx:     std::sync::mpsc::SyncSender<CloseSignal>,
    pub ipc_emit:     crate::vspk_ipc::NotifyChannels,
    pub should_close: std::sync::Arc<std::sync::Mutex<bool>>,
    pub is_fullscreen: std::sync::Arc<std::sync::Mutex<bool>>,
    pub devtools_enabled: bool,
    pub ws_clients:      WsClients,   // broadcast a clientes WebSocket
}

/// Arranca el servidor HTTP IPC en un puerto aleatorio.
/// Devuelve el puerto asignado — se inyecta en el JS como window.__vspk_ipc_port.
pub fn start_ipc_http_server(cfg: IpcServerConfig) -> u16 {
    use std::net::TcpListener;
    let listener = TcpListener::bind("127.0.0.1:0").expect("IPC HTTP: bind falló");
    let port = listener.local_addr().unwrap().port();

    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(stream) = stream else { continue };
            let cfg = cfg.clone();
            std::thread::spawn(move || handle_ipc_connection(stream, cfg));
        }
    });

    port
}

fn handle_ipc_connection(mut stream: std::net::TcpStream, cfg: IpcServerConfig) {
    use std::io::{BufRead, BufReader, Read, Write};

    let mut reader = BufReader::new(stream.try_clone().unwrap());

    // ── Leer línea de request y headers ──────────────────────────────────────
    let mut first_line = String::new();
    if reader.read_line(&mut first_line).is_err() { return; }
    let first_line = first_line.trim_end().to_string();

    // Leer headers hasta la línea vacía, extraer Content-Length
    let mut content_length: usize = 0;
    loop {
        let mut line = String::new();
        match reader.read_line(&mut line) {
            Ok(0) | Err(_) => break,
            _ => {}
        }
        let line = line.trim_end();
        if line.is_empty() { break; }
        if let Some(val) = line.to_ascii_lowercase().strip_prefix("content-length:") {
            content_length = val.trim().parse().unwrap_or(0);
        }
    }

    // ── Preflight CORS ────────────────────────────────────────────────────────
    if first_line.starts_with("OPTIONS") {
        let _ = stream.write_all(
            b"HTTP/1.1 204 No Content\r\n\
Access-Control-Allow-Origin: *\r\n\
Access-Control-Allow-Methods: POST, OPTIONS\r\n\
Access-Control-Allow-Headers: Content-Type\r\n\
Access-Control-Max-Age: 86400\r\n\
Content-Length: 0\r\n\
\r\n"
        );
        return;
    }

    if !first_line.starts_with("POST /invoke") {
        let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n");
        return;
    }

    // ── Leer body con Content-Length exacto ───────────────────────────────────
    let mut body_bytes = vec![0u8; content_length];
    if content_length > 0 {
        if reader.read_exact(&mut body_bytes).is_err() { return; }
    }
    let body = match std::str::from_utf8(&body_bytes) {
        Ok(s)  => s.trim(),
        Err(_) => {
            ipc_respond(&mut stream, false, Value::Null, Some("body no es UTF-8"));
            return;
        }
    };

    let v: Value = match serde_json::from_str(body) {
        Ok(v)  => v,
        Err(e) => {
            ipc_respond(&mut stream, false, Value::Null,
                Some(&format!("JSON inválido: {e}")));
            return;
        }
    };

    let cmd = v["cmd"].as_str().unwrap_or("").to_string();
    dispatch_ipc_cmd(&cmd, &v, &mut stream, &cfg);
}

/// Escribe la respuesta HTTP JSON.
/// ok=true  → { "ok": true,  "result": result }
/// ok=false → { "ok": false, "error":  error  }
fn ipc_respond(stream: &mut std::net::TcpStream, ok: bool, result: Value, error: Option<&str>) {
    use std::io::Write;
    let body = if ok {
        format!(r#"{{"ok":true,"result":{}}}"#,
            serde_json::to_string(&result).unwrap_or("null".into()))
    } else {
        format!(r#"{{"ok":false,"error":{}}}"#,
            serde_json::to_string(error.unwrap_or("error")).unwrap_or(r#""error""#.into()))
    };
    let header = format!(
        "HTTP/1.1 200 OK\r\n\
Content-Type: application/json\r\n\
Access-Control-Allow-Origin: *\r\n\
Content-Length: {}\r\n\
\r\n",
        body.len()
    );
    let _ = stream.write_all(header.as_bytes());
    let _ = stream.write_all(body.as_bytes());
}

/// Dispatcher principal del IPC HTTP.
/// Los comandos de ventana van por eval_tx (respuesta inmediata ok:true).
/// Todo lo demás resuelve aquí mismo y escribe la respuesta HTTP directamente.
fn dispatch_ipc_cmd(
    cmd:    &str,
    v:      &Value,
    stream: &mut std::net::TcpStream,
    cfg:    &IpcServerConfig,
) {
    match cmd {

        // ── Comandos de ventana — delegar al event loop via eval_tx ───────────
        // Responden ok:true inmediatamente; el efecto ocurre en el siguiente tick.

        "setTitle" => {
            let t = v["value"].as_str().unwrap_or("");
            let js = format!("document.title = {};",
                serde_json::to_string(t).unwrap_or("".into()));
            let _ = cfg.eval_tx.send(js);
            ipc_respond(stream, true, Value::Bool(true), None);
        }

        "close" => {
            *cfg.should_close.lock().unwrap() = true;
            ipc_respond(stream, true, Value::Bool(true), None);
        }

        "toggleFullscreen" => {
            let mut fs = cfg.is_fullscreen.lock().unwrap();
            *fs = !*fs;
            let val = *fs;
            drop(fs);
            let _ = cfg.eval_tx.send(format!("window.__vspk_fs_req = {};", val));
            ipc_respond(stream, true, Value::Bool(val), None);
        }

        "openDevtools" => {
            if cfg.devtools_enabled {
                let _ = cfg.eval_tx.send("window.__vspk_devtools_req = true;".into());
            }
            ipc_respond(stream, true, Value::Bool(cfg.devtools_enabled), None);
        }

        "confirmClose" => {
            let _ = cfg.close_tx.try_send(CloseSignal::Confirm);
            ipc_respond(stream, true, Value::Bool(true), None);
        }

        "cancelClose" => {
            let _ = cfg.close_tx.try_send(CloseSignal::Cancel);
            ipc_respond(stream, true, Value::Bool(true), None);
        }

        // ── Notificación de escritorio ─────────────────────────────────────────

        "notify" => {
            handle_notify(v);
            ipc_respond(stream, true, Value::Bool(true), None);
        }

        // ── Portapapeles ──────────────────────────────────────────────────────

        "clipboardWrite" => {
            let text = v["text"].as_str().unwrap_or("").to_string();
            // Ejecutar en hilo para no bloquear (arboard puede tardar en Windows)
            let (tx, rx) = std::sync::mpsc::channel();
            std::thread::spawn(move || {
                let ok = arboard::Clipboard::new()
                    .and_then(|mut cb| cb.set_text(text))
                    .is_ok();
                let _ = tx.send(ok);
            });
            let ok = rx.recv().unwrap_or(false);
            ipc_respond(stream, ok, Value::Bool(ok),
                if ok { None } else { Some("clipboard error") });
        }

        "clipboardRead" => {
            let (tx, rx) = std::sync::mpsc::channel();
            std::thread::spawn(move || {
                let result = arboard::Clipboard::new()
                    .ok()
                    .and_then(|mut cb| cb.get_text().ok());
                let _ = tx.send(result);
            });
            match rx.recv().unwrap_or(None) {
                Some(text) => ipc_respond(stream, true, Value::String(text), None),
                None       => ipc_respond(stream, false, Value::Null, Some("clipboard vacío")),
            }
        }

        // ── Diálogo nativo de archivo ─────────────────────────────────────────
        // Bloquea hasta que el usuario elige (rfd es síncrono en el hilo que llama)

        "dialog" => {
            let kind  = v["kind"].as_str().unwrap_or("open").to_string();
            let title = v["title"].as_str().unwrap_or("").to_string();
            let (tx, rx) = std::sync::mpsc::channel();
            std::thread::spawn(move || {
                let result: Option<String> = match kind.as_str() {
                    "open" => {
                        let mut d = rfd::FileDialog::new();
                        if !title.is_empty() { d = d.set_title(&title); }
                        d.pick_file().map(|p| p.to_string_lossy().into_owned())
                    }
                    "save" => {
                        let mut d = rfd::FileDialog::new();
                        if !title.is_empty() { d = d.set_title(&title); }
                        d.save_file().map(|p| p.to_string_lossy().into_owned())
                    }
                    "folder" => {
                        let mut d = rfd::FileDialog::new();
                        if !title.is_empty() { d = d.set_title(&title); }
                        d.pick_folder().map(|p| p.to_string_lossy().into_owned())
                    }
                    _ => None,
                };
                let _ = tx.send(result);
            });
            let result = rx.recv().unwrap_or(None);
            let json_result = match result {
                Some(s) => Value::String(s),
                None    => Value::Null,
            };
            ipc_respond(stream, true, json_result, None);
        }

        // ── Fetch HTTP/HTTPS ──────────────────────────────────────────────────

        "fetch" => {
            let url      = v["url"].as_str().unwrap_or("").to_string();
            let method   = v["method"].as_str().unwrap_or("GET").to_uppercase();
            let timeout  = v["timeout"].as_u64().unwrap_or(15);
            let redirect = v["redirect"].as_str().unwrap_or("follow").to_string();
            let body_val = match &v["body"] {
                Value::String(s) => Some(s.as_bytes().to_vec()),
                Value::Array(_) | Value::Object(_) =>
                    serde_json::to_vec(&v["body"]).ok(),
                _ => None,
            };
            let custom_headers: Vec<(String, String)> = v["headers"]
                .as_object()
                .map(|obj| obj.iter()
                    .filter_map(|(k, val)| val.as_str().map(|s| (k.clone(), s.to_string())))
                    .collect())
                .unwrap_or_default();

            let (tx, rx) = std::sync::mpsc::channel();
            std::thread::spawn(move || {
                use reqwest::blocking::ClientBuilder;
                use reqwest::redirect::Policy;
                use reqwest::Method;

                let redir = match redirect.as_str() {
                    "manual" | "error" => Policy::none(),
                    _                  => Policy::limited(10),
                };
                let client = match ClientBuilder::new()
                    .timeout(std::time::Duration::from_secs(timeout))
                    .redirect(redir).build()
                {
                    Ok(c)  => c,
                    Err(e) => { let _ = tx.send(Err(e.to_string())); return; }
                };

                let req_method = method.parse::<Method>().unwrap_or(Method::GET);
                let mut req = client.request(req_method, &url)
                    .header("User-Agent", "vspk/1.0");
                for (k, v) in &custom_headers { req = req.header(k.as_str(), v.as_str()); }
                if let Some(b) = body_val { req = req.body(b); }

                let resp = match req.send() {
                    Ok(r)  => r,
                    Err(e) => { let _ = tx.send(Err(e.to_string())); return; }
                };

                let status = resp.status().as_u16();
                let resp_headers: serde_json::Map<String, Value> = resp.headers().iter()
                    .filter_map(|(k, v)| v.to_str().ok().map(|s|
                        (k.as_str().to_string(), Value::String(s.to_string()))))
                    .collect();

                match resp.bytes() {
                    Ok(bytes) => {
                        let (body_val, binary) = match String::from_utf8(bytes.to_vec()) {
                            Ok(s)  => (Value::String(s), false),
                            Err(_) => (Value::String(base64_encode(&bytes)), true),
                        };
                        let result = serde_json::json!({
                            "ok":      status >= 200 && status < 300,
                            "status":  status,
                            "headers": resp_headers,
                            "body":    body_val,
                            "binary":  binary,
                        });
                        let _ = tx.send(Ok(result));
                    }
                    Err(e) => { let _ = tx.send(Err(e.to_string())); }
                }
            });
            match rx.recv().unwrap_or(Err("timeout".into())) {
                Ok(result) => ipc_respond(stream, true, result, None),
                Err(e)     => ipc_respond(stream, false, Value::Null, Some(&e)),
            }
        }

        // ── Entorno ───────────────────────────────────────────────────────────

        "env" => {
            let result = if let Some(key) = v["key"].as_str() {
                match std::env::var(key) {
                    Ok(val) => Value::String(val),
                    Err(_)  => Value::Null,
                }
            } else {
                Value::Object(std::env::vars()
                    .map(|(k, v)| (k, Value::String(v)))
                    .collect())
            };
            ipc_respond(stream, true, result, None);
        }

        // ── Acceso a archivos ─────────────────────────────────────────────────

        "readFile" => {
            let path     = v["path"].as_str().unwrap_or("").to_string();
            let encoding = v["encoding"].as_str().unwrap_or("utf8").to_string();
            let (tx, rx) = std::sync::mpsc::channel();
            std::thread::spawn(move || {
                let r = match std::fs::read(&path) {
                    Ok(bytes) => {
                        let val = if encoding == "base64" {
                            Value::String(base64_encode(&bytes))
                        } else {
                            match String::from_utf8(bytes.clone()) {
                                Ok(s)  => Value::String(s),
                                Err(_) => Value::String(base64_encode(&bytes)),
                            }
                        };
                        Ok(val)
                    }
                    Err(e) => Err(e.to_string()),
                };
                let _ = tx.send(r);
            });
            match rx.recv().unwrap_or(Err("timeout".into())) {
                Ok(v)  => ipc_respond(stream, true, v, None),
                Err(e) => ipc_respond(stream, false, Value::Null, Some(&e)),
            }
        }

        "writeFile" => {
            let path     = v["path"].as_str().unwrap_or("").to_string();
            let encoding = v["encoding"].as_str().unwrap_or("utf8").to_string();
            let data     = v["data"].as_str().unwrap_or("").to_string();
            let (tx, rx) = std::sync::mpsc::channel();
            std::thread::spawn(move || {
                let bytes = if encoding == "base64" {
                    base64_decode(&data)
                } else {
                    data.into_bytes()
                };
                let r = std::fs::write(&path, &bytes)
                    .map(|_| Value::Bool(true))
                    .map_err(|e| e.to_string());
                let _ = tx.send(r);
            });
            match rx.recv().unwrap_or(Err("timeout".into())) {
                Ok(v)  => ipc_respond(stream, true, v, None),
                Err(e) => ipc_respond(stream, false, Value::Null, Some(&e)),
            }
        }

        "exists" => {
            let path   = v["path"].as_str().unwrap_or("");
            let exists = std::path::Path::new(path).exists();
            ipc_respond(stream, true, Value::Bool(exists), None);
        }

        "readDir" => {
            let path = v["path"].as_str().unwrap_or(".").to_string();
            let (tx, rx) = std::sync::mpsc::channel();
            std::thread::spawn(move || {
                let r = match std::fs::read_dir(&path) {
                    Ok(entries) => {
                        let list: Vec<Value> = entries
                            .filter_map(|e| e.ok())
                            .map(|e| {
                                let p    = e.path();
                                let meta = e.metadata().ok();
                                serde_json::json!({
                                    "name":  e.file_name().to_string_lossy().to_string(),
                                    "path":  p.to_string_lossy().to_string(),
                                    "isDir": meta.as_ref().map(|m| m.is_dir()).unwrap_or(false),
                                    "size":  meta.as_ref().map(|m| m.len()).unwrap_or(0),
                                })
                            })
                            .collect();
                        Ok(Value::Array(list))
                    }
                    Err(e) => Err(e.to_string()),
                };
                let _ = tx.send(r);
            });
            match rx.recv().unwrap_or(Err("timeout".into())) {
                Ok(v)  => ipc_respond(stream, true, v, None),
                Err(e) => ipc_respond(stream, false, Value::Null, Some(&e)),
            }
        }

        // ── Watch de archivos ─────────────────────────────────────────────────
        // El watcher vive en cfg.watchers; los eventos se envían al JS
        // via eval_tx (postMessage) porque el watch es push, no pull.

        "watch" => {
            use notify::{RecursiveMode, Watcher};
            let cb_id    = match v["__cb"].as_u64() {
                Some(id) => id,
                None     => {
                    ipc_respond(stream, false, Value::Null, Some("falta __cb"));
                    return;
                }
            };
            let path_str = match v["path"].as_str() {
                Some(p)  => p.to_string(),
                None     => {
                    ipc_respond(stream, false, Value::Null, Some("falta path"));
                    return;
                }
            };
            let tx_eval = cfg.eval_tx.clone();
            let watch_path = {
                let p = std::path::Path::new(&path_str);
                if p.is_absolute() { p.to_path_buf() } else { cfg.exe_dir.join(p) }
            };

            let mut watcher = match notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
                if let Ok(event) = res {
                    use notify::EventKind::*;
                    if !matches!(event.kind, Modify(_) | Create(_) | Remove(_)) { return; }
                    for path in &event.paths {
                        let path_json = serde_json::to_string(&path.to_string_lossy().to_string())
                            .unwrap_or("".into());
                        // Push al JS via postMessage (único caso que sigue usando eval_tx)
                        let js = format!(
                            "window.postMessage({{__vspk_reply:{cb},result:{p},__watch_keep:true}},'*')",
                            cb = cb_id, p = path_json,
                        );
                        let _ = tx_eval.send(js);
                    }
                }
            }) {
                Ok(w)  => w,
                Err(e) => {
                    ipc_respond(stream, false, Value::Null, Some(&e.to_string()));
                    return;
                }
            };

            if let Err(e) = watcher.watch(&watch_path, RecursiveMode::Recursive) {
                ipc_respond(stream, false, Value::Null, Some(&e.to_string()));
                return;
            }

            cfg.watchers.lock().unwrap().insert(cb_id, watcher);
            ipc_respond(stream, true, Value::Number(cb_id.into()), None);
        }

        "watchStop" => {
            let watch_id = v["watchId"].as_u64().unwrap_or(0);
            cfg.watchers.lock().unwrap().remove(&watch_id);
            ipc_respond(stream, true, Value::Bool(true), None);
        }


        // ── Shell — ejecutar proceso y capturar stdout/stderr ─────────────────
        //
        // invoke('shell', {
        //   cmd:      'spork datos.htx',   // comando + args como string
        //   args:     ['--flag'],           // args extra opcionales
        //   stdin:    '{"x":1}',            // opcional
        //   cwd:      '/ruta',              // directorio de trabajo, default exe_dir
        //   timeout:  10,                   // segundos, default 30
        //   encoding: 'utf8'|'base64',      // default 'utf8'
        //   stream:   false,                // true → push lines via postMessage
        // })
        // → { ok, stdout, stderr, code }   (stream:false)
        // → { ok, id }  + postMessage lines (stream:true)

        "shell" => {
            let raw_cmd  = v["cmd"].as_str().unwrap_or("").to_string();
            if raw_cmd.is_empty() {
                ipc_respond(stream, false, Value::Null, Some("falta cmd"));
                return;
            }

            // Parsear cmd en programa + args (split simple por espacios,
            // respetando comillas simples y dobles)
            let (prog, mut base_args) = shell_split(&raw_cmd);

            // args extra del JSON
            if let Some(arr) = v["args"].as_array() {
                for a in arr {
                    if let Some(s) = a.as_str() { base_args.push(s.to_string()); }
                }
            }

            let stdin_data = v["stdin"].as_str().map(|s| s.to_string());
            let cwd = v["cwd"].as_str()
                .map(|s| std::path::PathBuf::from(s))
                .unwrap_or_else(|| cfg.exe_dir.clone());
            let timeout_secs = v["timeout"].as_u64().unwrap_or(30);
            let encoding     = v["encoding"].as_str().unwrap_or("utf8").to_string();
            let do_stream    = v["stream"].as_bool().unwrap_or(false);

            if do_stream {
                // ── Modo streaming: push líneas via postMessage ───────────────
                // Responde inmediatamente con { ok: true, id } y luego
                // envía cada línea como postMessage {__vspk_shell: id, line, done}
                let stream_id = v["__cb"].as_u64().unwrap_or(0);
                if stream_id == 0 {
                    ipc_respond(stream, false, Value::Null, Some("stream requiere __cb"));
                    return;
                }
                let eval_tx = cfg.eval_tx.clone();
                ipc_respond(stream, true, serde_json::json!({"id": stream_id}), None);

                std::thread::spawn(move || {
                    use std::io::{BufRead, BufReader, Write};
                    use std::process::{Command, Stdio};

                    let mut child = match Command::new(&prog)
                        .args(&base_args)
                        .current_dir(&cwd)
                        .stdin(Stdio::piped())
                        .stdout(Stdio::piped())
                        .stderr(Stdio::piped())
                        .spawn()
                    {
                        Ok(c)  => c,
                        Err(e) => {
                            let js = format!(
                                "window.postMessage({{__vspk_shell:{},error:{},done:true}},'*')",
                                stream_id,
                                serde_json::to_string(&e.to_string()).unwrap_or("\"error\"".into())
                            );
                            let _ = eval_tx.send(js);
                            return;
                        }
                    };

                    // Escribir stdin
                    if let Some(ref data) = stdin_data {
                        if let Some(ref mut stdin) = child.stdin {
                            let _ = stdin.write_all(data.as_bytes());
                        }
                    }
                    drop(child.stdin.take());

                    // Leer stdout línea a línea
                    if let Some(stdout) = child.stdout.take() {
                        for line in BufReader::new(stdout).lines() {
                            let line = line.unwrap_or_default();
                            let js = format!(
                                "window.postMessage({{__vspk_shell:{id},line:{line},done:false}},'*')",
                                id   = stream_id,
                                line = serde_json::to_string(&line).unwrap_or("\"\"".into()),
                            );
                            let _ = eval_tx.send(js);
                        }
                    }

                    let code = child.wait().map(|s| s.code().unwrap_or(-1)).unwrap_or(-1);
                    let js = format!(
                        "window.postMessage({{__vspk_shell:{},done:true,code:{}}},'*')",
                        stream_id, code
                    );
                    let _ = eval_tx.send(js);
                });

            } else {
                // ── Modo bloqueante: esperar y devolver stdout/stderr completos ─
                let (tx, rx) = std::sync::mpsc::channel();
                let _exe_dir  = cfg.exe_dir.clone();

                std::thread::spawn(move || {
                    use std::io::Write;
                    use std::process::{Command, Stdio};
                    use std::time::{Duration, Instant};

                    let mut child = match Command::new(&prog)
                        .args(&base_args)
                        .current_dir(&cwd)
                        .stdin(if stdin_data.is_some() { Stdio::piped() } else { Stdio::null() })
                        .stdout(Stdio::piped())
                        .stderr(Stdio::piped())
                        .spawn()
                    {
                        Ok(c)  => c,
                        Err(e) => { let _ = tx.send(Err(e.to_string())); return; }
                    };

                    if let Some(ref data) = stdin_data {
                        if let Some(ref mut stdin) = child.stdin {
                            let _ = stdin.write_all(data.as_bytes());
                        }
                    }
                    drop(child.stdin.take());

                    // Leer todo stdout y stderr en hilos separados para evitar deadlock
                    let stdout_child = child.stdout.take();
                    let stderr_child = child.stderr.take();

                    let (so_tx, so_rx) = std::sync::mpsc::channel::<Vec<u8>>();
                    let (se_tx, se_rx) = std::sync::mpsc::channel::<Vec<u8>>();

                    if let Some(out) = stdout_child {
                        std::thread::spawn(move || {
                            use std::io::Read;
                            let mut buf = Vec::new();
                            let _ = std::io::BufReader::new(out).read_to_end(&mut buf);
                            let _ = so_tx.send(buf);
                        });
                    } else { let _ = so_tx.send(vec![]); }

                    if let Some(err) = stderr_child {
                        std::thread::spawn(move || {
                            use std::io::Read;
                            let mut buf = Vec::new();
                            let _ = std::io::BufReader::new(err).read_to_end(&mut buf);
                            let _ = se_tx.send(buf);
                        });
                    } else { let _ = se_tx.send(vec![]); }

                    // Timeout via wait con deadline
                    let deadline = Instant::now() + Duration::from_secs(timeout_secs);
                    let code = loop {
                        match child.try_wait() {
                            Ok(Some(s)) => break s.code().unwrap_or(-1),
                            Ok(None)    => {
                                if Instant::now() > deadline {
                                    let _ = child.kill();
                                    break -1;
                                }
                                std::thread::sleep(Duration::from_millis(50));
                            }
                            Err(_) => break -1,
                        }
                    };

                    let stdout_bytes = so_rx.recv().unwrap_or_default();
                    let stderr_bytes = se_rx.recv().unwrap_or_default();

                    let stdout_val = if encoding == "base64" {
                        Value::String(base64_encode(&stdout_bytes))
                    } else {
                        Value::String(String::from_utf8_lossy(&stdout_bytes).into_owned())
                    };
                    let stderr_val = Value::String(
                        String::from_utf8_lossy(&stderr_bytes).into_owned()
                    );

                    let _ = tx.send(Ok((code, stdout_val, stderr_val)));
                });

                match rx.recv().unwrap_or(Err("timeout interno".into())) {
                    Ok((code, stdout, stderr)) => {
                        let result = serde_json::json!({
                            "ok":     code == 0,
                            "code":   code,
                            "stdout": stdout,
                            "stderr": stderr,
                        });
                        ipc_respond(stream, true, result, None);
                    }
                    Err(e) => ipc_respond(stream, false, Value::Null, Some(&e)),
                }
            }
        }

        // ── Emit hacia clientes IPC externos ──────────────────────────────────

        "emit" => {
            let event   = v["event"].as_str().unwrap_or("event").to_string();
            let payload = v["payload"].clone();
            let msg = serde_json::json!({
                "__vspk_emit": true,
                "event":   event,
                "payload": payload,
            });
            // Broadcast al socket IPC externo (Python, Go legacy)
            let channels = cfg.ipc_emit.lock().unwrap();
            for tx in channels.values() {
                let _ = tx.send(msg.clone());
            }
            drop(channels);
            // Broadcast a clientes WebSocket conectados
            let ws_msg = serde_json::to_string(&msg).unwrap_or_default();
            ws_broadcast(&cfg.ws_clients, &ws_msg);
            ipc_respond(stream, true, Value::Bool(true), None);
        }

        other => {
            ipc_respond(stream, false, Value::Null,
                Some(&format!("comando desconocido: {other}")));
        }
    }
}


/// Divide un comando en (programa, args) respetando comillas simples y dobles.
/// "spork foo.htx --flag" → ("spork", ["foo.htx", "--flag"])
/// "\"mi prog\" arg" → ("mi prog", ["arg"])
fn shell_split(cmd: &str) -> (String, Vec<String>) {
    let mut tokens: Vec<String> = Vec::new();
    let mut cur    = String::new();
    let mut in_q: Option<char> = None;

    for ch in cmd.chars() {
        match (ch, in_q) {
            ('"',  None)       => { in_q = Some('"'); }
            ('\'', None)       => { in_q = Some('\''); }
            ('"',  Some('"'))  => { in_q = None; }
            ('\'', Some('\'')) => { in_q = None; }
            (' ',  None)       => {
                if !cur.is_empty() { tokens.push(cur.clone()); cur.clear(); }
            }
            _                  => { cur.push(ch); }
        }
    }
    if !cur.is_empty() { tokens.push(cur); }

    if tokens.is_empty() { return (String::new(), vec![]); }
    let prog = tokens.remove(0);
    (prog, tokens)
}


// ── Servidor WebSocket bidireccional ─────────────────────────────────────────
//
// Puerto aleatorio en 127.0.0.1. Los clientes externos (Python, Go, C, Node)
// se conectan y reciben/envían mensajes JSON directamente.
//
// Protocolo (mensajes JSON, un frame de texto por mensaje):
//
//   Cliente → vspk:
//     { "cmd": "eval",      "js": "..." }           → ejecutar JS en WebView
//     { "cmd": "emit",      "event": "...", "payload": {...} } → emit IPC
//     { "cmd": "setState",  "key": "...", "value": ... }       → eval __set()
//     { "cmd": "subscribe", "events": ["click","..."] }        → filtrar eventos
//
//   vspk → cliente:
//     { "type": "emit",    "event": "...", "payload": {...} }  → evento JS→exterior
//     { "type": "state",   "key":   "...", "value":  ... }     → cambio de estado
//     { "type": "pong" }                                        → keepalive
//
// Uso desde Python:
//   import websocket, json
//   ws = websocket.create_connection(f"ws://127.0.0.1:{port}")
//   ws.send(json.dumps({"cmd":"eval","js":"alert('hola')"}))
//   msg = json.loads(ws.recv())
//
// Uso desde JS externo:
//   const ws = new WebSocket(`ws://127.0.0.1:${port}`);
//   ws.onmessage = e => console.log(JSON.parse(e.data));

use std::sync::{Arc, Mutex};

pub type WsClients = Arc<Mutex<Vec<std::sync::mpsc::Sender<String>>>>;

pub fn new_ws_clients() -> WsClients {
    Arc::new(Mutex::new(Vec::new()))
}

/// Arranca el servidor WebSocket en un puerto aleatorio.
/// Devuelve el puerto asignado.
pub fn start_ws_server(
    eval_tx:    std::sync::mpsc::Sender<String>,
    ws_clients: WsClients,
    ipc_emit:   crate::vspk_ipc::NotifyChannels,
) -> u16 {
    use std::net::TcpListener;

    let listener = TcpListener::bind("127.0.0.1:0")
        .expect("WS: no se pudo abrir puerto");
    let port = listener.local_addr().unwrap().port();

    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(stream) = stream else { continue };
            let eval_tx    = eval_tx.clone();
            let ws_clients = ws_clients.clone();
            let ipc_emit   = ipc_emit.clone();
            std::thread::spawn(move || {
                ws_handle_client(stream, eval_tx, ws_clients, ipc_emit);
            });
        }
    });

    port
}

/// Broadcast a todos los clientes WS conectados.
/// Llamado por el ipc_handler cuando el JS emite un evento.
pub fn ws_broadcast(clients: &WsClients, msg: &str) {
    let mut guard = clients.lock().unwrap();
    guard.retain(|tx| tx.send(msg.to_string()).is_ok());
}

fn ws_handle_client(
    mut stream: std::net::TcpStream,
    eval_tx:    std::sync::mpsc::Sender<String>,
    ws_clients: WsClients,
    ipc_emit:   crate::vspk_ipc::NotifyChannels,
) {
    use std::io::{Read, Write};

    // ── Handshake HTTP→WS (RFC 6455) ─────────────────────────────────────────
    let key = match ws_read_handshake(&mut stream) {
        Some(k) => k,
        None    => return,
    };
    let accept = ws_accept_key(&key);
    let response = format!(
        "HTTP/1.1 101 Switching Protocols\r\n\
         Upgrade: websocket\r\n\
         Connection: Upgrade\r\n\
         Sec-WebSocket-Accept: {}\r\n\r\n",
        accept
    );
    if stream.write_all(response.as_bytes()).is_err() { return; }

    // ── Canal de escritura hacia este cliente ─────────────────────────────────
    let (tx, rx) = std::sync::mpsc::channel::<String>();
    ws_clients.lock().unwrap().push(tx);

    let stream2 = match stream.try_clone() {
        Ok(s)  => s,
        Err(_) => return,
    };

    // Hilo escritor — envía frames WS texto al cliente
    std::thread::spawn(move || {
        let mut w = stream2;
        for msg in rx {
            if ws_send_text(&mut w, &msg).is_err() { break; }
        }
    });

    // ── Loop lector — recibe frames del cliente ───────────────────────────────
    loop {
        let text = match ws_recv_text(&mut stream) {
            Some(t) => t,
            None    => break,
        };

        let v: Value = match serde_json::from_str(&text) {
            Ok(v)  => v,
            Err(_) => continue,
        };

        match v["cmd"].as_str().unwrap_or("") {
            // Ejecutar JS en el WebView
            "eval" => {
                if let Some(js) = v["js"].as_str() {
                    let _ = eval_tx.send(js.to_string());
                }
            }
            // Actualizar estado reactivo — dispara __set() en el WebView
            "setState" => {
                if let (Some(key), val) = (v["key"].as_str(), &v["value"]) {
                    let js = format!(
                        "window.__set({},{});",
                        serde_json::to_string(key).unwrap_or("\"\"".into()),
                        serde_json::to_string(val).unwrap_or("null".into()),
                    );
                    let _ = eval_tx.send(js);
                }
            }
            // Emitir evento al canal IPC externo (socket/pipe)
            "emit" => {
                let event   = v["event"].as_str().unwrap_or("event").to_string();
                let payload = v["payload"].clone();
                let msg = serde_json::json!({
                    "__vspk_emit": true,
                    "event":   event,
                    "payload": payload,
                });
                let channels = ipc_emit.lock().unwrap();
                for tx in channels.values() {
                    let _ = tx.send(msg.clone());
                }
            }
            // Ping → Pong
            "ping" => {
                // La respuesta ya fue enviada via el canal de escritura
                // si el cliente usa ping frame nativo — aquí manejamos ping JSON
                let _ = eval_tx.send(String::new()); // no-op, solo keepalive
            }
            _ => {}
        }
    }
}

// ── RFC 6455 — handshake, framing ────────────────────────────────────────────

fn ws_read_handshake(stream: &mut std::net::TcpStream) -> Option<String> {
    use std::io::Read;
    let mut buf = [0u8; 4096];
    let n = stream.read(&mut buf).ok()?;
    let req = std::str::from_utf8(&buf[..n]).ok()?;
    // Extraer Sec-WebSocket-Key
    for line in req.lines() {
        if let Some(rest) = line.strip_prefix("Sec-WebSocket-Key:") {
            return Some(rest.trim().to_string());
        }
    }
    None
}

fn ws_accept_key(key: &str) -> String {
    // SHA-1(key + GUID) → base64
    const GUID: &str = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
    let input = format!("{}{}", key, GUID);
    let hash  = sha1_bytes(input.as_bytes());
    base64_encode(&hash)
}

/// SHA-1 sin dependencias — implementación directa del estándar.
fn sha1_bytes(data: &[u8]) -> [u8; 20] {
    let mut h: [u32; 5] = [0x67452301,0xEFCDAB89,0x98BADCFE,0x10325476,0xC3D2E1F0];
    let bit_len = (data.len() as u64) * 8;

    // Pre-processing: padding
    let mut msg = data.to_vec();
    msg.push(0x80);
    while msg.len() % 64 != 56 { msg.push(0); }
    msg.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in msg.chunks(64) {
        let mut w = [0u32; 80];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([chunk[i*4],chunk[i*4+1],chunk[i*4+2],chunk[i*4+3]]);
        }
        for i in 16..80 {
            w[i] = (w[i-3]^w[i-8]^w[i-14]^w[i-16]).rotate_left(1);
        }
        let (mut a,mut b,mut c,mut d,mut e) = (h[0],h[1],h[2],h[3],h[4]);
        for i in 0..80 {
            let (f,k) = match i {
                0..=19  => ((b&c)|((!b)&d), 0x5A827999u32),
                20..=39 => (b^c^d,           0x6ED9EBA1),
                40..=59 => ((b&c)|(b&d)|(c&d),0x8F1BBCDC),
                _       => (b^c^d,           0xCA62C1D6),
            };
            let temp = a.rotate_left(5)
                .wrapping_add(f)
                .wrapping_add(e)
                .wrapping_add(k)
                .wrapping_add(w[i]);
            e=d; d=c; c=b.rotate_left(30); b=a; a=temp;
        }
        h[0]=h[0].wrapping_add(a); h[1]=h[1].wrapping_add(b);
        h[2]=h[2].wrapping_add(c); h[3]=h[3].wrapping_add(d);
        h[4]=h[4].wrapping_add(e);
    }
    let mut out = [0u8; 20];
    for (i, &v) in h.iter().enumerate() {
        out[i*4..i*4+4].copy_from_slice(&v.to_be_bytes());
    }
    out
}

/// Enviar un frame WebSocket de texto (opcode 0x01).
fn ws_send_text(stream: &mut impl std::io::Write, text: &str) -> std::io::Result<()> {
    let data = text.as_bytes();
    let len  = data.len();
    // FIN=1, opcode=text(1)
    stream.write_all(&[0x81])?;
    if len < 126 {
        stream.write_all(&[len as u8])?;
    } else if len < 65536 {
        stream.write_all(&[126, (len >> 8) as u8, (len & 0xFF) as u8])?;
    } else {
        stream.write_all(&[127])?;
        stream.write_all(&(len as u64).to_be_bytes())?;
    }
    stream.write_all(data)?;
    stream.flush()
}

/// Recibir un frame WebSocket y devolver el payload como String.
/// Soporta frames de texto y close/ping/pong; ignora binario.
fn ws_recv_text(stream: &mut impl std::io::Read) -> Option<String> {
    let mut hdr = [0u8; 2];
    stream.read_exact(&mut hdr).ok()?;

    let _fin   = hdr[0] & 0x80 != 0;
    let opcode = hdr[0] & 0x0F;
    let masked = hdr[1] & 0x80 != 0;
    let mut payload_len = (hdr[1] & 0x7F) as usize;

    if payload_len == 126 {
        let mut b = [0u8; 2];
        stream.read_exact(&mut b).ok()?;
        payload_len = u16::from_be_bytes(b) as usize;
    } else if payload_len == 127 {
        let mut b = [0u8; 8];
        stream.read_exact(&mut b).ok()?;
        payload_len = u64::from_be_bytes(b) as usize;
    }

    let mask = if masked {
        let mut m = [0u8; 4];
        stream.read_exact(&mut m).ok()?;
        Some(m)
    } else { None };

    let mut payload = vec![0u8; payload_len];
    stream.read_exact(&mut payload).ok()?;

    if let Some(m) = mask {
        for (i, b) in payload.iter_mut().enumerate() { *b ^= m[i % 4]; }
    }

    match opcode {
        0x01 => String::from_utf8(payload).ok(), // text
        0x08 => None,                              // close
        _    => Some(String::new()),               // ping/pong/binary → ignorar
    }
}


/// Codificación Base64 estándar (RFC 4648) sin dependencias extra.
fn base64_encode(data: &[u8]) -> String {
    const ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((data.len() + 2) / 3 * 4);
    for chunk in data.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = chunk.get(1).copied().unwrap_or(0) as u32;
        let b2 = chunk.get(2).copied().unwrap_or(0) as u32;
        let n  = (b0 << 16) | (b1 << 8) | b2;
        out.push(ALPHABET[((n >> 18) & 0x3F) as usize] as char);
        out.push(ALPHABET[((n >> 12) & 0x3F) as usize] as char);
        out.push(if chunk.len() > 1 { ALPHABET[((n >> 6) & 0x3F) as usize] as char } else { '=' });
        out.push(if chunk.len() > 2 { ALPHABET[(n & 0x3F) as usize]         as char } else { '=' });
    }
    out
}

/// Decodificación Base64 estándar (RFC 4648) sin dependencias extra.
fn base64_decode(s: &str) -> Vec<u8> {
    const DECODE: [u8; 256] = {
        let mut t = [255u8; 256];
        let enc = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        let mut i = 0usize;
        while i < 64 { t[enc[i] as usize] = i as u8; i += 1; }
        t
    };
    let s   = s.as_bytes();
    let len = s.len();
    let mut out = Vec::with_capacity(len / 4 * 3);
    let mut i = 0usize;
    while i + 3 < len {
        let [a, b, c, d] = [DECODE[s[i] as usize], DECODE[s[i+1] as usize],
                            DECODE[s[i+2] as usize], DECODE[s[i+3] as usize]];
        if a == 255 || b == 255 { break; }
        let n = ((a as u32) << 18) | ((b as u32) << 12) | ((c as u32) << 6) | (d as u32);
        out.push((n >> 16) as u8);
        if s[i+2] != b'=' { out.push((n >> 8) as u8); }
        if s[i+3] != b'=' { out.push(n as u8); }
        i += 4;
    }
    out
}
