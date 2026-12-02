import { LM, markLine } from './errmap';
// rs_typed.ts — Spork -> Rust tipado. Lo que no se puede tipar se trata como `Any` (Any) y usa el prelude/runtime.
import { RUST_PRELUDE_MAP, anyMethodCall } from './emitter_rs';
import { trySplit, splitLoopVars, isFnNode, type Hit } from './retype_split';
type T = { k: 'int' | 'big' | 'float' | 'str' | 'bool' | 'unit' } | { k: 'struct', n: string } | { k: 'vec', el: T | null } | { k: 'tuple', els: T[] } | { k: 'opt', el: T | null } | { k: 'lam', node: any, id: number, caps?: { name: string, t: T }[] } | { k: 'any' } | { k: 'tarr', e: 'f32' | 'f64' | 'u8' };
const AN: T = { k: 'any' };
const I: T = { k: 'int' }, B: T = { k: 'big' }, F: T = { k: 'float' }, S: T = { k: 'str' }, BO: T = { k: 'bool' }, U: T = { k: 'unit' };
const rank = (t: T) => t.k === 'int' ? 1 : t.k === 'big' ? 2 : t.k === 'float' ? 3 : 0;
const num = (t: T) => rank(t) > 0;
let WIDE = false;
const rt = (t: T | null): string => !t ? '()' : t.k === 'int' ? 'i64' : t.k === 'big' ? (WIDE ? 'I256' : 'i128') : t.k === 'float' ? 'f64' : t.k === 'str' ? 'String' : t.k === 'bool' ? 'bool' : t.k === 'unit' ? '()' : t.k === 'any' ? 'Any' : t.k === 'struct' ? t.n : t.k === 'tuple' ? `(${t.els.map(rt).join(', ')}${t.els.length === 1 ? ',' : ''})` : t.k === 'opt' ? `Option<${rt(t.el)}>` : t.k === 'lam' ? `lam${t.id}` : t.k === 'tarr' ? `std::rc::Rc<std::cell::RefCell<Vec<${t.e === 'u8' ? 'u8' : t.e}>>>` : `Vec<${rt(t.el)}>`;
/** Conflictos de tipo en `x = ...` detectados por setV (ids de nodo): los usa emitTyped para reintentar con la variable partida (x_v1). */
let CONFLICT: string | null = null;
const CANDS = new Set<number>();
const same = (a: T, b: T) => rt(a) === rt(b);
const wider = (a: T, b: T) => rank(a) >= rank(b) ? a : b;
/** unifica dos tipos: numéricos suben, null+T → Option<T>; null si son incompatibles */
function unify(a: T, b: T): T | null {
  if (a.k === 'any' || b.k === 'any') return AN;
  if (a.k === 'struct' && b.k === 'struct' && a.n !== b.n && /^Hash/.test(a.n) && /^Hash/.test(b.n)) return AN;
  if (a.k === 'opt' || b.k === 'opt') {
    const ea = a.k === 'opt' ? a.el : a, eb = b.k === 'opt' ? b.el : b;
    if (!ea) return { k: 'opt', el: eb }; if (!eb) return { k: 'opt', el: ea };
    const u = unify(ea, eb); return u ? { k: 'opt', el: u } : null;
  }
  if (rt(a) === rt(b)) return a;
  if (rank(a) && rank(b)) return wider(a, b);
  if (a.k === 'vec' && b.k === 'vec') { if (!a.el) return b; if (!b.el) return a; const u = unify(a.el, b.el); return u ? { k: 'vec', el: u } : null; }
  if (a.k === 'tuple' && b.k === 'tuple' && a.els.length === b.els.length) { const els = a.els.map((x, i) => unify(x, b.els[i])); return els.every(Boolean) ? { k: 'tuple', els: els as T[] } : null; }
  return null;
}

// ───────── utilidades de presentación (Rust limpio) ─────────
/** recorre `c` fuera de literales de texto; cb(char, índice, profundidad) */
function walk(c: string, cb: (ch: string, i: number, d: number) => boolean | void) {
  let d = 0, str = false;
  for (let i = 0; i < c.length; i++) {
    const ch = c[i];
    if (str) { if (ch === '\\') i++; else if (ch === '"') str = false; continue; }
    if (ch === '"') { str = true; continue; }
    if (ch === '(' || ch === '[' || ch === '{') d++;
    else if (ch === ')' || ch === ']' || ch === '}') d--;
    if (cb(ch, i, d) === false) return;
  }
}
/** ¿`c` es una expresión entera entre paréntesis (y no una tupla)? */
function wrapped(c: string): boolean {
  if (c.length < 3 || c[0] !== '(' || c[c.length - 1] !== ')') return false;
  let ok = true;
  walk(c, (ch, i, d) => {
    if (ch === ')' && d === 0 && i < c.length - 1) { ok = false; return false; }
    if (ch === ',' && d === 1) { ok = false; return false; }
  });
  return ok;
}
/** quita los paréntesis externos que sobran (let x = (a as f64); → let x = a as f64;) */
/** `c as ty`, sin cast si es un literal entero (se infiere) */
const cast = (c: string, ty: string) => /^\d+(_i64)?$/.test(c) ? c.replace('_i64', '') : `${recv(unp(c))} as ${ty}`;
/** un vec![..] temporal se usa mejor como array */
const arr = (c: string) => c.startsWith('vec![') ? c.slice(4) : c;
const recvF = (c: string) => atom(c) ? c : `(${c})`;
const unp = (c: string): string => { while (wrapped(c)) c = c.slice(1, -1); return c; };
/** expresión sin espacios al nivel superior: se puede usar como receptor de método */
function atom(c: string): boolean {
  if (/^[-!&*|]/.test(c)) return false;
  let ok = true;
  walk(c, (ch, _i, d) => { if (d === 0 && ch === ' ') { ok = false; return false; } });
  return ok;
}
const recv = (c: string) => atom(c) ? c : `(${c})`;
const KW = new Set('as break const continue crate else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while async await dyn abstract become box do final macro override priv typeof unsized virtual yield try'.split(' '));
/** nombre de variable/función/campo en snake_case */
function sn(s: string): string {
  if (!s || s === 'PI' || s === 'E' || s === 'TAU') return s;
  let r = s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2').toLowerCase();
  r = r.replace(/(?<=[a-z0-9])__+(?=[a-z0-9])/g, '_');
  return KW.has(r) ? r + '_' : r;
}
const camel = (s: string) => /^[A-Z][A-Za-z0-9]*$/.test(s) ? s : s.split(/_+/).filter(Boolean).map(x => x[0].toUpperCase() + x.slice(1)).join('') || 'T';
/** copia del AST con los identificadores renombrados a convención Rust */
/** async/await: el modelo de Rust aquí es síncrono → `async def` = `def`, `await x` = `x` */
function normAsync(x: any): any {
  if (!x || typeof x !== 'object') return x;
  if (Array.isArray(x)) { for (let i = 0; i < x.length; i++) x[i] = normAsync(x[i]); return x; }
  if (x.type === 'Await') return normAsync(x.argument);
  if (x.type === 'AsyncFunctionDef') x.type = 'FunctionDef';
  for (const k of Object.keys(x)) if (k !== 'type') x[k] = normAsync(x[k]);
  return x;
}

/** Variable que cambia de tipo en línea recta (`x = 1` … `x = "hola"`): la nueva asignación pasa a `x_v1` (y los usos siguientes). */
function retypeVars(ast: any): void {
  const cls = (v: any): string | undefined => {
    if (!v) return undefined;
    if (v.type === 'Literal') { const t = String(v.value); return /^["']/.test(t) ? 's' : /^-?\d+$/.test(t) ? 'i' : /^-?\d*\.\d+$/.test(t) ? 'f' : t === 'true' || t === 'false' ? 'b' : undefined; }
    if (v.type === 'Call' && !v.isMethod && v.name === 'bigint') return 'big';
    return undefined;
  };
  const usedInFn = (name: string): boolean => {
    const has = (n: any): boolean => !n || typeof n !== 'object' ? false : Array.isArray(n) ? n.some(has) : ((n.type === 'Identifier' || n.type === 'Assign' || n.type === 'LocalVar' || n.type === 'CompoundAssign') && n.name === name) || Object.keys(n).some(k => k !== 'line' && has(n[k]));
    return (ast.body as any[]).some(x => (x?.type === 'FunctionDef' || x?.type === 'AsyncFunctionDef') && has(x.body));
  };
  const ren = (n: any, from: string, to: string): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(x => ren(x, from, to)); return; }
    if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') return;
    if (['Identifier', 'Assign', 'LocalVar', 'CompoundAssign', 'TypedAssign'].includes(n.type) && n.name === from) n.name = to;
    if (n.type === 'ForLoop' && n.var === from) n.var = to;
    if (n.type === 'DestructureAssign' && Array.isArray(n.names)) n.names = n.names.map((x: string) => x === from ? to : x);
    for (const k of Object.keys(n)) if (k !== 'line') ren(n[k], from, to);
  };
  const run = (list: any[], top: boolean): void => {
    const cur = new Map<string, { c: string | undefined, v: number }>();
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if ((s?.type === 'Assign' || s?.type === 'LocalVar') && typeof s.name === 'string' && s.value && !s.typeName) {
        const c = cls(s.value), pv = cur.get(s.name);
        if (pv && pv.c && c && pv.c !== c && !(top && usedInFn(s.name))) {
          const v = pv.v + 1, nn = `${s.name.replace(/_v\d+$/, '')}_v${v}`, old = s.name;
          s.name = nn; for (let j = i + 1; j < list.length; j++) ren(list[j], old, nn);
          cur.set(old, { c, v }); cur.set(nn, { c, v });
        } else if (!pv) cur.set(s.name, { c, v: 0 });
        else cur.set(s.name, { c: c ?? undefined, v: pv.v });
      }
    }
  };
  run(ast.body, true);
  for (const f of ast.body) if ((f?.type === 'FunctionDef' || f?.type === 'AsyncFunctionDef') && Array.isArray(f.body)) run(f.body, false);
}

/** Variable local que una lambda interna modifica: pasa a una caja compartida `v = [valor]` (Any compartido), `v` → `v[0]`. */
const cellCopy = (t: T): boolean => t.k === 'int' || t.k === 'float' || t.k === 'bool';
function boxClosureVars(ast: any): void {
  const isFn = (x: any) => x?.type === 'FunctionDef' || x?.type === 'AsyncFunctionDef';
  const isLam = (x: any) => x?.type === 'Lambda' || (x?.type === 'Block' && Array.isArray(x.params) && Array.isArray(x.body));   // `{ |k| ... }` aún es Block aquí (prep lo convierte a Lambda después)
  const pnm = (q: any): string => typeof q === 'string' ? q : q?.name;
  const asg = (x: any) => ['Assign', 'LocalVar', 'TypedAssign', 'CompoundAssign'].includes(x?.type) && typeof x.name === 'string';
  const here = (body: any, out: Set<string>): void => { const w = (x: any): void => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(w); return; } if (isLam(x) || isFn(x)) return; if (asg(x) && x.type !== 'CompoundAssign') out.add(x.name); for (const k of Object.keys(x)) if (k !== 'line') w(x[k]); }; w(body); };
  const lamMut = (body: any, out: Set<string>): void => { const w = (x: any, inLam: boolean): void => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(e => w(e, inLam)); return; } if (isFn(x)) return;
      if (isLam(x)) { const own = new Set<string>((x.params ?? []).map(pnm)); const m = new Set<string>(); const ww = (y: any): void => { if (!y || typeof y !== 'object') return; if (Array.isArray(y)) { y.forEach(ww); return; } if (asg(y)) m.add(y.name); for (const k of Object.keys(y)) if (k !== 'line') ww(y[k]); }; ww(x.body); for (const nm of m) if (!own.has(nm)) out.add(nm); }
      for (const k of Object.keys(x)) if (k !== 'line') w(x[k], inLam || isLam(x)); }; w(body, false); };
  // nombres que usa cualquier función de nivel superior: esas variables son globales (G_), no se encajan
  const inFns = new Set<string>();
  { const w = (x: any): void => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(w); return; } if (typeof x.name === 'string') inFns.add(x.name); for (const k of Object.keys(x)) if (k !== 'line') w(x[k]); };
    for (const f of ast.body as any[]) if (isFn(f)) w(f.body); }
  for (const f of [ast, ...(ast.body as any[]).filter(isFn)] as any[]) {
    if (!Array.isArray(f.body)) continue;
    const top = f === ast;
    const hv = new Set<string>(), lm = new Set<string>();
    here(f.body, hv); lamMut(f.body, lm);
    const box = new Set<string>([...lm].filter(n => hv.has(n) && !(f.params ?? []).some((q: any) => q.name === n) && !(top && inFns.has(n))));
    if (!box.size) continue;
    const seen = new Set<string>();
    const idx = (nm: string) => ({ type: 'CellGet', name: nm });
    const tr = (x: any, shadow: Set<string>): any => {
      if (!x || typeof x !== 'object') return x;
      if (Array.isArray(x)) return x.map(e => tr(e, shadow));
      if (isLam(x)) { const sh = new Set(shadow); (x.params ?? []).forEach((q: any) => sh.add(pnm(q))); return { ...x, body: tr(x.body, sh) }; }
      if (isFn(x)) return x;
      if (x.type === 'Identifier' && box.has(x.name) && !shadow.has(x.name)) return { ...idx(x.name), line: x.line };
      if (asg(x) && box.has(x.name) && !shadow.has(x.name)) {
        const val = x.type === 'CompoundAssign' ? { type: 'BinaryOp', op: String(x.op).slice(0, -1), left: idx(x.name), right: tr(x.value, shadow) } : tr(x.value, shadow);
        if (x.type !== 'CompoundAssign' && !seen.has(x.name)) { seen.add(x.name); return { type: 'Assign', name: x.name, value: { type: 'CellNew', value: val }, line: x.line, __sl: x.__sl }; }
        return { type: 'CellSet', name: x.name, value: val, line: x.line, __sl: x.__sl };
      }
      const o: any = {}; for (const k of Object.keys(x)) o[k] = k === 'line' ? x[k] : tr(x[k], shadow); return o;
    };
    f.body = tr(f.body, new Set<string>());
  }
}

function prep(ast0: any): any {
  normAsync(ast0);
  const ast = JSON.parse(JSON.stringify(ast0));
  retypeVars(ast);
  boxClosureVars(ast);
  // hash literal indexado con clave no literal (`h[k]`): no es un struct, va como hash dinámico
  {
    const dynK = new Set<string>();
    const wk = (x: any): void => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(wk); return; }
      if ((x.type === 'IndexAccess' || x.type === 'IndexAssign') && x.object?.type === 'Identifier' && !(x.key?.type === 'Literal' && /^["']/.test(String(x.key.value)))) dynK.add(x.object.name);
      for (const k of Object.keys(x)) if (k !== 'line') wk(x[k]); };
    wk(ast.body);
    const mk = (x: any): void => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(mk); return; }
      if ((x.type === 'Assign' || x.type === 'LocalVar') && dynK.has(x.name) && x.value?.type === 'HashLiteral') x.value._dyn = true;
      for (const k of Object.keys(x)) if (k !== 'line') mk(x[k]); };
    mk(ast.body);
  }
  // lambda con `return` asignada una sola vez a una variable de nivel superior → función normal (lambda lifting)
  {
    const hasRet = (x: any): boolean => !x || typeof x !== 'object' ? false : Array.isArray(x) ? x.some(hasRet) : x.type === 'Return' || (x.type !== 'Lambda' && Object.keys(x).some(k => k !== 'line' && hasRet(x[k])));
    const cnt = new Map<string, number>();
    const cw = (x: any): void => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(cw); return; } if ((x.type === 'Assign' || x.type === 'LocalVar' || x.type === 'TypedAssign') && typeof x.name === 'string') cnt.set(x.name, (cnt.get(x.name) ?? 0) + 1); for (const k of Object.keys(x)) if (k !== 'line') cw(x[k]); };
    cw(ast.body);
    const fnNames = new Set<string>((ast.body as any[]).filter(x => x?.type === 'FunctionDef').map(x => x.name));
    ast.body = (ast.body as any[]).map(st => st?.type === 'Assign' && st.value?.type === 'Lambda' && !st.typeName && cnt.get(st.name) === 1 && !fnNames.has(st.name) && Array.isArray(st.value.body) && st.value.body.some(hasRet)
      ? { type: 'FunctionDef', name: st.name, params: st.value.params ?? [], body: st.value.body, line: st.line, __sl: st.__sl } : st);
  }
  const smap = new Map<string, string>(), fns = new Set<string>();
  for (const s of ast.body) {
    if (s.type === 'StructDef') smap.set(s.name, camel(s.name));
    if (s.type === 'FunctionDef') fns.add(s.name);
  }
  const mapT = (t: any) => typeof t === 'string' ? t.replace(/[A-Za-z_][A-Za-z0-9_]*/g, w => smap.get(w) ?? w) : t;
  const key = (l: any) => { if (l?.type === 'Literal' && /^["'][A-Za-z_]\w*["']$/.test(String(l.value))) l.value = l.value[0] + sn(l.value.slice(1, -1)) + l.value[0]; };
  const rn = (n: any): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) {
      // `x++` / `x--` como sentencia → `x += 1` / `x -= 1`
      for (let i = 0; i < n.length; i++) { const e = n[i]; if (e?.type === 'PostfixOp' && e.argument?.type === 'Identifier' && (e.op === '++' || e.op === '--')) n[i] = { type: 'CompoundAssign', name: e.argument.name, op: e.op === '++' ? '+=' : '-=', value: { type: 'Literal', value: '1' }, line: e.line }; }
      n.forEach(rn); return;
    }
    switch (n.type) {
      case 'StructDef': n.name = smap.get(n.name) ?? n.name; n.fields?.forEach((f: any) => { f.name = sn(f.name); f.typeName = mapT(f.typeName); }); break;
      case 'FunctionDef': n.name = sn(n.name); n.params?.forEach((p: any) => { p.name = sn(p.name); p.typeName = mapT(p.typeName); }); break;
      case 'Identifier': case 'CellGet': case 'CellSet': n.name = sn(n.name); break;
      case 'LocalVar': case 'Assign': case 'CompoundAssign': n.name = sn(n.name); break;
      case 'GlobalDecl': if (Array.isArray(n.vars)) n.vars = n.vars.map((v: string) => sn(v)); break;   // `global a, b` también se renombra, igual que sus usos
      case 'TypedAssign': n.name = sn(n.name); n.typeName = mapT(n.typeName); break;
      case 'ForLoop': n.var = sn(n.var); break;
      case 'DestructureAssign': n.names = n.names.map(sn); break;
      case 'Block': if (Array.isArray(n.params) && Array.isArray(n.body)) { n.type = 'Lambda'; n.params = n.params.map((q: any) => typeof q === 'string' ? { name: sn(q) } : { ...q, name: sn(q.name) }); } break;
      case 'FunctionExpr': n.type = 'Lambda'; n.params?.forEach((p: any) => { p.name = sn(p.name); }); break;
      case 'Lambda': n.params?.forEach((p: any) => { p.name = sn(p.name); }); break;
      case 'Call': n.name = smap.get(n.name) ?? sn(n.name); break;
      case 'PropAccess': case 'PropAssign': n.prop = sn(n.prop); break;
      case 'IndexAccess': key(n.key); break;
      case 'HashLiteral': if (!n.isKwargs) n.pairs?.forEach((pr: any) => key(pr[0])); break;
    }
    for (const k in n) if (k !== '__sl') rn(n[k]);
  };
  rn(ast.body);
  return ast;
}

type TypedOut = { code: string, errors: string[], warnings: string[], requiredCrates: string[], diag?: { msg: string, line: number }[], anyLines?: number[], anyReasons?: { line: number, why: string[] }[] };
// Diagnóstico (spork check): línea del statement que se está emitiendo, errores con línea y líneas donde se usa Any/SporkValue
let CURLINE = 0; let DIAG: { msg: string, line: number }[] = []; let ANYL = new Map<number, Set<string>>();
// why = motivo por el que cae a Any (lo muestra `spork check`)
const anyAt = (why = 'valor dinámico') => { if (CURLINE) { let m = ANYL.get(CURLINE); if (!m) ANYL.set(CURLINE, m = new Set()); m.add(why); } };

/**
 * Variable que cambia de tipo en línea recta con valores NO literales (`x = n + 2` … `x = "hola"`, `x = f()` …):
 * retypeVars (antes de inferir) solo ve literales. Aquí, guiado por los conflictos que detecta setV, se parte la variable
 * (x → x_v1 desde esa sentencia) y se reintenta. Solo se parte si es seguro: la primera mención de `x` es su declaración en la
 * MISMA lista de sentencias, todas sus menciones están dentro de esa lista, y no aparece en closures ni funciones anidadas.
 * El resultado reintentado solo se usa si compila sin errores; si no, se devuelve el original (cero regresiones).
 */
function splitConflicts(root: any, ids: Set<number>, wanted: Set<number>): number {
  type H = Hit & { id: number };
  const hits: H[] = [];
  const find = (n: any, R: any[]): void => {
    if (!n || typeof n !== 'object' || n.type === 'Lambda') return;
    if (Array.isArray(n)) {
      n.forEach((s, i) => { if (s && (s.type === 'Assign' || s.type === 'LocalVar') && typeof s.__id === 'number' && ids.has(s.__id)) hits.push({ id: s.__id, L: n, i, R }); });
      n.forEach(q => find(q, R)); return;
    }
    for (const k of Object.keys(n)) if (k !== 'line') find(n[k], isFnNode(n) && k === 'body' && Array.isArray(n.body) ? n.body : R);
  };
  find(root.body, root.body);
  hits.sort((a, b) => a.id - b.id);
  const done = new Set<string>(); let applied = 0;
  for (const h of hits) {
    const x: string = h.L[h.i].name;
    if (done.has(x)) continue;   // una partición por variable y ronda: el resto se resuelve en la siguiente
    if (trySplit(root, h)) { done.add(x); applied++; wanted.add(h.id); }
  }
  return applied;
}

/** Quita del programa las funciones inalcanzables desde el código de nivel superior (por nombre: llamada, valor o texto «"nombre"»).
 *  Solo para el binario nativo; el camino wasm exporta todo y no pasa por aquí. */
function dropDeadFns(ast: any): void {
  const fns = new Map<string, any>();
  for (const st of ast.body) if (st.type === 'FunctionDef' && typeof st.name === 'string') fns.set(st.name, st);
  if (!fns.size) return;
  const refs = (n: any, out: Set<string>): void => {
    if (!n || typeof n !== 'object') return; if (Array.isArray(n)) { n.forEach(q => refs(q, out)); return; }
    if (typeof n.name === 'string' && (n.type === 'Call' || n.type === 'Identifier' || n.type === 'CellGet')) out.add(n.name);
    if (n.type === 'Literal' && typeof n.value === 'string') { const m = /^["'](\w+)["']$/.exec(n.value); if (m) out.add(m[1]); }
    for (const k of Object.keys(n)) if (k !== 'line') refs(n[k], out);
  };
  const seen = new Set<string>(), queue: string[] = [];
  const top = new Set<string>(); for (const st of ast.body) if (st.type !== 'FunctionDef') refs(st, top);
  for (const nm of top) if (fns.has(nm) && !seen.has(nm)) { seen.add(nm); queue.push(nm); }
  while (queue.length) { const f = fns.get(queue.pop()!)!; const r = new Set<string>(); refs(f.body, r); for (const q of f.params ?? []) refs(q.defaultValue, r); for (const nm of r) if (fns.has(nm) && !seen.has(nm)) { seen.add(nm); queue.push(nm); } }
  ast.body = ast.body.filter((st: any) => st.type !== 'FunctionDef' || seen.has(st.name) || st.name === 'main');
}

export function emitTyped(ast0: any, opts?: { wasm?: boolean }): TypedOut {
  if (opts?.wasm) return emitTyped1(ast0, opts);
  normAsync(ast0);
  const work = JSON.parse(JSON.stringify(ast0));
  let nid = 0; const tag = (n: any): void => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) { n.forEach(tag); return; } if (n.type === 'Assign' || n.type === 'LocalVar') n.__id = nid++; for (const k of Object.keys(n)) if (k !== 'line') tag(n[k]); };
  tag(work.body);
  dropDeadFns(work);   // binario nativo: una función que nadie referencia (API para la página, p. ej. dec_forzar(m)) no se compila ni contamina los tipos con sus parámetros sin tipo
  const first = emitTyped1(work, opts);
  if (!first.errors.some(e => /cambia de tipo/.test(e))) return first;
  let cur = first;
  if (splitLoopVars(work)) {   // variable de bucle reutilizada como otra cosa fuera del bucle (for c in … / c = …)
    cur = emitTyped1(work, opts);
    if (cur.errors.length === 0) return cur;
    if (!cur.errors.some(e => /cambia de tipo/.test(e))) return cur.errors.length < first.errors.length ? cur : first;
  }
  if (CANDS.size === 0) return cur.errors.length < first.errors.length ? cur : first;
  let cands = new Set(CANDS);
  for (let round = 0; round < 6; round++) {
    if (!splitConflicts(work, cands, new Set<number>())) return first;
    cur = emitTyped1(work, opts);
    if (cur.errors.length === 0) return cur;
    if (!cur.errors.some(e => /cambia de tipo/.test(e)) || CANDS.size === 0) return first;
    cands = new Set(CANDS);
  }
  return first;
}

function emitTyped1(ast0: any, opts?: { wasm?: boolean }): TypedOut {
  CURLINE = 0; DIAG = []; ANYL = new Map<number, Set<string>>();
  WIDE = false;
  const ast = prep(ast0);
  const wasmFns: { name: string, orig: string, ps: { name: string, ty: string }[], ret: string | null }[] = [];
  const wasmStructs = new Map<string, { name: string, ty: string }[]>();
  if (opts?.wasm) for (const x of ast.body) if (x.type === 'StructDef') wasmStructs.set(x.name, x.fields.map((f: any) => ({ name: f.name, ty: f.typeName })));
  const ABI_INT = /^(int|[iu](8|16|32|64)|[iu]size)$/;
  const abiKind = (t: string | null | undefined) => !t ? 'unit' : ABI_INT.test(t) ? 'int' : t === 'float' || t === 'f64' || t === 'f32' ? 'float' : t === 'bool' ? 'bool' : t === 'float_array' ? 'arr' : t === 'str' ? 'str' : wasmStructs.has(t) ? 'struct' : 'other';
  if (opts?.wasm) {
    // modo wasm: cada función anotada se instancia con sus tipos declarados y se exporta con ABI C
    const origNames = ast0.body.filter((x: any) => x.type === 'FunctionDef').map((x: any) => x.name);
    const lit = (t: string): any => wasmStructs.has(t) ? { type: 'Call', name: t, args: wasmStructs.get(t)!.map(f => lit(f.ty)) } : t === 'float_array' ? { type: 'ArrayLiteral', elements: [] } : { type: 'Literal', value: abiKind(t) === 'float' ? '0.0' : t === 'bool' ? 'false' : t === 'str' ? '""' : '0' };
    const calls: any[] = []; let fi = 0;
    for (const s of ast.body) if (s.type === 'FunctionDef') {
      wasmFns.push({ name: s.name, orig: origNames[fi++], ps: s.params.map((p: any) => ({ name: p.name, ty: p.typeName })), ret: s.returnType ?? null });
      calls.push({ type: 'Call', name: s.name, args: s.params.map((p: any) => lit(p.typeName)), line: s.line });
    }
    ast.body = [...ast.body, ...calls];
  }
  const errors: string[] = [], warnings: string[] = [];
  const structs = new Map<string, { name: string, t: T }[]>();
  const fnDefs = new Map<string, any>();
  const fnParams = new Map<string, T[]>();
  const vt = new Map<string, T>();            // fn::var -> tipo (persistente entre iteraciones)
  const anonFields = new Map<string, T[]>();
  let changed = false; let usesRand = false, usesInput = false, usesRng = false, usesRngF = false, usesMemo = false, usesNow = false, usesRange = false, usesXml = false, usesHttp = false, usesPanic = false;
  let fnOut = new Map<string, string>();
  let scope = '';
  let declared: Set<string>[] = [];
  let mutated = new Set<string>(), alias = new Map<string, string>();
  const forceUnused = new Set<string>(), usedV = new Set<string>(), mutV = new Set<string>(), fieldRead = new Set<string>(), initing = new Set<string>(), refParams = new Set<string>();
  const kv = (n: string) => scope + '::' + n;
  /** marcadores resueltos al final: `mut` solo si se reasigna, `_` si nunca se lee */
  const dn = (n: string) => `@@M:${kv(n)}@@@@U:${kv(n)}@@${n}`;
  const markMut = (n: string | null) => { if (n && !initing.has(kv(n))) mutV.add(kv(n)); };
  const markRoot = (nd: any) => { const r0 = root(nd); if (r0 && getV(r0)?.k === 'any') return; markMut(r0); };
  const err = (m: string) => { if (process.env.RSDBG) console.error('ERR', m, new Error().stack?.split('\n').slice(2,5).join('|')); if (!errors.includes(m)) { errors.push(m); DIAG.push({ msg: m, line: CURLINE }); } };

  const ftype = (n: string): T => {
    if (n === 'float' || n === 'f64' || n === 'f32') return F; if (n === 'int' || /^[iu](8|16|32|64)$|^[iu]size$/.test(n)) return I; if (n === 'bigint' || n === 'i128' || n === 'u128') return B;
    if (n === 'float_array') return { k: 'vec', el: F };
    { const tn = n.toLowerCase().replace(/_/g, ''); if (tn === 'float32array') return { k: 'tarr', e: 'f32' }; if (tn === 'float64array') return { k: 'tarr', e: 'f64' }; if (tn === 'uint8clampedarray') return { k: 'tarr', e: 'u8' }; }
    if (n === 'str' || n === 'string') return S; if (n === 'bool') return BO;
    if (n === 'array') return { k: 'vec', el: null };
    const m = /^(?:array<(.+)>|\[(.+)\])$/.exec(n); if (m) return { k: 'vec', el: ftype((m[1] || m[2]).trim()) };
    return { k: 'struct', n };
  };
  const retT = new Map<string, T>();
  const isNullLit = (x: any) => x?.type === 'Literal' && (x.value === 'null' || x.value === 'nil');
  // Estrechamiento de nil: `x != nil ? x[i] : 0` / `if x != nil and … { x[i] }` — dentro de la rama, `x` (Option<T>) se lee como T.
  const NARROW = new Set<string>();
  const nilTests = (t: any, out: string[] = []): string[] => { if (t?.type === 'BinaryOp') { if ((t.op === 'and' || t.op === '&&')) { nilTests(t.left, out); nilTests(t.right, out); } else if (t.op === '!=' && t.left?.type === 'Identifier' && isNullLit(t.right)) out.push(t.left.name); else if (t.op === '!=' && t.right?.type === 'Identifier' && isNullLit(t.left)) out.push(t.right.name); } return out; };
  const withN = <R,>(test: any, f: () => R): R => { const ns = nilTests(test).filter(x => !NARROW.has(x)); ns.forEach(x => NARROW.add(x)); try { return f(); } finally { ns.forEach(x => NARROW.delete(x)); } };
  const lamIds = new Map<any, number>();
  const instOf = new Map<string, any>();
  const argU = new Map<string, T>();   // parámetro que recibe `nil` en una llamada y un array tipado en otra → Option<tarr> en todas (una sola instancia)
  const argKinds = new Map<string, string[]>();
  const anon = new Map<string, string>();
  const hoists = new Map<string, Set<string>>();
  const copyT = (t: T | null): boolean => !t ? true : t.k === 'str' || t.k === 'vec' || t.k === 'any' || t.k === 'tarr' ? false : t.k === 'tuple' ? t.els.every(copyT) : t.k === 'opt' ? copyT(t.el) : t.k === 'struct' ? (structs.get(t.n) ?? []).every(f => copyT(f.t)) : true;
  const sliceParams = new Set<string>();
  const val = (n: any, r: { t: T, c: string }) => !copyT(r.t) && ['Identifier', 'PropAccess', 'IndexAccess'].includes(n.type) ? (n.type === 'Identifier' && sliceParams.has(scope + '::' + n.name) ? `${r.c}.to_vec()` : `${r.c}.clone()`) : r.c;
  for (const s of ast.body) {
    if (s.type === 'StructDef') structs.set(s.name, s.fields.map((f: any) => ({ name: f.name, t: ftype(f.typeName) })));
    if (s.type === 'FunctionDef') fnDefs.set(s.name, s);
  }
  const declaredNames = new Set<string>();
  {
    const w = (n: any) => {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) return n.forEach(w);
      if (['LocalVar', 'Assign', 'TypedAssign', 'CompoundAssign', 'FunctionDef', 'StructDef', 'Lambda'].includes(n.type) && typeof n.name === 'string') declaredNames.add(n.name);
      if (typeof n.var === 'string') declaredNames.add(n.var);
      if (Array.isArray(n.names)) n.names.forEach((x: any) => typeof x === 'string' && declaredNames.add(x));
      if (Array.isArray(n.params)) n.params.forEach((p: any) => p?.name && declaredNames.add(p.name));
      if (typeof n.errVar === 'string') declaredNames.add(n.errVar);
      if (typeof n.catchVar === 'string') declaredNames.add(n.catchVar);
      for (const k in n) if (k !== '__sl') w(n[k]);
    };
    w(ast.body);
  }
  /** variables locales de un hash/array literal que usa una función anidada (se comparten por referencia: deben ser Any) */
  const rootN = (n: any): string | null => n?.type === 'Identifier' ? n.name : n?.object ? rootN(n.object) : null;
  const escapes = new Set<string>();
  {
    const free = (body: any, own: Set<string>, out: Set<string>) => {
      const w = (n: any) => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(w); if (n.type === 'Identifier' && !own.has(n.name)) out.add(n.name); if ((n.type === 'LocalVar' || n.type === 'TypedAssign') && typeof n.name === 'string') own.add(n.name); for (const k in n) if (k !== '__sl') w(n[k]); };
      w(body);
    };
    const mutRoot = (body: any, out: Set<string>) => {
      const w = (n: any) => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(w); if (n.type === 'PropAssign' || n.type === 'IndexAssign') { const r = rootN(n.object); if (r) out.add(r); } if (n.type === 'Call' && n.isMethod && ['push', 'append', 'pop', 'shift', 'unshift', 'clear', 'delete', 'remove', 'insert'].includes(n.name)) { const r = rootN(n.object); if (r) out.add(r); } for (const k in n) if (k !== '__sl') w(n[k]); };
      w(body);
    };
    const visit = (n: any, inFn: boolean) => {
      if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(x => visit(x, inFn));
      if (inFn && n.type === 'FunctionDef') { const own = new Set<string>((n.params ?? []).map((q: any) => q.name)), out = new Set<string>(); free(n.body, own, out); out.forEach(x => escapes.add(x)); }
      if (inFn && n.type === 'Lambda') { const m = new Set<string>(); mutRoot(n.body, m); m.forEach(x => escapes.add(x)); }
      const nf = inFn || n.type === 'FunctionDef';
      for (const k in n) if (k !== '__sl') visit(n[k], nf);
    };
    visit(ast.body, false);
  }
  /** variables de nivel superior que usan las funciones: viven en `thread_local!` compartidas (lectura/escritura desde cualquier función) */
  const globalNames = new Set<string>();
  {
    const top = new Set<string>();
    for (const st of ast.body) if (['LocalVar', 'Assign', 'TypedAssign'].includes(st.type) && typeof st.name === 'string' && !(st.value?.type === 'Lambda')) top.add(st.name);
    for (const st of ast.body) if (st.type === 'GlobalDecl') for (const v of st.vars ?? []) top.add(v);   // `global a, b`: declaradas sin valor inicial
    for (const f of ast.body) {
      if (f.type !== 'FunctionDef') continue;
      const own = new Set<string>((f.params ?? []).map((q: any) => q.name)), used = new Set<string>();
      const w = (n: any) => {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) return n.forEach(w);
        if (n.type === 'Identifier') used.add(n.name);
        if (['Assign', 'CompoundAssign'].includes(n.type) && typeof n.name === 'string') used.add(n.name);
        if (['LocalVar', 'TypedAssign'].includes(n.type) && typeof n.name === 'string') own.add(n.name);
        if (n.type === 'Lambda') (n.params ?? []).forEach((q: any) => own.add(q.name));
        if (typeof n.var === 'string') own.add(n.var);
        for (const k in n) if (k !== '__sl') w(n[k]);
      };
      w(f.body);
      for (const u of used) if (top.has(u) && !own.has(u) && !fnDefs.has(u)) globalNames.add(u);
    }
  }
  /** globals de tipo array / struct opcional que se pueden tipar: solo se leen enteros, se les hace push o se reasignan completos
   *  (cualquier otra mutación in situ — g[i] = x, g.f = x, g.pop … — o pasarlos a una función propia los deja como Any). */
  const safeGlobals = new Set<string>();
  {
    const SAFE_M = new Set(['push', 'append', 'slice', 'length', 'size', 'len', 'first', 'last', 'each', 'map', 'select', 'filter', 'join', 'sort', 'sort_by', 'reverse', 'include?', 'any?', 'all?']);
    const bad = new Set<string>();
    const rootId = (x: any): string | null => { while (x && (x.type === 'IndexAccess' || x.type === 'PropAccess')) x = x.object; return x?.type === 'Identifier' ? x.name : null; };
    const w = (n: any): void => {
      if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(w);
      if (n.type === 'PropAssign' || n.type === 'IndexAssign') { const r = rootId(n.object); if (r) bad.add(r); }
      if (n.type === 'Call' && n.isMethod) { const r = rootId(n.object); if (r && !(n.object?.type === 'Identifier' && SAFE_M.has(n.name))) bad.add(r); }
      if (n.type === 'Call' && !n.isMethod && fnDefs.has(n.name)) for (const a of n.args ?? []) { const r = rootId(a?.type === 'Spread' ? a.argument : a); if (r) bad.add(r); }
      for (const k in n) if (k !== '__sl') w(n[k]);
    };
    w(ast.body);
    for (const g of globalNames) if (!bad.has(g)) safeGlobals.add(g);
  }
  /** hashes con claves literales que se meten (push / [ … ]) en el MISMO array y no comparten claves exactas: un solo struct con la unión de claves
   *  (las que faltan en cada literal toman el valor por defecto de su tipo). Sin esto el array acaba como Any. */
  {
    const groups = new Map<string, any[]>();
    const keysOf = (h: any): string[] | null => { if (h?.type !== 'HashLiteral' || h.isKwargs) return null; const ks = (h.pairs ?? []).map(([k]: any[]) => k.type === 'Identifier' ? k.name : k.type === 'Literal' && /^["']/.test(String(k.value)) ? String(k.value).slice(1, -1) : null); return ks.length && ks.every((k: any) => k && /^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) ? ks : null; };
    const add = (g: string, h: any) => { if (keysOf(h)) { const l = groups.get(g) ?? []; l.push(h); groups.set(g, l); } };
    const w = (n: any): void => {
      if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(w);
      if (n.type === 'Call' && n.isMethod && (n.name === 'push' || n.name === 'append') && n.object?.type === 'Identifier' && n.args?.length === 1) add(n.object.name, n.args[0]);
      if ((n.type === 'Assign' || n.type === 'LocalVar') && typeof n.name === 'string' && n.value?.type === 'ArrayLiteral') for (const e of n.value.elements ?? []) add(n.name, e);
      for (const k in n) if (k !== '__sl') w(n[k]);
    };
    w(ast.body);
    for (const l of groups.values()) {
      const sigs = new Set(l.map(h => keysOf(h)!.join(',')));
      if (sigs.size < 2) continue;
      const u: string[] = []; for (const h of l) for (const k of keysOf(h)!) if (!u.includes(k)) u.push(k);
      for (const h of l) h.__union = u;
    }
  }
  const isGlobal = (n: string) => globalNames.has(n) && (scope === '$main' || !vt.has(scope + '::' + n));
  const gread0 = (n: string) => isGlobal(n) ? gread(n) : (usedV.add(kv(n)), `${n}.clone()`);
  const gread = (n: string) => `G_${n.toUpperCase()}.with(|g| g.borrow().clone())`;
  const root = (n: any): string | null => n?.type === 'Identifier' ? n.name : n?.object ? root(n.object) : null;
  function scan(nodes: any[], mut: Set<string>, al: Map<string, string>) {
    const w = (n: any) => {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) return n.forEach(w);
      if (n.type === 'LocalVar' && n.value?.type === 'IndexAccess') { const r = root(n.value); if (r) al.set(n.name, r); }
      if (n.type === 'PropAssign' || n.type === 'IndexAssign') { const r = root(n); if (r) mut.add(r); }
      if (n.type === 'Call' && n.isMethod && n.name === 'push') { const r = root(n.object); if (r) mut.add(r); }
      if (n.type === 'Call' && !n.isMethod && fnDefs.has(n.name)) {
        const d = fnDefs.get(n.name);
        (n.args ?? []).forEach((a: any, i: number) => { const r = root(a); if (r && d.params[i] && ['Identifier', 'PropAccess', 'IndexAccess'].includes(a.type) && callMut(d, d.params[i].name)) mut.add(r); });
      }
      for (const k in n) if (k !== '__sl') w(n[k]);
    };
    w(nodes);
    for (const [a, r] of al) if (mut.has(a)) mut.add(r);
  }
  const scanning = new Set<string>();
  function callMut(d: any, pname: string): boolean {
    if (scanning.has(d.name)) return false;
    scanning.add(d.name); const m = new Set<string>(), a = new Map<string, string>(); scan(d.body, m, a); scanning.delete(d.name);
    return m.has(pname);
  }
  /** ¿la función hace crecer el array recibido (push), directamente o por otra función? */
  const pushScan = new Set<string>();
  function pushes(d: any, pname: string): boolean {
    if (pushScan.has(d.name)) return false;
    pushScan.add(d.name);
    let hit = false;
    const w = (n: any) => {
      if (hit || !n || typeof n !== 'object') return;
      if (Array.isArray(n)) return n.forEach(w);
      if (n.type === 'Call' && ((n.isMethod && (n.name === 'push' || n.name === 'append') && root(n.object) === pname) || (!n.isMethod && n.name === 'push' && root(n.args?.[0]) === pname))) { hit = true; return; }
      if (n.type === 'Call' && !n.isMethod && fnDefs.has(n.name)) { const c = fnDefs.get(n.name); (n.args ?? []).forEach((a: any, i: number) => { if (c.params[i] && root(a) === pname && a.type === 'Identifier' && pushes(c, c.params[i].name)) hit = true; }); }
      for (const k in n) if (k !== '__sl') w(n[k]);
    };
    w(d.body); pushScan.delete(d.name);
    return hit;
  }
  const isMut = (name: string) => { let x = name; for (let i = 0; i < 5 && alias.has(x); i++) { if (mutated.has(x)) return true; x = alias.get(x)!; } return mutated.has(x); };
  const getV = (n: string) => vt.get(isGlobal(n) ? '$main::' + n : scope + '::' + n);
  const setV = (n: string, t: T) => {
    const gk = isGlobal(n) ? '$main::' + n : scope + '::' + n;
    if (globalNames.has(n) && gk.startsWith('$main::') && (t.k === 'vec' || t.k === 'struct' || t.k === 'tuple' || (t.k === 'opt' && !(t.el === null || t.el.k === 'tarr'))) && !(safeGlobals.has(n) && (t.k === 'vec' || (t.k === 'opt' && t.el && (t.el.k === 'struct' || t.el.k === 'vec'))))) t = AN;
    const old = getV(n);
    if (!old) { vt.set(gk, t); changed = true; return t; }
    if (old.k === 'lam' || t.k === 'lam') { vt.set(gk, t); return t; }
    const u = unify(old, t);
    if (!u) { err(`variable '${n}' cambia de tipo ${rt(old)} -> ${rt(t)} (renómbrala: ${n}_v1)`); CONFLICT = n; return old; }
    if (rt(u) !== rt(old)) { vt.set(gk, u); changed = true; return u; }
    return old;
  };
  const isDecl = (n: string) => declared.some(s => s.has(n));
  const bigLit = (bi: bigint): R => {
    if (bi > (1n << 127n) - 1n || bi < -(1n << 127n)) {
      if (bi > (1n << 255n) - 1n || bi < -(1n << 255n)) { err(`literal fuera del rango de 256 bits (≈77 dígitos): ${String(bi).slice(0, 20)}…`); return { t: B, c: '0_i128' }; }
      if (!WIDE) { WIDE = true; changed = true; }
    }
    return { t: B, c: !WIDE ? `${bi}_i128` : bi <= (1n << 127n) - 1n && bi >= -(1n << 127n) ? `I256::new(${bi})` : `I256::from_str_radix("${bi}", 10).unwrap()` };
  };
  const conv = (c: string, from: T, to: T): string => {
    if (to.k === 'any' && from.k !== 'any') return toAny(c, from);
    if (from.k === 'any' && to.k === 'tarr') { err('valor Any usado como array tipado (se copiaría y perdería el alias): usa el camino clásico'); return c; }
    if (from.k === 'any' && to.k !== 'any') {
      usesAny = true; anyAt(`valor Any usado como ${to.k} (el tipo no se dedujo)`);
      if (to.k === 'bool') return `spork_truthy(&${c})`;
      if (to.k === 'float') return `spork_to_num(&${c})`;
      if (to.k === 'int') return `(spork_to_num(&${c}) as i64)`;
      if (to.k === 'str') return `spork_to_str(&${c})`;
    }
    if (to.k === 'opt') {
      if (from.k === 'opt') return from.el === null ? 'None' : c;
      return to.el ? `Some(${conv(c, from, to.el)})` : `Some(${c})`;
    }
    if (from.k === 'vec' && to.k === 'vec' && from.el && to.el && !same(from.el, to.el) && (to.el.k === 'opt' || to.el.k === 'any' || (num(from.el) && num(to.el))))
      return `${recvF(c)}.iter().cloned().map(|e| ${unp(conv('e', from.el, to.el))}).collect::<Vec<${rt(to.el)}>>()`;
    if (num(from) && num(to) && !same(from, to)) {
      const m = /^(-?\d+)_i(?:64|128)$/.exec(c);
      if (WIDE && (from.k === 'big' || to.k === 'big')) {
        if (to.k === 'big') return m ? `I256::new(${m[1]})` : from.k === 'float' ? `I256::new(${c} as i128)` : `I256::from(${unp(c)})`;
        return `${recv(c)}.as_${to.k === 'float' ? 'f64' : 'i64'}()`;
      }
      if (m) return to.k === 'float' ? `${m[1]}.0_f64` : `${m[1]}_i128`;
      return `(${atom(c) ? c : `(${unp(c)})`} as ${rt(to)})`;
    }
    return c;
  };

  const setRet = (fn: string, t: T) => {
    const old = retT.get(fn);
    if (!old) { retT.set(fn, t); changed = true; return; }
    const u = unify(old, t);
    if (!u) { err(`'${fn}' devuelve tipos distintos: ${rt(old)} y ${rt(t)}`); return; }
    if (rt(u) !== rt(old)) { retT.set(fn, u); changed = true; }
  };
  const fmtJ = (t: T, c: string): string => `${c}.iter().map(|x| ${!t.el ? 'String::new()' : t.el.k === 'str' ? `format!("'{}'", x)` : t.el.k === 'vec' || t.el.k === 'opt' ? fmtv(t.el, 'x') : t.el.k === 'tuple' ? 'format!("{:?}", x)' : 'x.to_string()'}).collect::<Vec<String>>().join(", ")`;
  /** trozo de plantilla + argumentos para println!/format! (sin format! anidado) */
  const fmtp = (t: T, c: string): { f: string, a: string } => t.k === 'tuple' ? { f: '{:?}', a: c } : t.k === 'vec' ? { f: '[ {} ]', a: fmtJ(t, c) } : { f: '{}', a: fmtv(t, c) };
  const fmtv = (t: T, c: string): string => t.k === 'opt'
    ? `match &${c} { Some(v) => ${!t.el ? 'String::new()' : t.el.k === 'vec' || t.el.k === 'opt' ? fmtv(t.el, 'v') : t.el.k === 'str' ? 'v.clone()' : t.el.k === 'tuple' ? 'format!("{:?}", v)' : 'v.to_string()'}, None => String::from("null") }`
    : t.k === 'any' ? `spork_str(&${c})`
    : t.k === 'struct' && /^Hash/.test((t as any).n) ? `spork_to_str(&${toAny(c, t)})`
    : t.k === 'tuple' ? `format!("{:?}", ${c})`
    : t.k !== 'vec' ? c
    : `format!("[ {} ]", ${fmtJ(t, c)})`;
  type R = { t: T, c: string };
  let usesAny = false;
  const placeC = (c: string) => /^[A-Za-z_][\w]*(\.[\w]+|\[[^\]]*\])*$/.test(c);
  const toAny = (c: string, t: T): string => {
    usesAny = true; anyAt(`conversión ${rt(t)} → Any`);
    const cl = (x: string) => placeC(x) ? `${x}.clone()` : x;
    switch (t.k) {
      case 'any': return cl(c);
      case 'int': case 'float': return `Any::Num((${unp(c)}) as f64)`;
      case 'big': return `Any::BigInt((${unp(c)}) as i128)`;
      case 'str': return `Any::Str(${cl(c)})`;
      case 'bool': return `Any::Bool(${unp(c)})`;
      case 'unit': return 'Any::Nil';
      case 'lam': return lamAny(t as any);
      case 'struct': { const fs = structs.get(t.n); if (!fs) { err(`struct ${t.n} no convertible a Any`); return 'Any::Nil'; } return `{ let __s = ${placeC(c) ? c + '.clone()' : c}; Any::Hash(Rc::new(RefCell::new(SporkHash::from([${fs.map(f => `("${f.name}".to_string(), ${toAny(`__s.${f.name}`, f.t)})`).join(', ')}])))) }`; }
      case 'vec': if (!t.el) return 'Any::Array(Rc::new(RefCell::new(Vec::new())))'; return `Any::Array(Rc::new(RefCell::new(${recvF(c)}.iter().map(|e| ${t.el ? toAny(['int','float','bool','big'].includes(t.el.k) ? '(*e)' : 'e', t.el) : 'Any::Nil'}).collect::<Vec<Any>>())))`;
      case 'opt': if (!t.el) return 'Any::Nil'; return `match ${cl(c)} { Some(v) => ${t.el ? toAny('v', t.el) : 'Any::Nil'}, None => Any::Nil }`;
      case 'tuple': { const tt = t as any; return `{ let __t = ${placeC(c) ? c + '.clone()' : c}; Any::Array(Rc::new(RefCell::new(vec![${tt.els.map((e: T, i: number) => toAny(`__t.${i}`, e)).join(', ')}]))) }`; }
      case 'tarr': return `{ let __t = ${unp(c)}.clone(); let __v: Vec<Any> = __t.borrow().iter().map(|__x| Any::Num(*__x as f64)).collect(); Any::Array(Rc::new(RefCell::new(__v))) }`;   // copia: el código dinámico ve los valores, no comparte el buffer
      default: err(`valor ${rt(t)} no convertible a Any`); return 'Any::Nil';
    }
  };
  const anyR = (c: string): R => { usesAny = true; anyAt(`operación dinámica: ${(c.match(/^[A-Za-z_][\w:]*/)?.[0]) ?? c.slice(0, 24)}`); return { t: AN, c }; };
  const argA = (r: R) => `&${toAny(r.c, r.t)}`;
  const litText = (v: string) => (v[0] === "'" ? v.slice(1, -1).replace(/\\'/g, "'").replace(/"/g, '\\"') : v.slice(1, -1)).replace(/\{/g, '{{').replace(/\}/g, '}}');
  /** plantilla + argumentos de un valor a imprimir: textos literales y concatenaciones se funden en la plantilla */
  function partsOf(a: any): { f: string, a: string[] } {
    if (a.type === 'InterpolatedString') return interp(a);
    if (a.type === 'Literal' && /^["']/.test(String(a.value))) return { f: litText(String(a.value)), a: [] };
    if (a.type === 'BinaryOp' && (a.op === '+' || a.op === 'strcat')) {
      const l = ex(a.left), r = ex(a.right);
      if (l.t.k === 'str' || r.t.k === 'str') { const x = partsOf(a.left), y = partsOf(a.right); return { f: x.f + y.f, a: [...x.a, ...y.a] }; }
    }
    const r = ex(a), q = fmtp(r.t, r.c);
    return { f: q.f, a: [unp(q.a)] };
  }
  function interp(n: any): { f: string, a: string[] } {
    let f = '', a: string[] = [];
    for (const sp of n.spans) {
      if (sp.kind === 'text') f += sp.raw.replace(/\{/g, '{{').replace(/\}/g, '}}');
      else { const e = ex(sp.node), p = fmtp(e.t, e.c); f += p.f; a.push(unp(p.a)); }
    }
    return { f, a };
  }
  let exDepth = 0, stmtDepth = -9;
  function ex(n: any): R { exDepth++; try { return ex0(n); } finally { exDepth--; } }
  function ex0(n: any): R {
    switch (n.type) {
      case 'Literal': {
        const v = n.value;
        if (/^-?\d+n$/.test(v)) return bigLit(BigInt(v.slice(0, -1)));
        if (/^0b[01]+$/i.test(v)) return { t: I, c: `${v}_i64` };
        if (/^-?\d+$/.test(v)) {
          const bi = BigInt(v);
          if (bi > 9223372036854775807n || bi < -9223372036854775808n) return bigLit(bi);
          return { t: I, c: `${v}_i64` };
        }
        if (/^-?\d*\.\d+(e-?\d+)?$/i.test(v)) return { t: F, c: v.includes('.') ? `${v}_f64` : `${v}.0_f64` };
        if (v === 'null' || v === 'nil') return { t: { k: 'opt', el: null }, c: 'None' };
        if (v === 'true' || v === 'false') return { t: BO, c: v };
        if (v[0] === "'" && v.length >= 2) return { t: S, c: `String::from("${v.slice(1, -1).replace(/\\'/g, "'").replace(/"/g, '\\"')}")` };
        if (v[0] === '"') return { t: S, c: `String::from(${v})` };
        err(`literal no soportado: ${v}`); return { t: U, c: '()' };
      }
      case 'CellGet': { const t0 = getV(n.name) ?? AN; usedV.add(kv(n.name)); return { t: t0, c: cellCopy(t0) ? `${dn(n.name)}.get()` : `${dn(n.name)}.borrow().clone()` }; }
      case 'Identifier': {
        if (n.name === '_') { const t0 = getV('_'); if (t0) { usedV.add(kv('_')); return { t: t0, c: '__u' }; } }
        if (n.name === '__main__' && !getV('__main__')) return { t: BO, c: 'true' };
        if (n.name === 'PI' && !getV('PI')) return { t: F, c: 'std::f64::consts::PI' };
        if ((n.name === 'NAN' || n.name === 'NaN') && !getV(n.name) && !fnDefs.has(n.name)) return { t: F, c: 'f64::NAN' };
        if ((n.name === 'INFINITY' || n.name === 'Infinity' || n.name === 'INF') && !getV(n.name) && !fnDefs.has(n.name)) return { t: F, c: 'f64::INFINITY' };
        if (n.name === 'E' && !getV('E') && !fnDefs.has('E')) return { t: F, c: 'std::f64::consts::E' };
        if (n.name === 'TAU' && !getV('TAU') && !fnDefs.has('TAU')) return { t: F, c: 'std::f64::consts::TAU' };
        if (!getV(n.name) && fnDefs.has(n.name)) {
          const d = fnDefs.get(n.name);
          const ps = (d.params ?? []).map((q: any) => ({ ...q }));
          if (ps.some((q: any) => q.kwargs)) { err(`función '${n.name}' con **kwargs usada como valor: no soportado en el camino tipado`); return { t: U, c: '()' }; }
          const synth = { type: 'Lambda', params: ps, body: [{ type: 'Call', name: n.name, isMethod: false, args: ps.map((q: any) => q.splat ? { type: 'Spread', argument: { type: 'Identifier', name: q.name } } : { type: 'Identifier', name: q.name }) }] };
          return { t: { k: 'lam', node: synth, id: -1, caps: [] } as any, c: '' };
        }
        if (NARROW.has(n.name) && getV(n.name)?.k === 'opt' && (getV(n.name) as any).el) { const ot = getV(n.name) as any; const base = isGlobal(n.name) ? gread(n.name) : (usedV.add(kv(n.name)), n.name); return { t: ot.el, c: copyT(ot.el) ? `${base}.unwrap()` : `${base}.clone().unwrap()` }; }
        if (isGlobal(n.name) && getV(n.name)) { const gt = getV(n.name)!; return { t: gt, c: gread(n.name) }; }
        const t = getV(n.name); if (!t) { if (!declaredNames.has(n.name) && !fnDefs.has(n.name)) return anyR('Any::Nil'); err(`variable '${n.name}' sin tipo`); return { t: U, c: n.name }; }
        usedV.add(kv(n.name));
        if (!isDecl(n.name)) { const h = hoists.get(scope) ?? new Set(); if (!h.has(n.name)) { h.add(n.name); hoists.set(scope, h); changed = true; } }
        return { t, c: n.name };
      }
      case 'UnaryOp': { const a = ex(n.argument); if (a.t.k === 'any') return n.op === '-' ? { t: F, c: `(-spork_to_num(&${a.c}))` } : { t: BO, c: `(!spork_truthy(&${a.c}))` }; const x = atom(a.c) ? a.c : `(${unp(a.c)})`; return n.op === '-' ? { t: a.t, c: `-${x}` } : { t: BO, c: `!${x}` }; }
      case 'IfStatement': {
        const t = ex(n.test); if (t.t.k === 'any') t.c = conv(t.c, t.t, BO);
        const bv = blockVal;
        const a = withN(n.test, () => bv(n.consequent)), b = n.alternate ? bv(n.alternate) : null;
        if (!b || a.r.t.k === 'unit' || b.r.t.k === 'unit') {
          const ca = a.r.t.k === 'unit' && a.r.c === '()' ? a.pre : `${a.pre}${a.r.c};`;
          return { t: U, c: `if ${unp(t.c)} { ${ca} }${b ? ` else { ${b.r.t.k === 'unit' && b.r.c === '()' ? b.pre : `${b.pre}${b.r.c};`} }` : ''}` };
        }
        const w = num(a.r.t) && num(b.r.t) ? wider(a.r.t, b.r.t) : (unify(a.r.t, b.r.t) ?? AN);
        return { t: w, c: `(if ${unp(t.c)} { ${a.pre}${unp(conv(a.r.c, a.r.t, w))} } else { ${b.pre}${unp(conv(b.r.c, b.r.t, w))} })` };
      }
      case 'BeginRescue': {
        usesPanic = true;
        const a = blockVal(n.body);
        declared.push(new Set());
        let rv = '';
        if (n.rescueVar) { setV(n.rescueVar, S); declared[declared.length - 1].add(n.rescueVar); rv = `let ${dn(n.rescueVar)}: String = __panic_msg(__e); `; }
        const b = blockVal(n.rescue);
        declared.pop();
        if (a.r.t.k === 'unit' || b.r.t.k === 'unit') {
          const ca = a.r.t.k === 'unit' && a.r.c === '()' ? a.pre : `${a.pre}${a.r.c};`, cb = b.r.t.k === 'unit' && b.r.c === '()' ? b.pre : `${b.pre}${b.r.c};`;
          return { t: U, c: `if let Err(__e) = __try(|| { ${ca} }) { ${rv}${cb} }` };
        }
        const w = num(a.r.t) && num(b.r.t) ? wider(a.r.t, b.r.t) : (unify(a.r.t, b.r.t) ?? AN);
        return { t: w, c: `(match __try(|| -> ${rt(w)} { ${a.pre}${unp(conv(a.r.c, a.r.t, w))} }) { Ok(__v) => __v, Err(__e) => { ${rv}${b.pre}${unp(conv(b.r.c, b.r.t, w))} } })` };
      }
      case 'Ternary': {
        const t = ex(n.test), a = withN(n.test, () => ex(n.consequent)), b = ex(n.alternate); if (t.t.k === 'any') t.c = conv(t.c, t.t, BO);
        const w = num(a.t) && num(b.t) ? wider(a.t, b.t) : a.t;
        return { t: w, c: `(if ${unp(t.c)} { ${unp(conv(a.c, a.t, w))} } else { ${unp(conv(b.c, b.t, w))} })` };
      }
      case 'BinaryOp': {
        const l = ex(n.left), r = ex(n.right);
        if (n.op === '??') {
          if (l.t.k !== 'opt') return l;
          const el = l.t.el ?? r.t; const w = num(el) && num(r.t) ? wider(el, r.t) : el;
          return { t: w, c: `${l.c}.map(|__x| ${conv('__x', el, w)}).unwrap_or(${conv(r.c, r.t, w)})` };
        }
        if ((n.op === '==' || n.op === '!=') && (isNullLit(n.right) || isNullLit(n.left))) {
          const o = isNullLit(n.right) ? l : r;
          if (o.t.k === 'opt') return { t: BO, c: `${o.c}.${n.op === '==' ? 'is_none' : 'is_some'}()` };
          if (o.t.k === 'any') return { t: BO, c: `${n.op === '!=' ? '!' : ''}matches!(${o.c}, Any::Nil)` };
          return { t: BO, c: n.op === '==' ? 'false' : 'true' };
        }
        if (['and', 'or', '&&', '||'].includes(n.op) && (l.t.k === 'any' || r.t.k === 'any')) {
          const lb = conv(l.c, l.t, BO), rb = conv(r.c, r.t, BO);
          return { t: BO, c: `(${lb} ${n.op === 'and' ? '&&' : n.op === 'or' ? '||' : n.op} ${rb})` };
        }
        const PREC: Record<string, number> = { or: 1, '||': 1, and: 2, '&&': 2, '==': 3, '!=': 3, '<': 3, '>': 3, '<=': 3, '>=': 3, '+': 5, '-': 5, strcat: 5, '*': 6, '/': 6, '%': 6 };
        const cp = (x: any) => x.type === 'BinaryOp' ? (['//', '**', '??'].includes(x.op) || isNullLit(x.left) || isNullLit(x.right) ? 99 : x.op === '+' && false ? 99 : PREC[x.op] ?? 0) : 99;
        const pp = PREC[n.op] ?? 0;
        // un '+' de textos se emite como format!(...): es atómico
        const isStrCat = (x: any, e: R) => x.type === 'BinaryOp' && (x.op === '+' || x.op === 'strcat') && e.t.k === 'str';
        if (n.left.type === 'BinaryOp' && !isStrCat(n.left, l) && cp(n.left) < pp) l.c = `(${l.c})`;
        if (n.right.type === 'BinaryOp' && !isStrCat(n.right, r) && cp(n.right) <= pp) r.c = `(${r.c})`;
        // x >= a and x < b  →  (a..b).contains(&x)
        if ((n.op === 'and' || n.op === '&&') && n.left.type === 'BinaryOp' && n.right.type === 'BinaryOp' && n.left.op === '>=' && (n.right.op === '<' || n.right.op === '<=')
            && n.left.left.type === 'Identifier' && n.right.left.type === 'Identifier' && n.left.left.name === n.right.left.name) {
          const x = ex(n.left.left), lo = ex(n.left.right), hi = ex(n.right.right);
          if (num(x.t) && num(lo.t) && num(hi.t) && same(x.t, lo.t) && same(x.t, hi.t))
            return { t: BO, c: `(${recv(unp(lo.c))}${n.right.op === '<' ? '..' : '..='}${recv(unp(hi.c))}).contains(&${x.c})` };
        }
        let op = n.op === 'or' ? '||' : n.op === 'and' ? '&&' : n.op === 'strcat' ? '+' : n.op === '//' ? '//' : n.op;
        if (op === '//' && num(l.t) && num(r.t)) { const w = wider(l.t, r.t); return w.k === 'float' ? { t: F, c: `(${conv(l.c, l.t, F)} / ${conv(r.c, r.t, F)}).floor()` } : { t: w, c: `${recv(conv(l.c, l.t, w))}.div_euclid(${unp(conv(r.c, r.t, w))})` }; }
        if (op === '**' && num(l.t) && num(r.t)) {
          if (l.t.k === 'int' && r.t.k === 'int') return { t: I, c: `${recv(l.c)}.pow(${cast(r.c, 'u32')})` };
          return { t: F, c: `${recv(conv(l.c, l.t, F))}.powf(${unp(conv(r.c, r.t, F))})` };
        }
        if (op === '>>>' && num(l.t) && num(r.t)) return { t: I, c: `((${cast(conv(l.c, l.t, I), 'u32')} >> (${cast(conv(r.c, r.t, I), 'u32')} & 31)) as i64)` };   // desplazamiento lógico de 32 bits (como JS)
        if ((op === '==' || op === '!=') && (l.t.k === 'opt') !== (r.t.k === 'opt')) {
          const [o, x] = l.t.k === 'opt' ? [l, r] : [r, l];
          const el = (o.t as any).el ?? x.t;
          const sx = x.t.k === 'str' ? `Some(${recv(x.c)}.to_string())` : `Some(${conv(x.c, x.t, el)})`;
          return { t: BO, c: l.t.k === 'opt' ? `${o.c} ${op} ${sx}` : `${sx} ${op} ${o.c}` };
        }
        if (['<', '>', '<=', '>=', '==', '!='].includes(op)) {
          if (num(l.t) && num(r.t)) { const w = wider(l.t, r.t); return { t: BO, c: `${conv(l.c, l.t, w)} ${op} ${conv(r.c, r.t, w)}` }; }
          if (l.t.k === 'any' || r.t.k === 'any') { const a2 = `&${toAny(l.c, l.t)}, &${toAny(r.c, r.t)}`; const cm: Record<string, string> = { '==': `spork_eq(${a2})`, '!=': `!spork_eq(${a2})`, '<': `spork_cmp(${a2}) == std::cmp::Ordering::Less`, '>': `spork_cmp(${a2}) == std::cmp::Ordering::Greater`, '<=': `spork_cmp(${a2}) != std::cmp::Ordering::Greater`, '>=': `spork_cmp(${a2}) != std::cmp::Ordering::Less` }; return { t: BO, c: `(${cm[op]})` }; }
          if ((op === '==' || op === '!=') && l.t.k === 'str' && r.t.k === 'str') {
            const emp = (c: string) => c === 'String::new()' || c === 'String::from("")';
            if (emp(r.c) || emp(l.c)) return { t: BO, c: `${op === '!=' ? '!' : ''}${recv(emp(r.c) ? l.c : r.c)}.is_empty()` };
          }
          const sl = (c: string) => /^String::from\("(?:[^"\\]|\\.)*"\)$/.test(c) ? c.slice(13, -1) : c;
          return { t: BO, c: `${l.t.k === 'str' && r.t.k === 'str' ? sl(l.c) : l.c} ${op} ${l.t.k === 'str' && r.t.k === 'str' ? sl(r.c) : r.c}` };
        }
        if (op === '||' && l.t.k === 'opt' && r.t.k !== 'opt') {   // valor opcional `or` por defecto
          const el = l.t.el ?? r.t; const w = num(el) && num(r.t) ? wider(el, r.t) : el;
          return { t: w, c: `${recv(l.c)}.map(|__x| ${conv('__x', el, w)}).unwrap_or(${unp(conv(r.c, r.t, w))})`.replace(/\.map\(\|__x\| __x\)/, '') };
        }
        if (op === '||' || op === '&&') return { t: BO, c: `${l.c} ${op} ${r.c}` };
        if (op === '/' && num(l.t) && num(r.t)) return { t: F, c: `${conv(l.c, l.t, F)} / ${conv(r.c, r.t, F)}` };
        if (op === '%' && num(l.t) && num(r.t) && wider(l.t, r.t).k === 'float') {   // camino rápido: enteros en f64 -> resto entero
          const lc = conv(l.c, l.t, F), rc = conv(r.c, r.t, F);
          return { t: F, c: `{ let __a: f64 = ${lc}; let __b: f64 = ${rc}; if __a.abs() < 9e15 && __b.abs() < 9e15 && __b != 0.0 && __a == (__a as i64) as f64 && __b == (__b as i64) as f64 { ((__a as i64) % (__b as i64)) as f64 } else { __a % __b } }` };
        }
        if (num(l.t) && num(r.t)) { const w = wider(l.t, r.t); return { t: w, c: `${conv(l.c, l.t, w)} ${op} ${conv(r.c, r.t, w)}` }; }
        if (op === '+' && (l.t.k === 'str' || r.t.k === 'str')) return { t: S, c: `format!("{}{}", ${l.c}, ${r.c})` };
        if (['>>', '<<', '&', '|', '^'].includes(op) && (l.t.k === 'any' || r.t.k === 'any') && (num(l.t) || l.t.k === 'any') && (num(r.t) || r.t.k === 'any')) {   // operaciones de bits con un operando dinámico: se pasa a entero
          return { t: I, c: `${recv(conv(l.c, l.t, I))} ${op} ${recv(conv(r.c, r.t, I))}` };
        }
        if (l.t.k === 'any' || r.t.k === 'any') {
          const la = toAny(l.c, l.t), ra = toAny(r.c, r.t), a2 = `&${la}, &${ra}`;
          const f: Record<string, string> = { '+': `spork_add(${la}, ${ra})`, '-': `spork_sub(${a2})`, '*': `spork_mul(${a2})`, '/': `spork_div(${a2})`, '%': `spork_mod(${a2})`, '**': `spork_pow(${a2})`, '//': `spork_floor_div(${a2})` };
          if (f[op]) return anyR(f[op]);
          const cm: Record<string, string> = { '==': `spork_eq(${a2})`, '!=': `!spork_eq(${a2})`, '<': `spork_cmp(${a2}) == std::cmp::Ordering::Less`, '>': `spork_cmp(${a2}) == std::cmp::Ordering::Greater`, '<=': `spork_cmp(${a2}) != std::cmp::Ordering::Greater`, '>=': `spork_cmp(${a2}) != std::cmp::Ordering::Less` };
          if (cm[op]) return { t: BO, c: `(${cm[op]})` };
        }
        err(l.t.k === 'opt' || r.t.k === 'opt' ? `operación ${op} sobre un valor que puede ser nil (${rt(l.t)} ${op} ${rt(r.t)}); usa «valor or por_defecto» para dar un valor por defecto` : `operación ${op} entre ${rt(l.t)} y ${rt(r.t)}`); return { t: U, c: '()' };
      }
      case 'PropAccess': {
        if (n.prop === 'dir' && n.object?.type === 'PropAccess' && n.object.prop === 'meta' && n.object.object?.type === 'Identifier' && n.object.object.name === 'import') return anyR('spork_script_dir()');
        if (isMathObj(n.object) && MATH_C[String(n.prop).toUpperCase()]) return { t: F, c: `std::f64::consts::${MATH_C[String(n.prop).toUpperCase()]}` };
        if (n.object?.type === 'Identifier' && isGlobal(n.object.name) && !NARROW.has(n.object.name)) {   // campo de un global struct / opt<struct>: se lee sin clonar el global entero
          const gt = getV(n.object.name); const st = gt?.k === 'opt' ? gt.el : gt;
          if (st && st.k === 'struct') { const f = (structs.get(st.n) ?? []).find(f => f.name === n.prop); if (f) { fieldRead.add(`${st.n}.${n.prop}`); return { t: f.t, c: `G_${n.object.name.toUpperCase()}.with(|g| g.borrow()${gt!.k === 'opt' ? '.as_ref().unwrap()' : ''}.${n.prop}.clone())` }; } }
        }
        const o = ex(n.object);
        if (o.t.k === 'opt' && o.t.el && o.t.el.k === 'struct' && !(n.prop === 'len' || n.prop === 'length')) { const f = (structs.get(o.t.el.n) ?? []).find(f => f.name === n.prop); if (f) { fieldRead.add(`${o.t.el.n}.${n.prop}`); return { t: f.t, c: `${recv(o.c)}.as_ref().unwrap().${n.prop}` }; } }   // nil.campo es un error también en JS
        if ((n.prop === 'len' || n.prop === 'length' || n.prop === 'size') && (o.t.k === 'vec' || o.t.k === 'str')) return { t: I, c: `(${recv(o.c)}.len() as i64)` };
        if ((n.prop === 'len' || n.prop === 'length' || n.prop === 'size') && o.t.k === 'tarr') return { t: I, c: `(${recv(o.c)}.borrow().len() as i64)` };
        if (o.t.k === 'struct') { const f = (structs.get(o.t.n) ?? []).find(f => f.name === n.prop); if (f) { fieldRead.add(`${o.t.n}.${n.prop}`); return { t: f.t, c: `${recv(o.c)}.${n.prop}` }; } }
        if (o.t.k === 'any') return anyR(`spork_prop(&${o.c}, "${n.prop}")`);
        if (['str', 'int', 'float', 'bool', 'vec', 'opt'].includes(o.t.k)) return anyR(`spork_prop(&${toAny(o.c, o.t)}, "${n.prop}")`);
        err(`propiedad .${n.prop} no tipable en ${rt(o.t)}`); return { t: U, c: '()' };
      }
      case 'SliceAccess': {
        const o = ex(n.object);
        const part = (x: any) => { if (!x) return 'Any::Nil'; const r = ex(x); return toAny(r.c, r.t); };
        const call0 = `spork_slice(&${toAny(o.c, o.t)}, &${part(n.from)}, &${part(n.to)}, &${part(n.step)})`;
        if (o.t.k === 'str') { usesAny = true; anyAt('método de str resuelto en tiempo de ejecución'); return { t: S, c: `spork_str(&${call0})` }; }
        return anyR(call0);
      }
      case 'IndexAccess': {
        const o = ex(n.object); let k = ex(n.key); if ((o.t.k === 'vec' || o.t.k === 'str') && k.t.k === 'any') k = { t: I, c: conv(k.c, k.t, I) };
        if ((o.t.k === 'vec' || o.t.k === 'str') && ((n.key?.type === 'Literal' && /^-\d/.test(String(n.key.value))) || (n.key?.type === 'UnaryOp' && (n.key.op === '-' || n.key.op === 'neg') && n.key.argument?.type === 'Literal'))) { err('índice negativo: usa el camino clásico'); return { t: U, c: '()' }; }
        if (o.t.k === 'tuple' && n.key.type === 'Literal' && /^\d+$/.test(String(n.key.value)) && o.t.els[Number(n.key.value)]) return { t: o.t.els[Number(n.key.value)], c: `${o.c}.${n.key.value}` };
        if (o.t.k === 'struct' && n.key.type === 'Literal' && /^["']/.test(String(n.key.value))) { const f = (structs.get(o.t.n) ?? []).find(f => f.name === String(n.key.value).slice(1, -1)); if (f) { fieldRead.add(`${o.t.n}.${f.name}`); return { t: f.t, c: `${recv(o.c)}.${f.name}` }; } }
        if (o.t.k === 'tarr') { if (k.t.k === 'any') k = { t: I, c: conv(k.c, k.t, I) }; if (n.key?.type === 'Literal' && /^-/.test(String(n.key.value))) { err('índice negativo en array tipado: usa el camino clásico'); return { t: U, c: '()' }; } return { t: o.t.e === 'u8' ? I : F, c: o.t.e === 'f64' ? `${recv(o.c)}.borrow().get(${cast(k.c, 'usize')}).copied().unwrap_or(f64::NAN)` : o.t.e === 'u8' ? `${recv(o.c)}.borrow().get(${cast(k.c, 'usize')}).map_or(0_i64, |__x| *__x as i64)` : `${recv(o.c)}.borrow().get(${cast(k.c, 'usize')}).map_or(f64::NAN, |__x| *__x as f64)` }; }   // fuera de rango: como JS (undefined → NaN; en u8 entero, 0)
        if (o.t.k === 'vec' && o.t.el) return { t: o.t.el, c: `${recv(o.c)}[${cast(k.c, 'usize')}]` };
        if (o.t.k === 'str') return { t: S, c: `${recv(o.c)}.chars().nth(${cast(k.c, 'usize')}).map(|c| c.to_string()).unwrap_or_default()` };
        if (o.t.k === 'any') {
          if (n.key?.type === 'Literal' && /^["'][A-Za-z]+_["']$/.test(String(n.key.value)) && KW.has(String(n.key.value).slice(1, -2))) k = ex({ ...n.key, value: String(n.key.value).slice(0, -2) + String(n.key.value).slice(-1) });
          return anyR(`spork_index(&${o.c}, ${argA(k)})`);
        }
        err(`índice sobre ${rt(o.t)}`); return { t: U, c: '()' };
      }
      case 'ArrayLiteral': {
        if (n._dyn && !n.elements.some((e: any) => e.type === 'Spread')) { const es0 = n.elements.map(ex); usesAny = true; anyAt('array literal de tipos mezclados'); return { t: AN, c: `Any::Array(Rc::new(RefCell::new(vec![${es0.map((e: R) => toAny(e.c, e.t)).join(', ')}])))` }; }
        if (n.elements.length === 0) return { t: { k: 'vec', el: null }, c: 'Vec::new()' };
        if (n.elements.some((e: any) => e.type === 'Spread')) {
          const parts = n.elements.map((e: any) => e.type === 'Spread' ? { sp: true, r: ex(e.argument), nd: e.argument } : { sp: false, r: ex(e), nd: e });
          let u: T | null = null; let bad = false;
          for (const q of parts) { const et = q.sp ? (q.r.t.k === 'vec' ? q.r.t.el : null) : q.r.t; if (!et) { bad = true; break; } u = u ? unify(u, et) : et; }
          if (bad || !u) { err('spread sobre un valor sin tipo de elemento'); return { t: U, c: '()' }; }
          const body = parts.map((q: any) => q.sp ? `__v.extend(${recv(q.r.c)}.iter().cloned());` : `__v.push(${unp(conv(val(q.nd, q.r), q.r.t, u!))});`).join(' ');
          return { t: { k: 'vec', el: u }, c: `{ let mut __v: Vec<${rt(u)}> = Vec::new(); ${body} __v }` };
        }
        const es = n.elements.map(ex);
        let u: T | null = es[0].t;
        for (const e of es.slice(1)) { u = u ? unify(u, e.t) : null; }
        if (!u) { if (es.some((e: R) => e.t.k === 'lam' || e.t.k === 'struct' || e.t.k === 'tuple')) { err(`array con tipos mezclados: ${[...new Set(es.map((e: R) => rt(e.t)))].join(' y ')} (usa una tupla o un struct)`); return { t: { k: 'vec', el: es[0].t }, c: 'Vec::new()' }; }
          usesAny = true; anyAt(`array de tipos mezclados: ${[...new Set(es.map((e: R) => rt(e.t)))].join(' y ')}`); return { t: AN, c: `Any::Array(Rc::new(RefCell::new(vec![${es.map((e: R) => toAny(e.c, e.t)).join(', ')}])))` }; }
        return { t: { k: 'vec', el: u }, c: `vec![${es.map((e: R, i: number) => conv(val(n.elements[i], e), e.t, u!)).join(', ')}]` };
      }
      case 'TupleLiteral': { const es = n.elements.map(ex); return { t: { k: 'tuple', els: es.map((e: R) => e.t) }, c: `(${es.map((e: R, i: number) => val(n.elements[i], e)).join(', ')}${es.length === 1 ? ',' : ''})` }; }
      case 'KwargsSpread': return ex(n.argument);
      case 'Lambda': {
        const id = lamIds.get(n) ?? (lamIds.set(n, lamIds.size + 1), lamIds.size);
        const own = new Set<string>((n.params ?? []).map((p: any) => p.name)); const loc = new Set<string>(), used = new Set<string>(), wr = new Set<string>();
        const walk = (x: any) => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(walk); return; }
          if (x.type === 'Identifier' || x.type === 'CellGet' || x.type === 'CellSet') used.add(x.name);
          if (x.type === 'LocalVar' || x.type === 'TypedAssign') loc.add(x.name);
          if (x.type === 'Assign' || x.type === 'CompoundAssign') wr.add(x.name);
          if (x.type === 'Lambda') (x.params ?? []).forEach((q: any) => own.add(q.name));
          for (const k of Object.keys(x)) if (k !== '__sl') walk(x[k]); };
        walk(n.body);
        const caps: { name: string, t: T }[] = [];
        for (const nm of used) { if (own.has(nm) || loc.has(nm) || isGlobal(nm)) continue; const vt0 = getV(nm); if (vt0 && vt0.k !== 'lam') caps.push({ name: nm, t: vt0 }); }
        for (const nm of wr) if (!own.has(nm) && !loc.has(nm) && getV(nm) && getV(nm)!.k !== 'lam' && !caps.some(c => c.name === nm)) caps.push({ name: nm, t: getV(nm)! });
        for (const c of caps) if (wr.has(c.name)) err(`la lambda modifica la variable externa '${c.name}': aún no soportado en el camino tipado (devuelve el valor o usa un array/struct)`);
        return { t: { k: 'lam', node: n, id, caps }, c: '' };
      }
      case 'InterpolatedString': {
        const { f, a } = interp(n);
        return { t: S, c: `format!("${f}"${a.map(x => ', ' + x).join('')})` };
      }
      case 'HashLiteral': {
        const ps = (n.pairs ?? []).map(([k, v]: any[]) => {
          const kn = k.type === 'Identifier' ? k.name : k.type === 'Literal' && /^["']/.test(String(k.value)) ? String(k.value).slice(1, -1) : null;
          return { kn, r: ex(v), v } as any;
        });
        if ((n as any).__union && !ps.some((p: any) => !p.kn)) {
          const un: string[] = (n as any).__union; const pfU = anonFields.get(un.join(','));
          const dflt = (t: T | undefined): string => !t ? '()' : t.k === 'int' ? '0' : t.k === 'float' ? '0.0' : t.k === 'bool' ? 'false' : t.k === 'str' ? 'String::new()' : t.k === 'vec' ? 'Vec::new()' : t.k === 'opt' ? 'None' : t.k === 'big' ? 'Default::default()' : t.k === 'tarr' ? 'std::rc::Rc::new(std::cell::RefCell::new(Vec::new()))' : '()';
          const byK = new Map<string, any>(ps.map((p: any) => [p.kn, p]));
          ps.splice(0, ps.length, ...un.map((k, i) => byK.get(k) ?? { kn: k, r: { t: pfU?.[i] ?? U, c: dflt(pfU?.[i]) }, v: null, def: true }));
        }
        if (n._dyn || ps.length === 0 || ps.some((p: any) => !p.kn || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(p.kn)) || ps.some((p: any) => p.r.t.k === 'lam')) {
          const kc = (k: any) => k.type === 'Identifier' && !getV(k.name) ? JSON.stringify(k.name) : k.type === 'Literal' && /^["']/.test(String(k.value)) ? JSON.stringify(String(k.value).slice(1, -1)) : `spork_str(${argA(ex(k))})`;
          const pairs = (n.pairs ?? []).map(([k, v]: any[], i: number) => `(${kc(k)}.to_string(), ${toAny(ps[i].r.c, ps[i].r.t)})`);
          return anyR(ps.length === 0 ? 'Any::Hash(Rc::new(RefCell::new(SporkHash::new())))' : `Any::Hash(Rc::new(RefCell::new(SporkHash::from([${pairs.join(', ')}]))))`);
        }
        const sig = ps.map((p: any) => p.kn).join(',');
        let pf = anonFields.get(sig);
        if (!pf) { pf = ps.map((p: any) => p.r.t); anonFields.set(sig, pf); }
        else ps.forEach((p: any, i: number) => {
          if (pf![i].k === 'unit' || (pf![i].k === 'opt' && pf![i].el === null)) { if (p.r.t.k !== 'unit') { pf![i] = p.r.t; changed = true; } return; }
          const u = unify(pf![i], p.r.t);
          if (!u) { err(`campo '${p.kn}' con tipos distintos en dos diccionarios: ${rt(pf![i])} y ${rt(p.r.t)}`); return; }
          if (rt(u) !== rt(pf![i])) { pf![i] = u; changed = true; }
        });
        let nm = anon.get(sig);
        if (!nm) { const base = 'Hash' + ps.map((p: any) => camel(p.kn)).join(''); nm = base; for (let k = 2; [...anon.values()].includes(nm) || structs.has(nm); k++) nm = base + k; anon.set(sig, nm); }
        structs.set(nm, ps.map((p: any, i: number) => ({ name: p.kn, t: pf![i] })));
        return { t: { k: 'struct', n: nm }, c: `${nm} { ${ps.map((p: any, i: number) => { const v = p.def ? unp(p.r.c) : unp(conv(val(p.v, p.r), p.r.t, pf![i])); return v === p.kn ? v : `${p.kn}: ${v}`; }).join(', ')} }` };
      }
      case 'Pipe': {
        const r = n.right;
        if (r.type === 'Identifier') return vecFn(r.name, n.left, []);
        if (r.type === 'Call' && !r.isMethod) return vecFn(r.name, n.left, r.args ?? []);
        err('pipe: lado derecho no soportado'); return { t: U, c: '()' };
      }
      case 'RangeOp': { const a = ex(n.from), b = ex(n.to); usesRng = true; return { t: { k: 'vec', el: I }, c: `__rng(${unp(a.c)}, ${unp(b.c)}, ${n.op === '..'}).collect::<Vec<i64>>()` }; }
      case 'Call': return call(n);
    }
    err(`nodo no soportado en expresión: ${n.type}`); return { t: U, c: '()' };
  }

  const VF = new Set(['map', 'filter', 'sort', 'sort_by', 'uniq', 'reverse_a', 'flatten', 'take', 'drop', 'first', 'last', 'sum', 'product', 'min_a', 'max_a', 'count', 'find', 'any_q', 'all_q', 'flat_map', 'chunk', 'reduce', 'join', 'compact', 'zip', 'shuffle', 'each']);
  function lamFn(lam: any, params: T[]): { ps: string, b: R } | null {
    if (lam?.type === 'Identifier' && getV(lam.name)?.k === 'lam') lam = (getV(lam.name) as any).node;
    if (lam?.type !== 'Lambda' || !lam.body || lam.body.length < 1) return null;
    const names: string[] = lam.params.length ? lam.params.map((p: any) => p.name) : ['_'];
    if (names.length !== params.length) return null;
    // `return x` final → valor de la lambda; cualquier otro `return` no se puede expandir en línea
    let lb: any[] = lam.body; const lastS = lb[lb.length - 1];
    if (lastS?.type === 'Return' && lastS.value) lb = [...lb.slice(0, -1), lastS.value];
    if (hasReturn(lb)) return null;
    names.forEach((nm, i) => vt.set(scope + '::' + nm, params[i])); declared.push(new Set(names));
    let b: R;
    if (lb.length === 1) b = ex(lb[0]);
    else {
      let pre = ''; for (const st of lb.slice(0, -1)) pre += stmt(st, '');
      const l2 = lb[lb.length - 1];
      if (!EXPR_T.has(l2.type)) { declared.pop(); return null; }
      const r = ex(l2); b = { t: r.t, c: `{ ${pre}${unp(r.c)} }` };
    }
    declared.pop();
    return { ps: names.map(nm => nm === '_' ? '__u' : `@@U:${kv(nm)}@@${nm}`).join(', '), b: { t: b.t, c: unp(b.c) } };
  }
  /** mutadores sobre un array tipado: operan sobre el Vec real (no sobre una copia Any) */
  function vecMut(name: string, vn: any, rest: any[]): R | null {
    if (!['pop', 'shift', 'unshift'].includes(name)) return null;
    const v = ex(vn); if (v.t.k !== 'vec') return null;
    if (!v.t.el) { if (name === 'unshift' && rest.length === 1) { const a = ex(rest[0]); v.t.el = a.t; changed = true; } else { err(`${name}: array sin tipo de elemento`); return { t: U, c: '()' }; } }
    markRoot(vn); const X = recv(v.c);
    if (name === 'pop') return { t: { k: 'opt', el: v.t.el }, c: `${X}.pop()` };
    if (name === 'shift') return { t: { k: 'opt', el: v.t.el }, c: `(if ${X}.is_empty() { None } else { Some(${X}.remove(0)) })` };
    if (rest.length !== 1) return null;
    const a = ex(rest[0]);
    return { t: U, c: `${X}.insert(0, ${unp(conv(val(rest[0], a), a.t, v.t.el))})` };
  }
  function vecFn(name: string, vn: any, rest: any[]): R {
    const v = ex(vn);
    // un literal vec![1, 2] usado como receptor necesita el tipo del primer elemento
    v.c = v.c.replace(/^vec!\[(-?\d+)_i64/, 'vec![$1_k64').replace(/^vec!\[(-?\d+\.\d+)_f64/, 'vec![$1_kf64');
    if (v.t.k !== 'vec' || !v.t.el) {
      if (v.t.k === 'any' || v.t.k === 'unit' || (v.t.k === 'vec' && !v.t.el) || v.t.k === 'opt') {
        const oa = v.t.k === 'unit' ? 'Any::Nil' : toAny(v.c, v.t), as = rest.map((a: any) => { const r = ex(a); return toAny(r.c, r.t); });
        const pm = RUST_PRELUDE_MAP[name];
        if (pm) return anyR(pm([oa, ...as]));
        const cm = anyMethodCall('__o', name, as);
        if (cm) return anyR(`{ let __o = ${oa}; ${cm} }`);
      }
      err(`${name}: solo sobre arrays tipados (recibe ${rt(v.t)})`); return { t: U, c: '()' };
    }
    const own = !['Identifier', 'PropAccess', 'IndexAccess'].includes(vn.type);
    if (vn.type === 'ArrayLiteral') v.c = arr(v.c);
    const el = v.t.el, E = rt(el), X = recv(v.c), cp = copyT(el);
    const IT = own ? `${X}.into_iter()` : `${X}.iter().${cp ? 'copied' : 'cloned'}()`;
    const flt = (l: { ps: string, b: R }) => cp ? `.filter(|&${l.ps}| ${l.b.c})` : `.filter(|${l.ps}| { let ${l.ps} = ${l.ps}.clone(); ${l.b.c} })`;
    const lam = (i: number, ps: T[]) => { const l = lamFn(rest[i], ps); if (!l) err(`${name}: lambda de ${ps.length} parámetro(s) y 1 expresión`); return l; };
    const arg = (i: number) => ex(rest[i]);
    switch (name) {
      case 'map': { const l = lam(0, [el]); if (!l) break; return { t: { k: 'vec', el: l.b.t }, c: `${IT}.map(|${l.ps}| ${l.b.c}).collect::<Vec<${rt(l.b.t)}>>()` }; }
      case 'filter': { const l = lam(0, [el]); if (!l) break; return { t: v.t, c: `${IT}${flt(l)}.collect::<Vec<${E}>>()` }; }
      case 'flat_map': { const l = lam(0, [el]); if (!l || l.b.t.k !== 'vec') break; return { t: l.b.t, c: `${IT}.flat_map(|${l.ps}| ${l.b.c}).collect::<Vec<${rt(l.b.t.el)}>>()` }; }
      case 'compact': { if (el.k !== 'opt' || !el.el) return v; return { t: { k: 'vec', el: el.el }, c: `${X}.iter().flatten().cloned().collect::<Vec<${rt(el.el)}>>()` }; }
      case 'sort': return { t: v.t, c: `{ let mut v = ${X}.to_vec(); ${el.k === 'float' ? 'v.sort_by(|a, b| a.total_cmp(b))' : ['int', 'big', 'str', 'bool'].includes(el.k) ? 'v.sort()' : 'v.sort_by(|a, b| a.partial_cmp(b).unwrap())'}; v }` };
      case 'sort_by': { const l = lam(0, [el]); if (!l) break; return { t: v.t, c: `{ let key = |${l.ps}: ${E}| ${l.b.c}; let mut v = ${X}.to_vec(); v.sort_by(|a, b| ${l.b.t.k === 'any' ? 'spork_cmp(&key(a.clone()), &key(b.clone()))' : 'key(a.clone()).partial_cmp(&key(b.clone())).unwrap()'}); v }` }; }
      case 'uniq': return { t: v.t, c: `{ let mut __out: Vec<${E}> = Vec::new(); for x in ${X}.iter() { if !__out.contains(x) { __out.push(${cp ? '*x' : 'x.clone()'}); } } __out }` };
      case 'reverse_a': return { t: v.t, c: `${X}.iter().rev().cloned().collect::<Vec<${E}>>()` };
      case 'flatten': { if (el.k === 'any') break; if (el.k !== 'vec') return v; return { t: el, c: `${X}.iter().flatten().cloned().collect::<Vec<${rt((el as any).el)}>>()` }; }
      case 'take': { const a = arg(0); return { t: v.t, c: `${X}.iter().take(${cast(a.c, 'usize')}).cloned().collect::<Vec<${E}>>()` }; }
      case 'drop': { const a = arg(0); return { t: v.t, c: `${X}.iter().skip(${cast(a.c, 'usize')}).cloned().collect::<Vec<${E}>>()` }; }
      case 'first': return { t: { k: 'opt', el }, c: `${X}.first().${cp ? 'copied' : 'cloned'}()` };
      case 'last': return { t: { k: 'opt', el }, c: `${X}.last().${cp ? 'copied' : 'cloned'}()` };
      case 'sum': return { t: el, c: `${IT}.sum::<${E}>()` };
      case 'product': return { t: el, c: `${IT}.product::<${E}>()` };
      case 'min_a': return { t: { k: 'opt', el }, c: `${IT}.reduce(|a, b| if b < a { b } else { a })` };
      case 'max_a': return { t: { k: 'opt', el }, c: `${IT}.reduce(|a, b| if b > a { b } else { a })` };
      case 'count': { if (!rest.length) return { t: I, c: `(${X}.len() as i64)` }; const l = lam(0, [el]); if (!l) break; return { t: I, c: `(${IT}${flt(l)}.count() as i64)` }; }
      case 'find': { const l = lam(0, [el]); if (!l) break; return { t: { k: 'opt', el }, c: `${IT}.find(|${cp ? '&' : ''}${l.ps}| ${l.b.c})` }; }
      case 'zip': {
        const o = ex(rest[0]); if (o.t.k !== 'vec' || !o.t.el) { err('zip: el argumento debe ser un array tipado'); break; }
        const oc = rest[0].type === 'ArrayLiteral' ? arr(o.c) : o.c;
        return { t: { k: 'vec', el: { k: 'tuple', els: [el, o.t.el] } }, c: `${IT}.zip(${recv(oc)}.iter().${copyT(o.t.el) ? 'copied' : 'cloned'}()).collect::<Vec<(${E}, ${rt(o.t.el)})>>()` };
      }
      case 'shuffle': { usesRand = true; return { t: v.t, c: `{ let mut v = ${X}.to_vec(); for i in (1..v.len()).rev() { let j = __rand(0, i as i64) as usize; v.swap(i, j); } v }` }; }
      case 'each': {
        const f = rest[0]; const node = f?.type === 'Identifier' && getV(f.name)?.k === 'lam' ? (getV(f.name) as any).node : f;
        if (node?.type !== 'Lambda') { err('each: se espera una lambda'); break; }
        const r = expandLam(node, [{ t: el, c: '__e' }]);
        const eachC = r.t.k === 'unit' ? `for __e in ${IT} ${r.c.replace(/ \(\) \}$/, ' }')}` : `for __e in ${IT} { let _ = ${unp(r.c)}; }`;
        // como valor (no sentencia) `each` devuelve el array original
        if (exDepth !== stmtDepth) return { t: v.t, c: `{ ${eachC}; ${X}.to_vec() }` };
        return { t: U, c: eachC };
      }
      case 'any_q': { const l = lam(0, [el]); if (!l) break; return { t: BO, c: `${IT}.any(|${l.ps}| ${l.b.c})` }; }
      case 'all_q': { const l = lam(0, [el]); if (!l) break; return { t: BO, c: `${IT}.all(|${l.ps}| ${l.b.c})` }; }
      case 'chunk': { const a = arg(0); return { t: { k: 'vec', el: v.t }, c: `${X}.chunks(${cast(a.c, 'usize')}).map(|c| c.to_vec()).collect::<Vec<Vec<${E}>>>()` }; }
      case 'reduce': { const l = lam(0, [el, el]); if (!l) break; return { t: { k: 'opt', el }, c: `${IT}.reduce(|${l.ps.split(', ')[0]}, ${l.ps.split(', ')[1]}| ${l.b.c})` }; }
      case 'join': { const a = rest.length ? arg(0) : { c: 'String::from("")' }; return { t: S, c: `${X}.iter().map(|x| x.to_string()).collect::<Vec<String>>().join(&${unp(a.c)})` }; }
      case 'tap': { const l = lam(0, [v.t]); if (!l) break; return { t: v.t, c: `{ let __tv = ${X}.to_vec(); { let ${l.ps}: ${rt(v.t)} = __tv.clone(); let _ = ${l.b.c}; } __tv }` }; }
    }
    const pm0 = RUST_PRELUDE_MAP[name];
    if (pm0) { const as0 = rest.map((a: any) => { const r = ex(a); return toAny(r.c, r.t); }); return anyR(pm0([toAny(v.c, v.t), ...as0])); }
    err(`${name}: forma no soportada sobre arrays tipados`); return { t: U, c: '()' };
  }
  const EXPR_T = new Set(['Lambda', 'CellGet', 'BinaryOp', 'Call', 'Identifier', 'Literal', 'PropAccess', 'IndexAccess', 'Ternary', 'UnaryOp', 'InterpolatedString', 'Pipe', 'ArrayLiteral', 'HashLiteral', 'TupleLiteral', 'RangeOp']);
  const hasReturn = (x: any): boolean => !x || typeof x !== 'object' ? false : Array.isArray(x) ? x.some(hasReturn) : x.type === 'Return' || Object.keys(x).some(k => k !== 'line' && hasReturn(x[k]));
  /** un campo de un hash literal anónimo recibe un valor de otro tipo: el campo pasa a Any (o al tipo unificado) */
  function widenAnon(sn: string, field: string, vt0: T, cur: T): T {
    let sig: string | null = null; for (const [k, v] of anon) if (v === sn) sig = k;
    if (sig === null) return cur;
    const pf = anonFields.get(sig); const idx = sig.split(',').indexOf(field);
    if (!pf || idx < 0) return cur;
    if (same(pf[idx], vt0)) return pf[idx];
    const u = (num(pf[idx]) && num(vt0)) ? wider(pf[idx], vt0) : (unify(pf[idx], vt0) ?? AN);
    if (rt(u) !== rt(pf[idx])) { pf[idx] = u; changed = true; }
    return pf[idx];
  }
  function blockVal(stmts: any[]): { pre: string, r: R } {
    declared.push(new Set()); let pre = ''; const last = stmts[stmts.length - 1];
    for (const st of stmts.slice(0, -1)) pre += stmt(st, '');
    let r: R;
    if (last && (EXPR_T.has(last.type) || (last.type === 'IfStatement' && last.alternate) || (last.type === 'BeginRescue' && n_isValTry(last)))) r = ex(last); else { pre += last ? stmt(last, '') : ''; r = { t: U, c: '()' }; }
    if (r.c.startsWith('(') && /^\(\s*(if|match)\b/.test(r.c) && wrapped(r.c)) r = { t: r.t, c: unp(r.c) };
    declared.pop(); return { pre, r };
  }
  const n_isValTry = (x: any) => !!(x.rescue?.length) && !x.tailRet;
  /** lambda/función anidada usada como valor dinámico: closure `Any::Func` (parámetros Any; capturas por clon) */
  /** la lambda usa variables/parámetros del ámbito actual (aunque sean otras lambdas): no se puede devolver en línea */
  function lamUsesLocal(node: any): boolean {
    const own = new Set<string>((node.params ?? []).map((q: any) => q.name)); let hit = false;
    const w = (x: any): void => { if (hit || !x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(w); return; } if (x.type === 'Lambda') (x.params ?? []).forEach((q: any) => own.add(q.name)); if (x.type === 'LocalVar' || x.type === 'TypedAssign') own.add(x.name);
      if ((x.type === 'Identifier' || x.type === 'CellGet' || x.type === 'CellSet' || (x.type === 'Call' && !x.isMethod)) && !own.has(x.name) && !isGlobal(x.name) && vt.has(scope + '::' + x.name)) hit = true; for (const k of Object.keys(x)) if (k !== '__sl') w(x[k]); };
    w(node.body); return hit;
  }
  function lamAny(t: { node: any, caps?: { name: string, t: T }[] }): string {
    usesAny = true; anyAt('closure convertida a Any (firma sin tipar)');
    const node = t.node;
    const ps: any[] = node.params?.length ? node.params : (JSON.stringify(node.body ?? []).includes('"name":"_"') ? [{ name: '_' }] : []);
    const args: R[] = ps.map((q: any, i: number) => {
      if (q.splat) return { t: AN, c: `Any::Array(Rc::new(RefCell::new(__a.iter().skip(${i}).cloned().collect::<Vec<Any>>())))` };
      let dflt = 'Any::Nil';
      if (q.defaultValue) { const d = ex(q.defaultValue); dflt = toAny(d.c, d.t); }
      return { t: AN, c: `__a.get(${i}).cloned().unwrap_or_else(|| ${dflt})` };
    });
    const sv = [...ps.map((q: any) => vt.get(scope + '::' + q.name))];
    const b = expandLam(node, args);
    ps.forEach((q: any, i: number) => { if (sv[i] === undefined) vt.delete(scope + '::' + q.name); else vt.set(scope + '::' + q.name, sv[i]!); });
    const ownN = new Set(ps.map((q: any) => q.name));
    const caps: { name: string, t: T }[] = [];
    for (const [k, v0] of vt) {
      if (!k.startsWith(scope + '::')) continue; const nm = k.slice(scope.length + 2);
      if (ownN.has(nm) || v0.k === 'lam' || isGlobal(nm) || !isDecl(nm) || !/^[A-Za-z_]\w*$/.test(nm) || nm === '_') continue;
      if (new RegExp(`(?<![\\w.])${nm}(?![\\w(])`).test(b.c)) caps.push({ name: nm, t: v0 });
    }
    for (const c of caps) if (['struct', 'vec', 'tuple'].includes(c.t.k) && isMut(c.name)) err(`la función/closure captura '${c.name}' (${rt(c.t)}) y se modifica: en Spork se comparte por referencia (camino tipado copia)`);
    const pre = caps.map(c => `let ${c.name} = ${c.name}.clone();`).join(' ');
    const ret = b.t.k === 'unit' ? `${b.c}; Any::Nil` : toAny(b.c, b.t);
    return `{ ${pre} Any::Func(Rc::new(RefCell::new(move |__a: Vec<Any>| -> Any { let _ = &__a; ${ret} }))) }`;
  }
  function expandLam(node: any, args: R[]): R {
    const names: string[] = node.params.length ? node.params.map((p: any) => p.name) : args.length ? ['_'] : [];
    if (args.length < names.length) for (let i = args.length; i < names.length; i++) { const d = node.params[i]?.defaultValue; if (d) args = [...args, ex(d)]; }
    if (names.length !== args.length) { err(`lambda espera ${names.length} argumentos`); return { t: U, c: '()' }; }
    let body: any[] = node.body; { const ls = body[body.length - 1]; if (ls?.type === 'Return' && ls.value) body = [...body.slice(0, -1), ls.value]; }
    if (hasReturn(body)) { err('lambda con return no soportada'); return { t: U, c: '()' }; }
    names.forEach((nm, i) => vt.set(scope + '::' + nm, args[i].t));
    declared.push(new Set(names));
    const last = body[body.length - 1];
    let pre = ''; for (const st of body.slice(0, -1)) pre += stmt(st, '');
    let b: R;
    if (last && (EXPR_T.has(last.type) || (last.type === 'IfStatement' && last.alternate))) b = ex(last); else { pre += last ? stmt(last, '') : ''; b = { t: U, c: '()' }; }
    // una lambda que devuelve otra lambda que usa sus parámetros: valor dinámico (Any::Func)
    if (b.t.k === 'lam' && lamUsesLocal((b.t as any).node)) b = anyR(lamAny(b.t as any));
    declared.pop();
    const lets = names.map((nm, i) => args[i].t.k === 'lam' ? '' : `let ${nm === '_' ? '__u' : dn(nm)}: ${rt(args[i].t)} = ${unp(args[i].c)};`).filter(Boolean).join(' ');
    if (b.t.k === 'unit' && b.c === '()') return { t: b.t, c: `{ ${lets ? lets + ' ' : ''}${pre.trim()} }` };
    if (!lets && !pre.trim()) return b;
    const bc = wrapped(b.c) ? unp(b.c) : b.c;
    return { t: b.t, c: `{ ${lets} ${pre}${bc} }` };
  }
  /** guarda un valor f64 en un array tipado: Float32Array redondea a f32; Uint8ClampedArray redondea (mitad a par, como JS) y recorta a 0..255 */
  const tarrStore = (f64c: string, e: 'f32' | 'f64' | 'u8'): string => e === 'f64' ? f64c : e === 'f32' ? `(${unp(f64c)}) as f32` : `(${unp(f64c)}).round_ties_even().clamp(0.0, 255.0) as u8`;
  const tarrNorm = (nm: string) => nm.toLowerCase().replace(/_/g, '');
  const TARR_CTOR: Record<string, 'f32' | 'f64' | 'u8'> = { float32array: 'f32', float64array: 'f64', uint8clampedarray: 'u8' };
  const tarrNew = (e: 'f32' | 'f64' | 'u8', body: string) => `std::rc::Rc::new(std::cell::RefCell::new(${body}))`;
  const tarrZero = (e: 'f32' | 'f64' | 'u8') => e === 'u8' ? '0_u8' : `0.0_${e}`;
  const tarrElemF = (e: 'f32' | 'f64' | 'u8', x: string) => e === 'f64' ? x : `(${x} as f64)`;
  /** Float32Array(n) / Float64Array(n) / Uint8ClampedArray(n), y métodos slice/set/fill/copyWithin sobre arrays tipados (compartidos por referencia, como en JS) */
  function tarrCall(n: any): R | null {
    const nm = tarrNorm(String(n.name ?? ''));
    if (!n.isMethod && TARR_CTOR[nm] && !fnDefs.has(n.name) && (n.args ?? []).length === 1) {
      const e = TARR_CTOR[nm], a = ex(n.args[0]);
      if (a.t.k === 'int' || a.t.k === 'float') return { t: { k: 'tarr', e }, c: tarrNew(e, `vec![${tarrZero(e)}; ${cast(conv(a.c, a.t, I), 'usize')}]`) };
      if (a.t.k === 'tarr') return { t: { k: 'tarr', e }, c: tarrNew(e, `${recv(a.c)}.borrow().iter().map(|x| ${tarrStore(tarrElemF(a.t.e, 'x'), e)}).collect::<Vec<${e}>>()`) };
      if (a.t.k === 'vec' && a.t.el && (a.t.el.k === 'int' || a.t.el.k === 'float')) return { t: { k: 'tarr', e }, c: tarrNew(e, `${recvF(a.c)}.iter().map(|x| ${tarrStore(conv('(*x)', a.t.el, F), e)}).collect::<Vec<${e}>>()`) };
      if (a.t.k === 'any') { usesAny = true; anyAt(`${n.name}(Any): tamaño o contenido dinámico`); return { t: { k: 'tarr', e }, c: tarrNew(e, `match &${a.c} { Any::Array(__v) => __v.borrow().iter().map(|x| ${tarrStore('spork_to_num(x)', e)}).collect::<Vec<${e}>>(), __o => vec![${tarrZero(e)}; spork_to_num(__o) as usize] }`) }; }
      err(`${n.name}(...) con un argumento de tipo ${rt(a.t)} no soportado en array tipado`); return { t: U, c: '()' };
    }
    if (n.isMethod && n.object && ['slice', 'set', 'fill', 'copy_within', 'copywithin'].includes(String(n.name).toLowerCase().replace(/_/g, '') === 'copywithin' ? 'copy_within' : String(n.name).toLowerCase())) {
      const o = ex(n.object); if (o.t.k !== 'tarr') return null;
      const e = o.t.e, args: R[] = (n.args ?? []).map((x: any) => ex(x));
      const ix = (r: R) => cast(conv(r.c, r.t, I), 'usize');
      const lname = String(n.name).toLowerCase().replace(/_/g, '');
      if (lname === 'slice') {
        const a = args[0] ? ix(args[0]) : '0', b = args[1] ? ix(args[1]) : '__l';
        return { t: o.t, c: `{ let __r = &${unp(o.c)}; let __s = __r.borrow(); let __l = __s.len(); let __a = (${a}).min(__l); let __b = (${b}).min(__l).max(__a); ${tarrNew(e, '__s[__a..__b].to_vec()')} }` };
      }
      if (lname === 'fill' && args.length >= 1) return { t: U, c: `{ let __v = ${tarrStore(conv(args[0].c, args[0].t, F), e)}; ${recv(o.c)}.borrow_mut().iter_mut().for_each(|x| *x = __v); }` };
      if (lname === 'set' && args.length >= 1 && args[0].t.k === 'tarr') {
        const so = args[0].t.e, off = args[1] ? ix(args[1]) : '0';
        return { t: U, c: `{ let __o = ${recv(args[0].c)}.borrow().clone(); let __r = &${unp(o.c)}; let mut __d = __r.borrow_mut(); let __f = ${off}; for (i, x) in __o.iter().enumerate() { if __f + i < __d.len() { __d[__f + i] = ${tarrStore(tarrElemF(so, '*x'), e)}; } } }` };
      }
      if (lname === 'set' && args.length >= 1 && args[0].t.k === 'vec' && args[0].t.el && (args[0].t.el.k === 'int' || args[0].t.el.k === 'float')) {
        const off = args[1] ? ix(args[1]) : '0';
        return { t: U, c: `{ let __o = ${recvF(args[0].c)}.to_vec(); let __r = &${unp(o.c)}; let mut __d = __r.borrow_mut(); let __f = ${off}; for (i, x) in __o.iter().enumerate() { if __f + i < __d.len() { __d[__f + i] = ${tarrStore(conv('(*x)', args[0].t.el, F), e)}; } } }` };
      }
      if (lname === 'copywithin' && args.length >= 2) {
        const t = ix(args[0]), s0 = ix(args[1]), e0 = args[2] ? ix(args[2]) : '__l';
        return { t: U, c: `{ let __r = &${unp(o.c)}; let mut __x = __r.borrow_mut(); let __l = __x.len(); let __s = (${s0}).min(__l); let __e = (${e0}).min(__l).max(__s); let __t = (${t}).min(__l); let __c = (__e - __s).min(__l - __t); __x.copy_within(__s..__s + __c, __t); }` };
      }
      err(`método ${n.name} sobre array tipado ${rt(o.t)} no soportado`); return { t: U, c: '()' };
    }
    return null;
  }
  /** `Math.f(...)` de JS → f64 nativo. Sin esto, `Math` (identificador no declarado) caía a una llamada dinámica sobre Nil y devolvía Nil sin avisar. */
  const isMathObj = (o: any) => o?.type === 'Identifier' && (o.name === 'Math' || o.name === 'math') && !declaredNames.has(o.name) && !fnDefs.has(o.name);   // el renombrado de identificadores deja `Math` como `math`
  const MATH_C: Record<string, string> = { PI: 'PI', E: 'E', SQRT2: 'SQRT_2', SQRT1_2: 'FRAC_1_SQRT_2', LN2: 'LN_2', LN10: 'LN_10', LOG2E: 'LOG2_E', LOG10E: 'LOG10_E' };
  function mathCall(n: any): R | null {
    const args: any[] = n.args ?? [], f: string = n.name, rs: R[] = args.map((a: any) => ex(a));
    const fl = (i: number) => recv(conv(rs[i].c, rs[i].t, F));
    const U1: Record<string, string> = { sqrt: 'sqrt', sin: 'sin', cos: 'cos', tan: 'tan', asin: 'asin', acos: 'acos', atan: 'atan', exp: 'exp', log: 'ln', log2: 'log2', log10: 'log10', cbrt: 'cbrt', floor: 'floor', ceil: 'ceil', trunc: 'trunc', sinh: 'sinh', cosh: 'cosh', tanh: 'tanh' };
    if (U1[f] && args.length === 1) return { t: F, c: `${fl(0)}.${U1[f]}()` };
    if (f === 'round' && args.length === 1) return { t: F, c: `(${fl(0)} + 0.5).floor()` };   // JS: la mitad redondea hacia +inf
    if (f === 'abs' && args.length === 1) return rs[0].t.k === 'int' ? { t: I, c: `${recv(rs[0].c)}.abs()` } : { t: F, c: `${fl(0)}.abs()` };
    if (f === 'sign' && args.length === 1) return { t: F, c: `{ let __x = ${fl(0)}; if __x > 0.0 { 1.0 } else if __x < 0.0 { -1.0 } else { __x } }` };
    if (f === 'pow' && args.length === 2) return { t: F, c: `${fl(0)}.powf(${fl(1)})` };
    if (f === 'atan2' && args.length === 2) return { t: F, c: `${fl(0)}.atan2(${fl(1)})` };
    if (f === 'hypot' && args.length === 2) return { t: F, c: `${fl(0)}.hypot(${fl(1)})` };
    if ((f === 'max' || f === 'min') && args.length >= 1) {
      if (rs.every(r => r.t.k === 'int')) return { t: I, c: rs.slice(1).reduce((acc, r) => `${recv(acc)}.${f}(${r.c})`, rs[0].c) };
      return { t: F, c: rs.slice(1).reduce((acc, _r, i) => `${recv(acc)}.${f}(${fl(i + 1)})`, fl(0)) };
    }
    return null;
  }
  function call(n: any): R {
    if (n.isMethod && isMathObj(n.object)) { const mr = mathCall(n); if (mr) return mr; }
    { const tr0 = tarrCall(n); if (tr0) return tr0; }
    // f(*arr) / f(...arr) contra una función de aridad fija: f(arr[0], arr[1], ...)
    if (!n.isMethod && !n.callee && n.name && fnDefs.has(n.name) && n.args?.length === 1 && n.args[0]?.type === 'Spread' && n.args[0].argument?.type === 'Identifier') {
      const d = fnDefs.get(n.name); const ps = d?.params ?? [];
      if (ps.length > 0 && ps.every((q: any) => !q.splat && !q.kwargs && !q.defaultValue)) return call({ ...n, args: ps.map((_: any, i: number) => ({ type: 'IndexAccess', object: n.args[0].argument, key: { type: 'Literal', value: String(i) } })) });
    }
    if (n.callee && !n.isMethod) {
      const cf = ex(n.callee);
      const as = (n.args ?? []).map((x: any) => { const r = ex(x); return toAny(r.c, r.t); });
      return anyR(`spork_call(&${toAny(cf.c, cf.t)}, vec![${as.join(', ')}])`);
    }
    if (n.isMethod) {
      const o = ex(n.object);
      if ((n.name === 'push' || n.name === 'append') && o.t.k === 'vec') {
        const a = ex(n.args[0]);
        if (!o.t.el) { o.t.el = a.t; changed = true; }
        else if (!same(o.t.el, a.t) && !(num(o.t.el) && num(a.t)) && o.t.el.k !== 'opt') { err(`push de ${rt(a.t)} en un array de ${rt(o.t.el)} (tipos mezclados)`); return { t: U, c: '()' }; }
        markRoot(n.object);
        if (n.object?.type === 'Identifier' && isGlobal(n.object.name) && getV(n.object.name)?.k === 'vec') return { t: U, c: `{ let __a = ${unp(val(n.args[0], a))}; G_${n.object.name.toUpperCase()}.with(|g| g.borrow_mut().push(__a)); }` };
        return { t: U, c: `${recv(o.c)}.push(${unp(val(n.args[0], a))})` };
      }
      if ((n.name === 'len' || n.name === 'length' || n.name === 'size') && n.args.length === 0 && (o.t.k === 'vec' || o.t.k === 'str') && !fnDefs.has(n.name)) return { t: I, c: o.t.k === 'str' ? `(${recv(o.c)}.chars().count() as i64)` : `(${recv(o.c)}.len() as i64)` };
      if (o.t.k === 'vec' && !fnDefs.has(n.name)) { const mr = vecMut(n.name, n.object, n.args); if (mr) return mr; }
      if (VF.has(n.name) && o.t.k === 'vec' && !fnDefs.has(n.name)) return vecFn(n.name, n.object, n.args);
      if (o.t.k === 'str' && !fnDefs.has(n.name)) {
        const sa = n.args.map((x: any) => ex(x));
        const A = (i: number) => `${recv(sa[i].c)}.as_str()`;
        const strOnly = sa.every((x: R) => x.t.k === 'str');
        if (strOnly) {
          if (['starts_with', 'ends_with'].includes(n.name) && sa.length === 1) return { t: BO, c: `${recv(o.c)}.${n.name}(${A(0)})` };
          if (['include?', 'includes', 'contains'].includes(n.name) && sa.length === 1) return { t: BO, c: `${recv(o.c)}.contains(${A(0)})` };
          if (n.name === 'replace' && sa.length === 2) return { t: S, c: `${recv(o.c)}.replace(${A(0)}, ${A(1)})` };
          if (n.name === 'index_of' && sa.length === 1) return { t: I, c: `${recv(o.c)}.find(${A(0)}).map(|i| i as i64).unwrap_or(-1)` };
        }
        if (sa.length === 0) {
          if (['trim', 'strip'].includes(n.name)) return { t: S, c: `${recv(o.c)}.trim().to_string()` };
          if (['upcase', 'upper', 'to_upper'].includes(n.name)) return { t: S, c: `${recv(o.c)}.to_uppercase()` };
          if (['downcase', 'lower', 'to_lower'].includes(n.name)) return { t: S, c: `${recv(o.c)}.to_lowercase()` };
          if (n.name === 'empty?' || n.name === 'is_empty') return { t: BO, c: `${recv(o.c)}.is_empty()` };
        }
      }
      if (fnDefs.has(n.name) && !(n.name === 'split') && ((d: any) => !d || ((d.params ?? []).length >= n.args.length + 1 && (d.params ?? []).filter((q: any) => !q.defaultValue && !q.splat).length <= n.args.length + 1))(fnDefs.get(n.name))) return call({ ...n, isMethod: false, args: [n.object, ...n.args] });
      if (n.name === 'split' && o.t.k === 'str' && n.args.length === 0) return { t: { k: 'vec', el: S }, c: `${recv(o.c)}.split_whitespace().map(|x| x.to_string()).collect::<Vec<String>>()` };
      if (n.name === 'split' && o.t.k === 'str' && n.args.length === 1) { const a = ex(n.args[0]); return { t: { k: 'vec', el: S }, c: `${recv(o.c)}.split(${recv(a.c)}.as_str()).map(|x| x.to_string()).collect::<Vec<String>>()` }; }
      if (fnDefs.has(n.name) && ((d: any) => !d || ((d.params ?? []).length >= n.args.length + 1 && (d.params ?? []).filter((q: any) => !q.defaultValue && !q.splat).length <= n.args.length + 1))(fnDefs.get(n.name))) return call({ ...n, isMethod: false, args: [n.object, ...n.args] });
      if (o.t.k === 'any' || o.t.k === 'int' || o.t.k === 'float' || o.t.k === 'str' || o.t.k === 'bool' || o.t.k === 'vec') {
        const oa = toAny(o.c, o.t), as = n.args.map((a: any) => toAny(...(((r: R) => [r.c, r.t] as [string, T])(ex(a)))));
        const cm = anyMethodCall('__o', n.name, as);
        if (cm) return anyR(`{ let __o = ${oa}; if matches!(spork_prop(&__o, "${n.name}"), Any::Func(_)) { spork_call(&spork_prop(&__o, "${n.name}"), vec![${as.join(', ')}]) } else { ${cm} } }`);
        const pm = RUST_PRELUDE_MAP[n.name];
        if (pm && o.t.k === 'any') return anyR(`{ let __o = ${oa}; if matches!(spork_prop(&__o, "${n.name}"), Any::Func(_)) { spork_call(&spork_prop(&__o, "${n.name}"), vec![${as.join(', ')}]) } else { ${pm(['__o', ...as])} } }`);
        if (pm) return anyR(pm([oa, ...as]));
        return anyR(`spork_call(&spork_prop(&${oa}, "${n.name}"), vec![${as.join(', ')}])`);
      }
      err(`método .${n.name} no soportado`); return { t: U, c: '()' };
    }
    if (n.name === 'p' && !n.isMethod && !fnDefs.has('p')) n = { ...n, name: 'print' };
    if (n.name === 'print' || n.name === 'puts' || n.name === 'write') {
      let args = n.args as any[]; let end = n.name === 'write' ? '' : '\\n', sep = ' ';
      const kw = args.find(a => a.type === 'HashLiteral' && a.isKwargs);
      if (kw) { args = args.filter(a => a !== kw); for (const [k, v] of kw.pairs) { const kk = String(k.value).replace(/['"]/g, ''); const vv = String(v.value ?? '').slice(1, -1); if (kk === 'end') end = vv; else if (kk === 'sep') sep = vv; } }
      // plantilla única: println!("a {} b", x), sin format! anidado
      const parts = args.map(a => partsOf(a));
      const sp = sep.replace(/\{/g, '{{').replace(/\}/g, '}}');
      const fm = parts.map(q => q.f).join(sp), av = parts.flatMap(q => q.a);
      const nl = end === '\\n';
      const tail = nl ? '' : end;
      if (nl && !fm && !av.length) return { t: U, c: 'println!()' };
      return { t: U, c: `${nl ? 'println' : 'print'}!("${fm}${tail}"${av.map(x => ', ' + x).join('')})` };
    }
    if (n.name === 'rand' && n.args.length >= 1 && n.args.length <= 2) {
      usesRand = true; const a = n.args.map(ex);
      return a.length === 1 ? { t: I, c: `__rand(0, ${recv(unp(a[0].c))} - 1)` } : { t: I, c: `__rand(${unp(a[0].c)}, ${unp(a[1].c)})` };
    }
    if (n.name === 'input' && n.args.length <= 1) { usesInput = true; const a = n.args.length ? ex(n.args[0]) : null; return { t: S, c: `__input(${a ? '&' + recv(unp(a.c)) : '""'})` }; }
    if (n.name === 'length') n = { ...n, name: 'len' };
    if ((n.name === 'exitp' || n.name === 'exit') && !n.isMethod) { const a = n.args.length ? ex(n.args[0]) : { c: '0' }; return { t: U, c: `std::process::exit(${cast(a.c, 'i32')})` }; }
    { const lv = !n.isMethod ? getV(n.name) : undefined; if (lv && lv.k === 'lam') return expandLam(lv.node, n.args.map(ex)); }
    if (n.name === 'array' && n.args.length === 1) return ex(n.args[0]);
    if (n.name === 'range' && !n.isMethod && n.args.length >= 1 && n.args.length <= 3) {
      usesRange = true; const as = n.args.map(ex); const [a, b, st] = as.length === 1 ? [{ c: '0' }, as[0]] : as;
      return { t: { k: 'vec', el: I }, c: `__range(${unp(a.c)}, ${unp(b.c)}, ${st ? unp(st.c) : '1'})` };
    }
    if (n.name === 'push' && !n.isMethod && n.args.length === 2) return call({ type: 'Call', name: 'push', isMethod: true, object: n.args[0], args: [n.args[1]] });
    if (!n.isMethod && !fnDefs.has(n.name) && ['size', 'len', 'length'].includes(n.name) && n.args.length === 1) { const a0 = ex(n.args[0]); if (a0.t.k === 'vec' || a0.t.k === 'str') return call({ ...n, isMethod: true, object: n.args[0], args: [] }); }
    if (!n.isMethod && !fnDefs.has(n.name) && n.args.length >= 1) {
      const mr = vecMut(n.name, n.args[0], n.args.slice(1)); if (mr) return mr;
      if (n.name === 'delete' && ex(n.args[0]).t.k === 'struct') { err("delete sobre un hash tipado: usa el camino clásico"); return { t: U, c: '()' }; }
    }
    if (VF.has(n.name) && !n.isMethod && n.args.length >= 1) return vecFn(n.name, n.args[0], n.args.slice(1));
    const m1: Record<string, string> = { sqrt: 'sqrt', sin: 'sin', cos: 'cos', tan: 'tan', floor: 'floor', ceil: 'ceil', round: 'round', exp: 'exp', ln: 'ln', log: 'ln' };
    if (m1[n.name] && n.args.length === 1) { const a = ex(n.args[0]); return { t: F, c: `${recv(conv(a.c, a.t, F))}.${m1[n.name]}()` }; }
    if (n.name === 'abs') { const a = ex(n.args[0]); return { t: a.t, c: `${recv(a.c)}.abs()` }; }
    if ((n.name === 'int' || n.name === 'float') && n.args.length === 1) {
      const a = ex(n.args[0]);
      if (a.t.k === 'any') return n.name === 'int' ? { t: I, c: conv(a.c, a.t, I) } : { t: F, c: conv(a.c, a.t, F) };
      if (a.t.k === 'str') return n.name === 'int' ? { t: I, c: `${recv(a.c)}.trim().parse::<i64>().unwrap_or(0)` } : { t: F, c: `${recv(a.c)}.trim().parse::<f64>().unwrap_or(0.0)` };
    }
    if (n.name === 'int') { const a = ex(n.args[0]); if (a.t.k === 'any') return { t: I, c: conv(a.c, a.t, I) }; return a.t.k === 'int' ? a : { t: I, c: `(${a.c} as i64)` }; }
    if (n.name === 'float') { const a = ex(n.args[0]); return a.t.k === 'float' ? a : { t: F, c: `(${a.c} as f64)` }; }
    if (n.name === 'len' && n.args.length === 1) { const a = ex(n.args[0]); if (a.t.k === 'any') return { t: I, c: `(spork_to_num(&spork_len(&${a.c})) as i64)` }; return { t: I, c: a.t.k === 'str' ? `(${recv(a.c)}.chars().count() as i64)` : `(${recv(a.c)}.len() as i64)` }; }
    if ((n.name === 'xml_tag' || n.name === 'xml_section') && n.args.length === 2 && !fnDefs.has(n.name)) {
      usesXml = true; const x = ex(n.args[0]), y = ex(n.args[1]);
      const xc = x.t.k === 'any' ? conv(x.c, x.t, S) : x.c, yc = y.t.k === 'any' ? conv(y.c, y.t, S) : y.c;
      return { t: S, c: `__${n.name}(${recv(xc)}.as_str(), ${recv(yc)}.as_str())` };
    }
    if (n.name === 'http_get' && n.args.length === 1 && !fnDefs.has('http_get')) {
      usesHttp = true; const x = ex(n.args[0]);
      return { t: S, c: `__http_get(${recv(x.t.k === 'any' ? conv(x.c, x.t, S) : x.c)}.as_str())` };
    }
    if (n.name === 'now') { usesNow = true; return { t: F, c: '__now()' }; }
    if (n.name === 'bigint') { const a = ex(n.args[0]); return a.t.k === 'big' ? a : { t: B, c: conv(a.c, a.t, B) }; }
    if (structs.has(n.name)) {
      const fs = structs.get(n.name)!;
      const as = n.args.map((a: any, i: number) => { const r = ex(a); return unp(conv(val(a, r), r.t, fs[i].t)); });
      return { t: { k: 'struct', n: n.name }, c: `${n.name} { ${fs.map((f, i) => as[i] === f.name ? f.name : `${f.name}: ${as[i]}`).join(', ')} }` };
    }
    if (fnDefs.has(n.name)) {
      let d = fnDefs.get(n.name);
      let argNodes: any[] = n.args.map((a: any) => a.type === 'KwargsSpread' ? a.argument : a);
      const sp = d.params.findIndex((p: any) => p.splat);
      if (sp >= 0) {
        const extra = argNodes.slice(sp);
        argNodes = [...argNodes.slice(0, sp), extra.length === 1 && extra[0].type === 'Spread' ? extra[0].argument : { type: 'ArrayLiteral', elements: extra }];
      }
      for (let i = argNodes.length; i < d.params.length; i++) if (d.params[i].defaultValue) argNodes = [...argNodes, d.params[i].defaultValue];
      let rs = argNodes.map(ex);
      {
        const valUse = (pn: string): boolean => { let hit = false; const w = (x: any) => { if (hit || !x || typeof x !== 'object') return; if (Array.isArray(x)) return x.forEach(w); if (x.type === 'Identifier' && x.name === pn) { hit = true; return; } for (const k in x) if (k !== '__sl') w(x[k]); }; w(d.body); return hit; };
        rs = rs.map((r0, i) => r0.t.k === 'lam' && d.params[i] && valUse(d.params[i].name) ? anyR(lamAny(r0.t as any)) : r0);
      }
      {
        const capAdd: { name: string, t: T }[] = [];
        for (const r0 of rs) if (r0.t.k === 'lam') for (const cp of (r0.t.caps ?? [])) if (!capAdd.some(x => x.name === cp.name)) capAdd.push(cp);
        if (capAdd.length) {
          for (const cp of capAdd) if (d.params.some((p: any) => p.name === cp.name) || writes(d.body, cp.name) || assigns(d.body, cp.name)) err(`la lambda captura '${cp.name}', que choca con una variable de '${n.name}': renombra una de las dos`);
          d = { ...d, params: [...d.params, ...capAdd.map(cp => ({ name: cp.name, __cap: true }))] };
          argNodes = [...argNodes, ...capAdd.map(cp => ({ type: 'Identifier', name: cp.name, line: n.line }))];
          rs = argNodes.map(ex);
        }
      }
      n = { ...n, args: argNodes };
      if (rs.length !== d.params.length) { err(`'${n.name}' espera ${d.params.length} argumentos`); return { t: U, c: '()' }; }
      const ptsNew: T[] = d.params.map((p: any, i: number) => {
        if (p.typeName) return ftype(p.typeName);
        const t = rs[i].t, key = n.name + '#' + i, prev = argU.get(key);
        const isNil = t.k === 'opt' && t.el === null, isTA = t.k === 'tarr' || (t.k === 'opt' && t.el?.k === 'tarr');
        if (isNil || isTA) {
          const base = (x: T | undefined): T | null => !x ? null : x.k === 'opt' ? x.el : x;
          const el = base(t) ?? base(prev);
          const sawNil = isNil || (prev?.k === 'opt') || (t.k === 'opt');
          const merged: T | undefined = el && el.k === 'tarr' ? (sawNil ? { k: 'opt', el } as T : el) : (prev ?? t);
          if (!prev || rt(prev) !== rt(merged!)) { if (prev && merged && !(prev.k === 'opt' && merged.k !== 'opt')) { argU.set(key, merged); changed = true; } else if (!prev) argU.set(key, merged!); }
          const eff = argU.get(key)!; if (eff && eff.k === 'opt' && eff.el?.k === 'tarr') return eff;
        }
        return t;
      });
      const sig = n.name + '<' + ptsNew.map(rt).join(',') + '>';
      let inst = instOf.get(sig);
      if (!inst) { inst = [...instOf.values()].some((v: any) => v.fn === n.name) ? `${n.name}_${ptsNew.map(t => rt(t).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase()).join('_')}` : n.name; instOf.set(sig, { fn: n.name, inst } as any); fnParams.set(inst, ptsNew); }
      else inst = (inst as any).inst;
      const pts = fnParams.get(inst!)!;
      if (!fnOut.has(inst!)) genFn(d, inst!);
      const m = new Set<string>(); scan(d.body, m, new Map());
      const cs = rs.map((r: R, i: number) => {
        const pt = pts[i];
        if (pt.k === 'lam') return null;
        if (pt.k === 'vec' || pt.k === 'struct') {
          const mu = m.has(d.params[i].name) || aliasMut(d, d.params[i].name);
          if (pt.k === 'struct' && copyT(pt) && !mu) return r.c;
          if (mu) markRoot(n.args[i]);
          const an = n.args[i];
          if (an.type === 'Identifier' && refParams.has(kv(an.name))) return an.name;   // ya es una referencia: se reutiliza
          if (an.type === 'ArrayLiteral' && !mu) return `&${arr(r.c)}`;
          return `&${mu ? 'mut ' : ''}${r.c}`;
        }
        return unp(conv(val(n.args[i], r), r.t, pt));
      });
      return { t: retT.get(inst!) ?? U, c: `${inst}(${cs.filter(x => x !== null).join(', ')})` };
    }
    if (!fnDefs.has(n.name) && getV(n.name)?.k === 'any') {
      const as = (n.args ?? []).map((a: any) => { const r = ex(a); return toAny(r.c, r.t); });
      return anyR(`spork_call(&${gread0(n.name)}, vec![${as.join(', ')}])`);
    }
    if (!fnDefs.has(n.name) && RUST_PRELUDE_MAP[n.name === 'type_' ? 'type_of' : n.name]) {
      const as = (n.args ?? []).map((a: any) => { const r = ex(a); return toAny(r.c, r.t); });
      return anyR(RUST_PRELUDE_MAP[n.name === 'type_' ? 'type_of' : n.name](as));
    }
    err(`llamada a '${n.name}' no soportada`); return { t: U, c: '()' };
  }
  function aliasMut(d: any, p: string) { const m = new Set<string>(), a = new Map<string, string>(); scan(d.body, m, a); for (const [k, v] of a) if (v === p && m.has(k)) return true; return false; }

  /** variables cuyo primer valor se asigna en todas las ramas de una sentencia (permiten `let x: T;` sin valor por defecto) */
  const da = (list: any[], name: string): boolean => {
    for (const s of list) {
      if (['LocalVar', 'Assign', 'TypedAssign'].includes(s.type) && s.name === name) return true;
      if (s.type === 'DestructureAssign' && s.names.includes(name)) return true;
      if (['Return', 'Break', 'Continue'].includes(s.type)) return true;
      if (s.type === 'Call' && !s.isMethod && ['exit', 'exitp'].includes(s.name)) return true;
      if (s.type === 'IfStatement' && s.alternate && da(s.consequent, name) && da(s.alternate, name)) return true;
      if (s.type === 'CaseStatement' && s.otherwise && (s.whens ?? []).every((w: any) => da(w.body, name)) && da(s.otherwise, name)) return true;
    }
    return false;
  };
  const writes = (n: any, name: string): boolean => !n || typeof n !== 'object' ? false : Array.isArray(n) ? n.some(x => writes(x, name))
    : (['LocalVar', 'Assign', 'TypedAssign', 'CompoundAssign'].includes(n.type) && n.name === name) || (n.type === 'DestructureAssign' && n.names.includes(name)) || Object.keys(n).some(k => k !== '__sl' && writes(n[k], name));
  const assigns = (n: any, name: string): boolean => !n || typeof n !== 'object' ? false : Array.isArray(n) ? n.some(x => assigns(x, name))
    : (['LocalVar', 'Assign', 'TypedAssign'].includes(n.type) && n.name === name) || (n.type === 'DestructureAssign' && n.names.includes(name)) || Object.keys(n).some(k => k !== '__sl' && assigns(n[k], name));
  /** nombre -> índice de la sentencia que inicializa por completo la variable hoisted */
  function deferred(stmts: any[], names: Iterable<string>): Map<string, number> {
    const m = new Map<string, number>();
    for (const h of names) { const i = stmts.findIndex(s => assigns(s, h)); if (i >= 0 && da([stmts[i]], h)) m.set(h, i); }
    return m;
  }
  function block(body: any[], ind: string, tail = false, dh?: Map<string, number>): string {
    declared.push(new Set()); let o = '';
    body.forEach((s, i) => {
      const ks: string[] = [];
      if (dh) for (const [h, idx] of dh) if (idx === i) { initing.add(kv(h)); ks.push(kv(h)); }
      o += stmt(s, ind, tail && i === body.length - 1);
      ks.forEach(k => initing.delete(k));
    });
    declared.pop(); return o;
  }
  /** `x = x + y;` → `x += y;` cuando es seguro (misma precedencia, sin reasociar) */
  function assignOp(name: string, c: string): string {
    const m = /^([-+*/%]) ([\s\S]+)$/.exec(c.startsWith(name + ' ') ? c.slice(name.length + 1) : '');
    if (m) {
      const op = m[1], rest = m[2], low = new Set(['+', '-', '||', '&&', '==', '!=', '<', '>', '<=', '>=']), hi = new Set(['*', '/', '%']);
      let bad = false;
      walk(rest, (ch, i, d) => { if (d === 0 && ch === ' ') { const tok = rest.slice(i + 1).split(' ', 1)[0]; if (low.has(tok) || (op !== '+' && op !== '-' && hi.has(tok)) || (op === '-' && false)) { bad = true; return false; } } });
      if (!bad) return `${name} ${op}= ${rest}`;
    }
    return `${name} = ${c}`;
  }
  function stmt(n: any, ind: string, tail = false): string { const r = stmt0(n, ind, tail); return LM.on ? markLine(n, r) : r; }
  function stmt0(n: any, ind: string, tail = false): string {
    if (typeof n.line === 'number') CURLINE = n.line;
    switch (n.type) {
      case 'FunctionDef': return stmt({ type: 'LocalVar', name: n.name, value: { type: 'Lambda', params: n.params ?? [], body: n.body } }, ind, tail);
      case 'StructDef': return '';
      case 'LocalVar': case 'Assign': case 'TypedAssign': {
        if ((n.type === 'LocalVar' || n.type === 'Assign') && escapes.has(n.name) && ['HashLiteral', 'ArrayLiteral'].includes(n.value?.type) && !n.value._dyn) n = { ...n, value: { ...n.value, _dyn: true } };
        if (n.type === 'Assign' && !isGlobal(n.name) && n.value?.type === 'BinaryOp' && n.value.op === '+' && getV(n.name)?.k === 'str') {   // s = s + a + b  ->  s += a; s += b (sin realocar)
          const parts: any[] = []; let cur: any = n.value;
          while (cur.type === 'BinaryOp' && cur.op === '+') { parts.unshift(cur.right); cur = cur.left; }
          if (cur.type === 'Identifier' && cur.name === n.name && !parts.some(pt => JSON.stringify(pt).includes(`"name":"${n.name}"`)))
            return parts.map(pt => stmt({ type: 'CompoundAssign', name: n.name, op: '+=', value: pt }, ind)).join('');
        }
        if (n.value?.type === 'Lambda') { setV(n.name, ex(n.value).t); return ''; }
        if (n.value?.type === 'CellNew') {
          const v0 = ex(n.value.value); setV(n.name, v0.t); declared[declared.length - 1].add(n.name);
          const c0 = unp(val(n.value.value, v0));
          return `${ind}let ${dn(n.name)} = std::rc::Rc::new(${cellCopy(v0.t) ? 'std::cell::Cell' : 'std::cell::RefCell'}::<${rt(v0.t)}>::new(${c0}));\n`;
        }
        let v = ex(n.value);
        if (n.type === 'TypedAssign') { let at = ftype(n.typeName); if (at.k === 'vec' && !at.el && v.t.k === 'vec') at = v.t; v = { t: at, c: conv(val(n.value, v), v.t, at) }; if (!getV(n.name)) setV(n.name, at); }
        if (n.type === 'LocalVar' && n.value.type === 'IndexAccess' && v.t.k !== 'any' && (n.isRef || isMut(n.name))) {
          if (!n.isRef) warnings.push(`'${n.name}' modifica una copia del elemento: en #@rs-spk debería ser 'ref ${n.name}' (tratado como alias &mut)`);
          setV(n.name, v.t); declared[declared.length - 1].add(n.name); markRoot(n.value);
          return `${ind}let ${n.name} = &mut ${unp(v.c)};\n`;
        }
        CONFLICT = null; setV(n.name, v.t); if (CONFLICT === n.name && n.type !== 'TypedAssign' && typeof (n as any).__id === 'number') CANDS.add((n as any).__id);
        const vt2 = getV(n.name)!;
        const c = unp(conv(n.type === 'TypedAssign' ? v.c : val(n.value, v), v.t, vt2));
        if (isGlobal(n.name)) return `${ind}{ let __v: ${rt(vt2)} = ${c}; G_${n.name.toUpperCase()}.with(|g| *g.borrow_mut() = __v); }\n`;
        if (!isDecl(n.name)) {
          declared[declared.length - 1].add(n.name);
          return `${ind}let ${dn(n.name)}: ${rt(vt2)} = ${c};\n`;
        }
        markMut(n.name);
        return `${ind}${assignOp(n.name, c)};\n`;
      }
      case 'CellSet': {
        const t0 = getV(n.name); if (!t0) { ex(n.value); return ''; }
        const v = ex(n.value); const c = unp(conv(val(n.value, v), v.t, t0));
        return cellCopy(t0) ? `${ind}${dn(n.name)}.set(${c});\n` : `${ind}*${dn(n.name)}.borrow_mut() = ${c};\n`;
      }
      case 'CompoundAssign': {
        if (isGlobal(n.name)) return stmt({ type: 'Assign', name: n.name, value: { type: 'BinaryOp', op: n.op.slice(0, -1), left: { type: 'Identifier', name: n.name }, right: n.value } }, ind);
        const v = ex(n.value), t = getV(n.name); if (!t) { err(`variable '${n.name}' sin tipo`); return ''; }
        const op = n.op.slice(0, -1);
        if (['**', '//', '/'].includes(op) || t.k === 'any') return stmt({ type: 'Assign', name: n.name, value: { type: 'BinaryOp', op, left: { type: 'Identifier', name: n.name }, right: n.value } }, ind);
        markMut(n.name);
        if (t.k === 'str') return `${ind}${n.name}.push_str(${v.t.k === 'str' ? '&' + recv(v.c) : `&${recv(v.c)}.to_string()`});\n`;
        if (num(t) && num(v.t) && rank(v.t) > rank(t)) { setV(n.name, v.t); return `${ind}${n.name} ${n.op} ${unp(v.c)};\n`; }
        return `${ind}${n.name} ${n.op} ${unp(conv(v.c, v.t, t))};\n`;
      }
      case 'Return': {
        if (!n.value) { const r0 = retT.get(scope); return tail ? '' : `${ind}return${r0 && r0.k === 'any' ? ' Any::Nil' : ''};\n`; }
        let v = ex(n.value);
        // una lambda que sale de una función (con capturas, o distinta de otra ya devuelta) es un valor dinámico `Any::Func`
        if (v.t.k === 'lam') { const old = retT.get(scope); if (((v.t as any).caps?.length ?? 0) > 0 || lamUsesLocal((v.t as any).node) || (old && (old.k === 'any' || (old.k === 'lam' && (old as any).node !== (v.t as any).node)))) v = anyR(lamAny(v.t as any)); }
        setRet(scope, v.t); const rt0 = retT.get(scope)!;
        const mv = n.value.type === 'Identifier' && !refParams.has(kv(n.value.name)) && !alias.has(n.value.name);   // un local se mueve al retornar: sin clone
        const c = unp(conv(mv ? v.c : val(n.value, v), v.t, rt0));
        return tail ? `${ind}${c}\n` : `${ind}return ${c};\n`;
      }
      case 'DestructureAssign': {
        const v = ex(n.value);
        if (v.t.k !== 'tuple' && v.t.k !== 'vec') { err(`destructuring sobre ${rt(v.t)}`); return ''; }
        const names: string[] = n.names;
        const ets = names.map((_, i) => v.t.k === 'tuple' ? v.t.els[i] : v.t.el!);
        if (ets.some(e => !e)) { err('destructuring: elemento sin tipo'); return ''; }
        names.forEach((nm, i) => setV(nm, ets[i]));
        const direct = v.t.k === 'tuple' && v.t.els.length === names.length && names.every((nm, i) => same(getV(nm)!, ets[i]));
        const fresh = names.map(nm => !isDecl(nm));
        if (direct && fresh.every(Boolean)) { names.forEach(nm => declared[declared.length - 1].add(nm)); return `${ind}let (${names.map(dn).join(', ')}) = ${unp(v.c)};\n`; }
        if (direct && fresh.every(x => !x)) { names.forEach(nm => markMut(nm)); return `${ind}(${names.join(', ')}) = ${unp(v.c)};\n`; }
        let o = `${ind}let d = ${unp(v.c)};\n`;
        names.forEach((nm, i) => {
          const c = v.t.k === 'tuple' ? `d.${i}` : `d[${i}].clone()`, vt2 = getV(nm)!;
          if (!isDecl(nm)) { declared[declared.length - 1].add(nm); o += `${ind}let ${dn(nm)}: ${rt(vt2)} = ${unp(conv(c, ets[i], vt2))};\n`; }
          else { markMut(nm); o += `${ind}${nm} = ${unp(conv(c, ets[i], vt2))};\n`; }
        });
        return o;
      }
      case 'CaseStatement': {
        const sj = ex(n.subject);
        const lit = (r: any) => r.type === 'Literal' ? String(r.value) : null;
        const whens: any[] = n.whens ?? [];
        // match idiomático para enteros y textos con patrones literales
        const intPat = (r: any) => r.type === 'RangeOp' ? (lit(r.from) && lit(r.to) && /^-?\d+$/.test(lit(r.from)!) && /^-?\d+$/.test(lit(r.to)!) && Number(lit(r.from)) <= Number(lit(r.to)) ? `${lit(r.from)}${r.op === '..' ? '..=' : '..'}${lit(r.to)}` : null) : (lit(r) && /^-?\d+$/.test(lit(r)!) ? lit(r) : null);
        const strPat = (r: any) => { const v = lit(r); return v && /^["']/.test(v) ? `"${v.slice(1, -1).replace(/\\'/g, "'").replace(/"/g, '\\"')}"` : null; };
        const pats = (f: (r: any) => string | null) => whens.map(w => (w.ranges as any[]).map(f));
        const mk = sj.t.k === 'int' ? intPat : sj.t.k === 'str' ? strPat : null;
        if (mk && whens.length && pats(mk).every(l => l.every(Boolean))) {
          let o = `${ind}match ${sj.t.k === 'str' ? recv(sj.c) + '.as_str()' : unp(sj.c)} {\n`;
          whens.forEach((w, i) => { o += `${ind}    ${pats(mk)[i].join(' | ')} => {\n${block(w.body, ind + '        ')}${ind}    }\n`; });
          o += `${ind}    _ => {${n.otherwise ? `\n${block(n.otherwise, ind + '        ')}${ind}    ` : ''}}\n${ind}}\n`;
          return o;
        }
        const own = !atom(sj.c); const sv = own ? '__s' : sj.c;
        let o = own ? `${ind}{\n${ind}    let __s = ${unp(sj.c)};\n` : ''; const I2 = own ? ind + '    ' : ind; let first = true;
        const cond = (r: any): string => {
          if (r.type === 'RangeOp' && !num(sj.t)) { err('when con rango sobre un valor no numérico'); return ''; }
          if (r.type === 'RangeOp') { const a = ex(r.from), b = ex(r.to); const w = num(sj.t) && num(a.t) && num(b.t) ? wider(sj.t, wider(a.t, b.t)) : sj.t; return `(${recv(unp(conv(a.c, a.t, w)))}${r.op === '..' ? '..=' : '..'}${recv(unp(conv(b.c, b.t, w)))}).contains(&${conv(sv, sj.t, w)})`; }
          const x = ex(r); const w = num(sj.t) && num(x.t) ? wider(sj.t, x.t) : sj.t; return `${conv(sv, sj.t, w)} == ${conv(x.c, x.t, w)}`;
        };
        for (const w of whens) {
          o += `${I2}${first ? '' : '} else '}if ${(w.ranges as any[]).map(cond).join(' || ')} {\n${block(w.body, I2 + '    ')}`; first = false;
        }
        if (n.otherwise) o += first ? `${I2}{\n${block(n.otherwise, I2 + '    ')}${I2}}\n` : `${I2}} else {\n${block(n.otherwise, I2 + '    ')}${I2}}\n`;
        else if (!first) o += `${I2}}\n`;
        return o + (own ? `${ind}}\n` : '');
      }
      case 'Break': return `${ind}break;\n`;
      case 'Import': case 'GlobalDecl': return '';
      case 'Continue': return `${ind}continue;\n`;
      case 'PropAssign': { const o = ex(n.object), v = ex(n.value); if (o.t.k !== 'any') markMut(root(n.object)); if (o.t.k === 'any') return `${ind}spork_prop_set(&${o.c}, "${n.prop}", ${toAny(v.c, v.t)});\n`; const ft = o.t.k === 'struct' ? (() => { const f0 = (structs.get(o.t.n) ?? []).find(f => f.name === n.prop); return f0 ? widenAnon(o.t.n, n.prop, v.t, f0.t) : null; })() : null; return `${ind}${assignOp(`${recv(o.c)}.${n.prop}`, unp(ft ? conv(v.c, v.t, ft) : v.c))};\n`; }
      case 'IndexAssign': {
        const o = ex(n.object); let k = ex(n.key); const v = ex(n.value); if (o.t.k === 'vec' && k.t.k === 'any') k = { t: I, c: conv(k.c, k.t, I) }; if (o.t.k !== 'any' && o.t.k !== 'tarr') markMut(root(n.object));
        if (o.t.k === 'tarr') {
          if (k.t.k === 'any') k = { t: I, c: conv(k.c, k.t, I) };
          if (n.key?.type === 'Literal' && /^-/.test(String(n.key.value))) { err('índice negativo en array tipado: usa el camino clásico'); return ''; }
          return `${ind}{ let __k = ${cast(k.c, 'usize')}; let __v = ${tarrStore(conv(val(n.value, v), v.t, o.t.e === 'u8' ? F : F), o.t.e)}; if let Some(__s) = ${recv(o.c)}.borrow_mut().get_mut(__k) { *__s = __v; } }\n`;
        }
        if (o.t.k === 'vec' && ((n.key?.type === 'Literal' && /^-\d/.test(String(n.key.value))) || (n.key?.type === 'UnaryOp' && (n.key.op === '-' || n.key.op === 'neg')))) { err('índice negativo: usa el camino clásico'); return ''; }
        if (o.t.k === 'struct' && n.key.type === 'Literal' && /^["']/.test(String(n.key.value))) { const f = (structs.get(o.t.n) ?? []).find(f => f.name === String(n.key.value).slice(1, -1)); if (f) { const ft2 = widenAnon((o.t as any).n, f.name, v.t, f.t); return `${ind}${assignOp(`${recv(o.c)}.${f.name}`, unp(conv(val(n.value, v), v.t, ft2)))};\n`; } }
        if (o.t.k === 'vec' && o.t.el) return `${ind}${assignOp(`${recv(o.c)}[${cast(k.c, 'usize')}]`, unp(conv(val(n.value, v), v.t, o.t.el)))};\n`;
        if (o.t.k === 'any') return `${ind}spork_index_set(&${o.c}, ${argA(k)}, ${toAny(v.c, v.t)});\n`;
        if (o.t.k === 'struct' && /^HashX?\w*/.test(o.t.n) && /^Hash/.test(o.t.n) && root(n.object) && !escapes.has(root(n.object)!)) { escapes.add(root(n.object)!); changed = true; return ''; }
        err(`asignación por índice sobre ${rt(o.t)} no soportada`); return '';
      }
      case 'WhileLoop': { const t = ex(n.test); if (t.t.k === 'any') t.c = conv(t.c, t.t, BO); return `${ind}while ${unp(t.c)} {\n${block(n.body, ind + '    ')}${ind}}\n`; }
      case 'ForLoop': {
        if (typeof n.var === 'string' && /^[\[(]/.test(n.var)) {
          // for [a, b] in pares → for __fe in pares { let (a, b) = __fe; … }: el elemento (tupla o array tipado) se desestructura con DestructureAssign
          const names = n.var.replace(/^[\[(]\s*|\s*[\])]$/g, '').split(',').map((x: string) => sn(x.trim())).filter(Boolean);
          if (names.length < 2 || names.some((x: string) => !/^[A-Za-z_]\w*$/.test(x))) { err(`desestructuración en for: patrón no soportado (${n.var})`); return ''; }
          const tmp = `__fe_${names.join('_')}`;
          return stmt({ ...n, var: tmp, body: [{ type: 'DestructureAssign', names, value: { type: 'Identifier', name: tmp } }, ...(n.body ?? [])] }, ind, tail);
        }
        const it = n.iterable;
        // la variable del for sigue viva tras el bucle si ya existía (o se usa después): se asigna en cada vuelta
        const outer = isDecl(n.var), lvName = outer ? `${n.var}_it` : n.var;
        const lvDecl = outer ? lvName : `${writes(n.body, n.var) ? 'mut ' : ''}@@U:${kv(n.var)}@@${n.var}`;
        const body = (t: T): string => {
          if (!outer) declared.push(new Set([n.var]));
          setV(n.var, t);
          const pre = outer ? (markMut(n.var), `${ind}    ${n.var} = ${unp(conv(lvName, t, getV(n.var)!))};\n`) : '';
          const b = block(n.body, ind + '    ');
          if (!outer) declared.pop();
          return pre + b;
        };
        if (it.type === 'RangeOp') {
          const a = ex(it.from), b = ex(it.to);
          if ((n as any).step) {   // `for i in a...b step k`: avanza |k| hacia b, como el JS (acumulando)
            const stp = ex((n as any).step);
            if (stp.t.k !== 'int' && stp.t.k !== 'float') { err('for … step con paso no numérico en el camino tipado'); return ''; }
            if (stp.t.k === 'float' || a.t.k === 'float' || b.t.k === 'float') {
              usesRngF = true; const bf = body(F);
              return `${ind}for ${lvDecl} in __rngf(${unp(conv(a.c, a.t, F))}, ${unp(conv(b.c, b.t, F))}, ${unp(conv(stp.c, stp.t, F))}, ${it.op === '..'}) {\n${bf}${ind}}\n`;
            }
            const bs = body(I); usesRng = true;
            return `${ind}for ${lvDecl} in __rng(${unp(conv(a.c, a.t, I))}, ${unp(conv(b.c, b.t, I))}, ${it.op === '..'}).step_by((${unp(stp.c)}).unsigned_abs().max(1) as usize) {\n${bs}${ind}}\n`;
          }
          const bd = body(I);
          const lit = (x: any) => x.type === 'Literal' && /^-?\d+$/.test(x.value);
          if (lit(it.from) && lit(it.to) && Number(it.from.value) <= Number(it.to.value))
            return `${ind}for ${lvDecl} in ${a.c}${it.op === '..' ? '..=' : '..'}${b.c} {\n${bd}${ind}}\n`;
          usesRng = true;
          return `${ind}for ${lvDecl} in __rng(${unp(conv(a.c, a.t, I))}, ${unp(conv(b.c, b.t, I))}, ${it.op === '..'}) {\n${bd}${ind}}\n`;
        }
        if (it.type === 'Call' && it.name === 'range' && !it.isMethod && it.args.length >= 1 && it.args.length <= 3) {
          const as = it.args.map(ex); const [a, b, st] = as.length === 1 ? [{ t: I, c: '0' }, as[0]] : as;
          const bd = body(I);
          const sn = it.args.length === 3 ? it.args[2] : null;
          const negLit = sn ? (sn.type === 'UnaryOp' && sn.op === '-' && sn.argument?.type === 'Literal' && /^\d+$/.test(String(sn.argument.value)) ? -Number(sn.argument.value) : sn.type === 'Literal' && /^-\d+$/.test(String(sn.value)) ? -Number(sn.value) : null) : null;
          const rg = negLit !== null && negLit < 0 ? `(${unp(b.c)} + 1..=${unp(a.c)}).rev().step_by(${-negLit})` : st ? `(${unp(a.c)}..${unp(b.c)}).step_by(${cast(st.c, 'usize')})` : `${unp(a.c)}..${unp(b.c)}`;
          return `${ind}for ${lvDecl} in ${rg} {\n${bd}${ind}}\n`;
        }
        const v = ex(it);
        if (v.t.k === 'any' || (v.t.k === 'struct' && /^Hash/.test(v.t.n))) { const bd = body(AN); return `${ind}for ${lvDecl} in spork_iter(&${v.t.k === 'any' ? v.c : toAny(v.c, v.t)}) {\n${bd}${ind}}\n`; }
        if (v.t.k === 'vec' && v.t.el) {
          const bm = new Set<string>(); scan(n.body, bm, new Map());
          if (v.t.el.k === 'struct' && typeof n.var === 'string' && bm.has(n.var)) { err(`el bucle modifica el struct '${n.var}' del array: en Spork es una referencia (camino tipado copia)`); return ''; }
          const bd = body(v.t.el);
          const temp = !['Identifier', 'PropAccess', 'IndexAccess'].includes(it.type);
          const src = temp ? arr(v.c) : bm.has(root(it) ?? '') || !copyT(v.t.el) ? `${recv(v.c)}.clone()` : `${recv(v.c)}.iter().copied()`;
          return `${ind}for ${lvDecl} in ${src} {\n${bd}${ind}}\n`;
        }
        err('for sobre ' + rt(v.t) + ' no soportado'); return '';
      }
      case 'IfStatement': {
        const t = ex(n.test); if (t.t.k === 'any') t.c = conv(t.c, t.t, BO);
        let o = `${ind}if ${unp(t.c)} {\n${withN(n.test, () => block(n.consequent, ind + '    ', tail && !!n.alternate))}${ind}}`;
        if (n.alternate) o += ` else {\n${block(n.alternate, ind + '    ', tail)}${ind}}`;
        return o + '\n';
      }
      case 'BeginRescue': {
        usesPanic = true;
        const r = n.tailRet ? retT.get(scope) : undefined;
        const rty = r && r.k !== 'unit' ? ` -> ${rt(r)}` : '';
        let inner = block(n.body, ind + '        ', false);
        if (n.tailRet) { const k = inner.lastIndexOf('\n' + ind + '        return '); const st = k >= 0 ? k + 1 : (inner.startsWith(ind + '        return ') ? 0 : -1); if (st >= 0 && /;\n$/.test(inner)) inner = inner.slice(0, st) + inner.slice(st).replace(/^(\s*)return ([\s\S]*);\n$/, '$1$2\n'); }
        declared.push(new Set());
        let rv = '';
        if (n.rescueVar) { setV(n.rescueVar, S); declared[declared.length - 1].add(n.rescueVar); rv = `${ind}        let ${dn(n.rescueVar)}: String = __panic_msg(__e);\n`; }
        const resc = block(n.rescue, ind + '        ', !!n.tailRet);
        declared.pop();
        const fin = n.ensure?.length ? block(n.ensure, ind, false) : '';
        const call = `__try(|| ${rty ? rty.slice(1) + ' ' : ''}{\n${inner}${ind}    })`;
        if (n.tailRet && rty) return `${ind}match ${call} {\n${ind}    Ok(__v) => __v,\n${ind}    Err(__e) => {\n${rv}${resc}${ind}    }\n${ind}}\n${fin}`;
        return `${ind}if let Err(__e) = ${call} {\n${rv.replace('let ', 'let ')}${resc}${ind}}\n${fin}`;
      }
      case 'Call': { stmtDepth = exDepth + 1; const rc = ex(n); stmtDepth = -9; return `${ind}${unp(rc.c)};\n`; }
      case 'InfiniteLoop': return `${ind}loop {\n${block(n.body, ind + '    ')}${ind}}\n`;
      case 'BinaryOp': case 'Identifier': case 'Literal': case 'PropAccess': case 'IndexAccess': case 'Ternary': case 'UnaryOp': case 'InterpolatedString': case 'Pipe': case 'ArrayLiteral': case 'HashLiteral': case 'TupleLiteral': case 'RangeOp': { stmtDepth = exDepth + 1; const r = ex(n); stmtDepth = -9; return r.t.k === 'unit' ? `${ind}${unp(r.c)};\n` : `${ind}let _ = ${unp(r.c)};\n`; }
    }
    err(`sentencia no soportada: ${n.type}`); return '';
  }
  const UNIT_CALLS = new Set(['print', 'puts', 'write', 'p', 'exitp', 'exit']);
  function implicitRet(body: any[]): any[] {
    if (!body.length) return body;
    const last = body[body.length - 1];
    if (EXPR_T.has(last.type) && !(last.type === 'Call' && UNIT_CALLS.has(last.name) && !last.isMethod))
      return [...body.slice(0, -1), { type: 'Return', value: last }];
    if (last.type === 'BeginRescue' && !last.ensure?.length)
      return [...body.slice(0, -1), { ...last, tailRet: true, body: implicitRet(last.body), rescue: implicitRet(last.rescue) }];
    if (last.type === 'IfStatement' && last.alternate)
      return [...body.slice(0, -1), { ...last, consequent: implicitRet(last.consequent), alternate: implicitRet(last.alternate) }];
    return body;
  }
  function genFn(d: any, inst: string) {
    d = { ...d, body: implicitRet(d.body) };
    const pts = fnParams.get(inst)!;
    const sv = [scope, mutated, alias, declared];
    scope = inst; mutated = new Set(); alias = new Map(); scan(d.body, mutated, alias); declared = [new Set()];
    const byRef = (t: T, p: string) => t.k === 'vec' || (t.k === 'struct' && !(copyT(t) && !isMut(p)));
    d.params.forEach((p: any, i: number) => { vt.set(`${inst}::${p.name}`, pts[i]); declared[0].add(p.name); if (pts[i].k !== 'lam' && byRef(pts[i], p.name)) { refParams.add(kv(p.name)); if (pts[i].k === 'vec' && !(isMut(p.name) && pushes(d, p.name))) sliceParams.add(kv(p.name)); } });
    argKinds.set(inst, d.params.map((p: any, i: number) => pts[i].k === 'lam' ? 'lam' : !byRef(pts[i], p.name) ? 'val' : pts[i].k !== 'vec' ? 'ref' : !isMut(p.name) ? 'slice' : pushes(d, p.name) ? 'vecpush' : 'slicemut'));
    const hn = [...(hoists.get(inst) ?? [])].filter(h => getV(h) && getV(h)!.k !== 'lam');
    for (const h of hn) declared[0].add(h);
    fnOut.set(inst, '');
    const dh = deferred(d.body, hn);
    const body = block(d.body, '    ', true, dh);
    // parámetro sin tipo al que el cuerpo asigna un número más ancho (`n = n / 2` con n: i64): el parámetro se ensancha (f64) y los call-sites convierten el argumento
    d.params.forEach((p: any, i: number) => { if (p.typeName) return; const cur = vt.get(`${inst}::${p.name}`); if (cur && num(cur) && num(pts[i]) && rank(cur) > rank(pts[i])) { pts[i] = cur; changed = true; } });
    d.params.forEach((p: any) => { if (!new RegExp('(?<![\\w$])' + p.name + '(?![\\w$])').test(body)) forceUnused.add(kv(p.name)); });
    const ps = d.params.map((p: any, i: number) => {
      const t = pts[i];
      if (t.k === 'lam') return null;
      if (byRef(t, p.name)) return `@@U:${kv(p.name)}@@${p.name}: &${isMut(p.name) ? 'mut ' : ''}${t.k === 'vec' && !(isMut(p.name) && pushes(d, p.name)) ? `[${rt(t.el)}]` : rt(t)}`;
      return `${dn(p.name)}: ${rt(t)}`;
    }).filter((x: any) => x !== null).join(', ');
    const hs = hn.map(h => `    let ${dn(h)}: ${rt(getV(h)!)}${dh.has(h) ? '' : ' = Default::default()'};\n`).join('');
    const r = retT.get(inst);
    const ret = r && r.k !== 'unit' ? ' -> ' + rt(r) : '';
    const memoOk = (d.decorators ?? []).includes('@memo') && r && r.k !== 'unit' && pts.every(t => ['int', 'big', 'bool', 'str'].includes(t.k));
    if ((d.decorators ?? []).includes('@memo') && !memoOk && r) err(`@memo en '${d.name}': solo parámetros int/bigint/bool/str y retorno no vacío`);
    if (memoOk) {
      const names = d.params.map((p: any) => p.name);
      const key = names.length === 1 ? names[0] : `(${names.join(', ')})`;
      const kt = pts.length === 1 ? rt(pts[0]) : `(${pts.map(t => rt(t)).join(', ')})`;
      const pass = d.params.map((p: any, i: number) => pts[i].k === 'str' ? `${p.name}.clone()` : p.name).join(', ');
      const kclone = names.length === 1 ? (pts[0].k === 'str' ? `${names[0]}.clone()` : names[0]) : `(${d.params.map((p: any, i: number) => pts[i].k === 'str' ? `${p.name}.clone()` : p.name).join(', ')})`;
      fnOut.set(inst, `fn ${inst}(${d.params.map((p: any, i: number) => `${p.name}: ${rt(pts[i])}`).join(', ')})${ret} {\n    thread_local! {\n        static CACHE: RefCell<HashMap<${kt}, ${rt(r)}>> = RefCell::new(HashMap::new());\n    }\n    if let Some(v) = CACHE.with(|c| c.borrow().get(&${key}).cloned()) {\n        return v;\n    }\n    let r = ${inst}_raw(${pass});\n    CACHE.with(|c| c.borrow_mut().insert(${kclone}, r${copyT(r) ? '' : '.clone()'}));\n    r\n}\n\nfn ${inst}_raw(${ps})${ret} {\n${hs}${body}}\n`);
      usesMemo = true;
    } else fnOut.set(inst, `fn ${inst}(${ps})${ret} {\n${hs}${body}}\n`);
    [scope, mutated, alias, declared] = sv as any;
  }

  let main = '', mainDh = new Map<string, number>();
  for (let it = 0; it < 12; it++) {
    changed = false; for (const nm of anon.values()) structs.delete(nm); anon.clear(); usesRand = false; usesRngF = false; usesXml = false; usesHttp = false; usesPanic = false; usesInput = false; usesRng = false; errors.length = 0; warnings.length = 0; CANDS.clear(); fnOut = new Map();
    scope = '$main'; mutated = new Set(); alias = new Map(); scan(ast.body.filter((s: any) => s.type !== 'FunctionDef'), mutated, alias);
    declared = [new Set(hoists.get('$main') ?? [])];
    usedV.clear(); mutV.clear(); fieldRead.clear(); initing.clear(); refParams.clear(); sliceParams.clear(); usesNow = false; usesRange = false; usesMemo = false;
    const mainStmts = ast.body.filter((s: any) => s.type !== 'FunctionDef' && s.type !== 'StructDef');
    mainDh = deferred(mainStmts, [...(hoists.get('$main') ?? [])].filter(h => getV(h) && getV(h)!.k !== 'lam'));
    main = block(mainStmts, '    ', false, mainDh);
    if (!changed) break;
  }
  let out = `// Generado por Spork (#@rs-spk): ${usesAny ? 'Rust tipado + Any donde no se pudo tipar' : 'Rust puro, sin runtime'}.\n\n`;
  if (usesAny) out += `#![allow(unused_imports, unused_assignments, unused_variables)]\n#[allow(dead_code)]\nmod runtime;\n#[allow(dead_code)]\nmod prelude;\n\nuse runtime::*;\nuse prelude::*;\nuse std::rc::Rc;\nuse std::cell::{Cell, RefCell};\n\nimpl Default for Any {\n    fn default() -> Self {\n        Any::Nil\n    }\n}\n\n`;
  const gdef = (t: T): string => t.k === 'int' ? '0' : t.k === 'float' ? '0.0' : t.k === 'bool' ? 'false' : t.k === 'str' ? 'String::new()' : t.k === 'big' ? 'Default::default()' : t.k === 'tarr' ? 'std::rc::Rc::new(std::cell::RefCell::new(Vec::new()))' : t.k === 'opt' ? 'None' : t.k === 'vec' ? 'Vec::new()' : 'Any::Nil';
  for (const gn of globalNames) { const gt = vt.get('$main::' + gn); if (!gt || gt.k === 'lam') continue; if (gt.k === 'any' && !usesAny) { usesAny = true; anyAt(`global '${gn}' sin tipo`); out = out.replace(/^(\/\/ Generado[^\n]*)\n\n/, '// Generado por Spork (#@rs-spk): Rust tipado + Any donde no se pudo tipar.\n\n#![allow(unused_imports, unused_assignments, unused_variables)]\n#[allow(dead_code)]\nmod runtime;\n#[allow(dead_code)]\nmod prelude;\n\nuse runtime::*;\nuse prelude::*;\nuse std::rc::Rc;\nuse std::cell::{Cell, RefCell};\n\nimpl Default for Any {\n    fn default() -> Self {\n        Any::Nil\n    }\n}\n\n'); } out += `thread_local! { static G_${gn.toUpperCase()}: ${usesAny ? '' : 'std::cell::'}RefCell<${rt(gt)}> = ${usesAny ? '' : 'std::cell::'}RefCell::new(${gdef(gt)}); }\n\n`; }
  if (usesMemo) out += `${usesAny ? '' : 'use std::cell::RefCell;\n'}use std::collections::HashMap;\n\n`;
  if (usesNow) out += `fn __now() -> f64 {\n    let d = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap();\n    d.as_secs_f64() * 1000.0\n}\n\n`;
  if (usesRngF) out += `/// Rango con paso decimal (como el JS: acumula el paso hacia b).\nfn __rngf(a: f64, b: f64, s: f64, inclusive: bool) -> impl Iterator<Item = f64> {\n    let s = s.abs();\n    let up = a <= b;\n    let mut x = a;\n    std::iter::from_fn(move || {\n        let ok = if up { if inclusive { x <= b } else { x < b } } else if inclusive { x >= b } else { x > b };\n        if !ok { return None; }\n        let r = x;\n        if up { x += s } else { x -= s }\n        Some(r)\n    })\n}\n`;
  if (usesRng) out += `/// Rango de Spork: asciende o desciende según los extremos.\nfn __rng(a: i64, b: i64, inclusive: bool) -> impl Iterator<Item = i64> {\n    let step = if b >= a { 1 } else { -1 };\n    let n = (b - a).abs() + i64::from(inclusive);\n    (0..n).map(move |k| a + k * step)\n}\n\n`;
  if (usesRange) out += `fn __range(a: i64, b: i64, step: i64) -> Vec<i64> {\n    let step = if step == 0 { 1 } else { step };\n    let mut v = Vec::new();\n    let mut i = a;\n    while (step > 0 && i < b) || (step < 0 && i > b) {\n        v.push(i);\n        i += step;\n    }\n    v\n}\n\n`;
  if (usesPanic) out += `thread_local! {\n    static TRY_DEPTH: std::cell::Cell<u32> = const { std::cell::Cell::new(0) };\n}\n\nfn __try<T>(f: impl FnOnce() -> T) -> Result<T, Box<dyn std::any::Any + Send>> {\n    static HOOK: std::sync::Once = std::sync::Once::new();\n    HOOK.call_once(|| {\n        let prev = std::panic::take_hook();\n        std::panic::set_hook(Box::new(move |info| {\n            if TRY_DEPTH.with(|d| d.get()) == 0 {\n                prev(info);\n            }\n        }));\n    });\n    TRY_DEPTH.with(|d| d.set(d.get() + 1));\n    let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(f));\n    TRY_DEPTH.with(|d| d.set(d.get() - 1));\n    r\n}\n\n`;
  if (usesPanic) out += `fn __panic_msg(e: Box<dyn std::any::Any + Send>) -> String {\n    if let Some(s) = e.downcast_ref::<&str>() {\n        s.to_string()\n    } else if let Some(s) = e.downcast_ref::<String>() {\n        s.clone()\n    } else {\n        "error".to_string()\n    }\n}\n\n`;
  if (usesXml) out += `fn __xml_find(s: &str, tag: &str) -> Option<(usize, usize, usize)> {\n    let open = format!("<{}", tag);\n    let close = format!("</{}>", tag);\n    let mut from = 0;\n    while let Some(rel) = s[from..].find(&open) {\n        let start = from + rel;\n        let after = start + open.len();\n        match s.as_bytes().get(after) {\n            Some(b'>') | Some(b' ') | Some(b'\\t') | Some(b'\\n') | Some(b'\\r') => {\n                let gt = s[after..].find('>')? + after + 1;\n                let end = s[gt..].find(&close)? + gt;\n                return Some((start, gt, end));\n            }\n            _ => from = after,\n        }\n    }\n    None\n}\n\nfn __xml_tag(s: &str, tag: &str) -> String {\n    match __xml_find(s, tag) {\n        Some((_, a, b)) => s[a..b].trim().to_string(),\n        None => "N/A".to_string(),\n    }\n}\n\nfn __xml_section(s: &str, tag: &str) -> String {\n    match __xml_find(s, tag) {\n        Some((o, _, b)) => s[o..b + tag.len() + 3].to_string(),\n        None => String::new(),\n    }\n}\n\n`;
  if (usesHttp) out += `fn __http_get(url: &str) -> String {\n    match ureq::get(url).call() {\n        Ok(r) => r.into_string().unwrap_or_default(),\n        Err(e) => {\n            eprintln!("http_get: {e}");\n            String::new()\n        }\n    }\n}\n\n`;
  if (usesRand) out += `fn __rand(a: i64, b: i64) -> i64 {\n    thread_local! {\n        static STATE: std::cell::Cell<u64> = std::cell::Cell::new(\n            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos() as u64 | 1,\n        );\n    }\n    STATE.with(|s| {\n        let mut x = s.get();\n        x ^= x << 13;\n        x ^= x >> 7;\n        x ^= x << 17;\n        s.set(x);\n        if b < a {\n            return a;\n        }\n        a + (x % ((b - a + 1) as u64)) as i64\n    })\n}\n\n`;
  if (usesInput) out += `fn __input(prompt: &str) -> String {\n    use std::io::{BufRead, Write};\n    print!("{}", prompt);\n    std::io::stdout().flush().ok();\n    let mut line = String::new();\n    std::io::stdin().lock().read_line(&mut line).ok();\n    line.trim_end_matches(['\\n', '\\r']).to_string()\n}\n\n`;
  for (const [n, fs] of structs) {
    const dead = fs.some(f => !fieldRead.has(`${n}.${f.name}`));
    out += `${dead ? '#[allow(dead_code)]\n' : ''}#[derive(Clone, ${copyT({ k: 'struct', n }) ? 'Copy, ' : ''}Debug, Default)]\nstruct ${n} {\n${fs.map(f => `    ${f.name}: ${rt(f.t)},\n`).join('')}}\n\n`;
  }
  for (const c of fnOut.values()) out += c + '\n';
  scope = '$main';
  const mn = ast.body.filter((s: any) => s.type !== 'FunctionDef' && s.type !== 'StructDef');
  void mn;
  const mh = [...(hoists.get('$main') ?? [])].filter(h => getV(h) && getV(h)!.k !== 'lam').map(h => `    let ${dn(h)}: ${rt(getV(h)!)}${mainDh.has(h) ? '' : ' = Default::default()'};\n`).join('');
  if (opts?.wasm) {
    let needIn = false, needInB = false, needCell = false;
    const wr: string[] = [];
    for (const f of wasmFns) {
      const kinds = argKinds.get(f.name) ?? [];
      const direct = f.ps.every(p => ['i64', 'int', 'float', 'f64'].includes(p.ty)) && ['i64', 'int', 'float', 'f64', null].includes(f.ret);
      if (direct) {
        out = out.replace(new RegExp(`^fn ${f.name}\\(`, 'm'), `#[unsafe(export_name = "${f.orig}")]\npub extern "C" fn ${f.name}(`);
        continue;
      }
      const dec: string[] = [], pro: string[] = [], args: string[] = [];
      f.ps.forEach((p, i) => {
        const k = abiKind(p.ty), n = p.name, kd = kinds[i];
        if (k === 'int') { dec.push(`${n}: ${p.ty === 'int' ? 'i64' : p.ty}`); args.push(p.ty === 'int' || p.ty === 'i64' ? n : `${n} as i64`); }
        else if (k === 'float') { dec.push(`${n}: ${p.ty === 'f32' ? 'f32' : 'f64'}`); args.push(p.ty === 'f32' ? `f64::from(${n})` : n); }
        else if (k === 'bool') { dec.push(`${n}: i32`); args.push(`${n} != 0`); }
        else if (k === 'arr') {
          needIn = true; dec.push(`${n}_ptr: *const f64`, `${n}_len: i32`);
          if (kd === 'vecpush') { pro.push(`    let mut ${n} = unsafe { std::slice::from_raw_parts(${n}_ptr, ${n}_len as usize) }.to_vec();`); args.push(`&mut ${n}`); }
          else if (kd === 'slicemut') { pro.push(`    let ${n} = unsafe { std::slice::from_raw_parts_mut(${n}_ptr.cast_mut(), ${n}_len as usize) };`); args.push(n); }
          else { pro.push(`    let ${n} = unsafe { std::slice::from_raw_parts(${n}_ptr, ${n}_len as usize) };`); args.push(n); }
        }
        else if (k === 'struct') {
          const fl = wasmStructs.get(p.ty)!;
          fl.forEach(f => dec.push(`${n}_${f.name}: ${abiKind(f.ty) === 'int' ? (f.ty === 'int' ? 'i64' : f.ty) : abiKind(f.ty) === 'bool' ? 'i32' : f.ty === 'f32' ? 'f32' : 'f64'}`));
          pro.push(`    let ${n} = ${p.ty} { ${fl.map(f => `${f.name}: ${n}_${f.name}${abiKind(f.ty) === 'int' ? (f.ty === 'int' || f.ty === 'i64' ? '' : ' as i64') : abiKind(f.ty) === 'bool' ? ' != 0' : f.ty === 'f32' ? ' as f64' : ''}`).join(', ')} };`);
          args.push(kd === 'ref' ? `&${n}` : n);
        }
        else if (k === 'str') { needInB = true; dec.push(`${n}_ptr: *const u8`, `${n}_len: i32`); pro.push(`    let ${n} = String::from_utf8_lossy(unsafe { std::slice::from_raw_parts(${n}_ptr, ${n}_len as usize) }).into_owned();`); args.push(n); }
        else err(`wasm: tipo de parámetro '${p.ty}' no soportado en '${f.orig}'`);
      });
      const call = `${f.name}(${args.join(', ')})`;
      const rk = abiKind(f.ret);
      let rty = '', body = '';
      const id = f.name.toUpperCase();
      if (rk === 'unit') body = `    ${call};`;
      else if (rk === 'int') { rty = f.ret === 'int' ? 'i64' : f.ret!; body = `    ${f.ret === 'int' || f.ret === 'i64' ? call : `${call} as ${rty}`}`; }
      else if (rk === 'float') { rty = f.ret === 'f32' ? 'f32' : 'f64'; body = f.ret === 'f32' ? `    ${call} as f32` : `    ${call}`; }
      else if (rk === 'bool') { rty = 'i32'; body = `    i32::from(${call})`; }
      else if (rk === 'struct') {
        needCell = true; const fl = wasmStructs.get(f.ret!)!;
        wr.push(`thread_local! {\n    static OUT_${id}: RefCell<Vec<f64>> = const { RefCell::new(Vec::new()) };\n}\n\n#[unsafe(export_name = "__${f.orig}_ptr")]\npub extern "C" fn out_${f.name}_ptr() -> i32 {\n    OUT_${id}.with(|o| o.borrow().as_ptr() as usize as i32)\n}\n\n#[unsafe(export_name = "__${f.orig}_len")]\npub extern "C" fn out_${f.name}_len() -> i32 {\n    OUT_${id}.with(|o| o.borrow().len() as i32)\n}\n`);
        body = `    let r = ${call};\n    OUT_${id}.with(|o| *o.borrow_mut() = vec![${fl.map(fd => abiKind(fd.ty) === 'float' ? (fd.ty === 'f32' ? `f64::from(r.${fd.name})` : `r.${fd.name}`) : abiKind(fd.ty) === 'bool' ? `f64::from(u8::from(r.${fd.name}))` : `r.${fd.name} as f64`).join(', ')}]);`;
      }
      else if (rk === 'arr' || rk === 'str') {
        needCell = true; const et = rk === 'arr' ? 'Vec<f64>' : 'String', ep = rk === 'arr' ? 'as_ptr() as usize as i32' : 'as_ptr() as usize as i32';
        wr.push(`thread_local! {\n    static OUT_${id}: RefCell<${et}> = const { RefCell::new(${rk === 'arr' ? 'Vec::new()' : 'String::new()'}) };\n}\n\n#[unsafe(export_name = "__${f.orig}_ptr")]\npub extern "C" fn out_${f.name}_ptr() -> i32 {\n    OUT_${id}.with(|o| o.borrow().${ep})\n}\n\n#[unsafe(export_name = "__${f.orig}_len")]\npub extern "C" fn out_${f.name}_len() -> i32 {\n    OUT_${id}.with(|o| o.borrow().len() as i32)\n}\n`);
        body = `    let r = ${call};\n    OUT_${id}.with(|o| *o.borrow_mut() = r);`;
      }
      else err(`wasm: tipo de retorno '${f.ret}' no soportado en '${f.orig}'`);
      const unsafeKw = dec.some(d => d.includes('*const')) ? 'unsafe ' : '';
      wr.push(`${unsafeKw ? '/// # Safety\n/// Los punteros deben venir de `__alloc_f64`/`__alloc_u8` con la longitud indicada.\n' : ''}#[unsafe(export_name = "${f.orig}")]\npub ${unsafeKw}extern "C" fn ${f.name}_abi(${dec.join(', ')})${rty ? ' -> ' + rty : ''} {\n${pro.length ? pro.join('\n') + '\n' : ''}${body}\n}\n`);
    }
    if (needIn || needInB) {
      needCell = true;
      wr.push(`thread_local! {\n    static IN_F64: RefCell<Vec<Vec<f64>>> = const { RefCell::new(Vec::new()) };\n    static IN_U8: RefCell<Vec<Vec<u8>>> = const { RefCell::new(Vec::new()) };\n}\n\n/// Reserva n f64 en la memoria wasm para que JS escriba un array de entrada.\n#[unsafe(export_name = "__alloc_f64")]\npub extern "C" fn alloc_f64(n: i32) -> i32 {\n    IN_F64.with(|b| {\n        let mut v = vec![0.0_f64; n.max(1) as usize];\n        let p = v.as_mut_ptr() as usize as i32;\n        b.borrow_mut().push(v);\n        p\n    })\n}\n\n/// Reserva n bytes para una cadena UTF-8 de entrada.\n#[unsafe(export_name = "__alloc_u8")]\npub extern "C" fn alloc_u8(n: i32) -> i32 {\n    IN_U8.with(|b| {\n        let mut v = vec![0_u8; n.max(1) as usize];\n        let p = v.as_mut_ptr() as usize as i32;\n        b.borrow_mut().push(v);\n        p\n    })\n}\n\n/// Libera los buffers de entrada tras la llamada.\n#[unsafe(export_name = "__free_inputs")]\npub extern "C" fn free_inputs() {\n    IN_F64.with(|b| b.borrow_mut().clear());\n    IN_U8.with(|b| b.borrow_mut().clear());\n}\n`);
    }
    if (needCell && !/use std::cell::RefCell;/.test(out)) out = out.replace(/^(\/\/ Generado[^\n]*\n\n)/, '$1use std::cell::RefCell;\n\n');
    out += wr.join('\n');
  } else out += `fn main() {\n${mh}${main}}\n`;
  // resolver marcadores: `mut` solo si se reasigna, `_` si nunca se lee
  out = out.replace(/@@M:([^@]*)@@/g, (_m, k) => mutV.has(k) ? 'mut ' : '').replace(/@@U:([^@]*)@@/g, (_m, k) => (usedV.has(k) && !forceUnused.has(k)) || mutV.has(k) ? '' : '_');
  // sufijos de literal innecesarios (se conservan antes de un método: 2.0_f64.sqrt())
  out = out.replace(/(?<!\w)(?<!\d\.)(-?\d{1,18})_(?:i64|i128)(?!\w)(?!\)?\s*\.[a-z])/g, '$1').replace(/(?<![\w.])(-?\d+\.\d+(?:e-?\d+)?)_f64(?!\w)(?!\)?\s*\.[a-z])/gi, '$1');
  out = out.replace(/_k64\b/g, '_i64').replace(/_kf64\b/g, '_f64');
  // nombres de instancias monomorfizadas: solo los tipos que las distinguen (check_i64, check_bool…)
  {
    const groups = new Map<string, string[]>();
    for (const v of instOf.values()) { const l = groups.get(v.fn) ?? []; if (!l.includes(v.inst)) l.push(v.inst); groups.set(v.fn, l); }
    const ren = new Map<string, string>();
    for (const [fn, insts] of groups) {
      if (insts.length < 2) continue;
      const tys = insts.map(i => (fnParams.get(i) ?? []).filter(t => t.k !== 'lam').map(t => rt(t).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase()));
      const w = Math.max(...tys.map(t => t.length));
      const vary = [...Array(w).keys()].filter(i => new Set(tys.map(t => t[i])).size > 1);
      const names = tys.map(t => `${fn}_${vary.map(i => t[i]).join('_')}`);
      if (new Set(names).size === names.length && vary.length) insts.forEach((i, k) => ren.set(i, names[k]));
    }
    for (const [o, nn] of [...ren].sort((x, y) => y[0].length - x[0].length)) out = out.replace(new RegExp(`\\b${o}(_raw)?\\b`, 'g'), (_m, r) => nn + (r ?? ''));
  }
  if (WIDE) out = out.replace(/^(\/\/ Generado[^\n]*\n\n)/, '$1use ethnum::I256;\n\n');
  return { diag: DIAG.slice(), anyLines: [...ANYL.keys()].sort((a, b) => a - b), anyReasons: [...ANYL.entries()].sort((a, b) => a[0] - b[0]).map(([line, w]) => ({ line, why: [...w] })), code: out, errors, warnings, requiredCrates: [...(usesAny && /spork_spkui_bridge/.test(out) ? ['tiny_http'] : []), ...(WIDE ? ['ethnum'] : []), ...(usesHttp || /\bspork_(http_|fetch_)/.test(out) ? ['ureq'] : [])] };
}
