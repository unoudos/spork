// Generado por Spork (#@rs-spk): Rust tipado + Any donde no se pudo tipar.

#![allow(unused_imports, unused_assignments, unused_variables)]
#[allow(dead_code)]
mod runtime;
#[allow(dead_code)]
mod prelude;

use runtime::*;
use prelude::*;
use std::rc::Rc;
use std::cell::{Cell, RefCell};

impl Default for Any {
    fn default() -> Self {
        Any::Nil
    }
}

fn contar_palabras(texto: Any) -> i64 {
    spork_to_num(&spork_len(&{ let __o = texto.clone(); if matches!(spork_prop(&__o, "split"), Any::Func(_)) { spork_call(&spork_prop(&__o, "split"), vec![]) } else { spork_split_ws(&__o) } })) as i64
}

fn contar_lineas(texto: Any) -> i64 {
    spork_to_num(&spork_len(&{ let __o = texto.clone(); if matches!(spork_prop(&__o, "split"), Any::Func(_)) { spork_call(&spork_prop(&__o, "split"), vec![Any::Str(String::from("\n"))]) } else { spork_split(&__o, &Any::Str(String::from("\n"))) } })) as i64
}

fn main() {
    let texto: Any;
    let args: Any = spork_sys_args();
    if (spork_to_num(&spork_len(&args)) as i64) < 2 {
        println!("Uso: contador.wasm <archivo.txt>");
        std::process::exit(1);
    }
    if spork_eq(&spork_index(&args, &Any::Num((1) as f64)), &Any::Str(String::from("--"))) {
        texto = spork_stdin_read();
    } else {
        texto = spork_file_read(&spork_index(&args, &Any::Num((1) as f64)));
    }
    let palabras: i64 = contar_palabras(texto.clone());
    let lineas: i64 = contar_lineas(texto.clone());
    let chars: i64 = spork_to_num(&spork_len(&texto)) as i64;
    println!("Lineas:   {}", spork_str(&spork_str(&Any::Num((lineas) as f64))));
    println!("Palabras: {}", spork_str(&spork_str(&Any::Num((palabras) as f64))));
    println!("Chars:    {}", spork_str(&spork_str(&Any::Num((chars) as f64))));
}
