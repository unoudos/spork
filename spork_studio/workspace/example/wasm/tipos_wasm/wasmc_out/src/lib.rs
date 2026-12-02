// Generado por Spork (wasmc{} tipado): Rust puro, sin runtime.

use std::cell::RefCell;

/// Rango de Spork: asciende o desciende según los extremos.
fn __rng(a: i64, b: i64, inclusive: bool) -> impl Iterator<Item = i64> {
    let step = if b >= a { 1 } else { -1 };
    let n = (b - a).abs() + i64::from(inclusive);
    (0..n).map(move |k| a + k * step)
}

#[derive(Clone, Copy, Debug, Default)]
struct V {
    x: f64,
    y: f64,
}

fn repetir(s: String, n: i64) -> String {
    let mut r: String = String::from("");
    for _i in __rng(1, n, true) {
        r = format!("{}{}", r, s);
    }
    r
}

fn promedio(v: &[f64]) -> f64 {
    let mut t: f64 = 0.0;
    for x in v.iter().copied() {
        t += x;
    }
    t / ((v.len() as i64) as f64)
}

fn escalar(v: &[f64], k: f64) -> Vec<f64> {
    let mut out: Vec<f64> = Vec::new();
    for x in v.iter().copied() {
        out.push(x * k);
    }
    out
}

fn suma(a: V, b: V) -> V {
    V { x: a.x + b.x, y: a.y + b.y }
}

fn es_par(n: i64) -> bool {
    n % 2 == 0
}

thread_local! {
    static OUT_REPETIR: RefCell<String> = const { RefCell::new(String::new()) };
}

#[unsafe(export_name = "__repetir_ptr")]
pub extern "C" fn out_repetir_ptr() -> i32 {
    OUT_REPETIR.with(|o| o.borrow().as_ptr() as usize as i32)
}

#[unsafe(export_name = "__repetir_len")]
pub extern "C" fn out_repetir_len() -> i32 {
    OUT_REPETIR.with(|o| o.borrow().len() as i32)
}

/// # Safety
/// Los punteros deben venir de `__alloc_f64`/`__alloc_u8` con la longitud indicada.
#[unsafe(export_name = "repetir")]
pub unsafe extern "C" fn repetir_abi(s_ptr: *const u8, s_len: i32, n: i32) {
    let s = String::from_utf8_lossy(unsafe { std::slice::from_raw_parts(s_ptr, s_len as usize) }).into_owned();
    let r = repetir(s, n as i64);
    OUT_REPETIR.with(|o| *o.borrow_mut() = r);
}

/// # Safety
/// Los punteros deben venir de `__alloc_f64`/`__alloc_u8` con la longitud indicada.
#[unsafe(export_name = "promedio")]
pub unsafe extern "C" fn promedio_abi(v_ptr: *const f64, v_len: i32) -> f64 {
    let v = unsafe { std::slice::from_raw_parts(v_ptr, v_len as usize) };
    promedio(v)
}

thread_local! {
    static OUT_ESCALAR: RefCell<Vec<f64>> = const { RefCell::new(Vec::new()) };
}

#[unsafe(export_name = "__escalar_ptr")]
pub extern "C" fn out_escalar_ptr() -> i32 {
    OUT_ESCALAR.with(|o| o.borrow().as_ptr() as usize as i32)
}

#[unsafe(export_name = "__escalar_len")]
pub extern "C" fn out_escalar_len() -> i32 {
    OUT_ESCALAR.with(|o| o.borrow().len() as i32)
}

/// # Safety
/// Los punteros deben venir de `__alloc_f64`/`__alloc_u8` con la longitud indicada.
#[unsafe(export_name = "escalar")]
pub unsafe extern "C" fn escalar_abi(v_ptr: *const f64, v_len: i32, k: f64) {
    let v = unsafe { std::slice::from_raw_parts(v_ptr, v_len as usize) };
    let r = escalar(v, k);
    OUT_ESCALAR.with(|o| *o.borrow_mut() = r);
}

thread_local! {
    static OUT_SUMA: RefCell<Vec<f64>> = const { RefCell::new(Vec::new()) };
}

#[unsafe(export_name = "__suma_ptr")]
pub extern "C" fn out_suma_ptr() -> i32 {
    OUT_SUMA.with(|o| o.borrow().as_ptr() as usize as i32)
}

#[unsafe(export_name = "__suma_len")]
pub extern "C" fn out_suma_len() -> i32 {
    OUT_SUMA.with(|o| o.borrow().len() as i32)
}

#[unsafe(export_name = "suma")]
pub extern "C" fn suma_abi(a_x: f64, a_y: f64, b_x: f64, b_y: f64) {
    let a = V { x: a_x, y: a_y };
    let b = V { x: b_x, y: b_y };
    let r = suma(a, b);
    OUT_SUMA.with(|o| *o.borrow_mut() = vec![r.x, r.y]);
}

#[unsafe(export_name = "es_par")]
pub extern "C" fn es_par_abi(n: i32) -> i32 {
    i32::from(es_par(n as i64))
}

thread_local! {
    static IN_F64: RefCell<Vec<Vec<f64>>> = const { RefCell::new(Vec::new()) };
    static IN_U8: RefCell<Vec<Vec<u8>>> = const { RefCell::new(Vec::new()) };
}

/// Reserva n f64 en la memoria wasm para que JS escriba un array de entrada.
#[unsafe(export_name = "__alloc_f64")]
pub extern "C" fn alloc_f64(n: i32) -> i32 {
    IN_F64.with(|b| {
        let mut v = vec![0.0; n.max(1) as usize];
        let p = v.as_mut_ptr() as usize as i32;
        b.borrow_mut().push(v);
        p
    })
}

/// Reserva n bytes para una cadena UTF-8 de entrada.
#[unsafe(export_name = "__alloc_u8")]
pub extern "C" fn alloc_u8(n: i32) -> i32 {
    IN_U8.with(|b| {
        let mut v = vec![0_u8; n.max(1) as usize];
        let p = v.as_mut_ptr() as usize as i32;
        b.borrow_mut().push(v);
        p
    })
}

/// Libera los buffers de entrada tras la llamada.
#[unsafe(export_name = "__free_inputs")]
pub extern "C" fn free_inputs() {
    IN_F64.with(|b| b.borrow_mut().clear());
    IN_U8.with(|b| b.borrow_mut().clear());
}
