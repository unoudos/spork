// vspk_api.rs — soporte de diálogos y utilidades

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
        let _ = notify_rust::Notification::new().summary(&title).body(&body).show();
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

pub fn handle_fetch_all(_v: &Value, _eval_tx: &Sender<String>) {}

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
pub struct RouteConfigExt {
    pub file:         Option<String>,
    pub body:         Option<String>,
    pub content_type: String,
}
