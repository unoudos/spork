// Generado por Spork (wasmc{} tipado): Rust puro, sin runtime.

/// Rango de Spork: asciende o desciende según los extremos.
fn __rng(a: i64, b: i64, inclusive: bool) -> impl Iterator<Item = i64> {
    let step = if b >= a { 1 } else { -1 };
    let n = (b - a).abs() + i64::from(inclusive);
    (0..n).map(move |k| a + k * step)
}

#[unsafe(no_mangle)]
pub extern "C" fn suma_cuadrados(n: i64) -> i64 {
    let mut total: i64 = 0;
    for i in __rng(1, n, true) {
        total += i * i;
    }
    total
}

#[unsafe(no_mangle)]
pub extern "C" fn hipotenusa(a: f64, b: f64) -> f64 {
    (a * a + b * b).sqrt()
}

