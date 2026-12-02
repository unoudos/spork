// Generado por emitter_rs.ts — Spork → Rust
// No editar manualmente.
#![allow(unused_variables, unused_mut, dead_code, unused_imports, unreachable_code, unused_assignments, non_snake_case, static_mut_refs)]

mod runtime;
mod prelude;

use runtime::*;
use prelude::*;
use std::rc::Rc;
use std::cell::RefCell;

fn contar_palabras(texto: SporkValue) -> SporkValue {
    return spork_len(&spork_split_ws(&texto));
}
fn contar_lineas(texto: SporkValue) -> SporkValue {
    return spork_len(&spork_split(&texto, &SporkValue::Str("\n".to_string())));
}

fn main() {
    let mut args: SporkValue = SporkValue::Nil;
    let mut texto: SporkValue = SporkValue::Nil;
    let mut palabras: SporkValue = SporkValue::Nil;
    let mut lineas: SporkValue = SporkValue::Nil;
    let mut chars: SporkValue = SporkValue::Nil;
    args = spork_sys_args();
    if spork_truthy(&SporkValue::Bool(spork_cmp(&spork_len(&args), &SporkValue::Num(2_f64)) == std::cmp::Ordering::Less)) {
        let _ = { spork_print(vec![SporkValue::Str("Uso: contador.wasm <archivo.txt>".to_string())]); SporkValue::Nil };
        let _ = { std::process::exit(spork_to_num(&SporkValue::Num(1_f64)) as i32); #[allow(unreachable_code)] SporkValue::Nil };
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&spork_index(&args, &SporkValue::Num(1_f64)), &SporkValue::Str("--".to_string())))) {
        texto = spork_stdin_read();
    } else {
        texto = spork_file_read(&spork_index(&args, &SporkValue::Num(1_f64)));
    }
    palabras = contar_palabras(texto.clone());
    lineas = contar_lineas(texto.clone());
    chars = spork_len(&texto);
    let _ = { spork_print(vec![spork_add(SporkValue::Str("Lineas:   ".to_string()).clone(), spork_str(&lineas).clone())]); SporkValue::Nil };
    let _ = { spork_print(vec![spork_add(SporkValue::Str("Palabras: ".to_string()).clone(), spork_str(&palabras).clone())]); SporkValue::Nil };
    let _ = { spork_print(vec![spork_add(SporkValue::Str("Chars:    ".to_string()).clone(), spork_str(&chars).clone())]); SporkValue::Nil };
}