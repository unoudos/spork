// generado por rs_typed (experimento): sin SporkValue, sin runtime
#![allow(non_camel_case_types, non_snake_case, unused_mut, unused_variables, unused_parens, dead_code)]
fn __now() -> f64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs_f64() * 1000.0 }

fn __rand(a: i64, b: i64) -> i64 {
    thread_local! { static S: std::cell::Cell<u64> = std::cell::Cell::new(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos() as u64 | 1); }
    S.with(|s| { let mut x = s.get(); x ^= x << 13; x ^= x >> 7; x ^= x << 17; s.set(x); if b < a { return a; } a + (x % ((b - a + 1) as u64)) as i64 })
}
fn main() {
    let mut sc: f64 = 0.0_f64;
    let mut nc: f64 = 0.0_f64;
    for i in (0_i64..1000000_i64) {
        let mut premio: i64 = __rand(0, (3_i64) - 1);
        let mut elec: i64 = __rand(0, (3_i64) - 1);
        if premio == elec {
            nc = nc + (1_i64 as f64);
        } else {
            sc = sc + (1_i64 as f64);
        }
    }
    let mut total: f64 = sc + nc;
    let mut asc: f64 = ((100_i64 as f64) * sc) / total;
    let mut anc: f64 = ((100_i64 as f64) * nc) / total;
    print!("{}\n", format!("La probabilidad de ganar cambiando es aprox. un {} %, y sin cambiar {} %.", asc, anc));
    print!("{}\n", format!("La probabilidad de ganar cambiando es aprox. un {} %, y sin cambiar {} %.", (asc).round(), (anc).round()));
}
