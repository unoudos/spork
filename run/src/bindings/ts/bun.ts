// @ts-nocheck
/**
 * Backend de Bun (bun:ffi). Lo carga src/index.ts; no se importa directamente.
 * run() bloquea el hilo: mientras la ventana está abierta el resto del event loop de Bun no corre
 * (el trabajo se hace dentro del callback de onMessage, o en un Worker).
 */
import { dlopen, FFIType, JSCallback, CString } from "bun:ffi";
import { findLib } from "./find.ts";
import type { Backend, RunOptions } from "./types.ts";

const lib = dlopen(findLib(), {
  vspk_version:              { args: [], returns: FFIType.cstring },
  vspk_set_message_callback: { args: [FFIType.function, FFIType.ptr], returns: FFIType.void },
  vspk_eval:                 { args: [FFIType.ptr], returns: FFIType.i32 },
  vspk_close:                { args: [], returns: FFIType.i32 },
  vspk_open:                 { args: [FFIType.ptr, FFIType.u32], returns: FFIType.i32 },
  vspk_run_html:             { args: [FFIType.ptr, FFIType.ptr, FFIType.u32, FFIType.u32, FFIType.ptr, FFIType.u32],
                               returns: FFIType.i32 },
});

const cstr = (s: string) => Buffer.from(s + "\0", "utf8");
let keep: JSCallback | null = null;   // el callback tiene que seguir vivo mientras la librería pueda llamarlo

function version(): string {
  return String(lib.symbols.vspk_version());
}

/** fn(nombre, datos). Se llama en el hilo del bucle de la ventana, dentro de run(). */
function onMessage(fn: (name: string, data: string) => void): void {
  keep?.close();
  keep = new JSCallback(
    (name: number, data: number, _user: number) => {
      fn(new CString(name as any).toString(), new CString(data as any).toString());
    },
    { args: [FFIType.ptr, FFIType.ptr, FFIType.ptr], returns: FFIType.void },
  );
  lib.symbols.vspk_set_message_callback(keep.ptr as any, null);
}

function evalJs(js: string): number {
  return lib.symbols.vspk_eval(cstr(js));
}

function close(): number {
  return lib.symbols.vspk_close();
}

/** Abre la ventana y NO vuelve hasta que se cierra. Devuelve 0 si fue bien. */
function run(html: string, o: RunOptions = {}): number {
  return lib.symbols.vspk_run_html(
    cstr(html), cstr(o.title ?? "vspk"), o.width ?? 800, o.height ?? 600, cstr(o.baseDir ?? "."), o.flags ?? 0,
  );
}

function open(path: string, flags = 0): number {
  return lib.symbols.vspk_open(cstr(path), flags);
}

const backend: Backend = { version, onMessage, evalJs, close, run, open };
export default backend;
