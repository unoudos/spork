// Generado por emitter_rs.ts — Spork wasmc{} → Rust puro (sin wasm-bindgen)
// No editar manualmente.
#![allow(unused_variables, unused_mut, dead_code, unused_imports, non_snake_case,
         unreachable_code, unused_assignments, static_mut_refs)]

mod runtime;
mod prelude;

use runtime::*;
use prelude::*;
use std::rc::Rc;
use std::cell::RefCell;

#[unsafe(no_mangle)]
pub extern "C" fn suma(a: i64, b: i64) -> i64 {

    return a + b;
}
fn __fibonacci_inner(n: i64) -> i64 {
    thread_local! {
        static CACHE: std::cell::RefCell<std::collections::HashMap<i64, i64>>
            = std::cell::RefCell::new(std::collections::HashMap::new());
    }
    if let Some(__hit) = CACHE.with(|c| c.borrow().get(&n).copied()) { return __hit; }
    if n <= 1_i64 {
        let __memo_r = n;
    CACHE.with(|c| c.borrow_mut().insert(n, __memo_r));
    return __memo_r;
    }
    let __memo_r = __fibonacci_inner(n - 1_i64) + __fibonacci_inner(n - 2_i64);
    CACHE.with(|c| c.borrow_mut().insert(n, __memo_r));
    return __memo_r;
}

#[unsafe(no_mangle)]
pub extern "C" fn fibonacci(n: i64) -> i64 {
    __fibonacci_inner(n)
}