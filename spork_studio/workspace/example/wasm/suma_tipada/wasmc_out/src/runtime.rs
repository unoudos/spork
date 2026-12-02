// runtime.rs — SporkValue: el tipo dinámico universal de Spork en Rust
//
// Cada variable Spork se envuelve en Rc<SporkValue>.
// Rc (reference counting) evita pelear con el borrow checker
// y da GC automático para el 99% de los casos de uso.
// RefCell da mutabilidad interior para arrays y hashes.

use std::cell::RefCell;
use std::fmt;
use std::rc::Rc;

// ── SporkHash — mapa de Spork que preserva el orden de inserción ─────────────
//
// std::collections::HashMap NO garantiza orden de iteración. SporkValue::Hash
// lo usaba directamente, lo que rompía zip_hash (y cualquier otro código que
// dependiera del orden de un hash de usuario): zip_hash(["a","b","c"],[1,2,3])
// debía devolver {"a":1,"b":2,"c":3} en ese orden, pero el HashMap de Rust lo
// reordenaba de forma no determinista. SporkHash es un wrapper mínimo sobre
// Vec<(String, SporkValue)> con la misma API que se usaba de HashMap en todo
// el runtime (new/insert/get/remove/contains_key/keys/values/iter/len/
// is_empty/entry().or_insert_with()), para que el cambio de tipo en las
// llamadas existentes sea prácticamente un find-and-replace.
#[derive(Clone, Default)]
pub struct SporkHash {
    entries: Vec<(String, SporkValue)>,
    // Índice clave → posición: solo en hashes grandes (> 8 claves); en los pequeños la búsqueda lineal es más rápida.
    index: Option<std::collections::HashMap<String, usize>>,
}

const SPORK_HASH_INDEX_MIN: usize = 8;

impl SporkHash {
    pub fn new() -> Self { SporkHash { entries: Vec::new(), index: None } }

    #[inline]
    fn pos(&self, key: &str) -> Option<usize> {
        match &self.index {
            Some(ix) => ix.get(key).copied(),
            None => self.entries.iter().position(|(k, _)| k == key),
        }
    }

    fn push_new(&mut self, key: String, val: SporkValue) {
        if let Some(ix) = &mut self.index { ix.insert(key.clone(), self.entries.len()); }
        self.entries.push((key, val));
        if self.index.is_none() && self.entries.len() > SPORK_HASH_INDEX_MIN {
            self.index = Some(self.entries.iter().enumerate().map(|(i, (k, _))| (k.clone(), i)).collect());
        }
    }

    pub fn insert(&mut self, key: String, val: SporkValue) -> Option<SporkValue> {
        if let Some(i) = self.pos(&key) {
            Some(std::mem::replace(&mut self.entries[i].1, val))
        } else {
            self.push_new(key, val);
            None
        }
    }

    pub fn get(&self, key: &str) -> Option<&SporkValue> {
        self.pos(key).map(|i| &self.entries[i].1)
    }

    pub fn remove(&mut self, key: &str) -> Option<SporkValue> {
        let pos = self.pos(key)?;
        let v = self.entries.remove(pos).1;
        if self.index.is_some() {   // las posiciones posteriores se desplazan: se reconstruye (o se descarta si ya es pequeño)
            self.index = if self.entries.len() > SPORK_HASH_INDEX_MIN { Some(self.entries.iter().enumerate().map(|(i, (k, _))| (k.clone(), i)).collect()) } else { None };
        }
        Some(v)
    }

    pub fn contains_key(&self, key: &str) -> bool {
        self.pos(key).is_some()
    }

    pub fn keys(&self) -> impl Iterator<Item = &String> {
        self.entries.iter().map(|(k, _)| k)
    }

    pub fn values(&self) -> impl Iterator<Item = &SporkValue> {
        self.entries.iter().map(|(_, v)| v)
    }

    pub fn iter(&self) -> impl Iterator<Item = (&String, &SporkValue)> {
        self.entries.iter().map(|(k, v)| (k, v))
    }

    pub fn len(&self) -> usize { self.entries.len() }
    pub fn is_empty(&self) -> bool { self.entries.is_empty() }

    pub fn entry(&mut self, key: String) -> SporkHashEntry<'_> {
        SporkHashEntry { map: self, key }
    }
}

pub struct SporkHashEntry<'a> { map: &'a mut SporkHash, key: String }
impl<'a> SporkHashEntry<'a> {
    pub fn or_insert_with<F: FnOnce() -> SporkValue>(self, f: F) -> &'a mut SporkValue {
        if !self.map.contains_key(&self.key) {
            let v = f();
            self.map.push_new(self.key.clone(), v);
        }
        let idx = self.map.pos(&self.key).unwrap();
        &mut self.map.entries[idx].1
    }
}

impl fmt::Debug for SporkHash {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_map().entries(self.entries.iter().map(|(k, v)| (k, v))).finish()
    }
}

impl IntoIterator for SporkHash {
    type Item = (String, SporkValue);
    type IntoIter = std::vec::IntoIter<(String, SporkValue)>;
    fn into_iter(self) -> Self::IntoIter { self.entries.into_iter() }
}

impl Extend<(String, SporkValue)> for SporkHash {
    fn extend<T: IntoIterator<Item = (String, SporkValue)>>(&mut self, iter: T) {
        for (k, v) in iter { self.insert(k, v); }
    }
}

impl FromIterator<(String, SporkValue)> for SporkHash {
    fn from_iter<T: IntoIterator<Item = (String, SporkValue)>>(iter: T) -> Self {
        let mut m = SporkHash::new();
        for (k, v) in iter { m.insert(k, v); }
        m
    }
}

impl<const N: usize> From<[(String, SporkValue); N]> for SporkHash {
    fn from(arr: [(String, SporkValue); N]) -> Self {
        SporkHash::from_iter(arr)
    }
}

// ── Tipo principal ────────────────────────────────────────────────────────────

#[derive(Clone)]
pub enum SporkValue {
    Num(f64),
    Str(String),
    Bool(bool),
    Nil,
    Array(Rc<RefCell<Vec<SporkValue>>>),
    Hash(Rc<RefCell<SporkHash>>),
    // Funciones: Box<dyn Fn> con Rc para que sean clonables
    Func(Rc<RefCell<dyn FnMut(Vec<SporkValue>) -> SporkValue>>),
    // Entero de 128 bits (bigint/int64/long en Spork) — cubre 2^127
    BigInt(i128),
    // Instancia de un `struct` de Spork: objeto Rust nativo (campos Cell/RefCell), compartido por referencia
    Obj(Rc<dyn SporkObj>),
}

/// Contrato de los structs generados: acceso dinámico por nombre (para el código sin tipos) y como `Any` (para el acceso nativo).
pub trait SporkObj {
    fn type_name(&self) -> &'static str;
    fn get(&self, f: &str) -> SporkValue;
    fn set(&self, f: &str, v: SporkValue);
    fn to_hash(&self) -> SporkHash;
    fn as_any(&self) -> &dyn std::any::Any;
}

/// Instantánea en SporkHash de un Obj (para operaciones de solo lectura: json, keys, display…).
pub fn spork_obj_hash(o: &Rc<dyn SporkObj>) -> SporkValue { SporkValue::Hash(Rc::new(RefCell::new(o.to_hash()))) }

/// Normaliza un valor para las funciones que solo conocen Hash: un Obj pasa a su instantánea Hash.
pub fn spork_norm(v: &SporkValue) -> SporkValue {
    match v { SporkValue::Obj(o) => spork_obj_hash(o), _ => v.clone() }
}

// Debug manual necesario porque Fn no implementa Debug
impl fmt::Debug for SporkValue {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            SporkValue::Num(n)   => write!(f, "Num({n})"),
            SporkValue::Str(s)   => write!(f, "Str({s:?})"),
            SporkValue::Bool(b)  => write!(f, "Bool({b})"),
            SporkValue::Nil      => write!(f, "Nil"),
            SporkValue::BigInt(n)=> write!(f, "BigInt({n})"),
            SporkValue::Array(a) => write!(f, "Array({:?})", a.borrow()),
            SporkValue::Hash(h)  => write!(f, "Hash({:?})", h.borrow()),
            SporkValue::Func(_)  => write!(f, "Func(<fn>)"),
            SporkValue::Obj(o)   => write!(f, "{}({:?})", o.type_name(), o.to_hash()),
        }
    }
}

impl SporkValue {
    pub fn num(n: f64) -> Rc<Self> { Rc::new(SporkValue::Num(n)) }
    pub fn str(s: impl Into<String>) -> Rc<Self> { Rc::new(SporkValue::Str(s.into())) }
    pub fn bool(b: bool) -> Rc<Self> { Rc::new(SporkValue::Bool(b)) }
    pub fn nil() -> Rc<Self> { Rc::new(SporkValue::Nil) }
    pub fn array(v: Vec<SporkValue>) -> Rc<Self> {
        Rc::new(SporkValue::Array(Rc::new(RefCell::new(v))))
    }
    pub fn hash(m: SporkHash) -> Rc<Self> {
        Rc::new(SporkValue::Hash(Rc::new(RefCell::new(m))))
    }
    pub fn func<F>(f: F) -> Rc<Self>
    where F: Fn(Vec<SporkValue>) -> SporkValue + 'static {
        Rc::new(SporkValue::Func(Rc::new(RefCell::new(f))))
    }
}

// ── Conversiones desde tipos Rust primitivos ──────────────────────────────────

impl From<f64>  for SporkValue { fn from(v: f64)  -> Self { SporkValue::Num(v) } }
impl From<i64>  for SporkValue { fn from(v: i64)  -> Self { SporkValue::Num(v as f64) } }
impl From<i32>  for SporkValue { fn from(v: i32)  -> Self { SporkValue::Num(v as f64) } }
impl From<usize>for SporkValue { fn from(v: usize)-> Self { SporkValue::Num(v as f64) } }
impl From<bool> for SporkValue { fn from(v: bool) -> Self { SporkValue::Bool(v) } }
impl From<String> for SporkValue { fn from(v: String) -> Self { SporkValue::Str(v) } }
impl From<&str> for SporkValue { fn from(v: &str) -> Self { SporkValue::Str(v.to_string()) } }

// ── Display (para print()) ────────────────────────────────────────────────────

impl fmt::Display for SporkValue {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            SporkValue::Num(n) => {
                // Si es entero exacto, mostrar sin decimales
                if n.fract() == 0.0 && n.abs() < 1e15 {
                    write!(f, "{}", *n as i64)
                } else {
                    write!(f, "{}", n)
                }
            }
            SporkValue::Str(s)  => write!(f, "{}", s),
            SporkValue::Bool(b) => write!(f, "{}", b),
            SporkValue::Nil     => write!(f, "null"),
            SporkValue::BigInt(n) => write!(f, "{}", n),
            SporkValue::Array(a) => {
                let a = a.borrow();
                write!(f, "[")?;
                for (i, v) in a.iter().enumerate() {
                    if i > 0 { write!(f, ", ")?; }
                    match v {
                        SporkValue::Str(s)    => write!(f, "\"{}\"", s)?,
                        SporkValue::BigInt(n) => write!(f, "{}", n)?,
                        _ => write!(f, "{}", v)?,
                    }
                }
                write!(f, "]")
            }
            SporkValue::Hash(h) => {
                let h = h.borrow();
                write!(f, "{{")?;
                for (i, (k, v)) in h.iter().enumerate() {
                    if i > 0 { write!(f, ", ")?; }
                    write!(f, "\"{}\": {}", k, v)?;
                }
                write!(f, "}}")
            }
            SporkValue::Func(_) => write!(f, "<fn>"),
            SporkValue::Obj(o) => write!(f, "{}", spork_obj_hash(o)),
        }
    }
}

// ── Utilidades de conversión usadas por el runtime ────────────────────────────

/// Convierte SporkValue a bool (truthy). nil y false son falsy, el resto truthy.
pub fn spork_truthy(v: &SporkValue) -> bool {
    match v {
        SporkValue::Nil      => false,
        SporkValue::BigInt(n) => *n != 0,
        SporkValue::Bool(b)  => *b,
        SporkValue::Num(n)   => *n != 0.0,
        SporkValue::Str(s)   => !s.is_empty(),
        SporkValue::Array(a) => !a.borrow().is_empty(),
        SporkValue::Hash(h)  => !h.borrow().is_empty(),
        SporkValue::Func(_)  => true,
        SporkValue::Obj(_)   => true,
    }
}

/// Convierte SporkValue a f64 (para aritmética)
pub fn spork_to_num(v: &SporkValue) -> f64 {
    match v {
        SporkValue::Num(n)  => *n,
        SporkValue::Bool(b)  => if *b { 1.0 } else { 0.0 },
        SporkValue::Str(s)   => s.parse::<f64>().unwrap_or(f64::NAN),
        SporkValue::BigInt(n) => *n as f64,
        _                    => f64::NAN,
    }
}

/// Convierte SporkValue a String
pub fn spork_to_str(v: &SporkValue) -> String {
    v.to_string()
}

/// Igualdad estructural (== en Spork)
pub fn spork_eq(a: &SporkValue, b: &SporkValue) -> bool {
    match (a, b) {
        (SporkValue::Obj(_), _) | (_, SporkValue::Obj(_)) => spork_eq(&spork_norm(a), &spork_norm(b)),
        (SporkValue::Nil,      SporkValue::Nil)      => true,
        (SporkValue::Bool(x),  SporkValue::Bool(y))  => x == y,
        (SporkValue::Num(x),   SporkValue::Num(y))   => x == y,
        (SporkValue::Str(x),   SporkValue::Str(y))   => x == y,
        (SporkValue::Array(x), SporkValue::Array(y)) => {
            let x = x.borrow();
            let y = y.borrow();
            x.len() == y.len() && x.iter().zip(y.iter()).all(|(a, b)| spork_eq(a, b))
        }
        (SporkValue::BigInt(x), SporkValue::BigInt(y)) => x == y,
        (SporkValue::BigInt(x), SporkValue::Num(y))    => *x as f64 == *y,
        (SporkValue::Num(x),    SporkValue::BigInt(y)) => *x == *y as f64,
        (SporkValue::Hash(x), SporkValue::Hash(y)) => {
            let x = x.borrow();
            let y = y.borrow();
            x.len() == y.len() &&
            x.iter().all(|(k, v)| y.get(k).map_or(false, |yv| spork_eq(v, yv)))
        }
        // Num == Bool coerción (como en JS)
        (SporkValue::Num(n), SporkValue::Bool(b)) |
        (SporkValue::Bool(b), SporkValue::Num(n)) => {
            let bn = if *b { 1.0 } else { 0.0 };
            *n == bn
        }
        _ => false,
    }
}

/// Comparación < > para sort y operadores
pub fn spork_cmp(a: &SporkValue, b: &SporkValue) -> std::cmp::Ordering {
    match (a, b) {
        (SporkValue::Num(x),  SporkValue::Num(y))  => x.partial_cmp(y).unwrap_or(std::cmp::Ordering::Equal),
        (SporkValue::Str(x),  SporkValue::Str(y))  => x.cmp(y),
        (SporkValue::Bool(x), SporkValue::Bool(y)) => x.cmp(y),
        (SporkValue::BigInt(x), SporkValue::BigInt(y)) => x.cmp(y),
        (SporkValue::BigInt(x), SporkValue::Num(y))    => (*x as f64).partial_cmp(y).unwrap_or(std::cmp::Ordering::Equal),
        (SporkValue::Num(x),    SporkValue::BigInt(y)) => x.partial_cmp(&(*y as f64)).unwrap_or(std::cmp::Ordering::Equal),
        // Fallback: coerción a número
        _ => spork_to_num(a).partial_cmp(&spork_to_num(b)).unwrap_or(std::cmp::Ordering::Equal),
    }
}

// ── Operaciones aritméticas ───────────────────────────────────────────────────

/// `a = a + b` en sitio: si `a` es un string, se añade al mismo String (amortizado O(1)) en vez de crear uno nuevo; si no, igual que spork_add.
pub fn spork_append(a: &mut SporkValue, b: SporkValue) {
    if let SporkValue::Str(s) = a {
        match &b {
            SporkValue::Str(y) => s.push_str(y),
            other => { use std::fmt::Write; let _ = write!(s, "{}", other); }
        }
    } else {
        let old = std::mem::replace(a, SporkValue::Nil);
        *a = spork_add(old, b);
    }
}

pub fn spork_add(a: SporkValue, b: SporkValue) -> SporkValue {
    match (&a, &b) {
        (SporkValue::BigInt(x), SporkValue::BigInt(y)) => SporkValue::BigInt(x + y),
        (SporkValue::BigInt(x), SporkValue::Num(y))    => SporkValue::BigInt(*x + *y as i128),
        (SporkValue::Num(x),    SporkValue::BigInt(y)) => SporkValue::BigInt(*x as i128 + y),
        (SporkValue::Num(x),  SporkValue::Num(y))  => SporkValue::Num(x + y),
        (SporkValue::Str(x),  SporkValue::Str(y))  => SporkValue::Str(format!("{}{}", x, y)),
        (SporkValue::Str(x),  _)                   => SporkValue::Str(format!("{}{}", x, b)),
        (_,                   SporkValue::Str(y))  => SporkValue::Str(format!("{}{}", a, y)),
        (SporkValue::Array(x), SporkValue::Array(y)) => {
            let mut v = x.borrow().clone();
            v.extend(y.borrow().iter().cloned());
            SporkValue::Array(Rc::new(RefCell::new(v)))
        }
        _ => SporkValue::Num(spork_to_num(&a) + spork_to_num(&b)),
    }
}

pub fn spork_sub(a: &SporkValue, b: &SporkValue) -> SporkValue {
    match (a, b) {
        (SporkValue::BigInt(x), SporkValue::BigInt(y)) => SporkValue::BigInt(x - y),
        (SporkValue::BigInt(x), SporkValue::Num(y))    => SporkValue::BigInt(*x - *y as i128),
        (SporkValue::Num(x),    SporkValue::BigInt(y)) => SporkValue::BigInt(*x as i128 - y),
        _ => SporkValue::Num(spork_to_num(a) - spork_to_num(b)),
    }
}

pub fn spork_mul(a: &SporkValue, b: &SporkValue) -> SporkValue {
    match (a, b) {
        (SporkValue::BigInt(x), SporkValue::BigInt(y)) => SporkValue::BigInt(x * y),
        (SporkValue::BigInt(x), SporkValue::Num(y))    => SporkValue::BigInt(*x * *y as i128),
        (SporkValue::Num(x),    SporkValue::BigInt(y)) => SporkValue::BigInt(*x as i128 * y),
        (SporkValue::Str(s), SporkValue::Num(n)) |
        (SporkValue::Num(n), SporkValue::Str(s)) => {
            SporkValue::Str(s.repeat(*n as usize))
        }
        _ => SporkValue::Num(spork_to_num(a) * spork_to_num(b)),
    }
}

pub fn spork_div(a: &SporkValue, b: &SporkValue) -> SporkValue {
    match (a, b) {
        (SporkValue::BigInt(x), SporkValue::BigInt(y)) => {
            if *y == 0 { SporkValue::Nil } else { SporkValue::BigInt(x / y) }
        }
        (SporkValue::BigInt(x), SporkValue::Num(y)) => {
            if *y == 0.0 { SporkValue::Nil } else { SporkValue::BigInt(*x / *y as i128) }
        }
        _ => {
            let divisor = spork_to_num(b);
            if divisor == 0.0 { SporkValue::Nil }
            else { SporkValue::Num(spork_to_num(a) / divisor) }
        }
    }
}

pub fn spork_mod(a: &SporkValue, b: &SporkValue) -> SporkValue {
    match (a, b) {
        (SporkValue::BigInt(x), SporkValue::BigInt(y)) => {
            if *y == 0 { SporkValue::Nil }
            else { let r = x % y; SporkValue::BigInt(if r < 0 { r + y } else { r }) }
        }
        (SporkValue::BigInt(x), SporkValue::Num(y)) => {
            let y = *y as i128;
            if y == 0 { SporkValue::Nil }
            else { let r = x % y; SporkValue::BigInt(if r < 0 { r + y } else { r }) }
        }
        _ => {
            let m = spork_to_num(b);
            if m == 0.0 { SporkValue::Nil }
            else {
                let r = spork_to_num(a) % m;
                SporkValue::Num(if r < 0.0 { r + m } else { r })
            }
        }
    }
}

pub fn spork_pow(a: &SporkValue, b: &SporkValue) -> SporkValue {
    match (a, b) {
        (SporkValue::BigInt(x), SporkValue::BigInt(y)) if *y >= 0 => {
            SporkValue::BigInt(x.pow(*y as u32))
        }
        (SporkValue::BigInt(x), SporkValue::Num(y)) if *y >= 0.0 => {
            SporkValue::BigInt(x.pow(*y as u32))
        }
        _ => SporkValue::Num(spork_to_num(a).powf(spork_to_num(b))),
    }
}

pub fn spork_floor_div(a: &SporkValue, b: &SporkValue) -> SporkValue {
    let m = spork_to_num(b);
    if m == 0.0 { SporkValue::Nil }
    else { SporkValue::Num((spork_to_num(a) / m).floor()) }
}

// ── Acceso a índices y props ──────────────────────────────────────────────────

/// v[key] — soporta arrays (Num) y hashes (Str)
pub fn spork_index(obj: &SporkValue, key: &SporkValue) -> SporkValue {
    match obj {
        SporkValue::Array(a) => {
            let a = a.borrow();
            let idx = spork_to_num(key) as isize;
            let len = a.len() as isize;
            let real = if idx < 0 { len + idx } else { idx };
            if real >= 0 && (real as usize) < a.len() {
                a[real as usize].clone()
            } else {
                SporkValue::Nil
            }
        }
        SporkValue::Hash(h) => {
            let key_str = spork_to_str(key);
            h.borrow().get(&key_str).cloned().unwrap_or(SporkValue::Nil)
        }
        SporkValue::Str(s) => {
            let idx = spork_to_num(key) as isize;
            if s.is_ascii() {   // camino rápido: un byte = un carácter, sin recorrer la cadena para construir un Vec<char>
                let len = s.len() as isize;
                let real = if idx < 0 { len + idx } else { idx };
                return if real >= 0 && real < len { SporkValue::Str((s.as_bytes()[real as usize] as char).to_string()) } else { SporkValue::Nil };
            }
            let len = s.chars().count() as isize;
            let real = if idx < 0 { len + idx } else { idx };
            if real >= 0 && real < len {
                SporkValue::Str(s.chars().nth(real as usize).unwrap().to_string())
            } else {
                SporkValue::Nil
            }
        }
        _ => SporkValue::Nil,
    }
}

/// v[key] = val
pub fn spork_index_set(obj: &SporkValue, key: &SporkValue, val: SporkValue) {
    match obj {
        SporkValue::Array(a) => {
            let mut a = a.borrow_mut();
            let idx = spork_to_num(key) as isize;
            let len = a.len() as isize;
            let real = if idx < 0 { len + idx } else { idx } as usize;
            if real < a.len() {
                a[real] = val;
            } else {
                // Extender con nils si el índice es mayor
                while a.len() <= real { a.push(SporkValue::Nil); }
                a[real] = val;
            }
        }
        SporkValue::Hash(h) => {
            h.borrow_mut().insert(spork_to_str(key), val);
        }
        _ => {} // silencioso: asignar a nil/num/bool no hace nada
    }
}

/// v.prop (acceso por nombre de propiedad)
/// Campo numérico de un struct (hash) leído directo como f64: sin clonar ni envolver en SporkValue.
pub fn spork_prop_f64(obj: &SporkValue, prop: &str) -> f64 {
    if let SporkValue::Hash(h) = obj {
        if let Some(v) = h.borrow().get(prop) {
            return if let SporkValue::Num(n) = v { *n } else { spork_to_num(v) };
        }
    }
    0.0
}

pub fn spork_prop(obj: &SporkValue, prop: &str) -> SporkValue {
    match obj {
        SporkValue::Hash(h) => {
            h.borrow().get(prop).cloned().unwrap_or(SporkValue::Nil)
        }
        SporkValue::Obj(o) => o.get(prop),
        SporkValue::Str(s) => match prop {
            "length" | "len" => SporkValue::Num(s.chars().count() as f64),
            _ => SporkValue::Nil,
        },
        SporkValue::Array(a) => match prop {
            "length" | "len" => SporkValue::Num(a.borrow().len() as f64),
            _ => SporkValue::Nil,
        },
        _ => SporkValue::Nil,
    }
}

/// v.prop = val
pub fn spork_prop_set(obj: &SporkValue, prop: &str, val: SporkValue) {
    match obj {
        SporkValue::Hash(h) => { h.borrow_mut().insert(prop.to_string(), val); }
        SporkValue::Obj(o) => o.set(prop, val),
        _ => {}
    }
}

// ── Llamada a función ─────────────────────────────────────────────────────────

pub fn spork_call(func: &SporkValue, args: Vec<SporkValue>) -> SporkValue {
    match func {
        SporkValue::Func(f) => f.borrow_mut()(args),
        _ => {
            eprintln!("[Spork] Error: se intentó llamar a {:?} como función", func);
            SporkValue::Nil
        }
    }
}

// ── Iteración (for x in arr) ──────────────────────────────────────────────────

pub fn spork_iter(v: &SporkValue) -> Vec<SporkValue> {
    match v {
        SporkValue::Array(a) => a.borrow().clone(),
        SporkValue::Str(s)   => s.chars().map(|c| SporkValue::Str(c.to_string())).collect(),
        SporkValue::Hash(h)  => h.borrow().keys().map(|k| SporkValue::Str(k.clone())).collect(),
        SporkValue::Num(n)   => (0..*n as i64).map(|i| SporkValue::Num(i as f64)).collect(),
        _                    => vec![],
    }
}

/// Rango a..b y a...b
pub fn spork_range_step(from: &SporkValue, to: &SporkValue, step: &SporkValue) -> SporkValue {
    let f = spork_to_num(from) as i64;
    let t = spork_to_num(to)   as i64;
    let s = spork_to_num(step) as i64;
    if s == 0 { return SporkValue::Array(Rc::new(RefCell::new(vec![]))); }
    let v: Vec<SporkValue> = if s > 0 {
        (f..t).step_by(s as usize).map(|i| SporkValue::Num(i as f64)).collect()
    } else {
        let mut acc = vec![];
        let mut i = f;
        while i > t { acc.push(SporkValue::Num(i as f64)); i += s; }
        acc
    };
    SporkValue::Array(Rc::new(RefCell::new(v)))
}

pub fn spork_range(from: &SporkValue, to: &SporkValue, inclusive: bool) -> SporkValue {
    let f = spork_to_num(from) as i64;
    let t = spork_to_num(to)   as i64;
    let v: Vec<SporkValue> = if f <= t {
        let end = if inclusive { t + 1 } else { t };
        (f..end).map(|i| SporkValue::Num(i as f64)).collect()
    } else {
        let end = if inclusive { t - 1 } else { t };
        (end+1..=f).rev().map(|i| SporkValue::Num(i as f64)).collect()
    };
    SporkValue::Array(Rc::new(RefCell::new(v)))
}

// ── Operador pipeline | ───────────────────────────────────────────────────────

/// left | right  → right(left)
pub fn spork_pipe(left: SporkValue, right: SporkValue) -> SporkValue {
    spork_call(&right, vec![left])
}

pub fn spork_select_keys(args: Vec<SporkValue>) -> SporkValue {
    if let Some(SporkValue::Hash(h)) = args.get(0) {
        let keys: Vec<String> = args[1..].iter().map(|v| v.to_string()).collect();
        let result: SporkHash = h.borrow().iter()
            .filter(|(k, _)| keys.contains(k))
            .map(|(k, v)| (k.clone(), v.clone())).collect();
        SporkValue::Hash(Rc::new(RefCell::new(result)))
    } else { SporkValue::Nil }
}
pub fn spork_reject_keys(args: Vec<SporkValue>) -> SporkValue {
    if let Some(SporkValue::Hash(h)) = args.get(0) {
        let keys: Vec<String> = args[1..].iter().map(|v| v.to_string()).collect();
        let result: SporkHash = h.borrow().iter()
            .filter(|(k, _)| !keys.contains(k))
            .map(|(k, v)| (k.clone(), v.clone())).collect();
        SporkValue::Hash(Rc::new(RefCell::new(result)))
    } else { SporkValue::Nil }
}
pub fn spork_match_q(s: &SporkValue, pat: &SporkValue) -> SporkValue {
    let h = s.to_string(); let p = pat.to_string();
    let found = if p.contains("d+") { h.chars().any(|c| c.is_ascii_digit()) }
        else if p.contains("w+") { h.chars().any(|c| c.is_alphanumeric() || c == '_') }
        else { h.contains(p.as_str()) };
    SporkValue::Bool(found)
}
pub fn spork_scan(s: &SporkValue, pat: &SporkValue) -> SporkValue {
    let h = s.to_string(); let p = pat.to_string();
    let words: Vec<SporkValue> = if p.contains("w+") {
        h.split_whitespace().map(|w| SporkValue::Str(w.to_string())).collect()
    } else if p.contains("d+") {
        let mut r = Vec::new(); let mut cur = String::new();
        for c in h.chars() {
            if c.is_ascii_digit() { cur.push(c); }
            else if !cur.is_empty() { r.push(SporkValue::Str(cur.clone())); cur.clear(); }
        }
        if !cur.is_empty() { r.push(SporkValue::Str(cur)); }
        r
    } else { h.split(p.as_str()).filter(|s| !s.is_empty()).map(|w| SporkValue::Str(w.to_string())).collect() };
    SporkValue::Array(Rc::new(RefCell::new(words)))
}
pub fn spork_gsub(args: Vec<SporkValue>) -> SporkValue {
    let s = args.get(0).map(|v| v.to_string()).unwrap_or_default();
    let p = args.get(1).map(|v| v.to_string()).unwrap_or_default();
    let r = args.get(2).map(|v| v.to_string()).unwrap_or_default();
    SporkValue::Str(s.replace(p.as_str(), r.as_str()))
}
pub fn spork_str_sub(args: Vec<SporkValue>) -> SporkValue {
    let s = args.get(0).map(|v| v.to_string()).unwrap_or_default();
    let p = args.get(1).map(|v| v.to_string()).unwrap_or_default();
    let r = args.get(2).map(|v| v.to_string()).unwrap_or_default();
    SporkValue::Str(if let Some(pos) = s.find(p.as_str()) {
        s[..pos].to_string() + r.as_str() + &s[pos + p.len()..]
    } else { s })
}
pub fn spork_product(v: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = v { SporkValue::Num(a.borrow().iter().map(spork_to_num).product::<f64>()) }
    else { SporkValue::Nil }
}
pub fn spork_band(a: &SporkValue, b: &SporkValue) -> SporkValue { SporkValue::Num(((spork_to_num(a) as i64) & (spork_to_num(b) as i64)) as f64) }
pub fn spork_bor(a:  &SporkValue, b: &SporkValue) -> SporkValue { SporkValue::Num(((spork_to_num(a) as i64) | (spork_to_num(b) as i64)) as f64) }
pub fn spork_bxor(a: &SporkValue, b: &SporkValue) -> SporkValue { SporkValue::Num(((spork_to_num(a) as i64) ^ (spork_to_num(b) as i64)) as f64) }
pub fn spork_shl(a:  &SporkValue, b: &SporkValue) -> SporkValue { SporkValue::Num(((spork_to_num(a) as i64) << (spork_to_num(b) as u32)) as f64) }
pub fn spork_shr(a:  &SporkValue, b: &SporkValue) -> SporkValue { SporkValue::Num(((spork_to_num(a) as i64) >> (spork_to_num(b) as u32)) as f64) }
pub fn spork_zip_hash(keys: &SporkValue, vals: &SporkValue) -> SporkValue {
    if let (SporkValue::Array(ks), SporkValue::Array(vs)) = (keys, vals) {
        let result: SporkHash = ks.borrow().iter()
            .zip(vs.borrow().iter())
            .map(|(k, v)| (k.to_string(), v.clone())).collect();
        SporkValue::Hash(Rc::new(RefCell::new(result)))
    } else { SporkValue::Nil }
}

pub fn spork_to_vec(v: &SporkValue) -> Vec<SporkValue> {
    if let SporkValue::Array(a) = v { a.borrow().clone() } else { vec![v.clone()] }
}

pub fn spork_hash_from_pairs(pairs: Vec<(String, SporkValue)>) -> SporkValue {
    let mut m = SporkHash::new();
    for (k, v) in pairs { m.insert(k, v); }
    SporkValue::Hash(Rc::new(RefCell::new(m)))
}

pub fn spork_shuffle(v: &SporkValue) -> SporkValue {
    if let SporkValue::Array(a) = v {
        let mut arr = a.borrow().clone();
        // Fisher-Yates con generador simple basado en len
        let n = arr.len();
        for i in (1..n).rev() {
            // Pseudo-random usando xorshift simple
            let j = (i as u64).wrapping_mul(6364136223846793005u64).wrapping_add(1442695040888963407u64) as usize % (i + 1);
            arr.swap(i, j);
        }
        SporkValue::Array(Rc::new(RefCell::new(arr)))
    } else { v.clone() }
}

/// `ps[i]` en código tipado: el objeto struct del elemento i (clon del Rc), sin pasar por spork_index ni SporkValue::Num.
pub fn spork_obj_at(arr: &SporkValue, i: f64) -> SporkValue {
    if let SporkValue::Array(a) = arr {
        if let Some(v) = a.borrow().get(i as usize) { return v.clone(); }
    }
    SporkValue::Nil
}
