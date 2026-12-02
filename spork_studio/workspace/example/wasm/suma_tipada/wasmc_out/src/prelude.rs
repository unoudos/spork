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

pub fn spork_print_err(args: Vec<SporkValue>) {
    if let Some(v) = args.first() {
        eprintln!("{}", v);
    }
}

pub fn spork_warn(args: Vec<SporkValue>) {
    spork_print_err(args);
}

pub fn spork_pp(args: Vec<SporkValue>) {
    if let Some(v) = args.first() {
        println!("{}", spork_to_json_pretty(v));
    }
}

pub fn spork_write(args: Vec<SporkValue>) {
    use std::io::Write;
    let s: String = args.iter().map(|v| v.to_string()).collect::<Vec<_>>().join(" ");
    print!("{}", s);
    std::io::stdout().flush().ok();
}

// stdin — disponible en nativo y WASI (fd 0 mapeado), no en wasm32-unknown-unknown
#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_input(args: Vec<SporkValue>) -> SporkValue {
    if let Some(prompt) = args.first() {
        print!("{}", prompt);
        use std::io::Write;
        std::io::stdout().flush().ok();
    }
    let mut line = String::new();
    std::io::stdin().read_line(&mut line).ok();
    SporkValue::Str(line.trim_end_matches('\n').trim_end_matches('\r').to_string())
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_input(_args: Vec<SporkValue>) -> SporkValue { SporkValue::Str(String::new()) }

pub fn spork_raise(args: Vec<SporkValue>) -> SporkValue {
    let msg = args.first().map(|v| v.to_string()).unwrap_or_default();
    panic!("SporkError: {}", msg);
}

// ── Conversiones de tipo ──────────────────────────────────────────────────────

pub fn spork_int(v: &SporkValue) -> SporkValue {
    SporkValue::Num(spork_to_num(v).trunc())
}

pub fn spork_float(v: &SporkValue) -> SporkValue {
    SporkValue::Num(spork_to_num(v))
}

pub fn spork_str(v: &SporkValue) -> SporkValue {
    SporkValue::Str(v.to_string())
}

pub fn spork_bool_cast(v: &SporkValue) -> SporkValue {
    SporkValue::Bool(spork_truthy(v))
}

pub fn spork_array_cast(v: &SporkValue) -> SporkValue {
    match v {
        SporkValue::Array(_) => v.clone(),
        SporkValue::Nil      => SporkValue::Array(Rc::new(RefCell::new(vec![]))),
        other                => SporkValue::Array(Rc::new(RefCell::new(vec![other.clone()]))),
    }
}

pub fn spork_bigint(v: &SporkValue) -> SporkValue {
    match v {
        SporkValue::BigInt(_) => v.clone(),
        SporkValue::Num(n)    => SporkValue::BigInt(*n as i128),
        SporkValue::Str(s)    => s.parse::<i128>().map(SporkValue::BigInt).unwrap_or(SporkValue::Nil),
        SporkValue::Bool(b)   => SporkValue::BigInt(*b as i128),
        _                     => SporkValue::BigInt(0),
    }
}
pub fn spork_int64(v: &SporkValue) -> SporkValue { spork_bigint(v) }
pub fn spork_long(v: &SporkValue)  -> SporkValue { spork_bigint(v) }

// ── Inspección ────────────────────────────────────────────────────────────────

pub fn spork_type_of(v: &SporkValue) -> SporkValue {
    let t = match v {
        SporkValue::Num(_)    => "number",
        SporkValue::Str(_)    => "string",
        SporkValue::Bool(_)   => "boolean",
        SporkValue::Nil       => "nil",
        SporkValue::Array(_)  => "array",
        SporkValue::Hash(_)   => "hash",
        SporkValue::Obj(_)    => "hash",
        SporkValue::Func(_)   => "function",
        SporkValue::BigInt(_) => "bigint",
    };
    SporkValue::Str(t.to_string())
}

pub fn spork_len_f64(v: &SporkValue) -> f64 {
    match v {
        SporkValue::Str(s)   => if s.is_ascii() { s.len() as f64 } else { s.chars().count() as f64 },
        SporkValue::Array(a) => a.borrow().len() as f64,
        SporkValue::Hash(h)  => h.borrow().len() as f64,
        SporkValue::Obj(o)   => o.to_hash().len() as f64,
        _                    => 0.0,
    }
}

pub fn spork_len(v: &SporkValue) -> SporkValue {
    match v {
        SporkValue::Str(s)   => SporkValue::Num(if s.is_ascii() { s.len() as f64 } else { s.chars().count() as f64 }),
        SporkValue::Array(a) => SporkValue::Num(a.borrow().len() as f64),
        SporkValue::Hash(h)  => SporkValue::Num(h.borrow().len() as f64),
        SporkValue::Obj(o)   => SporkValue::Num(o.to_hash().len() as f64),
        _                    => SporkValue::Num(0.0),
    }
}

pub fn spork_nil_q(v: &SporkValue) -> SporkValue {
    SporkValue::Bool(matches!(v, SporkValue::Nil))
}

pub fn spork_empty_q(v: &SporkValue) -> SporkValue {
    let r = match v {
        SporkValue::Nil      => true,
        SporkValue::Str(s)   => s.trim().is_empty(),
        SporkValue::Array(a) => a.borrow().is_empty(),
        SporkValue::Hash(h)  => h.borrow().is_empty(),
        _                    => false,
    };
    SporkValue::Bool(r)
}

pub fn spork_is_str_q(v: &SporkValue) -> SporkValue {
    SporkValue::Bool(matches!(v, SporkValue::Str(_)))
}

pub fn spork_is_int_q(v: &SporkValue) -> SporkValue {
    if let SporkValue::Num(n) = v {
        SporkValue::Bool(n.fract() == 0.0)
    } else {
        SporkValue::Bool(false)
    }
}

pub fn spork_is_array_q(v: &SporkValue) -> SporkValue {
    SporkValue::Bool(matches!(v, SporkValue::Array(_)))
}

pub fn spork_is_hash_q(v: &SporkValue) -> SporkValue {
    SporkValue::Bool(matches!(v, SporkValue::Hash(_)))
}

pub fn spork_is_bool_q(v: &SporkValue) -> SporkValue {
    SporkValue::Bool(matches!(v, SporkValue::Bool(_)))
}

// ── Strings ───────────────────────────────────────────────────────────────────

pub fn spork_upcase(v: &SporkValue) -> SporkValue {
    SporkValue::Str(spork_to_str(v).to_uppercase())
}

pub fn spork_downcase(v: &SporkValue) -> SporkValue {
    SporkValue::Str(spork_to_str(v).to_lowercase())
}

pub fn spork_strip(v: &SporkValue) -> SporkValue {
    SporkValue::Str(spork_to_str(v).trim().to_string())
}

pub fn spork_trim_start(v: &SporkValue) -> SporkValue {
    SporkValue::Str(spork_to_str(v).trim_start().to_string())
}

pub fn spork_trim_end(v: &SporkValue) -> SporkValue {
    SporkValue::Str(spork_to_str(v).trim_end().to_string())
}

pub fn spork_chars(v: &SporkValue) -> SporkValue {
    let s = spork_to_str(v);
    SporkValue::Array(Rc::new(RefCell::new(
        s.chars().map(|c| SporkValue::Str(c.to_string())).collect()
    )))
}

pub fn spork_lines(v: &SporkValue) -> SporkValue {
    let s = spork_to_str(v);
    SporkValue::Array(Rc::new(RefCell::new(
        s.lines().map(|l| SporkValue::Str(l.to_string())).collect()
    )))
}

pub fn spork_split(v: &SporkValue, sep: &SporkValue) -> SporkValue {
    let s   = spork_to_str(v);
    let sep = spork_to_str(sep);
    SporkValue::Array(Rc::new(RefCell::new(
        s.split(&sep[..]).map(|p| SporkValue::Str(p.to_string())).collect()
    )))
}

/// split() sin separador: parte por cualquier espacio en blanco (espacios, tabs, saltos de línea) y descarta vacíos, como Python.
pub fn spork_split_ws(v: &SporkValue) -> SporkValue {
    let s = spork_to_str(v);
    SporkValue::Array(Rc::new(RefCell::new(
        s.split_whitespace().map(|p| SporkValue::Str(p.to_string())).collect()
    )))
}

pub fn spork_replace(v: &SporkValue, from: &SporkValue, to: &SporkValue) -> SporkValue {
    SporkValue::Str(spork_to_str(v).replace(&spork_to_str(from)[..], &spork_to_str(to)))
}

pub fn spork_include_q(v: &SporkValue, sub: &SporkValue) -> SporkValue {
    match v {
        SporkValue::Str(s)   => SporkValue::Bool(s.contains(&spork_to_str(sub)[..])),
        SporkValue::Array(a) => SporkValue::Bool(a.borrow().iter().any(|x| spork_eq(x, sub))),
        _                    => SporkValue::Bool(false),
    }
}

pub fn spork_starts_q(v: &SporkValue, prefix: &SporkValue) -> SporkValue {
    SporkValue::Bool(spork_to_str(v).starts_with(&spork_to_str(prefix)[..]))
}

pub fn spork_ends_q(v: &SporkValue, suffix: &SporkValue) -> SporkValue {
    SporkValue::Bool(spork_to_str(v).ends_with(&spork_to_str(suffix)[..]))
}

pub fn spork_index_of(v: &SporkValue, sub: &SporkValue) -> SporkValue {
    let s   = spork_to_str(v);
    let sub = spork_to_str(sub);
    match s.find(&sub[..]) {
        Some(i) => SporkValue::Num(s[..i].chars().count() as f64),
        None    => SporkValue::Num(-1.0),
    }
}

pub fn spork_repeat(v: &SporkValue, n: &SporkValue) -> SporkValue {
    SporkValue::Str(spork_to_str(v).repeat(spork_to_num(n) as usize))
}

pub fn spork_pad_left(v: &SporkValue, n: &SporkValue) -> SporkValue {
    let s   = spork_to_str(v);
    let len = spork_to_num(n) as usize;
    SporkValue::Str(format!("{:>width$}", s, width = len.max(s.len())))
}

pub fn spork_pad_right(v: &SporkValue, n: &SporkValue) -> SporkValue {
    let s   = spork_to_str(v);
    let len = spork_to_num(n) as usize;
    SporkValue::Str(format!("{:<width$}", s, width = len.max(s.len())))
}

pub fn spork_substring(v: &SporkValue, start: &SporkValue, end: Option<&SporkValue>) -> SporkValue {
    let s:    Vec<char> = spork_to_str(v).chars().collect();
    let from  = spork_to_num(start) as usize;
    let to    = end.map(|e| spork_to_num(e) as usize).unwrap_or(s.len());
    let slice: String = s[from.min(s.len())..to.min(s.len())].iter().collect();
    SporkValue::Str(slice)
}

pub fn spork_reverse(v: &SporkValue) -> SporkValue {
    match v {
        SporkValue::Str(s)   => SporkValue::Str(s.chars().rev().collect()),
        SporkValue::Array(a) => {
            let mut v = a.borrow().clone();
            v.reverse();
            SporkValue::Array(Rc::new(RefCell::new(v)))
        }
        _ => v.clone(),
    }
}

pub fn spork_to_hex(v: &SporkValue) -> SporkValue {
    SporkValue::Str(format!("{:x}", spork_to_num(v) as i64))
}

pub fn spork_from_hex(v: &SporkValue) -> SporkValue {
    let s = spork_to_str(v);
    match i64::from_str_radix(s.trim_start_matches("0x"), 16) {
        Ok(n)  => SporkValue::Num(n as f64),
        Err(_) => SporkValue::Nil,
    }
}

pub fn spork_unichr(v: &SporkValue) -> SporkValue {
    let n = spork_to_num(v) as u32;
    match char::from_u32(n) {
        Some(c) => SporkValue::Str(c.to_string()),
        None    => SporkValue::Nil,
    }
}

// ── Arrays ────────────────────────────────────────────────────────────────────

pub fn spork_push(arr: &SporkValue, val: SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        a.borrow_mut().push(val);
        arr.clone()
    } else {
        SporkValue::Nil
    }
}

pub fn spork_pop(arr: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        a.borrow_mut().pop().unwrap_or(SporkValue::Nil)
    } else {
        SporkValue::Nil
    }
}

pub fn spork_shift(arr: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let mut a = a.borrow_mut();
        if a.is_empty() { SporkValue::Nil } else { a.remove(0) }
    } else {
        SporkValue::Nil
    }
}

pub fn spork_unshift(arr: &SporkValue, val: SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        a.borrow_mut().insert(0, val);
        arr.clone()
    } else {
        SporkValue::Nil
    }
}

pub fn spork_first(v: &SporkValue) -> SporkValue {
    match v {
        SporkValue::Array(a) => a.borrow().first().cloned().unwrap_or(SporkValue::Nil),
        _                    => SporkValue::Nil,
    }
}

pub fn spork_last(v: &SporkValue) -> SporkValue {
    match v {
        SporkValue::Array(a) => a.borrow().last().cloned().unwrap_or(SporkValue::Nil),
        _                    => SporkValue::Nil,
    }
}

pub fn spork_join(v: &SporkValue, sep: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = v {
        let sep_str = spork_to_str(sep);
        let parts: Vec<String> = a.borrow().iter().map(|x| x.to_string()).collect();
        SporkValue::Str(parts.join(&sep_str))
    } else {
        SporkValue::Nil
    }
}

pub fn spork_uniq(v: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = v {
        let a = a.borrow();
        let mut seen: Vec<SporkValue> = vec![];
        for item in a.iter() {
            if !seen.iter().any(|s| spork_eq(s, item)) {
                seen.push(item.clone());
            }
        }
        SporkValue::Array(Rc::new(RefCell::new(seen)))
    } else {
        SporkValue::Nil
    }
}

pub fn spork_sort(v: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = v {
        let mut sorted = a.borrow().clone();
        sorted.sort_by(|a, b| spork_cmp(a, b));
        SporkValue::Array(Rc::new(RefCell::new(sorted)))
    } else {
        SporkValue::Nil
    }
}

pub fn spork_flatten(v: &SporkValue) -> SporkValue {
    fn flat(v: &SporkValue) -> Vec<SporkValue> {
        match v {
            SporkValue::Array(a) => a.borrow().iter().flat_map(flat).collect(),
            other                => vec![other.clone()],
        }
    }
    SporkValue::Array(Rc::new(RefCell::new(flat(v))))
}

pub fn spork_compact(v: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = v {
        let filtered: Vec<SporkValue> = a.borrow().iter()
            .filter(|x| !matches!(x, SporkValue::Nil))
            .cloned()
            .collect();
        SporkValue::Array(Rc::new(RefCell::new(filtered)))
    } else {
        SporkValue::Nil
    }
}

pub fn spork_take(v: &SporkValue, n: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = v {
        let n = spork_to_num(n) as usize;
        SporkValue::Array(Rc::new(RefCell::new(a.borrow()[..n.min(a.borrow().len())].to_vec())))
    } else { SporkValue::Nil }
}

pub fn spork_drop(v: &SporkValue, n: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = v {
        let n = spork_to_num(n) as usize;
        let a = a.borrow();
        SporkValue::Array(Rc::new(RefCell::new(a[n.min(a.len())..].to_vec())))
    } else { SporkValue::Nil }
}

pub fn spork_slice(v: &SporkValue, from: &SporkValue, to: &SporkValue, step: &SporkValue) -> SporkValue {
    fn resolve_indices(len: usize, from: &SporkValue, to: &SporkValue, step: i64) -> Vec<usize> {
        if len == 0 { return vec![]; }
        let len_i = len as i64;
        let norm = |n: i64| -> i64 { if n < 0 { len_i + n } else { n } };
        let f = if matches!(from, SporkValue::Nil) {
            if step < 0 { len_i - 1 } else { 0 }
        } else {
            norm(spork_to_num(from) as i64).clamp(0, len_i - 1)
        };
        let t = if matches!(to, SporkValue::Nil) {
            if step < 0 { 0 } else { len_i - 1 }
        } else {
            norm(spork_to_num(to) as i64).clamp(0, len_i - 1)
        };
        let mut idxs = Vec::new();
        let mut i = f;
        if step > 0 {
            while i <= t { idxs.push(i as usize); i += step; }
        } else {
            while i >= t { idxs.push(i as usize); i += step; }
        }
        idxs
    }

    let step_n = if matches!(step, SporkValue::Nil) {
        1i64
    } else {
        let s = spork_to_num(step) as i64;
        if s == 0 { 1 } else { s }
    };

    match v {
        SporkValue::Str(s) => {
            let chars: Vec<char> = s.chars().collect();
            let idxs = resolve_indices(chars.len(), from, to, step_n);
            SporkValue::Str(idxs.iter().map(|&i| chars[i]).collect())
        }
        SporkValue::Array(a) => {
            let items = a.borrow();
            let idxs = resolve_indices(items.len(), from, to, step_n);
            SporkValue::Array(Rc::new(RefCell::new(idxs.iter().map(|&i| items[i].clone()).collect())))
        }
        _ => SporkValue::Nil,
    }
}

pub fn spork_sum(v: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = v {
        let s = a.borrow().iter().map(spork_to_num).sum::<f64>();
        SporkValue::Num(s)
    } else { SporkValue::Nil }
}

pub fn spork_min_a(v: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = v {
        a.borrow().iter().min_by(|a, b| spork_cmp(a, b)).cloned().unwrap_or(SporkValue::Nil)
    } else { SporkValue::Nil }
}

pub fn spork_max_a(v: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = v {
        a.borrow().iter().max_by(|a, b| spork_cmp(a, b)).cloned().unwrap_or(SporkValue::Nil)
    } else { SporkValue::Nil }
}

pub fn spork_max_n(args: Vec<SporkValue>) -> SporkValue {
    args.iter().max_by(|a, b| spork_cmp(a, b)).cloned().unwrap_or(SporkValue::Nil)
}

pub fn spork_min_n(args: Vec<SporkValue>) -> SporkValue {
    args.iter().min_by(|a, b| spork_cmp(a, b)).cloned().unwrap_or(SporkValue::Nil)
}

pub fn spork_mean(v: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = v {
        let a = a.borrow();
        if a.is_empty() { return SporkValue::Nil; }
        let s: f64 = a.iter().map(spork_to_num).sum();
        SporkValue::Num(s / a.len() as f64)
    } else { SporkValue::Nil }
}

pub fn spork_zip(a: &SporkValue, b: &SporkValue) -> SporkValue {
    match (a, b) {
        (SporkValue::Array(a), SporkValue::Array(b)) => {
            let a = a.borrow();
            let b = b.borrow();
            let pairs: Vec<SporkValue> = a.iter().zip(b.iter()).map(|(x, y)| {
                SporkValue::Array(Rc::new(RefCell::new(vec![x.clone(), y.clone()])))
            }).collect();
            SporkValue::Array(Rc::new(RefCell::new(pairs)))
        }
        _ => SporkValue::Nil,
    }
}

// spork_sample usa SystemTime para la semilla. En wasm32-unknown-unknown
// SystemTime::now() no existe; en WASI sí (WASI tiene clock_time_get).
// Fallback wasm: semilla basada en la longitud del array (determinista, pero
// suficiente para uso no criptográfico como shuffle de UI).
pub fn spork_sample(v: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = v {
        let a = a.borrow();
        if a.is_empty() { return SporkValue::Nil; }
        #[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
        let seed = {
            use std::time::{SystemTime, UNIX_EPOCH};
            SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().subsec_nanos() as usize
        };
        #[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
        let seed = a.len().wrapping_mul(2654435761);
        a[seed % a.len()].clone()
    } else { SporkValue::Nil }
}

// ── Array HOF ─────────────────────────────────────────────────────────────────

pub fn spork_map(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let result: Vec<SporkValue> = a.borrow().iter()
            .map(|v| spork_call(f, vec![v.clone()]))
            .collect();
        SporkValue::Array(Rc::new(RefCell::new(result)))
    } else { SporkValue::Nil }
}

pub fn spork_filter(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let result: Vec<SporkValue> = a.borrow().iter()
            .filter(|v| spork_truthy(&spork_call(f, vec![(*v).clone()])))
            .cloned()
            .collect();
        SporkValue::Array(Rc::new(RefCell::new(result)))
    } else { SporkValue::Nil }
}

pub fn spork_reduce(arr: &SporkValue, f: &SporkValue, init: Option<SporkValue>) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let a = a.borrow();
        if a.is_empty() { return init.unwrap_or(SporkValue::Nil); }
        let (start, items): (SporkValue, &[SporkValue]) = match init {
            Some(v) => (v, &a[..]),
            None    => (a[0].clone(), &a[1..]),
        };
        items.iter().fold(start, |acc, x| spork_call(f, vec![acc, x.clone()]))
    } else { SporkValue::Nil }
}

pub fn spork_each(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        for v in a.borrow().iter() {
            spork_call(f, vec![v.clone()]);
        }
        arr.clone()
    } else { SporkValue::Nil }
}

pub fn spork_times(n: &SporkValue, f: &SporkValue) -> SporkValue {
    let count = spork_to_num(n) as i64;
    for i in 0..count.max(0) {
        spork_call(f, vec![SporkValue::Num(i as f64)]);
    }
    SporkValue::Nil
}

pub fn spork_find(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        a.borrow().iter()
            .find(|v| spork_truthy(&spork_call(f, vec![(*v).clone()])))
            .cloned()
            .unwrap_or(SporkValue::Nil)
    } else { SporkValue::Nil }
}

pub fn spork_any_q(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        SporkValue::Bool(a.borrow().iter().any(|v| spork_truthy(&spork_call(f, vec![v.clone()]))))
    } else { SporkValue::Bool(false) }
}

pub fn spork_all_q(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        SporkValue::Bool(a.borrow().iter().all(|v| spork_truthy(&spork_call(f, vec![v.clone()]))))
    } else { SporkValue::Bool(false) }
}

pub fn spork_none_q(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        SporkValue::Bool(!a.borrow().iter().any(|v| spork_truthy(&spork_call(f, vec![v.clone()]))))
    } else { SporkValue::Bool(true) }
}

pub fn spork_count(arr: &SporkValue, f: Option<&SporkValue>) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let n = match f {
            Some(f) => a.borrow().iter().filter(|v| spork_truthy(&spork_call(f, vec![(*v).clone()]))).count(),
            None    => a.borrow().len(),
        };
        SporkValue::Num(n as f64)
    } else { SporkValue::Nil }
}

pub fn spork_flat_map(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let mut result = vec![];
        for v in a.borrow().iter() {
            let mapped = spork_call(f, vec![v.clone()]);
            match mapped {
                SporkValue::Array(inner) => result.extend(inner.borrow().clone()),
                other => result.push(other),
            }
        }
        SporkValue::Array(Rc::new(RefCell::new(result)))
    } else { SporkValue::Nil }
}

pub fn spork_group_by(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let mut map: SporkHash = SporkHash::new();
        for v in a.borrow().iter() {
            let key = spork_to_str(&spork_call(f, vec![v.clone()]));
            if let SporkValue::Hash(_) = map.get(&key).unwrap_or(&SporkValue::Nil) {} else {
                map.entry(key.clone()).or_insert_with(|| SporkValue::Array(Rc::new(RefCell::new(vec![]))));
            }
            if let Some(SporkValue::Array(bucket)) = map.get(&key) {
                bucket.borrow_mut().push(v.clone());
            }
        }
        SporkValue::Hash(Rc::new(RefCell::new(map)))
    } else { SporkValue::Nil }
}

pub fn spork_frequencies(arr: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let mut map: SporkHash = SporkHash::new();
        for v in a.borrow().iter() {
            let key = v.to_string();
            let count = match map.get(&key) {
                Some(SporkValue::Num(n)) => n + 1.0,
                _ => 1.0,
            };
            map.insert(key, SporkValue::Num(count));
        }
        SporkValue::Hash(Rc::new(RefCell::new(map)))
    } else { SporkValue::Nil }
}

pub fn spork_reject(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let result: Vec<SporkValue> = a.borrow().iter()
            .filter(|v| !spork_truthy(&spork_call(f, vec![(*v).clone()])))
            .cloned().collect();
        SporkValue::Array(Rc::new(RefCell::new(result)))
    } else { SporkValue::Nil }
}

pub fn spork_pluck(arr: &SporkValue, key: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let result: Vec<SporkValue> = a.borrow().iter()
            .map(|v| spork_index(v, key))
            .collect();
        SporkValue::Array(Rc::new(RefCell::new(result)))
    } else { SporkValue::Nil }
}

pub fn spork_sum_by(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let s: f64 = a.borrow().iter()
            .map(|v| spork_to_num(&spork_call(f, vec![v.clone()])))
            .sum();
        SporkValue::Num(s)
    } else { SporkValue::Nil }
}

pub fn spork_sort_by(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let mut sorted = a.borrow().clone();
        sorted.sort_by(|a, b| {
            let fa = spork_call(f, vec![a.clone()]);
            let fb = spork_call(f, vec![b.clone()]);
            spork_cmp(&fa, &fb)
        });
        SporkValue::Array(Rc::new(RefCell::new(sorted)))
    } else { SporkValue::Nil }
}

pub fn spork_min_by(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        a.borrow().iter().min_by(|a, b| {
            let fa = spork_call(f, vec![(*a).clone()]);
            let fb = spork_call(f, vec![(*b).clone()]);
            spork_cmp(&fa, &fb)
        }).cloned().unwrap_or(SporkValue::Nil)
    } else { SporkValue::Nil }
}

pub fn spork_max_by(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        a.borrow().iter().max_by(|a, b| {
            let fa = spork_call(f, vec![(*a).clone()]);
            let fb = spork_call(f, vec![(*b).clone()]);
            spork_cmp(&fa, &fb)
        }).cloned().unwrap_or(SporkValue::Nil)
    } else { SporkValue::Nil }
}

pub fn spork_zip_with(a: &SporkValue, b: &SporkValue, f: &SporkValue) -> SporkValue {
    match (a, b) {
        (SporkValue::Array(a), SporkValue::Array(b)) => {
            let a = a.borrow();
            let b = b.borrow();
            let result: Vec<SporkValue> = a.iter().zip(b.iter())
                .map(|(x, y)| spork_call(f, vec![x.clone(), y.clone()]))
                .collect();
            SporkValue::Array(Rc::new(RefCell::new(result)))
        }
        _ => SporkValue::Nil,
    }
}

pub fn spork_partition(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let (yes, no): (Vec<_>, Vec<_>) = a.borrow().iter().cloned()
            .partition(|v| spork_truthy(&spork_call(f, vec![v.clone()])));
        SporkValue::Array(Rc::new(RefCell::new(vec![
            SporkValue::Array(Rc::new(RefCell::new(yes))),
            SporkValue::Array(Rc::new(RefCell::new(no))),
        ])))
    } else { SporkValue::Nil }
}

pub fn spork_chunk(arr: &SporkValue, n: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let n = spork_to_num(n) as usize;
        if n == 0 { return SporkValue::Nil; }
        let chunks: Vec<SporkValue> = a.borrow().chunks(n)
            .map(|c| SporkValue::Array(Rc::new(RefCell::new(c.to_vec()))))
            .collect();
        SporkValue::Array(Rc::new(RefCell::new(chunks)))
    } else { SporkValue::Nil }
}

pub fn spork_intersection(a: &SporkValue, b: &SporkValue) -> SporkValue {
    match (a, b) {
        (SporkValue::Array(a), SporkValue::Array(b)) => {
            let b = b.borrow();
            let result: Vec<SporkValue> = a.borrow().iter()
                .filter(|v| b.iter().any(|bv| spork_eq(v, bv)))
                .cloned().collect();
            SporkValue::Array(Rc::new(RefCell::new(result)))
        }
        _ => SporkValue::Nil,
    }
}

pub fn spork_union(a: &SporkValue, b: &SporkValue) -> SporkValue {
    match (a, b) {
        (SporkValue::Array(a), SporkValue::Array(b)) => {
            let mut result = a.borrow().clone();
            for v in b.borrow().iter() {
                if !result.iter().any(|x| spork_eq(x, v)) {
                    result.push(v.clone());
                }
            }
            SporkValue::Array(Rc::new(RefCell::new(result)))
        }
        _ => SporkValue::Nil,
    }
}

pub fn spork_difference(a: &SporkValue, b: &SporkValue) -> SporkValue {
    match (a, b) {
        (SporkValue::Array(a), SporkValue::Array(b)) => {
            let b = b.borrow();
            let result: Vec<SporkValue> = a.borrow().iter()
                .filter(|v| !b.iter().any(|bv| spork_eq(v, bv)))
                .cloned().collect();
            SporkValue::Array(Rc::new(RefCell::new(result)))
        }
        _ => SporkValue::Nil,
    }
}

pub fn spork_fill(n: &SporkValue, v: &SporkValue) -> SporkValue {
    let count = spork_to_num(n) as usize;
    SporkValue::Array(Rc::new(RefCell::new(vec![v.clone(); count])))
}

pub fn spork_rotate(arr: &SporkValue, n: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let a = a.borrow();
        if a.is_empty() { return SporkValue::Array(Rc::new(RefCell::new(vec![]))); }
        let n = ((spork_to_num(n) as isize) % a.len() as isize + a.len() as isize) as usize % a.len();
        let mut v = a[n..].to_vec();
        v.extend_from_slice(&a[..n]);
        SporkValue::Array(Rc::new(RefCell::new(v)))
    } else { SporkValue::Nil }
}

// ── Hashes ────────────────────────────────────────────────────────────────────

pub fn spork_keys(v: &SporkValue) -> SporkValue {
    if let SporkValue::Hash(h) = v {
        SporkValue::Array(Rc::new(RefCell::new(
            h.borrow().keys().map(|k| SporkValue::Str(k.clone())).collect()
        )))
    } else { SporkValue::Nil }
}

pub fn spork_values(v: &SporkValue) -> SporkValue {
    if let SporkValue::Hash(h) = v {
        SporkValue::Array(Rc::new(RefCell::new(h.borrow().values().cloned().collect())))
    } else { SporkValue::Nil }
}

pub fn spork_has_key_q(v: &SporkValue, key: &SporkValue) -> SporkValue {
    if let SporkValue::Hash(h) = v {
        SporkValue::Bool(h.borrow().contains_key(&spork_to_str(key)))
    } else { SporkValue::Bool(false) }
}

pub fn spork_merge(a: &SporkValue, b: &SporkValue) -> SporkValue {
    match (a, b) {
        (SporkValue::Hash(a), SporkValue::Hash(b)) => {
            let mut m = a.borrow().clone();
            m.extend(b.borrow().clone());
            SporkValue::Hash(Rc::new(RefCell::new(m)))
        }
        _ => SporkValue::Nil,
    }
}

pub fn spork_delete_key(v: &SporkValue, key: &SporkValue) -> SporkValue {
    if let SporkValue::Hash(h) = v {
        h.borrow_mut().remove(&spork_to_str(key));
        v.clone()
    } else { SporkValue::Nil }
}

pub fn spork_to_a(v: &SporkValue) -> SporkValue {
    if let SporkValue::Hash(h) = v {
        let pairs: Vec<SporkValue> = h.borrow().iter().map(|(k, v)| {
            SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str(k.clone()), v.clone()])))
        }).collect();
        SporkValue::Array(Rc::new(RefCell::new(pairs)))
    } else { SporkValue::Nil }
}

pub fn spork_invert(v: &SporkValue) -> SporkValue {
    if let SporkValue::Hash(h) = v {
        let inverted: SporkHash = h.borrow().iter()
            .map(|(k, v)| (v.to_string(), SporkValue::Str(k.clone())))
            .collect();
        SporkValue::Hash(Rc::new(RefCell::new(inverted)))
    } else { SporkValue::Nil }
}

pub fn spork_map_values(v: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Hash(h) = v {
        let mapped: SporkHash = h.borrow().iter()
            .map(|(k, v)| (k.clone(), spork_call(f, vec![v.clone()])))
            .collect();
        SporkValue::Hash(Rc::new(RefCell::new(mapped)))
    } else { SporkValue::Nil }
}

// ── Matemáticas ───────────────────────────────────────────────────────────────

pub fn spork_abs(v: &SporkValue) -> SporkValue { SporkValue::Num(spork_to_num(v).abs()) }
pub fn spork_sqrt(v: &SporkValue) -> SporkValue { SporkValue::Num(spork_to_num(v).sqrt()) }
pub fn spork_ceil(v: &SporkValue) -> SporkValue { SporkValue::Num(spork_to_num(v).ceil()) }
pub fn spork_floor(v: &SporkValue) -> SporkValue { SporkValue::Num(spork_to_num(v).floor()) }
pub fn spork_round(v: &SporkValue, decimals: Option<&SporkValue>) -> SporkValue {
    let n = spork_to_num(v);
    match decimals {
        Some(d) => {
            let factor = 10f64.powf(spork_to_num(d));
            SporkValue::Num((n * factor).round() / factor)
        }
        None => SporkValue::Num(n.round()),
    }
}
pub fn spork_sin(v: &SporkValue) -> SporkValue { SporkValue::Num(spork_to_num(v).sin()) }
pub fn spork_cos(v: &SporkValue) -> SporkValue { SporkValue::Num(spork_to_num(v).cos()) }
pub fn spork_tan(v: &SporkValue) -> SporkValue { SporkValue::Num(spork_to_num(v).tan()) }
pub fn spork_asin(v: &SporkValue) -> SporkValue { SporkValue::Num(spork_to_num(v).asin()) }
pub fn spork_acos(v: &SporkValue) -> SporkValue { SporkValue::Num(spork_to_num(v).acos()) }
pub fn spork_atan(v: &SporkValue) -> SporkValue { SporkValue::Num(spork_to_num(v).atan()) }
pub fn spork_atan2(a: &SporkValue, b: &SporkValue) -> SporkValue {
    SporkValue::Num(spork_to_num(a).atan2(spork_to_num(b)))
}
pub fn spork_log(v: &SporkValue, base: Option<&SporkValue>) -> SporkValue {
    let n = spork_to_num(v).ln();
    match base {
        Some(b) => SporkValue::Num(n / spork_to_num(b).ln()),
        None    => SporkValue::Num(n),
    }
}
pub fn spork_log10(v: &SporkValue) -> SporkValue { SporkValue::Num(spork_to_num(v).log10()) }
pub fn spork_exp(v: &SporkValue) -> SporkValue { SporkValue::Num(spork_to_num(v).exp()) }
pub fn spork_pow_fn(a: &SporkValue, b: &SporkValue) -> SporkValue {
    SporkValue::Num(spork_to_num(a).powf(spork_to_num(b)))
}
pub fn spork_clamp(v: &SporkValue, min: &SporkValue, max: &SporkValue) -> SporkValue {
    let n = spork_to_num(v);
    SporkValue::Num(n.clamp(spork_to_num(min), spork_to_num(max)))
}
pub fn spork_gcd(a: &SporkValue, b: &SporkValue) -> SporkValue {
    let mut x = spork_to_num(a).abs() as u64;
    let mut y = spork_to_num(b).abs() as u64;
    while y != 0 { let t = y; y = x % y; x = t; }
    SporkValue::Num(x as f64)
}
pub fn spork_lcm(a: &SporkValue, b: &SporkValue) -> SporkValue {
    let x = spork_to_num(a).abs() as u64;
    let y = spork_to_num(b).abs() as u64;
    let (mut gx, mut gy) = (x, y);
    while gy != 0 { let t = gy; gy = gx % gy; gx = t; }
    SporkValue::Num(if gx == 0 { 0.0 } else { (x * y / gx) as f64 })
}
pub fn spork_is_prime(v: &SporkValue) -> SporkValue {
    let n = spork_to_num(v);
    if n.fract() != 0.0 || n < 2.0 { return SporkValue::Bool(false); }
    let n = n as u64;
    if n == 2 { return SporkValue::Bool(true); }
    if n % 2 == 0 { return SporkValue::Bool(false); }
    let mut i = 3u64;
    while i * i <= n {
        if n % i == 0 { return SporkValue::Bool(false); }
        i += 2;
    }
    SporkValue::Bool(true)
}
pub fn spork_truncate(v: &SporkValue) -> SporkValue { SporkValue::Num(spork_to_num(v).trunc()) }
pub fn spork_cbrt(v: &SporkValue) -> SporkValue { SporkValue::Num(spork_to_num(v).cbrt()) }
pub fn spork_sign(v: &SporkValue) -> SporkValue { SporkValue::Num(spork_to_num(v).signum()) }
pub fn spork_deg_to_rad(v: &SporkValue) -> SporkValue {
    SporkValue::Num(spork_to_num(v) * std::f64::consts::PI / 180.0)
}
pub fn spork_rad_to_deg(v: &SporkValue) -> SporkValue {
    SporkValue::Num(spork_to_num(v) * 180.0 / std::f64::consts::PI)
}
pub fn spork_divmod(a: &SporkValue, b: &SporkValue) -> SporkValue {
    let x = spork_to_num(a);
    let y = spork_to_num(b);
    SporkValue::Array(Rc::new(RefCell::new(vec![
        SporkValue::Num((x / y).trunc()),
        SporkValue::Num(x % y),
    ])))
}

pub fn spork_pi()  -> SporkValue { SporkValue::Num(std::f64::consts::PI) }
pub fn spork_e()   -> SporkValue { SporkValue::Num(std::f64::consts::E) }
pub fn spork_tau() -> SporkValue { SporkValue::Num(std::f64::consts::PI * 2.0) }
pub fn spork_inf() -> SporkValue { SporkValue::Num(f64::INFINITY) }
pub fn spork_nan() -> SporkValue { SporkValue::Num(f64::NAN) }
pub fn spork_even_q(v: &SporkValue) -> SporkValue {
    SporkValue::Bool(spork_to_num(v) as i64 % 2 == 0)
}
pub fn spork_odd_q(v: &SporkValue) -> SporkValue {
    SporkValue::Bool(spork_to_num(v) as i64 % 2 != 0)
}

// ── JSON ──────────────────────────────────────────────────────────────────────

pub fn spork_to_json(v: &SporkValue) -> SporkValue {
    SporkValue::Str(spork_to_json_str(v))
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

fn spork_to_json_pretty(v: &SporkValue) -> String {
    let s = spork_to_json_str(v);
    let mut out = String::new();
    let mut indent = 0usize;
    let mut in_str = false;
    let chars: Vec<char> = s.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        match c {
            '"' if !in_str => { in_str = true; out.push(c); }
            '"' if in_str  => { in_str = false; out.push(c); }
            '{' | '[' if !in_str => {
                out.push(c); indent += 1;
                if i + 1 < chars.len() && chars[i+1] != '}' && chars[i+1] != ']' {
                    out.push('\n'); out.push_str(&"  ".repeat(indent));
                }
            }
            '}' | ']' if !in_str => {
                if i > 0 && chars[i-1] != '{' && chars[i-1] != '[' {
                    indent = indent.saturating_sub(1);
                    out.push('\n'); out.push_str(&"  ".repeat(indent));
                } else {
                    indent = indent.saturating_sub(1);
                }
                out.push(c);
            }
            ',' if !in_str => {
                out.push(c); out.push('\n'); out.push_str(&"  ".repeat(indent));
            }
            ':' if !in_str => { out.push(c); out.push(' '); }
            _  => { out.push(c); }
        }
        i += 1;
    }
    out
}

// ── Filesystem — nativo + WASI (no wasm32-unknown-unknown) ───────────────────
//
// wasm32-unknown-unknown no tiene syscalls de filesystem. wasm32-wasi sí
// (via fd_read/fd_write/path_open de la WASI API). Mismo patrón que el
// feature gate de http/dates: implementación real bajo cfg, stubs Nil fuera.

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_f_read(path: &SporkValue) -> SporkValue {
    match std::fs::read_to_string(spork_to_str(path)) {
        Ok(s)  => SporkValue::Str(s),
        Err(e) => { eprintln!("[Spork] f_read error: {}", e); SporkValue::Nil }
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_f_read(_path: &SporkValue) -> SporkValue { SporkValue::Nil }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_f_write(path: &SporkValue, content: &SporkValue) -> SporkValue {
    match std::fs::write(spork_to_str(path), spork_to_str(content)) {
        Ok(_)  => SporkValue::Bool(true),
        Err(e) => { eprintln!("[Spork] f_write error: {}", e); SporkValue::Bool(false) }
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_f_write(_path: &SporkValue, _content: &SporkValue) -> SporkValue { SporkValue::Bool(false) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_f_exists_q(path: &SporkValue) -> SporkValue {
    SporkValue::Bool(std::path::Path::new(&spork_to_str(path)).exists())
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_f_exists_q(_path: &SporkValue) -> SporkValue { SporkValue::Bool(false) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_f_lines(path: &SporkValue) -> SporkValue {
    match std::fs::read_to_string(spork_to_str(path)) {
        Ok(s) => SporkValue::Array(Rc::new(RefCell::new(
            s.lines().map(|l| SporkValue::Str(l.to_string())).collect()
        ))),
        Err(e) => { eprintln!("[Spork] f_lines error: {}", e); SporkValue::Nil }
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_f_lines(_path: &SporkValue) -> SporkValue { SporkValue::Nil }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_mkdir(path: &SporkValue) -> SporkValue {
    match std::fs::create_dir_all(spork_to_str(path)) {
        Ok(_)  => SporkValue::Bool(true),
        Err(e) => { eprintln!("[Spork] mkdir error: {}", e); SporkValue::Bool(false) }
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_mkdir(_path: &SporkValue) -> SporkValue { SporkValue::Bool(false) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_pwd() -> SporkValue {
    match std::env::current_dir() {
        Ok(p)  => SporkValue::Str(p.to_string_lossy().to_string()),
        Err(_) => SporkValue::Nil,
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_pwd() -> SporkValue { SporkValue::Str(".".to_string()) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_ls(path: &SporkValue) -> SporkValue {
    let p = spork_to_str(path);
    match std::fs::read_dir(&p) {
        Ok(entries) => {
            let names: Vec<SporkValue> = entries
                .filter_map(|e| e.ok())
                .map(|e| SporkValue::Str(e.file_name().to_string_lossy().to_string()))
                .collect();
            SporkValue::Array(Rc::new(RefCell::new(names)))
        }
        Err(e) => { eprintln!("[Spork] ls error: {}", e); SporkValue::Nil }
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_ls(_path: &SporkValue) -> SporkValue {
    SporkValue::Array(Rc::new(RefCell::new(vec![])))
}

// ── Fechas/tiempo — nativo + WASI ─────────────────────────────────────────────
//
// SystemTime::now() requiere el syscall clock_time_get de WASI o el OS nativo.
// En wasm32-unknown-unknown no existe; en wasm32-wasi sí.

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_now() -> SporkValue {
    use std::time::{SystemTime, UNIX_EPOCH};
    let ms = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
    SporkValue::Num(ms as f64)
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_now() -> SporkValue { SporkValue::Num(0.0) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_timestamp() -> SporkValue {
    use std::time::{SystemTime, UNIX_EPOCH};
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
    SporkValue::Num(secs as f64)
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_timestamp() -> SporkValue { SporkValue::Num(0.0) }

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

// ── Random — nativo + WASI ────────────────────────────────────────────────────
//
// LCG con semilla de SystemTime. En wasm32-unknown-unknown usa semilla fija;
// AtomicU64 sí compila en wasm (es una instrucción atómica i64 de WASM).

fn lcg_rand() -> f64 {
    use std::sync::atomic::{AtomicU64, Ordering};
    static SEED: AtomicU64 = AtomicU64::new(0);
    let mut s = SEED.load(Ordering::Relaxed);
    if s == 0 {
        #[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
        {
            use std::time::{SystemTime, UNIX_EPOCH};
            s = SystemTime::now().duration_since(UNIX_EPOCH)
                .unwrap_or_default().subsec_nanos() as u64;
        }
        #[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
        { s = 0xdeadbeef_cafebabe_u64; } // semilla fija para wasm
    }
    s = s.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
    SEED.store(s, Ordering::Relaxed);
    (s >> 33) as f64 / (u32::MAX as f64)
}

pub fn spork_rand() -> SporkValue {
    SporkValue::Num(lcg_rand())
}

pub fn spork_rand_int(max: &SporkValue) -> SporkValue {
    let n = spork_to_num(max) as u64;
    if n == 0 { return SporkValue::Num(0.0); }
    SporkValue::Num((lcg_rand() * n as f64).floor())
}

// std::thread::sleep — disponible en nativo y WASI (sched_yield/clock_nanosleep)
// pero NO en wasm32-unknown-unknown.
#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_sleep(ms: &SporkValue) {
    std::thread::sleep(std::time::Duration::from_millis(spork_to_num(ms) as u64));
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_sleep(_ms: &SporkValue) {}

// ── Funciones de pipeline ─────────────────────────────────────────────────────

pub fn spork_tally(v: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = v {
        let mut m: SporkHash = SporkHash::new();
        for item in a.borrow().iter() {
            let k = spork_to_str(item);
            let count = m.get(&k).map(|v| spork_to_num(v) as i64).unwrap_or(0);
            m.insert(k, SporkValue::Num((count + 1) as f64));
        }
        SporkValue::Hash(Rc::new(RefCell::new(m)))
    } else { SporkValue::Nil }
}

pub fn spork_count_by(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let mut m: SporkHash = SporkHash::new();
        for item in a.borrow().iter() {
            let key = spork_call(f, vec![item.clone()]);
            let k = spork_to_str(&key);
            let count = m.get(&k).map(|v| spork_to_num(v) as i64).unwrap_or(0);
            m.insert(k, SporkValue::Num((count + 1) as f64));
        }
        SporkValue::Hash(Rc::new(RefCell::new(m)))
    } else { SporkValue::Nil }
}

pub fn spork_find_index(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        for (i, item) in a.borrow().iter().enumerate() {
            if spork_truthy(&spork_call(f, vec![item.clone()])) {
                return SporkValue::Num(i as f64);
            }
        }
    }
    SporkValue::Num(-1.0)
}

pub fn spork_index_of_q(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    spork_find_index(arr, f)
}

pub fn spork_average(v: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = v {
        let b = a.borrow();
        if b.is_empty() { return SporkValue::Nil; }
        let sum: f64 = b.iter().map(spork_to_num).sum();
        SporkValue::Num(sum / b.len() as f64)
    } else { SporkValue::Nil }
}

pub fn spork_average_by(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let b = a.borrow();
        if b.is_empty() { return SporkValue::Nil; }
        let sum: f64 = b.iter().map(|item| spork_to_num(&spork_call(f, vec![item.clone()]))).sum();
        SporkValue::Num(sum / b.len() as f64)
    } else { SporkValue::Nil }
}

pub fn spork_sliding(arr: &SporkValue, size: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let n = spork_to_num(size) as usize;
        let b = a.borrow();
        let windows: Vec<SporkValue> = b.windows(n)
            .map(|w| SporkValue::Array(Rc::new(RefCell::new(w.to_vec()))))
            .collect();
        SporkValue::Array(Rc::new(RefCell::new(windows)))
    } else { SporkValue::Nil }
}

pub fn spork_flat_map_deep(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    fn flatten_deep(v: SporkValue, result: &mut Vec<SporkValue>) {
        match v {
            SporkValue::Array(a) => {
                for item in a.borrow().clone() { flatten_deep(item, result); }
            }
            other => result.push(other),
        }
    }
    if let SporkValue::Array(a) = arr {
        let mut result = Vec::new();
        for item in a.borrow().iter() {
            let mapped = spork_call(f, vec![item.clone()]);
            flatten_deep(mapped, &mut result);
        }
        SporkValue::Array(Rc::new(RefCell::new(result)))
    } else { SporkValue::Nil }
}

pub fn spork_to_pairs(arr: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let pairs: Vec<SporkValue> = a.borrow().iter().enumerate()
            .map(|(i, v)| SporkValue::Array(Rc::new(RefCell::new(
                vec![SporkValue::Num(i as f64), v.clone()]
            ))))
            .collect();
        SporkValue::Array(Rc::new(RefCell::new(pairs)))
    } else { SporkValue::Nil }
}

pub fn spork_from_pairs(arr: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let mut m: SporkHash = SporkHash::new();
        for pair in a.borrow().iter() {
            if let SporkValue::Array(p) = pair {
                let pb = p.borrow();
                if pb.len() >= 2 {
                    m.insert(pb[0].to_string(), pb[1].clone());
                }
            }
        }
        SporkValue::Hash(Rc::new(RefCell::new(m)))
    } else { SporkValue::Nil }
}

pub fn spork_tap(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        for item in a.borrow().iter() {
            spork_call(f, vec![item.clone()]);
        }
    }
    arr.clone()
}

// ── Network — nativo únicamente (no wasm de ningún tipo) ─────────────────────
//
// ureq usa std::net (sockets TCP) y std::thread. Ni wasm32-unknown-unknown
// ni wasm32-wasi tienen acceso a red TCP en el modelo estándar.

// spork_download usa std::process::Command (curl/wget) — no disponible en
// ningún target wasm.
#[cfg(not(target_family = "wasm"))]
pub fn spork_download(url: &SporkValue, path: &SporkValue) -> SporkValue {
    let url_s = spork_to_str(url);
    let path_s = spork_to_str(path);
    let status = std::process::Command::new("curl")
        .args(["-L", "-o", &path_s, &url_s])
        .status()
        .or_else(|_| std::process::Command::new("wget")
            .args(["-O", &path_s, &url_s])
            .status());
    match status {
        Ok(s) if s.success() => SporkValue::Bool(true),
        _ => {
            eprintln!("spork_download: failed to download {} -> {}", url_s, path_s);
            SporkValue::Bool(false)
        }
    }
}
#[cfg(target_family = "wasm")]
pub fn spork_download(_url: &SporkValue, _path: &SporkValue) -> SporkValue { SporkValue::Bool(false) }

pub fn spork_parse_json(v: &SporkValue) -> SporkValue {
    let s = match v {
        SporkValue::Str(s) => s.clone(),
        _ => return SporkValue::Nil,
    };
    spork_parse_json_str(&s)
}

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

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_write_json(path: &SporkValue, data: &SporkValue) -> SporkValue {
    let json = spork_to_json_str(data);
    match std::fs::write(spork_to_str(path), json) {
        Ok(_)  => SporkValue::Bool(true),
        Err(e) => { eprintln!("[Spork] write_json error: {}", e); SporkValue::Bool(false) }
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_write_json(_path: &SporkValue, _data: &SporkValue) -> SporkValue { SporkValue::Bool(false) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_read_json(path: &SporkValue) -> SporkValue {
    match std::fs::read_to_string(spork_to_str(path)) {
        Ok(s)  => spork_parse_json_str(&s),
        Err(e) => { eprintln!("[Spork] read_json error: {}", e); SporkValue::Nil }
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_read_json(_path: &SporkValue) -> SporkValue { SporkValue::Nil }

pub fn spork_to_csv(v: &SporkValue) -> SporkValue {
    let rows = match v {
        SporkValue::Array(a) => a.borrow().clone(),
        _ => return SporkValue::Nil,
    };
    if rows.is_empty() { return SporkValue::Str(String::new()); }
    let headers: Vec<String> = match &rows[0] {
        SporkValue::Hash(h) => h.borrow().keys().cloned().collect(),
        _ => return SporkValue::Nil,
    };
    let mut lines = vec![headers.join(",")];
    for row in &rows {
        if let SporkValue::Hash(h) = row {
            let hb = h.borrow();
            let cells: Vec<String> = headers.iter()
                .map(|k| hb.get(k).map(spork_to_str).unwrap_or_default())
                .collect();
            lines.push(cells.join(","));
        }
    }
    SporkValue::Str(lines.join("\n"))
}

pub fn spork_from_csv(v: &SporkValue) -> SporkValue {
    let s = spork_to_str(v);
    let mut lines = s.lines();
    let headers: Vec<String> = match lines.next() {
        Some(h) => h.split(',').map(|c| c.trim().to_string()).collect(),
        None => return SporkValue::Array(Rc::new(RefCell::new(vec![]))),
    };
    let mut out = Vec::new();
    for line in lines {
        if line.trim().is_empty() { continue; }
        let cells: Vec<&str> = line.split(',').collect();
        let mut map: SporkHash = SporkHash::new();
        for (i, key) in headers.iter().enumerate() {
            let raw = cells.get(i).map(|c| c.trim()).unwrap_or("");
            let val = match raw.parse::<f64>() {
                Ok(n) => SporkValue::Num(n),
                Err(_) => SporkValue::Str(raw.to_string()),
            };
            map.insert(key.clone(), val);
        }
        out.push(SporkValue::Hash(Rc::new(RefCell::new(map))));
    }
    SporkValue::Array(Rc::new(RefCell::new(out)))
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

// ── XML ───────────────────────────────────────────────────────────────────────

fn xml_find_open(s: &str, tag: &str, from: usize) -> Option<(usize, usize)> {
    let bytes = s.as_bytes();
    let needle = format!("<{}", tag);
    let mut search_from = from;
    loop {
        let rel = s.get(search_from..)?.find(&needle)?;
        let open_start = search_from + rel;
        let after = open_start + needle.len();
        match bytes.get(after) {
            Some(b' ') | Some(b'\t') | Some(b'\n') | Some(b'\r') | Some(b'>') => {
                let mut i = after;
                let mut in_quote: Option<u8> = None;
                while i < bytes.len() {
                    let c = bytes[i];
                    match in_quote {
                        Some(q) => { if c == q { in_quote = None; } }
                        None => {
                            if c == b'"' || c == b'\'' { in_quote = Some(c); }
                            else if c == b'>' { break; }
                        }
                    }
                    i += 1;
                }
                if i >= bytes.len() { return None; }
                return Some((open_start, i + 1));
            }
            _ => { search_from = after; continue; }
        }
    }
}

fn xml_find_close(s: &str, tag: &str, from: usize) -> Option<usize> {
    let needle = format!("</{}>", tag);
    s.get(from..)?.find(&needle).map(|rel| from + rel)
}

pub fn spork_xml_tag(text: &SporkValue, tag: &SporkValue) -> SporkValue {
    let s   = spork_to_str(text);
    let t   = spork_to_str(tag);
    if let Some((_, content_start)) = xml_find_open(&s, &t, 0) {
        if let Some(close_start) = xml_find_close(&s, &t, content_start) {
            let content = &s[content_start..close_start];
            return SporkValue::Str(content.trim().to_string());
        }
    }
    SporkValue::Str("N/A".to_string())
}

pub fn spork_xml_section(text: &SporkValue, tag: &SporkValue) -> SporkValue {
    let s = spork_to_str(text);
    let t = spork_to_str(tag);
    if let Some((open_start, content_start)) = xml_find_open(&s, &t, 0) {
        if let Some(close_start) = xml_find_close(&s, &t, content_start) {
            let close_end = close_start + 3 + t.len();
            if close_end <= s.len() {
                return SporkValue::Str(s[open_start..close_end].to_string());
            }
        }
    }
    SporkValue::Str(String::new())
}

// ── Matrices ──────────────────────────────────────────────────────────────────

fn mat_row(v: &SporkValue, i: usize) -> Rc<RefCell<Vec<SporkValue>>> {
    if let SporkValue::Array(rows) = v {
        if let Some(SporkValue::Array(row)) = rows.borrow().get(i) {
            return row.clone();
        }
    }
    Rc::new(RefCell::new(vec![]))
}

fn mat_n_rows(v: &SporkValue) -> usize {
    if let SporkValue::Array(rows) = v { rows.borrow().len() } else { 0 }
}

fn mat_n_cols(v: &SporkValue) -> usize {
    mat_row(v, 0).borrow().len()
}

pub fn spork_mat_new(r: &SporkValue, c: &SporkValue, fill: Option<&SporkValue>) -> SporkValue {
    let rows = spork_to_num(r) as usize;
    let cols = spork_to_num(c) as usize;
    let fill_val = fill.cloned().unwrap_or(SporkValue::Num(0.0));
    SporkValue::Array(Rc::new(RefCell::new(
        (0..rows).map(|_| {
            SporkValue::Array(Rc::new(RefCell::new(
                (0..cols).map(|_| fill_val.clone()).collect()
            )))
        }).collect()
    )))
}

pub fn spork_mat_get(m: &SporkValue, i: &SporkValue, j: &SporkValue) -> SporkValue {
    let row = mat_row(m, spork_to_num(i) as usize);
    let result = row.borrow().get(spork_to_num(j) as usize).cloned().unwrap_or(SporkValue::Nil);
    result
}

pub fn spork_mat_set(m: &SporkValue, i: &SporkValue, j: &SporkValue, v: &SporkValue) -> SporkValue {
    let row = mat_row(m, spork_to_num(i) as usize);
    let jx  = spork_to_num(j) as usize;
    if jx < row.borrow().len() {
        row.borrow_mut()[jx] = v.clone();
    }
    m.clone()
}

pub fn spork_mat_add(a: &SporkValue, b: &SporkValue) -> SporkValue {
    let rows = mat_n_rows(a);
    SporkValue::Array(Rc::new(RefCell::new(
        (0..rows).map(|i| {
            let ra = mat_row(a, i); let rb = mat_row(b, i);
            let cols = ra.borrow().len();
            let summed: Vec<SporkValue> = (0..cols).map(|j| SporkValue::Num(
                spork_to_num(&ra.borrow()[j]) + spork_to_num(&rb.borrow()[j])
            )).collect();
            SporkValue::Array(Rc::new(RefCell::new(summed)))
        }).collect()
    )))
}

pub fn spork_mat_sub(a: &SporkValue, b: &SporkValue) -> SporkValue {
    let rows = mat_n_rows(a);
    SporkValue::Array(Rc::new(RefCell::new(
        (0..rows).map(|i| {
            let ra = mat_row(a, i); let rb = mat_row(b, i);
            let cols = ra.borrow().len();
            let diffed: Vec<SporkValue> = (0..cols).map(|j| SporkValue::Num(
                spork_to_num(&ra.borrow()[j]) - spork_to_num(&rb.borrow()[j])
            )).collect();
            SporkValue::Array(Rc::new(RefCell::new(diffed)))
        }).collect()
    )))
}

pub fn spork_mat_mul(a: &SporkValue, b: &SporkValue) -> SporkValue {
    let r_rows = mat_n_rows(a);
    let b_cols = mat_n_cols(b);
    let k_dim  = mat_n_cols(a);
    SporkValue::Array(Rc::new(RefCell::new(
        (0..r_rows).map(|i| {
            let ra = mat_row(a, i);
            let prod_row: Vec<SporkValue> = (0..b_cols).map(|j| {
                let mut sum = 0.0;
                for k in 0..k_dim {
                    let rb = mat_row(b, k);
                    sum += spork_to_num(&ra.borrow()[k]) * spork_to_num(&rb.borrow()[j]);
                }
                SporkValue::Num(sum)
            }).collect();
            SporkValue::Array(Rc::new(RefCell::new(prod_row)))
        }).collect()
    )))
}

pub fn spork_mat_scale(m: &SporkValue, k: &SporkValue) -> SporkValue {
    let factor = spork_to_num(k);
    let rows = mat_n_rows(m);
    SporkValue::Array(Rc::new(RefCell::new(
        (0..rows).map(|i| {
            let row = mat_row(m, i);
            let scaled: Vec<SporkValue> = row.borrow().iter().map(|v| SporkValue::Num(spork_to_num(v) * factor)).collect();
            SporkValue::Array(Rc::new(RefCell::new(scaled)))
        }).collect()
    )))
}

pub fn spork_mat_t(m: &SporkValue) -> SporkValue {
    let rows = mat_n_rows(m);
    let cols = mat_n_cols(m);
    SporkValue::Array(Rc::new(RefCell::new(
        (0..cols).map(|j| {
            let col: Vec<SporkValue> = (0..rows).map(|i| {
                mat_row(m, i).borrow()[j].clone()
            }).collect();
            SporkValue::Array(Rc::new(RefCell::new(col)))
        }).collect()
    )))
}

pub fn spork_mat_rows(m: &SporkValue) -> SporkValue { SporkValue::Num(mat_n_rows(m) as f64) }
pub fn spork_mat_cols(m: &SporkValue) -> SporkValue { SporkValue::Num(mat_n_cols(m) as f64) }

pub fn spork_mat_eye(n: &SporkValue) -> SporkValue {
    let size = spork_to_num(n) as usize;
    SporkValue::Array(Rc::new(RefCell::new(
        (0..size).map(|i| {
            SporkValue::Array(Rc::new(RefCell::new(
                (0..size).map(|j| SporkValue::Num(if i == j { 1.0 } else { 0.0 })).collect()
            )))
        }).collect()
    )))
}

pub fn spork_mat_trace(m: &SporkValue) -> SporkValue {
    let n = mat_n_rows(m).min(mat_n_cols(m));
    let mut sum = 0.0;
    for i in 0..n {
        sum += spork_to_num(&mat_row(m, i).borrow()[i]);
    }
    SporkValue::Num(sum)
}

pub fn spork_mat_print(m: &SporkValue) {
    let rows = mat_n_rows(m);
    for i in 0..rows {
        let row = mat_row(m, i);
        let line: Vec<String> = row.borrow().iter().map(spork_to_str).collect();
        println!("{}", line.join("\t"));
    }
}

pub fn spork_mat_eq(a: &SporkValue, b: &SporkValue) -> SporkValue {
    SporkValue::Bool(spork_eq(a, b))
}

// ── Números complejos ──────────────────────────────────────────────────────────

fn complex_part(c: &SporkValue, key: &str) -> f64 {
    if let SporkValue::Hash(h) = c {
        if let Some(v) = h.borrow().get(key) {
            return spork_to_num(v);
        }
    }
    if key == "re" { spork_to_num(c) } else { 0.0 }
}

fn make_complex(re: f64, im: f64) -> SporkValue {
    let mut map = SporkHash::new();
    map.insert("re".to_string(), SporkValue::Num(re));
    map.insert("im".to_string(), SporkValue::Num(im));
    SporkValue::Hash(Rc::new(RefCell::new(map)))
}

pub fn spork_complex(re: &SporkValue, im: &SporkValue) -> SporkValue {
    make_complex(spork_to_num(re), spork_to_num(im))
}

pub fn spork_cpow(base: &SporkValue, exp: &SporkValue) -> SporkValue {
    let b_re = complex_part(base, "re");
    let b_im = complex_part(base, "im");
    let e    = spork_to_num(exp);
    let r = b_re.hypot(b_im).powf(e);
    let t = b_im.atan2(b_re) * e;
    let re = (r * t.cos() * 1e14).round() / 1e14;
    let im = (r * t.sin() * 1e14).round() / 1e14;
    make_complex(re, im)
}

pub fn spork_conj(c: &SporkValue) -> SporkValue {
    make_complex(complex_part(c, "re"), -complex_part(c, "im"))
}

pub fn spork_phase(c: &SporkValue) -> SporkValue {
    SporkValue::Num(complex_part(c, "im").atan2(complex_part(c, "re")))
}

pub fn spork_magnitude(c: &SporkValue) -> SporkValue {
    SporkValue::Num(complex_part(c, "re").hypot(complex_part(c, "im")))
}

pub fn spork_fmt_c(c: &SporkValue) -> SporkValue {
    if let SporkValue::Hash(_) = c {
        let re = (complex_part(c, "re") * 1e10).round() / 1e10;
        let im = (complex_part(c, "im") * 1e10).round() / 1e10;
        let s = format!("{} + {}i", re, im).replace("+ -", "- ");
        SporkValue::Str(s)
    } else {
        SporkValue::Str(spork_to_str(c))
    }
}

// ── Bitwise ───────────────────────────────────────────────────────────────────

pub fn spork_bit_not(a: &SporkValue) -> SporkValue {
    SporkValue::Num((!(spork_to_num(a) as i64)) as f64)
}

pub fn spork_is_nan_q(v: &SporkValue) -> SporkValue { SporkValue::Bool(spork_to_num(v).is_nan()) }
pub fn spork_is_inf_q(v: &SporkValue) -> SporkValue { SporkValue::Bool(spork_to_num(v).is_infinite()) }
pub fn spork_is_finite_q(v: &SporkValue) -> SporkValue { SporkValue::Bool(spork_to_num(v).is_finite()) }
pub fn spork_is_nil(v: &SporkValue) -> SporkValue { SporkValue::Bool(matches!(v, SporkValue::Nil)) }

// ── Array utils ───────────────────────────────────────────────────────────────

pub fn spork_size(v: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = v {
        SporkValue::Num(a.borrow().iter().filter(|x| !matches!(x, SporkValue::Nil)).count() as f64)
    } else {
        SporkValue::Num(0.0)
    }
}

pub fn spork_arr_index_of(arr_v: &SporkValue, target: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr_v {
        match a.borrow().iter().position(|x| spork_eq(x, target)) {
            Some(i) => SporkValue::Num(i as f64),
            None    => SporkValue::Num(-1.0),
        }
    } else {
        SporkValue::Num(-1.0)
    }
}

pub fn spork_sorted(args: &[SporkValue]) -> SporkValue {
    let mut v: Vec<SporkValue> = args.to_vec();
    v.sort_by(|a, b| {
        let (na, nb) = (spork_to_num(a), spork_to_num(b));
        if !na.is_nan() && !nb.is_nan() {
            na.partial_cmp(&nb).unwrap_or(std::cmp::Ordering::Equal)
        } else {
            spork_to_str(a).cmp(&spork_to_str(b))
        }
    });
    SporkValue::Array(Rc::new(RefCell::new(v)))
}

pub fn spork_list(v: Option<&SporkValue>) -> SporkValue {
    match v {
        Some(SporkValue::Array(a)) => SporkValue::Array(Rc::new(RefCell::new(a.borrow().clone()))),
        Some(other) => SporkValue::Array(Rc::new(RefCell::new(vec![other.clone()]))),
        None => SporkValue::Array(Rc::new(RefCell::new(vec![]))),
    }
}

// ── Hash utils ────────────────────────────────────────────────────────────────

pub fn spork_pick(h: &SporkValue, keys: &[SporkValue]) -> SporkValue {
    let mut map = SporkHash::new();
    if let SporkValue::Hash(src) = h {
        let src = src.borrow();
        for k in keys {
            let ks = spork_to_str(k);
            if let Some(v) = src.get(&ks) { map.insert(ks, v.clone()); }
        }
    }
    SporkValue::Hash(Rc::new(RefCell::new(map)))
}

pub fn spork_omit(h: &SporkValue, keys: &[SporkValue]) -> SporkValue {
    let exclude: Vec<String> = keys.iter().map(spork_to_str).collect();
    let mut map = SporkHash::new();
    if let SporkValue::Hash(src) = h {
        for (k, v) in src.borrow().iter() {
            if !exclude.contains(k) { map.insert(k.clone(), v.clone()); }
        }
    }
    SporkValue::Hash(Rc::new(RefCell::new(map)))
}

pub fn spork_assoc(h: &SporkValue, key: &SporkValue, val: &SporkValue) -> SporkValue {
    let mut map = SporkHash::new();
    if let SporkValue::Hash(src) = h {
        for (k, v) in src.borrow().iter() { map.insert(k.clone(), v.clone()); }
    }
    map.insert(spork_to_str(key), val.clone());
    SporkValue::Hash(Rc::new(RefCell::new(map)))
}

pub fn spork_dissoc(h: &SporkValue, key: &SporkValue) -> SporkValue {
    let target = spork_to_str(key);
    let mut map = SporkHash::new();
    if let SporkValue::Hash(src) = h {
        for (k, v) in src.borrow().iter() {
            if k != &target { map.insert(k.clone(), v.clone()); }
        }
    }
    SporkValue::Hash(Rc::new(RefCell::new(map)))
}

pub fn spork_merge_b(a: &SporkValue, b: &SporkValue) -> SporkValue {
    let mut map = SporkHash::new();
    if let SporkValue::Hash(ha) = a { for (k, v) in ha.borrow().iter() { map.insert(k.clone(), v.clone()); } }
    if let SporkValue::Hash(hb) = b { for (k, v) in hb.borrow().iter() { map.insert(k.clone(), v.clone()); } }
    SporkValue::Hash(Rc::new(RefCell::new(map)))
}

pub fn spork_deep_merge(a: &SporkValue, b: &SporkValue) -> SporkValue { spork_merge_b(a, b) }

pub fn spork_transform_keys(h: &SporkValue, f: &SporkValue) -> SporkValue {
    let mut map = SporkHash::new();
    if let SporkValue::Hash(src) = h {
        for (k, v) in src.borrow().iter() {
            let new_key = spork_call(f, vec![SporkValue::Str(k.clone())]);
            map.insert(spork_to_str(&new_key), v.clone());
        }
    }
    SporkValue::Hash(Rc::new(RefCell::new(map)))
}

pub fn spork_rename_key(h: &SporkValue, old_key: &SporkValue, new_key: &SporkValue) -> SporkValue {
    let (old_s, new_s) = (spork_to_str(old_key), spork_to_str(new_key));
    let mut map = SporkHash::new();
    if let SporkValue::Hash(src) = h {
        for (k, v) in src.borrow().iter() {
            let out_key = if k == &old_s { new_s.clone() } else { k.clone() };
            map.insert(out_key, v.clone());
        }
    }
    SporkValue::Hash(Rc::new(RefCell::new(map)))
}

pub fn spork_deep_get(v: &SporkValue, path: &SporkValue) -> SporkValue {
    let mut cur = v.clone();
    for key in spork_to_str(path).split('.') {
        cur = match &cur {
            SporkValue::Hash(h) => h.borrow().get(key).cloned().unwrap_or(SporkValue::Nil),
            _ => return SporkValue::Nil,
        };
    }
    cur
}

pub fn spork_deep_set(v: &SporkValue, path: &SporkValue, val: &SporkValue) -> SporkValue {
    let path_str = spork_to_str(path);
    let keys: Vec<&str> = path_str.split('.').collect();
    fn set_rec(v: &SporkValue, keys: &[&str], val: &SporkValue) -> SporkValue {
        if keys.is_empty() { return val.clone(); }
        let mut map = SporkHash::new();
        if let SporkValue::Hash(h) = v {
            for (k, vv) in h.borrow().iter() { map.insert(k.clone(), vv.clone()); }
        }
        let child = map.get(keys[0]).cloned().unwrap_or(SporkValue::Nil);
        map.insert(keys[0].to_string(), set_rec(&child, &keys[1..], val));
        SporkValue::Hash(Rc::new(RefCell::new(map)))
    }
    set_rec(v, &keys, val)
}

pub fn spork_from_json_ht(s: &SporkValue) -> SporkValue { spork_parse_json(s) }

// ── Strings adicionales ───────────────────────────────────────────────────────

pub fn spork_center(s: &SporkValue, width: &SporkValue) -> SporkValue {
    let text = spork_to_str(s);
    let w = spork_to_num(width) as usize;
    if text.len() >= w { return SporkValue::Str(text); }
    let total_pad = w - text.len();
    let left = total_pad / 2;
    let right = total_pad - left;
    SporkValue::Str(format!("{}{}{}", " ".repeat(left), text, " ".repeat(right)))
}

pub fn spork_count_substr(s: &SporkValue, sub: &SporkValue) -> SporkValue {
    let text = spork_to_str(s);
    let needle = spork_to_str(sub);
    if needle.is_empty() { return SporkValue::Num(0.0); }
    SporkValue::Num(text.matches(needle.as_str()).count() as f64)
}

pub fn spork_word_wrap(s: &SporkValue, width: &SporkValue) -> SporkValue {
    let text = spork_to_str(s);
    let w = (spork_to_num(width) as usize).max(1);
    let mut lines = Vec::new();
    let mut current = String::new();
    for word in text.split_whitespace() {
        if current.is_empty() {
            current.push_str(word);
        } else if current.len() + 1 + word.len() <= w {
            current.push(' ');
            current.push_str(word);
        } else {
            lines.push(current.clone());
            current = word.to_string();
        }
    }
    if !current.is_empty() { lines.push(current); }
    SporkValue::Str(lines.join("\n"))
}

pub fn spork_format(fmt: &SporkValue, args: &[SporkValue]) -> SporkValue {
    let mut s = spork_to_str(fmt);
    for (i, v) in args.iter().enumerate() {
        s = s.replace(&format!("{{{}}}", i), &spork_to_str(v));
    }
    SporkValue::Str(s)
}

pub fn spork_sprintf(fmt: &SporkValue, args: &[SporkValue]) -> SporkValue {
    spork_format(fmt, args)
}

// ── Debug ─────────────────────────────────────────────────────────────────────

pub fn spork_debug(v: &SporkValue) { eprintln!("{}", spork_to_str(v)); }
pub fn spork_verbose(v: &SporkValue) { eprintln!("[verbose] {}", spork_to_str(v)); }
pub fn spork_cls() { print!("\x1Bc"); }

// ── Closures de orden superior ────────────────────────────────────────────────

pub fn spork_invoke(f: &SporkValue, args: Vec<SporkValue>) -> SporkValue {
    spork_call(f, args)
}

pub fn spork_partial(f: SporkValue, bound_args: Vec<SporkValue>) -> SporkValue {
    SporkValue::Func(Rc::new(RefCell::new(move |rest: Vec<SporkValue>| {
        let mut all = bound_args.clone();
        all.extend(rest);
        spork_call(&f, all)
    })))
}

pub fn spork_compose_fns(fns: Vec<SporkValue>) -> SporkValue {
    SporkValue::Func(Rc::new(RefCell::new(move |args: Vec<SporkValue>| {
        let mut iter = fns.iter().rev();
        let first = match iter.next() {
            Some(f) => spork_call(f, args),
            None => return SporkValue::Nil,
        };
        iter.fold(first, |acc, f| spork_call(f, vec![acc]))
    })))
}

pub fn spork_pipe_fns(fns: Vec<SporkValue>) -> SporkValue {
    SporkValue::Func(Rc::new(RefCell::new(move |args: Vec<SporkValue>| {
        let mut iter = fns.iter();
        let first = match iter.next() {
            Some(f) => spork_call(f, args),
            None => return SporkValue::Nil,
        };
        iter.fold(first, |acc, f| spork_call(f, vec![acc]))
    })))
}

pub fn spork_each_with_index(arr_v: &SporkValue, f: &SporkValue) {
    if let SporkValue::Array(a) = arr_v {
        for (i, v) in a.borrow().iter().enumerate() {
            spork_call(f, vec![v.clone(), SporkValue::Num(i as f64)]);
        }
    }
}

pub fn spork_each_slice(arr_v: &SporkValue, n: &SporkValue, f: &SporkValue) {
    let size = (spork_to_num(n) as usize).max(1);
    if let SporkValue::Array(a) = arr_v {
        let items = a.borrow();
        let mut i = 0;
        while i < items.len() {
            let end = (i + size).min(items.len());
            let slice: Vec<SporkValue> = items[i..end].to_vec();
            spork_call(f, vec![SporkValue::Array(Rc::new(RefCell::new(slice)))]);
            i += size;
        }
    }
}

pub fn spork_group_by_key(arr_v: &SporkValue, key: &SporkValue) -> SporkValue {
    let key_s = spork_to_str(key);
    let mut map = SporkHash::new();
    if let SporkValue::Array(a) = arr_v {
        for item in a.borrow().iter() {
            let group_key = if let SporkValue::Hash(h) = item {
                h.borrow().get(&key_s).map(spork_to_str).unwrap_or_default()
            } else {
                String::new()
            };
            let bucket = map.entry(group_key).or_insert_with(|| SporkValue::Array(Rc::new(RefCell::new(vec![]))));
            if let SporkValue::Array(b) = bucket { b.borrow_mut().push(item.clone()); }
        }
    }
    SporkValue::Hash(Rc::new(RefCell::new(map)))
}

pub fn spork_reduce_compat(arr_v: &SporkValue, f: &SporkValue, init: Option<&SporkValue>) -> SporkValue {
    if let SporkValue::Array(a) = arr_v {
        let items = a.borrow();
        let mut iter = items.iter();
        let mut acc = match init {
            Some(v) => v.clone(),
            None => match iter.next() {
                Some(first) => first.clone(),
                None => return SporkValue::Nil,
            },
        };
        for v in iter {
            acc = spork_call(f, vec![acc, v.clone()]);
        }
        acc
    } else {
        SporkValue::Nil
    }
}

// ── Filesystem adicional — nativo + WASI ─────────────────────────────────────

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_f_copy(from: &SporkValue, to: &SporkValue) -> SporkValue {
    match std::fs::copy(spork_to_str(from), spork_to_str(to)) {
        Ok(_)  => SporkValue::Bool(true),
        Err(e) => { eprintln!("[Spork] f_copy error: {}", e); SporkValue::Bool(false) }
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_f_copy(_from: &SporkValue, _to: &SporkValue) -> SporkValue { SporkValue::Bool(false) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_f_move(from: &SporkValue, to: &SporkValue) -> SporkValue {
    match std::fs::rename(spork_to_str(from), spork_to_str(to)) {
        Ok(_)  => SporkValue::Bool(true),
        Err(e) => { eprintln!("[Spork] f_move error: {}", e); SporkValue::Bool(false) }
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_f_move(_from: &SporkValue, _to: &SporkValue) -> SporkValue { SporkValue::Bool(false) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_f_rename(path: &SporkValue, new_name: &SporkValue) -> SporkValue {
    let p = std::path::PathBuf::from(spork_to_str(path));
    let dest = p.with_file_name(spork_to_str(new_name));
    match std::fs::rename(&p, &dest) {
        Ok(_)  => SporkValue::Bool(true),
        Err(e) => { eprintln!("[Spork] f_rename error: {}", e); SporkValue::Bool(false) }
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_f_rename(_path: &SporkValue, _new_name: &SporkValue) -> SporkValue { SporkValue::Bool(false) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_f_delete(path: &SporkValue) -> SporkValue {
    match std::fs::remove_file(spork_to_str(path)) {
        Ok(_)  => SporkValue::Bool(true),
        Err(e) => { eprintln!("[Spork] f_delete error: {}", e); SporkValue::Bool(false) }
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_f_delete(_path: &SporkValue) -> SporkValue { SporkValue::Bool(false) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_f_append(path: &SporkValue, content: &SporkValue) -> SporkValue {
    use std::io::Write;
    let p = spork_to_str(path);
    let existing = std::fs::read_to_string(&p).unwrap_or_default();
    match std::fs::OpenOptions::new().write(true).create(true).truncate(true).open(&p) {
        Ok(mut file) => match file.write_all((existing + &spork_to_str(content)).as_bytes()) {
            Ok(_)  => SporkValue::Bool(true),
            Err(e) => { eprintln!("[Spork] f_append error: {}", e); SporkValue::Bool(false) }
        },
        Err(e) => { eprintln!("[Spork] f_append error: {}", e); SporkValue::Bool(false) }
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_f_append(_path: &SporkValue, _content: &SporkValue) -> SporkValue { SporkValue::Bool(false) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_deltree(path: &SporkValue) -> SporkValue {
    match std::fs::remove_dir_all(spork_to_str(path)) {
        Ok(_)  => SporkValue::Bool(true),
        Err(e) => { eprintln!("[Spork] deltree error: {}", e); SporkValue::Bool(false) }
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_deltree(_path: &SporkValue) -> SporkValue { SporkValue::Bool(false) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_dir_exists_q(path: &SporkValue) -> SporkValue {
    SporkValue::Bool(std::path::Path::new(&spork_to_str(path)).is_dir())
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_dir_exists_q(_path: &SporkValue) -> SporkValue { SporkValue::Bool(false) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_dir_move_q(from: &SporkValue, to: &SporkValue) -> SporkValue {
    match std::fs::rename(spork_to_str(from), spork_to_str(to)) {
        Ok(_)  => SporkValue::Bool(true),
        Err(_) => SporkValue::Bool(false),
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_dir_move_q(_from: &SporkValue, _to: &SporkValue) -> SporkValue { SporkValue::Bool(false) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_file_exists_q(path: &SporkValue) -> SporkValue {
    SporkValue::Bool(std::path::Path::new(&spork_to_str(path)).is_file())
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_file_exists_q(_path: &SporkValue) -> SporkValue { SporkValue::Bool(false) }

// Alias — mismo nombre que file_exists en emitter
pub fn spork_file_exists(path: &SporkValue) -> SporkValue { spork_file_exists_q(path) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_dir_list(path: &SporkValue) -> SporkValue {
    match std::fs::read_dir(spork_to_str(path)) {
        Ok(entries) => {
            let names: Vec<SporkValue> = entries
                .filter_map(|e| e.ok())
                .filter(|e| e.path().is_dir())
                .filter_map(|e| e.file_name().into_string().ok())
                .map(SporkValue::Str)
                .collect();
            SporkValue::Array(Rc::new(RefCell::new(names)))
        }
        Err(e) => { eprintln!("[Spork] dir_list error: {}", e); SporkValue::Nil }
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_dir_list(_path: &SporkValue) -> SporkValue {
    SporkValue::Array(Rc::new(RefCell::new(vec![])))
}

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_dir_list_files(path: &SporkValue) -> SporkValue {
    match std::fs::read_dir(spork_to_str(path)) {
        Ok(entries) => {
            let names: Vec<SporkValue> = entries
                .filter_map(|e| e.ok())
                .filter(|e| e.path().is_file())
                .filter_map(|e| e.file_name().into_string().ok())
                .map(SporkValue::Str)
                .collect();
            SporkValue::Array(Rc::new(RefCell::new(names)))
        }
        Err(e) => { eprintln!("[Spork] dir_list_files error: {}", e); SporkValue::Nil }
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_dir_list_files(_path: &SporkValue) -> SporkValue {
    SporkValue::Array(Rc::new(RefCell::new(vec![])))
}

// ── Path utils — nativo + WASI ────────────────────────────────────────────────

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_path_join(a: &SporkValue, b: &SporkValue) -> SporkValue {
    let joined = std::path::Path::new(&spork_to_str(a)).join(spork_to_str(b));
    SporkValue::Str(joined.to_string_lossy().to_string())
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_path_join(a: &SporkValue, b: &SporkValue) -> SporkValue {
    SporkValue::Str(format!("{}/{}", spork_to_str(a), spork_to_str(b)))
}

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_path_dir(p: &SporkValue) -> SporkValue {
    let p_str = spork_to_str(p);
    let path = std::path::Path::new(&p_str);
    SporkValue::Str(path.parent().map(|x| x.to_string_lossy().to_string()).unwrap_or_default())
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_path_dir(_p: &SporkValue) -> SporkValue { SporkValue::Str(".".to_string()) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_path_base(p: &SporkValue) -> SporkValue {
    let p_str = spork_to_str(p);
    let path = std::path::Path::new(&p_str);
    SporkValue::Str(path.file_name().map(|x| x.to_string_lossy().to_string()).unwrap_or_default())
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_path_base(_p: &SporkValue) -> SporkValue { SporkValue::Str(String::new()) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_path_ext(p: &SporkValue) -> SporkValue {
    let p_str = spork_to_str(p);
    let path = std::path::Path::new(&p_str);
    SporkValue::Str(path.extension().map(|x| format!(".{}", x.to_string_lossy())).unwrap_or_default())
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_path_ext(_p: &SporkValue) -> SporkValue { SporkValue::Str(String::new()) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_path_stem(p: &SporkValue) -> SporkValue {
    let p_str = spork_to_str(p);
    let path = std::path::Path::new(&p_str);
    SporkValue::Str(path.file_stem().map(|x| x.to_string_lossy().to_string()).unwrap_or_default())
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_path_stem(_p: &SporkValue) -> SporkValue { SporkValue::Str(String::new()) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_path_abs(p: &SporkValue) -> SporkValue {
    match std::fs::canonicalize(spork_to_str(p)) {
        Ok(abs) => SporkValue::Str(abs.to_string_lossy().to_string()),
        Err(_)  => {
            let cwd = std::env::current_dir().unwrap_or_default();
            SporkValue::Str(cwd.join(spork_to_str(p)).to_string_lossy().to_string())
        }
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_path_abs(p: &SporkValue) -> SporkValue { p.clone() }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_path_relative(from: &SporkValue, to: &SporkValue) -> SporkValue {
    let from_str = spork_to_str(from);
    let to_str   = spork_to_str(to);
    let from_p = std::path::Path::new(&from_str);
    let to_p   = std::path::Path::new(&to_str);
    match to_p.strip_prefix(from_p) {
        Ok(rel) => SporkValue::Str(rel.to_string_lossy().to_string()),
        Err(_)  => SporkValue::Str(spork_to_str(to)),
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_path_relative(_from: &SporkValue, to: &SporkValue) -> SporkValue { to.clone() }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_cd(path: &SporkValue) -> SporkValue {
    match std::env::set_current_dir(spork_to_str(path)) {
        Ok(_)  => SporkValue::Bool(true),
        Err(e) => { eprintln!("[Spork] cd error: {}", e); SporkValue::Bool(false) }
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_cd(_path: &SporkValue) -> SporkValue { SporkValue::Bool(false) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_script_dir() -> SporkValue {
    match std::env::current_exe() {
        Ok(exe) => SporkValue::Str(
            exe.parent().map(|p| p.to_string_lossy().to_string()).unwrap_or_default()
        ),
        Err(_) => SporkValue::Nil,
    }
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_script_dir() -> SporkValue { SporkValue::Str(".".to_string()) }

// ── Sistema / proceso — nativo + WASI ─────────────────────────────────────────

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_platform() -> SporkValue {
    let os = std::env::consts::OS;
    let mapped = match os {
        "windows" => "win32",
        "macos"   => "darwin",
        other     => other,
    };
    SporkValue::Str(mapped.to_string())
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_platform() -> SporkValue { SporkValue::Str("wasm".to_string()) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_env(key: &SporkValue) -> SporkValue {
    SporkValue::Str(std::env::var(spork_to_str(key)).unwrap_or_default())
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_env(_key: &SporkValue) -> SporkValue { SporkValue::Str(String::new()) }

// spork_which usa Command para probar si existe → solo nativo
#[cfg(not(target_family = "wasm"))]
pub fn spork_which(exe: &SporkValue) -> SporkValue {
    let exe_s = spork_to_str(exe);
    let path_var = std::env::var("PATH").unwrap_or_default();
    let sep = if cfg!(windows) { ';' } else { ':' };
    for dir in path_var.split(sep) {
        if dir.is_empty() { continue; }
        let candidate = std::path::Path::new(dir).join(&exe_s);
        if candidate.is_file() {
            return SporkValue::Str(candidate.to_string_lossy().to_string());
        }
        if cfg!(windows) && !exe_s.to_lowercase().ends_with(".exe") {
            let candidate_exe = std::path::Path::new(dir).join(format!("{}.exe", exe_s));
            if candidate_exe.is_file() {
                return SporkValue::Str(candidate_exe.to_string_lossy().to_string());
            }
        }
    }
    SporkValue::Str(String::new())
}
#[cfg(target_family = "wasm")]
pub fn spork_which(_exe: &SporkValue) -> SporkValue { SporkValue::Str(String::new()) }

#[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
pub fn spork_temp_file(prefix: &SporkValue, suffix: &SporkValue) -> SporkValue {
    use std::time::{SystemTime, UNIX_EPOCH};
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().subsec_nanos();
    let name = format!("{}{}_{}{}", spork_to_str(prefix), std::process::id(), nanos, spork_to_str(suffix));
    let path = std::env::temp_dir().join(name);
    SporkValue::Str(path.to_string_lossy().to_string())
}
#[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
pub fn spork_temp_file(prefix: &SporkValue, suffix: &SporkValue) -> SporkValue {
    SporkValue::Str(format!("/tmp/{}_wasm{}", spork_to_str(prefix), spork_to_str(suffix)))
}

// ── Internos ──────────────────────────────────────────────────────────────────

pub fn spork_to_array(v: &SporkValue) -> Rc<RefCell<Vec<SporkValue>>> {
    match v {
        SporkValue::Array(a) => a.clone(),
        _ => Rc::new(RefCell::new(vec![v.clone()])),
    }
}

// ── Arrays primitivos nativos (frontera wasm) ─────────────────────────────────

pub fn spork_to_f64_vec(v: &SporkValue) -> Vec<f64> {
    match v {
        SporkValue::Array(a) => a.borrow().iter().map(spork_to_num).collect(),
        SporkValue::Num(n)   => vec![*n],
        _ => Vec::new(),
    }
}

pub fn spork_to_i64_vec(v: &SporkValue) -> Vec<i64> {
    match v {
        SporkValue::Array(a) => a.borrow().iter().map(|e| spork_to_num(e) as i64).collect(),
        SporkValue::Num(n)   => vec![*n as i64],
        _ => Vec::new(),
    }
}

pub fn spork_f64_vec_to_value(v: Vec<f64>) -> SporkValue {
    SporkValue::Array(Rc::new(RefCell::new(
        v.into_iter().map(SporkValue::Num).collect()
    )))
}

pub fn spork_i64_vec_to_value(v: Vec<i64>) -> SporkValue {
    SporkValue::Array(Rc::new(RefCell::new(
        v.into_iter().map(|n| SporkValue::Num(n as f64)).collect()
    )))
}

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

/// Llamar ANTES de spork_spkui_bridge_start con los bytes del favicon embebido.
/// El emitter genera:
///   const FAVICON_BYTES: &[u8] = include_bytes!("favicon.ico");
///   spork_spkui_bridge_set_favicon(FAVICON_BYTES);
/// — mismo patrón que ICON_BYTES en emitter_gui_rs.ts.
#[cfg(not(target_family = "wasm"))]
pub fn spork_spkui_bridge_set_favicon(bytes: &'static [u8]) {
    spkui_bridge::set_favicon(bytes);
}
#[cfg(target_family = "wasm")]
pub fn spork_spkui_bridge_set_favicon(_bytes: &'static [u8]) {}

#[cfg(not(target_family = "wasm"))]
pub fn spork_spkui_bridge_start(port: &SporkValue) -> SporkValue {
    spkui_bridge::start(spork_to_num(port) as u16);
    SporkValue::Nil
}
#[cfg(target_family = "wasm")]
pub fn spork_spkui_bridge_start(_port: &SporkValue) -> SporkValue { SporkValue::Nil }

#[cfg(not(target_family = "wasm"))]
pub fn spork_spkui_bridge_push_sse(text: &SporkValue) -> SporkValue {
    spkui_bridge::push_sse(spork_to_str(text));
    SporkValue::Nil
}
#[cfg(target_family = "wasm")]
pub fn spork_spkui_bridge_push_sse(_text: &SporkValue) -> SporkValue { SporkValue::Nil }

#[cfg(not(target_family = "wasm"))]
pub fn spork_spkui_bridge_poll() -> SporkValue {
    match spkui_bridge::poll() {
        None => SporkValue::Nil,
        Some(spkui_bridge::BridgeMsg::Cb(id)) => {
            let mut m = SporkHash::new();
            m.insert("kind".to_string(), SporkValue::Str("cb".to_string()));
            m.insert("id".to_string(), SporkValue::Str(id));
            SporkValue::Hash(Rc::new(RefCell::new(m)))
        }
        Some(spkui_bridge::BridgeMsg::Event(name, body)) => {
            let mut m = SporkHash::new();
            m.insert("kind".to_string(), SporkValue::Str("event".to_string()));
            m.insert("name".to_string(), SporkValue::Str(name));
            m.insert("body".to_string(), SporkValue::Str(body));
            SporkValue::Hash(Rc::new(RefCell::new(m)))
        }
    }
}
#[cfg(target_family = "wasm")]
pub fn spork_spkui_bridge_poll() -> SporkValue { SporkValue::Nil }

// ── WASI I/O (alias para target wasi) ────────────────────────────────────────
// Estas funciones son usadas por el emitter wasi{}; reusan las implementaciones
// de filesystem y stdin que ya existen arriba.

pub fn spork_sys_args() -> SporkValue {
    #[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
    {
        let args: Vec<SporkValue> = std::env::args().map(SporkValue::Str).collect();
        return SporkValue::Array(Rc::new(RefCell::new(args)));
    }
    #[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
    SporkValue::Array(Rc::new(RefCell::new(vec![])))
}

pub fn spork_stdin_read() -> SporkValue {
    #[cfg(any(not(target_family = "wasm"), target_os = "wasi"))]
    {
        use std::io::Read;
        let mut buf = String::new();
        std::io::stdin().read_to_string(&mut buf).ok();
        return SporkValue::Str(buf);
    }
    #[cfg(all(target_family = "wasm", not(target_os = "wasi")))]
    SporkValue::Str(String::new())
}

pub fn spork_file_read(path: &SporkValue) -> SporkValue { spork_f_read(path) }
pub fn spork_file_write(path: &SporkValue, content: &SporkValue) -> SporkValue { spork_f_write(path, content) }

// ── Funciones solo nativas (no wasm): hashes, base64, CSV de ficheros, procesos, glob, rutas y fechas ──────────
// Implementadas con std (sin crates). Fuera de wasm: el target wasm/wasi no las compila.

#[cfg(not(target_family = "wasm"))]
fn __hex(b: &[u8]) -> String { b.iter().map(|x| format!("{:02x}", x)).collect() }

#[cfg(not(target_family = "wasm"))]
pub fn spork_sha256(v: &SporkValue) -> SporkValue {
    const K: [u32; 64] = [
        0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
        0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
        0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
        0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
        0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
        0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
        0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
        0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    let mut h: [u32; 8] = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    let mut msg = spork_to_str(v).into_bytes();
    let bit_len = (msg.len() as u64) * 8;
    msg.push(0x80);
    while msg.len() % 64 != 56 { msg.push(0); }
    msg.extend_from_slice(&bit_len.to_be_bytes());
    for chunk in msg.chunks(64) {
        let mut w = [0u32; 64];
        for i in 0..16 { w[i] = u32::from_be_bytes([chunk[i*4], chunk[i*4+1], chunk[i*4+2], chunk[i*4+3]]); }
        for i in 16..64 {
            let s0 = w[i-15].rotate_right(7) ^ w[i-15].rotate_right(18) ^ (w[i-15] >> 3);
            let s1 = w[i-2].rotate_right(17) ^ w[i-2].rotate_right(19) ^ (w[i-2] >> 10);
            w[i] = w[i-16].wrapping_add(s0).wrapping_add(w[i-7]).wrapping_add(s1);
        }
        let mut v8 = h;
        for i in 0..64 {
            let s1 = v8[4].rotate_right(6) ^ v8[4].rotate_right(11) ^ v8[4].rotate_right(25);
            let ch = (v8[4] & v8[5]) ^ (!v8[4] & v8[6]);
            let t1 = v8[7].wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = v8[0].rotate_right(2) ^ v8[0].rotate_right(13) ^ v8[0].rotate_right(22);
            let mj = (v8[0] & v8[1]) ^ (v8[0] & v8[2]) ^ (v8[1] & v8[2]);
            let t2 = s0.wrapping_add(mj);
            v8 = [t1.wrapping_add(t2), v8[0], v8[1], v8[2], v8[3].wrapping_add(t1), v8[4], v8[5], v8[6]];
        }
        for i in 0..8 { h[i] = h[i].wrapping_add(v8[i]); }
    }
    let out: Vec<u8> = h.iter().flat_map(|x| x.to_be_bytes()).collect();
    SporkValue::Str(__hex(&out))
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_sha1(v: &SporkValue) -> SporkValue {
    let mut h: [u32; 5] = [0x67452301, 0xEFCDAB89, 0x98BADCFE, 0x10325476, 0xC3D2E1F0];
    let mut msg = spork_to_str(v).into_bytes();
    let bit_len = (msg.len() as u64) * 8;
    msg.push(0x80);
    while msg.len() % 64 != 56 { msg.push(0); }
    msg.extend_from_slice(&bit_len.to_be_bytes());
    for chunk in msg.chunks(64) {
        let mut w = [0u32; 80];
        for i in 0..16 { w[i] = u32::from_be_bytes([chunk[i*4], chunk[i*4+1], chunk[i*4+2], chunk[i*4+3]]); }
        for i in 16..80 { w[i] = (w[i-3] ^ w[i-8] ^ w[i-14] ^ w[i-16]).rotate_left(1); }
        let (mut a, mut b, mut c, mut d, mut e) = (h[0], h[1], h[2], h[3], h[4]);
        for i in 0..80 {
            let (f, k) = match i {
                0..=19  => ((b & c) | (!b & d), 0x5A827999u32),
                20..=39 => (b ^ c ^ d, 0x6ED9EBA1),
                40..=59 => ((b & c) | (b & d) | (c & d), 0x8F1BBCDC),
                _       => (b ^ c ^ d, 0xCA62C1D6),
            };
            let t = a.rotate_left(5).wrapping_add(f).wrapping_add(e).wrapping_add(k).wrapping_add(w[i]);
            e = d; d = c; c = b.rotate_left(30); b = a; a = t;
        }
        h[0] = h[0].wrapping_add(a); h[1] = h[1].wrapping_add(b); h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d); h[4] = h[4].wrapping_add(e);
    }
    let out: Vec<u8> = h.iter().flat_map(|x| x.to_be_bytes()).collect();
    SporkValue::Str(__hex(&out))
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_md5(v: &SporkValue) -> SporkValue {
    const S: [u32; 64] = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
                          4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
    let k: Vec<u32> = (0..64).map(|i| ((i as f64 + 1.0).sin().abs() * 4294967296.0) as u32).collect();
    let (mut a0, mut b0, mut c0, mut d0) = (0x67452301u32, 0xefcdab89u32, 0x98badcfeu32, 0x10325476u32);
    let mut msg = spork_to_str(v).into_bytes();
    let bit_len = (msg.len() as u64) * 8;
    msg.push(0x80);
    while msg.len() % 64 != 56 { msg.push(0); }
    msg.extend_from_slice(&bit_len.to_le_bytes());
    for chunk in msg.chunks(64) {
        let m: Vec<u32> = (0..16).map(|i| u32::from_le_bytes([chunk[i*4], chunk[i*4+1], chunk[i*4+2], chunk[i*4+3]])).collect();
        let (mut a, mut b, mut c, mut d) = (a0, b0, c0, d0);
        for i in 0..64 {
            let (f, g) = match i {
                0..=15  => ((b & c) | (!b & d), i),
                16..=31 => ((d & b) | (!d & c), (5 * i + 1) % 16),
                32..=47 => (b ^ c ^ d, (3 * i + 5) % 16),
                _       => (c ^ (b | !d), (7 * i) % 16),
            };
            let f2 = f.wrapping_add(a).wrapping_add(k[i]).wrapping_add(m[g]);
            a = d; d = c; c = b;
            b = b.wrapping_add(f2.rotate_left(S[i]));
        }
        a0 = a0.wrapping_add(a); b0 = b0.wrapping_add(b); c0 = c0.wrapping_add(c); d0 = d0.wrapping_add(d);
    }
    let out: Vec<u8> = [a0, b0, c0, d0].iter().flat_map(|x| x.to_le_bytes()).collect();
    SporkValue::Str(__hex(&out))
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_base64_encode(v: &SporkValue) -> SporkValue {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let data = spork_to_str(v).into_bytes();
    let mut out = String::new();
    for c in data.chunks(3) {
        let n = ((c[0] as u32) << 16) | ((*c.get(1).unwrap_or(&0) as u32) << 8) | (*c.get(2).unwrap_or(&0) as u32);
        out.push(T[(n >> 18) as usize & 63] as char);
        out.push(T[(n >> 12) as usize & 63] as char);
        out.push(if c.len() > 1 { T[(n >> 6) as usize & 63] as char } else { '=' });
        out.push(if c.len() > 2 { T[n as usize & 63] as char } else { '=' });
    }
    SporkValue::Str(out)
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_base64_decode(v: &SporkValue) -> SporkValue {
    let s = spork_to_str(v);
    let mut buf: u32 = 0; let mut bits = 0; let mut out: Vec<u8> = Vec::new();
    for ch in s.bytes() {
        let val = match ch {
            b'A'..=b'Z' => ch - b'A', b'a'..=b'z' => ch - b'a' + 26, b'0'..=b'9' => ch - b'0' + 52,
            b'+' | b'-' => 62, b'/' | b'_' => 63, _ => continue,
        } as u32;
        buf = (buf << 6) | val; bits += 6;
        if bits >= 8 { bits -= 8; out.push(((buf >> bits) & 0xFF) as u8); }
    }
    SporkValue::Str(String::from_utf8_lossy(&out).to_string())
}

// ── CSV de ficheros (comillas "..." con "" escapado, \r\n o \n, líneas vacías ignoradas) ─────────
#[cfg(not(target_family = "wasm"))]
fn __csv_rows(text: &str) -> Vec<Vec<String>> {
    let mut rows: Vec<Vec<String>> = Vec::new();
    let mut row: Vec<String> = Vec::new();
    let mut cell = String::new();
    let mut inq = false;
    let mut it = text.chars().peekable();
    while let Some(c) = it.next() {
        if inq {
            if c == '"' { if it.peek() == Some(&'"') { cell.push('"'); it.next(); } else { inq = false; } }
            else { cell.push(c); }
        } else if c == '"' { inq = true; }
        else if c == ',' { row.push(std::mem::take(&mut cell)); }
        else if c == '\n' || c == '\r' {
            if c == '\r' && it.peek() == Some(&'\n') { it.next(); }
            row.push(std::mem::take(&mut cell));
            if !(row.len() == 1 && row[0].is_empty()) { rows.push(std::mem::take(&mut row)); } else { row.clear(); }
        } else { cell.push(c); }
    }
    if !cell.is_empty() || !row.is_empty() { row.push(cell); rows.push(row); }
    rows
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_read_csv(path: &SporkValue) -> SporkValue {
    let text = match std::fs::read_to_string(spork_to_str(path)) {
        Ok(t) => t,
        Err(e) => { eprintln!("[Spork] read_csv error: {}", e); return SporkValue::Nil; }
    };
    let rows = __csv_rows(&text);
    let mut it = rows.into_iter();
    let headers = match it.next() { Some(h) => h, None => return SporkValue::Array(Rc::new(RefCell::new(vec![]))) };
    let mut out = Vec::new();
    for r in it {
        let mut map: SporkHash = SporkHash::new();
        for (i, k) in headers.iter().enumerate() {
            let raw = r.get(i).map(|s| s.as_str()).unwrap_or("");
            map.insert(k.trim().to_string(), SporkValue::Str(raw.to_string()));
        }
        out.push(SporkValue::Hash(Rc::new(RefCell::new(map))));
    }
    SporkValue::Array(Rc::new(RefCell::new(out)))
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_write_csv(path: &SporkValue, rows: &SporkValue) -> SporkValue {
    let arr = match rows { SporkValue::Array(a) => a.borrow().clone(), _ => return SporkValue::Bool(false) };
    let q = |s: String| if s.contains(|c| c == ',' || c == '"' || c == '\n' || c == '\r') { format!("\"{}\"", s.replace('"', "\"\"")) } else { s };
    let headers: Vec<String> = match arr.first() { Some(SporkValue::Hash(h)) => h.borrow().keys().cloned().collect(), _ => vec![] };
    let mut lines = vec![headers.iter().map(|h| q(h.clone())).collect::<Vec<_>>().join(",")];
    for row in &arr {
        if let SporkValue::Hash(h) = row {
            let hb = h.borrow();
            lines.push(headers.iter().map(|k| q(hb.get(k).map(spork_to_str).unwrap_or_default())).collect::<Vec<_>>().join(","));
        }
    }
    match std::fs::write(spork_to_str(path), lines.join("\n") + "\n") {
        Ok(_) => SporkValue::Bool(true),
        Err(e) => { eprintln!("[Spork] write_csv error: {}", e); SporkValue::Bool(false) }
    }
}

// ── Procesos ──────────────────────────────────────────────────────────────────────────────────
#[cfg(not(target_family = "wasm"))]
fn __proc_result(out: std::io::Result<std::process::Output>) -> SporkValue {
    let mut map: SporkHash = SporkHash::new();
    match out {
        Ok(o) => {
            let so = String::from_utf8_lossy(&o.stdout).to_string();
            let lines: Vec<SporkValue> = so.lines().map(|l| SporkValue::Str(l.to_string())).collect();
            map.insert("stdout".to_string(), SporkValue::Str(so));
            map.insert("stderr".to_string(), SporkValue::Str(String::from_utf8_lossy(&o.stderr).to_string()));
            map.insert("exit_code".to_string(), SporkValue::Num(o.status.code().unwrap_or(-1) as f64));
            map.insert("lines".to_string(), SporkValue::Array(Rc::new(RefCell::new(lines))));
        }
        Err(e) => {
            map.insert("stdout".to_string(), SporkValue::Str(String::new()));
            map.insert("stderr".to_string(), SporkValue::Str(e.to_string()));
            map.insert("exit_code".to_string(), SporkValue::Num(-1.0));
            map.insert("lines".to_string(), SporkValue::Array(Rc::new(RefCell::new(vec![]))));
        }
    }
    SporkValue::Hash(Rc::new(RefCell::new(map)))
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_run(exe: &SporkValue, args: &[SporkValue]) -> SporkValue {
    let a: Vec<String> = args.iter().map(spork_to_str).collect();
    __proc_result(std::process::Command::new(spork_to_str(exe)).args(a).output())
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_run_args(exe: &SporkValue, args: &SporkValue) -> SporkValue {
    let a: Vec<String> = match args { SporkValue::Array(v) => v.borrow().iter().map(spork_to_str).collect(), _ => vec![] };
    __proc_result(std::process::Command::new(spork_to_str(exe)).args(a).output())
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_run_lines(exe: &SporkValue, args: &SporkValue) -> SporkValue {
    match spork_run_args(exe, args) {
        SporkValue::Hash(h) => h.borrow().get("lines").cloned().unwrap_or(SporkValue::Nil),
        _ => SporkValue::Nil,
    }
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_exec(cmd: &SporkValue) -> SporkValue {
    let c = spork_to_str(cmd);
    let out = if cfg!(windows) { std::process::Command::new("cmd").args(["/C", &c]).output() }
              else { std::process::Command::new("sh").args(["-c", &c]).output() };
    match out {
        Ok(o) => SporkValue::Str(String::from_utf8_lossy(&o.stdout).to_string()),
        Err(e) => { eprintln!("[Spork] exec error: {}", e); SporkValue::Nil }
    }
}

// ── Glob de ficheros: * y ? en el último componente (y ** no soportado) ────────────────────────────
#[cfg(not(target_family = "wasm"))]
fn __glob_match(p: &[char], s: &[char]) -> bool {
    match (p.first(), s.first()) {
        (None, None) => true,
        (Some('*'), _) => __glob_match(&p[1..], s) || (!s.is_empty() && __glob_match(p, &s[1..])),
        (Some('?'), Some(_)) => __glob_match(&p[1..], &s[1..]),
        (Some(a), Some(b)) if a == b => __glob_match(&p[1..], &s[1..]),
        _ => false,
    }
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_f_glob(pattern: &SporkValue) -> SporkValue {
    let pat = spork_to_str(pattern).replace('\\', "/");
    let (dir, file_pat) = match pat.rfind('/') { Some(i) => (pat[..i].to_string(), pat[i + 1..].to_string()), None => (String::new(), pat.clone()) };
    let pc: Vec<char> = file_pat.chars().collect();
    let mut names: Vec<String> = match std::fs::read_dir(if dir.is_empty() { "." } else { &dir }) {
        Ok(rd) => rd.filter_map(|e| e.ok()).filter_map(|e| e.file_name().into_string().ok())
            .filter(|n| __glob_match(&pc, &n.chars().collect::<Vec<_>>())).collect(),
        Err(_) => vec![],
    };
    names.sort();
    let out: Vec<SporkValue> = names.into_iter().map(|n| SporkValue::Str(if dir.is_empty() { n } else { format!("{}/{}", dir, n) })).collect();
    SporkValue::Array(Rc::new(RefCell::new(out)))
}

// ── Rutas ───────────────────────────────────────────────────────────────────────────────────────
#[cfg(not(target_family = "wasm"))]
pub fn spork_path_exists_q(p: &SporkValue) -> SporkValue { SporkValue::Bool(std::path::Path::new(&spork_to_str(p)).exists()) }

#[cfg(not(target_family = "wasm"))]
pub fn spork_path_name(p: &SporkValue) -> SporkValue {
    let s = spork_to_str(p);
    SporkValue::Str(std::path::Path::new(&s).file_stem().map(|x| x.to_string_lossy().to_string()).unwrap_or_default())
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_path_combine(parts: &[SporkValue]) -> SporkValue {
    let mut pb = std::path::PathBuf::new();
    for p in parts { pb.push(spork_to_str(p)); }
    SporkValue::Str(pb.to_string_lossy().replace('\\', "/"))
}

// ── Fechas como milisegundos UTC (sin chrono) ───────────────────────────────────────────────────
#[cfg(not(target_family = "wasm"))]
fn __days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + doe - 719468
}
#[cfg(not(target_family = "wasm"))]
fn __civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (if m <= 2 { y + 1 } else { y }, m, d)
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_today() -> SporkValue {
    use std::time::{SystemTime, UNIX_EPOCH};
    let ms = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as i64;
    SporkValue::Num((ms - ms.rem_euclid(86_400_000)) as f64)
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_date_parse(v: &SporkValue) -> SporkValue {
    if let SporkValue::Num(n) = v { return SporkValue::Num(*n); }
    let s = spork_to_str(v);
    let (date, time) = match s.split_once(|c| c == 'T' || c == ' ') { Some((d, t)) => (d.to_string(), t.to_string()), None => (s.clone(), String::new()) };
    let dp: Vec<i64> = date.split('-').filter_map(|x| x.trim().parse().ok()).collect();
    if dp.len() != 3 { return SporkValue::Nil; }
    let tp: Vec<f64> = time.trim_end_matches('Z').split(':').filter_map(|x| x.parse().ok()).collect();
    let secs = tp.get(0).copied().unwrap_or(0.0) * 3600.0 + tp.get(1).copied().unwrap_or(0.0) * 60.0 + tp.get(2).copied().unwrap_or(0.0);
    SporkValue::Num((__days_from_civil(dp[0], dp[1], dp[2]) as f64) * 86_400_000.0 + secs * 1000.0)
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_date_format(d: &SporkValue, fmt: &SporkValue) -> SporkValue {
    let ms = spork_to_num(d) as i64;
    let (y, m, day) = __civil_from_days(ms.div_euclid(86_400_000));
    let f = spork_to_str(fmt);
    const AB: [&str; 12] = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
    const LG: [&str; 12] = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    let mi = (m - 1) as usize;
    SporkValue::Str(match f.as_str() {
        "iso" => format!("{:04}-{:02}-{:02}", y, m, day),
        "short" => format!("{}/{}/{:02}", day, m, y.rem_euclid(100)),
        "long" => format!("{} de {} de {}", day, LG[mi], y),
        _ => format!("{} {} {}", day, AB[mi], y),
    })
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_date_add(d: &SporkValue, days: &SporkValue) -> SporkValue { SporkValue::Num(spork_to_num(d) + spork_to_num(days) * 86_400_000.0) }
#[cfg(not(target_family = "wasm"))]
pub fn spork_date_diff(a: &SporkValue, b: &SporkValue) -> SporkValue { SporkValue::Num((spork_to_num(b) - spork_to_num(a)) / 86_400_000.0) }
#[cfg(not(target_family = "wasm"))]
pub fn spork_date_before_q(a: &SporkValue, b: &SporkValue) -> SporkValue { SporkValue::Bool(spork_to_num(a) < spork_to_num(b)) }
#[cfg(not(target_family = "wasm"))]
pub fn spork_date_after_q(a: &SporkValue, b: &SporkValue) -> SporkValue { SporkValue::Bool(spork_to_num(a) > spork_to_num(b)) }

// ── Bytes, sistema y red (solo nativo) ───────────────────────────────────────────────────────────
#[cfg(not(target_family = "wasm"))]
pub fn spork_read_bytes(path: &SporkValue) -> SporkValue {
    match std::fs::read(spork_to_str(path)) {
        Ok(b) => SporkValue::Array(Rc::new(RefCell::new(b.into_iter().map(|x| SporkValue::Num(x as f64)).collect()))),
        Err(e) => { eprintln!("[Spork] read_bytes error: {}", e); SporkValue::Nil }
    }
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_write_bytes(path: &SporkValue, data: &SporkValue) -> SporkValue {
    let bytes: Vec<u8> = match data { SporkValue::Array(a) => a.borrow().iter().map(|x| spork_to_num(x) as u8).collect(), SporkValue::Str(s) => s.clone().into_bytes(), _ => vec![] };
    match std::fs::write(spork_to_str(path), bytes) { Ok(_) => SporkValue::Bool(true), Err(e) => { eprintln!("[Spork] write_bytes error: {}", e); SporkValue::Bool(false) } }
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_whoami() -> SporkValue {
    SporkValue::Str(std::env::var("USER").or_else(|_| std::env::var("USERNAME")).unwrap_or_default())
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_hostname() -> SporkValue {
    if let Ok(h) = std::env::var("HOSTNAME").or_else(|_| std::env::var("COMPUTERNAME")) { return SporkValue::Str(h); }
    match std::process::Command::new("hostname").output() { Ok(o) => SporkValue::Str(String::from_utf8_lossy(&o.stdout).trim().to_string()), Err(_) => SporkValue::Str(String::new()) }
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_ping_q(host: &SporkValue) -> SporkValue {
    let h = spork_to_str(host);
    let args: Vec<&str> = if cfg!(windows) { vec!["-n", "1", "-w", "1000", &h] } else if cfg!(target_os = "macos") { vec!["-c", "1", "-W", "1000", &h] } else { vec!["-c", "1", "-W", "1", &h] };
    SporkValue::Bool(std::process::Command::new("ping").args(args).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status().map(|s| s.success()).unwrap_or(false))
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_port_open_q(host: &SporkValue, port: &SporkValue) -> SporkValue {
    use std::net::ToSocketAddrs;
    let addr = format!("{}:{}", spork_to_str(host), spork_to_num(port) as u16);
    let ok = addr.to_socket_addrs().ok().and_then(|mut it| it.next())
        .map(|a| std::net::TcpStream::connect_timeout(&a, std::time::Duration::from_millis(1000)).is_ok()).unwrap_or(false);
    SporkValue::Bool(ok)
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_dns_resolve(host: &SporkValue) -> SporkValue {
    use std::net::ToSocketAddrs;
    let ips: Vec<SporkValue> = match (spork_to_str(host).as_str(), 0u16).to_socket_addrs() {
        Ok(it) => { let mut v: Vec<String> = it.map(|a| a.ip().to_string()).collect(); v.dedup(); v.into_iter().map(SporkValue::Str).collect() }
        Err(_) => vec![],
    };
    SporkValue::Array(Rc::new(RefCell::new(ips)))
}

#[cfg(not(target_family = "wasm"))]
fn __out_of(cmd: &str, args: &[&str]) -> Option<(i32, String)> {
    std::process::Command::new(cmd).args(args).stderr(std::process::Stdio::null()).output().ok()
        .map(|o| (o.status.code().unwrap_or(-1), String::from_utf8_lossy(&o.stdout).to_string()))
}

#[cfg(not(target_family = "wasm"))]
fn __win_name(n: &str) -> String { if n.contains('.') { n.to_string() } else { format!("{}.exe", n) } }

#[cfg(not(target_family = "wasm"))]
pub fn spork_ps_exists_q(name: &SporkValue) -> SporkValue {
    let n = spork_to_str(name);
    SporkValue::Bool(if cfg!(windows) {
        let w = __win_name(&n);
        __out_of("tasklist", &["/FI", &format!("IMAGENAME eq {}", w)]).map(|(_, o)| o.to_lowercase().contains(&w.to_lowercase())).unwrap_or(false)
    } else { __out_of("pgrep", &["-x", &n]).map(|(c, _)| c == 0).unwrap_or(false) })
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_ps_kill(name: &SporkValue) -> SporkValue {
    let n = spork_to_str(name);
    if cfg!(windows) { let _ = __out_of("taskkill", &["/F", "/IM", &__win_name(&n)]); } else { let _ = __out_of("pkill", &["-x", &n]); }
    SporkValue::Nil
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_ps_list() -> SporkValue {
    let o = if cfg!(windows) { __out_of("tasklist", &[]) } else { __out_of("ps", &["aux"]) };
    SporkValue::Str(o.map(|(_, s)| s.trim().to_string()).unwrap_or_default())
}

#[cfg(not(target_family = "wasm"))]
thread_local! { static __CHILDREN: RefCell<Vec<std::process::Child>> = RefCell::new(Vec::new()); }

#[cfg(not(target_family = "wasm"))]
pub fn spork_ps_start(cmd: &SporkValue) -> SporkValue {
    let parts: Vec<String> = match cmd { SporkValue::Array(a) => a.borrow().iter().map(spork_to_str).collect(), v => vec![spork_to_str(v)] };
    if parts.is_empty() { return SporkValue::Nil; }
    match std::process::Command::new(&parts[0]).args(&parts[1..]).stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).spawn() {
        Ok(ch) => { let pid = ch.id(); __CHILDREN.with(|c| c.borrow_mut().push(ch)); SporkValue::Num(pid as f64) }
        Err(e) => { eprintln!("[Spork] ps_start error: {}", e); SporkValue::Nil }
    }
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_ps_wait(pid: &SporkValue) -> SporkValue {
    let want = spork_to_num(pid) as u32;
    __CHILDREN.with(|c| {
        let mut v = c.borrow_mut();
        if let Some(i) = v.iter().position(|ch| ch.id() == want) { let mut ch = v.remove(i); let _ = ch.wait(); }
    });
    SporkValue::Nil
}

#[cfg(not(target_family = "wasm"))]
pub fn spork_service_q(name: &SporkValue) -> SporkValue {
    let n = spork_to_str(name);
    SporkValue::Bool(if cfg!(windows) { __out_of("sc", &["query", &n]).map(|(_, o)| o.contains("RUNNING")).unwrap_or(false) }
                     else { __out_of("systemctl", &["is-active", "--quiet", &n]).map(|(c, _)| c == 0).unwrap_or(false) })
}

// ── NStr: texto nativo (rs_nstr.ts) ─────────────────────────────────────────────────────────────────────────────
// String + bandera «solo ASCII»: len() e índice en O(1) mientras el texto sea ASCII (lo habitual); si no, cae al recorrido por caracteres.
#[derive(Clone)]
pub struct NStr { pub s: String, pub ascii: bool }
impl NStr {
    pub fn new(s: String) -> NStr { let ascii = s.is_ascii(); NStr { s, ascii } }
    #[inline] pub fn push_str(&mut self, x: &str) { if self.ascii && !x.is_ascii() { self.ascii = false; } self.s.push_str(x); }
    #[inline] pub fn len_f64(&self) -> f64 { if self.ascii { self.s.len() as f64 } else { self.s.chars().count() as f64 } }
    pub fn at(&self, i: f64) -> SporkValue {
        let idx = i as isize;
        let len = self.len_f64() as isize;
        let real = if idx < 0 { len + idx } else { idx };
        if real < 0 || real >= len { return SporkValue::Nil; }
        if self.ascii { SporkValue::Str((self.s.as_bytes()[real as usize] as char).to_string()) }
        else { SporkValue::Str(self.s.chars().nth(real as usize).unwrap().to_string()) }
    }
    #[inline] pub fn val(&self) -> SporkValue { SporkValue::Str(self.s.clone()) }
}
