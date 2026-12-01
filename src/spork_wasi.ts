// spork_wasi.ts — Target WASI para el compilador Spork
//
// Añade tres comandos al CLI de spork:
//
//   spork build   wasi <archivo.spk>   Genera wasi_out/src/main.rs (sin ejecutar)
//   spork run     wasi <archivo.spk>   Genera + wasmtime run (o wasmer, o node --experimental-wasi-unstable-api)
//   spork compile wasi <archivo.spk>   Genera + cargo build --target wasm32-wasip1 --release → .wasm
//
// Diferencia con wasmc{}:
//   wasmc{} → biblioteca .wasm puro (sin WASI), funciones exportadas vía ABI C,
//              llamadas desde JS/browser con la API WebAssembly nativa.
//   wasi{}  → programa COMPLETO con main(), stdin/stdout/stderr/args/env/filesystem,
//              ejecutable con wasmtime / wasmer / Node WASI / Bun WASI,
//              portable a cualquier runtime WASI sin depender de un browser.
//
// Estructura de carpetas generada (auto-creada):
//
//   <dir_del_spk>/
//     mi_programa.spk
//     wasi_out/            ← creado automáticamente
//       Cargo.toml
//       src/
//         runtime.rs       ← copiado de libs/rust/
//         prelude.rs       ← copiado de libs/rust/
//         main.rs          ← generado a partir del bloque wasi{}
//
// Requisitos:
//   - rustup + cargo en PATH
//   - target wasm32-wasip1: rustup target add wasm32-wasip1
//   - runtime opcional: wasmtime (recomendado), wasmer, o Node ≥ 21
//   - runtime.rs y prelude.rs en libs/rust/ del proyecto

import { emitRust }   from './emitter_rs';
import { findCargo, findRustLibs } from './spork_rs';
import { tokenize }   from './core/lexer';
import { Parser }     from './core/parser';
import { resolveNamedArgs } from './core/named_args';
import { JS_MAPPING } from './core/prelude_js';
const WEB_FUNCTIONS = new Set(Object.keys(JS_MAPPING));
import { findLibSync as findLib } from './spork';
import shimSrc from './vendor/browser_wasi_shim.js' with { type: 'text' };
import { join, resolve, dirname, basename, extname, relative } from 'node:path';
import {
  existsSync, readFileSync, writeFileSync,
  mkdirSync, copyFileSync, statSync,
} from 'node:fs';

// ── Colores (mismo patrón que spork_rs.ts) ───────────────────────────────────

function ok  (m: string) { if (!isSpkui) process.stdout.write('\x1b[32m✔\x1b[0m ' + m + '\n'); }
function err (m: string) { process.stdout.write('\x1b[31m✘\x1b[0m ' + m + '\n'); }
function warn(m: string) { process.stdout.write('\x1b[33m⚠\x1b[0m ' + m + '\n'); }
function info(m: string) { if (!isSpkui) process.stdout.write('\x1b[36mℹ\x1b[0m ' + m + '\n'); }

// Cuando spork.exe lo lanza desde spkui, inyecta SPKUI_DIR — suprimimos mensajes de ayuda CLI
const isSpkui = !!process.env.SPKUI_DIR;

// ── Detección del bloque wasi{} ───────────────────────────────────────────────

export function hasWasiBlock(source: string): boolean {
  for (const line of source.split('\n')) {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('#')) continue;
    if (/\bwasi\s*\{/.test(trimmed)) return true;
  }
  return false;
}

/** Detecta si el .spk tiene # @wasi en el header → todo el código top-level va a WASI */
export function hasWasiHeader(source: string): boolean {
  return /^#\s*@wasi\b/m.test(source);
}

// ── Cargo.toml para wasm32-wasip1 ────────────────────────────────────────────
//
// Diferencias clave frente a wasmc:
//   • crate-type = ["bin"] — genera un ejecutable, no una librería
//   • target wasm32-wasip1 (sucesor de wasm32-wasi en rustup ≥ 1.78)
//   • No necesita wasm-bindgen ni js-sys
//   • Las deps opcionales (ureq, chrono) no están disponibles en WASI puro,
//     pero se pueden añadir con crates compatibles si el usuario lo pide vía @crate

function makeCargoTomlWasi(
  name: string,
  extraDeps: Array<{ name: string; version: string }> = [],
): string {
  const sanitized = name.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
  const crateName = /^[0-9]/.test(sanitized) ? 'spork_' + sanitized : sanitized;
  const depLines  = extraDeps.map(d =>
    d.version.trim().startsWith('{')
      ? `${d.name} = ${d.version}`
      : `${d.name} = "${d.version}"`,
  );
  return [
    `[package]`,
    `name    = "${crateName}"`,
    `version = "0.1.0"`,
    `edition = "2021"`,
    ``,
    `# WASI: ejecutable portátil — stdin/stdout/stderr/filesystem disponibles`,
    `[[bin]]`,
    `name = "${crateName}"`,
    `path = "src/main.rs"`,
    ``,
    `[dependencies]`,
    ...depLines,
    ``,
    `[profile.release]`,
    `opt-level = 3     # velocidad (cálculo/bucles); "z" daba .wasm más pequeño pero ~2.5x más lento`,
    `lto       = true`,
    `codegen-units = 1`,
    `panic     = "abort"`,
    `strip     = true`,
    ``,
    `# Para compilar:`,
    `#   cargo build --target wasm32-wasip1 --release`,
    `# Para ejecutar (elige uno):`,
    `#   wasmtime target/wasm32-wasip1/release/${crateName}.wasm`,
    `#   wasmer   target/wasm32-wasip1/release/${crateName}.wasm`,
    `#   node --experimental-wasi-unstable-api run.mjs`,
  ].join('\n');
}

// ── Recoger funciones de usuario (mismo helper que spork_rs.ts) ──────────────

function collectUserFuncs(nodes: any[]): Set<string> {
  const names = new Set<string>();
  function walk(ns: any[]) {
    for (const n of ns) {
      if (!n || typeof n !== 'object') continue;
      if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') {
        names.add(n.name);
        walk(n.body ?? []);
      }
      for (const k of ['body', 'consequent', 'alternate', 'rescue', 'ensure']) {
        if (Array.isArray(n[k])) walk(n[k]);
      }
    }
  }
  walk(nodes);
  return names;
}

// ── stripMainBlock — igual que en spork_rs.ts ─────────────────────────────────

function stripMainBlock(source: string): string {
  const re = /^([ \t]*)if\s+__main__\s*\{/m;
  const m  = re.exec(source);
  if (!m) return source;
  const start = m.index;
  let depth = 0;
  let i = source.indexOf('{', start);
  for (; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') { depth--; if (depth === 0) break; }
  }
  return source.slice(0, start) + source.slice(i + 1);
}

// ── resolveImportsWasi — inline de libs antes de parsear ─────────────────────

function resolveImportsWasi(source: string, spkDir: string, seen: Set<string>): string {
  const importRe = /^\s*import\s+["']([^"']+)["']/gm;
  let libSources = '';
  let m: RegExpExecArray | null;
  while ((m = importRe.exec(source)) !== null) {
    const libName = m[1];
    if (seen.has(libName)) continue;
    seen.add(libName);
    const libPath = findLib(libName, spkDir, spkDir);
    if (!libPath) continue;
    try {
      const libSrc = stripMainBlock(readFileSync(libPath, 'utf8'));
      libSources += resolveImportsWasi(libSrc, dirname(libPath), seen) + '\n';
    } catch {}
  }
  return libSources + source;
}

// ── parseSpk — dos pasadas para descubrir funciones de usuario ────────────────

function parseSpk(source: string, spkFile: string) {
  const spkDir     = dirname(resolve(spkFile));
  const fullSource = resolveImportsWasi(source, spkDir, new Set());
  const ast1       = new Parser(tokenize(fullSource), WEB_FUNCTIONS, WEB_FUNCTIONS, true).parse();
  const userFuncs  = collectUserFuncs((ast1 as any).body ?? []);
  const knownFuncs = new Set([...WEB_FUNCTIONS, ...userFuncs]);
  const ast        = new Parser(tokenize(fullSource), knownFuncs, WEB_FUNCTIONS).parse();
  // P(ok: true, …) → posicional (named_args.ts); este camino parsea por su cuenta, sin pasar por load()
  const na: string[] = []; resolveNamedArgs((ast as any).body ?? [], na);
  if (na.length) { console.error('✘ ' + na[0]); process.exit(1); }
  return ast;
}

// ── findWasiBlock — localiza el nodo WasiBlock en el AST ─────────────────────

function findWasiBlock(ast: any): any | null {
  for (const n of (ast.body ?? []) as any[]) {
    if (n?.type === 'WasiBlock') return n;
  }
  return null;
}

// ── setupWasiProject — crea wasi_out/ con Cargo.toml + runtime/prelude ───────

function setupWasiProject(
  spkFile: string,
  cwd:     string,
  extraDeps: Array<{ name: string; version: string }> = [],
): { wasiDir: string; srcDir: string; mainPath: string; binName: string } {
  const absSpk  = resolve(cwd, spkFile);
  const spkDir  = dirname(absSpk);
  const base    = basename(absSpk, extname(absSpk));
  const wasiDir = join(spkDir, 'wasi_out');
  const srcDir  = join(wasiDir, 'src');

  mkdirSync(srcDir, { recursive: true });

  // Cargo.toml — siempre regenerado (el emitter controla su contenido)
  const cargoPath = join(wasiDir, 'Cargo.toml');
  writeFileSync(cargoPath, makeCargoTomlWasi(base, extraDeps), 'utf8');

  // Copiar runtime.rs y prelude.rs desde libs/rust/
  const { runtime, prelude } = findRustLibs(spkDir);
  const rtDest = join(srcDir, 'runtime.rs');
  const prDest = join(srcDir, 'prelude.rs');

  if (runtime) {
    if (!existsSync(rtDest) || readFileSync(rtDest, 'utf8') !== readFileSync(runtime, 'utf8'))
      copyFileSync(runtime, rtDest);
  } else {
    err(`runtime.rs no encontrado en libs/rust/ — cópialo a ${relative(cwd, rtDest)}`);
  }

  if (prelude) {
    if (!existsSync(prDest) || readFileSync(prDest, 'utf8') !== readFileSync(prelude, 'utf8'))
      copyFileSync(prelude, prDest);
  } else {
    err(`prelude.rs no encontrado en libs/rust/ — cópialo a ${relative(cwd, prDest)}`);
  }

  return { wasiDir, srcDir, mainPath: join(srcDir, 'main.rs'), binName: base };
}

// ── emitWasiMain — envuelve el cuerpo del bloque wasi{} en main() ────────────
//
// El contenido de wasi{} es código Spork normal (asignaciones, prints, loops,
// llamadas a funciones definidas fuera del bloque).  Lo compilamos con emitRust
// igual que si fuera el body de un .spk de consola, pero:
//   • Forzamos un fn main() explícito
//   • stdin/stdout/stderr funcionan igual que en un binario nativo — WASI los
//     mapea automáticamente
//   • El prelude Rust ya tiene todo lo necesario (print!, eprintln!, etc.)

function emitWasiMain(
  wasiBody:   any[],
  outerNodes: any[],   // nodos fuera del bloque wasi{} (funciones, structs, etc.)
  spkFile:    string,
): { code: string; errors: string[]; warnings: string[] } {
  // Construir un AST sintético: todos los nodos del nivel superior +
  // los del bloque wasi{} dentro de un FunctionDef main ficticio.
  // emitRust ya genera fn main() para el nodo Entry del programa,
  // así que simplemente le pasamos el AST completo como si fuera
  // un .spk de consola normal.
  //
  // La estrategia más limpia es reutilizar emitRust directamente sobre
  // el AST completo (outer + wasi body): emitRust ya produce un main()
  // con todo el top-level.  El WasiBlock actúa como un "marcador" —
  // su body se mezcla con el resto del programa en el mismo nivel.

  const syntheticAst = {
    type: 'Program',
    body: [
      ...outerNodes.filter((n: any) => n?.type !== 'WasiBlock'),
      ...wasiBody,
    ],
  };

  // native: true → ruta tipada (rs_typed.ts, Rust puro sin Any) salvo que haya bloques foráneos
  const result = emitRust(syntheticAst as any, {
    strict: false,
    cwd:    dirname(resolve(spkFile)),
    native: true,
  });

  return { code: result.code, errors: result.errors, warnings: result.warnings };
}

// ── compileToWasi — núcleo ────────────────────────────────────────────────────

export async function compileToWasi(
  spkFile: string,
  cwd:     string,
): Promise<{
  wasiDir:  string;
  mainPath: string;
  binName:  string;
  errors:   string[];
  warnings: string[];
} | null> {
  const absSpk = resolve(cwd, spkFile);
  if (!existsSync(absSpk)) {
    err(`No encontrado: ${absSpk}`);
    return null;
  }

  const source = readFileSync(absSpk, 'utf8');

  const wasiFromHeader = hasWasiHeader(source);

  if (!wasiFromHeader && !hasWasiBlock(source)) {
    err(`'${basename(spkFile)}' no tiene un bloque wasi{} ni # @wasi — nada que compilar`);
    return null;
  }

  info(`Compilando \x1b[1m${basename(spkFile)}\x1b[0m → WASI...`);
  const t0  = Date.now();
  const ast  = parseSpk(source, absSpk);

  // Con # @wasi todo el código top-level actúa como body del main() WASI
  // Con wasi{} explícito usamos el nodo WasiBlock del AST
  let wasiBody:   any[];
  let outerNodes: any[];
  let wasiCrates: Array<{ name: string; version: string }> = [];

  if (wasiFromHeader) {
    outerNodes = [];
    // si además hay un bloque wasi{} explícito, se aplana: su cuerpo pasa a ser top-level
    wasiBody   = ((ast as any).body ?? []).flatMap((n: any) => n?.type === 'WasiBlock' ? (n.body ?? []) : [n]);
    for (const n of ((ast as any).body ?? [])) if (n?.type === 'WasiBlock') wasiCrates.push(...(n.crates ?? []));
  } else {
    const wasiNode = findWasiBlock(ast);
    if (!wasiNode) {
      err('Parser no encontró WasiBlock — posible error del lexer o del parser');
      return null;
    }
    wasiCrates  = (wasiNode as any).crates ?? [];
    outerNodes  = (ast as any).body ?? [];
    wasiBody    = wasiNode.body ?? [];
  }

  // Detectar @crate declarados en el source antes del bloque
  {
    const beforeWasi = source.slice(0, source.search(/\bwasi\s*\{/));
    let m: RegExpExecArray | null;
    const blockRe = /@crate\s+"([^"]+)"\s*\{([^}]*)\}/gs;
    while ((m = blockRe.exec(beforeWasi)) !== null) {
      const crateName = m[1];
      const inner     = m[2].trim()
        .replace(/\[([^\]]+)\]/gs, (_: string, arr: string) => {
          const items = arr.match(/"[^"]+"/g) ?? [];
          return '[' + items.join(', ') + ']';
        })
        .split('\n').map((l: string) => l.trim()).filter(Boolean).join(', ');
      if (!wasiCrates.find(c => c.name === crateName))
        wasiCrates.push({ name: crateName, version: '{ ' + inner + ' }' });
    }
    const simpleRe = /@crate\s+"([^"]+)"\s+"([^"]+)"/g;
    while ((m = simpleRe.exec(beforeWasi)) !== null) {
      const [, n, v] = m;
      if (!wasiCrates.find(c => c.name === n))
        wasiCrates.push({ name: n, version: v });
    }
    if (wasiCrates.length)
      info(`@crate: ${wasiCrates.map(c => c.name).join(', ')}`);
  }

  // Generar main.rs usando emitRust sobre el AST completo
  const result = emitWasiMain(wasiBody, outerNodes, absSpk);

  result.errors.forEach(e  => err(e));
  result.warnings.forEach(w => warn(w));
  if (result.errors.length) return null;

  // Crear wasi_out/
  const { wasiDir, mainPath, binName } = setupWasiProject(spkFile, cwd, wasiCrates);
  writeFileSync(mainPath, result.code, 'utf8');

  ok(`main.rs generado en ${Date.now() - t0}ms → \x1b[36m${relative(cwd, mainPath)}\x1b[0m`);
  return { wasiDir, mainPath, binName, errors: result.errors, warnings: result.warnings };
}

// ── Asegurar target wasm32-wasip1 ────────────────────────────────────────────
//
// wasm32-wasip1 es el nombre estable desde rustup 1.78 (antes wasm32-wasi).
// Probamos primero wasip1; si falla (rustup antiguo), intentamos wasm32-wasi.

export function ensureWasiTarget(): string {
  // Devuelve el nombre del target disponible, o lanza si ninguno está.
  const targets = ['wasm32-wasip1', 'wasm32-wasi'];
  try {
    const check = Bun.spawnSync(['rustup', 'target', 'list', '--installed'], {
      stdout: 'pipe', stderr: 'pipe',
    });
    const installed = new TextDecoder().decode(check.stdout);
    for (const t of targets) {
      if (installed.includes(t)) return t;
    }
    // Ninguno instalado — instalar el preferido
    const preferred = 'wasm32-wasip1';
    warn(`Target ${preferred} no instalado — instalando...`);
    const add = Bun.spawnSync(
      ['rustup', 'target', 'add', preferred],
      { stdout: 'inherit', stderr: 'inherit' },
    );
    if (add.exitCode === 0) return preferred;
    // Fallback al antiguo
    warn(`No se pudo instalar ${preferred} — intentando wasm32-wasi...`);
    Bun.spawnSync(['rustup', 'target', 'add', 'wasm32-wasi'], { stdout: 'inherit', stderr: 'inherit' });
    return 'wasm32-wasi';
  } catch {
    return 'wasm32-wasip1'; // asumir el moderno si rustup no está disponible
  }
}

// ── genWasiHtv — genera el .htv/.html para spkui con polyfill WASI ───────────

// ¿El programa lee entrada (stdin / argumentos)? Si no, la página oculta la barra de archivo/texto/Ejecutar
function wasiUsesInput(src: string): boolean {
  return /\b(input|stdin_read|sys_args)\s*\(|\bspk\.args\b/.test(src);
}

function genWasiWeb(wasmName: string, title: string, skin: string, usesInput = true): { content: string; ext: string } {
  // skin: '' / 'htv' → .htv (spkui, sin CORS), 'htx' → .htx (app de consola en ventana), 'html' → .html browser, 'thx' → .htv con skin THX
  const ext = skin === 'html' ? '.html' : skin === 'htx' ? '.htx' : '.htv';

  const skinCss = skin === 'thx'
    ? `body{margin:0;background:#0a0a0a;color:#00ff41;font-family:'Courier New',monospace;padding:16px}
       #out{white-space:pre-wrap;font-size:14px;line-height:1.5}`
    : `body{margin:0;background:#1e1e2e;color:#cdd6f4;font-family:'Courier New',monospace;padding:16px}
       #out{white-space:pre-wrap;font-size:14px;line-height:1.5}`;

  const NL = '\\n';
  const content = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>${skinCss}</style>
</head>
<body>
<div id="bar" style="display:${usesInput ? 'flex' : 'none'};gap:8px;align-items:flex-start;flex-wrap:wrap;margin-bottom:12px">
  <input type="file" id="f" title="archivo de entrada">
  <textarea id="t" rows="2" placeholder="…o escribe/pega texto aquí (va por la entrada estándar, con el argumento --)" style="flex:1;min-width:220px;background:#313244;color:inherit;border:1px solid #45475a;border-radius:6px;padding:6px;font:inherit"></textarea>
  <button id="go" style="background:#89b4fa;color:#1e1e2e;border:0;border-radius:6px;padding:8px 16px;font:inherit;cursor:pointer">Ejecutar</button>
</div>
<pre id="out"></pre>
<script type="module">
// File aquí es el File del shim, no el del browser
import { WASI, File as WasiFile, OpenFile, ConsoleStdout, PreopenDirectory }
  from './assets/browser_wasi_shim.js';

const out = document.getElementById('out');
const fIn = document.getElementById('f');
const tIn = document.getElementById('t');
const go  = document.getElementById('go');
const wasmName = ${JSON.stringify(wasmName)};
let wasmMod = null;

// Ejecuta el programa: files = [[nombre, bytes]] montados en '.', extraArgs = argumentos, stdinBytes = entrada estándar
async function run(files, extraArgs, stdinBytes) {
  out.textContent = '';
  const fds = [
    new OpenFile(new WasiFile(stdinBytes ?? new Uint8Array())),
    ConsoleStdout.lineBuffered(msg => { out.textContent += msg + '${NL}'; }),
    ConsoleStdout.lineBuffered(msg => { out.textContent += msg + '${NL}'; }),
    new PreopenDirectory('.', files.map(([n, b]) => [n, new WasiFile(b)])),
  ];
  const wasi = new WASI([wasmName, ...extraArgs], [], fds);
  try {
    if (!wasmMod) {
      // en el .wsk el .wasm va en assets/; suelto, junto a la página
      let r = await fetch('assets/' + wasmName).catch(() => null);
      if (!r || !r.ok) r = await fetch(wasmName);
      if (!r.ok) throw new Error('no se pudo cargar ' + wasmName + ' (' + r.status + ')');
      wasmMod = await WebAssembly.compile(await r.arrayBuffer());
    }
    const inst = await WebAssembly.instantiate(wasmMod, { wasi_snapshot_preview1: wasi.wasiImport });
    const code = wasi.start(inst);
    if (code) out.textContent += '${NL}(salida con código ' + code + ')';
  } catch (e) { out.textContent += '${NL}' + e; }
}

// Primera ejecución: con los argumentos que dé spkui (spkui app.htx archivo.txt); sin ellos, sin argumentos
const spkuiArgs = window.__spkui_args ?? [];
const files = [], args = [];
for (let i = 1; i < spkuiArgs.length; i++) {
  const arg = spkuiArgs[i];
  let bytes = null;
  try { if (typeof __spkui !== 'undefined') { const text = await __spkui.readFile(arg); if (text != null) bytes = new TextEncoder().encode(text); } } catch {}
  if (!bytes) { try { const r = await fetch(arg); if (r.ok) bytes = new Uint8Array(await r.arrayBuffer()); } catch {} }
  if (bytes) { const name = arg.replace(/.*[\\\/]/, ''); files.push([name, bytes]); args.push(name); } else args.push(arg);
}
await run(files, args);

// Botón: archivo elegido → se pasa como argumento; si no, el texto → stdin (con --); si no, sin argumentos
go.onclick = async () => {
  const f = fIn.files[0];
  if (f) await run([[f.name, new Uint8Array(await f.arrayBuffer())]], [f.name]);
  else if (tIn.value) await run([], ['--'], new TextEncoder().encode(tIn.value));
  else await run([], []);
};
</script>
</body>
</html>`;

  if (ext === '.htx') {
    // .htx = app de consola en ventana: `import web` + el HTML/JS suelto (sin <!DOCTYPE>/<head>/<body>), que el compilador pasa tal cual a la página
    const style = (content.match(/<style>([\s\S]*?)<\/style>/) ?? [])[1] ?? '';
    const body  = content.slice(content.indexOf('<div id="bar"'), content.lastIndexOf('</script>') + '</script>'.length);
    return { content: `import web\n\n<style>${style}</style>\n${body}\n`, ext };
  }
  return { content, ext };
}

// ── buildWasi — genera wasi_out/src/main.rs ───────────────────────────────────

export async function buildWasi(spkFile: string, cwd: string): Promise<void> {
  const result = await compileToWasi(spkFile, cwd);
  if (!result) return;
  ok(`Listo para compilar:`);
  info(`  cd ${relative(cwd, result.wasiDir)} && cargo build --target wasm32-wasip1 --release`);
  info(`  wasmtime target/wasm32-wasip1/release/${result.binName}.wasm`);

  // Generar .html/.htv si el .spk tiene # @wasi-web
  const source  = readFileSync(resolve(cwd, spkFile), 'utf8');
  const webMeta = source.match(/^#\s*@wasi-web(?:\s+(\w+))?/m);
  if (webMeta) {
    const skin     = webMeta[1] ?? '';
    const title    = source.match(/^#\s*@title\s+(.+)$/m)?.[1]?.trim() ?? result.binName;
    const wasmName = result.binName + '.wasm';
    const { content: webContent, ext } = genWasiWeb(wasmName, title, skin, wasiUsesInput(source));
    const outPath  = join(dirname(resolve(cwd, spkFile)), result.binName + ext);
    writeFileSync(outPath, webContent, 'utf8');
    mkdirSync(join(dirname(outPath), 'assets'), { recursive: true });
    writeFileSync(join(dirname(outPath), 'assets', 'browser_wasi_shim.js'), shimSrc as unknown as string, 'utf8');
    ok(`${ext.slice(1).toUpperCase()} generado → \x1b[36m${relative(cwd, outPath)}\x1b[0m`);
    if (ext === '.htv' || ext === '.htx') info(`Abre en spkui: \x1b[90mspkui ${relative(cwd, outPath)}\x1b[0m`);
  }
}

// ── compileWasi — cargo build → .wasm ────────────────────────────────────────

export async function compileWasi(spkFile: string, cwd: string): Promise<void> {
  const result = await compileToWasi(spkFile, cwd);
  if (!result) return;

  const cargo = findCargo();
  if (!cargo) {
    err('cargo no encontrado en PATH');
    err('Instalar Rust: \x1b[36mhttps://rustup.rs\x1b[0m');
    info(`El main.rs está en: \x1b[36m${result.mainPath}\x1b[0m`);
    return;
  }

  const wasiTarget = ensureWasiTarget();
  info(`Compilando con cargo build --target ${wasiTarget} --release...`);
  const t0 = Date.now();

  const proc = Bun.spawn(
    [cargo, 'build', '--target', wasiTarget, '--release'],
    { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe', cwd: result.wasiDir },
  );

  const drain = async (stream: ReadableStream, out: NodeJS.WriteStream) => {
    const reader = stream.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        out.write(value);
      }
    } catch {}
  };

  await Promise.all([
    isSpkui ? Promise.resolve() : drain(proc.stdout as ReadableStream, process.stdout),
    isSpkui ? Promise.resolve() : drain(proc.stderr as ReadableStream, process.stderr),
    proc.exited,
  ]);

  if (proc.exitCode !== 0) {
    err(`cargo terminó con código ${proc.exitCode}`);
    err(`¿Target instalado? → \x1b[36mrustup target add ${wasiTarget}\x1b[0m`);
    return;
  }

  // Copiar el .wasm junto al .spk
  const sanitized = result.binName.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
  const wasmName  = (/^[0-9]/.test(sanitized) ? 'spork_' + sanitized : sanitized) + '.wasm';
  const builtWasm = join(result.wasiDir, 'target', wasiTarget, 'release', wasmName);
  // con #@wasi-web el .wasm va a assets/ (junto al shim); si no, junto al fuente
  const spkDir    = dirname(resolve(cwd, spkFile));
  const inAssets  = /^#\s*@wasi-web\b/m.test(readFileSync(resolve(cwd, spkFile), 'utf8'));
  const destWasm  = inAssets ? join(spkDir, 'assets', result.binName + '.wasm') : join(spkDir, result.binName + '.wasm');
  if (inAssets) mkdirSync(dirname(destWasm), { recursive: true });

  if (!existsSync(builtWasm)) {
    err(`No se encontró el .wasm en ${builtWasm}`);
    return;
  }

  copyFileSync(builtWasm, destWasm);
  const kb = (statSync(destWasm).size / 1024).toFixed(1);
  ok(`\x1b[1m${basename(destWasm)}\x1b[0m generado en ${Date.now() - t0}ms (\x1b[33m${kb} KB\x1b[0m)`);
  info(`Ejecutar: \x1b[90mwasmtime ${basename(destWasm)}\x1b[0m`);
  info(`O con args: \x1b[90mwasmtime ${basename(destWasm)} -- arg1 arg2\x1b[0m`);
  info(`Polyfill browser: \x1b[90mimport { WASI } from '@bjorn3/browser_wasi_shim'\x1b[0m`);

  // Generar .html/.htv si el .spk tiene # @wasi-web
  const source  = readFileSync(resolve(cwd, spkFile), 'utf8');
  const webMeta = source.match(/^#\s*@wasi-web(?:\s+(\w+))?/m);
  if (webMeta) {
    const skin     = webMeta[1] ?? '';
    const title    = source.match(/^#\s*@title\s+(.+)$/m)?.[1]?.trim() ?? result.binName;
    const wasmName = result.binName + '.wasm';
    const { content: webContent, ext } = genWasiWeb(wasmName, title, skin, wasiUsesInput(source));
    const outPath  = join(dirname(resolve(cwd, spkFile)), result.binName + ext);
    writeFileSync(outPath, webContent, 'utf8');
    mkdirSync(join(dirname(outPath), 'assets'), { recursive: true });
    writeFileSync(join(dirname(outPath), 'assets', 'browser_wasi_shim.js'), shimSrc as unknown as string, 'utf8');
    ok(`${ext.slice(1).toUpperCase()} generado → \x1b[36m${relative(cwd, outPath)}\x1b[0m`);
    if (ext === '.htv' || ext === '.htx') info(`Abre en spkui: \x1b[90mspkui ${relative(cwd, outPath)}\x1b[0m`);
  }
}

// ── runWasi — compila + ejecuta con wasmtime / wasmer / node ─────────────────

export async function runWasi(spkFile: string, cwd: string): Promise<void> {
  // 1. Compilar
  await compileWasi(spkFile, cwd);

  // 2. Buscar el .wasm junto al .spk
  const wasmDir  = dirname(resolve(cwd, spkFile));
  const wasmBase = basename(spkFile, extname(spkFile)) + '.wasm';
  const destWasm = existsSync(join(wasmDir, wasmBase)) ? join(wasmDir, wasmBase) : join(wasmDir, 'assets', wasmBase);
  if (!existsSync(destWasm)) {
    err('El .wasm no se generó — revisa los errores de cargo');
    return;
  }

  // 3. Buscar runtime WASI disponible en orden de preferencia
  // wasmtime primero — runtime WASI nativo; Bun como último recurso
  const runtimes = ['wasmtime', 'wasmer', 'wasm3'];
  let runtime: string | null = null;

  for (const rt of runtimes) {
    try {
      const check = Bun.spawnSync([rt, '--version'], { stdout: 'pipe', stderr: 'pipe' });
      if (check.exitCode === 0) { runtime = rt; break; }
    } catch {}
  }

  if (runtime) {
    if (!isSpkui) info(`Ejecutando con ${runtime}...`);
    // argumentos del programa: lo que va tras `--` (spork run ej1.spk -- texto.txt); wasmtime necesita --dir=. para que WASI pueda leer archivos
    const ddi = process.argv.indexOf('--');
    const progArgs = ddi >= 0 ? process.argv.slice(ddi + 1) : [];
    const rtArgs = /wasmtime/i.test(runtime) ? ['--dir=.', destWasm, ...progArgs] : [destWasm, ...progArgs];
    const proc = Bun.spawn([runtime, ...rtArgs], {
      stdin:  'inherit',
      stdout: 'inherit',
      stderr: 'inherit',
      cwd,
    });
    const code = await proc.exited;
    if (code !== 0) info(`El programa terminó con código ${code} (lo decide el programa con exit(); 0 = todo bien)`);
    return;
  }

  // Fallback: Bun WASI (siempre disponible si se usa Spork)
  const bunPath = process.execPath;
  try {
    info(`wasmtime/wasmer/wasm3 no encontrados — usando Bun WASI como fallback...`);
    const proc = Bun.spawn([bunPath, 'run', destWasm, '--', ...process.argv.slice(3)], {
      stdin:  'inherit',
      stdout: 'inherit',
      stderr: 'inherit',
      cwd,
    });
    const code = await proc.exited;
    if (code !== 0) info(`El programa terminó con código ${code} (lo decide el programa con exit(); 0 = todo bien)`);
    return;
  } catch {}

  warn('No se encontró ningún runtime WASI');
  warn('Instalar wasmtime: \x1b[36mhttps://wasmtime.dev\x1b[0m');
  info(`Ejecutar manualmente: \x1b[90mwasmtime ${relative(cwd, destWasm)}\x1b[0m`);
}
