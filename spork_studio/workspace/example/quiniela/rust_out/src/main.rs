// Generado por Spork (#@rs-spk): Rust tipado + Any donde no se pudo tipar.

#![allow(unused_imports, unused_assignments, unused_variables)]
#[allow(dead_code)]
mod prelude;
#[allow(dead_code)]
mod runtime;

use prelude::*;
use runtime::*;
use std::cell::{Cell, RefCell};
use std::rc::Rc;

impl Default for Any {
    fn default() -> Self {
        Any::Nil
    }
}

fn __range(a: i64, b: i64, step: i64) -> Vec<i64> {
    let step = if step == 0 { 1 } else { step };
    let mut v = Vec::new();
    let mut i = a;
    while (step > 0 && i < b) || (step < 0 && i > b) {
        v.push(i);
        i += step;
    }
    v
}

fn main() {
    println!("Descargando 65 jornadas...");
    let urls: Vec<String> = __range(1, 66, 1)
        .into_iter()
        .map(|i| {
            format!(
                "http://www.quinielista.es/xml2/porcentajes.asp?jornada={}&temporada=2025",
                i
            )
        })
        .collect::<Vec<String>>();
    let contents: Any = spork_fetch_all_encoding(
        &Any::Array(Rc::new(RefCell::new(
            urls.iter()
                .map(|e| Any::Str(e.clone()))
                .collect::<Vec<Any>>(),
        ))),
        &Any::Str(String::from("ISO-8859-1")),
    );
    for i in 1..=65 {
        println!("Jornada {}", i);
        println!(
            "{}",
            spork_str(&spork_index(&contents, &Any::Num((i - 1) as f64)))
        );
    }
}
