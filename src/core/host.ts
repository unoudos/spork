// host.ts — lo único que el compilador pide al entorno. Sin Bun, sin Node, sin fs: cada plataforma pasa el suyo.
//   · navegador / WebView (spkui escritorio y Android): lecturas síncronas contra el servidor local (/__fs/…)
//   · Bun / Node (spork.exe, tests): fs normal
export interface Host {
  /** contenido de un fichero de texto, o null si no existe */
  readText(path: string): string | null;
  readBytes(path: string): Uint8Array | null;
  exists(path: string): boolean;
  /** TS → JS (y minificar). Si falta, los bloques ts{} se emiten tal cual. En el navegador: ts-strip.js (sucrase) */
  transform?(code: string, loader: 'ts' | 'js', minify?: false | 'ws' | 'full'): string;
  /** carpeta de trabajo para rutas relativas (por defecto '/app') */
  cwd?: string;
  /** carpetas donde buscar libs/<nombre>.spk si no hay ninguna junto a la app (por defecto ['/spork']) */
  libDirs?: string[];
  /** operaciones de ruta del sistema (Bun/Node: node:path, con rutas de Windows). Por defecto, POSIX virtual ('/app/…') */
  path?: { resolve(...p: string[]): string; join(...p: string[]): string; dirname(p: string): string; basename(p: string, ext?: string): string; extname(p: string): string };
  /** carpeta del compilador (donde vive spork.ts): para los scripts que se relanzan a sí mismos (kotlin{} en Bun) */
  sporkDir?: string;
  /** avisos del parser (por defecto console.error) */
  stderr?(s: string): void;
}
let H: Host | null = null;
export const setHost = (h: Host): void => { H = h; };
export const getHost = (): Host => { if (!H) throw new Error('spork core: falta setHost()'); return H; };
export const peekHost = (): Host | null => H;
export const hostCwd = (): string => H?.cwd ?? '/app';
export const existsSync = (p: string): boolean => getHost().exists(p);
export const stderrWrite = (s: string): void => { (H?.stderr ?? ((x: string) => console.error(x.replace(/\n$/, ''))))(s); };
export const transformSync = (code: string, loader: 'ts' | 'js', minify: false | 'ws' | 'full' = false): string => {
  const t = getHost().transform;
  if (!t) throw new Error('sin transformador ' + loader);
  return t(code, loader, minify);
};
