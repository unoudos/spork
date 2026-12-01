/**
 * spkui — ventanas de escritorio con HTML/CSS/JS desde Bun, Deno o Node (WebView nativo, sin Electron).
 *
 *   import spkui from "spkui";           // o: import * as spkui from "spkui";
 *   spkui.onMessage((name, data) => { spkui.evalJs("document.title = " + JSON.stringify(name)); });
 *   spkui.run("<button onclick=\"spkui_emit('clic', {})\">Pulsa</button>", { title: "Demo" });
 *
 * run() bloquea el hilo hasta que se cierra la ventana (como mainloop() de tkinter).
 * Desde la página, spkui_emit(nombre, datos) llega al callback de onMessage.
 * Deno: ejecutar con --allow-ffi --allow-read --allow-env.   Node: npm install koffi.
 */
import type { Backend, RunOptions } from "./types.ts";
export type { RunOptions } from "./types.ts";

async function load(): Promise<Backend> {
  const g = globalThis as any;
  if (g.Bun) return (await import("./bun.ts")).default;
  if (g.Deno) return (await import("./deno.ts")).default;
  return (await import("./node.ts")).default;
}
const impl = await load();

export const DEVTOOLS = 1, FRAMELESS = 2, ALWAYS_ON_TOP = 4, NO_DMABUF = 8;   // NO_DMABUF: solo Linux

export const version = (): string => impl.version();
/** fn(nombre, datos). Se llama en el hilo del bucle de la ventana, dentro de run(). */
export const onMessage = (fn: (name: string, data: string) => void): void => impl.onMessage(fn);
export const evalJs = (js: string): number => impl.evalJs(js);
export const close = (): number => impl.close();
/** Abre la ventana y NO vuelve hasta que se cierra. Devuelve 0 si fue bien. */
export const run = (html: string, o: RunOptions = {}): number => impl.run(html, o);

/** Abre un .htv / .spk / .wsk (con sus cabeceras title/width/height) y NO vuelve hasta que se cierra. */
export const open = (path: string, flags = 0): number => impl.open(path, flags);

export default { open, version, onMessage, evalJs, eval: evalJs, close, run, DEVTOOLS, FRAMELESS, ALWAYS_ON_TOP, NO_DMABUF };
