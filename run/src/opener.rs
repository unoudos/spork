// opener.rs — abrir .htv / .htx / .spk / .wsk en una ventana de spkui.dll.
//
// Antes vivía dentro de spkui (open_path, compile_to_html…). Ahora la librería solo muestra una ventana y spork.exe decide
// QUÉ mostrar: lee el frontmatter, compila (en el WebView o con `spork --print-html`), arranca el sidecar de Bun si hace falta
// y entrega a la DLL el HTML + la configuración de ventana (spkui_run_window).

use super::htv;
use super::host;
use super::webcompile;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

/// Ventana lista para entregar a la DLL.
pub struct Win {
    pub title: String, pub width: u32, pub height: u32, pub min_width: u32, pub min_height: u32,
    pub x: Option<i32>, pub y: Option<i32>,
    pub fullscreen: bool, pub frameless: bool, pub always_on_top: bool, pub transparent: bool, pub devtools: bool,
    pub on_close: String, pub spk_dir: PathBuf, pub icon_path: Option<PathBuf>,
}

impl Win {
    fn desde_htv(c: htv::HtvConfig, spk_dir: PathBuf, icon_path: Option<PathBuf>) -> Win {
        Win { title: c.title, width: c.width, height: c.height, min_width: c.min_width, min_height: c.min_height, x: c.x, y: c.y,
              fullscreen: c.fullscreen, frameless: c.frameless, always_on_top: c.always_on_top, transparent: c.transparent,
              devtools: c.devtools, on_close: c.on_close, spk_dir, icon_path }
    }
    fn simple(title: String, w: u32, h: u32, spk_dir: PathBuf, icon_path: Option<PathBuf>) -> Win {
        Win { title, width: if w > 0 { w } else { 1024 }, height: if h > 0 { h } else { 768 }, min_width: 0, min_height: 0, x: None, y: None,
              fullscreen: false, frameless: false, always_on_top: false, transparent: false, devtools: false, on_close: String::new(),
              spk_dir, icon_path }
    }
    /// JSON para spkui_run_window (el icono va absoluto: la DLL lo une con `dir`, y una ruta absoluta gana).
    pub fn to_json(&self, ctx: &str, bridge_port: Option<u16>) -> Value {
        let mut v = json!({
            "title": self.title, "width": self.width, "height": self.height, "min_width": self.min_width, "min_height": self.min_height,
            "fullscreen": self.fullscreen, "frameless": self.frameless, "always_on_top": self.always_on_top,
            "transparent": self.transparent, "devtools": self.devtools, "on_close": self.on_close,
            "dir": self.spk_dir.to_string_lossy(), "ctx": ctx,
        });
        if let Some(x) = self.x { v["x"] = json!(x); }
        if let Some(y) = self.y { v["y"] = json!(y); }
        if let Some(i) = &self.icon_path { v["icon"] = json!(i.to_string_lossy()); }
        if let Some(p) = bridge_port { v["bridge_port"] = json!(p); }
        v
    }
}

fn find_spork() -> Result<PathBuf, String> {
    let exe_name = if cfg!(windows) { "spork.exe" } else { "spork" };
    if let Some(p) = std::env::var_os("SPORK_EXE") { let p = PathBuf::from(p); if p.exists() { return Ok(p); } }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() { let p = dir.join(exe_name); if p.exists() { return Ok(p); } }
    }
    let path_var = std::env::var("PATH").unwrap_or_default();
    for dir in path_var.split(if cfg!(windows) { ';' } else { ':' }) {
        let p = Path::new(dir).join(exe_name);
        if p.exists() { return Ok(p); }
    }
    Err(format!("{exe_name} no encontrado junto a spork ni en PATH"))
}

fn find_icon(spk_dir: &Path, base: &str) -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = vec![spk_dir.join(format!("{base}.png")), spk_dir.join(format!("{base}.ico"))];
    // demo-gui.htv → demo.ico
    if let Some(prefix) = base.split('-').next() {
        if prefix != base { candidates.push(spk_dir.join(format!("{prefix}.png"))); candidates.push(spk_dir.join(format!("{prefix}.ico"))); }
    }
    // nombres genéricos solo en la carpeta del proyecto (no en %TEMP%: ahí puede haber iconos de otros programas)
    let in_temp = std::fs::canonicalize(spk_dir).ok().zip(std::fs::canonicalize(std::env::temp_dir()).ok()).map(|(a, b)| a == b).unwrap_or(false);
    if !in_temp {
        for n in ["icon.png", "icon.ico", "favicon.png", "favicon.ico"] { candidates.push(spk_dir.join(n)); }
    }
    candidates.into_iter().find(|p| p.exists())
}

fn parse_html_window_size(html: &str) -> (u32, u32) {
    fn val(line: &str, key: &str) -> Option<u32> {
        let idx = line.find(key)?;
        let digits: String = line[idx + key.len()..].chars().skip_while(|c| !c.is_ascii_digit()).take_while(|c| c.is_ascii_digit()).collect();
        digits.parse().ok()
    }
    let (mut w, mut h) = (0u32, 0u32);
    for line in html.lines() {
        if line.contains("windowW") { if let Some(v) = val(line, "windowW") { w = v; } }
        if line.contains("windowH") { if let Some(v) = val(line, "windowH") { h = v; } }
    }
    (w, h)
}

/// Puerto del servidor spkui_bridge embebido en el HTML generado (primer «localhost:<PUERTO>»).
fn parse_bridge_port(html: &str) -> Option<u16> {
    for line in html.lines() {
        if let Some(idx) = line.find("localhost:") {
            let digits: String = line[idx + "localhost:".len()..].chars().take_while(|c| c.is_ascii_digit()).collect();
            if let Ok(p) = digits.parse::<u16>() { if p > 1024 { return Some(p); } }
        }
    }
    None
}

// ── ¿Necesita backend Bun (load_server{}, server_push, bun{}, python{})? ─────────────────────────────

fn needs_bun_backend(src: &str) -> bool {
    // load_server{} se ejecuta en el propio WebView (compilador serverless); solo necesita Bun con SPKUI_NO_WEBVIEW_COMPILE
    let load_server = !webcompile::enabled() && src.lines().any(|l| { let l = l.trim(); l.starts_with("load_server") && l.contains('{') });
    let push = src.lines().any(|l| l.trim().starts_with("server_push"));
    let bun = src.lines().any(|l| { let l = l.trim(); l.starts_with("bun") && (l == "bun {" || l == "bun{" || l.starts_with("bun {")) });
    let python = src.lines().any(|l| { let l = l.trim(); l.starts_with("python") && (l == "python {" || l == "python{" || l.starts_with("python {") || l.starts_with("python{")) });
    load_server || push || bun || python
}

/// Como needs_bun_backend pero recorre los imports locales (bun{} puede estar en un módulo importado).
fn needs_bun_backend_recursive(src: &str, spk_dir: &Path, depth: u32) -> bool {
    if depth > 8 { return false; }
    if needs_bun_backend(src) { return true; }
    for line in src.lines() {
        let line = line.trim();
        if !line.starts_with("import ") { continue; }
        let module = line.trim_start_matches("import").trim().trim_matches('"').trim_matches('\'');
        if module.contains('/') || module.contains('\\') || module.contains("..") { continue; }
        if let Ok(module_src) = std::fs::read_to_string(spk_dir.join(format!("{module}.spk"))) {
            if needs_bun_backend_recursive(&module_src, spk_dir, depth + 1) { return true; }
        }
    }
    false
}

/// `spork --run-ws <archivo>` como sidecar. Lee de stderr «WS_PORT=<n>» y sigue drenando para no bloquear el pipe.
fn launch_ws_sidecar(spork: &Path, spk_file: &Path) -> Option<(u16, std::process::Child)> {
    use std::io::{BufRead, BufReader};
    let spkui_dir = std::env::current_exe().ok().and_then(|p| p.parent().map(|p| p.to_path_buf())).unwrap_or_default();
    let mut cmd = std::process::Command::new(spork);
    cmd.arg("--run-ws").arg(spk_file).env("SPKUI_DIR", &spkui_dir)
        .current_dir(spk_file.parent().unwrap_or(Path::new(".")))
        .stderr(std::process::Stdio::piped()).stdout(std::process::Stdio::inherit());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x08000000); }
    let mut child = cmd.spawn().ok()?;
    let stderr = child.stderr.take()?;
    let (tx, rx) = std::sync::mpsc::channel::<u16>();
    std::thread::spawn(move || {
        let mut sent = false;
        for line in BufReader::new(stderr).lines() {
            let Ok(line) = line else { break };
            if !sent {
                if let Some(rest) = line.strip_prefix("WS_PORT=") {
                    if let Ok(p) = rest.trim().parse::<u16>() { let _ = tx.send(p); sent = true; continue; }
                }
                if !line.trim().is_empty() { eprintln!("[spork-ws] {line}"); }
            }
        }
    });
    match rx.recv_timeout(std::time::Duration::from_secs(10)) {
        Ok(port) if port > 0 => Some((port, child)),
        _ => { let _ = child.kill(); None }
    }
}

// ── Compilar .htv/.spk → (HTML, ventana) ─────────────────────────────────────────────────────────────

pub fn compile_to_html(spk_file: &Path) -> Result<(String, Win), String> {
    let spk_file_abs = std::fs::canonicalize(spk_file).unwrap_or_else(|_| std::env::current_dir().unwrap_or_default().join(spk_file));
    let spk_dir = spk_file_abs.parent().unwrap_or(Path::new(".")).to_path_buf();
    let spk_file = spk_file_abs.as_path();
    let es_htv = spk_file.extension().map(|e| e == "htv").unwrap_or(false);
    let stem = spk_file.file_stem().and_then(|s| s.to_str()).unwrap_or("spkui").to_string();

    let raw_src = std::fs::read_to_string(spk_file).map_err(|e| format!("Error leyendo archivo: {e}"))?;
    let trimmed = raw_src.trim_start();

    // HTML puro (también tras el frontmatter del .htv: líneas «clave: valor» o comentarios «#»)
    let is_html_after_frontmatter = raw_src.lines()
        .filter(|l| { let l = l.trim(); !l.is_empty() && !l.starts_with('#') })
        .find(|l| { let l = l.trim(); !l.contains(':') || l.starts_with('<') })
        .map(|l| { let l = l.trim(); l.starts_with("<!DOCTYPE") || l.starts_with("<!doctype") || l.starts_with("<html") || l.starts_with("<!") })
        .unwrap_or(false);

    if trimmed.starts_with("<!DOCTYPE") || trimmed.starts_with("<html") || trimmed.starts_with("<!doctype") || is_html_after_frontmatter {
        let win = if es_htv {
            let c = htv::parse_htv_config(&raw_src);
            let icon = c.icon.as_deref().map(|p| spk_dir.join(p)).or_else(|| find_icon(&spk_dir, &stem));
            let mut w = Win::desde_htv(c, spk_dir, icon);
            if w.title == "spkui" { w.title = stem.clone(); }
            w
        } else {
            let (w, h) = parse_html_window_size(&raw_src);
            Win::simple(stem.clone(), w, h, spk_dir, None)
        };
        // quitar el frontmatter: solo el HTML
        let html = if is_html_after_frontmatter {
            let mut past = false;
            raw_src.lines().filter(|l| {
                if past { return true; }
                let t = l.trim();
                if t.starts_with("<!DOCTYPE") || t.starts_with("<!doctype") || t.starts_with("<html") { past = true; return true; }
                false
            }).collect::<Vec<_>>().join("\n")
        } else { raw_src.clone() };
        return Ok((html, win));
    }

    // Compilar DENTRO del WebView (sin spork.exe ni Bun). Con backend Bun o SPKUI_NO_WEBVIEW_COMPILE sigue el camino de siempre.
    if webcompile::applicable(spk_file, &raw_src) && !needs_bun_backend_recursive(&raw_src, &spk_dir, 0) {
        let entry = spk_file.file_name().and_then(|n| n.to_str()).unwrap_or("app.htx").to_string();
        let win = if es_htv {
            let c = htv::parse_htv_config(&raw_src);
            let icon = c.icon.as_deref().map(|p| spk_dir.join(p)).or_else(|| find_icon(&spk_dir, &stem));
            Win::desde_htv(c, spk_dir, icon)
        } else {
            let (w, h) = parse_html_window_size(&raw_src);   // `# @windowW 800` del fuente
            let icon = find_icon(&spk_dir, &stem);
            Win::simple(stem, w, h, spk_dir, icon)
        };
        return Ok((webcompile::bootstrap_for(&entry), win));
    }

    // Camino clásico: `spork --print-html`
    let spkui_dir = std::env::current_exe().ok().and_then(|p| p.parent().map(|p| p.to_path_buf())).unwrap_or_default();
    let spork = find_spork().map_err(|e| format!("Compilador no disponible: {e}"))?;
    let mut cmd = std::process::Command::new(&spork);
    cmd.arg("--print-html").arg(spk_file.to_str().unwrap_or("")).env("SPKUI_DIR", &spkui_dir).current_dir(&spk_dir);
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x08000000); }
    let output = cmd.output().map_err(|e| format!("Error ejecutando spork --print-html: {e}"))?;
    if !output.status.success() {
        return Err(format!("Error compilando:\n{}", String::from_utf8_lossy(&output.stderr)));
    }
    let html = String::from_utf8_lossy(&output.stdout).to_string();
    if html.trim().is_empty() { return Err("El compilador no generó HTML".into()); }

    let win = if es_htv {
        let c = htv::parse_htv_config(&raw_src);
        let icon = c.icon.as_deref().map(|p| spk_dir.join(p)).or_else(|| find_icon(&spk_dir, &stem));
        Win::desde_htv(c, spk_dir, icon)
    } else {
        let (w, h) = parse_html_window_size(&html);
        let icon = find_icon(&spk_dir, &stem);
        Win::simple(stem, w, h, spk_dir, icon)
    };
    Ok((html, win))
}

fn sin_unc(p: PathBuf) -> PathBuf {
    let s = p.to_string_lossy().into_owned();
    match s.strip_prefix(r"\\?\") { Some(r) if !r.starts_with("UNC") => PathBuf::from(r), _ => p }
}

/// Abre un .htv / .htx / .spk / .wsk en ESTE proceso. Bloquea hasta cerrar la ventana.
/// flags: 1 devtools · 2 sin bordes · 4 siempre encima · 8 (Linux) WEBKIT_DISABLE_DMABUF_RENDERER=1.
pub fn open_path(path: &Path, flags: u32) -> Result<i32, String> {
    let abs = sin_unc(std::fs::canonicalize(path).map_err(|e| format!("No encuentro {}: {e}", path.display()))?);
    let ext = abs.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    let mut entry = abs.clone();
    if ext == "wsk" || ext == "wax" {
        let base = abs.file_stem().unwrap_or_default().to_string_lossy().to_string();
        let hash: String = abs.to_string_lossy().chars().filter(|c| c.is_ascii_alphanumeric()).rev().take(32).collect::<String>().chars().rev().collect();
        let dir = std::env::temp_dir().join(format!("spork-wax-{base}-{hash}"));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).map_err(|e| format!("No puedo crear {}: {e}", dir.display()))?;
        let data = std::fs::read(&abs).map_err(|e| format!("Error leyendo {}: {e}", abs.display()))?;
        extract_zip(&data, &dir);
        entry = ["app.htv", "app.htx"].iter().map(|n| dir.join(n)).find(|p| p.exists())
            .or_else(|| std::fs::read_dir(&dir).ok()?.flatten().map(|e| e.path())
                .find(|p| matches!(p.extension().and_then(|e| e.to_str()), Some("htv") | Some("htx"))))
            .ok_or_else(|| "No hay entry point (.htv/.htx) en el .wsk".to_string())?;
    }
    let src = std::fs::read_to_string(&entry).unwrap_or_default();
    let dir = entry.parent().unwrap_or(Path::new(".")).to_path_buf();
    let backend_bun = needs_bun_backend_recursive(&src, &dir, 0);
    let htx_en_webview = webcompile::applicable(&entry, &src) && !backend_bun;
    if !htx_en_webview && entry.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("htx")).unwrap_or(false) {
        // App de consola con backend Bun (o SPKUI_NO_WEBVIEW_COMPILE): `spork run <entry>`
        let title = entry.file_stem().and_then(|s| s.to_str()).unwrap_or("spkui").to_string();
        super::htx_pty::launch_htx_pty(&entry, &title, 900, 600);
        return Ok(0);
    }
    let (mut html, mut win) = compile_to_html(&entry)?;
    if flags & 1 != 0 { win.devtools = true; }
    if flags & 2 != 0 { win.frameless = true; }
    if flags & 4 != 0 { win.always_on_top = true; }

    // sidecar WS para load_server{}/server_push{}/bun{}/python{}
    let mut child: Option<std::process::Child> = None;
    if backend_bun {
        match find_spork() {
            Ok(spork) => match launch_ws_sidecar(&spork, &entry) {
                Some((ws_port, c)) => { eprintln!("[spork] Backend WS activo en puerto {ws_port}"); child = Some(c); html = html.replace("59999", &ws_port.to_string()); }
                None => eprintln!("[spork] Advertencia: no se pudo arrancar el backend WS"),
            },
            Err(e) => eprintln!("[spork] Advertencia: {e}"),
        }
    }

    // Argumentos extra de la línea de comandos (`spork app.htv a.txt b.txt`) → window.__spkui_args
    let mut cli: Vec<String> = std::env::args().skip(1).collect();
    if cli.first().map(|a| a == "run").unwrap_or(false) { cli.remove(0); }
    let primero_es_este = cli.first().and_then(|a| std::fs::canonicalize(a).ok()).map(|c| c == std::fs::canonicalize(path).unwrap_or_default()).unwrap_or(false);
    let extra: Vec<String> = cli.iter().skip(1).filter(|_| primero_es_este).filter(|a| !a.starts_with("--")).map(|a| {
        let p = Path::new(a.as_str());
        if p.exists() { std::fs::canonicalize(p).map(|abs| sin_unc(abs).to_string_lossy().into_owned()).unwrap_or_else(|_| a.clone()) } else { a.clone() }
    }).collect();
    let mut head_inject = String::new();
    if !extra.is_empty() {
        let json_args = extra.iter().map(|a| format!("\"{}\"", a.replace('\\', "\\\\").replace('"', "\\\""))).collect::<Vec<_>>().join(", ");
        head_inject = format!("<script>window.__spkui_args = ['{}', {}];</script>", entry.display().to_string().replace('\\', "\\\\"), json_args);
        if !webcompile::is_bootstrap(&html) { html = html.replacen("<head>", &format!("<head>{head_inject}"), 1); head_inject.clear(); }
    }

    let bridge_port = parse_bridge_port(&html);
    host::run_window(html, win, bridge_port, flags, head_inject, child)
}

/// `spork --config ventana.json`: { file, title, width, height, min_width, min_height, fullscreen, frameless, always_on_top,
/// transparent, devtools, on_close, icon }. Es lo que usa el compilador (spork.ts → openInSpkui).
pub fn open_config(config_path: &Path) -> Result<i32, String> {
    let text = std::fs::read_to_string(config_path).map_err(|e| format!("No puedo leer {}: {e}", config_path.display()))?;
    let v: Value = serde_json::from_str(&text).map_err(|e| format!("JSON no válido en {}: {e}", config_path.display()))?;
    let file = v["file"].as_str().ok_or_else(|| "falta \"file\" en la configuración".to_string())?;
    let file = file.strip_prefix(r"\\?\").filter(|r| !r.starts_with("UNC")).unwrap_or(file);
    let spk_path = Path::new(file);
    let (mut html, mut win) = compile_to_html(spk_path)?;
    if let Some(t) = v["title"].as_str()         { win.title        = t.into(); }
    if let Some(w) = v["width"].as_u64()         { win.width        = w as u32; }
    if let Some(h) = v["height"].as_u64()        { win.height       = h as u32; }
    if let Some(w) = v["min_width"].as_u64()     { win.min_width    = w as u32; }
    if let Some(h) = v["min_height"].as_u64()    { win.min_height   = h as u32; }
    if let Some(b) = v["fullscreen"].as_bool()   { win.fullscreen   = b; }
    if let Some(b) = v["frameless"].as_bool()    { win.frameless    = b; }
    if let Some(b) = v["always_on_top"].as_bool(){ win.always_on_top= b; }
    if let Some(b) = v["transparent"].as_bool()  { win.transparent  = b; }
    if let Some(b) = v["devtools"].as_bool()     { win.devtools     = b; }
    if let Some(s) = v["on_close"].as_str()      { win.on_close     = s.into(); }
    if let Some(s) = v["icon"].as_str() { win.icon_path = Some(spk_path.parent().unwrap_or(Path::new(".")).join(s)); }
    if std::env::args().any(|a| a == "--devtools") { win.devtools = true; }
    // el backend Bun de --config se arrancaba en launch_window con el .spk: se mantiene aquí
    let src = std::fs::read_to_string(spk_path).unwrap_or_default();
    let dir = spk_path.parent().unwrap_or(Path::new(".")).to_path_buf();
    let mut child = None;
    if needs_bun_backend_recursive(&src, &dir, 0) {
        if let Ok(spork) = find_spork() {
            if let Some((ws_port, c)) = launch_ws_sidecar(&spork, &std::fs::canonicalize(spk_path).map(sin_unc).unwrap_or(spk_path.to_path_buf())) {
                eprintln!("[spork] Backend WS activo en puerto {ws_port}");
                child = Some(c); html = html.replace("59999", &ws_port.to_string());
            }
        }
    }
    let bridge_port = parse_bridge_port(&html);
    host::run_window(html, win, bridge_port, 0, String::new(), child)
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
            eprintln!("[spkui] {}: compresión no soportada (método {}), se omite", name, method);
            continue;
        }
        // nada de rutas absolutas ni salir de la carpeta (zip slip)
        if name.starts_with('/') || name.contains(':') || name.split('/').any(|c| c == "..") {
            eprintln!("[spkui] ruta no permitida en el paquete, se omite: {}", name);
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
