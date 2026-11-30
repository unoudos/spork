// retype_split.ts — partir una variable que cambia de tipo en línea recta (x → x_v1) de forma SEGURA.
//
// Compartido por rs_typed.ts (guiado por los conflictos que detecta setV) y emitter_kt.ts (guiado por tipos estáticos).
// Solo parte si: la primera mención de `x` es su declaración (Assign/LocalVar sin tipo) en la MISMA lista de sentencias,
// todas las menciones de `x` en la función/programa están dentro de esa lista, y `x` no aparece en closures ni en funciones
// anidadas (ni se llama como función). Si no, devuelve null y no toca nada.

export type Hit = { L: any[]; i: number; R: any[] };

const VAR_NODES = ['Identifier', 'Assign', 'LocalVar', 'CompoundAssign', 'TypedAssign'];
export const isFnNode = (n: any) => !!n && (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef');

const hit = (n: any, x: string): boolean =>
  (VAR_NODES.includes(n.type) && n.name === x) || (n.type === 'ForLoop' && n.var === x)
  || (n.type === 'DestructureAssign' && Array.isArray(n.names) && n.names.includes(x))
  || (n.type === 'Call' && !n.isMethod && n.name === x);

export function mentions(n: any, x: string): boolean {
  if (!n || typeof n !== 'object') return false;
  if (Array.isArray(n)) return n.some(q => mentions(q, x));
  return hit(n, x) || Object.keys(n).some(k => k !== 'line' && mentions(n[k], x));
}
function count(n: any, x: string): number {
  if (!n || typeof n !== 'object') return 0;
  if (Array.isArray(n)) return n.reduce((a: number, q: any) => a + count(q, x), 0);
  return (hit(n, x) ? 1 : 0) + Object.keys(n).reduce((a, k) => a + (k === 'line' ? 0 : count(n[k], x)), 0);
}
function inClosure(n: any, x: string): boolean {
  if (!n || typeof n !== 'object') return false;
  if (Array.isArray(n)) return n.some(q => inClosure(q, x));
  if (n.type === 'Lambda' || isFnNode(n)) return mentions(n, x);
  return Object.keys(n).some(k => k !== 'line' && inClosure(n[k], x));
}
function ren(n: any, from: string, to: string): void {
  if (!n || typeof n !== 'object') return;
  if (Array.isArray(n)) { n.forEach(q => ren(q, from, to)); return; }
  if (VAR_NODES.includes(n.type) && n.name === from) n.name = to;
  if (n.type === 'ForLoop' && n.var === from) n.var = to;
  if (n.type === 'DestructureAssign' && Array.isArray(n.names)) n.names = n.names.map((q: string) => q === from ? to : q);
  for (const k of Object.keys(n)) if (k !== 'line') ren(n[k], from, to);
}

/** Intenta partir la variable asignada en `h.L[h.i]`: la renombra (x_vN) desde esa sentencia hasta el final de la lista. */
export function trySplit(root: any, h: Hit): string | null {
  const st = h.L[h.i];
  if (!st || (st.type !== 'Assign' && st.type !== 'LocalVar') || st.typeName || st.isRef || typeof st.name !== 'string') return null;
  const x: string = st.name;
  let j = -1;
  for (let q = 0; q < h.i; q++) {
    if (mentions(h.L[q], x)) { if ((h.L[q].type === 'Assign' || h.L[q].type === 'LocalVar') && h.L[q].name === x && !h.L[q].typeName) j = q; break; }
  }
  if (j < 0) return null;
  if (count(h.R, x) !== count(h.L, x) || inClosure(h.R, x)) return null;
  const base = x.replace(/_v\d+$/, ''); const all = JSON.stringify(root);
  let k = 1; while (all.includes(`"${base}_v${k}"`)) k++;
  const nn = `${base}_v${k}`;
  for (let q = h.i; q < h.L.length; q++) ren(h.L[q], x, nn);
  return nn;
}
