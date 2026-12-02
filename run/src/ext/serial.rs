// serial.rs — puerto serie para la página: USB (Arduino, ESP32, CH340…) y también Bluetooth SPP emparejado (Windows lo expone como COMx).
//
//   __spkui.invoke('serialList',  { scan? })             → [{ port, tipo, desc }]   (scan:true añade los BLE cercanos como ble:<id>, ver ble.rs)
//   __spkui.invoke('serialOpen',  { port, baud })        → id         (baud por defecto 9600)
//   __spkui.invoke('serialWrite', { id, line, nl })      → true       (nl=false no añade el salto de línea)
//   __spkui.invoke('serialClose', { id })                → true
//   El puerto empuja a la página, por postMessage: { __spkui_serial: id, k: 'data', line }  (una por línea; una línea sin terminar se entrega
//   tras 150 ms de silencio),  { __spkui_serial: id, k: 'err', line }  y al cerrarse  { __spkui_serial: id, k: 'close' }.
//
// Mismo estilo que proc.rs; en Android lo hace SerialBridge.kt con el mismo protocolo.
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::Sender;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

struct Entry {
    port: Box<dyn serialport::SerialPort>,
    stop: Arc<AtomicBool>,
}

struct Inner {
    next:  u64,
    ports: HashMap<u64, Entry>,
}

pub struct SerialBridge {
    ble:     Arc<super::ble::BleBridge>,   // serial("ble:<id>") — ver ble.rs
    eval_tx: Mutex<Sender<String>>,
    inner:   Mutex<Inner>,
}

impl SerialBridge {
    pub fn new(eval_tx: Sender<String>) -> Self {
        let ble = Arc::new(super::ble::BleBridge::new(eval_tx.clone()));
        SerialBridge { ble, eval_tx: Mutex::new(eval_tx), inner: Mutex::new(Inner { next: 1, ports: HashMap::new() }) }
    }

    pub fn handle(self: &Arc<Self>, cmd: &str, v: &Value) -> Option<Result<Value, String>> {
        Some(match cmd {
            "serialList"  => self.list(v["scan"].as_bool().unwrap_or(false)),
            "serialOpen"  => match v["port"].as_str().unwrap_or("").strip_prefix("ble:") {
                Some(id) => self.ble.open(id),
                None => self.open(v["port"].as_str().unwrap_or(""), v["baud"].as_u64().unwrap_or(9600) as u32),
            },
            "serialWrite" => {
                let id = v["id"].as_u64().unwrap_or(0);
                let (line, nl) = (v["line"].as_str().unwrap_or(""), v["nl"].as_bool().unwrap_or(true));
                if id >= super::ble::BLE_ID_BASE { self.ble.write(id, line, nl) } else { self.write(id, line, nl) }
            }
            "serialClose" => {
                let id = v["id"].as_u64().unwrap_or(0);
                if id >= super::ble::BLE_ID_BASE { self.ble.close(id) } else { self.close(id) }
            }
            _ => return None,
        })
    }

    fn push(&self, js: String) {
        let _ = self.eval_tx.lock().unwrap().send(js);
    }

    fn emit(&self, id: u64, k: &str, line: &str) {
        let lit = serde_json::to_string(line).unwrap_or_else(|_| "\"\"".into());
        self.push(format!("window.postMessage({{__spkui_serial:{id},k:\"{k}\",line:{lit}}},'*')"));
    }

    fn list(&self, scan: bool) -> Result<Value, String> {
        let ports = serialport::available_ports().map_err(|e| format!("serial: {e}"))?;
        let mut all: Vec<Value> = ports.into_iter().map(|p| {
            let (tipo, desc) = match &p.port_type {
                serialport::SerialPortType::UsbPort(u) => ("usb", format!("{} {}", u.manufacturer.clone().unwrap_or_default(), u.product.clone().unwrap_or_default()).trim().to_string()),
                serialport::SerialPortType::BluetoothPort => ("bluetooth", String::new()),
                serialport::SerialPortType::PciPort => ("pci", String::new()),
                serialport::SerialPortType::Unknown => ("otro", String::new()),
            };
            json!({ "port": p.port_name, "tipo": tipo, "desc": desc })
        }).collect();
        if scan { all.extend(self.ble.scan(3000)); }   // BLE cercanos (≈3 s): ble:<id>
        Ok(Value::Array(all))
    }

    fn open(self: &Arc<Self>, name: &str, baud: u32) -> Result<Value, String> {
        if name.is_empty() { return Err("serial: falta el puerto (p. ej. COM3)".into()); }
        let port = serialport::new(name, baud).timeout(Duration::from_millis(50)).open()
            .map_err(|e| format!("serial: no se pudo abrir {name}: {e}"))?;
        let mut rd = port.try_clone().map_err(|e| format!("serial: {e}"))?;
        let stop = Arc::new(AtomicBool::new(false));
        let id = { let mut g = self.inner.lock().unwrap(); let id = g.next; g.next += 1;
            g.ports.insert(id, Entry { port, stop: stop.clone() }); id };
        let me = self.clone();
        thread::spawn(move || {
            let mut buf: Vec<u8> = Vec::new();
            let mut chunk = [0u8; 1024];
            let mut last = Instant::now();
            loop {
                if stop.load(Ordering::Relaxed) { break; }
                match rd.read(&mut chunk) {
                    Ok(0) => {}
                    Ok(n) => { buf.extend_from_slice(&chunk[..n]); last = Instant::now(); }
                    Err(e) if e.kind() == std::io::ErrorKind::TimedOut => {}
                    Err(e) => { if !stop.load(Ordering::Relaxed) { me.emit(id, "err", &format!("serial: {e}")); } break; }
                }
                while let Some(pos) = buf.iter().position(|&b| b == b'\n') {
                    let mut line: Vec<u8> = buf.drain(..=pos).collect();
                    line.pop();
                    if line.last() == Some(&b'\r') { line.pop(); }
                    me.emit(id, "data", &String::from_utf8_lossy(&line));
                }
                if !buf.is_empty() && last.elapsed() > Duration::from_millis(150) {
                    let line = String::from_utf8_lossy(&buf).into_owned();
                    buf.clear();
                    me.emit(id, "data", &line);
                }
            }
            me.inner.lock().unwrap().ports.remove(&id);
            me.push(format!("window.postMessage({{__spkui_serial:{id},k:\"close\"}},'*')"));
        });
        Ok(json!(id))
    }

    fn write(&self, id: u64, line: &str, nl: bool) -> Result<Value, String> {
        let mut g = self.inner.lock().unwrap();
        let Some(e) = g.ports.get_mut(&id) else { return Ok(json!(false)); };
        let mut s = line.to_string();
        if nl && !s.ends_with('\n') { s.push('\n'); }
        e.port.write_all(s.as_bytes()).map_err(|e| format!("serial: {e}"))?;
        e.port.flush().map_err(|e| format!("serial: {e}"))?;
        Ok(json!(true))
    }

    fn close(&self, id: u64) -> Result<Value, String> {
        let g = self.inner.lock().unwrap();
        if let Some(e) = g.ports.get(&id) { e.stop.store(true, Ordering::Relaxed); }
        Ok(json!(true))
    }
}
