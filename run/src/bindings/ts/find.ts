// @ts-nocheck
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

const g: any = globalThis;

export function platform(): string {
  if (g.Deno) return g.Deno.build.os === "windows" ? "win32" : g.Deno.build.os;
  return process.platform;
}

/** Busca la librería nativa: SPKUI_DLL, ../lib (paquete) o ../../target/release (desarrollo) o C:\\spork (Windows). */
export function findLib(): string {
  const here: string = (import.meta as any).dirname ?? (import.meta as any).dir;
  const p = platform();
  const name = p === "win32" ? "spkui.dll" : p === "darwin" ? "libspkui.dylib" : "libspkui.so";
  const env = g.Deno ? g.Deno.env.get("SPKUI_DLL") : process.env.SPKUI_DLL;
  const old = g.Deno ? g.Deno.env.get("VSPK_DLL") : process.env.VSPK_DLL;   // alias antiguo: el último
  const cands = [env ?? "", join(here, "..", "lib", name), join(here, "..", "..", "target", "release", name)];
  if (p === "win32") for (const d of ["C:\\spork", "C:\\spork_studio"]) cands.push(join(d, name));   // instalación habitual
  cands.push(old ?? "");
  for (const c of cands) if (c && existsSync(c)) return c;
  return download(here, p);   // última opción: bajarla de la release de GitHub (SPKUI_NO_DOWNLOAD=1 lo desactiva)
}

/** Descarga la librería de la release de GitHub de esta versión (verifica SHA256) a la caché del usuario. */
function download(here: string, p: string): string {
  const env = (k: string) => (g.Deno ? g.Deno.env.get(k) : process.env[k]);
  if (env("SPKUI_NO_DOWNLOAD")) throw new Error("No encuentro la librería de spkui; define SPKUI_DLL=ruta (la descarga automática está desactivada)");
  const ver = JSON.parse(readFileSync(join(here, "..", "package.json"), "utf8")).version;
  const arch = (g.Deno ? g.Deno.build.arch : process.arch) === "arm64" || (g.Deno && g.Deno.build.arch === "aarch64") ? "arm64" : "x64";
  const os = p === "win32" ? "windows" : p === "darwin" ? "macos" : "linux";
  const ext = p === "win32" ? "dll" : p === "darwin" ? "dylib" : "so";
  const asset = `spkui-${os}-${arch}.${ext}`;
  const base = env("SPKUI_HOME") ?? (p === "win32" ? join(env("LOCALAPPDATA") ?? homedir(), "spkui") : join(env("XDG_CACHE_HOME") ?? join(homedir(), ".cache"), "spkui"));
  const dir = join(base, ver);
  const dest = join(dir, p === "win32" ? "spkui.dll" : p === "darwin" ? "libspkui.dylib" : "libspkui.so");
  if (existsSync(dest)) return dest;
  mkdirSync(dir, { recursive: true });
  let url = env("SPKUI_RELEASE_URL") ?? `https://github.com/unoudos/spkui/releases/download/v${ver}/`;   // SPKUI_RELEASE_URL: espejo propio
  if (!url.endsWith("/")) url += "/";
  const tmp = dest + ".part";
  const get = (u: string, out?: string) => {
    const r = spawnSync("curl", ["-fsSL", ...(out ? ["-o", out] : []), u], { encoding: out ? undefined : "utf8", maxBuffer: 1 << 24 });
    if (r.status !== 0) throw new Error(`No pude descargar ${u} (¿hay curl y conexión?). Define SPKUI_DLL=ruta para usar una librería local.`);
    return r.stdout as string;
  };
  const sums = get(url + "SHA256SUMS");
  const want = sums.split(/\r?\n/).map((l) => l.trim().split(/\s+/)).find((x) => x[1]?.replace(/^\*/, "") === asset)?.[0];
  if (!want) throw new Error(`SHA256SUMS de la release v${ver} no incluye ${asset}`);
  get(url + asset, tmp);
  const got = createHash("sha256").update(readFileSync(tmp)).digest("hex");
  if (got !== want.toLowerCase()) { rmSync(tmp, { force: true }); throw new Error(`SHA256 de ${asset} no coincide: descarga rechazada`); }
  renameSync(tmp, dest);
  return dest;
}
