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
pub type SporkFxBuild = std::hash::BuildHasherDefault<SporkFx>;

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

/// Normaliza un valor para las funciones que solo conocen Hash: un Obj pasa a su instantánea Hash.
pub fn spork_norm(v: &Any) -> Any {
    match v { Any::Obj(o) => spork_obj_hash(o), _ => v.clone() }
}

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

// ── Display (para print()) ────────────────────────────────────────────────────

/// Formato de un f64 nativo en interpolaciones: enteros exactos por el camino rápido de i64 (igual que Any::Num).
#[derive(Clone, Copy)]
pub struct SporkFNum(pub f64);
impl fmt::Display for SporkFNum {
    #[inline]
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let n = self.0;
        if n.fract() == 0.0 && n.abs() < 1e15 { write!(f, "{}", n as i64) } else { write!(f, "{}", n) }
    }
}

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

// ── Utilidades de conversión usadas por el runtime ────────────────────────────

/// Convierte Any a bool (truthy). nil y false son falsy, el resto truthy.
pub fn spork_truthy(v: &Any) -> bool {
    match v {
        Any::Nil      => false,
        Any::BigInt(n) => *n != 0,
        Any::Bool(b)  => *b,
        Any::Num(n)   => *n != 0.0,
        Any::Str(s)   => !s.is_empty(),
        Any::Array(a) => !a.borrow().is_empty(),
        Any::Hash(h)  => !h.borrow().is_empty(),
        Any::Func(_)  => true,
        Any::Obj(_)   => true,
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

/// Igualdad estructural (== en Spork)
pub fn spork_eq(a: &Any, b: &Any) -> bool {
    match (a, b) {
        (Any::Obj(_), _) | (_, Any::Obj(_)) => spork_eq(&spork_norm(a), &spork_norm(b)),
        (Any::Nil,      Any::Nil)      => true,
        (Any::Bool(x),  Any::Bool(y))  => x == y,
        (Any::Num(x),   Any::Num(y))   => x == y,
        (Any::Str(x),   Any::Str(y))   => x == y,
        (Any::Array(x), Any::Array(y)) => {
            let x = x.borrow();
            let y = y.borrow();
            x.len() == y.len() && x.iter().zip(y.iter()).all(|(a, b)| spork_eq(a, b))
        }
        (Any::BigInt(x), Any::BigInt(y)) => x == y,
        (Any::BigInt(x), Any::Num(y))    => *x as f64 == *y,
        (Any::Num(x),    Any::BigInt(y)) => *x == *y as f64,
        (Any::Hash(x), Any::Hash(y)) => {
            let x = x.borrow();
            let y = y.borrow();
            x.len() == y.len() &&
            x.iter().all(|(k, v)| y.get(k).map_or(false, |yv| spork_eq(v, yv)))
        }
        // Num == Bool coerción (como en JS)
        (Any::Num(n), Any::Bool(b)) |
        (Any::Bool(b), Any::Num(n)) => {
            let bn = if *b { 1.0 } else { 0.0 };
            *n == bn
        }
        _ => false,
    }
}

/// Comparación < > para sort y operadores
pub fn spork_cmp(a: &Any, b: &Any) -> std::cmp::Ordering {
    match (a, b) {
        (Any::Num(x),  Any::Num(y))  => x.partial_cmp(y).unwrap_or(std::cmp::Ordering::Equal),
        (Any::Str(x),  Any::Str(y))  => x.cmp(y),
        (Any::Bool(x), Any::Bool(y)) => x.cmp(y),
        (Any::BigInt(x), Any::BigInt(y)) => x.cmp(y),
        (Any::BigInt(x), Any::Num(y))    => (*x as f64).partial_cmp(y).unwrap_or(std::cmp::Ordering::Equal),
        (Any::Num(x),    Any::BigInt(y)) => x.partial_cmp(&(*y as f64)).unwrap_or(std::cmp::Ordering::Equal),
        // Fallback: coerción a número
        _ => spork_to_num(a).partial_cmp(&spork_to_num(b)).unwrap_or(std::cmp::Ordering::Equal),
    }
}

// ── Operaciones aritméticas ───────────────────────────────────────────────────

/// `a = a + b` en sitio: si `a` es un string, se añade al mismo String (amortizado O(1)) en vez de crear uno nuevo; si no, igual que spork_add.
pub fn spork_append(a: &mut Any, b: Any) {
    if let Any::Str(s) = a {
        match &b {
            Any::Str(y) => s.push_str(y),
            other => { use std::fmt::Write; let _ = write!(s, "{}", other); }
        }
    } else {
        let old = std::mem::replace(a, Any::Nil);
        *a = spork_add(old, b);
    }
}

pub fn spork_add(a: Any, b: Any) -> Any {
    match (&a, &b) {
        (Any::BigInt(x), Any::BigInt(y)) => Any::BigInt(x + y),
        (Any::BigInt(x), Any::Num(y))    => Any::BigInt(*x + *y as i128),
        (Any::Num(x),    Any::BigInt(y)) => Any::BigInt(*x as i128 + y),
        (Any::Num(x),  Any::Num(y))  => Any::Num(x + y),
        (Any::Str(x),  Any::Str(y))  => Any::Str(format!("{}{}", x, y)),
        (Any::Str(x),  _)                   => Any::Str(format!("{}{}", x, b)),
        (_,                   Any::Str(y))  => Any::Str(format!("{}{}", a, y)),
        (Any::Array(x), Any::Array(y)) => {
            let mut v = x.borrow().clone();
            v.extend(y.borrow().iter().cloned());
            Any::Array(Rc::new(RefCell::new(v)))
        }
        _ => Any::Num(spork_to_num(&a) + spork_to_num(&b)),
    }
}

pub fn spork_sub(a: &Any, b: &Any) -> Any {
    match (a, b) {
        (Any::BigInt(x), Any::BigInt(y)) => Any::BigInt(x - y),
        (Any::BigInt(x), Any::Num(y))    => Any::BigInt(*x - *y as i128),
        (Any::Num(x),    Any::BigInt(y)) => Any::BigInt(*x as i128 - y),
        _ => Any::Num(spork_to_num(a) - spork_to_num(b)),
    }
}

pub fn spork_mul(a: &Any, b: &Any) -> Any {
    match (a, b) {
        (Any::BigInt(x), Any::BigInt(y)) => Any::BigInt(x * y),
        (Any::BigInt(x), Any::Num(y))    => Any::BigInt(*x * *y as i128),
        (Any::Num(x),    Any::BigInt(y)) => Any::BigInt(*x as i128 * y),
        (Any::Str(s), Any::Num(n)) |
        (Any::Num(n), Any::Str(s)) => {
            Any::Str(s.repeat(*n as usize))
        }
        _ => Any::Num(spork_to_num(a) * spork_to_num(b)),
    }
}

pub fn spork_div(a: &Any, b: &Any) -> Any {
    match (a, b) {
        (Any::BigInt(x), Any::BigInt(y)) => {
            if *y == 0 { Any::Nil } else { Any::BigInt(x / y) }
        }
        (Any::BigInt(x), Any::Num(y)) => {
            if *y == 0.0 { Any::Nil } else { Any::BigInt(*x / *y as i128) }
        }
        _ => {
            let divisor = spork_to_num(b);
            if divisor == 0.0 { Any::Nil }
            else { Any::Num(spork_to_num(a) / divisor) }
        }
    }
}

pub fn spork_mod(a: &Any, b: &Any) -> Any {
    match (a, b) {
        (Any::BigInt(x), Any::BigInt(y)) => {
            if *y == 0 { Any::Nil }
            else { let r = x % y; Any::BigInt(if r < 0 { r + y } else { r }) }
        }
        (Any::BigInt(x), Any::Num(y)) => {
            let y = *y as i128;
            if y == 0 { Any::Nil }
            else { let r = x % y; Any::BigInt(if r < 0 { r + y } else { r }) }
        }
        _ => {
            let m = spork_to_num(b);
            if m == 0.0 { Any::Nil }
            else {
                let r = spork_to_num(a) % m;
                Any::Num(if r < 0.0 { r + m } else { r })
            }
        }
    }
}

pub fn spork_pow(a: &Any, b: &Any) -> Any {
    match (a, b) {
        (Any::BigInt(x), Any::BigInt(y)) if *y >= 0 => {
            Any::BigInt(x.pow(*y as u32))
        }
        (Any::BigInt(x), Any::Num(y)) if *y >= 0.0 => {
            Any::BigInt(x.pow(*y as u32))
        }
        _ => Any::Num(spork_to_num(a).powf(spork_to_num(b))),
    }
}

pub fn spork_floor_div(a: &Any, b: &Any) -> Any {
    let m = spork_to_num(b);
    if m == 0.0 { Any::Nil }
    else { Any::Num((spork_to_num(a) / m).floor()) }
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

/// v[key] = val
/// Float32Array(n) / Float64Array(n) / Uint8ClampedArray(n): `n` ceros, o una copia si se pasa una lista (misma representación que usa el emisor numérico)
pub fn spork_typed_array(a: &Any) -> Any {
    match a {
        Any::Array(v) => Any::Array(Rc::new(RefCell::new(v.borrow().iter().map(|e| Any::Num(spork_to_num(e))).collect()))),
        other => {
            let n = spork_to_num(other);
            let n = if n.is_finite() && n > 0.0 { n as usize } else { 0 };
            Any::Array(Rc::new(RefCell::new(vec![Any::Num(0.0); n])))
        }
    }
}

/// Escritura en un Uint8ClampedArray: redondeo al más cercano (empate al par, como JS) y saturación a 0–255; NaN → 0
pub fn spork_clamp_u8(v: &Any) -> Any {
    let x = spork_to_num(v);
    if x.is_nan() { return Any::Num(0.0); }
    let c = x.max(0.0).min(255.0);
    let f = c.floor();
    let d = c - f;
    let r = if d < 0.5 { f } else if d > 0.5 { f + 1.0 } else if (f as i64) % 2 == 0 { f } else { f + 1.0 };
    Any::Num(r)
}

pub fn spork_index_set(obj: &Any, key: &Any, val: Any) {
    match obj {
        Any::Array(a) => {
            let mut a = a.borrow_mut();
            let idx = spork_to_num(key) as isize;
            let len = a.len() as isize;
            let real = if idx < 0 { len + idx } else { idx } as usize;
            if real < a.len() {
                a[real] = val;
            } else {
                // Extender con nils si el índice es mayor
                while a.len() <= real { a.push(Any::Nil); }
                a[real] = val;
            }
        }
        Any::Hash(h) => {
            if let Any::Str(k) = key { h.borrow_mut().set_str(k.as_str(), val); return; }
            h.borrow_mut().insert(spork_to_str(key), val);
        }
        _ => {} // silencioso: asignar a nil/num/bool no hace nada
    }
}

/// v.prop (acceso por nombre de propiedad)
/// Campo numérico de un struct (hash) leído directo como f64: sin clonar ni envolver en Any.
pub fn spork_prop_f64(obj: &Any, prop: &str) -> f64 {
    if let Any::Hash(h) = obj {
        if let Some(v) = h.borrow().get(prop) {
            return if let Any::Num(n) = v { *n } else { spork_to_num(v) };
        }
    }
    0.0
}

pub fn spork_prop(obj: &Any, prop: &str) -> Any {
    match obj {
        Any::Hash(h) => {
            h.borrow().get(prop).cloned().unwrap_or(Any::Nil)
        }
        Any::Obj(o) => o.get(prop),
        Any::Str(s) => match prop {
            "length" | "len" => Any::Num(s.chars().count() as f64),
            _ => Any::Nil,
        },
        Any::Array(a) => match prop {
            "length" | "len" => Any::Num(a.borrow().len() as f64),
            _ => Any::Nil,
        },
        _ => Any::Nil,
    }
}

/// v.prop = val
pub fn spork_prop_set(obj: &Any, prop: &str, val: Any) {
    match obj {
        Any::Hash(h) => { h.borrow_mut().insert(prop.to_string(), val); }
        Any::Obj(o) => o.set(prop, val),
        _ => {}
    }
}

// ── Llamada a función ─────────────────────────────────────────────────────────

pub fn spork_call(func: &Any, args: Vec<Any>) -> Any {
    match func {
        Any::Func(f) => f.borrow_mut()(args),
        _ => {
            eprintln!("[Spork] Error: se intentó llamar a {:?} como función", func);
            Any::Nil
        }
    }
}

// ── Iteración (for x in arr) ──────────────────────────────────────────────────

pub fn spork_iter(v: &Any) -> Vec<Any> {
    match v {
        Any::Array(a) => a.borrow().clone(),
        Any::Str(s)   => s.chars().map(|c| Any::Str(c.to_string())).collect(),
        Any::Hash(h)  => h.borrow().keys().map(|k| Any::Str(k.clone())).collect(),
        Any::Num(n)   => (0..*n as i64).map(|i| Any::Num(i as f64)).collect(),
        _                    => vec![],
    }
}

/// Rango a..b y a...b
pub fn spork_range_step(from: &Any, to: &Any, step: &Any) -> Any {
    let f = spork_to_num(from) as i64;
    let t = spork_to_num(to)   as i64;
    let s = spork_to_num(step) as i64;
    if s == 0 { return Any::Array(Rc::new(RefCell::new(vec![]))); }
    let v: Vec<Any> = if s > 0 {
        (f..t).step_by(s as usize).map(|i| Any::Num(i as f64)).collect()
    } else {
        let mut acc = vec![];
        let mut i = f;
        while i > t { acc.push(Any::Num(i as f64)); i += s; }
        acc
    };
    Any::Array(Rc::new(RefCell::new(v)))
}

/// `for i in a..b step n` / `a...b step n` (genérico): avanza |n| hacia b, suba o baje, con aritmética f64 (acepta pasos decimales); `inclusive` = `..`
pub fn spork_range_stepped(from: &Any, to: &Any, step: &Any, inclusive: bool) -> Any {
    let f = spork_to_num(from);
    let t = spork_to_num(to);
    let s = spork_to_num(step).abs();
    let mut v: Vec<Any> = Vec::new();
    if s == 0.0 || s.is_nan() || f.is_nan() || t.is_nan() { return Any::Array(Rc::new(RefCell::new(v))); }
    let mut i = f;
    if f <= t {
        while if inclusive { i <= t } else { i < t } { v.push(Any::Num(i)); i += s; }
    } else {
        while if inclusive { i >= t } else { i > t } { v.push(Any::Num(i)); i -= s; }
    }
    Any::Array(Rc::new(RefCell::new(v)))
}

/// arr.copyWithin(destino, inicio, fin): copia dentro del propio array (como JS; `fin` nil = hasta el final)
pub fn spork_copy_within(a: &Any, target: &Any, start: &Any, end: &Any) -> Any {
    if let Any::Array(v) = a {
        let mut v = v.borrow_mut();
        let len = v.len() as i64;
        let norm = |x: i64| -> i64 { if x < 0 { (len + x).max(0) } else { x.min(len) } };
        let t = norm(spork_to_num(target) as i64);
        let s = norm(spork_to_num(start) as i64);
        let e = if matches!(end, Any::Nil) { len } else { norm(spork_to_num(end) as i64) };
        let count = (e - s).min(len - t);
        if count > 0 {
            let tmp: Vec<Any> = v[s as usize..(s + count) as usize].to_vec();
            for (k, x) in tmp.into_iter().enumerate() { v[t as usize + k] = x; }
        }
    }
    a.clone()
}

/// arr.set(origen, desplazamiento): copia los elementos de `origen` dentro de `arr` desde esa posición
pub fn spork_arr_set(a: &Any, src: &Any, offset: &Any) -> Any {
    if let Any::Array(dst) = a {
        let items = spork_to_vec(src);
        let off = spork_to_num(offset).max(0.0) as usize;
        let mut d = dst.borrow_mut();
        for (k, x) in items.into_iter().enumerate() { if off + k < d.len() { d[off + k] = x; } }
    }
    Any::Nil
}

/// num.toFixed(d): texto con `d` decimales (como JS: NaN → "NaN")
pub fn spork_to_fixed(v: &Any, d: &Any) -> Any {
    let x = spork_to_num(v);
    let dec = spork_to_num(d).max(0.0) as usize;
    Any::Str(if x.is_nan() { "NaN".to_string() } else { format!("{:.*}", dec, x) })
}

/// xs.slice(inicio, fin) / xs.subarray(..): copia de un tramo de un array (índices negativos desde el final, fin exclusivo, como JS);
/// si `v` no es un array, el comportamiento de siempre (texto)
pub fn spork_slice_any(v: &Any, start: &Any, end: Option<&Any>) -> Any {
    if let Any::Array(a) = v {
        let a = a.borrow();
        let len = a.len() as i64;
        let norm = |x: f64| -> i64 { if x.is_nan() { 0 } else { let i = x as i64; if i < 0 { (len + i).max(0) } else { i.min(len) } } };
        let s = norm(spork_to_num(start));
        let e = match end { Some(e) if !matches!(e, Any::Nil) => norm(spork_to_num(e)), _ => len };
        let out: Vec<Any> = if s < e { a[s as usize..e as usize].to_vec() } else { Vec::new() };
        return Any::Array(Rc::new(RefCell::new(out)));
    }
    let s: Vec<char> = spork_to_str(v).chars().collect();
    let from = spork_to_num(start).max(0.0) as usize;
    let to = end.map(|e| spork_to_num(e).max(0.0) as usize).unwrap_or(s.len());
    Any::Str(s[from.min(s.len())..to.min(s.len()).max(from.min(s.len()))].iter().collect())
}

pub fn spork_range(from: &Any, to: &Any, inclusive: bool) -> Any {
    let f = spork_to_num(from) as i64;
    let t = spork_to_num(to)   as i64;
    let v: Vec<Any> = if f <= t {
        let end = if inclusive { t + 1 } else { t };
        (f..end).map(|i| Any::Num(i as f64)).collect()
    } else {
        let end = if inclusive { t - 1 } else { t };
        (end+1..=f).rev().map(|i| Any::Num(i as f64)).collect()
    };
    Any::Array(Rc::new(RefCell::new(v)))
}

// ── Operador pipeline | ───────────────────────────────────────────────────────

/// left | right  → right(left)
pub fn spork_pipe(left: Any, right: Any) -> Any {
    spork_call(&right, vec![left])
}

pub fn spork_select_keys(args: Vec<Any>) -> Any {
    if let Some(Any::Hash(h)) = args.get(0) {
        let keys: Vec<String> = args[1..].iter().map(|v| v.to_string()).collect();
        let result: SporkHash = h.borrow().iter()
            .filter(|(k, _)| keys.contains(k))
            .map(|(k, v)| (k.clone(), v.clone())).collect();
        Any::Hash(Rc::new(RefCell::new(result)))
    } else { Any::Nil }
}
pub fn spork_reject_keys(args: Vec<Any>) -> Any {
    if let Some(Any::Hash(h)) = args.get(0) {
        let keys: Vec<String> = args[1..].iter().map(|v| v.to_string()).collect();
        let result: SporkHash = h.borrow().iter()
            .filter(|(k, _)| !keys.contains(k))
            .map(|(k, v)| (k.clone(), v.clone())).collect();
        Any::Hash(Rc::new(RefCell::new(result)))
    } else { Any::Nil }
}
pub fn spork_match_q(s: &Any, pat: &Any) -> Any {
    let h = s.to_string(); let p = pat.to_string();
    let found = if p.contains("d+") { h.chars().any(|c| c.is_ascii_digit()) }
        else if p.contains("w+") { h.chars().any(|c| c.is_alphanumeric() || c == '_') }
        else { h.contains(p.as_str()) };
    Any::Bool(found)
}
pub fn spork_scan(s: &Any, pat: &Any) -> Any {
    let h = s.to_string(); let p = pat.to_string();
    let words: Vec<Any> = if p.contains("w+") {
        h.split_whitespace().map(|w| Any::Str(w.to_string())).collect()
    } else if p.contains("d+") {
        let mut r = Vec::new(); let mut cur = String::new();
        for c in h.chars() {
            if c.is_ascii_digit() { cur.push(c); }
            else if !cur.is_empty() { r.push(Any::Str(cur.clone())); cur.clear(); }
        }
        if !cur.is_empty() { r.push(Any::Str(cur)); }
        r
    } else { h.split(p.as_str()).filter(|s| !s.is_empty()).map(|w| Any::Str(w.to_string())).collect() };
    Any::Array(Rc::new(RefCell::new(words)))
}
pub fn spork_gsub(args: Vec<Any>) -> Any {
    let s = args.get(0).map(|v| v.to_string()).unwrap_or_default();
    let p = args.get(1).map(|v| v.to_string()).unwrap_or_default();
    let r = args.get(2).map(|v| v.to_string()).unwrap_or_default();
    Any::Str(s.replace(p.as_str(), r.as_str()))
}
pub fn spork_str_sub(args: Vec<Any>) -> Any {
    let s = args.get(0).map(|v| v.to_string()).unwrap_or_default();
    let p = args.get(1).map(|v| v.to_string()).unwrap_or_default();
    let r = args.get(2).map(|v| v.to_string()).unwrap_or_default();
    Any::Str(if let Some(pos) = s.find(p.as_str()) {
        s[..pos].to_string() + r.as_str() + &s[pos + p.len()..]
    } else { s })
}
pub fn spork_product(v: &Any) -> Any {
    if let Any::Array(a) = v { Any::Num(a.borrow().iter().map(spork_to_num).product::<f64>()) }
    else { Any::Nil }
}
pub fn spork_band(a: &Any, b: &Any) -> Any { Any::Num(((spork_to_num(a) as i64) & (spork_to_num(b) as i64)) as f64) }
pub fn spork_bor(a:  &Any, b: &Any) -> Any { Any::Num(((spork_to_num(a) as i64) | (spork_to_num(b) as i64)) as f64) }
pub fn spork_bxor(a: &Any, b: &Any) -> Any { Any::Num(((spork_to_num(a) as i64) ^ (spork_to_num(b) as i64)) as f64) }
pub fn spork_shl(a:  &Any, b: &Any) -> Any { Any::Num(((spork_to_num(a) as i64) << (spork_to_num(b) as u32)) as f64) }
pub fn spork_shr(a:  &Any, b: &Any) -> Any { Any::Num(((spork_to_num(a) as i64) >> (spork_to_num(b) as u32)) as f64) }
// `>>>`: desplazamiento lógico de 32 bits, igual que n >>> k en JS
pub fn spork_ushr(a: &Any, b: &Any) -> Any { Any::Num((((spork_to_num(a) as i64) as u32) >> ((spork_to_num(b) as i64 as u32) & 31)) as f64) }
pub fn spork_zip_hash(keys: &Any, vals: &Any) -> Any {
    if let (Any::Array(ks), Any::Array(vs)) = (keys, vals) {
        let result: SporkHash = ks.borrow().iter()
            .zip(vs.borrow().iter())
            .map(|(k, v)| (k.to_string(), v.clone())).collect();
        Any::Hash(Rc::new(RefCell::new(result)))
    } else { Any::Nil }
}

pub fn spork_to_vec(v: &Any) -> Vec<Any> {
    if let Any::Array(a) = v { a.borrow().clone() } else { vec![v.clone()] }
}

pub fn spork_hash_from_pairs(pairs: Vec<(String, Any)>) -> Any {
    let mut m = SporkHash::new();
    for (k, v) in pairs { m.insert(k, v); }
    Any::Hash(Rc::new(RefCell::new(m)))
}

pub fn spork_shuffle(v: &Any) -> Any {
    if let Any::Array(a) = v {
        let mut arr = a.borrow().clone();
        // Fisher-Yates con generador simple basado en len
        let n = arr.len();
        for i in (1..n).rev() {
            // Pseudo-random usando xorshift simple
            let j = (i as u64).wrapping_mul(6364136223846793005u64).wrapping_add(1442695040888963407u64) as usize % (i + 1);
            arr.swap(i, j);
        }
        Any::Array(Rc::new(RefCell::new(arr)))
    } else { v.clone() }
}

/// `ps[i]` en código tipado: el objeto struct del elemento i (clon del Rc), sin pasar por spork_index ni Any::Num.
pub fn spork_obj_at(arr: &Any, i: f64) -> Any {
    if let Any::Array(a) = arr {
        if let Some(v) = a.borrow().get(i as usize) { return v.clone(); }
    }
    Any::Nil
}

/// Escritura v[i] = x sobre un Vec<f64> nativo fuera del camino rápido: índice negativo desde el final; si pasa del final, extiende con NaN (como nil).
#[cold]
pub fn spork_vec_set(v: &mut Vec<f64>, i: i64, x: f64) {
    let real = if i < 0 { v.len() as i64 + i } else { i };
    if real < 0 { return; }
    let real = real as usize;
    while v.len() <= real { v.push(f64::NAN); }
    v[real] = x;
}

/// a[i][k] sin clonar la fila intermedia: mismo resultado que spork_index(&spork_index(a, i), k).
#[inline]
pub fn spork_index2(obj: &Any, k1: &Any, k2: &Any) -> Any {
    if let Any::Array(a) = obj {
        let a = a.borrow();
        let idx = spork_to_num(k1) as isize;
        let len = a.len() as isize;
        let real = if idx < 0 { len + idx } else { idx };
        if real >= 0 && (real as usize) < a.len() {
            let row = &a[real as usize];
            if let Any::Array(r) = row {
                let r = r.borrow();
                let j = spork_to_num(k2) as isize;
                let rl = r.len() as isize;
                let rr = if j < 0 { rl + j } else { j };
                return if rr >= 0 && (rr as usize) < r.len() { r[rr as usize].clone() } else { Any::Nil };
            }
            return spork_index(row, k2);
        }
        return spork_index(&Any::Nil, k2);
    }
    spork_index(&spork_index(obj, k1), k2)
}

/// m[i][k] sobre Vec<Vec<f64>> nativo: índices negativos desde el final; fuera de rango → None (nil).
#[inline(always)]
pub fn spork_nmat_get(m: &Vec<Vec<f64>>, i: f64, k: f64) -> Option<f64> {
    let (i, k) = (i as i64, k as i64);
    let row = if i >= 0 { m.get(i as usize) } else { m.get((m.len() as i64 + i) as usize) }?;
    if k >= 0 { row.get(k as usize).copied() } else { row.get((row.len() as i64 + k) as usize).copied() }
}

/// m[i][k] = x: fila inexistente → no hace nada (como asignar sobre nil); columna pasada del final → extiende con 0.0.
#[inline(always)]
pub fn spork_nmat_set(m: &mut Vec<Vec<f64>>, i: f64, k: f64, x: f64) {
    let (i, k) = (i as i64, k as i64);
    let ri = if i >= 0 { i } else { m.len() as i64 + i };
    if ri < 0 || ri as usize >= m.len() { return; }
    let row = &mut m[ri as usize];
    let ki = if k >= 0 { k } else { row.len() as i64 + k };
    if ki < 0 { return; }
    let ki = ki as usize;
    if ki >= row.len() { row.resize(ki + 1, 0.0); }
    row[ki] = x;
}

/// a % b sobre f64 con resto no negativo (= rem_euclid). Camino rápido: si ambos son enteros representables, resto entero (evita fmod).
#[inline(always)]
pub fn spork_fmod(a: f64, b: f64) -> f64 {
    if a != 0.0 && a.abs() < 9.0e15 && b.abs() < 9.0e15 && b != 0.0 {
        let (ia, ib) = (a as i64, b as i64);
        if ia as f64 == a && ib as f64 == b && ib != 0 { return ia.rem_euclid(ib) as f64; }
    }
    a.rem_euclid(b)
}
