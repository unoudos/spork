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

