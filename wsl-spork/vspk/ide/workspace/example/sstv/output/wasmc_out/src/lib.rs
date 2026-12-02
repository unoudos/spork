// Generado por emitter_rs.ts — Spork wasmc{} → Rust puro (sin wasm-bindgen)
// No editar manualmente.
#![allow(unused_variables, unused_mut, dead_code, unused_imports, non_snake_case,
         unreachable_code, unused_assignments, static_mut_refs)]

mod runtime;
mod prelude;

use runtime::*;
use prelude::*;
use std::rc::Rc;
use std::cell::RefCell;

static mut __BUF_FM_PUSH: Vec<f64> = Vec::new();

#[unsafe(no_mangle)]
pub unsafe extern "C" fn fm_push(x_ptr: i32, x_len: i32, st_ptr: i32, st_len: i32, L: i32, D: i32, cr: f64, ci: f64) {
    let mut x: Vec<f64> = std::slice::from_raw_parts(x_ptr as *const f64, x_len as usize).to_vec();
    let mut st: Vec<f64> = std::slice::from_raw_parts(st_ptr as *const f64, st_len as usize).to_vec();
    let __vec: Vec<f64> = (|| -> Vec<f64> {
        let mut ln: i64 = L as i64;
        let mut dn: i64 = D as i64;
        let mut pr: f64 = st[(0_i64) as usize];
        let mut pim: f64 = st[(1_i64) as usize];
        let mut k: i64 = st[(2_i64) as usize] as i64;
        let mut s1r: f64 = st[(3_i64) as usize];
        let mut s1i: f64 = st[(4_i64) as usize];
        let mut s2r: f64 = st[(5_i64) as usize];
        let mut s2i: f64 = st[(6_i64) as usize];
        let mut zr0: f64 = st[(7_i64) as usize];
        let mut zi0: f64 = st[(8_i64) as usize];
        let mut ar: f64 = st[(9_i64) as usize];
        let mut ai: f64 = st[(10_i64) as usize];
        let mut ac: i64 = st[(11_i64) as usize] as i64;
        let mut ob: i64 = 12_i64;
        let mut n: i64 = (x.len() as i64);
        let mut res: Vec<f64> = vec![];
        let mut nn: i64 = 0_i64;
        while nn < n {
            let mut v: f64 = x[(nn) as usize];
            let mut mr: f64 = v * pr;
            let mut mi: f64 = v * pim;
            let mut nr: f64 = (pr * cr) - (pim * ci);
            pim = (pr * ci) + (pim * cr);
            pr = nr;
            s1r = (s1r + mr) - st[(ob + k) as usize];
            st[(ob + k) as usize] = mr;
            s1i = (s1i + mi) - st[((ob + ln) + k) as usize];
            st[((ob + ln) + k) as usize] = mi;
            s2r = (s2r + s1r) - st[((ob + (2_i64 * ln)) + k) as usize];
            st[((ob + (2_i64 * ln)) + k) as usize] = s1r;
            s2i = (s2i + s1i) - st[((ob + (3_i64 * ln)) + k) as usize];
            st[((ob + (3_i64 * ln)) + k) as usize] = s1i;
            k = k + 1_i64;
            if k == ln {
                k = 0_i64;
            }
            ar = (ar + (s2r * zr0)) + (s2i * zi0);
            ai = (ai + (s2i * zr0)) - (s2r * zi0);
            zr0 = s2r;
            zi0 = s2i;
            ac = ac + 1_i64;
            if ac == dn {
                res.push(ar);
                res.push(ai);
                res.push(s2r);
                res.push(s2i);
                ar = 0.0_f64;
                ai = 0.0_f64;
                ac = 0_i64;
            }
            nn = nn + 1_i64;
        }
        let mut m: f64 = (((pr * pr) + (pim * pim)) as f64).sqrt();
        let mut out: Vec<f64> = vec![pr / m, pim / m, k as f64, s1r, s1i, s2r, s2i, zr0, zi0, ar, ai, ac as f64];
        let mut j: i64 = 12_i64;
        while j < (12_i64 + (4_i64 * ln)) {
            out.push(st[(j) as usize]);
            j = j + 1_i64;
        }
        j = 0_i64;
        while j < (res.len() as i64) {
            out.push(res[(j) as usize]);
            j = j + 1_i64;
        }
        return out;
    })();
    __BUF_FM_PUSH = __vec;
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn __fm_push_ptr() -> i32 { __BUF_FM_PUSH.as_ptr() as i32 }

#[unsafe(no_mangle)]
pub unsafe extern "C" fn __fm_push_len() -> i32 { __BUF_FM_PUSH.len() as i32 }
static mut __INBUFS: Vec<Vec<f64>> = Vec::new();
// Reserva n f64 en la memoria wasm para que JS escriba un array de entrada; se liberan con __free_inputs() tras la llamada.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn __alloc_f64(n: i32) -> i32 { let mut v: Vec<f64> = vec![0.0; n.max(1) as usize]; let p = v.as_mut_ptr() as i32; __INBUFS.push(v); p }

#[unsafe(no_mangle)]
pub unsafe extern "C" fn __free_inputs() { __INBUFS.clear(); }