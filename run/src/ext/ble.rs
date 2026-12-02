// ble.rs — UART por Bluetooth LE para serial("ble:<id>") en escritorio (btleplug). Lo usa serial.rs, con el mismo protocolo de la página:
//   serialList { scan: true } → incluye los BLE cercanos (≈3 s)  { port: "ble:<id>", tipo: "ble", desc: nombre }
//   serialOpen { port: "ble:<id>" } → id   ·   serialWrite { id, line, nl }   ·   serialClose { id }
//   y por postMessage: { __spkui_serial: id, k: 'data' | 'err' | 'close', line }  (igual que serial.rs).
// UART soportados: Nordic UART (nRF, micro:bit, ESP32 NUS) y módulos tipo HM-10/JDY (servicio FFE0, característica FFE1).
// btleplug es async: aquí vive un runtime de tokio propio, que solo se crea la primera vez que se usa BLE.
// En Android lo hace SerialBridge.kt (openBle). En Windows el BLE de btleplug usa WinRT; no hace falta emparejar.
use btleplug::api::{Central, CharPropFlags, Characteristic, Manager as _, Peripheral as _, ScanFilter, ValueNotification, WriteType};
use btleplug::platform::{Adapter, Manager, Peripheral};
use futures::StreamExt;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::pin::Pin;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::Sender;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tokio::runtime::Runtime;
use uuid::Uuid;

/// Los ids BLE empiezan aquí para no chocar con los de serial.rs (la página distingue los puertos por id).
pub const BLE_ID_BASE: u64 = 1_000_000;

const NUS_SVC: Uuid = Uuid::from_u128(0x6E400001_B5A3_F393_E0A9_E50E24DCCA9E);
const NUS_RX: Uuid = Uuid::from_u128(0x6E400002_B5A3_F393_E0A9_E50E24DCCA9E); // PC → módulo
const NUS_TX: Uuid = Uuid::from_u128(0x6E400003_B5A3_F393_E0A9_E50E24DCCA9E); // módulo → PC (notify)
const HM10_CHR: Uuid = Uuid::from_u128(0x0000FFE1_0000_1000_8000_00805F9B34FB); // lectura y escritura en la misma
#[allow(dead_code)]
const HM10_SVC: Uuid = Uuid::from_u128(0x0000FFE0_0000_1000_8000_00805F9B34FB);

type Notifications = Pin<Box<dyn futures::Stream<Item = ValueNotification> + Send>>;

struct Entry {
    p: Peripheral,
    wc: Characteristic,
    with_resp: bool,
    stop: Arc<AtomicBool>,
}

pub struct BleBridge {
    eval_tx: Mutex<Sender<String>>,
    rt: OnceLock<Runtime>,
    adapter: tokio::sync::Mutex<Option<Adapter>>,
    next: AtomicU64,
    ports: Mutex<HashMap<u64, Entry>>,
}

impl BleBridge {
    pub fn new(eval_tx: Sender<String>) -> Self {
        BleBridge {
            eval_tx: Mutex::new(eval_tx),
            rt: OnceLock::new(),
            adapter: tokio::sync::Mutex::new(None),
            next: AtomicU64::new(BLE_ID_BASE),
            ports: Mutex::new(HashMap::new()),
        }
    }

    fn rt(&self) -> &Runtime {
        self.rt.get_or_init(|| {
            tokio::runtime::Builder::new_multi_thread().worker_threads(2).enable_all().build().expect("ble: no se pudo crear el runtime")
        })
    }

    fn push(&self, js: String) {
        let _ = self.eval_tx.lock().unwrap().send(js);
    }

    fn emit(&self, id: u64, k: &str, line: &str) {
        let lit = serde_json::to_string(line).unwrap_or_else(|_| "\"\"".into());
        self.push(format!("window.postMessage({{__spkui_serial:{id},k:\"{k}\",line:{lit}}},'*')"));
    }

    async fn adapter(&self) -> Result<Adapter, String> {
        let mut g = self.adapter.lock().await;
        if let Some(a) = g.as_ref() { return Ok(a.clone()); }
        let m = Manager::new().await.map_err(|e| format!("ble: {e}"))?;
        let a = m.adapters().await.map_err(|e| format!("ble: {e}"))?.into_iter().next()
            .ok_or_else(|| "ble: este equipo no tiene Bluetooth".to_string())?;
        *g = Some(a.clone());
        Ok(a)
    }

    /// Busca `ms` milisegundos y devuelve los dispositivos con nombre como entradas de serialList.
    pub fn scan(&self, ms: u64) -> Vec<Value> {
        self.rt().block_on(async {
            let Ok(a) = self.adapter().await else { return Vec::new(); };
            if a.start_scan(ScanFilter::default()).await.is_err() { return Vec::new(); }
            tokio::time::sleep(Duration::from_millis(ms)).await;
            let mut out = Vec::new();
            for p in a.peripherals().await.unwrap_or_default() {
                if let Ok(Some(pr)) = p.properties().await {
                    if let Some(name) = pr.local_name {
                        out.push(json!({ "port": format!("ble:{}", p.id()), "tipo": "ble", "desc": name }));
                    }
                }
            }
            let _ = a.stop_scan().await;
            out
        })
    }

    pub fn open(self: &Arc<Self>, want: &str) -> Result<Value, String> {
        let me = self.clone();
        let want = want.to_string();
        self.rt().block_on(async move { me.open_async(&want).await })
    }

    async fn open_async(self: &Arc<Self>, want: &str) -> Result<Value, String> {
        if want.is_empty() { return Err("serial: falta el dispositivo (ble:<id>; mira serial_ports(true))".into()); }
        let a = self.adapter().await?;
        a.start_scan(ScanFilter::default()).await.map_err(|e| format!("ble: no se pudo buscar: {e}"))?;
        let mut found: Option<Peripheral> = None;
        let t0 = Instant::now();
        while t0.elapsed() < Duration::from_secs(8) {
            for p in a.peripherals().await.unwrap_or_default() {
                if p.id().to_string().eq_ignore_ascii_case(want) { found = Some(p); break; }
            }
            if found.is_some() { break; }
            tokio::time::sleep(Duration::from_millis(300)).await;
        }
        let _ = a.stop_scan().await;
        let p = found.ok_or_else(|| format!("ble: no encuentro {want} (¿está encendido y cerca? mira serial_ports(true))"))?;

        if !p.is_connected().await.unwrap_or(false) {
            tokio::time::timeout(Duration::from_secs(10), p.connect()).await
                .map_err(|_| "ble: tiempo agotado al conectar".to_string())?
                .map_err(|e| format!("ble: no se pudo conectar: {e}"))?;
        }
        p.discover_services().await.map_err(|e| format!("ble: {e}"))?;

        let chars = p.characteristics();
        let find = |u: Uuid| chars.iter().find(|c| c.uuid == u).cloned();
        let (nc, wc) = if let (Some(n), Some(w)) = (find(NUS_TX), find(NUS_RX)) {
            (n, w)
        } else if let Some(c) = find(HM10_CHR) {
            (c.clone(), c)
        } else {
            let _ = p.disconnect().await;
            return Err("ble: este dispositivo no tiene un UART conocido (Nordic UART o FFE0/FFE1)".into());
        };
        let _ = NUS_SVC; // los servicios se identifican por sus características; se deja la constante como documentación

        p.subscribe(&nc).await.map_err(|e| format!("ble: no se pudo activar la recepción: {e}"))?;
        let stream = p.notifications().await.map_err(|e| format!("ble: {e}"))?;
        let with_resp = wc.properties.contains(CharPropFlags::WRITE);

        let stop = Arc::new(AtomicBool::new(false));
        let id = self.next.fetch_add(1, Ordering::Relaxed);
        self.ports.lock().unwrap().insert(id, Entry { p: p.clone(), wc, with_resp, stop: stop.clone() });
        let me = self.clone();
        tokio::spawn(async move { me.pump(id, p, stream, stop).await; });
        Ok(json!(id))
    }

    // una línea por mensaje; una línea sin terminar sale tras 150 ms de silencio (igual que serial.rs)
    async fn pump(self: Arc<Self>, id: u64, p: Peripheral, mut stream: Notifications, stop: Arc<AtomicBool>) {
        let mut buf: Vec<u8> = Vec::new();
        let mut last = Instant::now();
        loop {
            if stop.load(Ordering::Relaxed) { break; }
            match tokio::time::timeout(Duration::from_millis(100), stream.next()).await {
                Ok(Some(n)) => { buf.extend_from_slice(&n.value); last = Instant::now(); }
                Ok(None) => {
                    if !stop.load(Ordering::Relaxed) { self.emit(id, "err", "ble: se cerró la conexión"); }
                    break;
                }
                Err(_) => {
                    if !p.is_connected().await.unwrap_or(false) {
                        if !stop.load(Ordering::Relaxed) { self.emit(id, "err", "ble: se perdió la conexión"); }
                        break;
                    }
                }
            }
            while let Some(pos) = buf.iter().position(|&b| b == b'\n') {
                let mut line: Vec<u8> = buf.drain(..=pos).collect();
                line.pop();
                if line.last() == Some(&b'\r') { line.pop(); }
                self.emit(id, "data", &String::from_utf8_lossy(&line));
            }
            if !buf.is_empty() && last.elapsed() > Duration::from_millis(150) {
                let line = String::from_utf8_lossy(&buf).into_owned();
                buf.clear();
                self.emit(id, "data", &line);
            }
        }
        let _ = p.disconnect().await;
        self.ports.lock().unwrap().remove(&id);
        self.push(format!("window.postMessage({{__spkui_serial:{id},k:\"close\"}},'*')"));
    }

    pub fn write(&self, id: u64, line: &str, nl: bool) -> Result<Value, String> {
        let (p, wc, with_resp) = {
            let g = self.ports.lock().unwrap();
            match g.get(&id) {
                Some(e) => (e.p.clone(), e.wc.clone(), e.with_resp),
                None => return Ok(json!(false)),
            }
        };
        let mut s = line.to_string();
        if nl && !s.ends_with('\n') { s.push('\n'); }
        let bytes = s.into_bytes();
        self.rt().block_on(async {
            // 20 bytes = MTU mínimo (23) − 3: vale para cualquier módulo
            for ch in bytes.chunks(20) {
                let wt = if with_resp { WriteType::WithResponse } else { WriteType::WithoutResponse };
                p.write(&wc, ch, wt).await.map_err(|e| format!("ble: {e}"))?;
            }
            Ok::<(), String>(())
        })?;
        Ok(json!(true))
    }

    pub fn close(&self, id: u64) -> Result<Value, String> {
        if let Some(e) = self.ports.lock().unwrap().get(&id) { e.stop.store(true, Ordering::Relaxed); }
        Ok(json!(true))
    }
}
