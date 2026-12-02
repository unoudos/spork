// Generado por Spork (#@rs-spk): Rust puro, sin runtime.

fn __input(prompt: &str) -> String {
    use std::io::{BufRead, Write};
    print!("{}", prompt);
    std::io::stdout().flush().ok();
    let mut line = String::new();
    std::io::stdin().lock().read_line(&mut line).ok();
    line.trim_end_matches(['\n', '\r']).to_string()
}

fn main() {
    let m: i64;
    let n: i64;
    let mes: String;
    let mut dia: i64;
    println!("Indique el año a calcular");
    let anio: i64 = __input("").trim().parse::<i64>().unwrap_or(0);
    match anio {
        1583..1700 => {
            m = 22;
            n = 2;
        }
        1700..1800 => {
            m = 23;
            n = 3;
        }
        1800..1900 => {
            m = 23;
            n = 4;
        }
        1900..2100 => {
            m = 24;
            n = 5;
        }
        2100..2200 => {
            m = 24;
            n = 6;
        }
        2200..2300 => {
            m = 25;
            n = 0;
        }
        _ => {
            println!("Error: el algoritmo de Gauss solo es válido para años entre 1583 y 2299");
            std::process::exit(0);
        }
    }
    let a: i64 = anio % 19;
    let b: i64 = anio % 4;
    let c: i64 = anio % 7;
    let d: i64 = (19 * a + m) % 30;
    let e: i64 = (2 * b + 4 * c + 6 * d + n) % 7;
    if d + e < 10 {
        dia = d + e + 22;
        mes = String::from("Marzo");
    } else {
        dia = d + e - 9;
        mes = String::from("Abril");
    }
    if d + e - 9 == 25 && mes == "Abril" && d == 28 && e == 6 && a > 10 {
        dia = 18;
    }
    if d + e - 9 == 26 && mes == "Abril" {
        dia = 19;
    }
    println!("Domingo de pascuas cae {} de {}", dia, mes);
}
