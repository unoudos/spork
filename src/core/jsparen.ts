// jsparen.ts — quitar paréntesis redundantes en el JS/TS generado (sin tocar la semántica).

/** Quita los paréntesis exteriores de `s` mientras envuelvan la expresión ENTERA. Si no puede leerla con seguridad
 *  (plantillas con `${`, posibles regex), no toca nada. */
export function unparen(s: string): string {
  let cur = s.trim();
  for (;;) {
    if (cur.length < 2 || cur[0] !== '(' || cur[cur.length - 1] !== ')') return cur;
    if (/[(,=:!&|?]\s*\/[^\/*]/.test(cur)) return s;          // posible literal regex: no arriesgar
    let depth = 0, ok = true;
    for (let i = 0; i < cur.length; i++) {
      const c = cur[i];
      if (c === '"' || c === "'" || c === '`') {
        let j = i + 1;
        for (; j < cur.length && cur[j] !== c; j++) {
          if (cur[j] === '\\') j++;
          else if (c === '`' && cur[j] === '$' && cur[j + 1] === '{') return s;
        }
        if (j >= cur.length) return s;
        i = j; continue;
      }
      if (c === '(') depth++;
      else if (c === ')') { depth--; if (depth === 0 && i < cur.length - 1) { ok = false; break; } }
    }
    if (!ok || depth !== 0) return cur;
    cur = cur.slice(1, -1).trim();
  }
}

/** Receptor de una llamada encadenada: sin paréntesis si es un identificador/acceso simple o ya viene envuelto. */
export function recv(e: string): string {
  return (/^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/.test(e) || (e.startsWith('(') && unparen(e) !== e)) ? e : `(${e})`;
}

/** Precedencia de JS (operadores ya traducidos) para los que se puede omitir el paréntesis del hijo. */
const PREC: Record<string, number> = { '||': 2, '&&': 3, '===': 4, '!==': 4, '==': 4, '!=': 4, '<': 5, '>': 5, '<=': 5, '>=': 5, '+': 7, '-': 7, '*': 8, '/': 8, '%': 8 };
export function jsChild(code: string, childOp: string | undefined, parentOp: string, isLeft: boolean): string {
  const pp = PREC[parentOp];
  const cp = childOp ? PREC[childOp] : undefined;
  if (pp === undefined || cp === undefined) return code;
  if (cp > pp || (isLeft && cp === pp && (pp === 2 || pp === 3 || pp >= 7))) return unparen(code);
  return code;
}
