// rs_autoann.ts — anotación automática de tipos para el camino clásico de #@rs-spk (# TYPED: false).
//
// Idea (híbrido estático/dinámico): el camino clásico compila todo con Any; las funciones
// totalmente anotadas (`fn fib(n: int) -> int`) ya salen como Rust nativo. Esta pasada anota SOLA
// las funciones sin anotar cuando es seguro, de modo que el clásico las emita nativas:
//
//   1. la función es de nivel superior, sin splat/kwargs/valores por defecto/decoradores ni anotaciones;
//   2. nunca se usa como valor (solo se llama) y tiene al menos una llamada desde fuera de sí misma;
//   3. en TODAS las llamadas, los argumentos tienen tipo conocido y coherente (int / float / bool);
//   4. rs_typed (emitTyped) compila la función con esos tipos sin errores, y su firma coincide.
//
// Lo que no cumpla algo se queda como está (Any). No cambia el resultado salvo en la semántica
// numérica de int (i64) frente a f64 del clásico: por eso se descartan funciones con `/` o `**`.
// Desactivar con `# AUTOTYPE: false`.

import { emitTyped } from './rs_typed';

type Ty = 'int' | 'float' | 'bool';
const RS2SP: Record<string, Ty> = { i64: 'int', f64: 'float', bool: 'bool' };
const isNode = (x: any) => x && typeof x === 'object' && typeof x.type === 'string';

function walk(n: any, fn: (n: any, parent: any, key: string) => void, parent: any = null, key = ''): void {
  if (Array.isArray(n)) { n.forEach((c, i) => walk(c, fn, parent, String(i))); return; }
  if (!n || typeof n !== 'object') return;
  if (isNode(n)) fn(n, parent, key);
  for (const k of Object.keys(n)) { const v = n[k]; if (v && typeof v === 'object') walk(v, fn, n, k); }
}

function litTy(v: any): Ty | null {
  const s = String(v);
  if (/^-?\d+$/.test(s)) return 'int';
  if (/^-?\d+\.\d+([eE][-+]?\d+)?$/.test(s)) return 'float';
  return null;
}

const annotated = (f: any) => (f.params ?? []).length > 0 && (f.params ?? []).every((p: any) => !!p.typeName) && !!f.returnType;
const plain = (f: any) => f.type === 'FunctionDef' && !(f.decorators ?? []).length && !f.returnType
  && (f.params ?? []).length > 0 && (f.params ?? []).every((p: any) => !p.typeName && !p.splat && !p.kwargs && !p.defaultValue);

export function autoAnnotate(ast: any): string[] {
  const body: any[] = ast.body ?? [];
  const notes: string[] = [];
  const consts = new Map<string, Ty>();   // `let x = <literal>` inmutables de nivel superior
  for (const n of body) if (n.type === 'LocalVar' && n.isConst && n.value?.type === 'Literal') { const t = litTy(n.value.value); if (t) consts.set(n.name, t); }
  const topNames = new Set<string>(body.filter(n => n.type === 'FunctionDef').map(n => n.name));

  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    const fns = body.filter(plain);
    for (const f of fns) {
      if (f.__noauto) continue;
      // 2. usos: llamadas y usos como valor
      const sites: { args: any[]; fn: string | null }[] = [];
      let asValue = false, bad = false;
      const visit = (n: any, cur: string | null): void => {
        if (Array.isArray(n)) { n.forEach(c => visit(c, cur)); return; }
        if (!n || typeof n !== 'object') return;
        const here = n.type === 'FunctionDef' ? n.name : cur;
        if (n.type === 'Call' && n.name === f.name) sites.push({ args: n.args ?? [], fn: here });
        else if (n.type === 'Identifier' && n.name === f.name) asValue = true;
        for (const k of Object.keys(n)) { const v = n[k]; if (v && typeof v === 'object') visit(v, here); }
      };
      visit(body, null);
      if (asValue) { f.__noauto = true; continue; }
      const ext = sites.filter(s => s.fn !== f.name);
      if (!ext.length) continue;
      // 3. tipos de los argumentos en cada llamada externa
      const envOf = (fnName: string | null): Map<string, Ty> => {
        const e = new Map(consts);
        const g = body.find(x => x.type === 'FunctionDef' && x.name === fnName);
        if (g && (g.params ?? []).every((p: any) => !!p.typeName)) for (const p of g.params ?? []) if (p.typeName === 'int' || p.typeName === 'float' || p.typeName === 'bool') e.set(p.name, p.typeName);
        return e;
      };
      const tyOf = (e: any, env: Map<string, Ty>): Ty | null => {
        if (!e) return null;
        if (e.type === 'Literal') return litTy(e.value);
        if (e.type === 'Identifier') return env.get(e.name) ?? null;
        if (e.type === 'BinaryOp' && ['+', '-', '*'].includes(e.op)) {
          const a = tyOf(e.left, env), b = tyOf(e.right, env);
          if (!a || !b || a === 'bool' || b === 'bool') return null;
          return a === 'float' || b === 'float' ? 'float' : 'int';
        }
        return null;
      };
      const ptys: (Ty | null)[] = f.params.map(() => null);
      for (const s of ext) {
        if (s.args.length !== f.params.length) { bad = true; break; }
        const env = envOf(s.fn);
        s.args.forEach((a, i) => {
          const t = tyOf(a, env);
          if (!t) { bad = true; return; }
          if (ptys[i] && ptys[i] !== t) bad = true;   // int vs float mezclados: no se promueve
          ptys[i] = t;
        });
        if (bad) break;
      }
      if (bad || ptys.some(t => !t)) continue;
      // semántica: `/` y `**` cambian entre f64 (clásico) e i64 (tipado)
      let risky = false;
      walk(f.body, n => { if (n.type === 'BinaryOp' && (n.op === '/' || n.op === '**')) risky = true; });
      if (risky) continue;
      // 4. rs_typed con esos tipos
      const lit = (t: Ty): any => ({ type: 'Literal', value: t === 'int' ? '1' : t === 'float' ? '1.0' : 'true' });
      const prog = { type: 'Program', body: [...body.filter(x => x.type === 'StructDef' || (x.type === 'FunctionDef' && annotated(x))), f, { type: 'Call', name: f.name, args: ptys.map(t => lit(t!)) }] };
      let r: any;
      try { r = emitTyped(JSON.parse(JSON.stringify(prog))); } catch { continue; }
      if (r.errors.length) continue;
      const m = new RegExp(`\\bfn ${f.name}\\(([^)]*)\\)(?:\\s*->\\s*([A-Za-z0-9_]+))?`).exec(r.code);
      if (!m) continue;
      const ps = m[1].split(',').map(s => s.trim()).filter(Boolean).map(s => RS2SP[s.split(':')[1]?.trim()] ?? null);
      const ret = m[2] ? RS2SP[m[2]] ?? null : null;
      if (ps.length !== f.params.length || ps.some((t, i) => t !== ptys[i]) || !ret) continue;
      f.params.forEach((p: any, i: number) => { p.typeName = ps[i]; });
      f.returnType = ret;
      notes.push(`${f.name}(${f.params.map((p: any) => `${p.name}: ${p.typeName}`).join(', ')}) -> ${ret}`);
      changed = true;
    }
    if (!changed) break;
  }
  return notes;
}

// ─────────────────────────────────────────────────────────────────────────────
// Arrays numéricos automáticos: `let xs = []` de nivel superior → Vec<f64> nativo (num_array) cuando
// TODOS sus usos son nativos y todos sus valores numéricos. Reglas conservadoras (si algo no encaja, no se promueve):
//   · solo `let xs = [..]` (literal numérico) en el nivel superior, nunca reasignado ni usado dentro de funciones/lambdas;
//   · usos permitidos: xs.push(<num>), xs[<num>] (solo lectura), xs.len / len(xs), for v in xs, print(xs);
//   · un array pasado a una función, asignado a otra variable, devuelto, etc. NO se promueve (el Vec nativo se copiaría);
//   · sin escrituras por índice (fuera de rango el dinámico extiende con nil y el nativo haría panic).
// Las lecturas fuera de rango no hacen panic: dan nil (contexto dinámico) o NaN (aritmética), como el dinámico.
// Los valores son f64 en ambos mundos, así que no cambia la semántica numérica.
// ─────────────────────────────────────────────────────────────────────────────

const NUM_OPS = new Set(['+', '-', '*', '/', '%']);
const SKIP_DESCEND = new Set(['FunctionDef', 'AsyncFunctionDef', 'Lambda', 'FunctionExpr', 'Block', 'StructDef', 'MethodDef', 'EnumDef']);
const RAW_LIKE = /^(Raw|Target|Wasm)/;

export function autoArrays(ast: any): string[] {
  const body: any[] = ast.body ?? [];
  const notes: string[] = [];
  // si hay bloques crudos (rust{}, js{}...) que podrían tocar variables, no se hace nada
  let hasRaw = false;
  walk(body, n => { if (RAW_LIKE.test(n.type)) hasRaw = true; });
  if (hasRaw) return notes;

  // lambdas simples de map/filter: un parámetro y una sola expresión numérica/booleana solo con el parámetro y literales
  // (se pueden emitir como closure nativo; no cuentan como «uso dentro de función»)
  const CMP = new Set(['==', '!=', '<', '>', '<=', '>=']);
  const lamParam = (lam: any): string | null => {
    if (!lam || (lam.type !== 'Lambda' && lam.type !== 'FunctionExpr')) return null;
    const ps = lam.params ?? []; if (ps.length !== 1) return null;
    const p0 = ps[0]; if (typeof p0 === 'object' && (p0.typeName || p0.splat || p0.kwargs || p0.defaultValue)) return null;
    if ((lam.body ?? []).length !== 1) return null;
    const nm = typeof p0 === 'string' ? p0 : p0?.name; return typeof nm === 'string' ? nm : null;
  };
  const lamNum = (e: any, p: string): boolean => {
    if (!e) return false;
    switch (e.type) {
      case 'Literal': return litTy(e.value) !== null;
      case 'Identifier': return e.name === p;
      case 'UnaryOp': return e.op === '-' && lamNum(e.argument, p);
      case 'BinaryOp': return NUM_OPS.has(e.op) && lamNum(e.left, p) && lamNum(e.right, p);
      default: return false;
    }
  };
  const lamBool = (e: any, p: string): boolean => {
    if (!e || e.type !== 'BinaryOp') return false;
    if (CMP.has(e.op)) return lamNum(e.left, p) && lamNum(e.right, p);
    if (e.op === 'and' || e.op === 'or' || e.op === '&&' || e.op === '||') return lamBool(e.left, p) && lamBool(e.right, p);
    return false;
  };
  const hofCall = (e: any): { src: string; kind: string; lam: any } | null => {
    if (e?.type === 'Call' && e.isMethod && e.name === 'sort' && e.object?.type === 'Identifier' && (e.args ?? []).length === 0) return { src: e.object.name, kind: 'sort', lam: null };
    if (e?.type !== 'Call' || !e.isMethod || (e.name !== 'map' && e.name !== 'filter') || e.object?.type !== 'Identifier' || (e.args ?? []).length !== 1) return null;
    const lam = e.args[0], p = lamParam(lam); if (!p) return null;
    const ex = lam.body[0];
    return (e.name === 'map' ? lamNum(ex, p) : lamBool(ex, p)) ? { src: e.object.name, kind: e.name, lam } : null;
  };
  const simpleLams = new Set<any>();
  walk(body, e => { const h = hofCall(e); if (h && h.lam) simpleLams.add(h.lam); });

  // nombres usados dentro de funciones/lambdas (en cualquier forma): nunca candidatos
  const inFn = new Set<string>();
  const markFn = (n: any) => walk(n, m => { if (m.type === 'Identifier') inFn.add(m.name); if (m.name && typeof m.name === 'string') inFn.add(m.name); });
  walk(body, n => { if (SKIP_DESCEND.has(n.type) && !simpleLams.has(n)) markFn(n); });

  // declaraciones `let x = [...]` en cualquier bloque (sin entrar en funciones), con su bloque e índice;
  // y las llamadas que son sentencias (necesario para push de filas en matrices)
  interface Decl { node: any; block: any[]; idx: number; top: boolean; derived?: string }
  const arrays = new Map<string, Decl>();
  const stmtCalls = new Set<any>();
  const scanBlocks = (nodes: any[], top: boolean) => {
    (nodes ?? []).forEach((n, i) => {
      if (!n || typeof n !== 'object' || SKIP_DESCEND.has(n.type)) return;
      if (n.type === 'Call') stmtCalls.add(n);
      if (n.type === 'LocalVar' && n.value?.type === 'ArrayLiteral' && !inFn.has(n.name)) arrays.set(n.name, { node: n, block: nodes, idx: i, top });
      else if (n.type === 'LocalVar' && !inFn.has(n.name)) { const h = hofCall(n.value); if (h) arrays.set(n.name, { node: n, block: nodes, idx: i, top, derived: h.src }); }
      for (const k of ['body', 'consequent', 'alternate', 'otherwise']) if (Array.isArray(n[k])) scanBlocks(n[k], false);
      if (Array.isArray(n.whens)) for (const w of n.whens) scanBlocks(w.body ?? [], false);
    });
  };
  scanBlocks(body, true);
  const declCount = new Map<string, number>();
  walk(body, n => { if (n.type === 'LocalVar' || n.type === 'TypedAssign') declCount.set(n.name, (declCount.get(n.name) ?? 0) + 1); });

  // asignaciones de cada variable numérica candidata (nivel superior y control de flujo, sin entrar en funciones)
  const assigns = new Map<string, any[]>();   // nombre -> expresiones asignadas (o 'ELEM'/'RANGE')
  const add = (name: string, v: any) => { if (!assigns.has(name)) assigns.set(name, []); assigns.get(name)!.push(v); };
  const collect = (nodes: any[]) => {
    for (const n of nodes ?? []) {
      if (!n || typeof n !== 'object') continue;
      if (SKIP_DESCEND.has(n.type)) continue;
      if (n.type === 'LocalVar' || n.type === 'Assign' || n.type === 'TypedAssign') add(n.name, n.type === 'TypedAssign' ? { type: '__typed' } : n.value);
      else if (n.type === 'CompoundAssign') add(n.name, ['+=', '-=', '*=', '/=', '%='].includes(n.op) ? n.value : { type: '__bad' });
      else if (n.type === 'ForLoop') { add(n.var, n.iterable?.type === 'RangeOp' ? { type: '__range', r: n.iterable } : { type: '__elem', it: n.iterable }); }
      else if (n.type === 'Destructure' || n.type === 'MultiAssign') for (const k of ['names', 'targets', 'vars']) for (const v of n[k] ?? []) add(typeof v === 'string' ? v : v?.name, { type: '__bad' });
      for (const k of ['body', 'consequent', 'alternate', 'otherwise']) if (Array.isArray(n[k])) collect(n[k]);
      if (Array.isArray(n.whens)) for (const w of n.whens) collect(w.body ?? []);
    }
  };
  collect(body);

  let N = new Set<string>([...assigns.keys()].filter(k => !inFn.has(k)));
  let A = new Set<string>(arrays.keys());
  for (const a of [...A]) if ((declCount.get(a) ?? 0) !== 1 || (assigns.get(a) ?? []).length !== 1) A.delete(a);   // declarado una sola vez, nunca reasignado

  // matrices candidatas: `let m = []` de nivel superior a la que se hace push de una fila (identificador de otro array candidato) como sentencia
  const pushOf = (e: any): { obj: string; arg: any } | null =>
    e?.type === 'Call' && e.isMethod && e.name === 'push' && e.object?.type === 'Identifier' && (e.args ?? []).length === 1 ? { obj: e.object.name, arg: e.args[0] } : null;
  const rowPushes = new Map<string, any[]>();   // fila -> sentencias push(fila)
  walk(body, e => { const pu = pushOf(e); if (pu && pu.arg?.type === 'Identifier' && A.has(pu.arg.name)) { if (!rowPushes.has(pu.arg.name)) rowPushes.set(pu.arg.name, []); rowPushes.get(pu.arg.name)!.push(e); } });
  const MC = new Set<string>();   // matrices candidatas
  for (const [, pushes] of rowPushes) for (const e of pushes) { const m = e.object.name; const d = arrays.get(m); if (A.has(m) && d?.top && !d.derived && (d.node.value.elements ?? []).length === 0) MC.add(m); }
  for (const m of MC) A.delete(m);   // una matriz no es un array plano

  const isArr = (e: any) => e?.type === 'Identifier' && A.has(e.name);
  const isMat = (e: any) => e?.type === 'Identifier' && MC.has(e.name);
  const numExpr = (e: any): boolean => {
    if (!e) return false;
    switch (e.type) {
      case 'Literal': return litTy(e.value) !== null;
      case 'Identifier': return N.has(e.name);
      case 'UnaryOp': return e.op === '-' && numExpr(e.argument);
      case 'BinaryOp': return NUM_OPS.has(e.op) && numExpr(e.left) && numExpr(e.right);
      case 'IndexAccess':
        if (e.object?.type === 'IndexAccess' && isMat(e.object.object)) return numExpr(e.object.key) && numExpr(e.key);   // m[i][k]
        return isArr(e.object) && numExpr(e.key);
      case 'PropAccess': return (isArr(e.object) || isMat(e.object)) && (e.prop === 'len' || e.prop === 'length');
      case 'Call': return e.name === 'len' && !e.isMethod && (e.args ?? []).length === 1 && (isArr(e.args[0]) || isMat(e.args[0]));
      default: return false;
    }
  };
  const valueOk = (v: any): boolean => {
    if (!v) return false;
    if (v.type === '__range') return numExpr(v.r.from) && numExpr(v.r.to);
    if (v.type === '__elem') return isArr(v.it);
    if (v.type === '__typed' || v.type === '__bad') return false;
    return numExpr(v);
  };
  const countId = (nodes: any, name: string): number => { let c = 0; walk(nodes, n => { if (n.type === 'Identifier' && n.name === name) c++; }); return c; };

  // la fila `r` se mueve a una matriz con `m.push(r)` (sentencia, mismo bloque que su declaración, sin usos posteriores)
  const rowMoveOk = (r: string): any | null => {
    const pushes = rowPushes.get(r) ?? [];
    if (pushes.length !== 1) return null;
    const e = pushes[0], d = arrays.get(r)!;
    if (!MC.has(e.object.name) || !stmtCalls.has(e)) return null;
    const p = d.block.indexOf(e);
    if (p <= d.idx) return null;
    if (countId(d.block.slice(p + 1), r) !== 0) return null;
    return e;
  };
  // ¿usos de un array plano permitidos? (cuenta de apariciones permitidas = apariciones totales)
  const usesOk = (a: string): boolean => {
    let total = 0, allowed = 0;
    walk(body, n => { if (n.type === 'Identifier' && n.name === a) total++; });
    const d = arrays.get(a)!, lit = d.node;
    if (!d.derived && !(lit.value.elements ?? []).every((e: any) => numExpr(e))) return false;
    if (d.derived && !A.has(d.derived)) return false;   // derivado de un array que ya no es nativo
    // todos los usos dentro del bloque que lo declara (si no, el `let` de Rust no sería visible)
    if (!d.top && countId(d.block.slice(d.idx), a) !== total) return false;
    const move = (rowPushes.get(a) ?? []).length ? rowMoveOk(a) : null;
    const scan = (e: any): void => {   // dentro de una expresión: cuenta usos permitidos
      if (!e || typeof e !== 'object') return;
      if (Array.isArray(e)) { e.forEach(scan); return; }
      if (e.type === 'Call' && e.isMethod && e.name === 'push' && e.object?.type === 'Identifier' && e.object.name === a && (e.args ?? []).length === 1 && numExpr(e.args[0])) allowed++;
      else if (move && e === move) allowed++;
      else if (e.type === 'Call' && e.isMethod && (e.name === 'map' || e.name === 'filter') && e.object?.type === 'Identifier' && e.object.name === a && (e.args ?? []).length === 1 && simpleLams.has(e.args[0])) allowed++;
      else if (e.type === 'Call' && e.isMethod && e.name === 'sort' && e.object?.type === 'Identifier' && e.object.name === a && (e.args ?? []).length === 0) allowed++;
      else if (e.type === 'IndexAccess' && e.object?.type === 'Identifier' && e.object.name === a && numExpr(e.key)) allowed++;
      else if (e.type === 'IndexAssign' && e.object?.type === 'Identifier' && e.object.name === a && numExpr(e.key) && numExpr(e.value) && !(e.key?.type === 'Literal' && !(Number(e.key.value) >= 0 && Number(e.key.value) < (lit.value?.elements ?? []).length))) allowed++;   // clave literal fuera del literal inicial: extendería con nil (no representable en Vec<f64>)
      else if (e.type === 'PropAccess' && e.object?.type === 'Identifier' && e.object.name === a && (e.prop === 'len' || e.prop === 'length')) allowed++;
      else if (e.type === 'Call' && !e.isMethod && e.name === 'len' && (e.args ?? []).length === 1 && e.args[0]?.type === 'Identifier' && e.args[0].name === a) allowed++;
      else if (e.type === 'Call' && !e.isMethod && e.name === 'print') { for (const x of e.args ?? []) { if (x?.type === 'Identifier' && x.name === a) allowed++; } }
      else if (e.type === 'ForLoop' && e.iterable?.type === 'Identifier' && e.iterable.name === a) allowed++;
      for (const k of Object.keys(e)) { const v = e[k]; if (v && typeof v === 'object') scan(v); }
    };
    // no se entra en funciones/lambdas: sus apariciones quedan fuera de `allowed` (y hacen fallar la igualdad)
    scan((body ?? []).filter(n => !SKIP_DESCEND.has(n?.type)));
    if ((rowPushes.get(a) ?? []).length && !move) return false;
    return total === allowed;
  };
  // usos permitidos de una matriz: push(fila) como sentencia, m[i][k] (lectura/escritura numérica), m.len, len(m)
  const usesOkMat = (m: string): boolean => {
    let total = 0, allowed = 0;
    walk(body, n => { if (n.type === 'Identifier' && n.name === m) total++; });
    const scan = (e: any): void => {
      if (!e || typeof e !== 'object') return;
      if (Array.isArray(e)) { e.forEach(scan); return; }
      const pu = pushOf(e);
      if (pu && pu.obj === m) { if (pu.arg?.type === 'Identifier' && A.has(pu.arg.name) && stmtCalls.has(e) && rowMoveOk(pu.arg.name) === e) allowed++; }
      else if (e.type === 'IndexAccess' && e.object?.type === 'IndexAccess' && e.object.object?.type === 'Identifier' && e.object.object.name === m && numExpr(e.object.key) && numExpr(e.key)) allowed++;
      else if (e.type === 'IndexAssign' && e.object?.type === 'IndexAccess' && e.object.object?.type === 'Identifier' && e.object.object.name === m && numExpr(e.object.key) && numExpr(e.key) && numExpr(e.value)) allowed++;
      else if (e.type === 'PropAccess' && e.object?.type === 'Identifier' && e.object.name === m && (e.prop === 'len' || e.prop === 'length')) allowed++;
      else if (e.type === 'Call' && !e.isMethod && e.name === 'len' && (e.args ?? []).length === 1 && e.args[0]?.type === 'Identifier' && e.args[0].name === m) allowed++;
      for (const k of Object.keys(e)) { const v = e[k]; if (v && typeof v === 'object') scan(v); }
    };
    scan((body ?? []).filter(n => !SKIP_DESCEND.has(n?.type)));
    return total === allowed;
  };
  for (let it = 0; it < 8; it++) {
    let changed = false;
    for (const v of [...N]) if (!(assigns.get(v) ?? []).every(valueOk)) { N.delete(v); changed = true; }
    for (const a of [...A]) if (!usesOk(a)) { A.delete(a); changed = true; }
    for (const m of [...MC]) if (!usesOkMat(m)) { MC.delete(m); changed = true; }
    if (!changed) break;
  }
  if (!A.size && !MC.size) return notes;
  for (const a of [...A]) {
    const lit = arrays.get(a)!.node;
    Object.assign(lit, { type: 'TypedAssign', typeName: 'num_array', autoArr: true });
    delete lit.isConst;
    notes.push(`${a}: num_array`);
  }
  for (const m of [...MC]) {
    const lit = arrays.get(m)!.node;
    Object.assign(lit, { type: 'TypedAssign', typeName: 'num_matrix', autoArr: true, autoMat: true });
    delete lit.isConst;
    notes.push(`${m}: num_matrix`);
  }
  return notes;
}
