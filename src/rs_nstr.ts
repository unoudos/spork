// rs_nstr.ts — variables de texto nativas (`NStr`) en el target Rust.
//
// Una variable local que el verificador (checker.ts) prueba que SIEMPRE es `str` (toda asignación y todo `+=` son texto) puede vivir como `NStr`
// (String + bandera «solo ASCII») en vez de Any::Str: `s.len` y `s[i]` pasan a ser O(1) y `s = s + x` / `s += x` añade al final sin copiar.
// Donde se lee en código dinámico se convierte con Any::Str(s.s.clone()), así que cualquier uso sigue valiendo.
//
// Devuelve, por ámbito ('' = programa; nombre de función), el conjunto de variables que pasan a NStr.

type Node = any;
const SAFE_PARENTS = new Set(['PropAccess', 'IndexAccess', 'BinaryOp', 'Call', 'InterpolatedString', 'Return', 'Assign', 'LocalVar', 'TypedAssign',
  'CompoundAssign', 'Ternary', 'IfStatement', 'WhileLoop', 'UnaryOp', 'ArrayLiteral', 'HashLiteral']);

export function analyzeNativeStrings(body: Node[], globalVars: Set<string>): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const fns = new Map<string, Node>();
  for (const n of body) if (n?.type === 'FunctionDef' && n.name && !fns.has(n.name)) fns.set(n.name, n);
  const isStr = (v: Node) => v?.__ty === 'str';
  const isDef = (x: Node) => x?.type === 'FunctionDef' || x?.type === 'AsyncFunctionDef';
  const analyze = (scope: string, stmts: Node[], params: Set<string>) => {
    const first = new Map<string, number>();            // nombre → índice de la sentencia de nivel superior que lo declara
    stmts.forEach((s, i) => {
      if ((s?.type === 'Assign' || s?.type === 'LocalVar' || s?.type === 'TypedAssign') && typeof s.name === 'string' && !first.has(s.name)
          && (!s.typeName || /^(str|string)$/i.test(s.typeName)) && isStr(s.value) && !s.isConst) first.set(s.name, i);
    });
    const bad = new Set<string>();
    const names = new Set(first.keys());
    for (const nm of names) if (globalVars.has(nm) || params.has(nm) || nm === '_' || nm === 'self') bad.add(nm);
    // apariciones previas a la declaración
    const seenBefore = new Set<string>();
    stmts.forEach((s, i) => {
      const w = (x: Node): void => {
        if (!x || typeof x !== 'object') return;
        if (Array.isArray(x)) { x.forEach(w); return; }
        if (x.type === 'Identifier' && typeof x.name === 'string') seenBefore.add(x.name);
        if (typeof x.name === 'string' && /^(Assign|LocalVar|TypedAssign|CompoundAssign)$/.test(x.type)) seenBefore.add(x.name);
        for (const k in x) if (k !== 'line' && !k.startsWith('__')) w(x[k]);
      };
      for (const [nm, fi] of first) if (fi === i && seenBefore.has(nm)) bad.add(nm);
      // la propia sentencia declarante solo cuenta si su valor ya usa la variable (`let s = s + "x"`)
      if ([...first.values()].includes(i)) { const nm = [...first].find(([, fi]) => fi === i)![0]; const v = s.value; const w2 = (x: Node): void => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(w2); return; } if (x.type === 'Identifier' && x.name === nm) bad.add(nm); for (const k in x) if (k !== 'line' && !k.startsWith('__')) w2(x[k]); }; w2(v); }
      w(s);
    });
    const walk = (x: Node, parent: Node, nested: boolean): void => {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(v => walk(v, parent, nested)); return; }
      if (isDef(x)) return;
      const nst = nested || /^(Lambda|FunctionExpr|Block|ListComp|Pipe)$/.test(x.type);
      const t = x.type;
      if (typeof x.name === 'string' && names.has(x.name) && /^(Assign|LocalVar|TypedAssign|CompoundAssign)$/.test(t)) {
        if (nst) bad.add(x.name);
        else if (t === 'CompoundAssign') { if (x.op !== '+=' || !isStr(x.value)) bad.add(x.name); }
        else if (!isStr(x.value) || (x.typeName && !/^(str|string)$/i.test(x.typeName))) bad.add(x.name);
      } else if (t === 'ForLoop' && typeof x.var === 'string' && names.has(x.var)) bad.add(x.var);
      else if (t === 'DestructureAssign') (x.names ?? []).forEach((q: any) => { if (names.has(q)) bad.add(q); });
      else if (t === 'BeginRescue' && names.has(x.rescueVar)) bad.add(x.rescueVar);
      else if ((t === 'IndexAssign' || t === 'PropAssign') && x.object?.type === 'Identifier' && names.has(x.object.name)) bad.add(x.object.name);
      else if ((t === 'PostfixOp' || t === 'PrefixIncDec') && x.argument?.type === 'Identifier' && names.has(x.argument.name)) bad.add(x.argument.name);
      if (t === 'Identifier' && names.has(x.name)) {
        if (nst || !parent || !SAFE_PARENTS.has(parent.type)) bad.add(x.name);
        else if (parent.type === 'Call' && parent.isMethod && parent.object === x && /^(push|append|add|pop|insert|remove|delete|clear|sort|reverse)$/.test(parent.name)) bad.add(x.name);
        return;
      }
      for (const k in x) if (k !== 'line' && !k.startsWith('__')) walk(x[k], x, nst);
    };
    walk(stmts, null, false);
    const ok = new Set<string>([...names].filter(n => !bad.has(n)));
    if (ok.size) out.set(scope, ok);
  };
  analyze('', body.filter(n => !isDef(n)), new Set());
  for (const [name, f] of fns) analyze(name, f.body ?? [], new Set((f.params ?? []).map((p: any) => typeof p === 'string' ? p : p?.name).filter(Boolean)));
  return out;
}
