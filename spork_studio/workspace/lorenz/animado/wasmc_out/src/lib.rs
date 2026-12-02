// Generado por Spork (wasmc{} tipado): Rust puro, sin runtime.

use std::cell::RefCell;

fn calcular_xs(n: i64, dt: f64) -> Vec<f64> {
    let mut xs: Vec<f64> = Vec::new();
    let mut x: f64 = 0.1;
    let mut y: f64 = 0.0;
    let mut z: f64 = 0.0;
    let mut i: i64 = 0;
    while i < n {
        let dx: f64 = 10.0 * (y - x);
        let dy: f64 = x * (28.0 - z) - y;
        let dz: f64 = x * y - 2.6666666666666665 * z;
        x += dx * dt;
        y += dy * dt;
        z += dz * dt;
        xs.push(x);
        i += 1;
    }
    xs
}

fn calcular_zs(n: i64, dt: f64) -> Vec<f64> {
    let mut zs: Vec<f64> = Vec::new();
    let mut x: f64 = 0.1;
    let mut y: f64 = 0.0;
    let mut z: f64 = 0.0;
    let mut i: i64 = 0;
    while i < n {
        let dx: f64 = 10.0 * (y - x);
        let dy: f64 = x * (28.0 - z) - y;
        let dz: f64 = x * y - 2.6666666666666665 * z;
        x += dx * dt;
        y += dy * dt;
        z += dz * dt;
        zs.push(z);
        i += 1;
    }
    zs
}

thread_local! {
    static OUT_CALCULAR_XS: RefCell<Vec<f64>> = const { RefCell::new(Vec::new()) };
}

#[unsafe(export_name = "__calcular_xs_ptr")]
pub extern "C" fn out_calcular_xs_ptr() -> i32 {
    OUT_CALCULAR_XS.with(|o| o.borrow().as_ptr() as usize as i32)
}

#[unsafe(export_name = "__calcular_xs_len")]
pub extern "C" fn out_calcular_xs_len() -> i32 {
    OUT_CALCULAR_XS.with(|o| o.borrow().len() as i32)
}

#[unsafe(export_name = "calcular_xs")]
pub extern "C" fn calcular_xs_abi(n: i64, dt: f64) {
    let r = calcular_xs(n, dt);
    OUT_CALCULAR_XS.with(|o| *o.borrow_mut() = r);
}

thread_local! {
    static OUT_CALCULAR_ZS: RefCell<Vec<f64>> = const { RefCell::new(Vec::new()) };
}

#[unsafe(export_name = "__calcular_zs_ptr")]
pub extern "C" fn out_calcular_zs_ptr() -> i32 {
    OUT_CALCULAR_ZS.with(|o| o.borrow().as_ptr() as usize as i32)
}

#[unsafe(export_name = "__calcular_zs_len")]
pub extern "C" fn out_calcular_zs_len() -> i32 {
    OUT_CALCULAR_ZS.with(|o| o.borrow().len() as i32)
}

#[unsafe(export_name = "calcular_zs")]
pub extern "C" fn calcular_zs_abi(n: i64, dt: f64) {
    let r = calcular_zs(n, dt);
    OUT_CALCULAR_ZS.with(|o| *o.borrow_mut() = r);
}
