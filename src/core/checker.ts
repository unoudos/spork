// checker.ts — verificación estática de tipos de Spork (solo análisis: no toca la emisión).
//
// Tipos: int | float | num | str | bool | nil | any | arr:T | hash:V | tuple | fn | S:Nombre (struct).
//   E:Nombre = valor de un enum declarado.
//   `any` = no se sabe → nunca produce error (conservador: ante la duda, calla).
//   `num` = número cuyo int/float no se ha decidido (parámetro usado en aritmética).
//
// Reglas (cada una con su código):
//   mixed-array    [1, "a"]            → usa una tupla (a, b)
//   mixed-hash     {a: 1, b: "x"}      → usa un struct
//   untyped-param  def f(x) sin pista  → anota el tipo: x: int
//   bad-op         1 + "a", true * 2, "a" < 1, 5[0]
//   bad-field      p.zzz sobre un struct sin ese campo
//
// El llamador decide la severidad: error en #@rs/#@wasi/#@kt, aviso en Bun/web.

export type CheckCode = 'mixed-array' | 'mixed-hash' | 'untyped-param' | 'bad-op' | 'bad-field';
export interface CheckIssue { code: CheckCode; message: string; line?: number; hint?: string }
export interface CheckResult { issues: CheckIssue[]; paramTypes: Map<string, string[]>; returnTypes: Map<string, string> }

type Ty = string;
const ANY = 'any';
const isNum = (t: Ty) => t === 'int' || t === 'float' || t === 'num';
const isArr = (t: Ty) => t.startsWith('arr:');
const isHash = (t: Ty) => t.startsWith('hash:');
const elemOf = (t: Ty) => t.slice(t.indexOf(':') + 1);
const concrete = (t: Ty) => t !== ANY;

/** ¿Pueden convivir a y b en el mismo array/hash/variable sin ser un tipo mezclado? */
function compat(a: Ty, b: Ty): boolean {
  if (a === ANY || b === ANY || a === b) return true;
  if (a === 'nil' || b === 'nil') return true;              // valor opcional
  if (isNum(a) && isNum(b)) return true;                    // int/float se promocionan
  if (isArr(a) && isArr(b)) return compat(elemOf(a), elemOf(b));
  if (isHash(a) && isHash(b)) return compat(elemOf(a), elemOf(b));
  return false;
}
function join(a: Ty, b: Ty): Ty {
  if (a === ANY) return b; if (b === ANY) return a; if (a === b) return a;
  if (a === 'nil') return b; if (b === 'nil') return a;
  if (isNum(a) && isNum(b)) return a === 'float' || b === 'float' ? 'float' : a === 'num' || b === 'num' ? 'num' : 'int';
  if (isArr(a) && isArr(b)) return 'arr:' + join(elemOf(a), elemOf(b));
  if (isHash(a) && isHash(b)) return 'hash:' + join(elemOf(a), elemOf(b));
  return ANY;
}
const show = (t: Ty): string =>
  t.startsWith('S:') || t.startsWith('E:') ? t.slice(2) : isArr(t) ? `[${show(elemOf(t))}]` : isHash(t) ? `{…: ${show(elemOf(t))}}` : t === 'num' ? 'número' : t;

const TYPE_NAMES: Record<string, Ty> = {
  int: 'int', i32: 'int', i64: 'int', u8: 'int', u32: 'int', u64: 'int', usize: 'int', long: 'int', big: 'int',
  float: 'float', f32: 'float', f64: 'float', double: 'float', num: 'num',
  str: 'str', string: 'str', String: 'str', bool: 'bool', boolean: 'bool',
};
let ENUMS: Map<string, any> = new Map();      // enums del programa que se está comprobando
function fromName(name: string | undefined | null, structs: Map<string, any>): Ty {
  if (!name) return ANY;
  const n = name.trim();
  if (TYPE_NAMES[n]) return TYPE_NAMES[n];
  if (ENUMS.has(n)) return 'E:' + n;
  const m = n.match(/^(?:\[(.+)\]|(?:array|list|Vec|Array)<(.+)>)$/);
  if (m) return 'arr:' + fromName(m[1] ?? m[2], structs);
  if (structs.has(n)) return 'S:' + n;
  return ANY;
}

const BUILTIN_RET: Record<string, Ty> = {
  len: 'int', length: 'int', count: 'int', int: 'int', to_i: 'int', round: 'int', floor: 'int', ceil: 'int',
  float: 'float', to_f: 'float', sqrt: 'float', sin: 'float', cos: 'float', tan: 'float', rand: 'float', random: 'float',
  str: 'str', to_s: 'str', upcase: 'str', downcase: 'str', trim: 'str', strip: 'str', join: 'str', format: 'str',
  puts: 'nil', print: 'nil', sleep: 'nil',
};

const ARITH = new Set(['-', '*', '/', '%', '**']);
const ORDER = new Set(['<', '>', '<=', '>=']);
const LOGIC = new Set(['and', 'or', '&&', '||', '??']);
const BODY_FIELDS = ['body', 'consequent', 'alternate', 'rescue', 'ensure', 'otherwise', 'children', 'pages', 'components'];

/** # TYPED: true — los hashes de claves fijas son registros (struct anónimo en #@rs-spk): valores de tipos distintos permitidos. */
let TYPED_MODE = false;
export function checkTypes(body: any[], opts?: { typed?: boolean }): CheckResult {
  TYPED_MODE = !!opts?.typed;
  const funcs = new Map<string, any>();
  const structs = new Map<string, any>();
  const enums = new Map<string, any>(); ENUMS = enums;
  (function collect(list: any[]) {
    for (const n of list ?? []) {
      if (!n || typeof n !== 'object') continue;
      if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') funcs.set(n.name, n);
      else if (n.type === 'StructDef') structs.set(n.name, n);
      else if (n.type === 'EnumDef') enums.set(n.name, n);
      else if (n.type === 'PageDef' || n.type === 'AppDef' || n.type === 'ComponentDef') for (const f of BODY_FIELDS) if (Array.isArray(n[f])) collect(n[f]);
    }
  })(body);

  // Tipos de parámetros aprendidos de las llamadas (join de todos los argumentos), y retornos.
  let callArgs = new Map<string, Ty[]>();
  const retTypes = new Map<string, Ty>();
  const usageHints = new Map<string, Ty[]>();     // pistas por el uso en el cuerpo
  let issues: CheckIssue[] = [];
  const seen = new Set<string>();
  const report = (code: CheckCode, message: string, line?: number, hint?: string) => {
    const key = code + '|' + line + '|' + message;
    if (seen.has(key)) return; seen.add(key);
    issues.push({ code, message, line, hint });
  };

  const paramTy = (fn: any, i: number): Ty => {
    const p = fn.params?.[i]; if (!p) return ANY;
    if (p.splat || p.kwargs) return ANY;
    if (p.typeName) return fromName(p.typeName, structs);
    const fromCalls = callArgs.get(fn.name)?.[i];
    if (fromCalls && concrete(fromCalls)) return fromCalls;
    if (p.defaultValue) { const t = litType(p.defaultValue); if (concrete(t)) return t; }
    return usageHints.get(fn.name)?.[i] ?? ANY;
  };

  function litType(n: any): Ty {
    if (n?.type !== 'Literal') return ANY;
    const v = String(n.value);
    if (/^["'`]/.test(v)) return 'str';
    if (v === 'true' || v === 'false') return 'bool';
    if (v === 'null' || v === 'nil') return 'nil';
    if (/^-?(0x[0-9a-f_]+|0b[01_]+|\d[\d_]*)$/i.test(v)) return 'int';
    if (/^-?\d[\d_]*(\.\d+)?([eE][+-]?\d+)?$/.test(v)) return 'float';
    return ANY;
  }

  // ── tipado de expresiones y recorrido de sentencias dentro de un ámbito ────────────────────────────
  type Scope = { vars: Map<string, Ty>; fn?: any; ret: Ty };
  const globals: Scope = { vars: new Map(), ret: ANY };

  const lookup = (sc: Scope, name: string): Ty => sc.vars.get(name) ?? (sc !== globals ? globals.vars.get(name) : undefined) ?? ANY;
  const assign = (sc: Scope, name: string, t: Ty) => {
    const o = sc.vars.get(name);
    sc.vars.set(name, o === undefined ? t : join(o, t));        // reasignar con otro tipo → any (no se acusa en v1)
  };

  /** Tipo de una expresión; además lo deja anotado en el nodo (`n.__ty`) para que los emisores lo aprovechen
   *  (solo se anota si es concreto; la última pasada manda). */
  function typeOf(n: any, sc: Scope): Ty {
    const t = typeOfRaw(n, sc);
    if (n && typeof n === 'object' && concrete(t)) n.__ty = t;
    return t;
  }

  function typeOfRaw(n: any, sc: Scope): Ty {
    if (!n || typeof n !== 'object') return ANY;
    switch (n.type) {
      case 'Literal': return litType(n);
      case 'InterpolatedString': for (const s of n.spans ?? []) if (s.kind === 'expr') typeOf(s.node, sc); return 'str';
      case 'Identifier': return lookup(sc, n.name);
      case 'ArrayLiteral': {
        const ts = (n.elements ?? []).map((e: any) => typeOf(e, sc));
        let el = ANY, first: Ty | null = null, bad = false;
        for (const t of ts) {
          if (!concrete(t) || t === 'nil') continue;
          if (first === null) first = t; else if (!compat(first, t) && !bad) {
            bad = true;
            report('mixed-array', `Array con tipos mezclados: ${show(first)} y ${show(t)}`, n.line,
              'En Spork un array tiene un solo tipo. Para posiciones fijas con tipos distintos usa una tupla (a, b).');
          }
          el = el === ANY ? t : join(el, t);
        }
        return 'arr:' + el;
      }
      case 'TupleLiteral': for (const e of n.elements ?? []) typeOf(e, sc); return 'tuple';
      case 'HashLiteral': {
        // Argumentos con nombre de una llamada (plt.bar(x, y, color="blue", alpha=0.4)): no son un hash de datos, los tipos pueden ser distintos.
        if ((n as any).isKwargs) { for (const [k, v] of n.pairs ?? []) { typeOf(k, sc); typeOf(v, sc); } return 'hash:' + ANY; }
        let el = ANY, first: Ty | null = null, bad = false;
        for (const [k, v] of n.pairs ?? []) {
          typeOf(k, sc); const t = typeOf(v, sc);
          if (!concrete(t) || t === 'nil') continue;
          if (first === null) first = t; else if (!compat(first, t) && !bad && !(TYPED_MODE && (n.pairs ?? []).every(([k]: any[]) => k?.type === 'Identifier' || (k?.type === 'Literal' && /^["']/.test(String(k.value)))))) {
            bad = true;
            report('mixed-hash', `Hash con valores de tipos mezclados: ${show(first)} y ${show(t)}`, n.line,
              'Un hash tiene un solo tipo de valor. Para campos de tipos distintos define un struct.');
          }
          el = el === ANY ? t : join(el, t);
        }
        return 'hash:' + el;
      }
      case 'RangeOp': typeOf(n.from, sc); typeOf(n.to, sc); return 'arr:int';
      case 'Ternary': typeOf(n.test, sc); return join(typeOf(n.consequent, sc), typeOf(n.alternate, sc));
      case 'UnaryOp': {
        const t = typeOf(n.argument, sc);
        if (n.op === '!' || n.op === 'not') return 'bool';
        if (n.op === '-') {
          if (concrete(t) && !isNum(t)) report('bad-op', `No se puede negar un ${show(t)} con '-'`, n.line);
          return isNum(t) ? t : ANY;
        }
        return ANY;
      }
      case 'PostfixOp': case 'PrefixIncDec': typeOf(n.argument, sc); return 'int';
      case 'BinaryOp': return binary(n, sc);
      case 'IndexAccess': {
        const o = typeOf(n.object, sc); const k = typeOf(n.key, sc);
        if (concrete(o) && (isNum(o) || o === 'bool')) report('bad-op', `No se puede indexar un ${show(o)} con [ ]`, n.line);
        if (isArr(o)) { if (concrete(k) && !isNum(k) && n.key?.type !== 'RangeOp') report('bad-op', `El índice de un array debe ser número, no ${show(k)}`, n.line); return elemOf(o); }
        if (isHash(o)) return elemOf(o);
        if (o === 'str') return 'str';
        return ANY;
      }
      case 'SliceAccess': { const o = typeOf(n.object, sc); typeOf(n.from, sc); typeOf(n.to, sc); typeOf(n.step, sc); return o === 'str' || isArr(o) ? o : ANY; }
      case 'PropAccess': {
        if (n.object?.type === 'Identifier' && enums.has(n.object.name) && !sc.vars.has(n.object.name) && !globals.vars.has(n.object.name)) {
          const en = enums.get(n.object.name);
          if (!en.variants.includes(n.prop)) { report('bad-field', `El enum ${en.name} no tiene la variante '${n.prop}'`, n.line, `Variantes: ${en.variants.join(', ')}`); return ANY; }
          return 'E:' + en.name;
        }
        const o = typeOf(n.object, sc);
        if (o.startsWith('S:')) {
          const st = structs.get(o.slice(2));
          const f = st?.fields?.find((x: any) => x.name === n.prop);
          if (st && !f) { report('bad-field', `El struct ${st.name} no tiene el campo '${n.prop}'`, n.line, `Campos: ${(st.fields ?? []).map((x: any) => x.name).join(', ')}`); return ANY; }
          return fromName(f?.typeName, structs);
        }
        if (n.prop === 'length' || n.prop === 'size') return 'int';
        return ANY;
      }
      case 'Call': return call(n, sc);
      case 'Pipe': typeOf(n.left, sc); typeOf(n.right, sc); return ANY;
      case 'Await': return typeOf(n.argument, sc);
      case 'Spread': case 'KwargsSpread': typeOf(n.argument, sc); return ANY;
      case 'Lambda': case 'FunctionExpr': {
        const inner: Scope = { vars: new Map(), ret: ANY };
        for (const p of n.params ?? []) inner.vars.set(typeof p === 'string' ? p : p.name, p?.typeName ? fromName(p.typeName, structs) : ANY);
        // el cuerpo ve las variables del ámbito exterior
        for (const [k, v] of sc.vars) if (!inner.vars.has(k)) inner.vars.set(k, v);
        stmts(n.body, inner); return 'fn';
      }
      default: return ANY;
    }
  }

  function binary(n: any, sc: Scope): Ty {
    const op = n.op as string;
    const a = typeOf(n.left, sc), b = typeOf(n.right, sc);
    if (LOGIC.has(op)) return join(a, b) === ANY && op !== '??' ? 'bool' : join(a, b);
    if (op === '==' || op === '!=' || op === '===' || op === '!==' || op === 'is' || op === 'in') return 'bool';
    const both = concrete(a) && concrete(b);
    if (ORDER.has(op)) {
      if (both && a !== 'nil' && b !== 'nil' && !((isNum(a) && isNum(b)) || (a === 'str' && b === 'str')))
        report('bad-op', `No se pueden comparar ${show(a)} y ${show(b)} con '${op}'`, n.line);
      return 'bool';
    }
    if (op === '+') {
      if (isNum(a) && isNum(b)) return join(a, b);
      if (a === 'str' && b === 'str') return 'str';
      if (isArr(a) && isArr(b)) return join(a, b);
      if (both && a !== 'nil' && b !== 'nil')
        report('bad-op', `No se puede sumar ${show(a)} y ${show(b)}`, n.line,
          (a === 'str' || b === 'str') ? 'Para unir texto con otros valores usa interpolación: "#{x}".' : undefined);
      return ANY;
    }
    if (ARITH.has(op)) {
      if (isNum(a) && isNum(b)) return op === '/' ? (a === 'int' && b === 'int' ? 'num' : join(a, b)) : join(a, b);
      if (op === '*' && ((a === 'str' && isNum(b)) || (isArr(a) && isNum(b)))) return a;   // repetir
      if (both && a !== 'nil' && b !== 'nil') report('bad-op', `No se puede usar '${op}' entre ${show(a)} y ${show(b)}`, n.line);
      return ANY;
    }
    return ANY;
  }

  const isFnName = (name: string) => funcs.has(name);
  function call(n: any, sc: Scope): Ty {
    const argTs = (n.args ?? []).map((a: any) => typeOf(a, sc));
    if (n.object) typeOf(n.object, sc);
    if (n.isMethod) {
      const o = n.object ? typeOf(n.object, sc) : ANY;
      // `xs = []` + `xs.push(Punto(1, 2))` → xs es arr:S:Punto (el tipo del elemento sale de lo que se mete)
      if (['push', 'append', 'add'].includes(n.name) && n.object?.type === 'Identifier' && argTs.length === 1 && concrete(argTs[0]) && argTs[0] !== 'nil') {
        const holder = sc.vars.has(n.object.name) ? sc : globals.vars.has(n.object.name) ? globals : null;
        if (holder && holder.vars.get(n.object.name) === 'arr:any') holder.vars.set(n.object.name, 'arr:' + argTs[0]);
      }
      if (BUILTIN_RET[n.name] && (n.name === 'length' || n.name === 'size' || n.name === 'count')) return 'int';
      if (['upcase', 'downcase', 'trim', 'strip', 'to_s', 'join'].includes(n.name)) return 'str';
      if (['filter', 'select', 'reject', 'sort', 'reverse', 'uniq', 'take', 'drop'].includes(n.name) && isArr(o)) return o;
      return ANY;
    }
    const f = funcs.get(n.name);
    if (f) {
      const cur = callArgs.get(n.name) ?? [];
      argTs.forEach((t: Ty, i: number) => { cur[i] = cur[i] === undefined ? t : join(cur[i], t); });
      callArgs.set(n.name, cur);
      return retTypes.get(n.name) ?? ANY;
    }
    if (structs.has(n.name)) {
      const st = structs.get(n.name);
      (st.fields ?? []).forEach((fl: any, i: number) => {
        const want = fromName(fl.typeName, structs), got = argTs[i];
        if (got !== undefined && concrete(want) && concrete(got) && got !== 'nil' && !compat(want, got))
          report('bad-op', `El campo '${fl.name}' de ${st.name} es ${show(want)} pero se le pasa ${show(got)}`, n.line);
      });
      return 'S:' + n.name;
    }
    return BUILTIN_RET[n.name] ?? ANY;
  }

  function stmts(list: any[], sc: Scope) { for (const n of list ?? []) stmt(n, sc); }
  function stmt(n: any, sc: Scope) {
    if (!n || typeof n !== 'object') return;
    switch (n.type) {
      case 'Assign': assign(sc, n.name, typeOf(n.value, sc)); return;
      case 'LocalVar': assign(sc, n.name, typeOf(n.value, sc)); return;
      case 'TypedAssign': {
        const want = fromName(n.typeName, structs), got = typeOf(n.value, sc);
        if (concrete(want) && concrete(got) && got !== 'nil' && !compat(want, got))
          report('bad-op', `'${n.name}' es ${show(want)} pero se le asigna ${show(got)}`, n.line);
        sc.vars.set(n.name, concrete(want) ? want : got); return;
      }
      case 'CompoundAssign': { const cur = lookup(sc, n.name); const v = typeOf(n.value, sc); binary({ op: String(n.op).replace(/=$/, ''), left: { type: 'Identifier', name: n.name }, right: n.value, line: n.line }, sc); void cur; void v; return; }
      case 'DestructureAssign': { typeOf(n.value, sc); for (const nm of n.names ?? []) assign(sc, nm, ANY); return; }
      case 'IndexAssign': typeOf(n.object, sc); typeOf(n.key, sc); typeOf(n.value, sc); return;
      case 'PropAssign': typeOf(n.object, sc); typeOf(n.value, sc); return;
      case 'SelfAssign': typeOf(n.value, sc); return;
      case 'Return': { const t = n.value ? typeOf(n.value, sc) : 'nil'; sc.ret = sc.ret === ANY && !(sc as any).retSet ? t : join(sc.ret, t); (sc as any).retSet = true; return; }
      case 'IfStatement': typeOf(n.test, sc); stmts(n.consequent, sc); stmts(n.alternate, sc); return;
      case 'WhileLoop': typeOf(n.test, sc); stmts(n.body, sc); return;
      case 'ForLoop': {
        const it = typeOf(n.iterable, sc);
        sc.vars.set(n.var, isArr(it) ? elemOf(it) : it === 'str' ? 'str' : ANY);
        stmts(n.body, sc); return;
      }
      case 'BeginRescue': stmts(n.body, sc); if (n.rescueVar) sc.vars.set(n.rescueVar, ANY); stmts(n.rescue, sc); stmts(n.ensure, sc); return;
      case 'CaseStatement': {
        const subj = typeOf(n.subject, sc);
        for (const w of n.whens ?? []) {
          (w.ranges ?? []).forEach((r: any) => {
            const rt = typeOf(r, sc);
            if (subj.startsWith('E:') && concrete(rt) && rt !== subj) report('bad-op', `El case es sobre ${show(subj)} pero este when es ${show(rt)}`, r.line ?? n.line);
          });
          stmts(w.body, sc);
        } stmts(n.otherwise, sc); return; }
      case 'FunctionDef': case 'AsyncFunctionDef': return;            // se tipan aparte (con sus parámetros)
      case 'StructDef': case 'EnumDef': case 'Import': case 'GlobalDecl': return;
      case 'PageDef': case 'AppDef': case 'ComponentDef': for (const f of BODY_FIELDS) if (Array.isArray(n[f])) stmts(n[f], sc); return;
      case 'StateDef': for (const v of n.vars ?? []) assign(sc, v.name, typeOf(v.value, sc)); return;
      default: typeOf(n, sc);                                          // expresión suelta
    }
  }

  // Pistas de tipo a partir del uso de un parámetro en el cuerpo (solo casos inequívocos).
  function computeUsageHints() {
    usageHints.clear();
    for (const [name, f] of funcs) {
      const hints: Ty[] = (f.params ?? []).map(() => ANY);
      (f.params ?? []).forEach((p: any, i: number) => {
        let h: Ty = ANY;
        const note = (t: Ty) => { h = h === ANY ? t : join(h, t) === ANY && h !== ANY ? h : join(h, t); };
        (function v(x: any) {
          if (!x || typeof x !== 'object') return;
          if (Array.isArray(x)) { x.forEach(v); return; }
          if (x.type === 'FunctionDef') return;
          if (x.type === 'BinaryOp') {
            const l = x.left, r = x.right, isP = (m: any) => m?.type === 'Identifier' && m.name === p.name;
            if ((isP(l) || isP(r)) && (ARITH.has(x.op) && x.op !== '*')) note('num');
            if ((isP(l) || isP(r)) && (ARITH.has(x.op) || ORDER.has(x.op) || x.op === '+')) { const o = isP(l) ? r : l; const lt = litType(o); if (concrete(lt) && lt !== 'nil') note(lt === 'int' || lt === 'float' ? 'num' : lt); }
          }
          if (x.type === 'IndexAccess' && x.object?.type === 'Identifier' && x.object.name === p.name && litType(x.key) === 'int') note('arr:' + ANY);
          for (const k in x) if (k !== 'line' && k !== 'type') v(x[k]);
        })(f.body);
        hints[i] = h;
      });
      usageHints.set(name, hints);
    }
  }

  // ── pasadas: el tipo de los parámetros y de los retornos converge en 3 vueltas ────────────────────
  for (let pass = 0; pass < 3; pass++) {
    const last = pass === 2;
    if (!last) { issues = []; seen.clear(); }
    computeUsageHints();
    globals.vars.clear();
    stmts(body, globals);
    for (const [name, f] of funcs) {
      const sc: Scope = { vars: new Map(), fn: f, ret: ANY };
      (f.params ?? []).forEach((p: any, i: number) => sc.vars.set(p.name, p.splat ? 'arr:any' : p.kwargs ? 'hash:any' : paramTy(f, i)));
      stmts(f.body, sc);
      // sin `return` explícito la última expresión es el valor de retorno
      const lastN = (f.body ?? [])[(f.body ?? []).length - 1];
      let r = (sc as any).retSet ? sc.ret : ANY;
      if (!(sc as any).retSet && lastN && !['Assign', 'IfStatement', 'ForLoop', 'WhileLoop', 'TypedAssign', 'CompoundAssign', 'Call'].includes(lastN.type)) r = typeOf(lastN, sc);
      if (f.returnType) r = fromName(f.returnType, structs);
      retTypes.set(name, r);
    }
    if (!last) callArgs = pass === 1 ? callArgs : callArgs;   // los callArgs se conservan entre vueltas
  }

  // ── parámetros sin tipo deducible ──────────────────────────────────────────────────────────────────
  for (const [name, f] of funcs) {
    (f.params ?? []).forEach((p: any, i: number) => {
      if (p.typeName || p.splat || p.kwargs) return;
      if (concrete(paramTy(f, i))) return;
      const called = callArgs.has(name);
      if (TYPED_MODE) return;   // # TYPED: true — rs_typed genera una copia por combinación de tipos; sin llamadas visibles (callbacks ev_* que llama otro módulo) los parámetros van como Any   // # TYPED: true — rs_typed genera una copia de la función por cada combinación de tipos de las llamadas
      report('untyped-param', `No se puede deducir el tipo del parámetro '${p.name}' de ${name}()`, f.line,
        `${called ? 'Las llamadas no lo determinan' : 'Nadie llama a la función'} y el cuerpo tampoco. Anótalo: ${p.name}: int  (o str, [int], un struct…).`);
    });
  }

  const paramTypes = new Map<string, string[]>();
  for (const [name, f] of funcs) paramTypes.set(name, (f.params ?? []).map((_: any, i: number) => paramTy(f, i)));
  return { issues, paramTypes, returnTypes: retTypes };
}
