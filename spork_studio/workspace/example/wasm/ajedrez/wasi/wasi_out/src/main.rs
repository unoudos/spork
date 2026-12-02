// Generado por emitter_rs.ts — Spork → Rust
// No editar manualmente.
#![allow(unused_variables, unused_mut, dead_code, unused_imports, unreachable_code, unused_assignments, non_snake_case, static_mut_refs)]

mod runtime;
mod prelude;

use runtime::*;
use prelude::*;
use std::rc::Rc;
use std::cell::RefCell;

fn granos_en_escaque(escaque: SporkValue) -> SporkValue {

    let n = spork_to_num(&escaque) as u32;
    let g: u128 = 1u128 << (n - 1);
    return SporkValue::Str(g.to_string());

}

fn main() {
    let mut escaque: SporkValue = SporkValue::Nil;
    for __spk_it in spork_iter(&spork_range(&SporkValue::Num(1_f64), &SporkValue::Num(65_f64), true)) {
        escaque = __spk_it;
        let _ = { spork_print(vec![SporkValue::Str(format!("Escaque {}: granos {}", spork_to_str(&escaque), spork_to_str(&granos_en_escaque(escaque.clone()))))]); SporkValue::Nil };
    }
}