// generado por rs_typed (experimento): sin SporkValue, sin runtime
#![allow(non_camel_case_types, non_snake_case, unused_mut, unused_variables, unused_parens, dead_code)]
fn __now() -> f64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs_f64() * 1000.0 }

fn __input(p: &str) -> String {
    use std::io::{Write, BufRead};
    print!("{}", p); std::io::stdout().flush().ok();
    let mut l = String::new(); std::io::stdin().lock().read_line(&mut l).ok();
    l.trim_end_matches(['\n', '\r']).to_string()
}
fn main() {
    let mut x: f64 = ((2_i64 as f64)).sqrt();
    print!("{}\n", x);
    print!("{}\n", (x).powf((2_i64 as f64)));
    let mut angle: f64 = std::f64::consts::PI / (2_i64 as f64);
    print!("{}\n", angle);
    print!("{}\n", (angle).sin());
    let mut width: i64 = 23_i64;
    let mut height: i64 = 17_i64;
    let mut area: i64 = width * height;
    print!("{}\n", format!("The area is  {}", area));
    print!("{} {}\n", String::from("The area is "), area);
    let mut circumference: i64 = 2_i64 * (width + height);
    print!("{}\n", format!("The circumference is  {}", circumference));
    print!("{} {}\n", String::from("The circumference is "), circumference);
    let mut kmh: i64 = __input(&String::from("Type the velocity in Km/h:\n")).trim().parse::<i64>().unwrap_or(0);
    let mut mts: f64 = (kmh as f64) / 3.6_f64;
    print!("{} {} {} {}\n", kmh, String::from("converted in m/s is "), mts, String::from("meters per second"));
}
