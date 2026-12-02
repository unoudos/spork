// Generado por emitter_rs.ts — Spork → Rust
// No editar manualmente.
#![allow(unused_variables, unused_mut, dead_code, unused_imports, unreachable_code, unused_assignments, non_snake_case, static_mut_refs, unused_parens, non_camel_case_types)]

mod runtime;
mod prelude;

use runtime::*;
use prelude::*;
use std::rc::Rc;
use std::cell::{Cell, RefCell};

thread_local! { static __G_OK: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G_ERR: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }

fn check(nombre: SporkValue, obtenido: SporkValue, esperado: SporkValue) -> SporkValue {
    let mut so = spork_to_json(&obtenido);
    let mut se = spork_to_json(&esperado);
    if spork_truthy(&SporkValue::Bool(spork_eq(&so, &se))) {
        spork_print(vec![spork_add(SporkValue::Str("  ✔ ".to_string()), nombre.clone())]);
        __G_OK.with(|__g| *__g.borrow_mut() = SporkValue::Num((spork_to_num(&spork_add(__G_OK.with(|__g| __g.borrow().clone()).clone(), SporkValue::Num(1_f64))) as f64)));
    } else {
        spork_print(vec![spork_add(SporkValue::Str("  ✘ ".to_string()), nombre.clone())]);
        spork_print(vec![spork_add(SporkValue::Str("      esperado: ".to_string()), se.clone())]);
        spork_print(vec![spork_add(SporkValue::Str("      obtenido: ".to_string()), so.clone())]);
        __G_ERR.with(|__g| *__g.borrow_mut() = SporkValue::Num((spork_to_num(&spork_add(__G_ERR.with(|__g| __g.borrow().clone()).clone(), SporkValue::Num(1_f64))) as f64)));
    }
    SporkValue::Nil
}
fn check_cerca(nombre: SporkValue, obtenido: SporkValue, esperado: SporkValue) -> SporkValue {
    let mut obtenido: f64 = spork_to_num(&obtenido);
    let mut esperado: f64 = spork_to_num(&esperado);
    let mut diff: f64 = (obtenido - esperado);
    if (diff < 0_f64) {
        diff = (diff * (-1_f64));
    }
    if spork_truthy(&SporkValue::Bool(spork_cmp(&SporkValue::Num(diff), &SporkValue::Num(0.001_f64)) == std::cmp::Ordering::Less)) {
        spork_print(vec![spork_add(SporkValue::Str("  ✔ ".to_string()), nombre.clone())]);
        __G_OK.with(|__g| *__g.borrow_mut() = SporkValue::Num((spork_to_num(&spork_add(__G_OK.with(|__g| __g.borrow().clone()).clone(), SporkValue::Num(1_f64))) as f64)));
    } else {
        spork_print(vec![spork_add(SporkValue::Str("  ✘ ".to_string()), nombre.clone())]);
        spork_print(vec![spork_add(SporkValue::Str("      esperado: ".to_string()), spork_str(&SporkValue::Num(esperado)).clone())]);
        spork_print(vec![spork_add(SporkValue::Str("      obtenido: ".to_string()), spork_str(&SporkValue::Num(obtenido)).clone())]);
        __G_ERR.with(|__g| *__g.borrow_mut() = SporkValue::Num((spork_to_num(&spork_add(__G_ERR.with(|__g| __g.borrow().clone()).clone(), SporkValue::Num(1_f64))) as f64)));
    }
    SporkValue::Nil
}

fn main() {
    __G_OK.with(|__g| *__g.borrow_mut() = SporkValue::Num(0_f64));
    __G_ERR.with(|__g| *__g.borrow_mut() = SporkValue::Num(0_f64));
    let mut nums = SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(3_f64), SporkValue::Num(1_f64), SporkValue::Num(4_f64), SporkValue::Num(1_f64), SporkValue::Num(5_f64), SporkValue::Num(9_f64), SporkValue::Num(2_f64), SporkValue::Num(6_f64), SporkValue::Num(5_f64), SporkValue::Num(3_f64), SporkValue::Num(5_f64)])));
    let mut p1 = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("nombre".to_string(), SporkValue::Str("Ana".to_string())), ("edad".to_string(), SporkValue::Num(30_f64))]))));
    let mut p2 = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("nombre".to_string(), SporkValue::Str("Luis".to_string())), ("edad".to_string(), SporkValue::Num(25_f64))]))));
    let mut p3 = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("nombre".to_string(), SporkValue::Str("Eva".to_string())), ("edad".to_string(), SporkValue::Num(35_f64))]))));
    let mut personas = SporkValue::Array(Rc::new(RefCell::new(vec![p1.clone(), p2.clone(), p3.clone()])));
    spork_print(vec![SporkValue::Str("".to_string())]);
    spork_print(vec![SporkValue::Str("── Funciones existentes ─────────────────────────────────────────".to_string())]);
    let _ = check(SporkValue::Str("map".to_string()), spork_map(&nums, &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return spork_mul(&__spork_item.clone(), &SporkValue::Num(2_f64));
    SporkValue::Nil
})))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(6_f64), SporkValue::Num(2_f64), SporkValue::Num(8_f64), SporkValue::Num(2_f64), SporkValue::Num(10_f64), SporkValue::Num(18_f64), SporkValue::Num(4_f64), SporkValue::Num(12_f64), SporkValue::Num(10_f64), SporkValue::Num(6_f64), SporkValue::Num(10_f64)]))));
    let _ = check(SporkValue::Str("filter".to_string()), spork_filter(&nums, &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return SporkValue::Bool(spork_cmp(&__spork_item.clone(), &SporkValue::Num(4_f64)) == std::cmp::Ordering::Greater);
    SporkValue::Nil
})))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(5_f64), SporkValue::Num(9_f64), SporkValue::Num(6_f64), SporkValue::Num(5_f64), SporkValue::Num(5_f64)]))));
    let _ = check(SporkValue::Str("sort".to_string()), spork_sort(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(3_f64), SporkValue::Num(1_f64), SporkValue::Num(2_f64)])))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)]))));
    let _ = check(SporkValue::Str("sort_by".to_string()), spork_map(&spork_sort_by(&personas, &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return spork_prop(&__spork_item.clone(), "edad");
    SporkValue::Nil
})))), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return spork_prop(&__spork_item.clone(), "nombre");
    SporkValue::Nil
})))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("Luis".to_string()), SporkValue::Str("Ana".to_string()), SporkValue::Str("Eva".to_string())]))));
    let _ = check(SporkValue::Str("uniq".to_string()), spork_uniq(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64), SporkValue::Num(3_f64), SporkValue::Num(3_f64)])))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)]))));
    let _ = check(SporkValue::Str("reverse_a".to_string()), spork_reverse(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)])))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(3_f64), SporkValue::Num(2_f64), SporkValue::Num(1_f64)]))));
    let _ = check(SporkValue::Str("flatten".to_string()), spork_flatten(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64)]))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(3_f64), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(4_f64), SporkValue::Num(5_f64)])))])))])))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64), SporkValue::Num(4_f64), SporkValue::Num(5_f64)]))));
    let _ = check(SporkValue::Str("compact".to_string()), spork_compact(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Nil, SporkValue::Num(2_f64), SporkValue::Nil, SporkValue::Num(3_f64)])))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)]))));
    let _ = check(SporkValue::Str("take".to_string()), spork_take(&nums, &SporkValue::Num(3_f64)), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(3_f64), SporkValue::Num(1_f64), SporkValue::Num(4_f64)]))));
    let _ = check(SporkValue::Str("drop".to_string()), spork_drop(&nums, &SporkValue::Num(8_f64)), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(5_f64), SporkValue::Num(3_f64), SporkValue::Num(5_f64)]))));
    let _ = check(SporkValue::Str("first".to_string()), spork_first(&nums), SporkValue::Num(3_f64));
    let _ = check(SporkValue::Str("last".to_string()), spork_last(&nums), SporkValue::Num(5_f64));
    let _ = check(SporkValue::Str("sum".to_string()), spork_sum(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64), SporkValue::Num(4_f64), SporkValue::Num(5_f64)])))), SporkValue::Num(15_f64));
    let _ = check(SporkValue::Str("product".to_string()), spork_product(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64), SporkValue::Num(4_f64)])))), SporkValue::Num(24_f64));
    let _ = check(SporkValue::Str("min_a".to_string()), spork_min_a(&nums), SporkValue::Num(1_f64));
    let _ = check(SporkValue::Str("max_a".to_string()), spork_max_a(&nums), SporkValue::Num(9_f64));
    let _ = check(SporkValue::Str("count".to_string()), spork_count(&nums, None), SporkValue::Num(11_f64));
    let _ = check(SporkValue::Str("count fn".to_string()), spork_count(&nums, Some(&SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return SporkValue::Bool(spork_cmp(&__spork_item.clone(), &SporkValue::Num(4_f64)) == std::cmp::Ordering::Greater);
    SporkValue::Nil
}))))), SporkValue::Num(5_f64));
    let _ = check(SporkValue::Str("find".to_string()), spork_find(&nums, &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return SporkValue::Bool(spork_cmp(&__spork_item.clone(), &SporkValue::Num(4_f64)) == std::cmp::Ordering::Greater);
    SporkValue::Nil
})))), SporkValue::Num(5_f64));
    let _ = check(SporkValue::Str("any_q".to_string()), spork_any_q(&nums, &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return SporkValue::Bool(spork_cmp(&__spork_item.clone(), &SporkValue::Num(8_f64)) == std::cmp::Ordering::Greater);
    SporkValue::Nil
})))), SporkValue::Bool(true));
    let _ = check(SporkValue::Str("all_q".to_string()), spork_all_q(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)]))), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return SporkValue::Bool(spork_cmp(&__spork_item.clone(), &SporkValue::Num(0_f64)) == std::cmp::Ordering::Greater);
    SporkValue::Nil
})))), SporkValue::Bool(true));
    let _ = check(SporkValue::Str("flat_map".to_string()), spork_flat_map(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)]))), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return SporkValue::Array(Rc::new(RefCell::new(vec![__spork_item.clone(), spork_mul(&__spork_item.clone(), &SporkValue::Num(10_f64))])));
    SporkValue::Nil
})))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(10_f64), SporkValue::Num(2_f64), SporkValue::Num(20_f64), SporkValue::Num(3_f64), SporkValue::Num(30_f64)]))));
    let _ = check(SporkValue::Str("chunk".to_string()), spork_chunk(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64), SporkValue::Num(4_f64), SporkValue::Num(5_f64), SporkValue::Num(6_f64)]))), &SporkValue::Num(2_f64)), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64)]))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(3_f64), SporkValue::Num(4_f64)]))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(5_f64), SporkValue::Num(6_f64)])))]))));
    let _ = check(SporkValue::Str("join".to_string()), spork_join(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)]))), &SporkValue::Str(", ".to_string())), SporkValue::Str("1, 2, 3".to_string()));
    let _ = check(SporkValue::Str("intersection".to_string()), spork_intersection(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64), SporkValue::Num(4_f64)]))), &SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(2_f64), SporkValue::Num(4_f64), SporkValue::Num(6_f64)])))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(2_f64), SporkValue::Num(4_f64)]))));
    let _ = check(SporkValue::Str("union".to_string()), spork_union(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)]))), &SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(3_f64), SporkValue::Num(4_f64), SporkValue::Num(5_f64)])))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64), SporkValue::Num(4_f64), SporkValue::Num(5_f64)]))));
    let _ = check(SporkValue::Str("difference".to_string()), spork_difference(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64), SporkValue::Num(4_f64)]))), &SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(2_f64), SporkValue::Num(4_f64)])))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(3_f64)]))));
    let _ = check(SporkValue::Str("zip".to_string()), spork_zip(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)]))), &SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(4_f64), SporkValue::Num(5_f64), SporkValue::Num(6_f64)])))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(4_f64)]))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(2_f64), SporkValue::Num(5_f64)]))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(3_f64), SporkValue::Num(6_f64)])))]))));
    let _ = check(SporkValue::Str("zip_hash".to_string()), spork_zip_hash(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("a".to_string()), SporkValue::Str("b".to_string()), SporkValue::Str("c".to_string())]))), &SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)])))), SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("a".to_string(), SporkValue::Num(1_f64)), ("b".to_string(), SporkValue::Num(2_f64)), ("c".to_string(), SporkValue::Num(3_f64))])))));
    let _ = check(SporkValue::Str("rotate".to_string()), spork_rotate(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64), SporkValue::Num(4_f64), SporkValue::Num(5_f64)]))), &SporkValue::Num(2_f64)), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(3_f64), SporkValue::Num(4_f64), SporkValue::Num(5_f64), SporkValue::Num(1_f64), SporkValue::Num(2_f64)]))));
    let _ = check(SporkValue::Str("fill".to_string()), spork_fill(&SporkValue::Num(3_f64), &SporkValue::Num(0_f64)), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(0_f64), SporkValue::Num(0_f64), SporkValue::Num(0_f64)]))));
    let _ = check(SporkValue::Str("reduce".to_string()), spork_reduce(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64), SporkValue::Num(4_f64), SporkValue::Num(5_f64)]))), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut a = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut b = __args.get(1).cloned().unwrap_or(SporkValue::Nil);
    return spork_add(a.clone(), b.clone());
    SporkValue::Nil
}))), None), SporkValue::Num(15_f64));
    let _ = check(SporkValue::Str("shuffle size".to_string()), spork_count(&spork_shuffle(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)])))), None), SporkValue::Num(3_f64));
    let mut tally_r = spork_tally(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("a".to_string()), SporkValue::Str("b".to_string()), SporkValue::Str("a".to_string())]))));
    let _ = check(SporkValue::Str("tally a".to_string()), spork_index(&tally_r, &SporkValue::Str("a".to_string())), SporkValue::Num(2_f64));
    let _ = check(SporkValue::Str("tally b".to_string()), spork_index(&tally_r, &SporkValue::Str("b".to_string())), SporkValue::Num(1_f64));
    let mut group_r = spork_group_by(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64), SporkValue::Num(4_f64)]))), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return spork_mod(&__spork_item.clone(), &SporkValue::Num(2_f64));
    SporkValue::Nil
}))));
    let _ = check(SporkValue::Str("group_by 0".to_string()), spork_index(&group_r, &SporkValue::Num(0_f64)), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(2_f64), SporkValue::Num(4_f64)]))));
    let _ = check(SporkValue::Str("group_by 1".to_string()), spork_index(&group_r, &SporkValue::Num(1_f64)), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(3_f64)]))));
    let mut count_r = spork_count_by(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64), SporkValue::Num(4_f64), SporkValue::Num(5_f64)]))), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return SporkValue::Bool(spork_cmp(&__spork_item.clone(), &SporkValue::Num(3_f64)) == std::cmp::Ordering::Greater);
    SporkValue::Nil
}))));
    let _ = check(SporkValue::Str("count_by f".to_string()), spork_index(&count_r, &SporkValue::Str("false".to_string())), SporkValue::Num(3_f64));
    let _ = check(SporkValue::Str("count_by t".to_string()), spork_index(&count_r, &SporkValue::Str("true".to_string())), SporkValue::Num(2_f64));
    let mut zh = spork_zip_hash(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("a".to_string()), SporkValue::Str("b".to_string()), SporkValue::Str("c".to_string())]))), &SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)]))));
    let _ = check(SporkValue::Str("zip_hash a".to_string()), spork_index(&zh, &SporkValue::Str("a".to_string())), SporkValue::Num(1_f64));
    let _ = check(SporkValue::Str("zip_hash c".to_string()), spork_index(&zh, &SporkValue::Str("c".to_string())), SporkValue::Num(3_f64));
    spork_print(vec![SporkValue::Str("".to_string())]);
    spork_print(vec![SporkValue::Str("── Funciones nuevas ─────────────────────────────────────────────".to_string())]);
    let mut part = spork_partition(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64), SporkValue::Num(4_f64), SporkValue::Num(5_f64), SporkValue::Num(6_f64)]))), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return SporkValue::Bool(spork_cmp(&__spork_item.clone(), &SporkValue::Num(3_f64)) == std::cmp::Ordering::Greater);
    SporkValue::Nil
}))));
    let _ = check(SporkValue::Str("partition ok".to_string()), spork_index(&part, &SporkValue::Num(0_f64)), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(4_f64), SporkValue::Num(5_f64), SporkValue::Num(6_f64)]))));
    let _ = check(SporkValue::Str("partition ko".to_string()), spork_index(&part, &SporkValue::Num(1_f64)), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)]))));
    let _ = check(SporkValue::Str("none_q t".to_string()), spork_none_q(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)]))), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return SporkValue::Bool(spork_cmp(&__spork_item.clone(), &SporkValue::Num(10_f64)) == std::cmp::Ordering::Greater);
    SporkValue::Nil
})))), SporkValue::Bool(true));
    let _ = check(SporkValue::Str("none_q f".to_string()), spork_none_q(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)]))), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return SporkValue::Bool(spork_cmp(&__spork_item.clone(), &SporkValue::Num(2_f64)) == std::cmp::Ordering::Greater);
    SporkValue::Nil
})))), SporkValue::Bool(false));
    let _ = check(SporkValue::Str("min_by".to_string()), spork_prop(&spork_min_by(&personas, &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return spork_prop(&__spork_item.clone(), "edad");
    SporkValue::Nil
})))), "nombre"), SporkValue::Str("Luis".to_string()));
    let _ = check(SporkValue::Str("max_by".to_string()), spork_prop(&spork_max_by(&personas, &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return spork_prop(&__spork_item.clone(), "edad");
    SporkValue::Nil
})))), "nombre"), SporkValue::Str("Eva".to_string()));
    let _ = check(SporkValue::Str("find_index".to_string()), spork_find_index(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(10_f64), SporkValue::Num(20_f64), SporkValue::Num(30_f64), SporkValue::Num(40_f64)]))), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return SporkValue::Bool(spork_cmp(&__spork_item.clone(), &SporkValue::Num(25_f64)) == std::cmp::Ordering::Greater);
    SporkValue::Nil
})))), SporkValue::Num(2_f64));
    let _ = check(SporkValue::Str("index_of_q".to_string()), spork_index_of_q(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(10_f64), SporkValue::Num(20_f64), SporkValue::Num(30_f64), SporkValue::Num(40_f64)]))), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return SporkValue::Bool(spork_eq(&__spork_item.clone(), &SporkValue::Num(20_f64)));
    SporkValue::Nil
})))), SporkValue::Num(1_f64));
    let mut freq = spork_frequencies(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64), SporkValue::Num(3_f64), SporkValue::Num(3_f64)]))));
    let _ = check(SporkValue::Str("frequencies 1".to_string()), spork_index(&freq, &SporkValue::Num(1_f64)), SporkValue::Num(1_f64));
    let _ = check(SporkValue::Str("frequencies 2".to_string()), spork_index(&freq, &SporkValue::Num(2_f64)), SporkValue::Num(2_f64));
    let _ = check(SporkValue::Str("frequencies 3".to_string()), spork_index(&freq, &SporkValue::Num(3_f64)), SporkValue::Num(3_f64));
    let _ = check(SporkValue::Str("sum_by".to_string()), spork_sum_by(&personas, &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return spork_prop(&__spork_item.clone(), "edad");
    SporkValue::Nil
})))), SporkValue::Num(90_f64));
    let _ = check_cerca(SporkValue::Str("average".to_string()), spork_average(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64), SporkValue::Num(4_f64), SporkValue::Num(5_f64)])))), SporkValue::Num(3.0_f64));
    let _ = check_cerca(SporkValue::Str("avg_by".to_string()), spork_average_by(&personas, &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return spork_prop(&__spork_item.clone(), "edad");
    SporkValue::Nil
})))), SporkValue::Num(30.0_f64));
    let _ = check(SporkValue::Str("zip_with".to_string()), spork_zip_with(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)]))), &SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(10_f64), SporkValue::Num(20_f64), SporkValue::Num(30_f64)]))), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut x = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut y = __args.get(1).cloned().unwrap_or(SporkValue::Nil);
    return spork_add(x.clone(), y.clone());
    SporkValue::Nil
})))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(11_f64), SporkValue::Num(22_f64), SporkValue::Num(33_f64)]))));
    let _ = check(SporkValue::Str("sliding".to_string()), spork_sliding(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64), SporkValue::Num(4_f64), SporkValue::Num(5_f64)]))), &SporkValue::Num(3_f64)), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)]))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(2_f64), SporkValue::Num(3_f64), SporkValue::Num(4_f64)]))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(3_f64), SporkValue::Num(4_f64), SporkValue::Num(5_f64)])))]))));
    let _ = check(SporkValue::Str("flat_map_deep".to_string()), spork_flat_map_deep(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(2_f64)])))]))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(3_f64)])))]))), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return __spork_item.clone();
    SporkValue::Nil
})))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)]))));
    let _ = check(SporkValue::Str("to_pairs".to_string()), spork_to_pairs(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(10_f64), SporkValue::Num(20_f64), SporkValue::Num(30_f64)])))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(0_f64), SporkValue::Num(10_f64)]))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(20_f64)]))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(2_f64), SporkValue::Num(30_f64)])))]))));
    let mut fp = spork_from_pairs(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("a".to_string()), SporkValue::Num(1_f64)]))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("b".to_string()), SporkValue::Num(2_f64)])))]))));
    let _ = check(SporkValue::Str("from_pairs a".to_string()), spork_index(&fp, &SporkValue::Str("a".to_string())), SporkValue::Num(1_f64));
    let _ = check(SporkValue::Str("from_pairs b".to_string()), spork_index(&fp, &SporkValue::Str("b".to_string())), SporkValue::Num(2_f64));
    let _ = check(SporkValue::Str("tap".to_string()), spork_tap(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)]))), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return __spork_item.clone();
    SporkValue::Nil
})))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)]))));
    let _ = check(SporkValue::Str("each orig".to_string()), { let __v = SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)]))); spork_each(&__v, &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return spork_mul(&__spork_item.clone(), &SporkValue::Num(0_f64));
    SporkValue::Nil
})))); __v }, SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64)]))));
    spork_print(vec![SporkValue::Str("".to_string())]);
    spork_print(vec![SporkValue::Str("── Pipelines encadenados ────────────────────────────────────────".to_string())]);
    let _ = check(SporkValue::Str("pipeline base".to_string()), spork_map(&spork_sort(&spork_filter(&spork_uniq(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(3_f64), SporkValue::Num(1_f64), SporkValue::Num(4_f64), SporkValue::Num(1_f64), SporkValue::Num(5_f64), SporkValue::Num(9_f64), SporkValue::Num(2_f64), SporkValue::Num(6_f64), SporkValue::Num(5_f64), SporkValue::Num(3_f64), SporkValue::Num(5_f64)])))), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return SporkValue::Bool(spork_cmp(&__spork_item.clone(), &SporkValue::Num(3_f64)) == std::cmp::Ordering::Greater);
    SporkValue::Nil
}))))), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return spork_mul(&__spork_item.clone(), &SporkValue::Num(2_f64));
    SporkValue::Nil
})))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(8_f64), SporkValue::Num(10_f64), SporkValue::Num(12_f64), SporkValue::Num(18_f64)]))));
    let _ = check(SporkValue::Str("pipeline objs".to_string()), spork_join(&spork_map(&spork_sort_by(&personas, &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return spork_prop(&__spork_item.clone(), "edad");
    SporkValue::Nil
})))), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return spork_add(spork_add(spork_add(spork_prop(&__spork_item.clone(), "nombre").clone(), SporkValue::Str(" (".to_string())).clone(), spork_str(&spork_prop(&__spork_item.clone(), "edad")).clone()).clone(), SporkValue::Str(")".to_string()));
    SporkValue::Nil
})))), &SporkValue::Str(", ".to_string())), SporkValue::Str("Luis (25), Ana (30), Eva (35)".to_string()));
    let _ = check(SporkValue::Str("pipeline part".to_string()), spork_partition(&spork_range(&SporkValue::Num(1_f64), &SporkValue::Num(10_f64), false), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return SporkValue::Bool(spork_eq(&spork_mod(&__spork_item.clone(), &SporkValue::Num(2_f64)), &SporkValue::Num(0_f64)));
    SporkValue::Nil
})))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(2_f64), SporkValue::Num(4_f64), SporkValue::Num(6_f64), SporkValue::Num(8_f64)]))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(3_f64), SporkValue::Num(5_f64), SporkValue::Num(7_f64), SporkValue::Num(9_f64)])))]))));
    let _ = check(SporkValue::Str("pipeline sum_by".to_string()), spork_sum_by(&spork_filter(&personas, &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return SporkValue::Bool(spork_cmp(&spork_prop(&__spork_item.clone(), "edad"), &SporkValue::Num(25_f64)) == std::cmp::Ordering::Greater);
    SporkValue::Nil
})))), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return spork_prop(&__spork_item.clone(), "edad");
    SporkValue::Nil
})))), SporkValue::Num(65_f64));
    let _ = check(SporkValue::Str("pipeline sliding".to_string()), spork_map(&spork_sliding(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64), SporkValue::Num(4_f64), SporkValue::Num(5_f64)]))), &SporkValue::Num(2_f64)), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut __spork_item = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return spork_add(spork_index(&__spork_item.clone(), &SporkValue::Num(0_f64)).clone(), spork_index(&__spork_item.clone(), &SporkValue::Num(1_f64)).clone());
    SporkValue::Nil
})))), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(3_f64), SporkValue::Num(5_f64), SporkValue::Num(7_f64), SporkValue::Num(9_f64)]))));
    spork_print(vec![SporkValue::Str("".to_string())]);
    spork_print(vec![SporkValue::Str("── Resultado ────────────────────────────────────────────────────".to_string())]);
    spork_print(vec![spork_add(SporkValue::Str("  Total:   ".to_string()), spork_str(&spork_add(__G_OK.with(|__g| __g.borrow().clone()).clone(), __G_ERR.with(|__g| __g.borrow().clone()).clone())).clone())]);
    spork_print(vec![spork_add(SporkValue::Str("  Passed:  ".to_string()), spork_str(&__G_OK.with(|__g| __g.borrow().clone())).clone())]);
    spork_print(vec![spork_add(SporkValue::Str("  Failed:  ".to_string()), spork_str(&__G_ERR.with(|__g| __g.borrow().clone())).clone())]);
    spork_print(vec![SporkValue::Str("".to_string())]);
}