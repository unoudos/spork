// rs_numemit.ts — emisor Rust para funciones puramente numéricas (f64 + Float32Array/Float64Array/Uint8ClampedArray).
//
// Una función "numérica" es la que rs_infer tipa por completo (parámetros, locales y globals que toca) y solo usa el
// subconjunto soportado aquí. Se emite con tipos nativos (f64 / Vec<T>) y la misma firma dinámica de siempre
// (`fn f(a: Any, ..) -> Any`), con coerción en la entrada, así que el resto del programa no se entera.
// Lo que no encaja en el subconjunto NO se rompe: esa función sigue por el emisor genérico (Any).
import { inferTypes, type InferResult, type NumTy } from './rs_infer';

class Unsupported extends Error {}
const uns = (m: string): never => { throw new Unsupported(m); };

const VEC_CTOR: Record<string, string> = { Float32Array: 'f32', Float64Array: 'f64', Uint8ClampedArray: 'u8' };
const rid = (n: string) => n.replace(/[^A-Za-z0-9_]/g, '_').replace(/^(\d)/, '_$1').replace(/^(as|break|const|continue|crate|else|enum|extern|false|fn|for|if|impl|in|let|loop|match|mod|move|mut|pub|ref|return|self|Self|static|struct|super|trait|true|type|unsafe|use|where|while|async|await|dyn|abstract|become|box|do|final|macro|override|priv|typeof|unsized|virtual|yield|try)$/, 'r#$1').replace('r#self', 'self_').replace('r#Self', 'Self_').replace('r#super', 'super_').replace('r#crate', 'crate_');
const gname = (n: string) => `__G_${rid(n).replace(/^r#/, '').toUpperCase()}`;
const elemOf = (t: NumTy): string => t.slice(4, -1);   // Vec<f32> → f32
const isVecT = (t: NumTy | undefined) => !!t && t.startsWith('Vec<');
const num = (v: string): string => { const n = Number(v); const t = Number.isInteger(n) && !/[eE.]/.test(v) ? `${n}.0` : String(v); return `${t}_f64`; };

export const NUM_HELPERS = `
#[inline(always)] fn __ix(f: f64) -> usize { if f >= 0.0 { f as usize } else { usize::MAX } }
#[inline(always)] fn __min(a: f64, b: f64) -> f64 { if a.is_nan() || b.is_nan() { f64::NAN } else if a < b { a } else { b } }
#[inline(always)] fn __max(a: f64, b: f64) -> f64 { if a.is_nan() || b.is_nan() { f64::NAN } else if a > b { a } else { b } }
#[inline(always)] fn __truthy(a: f64) -> bool { a != 0.0 && !a.is_nan() }
#[inline(always)] fn __u8(a: f64) -> u8 { if a.is_nan() { 0 } else { (a + 0.5).floor().max(0.0).min(255.0) as u8 } }
fn __to_vec_f64(v: &Any) -> Vec<f64> { match v { Any::Array(a) => a.borrow().iter().map(|e| spork_to_num(e)).collect(), _ => Vec::new() } }
fn __vec_to_value<T: Copy + Into<f64>>(v: &[T]) -> Any { Any::Array(Rc::new(RefCell::new(v.iter().map(|e| Any::Num((*e).into())).collect()))) }
`;

export interface NumPlan {
  inf: InferResult;
  code: Map<string, string>;          // función → Rust
  usedGlobals: Set<string>;            // globals que tocan las funciones emitidas
}

interface Env { fn: any; fi: { params: NumTy[]; locals: Map<string, NumTy> }; inf: InferResult; numFns: Set<string>; used: Set<string>; funcs: Map<string, any>; locals: Set<string>; params: Map<string, NumTy>; vecWrites: Set<string>; cache: Set<string>; reads: Set<string>; writes: Set<string>; hasCall: boolean }

function varTy(name: string, env: Env): { kind: 'param' | 'local' | 'global'; t: NumTy } | null {
  if (env.params.has(name)) {
    const own = env.fi.locals.get(name);
    if (own && own !== env.params.get(name)) uns('param reasignado con otro tipo');
    return { kind: 'param', t: env.params.get(name)! };
  }
  if (env.fi.locals.has(name)) return { kind: 'local', t: env.fi.locals.get(name)! };
  if (env.inf.globals.has(name)) return { kind: 'global', t: env.inf.globals.get(name)! };
  return null;
}

function ixKey(k: any, env: Env): string { return `__ix(${ne(k, env)})`; }

// ── expresiones numéricas (→ expresión Rust de tipo f64) ──
function ne(e: any, env: Env): string {
  switch (e?.type) {
    case 'Literal': if (/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(String(e.value))) return num(String(e.value)); return uns('literal no numérico');
    case 'Identifier': {
      if (e.name === 'NAN') { if (!varTy('NAN', env)) return 'f64::NAN'; }
      if (e.name === 'Infinity' && !varTy('Infinity', env)) return 'f64::INFINITY';
      const v = varTy(e.name, env);
      if (!v || v.t !== 'f64') return uns(`'${e.name}' no es f64`);
      if (v.kind === 'global') { env.used.add(e.name); env.reads.add(e.name); if (env.cache.has(e.name)) return `__c_${rid(e.name)}`; return `${gname(e.name)}.with(|__g| __g.get())`; }
      return rid(e.name);
    }
    case 'BinaryOp': {
      const a = () => ne(e.left, env), b = () => ne(e.right, env);
      switch (e.op) {
        case '+': case '-': case '*': case '/': return `(${a()} ${e.op} ${b()})`;
        case '%': return `(${a()} % ${b()})`;
        case '**': return `(${a()}).powf(${b()})`;
      }
      return uns(`operador ${e.op} en contexto numérico`);
    }
    case 'UnaryOp': if (e.op === '-') return `(-${ne(e.argument, env)})`; return uns('unario ' + e.op);
    case 'Ternary': return `(if ${cond(e.test, env)} { ${ne(e.consequent, env)} } else { ${ne(e.alternate, env)} })`;
    case 'IfStatement': {
      if (!e.alternate?.length || e.consequent?.length !== 1 || e.alternate.length !== 1) return uns('if-expresión');
      return `(if ${cond(e.test, env)} { ${ne(e.consequent[0], env)} } else { ${ne(e.alternate[0], env)} })`;
    }
    case 'PropAccess': {
      if (e.object?.type === 'Identifier' && e.object.name === 'Math' && e.prop === 'PI') return 'std::f64::consts::PI';
      if (e.prop === 'length' && e.object?.type === 'Identifier') {
        const v = varTy(e.object.name, env);
        if (!v || !isVecT(v.t)) return uns('length de algo que no es array tipado');
        if (v.kind === 'global') { env.used.add(e.object.name); env.reads.add(e.object.name); if (env.cache.has(e.object.name)) return `(__c_${rid(e.object.name)}.len() as f64)`; return `${gname(e.object.name)}.with(|__g| __g.borrow().len() as f64)`; }
        return `(${rid(e.object.name)}.len() as f64)`;
      }
      return uns('propiedad ' + e.prop);
    }
    case 'IndexAccess': {
      if (e.object?.type !== 'Identifier') return uns('índice sobre expresión');
      const v = varTy(e.object.name, env);
      if (!v || !isVecT(v.t)) return uns('índice sobre algo que no es array tipado');
      if (v.kind === 'global') { env.used.add(e.object.name); env.reads.add(e.object.name); if (env.cache.has(e.object.name)) return `__c_${rid(e.object.name)}.get(${ixKey(e.key, env)}).map(|__v| *__v as f64).unwrap_or(f64::NAN)`; return `${gname(e.object.name)}.with(|__g| __g.borrow().get(${ixKey(e.key, env)}).map(|__v| *__v as f64).unwrap_or(f64::NAN))`; }
      return `${rid(e.object.name)}.get(${ixKey(e.key, env)}).map(|__v| *__v as f64).unwrap_or(f64::NAN)`;
    }
    case 'Call': {
      if (e.isMethod && e.object?.type === 'Identifier' && e.object.name === 'Math') {
        const as = (e.args ?? []).map((a: any) => ne(a, env));
        const one = (f: string) => { if (as.length !== 1) uns('aridad'); return `(${as[0]}).${f}()`; };
        switch (e.name) {
          case 'sin': case 'cos': case 'tan': case 'sqrt': case 'floor': case 'ceil': case 'trunc': case 'abs': case 'exp': case 'atan': case 'asin': case 'acos': case 'log2': case 'log10': return one(e.name);
          case 'log': return one('ln');
          case 'round': if (as.length !== 1) uns('aridad'); return `((${as[0]}) + 0.5).floor()`;
          case 'sign': if (as.length !== 1) uns('aridad'); return `{ let __s = ${as[0]}; if __s > 0.0 { 1.0 } else if __s < 0.0 { -1.0 } else { __s } }`;
          case 'atan2': if (as.length !== 2) uns('aridad'); return `(${as[0]}).atan2(${as[1]})`;
          case 'pow': if (as.length !== 2) uns('aridad'); return `(${as[0]}).powf(${as[1]})`;
          case 'min': if (as.length !== 2) uns('aridad'); return `__min(${as[0]}, ${as[1]})`;
          case 'max': if (as.length !== 2) uns('aridad'); return `__max(${as[0]}, ${as[1]})`;
        }
        return uns('Math.' + e.name);
      }
      if (!e.isMethod && env.numFns.has(e.name)) return `spork_to_num(&${callUser(e, env)})`;
      return uns('llamada ' + e.name);
    }
  }
  return uns('expresión ' + e?.type);
}

function callUser(e: any, env: Env): string {
  env.hasCall = true;
  const callee = env.funcs.get(e.name);
  const args = (e.args ?? []).map((a: any) => {
    if (a?.type === 'Identifier') {
      const v = varTy(a.name, env);
      if (v && isVecT(v.t)) {
        if (v.kind === 'global') { env.used.add(a.name); return `${gname(a.name)}.with(|__g| __vec_to_value(&__g.borrow()))`; }
        return `__vec_to_value(&${rid(a.name)})`;
      }
    }
    return `Any::Num(${ne(a, env)})`;
  });
  while (args.length < (callee?.params ?? []).length) args.push('Any::Nil');
  return `${rid(e.name)}(${args.join(', ')})`;
}

// ── condiciones (→ bool) ──
function cond(e: any, env: Env): string {
  if (e?.type === 'BinaryOp') {
    if (['<', '>', '<=', '>=', '==', '!='].includes(e.op)) return `(${ne(e.left, env)} ${e.op} ${ne(e.right, env)})`;
    if (e.op === 'and' || e.op === '&&') return `(${cond(e.left, env)} && ${cond(e.right, env)})`;
    if (e.op === 'or' || e.op === '||') return `(${cond(e.left, env)} || ${cond(e.right, env)})`;
  }
  if (e?.type === 'UnaryOp' && (e.op === 'not' || e.op === '!')) return `(!${cond(e.argument, env)})`;
  if (e?.type === 'Literal' && (e.value === 'true' || e.value === 'false')) return String(e.value);
  return `__truthy(${ne(e, env)})`;
}

// ── sentencias ──
function body(stmts: any[], env: Env, pad: string): string[] {
  const out: string[] = [];
  for (const s of stmts ?? []) out.push(...stmt(s, env, pad));
  return out;
}

function vecWriteTo(name: string, key: any, val: any, env: Env, pad: string): string {
  const v = varTy(name, env);
  if (!v || !isVecT(v.t)) return uns('IndexAssign sobre algo que no es array tipado');
  const T = elemOf(v.t);
  const conv = T === 'u8' ? `__u8(__v)` : `__v as ${T}`;
  if (v.kind === 'param') return uns('escritura en parámetro array');
  if (v.kind === 'global') { env.used.add(name); env.writes.add(name); return `${pad}{ let __v = ${ne(val, env)}; let __i = ${ixKey(key, env)}; ${gname(name)}.with(|__g| { if let Some(__s) = __g.borrow_mut().get_mut(__i) { *__s = ${conv}; } }); }`; }
  return `${pad}{ let __v = ${ne(val, env)}; let __i = ${ixKey(key, env)}; if let Some(__s) = ${rid(name)}.get_mut(__i) { *__s = ${conv}; } }`;
}

function stmt(s: any, env: Env, pad: string): string[] {
  switch (s?.type) {
    case 'GlobalDecl': return [];
    case 'Assign': case 'LocalVar': {
      const v = varTy(s.name, env);
      if (!v) return uns('variable desconocida ' + s.name);
      if (v.kind === 'param' && v.t !== 'f64') return uns('param array reasignado');
      if (isVecT(v.t)) {
        const val = s.value;
        let init: string;
        if (val?.type === 'Call' && !val.isMethod && VEC_CTOR[val.name] && (val.args ?? []).length === 1) {
          const T = VEC_CTOR[val.name]; if (`Vec<${T}>` !== v.t) return uns('tipo de array distinto');
          init = `vec![${T === 'u8' ? '0u8' : T === 'f32' ? '0.0f32' : '0.0f64'}; { let __n = ${ne(val.args[0], env)}; if __n >= 0.0 { __n as usize } else { 0 } }]`;
        } else if (val?.type === 'Identifier' && varTy(val.name, env)?.kind === 'local' && varTy(val.name, env)!.t === v.t) {
          init = `std::mem::take(&mut ${rid(val.name)})`;   // movimiento (el local origen queda vacío)
        } else return uns('asignación de array no soportada');
        if (v.kind === 'global') { env.used.add(s.name); env.writes.add(s.name); return [`${pad}{ let __nv = ${init}; ${gname(s.name)}.with(|__g| *__g.borrow_mut() = __nv); }`]; }
        return [`${pad}${rid(s.name)} = ${init};`];
      }
      if (v.t !== 'f64') return uns('asignación a variable no f64');
      if (v.kind === 'global') { env.used.add(s.name); env.writes.add(s.name); return [`${pad}{ let __nv = ${ne(s.value, env)}; ${gname(s.name)}.with(|__g| __g.set(__nv)); }`]; }
      return [`${pad}${rid(s.name)} = ${ne(s.value, env)};`];
    }
    case 'CompoundAssign': {
      const v = varTy(s.name, env);
      if (!v || v.t !== 'f64' || !['+=', '-=', '*=', '/=', '%='].includes(s.op)) return uns('compound');
      const op = s.op.slice(0, -1);
      if (v.kind === 'global') { env.used.add(s.name); env.writes.add(s.name); return [`${pad}{ let __r = ${ne(s.value, env)}; ${gname(s.name)}.with(|__g| __g.set(__g.get() ${op} __r)); }`]; }
      return [`${pad}${rid(s.name)} = ${rid(s.name)} ${op} (${ne(s.value, env)});`];
    }
    case 'IndexAssign': {
      if (s.object?.type !== 'Identifier') return uns('IndexAssign sobre expresión');
      return [vecWriteTo(s.object.name, s.key, s.value, env, pad)];
    }
    case 'IfStatement': {
      const out = [`${pad}if ${cond(s.test, env)} {`, ...body(s.consequent, env, pad + '    ')];
      const alt = s.alternate ?? [];
      if (alt.length) { out.push(`${pad}} else {`, ...body(alt, env, pad + '    ')); }
      out.push(`${pad}}`);
      return out;
    }
    case 'WhileLoop': { const c = cond(s.test, env); return [`${pad}${c.trim() === 'true' ? 'loop' : 'while ' + c} {`, ...body(s.body, env, pad + '    '), `${pad}}`]; }
    case 'Break': return [`${pad}break;`];
    case 'Continue': return [`${pad}continue;`];
    case 'ForLoop': {
      const r = s.iterable;
      if (r?.type !== 'RangeOp' || r.step || typeof s.var !== 'string') return uns('for no soportado');
      const v = varTy(s.var, env);
      if (!v || v.kind === 'param' || v.t !== 'f64') return uns('variable de bucle');
      const extra = r.op === '..' ? 1 : 0;   // `a..b` incluye b, `a...b` lo excluye (igual que el emisor genérico)
      const id = rid(s.var), f = `__f${pad.length}`, t = `__t${pad.length}`;
      const asg = v.kind === 'global' ? (env.used.add(s.var), env.writes.add(s.var), `${gname(s.var)}.with(|__g| __g.set(__x));`) : `${id} = __x;`;
      return [`${pad}{ let ${f}: i64 = (${ne(r.from, env)}) as i64; let ${t}: i64 = (${ne(r.to, env)}) as i64;`,
        `${pad}  let __dir: i64 = if ${f} <= ${t} { 1 } else { -1 }; let __end: i64 = if ${f} <= ${t} { ${t} + ${extra} } else { ${t} - ${extra} };`,
        `${pad}  for __k in 0..(__end - ${f}).abs() {`, `${pad}    let __x = (${f} + __dir * __k) as f64; ${asg}`, ...body(s.body, env, pad + '    '), `${pad}  } }`];
    }
    case 'Return': {
      if (!s.value) return [`${pad}return Any::Nil;`];
      return [`${pad}return Any::Num(${ne(s.value, env)});`];
    }
    case 'Call': {
      if (s.isMethod && s.object?.type === 'Identifier') {
        const v = varTy(s.object.name, env);
        if (v && isVecT(v.t)) return [vecMethod(s, v, env, pad)];
      }
      if (!s.isMethod && env.numFns.has(s.name)) return [`${pad}let _ = ${callUser(s, env)};`];
      return uns('llamada como sentencia ' + s.name);
    }
  }
  return uns('sentencia ' + s?.type);
}

// x.set(y) / x.copyWithin(t, s, e) / x.fill(v)
function vecMethod(s: any, v: { kind: string; t: NumTy }, env: Env, pad: string): string {
  const name = s.object.name, T = elemOf(v.t);
  if (v.kind === 'param') uns('método de escritura sobre parámetro');
  const withVec = (inner: (x: string) => string) => {
    if (v.kind === 'global') { env.used.add(name); env.writes.add(name); return `${gname(name)}.with(|__g| { let mut __x = __g.borrow_mut(); ${inner('__x')} })`; }
    return `{ let mut __x = &mut ${rid(name)}; ${inner('__x')} }`;
  };
  switch (s.name) {
    case 'fill': {
      if ((s.args ?? []).length !== 1) uns('fill');
      const val = ne(s.args[0], env); const c = T === 'u8' ? '__u8(__v)' : `__v as ${T}`;
      return `${pad}{ let __v = ${val}; ${withVec(x => `for __s in ${x}.iter_mut() { *__s = ${c}; }`)} }`;
    }
    case 'copyWithin': {
      const a = s.args ?? []; if (a.length < 2 || a.length > 3) uns('copyWithin');
      const t = ne(a[0], env), st = ne(a[1], env), en = a[2] ? ne(a[2], env) : 'f64::INFINITY';
      return `${pad}{ let (__t, __s0, __e0) = (${t}, ${st}, ${en}); ${withVec(x => `let __n = ${x}.len(); let __s = __ix(__s0).min(__n); let __e = if __e0 >= 0.0 { (__e0.min(__n as f64)) as usize } else { 0 }; let __t = __ix(__t).min(__n); if __s < __e { let __cnt = (__e - __s).min(__n - __t); ${x}.copy_within(__s..__s + __cnt, __t); }`)} }`;
    }
    case 'set': {
      const a = s.args ?? []; if (a.length !== 1 || a[0]?.type !== 'Identifier') uns('set');
      const sv = varTy(a[0].name, env); if (!sv || !isVecT(sv.t)) uns('set con algo que no es array tipado');
      const src = sv!.kind === 'global' ? (env.used.add(a[0].name), `${gname(a[0].name)}.with(|__g| __g.borrow().iter().map(|__v| *__v as f64).collect::<Vec<f64>>())`) : `${rid(a[0].name)}.iter().map(|__v| *__v as f64).collect::<Vec<f64>>()`;
      const c = T === 'u8' ? '__u8(__v)' : `__v as ${T}`;
      return `${pad}{ let __src: Vec<f64> = ${src}; ${withVec(x => `for (__i, __v) in __src.iter().enumerate() { let __v = *__v; if let Some(__s) = ${x}.get_mut(__i) { *__s = ${c}; } }`)} }`;
    }
  }
  return uns('método ' + s.name);
}

const STMT_TYPES = new Set(['Assign','LocalVar','CompoundAssign','IndexAssign','IfStatement','WhileLoop','ForLoop','Return','Break','Continue','GlobalDecl']);

function emitFn(f: any, inf: InferResult, numFns: Set<string>, funcs: Map<string, any>, used: Set<string>): string {
  // pasada 1 sin caché: descubre qué globals lee/escribe y si llama a otras funciones
  const probe = { reads: new Set<string>(), writes: new Set<string>(), hasCall: false };
  emitFn2(f, inf, numFns, funcs, new Set(), new Set(), probe);
  const cache = probe.hasCall ? new Set<string>() : new Set([...probe.reads].filter(n => !probe.writes.has(n)));
  return emitFn2(f, inf, numFns, funcs, used, cache, probe);
}

function emitFn2(f: any, inf: InferResult, numFns: Set<string>, funcs: Map<string, any>, used: Set<string>, cache: Set<string>, probe: { reads: Set<string>; writes: Set<string>; hasCall: boolean }): string {
  if ((f.decorators ?? []).includes('@memo')) uns('@memo: lo gestiona el emisor general (caché)');
  const fi = inf.funcs.get(f.name)!;
  const params = new Map<string, NumTy>();
  (f.params ?? []).forEach((p: any, i: number) => { if (p.splat || p.kwargs || p.defaultValue) uns('parámetros especiales'); params.set(p.name, fi.params[i]); });
  for (const [n, t] of params) if (t === 'dyn') { /* parámetro sin uso numérico claro */ uns(`parámetro '${n}' no tipable`); }
  const env: Env = { fn: f, fi, inf, numFns, used, funcs, locals: new Set(), params, vecWrites: new Set(), cache, reads: probe.reads, writes: probe.writes, hasCall: false };
  for (const [n, t] of fi.locals) if (t === 'dyn' && !params.has(n)) uns(`local '${n}' dinámico`);
  // El último valor de la función es su retorno (retorno implícito)
  const stmts = [...(f.body ?? [])];
  const last = stmts[stmts.length - 1];
  let tail = '';
  if (last && !STMT_TYPES.has(last.type) && !(last.type === 'Call' && (last.isMethod || !numFns.has(last.name)))) { stmts.pop(); tail = `    return Any::Num(${ne(last, env)});`; }
  const lines: string[] = [];
  const pre: string[] = [];
  for (const p of f.params ?? []) {
    const t = params.get(p.name)!;
    if (t === 'f64') lines.push(`    let mut ${rid(p.name)}: f64 = spork_to_num(&${rid(p.name)});`);
    else if (t === 'Vec<f64>') lines.push(`    let ${rid(p.name)}: Vec<f64> = __to_vec_f64(&${rid(p.name)});`);
    else uns('tipo de parámetro ' + t);
  }
  for (const [n, t] of fi.locals) {
    if (params.has(n)) continue;
    if (inf.globals.has(n) && !fi.locals.has(n)) continue;
    lines.push(t === 'f64' ? `    let mut ${rid(n)}: f64 = 0.0;` : `    let mut ${rid(n)}: ${t} = Vec::new();`);
  }
  const bodyLines = body(stmts, env, '    ');
  probe.hasCall = probe.hasCall || env.hasCall;
  for (const n of cache) {
    const t = inf.globals.get(n)!;
    pre.push(t === 'f64' ? `    let __c_${rid(n)}: f64 = ${gname(n)}.with(|__g| __g.get());` : `    let __c_${rid(n)}: &Vec<${elemOf(t)}> = unsafe { &*${gname(n)}.with(|__g| __g.as_ptr()) };`);
  }
  lines.push(...pre, ...bodyLines);
  if (tail) lines.push(tail);
  lines.push('    Any::Nil');
  const sig = (f.params ?? []).map((p: any) => `${rid(p.name)}: Any`).join(', ');
  return `fn ${rid(f.name)}(${sig}) -> Any {\n${lines.join('\n')}\n}`;
}

/** Planifica qué funciones se emiten en nativo. Itera: un Vec global tocado por código que no es numérico pasa a dyn. */
export function planNumeric(astBody: any[]): NumPlan {
  const funcs = new Map<string, any>();
  for (const n of astBody) if (n?.type === 'FunctionDef' && n.name) funcs.set(n.name, n);
  const forceDyn = new Set<string>();
  // Vec globals referenciados en el código de nivel de módulo (no es numérico) → dyn
  const topIds = new Set<string>();
  (function scan(x: any) {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(scan); return; }
    if (x.type === 'FunctionDef') return;
    if (x.type === 'Identifier') topIds.add(x.name);
    if (['Assign', 'LocalVar', 'CompoundAssign', 'IndexAssign'].includes(x.type) && typeof x.name === 'string') topIds.add(x.name);
    for (const k in x) if (k !== 'line' && k !== 'type') scan(x[k]);
  })(astBody);
  let inf!: InferResult, code = new Map<string, string>(), used = new Set<string>();
  for (let round = 0; round < 12; round++) {
    inf = inferTypes(astBody, forceDyn);
    for (const [g, t] of inf.globals) if (isVecT(t) && topIds.has(g) && !forceDyn.has(g)) forceDyn.add(g);
    if (inferTypes(astBody, forceDyn) && [...inf.globals].some(([g, t]) => isVecT(t) && forceDyn.has(g))) { inf = inferTypes(astBody, forceDyn); }
    // candidatos: funciones cuyo análisis no es dyn; se descartan en cadena las que llaman a no-candidatas
    let numFns = new Set<string>([...funcs.keys()]);
    let changed = true;
    let res = new Map<string, string>();
    let usedAll = new Set<string>();
    const failed = new Map<string, string>();
    while (changed) {
      changed = false; res = new Map(); usedAll = new Set();
      for (const name of [...numFns]) {
        const used1 = new Set<string>();
        try { res.set(name, emitFn(funcs.get(name), inf, numFns, funcs, used1)); for (const u of used1) usedAll.add(u); }
        catch (e) { if (!(e instanceof Unsupported)) throw e; failed.set(name, e.message); numFns.delete(name); changed = true; }
      }
    }
    // un Vec global tocado por una función fallida (que no pasó a nativo) debe ser dyn
    let grew = false;
    for (const name of failed.keys()) {
      (function scan(x: any) {
        if (!x || typeof x !== 'object') return;
        if (Array.isArray(x)) { x.forEach(scan); return; }
        if (x.type === 'FunctionDef') return;
        const nm = x.type === 'Identifier' ? x.name : (['Assign','LocalVar','CompoundAssign','IndexAssign'].includes(x.type) ? x.name : null);
        if (nm && isVecT(inf.globals.get(nm)) && !forceDyn.has(nm) && !(funcs.get(name).params ?? []).some((p: any) => p.name === nm)) { forceDyn.add(nm); grew = true; }
        for (const k in x) if (k !== 'line' && k !== 'type') scan(x[k]);
      })(funcs.get(name).body);
    }
    (globalThis as any).__numFailed = failed;
    code = res; used = usedAll;
    if (!grew) break;
  }
  return { inf, code, usedGlobals: used };
}
