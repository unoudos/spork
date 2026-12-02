// Generado por emitter_rs.ts — Spork → Rust
// No editar manualmente.
#![allow(unused_variables, unused_mut, dead_code, unused_imports, unreachable_code, unused_assignments, non_snake_case, static_mut_refs)]

mod runtime;
mod prelude;

use runtime::*;
use prelude::*;
use std::rc::Rc;
use std::cell::RefCell;

fn main() {
    let mut precios: Vec<f64> = Vec::new();
    let mut edades: Vec<i64> = Vec::new();
    precios = vec![10.5_f64, 20.0_f64, 3.25_f64, 8.75_f64];
    let _ = { spork_print(vec![SporkValue::Str("suma:".to_string())]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Num((precios.iter().copied()).sum::<f64>() as f64)]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Str("producto:".to_string())]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Num((precios.iter().copied()).product::<f64>() as f64)]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Str("min:".to_string())]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Num((precios.iter().copied()).fold(f64::INFINITY, f64::min))]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Str("max:".to_string())]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Num((precios.iter().copied()).fold(f64::NEG_INFINITY, f64::max))]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Str("longitud:".to_string())]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Num(precios.len() as f64)]); SporkValue::Nil };
    edades = vec![30_i64, 25_i64, 40_i64, 18_i64];
    let _ = { spork_print(vec![SporkValue::Str("suma edades:".to_string())]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Num((edades.iter().copied()).sum::<i64>() as f64)]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Str("edad max:".to_string())]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Num((edades.iter().copied()).max().unwrap_or(0) as f64)]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Str("fin fase2a".to_string())]); SporkValue::Nil };
}