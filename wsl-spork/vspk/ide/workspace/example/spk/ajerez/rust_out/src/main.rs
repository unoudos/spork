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
    let mut granos: SporkValue = SporkValue::Nil;
    let mut msg: SporkValue = SporkValue::Nil;
    let _ = { spork_print(vec![SporkValue::Str("inicio".to_string())]); SporkValue::Nil };
    granos = SporkValue::Num(1_f64);
    {
        let __f_0: i64 = 1_i64; let __t_1: i64 = 65_i64;
        let __dir_2: i64 = if __f_0 <= __t_1 { 1 } else { -1 };
        let __end_3: i64 = if __f_0 <= __t_1 { __t_1 + 1 } else { __t_1 - 1 };
        for __k_4 in 0..(__end_3 - __f_0).abs() {
            let mut escaque: i64 = __f_0 + __dir_2 * __k_4;
                msg = SporkValue::Str(format!("En el escaque {} hay {}", escaque, spork_to_str(&granos)));
                let _ = { spork_print(vec![msg.clone()]); SporkValue::Nil };
                granos = spork_mul(&spork_bigint(&granos), &SporkValue::Num(2_f64));
        }
    }
}