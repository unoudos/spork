// rs_infer.ts — inferencia gradual de tipos numéricos para el target Rust (solo análisis).
//
// Reglas:
//  • Todo número inferido es f64 (misma semántica que JS). Los índices de Vec se convierten con `as usize`.
//  • Float32Array / Float64Array / Uint8ClampedArray → Vec<f32> / Vec<f64> / Vec<u8>.
//  • Retículo por variable: bottom (sin información) < f64 | Vec<..> < dyn (Any).
//    Dos tipos distintos → dyn. Cualquier forma no entendida → dyn.
//  • Variables: globals (`global a, b` y asignadas a nivel de módulo), parámetros (join de los argumentos
//    de todas las llamadas por nombre) y locales por función.
//  • Si una función se usa como valor, tiene closures o nadie la llama, sus parámetros/locales quedan dyn
//    (los globals asignados dentro siguen contando).
export type NumTy = 'f64' | 'Vec<f32>' | 'Vec<f64>' | 'Vec<u8>' | 'dyn';
type Ty = NumTy | null; // null = bottom

export interface InferResult {
  globals: Map<string, NumTy>;
  funcs: Map<string, { params: NumTy[]; locals: Map<string, NumTy>; ret: NumTy | null }>;
}

const VEC: Record<string, NumTy> = { Float32Array: 'Vec<f32>', Float64Array: 'Vec<f64>', Uint8ClampedArray: 'Vec<u8>' };
const MATH1 = new Set(['sin','cos','tan','sqrt','floor','ceil','round','trunc','abs','exp','log','atan','asin','acos','log2','log10','sign']);
const MATH2 = new Set(['atan2','min','max','pow']);
const ARITH = new Set(['+','-','*','/','%','**']);
const CLOSURE = new Set(['Lambda','FunctionExpr','BeginRescue','AsyncFunctionDef','RawBun','RawRust','RawHtml','RawPython','TargetBlock','RawJs','RawTs','RawPS','WasmBlock','WasmcBlock']);

const join = (a: Ty, b: Ty): Ty => a === null ? b : b === null ? a : a === b ? a : 'dyn';
const isVec = (t: Ty) => typeof t === 'string' && t.startsWith('Vec<');

export function inferTypes(body: any[], forceDyn: Set<string> = new Set()): InferResult {
  const funcs = new Map<string, any>();
  for (const n of body) if (n?.type === 'FunctionDef' && n.name) funcs.set(n.name, n);

  const globalNames = new Set<string>();
  (function scan(x: any) {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(scan); return; }
    if (x.type === 'GlobalDecl') for (const v of x.vars ?? []) globalNames.add(v);
    for (const k in x) if (k !== 'line' && k !== 'type') scan(x[k]);
  })(body);
  const declaredGlobals = new Set(globalNames);
  (function scanTop(x: any) {   // todo nombre asignado a nivel de módulo (también dentro de if/for/while), sin entrar en funciones
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(scanTop); return; }
    if (x.type === 'FunctionDef') return;
    if (['Assign','TypedAssign','LocalVar','CompoundAssign'].includes(x.type) && typeof x.name === 'string') globalNames.add(x.name);
    if (x.type === 'ForLoop' && typeof x.var === 'string') globalNames.add(x.var);
    for (const k in x) if (k !== 'line' && k !== 'type') scanTop(x[k]);
  })(body);

  const hasClosure = (x: any): boolean => {
    if (!x || typeof x !== 'object') return false;
    if (Array.isArray(x)) return x.some(hasClosure);
    if (CLOSURE.has(x.type)) return true;
    for (const k in x) if (k !== 'line' && k !== 'type' && hasClosure(x[k])) return true;
    return false;
  };

  const usedAsValue = new Set<string>();
  const called = new Set<string>();
  (function scan(x: any) {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(scan); return; }
    if (x.type === 'Identifier' && funcs.has(x.name)) usedAsValue.add(x.name);
    if (x.type === 'Call' && !x.isMethod && funcs.has(x.name)) called.add(x.name);
    for (const k in x) if (k !== 'line' && k !== 'type') scan(x[k]);
  })(body);


  // Tipo de un parámetro según SU USO en el cuerpo (coerción en la entrada): solo contextos numéricos → f64;
  // solo x[i] / x.length (lectura) → Vec<f64> (copia al entrar); cualquier otro uso → dyn.
  const CMP = new Set(['<','>','<=','>=','==','!=']);
  function paramUsage(f: any, p: string): NumTy {
    let num = false, vec = false, other = false;
    const mark = (k: string) => { if (k === 'num') num = true; else if (k === 'vec') vec = true; else other = true; };
    (function v(x: any, k: string) {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(c => v(c, k)); return; }
      switch (x.type) {
        case 'FunctionDef': return;
        case 'Identifier': if (x.name === p) mark(k); return;
        case 'BinaryOp': { const kk = ARITH.has(x.op) || CMP.has(x.op) ? 'num' : 'other'; v(x.left, kk); v(x.right, kk); return; }
        case 'UnaryOp': v(x.argument, x.op === '-' ? 'num' : 'other'); return;
        case 'Ternary': v(x.test, 'other'); v(x.consequent, k); v(x.alternate, k); return;
        case 'IfStatement': v(x.test, 'other'); v(x.consequent, 'other'); v(x.alternate, 'other'); return;
        case 'Assign': case 'LocalVar': case 'CompoundAssign': v(x.value, 'num'); return;
        case 'Return': v(x.value, 'num'); return;
        case 'IndexAssign': v(x.object, 'other'); v(x.key, 'num'); v(x.value, 'num'); return;
        case 'IndexAccess': v(x.object, 'vec'); v(x.key, 'num'); return;
        case 'PropAccess': v(x.object, x.prop === 'length' ? 'vec' : 'other'); return;
        case 'ForLoop': if (x.var === p) other = true; if (x.iterable?.type === 'RangeOp') { v(x.iterable.from, 'num'); v(x.iterable.to, 'num'); if (x.iterable.step) v(x.iterable.step, 'other'); } else v(x.iterable, 'other'); v(x.body, 'other'); return;
        case 'WhileLoop': v(x.test, 'other'); v(x.body, 'other'); return;
        case 'Call': {
          if (x.isMethod && x.object?.type === 'Identifier' && x.object.name === 'Math') { v(x.args, 'num'); return; }
          if (!x.isMethod && VEC[x.name]) { v(x.args, 'num'); return; }
          if (x.isMethod && ['fill','copyWithin'].includes(x.name)) { v(x.object, 'other'); v(x.args, 'num'); return; }
          v(x.object, 'other'); v(x.args, 'other'); return;
        }
      }
      for (const kk in x) if (kk !== 'line' && kk !== 'type') v(x[kk], 'other');
    })(f.body, 'other');
    if (other || (num && vec)) return 'dyn';
    return vec ? 'Vec<f64>' : 'f64';
  }
  const G = new Map<string, Ty>();
  const P = new Map<string, Ty[]>();
  const L = new Map<string, Map<string, Ty>>();
  const R = new Map<string, Ty>();
  const dynFn = new Set<string>();
  for (const [name, f] of funcs) {
    P.set(name, (f.params ?? []).map((p: any) => (hasClosure(f.body) || usedAsValue.has(name)) ? 'dyn' : paramUsage(f, p.name)));
    L.set(name, new Map());
    R.set(name, null);
    if (hasClosure(f.body) || usedAsValue.has(name) || (f.params ?? []).some((p: any) => p.splat || p.kwargs || p.defaultValue)) dynFn.add(name);
  }
  for (const g of globalNames) G.set(g, forceDyn.has(g) ? 'dyn' : null);

  let changed = false;
  const upd = (m: Map<string, Ty>, k: string, t: Ty) => { const o = m.get(k) ?? null; const j = join(o, t); if (j !== o) { m.set(k, j); changed = true; } };

  // Los nombres declarados `global` dentro de cada función (los demás, asignados, son locales)
  const fnGlobals = new Map<string, Set<string>>();
  for (const [name, f] of funcs) {
    const s = new Set<string>(declaredGlobals);   // `global x` a nivel de módulo vale para todas las funciones
    (function scan(x: any) {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(scan); return; }
      if (x.type === 'GlobalDecl') for (const v of x.vars ?? []) s.add(v);
      for (const k in x) if (k !== 'line' && k !== 'type') scan(x[k]);
    })(f.body);
    fnGlobals.set(name, s);
  }
  // Un nombre es local de la función si se asigna (o es parámetro) y no está declarado `global` en ella.
  // El emisor Rust promueve a global todo nombre asignado a nivel de módulo (Assign/TypedAssign directos) que una función
  // reasigna (scanMutations): para el análisis esos nombres NO son locales de la función (salvo parámetros).
  const moduleAssigned = new Set<string>();
  for (const n of body) if (n?.type === 'Assign' || n?.type === 'TypedAssign' || n?.type === 'LocalVar') moduleAssigned.add(n.name);
  const localsOf = new Map<string, Set<string>>();
  for (const [name, f] of funcs) {
    const s = new Set<string>((f.params ?? []).map((p: any) => p.name));
    (function scan(x: any) {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(scan); return; }
      if (x.type === 'FunctionDef') return;
      if (['Assign','LocalVar','TypedAssign','CompoundAssign'].includes(x.type) && typeof x.name === 'string' && !fnGlobals.get(name)!.has(x.name) && !moduleAssigned.has(x.name)) s.add(x.name);
      if (x.type === 'ForLoop' && typeof x.var === 'string' && !moduleAssigned.has(x.var)) s.add(x.var);
      for (const k in x) if (k !== 'line' && k !== 'type') scan(x[k]);
    })(f.body);
    localsOf.set(name, s);
  }
  const isLocal = (name: string, fn: string | null) => !!fn && localsOf.get(fn)!.has(name);

  function lookup(name: string, fn: string | null): Ty {
    if (fn && isLocal(name, fn)) {
      if (dynFn.has(fn)) return 'dyn';
      const f = funcs.get(fn);
      const pi = (f.params ?? []).findIndex((p: any) => p.name === name);
      const own = L.get(fn)!.get(name) ?? null;
      return pi >= 0 ? join(P.get(fn)![pi], own) : own;
    }
    if (globalNames.has(name)) return G.get(name) ?? null;
    return 'dyn';
  }

  function ty(e: any, fn: string | null): Ty {
    if (!e || typeof e !== 'object') return 'dyn';
    switch (e.type) {
      case 'Literal': return /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(String(e.value)) ? 'f64' : 'dyn';
      case 'Identifier': if ((e.name === 'NAN' || e.name === 'Infinity') && !globalNames.has(e.name) && !(fn && isLocal(e.name, fn))) return 'f64'; return lookup(e.name, fn);
      case 'Ternary': return join(ty(e.consequent, fn), ty(e.alternate, fn));
      case 'BinaryOp': {
        if (!ARITH.has(e.op)) return 'dyn';
        const a = ty(e.left, fn), b = ty(e.right, fn);
        if (a === null || b === null) return null;
        return a === 'f64' && b === 'f64' ? 'f64' : 'dyn';
      }
      case 'UnaryOp': { if (e.op !== '-') return 'dyn'; const a = ty(e.argument, fn); return a === null ? null : a === 'f64' ? 'f64' : 'dyn'; }
      case 'PropAccess': {
        if (e.object?.type === 'Identifier' && e.object.name === 'Math' && e.prop === 'PI') return 'f64';
        if (e.prop === 'length') { const o = ty(e.object, fn); return o === null ? null : isVec(o) ? 'f64' : 'dyn'; }
        return 'dyn';
      }
      case 'IndexAccess': {
        const o = ty(e.object, fn), k = ty(e.key, fn);
        if (o === null || k === null) return null;
        return isVec(o) && k === 'f64' ? 'f64' : 'dyn';
      }
      case 'IfStatement': {
        const last = (b: any[]) => (Array.isArray(b) && b.length ? b[b.length - 1] : null);
        if (!e.alternate) return 'dyn';
        return join(ty(last(e.consequent), fn), ty(last(e.alternate), fn));
      }
      case 'Call': {
        if (e.isMethod && e.object?.type === 'Identifier' && e.object.name === 'Math') {
          const as = (e.args ?? []).map((a: any) => ty(a, fn));
          if (as.some((t: Ty) => t === null)) return null;
          const ok = as.every((t: Ty) => t === 'f64');
          if (MATH1.has(e.name) && as.length === 1) return ok ? 'f64' : 'dyn';
          if (MATH2.has(e.name) && as.length === 2) return ok ? 'f64' : 'dyn';
          return 'dyn';
        }
        if (!e.isMethod && VEC[e.name] && (e.args ?? []).length === 1) {
          const a = ty(e.args[0], fn);
          return a === null ? null : a === 'f64' ? VEC[e.name] : 'dyn';
        }
        if (!e.isMethod && funcs.has(e.name) && !dynFn.has(e.name)) return R.get(e.name) ?? null;
        return 'dyn';
      }
      default: return 'dyn';
    }
  }

  function assign(name: string, t: Ty, fn: string | null) {
    if (fn && isLocal(name, fn)) { upd(L.get(fn)!, name, dynFn.has(fn) ? 'dyn' : t); return; }
    upd(G, name, t);
  }

  function walk(x: any, fn: string | null) {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(s => walk(s, fn)); return; }
    switch (x.type) {
      case 'FunctionDef': return;
      case 'Assign': case 'LocalVar': assign(x.name, ty(x.value, fn), fn); walk(x.value, fn); return;
      case 'TypedAssign': assign(x.name, 'dyn', fn); return;
      case 'CompoundAssign': {
        const v = ty(x.value, fn), cur = lookup(x.name, fn);
        const t: Ty = v === null || cur === null ? null : (['+=','-=','*=','/=','%='].includes(x.op) && v === 'f64' && cur === 'f64') ? 'f64' : 'dyn';
        assign(x.name, t, fn); walk(x.value, fn); return;
      }
      case 'IndexAssign': {
        const o = ty(x.object, fn), v = ty(x.value, fn);
        if (x.object?.type === 'Identifier' && o !== null && v !== null && !(isVec(o) && v === 'f64')) assign(x.object.name, 'dyn', fn);
        walk(x.value, fn); walk(x.key, fn); return;
      }
      case 'ForLoop': if (typeof x.var === 'string') assign(x.var, 'f64', fn); break;
      case 'Return': if (fn) { const o = R.get(fn) ?? null; const j = join(o, ty(x.value, fn)); if (j !== o) { R.set(fn, j); changed = true; } } break;
      case 'Call': {
        break;
      }
      case 'DestructureAssign': for (const n of x.names ?? []) assign(n, 'dyn', fn); break;
    }
    for (const k in x) if (k !== 'line' && k !== 'type') walk(x[k], fn);
  }

  // ── Escapes de arrays: un Vec solo puede usarse como x[i], x[i] = v, x.length, x.set(y), x.copyWithin(..),
  //    x.fill(v), argumento de una función inferida con ese mismo tipo, o `global = local` (movimiento).
  //    Cualquier otro uso (pasarlo a código dinámico, devolverlo, guardarlo en una estructura…) lo vuelve dyn.
  const isParam = (name: string, fn: string | null) => !!fn && (funcs.get(fn).params ?? []).some((p: any) => p.name === name);
  function escapeId(e: any, fn: string | null) {
    if (e?.type === 'Identifier' && isVec(lookup(e.name, fn))) assign(e.name, 'dyn', fn);
  }
  function uses(x: any, fn: string | null) {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(c => uses(c, fn)); return; }
    switch (x.type) {
      case 'FunctionDef': return;
      case 'IndexAccess': if (x.object?.type !== 'Identifier') uses(x.object, fn); uses(x.key, fn); return;
      case 'IndexAssign': if (x.object?.type !== 'Identifier') uses(x.object, fn); uses(x.key, fn); uses(x.value, fn); return;
      case 'PropAccess': if (x.prop === 'length' && x.object?.type === 'Identifier') return; break;
      case 'Assign': case 'LocalVar': {
        const v = x.value;
        if (v?.type === 'Identifier') {
          // `a = b`: b solo puede ser un local no-parámetro que se mueve a un global
          const dst = x.name, srcLocal = isLocal(v.name, fn) && !isParam(v.name, fn);
          if (!(srcLocal && !isLocal(dst, fn))) escapeId(v, fn);
          return;
        }
        uses(v, fn); return;
      }
      case 'Call': {
        if (x.isMethod && x.object?.type === 'Identifier' && ['set','copyWithin','fill'].includes(x.name) && isVec(lookup(x.object.name, fn))) {
          for (const a of x.args ?? []) { if (a?.type === 'Identifier') { if (x.name !== 'set' || !isVec(lookup(a.name, fn))) escapeId(a, fn); } else uses(a, fn); }
          return;
        }
        if (!x.isMethod && funcs.has(x.name)) {
          for (const a of x.args ?? []) if (a?.type !== 'Identifier') uses(a, fn);   // un Vec pasado a una función se convierte por copia
          return;
        }
        if (x.isMethod && x.object?.type === 'Identifier' && x.object.name === 'Math') { uses(x.args, fn); return; }
        break;
      }
      case 'Identifier': escapeId(x, fn); return;
    }
    for (const k in x) if (k !== 'line' && k !== 'type') uses(x[k], fn);
  }

  for (let iter = 0; iter < 30; iter++) {
    changed = false;
    walk(body.filter(n => n?.type !== 'FunctionDef'), null);
    for (const [name, f] of funcs) walk(f.body, name);
    uses(body.filter(n => n?.type !== 'FunctionDef'), null);
    for (const [name, f] of funcs) uses(f.body, name);
    if (!changed) break;
  }

  const out: InferResult = { globals: new Map(), funcs: new Map() };
  const fin = (t: Ty): NumTy => t ?? 'dyn';
  for (const [g, t] of G) out.globals.set(g, fin(t));
  for (const [name, f] of funcs) {
    const dyn = dynFn.has(name);
    const params = (P.get(name) ?? []).map(t => dyn ? 'dyn' : fin(t));
    const locals = new Map<string, NumTy>();
    for (const [k, t] of L.get(name)!) locals.set(k, dyn ? 'dyn' : fin(t));
    out.funcs.set(name, { params, locals, ret: R.get(name) === null ? null : (dyn ? 'dyn' : fin(R.get(name)!)) });
  }
  return out;
}
