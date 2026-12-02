//! host — el equivalente de spkui.spk para Studio, en Rust nativo.
//!
//! Misma mecánica que el puente de Spork: servidor HTTP local (tiny_http) con SSE en /events, eventos de la página por
//! POST /event/<nombre>, y `spkui.exe` como ventana (WebView) abierta sobre un .htv generado. Así `index.htv`, `studio.js` y
//! spkui.exe no cambian.

use crate::{path_dir, PickCb, PreviewWin, Studio, Gui};
use std::cell::RefCell;
use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;

type Clients = Arc<Mutex<Vec<Sender<Vec<u8>>>>>;
type Queue = Arc<Mutex<VecDeque<(String, String)>>>; // (nombre del evento, cuerpo)

// tiny_http solo hace flush al llenar el BufWriter: se rellena cada envío con un comentario SSE de 16 KB (como el puente de Spork)
fn sse_pad() -> Vec<u8> { format!(":{}\n\n", " ".repeat(16384)).into_bytes() }

struct SseReader { rx: Receiver<Vec<u8>>, buf: Vec<u8>, pos: usize }
impl std::io::Read for SseReader {
    fn read(&mut self, out: &mut [u8]) -> std::io::Result<usize> {
        loop {
            if self.pos < self.buf.len() { let n = out.len().min(self.buf.len() - self.pos); out[..n].copy_from_slice(&self.buf[self.pos..self.pos + n]); self.pos += n; return Ok(n); }
            match self.rx.recv() { Ok(c) => { self.buf = c; self.pos = 0; } Err(_) => return Ok(0) }
        }
    }
}

fn start_server(port: u16, clients: Clients, queue: Queue) {
    std::thread::spawn(move || {
        let server = match tiny_http::Server::http(format!("127.0.0.1:{port}")) { Ok(s) => s, Err(e) => { eprintln!("[studio] no se pudo abrir el puerto {port}: {e}"); return; } };
        for mut req in server.incoming_requests() {
            let method = req.method().to_string().to_uppercase();
            let path = req.url().split('?').next().unwrap_or("").to_string();
            let cors = || tiny_http::Header::from_bytes("Access-Control-Allow-Origin", "*").unwrap();
            if method == "GET" && path == "/events" {
                let (tx, rx) = mpsc::channel::<Vec<u8>>();
                let _ = tx.send(sse_pad());
                clients.lock().unwrap().push(tx);
                let headers = vec![tiny_http::Header::from_bytes("Content-Type", "text/event-stream").unwrap(), tiny_http::Header::from_bytes("Cache-Control", "no-cache").unwrap(), cors()];
                let resp = tiny_http::Response::new(tiny_http::StatusCode(200), headers, SseReader { rx, buf: vec![], pos: 0 }, None, None);
                std::thread::spawn(move || { let _ = req.respond(resp); });
                continue;
            }
            if method == "POST" && path.starts_with("/event/") {
                let name = path.trim_start_matches("/event/").to_string();
                let mut body = String::new();
                let _ = req.as_reader().read_to_string(&mut body);
                queue.lock().unwrap().push_back((name, body));
                let _ = req.respond(tiny_http::Response::from_string("ok").with_header(cors()));
                continue;
            }
            let _ = req.respond(tiny_http::Response::from_string("Not found").with_status_code(404));
        }
    });
}

/// Ventana hija (vista previa): otro spkui.exe con su propio canal SSE `eval_<id>`.
pub struct ChildWin { child: RefCell<Child>, host: *const Host, id: String }
impl PreviewWin for ChildWin {
    fn is_open(&self) -> bool { self.child.borrow_mut().try_wait().map(|s| s.is_none()).unwrap_or(false) }
    fn eval_js(&self, js: &str) { unsafe { (*self.host).push("eval_".to_string() + &self.id, js) } }
    fn close(&self) { unsafe { (*self.host).push("eval_".to_string() + &self.id, "__spkui.close()") } }
}

pub struct Host {
    pub port: u16, token: String,
    clients: Clients, queue: Queue,
    spkui_exe: String, htv_dir: String, icon_line: String,
    dialogs: RefCell<HashMap<String, PickCb>>,
    n: RefCell<u32>,
    pending_children: RefCell<Vec<Child>>,
}

fn rand_u64() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos() as u64).unwrap_or(1) ^ ((std::process::id() as u64) << 20) }

/// spkui como librería: un `spork.exe` con `spkui.dll` (o libspkui.so/.dylib) al lado abre el .htv en su propio proceso
/// (`spork archivo.htv` → spkui_open). Así Studio no necesita spkui.exe. SPKUI_NO_DLL=1 lo desactiva.
fn find_spork_dll(root: &str) -> Option<String> {
    if std::env::var_os("SPKUI_NO_DLL").is_some() { return None; }
    let (sx, lib) = if cfg!(windows) { ("spork.exe", "spkui.dll") } else if cfg!(target_os = "macos") { ("spork", "libspkui.dylib") } else { ("spork", "libspkui.so") };
    let mut dirs: Vec<PathBuf> = vec![];
    if let Ok(d) = std::env::var("SPORK_DIR") { dirs.push(PathBuf::from(d)); }
    if let Ok(p) = std::env::var("SPKUI_DLL") { if let Some(d) = Path::new(&p).parent() { dirs.push(d.to_path_buf()); } }
    dirs.push(PathBuf::from(root)); dirs.push(PathBuf::from(path_dir(root)));
    if let Some(d) = std::env::current_exe().ok().and_then(|p| p.parent().map(|x| x.to_path_buf())) { dirs.push(d); }
    if cfg!(windows) { dirs.push(PathBuf::from(r"C:\spork")); }
    if let Some(f) = crate::which(sx) { if let Some(d) = Path::new(&f).parent() { dirs.push(d.to_path_buf()); } }
    for d in dirs { if d.join(sx).is_file() && d.join(lib).is_file() { return Some(d.join(sx).to_string_lossy().into_owned()); } }
    None
}

pub fn find_spkui(root: &str) -> String {
    let exe = if cfg!(windows) { "spkui.exe" } else { "spkui" };
    if let Ok(p) = std::env::var("SPKUI_EXE") { if Path::new(&p).is_file() { return p; } }
    if let Some(p) = find_spork_dll(root) { return p; }
    for d in [PathBuf::from(root), PathBuf::from(path_dir(root)), std::env::current_exe().ok().and_then(|p| p.parent().map(|x| x.to_path_buf())).unwrap_or_default()] {
        let p = d.join(exe); if p.is_file() { return p.to_string_lossy().into_owned(); }
    }
    crate::which(exe).unwrap_or_else(|| exe.to_string())
}

fn find_icon(root: &str) -> String {
    for n in ["icon.ico", "icon.png", "favicon.ico", "favicon.png"] { let p = Path::new(root).join(n); if p.is_file() { return p.to_string_lossy().into_owned(); } }
    if let Ok(p) = std::env::var("SPKUI_DEFAULT_ICON") { if Path::new(&p).is_file() { return p; } }
    let mut d = PathBuf::from(root);
    for _ in 0..8 { let p = d.join("spkui_default.ico"); if p.is_file() { return p.to_string_lossy().into_owned(); } if !d.pop() { break; } }
    String::new()
}

fn json_str(s: &str) -> String { serde_json::Value::String(s.to_string()).to_string() }

impl Host {
    pub fn new(root: &str) -> Host {
        let port = 20000 + (rand_u64() % 10000) as u16;
        let token = format!("{}", rand_u64() % 1_000_000_000_000);
        let (clients, queue): (Clients, Queue) = (Arc::new(Mutex::new(vec![])), Arc::new(Mutex::new(VecDeque::new())));
        start_server(port, clients.clone(), queue.clone());
        let icon = find_icon(root);
        Host { port, token, clients, queue, spkui_exe: find_spkui(root), htv_dir: root.to_string(),
            icon_line: if icon.is_empty() { String::new() } else { format!("icon: {icon}\n") },
            dialogs: RefCell::new(HashMap::new()), n: RefCell::new(0), pending_children: RefCell::new(vec![]) }
    }

    fn ev(&self, name: &str) -> String { format!("__{name}_{}", self.token) }

    /// Envía un evento SSE `event: <canal>` con el JS entre comillas JSON.
    pub fn push(&self, channel: String, js: &str) {
        let mut bytes = format!("event: {channel}\ndata: {}\n\n", json_str(js)).into_bytes();
        bytes.extend_from_slice(&sse_pad());
        self.clients.lock().unwrap().retain(|tx| tx.send(bytes.clone()).is_ok());
    }

    /// Script que inyecta la página propia: __spkui_emit (página → backend) y SSE (backend → página).
    fn inject(&self, channel: &str) -> String {
        format!("<script>\nwindow.__spkui_emit = function(name, data) {{\n  try {{ fetch('http://127.0.0.1:{p}/event/__' + name + '_{t}', {{method: 'POST', mode: 'no-cors', headers: {{'Content-Type': 'text/plain'}}, body: JSON.stringify(data)}}); }} catch(_) {{}}\n}};\n(function connectSSE() {{\n  var es = new EventSource('http://127.0.0.1:{p}/events');\n  ['{c}', 'all'].forEach(function(n) {{\n    es.addEventListener(n, function(e) {{ try {{ (0, eval)(JSON.parse(e.data)); }} catch(err) {{ console.error(err); }} }});\n  }});\n  es.onerror = function() {{ es.close(); setTimeout(connectSSE, 1000); }};\n}})();\n</script>", p = self.port, t = self.token, c = channel)
    }

    fn htv_text(&self, title: &str, w: i32, h: i32, body: &str) -> String {
        format!("title: {title}\nwidth: {w}\nheight: {h}\ndevtools: true\n{}\n{body}", self.icon_line)
    }

    fn spawn_spkui(&self, htv: &str) -> std::io::Result<Child> {
        let mut c = Command::new(&self.spkui_exe); c.arg(htv).stdin(Stdio::null());
        #[cfg(windows)] { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000); }
        c.spawn()
    }

    /// Abre la ventana principal con `index.htv` (cabecera "clave: valor", línea en blanco, HTML) y bloquea atendiendo eventos hasta que se cierra.
    pub fn run(&self, studio: &mut Studio, page: &str, title: &str, w: i32, h: i32) -> std::io::Result<()> {
        let text = std::fs::read_to_string(page)?.replace("\r\n", "\n");
        let (mut title, mut w, mut h, mut html) = (title.to_string(), w, h, text.clone());
        if let Some(i) = text.find("\n\n") {
            let head = &text[..i];
            if !head.contains('<') {
                html = text[i + 2..].to_string();
                for line in head.lines() { if let Some((k, v)) = line.split_once(':') { let v = v.trim(); match k.trim() { "title" => title = v.into(), "width" => w = v.parse().unwrap_or(w), "height" => h = v.parse().unwrap_or(h), _ => {} } } }
            }
        }
        let inj = self.inject("eval");
        let html = match html.find("</head>") { Some(i) => format!("{}{}{}", &html[..i], inj, &html[i..]), None => format!("{inj}{html}") };
        let htv = Path::new(&self.htv_dir).join(".spkui_main.htv").to_string_lossy().into_owned();
        std::fs::write(&htv, self.htv_text(&title, w, h, &html))?;
        let mut child = self.spawn_spkui(&htv)?;
        let studio_ev = self.ev("studio");
        while child.try_wait()?.is_none() {
            let msg = self.queue.lock().unwrap().pop_front();
            match msg {
                Some((name, body)) if name == studio_ev => { if let Ok(d) = serde_json::from_str(&body) { studio.studio_handle(self, &d); } }
                Some((name, body)) => { let cb = self.dialogs.borrow_mut().remove(&name); if let Some(cb) = cb {
                    let path = serde_json::from_str::<serde_json::Value>(&body).ok().and_then(|v| v["path"].as_str().map(String::from));
                    cb(studio, self, path); } }
                None => { studio.tick(self); std::thread::sleep(Duration::from_millis(15)); }
            }
        }
        studio.pv_close(); studio.stop_run();
        for mut c in self.pending_children.borrow_mut().drain(..) { let _ = c.kill(); }
        std::thread::sleep(Duration::from_millis(200));
        let _ = std::fs::remove_file(&htv);
        Ok(())
    }

    fn dialog(&self, kind: &str, title: &str, cb: PickCb) {
        let id = { let mut n = self.n.borrow_mut(); *n += 1; *n };
        let name = self.ev(&format!("d{id}"));
        self.dialogs.borrow_mut().insert(name.clone(), cb);
        let post = format!("fetch('http://127.0.0.1:{}/event/{}', {{method:'POST', mode:'no-cors', headers:{{'Content-Type':'text/plain'}}, body: JSON.stringify({{path:p}})}})", self.port, name);
        self.push("eval".into(), &format!("__spkui.dialog({{kind:'{kind}',title:{}}}).then(function(p){{{post}}})", json_str(title)));
    }
}

impl Gui for Host {
    fn eval_js(&self, js: &str) { self.push("eval".into(), js) }
    fn pick_file(&self, title: &str, cb: PickCb) { self.dialog("open", title, cb) }
    fn pick_folder(&self, title: &str, cb: PickCb) { self.dialog("folder", title, cb) }
    fn open_preview(&self, title: &str, w: i32, h: i32, page_html: &str) -> Option<Box<dyn PreviewWin>> {
        let id = { let mut n = self.n.borrow_mut(); *n += 1; format!("w{}", *n) };
        let body = format!("<!DOCTYPE html><html><head><meta charset=\"UTF-8\"><title>{title}</title></head><body style=\"margin:0\">{page_html}{}</body></html>", self.inject(&format!("eval_{id}")));
        // El .htv va en la carpeta de Studio (como .spkui_main.htv): spkui sirve los archivos desde la carpeta del .htv, y así
        // /workspace/<proyecto>/assets/… (wasm, imágenes, json) se resuelve igual en la vista previa que en la ventana principal.
        let htv = Path::new(&self.htv_dir).join(format!(".spkui_pv_{id}.htv")).to_string_lossy().into_owned();
        std::fs::write(&htv, self.htv_text(title, w, h, &body)).ok()?;
        let child = self.spawn_spkui(&htv).ok()?;
        Some(Box::new(ChildWin { child: RefCell::new(child), host: self as *const Host, id }))
    }
}
