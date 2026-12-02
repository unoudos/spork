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
    let mut notas: Vec<f64> = Vec::new();
    let mut edades: Vec<i64> = Vec::new();
    notas = vec![5.5_f64, 8.0_f64, 3.25_f64, 9.5_f64, 6.75_f64, 4.0_f64, 7.5_f64];
    let _ = { spork_print(vec![SporkValue::Str("suma con +0.5:".to_string())]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Num((notas.iter().copied().map(|n| n + 0.5_f64)).sum::<f64>() as f64)]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Str("suma aprobados (>=5):".to_string())]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Num((notas.iter().copied().filter(|&n| n >= 5.0_f64)).sum::<f64>() as f64)]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Str("nº aprobados:".to_string())]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Num((notas.iter().copied().filter(|&n| n >= 5.0_f64)).count() as f64)]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Str("cadena triple:".to_string())]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Num((notas.iter().copied().map(|n| n + 1.0_f64).filter(|&n| n > 8.0_f64)).sum::<f64>() as f64)]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Str("máximo tras doblar:".to_string())]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Num((notas.iter().copied().map(|n| n * 2.0_f64)).fold(f64::NEG_INFINITY, f64::max))]); SporkValue::Nil };
    edades = vec![19_i64, 22_i64, 17_i64, 30_i64, 25_i64, 16_i64, 21_i64];
    let _ = { spork_print(vec![SporkValue::Str("suma mayores de edad:".to_string())]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Num((edades.iter().copied().filter(|&e| e >= 18_i64)).sum::<i64>() as f64)]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Str("=== fin encadenado ===".to_string())]); SporkValue::Nil };
}