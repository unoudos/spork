// spork_native_rs.ts — #@rs y #@wasi con Rust NATIVO escrito a mano (sin pasar por el compilador Spork→Rust).
//
//   #@rs     el fichero es un programa Rust (`fn main`) → rust_out/{Cargo.toml,src/main.rs} → cargo run --release
//   #@wasi   el fichero es un programa Rust (`fn main`) → wasi_out/… → cargo build --target wasm32-wasip1 → wasmtime/wasmer/Bun
//   (#@wasm con Rust nativo se resuelve en spork.ts: el cuerpo entero es un rust{} con wasm-bindgen)
//
// Dependencias: líneas `@crate "nombre" "versión"` o `@crate "nombre" { version = "…", features = ["…"] }` en cualquier parte del fichero
// (se quitan antes de pasar el resto a rustc). La cabecera `#@rs` / `#@wasi` y los comentarios `# …` iniciales se ignoran.
// El Spork→Rust de antes sigue disponible como #@rs-spk, #@wasi-spk y #@wasm-spk.

import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { join, resolve, dirname, basename, extname } from 'node:path';
import { findCargo } from './spork_rs';

const isSpkui = !!process.env.SPKUI_DIR;
const info = (m: string) => { if (!isSpkui) process.stdout.write('\x1b[36mℹ\x1b[0m ' + m + '\n'); };
const err  = (m: string) => process.stdout.write('\x1b[31m✘\x1b[0m ' + m + '\n');
const ok   = (m: string) => { if (!isSpkui) process.stdout.write('\x1b[32m✔\x1b[0m ' + m + '\n'); };

export interface NativeSource { code: string; deps: Array<{ name: string; version: string }> }

/** Separa un fichero Rust nativo en código + dependencias (@crate). Quita la cabecera `#@…` pero conserva `#[…]` y `#![…]` de Rust. */
export function parseNativeRust(src: string): NativeSource {
  const deps: Array<{ name: string; version: string }> = [];
  let s = src.replace(/\r\n/g, '\n');
  s = s.replace(/@crate\s+"([^"]+)"\s*\{([^}]*)\}/gs, (_m, name: string, inner: string) => {
    const norm = inner.replace(/\[([^\]]*)\]/gs, (_: string, arr: string) => '[' + (arr.match(/"[^"]*"/g) ?? []).join(', ') + ']')
      .split('\n').map(l => l.trim()).filter(Boolean).join(', ');
    deps.push({ name, version: '{ ' + norm + ' }' });
    return '';
  });
  s = s.replace(/^[ \t]*@crate\s+"([^"]+)"\s+"([^"]+)"[ \t]*$/gm, (_m, name: string, ver: string) => { deps.push({ name, version: ver }); return ''; });
  s = s.split('\n').map(l => /^\s*#(?![\[!])/.test(l) ? '' : l).join('\n');   // `#@rs`, `#@title` y comentarios `# …` (los `#[derive]` y `#![allow]` de Rust se conservan)
  return { code: s.replace(/^\s*\n/, ''), deps };
}

function cargoToml(name: string, deps: NativeSource['deps'], wasi: boolean): string {
  const sanitized = name.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
  const crate = /^[0-9]/.test(sanitized) ? 'spork_' + sanitized : sanitized;
  const depLines = deps.map(d => d.version.trim().startsWith('{') ? `${d.name} = ${d.version}` : `${d.name} = "${d.version}"`);
  return [
    '[package]', `name = "${crate}"`, 'version = "0.1.0"', 'edition = "2021"', '',
    '[[bin]]', `name = "${crate}"`, 'path = "src/main.rs"', '',
    '[dependencies]', ...depLines, '',
    '[profile.release]', 'opt-level = 3', 'lto = true', ...(wasi ? ['strip = true'] : []), '',
  ].join('\n');
}

function writeProject(spkFile: string, cwd: string, dirName: string, wasi: boolean): { dir: string; crate: string; bin: string } | null {
  const abs = resolve(cwd, spkFile);
  const parsed = parseNativeRust(readFileSync(abs, 'utf8'));
  if (!/\bfn\s+main\s*\(/.test(parsed.code)) { err(`#@${wasi ? 'wasi' : 'rs'}: Rust nativo necesita un \`fn main()\`. Si es código Spork, cambia la cabecera a #@${wasi ? 'wasi' : 'rs'}-spk`); return null; }
  const base = basename(abs, extname(abs));
  const dir = join(dirname(abs), dirName);
  mkdirSync(join(dir, 'src'), { recursive: true });
  const toml = cargoToml(base, parsed.deps, wasi);
  const tomlPath = join(dir, 'Cargo.toml'), mainPath = join(dir, 'src', 'main.rs');
  if (!existsSync(tomlPath) || readFileSync(tomlPath, 'utf8') !== toml) writeFileSync(tomlPath, toml, 'utf8');
  if (!existsSync(mainPath) || readFileSync(mainPath, 'utf8') !== parsed.code) writeFileSync(mainPath, parsed.code, 'utf8');
  if (parsed.deps.length) info(`@crate: ${parsed.deps.map(d => d.name).join(', ')}`);
  const sanitized = base.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
  return { dir, crate: /^[0-9]/.test(sanitized) ? 'spork_' + sanitized : sanitized, bin: base };
}

async function spawnInherit(cmd: string[], cwd: string): Promise<number> {
  const p = Bun.spawn(cmd, { stdin: 'inherit', stdout: 'inherit', stderr: 'inherit', cwd });
  return await p.exited;
}

/** #@rs nativo: compila y ejecuta. */
export async function runRustNative(spkFile: string, cwd: string): Promise<void> {
  const cargo = findCargo();
  if (!cargo) { err('cargo no encontrado en PATH. Instala Rust: https://rustup.rs'); return; }
  const prj = writeProject(spkFile, cwd, 'rust_out', false);
  if (!prj) return;
  info(`Rust nativo: cargo run --release (${basename(spkFile)})`);
  const code = await spawnInherit([cargo, 'run', '--release'], prj.dir);
  if (code !== 0) info(`cargo terminó con código ${code}`);
}

/** #@wasi nativo: compila a wasm32-wasip1 y ejecuta con wasmtime / wasmer / wasm3 (o Bun como último recurso). */
export async function runWasiNative(spkFile: string, cwd: string, wasiTarget: string): Promise<void> {
  const cargo = findCargo();
  if (!cargo) { err('cargo no encontrado en PATH. Instala Rust: https://rustup.rs'); return; }
  const prj = writeProject(spkFile, cwd, 'wasi_out', true);
  if (!prj) return;
  info(`Rust nativo → WASI: cargo build --target ${wasiTarget} --release`);
  const code = await spawnInherit([cargo, 'build', '--target', wasiTarget, '--release'], prj.dir);
  if (code !== 0) { err(`cargo terminó con código ${code} (¿target instalado? → rustup target add ${wasiTarget})`); return; }
  const built = join(prj.dir, 'target', wasiTarget, 'release', prj.crate + '.wasm');
  if (!existsSync(built)) { err(`No se encontró el .wasm en ${built}`); return; }
  const dest = join(dirname(resolve(cwd, spkFile)), prj.bin + '.wasm');
  copyFileSync(built, dest);
  ok(`${basename(dest)} generado`);
  const ddi = process.argv.indexOf('--');
  const progArgs = ddi >= 0 ? process.argv.slice(ddi + 1) : [];
  for (const rt of ['wasmtime', 'wasmer', 'wasm3']) {
    try {
      if (Bun.spawnSync([rt, '--version'], { stdout: 'pipe', stderr: 'pipe' }).exitCode !== 0) continue;
      info(`Ejecutando con ${rt}...`);
      const rc = await spawnInherit([rt, ...(rt === 'wasmtime' ? ['--dir=.', dest] : [dest]), ...progArgs], cwd);
      if (rc !== 0) info(`El programa terminó con código ${rc}`);
      return;
    } catch {}
  }
  info('wasmtime/wasmer/wasm3 no encontrados — usando Bun WASI...');
  const rc = await spawnInherit([process.execPath, 'run', dest, '--', ...progArgs], cwd);
  if (rc !== 0) info(`El programa terminó con código ${rc}`);
}
