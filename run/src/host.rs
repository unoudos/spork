// host.rs — spork.exe como anfitrión de spkui.dll.
//
// La DLL es solo la ventana y el transporte. Aquí se carga, se registran sus manejadores y se atiende lo que ella no sabe:
//   · comandos del IPC (`__spkui.invoke`): sqlOpen/sqlExec/sqlQuery/sqlClose, serialList/Open/Write/Close (+BLE), ping, wifiScan
//   · rutas HTTP del servidor local: el compilador en el WebView (/__fs, /__compiled…) y la página ya compilada
//   · aviso de ventana cerrada: se libera el estado y se mata el sidecar de Bun
// Cada ventana tiene un «ctx» (texto) que la DLL devuelve en cada llamada; el estado vive en Ctx.

use super::ext::{serial::SerialBridge, sql::{app_data_dir, SqlBridge}};
use super::opener::Win;
use super::webcompile::WebState;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::ffi::{c_char, c_int, c_void, CStr, CString};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

type RunWindow = unsafe extern "C" fn(*const c_char, *const c_char) -> c_int;
type CommandCb = unsafe extern "C" fn(*mut c_void, *const c_char, u64, *const c_char, *const c_char, *mut c_void) -> c_int;
type RouteCb = unsafe extern "C" fn(*mut c_void, *const c_char, u64, *const c_char, *const c_char, *const u8, usize, *mut c_void) -> c_int;
type ClosedCb = unsafe extern "C" fn(*mut c_void, *const c_char, u64);

struct Dll {
    _lib: libloading::Library,
    run_window: RunWindow,
    eval_to: unsafe extern "C" fn(u64, *const c_char) -> c_int,
    reply: unsafe extern "C" fn(*mut c_void, c_int, *const c_char),
    reply_http: unsafe extern "C" fn(*mut c_void, c_int, *const c_char, *const u8, usize),
}

static DLL: OnceLock<Dll> = OnceLock::new();
static CTXS: Mutex<Option<HashMap<String, Arc<Ctx>>>> = Mutex::new(None);
static NEXT: AtomicU64 = AtomicU64::new(1);

struct Ctx {
    spk_dir: PathBuf,
    web: WebState,
    win: Arc<AtomicU64>,                       // id de la ventana en la DLL (para spkui_eval_to)
    sql: SqlBridge,
    serial: OnceLock<Arc<SerialBridge>>,
    child: Mutex<Option<std::process::Child>>, // sidecar de Bun
}

fn dll_path() -> Result<PathBuf, String> {
    let lib_name = if cfg!(windows) { "spkui.dll" } else if cfg!(target_os = "macos") { "libspkui.dylib" } else { "libspkui.so" };
    std::env::var_os("SPKUI_DLL").map(PathBuf::from).into_iter()
        .chain(std::iter::once(super::spork_exe_dir().join(lib_name)))
        .find(|p| p.is_file())
        .ok_or_else(|| format!("no encuentro {lib_name} junto a spork ni en SPKUI_DLL"))
}

/// Carga la DLL una vez y registra los manejadores.
fn load() -> Result<&'static Dll, String> {
    if let Some(d) = DLL.get() { return Ok(d); }
    if std::env::var_os("SPKUI_NO_DLL").is_some() { return Err("desactivada con SPKUI_NO_DLL".into()); }
    let path = dll_path()?;
    // el compilador clásico (`--print-html`, `--run-ws`) se busca en SPORK_EXE
    if std::env::var_os("SPORK_EXE").is_none() {
        if let Ok(me) = std::env::current_exe() {
            let exe = super::spork_exe_dir().join(if cfg!(windows) { "spork.exe" } else { "spork" });
            std::env::set_var("SPORK_EXE", if exe.is_file() { exe } else { me });
        }
    }
    unsafe {
        let lib = libloading::Library::new(&path).map_err(|e| format!("no puedo cargar {}: {e}", path.display()))?;
        macro_rules! sym { ($n:literal, $t:ty) => {{
            let s: libloading::Symbol<$t> = lib.get($n).map_err(|e| format!("{} no exporta {}: {e}", path.display(), String::from_utf8_lossy(&$n[..$n.len() - 1])))?;
            *s
        }}; }
        let run_window = sym!(b"spkui_run_window\0", RunWindow);
        let eval_to = sym!(b"spkui_eval_to\0", unsafe extern "C" fn(u64, *const c_char) -> c_int);
        let reply = sym!(b"spkui_reply\0", unsafe extern "C" fn(*mut c_void, c_int, *const c_char));
        let reply_http = sym!(b"spkui_reply_http\0", unsafe extern "C" fn(*mut c_void, c_int, *const c_char, *const u8, usize));
        let set_cmd = sym!(b"spkui_set_command_handler\0", unsafe extern "C" fn(Option<CommandCb>, *mut c_void));
        let set_route = sym!(b"spkui_set_route_handler\0", unsafe extern "C" fn(Option<RouteCb>, *mut c_void));
        let set_closed = sym!(b"spkui_set_closed_handler\0", unsafe extern "C" fn(Option<ClosedCb>, *mut c_void));
        set_cmd(Some(on_command), std::ptr::null_mut());
        set_route(Some(on_route), std::ptr::null_mut());
        set_closed(Some(on_closed), std::ptr::null_mut());
        let _ = DLL.set(Dll { _lib: lib, run_window, eval_to, reply, reply_http });
    }
    DLL.get().ok_or_else(|| "no se pudo inicializar la DLL".into())
}

fn ctx_of(ptr: *const c_char) -> Option<Arc<Ctx>> {
    let id = unsafe { CStr::from_ptr(ptr) }.to_str().ok()?;
    CTXS.lock().ok()?.as_ref()?.get(id).cloned()
}

fn cs(p: *const c_char) -> String { if p.is_null() { String::new() } else { unsafe { CStr::from_ptr(p) }.to_string_lossy().into_owned() } }

unsafe extern "C" fn on_command(_user: *mut c_void, ctx: *const c_char, win: u64, cmd: *const c_char, args: *const c_char, reply: *mut c_void) -> c_int {
    let Some(c) = ctx_of(ctx) else { return 0 };
    c.win.store(win, Ordering::SeqCst);
    let (cmd, args) = (cs(cmd), cs(args));
    let v: Value = serde_json::from_str(&args).unwrap_or(Value::Null);
    let Some(r) = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| command(&c, &cmd, &v))).unwrap_or(Some(Err("pánico interno".into()))) else { return 0 };
    let dll = DLL.get().unwrap();
    match r {
        Ok(val) => { let s = CString::new(val.to_string()).unwrap_or_default(); (dll.reply)(reply, 1, s.as_ptr()); }
        Err(e) => { let s = CString::new(e.replace('\0', " ")).unwrap_or_default(); (dll.reply)(reply, 0, s.as_ptr()); }
    }
    1
}

/// Los comandos que pone spork.exe sobre el núcleo de spkui. El contrato es el mismo que el de Android (Ipc.kt).
fn command(c: &Arc<Ctx>, cmd: &str, v: &Value) -> Option<Result<Value, String>> {
    if let Some(r) = c.sql.handle(cmd, v) { return Some(r); }
    if matches!(cmd, "serialList" | "serialOpen" | "serialWrite" | "serialClose") {
        let sb = c.serial.get_or_init(|| {
            // los datos que llegan por el puerto se empujan a la página con spkui_eval_to
            let (tx, rx) = std::sync::mpsc::channel::<String>();
            let win = c.win.clone();
            std::thread::spawn(move || {
                for js in rx {
                    let Some(dll) = DLL.get() else { break };
                    if let Ok(s) = CString::new(js) { unsafe { (dll.eval_to)(win.load(Ordering::SeqCst), s.as_ptr()); } }
                }
            });
            Arc::new(SerialBridge::new(tx))
        });
        return sb.handle(cmd, v);
    }
    match cmd {
        // ping ICMP con el `ping` del sistema: una muestra por llamada → { host, ok, ms }
        "ping" => {
            let host = v["host"].as_str().unwrap_or("").to_string();
            let timeout = v["timeout"].as_u64().unwrap_or(2000);
            Some(super::ext::ping::ping(&host, timeout).map(|r| json!({ "host": host, "ok": r.is_some(), "ms": r })))
        }
        // Wi-Fi → [{ ssid, bssid, dbm, calidad, mhz, canal, banda, seguridad }] ordenadas por señal
        "wifiScan" => Some(super::ext::wifi::scan().map(|nets| Value::Array(nets.iter().map(|n| json!({
            "ssid": n.ssid, "bssid": n.bssid, "dbm": n.dbm, "calidad": n.calidad, "mhz": n.mhz, "canal": n.canal,
            "banda": n.banda(), "seguridad": n.seguridad })).collect()))),
        _ => None,
    }
}

unsafe extern "C" fn on_route(_user: *mut c_void, ctx: *const c_char, win: u64, method: *const c_char, path: *const c_char, body: *const u8, body_len: usize, reply: *mut c_void) -> c_int {
    let Some(c) = ctx_of(ctx) else { return 0 };
    c.win.store(win, Ordering::SeqCst);
    let body = if body.is_null() { &[][..] } else { std::slice::from_raw_parts(body, body_len) };
    let Some(r) = c.web.route(&cs(method), &cs(path), body, &c.spk_dir) else { return 0 };
    let mime = CString::new(r.mime).unwrap_or_default();
    (DLL.get().unwrap().reply_http)(reply, r.status as c_int, mime.as_ptr(), r.body.as_ptr(), r.body.len());
    1
}

unsafe extern "C" fn on_closed(_user: *mut c_void, ctx: *const c_char, _win: u64) {
    let id = cs(ctx);
    let c = CTXS.lock().ok().and_then(|mut g| g.as_mut().and_then(|m| m.remove(&id)));
    if let Some(c) = c {
        if let Ok(mut g) = c.child.lock() { if let Some(mut ch) = g.take() { let _ = ch.kill(); } }
    }
}

/// Abre la ventana con la DLL: registra el contexto, entrega HTML + configuración y bloquea hasta que se cierra.
/// Ok(código) como spkui_run_html (0 = abierta y cerrada con normalidad). Err = la DLL no se pudo usar.
pub fn run_window(html: String, win: Win, bridge_port: Option<u16>, flags: u32, head_inject: String, child: Option<std::process::Child>) -> Result<i32, String> {
    let dll = load()?;
    let id = format!("w{}", NEXT.fetch_add(1, Ordering::SeqCst));
    let ctx = Arc::new(Ctx {
        spk_dir: win.spk_dir.clone(),
        web: WebState::default(),
        win: Arc::new(AtomicU64::new(0)),
        sql: SqlBridge::new(app_data_dir(&win.title)),
        serial: OnceLock::new(),
        child: Mutex::new(child),
    });
    if !head_inject.is_empty() { ctx.web.set_head_inject(head_inject); }
    CTXS.lock().unwrap().get_or_insert_with(HashMap::new).insert(id.clone(), ctx);
    let mut cfg = win.to_json(&id, bridge_port);
    if flags & 8 != 0 { cfg["linux_dmabuf_off"] = json!(true); }
    let (h, c) = (CString::new(html).map_err(|_| "HTML con byte nulo".to_string())?, CString::new(cfg.to_string()).unwrap_or_default());
    let rc = unsafe { (dll.run_window)(h.as_ptr(), c.as_ptr()) };
    // si la DLL falló antes de abrir, no habrá aviso de cierre: se limpia aquí
    unsafe { on_closed(std::ptr::null_mut(), CString::new(id).unwrap_or_default().as_ptr(), 0); }
    Ok(rc)
}

/// `spork <archivo>`: abre en este proceso. Ok(0) = cerrada con normalidad.
pub fn open(path: &str, flags: u32) -> Result<i32, String> {
    load()?;
    super::opener::open_path(std::path::Path::new(path), flags)
}

/// `spork --config ventana.json`.
pub fn open_config(path: &str) -> Result<i32, String> {
    load()?;
    super::opener::open_config(std::path::Path::new(path))
}
