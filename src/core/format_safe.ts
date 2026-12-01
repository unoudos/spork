// format_safe.ts — formateo de código Spork SIN E/S (sirve en Bun, navegador y spkui).
// Formateo conservador por líneas: reindenta por profundidad de ( [ { (2 espacios), recorta espacios finales, colapsa más de
// una línea en blanco seguida y asegura el salto de línea final. No reescribe expresiones, así que los comentarios, los bloques
// raw (bun{}/python{}/html{}…), los strings multilínea y el resto del código se conservan tal cual.
// Seguridad: el resultado debe tener exactamente los mismos tokens y comentarios que el original y ser estable al reformatear.
import { tokenize, type Token } from './lexer';

const INDENT = '  ';
const OPEN = new Set(['LPAREN', 'BRACE_L', 'BRACKET_L']);
const CLOSE = new Set(['RPAREN', 'BRACE_R', 'BRACKET_R']);
const MULTI = new Set(['STRING', 'REGEX', 'RAW_BUN', 'RAW_PYTHON', 'RAW_HTML', 'RAW_JS', 'RAW_TS', 'RAW_RUST', 'RAW_KOTLIN', 'RAW_SWIFT']);

export type FormatResult = { ok: true; text: string; changed: boolean } | { ok: false; reason: string; text: string };

const sig = (src: string): string => {
  const toks = tokenize(src);
  const cm = (toks as any).comments as { text: string }[];
  return JSON.stringify([toks.filter(t => t.type !== 'NEWLINE').map(t => [t.type, t.value]), cm.map(c => c.text)]);
};

function reindent(src: string): string {
  const toks: Token[] = tokenize(src);
  const comments = ((toks as any).comments ?? []) as { line: number; text: string }[];
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const prot = new Set<number>(); // líneas (1-based) que están DENTRO de un token/comentario multilínea: no se tocan
  const rawLine = new Set<number>(); // líneas de bloques raw: se dejan tal cual (el lexer da a veces la línea de inicio y a veces la final)
  for (let k = 0; k < toks.length - 1; k++) {
    const t = toks[k];
    if (t.type.startsWith('RAW_')) {
      const n = (t.value.match(/\n/g) ?? []).length + 1; // líneas desde `python {` hasta `}`
      const endsHere = (lines[t.line - 1] ?? '').trim().startsWith('}');
      const a = endsHere ? t.line - n : t.line, b = endsHere ? t.line : t.line + n;
      for (let l = a; l <= b; l++) rawLine.add(l);
    } else if (MULTI.has(t.type) && toks[k + 1].line > t.line) for (let l = t.line + 1; l <= toks[k + 1].line; l++) prot.add(l);
  }
  for (const l of rawLine) prot.add(l);
  for (const c of comments) { const n = (c.text.match(/\n/g) ?? []).length; for (let l = c.line + 1; l <= c.line + n; l++) prot.add(l); }

  const byLine = new Map<number, Token[]>();
  for (const t of toks) if (t.type !== 'NEWLINE' && t.type !== 'EOF' && !t.type.startsWith('RAW_')) (byLine.get(t.line) ?? byLine.set(t.line, []).get(t.line)!).push(t);

  const level = new Map<number, number>();
  let depth = 0;
  for (let l = 1; l <= lines.length; l++) {
    const ts = byLine.get(l);
    if (!ts) continue;
    if (!prot.has(l)) {
      let lead = 0; while (lead < ts.length && CLOSE.has(ts[lead].type)) lead++;
      level.set(l, Math.max(0, depth - lead) + (ts[0].type === 'DOT' ? 1 : 0));
    }
    for (const t of ts) { if (OPEN.has(t.type)) depth++; else if (CLOSE.has(t.type)) depth = Math.max(0, depth - 1); }
  }

  // líneas de solo comentario: toman el nivel de la siguiente línea de código (o 0 al final)
  const out: string[] = [];
  let blank = 0;
  for (let l = 1; l <= lines.length; l++) {
    const raw = lines[l - 1];
    if (prot.has(l)) { out.push(raw); blank = 0; continue; }
    const body = raw.trim();
    if (!body) { if (++blank <= 1) out.push(''); continue; }
    blank = 0;
    let lv = level.get(l);
    if (lv === undefined) { for (let j = l + 1; j <= lines.length; j++) { if (level.has(j)) { lv = level.get(j); break; } if (lines[j - 1].trim() && !lines[j - 1].trim().startsWith('#')) break; } lv ??= 0; }
    out.push(INDENT.repeat(lv) + raw.replace(/^\s+/, '').replace(/\s+$/, ''));
  }
  while (out.length && out[0] === '') out.shift();
  while (out.length && out[out.length - 1] === '') out.pop();
  return out.join('\n') + '\n';
}

export function formatSporkSource(src: string): FormatResult {
  try {
    const out = reindent(src);
    if (sig(out) !== sig(src)) return { ok: false, reason: 'el resultado cambiaría el código', text: src };
    if (reindent(out) !== out) return { ok: false, reason: 'el formato no es estable', text: src };
    return { ok: true, text: out, changed: out !== src.replace(/\r\n?/g, '\n') };
  } catch (e: any) { return { ok: false, reason: String(e?.message ?? e).split('\n')[0], text: src }; }
}
