// vspk_ipc.rs — servidor de gestión de ventanas multiplataforma
//
// Linux/macOS : Unix socket en /tmp/vspk.sock
// Windows     : Named pipe  en \\.\pipe\vspk

use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};

#[derive(Clone, serde::Serialize, serde::Deserialize, Debug)]
pub struct WindowInfo {
    pub id:    u32,
    pub title: String,
    pub x:     i32,
    pub y:     i32,
    pub w:     u32,
    pub h:     u32,
    pub file:  String,
}

pub type Registry = Arc<Mutex<HashMap<u32, WindowInfo>>>;

pub fn new_registry() -> Registry {
    Arc::new(Mutex::new(HashMap::new()))
}

#[derive(Debug)]
pub enum IpcMsg {
    Register(WindowInfo),
    Unregister(u32),
    List,
    Focus(u32),
    Send { to: u32, payload: Value },
    Broadcast(Value),
    Snap { id: u32, pos: String },
    Move { id: u32, x: i32, y: i32 },
    Resize { id: u32, w: u32, h: u32 },
    Poll,
}

fn parse_msg(line: &str) -> Option<IpcMsg> {
    let v: Value = serde_json::from_str(line).ok()?;
    match v["cmd"].as_str()? {
        "register"   => {
            let info = serde_json::from_value(v["info"].clone()).ok()?;
            Some(IpcMsg::Register(info))
        }
        "unregister" => Some(IpcMsg::Unregister(v["id"].as_u64()? as u32)),
        "list"       => Some(IpcMsg::List),
        "focus"      => Some(IpcMsg::Focus(v["id"].as_u64()? as u32)),
        "send"       => Some(IpcMsg::Send {
            to:      v["to"].as_u64()? as u32,
            payload: v["payload"].clone(),
        }),
        "broadcast"  => Some(IpcMsg::Broadcast(v["payload"].clone())),
        "snap"       => Some(IpcMsg::Snap {
            id:  v["id"].as_u64()? as u32,
            pos: v["pos"].as_str()?.to_string(),
        }),
        "move"   => Some(IpcMsg::Move {
            id: v["id"].as_u64()? as u32,
            x:  v["x"].as_i64()? as i32,
            y:  v["y"].as_i64()? as i32,
        }),
        "resize" => Some(IpcMsg::Resize {
            id: v["id"].as_u64()? as u32,
            w:  v["w"].as_u64()? as u32,
            h:  v["h"].as_u64()? as u32,
        }),
        "poll" => Some(IpcMsg::Poll),
        _ => None,
    }
}

pub type NotifyTx = std::sync::mpsc::Sender<Value>;
pub type NotifyChannels = Arc<Mutex<HashMap<u32, NotifyTx>>>;

pub fn new_notify_channels() -> NotifyChannels {
    Arc::new(Mutex::new(HashMap::new()))
}

#[cfg(unix)]
pub fn start_server(
    registry: Registry,
    channels: NotifyChannels,
    eval_tx:  std::sync::mpsc::Sender<String>,
) {
    use std::os::unix::net::UnixListener;
    let sock_path = "/tmp/vspk.sock";
    let _ = std::fs::remove_file(sock_path);

    std::thread::spawn(move || {
        let listener = match UnixListener::bind(sock_path) {
            Ok(l) => l,
            Err(_) => return,
        };
        for stream in listener.incoming() {
            let Ok(stream) = stream else { continue; };
            let registry = registry.clone();
            let channels = channels.clone();
            let eval_tx  = eval_tx.clone();
            std::thread::spawn(move || {
                handle_client_unix(stream, registry, channels, eval_tx);
            });
        }
    });
}

#[cfg(unix)]
fn handle_client_unix(
    stream:   std::os::unix::net::UnixStream,
    registry: Registry,
    channels: NotifyChannels,
    eval_tx:  std::sync::mpsc::Sender<String>,
) {
    use std::io::{BufRead, BufReader, Write};
    use std::sync::mpsc;

    let (notify_tx, notify_rx) = mpsc::channel::<serde_json::Value>();
    let mut writer = stream.try_clone().unwrap();
    let reader     = BufReader::new(stream);
    let mut client_id: Option<u32> = None;

    for line in reader.lines() {
        let Ok(line) = line else { break; };
        let Some(msg) = parse_msg(&line) else { continue; };

        if let IpcMsg::Register(ref info) = msg {
            channels.lock().unwrap().insert(info.id, notify_tx.clone());
        }

        // Drain emits pendientes antes de la respuesta
        while let Ok(emit) = notify_rx.try_recv() {
            if let Ok(json) = serde_json::to_string(&emit) {
                let _ = writeln!(writer, "{}", json);
            }
        }

        let response = handle_msg(msg, &registry, &channels, &eval_tx, &mut client_id);
        if let Some(resp) = response {
            let _ = writeln!(writer, "{}", resp);
        }
    }

    if let Some(id) = client_id {
        registry.lock().unwrap().remove(&id);
        channels.lock().unwrap().remove(&id);
        let js = format!("window.postMessage({{__vspk_wm:'unregister',id:{}}},'*')", id);
        let _ = eval_tx.send(js);
    }
}

#[cfg(windows)]
pub fn start_server(
    registry: Registry,
    channels: NotifyChannels,
    eval_tx:  std::sync::mpsc::Sender<String>,
) {
    std::thread::spawn(move || {
        loop {
            let pipe = match tokio_pipe_server() {
                Ok(p) => p,
                Err(_) => return,
            };
            let registry = registry.clone();
            let channels = channels.clone();
            let eval_tx  = eval_tx.clone();
            std::thread::spawn(move || {
                handle_client_pipe(pipe, registry, channels, eval_tx);
            });
        }
    });
}

#[cfg(windows)]
fn tokio_pipe_server() -> std::io::Result<std::fs::File> {
    use std::os::windows::io::FromRawHandle;
    use winapi::um::namedpipeapi::CreateNamedPipeW;
    use winapi::um::winbase::*;
    

    let pipe_name: Vec<u16> = "\\\\.\\pipe\\vspk\0".encode_utf16().collect();
    let handle = unsafe {
        CreateNamedPipeW(
            pipe_name.as_ptr(),
            PIPE_ACCESS_DUPLEX,
            PIPE_TYPE_MESSAGE | PIPE_READMODE_MESSAGE | PIPE_WAIT,
            PIPE_UNLIMITED_INSTANCES,
            65536, 65536, 0, std::ptr::null_mut(),
        )
    };
    if handle == winapi::um::handleapi::INVALID_HANDLE_VALUE {
        return Err(std::io::Error::last_os_error());
    }
    unsafe { winapi::um::namedpipeapi::ConnectNamedPipe(handle, std::ptr::null_mut()); }
    Ok(unsafe { std::fs::File::from_raw_handle(handle as _) })
}

#[cfg(windows)]
fn handle_client_pipe(
    pipe:     std::fs::File,
    registry: Registry,
    channels: NotifyChannels,
    eval_tx:  std::sync::mpsc::Sender<String>,
) {
    use std::io::{BufRead, BufReader, Write};
    use std::sync::mpsc;

    let (notify_tx, notify_rx) = mpsc::channel::<serde_json::Value>();
    let mut writer = pipe.try_clone().unwrap();
    let reader     = BufReader::new(pipe);
    let mut client_id: Option<u32> = None;

    for line in reader.lines() {
        let Ok(line) = line else { break; };
        let Some(msg) = parse_msg(&line) else { continue; };

        if let IpcMsg::Register(ref info) = msg {
            channels.lock().unwrap().insert(info.id, notify_tx.clone());
        }

        // Drain: escribir emits pendientes al pipe ANTES de responder
        while let Ok(emit) = notify_rx.try_recv() {
            if let Ok(json) = serde_json::to_string(&emit) {
                let _ = writeln!(writer, "{}", json);
            }
        }

        let response = handle_msg(msg, &registry, &channels, &eval_tx, &mut client_id);
        if let Some(resp) = response {
            let _ = writeln!(writer, "{}", resp);
        }
    }

    if let Some(id) = client_id {
        registry.lock().unwrap().remove(&id);
        channels.lock().unwrap().remove(&id);
        let js = format!("window.postMessage({{__vspk_wm:'unregister',id:{}}},'*')", id);
        let _ = eval_tx.send(js);
    }
}

fn handle_msg(
    msg:       IpcMsg,
    registry:  &Registry,
    channels:  &NotifyChannels,
    eval_tx:   &std::sync::mpsc::Sender<String>,
    client_id: &mut Option<u32>,
) -> Option<String> {
    match msg {
        IpcMsg::Register(info) => {
            let id = info.id;
            *client_id = Some(id);
            registry.lock().unwrap().insert(id, info);
            let js = format!("window.postMessage({{__vspk_wm:'registered',id:{}}},'*')", id);
            let _ = eval_tx.send(js);
            Some(json!({"ok": true, "id": id}).to_string())
        }
        IpcMsg::Unregister(id) => {
            registry.lock().unwrap().remove(&id);
            channels.lock().unwrap().remove(&id);
            Some(json!({"ok": true}).to_string())
        }
        IpcMsg::List => {
            let list: Vec<WindowInfo> = registry.lock().unwrap().values().cloned().collect();
            Some(serde_json::to_string(&json!({"ok": true, "windows": list})).unwrap_or_default())
        }
        IpcMsg::Focus(id) => {
            if let Some(tx) = channels.lock().unwrap().get(&id) {
                let _ = tx.send(json!({"__vspk_wm": "focus"}));
            }
            Some(json!({"ok": true}).to_string())
        }
        IpcMsg::Send { to, payload } => {
            if let Some(tx) = channels.lock().unwrap().get(&to) {
                let _ = tx.send(payload.clone());
            }
            let js = format!("window.postMessage({{__vspk_msg:{}}},'*')", serde_json::to_string(&payload).unwrap_or_default());
            let _ = eval_tx.send(js);
            Some(json!({"ok": true}).to_string())
        }
        IpcMsg::Broadcast(payload) => {
            let js = format!("window.postMessage({{__vspk_msg:{}}},'*')", serde_json::to_string(&payload).unwrap_or_default());
            let _ = eval_tx.send(js);
            for tx in channels.lock().unwrap().values() {
                let _ = tx.send(payload.clone());
            }
            Some(json!({"ok": true}).to_string())
        }
        IpcMsg::Snap { id, pos } => {
            if let Some(tx) = channels.lock().unwrap().get(&id) {
                let _ = tx.send(json!({"__vspk_wm": "snap", "pos": pos}));
            }
            Some(json!({"ok": true}).to_string())
        }
        IpcMsg::Move { id, x, y } => {
            if let Some(tx) = channels.lock().unwrap().get(&id) {
                let _ = tx.send(json!({"__vspk_wm": "move", "x": x, "y": y}));
            }
            Some(json!({"ok": true}).to_string())
        }
        IpcMsg::Resize { id, w, h } => {
            if let Some(tx) = channels.lock().unwrap().get(&id) {
                let _ = tx.send(json!({"__vspk_wm": "resize", "w": w, "h": h}));
            }
            Some(json!({"ok": true}).to_string())
        }
        // Poll: devuelve todos los emits pendientes en una sola respuesta JSON
        // Python llama esto cada ~50ms para recibir eventos del JS sin bloquear
        IpcMsg::Poll => {
            // El drain se hace en el loop antes de llamar handle_msg,
            // así que aquí solo respondemos OK — los emits ya fueron escritos
            Some(json!({"ok": true, "type": "poll"}).to_string())
        }
    }
}

#[allow(dead_code)]
pub struct IpcClient {
    #[cfg(unix)]
    stream: std::os::unix::net::UnixStream,
    #[cfg(windows)]
    pipe:   std::fs::File,
}

impl IpcClient {
    #[cfg(unix)]
    pub fn connect() -> Option<Self> {
        std::os::unix::net::UnixStream::connect("/tmp/vspk.sock").ok().map(|stream| IpcClient { stream })
    }

    #[cfg(windows)]
    pub fn connect() -> Option<Self> {
        use std::os::windows::io::FromRawHandle;
        let name: Vec<u16> = "\\\\.\\pipe\\vspk\0".encode_utf16().collect();
        let handle = unsafe {
            winapi::um::fileapi::CreateFileW(
                name.as_ptr(),
                winapi::um::winnt::GENERIC_READ | winapi::um::winnt::GENERIC_WRITE,
                0, std::ptr::null_mut(),
                winapi::um::fileapi::OPEN_EXISTING,
                0, std::ptr::null_mut(),
            )
        };
        if handle == winapi::um::handleapi::INVALID_HANDLE_VALUE {
            return None;
        }
        Some(IpcClient { pipe: unsafe { std::fs::File::from_raw_handle(handle as _) } })
    }

    pub fn send(&mut self, msg: &Value) -> Option<Value> {
        use std::io::{BufRead, BufReader, Write};
        let line = serde_json::to_string(msg).ok()? + "\n";

        #[cfg(unix)]
        {
            self.stream.write_all(line.as_bytes()).ok()?;
            let mut reader = BufReader::new(self.stream.try_clone().ok()?);
            let mut resp = String::new();
            reader.read_line(&mut resp).ok()?;
            serde_json::from_str(resp.trim()).ok()
        }

        #[cfg(windows)]
        {
            self.pipe.write_all(line.as_bytes()).ok()?;
            let mut reader = BufReader::new(self.pipe.try_clone().ok()?);
            let mut resp = String::new();
            reader.read_line(&mut resp).ok()?;
            serde_json::from_str(resp.trim()).ok()
        }
    }
}

#[allow(dead_code)]
pub fn is_server_running() -> bool {
    IpcClient::connect().is_some()
}

#[allow(dead_code)]
pub fn ipc_socket_path() -> &'static str {
    #[cfg(unix)]    { "/tmp/vspk.sock" }
    #[cfg(windows)] { "\\\\.\\pipe\\vspk" }
}