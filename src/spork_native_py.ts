// spork_native_py.ts — #@py: Python NATIVO escrito a mano, con dependencias vía uv.
//
//   #@py     el fichero es un programa Python → py_out/<nombre>.py → `uv run --no-project --with <paquetes> …`
//
// Dependencias: líneas `#uv paquete [paquete …]` en cualquier parte del fichero (son comentarios de Python, así que el fichero
// sigue siendo Python válido y los números de línea de los errores coinciden con los del original). Admiten especificadores de pip:
//     #uv requests "pandas>=2.1" numpy==1.26.4
//     #uv python 3.12            ← versión de Python que pide uv (opcional)
// La cabecera `#@py` y los comentarios iniciales se dejan tal cual.
// Sin `#uv` y sin uv instalado se usa el python del sistema. Con `#uv` hace falta uv: https://docs.astral.sh/uv/ (pip install uv).
// Argumentos del programa: `spork run app.spk -- a b c`. Variables: SPORK_SCRIPT_DIR = carpeta del .spk.

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname, basename, extname } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const isSpkui = !!process.env.SPKUI_DIR;
const info = (m: string) => { if (!isSpkui) process.stdout.write('\x1b[36mℹ\x1b[0m ' + m + '\n'); };
const err  = (m: string) => process.stdout.write('\x1b[31m✘\x1b[0m ' + m + '\n');

export interface PySource { code: string; deps: string[]; python: string | null }

/** Extrae las líneas `#uv …` (paquetes y versión de Python). El código se devuelve intacto. */
export function parsePython(src: string): PySource {
  const deps: string[] = [];
  let python: string | null = null;
  const code = src.replace(/\r\n/g, '\n');
  for (const line of code.split('\n')) {
    const m = line.match(/^\s*#\s*uv\b[ \t:]*(.*)$/);
    if (!m) continue;
    const toks = (m[1].match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map(t => t.replace(/^["']|["']$/g, ''));
    if (toks[0] === 'python' && toks[1]) { python = toks[1]; continue; }
    for (const t of toks) if (t && !deps.includes(t)) deps.push(t);
  }
  return { code, deps, python };
}

const which = (cmds: string[]): string | null => {
  for (const c of cmds) {
    try { if (spawnSync(c, ['--version'], { stdio: 'ignore' }).status === 0) return c; } catch {}
  }
  return null;
};

/** Argumentos de `uv run` para un script con sus dependencias (separado para poder probarlo sin ejecutar nada). */
export function uvArgs(script: string, deps: string[], python: string | null, progArgs: string[] = []): string[] {
  const a = ['run', '--no-project'];
  if (python) a.push('--python', python);
  for (const d of deps) a.push('--with', d);
  a.push(script, ...progArgs);
  return a;
}

/** #@py nativo: escribe py_out/<nombre>.py y lo ejecuta (con uv si hay `#uv`). */
export async function runPythonNative(spkFile: string, cwd: string): Promise<number> {
  const abs = resolve(cwd, spkFile);
  const parsed = parsePython(readFileSync(abs, 'utf8'));
  const base = basename(abs, extname(abs));
  const outDir = join(dirname(abs), 'py_out');
  mkdirSync(outDir, { recursive: true });
  const script = join(outDir, base + '.py');
  if (!existsSync(script) || readFileSync(script, 'utf8') !== parsed.code) writeFileSync(script, parsed.code, 'utf8');

  const ddi = process.argv.indexOf('--');
  const progArgs = ddi >= 0 ? process.argv.slice(ddi + 1) : [];
  const env = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', SPORK_SCRIPT_DIR: dirname(abs) };

  const uv = which(['uv']);
  let cmd: string, args: string[];
  if (uv && (parsed.deps.length || parsed.python)) {
    info(`uv: ${parsed.deps.length ? parsed.deps.join(', ') : 'sin paquetes'}${parsed.python ? ` · python ${parsed.python}` : ''}`);
    cmd = uv; args = uvArgs(script, parsed.deps, parsed.python, progArgs);
  } else if (parsed.deps.length || parsed.python) {
    err('#uv necesita uv instalado (pip install uv · o · winget install astral-sh.uv · https://docs.astral.sh/uv/)');
    return 1;
  } else {
    const py = which(process.platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python']);
    if (!py) { err('Python no encontrado en PATH (instala Python o uv: https://docs.astral.sh/uv/)'); return 1; }
    info(`Python nativo: ${py} ${basename(script)}`);
    cmd = py; args = [script, ...progArgs];
  }
  const code: number = await new Promise(res => {
    const p = spawn(cmd, args, { cwd: dirname(abs), env, stdio: 'inherit' });
    p.on('error', e => { err(`no se pudo lanzar ${cmd}: ${e.message}`); res(1); });
    p.on('close', c => res(c ?? 1));
  });
  if (code !== 0) info(`Python terminó con código ${code}`);
  return code;
}
