// Generado por Spork (wasmc{} tipado): Rust puro, sin runtime.

use std::cell::RefCell;

fn fm_push(x: &[f64], st: &mut [f64], l: i64, d: i64, cr: f64, ci: f64) -> Vec<f64> {
    let ln: i64 = l;
    let dn: i64 = d;
    let mut pr: f64 = st[0];
    let mut pim: f64 = st[1];
    let mut k: i64 = st[2] as i64;
    let mut s1r: f64 = st[3];
    let mut s1i: f64 = st[4];
    let mut s2r: f64 = st[5];
    let mut s2i: f64 = st[6];
    let mut zr0: f64 = st[7];
    let mut zi0: f64 = st[8];
    let mut ar: f64 = st[9];
    let mut ai: f64 = st[10];
    let mut ac: i64 = st[11] as i64;
    let ob: i64 = 12;
    let n: i64 = x.len() as i64;
    let mut res: Vec<f64> = Vec::new();
    let mut nn: i64 = 0;
    while nn < n {
        let v: f64 = x[nn as usize];
        let mr: f64 = v * pr;
        let mi: f64 = v * pim;
        let nr: f64 = pr * cr - pim * ci;
        pim = pr * ci + pim * cr;
        pr = nr;
        s1r = s1r + mr - st[(ob + k) as usize];
        st[(ob + k) as usize] = mr;
        s1i = s1i + mi - st[(ob + ln + k) as usize];
        st[(ob + ln + k) as usize] = mi;
        s2r = s2r + s1r - st[(ob + 2 * ln + k) as usize];
        st[(ob + 2 * ln + k) as usize] = s1r;
        s2i = s2i + s1i - st[(ob + 3 * ln + k) as usize];
        st[(ob + 3 * ln + k) as usize] = s1i;
        k += 1;
        if k == ln {
            k = 0;
        }
        ar = ar + s2r * zr0 + s2i * zi0;
        ai = ai + s2i * zr0 - s2r * zi0;
        zr0 = s2r;
        zi0 = s2i;
        ac += 1;
        if ac == dn {
            res.push(ar);
            res.push(ai);
            res.push(s2r);
            res.push(s2i);
            ar = 0.0;
            ai = 0.0;
            ac = 0;
        }
        nn += 1;
    }
    let m: f64 = (pr * pr + pim * pim).sqrt();
    let mut out: Vec<f64> = vec![pr / m, pim / m, (k as f64), s1r, s1i, s2r, s2i, zr0, zi0, ar, ai, (ac as f64)];
    let mut j: i64 = 12;
    while j < 12 + 4 * ln {
        out.push(st[j as usize]);
        j += 1;
    }
    j = 0;
    while j < (res.len() as i64) {
        out.push(res[j as usize]);
        j += 1;
    }
    out
}

thread_local! {
    static OUT_FM_PUSH: RefCell<Vec<f64>> = const { RefCell::new(Vec::new()) };
}

#[unsafe(export_name = "__fm_push_ptr")]
pub extern "C" fn out_fm_push_ptr() -> i32 {
    OUT_FM_PUSH.with(|o| o.borrow().as_ptr() as usize as i32)
}

#[unsafe(export_name = "__fm_push_len")]
pub extern "C" fn out_fm_push_len() -> i32 {
    OUT_FM_PUSH.with(|o| o.borrow().len() as i32)
}

/// # Safety
/// Los punteros deben venir de `__alloc_f64`/`__alloc_u8` con la longitud indicada.
#[unsafe(export_name = "fm_push")]
pub unsafe extern "C" fn fm_push_abi(x_ptr: *const f64, x_len: i32, st_ptr: *const f64, st_len: i32, l: i32, d: i32, cr: f64, ci: f64) {
    let x = unsafe { std::slice::from_raw_parts(x_ptr, x_len as usize) };
    let st = unsafe { std::slice::from_raw_parts_mut(st_ptr.cast_mut(), st_len as usize) };
    let r = fm_push(x, st, l as i64, d as i64, cr, ci);
    OUT_FM_PUSH.with(|o| *o.borrow_mut() = r);
}

thread_local! {
    static IN_F64: RefCell<Vec<Vec<f64>>> = const { RefCell::new(Vec::new()) };
    static IN_U8: RefCell<Vec<Vec<u8>>> = const { RefCell::new(Vec::new()) };
}

/// Reserva n f64 en la memoria wasm para que JS escriba un array de entrada.
#[unsafe(export_name = "__alloc_f64")]
pub extern "C" fn alloc_f64(n: i32) -> i32 {
    IN_F64.with(|b| {
        let mut v = vec![0.0; n.max(1) as usize];
        let p = v.as_mut_ptr() as usize as i32;
        b.borrow_mut().push(v);
        p
    })
}

/// Reserva n bytes para una cadena UTF-8 de entrada.
#[unsafe(export_name = "__alloc_u8")]
pub extern "C" fn alloc_u8(n: i32) -> i32 {
    IN_U8.with(|b| {
        let mut v = vec![0_u8; n.max(1) as usize];
        let p = v.as_mut_ptr() as usize as i32;
        b.borrow_mut().push(v);
        p
    })
}

/// Libera los buffers de entrada tras la llamada.
#[unsafe(export_name = "__free_inputs")]
pub extern "C" fn free_inputs() {
    IN_F64.with(|b| b.borrow_mut().clear());
    IN_U8.with(|b| b.borrow_mut().clear());
}
