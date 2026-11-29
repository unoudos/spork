export interface RunOptions {
  title?: string;
  width?: number;
  height?: number;
  baseDir?: string;
  flags?: number;
}

/** Lo que implementa cada runtime (Bun, Deno, Node). */
export interface Backend {
  version(): string;
  onMessage(fn: (name: string, data: string) => void): void;
  evalJs(js: string): number;
  close(): number;
  run(html: string, o?: RunOptions): number;
  open(path: string, flags?: number): number;
}
