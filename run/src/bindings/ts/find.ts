// @ts-nocheck
import { existsSync } from "node:fs";
import { join } from "node:path";

const g: any = globalThis;

export function platform(): string {
  if (g.Deno) return g.Deno.build.os === "windows" ? "win32" : g.Deno.build.os;
  return process.platform;
}

/** Busca la librería nativa: VSPK_DLL, ../lib (paquete) o ../../target/release (desarrollo). */
export function findLib(): string {
  const here: string = (import.meta as any).dirname ?? (import.meta as any).dir;
  const p = platform();
  const name = p === "win32" ? "vspk.dll" : p === "darwin" ? "libvspk.dylib" : "libvspk.so";
  const env = g.Deno ? g.Deno.env.get("VSPK_DLL") : process.env.VSPK_DLL;
  const cands = [env ?? "", join(here, "..", "lib", name), join(here, "..", "..", "target", "release", name)];
  for (const b of ["vspk", "run"]) cands.push(join("C:/00/spork", b, "target", "release", name));
  cands.push(join((g.Deno ? g.Deno.cwd() : process.cwd()), name));
  for (const c of cands) if (c && existsSync(c)) return c;
  throw new Error("No encuentro la librería de vspk; define VSPK_DLL=ruta o instala el paquete de tu sistema");
}
