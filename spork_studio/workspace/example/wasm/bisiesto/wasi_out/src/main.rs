// Generado por emitter_rs.ts — Spork → Rust
// No editar manualmente.
#![allow(unused_variables, unused_mut, dead_code, unused_imports, unreachable_code, unused_assignments, non_snake_case, static_mut_refs)]

mod runtime;
mod prelude;

use runtime::*;
use prelude::*;
use std::rc::Rc;
use std::cell::RefCell;

fn es_bisiesto(anno: i64) -> String {
    if (((anno % 4_i64) == 0_i64) && !((anno % 100_i64) == 0_i64)) || ((anno % 400_i64) == 0_i64) {
        return format!("el año {} es bisiesto", anno);
    } else {
        return format!("el año {} es normal", anno);
    }
}

fn main() {
    let _ = { spork_print(vec![SporkValue::Str(es_bisiesto(spork_to_num(&SporkValue::Num(1992_f64)) as i64))]); SporkValue::Nil };
    let _ = { spork_print(vec![SporkValue::Str(es_bisiesto(spork_to_num(&SporkValue::Num(2015_f64)) as i64))]); SporkValue::Nil };
}