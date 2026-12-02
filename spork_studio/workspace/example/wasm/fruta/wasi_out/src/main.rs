// Generado por emitter_rs.ts — Spork → Rust
// No editar manualmente.
#![allow(unused_variables, unused_mut, dead_code, unused_imports, unreachable_code, unused_assignments, non_snake_case, static_mut_refs)]

mod runtime;
mod prelude;

use runtime::*;
use prelude::*;
use std::rc::Rc;
use std::cell::RefCell;

fn procesar_frutas() -> String {
    let mut frutas = SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("manzana".to_string()), SporkValue::Str("pera".to_string()), SporkValue::Str("naranja".to_string()), SporkValue::Str("kiwi".to_string())])));
    let mut precios = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("manzana".to_string(), SporkValue::Num(1.5_f64)), ("pera".to_string(), SporkValue::Num(2.0_f64)), ("naranja".to_string(), SporkValue::Num(0.8_f64)), ("kiwi".to_string(), SporkValue::Num(3.5_f64))]))));
    let mut caro = spork_filter(&frutas, &{
        let precios = precios.clone();
    SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut n = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return SporkValue::Bool(spork_cmp(&spork_index(&precios, &n), &SporkValue::Num(1.2_f64)) == std::cmp::Ordering::Greater);
    SporkValue::Nil
})))
});
    let mut total = spork_sum(&spork_values(&precios));
    let mut ordenados = spork_sort_by(&frutas, &{
        let precios = precios.clone();
    SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut f = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return spork_index(&precios, &f);
    SporkValue::Nil
})))
});
    return format!("Caras: {}\nTotal: {}\nPor precio: {}", spork_to_str(&spork_join(&caro, &SporkValue::Str(", ".to_string()))), spork_to_str(&total), spork_to_str(&spork_join(&ordenados, &SporkValue::Str(", ".to_string()))));
}

fn main() {
    let _ = { spork_print(vec![SporkValue::Str(procesar_frutas())]); SporkValue::Nil };
}