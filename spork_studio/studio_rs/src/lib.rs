//! studio_core — backend de Spork Studio en Rust nativo (puerto de studio_core.spk).
//!
//! Solo la lógica: ficheros del workspace, ejecutar spork, vista previa, operaciones del árbol. La ventana (wry/tao) entra por el trait
//! `Gui` (etapa 2). Las respuestas son `serde_json::Value` con exactamente la misma forma que enviaba el backend en Spork, así que
//! index.htv y studio.js no cambian.

pub mod host;
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};

// ── Ventana: lo que el backend necesita de la capa gráfica ───────────────────────────────────────────────────────

pub trait PreviewWin {
    fn is_open(&self) -> bool;
    fn eval_js(&self, js: &str);
    fn close(&self);
}

pub type PickCb = Box<dyn FnOnce(&mut Studio, &dyn Gui, Option<String>)>;

pub trait Gui {
    /// Ejecuta JS en la página del IDE.
    fn eval_js(&self, js: &str);
    /// Diálogo nativo «abrir fichero»; el callback recibe la ruta o None si se cancela.
    fn pick_file(&self, title: &str, cb: PickCb);
    /// Diálogo nativo «abrir carpeta».
    fn pick_folder(&self, title: &str, cb: PickCb);
    /// Abre la ventana de vista previa (iframe con el HTML).
    fn open_preview(&self, title: &str, w: i32, h: i32, page_html: &str) -> Option<Box<dyn PreviewWin>>;
}

// ── Utilidades ──────────────────────────────────────────────────────────────────────────────────────────────────

const SHOWN: &[&str] = &[".spk", ".spkui", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".bmp", ".avif", ".json", ".json5", ".xml", ".svg",
    ".py", ".rs", ".ts", ".tsx", ".js", ".jsx", ".css", ".scss", ".less", ".md", ".markdown", ".sh", ".bash", ".toml", ".yaml", ".yml", ".csv", ".htv", ".htx", ".html", ".htm", ".txt", ".kt", ".kts", ".java", ".go", ".c", ".h", ".cpp", ".sql", ".ini", ".gradle"];
const BINARY: &[&str] = &[".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".bmp", ".avif"];
const SKIP: &[&str] = &["node_modules", ".git", "target", "__pycache__", "dist", "build", ".venv", "venv"];

pub fn is_win() -> bool { cfg!(windows) }

/// Extensión con punto y en minúsculas: "a/B.SPK" → ".spk"
pub fn path_ext(p: &str) -> String {
    Path::new(p).extension().map(|e| format!(".{}", e.to_string_lossy().to_lowercase())).unwrap_or_default()
}
pub fn path_base(p: &str) -> String { Path::new(p).file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default() }
pub fn path_stem(p: &str) -> String { Path::new(p).file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default() }
pub fn path_dir(p: &str) -> String { Path::new(p).parent().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default() }
pub fn path_join(a: &str, b: &str) -> String { Path::new(a).join(b).to_string_lossy().into_owned() }

/// Ruta relativa segura dentro del workspace (sin "..", sin unidades ni rutas absolutas); None si no vale.
pub fn safe_rel(name: &str) -> Option<String> {
    let n = name.replace('\\', "/");
    if n.is_empty() || n.contains("..") || n.contains(':') || n.starts_with('/') { return None; }
    Some(n)
}

pub fn bad_name(s: &str) -> bool { s.chars().any(|c| "&|^\"<>%`*?".contains(c)) }

/// Busca un ejecutable en el PATH.
pub fn which(exe: &str) -> Option<String> {
    let path = std::env::var_os("PATH")?;
    for d in std::env::split_paths(&path) {
        let p = d.join(exe);
        if p.is_file() { return Some(p.to_string_lossy().into_owned()); }
        if is_win() && !exe.contains('.') {
            for ext in ["exe", "cmd", "bat"] { let q = d.join(format!("{exe}.{ext}")); if q.is_file() { return Some(q.to_string_lossy().into_owned()); } }
        }
    }
    None
}

static TMP_N: AtomicU64 = AtomicU64::new(0);
pub fn temp_file(prefix: &str, ext: &str) -> String {
    let n = TMP_N.fetch_add(1, Ordering::Relaxed);
    let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    std::env::temp_dir().join(format!("{prefix}{}_{t}_{n}{ext}", std::process::id())).to_string_lossy().into_owned()
}

/// Entrecomilla solo si hace falta (espacios).
pub fn quote_arg(a: &str) -> String { if a.contains(' ') { format!("\"{a}\"") } else { a.to_string() } }
pub fn quote_all(args: &[String]) -> String { args.iter().map(|a| quote_arg(a)).collect::<Vec<_>>().join(" ") }

/// ¿El .spk es una app visual / web? (misma regla que isVisual del compilador)
pub fn is_visual(src: &str) -> bool {
    const VIS: &[&str] = &["web", "gui", "spkui", "pixi", "zero", "q5", "three", "three2", "turtle", "plot", "graphics", "canvas"];
    let mut v = false;
    for ln in src.replace('\r', "").split('\n') {
        let t = ln.trim();
        if t.is_empty() || t.starts_with('#') { continue; }
        if let Some(rest) = t.strip_prefix("import ") {
            for nm in rest.replace('"', "").replace(';', ",").split(',') { if VIS.contains(&nm.trim()) { v = true; } }
        }
        if t.starts_with("app \"") || t.starts_with("page ") || t.starts_with("component ") { v = true; }
    }
    v
}

/// "#uv: a, b>=1" → ` --with "a" --with "b>=1"`
pub fn uv_deps(src: &str) -> String {
    let mut deps = String::new();
    for ln in src.replace('\r', "").split('\n') {
        let t = ln.trim();
        let rest = t.strip_prefix("#uv:").or_else(|| t.strip_prefix("# uv:"));
        if let Some(rest) = rest {
            for d in rest.replace(',', " ").split(' ') { let x = d.trim(); if !x.is_empty() { deps.push_str(&format!(" --with \"{x}\"")); } }
        }
    }
    deps
}

/// ¿Un .py abre ventana? (si usa input() necesita consola)
pub fn is_gui_py(src: &str) -> bool {
    const GUI: &[&str] = &["tkinter", "customtkinter", "PyQt5", "PyQt6", "PySide2", "PySide6", "pygame", "cv2", "wx", "kivy", "pyglet", "arcade", "flet", "dearpygui", "turtle", "matplotlib", "clr"];
    let (mut gui, mut needs_input) = (false, false);
    for ln in src.replace('\r', "").split('\n') {
        let t = ln.trim();
        if t.starts_with('#') { continue; }
        if t.contains("input(") { needs_input = true; }
        let mods = t.strip_prefix("import ").or_else(|| t.strip_prefix("from "));
        if let Some(mods) = mods {
            for m in mods.replace(',', " ").split(' ') { let w = m.trim().split('.').next().unwrap_or(""); if GUI.contains(&w) { gui = true; } }
        }
    }
    gui && !needs_input
}

/// ¿Hay una carpeta con Cargo.toml en cwd o hasta 3 niveles arriba?
pub fn find_cargo_dir(cwd: &str) -> Option<String> {
    let mut d = PathBuf::from(cwd);
    for _ in 0..4 {
        if d.join("Cargo.toml").is_file() { return Some(d.to_string_lossy().into_owned()); }
        if !d.pop() || d.as_os_str().is_empty() { return None; }
    }
    None
}

fn copy_dir(src: &Path, dst: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    for e in fs::read_dir(src)? {
        let e = e?; let to = dst.join(e.file_name());
        if e.file_type()?.is_dir() { copy_dir(&e.path(), &to)?; } else { fs::copy(e.path(), to)?; }
    }
    Ok(())
}

// ── El backend ───────────────────────────────────────────────────────────────────────────────────────────────────

mod lsp;   // puente LSP (servidores de lenguaje de una lista cerrada)

pub struct Studio {
    lsp: lsp::Hub,
    pub root: String,                 // carpeta del IDE (junto a index.htv)
    ws_override: String,              // "Abrir carpeta": carpeta que contiene el proyecto
    ws_only: String,                  // nombre del proyecto abierto
    run_child: Option<Child>,
    run_script: String,
    pv: Option<Box<dyn PreviewWin>>,
    startup: Value,                   // ruta pasada por línea de comandos (studio.exe <archivo|carpeta>): la página la pide al arrancar
}

impl Studio {
    pub fn new(root: &str) -> Studio {
        Studio { lsp: lsp::Hub::default(), root: root.to_string(), ws_override: String::new(), ws_only: String::new(), run_child: None, run_script: String::new(), pv: None, startup: Value::Null }
    }
    pub fn workspace(&self) -> String { if !self.ws_override.is_empty() { self.ws_override.clone() } else { path_join(&self.root, "workspace") } }
    pub fn set_root(&mut self, root: &str, project: &str) { self.ws_override = root.to_string(); self.ws_only = project.to_string(); }
    /// Abre un archivo EN SU SITIO: su carpeta pasa a ser el proyecto. Devuelve {root, project, file} (file = «proyecto/archivo»).
    pub fn open_in_place(&mut self, src: &str) -> Value {
        let norm = src.replace('\\', "/"); let norm = norm.trim_end_matches('/').to_string();
        if !Path::new(&norm).exists() { return json!({ "error": format!("No existe: {src}") }); }
        let (dir, base) = if Path::new(&norm).is_dir() { (norm.clone(), String::new()) } else { (path_dir(&norm), path_base(&norm)) };
        let (parent, name) = (path_dir(&dir), path_base(&dir));
        if name.is_empty() || name.ends_with(':') { return json!({ "error": "Abre el archivo desde una carpeta, no desde la raíz de una unidad" }); }
        self.set_root(&parent, &name);
        if base.is_empty() { json!({ "root": parent, "project": name }) } else { json!({ "root": parent, "project": name, "file": format!("{name}/{base}") }) }
    }

    /// Ruta recibida al arrancar (una sola vez).
    pub fn set_startup(&mut self, src: &str) { let v = self.open_in_place(src); self.startup = v; }

    /// «Abrir archivo…»: diálogo nativo y el archivo se abre donde está (nada se copia).
    pub fn pick_file_open(&self, gui: &dyn Gui) -> Value {
        gui.pick_file("Abrir archivo", Box::new(|st, g, p| {
            let Some(src) = p.filter(|s| !s.is_empty()) else { return g.eval_js("window.__file_picked && window.__file_picked(null)") };
            let r = st.open_in_place(&src);
            g.eval_js(&format!("window.__file_picked && window.__file_picked({r})"));
        }));
        json!({ "ok": true })
    }

    pub fn index_path(&self) -> String { format!("{}/index.htv", self.root) }
    pub fn ws_path(&self, rel: &str) -> String { path_join(&self.workspace(), rel) }

    pub fn spork_exe(&self) -> String {
        let exe = if is_win() { "spork.exe" } else { "spork" };
        if let Ok(studio) = std::env::var("SPORK_STUDIO") { if !studio.is_empty() { let p = path_join(&studio, exe); if Path::new(&p).is_file() { return p; } } }
        if let Some(f) = which(exe) { return f; }
        let here = path_join(&self.root, exe);
        if Path::new(&here).is_file() { return here; }
        let up = path_join(&path_dir(&self.root), exe);
        if Path::new(&up).is_file() { return up; }
        exe.to_string()
    }
    fn spork_cmd(&self) -> String { let exe = if is_win() { "spork.exe" } else { "spork" }; if which(exe).is_some() { "spork".into() } else { self.spork_exe() } }
    /// Línea de comando tal cual la escribirías: spork run app.spk
    pub fn spork_line(&self, args: &[String]) -> String { format!("{} {}", quote_arg(&self.spork_cmd()), quote_all(args)) }

    // ── Listar / leer / guardar / crear ──
    fn walk(&self, rel: &str, out: &mut Vec<String>) {
        let dir = self.ws_path(rel);
        let Ok(rd) = fs::read_dir(&dir) else { return };
        let join = |name: &str| if rel.is_empty() { name.to_string() } else { format!("{rel}/{name}") };
        let mut dirs = vec![];
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            let Ok(ft) = e.file_type() else { continue };
            if ft.is_dir() { if !SKIP.contains(&name.as_str()) { dirs.push(name); } }
            else if SHOWN.contains(&path_ext(&name).as_str()) { out.push(join(&name)); }
        }
        for d in dirs { self.walk(&join(&d), out); }
    }

    pub fn list_files(&self) -> Value {
        let _ = fs::create_dir_all(self.workspace());
        let mut found = vec![];
        let start = self.ws_only.clone();
        self.walk(&start, &mut found);
        found.sort();
        let mut by_proj: BTreeMap<String, Vec<String>> = BTreeMap::new();
        for r in &found { if let Some(i) = r.find('/') { if i > 0 { by_proj.entry(r[..i].to_string()).or_default().push(r.clone()); } } }
        let projects: Vec<Value> = by_proj.into_iter().map(|(p, files)| json!({ "name": p, "files": files })).collect();
        json!({ "projects": projects })
    }

    pub fn read_one(&self, name: &str) -> Value {
        let Some(rel) = safe_rel(name) else { return json!({ "ok": false, "error": "Ruta no válida" }) };
        let p = self.ws_path(&rel);
        if !Path::new(&p).exists() { return json!({ "ok": false, "error": format!("No encontrado: {rel}") }); }
        if BINARY.contains(&path_ext(&p).as_str()) { return json!({ "ok": false, "error": format!("Binario: {rel}") }); }
        match fs::read(&p) { Ok(b) => json!({ "name": rel, "content": String::from_utf8_lossy(&b) }), Err(e) => json!({ "ok": false, "error": e.to_string() }) }
    }

    pub fn save_one(&self, name: &str, content: &str) -> Value {
        let Some(rel) = safe_rel(name) else { return json!({ "ok": false, "error": "Ruta no válida" }) };
        let p = self.ws_path(&rel);
        let _ = fs::create_dir_all(path_dir(&p));
        if fs::write(&p, content).is_err() || !Path::new(&p).exists() { return json!({ "ok": false, "error": format!("No se pudo escribir {p}") }); }
        if fs::read(&p).map(|b| b != content.as_bytes()).unwrap_or(true) { return json!({ "ok": false, "error": format!("El archivo en disco no coincide tras guardar: {p}") }); }
        json!({ "ok": true })
    }

    pub fn new_project(&self, name: &str, kind: &str) -> Value {
        let Some(rel) = safe_rel(name) else { return json!({ "ok": false, "error": "Nombre no válido" }) };
        if rel.contains('/') { return json!({ "ok": false, "error": "Nombre no válido" }); }
        let visual = kind == "visual";
        let main_file = if visual { "app.spk" } else { "main.spk" };
        let initial = if visual { format!("import \"gui\"\n\napp \"{rel}\" {{\n  page Home \"/\" {{\n    h1 \"{rel}\"\n  }}\n}}\n") } else { format!("print(\"Hola desde {rel}\")\n") };
        let _ = fs::create_dir_all(self.ws_path(&rel));
        let _ = fs::write(path_join(&self.ws_path(&rel), main_file), initial);
        json!({ "ok": true, "mainFile": format!("{rel}/{main_file}"), "projectName": rel })
    }

    // ── Ejecutar ──
    /// Línea de comando para ficheros que no son .spk. "" si es de Spork (se usa spork run).
    pub fn other_run_line(&self, srcabs: &str, cwd: &str) -> String {
        let ext = path_ext(srcabs).trim_start_matches('.').to_string();
        let name = path_base(srcabs);
        let stem = path_stem(srcabs);
        let win = is_win();
        let tmpexe = temp_file("spk_x_", if win { ".exe" } else { "" });
        match ext.as_str() {
            "ts" | "mts" | "js" | "mjs" => {
                if Path::new(&path_join(cwd, &format!("{stem}.spk"))).is_file() { return self.spork_line(&["run".into(), format!("{stem}.spk")]); }
                if which("bun").is_some() { return format!("bun run {}", quote_arg(&name)); }
                if ext == "js" || ext == "mjs" { return format!("node {}", quote_arg(&name)); }
                "echo No encuentro bun en el PATH (hace falta para ejecutar .ts)".into()
            }
            "py" | "pyw" => {
                let ub = if win { "set PYTHONUNBUFFERED=1&& set PYTHONUTF8=1&& set PYTHONIOENCODING=utf-8&& " } else { "PYTHONUNBUFFERED=1 PYTHONUTF8=1 PYTHONIOENCODING=utf-8 " };
                let deps = uv_deps(&fs::read_to_string(srcabs).unwrap_or_default());
                // uv aísla el entorno: un paquete instalado con pip (p. ej. spkui) no se vería. Solo se usa uv si el script declara dependencias con #uv.
                if !deps.is_empty() && which("uv").is_some() { return format!("{ub}uv run{deps} {}", quote_arg(&name)); }
                if !deps.is_empty() { return "echo Este script declara dependencias con #uv: y no encuentro uv en el PATH (https://docs.astral.sh/uv)".into(); }
                if which("python").is_some() { return format!("{ub}python {}", quote_arg(&name)); }
                if which("py").is_some() { return format!("{ub}py {}", quote_arg(&name)); }
                format!("{ub}python3 {}", quote_arg(&name))
            }
            "rs" => {
                if let Some(cd) = find_cargo_dir(cwd) {
                    return if win { format!("cd /d {} && cargo run", quote_arg(&cd.replace('/', "\\"))) } else { format!("cd {} && cargo run", quote_arg(&cd)) };
                }
                format!("rustc {} -o {} && {}", quote_arg(&name), quote_arg(&tmpexe), quote_arg(&tmpexe))
            }
            "kts" => format!("kotlin {}", quote_arg(&name)),
            "kt" => {
                let jar = temp_file("spk_x_", ".jar"); let ui = format!("{stem}_ui.kt");
                let files = if Path::new(&path_join(cwd, &ui)).is_file() { format!("{} {}", quote_arg(&name), quote_arg(&ui)) } else { quote_arg(&name) };
                format!("kotlinc {} -include-runtime -d {} && java -jar {}", files, quote_arg(&jar), quote_arg(&jar))
            }
            "go" => {   // Spork Studio: app.go + app_ui.go (mismo paquete main) → se pasan los dos
                let ui = format!("{stem}_ui.go");
                if Path::new(&path_join(cwd, &ui)).is_file() { format!("go run {} {}", quote_arg(&name), quote_arg(&ui)) } else { format!("go run {}", quote_arg(&name)) }
            }
            "php" => format!("php {}", quote_arg(&name)),
            "jl" => format!("julia {}", quote_arg(&name)),
            // Consola en C / C++ / C#: se compila a un ejecutable temporal y se lanza (C# con dotnet run de fichero suelto, .NET 10+)
            "c" => format!("gcc {} -O2 -o {} && {}", quote_arg(&name), quote_arg(&tmpexe), quote_arg(&tmpexe)),
            "cpp" | "cc" | "cxx" => format!("g++ {} -O2 -std=c++17 -o {} && {}", quote_arg(&name), quote_arg(&tmpexe), quote_arg(&tmpexe)),
            "cs" => format!("dotnet run {}", quote_arg(&name)),
            "java" => {   // app.java + app_ui.java: se compilan juntos y se ejecuta la clase app (hace falta dev.spkui.Spkui en el classpath: ~/.spork/jars)
                let ui = format!("{stem}_ui.java");
                let files = if Path::new(&path_join(cwd, &ui)).is_file() { format!("{} {}", quote_arg(&name), quote_arg(&ui)) } else { quote_arg(&name) };
                let out = temp_file("spk_j_", "");
                if win { format!("javac -cp \"%USERPROFILE%\\.spork\\jars\\*\" -d {out} {files} && java -cp {out};\"%USERPROFILE%\\.spork\\jars\\*\" {stem}") }
                else { format!("javac -cp \"$HOME/.spork/jars/*\" -d {out} {files} && java -cp {out}:\"$HOME/.spork/jars/*\" {stem}") }
            }
            "sh" if !win => format!("sh {}", quote_arg(&name)),
            _ => String::new(),
        }
    }

    /// .bat de SOLO ASCII: la carpeta y la orden (que pueden llevar tildes) viajan en dos .txt y se leen con set /p.
    fn win_bat(&self, cwd: &str, line: &str, tail: &str, pause: bool) -> String {
        let (dc, dl, bat) = (temp_file("spk_cwd_", ".txt"), temp_file("spk_cmd_", ".txt"), temp_file("spk_run_", ".bat"));
        let _ = fs::write(&dc, cwd);
        let _ = fs::write(&dl, line);
        let mut b = format!("@echo off\nchcp 65001 >nul\nset /p SPK_CWD=<\"{dc}\"\nset /p SPK_LINE=<\"{dl}\"\ncd /d \"%SPK_CWD%\"\n");
        if pause { b.push_str("echo ^> %SPK_LINE%\n"); }
        b.push_str(&format!("%SPK_LINE%{tail}\n"));
        if pause { b.push_str("echo.\necho [spork termino - codigo %errorlevel%]\n"); }
        b.push_str(&format!("del \"{dc}\" \"{dl}\" >nul 2>&1\n"));
        if pause { b.push_str("pause\n"); }
        let _ = fs::write(&bat, b);
        bat
    }

    fn make_script(&self, cwd: &str, line: &str, redirect: &str) -> String {
        if is_win() { return self.win_bat(cwd, line, redirect, redirect.is_empty()); }
        let sh = temp_file("spk_run_", ".sh");
        let _ = fs::write(&sh, format!("#!/bin/sh\ncd \"{cwd}\"\n{line}{redirect}\n"));
        sh
    }

    /// Ejecuta un script SIN ventana de consola.
    fn spawn_hidden(&self, script: &str) -> std::io::Result<Child> {
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            return Command::new("cmd").args(["/c", script]).creation_flags(0x0800_0000 /* CREATE_NO_WINDOW */).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn();
        }
        #[cfg(not(windows))]
        { Command::new("sh").arg(script).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn() }
    }

    /// Para la ejecución anterior (el script y todo su árbol: spork y el servidor) para liberar el puerto.
    pub fn stop_run(&mut self) {
        if let Some(mut c) = self.run_child.take() {
            #[cfg(windows)]
            { let _ = Command::new("taskkill").args(["/F", "/T", "/PID", &c.id().to_string()]).output(); }
            #[cfg(not(windows))]
            { let _ = c.kill(); }
            let _ = c.wait();
        }
        self.run_script.clear();
    }

    pub fn run_log(&mut self, a: &Value) -> Value {
        let path = a["path"].as_str().unwrap_or("");
        if !path.contains("spk_runlog_") { return json!({ "ok": false, "error": "ruta no válida" }); }
        let done = match self.run_child.as_mut() { Some(c) => c.try_wait().map(|s| s.is_some()).unwrap_or(true), None => true };
        let txt = fs::read(path).map(|b| String::from_utf8_lossy(&b).into_owned()).unwrap_or_default();
        let pos = a["pos"].as_u64().unwrap_or(0) as usize;
        let chunk: String = if txt.chars().count() > pos { txt.chars().skip(pos).collect() } else { String::new() };
        json!({ "ok": true, "text": chunk, "pos": txt.chars().count(), "done": done })
    }

    /// {"args": ["run", "proyecto/app.spk"]} → abre spork con su consola (visual: en segundo plano con log).
    pub fn run_spork(&mut self, args0: &[String]) -> Value {
        let mut args: Vec<String> = args0.to_vec();
        // Kotlin / Web / PWA / Rust(spk): spork ya no tiene `build -t`; se ejecuta con `spork run` y la cabecera de target
        if args.len() >= 4 && args[0] == "build" && args[2] == "-t" {
            let t = args[3].clone();
            if let Some(rel0) = safe_rel(&args[1]) {
                let abs0 = self.ws_path(&rel0);
                if Path::new(&abs0).exists() {
                    if t == "web" { args = vec!["run".into(), "web".into(), args[1].clone()]; }
                    else {
                        // «rust» = Spork compilado a Rust (#@rs-spk): #@rs a secas es ahora Rust nativo escrito a mano
                        let h = match t.as_str() { "kt" => "kt", "pwa" => "pwa", _ => "rs-spk" };
                        let tmpn = format!(".studio_{h}_{}", path_base(&abs0));
                        let body = fs::read_to_string(&abs0).unwrap_or_default();
                        let _ = fs::write(path_join(&path_dir(&abs0), &tmpn), format!("#@{h}\n{body}"));
                        let d0 = rel0.replace('\\', "/");
                        args = vec!["run".into(), format!("{}{}", &d0[..d0.len() - path_base(&abs0).len()], tmpn)];
                    }
                }
            }
        }
        if args.is_empty() { return json!({ "ok": false, "error": "args vacío" }); }
        let mut fa: Vec<String> = vec![];
        let mut cwd = self.workspace();
        let mut srcabs = String::new();
        for a in &args {
            if let Some(rel) = safe_rel(a) {
                let abs = self.ws_path(&rel);
                if Path::new(&abs).exists() { cwd = path_dir(&abs); srcabs = abs.clone(); fa.push(path_base(&abs)); continue; }
            }
            fa.push(a.clone());
        }
        let mut line = self.spork_line(&fa);
        let mut visual = false;
        if !srcabs.is_empty() && Path::new(&srcabs).exists() {
            let ol = if matches!(args.first().map(|x| x.as_str()), Some("pack") | Some("build")) { String::new() } else { self.other_run_line(&srcabs, &cwd) };
            let src_text = fs::read_to_string(&srcabs).unwrap_or_default();
            if !ol.is_empty() {
                line = ol;
                let e0 = path_ext(&srcabs).trim_start_matches('.').to_string();
                if e0 == "pyw" { visual = true; }
                if e0 == "py" { visual = is_gui_py(&src_text); }
                let sib = path_join(&cwd, &format!("{}.spk", path_stem(&srcabs)));
                if matches!(e0.as_str(), "htv" | "htx") { visual = true; }
                if matches!(e0.as_str(), "ts" | "mts" | "js" | "mjs") && Path::new(&sib).exists() { visual = is_visual(&fs::read_to_string(&sib).unwrap_or_default()); }
            } else { visual = is_visual(&src_text) || matches!(path_ext(&srcabs).as_str(), ".htv" | ".htx"); }
        }
        // Módulos de compilación (#@wasm / #@wasm-spk): no tienen ventana ni interacción, su salida va al panel y no abre consola
        if !srcabs.is_empty() {
            let head = fs::read_to_string(&srcabs).unwrap_or_default();
            for ln in head.replace('\r', "").split('\n') {
                let t = ln.trim();
                if t.is_empty() { continue; }
                if !t.starts_with('#') { break; }
                let h = t.trim_start_matches('#').trim();
                if h == "@wasm" || h.starts_with("@wasm ") || h == "@wasm-spk" || h.starts_with("@wasm-spk ") { visual = true; break; }
            }
        }
        if matches!(args.first().map(|x| x.as_str()), Some("pack") | Some("build")) { visual = true; }   // `spork pack`: su salida («WSK creado…») se muestra en el panel, sin abrir consola
        if visual {
            let log = temp_file("spk_runlog_", ".txt");
            let _ = fs::write(&log, "");
            let script = self.make_script(&cwd, &line, &format!(" > \"{log}\" 2>&1"));
            self.stop_run();
            self.run_script = script.clone();
            self.run_child = self.spawn_hidden(&script).ok();
            return json!({ "ok": true, "v": "core-rs-1", "line": line, "cwd": cwd, "log": log });
        }
        if is_win() {
            let dir = cwd.replace('/', "\\");
            let bat = self.win_bat(&dir, &line, "", false);
            let _ = Command::new("cmd").args(["/c", "start", "Spork consola", "cmd", "/k", &bat]).spawn();
        } else {
            let script = self.make_script(&cwd, &line, "");
            let _ = Command::new("sh").arg(script).spawn();
        }
        json!({ "ok": true, "v": "core-rs-1", "line": line, "cwd": cwd })
    }

    /// spork --print-html fichero → HTML.
    pub fn preview(&self, name: &str) -> Value {
        let Some(rel) = safe_rel(name) else { return json!({ "ok": false, "error": "Ruta no válida" }) };
        let abs = self.ws_path(&rel);
        if !Path::new(&abs).exists() { return json!({ "ok": false, "error": format!("No encontrado: {rel}") }); }
        let mut cmd = Command::new(self.spork_exe());
        cmd.arg("--print-html").arg(path_base(&abs)).current_dir(path_dir(&abs)).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        #[cfg(windows)]
        { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
        let Ok(mut child) = cmd.spawn() else { return json!({ "ok": false, "errors": ["no se pudo lanzar spork"] }) };
        // las dos salidas se leen en hilos para que un HTML grande no bloquee el pipe
        let (mut so, mut se) = (child.stdout.take().unwrap(), child.stderr.take().unwrap());
        let h1 = std::thread::spawn(move || { let mut b = vec![]; let _ = std::io::Read::read_to_end(&mut so, &mut b); b });
        let h2 = std::thread::spawn(move || { let mut b = vec![]; let _ = std::io::Read::read_to_end(&mut se, &mut b); b });
        let t0 = Instant::now();
        while child.try_wait().ok().flatten().is_none() {
            if t0.elapsed() > Duration::from_secs(30) { let _ = child.kill(); break; }
            std::thread::sleep(Duration::from_millis(50));
        }
        let html = String::from_utf8_lossy(&h1.join().unwrap_or_default()).into_owned();
        let errors = String::from_utf8_lossy(&h2.join().unwrap_or_default()).into_owned();
        if html.is_empty() { return json!({ "ok": false, "errors": [errors] }); }
        json!({ "ok": true, "html": html })
    }

    // ── Vista previa en ventana propia ──
    fn pv_alive(&self) -> bool { self.pv.as_ref().map(|w| w.is_open()).unwrap_or(false) }

    pub fn pv_show(&mut self, gui: &dyn Gui, a: &Value) -> Value {
        let r = self.preview(a["name"].as_str().unwrap_or(""));
        if r["ok"] != json!(true) { return r; }
        let mut html = r["html"].as_str().unwrap_or("").to_string();
        let pdir = path_dir(&a["name"].as_str().unwrap_or("").replace('\\', "/"));
        let wbase = format!("/workspace/{pdir}/assets/");
        html = html.replace("src=\"assets/", &format!("src=\"{wbase}")).replace("url('assets/", &format!("url('{wbase}")).replace("poster=\"assets/", &format!("poster=\"{wbase}"))
            .replace("fetch('./assets/", &format!("fetch('{wbase}")).replace("fetch(\"./assets/", &format!("fetch(\"{wbase}"));   // wasm/json cargados por JS en la vista previa
        // <base>: toda ruta relativa de la página (fetch('./assets/x.wasm'), import, new Worker…) se resuelve contra la carpeta del proyecto
        if !html.contains("<base ") {
            let base = format!("<base href=\"/workspace/{pdir}/\">");
            html = if let Some(i) = html.find("<head>") { format!("{}{}{}", &html[..i + 6], base, &html[i + 6..]) } else { format!("{base}{html}") };
        }
        if self.pv_alive() {
            self.pv.as_ref().unwrap().eval_js(&format!("document.getElementById('pv').srcdoc = {}", Value::String(html)));
            return json!({ "ok": true });
        }
        let page = format!("<iframe id=\"pv\" srcdoc=\"{}\" style=\"position:fixed;inset:0;width:100%;height:100%;border:0;background:#fff\"></iframe>", html_escape(&html));
        let title = format!("Vista previa - {}", a["title"].as_str().unwrap_or(""));
        let (w, h) = (a["w"].as_i64().unwrap_or(900) as i32, a["h"].as_i64().unwrap_or(700) as i32);
        self.pv = gui.open_preview(&title, w, h, &page);
        json!({ "ok": true })
    }

    pub fn pv_close(&mut self) -> Value { if let Some(w) = self.pv.take() { if w.is_open() { w.close(); } } json!({ "ok": true }) }

    pub fn open_url(&self, url: &str) -> Value {
        if !url.starts_with("http://") && !url.starts_with("https://") { return json!({ "ok": false, "error": "URL no válida" }); }
        if "&|^\"<>`' ".chars().any(|c| url.contains(c) && c != '\'') { return json!({ "ok": false, "error": "URL con caracteres no permitidos" }); }
        let _ = if is_win() { Command::new("cmd").args(["/c", "start", "", url]).spawn() } else if cfg!(target_os = "macos") { Command::new("open").arg(url).spawn() } else { Command::new("xdg-open").arg(url).spawn() };
        json!({ "ok": true })
    }

    // ── rename / copy / delete (solo dentro del workspace) ──
    pub fn fs_op(&self, a: &Value) -> Value {
        let op = a["op"].as_str().unwrap_or("");
        let Some(r1) = safe_rel(a["from"].as_str().unwrap_or("")) else { return json!({ "ok": false, "error": "Ruta no válida" }) };
        if bad_name(&r1) { return json!({ "ok": false, "error": "Nombre con caracteres no permitidos" }); }
        let src = self.ws_path(&r1);
        let isdir = a["dir"] == json!(true);
        let mut dst = String::new();
        if op != "delete" {
            let Some(r2) = safe_rel(a["to"].as_str().unwrap_or("")) else { return json!({ "ok": false, "error": "Ruta de destino no válida" }) };
            if bad_name(&r2) { return json!({ "ok": false, "error": "Nombre con caracteres no permitidos" }); }
            dst = self.ws_path(&r2);
            if Path::new(&dst).exists() { return json!({ "ok": false, "error": format!("Ya existe: {r2}") }); }
            let _ = fs::create_dir_all(path_dir(&dst));
        }
        let res = match op {
            "rename" => fs::rename(&src, &dst).or_else(|_| if isdir { copy_dir(Path::new(&src), Path::new(&dst)).and_then(|_| fs::remove_dir_all(&src)) } else { fs::copy(&src, &dst).and_then(|_| fs::remove_file(&src)).map(|_| ()) }),
            "copy" => if isdir { copy_dir(Path::new(&src), Path::new(&dst)) } else { fs::copy(&src, &dst).map(|_| ()) },
            "delete" => if isdir { fs::remove_dir_all(&src) } else { fs::remove_file(&src) },
            _ => return json!({ "ok": false, "error": format!("orden desconocida: {op}") }),
        };
        match res { Ok(_) => json!({ "ok": true }), Err(e) => json!({ "ok": false, "error": e.to_string() }) }
    }

    // ── Diálogos nativos ──
    pub fn import_img(&self, gui: &dyn Gui, a: &Value) -> Value {
        let Some(dir) = safe_rel(a["dir"].as_str().unwrap_or("")) else { return json!({ "ok": false, "error": "Ruta no válida" }) };
        gui.pick_file("Elegir imagen", Box::new(move |st, g, p| {
            let reply = |v: Value| g.eval_js(&format!("window.__img_picked && window.__img_picked({v})"));
            let Some(src) = p.filter(|s| !s.is_empty()) else { return reply(Value::Null) };
            let name = path_base(&src);
            if bad_name(&name) { return reply(json!({ "error": "Nombre con caracteres no permitidos" })); }
            let mut rel = format!("{dir}/{name}");
            let mut n = 1;
            while Path::new(&st.ws_path(&rel)).exists() && n < 500 { rel = format!("{dir}/{n}_{name}"); n += 1; }
            let dst = st.ws_path(&rel);
            let _ = fs::create_dir_all(path_dir(&dst));
            if fs::copy(&src, &dst).is_ok() { reply(json!(rel)) } else { reply(json!({ "error": "No se pudo copiar la imagen" })) }
        }));
        json!({ "ok": true })
    }

    /// Abrir una carpeta de proyecto EN SU SITIO.
    pub fn pick_dir(&self, gui: &dyn Gui) -> Value {
        gui.pick_folder("Abrir proyecto (carpeta)", Box::new(|st, g, p| {
            let Some(src) = p.filter(|s| !s.is_empty()) else { return g.eval_js("window.__dir_picked && window.__dir_picked(null)") };
            let norm = src.replace('\\', "/"); let norm = norm.trim_end_matches('/').to_string();
            let (parent, name) = (path_dir(&norm), path_base(&norm));
            st.set_root(&parent, &name);
            g.eval_js(&format!("window.__dir_picked && window.__dir_picked({})", json!({ "root": parent, "project": name })));
        }));
        json!({ "ok": true })
    }

    /// Llamar en cada vuelta del bucle principal: avisa a la página si se cerró la vista previa con la X.
    pub fn tick(&mut self, gui: &dyn Gui) {
        if self.pv.as_ref().map(|w| !w.is_open()).unwrap_or(false) { self.pv = None; gui.eval_js("window.__pv_closed && window.__pv_closed()"); }
    }

    pub fn dispatch(&mut self, gui: &dyn Gui, cmd: &str, a: &Value) -> Value {
        let s = |k: &str| a[k].as_str().unwrap_or("").to_string();
        match cmd {
            "files" => self.list_files(),
            "file" => self.read_one(&s("name")),
            "save" => self.save_one(&s("name"), &s("content")),
            "new" => self.new_project(&s("name"), &s("type")),
            "lsp_start" => {
                let lang = a["lang"].as_str().unwrap_or("").to_string();
                let rel = a["root"].as_str().and_then(safe_rel).unwrap_or_default();
                let abs = if rel.is_empty() { self.workspace() } else { self.ws_path(&rel) };
                self.lsp.start(&lang, &abs)
            }
            "lsp_send" => { let id = a["id"].as_u64().unwrap_or(0) as u32; let m = a["msg"].as_str().unwrap_or("").to_string(); self.lsp.send(id, &m) }
            "lsp_poll" => { let id = a["id"].as_u64().unwrap_or(0) as u32; self.lsp.poll(id) }
            "lsp_stop" => { let id = a["id"].as_u64().unwrap_or(0) as u32; self.lsp.stop(id) }
            "run" => { let args: Vec<String> = a["args"].as_array().map(|v| v.iter().map(|x| x.as_str().map(String::from).unwrap_or_else(|| x.to_string())).collect()).unwrap_or_default(); self.run_spork(&args) }
            "runlog" => self.run_log(a),
            "preview" => self.preview(&s("name")),
            "pv_show" => self.pv_show(gui, a),
            "pv_close" => self.pv_close(),
            "stop" => { self.stop_run(); json!({ "ok": true }) }
            "fsop" => self.fs_op(a),
            "openurl" => self.open_url(&s("url")),
            "importimg" => self.import_img(gui, a),
            "pickdir" => self.pick_dir(gui),
            "pickfile" => self.pick_file_open(gui),
            "startup" => std::mem::replace(&mut self.startup, Value::Null),
            "setroot" => { self.set_root(&s("root"), &s("project")); json!({ "ok": true }) }
            _ => json!({ "ok": false, "error": format!("orden desconocida: {cmd}") }),
        }
    }

    /// Atiende una llamada de la página (d = {id, cmd, args}) y le devuelve el resultado.
    pub fn studio_handle(&mut self, gui: &dyn Gui, d: &Value) {
        let res = self.dispatch(gui, d["cmd"].as_str().unwrap_or(""), &d["args"]);
        gui.eval_js(&format!("window.__studio_reply({}, {})", d["id"], res));
    }
}

pub fn html_escape(s: &str) -> String { s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;") }

#[cfg(test)]
mod tests {
    use super::*;
    struct NoGui;
    impl Gui for NoGui {
        fn eval_js(&self, _: &str) {}
        fn pick_file(&self, _: &str, _: PickCb) {}
        fn pick_folder(&self, _: &str, _: PickCb) {}
        fn open_preview(&self, _: &str, _: i32, _: i32, _: &str) -> Option<Box<dyn PreviewWin>> { None }
    }
    fn tmp() -> String { let d = temp_file("st_", ""); fs::create_dir_all(&d).unwrap(); d }

    #[test] fn rutas() {
        assert_eq!(safe_rel("a\\b/c.spk").as_deref(), Some("a/b/c.spk"));
        assert!(safe_rel("../x").is_none()); assert!(safe_rel("C:/x").is_none()); assert!(safe_rel("/x").is_none()); assert!(safe_rel("").is_none());
        assert_eq!(path_ext("a/B.SPK"), ".spk"); assert!(bad_name("a&b")); assert!(!bad_name("ok name.spk"));
    }
    #[test] fn heuristicas() {
        assert!(is_visual("import \"gui\"\nprint(1)")); assert!(!is_visual("# import gui\nprint(1)")); assert!(is_visual("app \"x\" {\n}"));
        assert_eq!(uv_deps("#uv: requests, numpy>=1\nprint()"), " --with \"requests\" --with \"numpy>=1\"");
        assert!(is_gui_py("import tkinter as tk")); assert!(!is_gui_py("import tkinter\nx=input()"));
        assert_eq!(quote_arg("a b"), "\"a b\""); assert_eq!(quote_arg("ab"), "ab");
    }
    #[test] fn proyecto_y_ficheros() {
        let root = tmp(); let mut s = Studio::new(&root);
        let r = s.new_project("demo", "visual"); assert_eq!(r["ok"], json!(true)); assert_eq!(r["mainFile"], json!("demo/app.spk"));
        assert_eq!(s.new_project("a/b", "x")["ok"], json!(false));
        assert_eq!(s.save_one("demo/sub/x.spk", "héllo ñ")["ok"], json!(true));
        assert_eq!(s.read_one("demo/sub/x.spk")["content"], json!("héllo ñ"));
        assert_eq!(s.read_one("../x")["ok"], json!(false));
        fs::write(s.ws_path("demo/p.png"), [1u8, 2]).unwrap();
        fs::write(s.ws_path("demo/F.JPG"), [1u8]).unwrap(); fs::write(s.ws_path("demo/a.htv"), "x").unwrap(); fs::write(s.ws_path("demo/b.htx"), "x").unwrap();
        { let l = s.list_files(); let f = l["projects"][0]["files"].to_string(); for n in ["demo/p.png", "demo/F.JPG", "demo/a.htv", "demo/b.htx"] { assert!(f.contains(n), "falta {n}: {f}"); } }
        assert_eq!(s.read_one("demo/p.png")["ok"], json!(false));
        fs::create_dir_all(s.ws_path("demo/node_modules")).unwrap(); fs::write(s.ws_path("demo/node_modules/z.js"), "x").unwrap();
        let l = s.list_files(); let files = l["projects"][0]["files"].as_array().unwrap().iter().map(|v| v.as_str().unwrap().to_string()).collect::<Vec<_>>();
        assert!(files.contains(&"demo/app.spk".to_string()) && files.contains(&"demo/sub/x.spk".to_string()) && !files.iter().any(|f| f.contains("node_modules")), "{files:?}");
        // fsop
        assert_eq!(s.fs_op(&json!({"op":"copy","from":"demo/sub/x.spk","to":"demo/y.spk"}))["ok"], json!(true));
        assert_eq!(s.fs_op(&json!({"op":"copy","from":"demo/sub/x.spk","to":"demo/y.spk"}))["ok"], json!(false));
        assert_eq!(s.fs_op(&json!({"op":"rename","from":"demo/sub","to":"demo/sub2","dir":true}))["ok"], json!(true));
        assert!(Path::new(&s.ws_path("demo/sub2/x.spk")).exists());
        assert_eq!(s.fs_op(&json!({"op":"delete","from":"demo/sub2","dir":true}))["ok"], json!(true));
        assert!(!Path::new(&s.ws_path("demo/sub2")).exists());
        assert_eq!(s.fs_op(&json!({"op":"delete","from":"a&b"}))["ok"], json!(false));
        let _ = fs::remove_dir_all(root);
    }
    #[test] fn ejecutar_y_log() {
        let root = tmp(); let mut s = Studio::new(&root);
        s.new_project("v", "visual"); s.new_project("c", "console");
        // visual: lanza en segundo plano con log (spork no existe aquí → el log lleva el error del shell, pero el flujo funciona)
        let r = s.run_spork(&["run".into(), "v/app.spk".into()]);
        assert_eq!(r["ok"], json!(true)); let log = r["log"].as_str().unwrap().to_string();
        let t0 = Instant::now(); let mut done = false;
        while t0.elapsed() < Duration::from_secs(5) { let x = s.run_log(&json!({"path": log, "pos": 0})); if x["done"] == json!(true) { done = true; break; } std::thread::sleep(Duration::from_millis(50)); }
        assert!(done); assert_eq!(s.run_log(&json!({"path":"/etc/passwd"}))["ok"], json!(false));
        s.stop_run();
        // .py/.sh usan otra línea
        let p = s.ws_path("c/t.py"); fs::write(&p, "print(1)").unwrap();
        let l = s.other_run_line(&p, &path_dir(&p)); assert!(l.contains("t.py"), "{l}");
        let r = s.run_spork(&["build".into(), "c/main.spk".into(), "-t".into(), "rust".into()]);
        assert!(r["line"].as_str().unwrap().contains(".studio_rs-spk_main.spk"), "{r}");
        assert!(fs::read_to_string(s.ws_path("c/.studio_rs-spk_main.spk")).unwrap().starts_with("#@rs-spk\n"));
        let _ = fs::remove_dir_all(root);
    }
    #[test] fn handle_responde() {
        use std::cell::RefCell;
        struct G(RefCell<Vec<String>>);
        impl Gui for G { fn eval_js(&self, j: &str) { self.0.borrow_mut().push(j.into()) }
            fn pick_file(&self, _: &str, _: PickCb) {} fn pick_folder(&self, _: &str, _: PickCb) {}
            fn open_preview(&self, _: &str, _: i32, _: i32, _: &str) -> Option<Box<dyn PreviewWin>> { None } }
        let root = tmp(); let mut s = Studio::new(&root); let g = G(RefCell::new(vec![]));
        s.studio_handle(&g, &json!({"id": 7, "cmd": "new", "args": {"name":"p","type":"console"}}));
        let out = g.0.borrow()[0].clone(); assert!(out.starts_with("window.__studio_reply(7, {") && out.contains("p/main.spk"), "{out}");
        let _ = NoGui; let _ = fs::remove_dir_all(root);
    }
}
#[cfg(test)]
mod tests_abrir {
    use super::*;
    #[test] fn abrir_archivo_en_su_sitio() {
        let base = std::env::temp_dir().join(format!("studio_open_{}", std::process::id()));
        let dir = base.join("camera"); fs::create_dir_all(&dir).unwrap(); fs::write(dir.join("cam.py"), "print(1)").unwrap();
        let mut s = Studio::new(&base.to_string_lossy());
        s.set_startup(&dir.join("cam.py").to_string_lossy());
        let st = s.dispatch_startup_for_test();
        assert_eq!(st["project"], json!("camera"), "{st}"); assert_eq!(st["file"], json!("camera/cam.py"), "{st}");
        let l = s.list_files(); assert!(l["projects"][0]["files"].to_string().contains("camera/cam.py"), "{l}");
        assert_eq!(s.read_one("camera/cam.py")["content"], json!("print(1)"));
        assert!(s.open_in_place("/no/existe/x.py")["error"].is_string());
        let _ = fs::remove_dir_all(&base);
    }
}
impl Studio { #[cfg(test)] fn dispatch_startup_for_test(&mut self) -> Value { std::mem::replace(&mut self.startup, Value::Null) } }
