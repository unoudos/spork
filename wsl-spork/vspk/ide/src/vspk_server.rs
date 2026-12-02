// vspk_server.rs — Servidor HTTP local para Spork Studio
//
// Sirve:
//   GET  /              → resources/index.html
//   GET  /libs/**       → libs/** (Monaco, assets, .spk)
//   GET  /**            → resources/**
//   POST /api/files     → listar proyectos en workspace/
//   POST /api/file      → leer archivo
//   POST /api/save      → guardar archivo
//   POST /api/new       → crear proyecto nuevo
//   POST /api/run       → abrir cmd.exe con spork run (ventana nativa)
//   POST /api/preview   → compilar a HTML en memoria (spork_preview)

use std::collections::HashMap;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use std::thread;

use serde_json::{json, Value};
use tiny_http::{Header, Method, Request, Response, Server};
use walkdir::WalkDir;

// ── Configuración ────────────────────────────────────────────────────────────

pub struct ServerConfig {
    pub port:        u16,
    pub root:        PathBuf,   // spork_studio_2.1\
    pub resources:   PathBuf,   // spork_studio_2.1\resources\
    pub libs:        PathBuf,   // spork_studio_2.1\libs\
    pub workspace:   PathBuf,   // spork_studio_2.1\workspace\
    pub spork_exe:   PathBuf,   // spork_studio_2.1\spork.exe
}

impl ServerConfig {
    pub fn from_root(root: PathBuf, port: u16) -> Self {
        let resources = root.clone();   // index.html está en la raíz junto a vspk.exe
        let libs      = root.join("libs");
        let workspace = root.join("workspace");
        // spork.exe junto a vspk.exe
        let spork_exe = root.join("spork.exe");
        Self { port, root, resources, libs, workspace, spork_exe }
    }
}

// ── Arranque ─────────────────────────────────────────────────────────────────

pub fn start(cfg: ServerConfig) -> u16 {
    let port = cfg.port;
    let cfg  = Arc::new(cfg);

    // Crear workspace si no existe
    let _ = fs::create_dir_all(&cfg.workspace);

    let addr = format!("127.0.0.1:{}", port);
    let server = Server::http(&addr).expect("No se pudo iniciar el servidor HTTP");

    eprintln!("[vspk-server] escuchando en http://{}", addr);

    let cfg2 = cfg.clone();
    thread::spawn(move || {
        for req in server.incoming_requests() {
            let cfg3 = cfg2.clone();
            thread::spawn(move || handle(req, cfg3));
        }
    });

    port
}

// ── Dispatcher ───────────────────────────────────────────────────────────────

fn handle(mut req: Request, cfg: Arc<ServerConfig>) {
    let method = req.method().clone();
    let url    = req.url().to_string();
    // Quitar query string
    let path   = url.split('?').next().unwrap_or("/").to_string();

    let resp = match (method, path.as_str()) {
        (Method::Post, "/api/files")   => api_files(&cfg),
        (Method::Post, "/api/file")    => api_file(&mut req, &cfg),
        (Method::Post, "/api/save")    => api_save(&mut req, &cfg),
        (Method::Post, "/api/new")     => api_new(&mut req, &cfg),
        (Method::Post, "/api/run")     => api_run(&mut req, &cfg),
        (Method::Post, "/api/preview") => api_preview(&mut req, &cfg),
        (Method::Get,  p) if p.starts_with("/libs/") => serve_libs(p, &cfg),
        (Method::Get,  _) => serve_static(&path, &cfg),
        _ => json_err("Método no permitido", 405),
    };

    let _ = req.respond(resp);
}

// ── Servir estáticos ─────────────────────────────────────────────────────────

fn serve_static(path: &str, cfg: &ServerConfig) -> Response<std::io::Cursor<Vec<u8>>> {
    let rel = if path == "/" { "index.html" } else { path.trim_start_matches('/') };
    // Normalizar separadores
    let rel = rel.replace('/', std::path::MAIN_SEPARATOR_STR);
    let abs = cfg.resources.join(&rel);
    serve_file(&abs)
}

fn serve_libs(path: &str, cfg: &ServerConfig) -> Response<std::io::Cursor<Vec<u8>>> {
    let rel = path.trim_start_matches("/libs/").replace('/', std::path::MAIN_SEPARATOR_STR);
    let abs = cfg.libs.join(&rel);
    serve_file(&abs)
}

fn serve_file(abs: &Path) -> Response<std::io::Cursor<Vec<u8>>> {
    match fs::read(abs) {
        Ok(bytes) => {
            let mime = mime_type(abs);
            let len  = bytes.len();
            Response::new(
                tiny_http::StatusCode(200),
                vec![
                    Header::from_bytes("Content-Type", mime).unwrap(),
                    Header::from_bytes("Cache-Control", "no-cache").unwrap(),
                ],
                std::io::Cursor::new(bytes),
                Some(len),
                None,
            )
        }
        Err(_) => {
            let body = b"404 Not Found".to_vec();
            let len  = body.len();
            Response::new(
                tiny_http::StatusCode(404),
                vec![Header::from_bytes("Content-Type", "text/plain").unwrap()],
                std::io::Cursor::new(body),
                Some(len),
                None,
            )
        }
    }
}

fn mime_type(path: &Path) -> &'static str {
    match path.extension().and_then(|e| e.to_str()).unwrap_or("") {
        "html" | "htm"  => "text/html; charset=utf-8",
        "js"   | "mjs"  => "application/javascript; charset=utf-8",
        "css"            => "text/css; charset=utf-8",
        "json"           => "application/json; charset=utf-8",
        "svg"            => "image/svg+xml",
        "png"            => "image/png",
        "jpg" | "jpeg"   => "image/jpeg",
        "gif"            => "image/gif",
        "webp"           => "image/webp",
        "ico"            => "image/x-icon",
        "woff"           => "font/woff",
        "woff2"          => "font/woff2",
        "ttf"            => "font/ttf",
        "spk"            => "text/plain; charset=utf-8",
        _                => "application/octet-stream",
    }
}

// ── API: listar proyectos ─────────────────────────────────────────────────────

fn api_files(cfg: &ServerConfig) -> Response<std::io::Cursor<Vec<u8>>> {
    let workspace = &cfg.workspace;
    let _ = fs::create_dir_all(workspace);

    // Extensiones que el IDE sabe mostrar
    let shown: &[&str] = &[
        "spk","vspk","png","jpg","jpeg","gif","webp","ico","bmp","avif",
        "json","json5","xml","svg","py","rs","ts","tsx","js","jsx",
        "css","scss","less","md","markdown","sh","bash","toml","yaml","yml","csv",
    ];

    let skip_dirs: &[&str] = &["node_modules",".git","target","__pycache__","dist","build",".venv","venv"];

    let mut projects: HashMap<String, Vec<String>> = HashMap::new();

    for entry in WalkDir::new(workspace).min_depth(1).into_iter().filter_map(|e| e.ok()) {
        // Saltar carpetas ignoradas
        if entry.file_type().is_dir() {
            if skip_dirs.contains(&entry.file_name().to_str().unwrap_or("")) {
                // walkdir no tiene skip_subtree fácil, usamos filter_entry abajo
            }
            continue;
        }
        let ext = entry.path().extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_lowercase();
        if !shown.contains(&ext.as_str()) { continue; }

        // Ruta relativa desde workspace
        let rel = entry.path().strip_prefix(workspace).unwrap_or(entry.path());
        let rel_str = rel.to_string_lossy().replace('\\', "/");
        let project = rel_str.split('/').next().unwrap_or("").to_string();
        if project.is_empty() { continue; }

        projects.entry(project).or_default().push(rel_str);
    }

    let mut proj_list: Vec<Value> = projects.into_iter()
        .map(|(name, mut files)| {
            files.sort();
            json!({ "name": name, "files": files })
        })
        .collect();
    proj_list.sort_by(|a, b| a["name"].as_str().cmp(&b["name"].as_str()));

    json_ok(json!({ "projects": proj_list }))
}

// ── API: leer archivo ─────────────────────────────────────────────────────────

fn api_file(req: &mut Request, cfg: &ServerConfig) -> Response<std::io::Cursor<Vec<u8>>> {
    let body = read_body(req);
    let v: Value = match serde_json::from_str(&body) {
        Ok(v) => v,
        Err(_) => return json_err("JSON inválido", 400),
    };
    let name = match v["name"].as_str() {
        Some(n) => n.to_string(),
        None    => return json_err("Falta 'name'", 400),
    };
    let abs = cfg.workspace.join(name.replace('/', std::path::MAIN_SEPARATOR_STR));
    match fs::read_to_string(&abs) {
        Ok(content) => json_ok(json!({ "name": name, "content": content })),
        Err(_)      => json_err(&format!("No encontrado: {}", name), 404),
    }
}

// ── API: guardar archivo ──────────────────────────────────────────────────────

fn api_save(req: &mut Request, cfg: &ServerConfig) -> Response<std::io::Cursor<Vec<u8>>> {
    let body = read_body(req);
    let v: Value = match serde_json::from_str(&body) {
        Ok(v) => v,
        Err(_) => return json_err("JSON inválido", 400),
    };
    let name    = match v["name"].as_str() { Some(n) => n, None => return json_err("Falta 'name'", 400) };
    let content = match v["content"].as_str() { Some(c) => c, None => return json_err("Falta 'content'", 400) };

    let abs = cfg.workspace.join(name.replace('/', std::path::MAIN_SEPARATOR_STR));
    if let Some(dir) = abs.parent() {
        let _ = fs::create_dir_all(dir);
    }
    match fs::write(&abs, content) {
        Ok(_)  => json_ok(json!({ "ok": true })),
        Err(e) => json_err(&format!("Error guardando: {}", e), 500),
    }
}

// ── API: nuevo proyecto ───────────────────────────────────────────────────────

fn api_new(req: &mut Request, cfg: &ServerConfig) -> Response<std::io::Cursor<Vec<u8>>> {
    let body = read_body(req);
    let v: Value = match serde_json::from_str(&body) {
        Ok(v) => v,
        Err(_) => return json_err("JSON inválido", 400),
    };
    let name = match v["name"].as_str() { Some(n) => n, None => return json_err("Falta 'name'", 400) };
    let kind = v["type"].as_str().unwrap_or("console");

    let main_file = if kind == "visual" { "app.spk" } else { "main.spk" };
    let initial = if kind == "visual" {
        format!("import \"gui\"\n\napp \"{}\" {{\n  page Home \"/\" {{\n    h1 \"{}\"\n  }}\n}}\n", name, name)
    } else {
        format!("print(\"Hola desde {}\")\n", name)
    };

    let proj_dir = cfg.workspace.join(name);
    let _ = fs::create_dir_all(&proj_dir);
    let file_path = proj_dir.join(main_file);
    match fs::write(&file_path, &initial) {
        Ok(_) => json_ok(json!({
            "ok": true,
            "mainFile": format!("{}/{}", name, main_file),
            "projectName": name
        })),
        Err(e) => json_err(&format!("Error creando proyecto: {}", e), 500),
    }
}

// ── API: ejecutar (ventana cmd nativa, igual que Neutralino) ──────────────────

fn api_run(req: &mut Request, cfg: &ServerConfig) -> Response<std::io::Cursor<Vec<u8>>> {
    let body = read_body(req);
    let v: Value = match serde_json::from_str(&body) {
        Ok(v) => v,
        Err(_) => return json_err("JSON invalido", 400),
    };

    let args: Vec<String> = match v["args"].as_array() {
        Some(a) => a.iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect(),
        None    => return json_err("Falta args", 400),
    };

    if args.is_empty() { return json_err("args vacio", 400); }

    let file_arg = &args[args.len() - 1];
    let abs_file = cfg.workspace.join(file_arg.replace('/', std::path::MAIN_SEPARATOR_STR));
    let cwd      = abs_file.parent().unwrap_or(&cfg.workspace).to_path_buf();
    let base     = abs_file.file_name().unwrap_or_default().to_string_lossy().to_string();

    let mut final_args: Vec<String> = args[..args.len()-1].to_vec();
    final_args.push(base);

    let spork   = cfg.spork_exe.to_string_lossy().to_string();

    // Abrir cmd.exe en ventana nueva con CREATE_NEW_CONSOLE
    // No usar start ni && -- pasar args directamente a Command
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NEW_CONSOLE: u32 = 0x00000010;
        let mut cmd = Command::new("cmd");
        cmd.arg("/k");
        cmd.arg(&spork);
        for a in &final_args {
            cmd.arg(a);
        }
        cmd.current_dir(&cwd);
        cmd.creation_flags(CREATE_NEW_CONSOLE);
        let _ = cmd.spawn();
    }
    #[cfg(not(windows))]
    {
        let _ = Command::new(&spork).args(&final_args).current_dir(&cwd).spawn();
    }

    json_ok(json!({ "ok": true }))
}

// ── API: preview en memoria ───────────────────────────────────────────────────

fn api_preview(req: &mut Request, cfg: &ServerConfig) -> Response<std::io::Cursor<Vec<u8>>> {
    let body = read_body(req);
    let v: Value = match serde_json::from_str(&body) {
        Ok(v) => v,
        Err(_) => return json_err("JSON inválido", 400),
    };
    let name = match v["name"].as_str() { Some(n) => n, None => return json_err("Falta 'name'", 400) };
    let abs  = cfg.workspace.join(name.replace('/', std::path::MAIN_SEPARATOR_STR));

    // spork.exe --print-html archivo.spk
    let output = Command::new(&cfg.spork_exe)
        .arg("--print-html")
        .arg(&abs)
        .current_dir(abs.parent().unwrap_or(&cfg.workspace))
        .output();

    match output {
        Ok(out) if out.status.success() => {
            let html = String::from_utf8_lossy(&out.stdout).to_string();
            json_ok(json!({ "ok": true, "html": html }))
        }
        Ok(out) => {
            let err = String::from_utf8_lossy(&out.stderr).to_string();
            json_ok(json!({ "ok": false, "errors": [err] }))
        }
        Err(e) => json_err(&format!("Error ejecutando spork: {}", e), 500),
    }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

fn read_body(req: &mut Request) -> String {
    use std::io::Read;
    let len = req.body_length().unwrap_or(0);
    if len == 0 { return String::new(); }
    let mut buf = vec![0u8; len];
    let _ = req.as_reader().read_exact(&mut buf);
    String::from_utf8_lossy(&buf).to_string()
}

fn json_ok(v: Value) -> Response<std::io::Cursor<Vec<u8>>> {
    json_resp(v, 200)
}

fn json_err(msg: &str, code: u32) -> Response<std::io::Cursor<Vec<u8>>> {
    json_resp(json!({ "ok": false, "error": msg }), code)
}

fn json_resp(v: Value, code: u32) -> Response<std::io::Cursor<Vec<u8>>> {
    let body = v.to_string().into_bytes();
    let len  = body.len();
    Response::new(
        tiny_http::StatusCode(code as u16),
        vec![
            Header::from_bytes("Content-Type",                "application/json").unwrap(),
            Header::from_bytes("Access-Control-Allow-Origin", "*").unwrap(),
        ],
        std::io::Cursor::new(body),
        Some(len),
        None,
    )
}
