// @ts-nocheck
/** Backend de Node (koffi): npm install koffi. */
import koffi from "koffi";
import { findLib } from "./find.ts";
import type { Backend, RunOptions } from "./types.ts";

const lib = koffi.load(findLib());
const MsgCb = koffi.proto("void vspk_msg_cb(const char *name, const char *data, void *user)");
const fnVersion = lib.func("const char *vspk_version(void)");
const fnSetCb = lib.func("void vspk_set_message_callback(vspk_msg_cb *cb, void *user)");
const fnEval = lib.func("int vspk_eval(const char *js)");
const fnClose = lib.func("int vspk_close(void)");
const fnRun = lib.func("int vspk_run_html(const char *html, const char *title, unsigned int w, unsigned int h, const char *base_dir, unsigned int flags)");

let keep: any = null;   // el callback registrado tiene que seguir vivo

const fnOpen = lib.func("int vspk_open(const char *path, unsigned int flags)");
const backend: Backend = {
  open: (path: string, flags = 0) => fnOpen(path, flags),
  version: () => fnVersion(),
  onMessage(fn) {
    if (keep) koffi.unregister(keep);
    keep = koffi.register((name: string, data: string, _user: unknown) => fn(name, data), koffi.pointer(MsgCb));
    fnSetCb(keep, null);
  },
  evalJs: (js) => fnEval(js),
  close: () => fnClose(),
  run(html: string, o: RunOptions = {}) {
    return fnRun(html, o.title ?? "vspk", o.width ?? 800, o.height ?? 600, o.baseDir ?? ".", o.flags ?? 0);
  },
};
export default backend;
