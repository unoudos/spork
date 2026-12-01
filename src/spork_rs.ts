// spork_rs.ts — Target Rust para el compilador Spork
//
// Añade tres comandos nuevos al CLI de spork:
//
//   spork build rust  <archivo.spk>   Genera src/main.rs en el proyecto Rust
//   spork run   rust  <archivo.spk>   Genera + cargo run --release
//   spork compile rust <archivo.spk>  Genera + cargo build --release → binario nativo
//
// Estructura de carpetas esperada (auto-creada si no existe):
//
//   <dir_del_spk>/
//     mi_programa.spk
//     rust_out/            ← creado automáticamente
//       Cargo.toml
//       src/
//         runtime.rs       ← copiado de libs/rust/
//         prelude.rs       ← copiado de libs/rust/
//         main.rs          ← generado por emitter_rs.ts
//
// Requisito: rustup + cargo instalados en PATH
//            los archivos runtime.rs y prelude.rs en libs/rust/ del proyecto

import { runInTerm, wantsTerm } from './rs_term';
import { emitRust, emitRustWasm, emitRustWasmPure } from './emitter_rs';
import { tokenize }     from './core/lexer';
import { Parser }       from './core/parser';
import { resolveNamedArgs } from './core/named_args';
import { JS_MAPPING } from './core/prelude_js';
const WEB_FUNCTIONS = new Set(Object.keys(JS_MAPPING));
import { join, resolve, dirname, basename, extname, relative } from 'node:path';
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync, statSync, unlinkSync } from 'node:fs';

/** Escribe el archivo solo si el contenido cambió — preserva el timestamp
 *  para que Cargo no invalide su caché cuando el .spk no ha cambiado. */
function writeIfChanged(path: string, content: string): void {
  if (existsSync(path) && readFileSync(path, 'utf8') === content) return;
  writeFileSync(path, content, 'utf8');
}
import { findLibSync as findLib } from './spork';
import { RUST_LIBS } from './rust_libs';
import { shakeRust } from './deadcode';
import { LM, stripMarks, saveMap, getMap, translateCompilerErrors } from './errmap';
import { autoAnnotate, autoArrays } from './rs_autoann';

// ── Colores ───────────────────────────────────────────────────────────────────

// Colores como funciones puras — sin dependencia de C, disponibles por hoisting
function ok  (m: string) { process.stdout.write('\x1b[32m✔\x1b[0m ' + m + '\n'); }
function err (m: string) { process.stdout.write('\x1b[31m✘\x1b[0m ' + m + '\n'); }
function warn(m: string) { process.stdout.write('\x1b[33m⚠\x1b[0m ' + m + '\n'); }
function info(m: string) { process.stdout.write('\x1b[36mℹ\x1b[0m ' + m + '\n'); }




// ── cargo y libs/rust ─────────────────────────────────────────────────────────
// (emitter_gui_rs.ts aún no está en el proyecto: versión mínima según la cabecera de este fichero)

/** cargo: PATH o ~/.cargo/bin */
export function findCargo(): string | null {
  const exe = process.platform === 'win32' ? 'cargo.exe' : 'cargo';
  const home = Bun.env.USERPROFILE ?? Bun.env.HOME ?? '';
  const local = join(home, '.cargo', 'bin', exe);
  return Bun.which('cargo') ?? (existsSync(local) ? local : null);
}

/** runtime.rs y prelude.rs: los de libs/rust/ junto al .spk (o en carpetas superiores) si existen; si no, los embebidos (rust_libs.ts). */
export function findRustLibs(spkDir: string): { runtime: string | null; prelude: string | null } {
  const dirs: string[] = [];
  for (let d = resolve(spkDir); ; d = dirname(d)) { dirs.push(join(d, 'libs', 'rust')); if (dirname(d) === d) break; }
  const pick = (f: 'runtime.rs' | 'prelude.rs'): string | null => {
    const own = dirs.map(d => join(d, f)).find(p => existsSync(p));
    if (own) return own;
    const cache = join(Bun.env.TEMP ?? Bun.env.TMPDIR ?? '/tmp', 'spork-rust-libs');
    mkdirSync(cache, { recursive: true });
    writeIfChanged(join(cache, f), RUST_LIBS[f]);
    return join(cache, f);
  };
  return { runtime: pick('runtime.rs'), prelude: pick('prelude.rs') };
}

// ── Cargo.toml por defecto ────────────────────────────────────────────────────

// ── Icono para binario de consola (PE del .exe vía winres) ───────────────────
// Para un binario sin ventana el icono no va en ningún tao::window::Icon
// — solo queremos que aparezca en el Explorador de Windows y en la barra
// de tareas. Eso se consigue embebiendo el .ico en el PE con winres desde
// un build.rs, exactamente igual que en emitter_gui_rs.ts.

// Convierte cualquier PNG/JPG a un ICO de una sola imagen (PNG embebido).
// winres.set_icon() solo acepta .ico — PNG/JPG fallan silenciosamente.
function pngToIco(srcPath: string, icoDest: string): void {
  const raw = readFileSync(srcPath);
  const hdr = Buffer.alloc(6);
  hdr.writeUInt16LE(0, 0); hdr.writeUInt16LE(1, 2); hdr.writeUInt16LE(1, 4);
  const dir = Buffer.alloc(16);
  dir.writeUInt8(0, 0); dir.writeUInt8(0, 1); dir.writeUInt8(0, 2); dir.writeUInt8(0, 3);
  dir.writeUInt16LE(1, 4); dir.writeUInt16LE(32, 6);
  dir.writeUInt32LE(raw.length, 8); dir.writeUInt32LE(22, 12);
  writeFileSync(icoDest, Buffer.concat([hdr, dir, raw]));
}

// Genera build.rs que usa winres para incrustar el .ico en el PE del .exe.
function writeBuildRsConsole(rustDir: string, icoRelPath: string): void {
  const buildRsPath = join(rustDir, 'build.rs');
  const icoFromRoot = 'src/' + icoRelPath.replace(/\\/g, '/');
  const code = `// build.rs — generado por Spork (spork_rs.ts)
fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let mut res = winres::WindowsResource::new();
        res.set_icon(${JSON.stringify(icoFromRoot)});
        res.compile().unwrap_or_else(|e| {
            eprintln!("winres: no se pudo incrustar el icono ({}). El .exe compilará sin icono.", e);
        });
    }
}
`;
  if (!existsSync(buildRsPath) || readFileSync(buildRsPath, 'utf8') !== code)
    writeFileSync(buildRsPath, code, 'utf8');
}

// Busca el icono para el proyecto: primero # @icon "ruta" en el source,
// luego icon.ico / icon.png / icon.jpg / icon.jpeg en el mismo directorio.
function _findIconRs(spkFile: string, cwd: string, source: string): string | null {
  const spkDir = dirname(resolve(cwd, spkFile));
  const hint   = source.match(/^#\s*@icon\s+["']([^"']+)["']/m)?.[1];
  if (hint) {
    const abs = resolve(spkDir, hint);
    if (existsSync(abs)) return abs;
  }
  // <nombre del .spk>.ico/.png primero (demo.spk → demo.ico), luego icon.*
  const stem = basename(spkFile).replace(/\.[^.]+$/, '');
  for (const name of [`${stem}.ico`, `${stem}.png`, 'icon.ico', 'icon.png', 'icon.jpg', 'icon.jpeg']) {
    const abs = join(spkDir, name);
    if (existsSync(abs)) return abs;
  }
  return null;
}

function makeCargoToml(name: string, needsHttp = false, needsDates = false, needsAsync = false, needsSqlite = false, needsServer = false): string {
  // Cargo exige nombres con guiones, no espacios ni puntos
  // Cargo: nombre no puede empezar con dígito ni contener espacios/puntos
  const sanitized = name.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
  const crateName = /^[0-9]/.test(sanitized) ? 'spork_' + sanitized : sanitized;
  // ureq/chrono/tokio/rusqlite son opcionales — solo se activan si el .spk
  // usa las funciones correspondientes o un import "sqlite"
  const features: string[] = [];
  if (needsHttp)   features.push('"http"');
  if (needsDates)  features.push('"dates"');
  if (needsAsync)  features.push('"async"');
  if (needsSqlite) features.push('"sqlite"');
  if (needsServer) features.push('"server"');
  const defaultFeature = features.length ? `\ndefault = [${features.join(', ')}]` : '';
  return `[package]
name    = "${crateName}"
version = "0.1.0"
edition = "2021"

[features]${defaultFeature}
http   = ["dep:ureq"]
dates  = ["dep:chrono"]
async  = ["dep:tokio"]
sqlite = ["dep:rusqlite", "dep:serde_json"]
server = ["dep:ureq"]

[dependencies]
ureq       = { version = "2", features = ["charset"], optional = true }
chrono     = { version = "0.4", default-features = false, features = ["clock", "std"], optional = true }
tokio      = { version = "1", default-features = false, features = ["rt", "rt-multi-thread", "macros", "time"], optional = true }
rusqlite   = { version = "0.31", features = ["bundled"], optional = true }
serde_json = { version = "1", optional = true }
tiny_http  = "0.12"

[build-dependencies]
winres = "0.1"

# Optimizaciones de release para binarios pequeños y rápidos
[profile.release]
opt-level = 3
lto       = true
# strip = true desactivado — en Windows strip elimina los recursos del PE
# (icono incrustado por winres) junto con los símbolos de debug.

# dev también optimizado — Spork siempre quiere binarios rápidos
[profile.dev]
opt-level = 3

[[bin]]
name = "${crateName}"
path = "src/main.rs"
`;
}

// ── Compilar .spk → AST ───────────────────────────────────────────────────────

// Elimina el bloque `if __main__ { ... }` de un source de librería.
function stripMainBlock(source: string): string {
  const re = /^([ \t]*)if\s+__main__\s*\{/m;
  const m = re.exec(source);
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

// Inlinea import "lib" recursivamente antes de parsear.
function resolveImportsRs(source: string, spkDir: string, seen: Set<string>): string {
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
      libSources += resolveImportsRs(libSrc, dirname(libPath), seen) + '\n';
    } catch {}
  }
  return libSources + source;
}

export function parseSpk(source: string, spkFile: string) {
  const spkDir     = dirname(resolve(spkFile));
  const fullSource = resolveImportsRs(source, spkDir, new Set());
  // Dos pasadas: primero descubrir funciones, luego parsear con ellas conocidas
  const ast1      = new Parser(tokenize(fullSource), WEB_FUNCTIONS, WEB_FUNCTIONS, true).parse();
  const userFuncs = collectUserFuncs((ast1 as any).body ?? []);
  const knownFuncs = new Set([...WEB_FUNCTIONS, ...userFuncs]);
  const ast       = new Parser(tokenize(fullSource), knownFuncs, WEB_FUNCTIONS).parse();
  // las librerías importadas se anteponen al fuente: las líneas del AST pasan a ser las del .spk (las de la librería quedan en 0)
  { const off = fullSource.slice(0, fullSource.length - source.length).split('\n').length - 1;
    if (off > 0) { const shift = (x: any): void => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(shift); return; } if (typeof x.line === 'number') x.line = x.line > off ? x.line - off : 0; for (const k of Object.keys(x)) if (k !== 'line') shift(x[k]); }; shift(ast); } }
  // P(ok: true, …) → posicional (named_args.ts); este camino parsea por su cuenta, sin pasar por load()
  const na: string[] = []; resolveNamedArgs((ast as any).body ?? [], na);
  if (na.length) { console.error('✘ ' + na[0]); process.exit(1); }
  return ast;
}

function collectUserFuncs(nodes: any[]): Set<string> {
  const names = new Set<string>();
  function walk(ns: any[]) {
    for (const n of ns) {
      if (!n || typeof n !== 'object') continue;
      if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') {
        names.add(n.name);
        walk(n.body ?? []);
      }
      for (const k of ['body','consequent','alternate','rescue','ensure']) {
        if (Array.isArray(n[k])) walk(n[k]);
      }
    }
  }
  walk(nodes);
  return names;
}

// ── Preparar el directorio rust_out/ ─────────────────────────────────────────

function setupRustProject(spkFile: string, cwd: string, needsHttp = false, needsDates = false, needsAsync = false, needsSqlite = false, source = '', needsServer = false): {
  rustDir: string;
  srcDir:  string;
  binName: string;
} {
  const absSpk  = resolve(cwd, spkFile);
  const spkDir  = dirname(absSpk);
  const ext     = extname(absSpk);
  const base    = basename(absSpk, ext);
  const rustDir = join(spkDir, 'rust_out');
  const srcDir  = join(rustDir, 'src');

  // Crear carpetas
  mkdirSync(srcDir, { recursive: true });

  // Cargo.toml — solo si no existe (para no sobreescribir customizaciones)
  const cargoPath = join(rustDir, 'Cargo.toml');
  if (!existsSync(cargoPath)) {
    writeFileSync(cargoPath, makeCargoToml(base, needsHttp, needsDates, needsAsync, needsSqlite, needsServer), 'utf8');
    info(`Cargo.toml creado en ${relative(cwd, cargoPath)}`);
  } else {
    const existing = readFileSync(cargoPath, 'utf8');
    // `content` va encadenando cada parche sobre el resultado del anterior —
    // antes, tiny_http/winres/strip cada uno partía de `existing` (el texto
    // ORIGINAL sin tocar) y se pisaban entre sí: si a un Cargo.toml viejo le
    // faltaban tiny_http Y winres a la vez, el parche de winres sobreescribía
    // el archivo ya actualizado con tiny_http, perdiéndolo.
    let content = existing;
    let changed = false;

    // ureq/chrono/tokio/rusqlite/tiny_http están TODOS declarados como
    // `optional = true` en [dependencies] siempre, desde makeCargoToml() —
    // o sea que el string "tiny_http" (etc.) SIEMPRE aparece en el archivo,
    // tenga o no el feature activado. Chequear solo "¿aparece el string?"
    // es lo que hacía que el auto-reparo de tiny_http nunca se disparara:
    // la dependencia ya estaba listada, lo que faltaba era activar su
    // feature (`server`) en `default = [...]` bajo [features]. Lo mismo
    // aplica a http/dates/async/sqlite — por eso ahora los cuatro se
    // auto-reparan igual que tiny_http, en vez de solo avisar.
    const ensureDefaultFeature = (feature: string, label: string) => {
      const defaultLineRe = /^default\s*=\s*\[([^\]]*)\]/m;
      const m = defaultLineRe.exec(content);
      if (m) {
        const items = m[1].split(',').map(s => s.trim().replace(/^"|"$/g, '')).filter(Boolean);
        if (items.includes(feature)) return; // ya activado, nada que hacer
        items.push(feature);
        content = content.replace(defaultLineRe, `default = [${items.map(i => `"${i}"`).join(', ')}]`);
      } else if (content.includes('[features]')) {
        content = content.replace('[features]', `[features]\ndefault = ["${feature}"]`);
      } else {
        // Cargo.toml sin sección [features] en absoluto (muy viejo/manual)
        content = `[features]\ndefault = ["${feature}"]\n\n` + content;
      }
      changed = true;
      info(`feature '${feature}' (${label}) activada por defecto en Cargo.toml existente (${relative(cwd, cargoPath)})`);
    };

    if (needsHttp)   ensureDefaultFeature('http',   'ureq');
    if (needsDates)  ensureDefaultFeature('dates',  'chrono');
    if (needsAsync)  ensureDefaultFeature('async',  'tokio');
    if (needsSqlite) ensureDefaultFeature('sqlite', 'rusqlite');
    if (needsServer) ensureDefaultFeature('server', 'ureq');

    // Por si el Cargo.toml es tan viejo que ni siquiera tiene [features] con
    // estas entradas de dependencia opcional (versión anterior a este
    // sistema de features) — fallback: advertir si de verdad falta la dep.
    if (needsHttp   && !content.includes('ureq'))      warn(`Cargo.toml existente no tiene 'ureq' en [dependencies] — bórralo para regenerar`);
    if (needsDates  && !content.includes('chrono'))    warn(`Cargo.toml existente no tiene 'chrono' en [dependencies] — bórralo para regenerar`);
    if (needsAsync  && !content.includes('tokio'))      warn(`Cargo.toml existente no tiene 'tokio' en [dependencies] — bórralo para regenerar`);
    if (needsSqlite && !content.includes('rusqlite'))   warn(`Cargo.toml existente no tiene 'rusqlite' en [dependencies] — bórralo para regenerar`);
    // tiny_http ya no es opcional — siempre está en [dependencies], no hace falta warn
    if (!content.includes('tiny_http'))  warn(`Cargo.toml existente no tiene 'tiny_http' en [dependencies] — bórralo para regenerar`);

    // Asegurar winres en build-dependencies si falta (Cargo.toml generado antes de este fix)
    if (!content.includes('winres')) {
      content = content.includes('[build-dependencies]')
        ? content.replace('[build-dependencies]', '[build-dependencies]\nwinres = "0.1"')
        : content + '\n[build-dependencies]\nwinres = "0.1"\n';
      changed = true;
      info('winres añadido a Cargo.toml (build-dependencies)');
    }
    // Quitar strip = true si está — en Windows strip elimina el icono incrustado por winres
    if (content.includes('strip') && content.includes('true')) {
      const patched = content.replace(/^strip\s*=\s*true\s*$/m, '# strip = true desactivado (elimina recursos PE en Windows)');
      if (patched !== content) {
        content = patched;
        changed = true;
        info('strip = true desactivado en Cargo.toml (incompatible con icono winres en Windows)');
      }
    }
    if (changed) writeFileSync(cargoPath, content, 'utf8');
  }

  // Copiar runtime.rs y prelude.rs si no están
  const { runtime, prelude } = findRustLibs(spkDir);
  const rtDest = join(srcDir, 'runtime.rs');
  const prDest = join(srcDir, 'prelude.rs');

  if (runtime) {
    if (!existsSync(rtDest) || (process.env.SPORK_NO_SHAKE && readFileSync(rtDest,'utf8') !== readFileSync(runtime,'utf8'))) {
      copyFileSync(runtime, rtDest);
    }
  } else {
    err(`No se encontró runtime.rs en libs/rust/ — cópialo manualmente a ${relative(cwd, rtDest)}`);
  }

  if (prelude) {
    if (!existsSync(prDest) || (process.env.SPORK_NO_SHAKE && readFileSync(prDest,'utf8') !== readFileSync(prelude,'utf8'))) {
      copyFileSync(prelude, prDest);
    }
  } else {
    err(`No se encontró prelude.rs en libs/rust/ — cópialo manualmente a ${relative(cwd, prDest)}`);
  }

  // ── Icono → build.rs + winres ────────────────────────────────────────────
  // Para un binario de consola no hay ventana tao, pero sí queremos que el
  // icono aparezca en el Explorador de Windows y la barra de tareas.
  // Buscar icono: # @icon "..." en el source o icon.* junto al .spk
  const iconSrc = _findIconRs(spkFile, cwd, source);
  if (iconSrc) {
    const iconExt  = extname(iconSrc).toLowerCase();
    const iconDest = join(srcDir, basename(iconSrc));
    copyFileSync(iconSrc, iconDest);

    let icoName: string;
    if (iconExt === '.ico') {
      icoName = basename(iconSrc);
    } else {
      // PNG, JPG, JPEG → convertir a ICO wrapper (PNG embebido)
      icoName = basename(iconSrc, iconExt) + '.ico';
      pngToIco(iconSrc, join(srcDir, icoName));
    }
    writeBuildRsConsole(rustDir, icoName);
    info(`Icono: ${basename(iconSrc)} → ${icoName} (PE embed vía winres)`);
  }

  return { rustDir, srcDir, binName: base };
}

// ── compileToRust — núcleo ─────────────────────────────────────────────────────

/** runRust lo activa para reintentar por la ruta clásica (híbrida) cuando rustc rechaza el Rust tipado. */
let _forceClassic = false;

export async function compileToRust(spkFile: string, cwd: string): Promise<{
  rustDir:  string;
  mainRs:   string;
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

  if (source.trimStart().startsWith('<!DOCTYPE') || source.trimStart().startsWith('<html')) {
    err(`'${basename(spkFile)}' parece HTML generado, no fuente Spork.`);
    return null;
  }

  info(`Compilando \x1b[1m${basename(spkFile)}\x1b[0m → Rust...`);
  const t0  = Date.now();
  const ast = parseSpk(source, absSpk);

  // Fuente con imports inlineados (misma resolución que usa parseSpk por
  // dentro) — los chequeos needsHttp/needsServer/etc. de abajo tienen que
  // mirar ESTA, no la `source` cruda del archivo. Si no, cualquier cosa que
  // viva solo en una lib importada (p.ej. spkui_bridge_start en spkui.spk)
  // es invisible acá y Cargo.toml se genera sin la feature que hace falta
  // (p.ej. sin tiny_http → "cannot find module tiny_http").
  const fullSourceForDetection = resolveImportsRs(source, dirname(absSpk), new Set());

  // Detectar # STRICT: true en el source
  const strictMode = /^\s*#\s*STRICT\s*:\s*true/im.test(source);
  if (strictMode) info('Modo STRICT activado — tipos obligatorios, Rust nativo puro');
  // cwd acá es la carpeta del PROPIO .spk (no el cwd del proceso/terminal
  // desde donde se invocó spork) — "use: archivo" en un bloque raw
  // (python{}/bun{}/deno{}/rust{}/nim{}) es relativo a dónde vive el .spk
  // que lo referencia, igual que ya hace setupRustProject más abajo con
  // spkDir. Sin pasar esto, resolveRawCode (en emitter_rs.ts) no tiene
  // cwd y directamente ignora useFile — por eso "cwd no disponible" y el
  // bloque se resolvía vacío, dejando 'resultado' sin declarar.
  // Híbrido estático/dinámico: con `# TYPED: false` (camino clásico) se anotan solas las funciones
  // sin anotar cuyos tipos son seguros, para que salgan como Rust nativo (rs_autoann.ts).
  const hybridPass = (a: any) => {
    if (/^\s*#\s*AUTOTYPE:\s*false\b/im.test(source)) return;
    try {
      const notes = autoAnnotate(a);
      notes.forEach(n => info(`auto-tipada: ${n}`));
      autoArrays(a).forEach(n => info(`auto-array nativo: ${n}`));
    } catch (e: any) { warn(`autotipado omitido: ${e?.message ?? e}`); }
  };
  const explicitTyped = /^\s*#\s*TYPED:\s*(true|false)\b/im.test(source);
  if (/^\s*#\s*TYPED:\s*false\b/im.test(source)) hybridPass(ast);
  const emitOpts = { strict: strictMode, cwd: dirname(absSpk), native: true };
  LM.on = true;   // //@L<n> por sentencia → mapa «línea de main.rs → línea del .spk» (se quitan al guardar)
  let result = emitRust(ast as any, emitOpts);
  if (_forceClassic) {
    // reintento tras un error de rustc en el Rust tipado: se emite directamente por la ruta clásica (inferencia local + Any)
    const astC = parseSpk(source, absSpk);
    hybridPass(astC);
    result = emitRust(astC as any, { ...emitOpts, classic: true });
  }
  // Híbrido por defecto: sin `# TYPED:` explícito se intenta primero la ruta tipada (Rust puro); si no puede tipar el
  // programa entero, se recurre a la ruta clásica (Any) con la inferencia local de rs_autoann (funciones y arrays nativos).
  if (!explicitTyped && !strictMode && result.errors.length) {
    try {
      const ast2 = parseSpk(source, absSpk);
      hybridPass(ast2);
      const r2 = emitRust(ast2 as any, { ...emitOpts, classic: true });
      if (!r2.errors.length) {
        info(`tipado total no aplicable (${String(result.errors[0]).split('\n')[0].slice(0, 110)}) → híbrido: inferencia local + Any donde hace falta`);
        result = r2;
      }
    } catch (e: any) { warn(`híbrido no disponible: ${e?.message ?? e}`); }
  }
  LM.on = false;
  result.errors.forEach(e  => err(e));
  result.warnings.forEach(w => warn(w));

  if (result.errors.length) return null;

  const needsHttp   = /\b(http_get|http_post|http_head|fetch_json|fetch_encoding|fetch_auto|fetch_all|fetch_all_json|fetch_all_encoding)\s*\(/.test(fullSourceForDetection) || /\bureq::/.test(fullSourceForDetection);
  const needsDates  = /\b(now|today|timestamp|year|month|day|hour|minute|second|time|date|date_parse|date_format|date_add|date_diff)\s*\(/.test(fullSourceForDetection);
  const needsServer = /spk\.server\s*\(/.test(fullSourceForDetection) || /spkui_bridge_start\s*\(/.test(fullSourceForDetection);
  // crates que el emitter marcó como necesarios (async→tokio, @parallel→rayon,
  // recursión async→async-recursion). Nombres sueltos; se resuelven abajo.
  const reqCrates = (result as any).requiredCrates ?? [];
  // tokio ya está en la plantilla como dep OPCIONAL — activar su feature 'async'
  // cuando el emitter lo necesita (no basta con que la dep exista).
  const needsAsync  = /\btokio::/.test(fullSourceForDetection) || /#\[tokio::main\]/.test(fullSourceForDetection) || reqCrates.includes('tokio');
  // sqlite: activar feature rusqlite si el .spk importa la lib sqlite.spk
  // (este chequeo SÍ es sobre `source` crudo a propósito — es el propio
  // archivo el que tiene que traer el import "sqlite", no una lib transitiva)
  const needsSqlite = /^\s*import\s+["']sqlite["']/m.test(source);
  if (needsSqlite) info(`import "sqlite" detectado → feature rusqlite activada en Cargo.toml`);
  if (needsServer) info(
    /spk\.server\s*\(/.test(fullSourceForDetection)
      ? 'spk.server detectado → tiny_http activado en Cargo.toml'
      : 'spkui_bridge_start detectado → tiny_http activado en Cargo.toml'
  );
  const { rustDir, srcDir, binName } = setupRustProject(spkFile, cwd, needsHttp, needsDates, needsAsync, needsSqlite, source, needsServer);

  // Rust tipado (rs_typed): no usa ninguna dependencia → Cargo.toml mínimo, sin winres/build.rs/chrono/tiny_http.
  // Solo se reescribe si el Cargo.toml lo generó Spork (lleva la tabla de features); uno personalizado no se toca.
  if (result.code.startsWith('// Generado por Spork (#@rs-spk)')) {
    const cp = join(rustDir, 'Cargo.toml');
    const cur = existsSync(cp) ? readFileSync(cp, 'utf8') : '';
    if (!cur || /dep:ureq/.test(cur) || /\[dependencies\]\s*\n\s*\[profile\.release\]\s*\nopt-level = 3\s*\nlto\s*= true\s*\n\s*\[\[bin\]\]/.test(cur)) {
      const nm = /^name\s*=\s*"([^"]+)"/m.exec(cur)?.[1] ?? binName;
      const hasIcon = !!_findIconRs(spkFile, cwd, source) && existsSync(join(rustDir, 'build.rs'));   // icono del .exe (winres) también en Rust tipado
      const mini = `[package]
name    = "${nm}"
version = "0.1.0"
edition = "2021"

${(() => { const f: string[] = []; if (/mod prelude;/.test(result.code) && !/spork_spkui_bridge/.test(result.code) && !reqCrates.includes('tiny_http')) f.push('no_spkui_bridge'); const feats = f.length ? `[features]\n${f.map(x => `${x} = []`).join('\n')}\ndefault = [${f.map(x => `"${x}"`).join(', ')}]\n\n` : ''; return feats; })()}[dependencies]

[profile.release]
opt-level     = 3
lto           = true
codegen-units = 1
${/fn __try</.test(result.code) ? '' : 'panic         = "abort"\n'}
[[bin]]
name = "${nm}"
path = "src/main.rs"
${hasIcon ? '\n[build-dependencies]\nwinres = "0.1"\n' : ''}`;
      if (cur !== mini) writeFileSync(cp, mini, 'utf8');
      const br = join(rustDir, 'build.rs');
      try { if (!hasIcon && existsSync(br) && readFileSync(br, 'utf8').startsWith('// build.rs — generado por Spork')) unlinkSync(br); } catch { /* sin permiso: queda el build.rs */ }
    }
  }

  // Recoger @crate de todos los nodos RawRust del AST e inyectar en Cargo.toml
  const rustCrates: Array<{name:string,version:string}> = [];
  const collectCrates = (nodes: any[]): void => {
    for (const n of nodes ?? []) {
      if (n?.type === 'RawRust' && Array.isArray(n.crates)) rustCrates.push(...n.crates);
      if (n?.body)     collectCrates(Array.isArray(n.body)     ? n.body     : [n.body]);
      if (n?.pages)    collectCrates(n.pages);
      if (n?.children) collectCrates(n.children);
    }
  };
  collectCrates((ast as any).body ?? []);
  // Añadir los crates que el emitter marcó en requiredCrates. Vienen como nombres
  // sueltos; se les asigna una versión por defecto conocida. tokio se omite aquí
  // porque ya está en la plantilla (su feature se activa vía needsAsync arriba).
  const DEFAULT_CRATE_VERSIONS: Record<string, string> = {
    rayon: '1',
    ethnum: '1',
    ureq: '2',
    'async-recursion': '1',
  };
  for (const name of reqCrates) {
    if (name === 'tokio') continue;                       // gestionado por feature
    if (rustCrates.some(c => c.name === name)) continue;  // ya recogido de un rust{}
    rustCrates.push({ name, version: DEFAULT_CRATE_VERSIONS[name] ?? '*' });
  }
  // camino tipado: el prelude/runtime compilan el HTTP real solo con la feature `http`; el Cargo.toml mínimo no la declara
  if (reqCrates.includes('ureq')) {
    const cp0 = join(rustDir, 'Cargo.toml');
    let cc0 = readFileSync(cp0, 'utf8');
    if (!/^\[features\]/m.test(cc0) && /^\[dependencies\]/m.test(cc0)) {
      cc0 = cc0.replace(/^\[dependencies\]/m, '[features]\nhttp = []\ndefault = ["http"]\n\n[dependencies]');
      writeFileSync(cp0, cc0, 'utf8');
    } else if (/^\[features\]/m.test(cc0) && !/^http\s*=/m.test(cc0)) {   // ya hay [features] (p. ej. no_spkui_bridge): se añade http
      cc0 = cc0.replace(/^\[features\]\n/m, '[features]\nhttp = []\n').replace(/^default = \[/m, 'default = ["http", ');
      writeFileSync(cp0, cc0, 'utf8');
    }
  }
  if (rustCrates.length) {
    const cargoPath = join(rustDir, 'Cargo.toml');
    let cargoContent = readFileSync(cargoPath, 'utf8');
    let added = false;
    for (const c of rustCrates) {
      const depLine = c.version.trim().startsWith('{') ? `${c.name} = ${c.version}` : `${c.name} = "${c.version}"`;
      // Comprobar si el crate YA está declarado como DEPENDENCIA (línea `nombre =`),
      // no como subcadena suelta — si no, un proyecto llamado p.ej. "test_rayon"
      // haría includes("rayon")=true por el nombre del paquete y se saltaría la
      // inyección. El regex exige el nombre al principio de línea seguido de '='.
      const nameEsc = c.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const alreadyDep = new RegExp(`^\\s*${nameEsc}\\s*=`, 'm').test(cargoContent);
      if (!alreadyDep) {
        cargoContent = cargoContent.replace('[dependencies]', `[dependencies]
${depLine}`);
        added = true;
        info(`@crate añadido a Cargo.toml: ${depLine}`);
      }
    }
    if (added) writeFileSync(cargoPath, cargoContent, 'utf8');
  }

  const mainPath = join(srcDir, 'main.rs');
  // # @noconsole → sin ventana de consola en Windows (programas que abren su propia ventana, como Studio)
  // También se activa solo con import "spkui"/"spkui.spk"/"gui" (abren su ventana); `# @console` lo desactiva (para ver println!/pánicos en consola)
  const noConsole = !/^#\s*@console\b/m.test(source) && (/^#\s*@noconsole\b/m.test(source) || /^\s*import\s+["'](?:spkui(?:\.spk)?|gui|web)["']/m.test(source));
  let mainCode = result.code;
  if (noConsole && !mainCode.includes('windows_subsystem')) {
    const nl = mainCode.indexOf('\n');
    mainCode = mainCode.startsWith('//') && nl >= 0 ? mainCode.slice(0, nl + 1) + '#![windows_subsystem = "windows"]\n' + mainCode.slice(nl + 1) : '#![windows_subsystem = "windows"]\n' + mainCode;
  }
  // Rust tipado (rs_typed): se pasa por rustfmt si está disponible, para un código ordenado
  let finalCode = mainCode;
  if (mainCode.startsWith('// Generado por Spork (#@rs-spk)')) {
    try {
      const f = Bun.spawnSync(['rustfmt', '--edition', '2021', '--emit', 'stdout'], { stdin: Buffer.from(mainCode, 'utf8'), stdout: 'pipe', stderr: 'pipe' });
      if (f.exitCode === 0) { const t = f.stdout.toString(); if (t.trim()) finalCode = t; }
    } catch { /* sin rustfmt: se deja tal cual */ }
  }
  { const st = stripMarks(finalCode); finalCode = st.code; saveMap('rs', absSpk, st.map); }
  writeIfChanged(mainPath, finalCode);

  // Solo se copia de runtime.rs / prelude.rs lo que este programa usa (SPORK_NO_SHAKE=1 las deja enteras).
  if (!process.env.SPORK_NO_SHAKE) {
    const libs = findRustLibs(dirname(absSpk));
    if (libs.runtime && libs.prelude) {
      const sh = shakeRust({ 'main.rs': stripMarks(mainCode).code }, { 'runtime.rs': readFileSync(libs.runtime, 'utf8'), 'prelude.rs': readFileSync(libs.prelude, 'utf8') });
      writeIfChanged(join(srcDir, 'runtime.rs'), sh['runtime.rs']);
      writeIfChanged(join(srcDir, 'prelude.rs'), sh['prelude.rs']);
    }
  }

   ok(`Transpilado en ${Date.now() - t0}ms → \x1b[36m${relative(cwd, mainPath)}\x1b[0m`);
  return { rustDir, mainRs: mainPath, binName, errors: result.errors, warnings: result.warnings };
}

// ── buildRust — genera main.rs ────────────────────────────────────────────────

// ── App visual (import "web" / app / page) → emitter_gui_rs ───────────────────

/** Una app visual no se emite como Rust de consola: va por emitter_gui_rs (HTML + ventana wry). */
async function viaGui(spkFile: string, cwd: string, flags: string[]): Promise<boolean> {
  const abs = resolve(cwd, spkFile);
  if (!existsSync(abs)) return false;
  const { isVisual } = await import('./core/emitter_web');
  const __src = readFileSync(abs, 'utf8');
  if (/^[ \t]*import[ \t]+["'](?:spkui|vspk)(\.spk)?["']/m.test(__src)) return false;   // import "spkui": Rust de consola + spkui como ventana
  if (!/\.(htx|htv)$/i.test(abs) && !isVisual(__src, dirname(abs))) return false;   // .htx/.htv: siempre web; .spk: lo decide el import
  await (await import('./emitter_gui_rs')).runGuiRust(spkFile, cwd, flags);
  return true;
}

export async function buildRust(spkFile: string, cwd: string): Promise<void> {
  if (await viaGui(spkFile, cwd, ['--build'])) return;
  const result = await compileToRust(spkFile, cwd);
  if (!result) return;
  ok(`Listo para compilar: \x1b[90mcd ${relative(cwd, result.rustDir)} && cargo build --release\x1b[0m`);
}

// ── runRust — cargo run (debug) ───────────────────────────────────────────────


/** cargo build que, si falla, traduce los errores de rustc a líneas del .spk (mapa guardado al emitir). */
async function cargoBuildMapped(cargo: string, rustDir: string, absSpk: string, spkSource: string, stdin: 'ignore' | 'inherit' = 'ignore'): Promise<number> {
  const b = Bun.spawn([cargo, 'build', '--release'], { stdin, stdout: 'inherit', stderr: 'pipe', cwd: rustDir });
  let text = '';
  const dec = new TextDecoder();
  const pump = (async () => { for await (const chunk of b.stderr as any) { text += dec.decode(chunk, { stream: true }); process.stderr.write(chunk); } })();
  const code = await b.exited; await pump;
  if (code !== 0) { try { const t = translateCompilerErrors('rs', text, getMap('rs', absSpk), absSpk, spkSource); if (t) process.stderr.write(t); } catch { /* el informe es solo ayuda */ } }
  return code;
}

export async function runRust(spkFile: string, cwd: string): Promise<void> {
  if (await viaGui(spkFile, cwd, [])) return;
  const _absSpk = resolve(cwd, spkFile);
  const _src    = existsSync(_absSpk) ? readFileSync(_absSpk, 'utf8') : '';
  // wasmc{} → compilar directamente a .wasm puro (sin wasm-bindgen ni Rust nativo)
  if (hasWasmcBlock(_src)) {
    info(`'${basename(spkFile)}' usa wasmc{} → .wasm puro (#@rs + spork run)`);
    await compileWasmc(spkFile, cwd);
    return;
  }

  // Auto-compilar WASM si el .spk tiene wasm{} — el exe lo sirve via custom protocol
  if (hasWasmBlock(_src)) {
    const pkgDir  = join(dirname(_absSpk), 'wasm_out', 'pkg');
    const wasmFile = existsSync(pkgDir)
      ? readdirSync(pkgDir).find((f: string) => f.endsWith('_bg.wasm')) : undefined;
    const needsCompile = !wasmFile || (() => {
      try { return statSync(_absSpk).mtimeMs > statSync(join(pkgDir, wasmFile)).mtimeMs; }
      catch { return true; }
    })();
    if (needsCompile) {
      info(`wasm{} detectado — compilando WASM...`);
      await compileWasm(spkFile, cwd);
      if (!existsSync(pkgDir)) { err('No se pudo compilar wasm{} — instalar wasm-pack'); return; }
    }
  }

  const result = await compileToRust(spkFile, cwd);
  if (!result) return;

  const cargo = findCargo();
  if (!cargo) { err('cargo no encontrado. Instala Rust desde https://rustup.rs'); return; }

  // Copiar wasm_out/pkg/ al target/release/ para que el exe lo encuentre
  const spkDirR  = dirname(_absSpk);
  const pkgSrcR  = join(spkDirR, 'wasm_out', 'pkg');
  if (existsSync(pkgSrcR)) {
    const pkgDestR = join(result.rustDir, 'target', 'release', 'wasm_out', 'pkg');
    mkdirSync(pkgDestR, { recursive: true });
    for (const f of readdirSync(pkgSrcR)) {
      copyFileSync(join(pkgSrcR, f), join(pkgDestR, f));
    }
  }

  // ── Caché por hash: si el .spk no cambió y el exe existe, ejecutar directo ──
  const exeName  = process.platform === 'win32' ? `${result.binName}.exe` : result.binName;
  const exePath  = join(result.rustDir, 'target', 'release', exeName);
  const hashPath = join(result.rustDir, '.spork_hash');
  // El hash cubre el .spk principal y los .spk de su carpeta (imports): si cambia un import hay que recompilar.
  let _hashSrc = _src;
  try {
    for (const f of readdirSync(spkDirR).filter((n: string) => n.endsWith('.spk') && n !== basename(_absSpk)).sort())
      _hashSrc += '\n//' + f + '\n' + readFileSync(join(spkDirR, f), 'utf8');
  } catch {}
  const currentHash = Bun.hash(_hashSrc).toString();
  const savedHash   = existsSync(hashPath) ? readFileSync(hashPath, 'utf8').trim() : '';

  if (existsSync(exePath) && currentHash === savedHash) {
    info('Sin cambios — ejecutando directo (sin recompilar)');
    if (wantsTerm(_absSpk, _src)) {
      if (await runInTerm(exePath, basename(_absSpk), { ...process.env, SPORK_SCRIPT_DIR: dirname(_absSpk) })) return;
    }
    const proc2 = Bun.spawn([exePath], { stdin: 'inherit', stdout: 'inherit', stderr: 'inherit', env: { ...process.env, SPORK_SCRIPT_DIR: dirname(_absSpk) } });
    await proc2.exited;
    return;
  }

  if (wantsTerm(_absSpk, _src)) {   // .htx con #@rs: compila nativo y lo ejecuta dentro de la consola HTML
    info('Compilando (release)...');
    if (await cargoBuildMapped(cargo, result.rustDir, _absSpk, _src) !== 0) { err('cargo build terminó con error'); return; }
    writeFileSync(hashPath, currentHash, 'utf8');
    if (await runInTerm(exePath, basename(_absSpk), { ...process.env, SPORK_SCRIPT_DIR: dirname(_absSpk) })) return;
  }
  // Si rustc rechaza el Rust tipado es un fallo del emisor: se muestra un error claro (sin reintento automático por la ruta clásica,
  // que ocultaba el problema). Para forzar la ruta clásica (inferencia local + Any) basta poner `# TYPED: false` en el .spk.
  {
    const wasTyped = (() => { try { return readFileSync(result.mainRs, 'utf8').startsWith('// Generado por Spork (#@rs-spk)'); } catch { return false; } })();
    if (await cargoBuildMapped(cargo, result.rustDir, _absSpk, _src) !== 0) {
      if (wasTyped && !/^\s*#\s*(TYPED|STRICT)\s*:/im.test(_src)) {
        err('rustc rechazó el Rust tipado generado (fallo del emisor, no de tu programa). Añade `# TYPED: false` al principio del .spk para usar la ruta clásica y avisa del caso.');
      } else {
        err('cargo build terminó con error');
      }
      return;
    }
  }
  info(`Ejecutando con cargo run --release...`);
  const proc = Bun.spawn([cargo, 'run', '--release'], {
    stdin:  'inherit',
    stdout: 'inherit',
    stderr: 'inherit',
    cwd:    result.rustDir,
    env:    { ...process.env, SPORK_SCRIPT_DIR: dirname(_absSpk) },   // carpeta del .spk (el exe corre desde target/release): spkui.spk busca ahí el icono
  });
  const code = await proc.exited;
  if (code !== 0) { err(`cargo run terminó con código ${code}`); return; }

  // Guardar hash tras compilación exitosa
  writeFileSync(hashPath, currentHash, 'utf8');
}

// ── WASM target ───────────────────────────────────────────────────────────────
//
// Detecta si el source tiene un bloque wasm{} y lo compila via wasm-pack.
//
// Estructura generada:
//   <dir_del_spk>/
//     mi_programa.spk
//     wasm_out/            ← creado automáticamente
//       Cargo.toml         ← crate-type = ["cdylib"]
//       src/
//         lib.rs           ← generado por emitRustWasm()
//         runtime.rs       ← copiado de libs/rust/
//         prelude.rs       ← copiado de libs/rust/
//       pkg/               ← generado por wasm-pack build
//         *.wasm
//         *.d.ts
//         *.js
//
// Requisito: wasm-pack instalado (cargo install wasm-pack)

export function hasRustBlock(source: string): boolean {
  for (const line of source.split('\n')) {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('#')) continue;
    if (/\brust\s*\{/.test(trimmed)) return true;
  }
  return false;
}

/** Detecta si el .spk tiene # @rust o # @rs en el header → compilar a Rust nativo */
export function hasRustHeader(source: string): boolean {
  return /^#\s*@(?:rust|rs)\b/m.test(source);
}

export function hasWasmcBlock(source: string): boolean {
  for (const line of source.split('\n')) {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('#')) continue;
    if (/\bwasmc\s*\{/.test(trimmed)) return true;
  }
  return false;
}

// Detecta si la línea es un bloque wasm de terceros: wasm {use: "..."}
function isThirdPartyWasmLine(line: string): boolean {
  return /\bwasm\s*\{[^}]*\buse\s*[:=]/.test(line);
}

export function hasWasmBlock(source: string): boolean {
  // Solo detecta bloques wasm{} PROPIOS (Rust inline → wasm-pack).
  // Los bloques wasm{use:..., js:...} de terceros NO deben lanzar wasm-pack.
  for (const line of source.split('\n')) {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('#')) continue;
    if (/\bwasm\s*\{/.test(trimmed) && !isThirdPartyWasmLine(trimmed)) return true;
  }
  return false;
}

// Detecta si hay algún bloque wasm{use:..., js:...} de terceros.
export function hasThirdPartyWasmBlock(source: string): boolean {
  for (const line of source.split('\n')) {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('#')) continue;
    if (isThirdPartyWasmLine(trimmed)) return true;
  }
  return false;
}

function findWasmBlock(ast: any): any | null {
  for (const n of (ast.body ?? []) as any[]) {
    if (n?.type === 'WasmBlock') return n;
  }
  return null;
}

function setupWasmProject(spkFile: string, cwd: string, cargoToml: string): {
  wasmDir: string;
  srcDir:  string;
  libPath: string;
  moduleName: string;
} {
  const absSpk    = resolve(cwd, spkFile);
  const spkDir    = dirname(absSpk);
  const base      = basename(absSpk, extname(absSpk));
  const wasmDir   = join(spkDir, 'wasm_out');
  const srcDir    = join(wasmDir, 'src');

  mkdirSync(srcDir, { recursive: true });

  // Cargo.toml — siempre sobreescribir (lo genera el emitter, no el usuario)
  const cargoPath = join(wasmDir, 'Cargo.toml');
  writeFileSync(cargoPath, cargoToml, 'utf8');

  // Copiar runtime.rs y prelude.rs
  const { runtime, prelude } = findRustLibs(spkDir);
  if (runtime) {
    const rtDest = join(srcDir, 'runtime.rs');
    if (!existsSync(rtDest) || readFileSync(rtDest,'utf8') !== readFileSync(runtime,'utf8'))
      copyFileSync(runtime, rtDest);
  } else {
    warn('runtime.rs no encontrado en libs/rust/ — el .wasm puede no compilar');
  }
  if (prelude) {
    const prDest = join(srcDir, 'prelude.rs');
    if (!existsSync(prDest) || readFileSync(prDest,'utf8') !== readFileSync(prelude,'utf8'))
      copyFileSync(prelude, prDest);
  } else {
    warn('prelude.rs no encontrado en libs/rust/ — el .wasm puede no compilar');
  }

  return { wasmDir, srcDir, libPath: join(srcDir, 'lib.rs'), moduleName: base };
}

export async function compileToWasm(spkFile: string, cwd: string): Promise<{
  wasmDir:     string;
  pkgDir:      string;
  moduleName:  string;
  exportedFns: string[];
  errors:      string[];
  warnings:    string[];
} | null> {
  const absSpk = resolve(cwd, spkFile);
  if (!existsSync(absSpk)) { err(`No encontrado: ${absSpk}`); return null; }

  const source = readFileSync(absSpk, 'utf8');
  if (!hasWasmBlock(source)) {
    err(`'${basename(spkFile)}' no tiene un bloque wasm{} — nada que compilar a WASM`);
    return null;
  }

  info(`Compilando \x1b[1m${basename(spkFile)}\x1b[0m → WASM...`);
  const t0  = Date.now();
  const ast = parseSpk(source, absSpk);

  const wasmNode = findWasmBlock(ast);
  if (!wasmNode) {
    err('Parser no encontró WasmBlock — posible error del lexer');
    return null;
  }

  const base   = basename(absSpk, extname(absSpk));

  // Anotar el nombre del módulo y el directorio del .spk en el nodo.
  // emitWeb/emitJs los usa directamente sin inferir desde el filesystem.
  wasmNode.__moduleName = base;
  wasmNode.__spkDir     = dirname(absSpk); // directorio absoluto del .spk

  // Extraer @crate del source directamente — robusto aunque el parser falle
  const wasmCrates: Array<{name:string,version:string}> = [];
  {
    const beforeWasm = source.slice(0, source.search(/\bwasm\s*\{/));
    let m: RegExpExecArray | null;
    // Forma bloque: @crate "name" { ... } — primero para que no lo capture simpleRe
    const blockRe = /@crate\s+"([^"]+)"\s*\{([^}]*)\}/gs;
    while ((m = blockRe.exec(beforeWasm)) !== null) {
      const crateName = m[1];
      const inner = m[2].trim();
      // Normalizar array features sin comas: ["A"\n"B"] → ["A", "B"]
      const normalized = inner
        .replace(/\[([^\]]+)\]/gs, (_: string, arr: string) => {
          const items = arr.match(/"[^"]+"/g) ?? [];
          return '[' + items.join(', ') + ']';
        })
        .split('\n').map((l: string) => l.trim()).filter(Boolean).join(', ');
      wasmCrates.push({ name: crateName, version: '{ ' + normalized + ' }' });
    }
    // Forma simple: @crate "name" "version" — skip duplicados y deps fijas
    const FIXED_DEPS = new Set(['wasm-bindgen', 'js-sys']);
    const simpleRe = /@crate\s+"([^"]+)"\s+"([^"]+)"/g;
    while ((m = simpleRe.exec(beforeWasm)) !== null) {
      const n = m[1], v = m[2];
      if (!FIXED_DEPS.has(n) && !wasmCrates.find(c => c.name === n))
        wasmCrates.push({ name: n, version: v });
    }
    if (wasmCrates.length) info(`@crate: ${wasmCrates.map((c: any) => `${c.name}`).join(', ')}`);
  }
  const result = emitRustWasm(wasmNode.body ?? [], base, { cwd: dirname(absSpk), crates: wasmCrates });

  result.errors.forEach(e   => err(e));
  result.warnings.forEach(w => warn(w));
  if (result.errors.length) return null;

  const { wasmDir, srcDir, libPath, moduleName } = setupWasmProject(spkFile, cwd, result.cargoToml);
  writeIfChanged(libPath, result.code);
  ok(`lib.rs generado en ${Date.now() - t0}ms → \x1b[36m${relative(cwd, libPath)}\x1b[0m`);

  if (result.exportedFns.length) {
    info(`Funciones exportadas: ${result.exportedFns.map(f => '\x1b[1m' + f + '\x1b[0m').join(', ')}`);
  }

  return {
    wasmDir,
    pkgDir:      join(wasmDir, 'pkg'),
    moduleName,
    exportedFns: result.exportedFns,
    errors:      result.errors,
    warnings:    result.warnings,
  };
}

export async function buildWasm(spkFile: string, cwd: string): Promise<void> {
  const result = await compileToWasm(spkFile, cwd);
  if (!result) return;
  ok(`wasm_out/src/lib.rs listo.`);
  info(`Para compilar: \x1b[90mcd wasm_out && wasm-pack build --target web\x1b[0m`);
  info(`Luego importa en tu .ts: \x1b[90mimport init, { ${result.exportedFns.join(', ')} } from './wasm_out/pkg/${result.moduleName}'\x1b[0m`);
}

export async function compileWasm(spkFile: string, cwd: string): Promise<void> {
  const result = await compileToWasm(spkFile, cwd);
  if (!result) return;

  // Verificar que wasm-pack existe antes de intentar lanzarlo
  const wasmPack = process.platform === 'win32' ? 'wasm-pack.exe' : 'wasm-pack';

  let wasmPackFound = false;
  try {
    const check = Bun.spawnSync([wasmPack, '--version'], { stdout: 'pipe', stderr: 'pipe' });
    wasmPackFound = check.exitCode === 0;
  } catch { wasmPackFound = false; }

  if (!wasmPackFound) {
    err(`wasm-pack no encontrado en PATH`);
    err(`Instalar con: \x1b[36mcargo install wasm-pack\x1b[0m`);
    err(`O desde el instalador oficial: \x1b[36mhttps://rustwasm.github.io/wasm-pack/installer/\x1b[0m`);
    info(`El lib.rs ya está generado en: \x1b[90m${join(result.wasmDir, 'src', 'lib.rs')}\x1b[0m`);
    info(`Cuando tengas wasm-pack, corre: \x1b[90mcd ${result.wasmDir} && wasm-pack build --target web\x1b[0m`);
    return;
  }

  info(`Ejecutando wasm-pack build --target web...`);
  const t0 = Date.now();
  try {
    // Usar spawn con pipe — 'inherit' puede bloquear en Windows con hot-reload activo.
    // Mostramos el output manualmente para que el usuario vea el progreso.
    const proc2 = Bun.spawn([wasmPack, 'build', '--target', 'web', '--release'], {
      stdin:  'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
      cwd:    result.wasmDir,
    });

    // Drenar stdout y stderr en paralelo para evitar deadlocks
    const drainStream = async (stream: ReadableStream, out: NodeJS.WriteStream) => {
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
      drainStream(proc2.stdout as ReadableStream, process.stdout),
      drainStream(proc2.stderr as ReadableStream, process.stderr),
      proc2.exited,
    ]);

    if (proc2.exitCode !== 0) {
      err(`wasm-pack terminó con código ${proc2.exitCode}`);
      err(`¿Rust instalado? → \x1b[36mhttps://rustup.rs\x1b[0m`);
      return;
    }
  } catch (e: any) {
    err(`No se pudo lanzar wasm-pack: ${e?.message ?? e}`);
    err(`Instalar con: \x1b[36mcargo install wasm-pack\x1b[0m`);
    return;
  }
  const pkgDir = result.pkgDir;
  ok(`WASM compilado en ${Date.now() - t0}ms → \x1b[36m${relative(cwd, pkgDir)}/\x1b[0m`);
  info(`Import en TS: \x1b[90mimport init, { ${result.exportedFns.join(', ')} } from './${relative(cwd, pkgDir)}/${result.moduleName}'\x1b[0m`);
  info(`En Bun/Deno: await init() — luego llama las funciones directamente.`);
  info(`En Capacitor: copia el pkg/ a www/wasm/ y cárgalo desde el WebView.`);
}

// ── compileToWasmc — genera src/lib.rs para wasmc{} (Rust puro, sin wasm-bindgen) ──

function findWasmcBlock(ast: any): any | null {
  for (const n of (ast.body ?? []) as any[]) {
    if (n?.type === 'WasmcBlock') return n;
  }
  return null;
}

function makeCargoTomlPure(name: string, extraDeps: Array<{name:string,version:string}> = []): string {
  const depLines = extraDeps.map(d => d.version.trim().startsWith('{') ? `${d.name} = ${d.version}` : `${d.name} = "${d.version}"`);
  return [
    `[package]`,
    `name = "${name}"`,
    `version = "0.1.0"`,
    `edition = "2021"`,
    ``,
    `[lib]`,
    `crate-type = ["cdylib"]`,
    ``,
    `[dependencies]`,
    ...depLines,
    ``,
    `[profile.release]`,
    `opt-level = 3`,   // DSP/bucles: ~2.5x más rápido que "z" (wasm ~6 KB mayor)
    `lto = true`,
    `strip = true`,
  ].join('\n');
}

export async function compileToWasmc(spkFile: string, cwd: string): Promise<{
  wasmDir:      string;
  outWasm:      string;  // ruta final del .wasm junto al .spk
  moduleName:   string;
  exportedFns:  string[];
  glueJs:       string;
  manifestJson: string;
  exportMeta:   import('./emitter_rs').WasmExportMeta[];
  errors:       string[];
  warnings:     string[];
} | null> {
  const absSpk = resolve(cwd, spkFile);
  if (!existsSync(absSpk)) { err(`No encontrado: ${absSpk}`); return null; }

  const source = readFileSync(absSpk, 'utf8');
  if (!hasWasmcBlock(source)) {
    err(`'${basename(spkFile)}' no tiene un bloque wasmc{} — nada que compilar`);
    return null;
  }

  info(`Compilando \x1b[1m${basename(spkFile)}\x1b[0m → WASM puro...`);
  const t0  = Date.now();
  const ast = parseSpk(source, absSpk);

  const wasmcNode = findWasmcBlock(ast);
  if (!wasmcNode) { err('Parser no encontró WasmcBlock'); return null; }

  const base    = basename(absSpk, extname(absSpk));
  const spkDir  = dirname(absSpk);
  const wasmDir = join(spkDir, 'wasmc_out');
  const srcDir  = join(wasmDir, 'src');

  let result: ReturnType<typeof emitRustWasmPure>;
  try { result = emitRustWasmPure(wasmcNode.body ?? [], base, { cwd: spkDir }); }
  catch (e: any) { err(e?.message ?? String(e)); return null; }
  result.warnings.forEach(w => warn(w));

  // Recoger @crate del nodo WasmcBlock
  const crates: Array<{name:string,version:string}> = (wasmcNode as any).crates ?? [];
  if (crates.length) info(`@crate: ${crates.map((c: any) => `${c.name} ${c.version}`).join(', ')}`);

  // Escribir Cargo.toml y src/lib.rs
  mkdirSync(srcDir, { recursive: true });
  writeFileSync(join(wasmDir, 'Cargo.toml'), makeCargoTomlPure(base, crates), 'utf8');

  // runtime.rs / prelude.rs solo si el lib.rs los usa (el camino tipado no los necesita; se retiran los restos de compilaciones anteriores)
  if (/^mod (runtime|prelude);/m.test(result.code)) {
    const { runtime, prelude } = findRustLibs(spkDir);
    if (runtime) { const d = join(srcDir, 'runtime.rs'); if (!existsSync(d) || readFileSync(d,'utf8') !== readFileSync(runtime,'utf8')) copyFileSync(runtime, d); }
    else { warn('runtime.rs no encontrado — la compilación puede fallar'); }
    if (prelude) { const d = join(srcDir, 'prelude.rs'); if (!existsSync(d) || readFileSync(d,'utf8') !== readFileSync(prelude,'utf8')) copyFileSync(prelude, d); }
    else { warn('prelude.rs no encontrado — la compilación puede fallar'); }
  } else {
    for (const f of ['runtime.rs', 'prelude.rs']) { const d = join(srcDir, f); if (existsSync(d)) { try { unlinkSync(d); } catch { /* sin permiso: se ignora */ } } }
  }

  const libPath = join(srcDir, 'lib.rs');
  writeIfChanged(libPath, result.code);
  ok(`lib.rs generado → \x1b[36m${relative(cwd, libPath)}\x1b[0m`);

  if (result.exportedFns.length) {
    info(`Funciones: ${result.exportedFns.map(f => '\x1b[1m' + f + '\x1b[0m').join(', ')}`);
  }

  const outWasm = join(spkDir, base + '.wasm');
  return { wasmDir, outWasm, moduleName: base, exportedFns: result.exportedFns, glueJs: result.glueJs, manifestJson: result.manifestJson, exportMeta: result.exportMeta, errors: [], warnings: result.warnings };
}

// ── compileWasmcToWasi — reusa compileToWasi sobre el body del wasmc{} ─────────
// lib.rs usa ABI C + buffers estáticos — no es linkeable en un binario WASI.
// La solución correcta es compilar el body de wasmc{} con emitRust (target
// nativo) igual que hace wasi{}, en un directorio wasi_out/ limpio.

async function compileWasmcToWasi(
  spkFile:  string,
  cwd:      string,
  wasmcAst: any,   // el nodo WasmcBlock
  allNodes: any[],
): Promise<{ destWasm: string; exportedFns: string[] } | null> {
  const absSpk = resolve(cwd, spkFile);
  const spkDir = dirname(absSpk);
  const base   = basename(absSpk, extname(absSpk));

  // Sintetizar AST: nodos fuera de wasmc{}/wasi{} + body del wasmc{} + body del wasi{}
  // El WasmcBlock completo va en el AST para que emitRust lo escanee y
  // registre sporkValueFns. El body del wasi{} aporta el main().
  const wasiNode = allNodes.find((n: any) => n?.type === 'WasiBlock');
  const syntheticAst = {
    type: 'Program',
    body: [
      ...allNodes.filter((n: any) => n?.type !== 'WasmcBlock' && n?.type !== 'WasiBlock'),
      wasmcAst,                   // WasmcBlock completo → emitRust escanea y registra sporkValueFns
      ...(wasiNode?.body ?? []),  // body del wasi{} como top-level → se convierte en main()
    ],
  };

  const emitted = emitRust(syntheticAst as any, { strict: false, cwd: spkDir });
  emitted.errors.forEach((e: string) => { process.stdout.write('[31m✘[0m ' + e + '\n'); });
  emitted.warnings.forEach((w: string) => { process.stdout.write('[33m⚠[0m ' + w + '\n'); });
  if (emitted.errors.length) return null;

  // Crear wasi_out/ con Cargo.toml [[bin]] limpio
  const wasiDir  = join(spkDir, 'wasi_out');
  const srcDir   = join(wasiDir, 'src');
  mkdirSync(srcDir, { recursive: true });

  const sanitized = base.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
  const crateName = /^[0-9]/.test(sanitized) ? 'spork_' + sanitized : sanitized;
  const extraDeps = (emitted.requiredCrates ?? [])
    .map((c: string) => `${c} = "*"`);
  const cargoToml = [
    `[package]`,
    `name    = "${crateName}"`,
    `version = "0.1.0"`,
    `edition = "2021"`,
    ``,
    `[[bin]]`,
    `name = "${crateName}"`,
    `path = "src/main.rs"`,
    ``,
    `[dependencies]`,
    ...extraDeps,
    ``,
    `[profile.release]`,
    `opt-level = 3`,   // DSP/bucles: ~2.5x más rápido que "z" (wasm ~6 KB mayor)
    `lto       = true`,
    `strip     = true`,
  ].join('\n');
  writeFileSync(join(wasiDir, 'Cargo.toml'), cargoToml, 'utf8');

  // Copiar runtime.rs y prelude.rs si existen y cambiaron
  const { runtime, prelude } = findRustLibs(spkDir);
  if (runtime) { const d = join(srcDir, 'runtime.rs'); if (!existsSync(d) || readFileSync(d,'utf8') !== readFileSync(runtime,'utf8')) copyFileSync(runtime, d); }
  if (prelude) { const d = join(srcDir, 'prelude.rs'); if (!existsSync(d) || readFileSync(d,'utf8') !== readFileSync(prelude,'utf8')) copyFileSync(prelude, d); }

  writeIfChanged(join(srcDir, 'main.rs'), emitted.code);
  process.stdout.write('[32m✔[0m main.rs WASI generado\n');

  // Asegurar target wasm32-wasip1
  const wasiTarget = (() => {
    try {
      const chk = Bun.spawnSync(['rustup', 'target', 'list', '--installed'], { stdout: 'pipe', stderr: 'pipe' });
      const ins  = new TextDecoder().decode(chk.stdout);
      if (ins.includes('wasm32-wasip1')) return 'wasm32-wasip1';
      if (ins.includes('wasm32-wasi'))   return 'wasm32-wasi';
    } catch {}
    process.stdout.write('[33m⚠[0m Instalando wasm32-wasip1...\n');
    Bun.spawnSync(['rustup', 'target', 'add', 'wasm32-wasip1'], { stdout: 'inherit', stderr: 'inherit' });
    return 'wasm32-wasip1';
  })();

  process.stdout.write(`[36mℹ[0m Compilando para ${wasiTarget} (#@wasi)...\n`);
  const t1    = Date.now();
  const cargo = findCargo();
  if (!cargo) { process.stdout.write('[31m✘[0m cargo no encontrado\n'); return null; }

  const proc = Bun.spawn([cargo, 'build', '--target', wasiTarget, '--release'], {
    stdin: 'ignore', stdout: 'pipe', stderr: 'pipe', cwd: wasiDir,
  });
  const drain = async (s: ReadableStream, o: NodeJS.WriteStream) => {
    const r = s.getReader();
    try { while (true) { const { done, value } = await r.read(); if (done) break; o.write(value); } } catch {}
  };
  await Promise.all([drain(proc.stdout as ReadableStream, process.stdout), drain(proc.stderr as ReadableStream, process.stderr), proc.exited]);
  if (proc.exitCode !== 0) { process.stdout.write(`[31m✘[0m cargo terminó con código ${proc.exitCode}\n`); return null; }

  const wasiWasm = join(wasiDir, 'target', wasiTarget, 'release', `${crateName}.wasm`);
  const destWasm = join(spkDir, `${base}.wasm`);
  if (!existsSync(wasiWasm)) { process.stdout.write(`[31m✘[0m No se encontró ${wasiWasm}\n`); return null; }
  copyFileSync(wasiWasm, destWasm);
  const sz = (statSync(destWasm).size / 1024).toFixed(1);
  process.stdout.write(`[32m✔[0m [1m${basename(destWasm)}[0m WASI generado en ${Date.now() - t1}ms (${sz} KB)\n`);

  return { destWasm, exportedFns: [] };
}

export async function compileWasmc(spkFile: string, cwd: string): Promise<void> {
  // Si hay wasi{} junto a wasmc{} → compilar para wasm32-wasip1 (sin JS glue)
  const spkSource = readFileSync(resolve(cwd, spkFile), 'utf8');
  const ast0      = parseSpk(spkSource, resolve(cwd, spkFile));
  const allNodes0 = (ast0 as any)?.body ?? [];
  const wasmcNode0 = allNodes0.find((n: any) => n?.type === 'WasmcBlock');
  const hasWasiBlock = allNodes0.some((n: any) => n?.type === 'WasiBlock');
  if (hasWasiBlock) {
    if (!wasmcNode0) { err('No se encontró WasmcBlock en el AST'); return; }
    const wasiResult = await compileWasmcToWasi(spkFile, cwd, wasmcNode0, allNodes0);
    if (!wasiResult) return;
    info(`Ejecutar: \x1b[90mwasmtime ${basename(resolve(cwd, spkFile), extname(spkFile))}.wasm\x1b[0m`);
    return;
  }

  const result = await compileToWasmc(spkFile, cwd);
  if (!result) return;

  // Verificar cargo
  const cargo = findCargo();
  if (!cargo) {
    err('cargo no encontrado en PATH');
    err(`Instalar Rust: \x1b[36mhttps://rustup.rs\x1b[0m`);
    info(`El lib.rs está en: \x1b[36m${join(result.wasmDir, 'src', 'lib.rs')}\x1b[0m`);
    info(`Compila manualmente: \x1b[90mcd ${result.wasmDir} && cargo build --target wasm32-unknown-unknown --release\x1b[0m`);
    return;
  }

  // Verificar target wasm32-unknown-unknown
  try {
    const check = Bun.spawnSync(['rustup', 'target', 'list', '--installed'], { stdout: 'pipe', stderr: 'pipe' });
    const installed = new TextDecoder().decode(check.stdout);
    if (!installed.includes('wasm32-unknown-unknown')) {
      warn('Target wasm32-unknown-unknown no instalado — instalando...');
      Bun.spawnSync(['rustup', 'target', 'add', 'wasm32-unknown-unknown'], { stdout: 'inherit', stderr: 'inherit' });
    }
  } catch {}

  info(`Ejecutando cargo build --target wasm32-unknown-unknown --release...`);
  const t0 = Date.now();

  const proc = Bun.spawn([cargo, 'build', '--target', 'wasm32-unknown-unknown', '--release'], {
    stdin:  'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    cwd:    result.wasmDir,
  });

  const drainStream = async (stream: ReadableStream, out: NodeJS.WriteStream) => {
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
    drainStream(proc.stdout as ReadableStream, process.stdout),
    drainStream(proc.stderr as ReadableStream, process.stderr),
    proc.exited,
  ]);

  if (proc.exitCode !== 0) {
    err(`cargo terminó con código ${proc.exitCode}`);
    return;
  }

  // Copiar el .wasm junto al .spk Y también al cwd (raíz del proyecto)
  const moduleName  = result.moduleName.toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const builtWasm   = join(result.wasmDir, 'target', 'wasm32-unknown-unknown', 'release', `${moduleName}.wasm`);

  if (!existsSync(builtWasm)) {
    err(`No se encontró el .wasm en ${builtWasm}`);
    return;
  }

  // ── Modo normal: .wasm + .wasm.js + .wasm.json ──────────────────────────────
  {
    copyFileSync(builtWasm, result.outWasm);
    const rootWasm = join(cwd, basename(result.outWasm));
    if (resolve(rootWasm) !== resolve(result.outWasm)) {
      copyFileSync(builtWasm, rootWasm);
      ok(`\x1b[1m${basename(rootWasm)}\x1b[0m copiado a raíz del proyecto`);
    }
    const size = (statSync(result.outWasm).size / 1024).toFixed(1);
    ok(`\x1b[1m${basename(result.outWasm)}\x1b[0m generado en ${Date.now() - t0}ms (${size} KB)`);

    const spkDir2  = dirname(result.outWasm);
    const base2    = basename(result.outWasm, '.wasm');
    const glueFile = join(spkDir2, `${base2}.wasm.js`);
    const jsonFile = join(spkDir2, `${base2}.wasm.json`);
    writeFileSync(glueFile, result.glueJs,       'utf8');
    writeFileSync(jsonFile, result.manifestJson, 'utf8');
    ok(`\x1b[1m${basename(glueFile)}\x1b[0m generado`);
    ok(`\x1b[1m${basename(jsonFile)}\x1b[0m generado`);
    info(`Úsalo en tu .spk: \x1b[36mwasm "${basename(result.outWasm)}" { def ${result.exportedFns[0] ?? 'fn'}(...) }\x1b[0m`);
  }
}

// ── compileRust — cargo build --release → binario nativo ─────────────────────

export async function compileRust(spkFile: string, cwd: string): Promise<void> {
  if (await viaGui(spkFile, cwd, ['--exe'])) return;
  const result = await compileToRust(spkFile, cwd);
  if (!result) return;

  // Auto-compilar WASM si el .spk tiene wasm{}
  const absSpkC = resolve(cwd, spkFile);
  const srcC    = existsSync(absSpkC) ? readFileSync(absSpkC, 'utf8') : '';
  if (hasWasmBlock(srcC)) {
    const pkgDirC = join(dirname(absSpkC), 'wasm_out', 'pkg');
    const wfC = existsSync(pkgDirC)
      ? readdirSync(pkgDirC).find((f: string) => f.endsWith('_bg.wasm')) : undefined;
    const needsC = !wfC || (() => {
      try { return statSync(absSpkC).mtimeMs > statSync(join(pkgDirC, wfC)).mtimeMs; }
      catch { return true; }
    })();
    if (needsC) {
      info(`wasm{} detectado — compilando WASM...`);
      await compileWasm(spkFile, cwd);
      if (!existsSync(pkgDirC)) { err('No se pudo compilar wasm{}'); return; }
    }
  }

  const cargo = findCargo();
  if (!cargo) { err('cargo no encontrado. Instala Rust desde https://rustup.rs'); return; }

  info(`Compilando con cargo build --release...`);
  const t0   = Date.now();
  const code = await cargoBuildMapped(cargo, result.rustDir, absSpkC, srcC, 'inherit');
  if (code !== 0) {
    err(`cargo build terminó con código ${code}`);
    return;
  }

  // Localizar el binario generado
  const isWin    = process.platform === 'win32';
  const binName  = result.binName.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
  const binFile  = join(result.rustDir, 'target', 'release', binName + (isWin ? '.exe' : ''));
  const destFile = join(dirname(resolve(cwd, spkFile)), binName + (isWin ? '.exe' : ''));

  if (existsSync(binFile)) {
    copyFileSync(binFile, destFile);
    ok(`Ejecutable nativo: \x1b[36m${relative(cwd, destFile)}\x1b[0m (${Date.now() - t0}ms)`);
    const stat = statSync(destFile);
    info(`Tamaño: ${(stat.size / 1024 / 1024).toFixed(2)} MB`);

    // Si el .spk tiene wasm{}, copiar wasm_out/pkg/ junto al .exe
    // El custom protocol de wry sirve los archivos desde exe_dir/
    const spkDir  = dirname(resolve(cwd, spkFile));
    const pkgSrc  = join(spkDir, 'wasm_out', 'pkg');
    const pkgDest = join(dirname(destFile), 'wasm_out', 'pkg');
    if (existsSync(pkgSrc)) {
      mkdirSync(pkgDest, { recursive: true });
      for (const f of readdirSync(pkgSrc)) {
        copyFileSync(join(pkgSrc, f), join(pkgDest, f));
      }
      ok(`WASM copiado junto al .exe → \x1b[36m${relative(cwd, pkgDest)}/\x1b[0m`);
    }

    // Si es un GUI sketch Three.js, copiar three.module.js + three_addons/ junto al .exe.
    // compileGuiToRust los genera en spkDir; compileRust copia el .exe a destFile
    // pero no copiaba los assets → spork://index/three.module.js → 404 → pantalla negra.
    const destDir      = dirname(destFile);
    const threeJs      = join(spkDir, 'three.module.js');
    const threeAddons  = join(spkDir, 'three_addons');
    if (existsSync(threeJs)) {
      copyFileSync(threeJs, join(destDir, 'three.module.js'));
      ok(`three.module.js copiado junto al .exe`);
    }
    if (existsSync(threeAddons)) {
      function copyDirThree(from: string, to: string) {
        mkdirSync(to, { recursive: true });
        for (const entry of readdirSync(from, { withFileTypes: true })) {
          const s = join(from, entry.name);
          const d = join(to, entry.name);
          if (entry.isDirectory()) copyDirThree(s, d);
          else copyFileSync(s, d);
        }
      }
      copyDirThree(threeAddons, join(destDir, 'three_addons'));
      ok(`three_addons/ copiado junto al .exe`);
    }
  } else {
    warn(`Binario no encontrado en ${binFile} — revisa errores de cargo`);
  }
}
