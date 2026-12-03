// lsp.rs — puente LSP de Spork Studio (port del lsp-bridge de lite-editor).
// Lanza un servidor de lenguaje de una LISTA CERRADA (el cliente solo manda el lenguaje, nunca un comando) y reenvía mensajes JSON-RPC:
//   lsp_start {lang, root} → {id, root}    lsp_send {id, msg}    lsp_poll {id} → {msgs, alive}    lsp_stop {id}
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

/// Servidor permitido para cada lenguaje (extensión). Lo mismo que LSPDEF de lite-editor.
fn server_for(lang: &str) -> Option<(&'static str, &'static [&'static str])> {
    match lang {
        "go" => Some(("gopls", &[])),
        "c" | "cpp" | "cc" | "h" | "hpp" => Some(("clangd", &[])),
        "rs" => Some(("rust-analyzer", &[])),
        "py" => Some(("pylsp", &[])),
        "ts" | "js" | "mjs" => Some(("typescript-language-server", &["--stdio"])),
        _ => None,
    }
}

fn child_path() -> std::ffi::OsString {
    let mut dirs: Vec<PathBuf> = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect()).unwrap_or_default();
    let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")).map(PathBuf::from);
    let mut extra: Vec<PathBuf> = vec![];
    if cfg!(windows) {
        for d in [r"C:\Program Files\Go\bin", r"C:\Go\bin", r"C:\Program Files\LLVM\bin", r"C:\msys64\ucrt64\bin", r"C:\msys64\mingw64\bin", r"C:\msys64\clang64\bin"] { extra.push(PathBuf::from(d)); }
        if let Some(a) = std::env::var_os("APPDATA") { extra.push(PathBuf::from(a).join("npm")); }
    } else {
        for d in ["/usr/local/go/bin", "/usr/local/bin", "/opt/homebrew/bin"] { extra.push(PathBuf::from(d)); }
    }
    if let Some(h) = home { for d in ["go/bin", ".cargo/bin", ".local/bin", ".bun/bin"] { extra.push(h.join(d)); } }
    for d in extra { if d.is_dir() && !dirs.contains(&d) { dirs.push(d); } }
    std::env::join_paths(dirs).unwrap_or_default()
}

struct Session { stdin: ChildStdin, queue: Arc<Mutex<Vec<String>>>, alive: Arc<AtomicBool>, child: Child }

#[derive(Default)]
pub struct Hub { next: u32, s: HashMap<u32, Session> }

impl Hub {
    pub fn start(&mut self, lang: &str, root: &str) -> Value {
        let Some((prog, args)) = server_for(lang) else { return json!({"ok": false, "error": "no hay servidor LSP para este lenguaje"}) };
        #[cfg(windows)]
        let mut c = {
            use std::os::windows::process::CommandExt;
            let mut c = Command::new("cmd");
            c.arg("/c").arg(prog).args(args).creation_flags(0x0800_0000);
            c
        };
        #[cfg(not(windows))]
        let mut c = { let mut c = Command::new(prog); c.args(args); c };
        c.current_dir(root).env("PATH", child_path()).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
        let mut child = match c.spawn() { Ok(ch) => ch, Err(e) => return json!({"ok": false, "error": format!("no se pudo lanzar {prog}: {e}")}) };
        let (Some(stdin), Some(stdout)) = (child.stdin.take(), child.stdout.take()) else { return json!({"ok": false, "error": "sin tuberías"}) };
        let queue: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(vec![]));
        let alive = Arc::new(AtomicBool::new(true));
        let (q2, a2) = (queue.clone(), alive.clone());
        std::thread::spawn(move || {
            let mut r = BufReader::new(stdout);
            'out: loop {
                let mut len = 0usize; let mut got = false;
                loop {
                    let mut h = String::new();
                    match r.read_line(&mut h) { Ok(0) | Err(_) => break 'out, Ok(_) => {} }
                    let t = h.trim();
                    if t.is_empty() { if got { break } else { continue } }
                    let lo = t.to_ascii_lowercase();
                    if let Some(v) = lo.strip_prefix("content-length:") { len = v.trim().parse().unwrap_or(0); got = true; }
                }
                let mut body = vec![0u8; len];
                if r.read_exact(&mut body).is_err() { break; }
                if let Ok(mut q) = q2.lock() { if q.len() < 4000 { q.push(String::from_utf8_lossy(&body).into_owned()); } }
            }
            a2.store(false, Ordering::SeqCst);
        });
        self.next += 1;
        let id = self.next;
        self.s.insert(id, Session { stdin, queue, alive, child });
        json!({"ok": true, "id": id, "root": root})
    }
    pub fn send(&mut self, id: u32, msg: &str) -> Value {
        let Some(s) = self.s.get_mut(&id) else { return json!({"ok": false, "error": "sesión LSP desconocida"}) };
        let frame = format!("Content-Length: {}\r\n\r\n{}", msg.as_bytes().len(), msg);
        match s.stdin.write_all(frame.as_bytes()).and_then(|_| s.stdin.flush()) { Ok(_) => json!({"ok": true}), Err(e) => json!({"ok": false, "error": e.to_string()}) }
    }
    pub fn poll(&mut self, id: u32) -> Value {
        let Some(s) = self.s.get_mut(&id) else { return json!({"ok": false, "alive": false, "msgs": []}) };
        let msgs: Vec<String> = s.queue.lock().map(|mut q| std::mem::take(&mut *q)).unwrap_or_default();
        json!({"ok": true, "alive": s.alive.load(Ordering::SeqCst), "msgs": msgs})
    }
    pub fn stop(&mut self, id: u32) -> Value {
        if let Some(mut s) = self.s.remove(&id) { let _ = s.child.kill(); let _ = s.child.wait(); }
        json!({"ok": true})
    }
}
