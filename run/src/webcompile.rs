// webcompile.rs — el compilador de Spork DENTRO del WebView (igual que spkui Android): sin spork.exe ni Bun.
//
// Flujo: la ventana abre una página «bootstrap» que carga sporkc.core.js (src/core, sin Bun) y compila el .htv/.htx/.spk
// leyendo los archivos por /__fs/…; luego hace POST del HTML a /__compiled y recarga «/», que ya sirve la página compilada.
// Estado por ventana (WebState). Las rutas llegan desde spkui.dll por el manejador de rutas del anfitrión (host.rs).
// SPKUI_NO_WEBVIEW_COMPILE=1 lo desactiva (se usa `spork --print-html` como antes).

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

static CORE_JS: &str = include_str!("web/sporkc.core.js");
static TS_STRIP_JS: &str = include_str!("web/ts-strip.js");
static BOOTSTRAP: &str = include_str!("web/bootstrap.html");
const MARK: &str = "<!--spork-bootstrap-->";

pub struct Resp { pub status: u16, pub mime: String, pub body: Vec<u8> }
fn resp(status: u16, mime: &str, body: &[u8]) -> Resp { Resp { status, mime: mime.into(), body: body.to_vec() } }

#[derive(Default)]
pub struct WebState {
    compiled: Mutex<Option<String>>,
    assets: Mutex<Option<HashMap<String, Vec<u8>>>>,
    head_inject: Mutex<String>,
}

/// ¿Está activo el compilador en el WebView? (SPKUI_NO_WEBVIEW_COMPILE=1 lo desactiva)
pub fn enabled() -> bool { std::env::var_os("SPKUI_NO_WEBVIEW_COMPILE").is_none() }

/// ¿Esta entrada se compila en el WebView? (.htv/.htx siempre; .spk solo si es visual y no es un target nativo)
pub fn applicable(spk_file: &Path, src: &str) -> bool {
    if !enabled() { return false; }
    let ext = spk_file.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    match ext.as_str() {
        "htv" | "htx" => true,
        "spk" => {
            let nativo = src.lines().take(15).any(|l| {
                let t = l.trim_start().trim_start_matches('#').trim_start();
                ["@kt", "@rs", "@rust", "@wasi", "@py", "@pwa", "@worker"].iter().any(|tag| t.starts_with(tag))
            });
            let visual = src.lines().any(|l| {
                let t = l.trim();
                let Some(rest) = t.strip_prefix("import") else { return false };
                let m = rest.trim().trim_matches(|c| c == '"' || c == '\'');
                m == "web" || m == "gui"
            });
            visual && !nativo
        }
        _ => false,
    }
}

pub fn bootstrap_for(entry: &str) -> String {
    BOOTSTRAP.replace("__ENTRY__", &entry.replace('\\', "\\\\").replace('"', "\\\""))
}

pub fn is_bootstrap(html: &str) -> bool { html.contains(MARK) }

impl WebState {
    /// Texto que debe ir justo después de <head> en la página ya compilada (p. ej. window.__spkui_args).
    pub fn set_head_inject(&self, s: String) { *self.head_inject.lock().unwrap() = s; }

    fn compiled_html(&self) -> Option<String> {
        let h = self.compiled.lock().unwrap().clone()?;
        let inj = self.head_inject.lock().unwrap().clone();
        Some(if inj.is_empty() { h } else { h.replacen("<head>", &format!("<head>{inj}"), 1) })
    }

    fn asset(&self, rel: &str) -> Option<(Vec<u8>, &'static str)> {
        let g = self.assets.lock().unwrap();
        let bytes = g.as_ref()?.get(rel.trim_start_matches('/'))?.clone();
        let ext = Path::new(rel).extension().and_then(|e| e.to_str()).unwrap_or("");
        Some((bytes, mime_for_ext(ext)))
    }

    fn store_compiled(&self, body: &[u8]) -> Resp {
        let Ok(v) = serde_json::from_slice::<serde_json::Value>(body) else { return resp(400, "text/plain", b"json invalido") };
        let Some(html) = v["html"].as_str() else { return resp(400, "text/plain", b"falta html") };
        let mut map: HashMap<String, Vec<u8>> = HashMap::new();
        if let Some(obj) = v["assets"].as_object() {
            for (k, a) in obj {
                if let Some(t) = a["t"].as_str() { map.insert(k.clone(), t.as_bytes().to_vec()); }
                else if let Some(b) = a["b"].as_str() { map.insert(k.clone(), b64_decode(b)); }
            }
        }
        *self.assets.lock().unwrap() = Some(map);
        *self.compiled.lock().unwrap() = Some(html.to_string());
        resp(200, "text/plain", b"ok")
    }

    /// Rutas de la ventana: el compilador en el WebView, la página compilada («/») y sus assets. None = no es mía (la DLL sigue con lo suyo).
    pub fn route(&self, method: &str, full_path: &str, body: &[u8], spk_dir: &Path) -> Option<Resp> {
        let path = full_path.split('?').next().unwrap_or("/");
        let query = full_path.splitn(2, '?').nth(1).unwrap_or("");
        match path {
            "/__sporkc.core.js" => return Some(resp(200, "application/javascript; charset=utf-8", CORE_JS.as_bytes())),
            "/__ts-strip.js" => return Some(resp(200, "application/javascript; charset=utf-8", TS_STRIP_JS.as_bytes())),
            "/__compiled" if method == "POST" => return Some(self.store_compiled(body)),
            p if p.starts_with("/__fs/") => return Some(serve_fs(p, query, spk_dir)),
            "/" | "" => { if let Some(h) = self.compiled_html() {
                // misma reescritura del proxy que hace la DLL con su página
                return Some(resp(200, "text/html; charset=utf-8", h.replace("spk://proxy/", "/proxy?url=").as_bytes()));
            } }
            _ => {}
        }
        let (bytes, mime) = self.asset(path)?;
        Some(resp(200, mime, &bytes))
    }
}

/// Carpetas donde buscar «libs/<nombre>.spk» (el «/spork» del compilador): SPKUI_LIBS, junto a spork.exe, C:\spork.
fn spork_roots() -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = Vec::new();
    if let Some(p) = std::env::var_os("SPKUI_LIBS") { v.push(PathBuf::from(p)); }
    if let Some(p) = std::env::var_os("SPORK_EXE") { if let Some(d) = Path::new(&p).parent() { v.push(d.to_path_buf()); } }
    if let Some(p) = std::env::var_os("SPKUI_DLL").or_else(|| std::env::var_os("VSPK_DLL")) { if let Some(d) = Path::new(&p).parent() { v.push(d.to_path_buf()); } }
    if let Ok(e) = std::env::current_exe() { if let Some(d) = e.parent() { v.push(d.to_path_buf()); } }
    if cfg!(windows) { v.push(PathBuf::from(r"C:\spork")); }
    v
}

fn b64_decode(s: &str) -> Vec<u8> {
    let mut out = Vec::with_capacity(s.len() * 3 / 4);
    let (mut acc, mut bits) = (0u32, 0u32);
    for c in s.bytes() {
        let v = match c { b'A'..=b'Z' => c - b'A', b'a'..=b'z' => c - b'a' + 26, b'0'..=b'9' => c - b'0' + 52, b'+' => 62, b'/' => 63, _ => continue };
        acc = (acc << 6) | v as u32; bits += 6;
        if bits >= 8 { bits -= 8; out.push((acc >> bits) as u8); acc &= (1 << bits) - 1; }
    }
    out
}

fn serve_fs(path: &str, query: &str, spk_dir: &Path) -> Resp {
    let rest = &path["/__fs/".len()..];
    let (root, rel) = rest.split_once('/').unwrap_or((rest, ""));
    let rel = urlenc_decode(rel);
    if rel.split(|c| c == '/' || c == '\\').any(|s| s == "..") { return resp(404, "text/plain", b""); }
    let candidates: Vec<PathBuf> = match root {
        "app" => vec![spk_dir.join(&rel)],
        "spork" => spork_roots().into_iter().map(|r| r.join(&rel)).collect(),
        _ => vec![],
    };
    let op = query.split('&').find_map(|kv| kv.strip_prefix("op=")).unwrap_or("read");
    let Some(found) = candidates.into_iter().find(|p| p.exists()) else { return resp(404, "text/plain", b"") };
    match op {
        "stat" => resp(200, "text/plain", b""),
        "read" => match std::fs::read(&found) {
            Ok(b) => resp(200, "text/plain; charset=utf-8", &b),
            Err(_) => resp(404, "text/plain", b""),
        },
        _ => resp(404, "text/plain", b""),
    }
}

pub fn urlenc_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'%' if i + 2 < b.len() => {
                let hex = std::str::from_utf8(&b[i + 1..i + 3]).unwrap_or("zz");
                match u8::from_str_radix(hex, 16) {
                    Ok(n) => { out.push(n); i += 3; }
                    Err(_) => { out.push(b'%'); i += 1; }
                }
            }
            b'+' => { out.push(b' '); i += 1; }
            c => { out.push(c); i += 1; }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

pub fn mime_for_ext(ext: &str) -> &'static str {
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
