// prelude.rs — Funciones del prelude de Spork implementadas en Rust
//
// Cada función recibe Vec<SporkValue> y devuelve SporkValue,
// igual que el PRELUDE_MAPPING de TypeScript pero en Rust.
// El emitter_rs.ts mapea "print(x)" → "spork_print(vec![x])"
#![allow(unexpected_cfgs)]  // features "dates"/"http" se declaran en Cargo.toml del target nativo

// ── Estrategia cfg para targets WASM ─────────────────────────────────────────
//
// #[cfg(not(target_family = "wasm"))]
//   → Solo nativo. Bloquea wasm32-unknown-unknown Y wasm32-wasi.
//   → Para: std::thread::spawn, std::process::Command, tiny_http, ureq.
//
// #[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
//   → Nativo + WASI. Bloquea solo wasm32-unknown-unknown.
//   → Para: std::fs::*, std::io::stdin, SystemTime, std::env::*, chrono.
//   → WASI tiene syscalls de filesystem/reloj/env; wasm32-unknown-unknown no.
//
// Rust 1.96 eliminó --allow-undefined en el linker WASM: los símbolos
// importados pero no definidos en el módulo "env" ahora son error de linker.
// Antes se colaban silenciosamente; ahora hay que gatearlo en compilación.
// ─────────────────────────────────────────────────────────────────────────────

use std::rc::Rc;
use std::cell::RefCell;
use crate::runtime::*;

// ── I/O ───────────────────────────────────────────────────────────────────────

pub fn spork_print(args: Vec<SporkValue>) {
    let (values, end_str) = if let Some(SporkValue::Hash(h)) = args.last() {
        let hb = h.borrow();
        if let Some(end_val) = hb.get("end") {
            (&args[..args.len()-1], end_val.to_string())
        } else {
            (&args[..], "\n".to_string())
        }
    } else {
        (&args[..], "\n".to_string())
    };
    let parts: Vec<String> = values.iter().map(|v| v.to_string()).collect();
    use std::io::Write as IoWrite;
    print!("{}{}", parts.join(" "), end_str);
    std::io::stdout().flush().ok();
}

pub fn spork_to_json_str(v: &SporkValue) -> String {
    match v {
        SporkValue::Nil      => "null".to_string(),
        SporkValue::BigInt(n) => n.to_string(),
        SporkValue::Bool(b)  => b.to_string(),
        SporkValue::Num(n)   => {
            if n.fract() == 0.0 { format!("{}", *n as i64) }
            else { n.to_string() }
        }
        SporkValue::Str(s)   => format!("\"{}\"", json_escape(s)),
        SporkValue::Array(a) => {
            let parts: Vec<String> = a.borrow().iter().map(spork_to_json_str).collect();
            format!("[{}]", parts.join(","))
        }
        SporkValue::Hash(h) => {
            let parts: Vec<String> = h.borrow().iter()
                .map(|(k, v)| format!("\"{}\":{}", json_escape(k), spork_to_json_str(v)))
                .collect();
            format!("{{{}}}", parts.join(","))
        }
        SporkValue::Func(_) => "null".to_string(),
        SporkValue::Obj(o) => spork_to_json_str(&spork_obj_hash(o)),
    }
}

// dates — chrono usa clock_time_get (disponible en WASI, no en wasm32-unknown-unknown)
#[cfg(all(feature = "dates", any(not(target_family = "wasm"), target_os = "wasi")))]
mod dates_impl {
use super::*;
use chrono::{Local, Datelike, Timelike};

pub fn spork_year() -> SporkValue   { SporkValue::Num(Local::now().year() as f64) }
pub fn spork_month() -> SporkValue  { SporkValue::Num(Local::now().month() as f64) }
pub fn spork_day() -> SporkValue    { SporkValue::Num(Local::now().day() as f64) }
pub fn spork_hour() -> SporkValue   { SporkValue::Num(Local::now().hour() as f64) }
pub fn spork_minute() -> SporkValue { SporkValue::Num(Local::now().minute() as f64) }
pub fn spork_second() -> SporkValue { SporkValue::Num(Local::now().second() as f64) }
pub fn spork_date() -> SporkValue   { SporkValue::Str(Local::now().format("%d/%m/%Y").to_string()) }
pub fn spork_time() -> SporkValue   { SporkValue::Str(Local::now().format("%H:%M:%S").to_string()) }
}

#[cfg(all(feature = "dates", any(not(target_family = "wasm"), target_os = "wasi")))]
#[allow(unused_imports)]
pub use dates_impl::{
    spork_year, spork_month, spork_day,
    spork_hour, spork_minute, spork_second,
    spork_date, spork_time,
};

// Stubs cuando dates no está disponible (sin feature O en wasm32-unknown-unknown)
#[cfg(not(all(feature = "dates", any(not(target_family = "wasm"), target_os = "wasi"))))]
pub fn spork_year() -> SporkValue   { SporkValue::Nil }
#[cfg(not(all(feature = "dates", any(not(target_family = "wasm"), target_os = "wasi"))))]
pub fn spork_month() -> SporkValue  { SporkValue::Nil }
#[cfg(not(all(feature = "dates", any(not(target_family = "wasm"), target_os = "wasi"))))]
pub fn spork_day() -> SporkValue    { SporkValue::Nil }
#[cfg(not(all(feature = "dates", any(not(target_family = "wasm"), target_os = "wasi"))))]
pub fn spork_hour() -> SporkValue   { SporkValue::Nil }
#[cfg(not(all(feature = "dates", any(not(target_family = "wasm"), target_os = "wasi"))))]
pub fn spork_minute() -> SporkValue { SporkValue::Nil }
#[cfg(not(all(feature = "dates", any(not(target_family = "wasm"), target_os = "wasi"))))]
pub fn spork_second() -> SporkValue { SporkValue::Nil }
#[cfg(not(all(feature = "dates", any(not(target_family = "wasm"), target_os = "wasi"))))]
pub fn spork_date() -> SporkValue   { SporkValue::Nil }
#[cfg(not(all(feature = "dates", any(not(target_family = "wasm"), target_os = "wasi"))))]
pub fn spork_time() -> SporkValue   { SporkValue::Nil }

// Desescapa el interior de un string JSON en UNA pasada (reemplazos encadenados convertían
// "C:\\tmp" en C:<TAB>mp: la \\ y luego \t se leían como \t).
// Escapa un string para JSON (\\, ", saltos de línea y caracteres de control).
fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    for c in s.chars() {
        match c {
            '\\' => out.push_str("\\\\"),
            '"'  => out.push_str("\\\""),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out
}

fn json_unescape(inner: &str) -> String {
    let mut out = String::with_capacity(inner.len());
    let mut it = inner.chars();
    while let Some(c) = it.next() {
        if c != '\\' { out.push(c); continue; }
        match it.next() {
            Some('n') => out.push('\n'),
            Some('r') => out.push('\r'),
            Some('t') => out.push('\t'),
            Some('b') => out.push('\u{8}'),
            Some('f') => out.push('\u{c}'),
            Some('/') => out.push('/'),
            Some('\\') => out.push('\\'),
            Some('"') => out.push('"'),
            Some('u') => {
                let hex: String = it.by_ref().take(4).collect();
                match u32::from_str_radix(&hex, 16).ok().and_then(char::from_u32) {
                    Some(ch) => out.push(ch),
                    None => { out.push_str("\\u"); out.push_str(&hex); }
                }
            }
            Some(o) => { out.push('\\'); out.push(o); }
            None => out.push('\\'),
        }
    }
    out
}

pub fn spork_parse_json_str(s: &str) -> SporkValue {
    let s = s.trim();
    if s == "null" || s == "nil" { return SporkValue::Nil; }
    if s == "true"  { return SporkValue::Bool(true); }
    if s == "false" { return SporkValue::Bool(false); }
    if let Ok(n) = s.parse::<f64>() { return SporkValue::Num(n); }
    if s.starts_with('"') && s.ends_with('"') && s.len() >= 2 {
        let inner = &s[1..s.len()-1];
        return SporkValue::Str(json_unescape(inner));
    }
    if s.starts_with('[') && s.ends_with(']') {
        let inner = &s[1..s.len()-1];
        let elems = json_split(inner, ',');
        let arr: Vec<SporkValue> = elems.iter()
            .map(|e| spork_parse_json_str(e.trim()))
            .collect();
        return SporkValue::Array(Rc::new(RefCell::new(arr)));
    }
    if s.starts_with('{') && s.ends_with('}') {
        let inner = &s[1..s.len()-1];
        let pairs = json_split(inner, ',');
        let mut map: SporkHash = SporkHash::new();
        for pair in pairs {
            let kv = json_split(pair.trim(), ':');
            if kv.len() >= 2 {
                let key = kv[0].trim();
                let key_str = if key.starts_with('"') && key.ends_with('"') {
                    key[1..key.len()-1].to_string()
                } else {
                    key.to_string()
                };
                let val_str = kv[1..].join(":");
                map.insert(key_str, spork_parse_json_str(val_str.trim()));
            }
        }
        return SporkValue::Hash(Rc::new(RefCell::new(map)));
    }
    SporkValue::Str(s.to_string())
}

fn json_split(s: &str, sep: char) -> Vec<String> {
    let mut parts = Vec::new();
    let mut depth = 0i32;
    let mut in_str = false;
    let mut escape = false;
    let mut current = String::new();
    for ch in s.chars() {
        if escape { current.push(ch); escape = false; continue; }
        if ch == '\\' && in_str { current.push(ch); escape = true; continue; }
        if ch == '"' { in_str = !in_str; current.push(ch); continue; }
        if !in_str {
            if ch == '{' || ch == '[' { depth += 1; }
            else if ch == '}' || ch == ']' { depth -= 1; }
            else if ch == sep && depth == 0 {
                parts.push(current.trim().to_string());
                current = String::new();
                continue;
            }
        }
        current.push(ch);
    }
    if !current.trim().is_empty() { parts.push(current.trim().to_string()); }
    parts
}

// ── HTTP — nativo únicamente ──────────────────────────────────────────────────
//
// ureq usa std::net + std::thread (fetch_all). Ni wasm32-unknown-unknown ni
// wasm32-wasi tienen TCP en el modelo estándar WASI (WASI sockets es
// wasi-sockets, extensión aún no universal). Se bloquea para todo target_family = "wasm".

#[cfg(all(feature = "http", not(target_family = "wasm")))]
mod http_impl {
use super::*;
use std::io::Read;

pub fn spork_http_get(url: &SporkValue) -> SporkValue {
    let url_s = spork_to_str(url);
    match ureq::get(&url_s).call() {
        Ok(resp) => match resp.into_string() {
            Ok(body) => SporkValue::Str(body),
            Err(e)   => { eprintln!("spork_http_get read error: {e}"); SporkValue::Nil }
        },
        Err(e) => { eprintln!("spork_http_get error: {e}"); SporkValue::Nil }
    }
}

pub fn spork_http_post(url: &SporkValue, body: &SporkValue) -> SporkValue {
    let url_s  = spork_to_str(url);
    let body_s = match body {
        SporkValue::Str(s) => s.clone(),
        SporkValue::Nil    => String::new(),
        other              => spork_to_json_str(other),
    };
    match ureq::post(&url_s)
        .set("Content-Type", "application/json")
        .send_string(&body_s)
    {
        Ok(resp) => match resp.into_string() {
            Ok(s) => SporkValue::Str(s),
            Err(e) => { eprintln!("spork_http_post read error: {e}"); SporkValue::Nil }
        },
        // 4xx/5xx: se devuelve el texto de la respuesta (en APIs como Telegram ahí viene el motivo), igual que Bun y Kotlin
        Err(ureq::Error::Status(_, resp)) => match resp.into_string() {
            Ok(s) => SporkValue::Str(s),
            Err(e) => { eprintln!("spork_http_post read error: {e}"); SporkValue::Nil }
        },
        Err(e) => { eprintln!("spork_http_post error: {e}"); SporkValue::Nil }
    }
}

pub fn spork_http_head(url: &SporkValue) -> SporkValue {
    let url_s = spork_to_str(url);
    match ureq::head(&url_s).call() {
        Ok(resp) => {
            let mut headers: SporkHash = SporkHash::new();
            for name in resp.headers_names() {
                if let Some(v) = resp.header(&name) {
                    headers.insert(name, SporkValue::Str(v.to_string()));
                }
            }
            SporkValue::Hash(Rc::new(RefCell::new(headers)))
        },
        Err(e) => { eprintln!("spork_http_head error: {e}"); SporkValue::Nil }
    }
}

pub fn spork_fetch_json(url: &SporkValue) -> SporkValue {
    let raw = spork_http_get(url);
    match &raw {
        SporkValue::Str(s) => spork_parse_json_str(s),
        _                  => SporkValue::Nil,
    }
}

pub fn spork_fetch_encoding(url: &SporkValue, enc: &SporkValue) -> SporkValue {
    let url_s = spork_to_str(url);
    let enc_s = spork_to_str(enc).to_uppercase();
    match ureq::get(&url_s).call() {
        Ok(resp) => {
            if enc_s == "AUTO" || enc_s == "UTF-8" || enc_s == "UTF8" {
                match resp.into_string() {
                    Ok(s)  => SporkValue::Str(s),
                    Err(e) => { eprintln!("spork_fetch_encoding read: {e}"); SporkValue::Nil }
                }
            } else {
                let mut bytes = Vec::new();
                if let Err(e) = resp.into_reader().read_to_end(&mut bytes) {
                    eprintln!("spork_fetch_encoding read bytes: {e}");
                    return SporkValue::Nil;
                }
                SporkValue::Str(bytes.iter().map(|&b| b as char).collect())
            }
        },
        Err(e) => { eprintln!("spork_fetch_encoding error: {e}"); SporkValue::Nil }
    }
}

pub fn spork_fetch_all(urls: &SporkValue) -> SporkValue {
    use std::thread;
    let url_list = match urls {
        SporkValue::Array(a) => a.borrow().iter().map(spork_to_str).collect::<Vec<_>>(),
        SporkValue::Str(s)   => vec![s.clone()],
        _                    => return SporkValue::Array(Rc::new(RefCell::new(vec![]))),
    };
    let handles: Vec<_> = url_list.into_iter().map(|u| {
        thread::spawn(move || {
            match ureq::get(&u).call() {
                Ok(r)  => r.into_string().unwrap_or_default(),
                Err(_) => String::new(),
            }
        })
    }).collect();
    let results: Vec<SporkValue> = handles.into_iter()
        .map(|h| SporkValue::Str(h.join().unwrap_or_default()))
        .collect();
    SporkValue::Array(Rc::new(RefCell::new(results)))
}

pub fn spork_fetch_all_json(urls: &SporkValue) -> SporkValue {
    let raw = spork_fetch_all(urls);
    match raw {
        SporkValue::Array(a) => {
            let parsed: Vec<SporkValue> = a.borrow().iter()
                .map(|v| match v { SporkValue::Str(s) => spork_parse_json_str(s), _ => SporkValue::Nil })
                .collect();
            SporkValue::Array(Rc::new(RefCell::new(parsed)))
        },
        _ => SporkValue::Array(Rc::new(RefCell::new(vec![]))),
    }
}

pub fn spork_fetch_all_encoding(urls: &SporkValue, enc: &SporkValue) -> SporkValue {
    use std::thread;
    let url_list = match urls {
        SporkValue::Array(a) => a.borrow().iter().map(spork_to_str).collect::<Vec<_>>(),
        SporkValue::Str(s)   => vec![s.clone()],
        _                    => return SporkValue::Array(Rc::new(RefCell::new(vec![]))),
    };
    let enc_s = spork_to_str(enc).to_uppercase();
    let handles: Vec<_> = url_list.into_iter().map(|u| {
        let enc_clone = enc_s.clone();
        thread::spawn(move || {
            match ureq::get(&u).call() {
                Ok(resp) => {
                    if enc_clone == "AUTO" || enc_clone == "UTF-8" || enc_clone == "UTF8" {
                        resp.into_string().unwrap_or_default()
                    } else {
                        let mut bytes = Vec::new();
                        if resp.into_reader().read_to_end(&mut bytes).is_err() {
                            return String::new();
                        }
                        bytes.iter().map(|&b| b as char).collect()
                    }
                },
                Err(_) => String::new(),
            }
        })
    }).collect();
    let results: Vec<SporkValue> = handles.into_iter()
        .map(|h| SporkValue::Str(h.join().unwrap_or_default()))
        .collect();
    SporkValue::Array(Rc::new(RefCell::new(results)))
}

} // mod http_impl

#[cfg(all(feature = "http", not(target_family = "wasm")))]
#[allow(unused_imports)]
pub use http_impl::{
    spork_http_get, spork_http_post, spork_http_head,
    spork_fetch_json, spork_fetch_encoding,
    spork_fetch_all, spork_fetch_all_json, spork_fetch_all_encoding,
};

// Stubs HTTP — cuando NO hay feature "http" O cuando el target es wasm
#[cfg(any(not(feature = "http"), target_family = "wasm"))]
fn __spork_no_http(name: &str) -> SporkValue {
    eprintln!("spork: {}() no disponible en este target (sin red: WASI/wasm o sin la feature \"http\"). Devuelve nil.", name);
    SporkValue::Nil
}
#[cfg(any(not(feature = "http"), target_family = "wasm"))]
pub fn spork_http_get(_: &SporkValue) -> SporkValue { __spork_no_http("http_get") }
#[cfg(any(not(feature = "http"), target_family = "wasm"))]
pub fn spork_http_post(_: &SporkValue, _: &SporkValue) -> SporkValue { __spork_no_http("http_post") }
#[cfg(any(not(feature = "http"), target_family = "wasm"))]
pub fn spork_http_head(_: &SporkValue) -> SporkValue { __spork_no_http("http_head") }
#[cfg(any(not(feature = "http"), target_family = "wasm"))]
pub fn spork_fetch_json(_: &SporkValue) -> SporkValue { __spork_no_http("fetch_json") }
#[cfg(any(not(feature = "http"), target_family = "wasm"))]
pub fn spork_fetch_encoding(_: &SporkValue, _: &SporkValue) -> SporkValue { __spork_no_http("fetch_encoding") }
#[cfg(any(not(feature = "http"), target_family = "wasm"))]
pub fn spork_fetch_all(_: &SporkValue) -> SporkValue { __spork_no_http("fetch_all") }
#[cfg(any(not(feature = "http"), target_family = "wasm"))]
pub fn spork_fetch_all_json(_: &SporkValue) -> SporkValue { __spork_no_http("fetch_all_json") }
#[cfg(any(not(feature = "http"), target_family = "wasm"))]
pub fn spork_fetch_all_encoding(_: &SporkValue, _: &SporkValue) -> SporkValue { __spork_no_http("fetch_all_encoding") }

// ── spkui native bridge — nativo únicamente ───────────────────────────────────
//
// tiny_http usa std::net (TCP sockets) + std::thread::spawn.
// Ninguno de los dos está disponible en wasm32-unknown-unknown ni wasm32-wasi
// (WASI sockets es wasi-sockets, aún sin soporte universal en Wasmtime).
// Se bloquea todo el módulo para target_family = "wasm".

#[cfg(not(target_family = "wasm"))]
mod spkui_bridge {
    use super::*;
    use std::sync::{Mutex, OnceLock};
    use std::sync::mpsc::{self, Sender, Receiver};
    use std::collections::VecDeque;

    pub enum BridgeMsg { Cb(String), Event(String, String) }

    fn queue() -> &'static Mutex<VecDeque<BridgeMsg>> {
        static Q: OnceLock<Mutex<VecDeque<BridgeMsg>>> = OnceLock::new();
        Q.get_or_init(|| Mutex::new(VecDeque::new()))
    }
    fn sse_clients() -> &'static Mutex<Vec<Sender<Vec<u8>>>> {
        static C: OnceLock<Mutex<Vec<Sender<Vec<u8>>>>> = OnceLock::new();
        C.get_or_init(|| Mutex::new(Vec::new()))
    }

    // Favicon embebido: el emitter llama a set_favicon(FAVICON_BYTES) antes de start().
    // FAVICON_BYTES se genera con include_bytes!("favicon.ico") en el main.rs generado,
    // igual que ICON_BYTES en emitter_gui_rs.ts. Sin feature flags, sin filesystem.
    static FAVICON: OnceLock<&'static [u8]> = OnceLock::new();
    pub fn set_favicon(bytes: &'static [u8]) { FAVICON.set(bytes).ok(); }

    // tiny_http escribe la respuesta (cabeceras + chunks) a través de un BufWriter
    // y solo hace flush cuando se llena o la respuesta termina; en un stream SSE
    // sin fin eso significa que ni las cabeceras ni los eventos llegaban nunca al
    // navegador (EventSource se quedaba en "connecting" y los state.set() no
    // pintaban nada). Rellenar con un comentario SSE (": ....") de 16 KB fuerza
    // el flush en cada envío; el navegador ignora los comentarios.
    fn sse_pad() -> Vec<u8> { format!(":{}\n\n", " ".repeat(16384)).into_bytes() }

    struct BridgeSseReader { rx: Receiver<Vec<u8>>, buf: Vec<u8>, pos: usize }
    impl std::io::Read for BridgeSseReader {
        fn read(&mut self, out: &mut [u8]) -> std::io::Result<usize> {
            loop {
                if self.pos < self.buf.len() {
                    let n = std::cmp::min(out.len(), self.buf.len() - self.pos);
                    out[..n].copy_from_slice(&self.buf[self.pos..self.pos + n]);
                    self.pos += n;
                    return Ok(n);
                }
                match self.rx.recv() {
                    Ok(chunk) => { self.buf = chunk; self.pos = 0; }
                    Err(_) => return Ok(0),
                }
            }
        }
    }

    pub fn start(port: u16) {
        std::thread::spawn(move || {
            let server = match tiny_http::Server::http(format!("0.0.0.0:{}", port)) {
                Ok(s) => s,
                Err(e) => { eprintln!("[spkui_bridge] no se pudo iniciar en el puerto {}: {}", port, e); return; }
            };
            for mut request in server.incoming_requests() {
                use std::io::Read;
                let url = request.url().to_string();
                let method = request.method().to_string().to_uppercase();
                let path = url.split('?').next().unwrap_or("").to_string();
                let cors = || tiny_http::Header::from_bytes("Access-Control-Allow-Origin", "*").unwrap();

                if method == "GET" && path == "/events" {
                    let (tx, rx) = mpsc::channel::<Vec<u8>>();
                    let _ = tx.send(sse_pad()); // flush inicial de cabeceras
                    sse_clients().lock().unwrap().push(tx);
                    let headers = vec![
                        tiny_http::Header::from_bytes("Content-Type", "text/event-stream").unwrap(),
                        tiny_http::Header::from_bytes("Cache-Control", "no-cache").unwrap(),
                        tiny_http::Header::from_bytes("Connection", "keep-alive").unwrap(),
                        cors(),
                    ];
                    let response = tiny_http::Response::new(
                        tiny_http::StatusCode(200), headers,
                        BridgeSseReader { rx, buf: Vec::new(), pos: 0 },
                        None, None,
                    );
                    std::thread::spawn(move || { let _ = request.respond(response); });
                    continue;
                }

                if method == "GET" && path.starts_with("/cb/") {
                    let id = path.trim_start_matches("/cb/").to_string();
                    queue().lock().unwrap().push_back(BridgeMsg::Cb(id));
                    let _ = request.respond(tiny_http::Response::from_string("ok").with_header(cors()));
                    continue;
                }

                if method == "POST" && path.starts_with("/event/") {
                    let name = path.trim_start_matches("/event/").to_string();
                    let mut body = String::new();
                    let _ = request.as_reader().read_to_string(&mut body);
                    queue().lock().unwrap().push_back(BridgeMsg::Event(name, body));
                    let _ = request.respond(tiny_http::Response::from_string("ok").with_header(cors()));
                    continue;
                }

                // ── Favicon embebido ─────────────────────────────────────────
                // El emitter llama spork_spkui_bridge_set_favicon(FAVICON_BYTES) antes
                // de spork_spkui_bridge_start(). FAVICON_BYTES viene de include_bytes!
                // en el main.rs generado — igual que ICON_BYTES en emitter_gui_rs.ts.
                if method == "GET" && path == "/favicon.ico" {
                    if let Some(bytes) = FAVICON.get() {
                        let response = tiny_http::Response::new(
                            tiny_http::StatusCode(200),
                            vec![
                                tiny_http::Header::from_bytes("Content-Type", "image/x-icon").unwrap(),
                                tiny_http::Header::from_bytes("Cache-Control", "public, max-age=86400").unwrap(),
                                cors(),
                            ],
                            std::io::Cursor::new(*bytes),
                            Some(bytes.len()),
                            None,
                        );
                        let _ = request.respond(response);
                    } else {
                        let _ = request.respond(tiny_http::Response::from_string("").with_status_code(204));
                    }
                    continue;
                }

                let _ = request.respond(tiny_http::Response::from_string("Not found").with_status_code(404));
            }
        });
    }

    pub fn push_sse(text: String) {
        let mut bytes = text.into_bytes();
        bytes.extend_from_slice(&sse_pad());
        let mut clients = sse_clients().lock().unwrap();
        clients.retain(|tx| tx.send(bytes.clone()).is_ok());
    }

    pub fn poll() -> Option<BridgeMsg> {
        queue().lock().unwrap().pop_front()
    }
}

