// runtime.rs — Any: el tipo dinámico universal de Spork en Rust
//
// Cada variable Spork se envuelve en Rc<Any>.
// Rc (reference counting) evita pelear con el borrow checker
// y da GC automático para el 99% de los casos de uso.
// RefCell da mutabilidad interior para arrays y hashes.

use std::cell::RefCell;
use std::fmt;
use std::rc::Rc;

// ── SporkHash — mapa de Spork que preserva el orden de inserción ─────────────
//
// std::collections::HashMap NO garantiza orden de iteración. Any::Hash
// lo usaba directamente, lo que rompía zip_hash (y cualquier otro código que
// dependiera del orden de un hash de usuario): zip_hash(["a","b","c"],[1,2,3])
// debía devolver {"a":1,"b":2,"c":3} en ese orden, pero el HashMap de Rust lo
// reordenaba de forma no determinista. SporkHash es un wrapper mínimo sobre
// Vec<(String, Any)> con la misma API que se usaba de HashMap en todo
// el runtime (new/insert/get/remove/contains_key/keys/values/iter/len/
// is_empty/entry().or_insert_with()), para que el cambio de tipo en las
// llamadas existentes sea prácticamente un find-and-replace.
// Hasher FxHash (rustc): mucho más rápido que SipHash para claves cortas; el orden de iteración
// lo da `entries`, así que el hasher no afecta al determinismo.
#[derive(Default, Clone, Copy)]
pub struct SporkFx(u64);
impl std::hash::Hasher for SporkFx {
    #[inline]
    fn write(&mut self, bytes: &[u8]) {
        const K: u64 = 0x517c_c1b7_2722_0a95;
        let mut h = self.0;
        let mut b = bytes;
        while b.len() >= 8 { h = (h.rotate_left(5) ^ u64::from_le_bytes([b[0],b[1],b[2],b[3],b[4],b[5],b[6],b[7]])).wrapping_mul(K); b = &b[8..]; }
        if b.len() >= 4 { h = (h.rotate_left(5) ^ u32::from_le_bytes([b[0],b[1],b[2],b[3]]) as u64).wrapping_mul(K); b = &b[4..]; }
        for &x in b { h = (h.rotate_left(5) ^ x as u64).wrapping_mul(K); }
        self.0 = h;
    }
    #[inline]
    fn finish(&self) -> u64 { self.0 }
}
#[derive(Clone, Default)]
pub struct SporkHash {
    entries: Vec<(String, Any)>,
    // hash de cada clave (mismo orden que `entries`): evita re-hashear al crecer y comparar claves de más
    hashes: Vec<u64>,
    // tabla abierta de posiciones (u32::MAX = vacío); solo en hashes grandes (> 8 claves). Sin segunda copia de las claves.
    table: Vec<u32>,
    // Última posición encontrada (se valida comparando la clave): h[k] = h[k] + 1 hace dos búsquedas seguidas de la misma clave.
    last: std::cell::Cell<usize>,
}

const SPORK_HASH_INDEX_MIN: usize = 8;
const SPORK_EMPTY: u32 = u32::MAX;

#[inline]
fn spork_hash_str(key: &str) -> u64 {
    use std::hash::Hasher;
    let mut h = SporkFx(0);
    h.write(key.as_bytes());
    let x = h.finish();
    x ^ (x >> 29)
}

impl SporkHash {
    pub fn new() -> Self { SporkHash { entries: Vec::new(), hashes: Vec::new(), table: Vec::new(), last: std::cell::Cell::new(0) } }

    #[inline]
    fn pos(&self, key: &str) -> Option<usize> {
        let l = self.last.get();
        if let Some((k, _)) = self.entries.get(l) { if k == key { return Some(l); } }
        let r = if self.table.is_empty() {
            self.entries.iter().position(|(k, _)| k == key)
        } else {
            let h = spork_hash_str(key);
            let mask = self.table.len() - 1;
            let mut i = (h as usize) & mask;
            loop {
                let e = self.table[i];
                if e == SPORK_EMPTY { break None; }
                let e = e as usize;
                if self.hashes[e] == h && self.entries[e].0 == key { break Some(e); }
                i = (i + 1) & mask;
            }
        };
        if let Some(i) = r { self.last.set(i); }
        r
    }

    fn rebuild_table(&mut self) {
        if self.entries.len() <= SPORK_HASH_INDEX_MIN { self.table = Vec::new(); return; }
        let mut cap = 32usize;
        while cap < self.entries.len() * 2 { cap *= 2; }
        let mut t = vec![SPORK_EMPTY; cap];
        let mask = cap - 1;
        for (idx, h) in self.hashes.iter().enumerate() {
            let mut i = (*h as usize) & mask;
            while t[i] != SPORK_EMPTY { i = (i + 1) & mask; }
            t[i] = idx as u32;
        }
        self.table = t;
    }

    fn push_new(&mut self, key: String, val: Any) {
        let h = spork_hash_str(&key);
        self.entries.push((key, val));
        self.hashes.push(h);
        let n = self.entries.len();
        if self.table.is_empty() {
            if n > SPORK_HASH_INDEX_MIN { self.rebuild_table(); }
        } else if n * 2 > self.table.len() {
            self.rebuild_table();
        } else {
            let mask = self.table.len() - 1;
            let mut i = (h as usize) & mask;
            while self.table[i] != SPORK_EMPTY { i = (i + 1) & mask; }
            self.table[i] = (n - 1) as u32;
        }
    }

    pub fn insert(&mut self, key: String, val: Any) -> Option<Any> {
        if let Some(i) = self.pos(&key) {
            Some(std::mem::replace(&mut self.entries[i].1, val))
        } else {
            self.push_new(key, val);
            None
        }
    }

    pub fn get(&self, key: &str) -> Option<&Any> {
        self.pos(key).map(|i| &self.entries[i].1)
    }

    /// insert con clave prestada: solo asigna el String si la clave es nueva.
    pub fn set_str(&mut self, key: &str, val: Any) {
        if let Some(i) = self.pos(key) { self.entries[i].1 = val; } else { self.push_new(key.to_string(), val); }
    }

    pub fn remove(&mut self, key: &str) -> Option<Any> {
        let pos = self.pos(key)?;
        let v = self.entries.remove(pos).1;
        self.hashes.remove(pos);
        if !self.table.is_empty() { self.rebuild_table(); }   // las posiciones posteriores se desplazan
        Some(v)
    }

    pub fn contains_key(&self, key: &str) -> bool {
        self.pos(key).is_some()
    }

    pub fn keys(&self) -> impl Iterator<Item = &String> {
        self.entries.iter().map(|(k, _)| k)
    }

    pub fn values(&self) -> impl Iterator<Item = &Any> {
        self.entries.iter().map(|(_, v)| v)
    }

    pub fn iter(&self) -> impl Iterator<Item = (&String, &Any)> {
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
    pub fn or_insert_with<F: FnOnce() -> Any>(self, f: F) -> &'a mut Any {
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
    type Item = (String, Any);
    type IntoIter = std::vec::IntoIter<(String, Any)>;
    fn into_iter(self) -> Self::IntoIter { self.entries.into_iter() }
}

impl Extend<(String, Any)> for SporkHash {
    fn extend<T: IntoIterator<Item = (String, Any)>>(&mut self, iter: T) {
        for (k, v) in iter { self.insert(k, v); }
    }
}

impl FromIterator<(String, Any)> for SporkHash {
    fn from_iter<T: IntoIterator<Item = (String, Any)>>(iter: T) -> Self {
        let mut m = SporkHash::new();
        for (k, v) in iter { m.insert(k, v); }
        m
    }
}

impl<const N: usize> From<[(String, Any); N]> for SporkHash {
    fn from(arr: [(String, Any); N]) -> Self {
        SporkHash::from_iter(arr)
    }
}

// ── Tipo principal ────────────────────────────────────────────────────────────

#[derive(Clone)]
pub enum Any {
    Num(f64),
    Str(String),
    Bool(bool),
    Nil,
    Array(Rc<RefCell<Vec<Any>>>),
    Hash(Rc<RefCell<SporkHash>>),
    // Funciones: Box<dyn Fn> con Rc para que sean clonables
    Func(Rc<RefCell<dyn FnMut(Vec<Any>) -> Any>>),
    // Entero de 128 bits (bigint/int64/long en Spork) — cubre 2^127
    BigInt(i128),
    // Instancia de un `struct` de Spork: objeto Rust nativo (campos Cell/RefCell), compartido por referencia
    Obj(Rc<dyn SporkObj>),
}

/// Contrato de los structs generados: acceso dinámico por nombre (para el código sin tipos) y como `Any` (para el acceso nativo).
pub trait SporkObj {
    fn type_name(&self) -> &'static str;
    fn get(&self, f: &str) -> Any;
    fn set(&self, f: &str, v: Any);
    fn to_hash(&self) -> SporkHash;
    fn as_any(&self) -> &dyn std::any::Any;
    /// Identidad rápida del tipo (dirección de un static por struct generado); 0 = sin identidad (usa as_any).
    fn tag(&self) -> usize { 0 }
}

/// Instantánea en SporkHash de un Obj (para operaciones de solo lectura: json, keys, display…).
pub fn spork_obj_hash(o: &Rc<dyn SporkObj>) -> Any { Any::Hash(Rc::new(RefCell::new(o.to_hash()))) }

// Debug manual necesario porque Fn no implementa Debug
impl fmt::Debug for Any {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Any::Num(n)   => write!(f, "Num({n})"),
            Any::Str(s)   => write!(f, "Str({s:?})"),
            Any::Bool(b)  => write!(f, "Bool({b})"),
            Any::Nil      => write!(f, "Nil"),
            Any::BigInt(n)=> write!(f, "BigInt({n})"),
            Any::Array(a) => write!(f, "Array({:?})", a.borrow()),
            Any::Hash(h)  => write!(f, "Hash({:?})", h.borrow()),
            Any::Func(_)  => write!(f, "Func(<fn>)"),
            Any::Obj(o)   => write!(f, "{}({:?})", o.type_name(), o.to_hash()),
        }
    }
}

impl Any {
    pub fn num(n: f64) -> Rc<Self> { Rc::new(Any::Num(n)) }
    pub fn str(s: impl Into<String>) -> Rc<Self> { Rc::new(Any::Str(s.into())) }
    pub fn bool(b: bool) -> Rc<Self> { Rc::new(Any::Bool(b)) }
    pub fn nil() -> Rc<Self> { Rc::new(Any::Nil) }
    pub fn array(v: Vec<Any>) -> Rc<Self> {
        Rc::new(Any::Array(Rc::new(RefCell::new(v))))
    }
    pub fn hash(m: SporkHash) -> Rc<Self> {
        Rc::new(Any::Hash(Rc::new(RefCell::new(m))))
    }
    pub fn func<F>(f: F) -> Rc<Self>
    where F: Fn(Vec<Any>) -> Any + 'static {
        Rc::new(Any::Func(Rc::new(RefCell::new(f))))
    }
}

// ── Conversiones desde tipos Rust primitivos ──────────────────────────────────

impl From<f64>  for Any { fn from(v: f64)  -> Self { Any::Num(v) } }
impl From<i64>  for Any { fn from(v: i64)  -> Self { Any::Num(v as f64) } }
impl From<i32>  for Any { fn from(v: i32)  -> Self { Any::Num(v as f64) } }
impl From<usize>for Any { fn from(v: usize)-> Self { Any::Num(v as f64) } }
impl From<bool> for Any { fn from(v: bool) -> Self { Any::Bool(v) } }
impl From<String> for Any { fn from(v: String) -> Self { Any::Str(v) } }
impl From<&str> for Any { fn from(v: &str) -> Self { Any::Str(v.to_string()) } }

impl fmt::Display for Any {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Any::Num(n) => {
                // Si es entero exacto, mostrar sin decimales
                if n.fract() == 0.0 && n.abs() < 1e15 {
                    write!(f, "{}", *n as i64)
                } else {
                    write!(f, "{}", n)
                }
            }
            Any::Str(s)  => write!(f, "{}", s),
            Any::Bool(b) => write!(f, "{}", b),
            Any::Nil     => write!(f, "null"),
            Any::BigInt(n) => write!(f, "{}", n),
            Any::Array(a) => {
                let a = a.borrow();
                write!(f, "[")?;
                for (i, v) in a.iter().enumerate() {
                    if i > 0 { write!(f, ", ")?; }
                    match v {
                        Any::Str(s)    => write!(f, "\"{}\"", s)?,
                        Any::BigInt(n) => write!(f, "{}", n)?,
                        _ => write!(f, "{}", v)?,
                    }
                }
                write!(f, "]")
            }
            Any::Hash(h) => {
                let h = h.borrow();
                write!(f, "{{")?;
                for (i, (k, v)) in h.iter().enumerate() {
                    if i > 0 { write!(f, ", ")?; }
                    write!(f, "\"{}\": {}", k, v)?;
                }
                write!(f, "}}")
            }
            Any::Func(_) => write!(f, "<fn>"),
            Any::Obj(o) => write!(f, "{}", spork_obj_hash(o)),
        }
    }
}

/// Convierte Any a f64 (para aritmética)
pub fn spork_to_num(v: &Any) -> f64 {
    match v {
        Any::Num(n)  => *n,
        Any::Bool(b)  => if *b { 1.0 } else { 0.0 },
        Any::Str(s)   => s.parse::<f64>().unwrap_or(f64::NAN),
        Any::BigInt(n) => *n as f64,
        _                    => f64::NAN,
    }
}

/// Convierte Any a String
pub fn spork_to_str(v: &Any) -> String {
    v.to_string()
}

// ── Acceso a índices y props ──────────────────────────────────────────────────

/// v[key] — soporta arrays (Num) y hashes (Str)
pub fn spork_index(obj: &Any, key: &Any) -> Any {
    match obj {
        Any::Array(a) => {
            let a = a.borrow();
            let idx = spork_to_num(key) as isize;
            let len = a.len() as isize;
            let real = if idx < 0 { len + idx } else { idx };
            if real >= 0 && (real as usize) < a.len() {
                a[real as usize].clone()
            } else {
                Any::Nil
            }
        }
        Any::Hash(h) => {
            if let Any::Str(k) = key { return h.borrow().get(k.as_str()).cloned().unwrap_or(Any::Nil); }
            let key_str = spork_to_str(key);
            h.borrow().get(&key_str).cloned().unwrap_or(Any::Nil)
        }
        Any::Str(s) => {
            let idx = spork_to_num(key) as isize;
            if s.is_ascii() {   // camino rápido: un byte = un carácter, sin recorrer la cadena para construir un Vec<char>
                let len = s.len() as isize;
                let real = if idx < 0 { len + idx } else { idx };
                return if real >= 0 && real < len { Any::Str((s.as_bytes()[real as usize] as char).to_string()) } else { Any::Nil };
            }
            let len = s.chars().count() as isize;
            let real = if idx < 0 { len + idx } else { idx };
            if real >= 0 && real < len {
                Any::Str(s.chars().nth(real as usize).unwrap().to_string())
            } else {
                Any::Nil
            }
        }
        _ => Any::Nil,
    }
}

