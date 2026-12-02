// emitter_gui_rs.ts — app visual (app / page) con la cabecera #@rs → ejecutable nativo Rust con ventana wry/tao.
//
// Flujo (`spork run app.spk`, con `#@rs` en la cabecera):
//   · compileVisual() (spork.ts → emitter_web.ts) da el HTML autónomo, el backend bun{}/python{} y el AST.
//   · El HTML se incrusta en main.rs; la ventana (tao + wry) lo sirve por el protocolo `spork://`.
//   · bun{} / python{}: el módulo backend se incrusta también; al arrancar, el ejecutable lo lanza con `bun run`,
//     lee `WS_PORT=n` de su stderr y sustituye WS_PLACEHOLDER en el HTML (igual que hace vspk con --run-ws).
//     Requiere bun en el PATH o en ~/.bun/bin. Con backend la página se sirve desde 127.0.0.1 (origen que el
//     backend acepta); sin backend se queda el protocolo spork://.
//   · load_server { } se compila a Rust nativo (emitLoadServerFn), se ejecuta ANTES de abrir la ventana y su
//     resultado se inyecta como estado inicial (Spork.init), sin parpadeo.
import { compileVisual, findIcon } from './spork';
import { WS_PLACEHOLDER, type Meta } from './emitter_web';
import { emitLoadServerFn } from './emitter_rs';
import { findCargo, findRustLibs } from './spork_rs';
import { dirname, resolve, join, basename, extname, relative } from 'node:path';
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync, unlinkSync, statSync } from 'node:fs';

const C = { reset: '\x1b[0m', bright: '\x1b[1m', cyan: '\x1b[36m', gray: '\x1b[90m' };
const ok   = (m: string) => process.stdout.write(`\x1b[32m✔${C.reset} ${m}\n`);
const err  = (m: string) => process.stdout.write(`\x1b[31m✘${C.reset} ${m}\n`);
const warn = (m: string) => process.stdout.write(`\x1b[33m⚠${C.reset} ${m}\n`);
const info = (m: string) => process.stdout.write(`${C.cyan}ℹ${C.reset} ${m}\n`);

/** Escribe solo si cambió: conserva el timestamp para no invalidar la caché de Cargo. */
function writeIfChanged(path: string, content: string): void {
  if (existsSync(path) && readFileSync(path, 'utf8') === content) return;
  writeFileSync(path, content, 'utf8');
}

// ── load_server { } → funciones Rust nativas ────────────────────────────────────────

interface LoadServerExtraction {
  fnCodes:  string[];   // código Rust de cada __load_server_fn_N
  fnNames:  string[];   // nombres, para llamarlas en run_app()
  usesHttp: boolean;
  errors:   string[];
  warnings: string[];
}

function extractLoadServerData(ast: any[], cwd: string): LoadServerExtraction {
  const out: LoadServerExtraction = { fnCodes: [], fnNames: [], usesHttp: false, errors: [], warnings: [] };

  // Cuerpos con UI: el bloque app, sus páginas y las páginas sueltas (el estado es global en emitter_web).
  const bodies: any[][] = [];
  const addBody = (n: any) => { if (Array.isArray(n?.body)) bodies.push(n.body); };
  for (const n of ast) {
    if (n?.type === 'AppDef') { addBody(n); (n.pages ?? []).forEach(addBody); }
    else if (n?.type === 'PageDef') addBody(n);
  }

  // Variables de estado: `state { }` o asignaciones sueltas, de todas las páginas.
  const stateVars = new Set<string>();
  for (const body of bodies) {
    const defs = body.filter(x => x?.type === 'StateDef');
    if (defs.length) defs.forEach(d => (d.vars ?? []).forEach((v: any) => v?.name && stateVars.add(v.name)));
    else body.forEach(x => { if ((x?.type === 'Assign' || x?.type === 'TypedAssign') && x.name) stateVars.add(x.name); });
  }

  for (const body of bodies) {
    for (const ls of body.filter(x => x?.type === 'LoadServerDef')) {
      const fnName = `__load_server_fn_${out.fnNames.length}`;
      const r = emitLoadServerFn(ls.body ?? [], fnName, stateVars, { cwd });
      out.errors.push(...r.errors); out.warnings.push(...r.warnings);
      if (r.usesHttp) out.usesHttp = true;
      out.fnCodes.push(r.code); out.fnNames.push(fnName);
    }
  }
  return out;
}

// ── main.rs ─────────────────────────────────────────────────────────────────────────

/** Literal raw de Rust con los # justos para que el contenido no lo cierre. */
function rustRawStr(content: string): string {
  let hashes = 0;
  for (const m of content.matchAll(/"(#*)/g)) hashes = Math.max(hashes, m[1].length + 1);
  const d = '#'.repeat(Math.max(hashes, 1));
  return `r${d}"${content}"${d}`;
}

function makeMainRs(html: string, meta: Meta, backend: string | null, iconPath: string | null, ls: LoadServerExtraction): string {
  const hasLoadServer = ls.fnNames.length > 0;
  const camera  = /getUserMedia/.test(html);
  const useHttp = camera || backend !== null;        // página servida desde 127.0.0.1 (contexto seguro / origen del backend)
  const bg = /^#[0-9a-fA-F]{6}$/.test(meta.bgColor ?? '')
    ? `(${[1, 3, 5].map(i => parseInt(meta.bgColor.slice(i, i + 2), 16)).join(', ')}, 255)` : null;

  const iconInclude = iconPath ? `const ICON_BYTES: &[u8] = include_bytes!(${JSON.stringify(iconPath.replace(/\\/g, '/'))});

fn load_icon(bytes: &[u8]) -> Option<tao::window::Icon> {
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
        if best_sz > 0 { &bytes[best_off..best_off + best_sz] } else { bytes }
    } else {
        bytes
    };
    let img = image::load_from_memory(payload)
        .or_else(|_| image::load_from_memory(bytes))
        .ok()?
        .into_rgba8();
    let (w, h) = img.dimensions();
    tao::window::Icon::from_rgba(img.into_raw(), w, h).ok()
}` : '';

  const backendRs = backend === null ? '' : `
const BACKEND_TS: &str = ${rustRawStr(backend)};

fn find_bun() -> Option<std::path::PathBuf> {
    let exe = if cfg!(windows) { "bun.exe" } else { "bun" };
    if let Some(paths) = std::env::var_os("PATH") {
        for d in std::env::split_paths(&paths) {
            let p = d.join(exe);
            if p.is_file() { return Some(p); }
        }
    }
    let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME"))?;
    let p = std::path::Path::new(&home).join(".bun").join("bin").join(exe);
    if p.is_file() { Some(p) } else { None }
}

/// Lanza el backend bun{}/python{} y devuelve (proceso, puerto WebSocket).
fn start_backend() -> Option<(std::process::Child, u16)> {
    use std::io::{BufRead, BufReader};
    use std::process::{Command, Stdio};
    let bun = find_bun()?;
    let script = std::env::temp_dir().join(format!("_spork_backend_{}.ts", std::process::id()));
    std::fs::write(&script, BACKEND_TS).ok()?;
    let mut cmd = Command::new(bun);
    cmd.arg("run").arg(&script)
        .env("SPORK_WS_PORT", "0")
        .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::piped());
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }
    let mut child = cmd.spawn().ok()?;
    let stderr = child.stderr.take()?;
    let (tx, rx) = std::sync::mpsc::channel::<u16>();
    std::thread::spawn(move || {
        let mut sent = false;
        for line in BufReader::new(stderr).lines().flatten() {
            if sent { continue; } // se sigue leyendo para que el pipe no se llene
            if let Some(p) = line.trim().strip_prefix("WS_PORT=") {
                if let Ok(n) = p.parse::<u16>() { let _ = tx.send(n); sent = true; }
            }
        }
    });
    let port = rx.recv_timeout(std::time::Duration::from_secs(15)).ok();
    let _ = std::fs::remove_file(&script); // Bun ya lo cargó (o falló)
    match port {
        Some(p) if p != 0 => Some((child, p)),
        _ => { let _ = child.kill(); None }
    }
}
`;

  const loadServerInit = hasLoadServer ? `
    let mut __spork_preload = SporkHash::new();
    ${ls.fnNames.map(fn => `if let SporkValue::Hash(h) = ${fn}() { for (k, v) in h.borrow().iter() { __spork_preload.insert(k.clone(), v.clone()); } }`).join('\n    ')}
    let __spork_preload_json = spork_to_json_str(&SporkValue::Hash(Rc::new(RefCell::new(__spork_preload))));
    html = html.replacen("</body>", &format!("<script>Spork.init({});</script>\\n</body>", __spork_preload_json.replace("</", "<\\\\/")), 1);
` : '';

  const backendInit = backend === null ? '' : `
    let mut backend_child: Option<std::process::Child> = None;
    match start_backend() {
        Some((child, port)) => {
            html = html.replace("window.__bunPort = ${WS_PLACEHOLDER};", &format!("window.__bunPort = {};", port));
            backend_child = Some(child);
        }
        None => {
            let _ = std::fs::write(std::env::temp_dir().join("spork_gui_error.txt"),
                "backend bun{}/python{}: no se pudo arrancar (bun no encontrado en PATH ni en ~/.bun/bin, o no respondió)\\n".as_bytes());
        }
    }
`;

  const localServer = useHttp ? `let __media_port: u16 = {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("puerto libre");
        let port = listener.local_addr().unwrap().port();
        let html_srv = html.clone();
        let exe_dir_srv = exe_dir.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                if let Ok(mut s) = stream {
                    use std::io::{Read, Write};
                    let mut buf = [0u8; 4096];
                    let _ = s.read(&mut buf);
                    let req = String::from_utf8_lossy(&buf);
                    let path = req.lines().next()
                        .and_then(|l| l.split_whitespace().nth(1))
                        .unwrap_or("/");
                    let (body, mime): (Vec<u8>, &str) = if path == "/" || path == "/index" {
                        (html_srv.as_bytes().to_vec(), "text/html; charset=utf-8")
                    } else {
                        let fp = exe_dir_srv.join(path.trim_start_matches('/'));
                        if let Ok(bytes) = std::fs::read(&fp) {
                            let ext = fp.extension().and_then(|e| e.to_str()).unwrap_or("");
                            let m = match ext {
                                "wasm" => "application/wasm",  "js" => "application/javascript",
                                "json" => "application/json",  "css" => "text/css",
                                "png" => "image/png",          "jpg" | "jpeg" => "image/jpeg",
                                _ => "application/octet-stream",
                            };
                            (bytes, m)
                        } else { (html_srv.as_bytes().to_vec(), "text/html; charset=utf-8") }
                    };
                    let resp = format!(
                        "HTTP/1.1 200 OK\\r\\nContent-Type: {}\\r\\nContent-Length: {}\\r\\nAccess-Control-Allow-Origin: *\\r\\nConnection: close\\r\\n\\r\\n",
                        mime, body.len());
                    let _ = s.write_all(resp.as_bytes());
                    let _ = s.write_all(&body);
                }
            }
        });
        port
    };` : '';

  return `// Generado por emitter_gui_rs.ts — Spork visual → Rust/wry
#![windows_subsystem = "windows"]
${hasLoadServer ? `// runtime.rs / prelude.rs son la librería de Spork para Rust (mod runtime; mod prelude;)
#![allow(unused_variables, unused_mut, dead_code, unused_imports, unreachable_code, unused_assignments, non_snake_case, static_mut_refs)]` : ''}

use tao::{
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder},
    window::WindowBuilder,
    dpi::LogicalSize,
};
use wry::WebViewBuilder;

// En Linux (X11 y Wayland/WSLg) wry no puede usar el handle de tao: el WebView se monta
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
use wry::http::{header::CONTENT_TYPE, Response};

${iconInclude}
${backendRs}
${hasLoadServer ? `
mod runtime;
mod prelude;
use runtime::*;
use prelude::*;
use std::rc::Rc;
use std::cell::RefCell;

${ls.fnCodes.join('\n\n')}
` : ''}

${html.includes('/proxy?url=') ? PROXY_RS : ''}
fn main() {
    if let Err(e) = run_app() {
        let msg = format!("Spork GUI error: {:?}\\n", e);
        let _ = std::fs::write(
            std::env::temp_dir().join("spork_gui_error.txt"),
            msg.as_bytes(),
        );
        std::process::exit(1);
    }
}

fn run_app() -> wry::Result<()> {
    let ${hasLoadServer || backend !== null ? 'mut ' : ''}html: String = ${rustRawStr(html)}.to_string();   // solo es mut si load_server{} o el backend lo reescriben
    ${loadServerInit}${backendInit}
    let event_loop = EventLoopBuilder::<()>::with_user_event().build();
    let proxy = event_loop.create_proxy();
    let window = WindowBuilder::new()
        .with_title(${JSON.stringify(meta.title)})
        .with_inner_size(LogicalSize::new(${Math.round(meta.windowW)}u32, ${Math.round(meta.windowH)}u32))
        .with_resizable(true)${meta.fullscreen ? '\n        .with_fullscreen(Some(tao::window::Fullscreen::Borderless(None)))' : ''}${iconPath ? '\n        .with_window_icon(load_icon(ICON_BYTES))' : ''}
        .build(&event_loop).map_err(|e| wry::Error::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?;

    let (fs_tx, fs_rx) = std::sync::mpsc::channel::<i8>(); // 1=toggle, -1=exit

    let exe_dir = std::env::current_exe().ok()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()))
        .unwrap_or_default();
    ${camera ? `// WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS debe fijarse ANTES de crear el WebView2
    #[cfg(target_os = "windows")]
    unsafe { std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "--use-fake-ui-for-media-stream"); }` : ''}
    ${localServer}
    let mut web_ctx = wry::WebContext::new(${camera ? 'None' : 'Some(exe_dir.join("webview_data"))'});
    let webview = WebViewBuilder::new_with_web_context(&mut web_ctx)
        .with_asynchronous_custom_protocol("spork".into(), move |_id, req, responder| {
            let url_path = req.uri().path().trim_start_matches('/');
            ${html.includes('/proxy?url=') ? `if url_path == "proxy" {
                // descarga en un hilo aparte: varias peticiones en paralelo y sin bloquear la ventana
                let target = req.uri().query().unwrap_or("").split('&')
                    .find_map(|kv| kv.strip_prefix("url=")).map(spork_urldecode).unwrap_or_default();
                std::thread::spawn(move || responder.respond(spork_proxy(&target)));
                return;
            }` : ''}
            if !url_path.is_empty() && url_path != "index" {
                let file_path = exe_dir.join(url_path);
                if let Ok(bytes) = std::fs::read(&file_path) {
                    let ext = file_path.extension()
                        .and_then(|e| e.to_str()).unwrap_or("");
                    let mime = match ext {
                        "wasm" => "application/wasm",
                        "js"   => "application/javascript",
                        "json" => "application/json",
                        "css"  => "text/css",
                        "png"  => "image/png",
                        "jpg" | "jpeg" => "image/jpeg",
                        _      => "application/octet-stream",
                    };
                    responder.respond(Response::builder()
                        .header(CONTENT_TYPE, mime)
                        .header("Access-Control-Allow-Origin", "*")
                        .body(std::borrow::Cow::Owned(bytes))
                        .unwrap());
                    return;
                }
            }
            responder.respond(Response::builder()
                .header(CONTENT_TYPE, "text/html; charset=utf-8")
                .header("Access-Control-Allow-Origin", "*")
                .body(std::borrow::Cow::Owned(html.as_bytes().to_vec()))
                .unwrap());
        })
        .with_initialization_script(r#"
window.__spkProxy = true;   // la página usa /proxy?url= (ver prelude_web.ts)
document.addEventListener('keydown', function(e) {
  if (e.key === 'F11') {
    e.preventDefault();
    if (window.ipc) window.ipc.postMessage(JSON.stringify({fn:'__fullscreen__',args:[],id:0}));
  }
}, true);
document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') {
    if (window.ipc) window.ipc.postMessage(JSON.stringify({fn:'__exitfullscreen__',args:[],id:0}));
  }
}, true);
"#)
        .with_permission_handler(|kind| {
            use wry::{PermissionKind, PermissionResponse};
            match kind {
                PermissionKind::Camera | PermissionKind::Microphone => PermissionResponse::Allow,
                _ => PermissionResponse::Default,
            }
        })${bg ? `\n        .with_background_color(${bg})` : ''}
        .with_ipc_handler(move |msg| {
            let body = msg.body().to_string();
            let Ok(val) = serde_json::from_str::<serde_json::Value>(&body) else { return; };
            match val["fn"].as_str().unwrap_or("") {
                "__fullscreen__" => { let _ = fs_tx.send(1); let _ = proxy.send_event(()); }
                "__exitfullscreen__" => { let _ = fs_tx.send(-1); let _ = proxy.send_event(()); }
                ${camera ? `"__open_camera_settings__" => {
                    #[cfg(target_os = "windows")]
                    {
                        use std::os::windows::process::CommandExt;
                        let _ = std::process::Command::new("cmd")
                            .args(["/c", "start", "ms-settings:privacy-webcam"])
                            .creation_flags(0x08000000)
                            .spawn();
                    }
                }` : ''}
                _ => {}
            }
        })
        .with_url(${useHttp ? '&format!("http://127.0.0.1:{}/", __media_port)' : '"spork://index/"'})
        .build_any(&window)?;

    let _webview = webview; // mantiene el WebView vivo

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        match event {
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => {
                ${backend !== null ? 'if let Some(c) = backend_child.as_mut() { let _ = c.kill(); }' : ''}
                *control_flow = ControlFlow::Exit;
            }
            Event::UserEvent(()) | _ => {
                use tao::window::Fullscreen;
                while let Ok(cmd) = fs_rx.try_recv() {
                    match cmd {
                        1 => {
                            if window.fullscreen().is_some() {
                                window.set_fullscreen(None);
                            } else {
                                window.set_fullscreen(Some(Fullscreen::Borderless(None)));
                            }
                        }
                        _ => { window.set_fullscreen(None); }
                    }
                }
            }
        }
    });
}
`;
}

// ── Proyecto Cargo ──────────────────────────────────────────────────────────────────

/** Proxy HTTP sin CORS para la página (igual que /proxy?url= de vspk y de la MainActivity Kotlin). Solo se emite si la página lo usa (fetch_*, http_get). */
const PROXY_RS = `
fn spork_urldecode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(std::str::from_utf8(&b[i + 1..i + 3]).unwrap_or("zz"), 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn spork_proxy(url: &str) -> Response<std::borrow::Cow<'static, [u8]>> {
    use std::io::Read;
    let fail = |code: u16, msg: String| {
        Response::builder()
            .status(code)
            .header(CONTENT_TYPE, "text/plain; charset=utf-8")
            .header("Access-Control-Allow-Origin", "*")
            .body(std::borrow::Cow::Owned(msg.into_bytes()))
            .unwrap()
    };
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return fail(400, "bad url".to_string());
    }
    let agent = ureq::AgentBuilder::new()
        .timeout(std::time::Duration::from_secs(30))
        .user_agent("spork/1.0")
        .build();
    match agent.get(url).call() {
        Ok(resp) | Err(ureq::Error::Status(_, resp)) => {
            let code = resp.status();
            let ct = resp.header("Content-Type").unwrap_or("application/octet-stream").to_string();
            let mut body: Vec<u8> = Vec::new();
            let _ = resp.into_reader().take(64 * 1024 * 1024).read_to_end(&mut body);
            match Response::builder()
                .status(code)
                .header(CONTENT_TYPE, ct)
                .header("Access-Control-Allow-Origin", "*")
                .body(std::borrow::Cow::Owned(body))
            {
                Ok(r) => r,
                Err(e) => fail(502, format!("proxy error: {}", e)),
            }
        }
        Err(e) => fail(502, format!("proxy error: {}", e)),
    }
}
`;

function makeCargoToml(crateName: string, f: { http: boolean; sqlite: boolean; dates: boolean }, libs = false): string {
  const safe = crateName.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
  const name = /^\d/.test(safe) ? 'spork_' + safe : safe;
  const on = Object.entries(f).filter(([, v]) => v).map(([k]) => `"${k}"`);
  return `[package]
name    = "${name}"
version = "0.1.0"
edition = "2021"

[features]${on.length ? `\ndefault = [${on.join(', ')}]` : ''}
http   = ["dep:ureq"]
sqlite = ["dep:rusqlite"]
dates  = ["dep:chrono"]

[dependencies]
wry        = "0.56"
tao        = "0.36"
serde_json = "1"
http       = "1"
image      = { version = "0.25", default-features = false, features = ["png", "ico", "bmp"] }
ureq       = { version = "2", features = ["charset"], optional = true }
rusqlite   = { version = "0.31", features = ["bundled"], optional = true }
chrono     = { version = "0.4", default-features = false, features = ["clock", "std"], optional = true }
${libs ? 'tiny_http  = "0.12"   # prelude.rs la usa (spk.server)\n' : ''}
[build-dependencies]
winres = "0.1"

[profile.release]
opt-level = 3
lto       = true
# strip = true desactivado: en Windows elimina los recursos del PE (icono de winres)

[profile.dev]
opt-level = 1

[[bin]]
name = "${name}"
path = "src/main.rs"
`;
}

/** Convierte un PNG en un .ico de una imagen (winres solo acepta .ico). */
function pngToIco(pngPath: string, icoDest: string): void {
  const png = readFileSync(pngPath);
  const hdr = Buffer.alloc(6);
  hdr.writeUInt16LE(0, 0); hdr.writeUInt16LE(1, 2); hdr.writeUInt16LE(1, 4);
  const dir = Buffer.alloc(16);
  dir.writeUInt16LE(1, 4); dir.writeUInt16LE(32, 6);       // ancho/alto 0 = 256
  dir.writeUInt32LE(png.length, 8); dir.writeUInt32LE(6 + 16, 12);
  writeFileSync(icoDest, Buffer.concat([hdr, dir, png]));
}

function writeBuildRs(guiDir: string, icoRelPath: string): void {
  writeIfChanged(join(guiDir, 'build.rs'), `// build.rs — generado por Spork (emitter_gui_rs.ts)
fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let mut res = winres::WindowsResource::new();
        res.set_icon(${JSON.stringify('src/' + icoRelPath.replace(/\\/g, '/'))});
        res.compile().unwrap_or_else(|e| {
            eprintln!("winres: no se pudo incrustar el icono ({}). El .exe compilará sin icono.", e);
        });
    }
}
`);
}

function setupGuiProject(spkDir: string, crateName: string, f: { http: boolean; sqlite: boolean; dates: boolean }, needsLibs: boolean) {
  const guiDir = join(spkDir, 'rust_gui'), srcDir = join(guiDir, 'src');
  mkdirSync(srcDir, { recursive: true });
  const cargoPath = join(guiDir, 'Cargo.toml');
  const REQUIRED_WRY = '0.56';
  if (!existsSync(cargoPath)) {
    writeFileSync(cargoPath, makeCargoToml(crateName, f, needsLibs), 'utf8');
    info('Cargo.toml GUI creado');
  } else {
    const existing = readFileSync(cargoPath, 'utf8');
    const m = existing.match(/wry\s*=\s*(?:\{[^}]*version\s*=\s*"([^"]+)"|"([^"]+)")/);
    const wryVer = m?.[1] ?? m?.[2] ?? '0';
    if (wryVer < REQUIRED_WRY) {
      writeFileSync(cargoPath, makeCargoToml(crateName, f, needsLibs), 'utf8');
      info(`Cargo.toml GUI actualizado (wry ${wryVer} → ${REQUIRED_WRY})`);
      const lock = join(guiDir, 'Cargo.lock');
      if (existsSync(lock)) { unlinkSync(lock); info('Cargo.lock eliminado (se regenerará)'); }
    } else {
      if (needsLibs && !existing.includes('tiny_http')) {   // prelude.rs la necesita aunque la app no use spk.server
        writeFileSync(cargoPath, existing.replace('[dependencies]', '[dependencies]\ntiny_http  = "0.12"'), 'utf8');
        info("tiny_http añadido a Cargo.toml GUI (lo necesita prelude.rs)");
      }
      for (const [k, dep] of [['http', 'ureq'], ['sqlite', 'rusqlite'], ['dates', 'chrono']] as const) {
        if (!(f as any)[k]) continue;
        const hasDep = existing.includes(dep);
        const active = new RegExp(`^default\\s*=\\s*\\[[^\\]]*"${k}"`, 'm').test(existing);
        if (!hasDep || !active) {
          writeFileSync(cargoPath, makeCargoToml(crateName, f, needsLibs), 'utf8');   // proyecto generado: se regenera (la caché de Cargo se conserva)
          info(`Cargo.toml GUI regenerado (faltaba '${k}' activo por defecto)`);
          break;
        }
      }
    }
  }
  if (needsLibs) {   // runtime.rs / prelude.rs solo hacen falta con load_server{}
    const { runtime, prelude } = findRustLibs(spkDir);
    if (runtime) writeIfChanged(join(srcDir, 'runtime.rs'), readFileSync(runtime, 'utf8'));
    else err('No se encontró runtime.rs');
    if (prelude) writeIfChanged(join(srcDir, 'prelude.rs'), readFileSync(prelude, 'utf8'));
    else err('No se encontró prelude.rs');
  }
  return { guiDir, srcDir, cargoPath };
}

// ── API ─────────────────────────────────────────────────────────────────────────────

export async function compileGuiToRust(spkFile: string, cwd: string) {
  const abs = resolve(cwd, spkFile);
  if (!existsSync(abs)) { err(`No encontrado: ${abs}`); return null; }
  const spkDir = dirname(abs);
  info(`Compilando ${C.bright}${basename(spkFile)}${C.reset} → Rust GUI (wry)...`);
  const t0 = Date.now();

  const r = await compileVisual(abs);
  r.warnings.forEach(warn);
  if (r.errors.length) { r.errors.forEach(err); return null; }
  if (r.backend) info('Backend bun{}/python{}: se lanzará con bun al abrir la ventana');

  const ls = extractLoadServerData(r.nodes, spkDir);
  ls.errors.forEach(e => err(`load_server: ${e}`));
  ls.warnings.forEach(w => warn(`load_server: ${w}`));
  if (ls.errors.length) return null;
  if (ls.fnNames.length) info(`load_server{}: ${ls.fnNames.length} bloque(s) compilado(s) a Rust nativo`);

  const source = readFileSync(abs, 'utf8');
  const feats = {
    http:   ls.usesHttp || r.html.includes('/proxy?url='),   // la página pide /proxy?url= → ureq en el proyecto Rust
    sqlite: ls.fnNames.length > 0 && /^\s*import\s+["']sqlite["']/m.test(source),
    dates:  ls.fnNames.length > 0 && /\b(now|today|timestamp|year|month|day|hour|minute|second|time|date|date_parse|date_format|date_add|date_diff)\s*\(/.test(source),
  };
  const base = basename(abs, extname(abs));
  const { guiDir, srcDir, cargoPath } = setupGuiProject(spkDir, base, feats, ls.fnNames.length > 0);

  // Icono: ventana (include_bytes!) + PE del .exe (winres)
  let iconPath: string | null = null;
  const iconSrc = await findIcon(abs, r.meta.icon);
  if (iconSrc) {
    const ext = extname(iconSrc).toLowerCase();
    copyFileSync(iconSrc, join(srcDir, basename(iconSrc)));
    iconPath = basename(iconSrc);
    let ico = iconPath;
    if (ext !== '.ico') { ico = basename(iconSrc, ext) + '.ico'; pngToIco(iconSrc, join(srcDir, ico)); }
    writeBuildRs(guiDir, ico);
    const cargo = readFileSync(cargoPath, 'utf8');
    if (!/^image\s*=/m.test(cargo)) warn('Cargo.toml GUI sin la dependencia image: bórralo para regenerar (el icono la necesita)');
    info(`Icono: ${iconPath} (PE: ${ico})`);
  }

  const mainPath = join(srcDir, 'main.rs');
  writeIfChanged(mainPath, makeMainRs(r.html, r.meta, r.backend, iconPath, ls));
  ok(`Transpilado en ${Date.now() - t0}ms → ${C.cyan}${relative(cwd, mainPath)}${C.reset}`);
  return { guiDir, mainRs: mainPath, binName: base };
}

/** `spork run app.spk` con #@rs: cargo run. Flags: --release, --exe (cargo build --release y copia el .exe junto al .spk), --build (solo genera rust_gui/). */
export async function runGuiRust(spkFile: string, cwd: string, flags: string[] = []): Promise<void> {
  const r = await compileGuiToRust(spkFile, cwd);
  if (!r) return;
  if (flags.includes('--build')) { ok(`Listo: ${C.gray}cd ${relative(cwd, r.guiDir)} && cargo build --release${C.reset}`); return; }
  const cargo = findCargo();
  if (!cargo) { err('cargo no encontrado. Instala Rust desde https://rustup.rs'); return; }
  const release = flags.includes('--release') || flags.includes('--exe');
  info(release ? 'Compilando GUI (release)...' : 'Ejecutando GUI...');
  const t0 = Date.now();
  const args = flags.includes('--exe') ? ['build', '--release'] : ['run', ...(release ? ['--release'] : [])];
  const code = await Bun.spawn([cargo, ...args], { stdin: 'inherit', stdout: 'inherit', stderr: 'inherit', cwd: r.guiDir }).exited;
  if (code !== 0) { err(`cargo ${args[0]} terminó con código ${code}`); return; }
  if (!flags.includes('--exe')) return;

  const isWin = process.platform === 'win32';
  const name = r.binName.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
  const src = join(r.guiDir, 'target', 'release', name + (isWin ? '.exe' : ''));
  const dst = join(dirname(resolve(cwd, spkFile)), name + (isWin ? '.exe' : ''));
  if (!existsSync(src)) { warn(`Binario no encontrado en ${src}`); return; }
  copyFileSync(src, dst);
  ok(`Ejecutable: ${C.cyan}${relative(cwd, dst)}${C.reset} (${Date.now() - t0}ms, ${(statSync(dst).size / 1024 / 1024).toFixed(2)} MB)`);
}
