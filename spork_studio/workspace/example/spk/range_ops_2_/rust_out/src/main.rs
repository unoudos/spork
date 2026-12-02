// generado por rs_typed (experimento): sin SporkValue, sin runtime
#![allow(unused_mut, unused_variables, unused_parens, dead_code)]
fn __now() -> f64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs_f64() * 1000.0 }

fn __rng(a: i64, b: i64, incl: bool) -> Vec<i64> {
    let s: i64 = if b >= a { 1 } else { -1 };
    (0..((b - a).abs() + if incl { 1 } else { 0 })).map(|k| a + k * s).collect()
}
fn __range(a: i64, b: i64, st: i64) -> Vec<i64> {
    let mut v = Vec::new(); let mut i = a; let st = if st == 0 { 1 } else { st };
    while (st > 0 && i < b) || (st < 0 && i > b) { v.push(i); i += st; }
    v
}
fn main() {
    print!("{}\n", format!("[ {} ]", __rng(1_i64, 5_i64, true).iter().map(|x| x.to_string()).collect::<Vec<String>>().join(", ")));
    print!("{}\n", format!("[ {} ]", __rng(1_i64, 5_i64, true).iter().map(|x| x.to_string()).collect::<Vec<String>>().join(", ")));
    let mut total: i64 = 0_i64;
    for i in 1_i64..=10_i64 {
        total += i;
    }
    print!("{}\n", total);
    let mut pares: Vec<i64> = __rng(1_i64, 10_i64, true).iter().cloned().filter(|x| { let x = x.clone(); (x % 2_i64) == 0_i64 }).collect::<Vec<i64>>();
    print!("{}\n", format!("[ {} ]", pares.iter().map(|x| x.to_string()).collect::<Vec<String>>().join(", ")));
    print!("{}\n", (__rng(1_i64, 8_i64, true).len() as i64));
    print!("{}\n", format!("[ {} ]", __range(0_i64, 10_i64, 2_i64).iter().map(|x| x.to_string()).collect::<Vec<String>>().join(", ")));
    print!("{}\n", format!("[ {} ]", __rng(5_i64, 1_i64, true).iter().map(|x| x.to_string()).collect::<Vec<String>>().join(", ")));
    print!("{}\n", format!("[ {} ]", __rng(3_i64, 0_i64, true).iter().map(|x| x.to_string()).collect::<Vec<String>>().join(", ")));
    let mut resultado: Vec<i64> = Vec::new();
    { let (__a, __b) = (5_i64, 1_i64); let __s: i64 = if __b >= __a { 1 } else { -1 };
    for __k in 0..((__b - __a).abs() + 1) { let i: i64 = __a + __k * __s;
        resultado.push(i);
    } }
    print!("{}\n", format!("[ {} ]", resultado.iter().map(|x| x.to_string()).collect::<Vec<String>>().join(", ")));
}
