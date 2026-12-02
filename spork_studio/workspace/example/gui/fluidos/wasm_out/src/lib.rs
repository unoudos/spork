// Generado por emitter_rs.ts — Spork wasm{} → Rust+wasm_bindgen
// No editar manualmente.
#![allow(unused_variables, unused_mut, dead_code, unused_imports, non_snake_case, unreachable_code, unused_assignments, static_mut_refs, unused_parens, non_camel_case_types)]

use wasm_bindgen::prelude::*;
use wasm_bindgen::JsValue;

mod runtime;
mod prelude;

use runtime::*;
use prelude::*;
use std::rc::Rc;
use std::cell::RefCell;

// ── Memoria lineal zero-copy ────────────────────────────────────────────
// spk_alloc/spk_free: asignar buffers en la memoria WASM que JS puede leer
// directamente via __spkWasm.__mem.buffer sin serializar nada.
//
// Patrón de uso (emulador, procesamiento de imágenes, audio, etc.):
//   Rust: static mut BUF: Vec<u8> = Vec::new();
//         #[wasm_bindgen] pub fn buf_ptr() -> *const u8 { unsafe { BUF.as_ptr() } }
//         #[wasm_bindgen] pub fn buf_len() -> usize      { unsafe { BUF.len() } }
//   JS:   const px = __spkWasm.u8(buf_ptr(), buf_len()); // zero-copy
//         ctx.putImageData(new ImageData(px, w, h), 0, 0);
//
// spk_alloc — asigna N bytes en el heap WASM y devuelve el puntero.
// JS lo llama para reservar un buffer compartido antes de escribir datos.
#[wasm_bindgen]
pub fn spk_alloc(len: usize) -> *mut u8 {
    let mut buf = Vec::with_capacity(len);
    let ptr = buf.as_mut_ptr();
    std::mem::forget(buf); // JS gestiona la vida útil vía spk_free
    ptr
}

// spk_free — libera memoria reservada con spk_alloc.
#[wasm_bindgen]
pub fn spk_free(ptr: *mut u8, len: usize) {
    unsafe { drop(Vec::from_raw_parts(ptr, len, len)); }
}

// Helpers de conversión Any ↔ JsValue (via serde_json)
fn spork_from_jsvalue(v: &JsValue) -> Any {
    if let Some(n) = v.as_f64() { return Any::Num(n); }
    if let Some(b) = v.as_bool() { return Any::Bool(b); }
    if let Some(s) = v.as_string() { return Any::Str(s); }
    if v.is_null() || v.is_undefined() { return Any::Nil; }
    // Array u objeto → serializar a JSON y parsear como Any
    if let Ok(json) = js_sys::JSON::stringify(v) {
        let s: String = json.into();
        return spork_parse_json_str(&s);
    }
    Any::Nil
}

fn spork_to_jsvalue(v: &Any) -> JsValue {
    match v {
        Any::Num(n)  => JsValue::from_f64(*n),
        Any::Bool(b) => JsValue::from_bool(*b),
        Any::Str(s)  => JsValue::from_str(s),
        Any::Nil     => JsValue::NULL,
        _                   => {
            // Tipos complejos → JSON string → objeto JS
            let json = spork_to_json_str(v);
            js_sys::JSON::parse(&json).unwrap_or(JsValue::NULL)
        }
    }
}


    use wasm_bindgen::prelude::*;
    use web_sys::{HtmlCanvasElement, CanvasRenderingContext2d, ImageData};
    use js_sys::Uint8ClampedArray;

    const W: usize = 800;
    const H: usize = 600;
    const MAX_PARTICLES: usize = 3000;

    // ── SPH constants ────────────────────────────────────────────────────────
    const H_RADIUS:  f32 = 16.0;   // smoothing radius
    const H2:        f32 = H_RADIUS * H_RADIUS;
    const MASS:      f32 = 1.0;
    const REST_DENS: f32 = 300.0;
    const GAS_CONST: f32 = 2000.0;
    const VISC:      f32 = 200.0;
    const GRAVITY:   f32 = 9000.0 * -9.81 / 10000.0;
    const DT:        f32 = 0.0007;
    const BOUND_DAMPING: f32 = -0.5;

    // ── Particle state ───────────────────────────────────────────────────────
    static mut PX:   [f32; MAX_PARTICLES] = [0.0; MAX_PARTICLES];
    static mut PY:   [f32; MAX_PARTICLES] = [0.0; MAX_PARTICLES];
    static mut VX:   [f32; MAX_PARTICLES] = [0.0; MAX_PARTICLES];
    static mut VY:   [f32; MAX_PARTICLES] = [0.0; MAX_PARTICLES];
    static mut FX:   [f32; MAX_PARTICLES] = [0.0; MAX_PARTICLES];
    static mut FY:   [f32; MAX_PARTICLES] = [0.0; MAX_PARTICLES];
    static mut RHO:  [f32; MAX_PARTICLES] = [0.0; MAX_PARTICLES];
    static mut PRES: [f32; MAX_PARTICLES] = [0.0; MAX_PARTICLES];
    static mut N:    usize = 0;
    static mut MOUSE_X: f32 = -1000.0;
    static mut MOUSE_Y: f32 = -1000.0;
    static mut MOUSE_DOWN: bool = false;
    static mut FRAME_BUF: [u8; W * H * 4] = [0u8; W * H * 4];

    // ── SPH kernels ──────────────────────────────────────────────────────────
    #[inline]
    fn poly6(r2: f32) -> f32 {
        if r2 >= H2 { return 0.0; }
        let x = H2 - r2;
        315.0 / (64.0 * std::f32::consts::PI * H_RADIUS.powi(9)) * x * x * x
    }

    #[inline]
    fn spiky_grad(rx: f32, ry: f32, r: f32) -> (f32, f32) {
        if r >= H_RADIUS || r < 1e-6 { return (0.0, 0.0); }
        let x = H_RADIUS - r;
        let f = -45.0 / (std::f32::consts::PI * H_RADIUS.powi(6)) * x * x / r;
        (f * rx, f * ry)
    }

    #[inline]
    fn visc_lap(r2: f32) -> f32 {
        if r2 >= H2 { return 0.0; }
        let r = r2.sqrt();
        45.0 / (std::f32::consts::PI * H_RADIUS.powi(6)) * (H_RADIUS - r)
    }

    // ── Init: dam-break inicial ───────────────────────────────────────────────
    #[wasm_bindgen]
    pub fn init_simulation() {
        unsafe {
            N = 0;
            let mut y = H_RADIUS * 2.0;
            'outer: while y < H as f32 * 0.6 {
                let mut x = H_RADIUS * 2.0;
                while x < W as f32 * 0.4 {
                    if N >= MAX_PARTICLES { break 'outer; }
                    PX[N] = x + (N as f32 * 0.01).sin() * 0.5;
                    PY[N] = y;
                    VX[N] = 0.0;
                    VY[N] = 0.0;
                    N += 1;
                    x += H_RADIUS;
                }
                y += H_RADIUS;
            }
        }
    }

    // ── Mouse interaction ────────────────────────────────────────────────────
    #[wasm_bindgen]
    pub fn set_mouse(x: f32, y: f32, down: bool) {
        unsafe { MOUSE_X = x; MOUSE_Y = y; MOUSE_DOWN = down; }
    }

    // ── Splash: añadir partículas donde está el ratón ────────────────────────
    #[wasm_bindgen]
    pub fn splash(x: f32, y: f32) {
        unsafe {
            let r = H_RADIUS * 3.0;
            let mut added = 0;
            let mut dy = -r;
            while dy <= r && added < 12 {
                let mut dx = -r;
                while dx <= r && added < 12 {
                    if dx*dx + dy*dy <= r*r && N < MAX_PARTICLES {
                        PX[N] = x + dx;
                        PY[N] = y + dy;
                        VX[N] = 0.0;
                        VY[N] = -200.0;
                        N += 1;
                        added += 1;
                    }
                    dx += H_RADIUS;
                }
                dy += H_RADIUS;
            }
        }
    }

    // ── Paso de simulación ───────────────────────────────────────────────────
    #[wasm_bindgen]
    pub fn step() {
        unsafe {
            let n = N;

            // 1. Densidad y presión
            for i in 0..n {
                RHO[i] = 0.0;
                for j in 0..n {
                    let dx = PX[j] - PX[i];
                    let dy = PY[j] - PY[i];
                    let r2 = dx*dx + dy*dy;
                    RHO[i] += MASS * poly6(r2);
                }
                PRES[i] = GAS_CONST * (RHO[i] - REST_DENS);
            }

            // 2. Fuerzas: presión + viscosidad + gravedad + ratón
            for i in 0..n {
                let mut fpx = 0.0f32;
                let mut fpy = 0.0f32;
                let mut fvx = 0.0f32;
                let mut fvy = 0.0f32;

                for j in 0..n {
                    if i == j { continue; }
                    let dx = PX[j] - PX[i];
                    let dy = PY[j] - PY[i];
                    let r2 = dx*dx + dy*dy;
                    if r2 >= H2 || r2 < 1e-6 { continue; }
                    let r = r2.sqrt();

                    // Presión
                    let (gx, gy) = spiky_grad(dx, dy, r);
                    let pf = -MASS * (PRES[i] + PRES[j]) / (2.0 * RHO[j]);
                    fpx += pf * gx;
                    fpy += pf * gy;

                    // Viscosidad
                    let vf = VISC * MASS / RHO[j] * visc_lap(r2);
                    fvx += vf * (VX[j] - VX[i]);
                    fvy += vf * (VY[j] - VY[i]);
                }

                // Fuerza del ratón — atracción/repulsión
                if MOUSE_DOWN {
                    let mdx = MOUSE_X - PX[i];
                    let mdy = MOUSE_Y - PY[i];
                    let mr2 = mdx*mdx + mdy*mdy;
                    if mr2 < (H_RADIUS * 8.0).powi(2) && mr2 > 1.0 {
                        let mr = mr2.sqrt();
                        let mf = 80000.0 / mr2;
                        fpx += mf * mdx / mr;
                        fpy += mf * mdy / mr;
                    }
                }

                FX[i] = fpx + fvx;
                FY[i] = fpy + fvy + GRAVITY * RHO[i];
            }

            // 3. Integración + colisiones con bordes
            for i in 0..n {
                if RHO[i] > 0.0 {
                    VX[i] += DT * FX[i] / RHO[i];
                    VY[i] += DT * FY[i] / RHO[i];
                }
                PX[i] += DT * VX[i];
                PY[i] += DT * VY[i];

                // Bordes
                if PX[i] < H_RADIUS { PX[i] = H_RADIUS; VX[i] *= BOUND_DAMPING; }
                if PX[i] > W as f32 - H_RADIUS { PX[i] = W as f32 - H_RADIUS; VX[i] *= BOUND_DAMPING; }
                if PY[i] < H_RADIUS { PY[i] = H_RADIUS; VY[i] *= BOUND_DAMPING; }
                if PY[i] > H as f32 - H_RADIUS { PY[i] = H as f32 - H_RADIUS; VY[i] *= BOUND_DAMPING; }
            }
        }
    }

    // ── Render a ImageData (CPU rasterizer, círculos con blur) ───────────────
    #[wasm_bindgen]
    pub fn render(ctx: &CanvasRenderingContext2d) -> Result<(), JsValue> {
        unsafe {
            let n = N;
            let buf = &mut FRAME_BUF;

            // Limpiar fondo oscuro
            for i in (0..W*H*4).step_by(4) {
                buf[i]   = 8;
                buf[i+1] = 12;
                buf[i+2] = 28;
                buf[i+3] = 255;
            }

            // Pintar partículas con gradiente radial por densidad
            let r_px = 5i32;
            for i in 0..n {
                let px = PX[i] as i32;
                let py = PY[i] as i32;

                // Color basado en velocidad
                let speed = (VX[i]*VX[i] + VY[i]*VY[i]).sqrt();
                let t = (speed / 400.0).min(1.0);
                let cr = (0.0  + t * 20.0)  as u8;
                let cg = (120.0 + t * 80.0) as u8;
                let cb = (255.0 - t * 180.0).max(50.0) as u8;

                for dy in -r_px..=r_px {
                    for dx in -r_px..=r_px {
                        let d2 = (dx*dx + dy*dy) as f32;
                        if d2 > (r_px*r_px) as f32 { continue; }
                        let sx = px + dx;
                        let sy = py + dy;
                        if sx < 0 || sx >= W as i32 || sy < 0 || sy >= H as i32 { continue; }
                        let idx = (sy as usize * W + sx as usize) * 4;
                        // Alpha basado en distancia al centro
                        let alpha = (1.0 - d2 / (r_px*r_px) as f32).sqrt();
                        let a = (alpha * 220.0) as u8;
                        // Blend aditivo
                        buf[idx]   = buf[idx].saturating_add((cr as f32 * alpha) as u8);
                        buf[idx+1] = buf[idx+1].saturating_add((cg as f32 * alpha) as u8);
                        buf[idx+2] = buf[idx+2].saturating_add((cb as f32 * alpha) as u8);
                        buf[idx+3] = buf[idx+3].max(a);
                    }
                }
            }

            // Enviar a canvas
            let arr = Uint8ClampedArray::new_with_length((W * H * 4) as u32);
            arr.copy_from(buf);
            let image_data = ImageData::new_with_u8_clamped_array_and_sh(
                wasm_bindgen::Clamped(buf), W as u32, H as u32
            )?;
            ctx.put_image_data(&image_data, 0.0, 0.0)?;
            Ok(())
        }
    }

    // ── Getters ──────────────────────────────────────────────────────────────
    #[wasm_bindgen] pub fn particle_count() -> i32 { unsafe { N as i32 } }
  