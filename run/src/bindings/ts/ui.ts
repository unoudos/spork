// @ts-nocheck
/**
 * spkui/ui — ventanas con widgets desde JS/TS (Bun, Deno, Node), sin escribir HTML. Misma capa que spkui_ui.h (C) y spkui.ui (Python).
 *
 *   import * as ui from "spkui/ui";
 *
 *   ui.window("Contador", 360, 260);
 *   ui.h1("Contador");
 *   ui.bind("n", "Valor: {}");
 *   ui.row(() => {
 *     ui.button("mas", "+1");
 *     ui.button("reset", "Reset", { variant: "outlined" });
 *   });
 *   ui.state("n", 0);
 *
 *   let n = 0;
 *   ui.on("mas", () => ui.set("n", ++n));
 *   ui.on("reset", () => ui.set("n", (n = 0)));
 *   ui.run();                       // bloquea hasta cerrar la ventana
 *
 * Los nombres de etiquetas y atributos son los de HTML (ver UI.md):
 *   ui.input({ id: "freq", type: "range", min: 430, max: 440 })   ·   ui.tag("button", { id: "mas" }, "+1")
 * Contenedores con función:  ui.row(() => { … })   ·   ui.card({ class: "mi-clase" }, () => { … })   (también col, div, box).
 * Eventos: ui.on("id", v => …) — v es el valor (slider, input, select, checkbox); los botones no llevan valor.
 *          ui.on("*", (id, v) => …) recibe los que no tienen manejador; "ui:ready" = ventana construida (carga aquí los datos).
 * Un atributo mal escrito se avisa por stderr al abrir la ventana ("[spkui-ui] warn: … ¿Quisiste decir "step"?").
 * Deno: --allow-ffi --allow-read --allow-env.   Node: npm install koffi.
 */
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { onMessage, evalJs, close as vclose, run as vrun, DEVTOOLS, FRAMELESS, ALWAYS_ON_TOP, NO_DMABUF } from "./index.ts";

export { DEVTOOLS, FRAMELESS, ALWAYS_ON_TOP, NO_DMABUF };

export type Value = string | number | boolean | null | undefined;
export type Attrs = Record<string, Value>;
interface UiNode { t: string; c?: UiNode[]; [k: string]: unknown }
type Handler = (...args: any[]) => void;

const MAXDEPTH = 32;

class Ctx {
  title = "spkui"; w = 480; h = 360; flags = 0;
  theme = "light"; primary = "";
  root: UiNode[] = [];
  stack: UiNode[][] = [this.root];
  state: Record<string, unknown> = {};
}
let g = new Ctx();
const handlers = new Map<string, Handler>();

export interface WindowOptions { theme?: "light" | "dark"; primary?: string; flags?: number }

/** Empieza una ventana nueva (descarta lo anterior; los ui.on ya registrados se conservan). */
export function window(title = "spkui", width = 480, height = 360, o: WindowOptions = {}): void {
  g = new Ctx();
  g.title = String(title); g.w = Math.trunc(width); g.h = Math.trunc(height);
  g.theme = o.theme ?? "light"; g.primary = o.primary ?? ""; g.flags = o.flags ?? 0;
}
export function theme(name: "light" | "dark" = "light", primary = ""): void { g.theme = name; g.primary = primary; }

function clean(a: Attrs = {}): Attrs {
  const out: Attrs = {};
  for (const [k0, v0] of Object.entries(a)) {
    let k = k0, v = v0;
    if (k.length > 1 && k.endsWith("_")) k = k.slice(0, -1);
    if (k === "t" || k === "c" || !/^[A-Za-z0-9_-]+$/.test(k)) {
      console.error(`[spkui-ui] atributo ignorado: nombre no válido "${k0}"`); continue;
    }
    if (v === undefined || v === null) continue;
    if (typeof v === "number" && !Number.isFinite(v)) v = 0;
    out[k] = v;
  }
  return out;
}

function add(tag: string, attrs?: Attrs, text?: unknown): UiNode {
  const node: UiNode = { t: tag, ...clean(attrs) };
  if (text !== undefined && text !== null) node.text = String(text);
  g.stack[g.stack.length - 1].push(node);
  return node;
}

type BoxArgs = [fn: () => void] | [attrs: Attrs, fn: () => void];
/** Contenedor genérico: ui.box("row", { class: "x" }, () => { … }). */
export function box(tag: string, ...args: BoxArgs): void {
  const [attrs, fn] = args.length === 1 ? [undefined, args[0]] : args;
  if (g.stack.length >= MAXDEPTH) throw new Error("spkui.ui: demasiados contenedores anidados");
  const node = add(tag, attrs); node.c = [];
  g.stack.push(node.c);
  try { fn(); } finally { g.stack.pop(); }
}
export const div = (...a: BoxArgs): void => box("div", ...a);
export const row = (...a: BoxArgs): void => box("row", ...a);
export const col = (...a: BoxArgs): void => box("col", ...a);
export const card = (...a: BoxArgs): void => box("card", ...a);

/** Forma genérica: cualquier etiqueta de UI.md. */
export const tag = (name: string, attrs?: Attrs, text?: unknown): void => { add(name, attrs, text); };

// texto
export const h1 = (text: unknown, a?: Attrs): void => { add("h1", a, text); };
export const h2 = (text: unknown, a?: Attrs): void => { add("h2", a, text); };
export const h3 = (text: unknown, a?: Attrs): void => { add("h3", a, text); };
export const p = (text: unknown, a?: Attrs): void => { add("p", a, text); };
export const span = (text: unknown, a?: Attrs): void => { add("span", a, text); };
export const hr = (a?: Attrs): void => { add("hr", a); };
/** Texto que lee el estado `key`; en fmt, {} es el valor. */
export const bind = (key: string, fmt = "{}", dec?: number, a?: Attrs): void => { add("p", { ...a, bind: key, dec }, fmt); };

// controles
export const button = (id: string, text: string, a?: Attrs): void => { add("button", { ...a, id }, text); };
export const input = (a: Attrs): void => { add("input", a); };
export const slider = (id: string, min: number, max: number, value: number = min, a?: Attrs): void => {
  add("input", { live: true, ...a, id, type: "range", min, max, value });
};
export const checkbox = (id: string, text?: string, checked = false, a?: Attrs): void => {
  add("input", { ...a, id, type: "checkbox", checked }, text);
};
/** options: "a=Uno|b=Dos", ["Uno","Dos"], [["a","Uno"],…] o { a: "Uno", … }. */
export function select(id: string, options: string | (string | [string, string])[] | Record<string, string>, value?: string, a?: Attrs): void {
  let o: string;
  if (typeof options === "string") o = options;
  else {
    const list = Array.isArray(options) ? options : Object.entries(options);
    o = list.map((x) => (typeof x === "string" ? x : `${x[0]}=${x[1]}`)).join("|");
  }
  add("select", { ...a, id, options: o, value });
}
export const progress = (bindKey: string, min = 0, max = 100, a?: Attrs): void => { add("progress", { ...a, bind: bindKey, min, max }); };
export const alert = (text: string, variant?: "success" | "warning" | "error", a?: Attrs): void => { add("alert", { ...a, variant }, text); };
/** Gráfica de líneas; ymin == ymax → autoescala. */
export const plot = (id: string, height = 160, ymin = 0, ymax = 0, points = 512, a?: Attrs): void => {
  add("plot", { ...a, id, height, ymin, ymax, points });
};
export const canvas = (id: string, width = 300, height = 150, a?: Attrs): void => { add("canvas", { ...a, id, width, height }); };
/** Escape: HTML propio, tal cual. */
export const html = (code: string, a?: Attrs): void => { add("html", { ...a, html: code }); };
/** Estado inicial que no es de ningún widget. */
export const state = (key: string, value: unknown): void => { g.state[String(key)] = value; };

// eventos
export function on(id: string, fn: Handler): void { handlers.set(id, fn); }

function dispatch(name: string, data: string): void {
  let v: any = {};
  try { v = data ? JSON.parse(data) : {}; } catch { v = {}; }
  if (name.startsWith("ui:") && name !== "ui:ready") {
    console.error(`[spkui-ui] ${name.slice(3)}: ${v?.v ?? data}`);
    return;
  }
  const hasV = v !== null && typeof v === "object" && "v" in v;
  const f = handlers.get(name);
  try {
    if (f) hasV ? f(v.v) : f();
    else handlers.get("*")?.(name, hasV ? v.v : undefined);
  } catch (e) { console.error(e); }
}

// ejecución
const json = (o: unknown): string =>
  JSON.stringify(o, (_k, v) => (typeof v === "number" && !Number.isFinite(v) ? 0 : v))
    .replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

/** El HTML de la ventana (para depurar). Necesita ui.js junto a la página o servido por la DLL. */
export function page(): string {
  const tree = { theme: g.theme, primary: g.primary, state: g.state, c: g.root };
  return '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">' +
    '<link rel=stylesheet href="spork.min.css"><body><div id=app></div>' +
    '<script src="spork.min.js"></script><script src="ui.js"></script>' +
    "<script>Ui.build(" + json(tree) + ");</script>";
}

function scriptDir(): string {
  const G = globalThis as any;
  try {
    if (G.Bun?.main) return dirname(G.Bun.main);
    if (G.Deno?.mainModule) return dirname(fileURLToPath(G.Deno.mainModule));
    if (G.process?.argv?.[1]) return dirname(G.process.argv[1]);
  } catch { /* se usa "." */ }
  return ".";
}

/** Arma la página y abre la ventana (bloquea hasta cerrarla). baseDir: por defecto la carpeta del script. */
export function run(baseDir: string = scriptDir()): number {
  onMessage(dispatch);
  return vrun(page(), { title: g.title, width: g.w, height: g.h, baseDir, flags: g.flags });
}

// cambios en la ventana abierta
export { evalJs as eval };
export const close = (): number => vclose();
const num = (v: unknown) => (typeof v === "number" && !Number.isFinite(v) ? 0 : v);
export const set = (key: string, value: unknown): number => evalJs(`Ui.set(${JSON.stringify(String(key))},${JSON.stringify(num(value)) ?? "null"})`);
const plotCall = (fn: string, id: string, data: number[]): number =>
  evalJs(`Ui.${fn}(${JSON.stringify(String(id))},${JSON.stringify(data.map((x) => num(x)))})`);
/** Temporizador en la página: cada `ms` llega el evento `name` (sin datos) a ui.on(name). */
export const every = (name: string, ms: number): number => evalJs(`Ui.every(${JSON.stringify(String(name))},${Math.trunc(ms)})`);
export const cancel = (name: string): number => evalJs(`Ui.cancel(${JSON.stringify(String(name))})`);
/** Sustituye los datos de una gráfica. */
export const plotData = (id: string, data: ArrayLike<number>): number => plotCall("plot", id, Array.from(data));
/** Añade un valor o una lista a una gráfica (se desplaza). */
export const push = (id: string, data: number | ArrayLike<number>): number =>
  plotCall("push", id, typeof data === "number" ? [data] : Array.from(data));
