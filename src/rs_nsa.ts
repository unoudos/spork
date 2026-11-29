// rs_nsa.ts — arrays de structs nativos en el target Rust.
//
// Una variable `ps` con tipo `arr:S:Nombre` (verificador) puede ser un `Rc<RefCell<Vec<Rc<Nombre>>>>` nativo —sin Any— siempre que
// NUNCA escape al código dinámico: solo se usa con `ps.push(Nombre(...))`, `ps.len`, `ps[i]` y como argumento de funciones cuyo parámetro
// también es nativo. Cualquier otro uso (imprimirla, map/filter, devolverla, guardarla en un hash…) la deja como array dinámico normal.
//
// Devuelve, por ámbito ('' = programa; nombre de función), qué variables/parámetros son nativos y de qué struct.

export interface NsaResult { scopes: Map<string, Map<string, string>>; params: Map<string, Map<number, string>> }

type Node = any;
const PUSH = new Set(['push', 'append']);

export function analyzeNativeStructArrays(body: Node[], globalVars: Set<string>, structs: Set<string>, fnUsedAsValue: Set<string>): NsaResult {
  const fns = new Map<string, Node>();
  for (const n of body) if ((n?.type === 'FunctionDef') && n.name && !fns.has(n.name)) fns.set(n.name, n);   // solo funciones sincrónicas de nivel superior

  // ── candidatos ───────────────────────────────────────────────────────────────────
  // clave `${scope}\u0000${name}` → struct
  const cand = new Map<string, string>();
  const key = (scope: string, name: string) => scope + '\u0000' + name;
  const stmtsOf = (scope: string): Node[] => scope === '' ? body.filter(n => !(n?.type === 'FunctionDef' || n?.type === 'AsyncFunctionDef')) : fns.get(scope)!.body ?? [];

  const asgCount = (stmts: Node[]) => {
    const m = new Map<string, number>();
    const w = (x: Node): void => {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(w); return; }
      if (x.type === 'FunctionDef' || x.type === 'AsyncFunctionDef') return;
      if (['Assign', 'LocalVar', 'TypedAssign', 'CompoundAssign'].includes(x.type) && typeof x.name === 'string') m.set(x.name, (m.get(x.name) ?? 0) + 1);
      if (x.type === 'ForLoop' && typeof x.var === 'string') m.set(x.var, 99);
      if (x.type === 'DestructureAssign') (x.names ?? []).forEach((q: string) => m.set(q, 99));
      for (const k in x) if (k !== 'line' && !k.startsWith('__')) w(x[k]);
    };
    w(stmts);
    return m;
  };
  const arrStruct = (t: any): string | null => typeof t === 'string' && /^arr:S:/.test(t) && structs.has(t.slice(6)) ? t.slice(6) : null;

  const scopes = ['', ...fns.keys()];
  for (const sc of scopes) {
    const stmts = stmtsOf(sc), cnt = asgCount(stmts);
    const w = (x: Node): void => {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(w); return; }
      if (x.type === 'FunctionDef' || x.type === 'AsyncFunctionDef') return;
      if ((x.type === 'Assign' || x.type === 'LocalVar') && typeof x.name === 'string' && x.value?.type === 'ArrayLiteral' && (x.value.elements ?? []).length === 0
          && cnt.get(x.name) === 1 && !(globalVars.has(x.name))) {
        // el tipo lo fija el primer push (verificador): se mira en la variable al usarla; aquí solo se propone y se confirma con el struct de los push
        cand.set(key(sc, x.name), '?');
      }
      for (const k in x) if (k !== 'line' && !k.startsWith('__')) w(x[k]);
    };
    w(stmts);
    // parámetros: tipo arr:S:Nombre según el verificador (lo pasa el llamador vía __paramTy en el nodo FunctionDef)
    if (sc !== '') {
      const f = fns.get(sc)!;
      const pt: string[] | undefined = f.__paramTypes;
      (f.params ?? []).forEach((p: Node, i: number) => {
        const st = arrStruct(pt?.[i]);
        if (st && !p.splat && !p.kwargs && !p.defaultValue && !p.typeName && !fnUsedAsValue.has(sc) && cnt.get(p.name) === undefined) cand.set(key(sc, p.name), st);
      });
    }
  }

  // ── usos permitidos ──────────────────────────────────────────────────────────────
  type Dep = { fn: string; idx: number };
  const deps = new Map<string, Dep[]>();       // variable candidata → (función, nº de parámetro) a los que se pasa
  const bad = new Set<string>();
  const structOfVar = new Map<string, string>();
  const inQ = (k: string) => cand.has(k) && !bad.has(k);

  for (const sc of scopes) {
    const names = [...cand.keys()].filter(k => k.startsWith(sc + '\u0000')).map(k => k.slice(sc.length + 1));
    if (!names.length) continue;
    const nameSet = new Set(names);
    const walk = (x: Node, parent: Node, inNested: boolean): void => {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(v => walk(v, parent, inNested)); return; }
      if (x.type === 'FunctionDef' || x.type === 'AsyncFunctionDef') return;
      const nested = inNested || /^(Lambda|FunctionExpr|Block)$/.test(x.type);
      if (x.type === 'Identifier' && nameSet.has(x.name)) {
        const k = key(sc, x.name);
        const st = arrStruct(x.__ty);
        if (st) { if (!structOfVar.has(k)) structOfVar.set(k, st); else if (structOfVar.get(k) !== st) bad.add(k); }
        const p = parent;
        let ok = false;
        if (nested) ok = false;
        else if (p?.type === 'PropAccess' && p.object === x && (p.prop === 'len' || p.prop === 'length')) ok = true;
        else if (p?.type === 'IndexAccess' && p.object === x) ok = true;
        else if (p?.type === 'Call' && p.isMethod && p.object === x && PUSH.has(p.name) && (p.args ?? []).length === 1 && p.args[0]?.type === 'Call' && !p.args[0].isMethod && structs.has(p.args[0].name)) ok = true;
        else if (p?.type === 'Call' && !p.isMethod && fns.has(p.name) && (p.args ?? []).includes(x)) {
          const idx = p.args.indexOf(x); const arr = deps.get(k) ?? []; arr.push({ fn: p.name, idx }); deps.set(k, arr); ok = true;
        }
        if (!ok) bad.add(k);
        return;
      }
      for (const kk in x) if (kk !== 'line' && !kk.startsWith('__')) walk(x[kk], x, nested);
    };
    walk(stmtsOf(sc), null, false);
  }
  // el struct de un array local lo da su tipo; si no se pudo deducir, fuera
  for (const k of cand.keys()) {
    const st = structOfVar.get(k);
    if (cand.get(k) === '?') { if (st) cand.set(k, st); else bad.add(k); }
    else if (st && st !== cand.get(k)) bad.add(k);
  }
  // elementos: `ps[i]` solo vale si el índice y el resto se emiten bien; el emisor decide caso a caso y cae al camino dinámico si no puede

  // ── llamadas: el parámetro k de F es nativo solo si TODAS las llamadas le pasan una variable nativa ─────────
  const callSites = new Map<string, Array<{ scope: string; args: Node[] }>>();
  for (const sc of scopes) {
    const w = (x: Node): void => {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(w); return; }
      if (x.type === 'FunctionDef' || x.type === 'AsyncFunctionDef') return;
      if (x.type === 'Call' && !x.isMethod && fns.has(x.name)) { const a = callSites.get(x.name) ?? []; a.push({ scope: sc, args: x.args ?? [] }); callSites.set(x.name, a); }
      for (const k in x) if (k !== 'line' && !k.startsWith('__')) w(x[k]);
    };
    w(stmtsOf(sc));
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const [k, ds] of deps) {
      if (bad.has(k)) continue;
      for (const d of ds) {
        const pk = key(d.fn, ((fns.get(d.fn)?.params ?? [])[d.idx] ?? {}).name ?? '');
        if (!inQ(pk) || cand.get(pk) !== cand.get(k)) { bad.add(k); changed = true; break; }
      }
    }
    for (const k of cand.keys()) {
      if (bad.has(k)) continue;
      const [sc, nm] = k.split('\u0000');
      if (sc === '') continue;
      const f = fns.get(sc)!; const idx = (f.params ?? []).findIndex((p: Node) => p.name === nm);
      if (idx < 0 || (f.params ?? []).some((p: Node) => cand.get(key(sc, p.name)) === undefined && false)) continue;
      const sites = callSites.get(sc) ?? [];
      if (!sites.length) { bad.add(k); changed = true; continue; }
      for (const s of sites) {
        const a = s.args[idx];
        const ak = a?.type === 'Identifier' ? key(s.scope, a.name) : '';
        if (!ak || !inQ(ak) || cand.get(ak) !== cand.get(k)) { bad.add(k); changed = true; break; }
      }
    }
  }

  const out: NsaResult = { scopes: new Map(), params: new Map() };
  for (const k of cand.keys()) {
    if (bad.has(k)) continue;
    const [sc, nm] = k.split('\u0000');
    if (!out.scopes.has(sc)) out.scopes.set(sc, new Map());
    out.scopes.get(sc)!.set(nm, cand.get(k)!);
    if (sc !== '') {
      const idx = (fns.get(sc)!.params ?? []).findIndex((p: Node) => p.name === nm);
      if (idx >= 0) { if (!out.params.has(sc)) out.params.set(sc, new Map()); out.params.get(sc)!.set(idx, cand.get(k)!); }
    }
  }
  return out;
}
