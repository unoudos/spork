// prelude.rs — Funciones del prelude de Spork implementadas en Rust
//
// Cada función recibe Vec<SporkValue> y devuelve SporkValue,
// igual que el PRELUDE_MAPPING de TypeScript pero en Rust.
// El emitter_rs.ts mapea "print(x)" → "spork_print(vec![x])"
#![allow(unexpected_cfgs)]  // features "dates"/"http" se declaran en Cargo.toml del target nativo

use std::collections::HashMap;
use std::io::Read;
use std::rc::Rc;
use std::cell::RefCell;
use crate::runtime::*;

// ── I/O ───────────────────────────────────────────────────────────────────────

pub fn spork_print(args: Vec<SporkValue>) {
    // Detectar kwarg end= (llega como último arg si es Hash { "end": "..." })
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

// ── Inspección ────────────────────────────────────────────────────────────────

pub fn spork_bigint(v: &SporkValue) -> SporkValue {
    match v {
        SporkValue::BigInt(_) => v.clone(),
        SporkValue::Num(n)    => SporkValue::BigInt(*n as i128),
        SporkValue::Str(s)    => s.parse::<i128>().map(SporkValue::BigInt).unwrap_or(SporkValue::Nil),
        SporkValue::Bool(b)   => SporkValue::BigInt(*b as i128),
        _                     => SporkValue::BigInt(0),
    }
}
// Alias
pub fn spork_int64(v: &SporkValue) -> SporkValue { spork_bigint(v) }
pub fn spork_long(v: &SporkValue)  -> SporkValue { spork_bigint(v) }

pub fn spork_type_of(v: &SporkValue) -> SporkValue {
    let t = match v {
        SporkValue::Num(_)    => "number",
        SporkValue::Str(_)    => "string",
        SporkValue::Bool(_)   => "boolean",
        SporkValue::Nil       => "nil",
        SporkValue::Array(_)  => "array",
        SporkValue::Hash(_)   => "hash",
        SporkValue::Func(_)   => "function",
        SporkValue::BigInt(_) => "bigint",
    };
    SporkValue::Str(t.to_string())
}

pub fn spork_len(v: &SporkValue) -> SporkValue {
    match v {
        SporkValue::Str(s)   => SporkValue::Num(s.chars().count() as f64),
        SporkValue::Array(a) => SporkValue::Num(a.borrow().len() as f64),
        SporkValue::Hash(h)  => SporkValue::Num(h.borrow().len() as f64),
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

// spork_slice — obj[from:to:step], usado por SliceAccess (ver emitter_rs.ts).
// Índices estilo Ruby: negativos cuentan desde el final (-1 = último
// elemento/char), y el rango es INCLUSIVO en ambos extremos —
// "freecodecamp"[-8:-1] da "codecamp" (índices 4..=11), no "codecam"
// (que sería con extremo exclusivo estilo Python).
//
// El DEFAULT de 'from'/'to' cuando vienen como Nil depende del SIGNO de
// 'step': con step positivo (o Nil = 1) el recorrido va de 0 a len-1;
// con step negativo arranca en len-1 y termina en 0 — así "s[::-1]"
// (from/to ausentes, step=-1) recorre TODO el string de atrás para
// adelante, dando la reversa completa. Con from/to explícitos + step
// negativo (p.ej. "s[8:2:-1]") camina desde el índice 8 hasta el 2
// inclusive, saltando de a 'step'.
// Para String se trabaja por CARACTERES (chars().collect()), no bytes,
// para no partir UTF-8 a la mitad con acentos/ñ.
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

// spork_max_n/spork_min_n — variantes variádicas: max(3, 7, 1) en vez de
// max([3, 7, 1]). El emitter ya distingue los dos casos por cantidad de
// argumentos (ver 'max'/'min' en RUST_PRELUDE_MAP) y llama a estas con un
// Vec directo en vez de armar un SporkValue::Array — mismo criterio de
// comparación (spork_cmp) que las variantes _a.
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

pub fn spork_sample(v: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = v {
        let a = a.borrow();
        if a.is_empty() { return SporkValue::Nil; }
        // Simple LCG random (no deps)
        use std::time::{SystemTime, UNIX_EPOCH};
        let seed = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().subsec_nanos() as usize;
        a[seed % a.len()].clone()
    } else { SporkValue::Nil }
}

// ── Array HOF (map, filter, reduce, etc.) ─────────────────────────────────────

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
        let mut map: HashMap<String, SporkValue> = HashMap::new();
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
        let mut map: HashMap<String, SporkValue> = HashMap::new();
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
        let inverted: HashMap<String, SporkValue> = h.borrow().iter()
            .map(|(k, v)| (v.to_string(), SporkValue::Str(k.clone())))
            .collect();
        SporkValue::Hash(Rc::new(RefCell::new(inverted)))
    } else { SporkValue::Nil }
}

pub fn spork_map_values(v: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Hash(h) = v {
        let mapped: HashMap<String, SporkValue> = h.borrow().iter()
            .map(|(k, v)| (k.clone(), spork_call(f, vec![v.clone()])))
            .collect();
        SporkValue::Hash(Rc::new(RefCell::new(mapped)))
    } else { SporkValue::Nil }
}

// ── Matemáticas ───────────────────────────────────────────────────────────────

pub fn spork_abs(v: &SporkValue) -> SporkValue {
    SporkValue::Num(spork_to_num(v).abs())
}
pub fn spork_sqrt(v: &SporkValue) -> SporkValue {
    SporkValue::Num(spork_to_num(v).sqrt())
}
pub fn spork_ceil(v: &SporkValue) -> SporkValue {
    SporkValue::Num(spork_to_num(v).ceil())
}
pub fn spork_floor(v: &SporkValue) -> SporkValue {
    SporkValue::Num(spork_to_num(v).floor())
}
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
    // lcm(a,b) = |a*b| / gcd(a,b) — mismo gcd que spork_gcd, calculado inline
    let x = spork_to_num(a).abs() as u64;
    let y = spork_to_num(b).abs() as u64;
    let (mut gx, mut gy) = (x, y);
    while gy != 0 { let t = gy; gy = gx % gy; gx = t; }
    SporkValue::Num(if gx == 0 { 0.0 } else { (x * y / gx) as f64 })
}
pub fn spork_is_prime(v: &SporkValue) -> SporkValue {
    let n = spork_to_num(v);
    // No-entero o menor que 2 (0, 1, negativos) nunca es primo.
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
pub fn spork_truncate(v: &SporkValue) -> SporkValue {
    SporkValue::Num(spork_to_num(v).trunc())
}
pub fn spork_cbrt(v: &SporkValue) -> SporkValue {
    SporkValue::Num(spork_to_num(v).cbrt())
}
pub fn spork_sign(v: &SporkValue) -> SporkValue {
    SporkValue::Num(spork_to_num(v).signum())
}
pub fn spork_deg_to_rad(v: &SporkValue) -> SporkValue {
    SporkValue::Num(spork_to_num(v) * std::f64::consts::PI / 180.0)
}
pub fn spork_rad_to_deg(v: &SporkValue) -> SporkValue {
    SporkValue::Num(spork_to_num(v) * 180.0 / std::f64::consts::PI)
}
pub fn spork_divmod(a: &SporkValue, b: &SporkValue) -> SporkValue {
    // Mismo comportamiento que el mapping JS: [Math.trunc(a/b), a % b]
    let x = spork_to_num(a);
    let y = spork_to_num(b);
    SporkValue::Array(Rc::new(RefCell::new(vec![
        SporkValue::Num((x / y).trunc()),
        SporkValue::Num(x % y),
    ])))
}
// ── Constantes matemáticas (PI, E, TAU, INF, NAN) ─────────────────────────────
// Equivalente directo de las constantes en PRELUDE_MAPPING (prelude.ts).
// Se exponen como funciones de aridad cero para que el emitter las trate
// igual que cualquier otra llamada del prelude (spork_pi() en vez de una
// global, evitando lifetimes/estática mutable innecesarios).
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
        SporkValue::Str(s)   => format!("\"{}\"", s.replace('"', "\\\"")),
        SporkValue::Array(a) => {
            let parts: Vec<String> = a.borrow().iter().map(spork_to_json_str).collect();
            format!("[{}]", parts.join(","))
        }
        SporkValue::Hash(h) => {
            let parts: Vec<String> = h.borrow().iter()
                .map(|(k, v)| format!("\"{}\":{}", k, spork_to_json_str(v)))
                .collect();
            format!("{{{}}}", parts.join(","))
        }
        SporkValue::Func(_) => "null".to_string(),
    }
}

fn spork_to_json_pretty(v: &SporkValue) -> String {
    // Reutiliza to_json_str pero sin optimización de espacio (suficiente para pp)
    let s = spork_to_json_str(v);
    // Indentación básica con 2 espacios
    let mut out = String::new();
    let mut indent = 0usize;
    let mut in_str = false;
    let chars: Vec<char> = s.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        match c {
            '"' if !in_str => { in_str = true; out.push(c); }
            '"' if in_str  => {
                in_str = false; out.push(c);
            }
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

// ── Filesystem ────────────────────────────────────────────────────────────────

pub fn spork_f_read(path: &SporkValue) -> SporkValue {
    match std::fs::read_to_string(spork_to_str(path)) {
        Ok(s)  => SporkValue::Str(s),
        Err(e) => { eprintln!("[Spork] f_read error: {}", e); SporkValue::Nil }
    }
}

pub fn spork_f_write(path: &SporkValue, content: &SporkValue) -> SporkValue {
    match std::fs::write(spork_to_str(path), spork_to_str(content)) {
        Ok(_)  => SporkValue::Bool(true),
        Err(e) => { eprintln!("[Spork] f_write error: {}", e); SporkValue::Bool(false) }
    }
}

pub fn spork_f_exists_q(path: &SporkValue) -> SporkValue {
    SporkValue::Bool(std::path::Path::new(&spork_to_str(path)).exists())
}

pub fn spork_f_lines(path: &SporkValue) -> SporkValue {
    match std::fs::read_to_string(spork_to_str(path)) {
        Ok(s) => SporkValue::Array(Rc::new(RefCell::new(
            s.lines().map(|l| SporkValue::Str(l.to_string())).collect()
        ))),
        Err(e) => { eprintln!("[Spork] f_lines error: {}", e); SporkValue::Nil }
    }
}

pub fn spork_mkdir(path: &SporkValue) -> SporkValue {
    match std::fs::create_dir_all(spork_to_str(path)) {
        Ok(_)  => SporkValue::Bool(true),
        Err(e) => { eprintln!("[Spork] mkdir error: {}", e); SporkValue::Bool(false) }
    }
}

pub fn spork_pwd() -> SporkValue {
    match std::env::current_dir() {
        Ok(p)  => SporkValue::Str(p.to_string_lossy().to_string()),
        Err(_) => SporkValue::Nil,
    }
}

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

// ── Fechas/tiempo ─────────────────────────────────────────────────────────────

pub fn spork_now() -> SporkValue {
    use std::time::{SystemTime, UNIX_EPOCH};
    let ms = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
    SporkValue::Num(ms as f64)
}

pub fn spork_timestamp() -> SporkValue {
    use std::time::{SystemTime, UNIX_EPOCH};
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
    SporkValue::Num(secs as f64)
}

// year/month/day/hour/minute/second/date/time necesitan desglose de
// calendario real (no solo epoch), así que dependen de chrono — solo se
// compilan si el feature "dates" está activo (se activa sola cuando el
// .spk usa alguna de estas funciones, ver needsDates en spork_rs.ts).
// Mismo patrón que el módulo http_impl de más abajo: módulo gateado +
// re-export + stubs que devuelven Nil si el feature no está activo (no
// debería pasar nunca — spork_rs.ts detecta el uso por regex antes de
// generar el Cargo.toml — pero es la misma red de seguridad que ya se usa
// para http).
#[cfg(feature = "dates")]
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

#[cfg(feature = "dates")]
#[allow(unused_imports)]
pub use dates_impl::{
    spork_year, spork_month, spork_day,
    spork_hour, spork_minute, spork_second,
    spork_date, spork_time,
};

#[cfg(not(feature = "dates"))]
pub fn spork_year() -> SporkValue   { eprintln!("[Spork] dates feature not enabled"); SporkValue::Nil }
#[cfg(not(feature = "dates"))]
pub fn spork_month() -> SporkValue  { eprintln!("[Spork] dates feature not enabled"); SporkValue::Nil }
#[cfg(not(feature = "dates"))]
pub fn spork_day() -> SporkValue    { eprintln!("[Spork] dates feature not enabled"); SporkValue::Nil }
#[cfg(not(feature = "dates"))]
pub fn spork_hour() -> SporkValue   { eprintln!("[Spork] dates feature not enabled"); SporkValue::Nil }
#[cfg(not(feature = "dates"))]
pub fn spork_minute() -> SporkValue { eprintln!("[Spork] dates feature not enabled"); SporkValue::Nil }
#[cfg(not(feature = "dates"))]
pub fn spork_second() -> SporkValue { eprintln!("[Spork] dates feature not enabled"); SporkValue::Nil }
#[cfg(not(feature = "dates"))]
pub fn spork_date() -> SporkValue   { eprintln!("[Spork] dates feature not enabled"); SporkValue::Nil }
#[cfg(not(feature = "dates"))]
pub fn spork_time() -> SporkValue   { eprintln!("[Spork] dates feature not enabled"); SporkValue::Nil }

// Generador LCG simple sin deps externos
fn lcg_rand() -> f64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    static SEED: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let mut s = SEED.load(std::sync::atomic::Ordering::Relaxed);
    if s == 0 {
        s = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().subsec_nanos() as u64;
    }
    s = s.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
    SEED.store(s, std::sync::atomic::Ordering::Relaxed);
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

pub fn spork_sleep(ms: &SporkValue) {
    std::thread::sleep(std::time::Duration::from_millis(spork_to_num(ms) as u64));
}

// ── Funciones de pipeline faltantes ──────────────────────────────────────────

pub fn spork_tally(v: &SporkValue) -> SporkValue {
    // Cuenta ocurrencias de cada elemento como hash
    if let SporkValue::Array(a) = v {
        let mut m: HashMap<String, SporkValue> = HashMap::new();
        for item in a.borrow().iter() {
            let k = spork_to_json_str(item);
            let count = m.get(&k).map(|v| spork_to_num(v) as i64).unwrap_or(0);
            m.insert(k, SporkValue::Num((count + 1) as f64));
        }
        SporkValue::Hash(Rc::new(RefCell::new(m)))
    } else { SporkValue::Nil }
}

pub fn spork_count_by(arr: &SporkValue, f: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        let mut m: HashMap<String, SporkValue> = HashMap::new();
        for item in a.borrow().iter() {
            let key = spork_call(f, vec![item.clone()]);
            let k = spork_to_json_str(&key);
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
        let mut m: HashMap<String, SporkValue> = HashMap::new();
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
    // Llama f con cada elemento pero devuelve el array original
    if let SporkValue::Array(a) = arr {
        for item in a.borrow().iter() {
            spork_call(f, vec![item.clone()]);
        }
    }
    arr.clone()
}

// ── Network ───────────────────────────────────────────────────────────────────

pub fn spork_download(url: &SporkValue, path: &SporkValue) -> SporkValue {
    let url_s = spork_to_str(url);
    let path_s = spork_to_str(path);
    // Intentar con curl, luego wget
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
/// Parsea un string JSON y devuelve el SporkValue correspondiente.
/// Inverso de spork_to_json / spork_to_json_str.
pub fn spork_parse_json(v: &SporkValue) -> SporkValue {
    let s = match v {
        SporkValue::Str(s) => s.clone(),
        _ => return SporkValue::Nil,
    };
    spork_parse_json_str(&s)
}

pub fn spork_parse_json_str(s: &str) -> SporkValue {
    let s = s.trim();
    if s == "null" || s == "nil" { return SporkValue::Nil; }
    if s == "true"  { return SporkValue::Bool(true); }
    if s == "false" { return SporkValue::Bool(false); }
    // Número
    if let Ok(n) = s.parse::<f64>() { return SporkValue::Num(n); }
    // String JSON "..."
    if s.starts_with('"') && s.ends_with('"') && s.len() >= 2 {
        let inner = &s[1..s.len()-1];
        let unescaped = inner
            .replace("\\\"", "\"")
            .replace("\\\\", "\\")
            .replace("\\n",  "\n")
            .replace("\\r",  "\r")
            .replace("\\t",  "\t");
        return SporkValue::Str(unescaped);
    }
    // Array [...]
    if s.starts_with('[') && s.ends_with(']') {
        let inner = &s[1..s.len()-1];
        let elems = json_split(inner, ',');
        let arr: Vec<SporkValue> = elems.iter()
            .map(|e| spork_parse_json_str(e.trim()))
            .collect();
        return SporkValue::Array(Rc::new(RefCell::new(arr)));
    }
    // Hash {...}
    if s.starts_with('{') && s.ends_with('}') {
        let inner = &s[1..s.len()-1];
        let pairs = json_split(inner, ',');
        let mut map: HashMap<String, SporkValue> = HashMap::new();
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

// write_json(archivo, datos) / read_json(archivo) — persistencia de un
// SporkValue a/desde un archivo .json en disco (a diferencia de
// to_json/from_json, que solo serializan a/desde string en memoria).
// Mismo criterio de manejo de errores que spork_f_read/spork_f_write (ver
// sección Filesystem): reportar a stderr y devolver Bool/Nil, nunca panic.
pub fn spork_write_json(path: &SporkValue, data: &SporkValue) -> SporkValue {
    let json = spork_to_json_str(data);
    match std::fs::write(spork_to_str(path), json) {
        Ok(_)  => SporkValue::Bool(true),
        Err(e) => { eprintln!("[Spork] write_json error: {}", e); SporkValue::Bool(false) }
    }
}

pub fn spork_read_json(path: &SporkValue) -> SporkValue {
    match std::fs::read_to_string(spork_to_str(path)) {
        Ok(s)  => spork_parse_json_str(&s),
        Err(e) => { eprintln!("[Spork] read_json error: {}", e); SporkValue::Nil }
    }
}

// spork_to_csv / spork_from_csv — array de hashes <-> texto CSV.
// El encabezado sale de las claves del PRIMER hash del array; cada fila
// siguiente busca sus valores POR CLAVE (hb.get(k)), no por posición de
// iteración — así todas las filas quedan alineadas a las mismas columnas
// aunque hashes distintos iteren en órdenes distintos.
//
// OJO — limitación real, no solo de esta función: SporkValue::Hash es un
// std::collections::HashMap, que NO garantiza orden de iteración (usa un
// seed aleatorio por proceso). Esto significa que el ORDEN de las
// columnas del encabezado (y, por la misma razón, el orden de claves que
// ya imprime to_json) puede no coincidir siempre con el orden en que se
// escribieron en el .spk — es consistente DENTRO de una misma corrida
// (encabezado y filas usan las mismas claves), pero no está garantizado
// entre corridas distintas del binario. Si hace falta orden estable de
// verdad, la solución de fondo es cambiar Hash a un mapa que preserve
// orden de inserción (p.ej. IndexMap), lo cual toca muchos sitios de
// runtime.rs — avisar si eso hace falta.
//
// from_csv es deliberadamente simple (split por ',', sin soporte de
// comillas/escapes de CSV con comas embebidas) — mismo criterio de
// simplicidad que ya usa spork_parse_json_str. Los valores que parsean
// como número se guardan como Num; el resto, como Str.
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
        let mut map: std::collections::HashMap<String, SporkValue> = std::collections::HashMap::new();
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



/// Divide un string JSON por un separador respetando nesting de {}, [] y strings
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

// ── HTTP — spork_http_get / fetch_all_encoding / etc. ────────────────────────
// Solo se compila si el feature "http" está activo en Cargo.toml.
// Implementación síncrona con ureq (feature = "charset").
#[cfg(feature = "http")]
mod http_impl {
use super::*;
use super::SporkValue;
// ureq decodifica automáticamente el charset del Content-Type cuando
// se usa la feature "charset", que envuelve encoding_rs internamente.
// No necesita tokio ni async runtime.

/// GET síncrono — devuelve el body como string (UTF-8 o charset del header)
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

/// POST JSON síncrono — body puede ser Hash (se serializa) o Str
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
        Err(e) => { eprintln!("spork_http_post error: {e}"); SporkValue::Nil }
    }
}

/// HEAD — devuelve hash con los headers de respuesta
pub fn spork_http_head(url: &SporkValue) -> SporkValue {
    let url_s = spork_to_str(url);
    match ureq::head(&url_s).call() {
        Ok(resp) => {
            let mut headers: HashMap<String, SporkValue> = HashMap::new();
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

/// GET + parse JSON
pub fn spork_fetch_json(url: &SporkValue) -> SporkValue {
    let raw = spork_http_get(url);
    match &raw {
        SporkValue::Str(s) => spork_parse_json_str(s),
        _                  => SporkValue::Nil,
    }
}

/// GET con encoding explícito.
/// enc = "auto" → usar charset del Content-Type header.
/// ureq con feature "charset" ya decodifica automáticamente,
/// pero si se pide "ISO-8859-1" forzamos la redecodificación.
pub fn spork_fetch_encoding(url: &SporkValue, enc: &SporkValue) -> SporkValue {
    let url_s = spork_to_str(url);
    let enc_s = spork_to_str(enc).to_uppercase();
    match ureq::get(&url_s).call() {
        Ok(resp) => {
            if enc_s == "AUTO" || enc_s == "UTF-8" || enc_s == "UTF8" {
                // ureq con feature charset decodifica solo
                match resp.into_string() {
                    Ok(s)  => SporkValue::Str(s),
                    Err(e) => { eprintln!("spork_fetch_encoding read: {e}"); SporkValue::Nil }
                }
            } else {
                // Leer bytes crudos y decodificar manualmente
                // Latin-1/ISO-8859-x: cada byte es directamente el codepoint Unicode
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

/// GET paralelo (hilos) de una lista de URLs — devuelve Array de strings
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

/// GET paralelo + parse JSON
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

/// GET paralelo con encoding — igual que fetch_all pero con decodificación charset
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
                        let _label = enc_clone.replace("ISO-", "ISO_").replace("WINDOWS-", "windows-");
                        // Latin-1/ISO-8859-x: cada byte mapea directo a Unicode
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

// Re-exportar las funciones HTTP cuando el feature está activo.
// #[allow(unused_imports)]: cuáles de estas funciones se usan depende del
// .spk del usuario (p.ej. un .spk que solo llama a http_get() no usa
// spork_http_post/spork_fetch_*/etc.) — todas deben quedar re-exportadas
// y disponibles igualmente, el warning es esperado y no indica un problema.
#[cfg(feature = "http")]
#[allow(unused_imports)]
pub use http_impl::{
    spork_http_get,
    spork_http_post,
    spork_http_head,
    spork_fetch_json,
    spork_fetch_encoding,
    spork_fetch_all,
    spork_fetch_all_json,
    spork_fetch_all_encoding,
};

// Stubs vacíos cuando NO hay feature "http" — evitan errores de símbolo no encontrado
// si el emitter genera una llamada HTTP (no debería, pero como salvaguarda)
#[cfg(not(feature = "http"))]
pub fn spork_http_get(_: &SporkValue) -> SporkValue { eprintln!("http feature not enabled"); SporkValue::Nil }
#[cfg(not(feature = "http"))]
pub fn spork_http_post(_: &SporkValue, _: &SporkValue) -> SporkValue { SporkValue::Nil }
#[cfg(not(feature = "http"))]
pub fn spork_http_head(_: &SporkValue) -> SporkValue { SporkValue::Nil }
#[cfg(not(feature = "http"))]
pub fn spork_fetch_json(_: &SporkValue) -> SporkValue { SporkValue::Nil }
#[cfg(not(feature = "http"))]
pub fn spork_fetch_encoding(_: &SporkValue, _: &SporkValue) -> SporkValue { SporkValue::Nil }
#[cfg(not(feature = "http"))]
pub fn spork_fetch_all(_: &SporkValue) -> SporkValue { SporkValue::Nil }
#[cfg(not(feature = "http"))]
pub fn spork_fetch_all_json(_: &SporkValue) -> SporkValue { SporkValue::Nil }
#[cfg(not(feature = "http"))]
pub fn spork_fetch_all_encoding(_: &SporkValue, _: &SporkValue) -> SporkValue { SporkValue::Nil }

// ── XML — spork_xml_tag / spork_xml_section ──────────────────────────────────
// Equivalentes nativos de las funciones xml_tag()/xml_section() del prelude
// JS/Bun (prelude.ts). Misma semántica exacta, replicada sin regex (el crate
// `regex` no es dependencia del proyecto) usando búsqueda manual de substrings,
// en el mismo estilo que json_split() en prelude_patch.rs. No dependen del
// feature "http": son funciones de texto puro, útiles incluso sin red (p.ej.
// sobre un XML ya leído de disco o recibido por otro medio).

/// Busca la primera apertura `<tag` (con posibles atributos) seguida de su
/// cierre `>` dentro de `s`, a partir de `from`. Devuelve
/// (inicio_de_"<tag", inicio_de_contenido_tras_">") o None si no se
/// encuentra una apertura válida. "Apertura válida" excluye auto-cierre
/// `<tag/>` y exige que tras `<tag` venga inmediatamente un espacio o `>`
/// (para no matchear `<tagextra>` cuando se busca `tag`).
fn xml_find_open(s: &str, tag: &str, from: usize) -> Option<(usize, usize)> {
    let bytes = s.as_bytes();
    let needle = format!("<{}", tag);
    let mut search_from = from;
    loop {
        let rel = s.get(search_from..)?.find(&needle)?;
        let open_start = search_from + rel;
        let after = open_start + needle.len();
        // Carácter inmediatamente después de "<tag": debe ser espacio, '>' o
        // fin de attrs — si es otro carácter alfanumérico/'_' es un tag
        // distinto que empieza igual (ej. buscar "dia" y encontrar "diario").
        match bytes.get(after) {
            Some(b' ') | Some(b'\t') | Some(b'\n') | Some(b'\r') | Some(b'>') => {
                // Avanzar hasta el '>' de cierre de la apertura (saltando
                // comillas de atributos, por si contienen '>' literal)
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
                if i >= bytes.len() { return None; } // tag mal formado, sin '>'
                return Some((open_start, i + 1));
            }
            _ => { search_from = after; continue; }
        }
    }
}

/// Busca `</tag>` a partir de `from`. Devuelve el índice de inicio de `</tag>`.
fn xml_find_close(s: &str, tag: &str, from: usize) -> Option<usize> {
    let needle = format!("</{}>", tag);
    s.get(from..)?.find(&needle).map(|rel| from + rel)
}

/// xml_tag(texto, tag) — extrae el contenido de texto del PRIMER `<tag>...</tag>`
/// encontrado (sin incluir los tags), recortando espacios. Si no hay match
/// devuelve "N/A", igual que la versión JS del prelude.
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

/// xml_section(texto, tag) — extrae el bloque `<tag>...</tag>` COMPLETO (con
/// las etiquetas incluidas, sin trim) como substring. Útil para acotar el
/// contexto de búsqueda antes de llamar a xml_tag y evitar ambigüedad cuando
/// el mismo nombre de tag se repite en distintas secciones del XML (p.ej.
/// `<icono>` dentro de `<dia>` y también dentro de `<hora>`):
///   d = xml_section(xml, "dia"); xml_tag(d, "icono")
/// Si no hay match devuelve "" (string vacío), igual que la versión JS.
pub fn spork_xml_section(text: &SporkValue, tag: &SporkValue) -> SporkValue {
    let s = spork_to_str(text);
    let t = spork_to_str(tag);
    if let Some((open_start, content_start)) = xml_find_open(&s, &t, 0) {
        if let Some(close_start) = xml_find_close(&s, &t, content_start) {
            let close_end = close_start + 3 + t.len(); // "</" + tag + ">"
            if close_end <= s.len() {
                return SporkValue::Str(s[open_start..close_end].to_string());
            }
        }
    }
    SporkValue::Str(String::new())
}

// ── Matrices ──────────────────────────────────────────────────────────────────
// Representación: una matriz es un SporkValue::Array cuyos elementos son a su
// vez SporkValue::Array (filas). No hay tipo dedicado — mismo enfoque que el
// lado JS, donde una matriz es simplemente number[][] sin wrapper.
//
// Sin validación de dimensiones (igual que prelude.ts): si las filas no
// casan, el resultado puede contener menos elementos de los esperados en vez
// de paniquear — paridad de comportamiento con el original, no una mejora.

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
            let ra = mat_row(a, i);
            let rb = mat_row(b, i);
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
            let ra = mat_row(a, i);
            let rb = mat_row(b, i);
            let cols = ra.borrow().len();
            let diffed: Vec<SporkValue> = (0..cols).map(|j| SporkValue::Num(
                spork_to_num(&ra.borrow()[j]) - spork_to_num(&rb.borrow()[j])
            )).collect();
            SporkValue::Array(Rc::new(RefCell::new(diffed)))
        }).collect()
    )))
}

pub fn spork_mat_mul(a: &SporkValue, b: &SporkValue) -> SporkValue {
    // (a es R×K) × (b es K×C) → R×C — mismo algoritmo O(n³) que mat_mul en JS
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
                    let aik = spork_to_num(&ra.borrow()[k]);
                    let bkj = spork_to_num(&rb.borrow()[j]);
                    sum += aik * bkj;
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
                let row = mat_row(m, i);
                let val = row.borrow()[j].clone();
                val
            }).collect();
            SporkValue::Array(Rc::new(RefCell::new(col)))
        }).collect()
    )))
}

pub fn spork_mat_rows(m: &SporkValue) -> SporkValue {
    SporkValue::Num(mat_n_rows(m) as f64)
}

pub fn spork_mat_cols(m: &SporkValue) -> SporkValue {
    SporkValue::Num(mat_n_cols(m) as f64)
}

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
        let row = mat_row(m, i);
        sum += spork_to_num(&row.borrow()[i]);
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
// Representación: SporkValue::Hash con claves "re"/"im" (f64 envueltos en
// SporkValue::Num) — mismo shape que el objeto {re, im} del lado JS. No se
// introduce una variante Complex en el enum para no tocar runtime.rs ni
// arriesgar romper otros emitters que dependen de la forma actual de
// SporkValue.

fn complex_part(c: &SporkValue, key: &str) -> f64 {
    if let SporkValue::Hash(h) = c {
        if let Some(v) = h.borrow().get(key) {
            return spork_to_num(v);
        }
    }
    // Igual que el lado JS (__b.re ?? __b): si no es un hash con re/im,
    // tratar el valor como un real puro (im = 0).
    if key == "re" { spork_to_num(c) } else { 0.0 }
}

fn make_complex(re: f64, im: f64) -> SporkValue {
    let mut map = HashMap::new();
    map.insert("re".to_string(), SporkValue::Num(re));
    map.insert("im".to_string(), SporkValue::Num(im));
    SporkValue::Hash(Rc::new(RefCell::new(map)))
}

pub fn spork_complex(re: &SporkValue, im: &SporkValue) -> SporkValue {
    make_complex(spork_to_num(re), spork_to_num(im))
}

pub fn spork_cpow(base: &SporkValue, exp: &SporkValue) -> SporkValue {
    // Misma fórmula que cpow en JS: polar form, redondeado a 1e14 para
    // evitar ruido de coma flotante en resultados que deberían ser enteros.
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
    // Igual que fmt_c en JS: redondea a 1e10, formatea "re + imi",
    // y normaliza "+ -" → "- " para negativos (evita "3 + -2i").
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
// band/bor/bxor/shl/shr ya existen en runtime.rs (spork_band, spork_bor,
// spork_bxor, spork_shl, spork_shr) — solo falta el mapping en
// emitter_rs.ts de los nombres Spork (bit_and, bit_or, bit_xor) a esos.
// spork_bit_not no tenía equivalente previo:

pub fn spork_bit_not(a: &SporkValue) -> SporkValue {
    SporkValue::Num((!(spork_to_num(a) as i64)) as f64)
}

// ── Predicados numéricos ────────────────────────────────────────────────────────

pub fn spork_is_nan_q(v: &SporkValue) -> SporkValue {
    SporkValue::Bool(spork_to_num(v).is_nan())
}
pub fn spork_is_inf_q(v: &SporkValue) -> SporkValue {
    // Igual que JS: !isFinite && !isNaN — Infinity/-Infinity, no NaN
    let n = spork_to_num(v);
    SporkValue::Bool(n.is_infinite())
}
pub fn spork_is_finite_q(v: &SporkValue) -> SporkValue {
    SporkValue::Bool(spork_to_num(v).is_finite())
}
pub fn spork_is_nil(v: &SporkValue) -> SporkValue {
    SporkValue::Bool(matches!(v, SporkValue::Nil))
}

// ── Array utils ───────────────────────────────────────────────────────────────

pub fn spork_size(v: &SporkValue) -> SporkValue {
    // Igual que JS: cuenta solo elementos no-nil, no la longitud bruta del array
    if let SporkValue::Array(a) = v {
        SporkValue::Num(a.borrow().iter().filter(|x| !matches!(x, SporkValue::Nil)).count() as f64)
    } else {
        SporkValue::Num(0.0)
    }
}

pub fn spork_arr_index_of(arr_v: &SporkValue, target: &SporkValue) -> SporkValue {
    // NOTA: nombre distinto de spork_index (runtime.rs) a propósito — esa
    // función resuelve obj[key] genérico (IndexAccess del lenguaje), esta
    // es Array.indexOf del prelude (busca la posición de un valor).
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
    // sorted(a, b, c, ...) ordena la LISTA DE ARGUMENTOS, no un array recibido
    // como único parámetro — mismo comportamiento que el lado JS.
    let mut v: Vec<SporkValue> = args.to_vec();
    v.sort_by(|a, b| {
        // Comparación numérica si ambos son numéricos, si no por string —
        // igual al operador "<"/">" laxo de JS usado en el comparador original.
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
    let mut map = HashMap::new();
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
    let mut map = HashMap::new();
    if let SporkValue::Hash(src) = h {
        for (k, v) in src.borrow().iter() {
            if !exclude.contains(k) { map.insert(k.clone(), v.clone()); }
        }
    }
    SporkValue::Hash(Rc::new(RefCell::new(map)))
}

pub fn spork_assoc(h: &SporkValue, key: &SporkValue, val: &SporkValue) -> SporkValue {
    let mut map = HashMap::new();
    if let SporkValue::Hash(src) = h {
        for (k, v) in src.borrow().iter() { map.insert(k.clone(), v.clone()); }
    }
    map.insert(spork_to_str(key), val.clone());
    SporkValue::Hash(Rc::new(RefCell::new(map)))
}

pub fn spork_dissoc(h: &SporkValue, key: &SporkValue) -> SporkValue {
    let target = spork_to_str(key);
    let mut map = HashMap::new();
    if let SporkValue::Hash(src) = h {
        for (k, v) in src.borrow().iter() {
            if k != &target { map.insert(k.clone(), v.clone()); }
        }
    }
    SporkValue::Hash(Rc::new(RefCell::new(map)))
}

pub fn spork_merge_b(a: &SporkValue, b: &SporkValue) -> SporkValue {
    // Igual que Object.assign: b pisa las claves de a
    let mut map = HashMap::new();
    if let SporkValue::Hash(ha) = a { for (k, v) in ha.borrow().iter() { map.insert(k.clone(), v.clone()); } }
    if let SporkValue::Hash(hb) = b { for (k, v) in hb.borrow().iter() { map.insert(k.clone(), v.clone()); } }
    SporkValue::Hash(Rc::new(RefCell::new(map)))
}

pub fn spork_deep_merge(a: &SporkValue, b: &SporkValue) -> SporkValue {
    // El original JS hace Object.assign superficial (no merge recursivo real,
    // a pesar del nombre) — se mantiene la misma semántica, no la "correcta".
    spork_merge_b(a, b)
}

pub fn spork_transform_keys(h: &SporkValue, f: &SporkValue) -> SporkValue {
    let mut map = HashMap::new();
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
    let mut map = HashMap::new();
    if let SporkValue::Hash(src) = h {
        for (k, v) in src.borrow().iter() {
            let out_key = if k == &old_s { new_s.clone() } else { k.clone() };
            map.insert(out_key, v.clone());
        }
    }
    SporkValue::Hash(Rc::new(RefCell::new(map)))
}

pub fn spork_deep_get(v: &SporkValue, path: &SporkValue) -> SporkValue {
    // path: "a.b.c" — recorre Hash anidados separando por '.'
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
    // Reconstruye una copia profunda con el valor en path establecido — igual
    // que el original JS (no muta v, devuelve una copia con el cambio).
    // El String debe vivir en variable con nombre propio antes del slice:
    // dejarlo como temporal inline libera el String al final de la statement
    // mientras `keys` todavía lo referencia ("temporary value dropped while
    // borrowed" — confirmado por cargo en pruebas reales).
    let path_str = spork_to_str(path);
    let keys: Vec<&str> = path_str.split('.').collect();
    fn set_rec(v: &SporkValue, keys: &[&str], val: &SporkValue) -> SporkValue {
        if keys.is_empty() { return val.clone(); }
        let mut map = HashMap::new();
        if let SporkValue::Hash(h) = v {
            for (k, vv) in h.borrow().iter() { map.insert(k.clone(), vv.clone()); }
        }
        let child = map.get(keys[0]).cloned().unwrap_or(SporkValue::Nil);
        map.insert(keys[0].to_string(), set_rec(&child, &keys[1..], val));
        SporkValue::Hash(Rc::new(RefCell::new(map)))
    }
    set_rec(v, &keys, val)
}

pub fn spork_from_json_ht(s: &SporkValue) -> SporkValue {
    // spork_parse_json está definida en este mismo prelude.rs (línea ~1240).
    // NO usar spork_from_json — esa función vive en runtime.rs y depende de
    // que el usuario la tenga marcada `pub`; spork_parse_json es la opción
    // segura porque está garantizada en este archivo, sin depender de la
    // versión de runtime.rs del proyecto destino.
    spork_parse_json(s)
}

// ── Strings adicionales ──────────────────────────────────────────────────────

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
    // Reemplaza "{0}", "{1}"... con cada arg, igual que format/sprintf en JS
    let mut s = spork_to_str(fmt);
    for (i, v) in args.iter().enumerate() {
        s = s.replace(&format!("{{{}}}", i), &spork_to_str(v));
    }
    SporkValue::Str(s)
}

pub fn spork_sprintf(fmt: &SporkValue, args: &[SporkValue]) -> SporkValue {
    spork_format(fmt, args)
}

// ── Debug / consola ───────────────────────────────────────────────────────────

pub fn spork_debug(v: &SporkValue) {
    eprintln!("{}", spork_to_str(v));
}

pub fn spork_verbose(v: &SporkValue) {
    eprintln!("[verbose] {}", spork_to_str(v));
}

pub fn spork_cls() {
    // Mismo código de escape ANSI que el original JS (\x1Bc = reset terminal)
    print!("\x1Bc");
}

// ── Closures de orden superior ───────────────────────────────────────────────
// Requieren SporkValue::Func — ya soportado por el runtime (closures Rust
// dinámicos vía Rc<RefCell<dyn FnMut(Vec<SporkValue>) -> SporkValue>>).

// spork_call ya existe en runtime.rs (use crate::runtime::* lo trae al scope) —
// no se redefine aquí para evitar colisión de símbolos.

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
    // NOTA: nombre distinto de spork_pipe (runtime.rs, operador binario `|`)
    // a propósito — esta es la función variádica compose(f,g,h) del prelude.
    // compose(f,g,h)(x) = f(g(h(x))) — orden inverso de aplicación, mismo que JS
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
    // NOTA: nombre distinto de spork_pipe (runtime.rs, operador binario `|`)
    // a propósito — esta es la función variádica pipe(f,g,h) del prelude.
    // pipe(f,g,h)(x) = h(g(f(x))) — orden de aplicación izquierda a derecha
    SporkValue::Func(Rc::new(RefCell::new(move |args: Vec<SporkValue>| {
        let mut iter = fns.iter();
        let first = match iter.next() {
            Some(f) => spork_call(f, args),
            None => return SporkValue::Nil,
        };
        iter.fold(first, |acc, f| spork_call(f, vec![acc]))
    })))
}

// ── each_with_index / each_slice / group_by_key / reduce_compat ──────────────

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
    let mut map = HashMap::new();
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

// ── Filesystem adicional ────────────────────────────────────────────────────────
// Mismo patrón que spork_f_read/spork_f_write/spork_mkdir ya existentes:
// match Ok/Err con eprintln en el error y un valor de fallback razonable.

pub fn spork_f_copy(from: &SporkValue, to: &SporkValue) -> SporkValue {
    match std::fs::copy(spork_to_str(from), spork_to_str(to)) {
        Ok(_)  => SporkValue::Bool(true),
        Err(e) => { eprintln!("[Spork] f_copy error: {}", e); SporkValue::Bool(false) }
    }
}

pub fn spork_f_move(from: &SporkValue, to: &SporkValue) -> SporkValue {
    match std::fs::rename(spork_to_str(from), spork_to_str(to)) {
        Ok(_)  => SporkValue::Bool(true),
        Err(e) => { eprintln!("[Spork] f_move error: {}", e); SporkValue::Bool(false) }
    }
}

pub fn spork_f_rename(path: &SporkValue, new_name: &SporkValue) -> SporkValue {
    // Igual que el original JS: renombra dentro del MISMO directorio del path dado
    let p = std::path::PathBuf::from(spork_to_str(path));
    let dest = p.with_file_name(spork_to_str(new_name));
    match std::fs::rename(&p, &dest) {
        Ok(_)  => SporkValue::Bool(true),
        Err(e) => { eprintln!("[Spork] f_rename error: {}", e); SporkValue::Bool(false) }
    }
}

pub fn spork_f_delete(path: &SporkValue) -> SporkValue {
    match std::fs::remove_file(spork_to_str(path)) {
        Ok(_)  => SporkValue::Bool(true),
        Err(e) => { eprintln!("[Spork] f_delete error: {}", e); SporkValue::Bool(false) }
    }
}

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

pub fn spork_deltree(path: &SporkValue) -> SporkValue {
    match std::fs::remove_dir_all(spork_to_str(path)) {
        Ok(_)  => SporkValue::Bool(true),
        Err(e) => { eprintln!("[Spork] deltree error: {}", e); SporkValue::Bool(false) }
    }
}

pub fn spork_dir_exists_q(path: &SporkValue) -> SporkValue {
    SporkValue::Bool(std::path::Path::new(&spork_to_str(path)).is_dir())
}

pub fn spork_dir_move_q(from: &SporkValue, to: &SporkValue) -> SporkValue {
    match std::fs::rename(spork_to_str(from), spork_to_str(to)) {
        Ok(_)  => SporkValue::Bool(true),
        Err(_) => SporkValue::Bool(false),
    }
}

pub fn spork_file_exists_q(path: &SporkValue) -> SporkValue {
    // Alias de spork_f_exists_q — "file_exists_q" es el nombre real en
    // prelude.ts; f_exists_q solo existía como nombre interno alternativo.
    SporkValue::Bool(std::path::Path::new(&spork_to_str(path)).is_file())
}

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

// ── Path utils ────────────────────────────────────────────────────────────────

pub fn spork_path_join(a: &SporkValue, b: &SporkValue) -> SporkValue {
    let joined = std::path::Path::new(&spork_to_str(a)).join(spork_to_str(b));
    SporkValue::Str(joined.to_string_lossy().to_string())
}

pub fn spork_path_dir(p: &SporkValue) -> SporkValue {
    let p_str = spork_to_str(p);
    let path = std::path::Path::new(&p_str);
    SporkValue::Str(path.parent().map(|x| x.to_string_lossy().to_string()).unwrap_or_default())
}

pub fn spork_path_base(p: &SporkValue) -> SporkValue {
    let p_str = spork_to_str(p);
    let path = std::path::Path::new(&p_str);
    SporkValue::Str(path.file_name().map(|x| x.to_string_lossy().to_string()).unwrap_or_default())
}

pub fn spork_path_ext(p: &SporkValue) -> SporkValue {
    let p_str = spork_to_str(p);
    let path = std::path::Path::new(&p_str);
    SporkValue::Str(path.extension().map(|x| format!(".{}", x.to_string_lossy())).unwrap_or_default())
}

pub fn spork_path_stem(p: &SporkValue) -> SporkValue {
    let p_str = spork_to_str(p);
    let path = std::path::Path::new(&p_str);
    SporkValue::Str(path.file_stem().map(|x| x.to_string_lossy().to_string()).unwrap_or_default())
}

pub fn spork_path_abs(p: &SporkValue) -> SporkValue {
    match std::fs::canonicalize(spork_to_str(p)) {
        Ok(abs) => SporkValue::Str(abs.to_string_lossy().to_string()),
        Err(_)  => {
            // canonicalize falla si el path no existe — fallback a join con cwd,
            // igual de "best effort" que path.resolve() de Node en ese caso.
            let cwd = std::env::current_dir().unwrap_or_default();
            SporkValue::Str(cwd.join(spork_to_str(p)).to_string_lossy().to_string())
        }
    }
}

pub fn spork_path_relative(from: &SporkValue, to: &SporkValue) -> SporkValue {
    let from_str = spork_to_str(from);
    let to_str   = spork_to_str(to);
    let from_p = std::path::Path::new(&from_str);
    let to_p   = std::path::Path::new(&to_str);
    match to_p.strip_prefix(from_p) {
        Ok(rel) => SporkValue::Str(rel.to_string_lossy().to_string()),
        Err(_)  => SporkValue::Str(spork_to_str(to)), // sin prefijo común — devolver tal cual, best effort
    }
}

pub fn spork_cd(path: &SporkValue) -> SporkValue {
    match std::env::set_current_dir(spork_to_str(path)) {
        Ok(_)  => SporkValue::Bool(true),
        Err(e) => { eprintln!("[Spork] cd error: {}", e); SporkValue::Bool(false) }
    }
}

pub fn spork_script_dir() -> SporkValue {
    // Sin equivalente directo a import.meta.dir de Bun — usa el directorio
    // del ejecutable actual como aproximación más cercana en un binario nativo.
    match std::env::current_exe() {
        Ok(exe) => SporkValue::Str(
            exe.parent().map(|p| p.to_string_lossy().to_string()).unwrap_or_default()
        ),
        Err(_) => SporkValue::Nil,
    }
}

// ── spork_to_array ────────────────────────────────────────────────────────────
// Devuelve el Rc<RefCell<Vec>> interior de un Array sin clonar el Vec.
// Usado por sqlite.spk y cualquier lib que necesite iterar parámetros.
// Si el valor no es Array, lo envuelve en un Vec de un elemento.
pub fn spork_to_array(v: &SporkValue) -> Rc<RefCell<Vec<SporkValue>>> {
    match v {
        SporkValue::Array(a) => a.clone(),
        _ => Rc::new(RefCell::new(vec![v.clone()])),
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// Arrays de primitivos nativos — conversiones de frontera (Fase 1)
// num_array → Vec<f64>  ·  int_array → Vec<i64>  ↔  SporkValue::Array
// Rc, RefCell y spork_to_num ya están importados arriba (no re-importar).
// ═══════════════════════════════════════════════════════════════════════════

/// SporkValue::Array → Vec<f64> nativo (cada elemento vía spork_to_num).
pub fn spork_to_f64_vec(v: &SporkValue) -> Vec<f64> {
    match v {
        SporkValue::Array(a) => a.borrow().iter().map(spork_to_num).collect(),
        SporkValue::Num(n)   => vec![*n],
        _ => Vec::new(),
    }
}

/// SporkValue::Array → Vec<i64> nativo (trunca los f64 hacia cero).
pub fn spork_to_i64_vec(v: &SporkValue) -> Vec<i64> {
    match v {
        SporkValue::Array(a) => a.borrow().iter().map(|e| spork_to_num(e) as i64).collect(),
        SporkValue::Num(n)   => vec![*n as i64],
        _ => Vec::new(),
    }
}

/// Vec<f64> → SporkValue::Array (toma el Vec por valor; clonar antes si se reutiliza).
pub fn spork_f64_vec_to_value(v: Vec<f64>) -> SporkValue {
    SporkValue::Array(Rc::new(RefCell::new(
        v.into_iter().map(SporkValue::Num).collect()
    )))
}

/// Vec<i64> → SporkValue::Array (i64 → Num como f64).
pub fn spork_i64_vec_to_value(v: Vec<i64>) -> SporkValue {
    SporkValue::Array(Rc::new(RefCell::new(
        v.into_iter().map(|n| SporkValue::Num(n as f64)).collect()
    )))
}
