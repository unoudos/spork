// Generado por Spork (wasmc{} tipado): Rust puro, sin runtime.

use std::cell::RefCell;
use std::collections::HashMap;

#[unsafe(export_name = "suma")]
pub extern "C" fn suma(a: i64, b: i64) -> i64 {
    a + b
}

#[unsafe(export_name = "fibonacci")]
pub extern "C" fn fibonacci(n: i64) -> i64 {
    thread_local! {
        static CACHE: RefCell<HashMap<i64, i64>> = RefCell::new(HashMap::new());
    }
    if let Some(v) = CACHE.with(|c| c.borrow().get(&n).cloned()) {
        return v;
    }
    let r = fibonacci_raw(n);
    CACHE.with(|c| c.borrow_mut().insert(n, r));
    r
}

fn fibonacci_raw(n: i64) -> i64 {
    if n <= 1 {
        return n;
    }
    fibonacci(n - 1) + fibonacci(n - 2)
}

