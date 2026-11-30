// errmap.ts — de un error de rustc/kotlinc a la línea del .spk que lo causó.
// Los emisores de Rust y Kotlin, con LM.on activado, escriben una línea `//@L<n>` antes de cada sentencia; al guardar el código
// esas marcas se quitan (el archivo generado queda idéntico a antes) y se guarda en memoria el mapa «línea generada → línea .spk».
// Cuando el compilador falla, se traducen sus mensajes. No se copia nada dentro del .spk.

export const LM = { on: false };

const NOMARKS = !!process.env.SPORK_NO_MARKS;   // pruebas: sin marcas, la salida tiene que ser idéntica

/** Añade la marca de línea del .spk al final de la primera línea de una sentencia emitida (solo si LM.on).
 *  No se marca si esa primera línea deja una cadena o comentario de bloque abierto (la marca caería dentro). */
export function markLine(n: any, s: string): string {
  if (!LM.on || NOMARKS || !s || !n || typeof n.line !== 'number' || n.line < 0) return s;   // line 0 = código de una librería importada: marca explícita «sin origen»
  const nl = s.indexOf('\n'), first = nl < 0 ? s : s.slice(0, nl);
  if (/\/\/@L\d+$/.test(first)) return s;
  const bare = first.replace(/\\./g, '');
  if ((bare.match(/"/g)?.length ?? 0) % 2 === 1 || /"""|r#*"|\/\*(?!.*\*\/)/.test(first)) return s;
  const mark = ' //@L' + n.line;
  return nl < 0 ? s + mark : first + mark + s.slice(nl);
}

/** Quita las marcas y devuelve el código limpio + mapa (índice = línea generada 1-based → línea del .spk, 0 = sin origen). */
export function stripMarks(code: string): { code: string; map: number[] } {
  const out: string[] = [], map: number[] = [0];
  let cur = 0;
  for (const l of code.split('\n')) {
    const m = /^(.*) \/\/@L(\d+)$/.exec(l);
    if (m) { cur = +m[2]; out.push(m[1]); } else out.push(l);
    map.push(cur);
  }
  return { code: out.join('\n'), map };
}

const MAPS = new Map<string, number[]>();
export const saveMap = (kind: 'rs' | 'kt', file: string, map: number[]) => { MAPS.set(kind + ':' + file, map); };
export const getMap = (kind: 'rs' | 'kt', file: string) => MAPS.get(kind + ':' + file);

type Hit = { gen: number; msg: string };

function parseDiagnostics(kind: 'rs' | 'kt', stderr: string): Hit[] {
  const out: Hit[] = [];
  const lines = stderr.replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/);
  if (kind === 'rs') {
    let last = '';
    for (const l of lines) {
      const e = /^error(?:\[E\d+\])?: (.*)$/.exec(l); if (e) { last = e[1]; continue; }
      const a = /^\s*--> .*main\.rs:(\d+):\d+/.exec(l); if (a && last && !/aborting due to|could not compile/.test(last)) { out.push({ gen: +a[1], msg: last }); last = ''; }
    }
  } else {
    for (const l of lines) { const m = /\.kt:(\d+):\d+: error: (.*)$/.exec(l); if (m) out.push({ gen: +m[1], msg: m[2] }); }
  }
  return out;
}

/** Texto para mostrar tras el error del compilador: «archivo.spk:línea  código  ← mensaje». '' si no hay nada que traducir. */
export function translateCompilerErrors(kind: 'rs' | 'kt', stderr: string, map: number[] | undefined, spkFile: string, spkSource: string): string {
  const hits = parseDiagnostics(kind, stderr);
  if (!hits.length) return '';
  const src = spkSource.split('\n'), name = spkFile.replace(/^.*[\\/]/, '');
  const seen = new Set<string>(), rows: string[] = [];
  let unmapped = 0;
  for (const h of hits) {
    const line = map?.[h.gen] ?? 0;
    if (!line) { unmapped++; continue; }
    const key = line + '|' + h.msg; if (seen.has(key)) continue; seen.add(key);
    const code = (src[line - 1] ?? '').trim();
    rows.push(`  \x1b[31m✖\x1b[0m ${name}:${line}   ${code.length > 90 ? code.slice(0, 90) + '…' : code}\n      ${name}:${line}:1: error: ${kind === 'rs' ? 'rustc' : 'kotlinc'}: ${h.msg}`);   // formato archivo:línea:col: error: → los editores (lite-editor) lo subrayan solos
    if (rows.length >= 12) break;
  }
  if (!rows.length) return unmapped ? `  (el fallo está en código generado que no viene de una línea concreta de ${name})` : '';
  return `\n\x1b[1m── Dónde falla en tu .spk ──\x1b[0m\n${rows.join('\n')}${unmapped ? `\n  (+${unmapped} mensajes en código generado sin línea de origen)` : ''}\n`;
}
