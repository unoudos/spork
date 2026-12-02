// Generado por emitter_rs.ts — Spork → Rust
// No editar manualmente.
#![allow(unused_variables, unused_mut, dead_code, unused_imports, unreachable_code, unused_assignments, non_snake_case, static_mut_refs)]

mod runtime;
mod prelude;

use runtime::*;
use prelude::*;
use std::rc::Rc;
use std::cell::RefCell;

fn __fibonacci_inner(n: i64) -> i64 {
    if n <= 1_i64 {
        return n;
    }
    return fibonacci(n - 1_i64) + fibonacci(n - 2_i64);
}

fn fibonacci(n: i64) -> i64 {
    thread_local! {
        static CACHE: std::cell::RefCell<std::collections::HashMap<i64, i64>>
            = std::cell::RefCell::new(std::collections::HashMap::new());
    }
    if let Some(__hit) = CACHE.with(|c| c.borrow().get(&n).copied()) {
        return __hit;
    }
    let __result = __fibonacci_inner(n);
    CACHE.with(|c| c.borrow_mut().insert(n, __result));
    __result
}

fn main() {
    let _ = { spork_print(vec![SporkValue::Num(fibonacci(spork_to_num(&SporkValue::Num(64_f64)) as i64) as f64)]); SporkValue::Nil };
}