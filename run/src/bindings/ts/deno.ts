// @ts-nocheck
/** Backend de Deno (Deno.dlopen). Necesita --allow-ffi (y --allow-read, --allow-env). */
import { findLib } from "./find.ts";
import type { Backend, RunOptions } from "./types.ts";

const lib = Deno.dlopen(findLib(), {
  vspk_version: { parameters: [], result: "pointer" },
  vspk_set_message_callback: { parameters: ["function", "pointer"], result: "void" },
  vspk_eval: { parameters: ["buffer"], result: "i32" },
  vspk_close: { parameters: [], result: "i32" },
  vspk_open: { parameters: ["buffer", "u32"], result: "i32" },
  vspk_run_html: { parameters: ["buffer", "buffer", "u32", "u32", "buffer", "u32"], result: "i32" },
});

const enc = new TextEncoder();
const cstr = (s: string) => enc.encode(s + "\0");
let keep: Deno.UnsafeCallback | null = null;   // tiene que seguir vivo mientras la librería pueda llamarlo

const backend: Backend = {
  version() {
    return new Deno.UnsafePointerView(lib.symbols.vspk_version()).getCString();
  },
  onMessage(fn) {
    keep?.close();
    keep = new Deno.UnsafeCallback(
      { parameters: ["pointer", "pointer", "pointer"], result: "void" },
      (name: Deno.PointerValue, data: Deno.PointerValue) => {
        fn(new Deno.UnsafePointerView(name).getCString(), new Deno.UnsafePointerView(data).getCString());
      },
    );
    lib.symbols.vspk_set_message_callback(keep.pointer, null);
  },
  open: (path, flags = 0) => lib.symbols.vspk_open(cstr(path), flags),
  evalJs: (js) => lib.symbols.vspk_eval(cstr(js)),
  close: () => lib.symbols.vspk_close(),
  run(html: string, o: RunOptions = {}) {
    return lib.symbols.vspk_run_html(
      cstr(html), cstr(o.title ?? "vspk"), o.width ?? 800, o.height ?? 600, cstr(o.baseDir ?? "."), o.flags ?? 0,
    );
  },
};
export default backend;
