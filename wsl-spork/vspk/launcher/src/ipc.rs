// ipc.rs — Unix socket IPC con lista real de ventanas

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::os::unix::net::UnixListener;
use std::sync::{Arc, Mutex};
use std::sync::mpsc::Sender;

use serde_json::{json, Value};

use crate::wm::{WinInfo, WmCmd};

pub const SOCK: &str = "/tmp/vspk-wm.sock";

pub fn start(tx: Sender<WmCmd>, windows: Arc<Mutex<HashMap<u32, WinInfo>>>) {
    let _ = std::fs::remove_file(SOCK);

    std::thread::spawn(move || {
        let listener = match UnixListener::bind(SOCK) {
            Ok(l) => l,
            Err(e) => { eprintln!("[vspk-wm ipc] Error: {}", e); return; }
        };
        for stream in listener.incoming() {
            let Ok(stream) = stream else { continue; };
            let tx2   = tx.clone();
            let wins2 = windows.clone();
            std::thread::spawn(move || handle(stream, tx2, wins2));
        }
    });
}

fn handle(
    stream:  std::os::unix::net::UnixStream,
    tx:      Sender<WmCmd>,
    windows: Arc<Mutex<HashMap<u32, WinInfo>>>,
) {
    let mut writer = stream.try_clone().unwrap();
    let reader     = BufReader::new(stream);

    for line in reader.lines() {
        let Ok(line) = line else { break; };
        let Ok(v) = serde_json::from_str::<Value>(&line) else { continue; };

        let resp = match v["cmd"].as_str().unwrap_or("") {

            "list" => {
                let wins = windows.lock().unwrap();
                let list: Vec<&WinInfo> = wins.values()
                    .filter(|w| w.mapped && !w.minimized)
                    .collect();
                json!({ "ok": true, "windows": list })
            }

            "list_all" => {
                let wins = windows.lock().unwrap();
                let list: Vec<&WinInfo> = wins.values().collect();
                json!({ "ok": true, "windows": list })
            }

            "focus" => {
                if let Some(id) = v["id"].as_u64() {
                    tx.send(WmCmd::Focus(id as u32)).ok();
                    json!({ "ok": true })
                } else { json!({ "ok": false, "error": "falta id" }) }
            }

            "close" => {
                if let Some(id) = v["id"].as_u64() {
                    tx.send(WmCmd::Close(id as u32)).ok();
                    json!({ "ok": true })
                } else { json!({ "ok": false, "error": "falta id" }) }
            }

            "minimize" => {
                if let Some(id) = v["id"].as_u64() {
                    tx.send(WmCmd::Minimize(id as u32)).ok();
                    json!({ "ok": true })
                } else { json!({ "ok": false, "error": "falta id" }) }
            }

            "maximize" => {
                if let Some(id) = v["id"].as_u64() {
                    tx.send(WmCmd::Maximize(id as u32)).ok();
                    json!({ "ok": true })
                } else { json!({ "ok": false, "error": "falta id" }) }
            }

            "restore" => {
                if let Some(id) = v["id"].as_u64() {
                    tx.send(WmCmd::Restore(id as u32)).ok();
                    json!({ "ok": true })
                } else { json!({ "ok": false, "error": "falta id" }) }
            }

            "move" => {
                let id = v["id"].as_u64().unwrap_or(0) as u32;
                let x  = v["x"].as_i64().unwrap_or(0) as i32;
                let y  = v["y"].as_i64().unwrap_or(0) as i32;
                tx.send(WmCmd::Move { id, x, y }).ok();
                json!({ "ok": true })
            }

            "resize" => {
                let id = v["id"].as_u64().unwrap_or(0) as u32;
                let w  = v["w"].as_u64().unwrap_or(800) as u32;
                let h  = v["h"].as_u64().unwrap_or(600) as u32;
                tx.send(WmCmd::Resize { id, w, h }).ok();
                json!({ "ok": true })
            }

            "spawn" => {
                if let Some(file) = v["file"].as_str() {
                    tx.send(WmCmd::Spawn(file.to_string())).ok();
                    json!({ "ok": true })
                } else { json!({ "ok": false, "error": "falta file" }) }
            }

            "workspace" => {
                if let Some(ws) = v["ws"].as_u64() {
                    tx.send(WmCmd::Workspace(ws as usize)).ok();
                    json!({ "ok": true })
                } else { json!({ "ok": false, "error": "falta ws" }) }
            }

            "ping" => json!({ "ok": true, "pong": true }),

            cmd => json!({ "ok": false, "error": format!("cmd desconocido: {}", cmd) }),
        };

        if writeln!(writer, "{}", resp).is_err() { break; }
    }
}
