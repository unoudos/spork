import { LM, markLine } from './errmap';

import { emitTyped } from './rs_typed';
import type { Node, ParamDef } from './core/node';
import { checkTypes } from './core/checker';
import { planNumeric, NUM_HELPERS } from './rs_numemit';
import { analyzeNativeStructArrays } from './rs_nsa';
import { analyzeNativeStrings } from './rs_nstr';

type FunctionDefNode = Extract<Node, { type: 'FunctionDef' | 'AsyncFunctionDef' }>;
import { extname } from 'node:path';
import { detectPythonPackages } from './core/emitter_js';

// emitter_core.ts aún no está en el proyecto. Hasta entonces:
//  · resolveRawCode: spork.ts ya lee los `use: "archivo"` al cargar (rellena n.code), así que basta con n.code.
//  · collectAssignedStateVars: versión mínima — variables de state{} asignadas en el cuerpo (sin entrar en funciones anidadas).
//    La usa emitLoadServerFn (load_server{}) para saber qué devolver; los puentes bun{}/rust{} siguen sin soporte.
const resolveRawCode = (n: any, _cwd?: string, _warnings?: string[]): string => n.code ?? '';
const collectAssignedStateVars = (body: any[], stateVarNames: Set<string>, out: Set<string>): void => {
  const walk = (n: any): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') return;
    if ((n.type === 'Assign' || n.type === 'TypedAssign' || n.type === 'CompoundAssign') && stateVarNames.has(n.name)) out.add(n.name);
    else if (n.type === 'DestructureAssign') for (const x of n.names ?? []) if (stateVarNames.has(x)) out.add(x);
    for (const k in n) if (k !== 'type') walk(n[k]);
  };
  walk(body);
};

export interface RustEmitResult {
  code:     string;
  errors:   string[];
  warnings: string[];
  /** Crates que el código generado necesita en Cargo.toml además de los @crate
   *  explícitos del .spk (p.ej. 'tokio' cuando se usa async/await).
   *  El build driver debe fusionarlos con las dependencias declaradas. */
  requiredCrates: string[];
}

/** ¿aparece `name` (como nombre de variable/identificador) en algún punto de `x`? */
function mentionsName(x: any, name: string): boolean {
  if (!x || typeof x !== 'object') return false;
  if (Array.isArray(x)) return x.some(y => mentionsName(y, name));
  for (const k in x) {
    const v = x[k];
    if (typeof v === 'string') { if ((k === 'name' || k === 'var' || k === 'variable' || k === 'target') && v === name) return true; }
    else if (v && typeof v === 'object' && mentionsName(v, name)) return true;
  }
  return false;
}
/** Asignaciones directas del nivel superior cuyo nombre no aparece en ninguna sentencia anterior: se declaran
 *  con `let` en su sitio (en el orden del programa) en vez de pre-declararse con `= Any::Nil` al inicio. */
function topLevelInPlaceDecls(body: any[]): Set<any> {
  const out = new Set<any>(); const seen = new Set<string>();
  for (let i = 0; i < body.length; i++) {
    const n = body[i];
    if (n?.type === 'Assign' && n.name && !seen.has(n.name) && !body.slice(0, i).some(b => mentionsName(b, n.name))) {
      out.add(n); out.add(n.name); seen.add(n.name);
    }
  }
  return out;
}

function collectHoistVars(nodes: any[], ctx: RustCtx, skip?: Set<any>): string[] {
  const vars: string[] = [];
  for (const n of nodes ?? []) {
    if (!n) continue;
    const t = n.type;
    if ((t === 'Assign' || t === 'TypedAssign') && n.name && !skip?.has(n) && !(t === 'Assign' && skip?.has(n.name)) &&
        !ctx.isGlobal(n.name) && !ctx.userFns.has(n.name) &&
        !ctx.structNames.has(n.name) && !ctx.isDeclared(n.name) && !ctx.constNatives.has(n.name)) {
      const val = (n as any).value;
      const isClassInstance = false;
      if (!isClassInstance) {
        if (t === 'TypedAssign') {
          const declRust = rustType((n as any).typeName, ctx);
          if (declRust === 'Vec<f64>' || declRust === 'Vec<i64>' || declRust === 'Vec<Vec<f64>>') {
            ctx.hoistNativeTypes.set(n.name, declRust);
          } else if (ctx.nativeScalarsOk && isScalarNative(declRust) && !ctx.hoistNativeTypes.has(n.name)) {
            ctx.hoistNativeTypes.set(n.name, declRust);
          }
        }
        ctx.declare(n.name);
        vars.push(n.name);
      }
    }
    if (t === 'FunctionDef' || t === 'AsyncFunctionDef' || t === 'Lambda' ||
        t === 'Block' || t === 'StructDef' || t === 'EnumDef') continue;
    for (const k of ['body','consequent','alternate','otherwise']) {
      if (Array.isArray(n[k])) for (const v of collectHoistVars(n[k], ctx, skip)) vars.push(v);
    }
    if (Array.isArray(n.whens)) {
      for (const w of n.whens) for (const v of collectHoistVars(w.body ?? [], ctx, skip)) vars.push(v);
    }
    if (t === 'BeginRescue') {
      for (const v of collectHoistVars(n.body   ?? [], ctx, skip)) vars.push(v);
      for (const v of collectHoistVars(n.rescue ?? [], ctx, skip)) vars.push(v);
      for (const v of collectHoistVars(n.ensure ?? [], ctx, skip)) vars.push(v);
    }
  }
  return vars;
}

/** Línea de pre-declaración (hoist) para una variable. Los arrays primitivos
 *  nativos se declaran con su tipo Vec<..> y default vacío; el resto como
 *  Any::Nil. Evita el mismatch `expected Any, found Vec<f64>`. */
function hoistDeclLine(v: string, ctx: RustCtx, pad: string): string {
  const nt = ctx.hoistNativeTypes.get(v);
  ctx.hoistNativeTypes.delete(v);   // una pre-declaración por nombre; evita fugas a otras funciones
  if (nt) return `${pad}let mut ${rustIdent(v)}: ${nt} = ${RUST_DEFAULTS[nt] ?? 'Default::default()'};`;
  if ((ctx as any).__nstr?.has(v) && !ctx.isGlobal(v)) return `${pad}let mut ${rustIdent(v)}: NStr = NStr::new(String::new());`;
  return `${pad}let mut ${rustIdent(v)}: Any = Any::Nil;`;
}
export interface LoadServerFnResult {
  code:      string;
  varNames:  string[];
  usesHttp:  boolean;
  errors:    string[];
  warnings:  string[];
}

export function emitLoadServerFn(
  body: Node[],
  fnName: string,
  stateVarNames: Set<string>,
  opts?: { cwd?: string }
): LoadServerFnResult {
  const ctx = new RustCtx();
  ctx.cwd = opts?.cwd;
  ctx.pushScope();

  const hoistVars = [...new Set(collectHoistVars(body, ctx))];

  const innerStmts: string[] = [];
  for (const node of body) {
    const n = node as any;
    if (['RawBun','RawRust','RawHtml','RawPython','TargetBlock','RawJs','RawTs'].includes(n.type)) {
      if (n.type === 'TargetBlock' && n.target === 'rust') {
        for (const s of n.body ?? []) innerStmts.push(emitStmt(s, ctx, 1));
      } else if (n.type === 'RawBun') {
        innerStmts.push(emitForeignBlock('bun', resolveRawCode(n, ctx.cwd, ctx.warnings), ctx.globalVars, ctx, 1, n.useFile ? extname(n.useFile).slice(1) : undefined));
      } else if (n.type === 'RawRust') {
        innerStmts.push(emitRawRustBlock(resolveRawCode(n, ctx.cwd, ctx.warnings), 1));
      } else if (n.type === 'RawPython') {
        innerStmts.push(emitForeignBlock('python',  resolveRawCode(n, ctx.cwd, ctx.warnings), ctx.globalVars, ctx, 1));
      } else if (n.type === 'RawPS' || n.type === 'RawHtml') {
        ctx.warnings.push(`${n.type} — bloque ignorado en el target Rust (no hay forma de ejecutar PowerShell/HTML ahí). Si esta lógica hace falta también en Rust, añade un bloque rust{} equivalente.`);
      }
      continue;
    }
    const s = emitStmt(node, ctx, 1);
    if (s.trim()) innerStmts.push(s);
  }

  if (hoistVars.length) {
    const preLines = hoistVars.map(v => hoistDeclLine(v, ctx, "    "));
    innerStmts.unshift(...preLines);
  }

  ctx.popScope();

  const assignedState = new Set<string>();
  collectAssignedStateVars(body, stateVarNames, assignedState);
  const outVars = [...assignedState];

  const insertLines = outVars
    .map(v => `    __out.insert("${v}".to_string(), ${rustIdent(v)}.clone());`)
    .join('\n');

  const code = [
    `fn ${fnName}() -> Any {`,
    innerStmts.join('\n'),
    `    let mut __out: SporkHash = SporkHash::new();`,
    insertLines,
    `    Any::Hash(Rc::new(RefCell::new(__out)))`,
    `}`,
  ].filter(Boolean).join('\n');

  const usesHttp = /\bspork_(http_get|http_post|http_head|fetch_json|fetch_encoding|fetch_all)/.test(code);

  return {
    code,
    varNames: outVars,
    usesHttp,
    errors:   ctx.errors,
    warnings: ctx.warnings,
  };
}

/** Optimizaciones de salida SOLO para el target nativo (#@rs). WASM/WASI conservan la salida original. */
let RS_NATIVE_OPT = false;
// Global escalar f64 (Cell): el camino rápido usa get()/set(); borrow()/borrow_mut() imitan el RefCell<Any> para el
// código dinámico (lecturas/escrituras genéricas) sin tener que tocar esos sitios.
const G64_DEF = [
  'pub struct G64(std::cell::Cell<f64>);',
  'impl G64 {',
  '    pub const fn new(v: f64) -> Self { G64(std::cell::Cell::new(v)) }',
  '    #[inline(always)] pub fn get(&self) -> f64 { self.0.get() }',
  '    #[inline(always)] pub fn set(&self, v: f64) { self.0.set(v) }',
  '    pub fn borrow(&self) -> Any { Any::Num(self.0.get()) }',
  '    pub fn borrow_mut(&self) -> G64Mut<\'_> { G64Mut { c: &self.0, v: Any::Num(self.0.get()) } }',
  '}',
  'pub struct G64Mut<\'a> { c: &\'a std::cell::Cell<f64>, v: Any }',
  'impl<\'a> std::ops::Deref for G64Mut<\'a> { type Target = Any; fn deref(&self) -> &Any { &self.v } }',
  'impl<\'a> std::ops::DerefMut for G64Mut<\'a> { fn deref_mut(&mut self) -> &mut Any { &mut self.v } }',
  'impl<\'a> Drop for G64Mut<\'a> { fn drop(&mut self) { self.c.set(spork_to_num(&self.v)); } }',
].join('\n');
/** Promueve a `x: float` las variables de nivel superior que SOLO reciben valores numéricos según checker.ts y no se usan dentro de
 *  funciones, lambdas ni bloques (donde una closure `move` copiaría el valor y la mutación se perdería). f64 y no i64 a propósito:
 *  los números de Spork son f64 como los de JS, así `n / 2` sigue dando 2.5. Solo reescribe la 1ª asignación a TypedAssign. */
function autoTypeLocals(body: any[]): any {
  let __chk: any;
  try { __chk = checkTypes(body); } catch { return null; }
  const isNumTy = (t: any) => t === 'int' || t === 'float' || t === 'num';
  /** Analiza un ámbito (programa o cuerpo de función) y reescribe la 1ª asignación de cada variable puramente numérica. */
  const typeScope = (stmts: any[], params: string[]): void => {
    type Info = { assigns: any[]; bad: boolean; nested: boolean };
    const info = new Map<string, Info>();
    const get = (nm: string) => { let i = info.get(nm); if (!i) info.set(nm, i = { assigns: [], bad: false, nested: false }); return i; };
    params.forEach(pn => { get(pn).bad = true; });
    const walk = (x: any, nested: boolean): void => {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(v => walk(v, nested)); return; }
      const t = x.type;
      const scope = nested || (typeof t === 'string' && /Function|Lambda|Method|Block|Struct/.test(t)) || Array.isArray(x.params);
      if (t === 'Identifier' && typeof x.name === 'string') { const i = get(x.name); if (scope) i.nested = true; }
      else if ((t === 'Assign' || t === 'TypedAssign' || t === 'LocalVar' || t === 'CompoundAssign') && typeof x.name === 'string') {
        const i = get(x.name); if (scope) i.nested = true;
        if ((t === 'Assign' || (t === 'LocalVar' && !x.typeName)) && isNumTy(x.value?.__ty) && !scope) i.assigns.push(x);
        else if (t === 'CompoundAssign' && isNumTy(x.value?.__ty) && !scope) { /* += etc. con número: vale */ }
        else i.bad = true;
      } else if (t === 'ForLoop' && typeof x.var === 'string') { get(x.var).bad = true; }
      else if (t === 'DestructureAssign') (x.names ?? []).forEach((nm: any) => { if (typeof nm === 'string') get(nm).bad = true; });
      else if ((t === 'PostfixOp' || t === 'PrefixIncDec') && x.argument?.type === 'Identifier') { /* ++/-- : numérico */ }
      else if (t === 'BeginRescue' && x.rescueVar) get(x.rescueVar).bad = true;
      for (const k in x) if (k !== 'type' && k !== 'line' && !k.startsWith('__')) walk(x[k], scope);
    };
    walk(stmts, false);
    for (const [name, i] of info) {
      if (i.bad || i.nested || !i.assigns.length || name === '_' || name === 'self') continue;
      const first = i.assigns[0];
      first.type = 'TypedAssign'; first.typeName = 'float';
    }
  };
  // ámbito de programa, y cada función por separado (sus variables locales también: `let mut i = 0` en un bucle de una función)
  const fns: any[] = [];
  const find = (x: any): void => {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(find); return; }
    if ((x.type === 'FunctionDef' || x.type === 'AsyncFunctionDef') && Array.isArray(x.body)) fns.push(x);
    for (const k in x) if (k !== 'line' && !k.startsWith('__')) find(x[k]);
  };
  find(body);
  for (const f of fns) typeScope(f.body, (f.params ?? []).map((q: any) => q.name).filter(Boolean));
  typeScope(body, []);
  return __chk;
}

/** Constructores JS de arrays tipados que el camino genérico entiende (→ spork_typed_array). */
const TYPED_ARRAY_CTORS = new Set(['Float32Array', 'Float64Array', 'Uint8ClampedArray']);
/** Nombres de variables a las que se asigna un Uint8ClampedArray(...): sus escrituras por índice se redondean y saturan (0–255). Se recalcula en cada emitRust. */
let CLAMPED_VARS = new Set<string>();
function collectClampedVars(root: any): Set<string> {
  const out = new Set<string>();
  (function scan(x: any) {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(scan); return; }
    if (typeof x.name === 'string' && x.value?.type === 'Call' && x.value.name === 'Uint8ClampedArray' && !x.value.isMethod) out.add(x.name);
    for (const k in x) if (k !== 'line' && k !== 'type') scan(x[k]);
  })(root);
  return out;
}

export function emitRust(ast: Node, opts?: { strict?: boolean; cwd?: string; faviconSrcRelPath?: string; native?: boolean; classic?: boolean }): RustEmitResult {
  RS_NATIVE_OPT = !!opts?.native;
  CLAMPED_VARS = collectClampedVars((ast as any).body);
  const ctx = new RustCtx();
  const body = (ast as any).body as Node[];
  const cwd = opts?.cwd;
  // Nativo: una `def` repetida con el mismo nombre (como en JS) sustituye a la anterior; Rust no admite duplicados.
  if (RS_NATIVE_OPT) {
    const lastDef = new Map<string, any>();
    for (const n of body as any[]) if ((n?.type === 'FunctionDef' || n?.type === 'AsyncFunctionDef') && n.name) lastDef.set(n.name, n);
    for (let i = body.length - 1; i >= 0; i--) {
      const n = body[i] as any;
      if ((n?.type === 'FunctionDef' || n?.type === 'AsyncFunctionDef') && n.name && lastDef.get(n.name) !== n) body.splice(i, 1);
    }
  }
  ctx.cwd = cwd;

  if (opts?.strict) ctx.strictMode = true;
  const srcMeta = (ast as any).meta ?? (ast as any).directives ?? {};
  if (srcMeta.strict === true || srcMeta['STRICT'] === 'true') ctx.strictMode = true;
  // #@rs-spk compila SIEMPRE por la ruta tipada (rs_typed.ts: Rust puro, sin Any/prelude/runtime).
  // Única salida: `# TYPED: false` (ruta antigua, temporal) o bloques de Rust/wasm incrustados (la ruta tipada no los emite).
  {
    const cm: string[] = ((ast as any).__comments__ ?? []).map((c: any) => c?.text ?? '');
    const off = cm.some(t => /^#\s*TYPED:\s*false\b/i.test(t));
    const on = srcMeta['TYPED'] === 'true' || srcMeta.typed === true || cm.some(t => /^#\s*TYPED:\s*true\b/i.test(t));
    const FOREIGN_T = new Set(['RawBun', 'RawRust', 'RawHtml', 'RawPython', 'TargetBlock', 'RawJs', 'RawTs', 'RawPS', 'WasmBlock', 'WasmcBlock']);
    const hasForeign = (x: any): boolean => !x || typeof x !== 'object' ? false : Array.isArray(x) ? x.some(hasForeign) : FOREIGN_T.has(x.type) || Object.keys(x).some(k => k !== 'line' && hasForeign(x[k]));
    if (!off && !opts?.classic && (on || (opts?.native && !hasForeign(body)))) { const r = emitTyped(ast); return { code: r.code, errors: r.errors, warnings: r.warnings, requiredCrates: r.requiredCrates ?? [] }; }
  }

  // **kwargs omitido => hash vacío (como en Kotlin)
  (function fixKw(x: any): void { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(fixKw); return; }
    if ((x.type === 'FunctionDef' || x.type === 'AsyncFunctionDef') && Array.isArray(x.params)) for (const q of x.params) if (q && q.kwargs && !q.defaultValue) q.defaultValue = { type: 'HashLiteral', pairs: [], entries: [], properties: [] };
    for (const k of Object.keys(x)) if (k !== 'line') fixKw(x[k]); })(body);
  // clases eliminadas en Spork2 — solo structs
  const classAttrsMap = new Map<string, string[]>();
  (ctx as any).__classAttrsMap = classAttrsMap;

  const __bodyForNum = structuredClone(body as any[]);   // el análisis numérico (rs_infer) se hace sobre el AST original: annotateForLoops y otros pasos lo modifican
  annotateForLoops(body as any[]);
  // Info de los structs (campos nativos y valores por defecto) disponible antes de emitir nada, aunque la función vaya antes que el struct
  for (const n of body as any[]) if (n?.type === 'StructDef') {
    const fl = ((n.fields ?? n.body ?? []) as any[]).filter((f: any) => f.name);
    const ks = structKindsOf(fl);
    ((ctx as any).__structKinds ??= new Map()).set(n.name, fl.map((f: any, i: number) => ({ ...ks[i], name: f.name, id: rustIdent(f.name) })));
    ((ctx as any).__structDefaults ??= new Map()).set(n.name, fl.map((f: any) => f.defaultValue ?? null));
  }
  (ctx as any).__asgCount = countAssigns(body as any[]);

  // Funciones usadas como valor (pasadas como callback, guardadas…): sus parámetros no se tipan por los puntos de llamada
  {
    const names = new Set<string>(); const used = new Set<string>();
    const f1 = (x: any): void => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(f1); return; }
      if ((x.type === 'FunctionDef' || x.type === 'AsyncFunctionDef') && x.name) names.add(x.name); for (const k in x) if (k !== 'line') f1(x[k]); };
    f1(body);
    const f2 = (x: any): void => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(f2); return; }
      if (x.type === 'Identifier' && names.has(x.name)) used.add(x.name); for (const k in x) if (k !== 'line') f2(x[k]); };
    f2(body);
    (ctx as any).__fnUsedAsValue = used;
  }

  // Variables numéricas locales de nivel superior sin anotación: el verificador (checker.ts) dice que solo reciben números → se tratan como
  // `x: float` (f64, igual que los números de JS) para que main no use Any/spork_add en cada operación. Ver autoTypeLocals.
  if (RS_NATIVE_OPT && process.env.SPORK_RS_NOAUTOTYPE !== '1') { try { (ctx as any).__chkParams = autoTypeLocals(body as any[])?.paramTypes; } catch { /* sin auto-tipado */ } }

  // Variables escalares tipadas nativas en main: se desactivan si hay bloques foreign
  // (bun{}/python{}/rust{}/…), que leen las variables por nombre como Any.
  {
    const FOREIGN = new Set(['RawBun','RawRust','RawHtml','RawPython','TargetBlock','RawJs','RawTs','RawPS','WasmBlock','WasmcBlock']);
    const hasForeign = (x: any): boolean => {
      if (!x || typeof x !== 'object') return false;
      if (Array.isArray(x)) return x.some(hasForeign);
      if (FOREIGN.has(x.type)) return true;
      for (const k in x) if (k !== 'type' && hasForeign(x[k])) return true;
      return false;
    };
    if (hasForeign(body)) ctx.nativeScalarsOk = false;
  }
  // Inferencia numérica (solo nativo, sin bloques foreign): globals escalares que SIEMPRE son números → f64.
  if (RS_NATIVE_OPT && ctx.nativeScalarsOk && process.env.SPORK_RS_NOINFER !== '1') {
    try {
      const plan = planNumeric(__bodyForNum);
      for (const [g, t] of plan.inf.globals) {
        if (t === 'f64') { ctx.typedGlobals.add(g); ctx.globalTypes.set(g, 'f64'); }
        else if (t.startsWith('Vec<') && plan.usedGlobals.has(g)) ctx.vecGlobals.set(g, t);
      }
      for (const g of plan.usedGlobals) ctx.globalVars.add(g);
      if (process.env.SPORK_RS_NUMDEBUG) {   // SPORK_RS_NUMDEBUG=1: qué funciones salen nativas y por qué no el resto
        console.error('[numérico] nativas: ' + ([...plan.code.keys()].join(', ') || '(ninguna)'));
        for (const [k, v] of ((globalThis as any).__numFailed ?? new Map()) as Map<string, string>) console.error(`[numérico]   ✖ ${k}: ${v}`);
        console.error('[numérico] globals: ' + [...plan.inf.globals].map(([g, t]) => `${g}:${t}`).join(' '));
      }
      ctx.numCode = plan.code;
      // Las funciones emitidas por rs_numemit tienen firma Any→Any aunque declaren tipos (a: int): los puntos de llamada
      // no deben tratarlas como typedFuncs (args i64 / retorno nativo) o no compila.
      for (const k of plan.code.keys()) ctx.sporkValueFns.add(k);
    } catch (e) { ctx.warnings.push('inferencia numérica desactivada: ' + (e as Error).message); }
  }

  // Constantes tipadas de nivel superior: asignadas una sola vez, con valor literal (o aritmética de literales).
  if (ctx.nativeScalarsOk) {
    const counts = new Map<string, number>();
    const bump = (nm: any) => { if (typeof nm === 'string') counts.set(nm, (counts.get(nm) ?? 0) + 1); };
    const walkC = (x: any): void => {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(walkC); return; }
      const t = x.type;
      if (['Assign', 'TypedAssign', 'LocalVar', 'CompoundAssign'].includes(t)) bump(x.name);
      if (t === 'ForLoop') bump(x.var);
      if (t === 'DestructureAssign') (x.names ?? []).forEach(bump);
      if (t === 'PostfixOp' || t === 'PrefixIncDec') bump(x.argument?.name);
      // un parámetro / variable de rescue con el mismo nombre sombrearía la constante (y en Rust un patrón
      // con nombre de const se interpreta como la constante): en ese caso no es candidata
      if (Array.isArray(x.params)) x.params.forEach((p: any) => bump(typeof p === 'string' ? p : p?.name));
      if (t === 'BeginRescue') bump(x.rescueVar);
      for (const k in x) if (k !== 'type') walkC(x[k]);
    };
    walkC(body);
    const constExpr = (v: any): boolean => !!v && (
      (v.type === 'Literal' && (/^-?\d/.test(String(v.value)) || v.value === 'true' || v.value === 'false')) ||
      (v.type === 'UnaryOp' && v.op === '-' && constExpr(v.argument)) ||
      (v.type === 'BinaryOp' && ['+', '-', '*'].includes(v.op) && constExpr(v.left) && constExpr(v.right)));
    for (const nn of body as any[]) {
      if (nn?.type !== 'TypedAssign' || counts.get(nn.name) !== 1 || !constExpr(nn.value)) continue;
      const T = rustType(nn.typeName, ctx);
      if (!isScalarNative(T)) continue;
      ctx.constNatives.set(nn.name, T);
      ctx.constDecls.add(nn);
      ctx.setNativeType(nn.name, T);
    }
    // Lambdas inlineables
    const findLam = (x: any): void => {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(findLam); return; }
      if (x.type === 'Assign' && typeof x.name === 'string' && x.value && (x.value.type === 'Lambda' || x.value.type === 'FunctionExpr')
          && counts.get(x.name) === 1 && !ctx.userFns.has(x.name)) {
        const lam = x.value;
        const ps = (lam.params ?? []).map((q: any) => typeof q === 'string' ? q : q?.name);
        const simple = (lam.params ?? []).every((q: any) => typeof q === 'string' || (!q.splat && !q.kwargs && !q.defaultValue));
        const b = lam.body ?? [];
        const stmtT = ['Assign','TypedAssign','CompoundAssign','IfStatement','WhileLoop','ForLoop','InfiniteLoop','Return','BeginRescue','CaseStatement'];
        if (simple && ps.length >= 1 && b.length === 1 && !stmtT.includes(b[0]?.type)) {
          let ok = true;
          const chk = (y: any): void => {
            if (!ok || !y || typeof y !== 'object') return;
            if (Array.isArray(y)) { y.forEach(chk); return; }
            if (y.type === 'Identifier' && !ps.includes(y.name) && !ctx.constNatives.has(y.name)) ok = false;
            if (y.type === 'Call' && (y.name === x.name || y.isMethod)) ok = false;
            if (['Lambda','FunctionExpr','InterpolatedString','StringLiteral'].includes(y.type)) ok = false;
            for (const k in y) if (k !== 'type') chk(y[k]);
          };
          chk(b);
          if (ok) ctx.inlineLambdas.set(x.name, lam);
        }
      }
      for (const k in x) if (k !== 'type') findLam(x[k]);
    };
    findLam(body);
  }

  {
    const topVars = new Set<string>();
    const topLetVars = new Set<string>();
    for (const n of body) {
      const nn = n as any;
      if (nn.type === 'Assign' || nn.type === 'TypedAssign') topVars.add(nn.name);
      if (nn.type === 'LocalVar') topLetVars.add(nn.name);
      if (nn.type === 'TypedAssign' && !ctx.constNatives.has(nn.name)) {
        const gt = rustType(nn.typeName, ctx);
        if (isScalarNative(gt)) ctx.globalTypes.set(nn.name, gt);
      }
    }
    // `global a, b` (a nivel de módulo o dentro de funciones): esos nombres SIEMPRE son globales (thread_local __G_X),
    // aunque nunca se asignen a nivel top-level (p.ej. se inicializan desde una función).
    (function scanGlobalDecl(x: any) {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(scanGlobalDecl); return; }
      if (x.type === 'GlobalDecl') { for (const v of x.vars ?? []) { ctx.globalVars.add(v); if (!ctx.isDeclared(v)) ctx.declare(v); } return; }
      for (const k in x) if (k !== 'line' && k !== 'type') scanGlobalDecl(x[k]);
    })(body);
    function scanMutations(stmts: any[]) {
      for (const s of stmts ?? []) {
        const t = s.type;
        if ((t === 'Assign' || t === 'TypedAssign' || t === 'CompoundAssign') && topVars.has(s.name))
          ctx.globalVars.add(s.name);
        for (const k of ['body','consequent','alternate']) {
          if (Array.isArray(s[k])) scanMutations(s[k]);
        }
      }
    }
    for (const n of body) {
      const nn = n as any;
      if (nn.type === 'FunctionDef' || nn.type === 'AsyncFunctionDef')
        scanMutations(nn.body ?? []);
    }
    // Variables de nivel superior que se REASIGNAN dentro de una lambda/bloque (`inc = -> { c = c + 1 }`): la closure capturaba una copia
    // (Rc<RefCell> local) y el `c` de main nunca cambiaba (y `c = c + 1` hacía borrow_mut con el borrow() vivo → pánico). Como globales
    // (thread_local) la lambda y main ven la misma variable, igual que con las funciones.
    (function scanLambdaMut(x: any, inLam: boolean, shadow: Set<string>) {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(v => scanLambdaMut(v, inLam, shadow)); return; }
      const isLam = x.type === 'Lambda' || x.type === 'FunctionExpr' || x.type === 'Block';
      let sh = shadow;
      if (isLam) sh = new Set([...shadow, ...((x.params ?? []).map((q: any) => typeof q === 'string' ? q : q?.name))]);
      const lam = inLam || isLam;
      if (lam && (x.type === 'Assign' || x.type === 'TypedAssign' || x.type === 'CompoundAssign') && typeof x.name === 'string'
          && topVars.has(x.name) && !sh.has(x.name) && !ctx.constNatives.has(x.name)) ctx.globalVars.add(x.name);
      for (const k in x) if (k !== 'line' && k !== 'type') scanLambdaMut(x[k], lam, sh);
    })(body, false, new Set());

    // ── Promover también los `let` top-level que se LEEN desde otra función ──
    // (no solo los que se reasignan). Antes esto no existía: un `let SPORK_CSS
    // = "..."` top-level, leído desde una función Rust hermana (App/_build_html,
    // update_ui, etc. — Rust no las anida como en Spork, son items separados),
    // compilaba a una variable local de `main()` que esas otras funciones no
    // podían ver: "cannot find value `SPORK_CSS`". Cualquier identificador que
    // coincida con un `let` top-level, en cualquier parte del cuerpo de
    // cualquier función top-level (por más anidado que esté dentro de ella),
    // se promueve igual que una variable mutada — un falso positivo acá (un
    // parámetro que por casualidad se llama igual) solo cuesta una indirección
    // de más, nunca rompe la compilación.
    // Lo mismo para las variables top-level SIN `let` (asignación normal o tipada): si una función las LEE
    // (y no tiene un local/parámetro con ese nombre) se promueven a global; antes la función no las veía
    // ("cannot find value"). Las constantes tipadas (const de módulo) ya son visibles y no se promueven.
    let readNames = new Set<string>([...topLetVars, ...[...topVars].filter(v => !ctx.constNatives.has(v))]);
    let fnLocals = new Set<string>();
    let fnParamNames = new Set<string>();   // un parámetro oculta por completo al global homónimo
    function scanReads(node: any) {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) { for (const item of node) scanReads(item); return; }
      if (node.type === 'Identifier' && readNames.has(node.name) && !fnParamNames.has(node.name) && (topLetVars.has(node.name) || !fnLocals.has(node.name))) {
        ctx.globalVars.add(node.name);
      }
      for (const k in node) {
        if (k === 'type') continue;
        const v = (node as any)[k];
        if (Array.isArray(v)) { for (const item of v) scanReads(item); }
        else if (v && typeof v === 'object') scanReads(v);
      }
    }
    // nombres locales de una función: parámetros y todo lo que asigna / recorre / destructura dentro
    const localsOf = (fn: any): Set<string> => {
      const out = new Set<string>((fn.params ?? []).map((p: any) => typeof p === 'string' ? p : p?.name).filter(Boolean));
      const w = (x: any): void => {
        if (!x || typeof x !== 'object') return;
        if (Array.isArray(x)) { x.forEach(w); return; }
        if (['Assign', 'TypedAssign', 'LocalVar', 'CompoundAssign'].includes(x.type) && typeof x.name === 'string') out.add(x.name);
        if (x.type === 'ForLoop' && x.var) out.add(x.var);
        if (x.type === 'DestructureAssign') (x.names ?? []).forEach((nm: string) => out.add(nm));
        for (const k in x) if (k !== 'type') w(x[k]);
      };
      w(fn.body ?? []);
      return out;
    };
    for (const n of body) {
      const nn = n as any;
      if (nn.type === 'FunctionDef' || nn.type === 'AsyncFunctionDef') {
        fnLocals = localsOf(nn);
        fnParamNames = new Set<string>((nn.params ?? []).map((q: any) => typeof q === 'string' ? q : q?.name).filter(Boolean));
        scanReads(nn.body ?? []);
      }
    }
  }

  // Variables de texto nativas (NStr) — ver rs_nstr.ts
  (ctx as any).__nstrRes = new Map<string, Set<string>>(); (ctx as any).__nstr = new Set<string>();
  if (RS_NATIVE_OPT && process.env.SPORK_RS_NONSTR !== '1' && ctx.nativeScalarsOk !== false) {
    try {
      (ctx as any).__nstrRes = analyzeNativeStrings(body as any[], ctx.globalVars);
      (ctx as any).__nstr = (ctx as any).__nstrRes.get('') ?? new Set<string>();
    } catch { /* sin texto nativo */ }
  }

  // Arrays de structs nativos (Vec<Rc<Struct>>) cuando no escapan al código dinámico — ver rs_nsa.ts
  (ctx as any).__nsa = new Map<string, string>(); (ctx as any).__nsaElem = new Map<string, string>();
  (ctx as any).__nsaRes = { scopes: new Map(), params: new Map() };
  if (RS_NATIVE_OPT && process.env.SPORK_RS_NONSA !== '1' && ctx.nativeScalarsOk !== false) {
    try {
      for (const n of body as any[]) if (n?.type === 'FunctionDef') n.__paramTypes = (ctx as any).__chkParams?.get(n.name);
      (ctx as any).__nsaRes = analyzeNativeStructArrays(body as any[], ctx.globalVars, ctx.structNames.size ? ctx.structNames : new Set([...(((ctx as any).__structKinds ?? new Map()) as Map<string, any>).keys()]), (ctx as any).__fnUsedAsValue ?? new Set());
      (ctx as any).__nsa = (ctx as any).__nsaRes.scopes.get('') ?? new Map();
    } catch { /* sin arrays nativos */ }
  }

  {
    const af = new Set<string>(); (ctx as any).__asyncFns = af;
    const walkAsync = (x: any): void => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(walkAsync); return; } if (x.type === 'AsyncFunctionDef' && x.name) af.add(x.name); for (const k in x) if (k !== 'type') walkAsync(x[k]); };
    walkAsync(body);
  }
  for (const node of body) {
    const n = node as any;
    if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') {
      ctx.userFns.add(n.name);
      ctx.userFnParams.set(n.name, (n.params ?? []).filter((p: any) => !p.splat).length);
      if (needsVecArgs(n.params ?? [])) ctx.vecFuncs.add(n.name);
      const typedParams = (n.params ?? []).filter((p: any) => p.typeName) as any[];
      if (typedParams.length > 0) {
        if (!(ctx as any).__multiDispatch)
          (ctx as any).__multiDispatch = new Map<string, Array<{params: string[], rustName: string, returnType?: string | null}>>();
        const md: Map<string, Array<{params: string[], rustName: string, returnType?: string | null}>> = (ctx as any).__multiDispatch;

        const paramTypes = (n.params ?? []).map((p: any) => p.typeName ?? '*');
        const existing = md.get(n.name) ?? [];
        const hasOverload = existing.length > 0;
        const rustName = hasOverload
          ? rustIdent(n.name) + '_' + paramTypes.filter((t: string) => t !== '*').map((t: string) => t).join('_')
          : rustIdent(n.name);
        if (hasOverload && existing.length === 1 && existing[0].rustName === rustIdent(n.name)) {
          existing[0].rustName = rustIdent(n.name) + '_' + existing[0].params.filter((t: string) => t !== '*').join('_');
        }
        md.set(n.name, [...existing, { params: paramTypes, rustName, returnType: n.returnType ?? null }]);

        const firstTyped = typedParams[0] as any;
        if (!(ctx as any).__dispatchMap)
          (ctx as any).__dispatchMap = new Map<string, string[]>();
        const dm: Map<string, string[]> = (ctx as any).__dispatchMap;
        if (!dm.get(firstTyped.typeName)?.includes(n.name)) {
          dm.set(firstTyped.typeName, [...(dm.get(firstTyped.typeName) ?? []), n.name]);
        }
      }
    }
    if (n.type === 'EnumDef') ctx.enumNames.set(n.name, n.variants ?? []);
    if (n.type === 'StructDef') {
      ctx.userFns.add(n.name);
      ctx.vecFuncs.add(n.name);
      ctx.userFnParams.set(n.name, ((n.fields ?? n.body ?? []) as any[]).filter((f: any) => f.name).length);
      ctx.structNames.add(n.name);
    }
    if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') {
      if (isFullyTyped(n.params ?? [], n.returnType)) {
        ctx.typedFuncs.set(n.name, { params: n.params ?? [], ret: n.returnType });
      }
      // Si el body contiene rust{}, la función construye Any internamente
      const hasRustBody = (n.body ?? []).some((b: any) => b.type === 'RawRust' || (b.type === 'TargetBlock' && b.target === 'rust'));
      if (hasRustBody) ctx.sporkValueFns.add(n.name);
    }
    if (n.type === 'WasmBlock' || n.type === 'WasmcBlock') {
      const RUST_TO_SPORK: Record<string, string> = {
        'i8':'i8','i16':'i16','i32':'i32','i64':'i64','i128':'i128',
        'u8':'u8','u16':'u16','u32':'u32','u64':'u64','u128':'u128',
        'usize':'usize','isize':'isize','f32':'f32','f64':'f64',
        'bool':'bool','String':'str','&str':'str','()': 'void',
      };
      for (const wn of (n.body ?? []) as any[]) {
        if (wn.type === 'FunctionDef' || wn.type === 'AsyncFunctionDef') {
          ctx.userFns.add(wn.name);
          ctx.userFnParams.set(wn.name, (wn.params ?? []).filter((p: any) => !p.splat).length);
          if (isFullyTyped(wn.params ?? [], wn.returnType)) {
            ctx.typedFuncs.set(wn.name, { params: wn.params ?? [], ret: wn.returnType });
          }
          // Si el body contiene un bloque rust{}, la función ya construye Any
          // internamente — no aplicar nativeToSpork al llamarla
          const hasRustBody = (wn.body ?? []).some((b: any) => b.type === 'RawRust' || (b.type === 'TargetBlock' && b.target === 'rust'));
          if (hasRustBody) ctx.sporkValueFns.add(wn.name);
        } else if (wn.type === 'RawRust') {
          const raw: string = resolveRawCode(wn, cwd, ctx.warnings);
          const sigMatch = raw.match(/fn\s+(\w+)\s*\(([^)]*)\)\s*(?:->\s*([\w&]+))?/);
          if (sigMatch) {
            const fnName = sigMatch[1];
            const paramStr = sigMatch[2].trim();
            const retRust  = sigMatch[3]?.trim() ?? '()';
            const retSpork = RUST_TO_SPORK[retRust] ?? null;
            if (retSpork && retSpork !== 'void') {
              const params: ParamDef[] = paramStr
                ? paramStr.split(',').flatMap(p => {
                    const colonIdx = p.indexOf(':');
                    if (colonIdx < 0) return [];
                    const pname    = p.slice(0, colonIdx).trim().replace(/^_+/, '');
                    const rustT    = p.slice(colonIdx + 1).trim();
                    const sporkT   = RUST_TO_SPORK[rustT];
                    if (!pname || !sporkT) return [];  // tipo no mapeado → saltar
                    return [{ name: pname, typeName: sporkT } as ParamDef];
                  })
                : [];
              ctx.userFns.add(fnName);
              ctx.userFnParams.set(fnName, params.length);
              ctx.typedFuncs.set(fnName, { params, ret: retSpork });
            } else {
              const paramCount = paramStr ? paramStr.split(',').filter(Boolean).length : 0;
              ctx.userFns.add(fnName);
              ctx.userFnParams.set(fnName, paramCount);
            }
          }
        }
      }
    }
  }

  const imports:  string[] = [];
  const classes:  string[] = [];
  const funcs:    string[] = [];
  const stmts:    string[] = [];

  {
    (ctx as any).__hoistVars = collectHoistVars(body, ctx, RS_NATIVE_OPT ? topLevelInPlaceDecls(body) : undefined);
  }

  // ── spk.server — acumuladores para generar servidor tiny_http al final ──────
  let spkServerPort: string | null = null;
  let spkServerGlobalHandler: string | null = null;
  type SpkRsRoute = { method: string; path: string; hasParams: boolean; bodyLines: string[] };
  const spkRsRoutes: SpkRsRoute[] = [];

  /** Detecta si un nodo Call es spk.X(...) y devuelve X o null */
  function getSpkRsFn(n: any): string | null {
    if (n.type === 'Call' && n.isMethod) {
      const obj = n.object as any;
      if (obj?.name === 'spk' || obj === 'spk') return n.name;
    }
    if (n.type === 'Call' && typeof n.name === 'string' && n.name.startsWith('spk.'))
      return n.name.slice(4);
    return null;
  }

  /** Genera líneas Rust del body de un handler { req => ... } */
  function emitSpkRsHandlerBody(block: any, indent = '        '): string[] {
    const stmts: any[] = block?.body ?? [];
    const lines: string[] = [];

    // ── Ligar el objeto `req` (o el nombre que el usuario puso como parámetro)
    // al request real de tiny_http. Antes esto no existía: req.method/req.url/
    // req.text() compilaban a spork_prop(&req, ...) sobre una variable que
    // nunca se declaraba en ningún lado.
    const reqParam = block?.params?.[0] ?? 'req';
    lines.push(`${indent}let mut __req_body_s = String::new();`);
    lines.push(`${indent}let _ = __request.as_reader().read_to_string(&mut __req_body_s);`);
    lines.push(`${indent}let __req_url_s    = __request.url().to_string();`);
    lines.push(`${indent}let __req_method_s = __request.method().to_string().to_uppercase();`);
    lines.push(`${indent}let __req_path_s   = __req_url_s.split('?').next().unwrap_or("").to_string();`);
    lines.push(`${indent}let __req_body_c   = __req_body_s.clone();`);
    lines.push(`${indent}let ${reqParam} = Any::Hash(Rc::new(RefCell::new({`);
    lines.push(`${indent}    let mut __m = SporkHash::new();`);
    lines.push(`${indent}    __m.insert("method".to_string(),   Any::Str(__req_method_s.clone()));`);
    lines.push(`${indent}    __m.insert("url".to_string(),      Any::Str(__req_url_s.clone()));`);
    lines.push(`${indent}    __m.insert("pathname".to_string(), Any::Str(__req_path_s.clone()));`);
    lines.push(`${indent}    __m.insert("text".to_string(), Any::Func(Rc::new(RefCell::new(`);
    lines.push(`${indent}        move |_a: Vec<Any>| -> Any { Any::Str(__req_body_c.clone()) }`);
    lines.push(`${indent}    ))));`);
    lines.push(`${indent}    __m`);
    lines.push(`${indent}})));`);

    for (let i = 0; i < stmts.length; i++) {
      const s = stmts[i];
      const isLast = i === stmts.length - 1;

      // spk.respond(body, headers) → response con headers
      if (s.type === 'Call' && s.isMethod &&
          (s.object?.name === 'spk' || s.object === 'spk') && s.name === 'respond') {
        const sArgs = (s.args ?? []).filter((a: any) => a?.type !== 'Block');
        const bodyExpr = sArgs[0] ? emitExpr(sArgs[0], ctx, 0) : 'Any::Str(String::new())';
        const headersArg = sArgs[1];
        // Si el body viene de un fetch (spork_prop con "body"), usar bytes raw
        const __bodyRawMatch = /spork_prop\(&(\w+),\s*"body"\)/.exec(bodyExpr);
        const __bodyRawVar = __bodyRawMatch ? `${__bodyRawMatch[1]}__raw` : null;
        lines.push(__bodyRawVar
          ? `${indent}let __body_bytes = ${__bodyRawVar}.clone();`
          : `${indent}let __body_bytes = spork_to_str(&${bodyExpr}).into_bytes();`);
        lines.push(`${indent}let mut __resp = tiny_http::Response::from_data(__body_bytes);`);
        if (headersArg?.type === 'HashLiteral' && Array.isArray(headersArg.pairs)) {
          for (const [k, v] of headersArg.pairs) {
            const key = (k.type === 'Literal' ? String(k.value) : emitExpr(k, ctx, 0)).replace(/^['"]|['"]$/g, '');
            const val = (v.type === 'Literal' ? String(v.value) : emitExpr(v, ctx, 0)).replace(/^['"]|['"]$/g, '');
            lines.push(`${indent}__resp.add_header(tiny_http::Header::from_bytes("${key}", "${val}").unwrap());`);
          }
        }
        lines.push(`${indent}let _ = __request.respond(__resp);`);
        lines.push(`${indent}continue;`);
        return lines;
      }

      // let res = fetch(url) → descarga via ureq (sin ? — main() retorna ())
      if ((s.type === 'Assign' || s.type === 'TypedAssign' || s.type === 'LocalVar') &&
          s.value?.type === 'Call' && s.value?.name === 'fetch' && !s.value?.isMethod) {
        const urlArg = (s.value.args ?? [])[0];
        const urlCode = urlArg ? `spork_to_str(&${emitExpr(urlArg, ctx, 0)})` : 'String::new()';
        const varName = s.name ?? s.target ?? '__fetch_res';
        lines.push(`${indent}let mut ${varName}_body: Vec<u8> = Vec::new();`);
        lines.push(`${indent}match ureq::get(&${urlCode}).set("User-Agent", "Spork/1.0 (https://github.com/uno_u_dos)").call() {`);
        lines.push(`${indent}    Ok(__resp) => { __resp.into_reader().read_to_end(&mut ${varName}_body).ok(); }`);
        lines.push(`${indent}    Err(__e) => { eprintln!("fetch error: {}", __e); }`);
        lines.push(`${indent}}`);
        // Any::Str con el contenido — accesible como res.body vía spork_prop
        // bytes raw guardados para respuestas binarias
        lines.push(`${indent}let ${varName}__raw = ${varName}_body.clone();`);
        lines.push(`${indent}let ${varName} = Any::Hash(Rc::new(RefCell::new({`);
        lines.push(`${indent}    let mut __m = SporkHash::new();`);
        lines.push(`${indent}    __m.insert("body".to_string(), Any::Str(String::from_utf8_lossy(&${varName}_body).to_string()));`);
        lines.push(`${indent}    __m`);
        lines.push(`${indent}})));`);
        continue;
      }

      // fetch(url) bare en última posición → proxy transparente
      if (isLast && s.type === 'Call' && s.name === 'fetch' && !s.isMethod) {
        const urlArg = (s.args ?? [])[0];
        const urlCode = urlArg ? `spork_to_str(&${emitExpr(urlArg, ctx, 0)})` : 'String::new()';
        lines.push(`${indent}let mut __fetch_body: Vec<u8> = Vec::new();`);
        lines.push(`${indent}match ureq::get(&${urlCode}).set("User-Agent", "Spork/1.0 (https://github.com/uno_u_dos)").call() {`);
        lines.push(`${indent}    Ok(__resp) => { __resp.into_reader().read_to_end(&mut __fetch_body).ok(); }`);
        lines.push(`${indent}    Err(__e) => { eprintln!("fetch error: {}", __e); }`);
        lines.push(`${indent}}`);
        lines.push(`${indent}let _ = __request.respond(tiny_http::Response::from_data(__fetch_body));`);
        lines.push(`${indent}continue;`);
        return lines;
      }

      const emitted = emitStmt(s, ctx, 2);
      if (emitted.trim()) lines.push(indent + emitted.trim());
    }
    return lines;
  }
  // ────────────────────────────────────────────────────────────────────────────

    for (const node of body) {
    const n = node as any;
    if (n.type === 'Import') {
      const w = ctx.mapImport(n.path);
      if (w) imports.push(w);
      continue;
    }
    if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') {
      funcs.push(emitFunctionDef(n, ctx));
      continue;
    }
    if (n.type === 'EnumDef') continue;   // sin declaración: las variantes son valores Any::Str("Color.Rojo")
    if (n.type === 'StructDef') {
      classes.push(emitStructDef(n, ctx));
      continue;
    }
    if (n.type === 'MethodDef') {
      // def Struct.metodo(self) → acumular para emitir como impl Struct { fn metodo(&self) }
      if (!ctx.implBlocks) ctx.implBlocks = new Map<string, any[]>();
      const existing = ctx.implBlocks.get(n.structName) ?? [];
      ctx.implBlocks.set(n.structName, [...existing, n]);
      continue;
    }
    if (n.type === 'WasmBlock' || n.type === 'WasmcBlock') {
      for (const wn of (n.body ?? []) as any[]) {
        if (wn.type === 'RawRust') {
          const raw = resolveRawCode(wn, cwd, ctx.warnings)
            .replace(/#\[wasm_bindgen[^\]]*\]\s*/g, '')
            .trim();
          funcs.push(raw);
        } else if (wn.type === 'FunctionDef' || wn.type === 'AsyncFunctionDef') {
          if (isFullyTyped(wn.params ?? [], wn.returnType)) {
            funcs.push(emitFunctionDef(wn, ctx));
          } else {
            ctx.warnings.push(`wasm{}: función '${wn.name}' ignorada en target Rust nativo — añade tipos a los parámetros y retorno, o usa un bloque rust{} crudo.`);
          }
        }
      }
      continue;
    }

    if (['RawBun','RawRust','RawHtml','RawPython','TargetBlock','RawJs','RawTs'].includes(n.type)) {
      if (n.type === 'TargetBlock' && n.target === 'rust') {
        for (const s of n.body ?? []) stmts.push(emitStmt(s, ctx, 1));
      } else if (n.type === 'RawBun') {
        stmts.push(emitForeignBlock('bun', resolveRawCode(n, cwd, ctx.warnings), ctx.globalVars, ctx, 1, n.useFile ? extname(n.useFile).slice(1) : undefined));
      } else if (n.type === 'RawRust') {
        const rawRustCode = resolveRawCode(n, cwd, ctx.warnings);
        const bridgeExports = [...rawRustCode.matchAll(/spk_out\.set_\w+\s*\(\s*"([^"]+)"/g)]
          .map(m => m[1])
          .filter(v => !ctx.isDeclared(v));
        for (const v of bridgeExports) {
          ctx.declare(v);
          stmts.push(hoistDeclLine(v, ctx, "    "));
        }
        stmts.push(emitRawRustBlock(rawRustCode, 1));
      } else if (n.type === 'RawPython') {
        stmts.push(emitForeignBlock('python',  resolveRawCode(n, cwd, ctx.warnings), ctx.globalVars, ctx, 1));
      } else if (n.type === 'RawPS' || n.type === 'RawHtml') {
        ctx.warnings.push(`${n.type} — bloque ignorado en el target Rust (no hay forma de ejecutar PowerShell/HTML ahí). Si esta lógica hace falta también en Rust, añade un bloque rust{} equivalente.`);
      }
      continue;
    }
    // ── spk.server / spk.get / spk.post / spk.read / spk.write etc. ──────────
    {
      const spkFn = getSpkRsFn(n);
      if (spkFn !== null) {
        const args = (n.args ?? []).filter((a: any) => a?.type !== 'Block');
        if (spkFn === 'server') {
          spkServerPort = args[0] != null ? emitExpr(args[0], ctx, 0) : 'Any::Num(3000.0)';
          // Handler global: spk.server(3000) { req => ... }
          const block = (n.args ?? []).find((a: any) => a?.type === 'Block');
          if (block) {
            const param = block.params?.[0] ?? 'req';
            const bodyLines = emitSpkRsHandlerBody(block);
            spkServerGlobalHandler = bodyLines.join('\n');
          }
          (ctx as any).__needsSpkServer = true;
          continue;
        }
        const HTTP_METHODS = ['get', 'post', 'put', 'delete', 'patch'];
        if (HTTP_METHODS.includes(spkFn)) {
          const pathArg = args[0];
          const pathStr = pathArg?.type === 'Literal'
            ? String(pathArg.value).replace(/^['"]|['"]$/g, '')
            : '/';
          const hasParams = pathStr.includes(':');
          const block = (n.args ?? []).find((a: any) => a?.type === 'Block');
          const bodyLines = block ? emitSpkRsHandlerBody(block) : [
            '        let _ = __request.respond(tiny_http::Response::from_string(""));',
            '        continue;',
          ];
          spkRsRoutes.push({ method: spkFn.toUpperCase(), path: pathStr, hasParams, bodyLines });
          (ctx as any).__needsSpkServer = true;
          continue;
        }
        // spk.read(path) → std::fs::read_to_string
        if (spkFn === 'read') {
          const a = args[0] ? emitExpr(args[0], ctx, 0) : 'Any::Str(String::new())';
          stmts.push(`    spork_f_read(&${a})`);
          continue;
        }
        // spk.write(path, content)
        if (spkFn === 'write') {
          const a = args[0] ? emitExpr(args[0], ctx, 0) : 'Any::Str(String::new())';
          const b = args[1] ? emitExpr(args[1], ctx, 0) : 'Any::Str(String::new())';
          stmts.push(`    spork_f_write(&${a}, &${b});`);
          continue;
        }
        // spk.spawn([cmd, ...args]) → devuelve {wait()} para esperar a que termine
        // (antes solo tomaba un string suelto y hacía .status() sin devolver nada —
        // no servía para bun.spawn([exe, arg]).exited, que sí necesita esperar).
        if (spkFn === 'spawn') {
          // Acepta spk.spawn([cmd, ...args]) y spk.spawn(cmd, [args]) / spk.spawn(cmd, a, b…)
          const partCodes = args.map((a: any) => emitExpr(a, ctx, 0));
          stmts.push(`    let mut __spawn_argv: Vec<String> = Vec::new();`);
          for (const pc of partCodes) {
            stmts.push(`    { let __p = ${pc}; if let Any::Array(_) = &__p { __spawn_argv.extend(spork_to_vec(&__p).iter().map(spork_to_str)); } else { __spawn_argv.push(spork_to_str(&__p)); } }`);
          }
          stmts.push(`    let mut __spawn_cmd = std::process::Command::new(__spawn_argv.get(0).cloned().unwrap_or_default());`);
          stmts.push(`    if __spawn_argv.len() > 1 { __spawn_cmd.args(&__spawn_argv[1..]); }`);
          stmts.push(`    let __dll_done = spork_spkui_dll_spawn(&__spawn_argv); let __dll_b = __dll_done.clone(); let __dll_w = __dll_done.clone();`);
          stmts.push(`    let __spawn_child  = std::rc::Rc::new(std::cell::RefCell::new(if __dll_done.is_some() { None } else { __spawn_cmd.spawn().ok() }));`);
          stmts.push(`    let __spawn_child2 = __spawn_child.clone();`);
          stmts.push(`    let __spawn_child3 = __spawn_child.clone();`);
          stmts.push(`    let __spawn_done   = std::rc::Rc::new(std::cell::RefCell::new(false));`);
          stmts.push(`    let __spawn_done2  = __spawn_done.clone();`);
          stmts.push(`    Any::Hash(Rc::new(RefCell::new({`);
          stmts.push(`        let mut __m = SporkHash::new();`);
          stmts.push(`        __m.insert("wait".to_string(), Any::Func(Rc::new(RefCell::new(`);
          stmts.push(`            move |_a: Vec<Any>| -> Any {`);
          stmts.push(`                if let Some(d) = &__dll_w { while !d.load(std::sync::atomic::Ordering::SeqCst) { std::thread::sleep(std::time::Duration::from_millis(20)); } }`);
          stmts.push(`                if let Some(mut __c) = __spawn_child2.borrow_mut().take() { let _ = __c.wait(); }`);
          stmts.push(`                *__spawn_done.borrow_mut() = true;`);
          stmts.push(`                Any::Nil`);
          stmts.push(`            }`);
          stmts.push(`        ))));`);
          stmts.push(`        __m.insert("exited".to_string(), Any::Func(Rc::new(RefCell::new(`);
          stmts.push(`            move |_a: Vec<Any>| -> Any {`);
          stmts.push(`                if let Some(d) = &__dll_b { return Any::Bool(d.load(std::sync::atomic::Ordering::SeqCst)); }`);
          stmts.push(`                if *__spawn_done2.borrow() { return Any::Bool(true); }`);
          stmts.push(`                let mut __b = __spawn_child3.borrow_mut();`);
          stmts.push(`                let __r = match __b.as_mut() {`);
          stmts.push(`                    Some(__c) => match __c.try_wait() {`);
          stmts.push(`                        Ok(Some(_)) => true,`);
          stmts.push(`                        Ok(None) => false,`);
          stmts.push(`                        Err(_) => true,`);
          stmts.push(`                    },`);
          stmts.push(`                    None => true,`);
          stmts.push(`                };`);
          stmts.push(`                if __r { *__spawn_done2.borrow_mut() = true; }`);
          stmts.push(`                Any::Bool(__r)`);
          stmts.push(`            }`);
          stmts.push(`        ))));`);
          stmts.push(`        __m`);
          stmts.push(`    })))`);
          continue;
        }
        // spk.sse(path) { ctrl => ... } — conexión SSE de larga duración.
        // El bloque es el equivalente al `start(ctrl)` de ReadableStream;
        // ctrl.enqueue(texto) empuja un mensaje crudo al cliente, y panickea
        // si el cliente ya se desconectó (el try/catch de Spork lo atrapa,
        // así _push_sse() en spkui.spk puede seguir descartando clientes
        // muertos sin cambios en su lógica).
        if (spkFn === 'sse') {
          const pathArg  = args[0];
          const pathStr  = pathArg?.type === 'Literal'
            ? String(pathArg.value).replace(/^['"]|['"]$/g, '')
            : '/';
          const block     = (n.args ?? []).find((a: any) => a?.type === 'Block');
          const ctrlParam = block?.params?.[0] ?? 'ctrl';
          const userBody  = (block?.body ?? []).map((s: any) => emitStmt(s, ctx, 2)).join('\n');

          const bodyLines = [
            `        let (__sse_tx, __sse_rx) = std::sync::mpsc::channel::<Vec<u8>>();`,
            `        let __sse_tx_for_ctrl = __sse_tx.clone();`,
            `        let ${ctrlParam} = Any::Hash(Rc::new(RefCell::new({`,
            `            let mut __m = SporkHash::new();`,
            `            __m.insert("enqueue".to_string(), Any::Func(Rc::new(RefCell::new(`,
            `                move |__a: Vec<Any>| -> Any {`,
            `                    let __s = spork_to_str(__a.get(0).unwrap_or(&Any::Nil));`,
            `                    if __sse_tx_for_ctrl.send(__s.into_bytes()).is_err() { panic!("sse client gone"); }`,
            `                    Any::Nil`,
            `                }`,
            `            ))));`,
            `            __m`,
            `        })));`,
            userBody,
            `        let __sse_headers = vec![`,
            `            tiny_http::Header::from_bytes("Content-Type", "text/event-stream").unwrap(),`,
            `            tiny_http::Header::from_bytes("Cache-Control", "no-cache").unwrap(),`,
            `            tiny_http::Header::from_bytes("Connection", "keep-alive").unwrap(),`,
            `            tiny_http::Header::from_bytes("Access-Control-Allow-Origin", "*").unwrap(),`,
            `        ];`,
            `        let __sse_response = tiny_http::Response::new(`,
            `            tiny_http::StatusCode(200), __sse_headers,`,
            `            __SseReader { rx: __sse_rx, buf: Vec::new(), pos: 0 },`,
            `            None, None,`,
            `        );`,
            `        std::thread::spawn(move || { let _ = __request.respond(__sse_response); });`,
            `        continue;`,
          ];
          spkRsRoutes.push({ method: 'GET', path: pathStr, hasParams: false, bodyLines });
          (ctx as any).__needsSpkServer  = true;
          (ctx as any).__needsSseReader = true;
          continue;
        }
        // spk.env(key)
        if (spkFn === 'env') {
          const key = args[0] ? `spork_to_str(&${emitExpr(args[0], ctx, 0)})` : 'String::new()';
          stmts.push(`    Any::Str(std::env::var(${key}).unwrap_or_default())`);
          continue;
        }
        // spk.exit(code)
        if (spkFn === 'exit') {
          const code = args[0] ? `spork_to_num(&${emitExpr(args[0], ctx, 0)}) as i32` : '0';
          stmts.push(`    std::process::exit(${code});`);
          continue;
        }
        // spk.sleep(ms)
        if (spkFn === 'sleep') {
          const ms = args[0] ? `spork_to_num(&${emitExpr(args[0], ctx, 0)}) as u64` : '0';
          stmts.push(`    std::thread::sleep(std::time::Duration::from_millis(${ms}));`);
          continue;
        }
        // spk.args → std::env::args
        if (spkFn === 'args') {
          stmts.push(`    Any::Array(std::rc::Rc::new(std::cell::RefCell::new(std::env::args().skip(1).map(Any::Str).collect())))`);
          continue;
        }
      }
    }
    // ────────────────────────────────────────────────────────────────────────

    const s = emitStmt(node, ctx, 1);
    if (s.trim()) stmts.push(s);
  }

  const hoistVars = (ctx as any).__hoistVars as string[] | undefined;
  if (hoistVars?.length) {
    const preLines = [...new Set(hoistVars)].map(v => hoistDeclLine(v, ctx, "    "));
    stmts.unshift(...preLines);
  }

  // ── Generar servidor tiny_http si se usó spk.server ─────────────────────────
  if (spkServerPort !== null) {
    const portStr = spkServerPort.includes('Any')
      ? `spork_to_num(&${spkServerPort}) as u16`
      : spkServerPort;

    const routeBody: string[] = [];

    if (spkServerGlobalHandler) {
      // Handler global — responde a cualquier request
      routeBody.push(spkServerGlobalHandler);
    } else if (spkRsRoutes.length > 0) {
      routeBody.push('        let __url = __request.url().to_string();');
      routeBody.push('        let __method = __request.method().to_string().to_uppercase();');
      for (const route of spkRsRoutes) {
        if (route.hasParams) {
          // Ruta con :param — generar match manual
          const parts = route.path.split('/').filter(Boolean);
          const pattern = parts.map((p, i) =>
            p.startsWith(':') ? `__seg_${i}` : `"${p}"`
          ).join(', ');
          const paramNames = parts.filter(p => p.startsWith(':')).map(p => p.slice(1));
          routeBody.push(`        if __method == "${route.method}" {`);
          routeBody.push(`            let __segs: Vec<&str> = __url.trim_start_matches('/').split('/').collect();`);
          routeBody.push(`            if __segs.len() == ${parts.length} {`);
          for (let i = 0; i < parts.length; i++) {
            if (!parts[i].startsWith(':')) {
              routeBody.push(`                if __segs[${i}] != "${parts[i]}" { let _ = __request.respond(tiny_http::Response::from_string("Not found").with_status_code(404)); continue; }`);
            }
          }
          for (const [i, name] of paramNames.entries()) {
            routeBody.push(`                let ${name} = Any::Str(__segs[${parts.findIndex(p => p === ':' + name)}].to_string());`);
          }
          routeBody.push(...route.bodyLines);
          routeBody.push('            }');
          routeBody.push('        }');
        } else {
          routeBody.push(`        if __method == "${route.method}" && __url == "${route.path}" {`);
          routeBody.push(...route.bodyLines);
          routeBody.push('        }');
        }
      }
      routeBody.push('        let _ = __request.respond(tiny_http::Response::from_string("Not found").with_status_code(404));');
    } else {
      routeBody.push('        let _ = __request.respond(tiny_http::Response::from_string("Not found").with_status_code(404));');
    }

    const serverCode = [
      `    let __spk_server = tiny_http::Server::http(format!("0.0.0.0:{}", ${portStr})).expect("spk.server: no se pudo iniciar");`,
      `    println!("spk.server corriendo en http://localhost:{}/", ${portStr});`,
      `    for mut __request in __spk_server.incoming_requests() {`,
      `        let mut __response = tiny_http::Response::from_string("").with_status_code(200);`,
      ...routeBody,
      `    }`,
    ].join('\n');

    stmts.push(serverCode);

    // Añadir use std::io::Read para into_reader().read_to_end()
    imports.push('use std::io::Read;');

    // struct de soporte para spk.sse — convierte el Receiver del canal en un
    // Read bloqueante que tiny_http puede usar como cuerpo de respuesta
    // streaming (cada conexión SSE vive en su propio thread, así que esto
    // nunca se mueve entre threads más que como Vec<u8> ya serializado).
    if ((ctx as any).__needsSseReader) {
      imports.push([
        'struct __SseReader { rx: std::sync::mpsc::Receiver<Vec<u8>>, buf: Vec<u8>, pos: usize }',
        'impl std::io::Read for __SseReader {',
        '    fn read(&mut self, out: &mut [u8]) -> std::io::Result<usize> {',
        '        loop {',
        '            if self.pos < self.buf.len() {',
        '                let n = std::cmp::min(out.len(), self.buf.len() - self.pos);',
        '                out[..n].copy_from_slice(&self.buf[self.pos..self.pos + n]);',
        '                self.pos += n;',
        '                return Ok(n);',
        '            }',
        '            match self.rx.recv() {',
        '                Ok(chunk) => { self.buf = chunk; self.pos = 0; }',
        '                Err(_) => return Ok(0),',
        '            }',
        '        }',
        '    }',
        '}',
      ].join('\n'));
    }
  }
  // ────────────────────────────────────────────────────────────────────────────

  const needsAsync = ctx.usesAsync;
  const mainBody   = stmts.join('\n');

  // ── Favicon embebido para spkui_bridge ────────────────────────────────────
  // Si el .spk usa spkui.bridge_start y el caller pasa faviconSrcRelPath,
  // inyectamos include_bytes! + set_favicon igual que emitter_gui_rs.ts
  // hace con ICON_BYTES. El caller copia favicon.ico a src/ y pasa la ruta
  // relativa a src/ (normalmente "favicon.ico").
  const usesBridge   = mainBody.includes('spork_spkui_bridge_start');
  const faviconPath  = opts?.faviconSrcRelPath;
  const faviconStatic = (usesBridge && faviconPath)
    ? `const FAVICON_BYTES: &[u8] = include_bytes!(${JSON.stringify(faviconPath)});`
    : '';
  const patchedMainBody = (usesBridge && faviconPath)
    ? mainBody.replace(
        'spork_spkui_bridge_start(',
        'spork_spkui_bridge_set_favicon(FAVICON_BYTES);\n    spork_spkui_bridge_start('
      )
    : mainBody;
  // ─────────────────────────────────────────────────────────────────────────

  const globalStatics: string[] = [];
  let anyTyped = false;
  for (const gv of ctx.globalVars) {
    const tname = `__G_${rustIdent(gv).toUpperCase()}`;
    if (ctx.vecGlobals.has(gv)) {
      anyTyped = true;
      globalStatics.push(`thread_local! { static ${tname}: std::cell::RefCell<${ctx.vecGlobals.get(gv)}> = const { std::cell::RefCell::new(Vec::new()) }; }`);
      continue;
    }
    if (ctx.typedGlobals.has(gv)) {
      anyTyped = true;
      globalStatics.push(`thread_local! { static ${tname}: G64 = const { G64::new(0.0) }; }`);
      continue;
    }
    globalStatics.push(
      `thread_local! { static ${tname}: std::cell::RefCell<Any> = std::cell::RefCell::new(Any::Nil); }`
    );
  }
  if (anyTyped || ctx.numCode.size) globalStatics.unshift(G64_DEF + (ctx.numCode.size ? NUM_HELPERS : ''));

  const usesSporkValue = [mainBody, ...funcs, ...classes].some(s =>
    s.includes('Any') || s.includes('spork_') || s.includes('Rc::new')
  );

  const runtimeImports = usesSporkValue ? [
    'mod runtime;',
    'mod prelude;',
    '',
    'use runtime::*;',
    'use prelude::*;',
    'use std::rc::Rc;',
    'use std::cell::{Cell, RefCell};',
  ] : [
    'use std::collections::HashMap;',
  ];

  const code = [
    '// Generado por emitter_rs.ts — Spork → Rust',
    '// No editar manualmente.',
    '#![allow(unused_variables, unused_mut, dead_code, unused_imports, unreachable_code, unused_assignments, non_snake_case, static_mut_refs, unused_parens, non_camel_case_types)]',
    '',
    ...runtimeImports,
    '',
    ...globalStatics,
    ...ctx.constLines,
    '',
    ...imports,
    '',
    ...classes,
    // impl blocks para MethodDef (def Struct.metodo)
    ...(ctx.implBlocks ? [...ctx.implBlocks.entries()].map(([structName, methods]) => {
      const methodLines = methods.map((m: any) => emitMethodDefRust(m, ctx)).join('\n\n');
      return `impl ${rustTypeName(structName)} {\n${methodLines}\n}`;
    }) : []),
    '',
    ...funcs,
    '',
    ...(faviconStatic ? [faviconStatic, ''] : []),
    needsAsync
      ? [
          'fn main() {',
          '    // Runtime async de un solo hilo (current-thread) + LocalSet.',
          '    // Clave: Any usa Rc<RefCell>, que NO es Send. Un runtime',
          '    // multi-thread exigiría Send en todo lo que cruza un .await y',
          '    // rechazaría el modelo. current_thread + spawn_local permite',
          '    // await real y concurrencia cooperativa sin tocar runtime.rs.',
          '    let __rt = tokio::runtime::Builder::new_current_thread()',
          '        .enable_all()',
          '        .build()',
          '        .expect("spork: no se pudo inicializar el runtime async (tokio)");',
          '    let __local = tokio::task::LocalSet::new();',
          '    __local.block_on(&__rt, async {',
          patchedMainBody,
          '    });',
          '}',
        ].join('\n')
      : `fn main() {\n${patchedMainBody}\n}`,
  ].filter((l, i, a) => !(l === '' && a[i-1] === '')).join('\n');

  // prelude.rs siempre referencia tiny_http incondicionalmente → debe estar
  // siempre en Cargo.toml aunque el .spk no use spk.server.
  ctx.requiredCrates.add('tiny_http');

  return {
    code,
    errors:   ctx.errors,
    warnings: ctx.warnings,
    requiredCrates: [...ctx.requiredCrates],
  };
}

export interface RustWasmEmitResult {
  code:        string;
  cargoToml:   string;
  exportedFns: string[];
  errors:      string[];
  warnings:    string[];
}

function wasmBoundaryType(sporkType: string | undefined): string {
  switch (sporkType) {
    case 'int':
    case 'i32': case 'int32':
    case 'i8':  case 'int8':
    case 'i16': case 'int16':
    case 'u8':  case 'uint8':
    case 'u16': case 'uint16':
    case 'u32': case 'uint32':
                             return 'i32';
    case 'i64': case 'int64':
    case 'u64': case 'uint64':
                             return 'i64';
    case 'i128': case 'int128':
    case 'u128': case 'uint128':
                             return 'String';
    case 'float':
    case 'f64': case 'float64':
                             return 'f64';
    case 'f32': case 'float32':
                             return 'f32';
    case 'bool':             return 'bool';
    case 'str': case 'string': return 'String';
    case 'float_array':      return 'float_array';
    default:                 return 'JsValue';
  }
}

/** True si el tipo Spork se serializa como String decimal en la boundary (i128/u128) */
function wasmIsI128Bridge(sporkType: string | undefined): boolean {
  return sporkType === 'i128' || sporkType === 'int128' ||
         sporkType === 'u128' || sporkType === 'uint128';
}

function emitWasmFnSignature(n: any): { sig: string; native: boolean } {
  const params: string[] = [];
  let allPrimitive = true;

  for (const p of (n.params ?? []) as any[]) {
    const wt = wasmBoundaryType(p.typeName);
    if (wt === 'JsValue') allPrimitive = false;
    params.push(`${rustIdent(p.name)}: ${wt}`);
  }

  const retWasm = wasmBoundaryType(n.returnType ?? undefined);
  if (retWasm === 'JsValue') allPrimitive = false;

  const paramStr = params.join(', ');
  const sig = `${rustIdent(n.name)}(${paramStr}) -> ${retWasm}`;
  return { sig, native: allPrimitive };
}

export function emitRustWasm(
  wasmBody: any[],
  moduleName: string,
  opts?: { cwd?: string; crates?: Array<{name:string,version:string}> }
): RustWasmEmitResult {
  RS_NATIVE_OPT = false;
  const ctx = new RustCtx();
  ctx.wasmMode = true;
  ctx.cwd = opts?.cwd;

  const exportedFns: string[] = [];
  const libParts: string[] = [];

  const wasmInternalFns = new Set<string>();
  for (const node of wasmBody) {
    const n = node as any;
    if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') {
      ctx.userFns.add(n.name);
      ctx.userFnParams.set(n.name, (n.params ?? []).filter((p: any) => !p.splat).length);
      if (isFullyTyped(n.params ?? [], n.returnType)) {
        ctx.typedFuncs.set(n.name, { params: n.params ?? [], ret: n.returnType });
        const hasMemoI128 = (n.decorators ?? []).includes('@memo') &&
          (wasmIsI128Bridge(n.returnType) || (n.params ?? []).some((p: any) => wasmIsI128Bridge(p.typeName)));
        if (hasMemoI128) {
          const innerName = `__${rustIdent(n.name)}_inner`;
          const innerParams = (n.params ?? []).map((p: any) => ({
            ...p, typeName: wasmIsI128Bridge(p.typeName) ? 'i128' : p.typeName,
          }));
          const innerRet = wasmIsI128Bridge(n.returnType) ? 'i128' : n.returnType;
          ctx.userFns.add(innerName);
          ctx.userFnParams.set(innerName, innerParams.filter((p: any) => !p.splat).length);
          ctx.typedFuncs.set(innerName, { params: innerParams, ret: innerRet });
        }
      } else {
        wasmInternalFns.add(n.name);
      }
    }
  }

  for (const node of wasmBody) {
    const n = node as any;

    if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') {

      if (isFullyTyped(n.params ?? [], n.returnType)) {

          if (n.returnType === 'float_array') {
          const safeName = rustIdent(n.name);
          const bufStatic = `__BUF_${safeName.toUpperCase()}`;
          const paramSig = (n.params ?? []).map((p: any) =>
            `${rustIdent(p.name)}: ${wasmBoundaryType(p.typeName)}`
          ).join(', ');

          ctx.pushScope();
          for (const p of (n.params ?? []) as any[]) ctx.declare(p.name);
          const body = emitBodyWithImplicitReturn(n.body ?? [], ctx, 1);
          ctx.popScope();

          const paramConvIn = (n.params ?? []).map((p: any) => {
            const wt = wasmBoundaryType(p.typeName);
            const conv = wt === 'i32' ? `Any::Num(${rustIdent(p.name)} as f64)`
                       : wt === 'f64' ? `Any::Num(${rustIdent(p.name)})`
                       : wt === 'bool' ? `Any::Bool(${rustIdent(p.name)})`
                       : wt === 'String' ? `Any::Str(${rustIdent(p.name)}.clone())`
                       : `Any::Nil`;
            return `    let mut ${rustIdent(p.name)}: Any = ${conv};`;
          }).join('\n');

          const bodyWithClone = body.replace(
            /spork_push\((&\w+),\s*(\w+)\)/g,
            'spork_push($1, $2.clone())'
          );

          libParts.push([
            `static mut ${bufStatic}: Vec<f64> = Vec::new();`,
            ``,
            `#[wasm_bindgen]`,
            `pub fn ${safeName}(${paramSig}) -> bool {`,
            paramConvIn,
            `    let __wasm_ret: Any = (|| -> Any {`,
            bodyWithClone.split('\n').map(l => '    ' + l).join('\n'),
            `    })();`,
            `    // Extraer Vec<f64> del resultado Spork (array de números)`,
            `    let vec: Vec<f64> = match &__wasm_ret {`,
            `        Any::Array(rc) => rc.borrow().iter().map(|v| spork_to_num(v)).collect(),`,
            `        Any::Num(n) => vec![*n],`,
            `        _ => vec![],`,
            `    };`,
            `    unsafe { ${bufStatic} = vec; }`,
            `    true`,
            `}`,
            ``,
            `#[wasm_bindgen]`,
            `pub fn __${safeName}_ptr() -> i32 { unsafe { ${bufStatic}.as_ptr() as i32 } }`,
            ``,
            `#[wasm_bindgen]`,
            `pub fn __${safeName}_len() -> i32 { unsafe { ${bufStatic}.len() as i32 } }`,
          ].join('\n'));

          exportedFns.push(n.name, `__${n.name}_ptr`, `__${n.name}_len`);
          continue;
        }

        exportedFns.push(n.name);
        const { sig } = emitWasmFnSignature(n);
        const rustRet = wasmBoundaryType(n.returnType ?? undefined);
        const hasMemoWasm = (n.decorators ?? []).includes('@memo');

        if (hasMemoWasm) {
          const safeName  = rustIdent(n.name);
          const innerName = `__${safeName}_inner`;
          const memoHasI128Ret = wasmIsI128Bridge(n.returnType ?? undefined);
          const memoHasI128    = memoHasI128Ret ||
            (n.params ?? []).some((p: any) => wasmIsI128Bridge(p.typeName));

          const innerParamTypes = (n.params ?? []).map((p: any) =>
            wasmIsI128Bridge(p.typeName) ? 'i128' : wasmBoundaryType(p.typeName)
          );
          const innerRetType = memoHasI128Ret ? 'i128' : rustRet;
          const paramNames   = (n.params ?? []).map((p: any) => rustIdent(p.name));
          const innerParamSig = (n.params ?? []).map((p: any, i: number) =>
            `${rustIdent(p.name)}: ${innerParamTypes[i]}`
          ).join(', ');
          const pubParamSig = (n.params ?? []).map((p: any) =>
            `${rustIdent(p.name)}: ${wasmBoundaryType(p.typeName)}`
          ).join(', ');
          const isCopy  = innerParamTypes.every((t: string) => t !== 'String');
          const keyType = innerParamTypes.length === 1 ? innerParamTypes[0] : `(${innerParamTypes.join(', ')})`;
          const keyExpr = paramNames.length === 1 ? paramNames[0] : `(${paramNames.join(', ')})`;
          const keyInsert = isCopy ? keyExpr : `${keyExpr}.clone()`;

          // Si el body llama a funciones internas (sin tipos wasm completos), no podemos
          // emitir en modo nativo — los args saldrían como i64/f64 pero la fn interna
          // espera Any. Usamos el bridge Any igual que callsInternal.
          const memoCallsInternal = wasmInternalFns.size > 0 && ((): boolean => {
            const bodyStr = JSON.stringify(n.body ?? []);
            for (const fname of wasmInternalFns) {
              if (bodyStr.includes(`"name":"${fname}"`)) return true;
            }
            return false;
          })();

          ctx.pushScope();
          const savedEnv    = ctx.pushTypeEnv();
          const savedNative = ctx.inNativeCtx;
          for (const p of (n.params ?? []) as any[]) {
            ctx.declare(p.name);
            if (!memoCallsInternal) {
              ctx.setNativeType(p.name, wasmIsI128Bridge(p.typeName) ? 'i128' : wasmBoundaryType(p.typeName));
            }
          }
          ctx.inNativeCtx = !memoCallsInternal;
          let innerBody = memoCallsInternal
            ? emitBodyWithImplicitReturn(n.body ?? [], ctx, 1)
            : emitBodyNativeReturn(n.body ?? [], ctx, innerRetType, 1);
          ctx.inNativeCtx = savedNative;
          ctx.restoreTypeEnv(savedEnv);
          ctx.popScope();

          if (memoCallsInternal) {
            const paramConvIn = (n.params ?? []).map((p: any) => {
              const wt = wasmBoundaryType(p.typeName);
              const conv = wt === 'i32' || wt === 'i64' ? `Any::Num(${rustIdent(p.name)} as f64)`
                         : wt === 'f64' || wt === 'f32' ? `Any::Num(${rustIdent(p.name)} as f64)`
                         : wt === 'bool'   ? `Any::Bool(${rustIdent(p.name)})`
                         : wt === 'String' ? `Any::Str(${rustIdent(p.name)}.clone())`
                         : `Any::Nil`;
              return `    let mut ${rustIdent(p.name)}: Any = ${conv};`;
            }).join('\n');
            const retConv = rustRet === 'i32'  ? `spork_to_num(&__wasm_ret) as i32`
                          : rustRet === 'i64'  ? `spork_to_num(&__wasm_ret) as i64`
                          : rustRet === 'f64'  ? `spork_to_num(&__wasm_ret)`
                          : rustRet === 'f32'  ? `spork_to_num(&__wasm_ret) as f32`
                          : rustRet === 'bool' ? `spork_truthy(&__wasm_ret)`
                          : rustRet === 'String' ? `spork_to_str(&__wasm_ret)`
                          : `spork_to_num(&__wasm_ret) as i32`;
            const keyType2 = innerParamTypes.length === 1 ? innerParamTypes[0] : `(${innerParamTypes.join(', ')})`;
            const keyExpr2 = paramNames.length === 1 ? paramNames[0] : `(${paramNames.join(', ')})`;
            const keySave = `    let __memo_key = ${keyExpr2};`;
            libParts.push([
              `fn ${innerName}(${innerParamSig}) -> ${innerRetType} {`,
              `    thread_local! {`,
              `        static CACHE: std::cell::RefCell<std::collections::HashMap<${keyType2}, ${innerRetType}>>`,
              `            = std::cell::RefCell::new(std::collections::HashMap::new());`,
              `    }`,
              `    if let Some(__hit) = CACHE.with(|c| c.borrow().get(&${keyExpr2}).copied()) { return __hit; }`,
              keySave,
              paramConvIn,
              `    let __wasm_ret: Any = (|| -> Any {`,
              innerBody.split('\n').map((l: string) => '    ' + l).join('\n'),
              `    })();`,
              `    let __result = ${retConv};`,
              `    CACHE.with(|c| c.borrow_mut().insert(__memo_key, __result));`,
              `    __result`,
              `}`,
              ``,
              `#[wasm_bindgen]`,
              `pub fn ${rustIdent(n.name)}(${pubParamSig}) -> ${rustRet} {`,
              `    ${innerName}(${paramNames.join(', ')})`,
              `}`,
            ].join('\n'));
            continue;
          }

          if (memoHasI128) {
            const recursiveRe = new RegExp(`\\b${safeName}\\(`, 'g');
            innerBody = innerBody.replace(recursiveRe, `${innerName}(`);
            const innerBodyCached = innerBody.replace(
              /return ([^;]+);/g,
              `let __memo_r = $1;\n    CACHE.with(|c| c.borrow_mut().insert(${keyInsert}, __memo_r));\n    return __memo_r;`
            );
            const pubToInnerConv = (n.params ?? [])
              .filter((p: any) => wasmIsI128Bridge(p.typeName))
              .map((p: any) => `    let ${rustIdent(p.name)}: i128 = ${rustIdent(p.name)}.parse::<i128>().unwrap_or(0);`)
              .join('\n');
            const innerCall = `${innerName}(${paramNames.join(', ')})`;
            const pubRet = memoHasI128Ret ? `${innerCall}.to_string()` : innerCall;

            libParts.push([
              `fn ${innerName}(${innerParamSig}) -> ${innerRetType} {`,
              `    thread_local! {`,
              `        static CACHE: std::cell::RefCell<std::collections::HashMap<${keyType}, ${innerRetType}>>`,
              `            = std::cell::RefCell::new(std::collections::HashMap::new());`,
              `    }`,
              `    if let Some(__hit) = CACHE.with(|c| c.borrow().get(&${keyExpr}).copied()) { return __hit; }`,
              innerBodyCached,
              `}`,
              ``,
              `#[wasm_bindgen]`,
              `pub fn ${safeName}(${pubParamSig}) -> ${rustRet} {`,
              ...(pubToInnerConv ? [pubToInnerConv] : []),
              `    ${pubRet}`,
              `}`,
            ].join('\n'));
          } else {
            const cacheHit = isCopy
              ? `    if let Some(__hit) = CACHE.with(|c| c.borrow().get(&${keyExpr}).copied()) { return __hit; }`
              : `    if let Some(__hit) = CACHE.with(|c| c.borrow().get(&${keyExpr}).cloned()) { return __hit; }`;

            libParts.push([
              `fn ${innerName}(${innerParamSig}) -> ${innerRetType} {`,
              innerBody,
              `}`,
              ``,
              `#[wasm_bindgen]`,
              `pub fn ${safeName}(${pubParamSig}) -> ${rustRet} {`,
              `    thread_local! {`,
              `        static CACHE: std::cell::RefCell<std::collections::HashMap<${keyType}, ${innerRetType}>>`,
              `            = std::cell::RefCell::new(std::collections::HashMap::new());`,
              `    }`,
              cacheHit,
              `    let __result = ${innerName}(${paramNames.join(', ')});`,
              `    CACHE.with(|c| c.borrow_mut().insert(${keyInsert}, ${isCopy ? '__result' : '__result.clone()'}));`,
              `    __result`,
              `}`,
            ].join('\n'));
          }
          continue;
        }

        const callsInternal = wasmInternalFns.size > 0 && ((): boolean => {
          const bodyStr = JSON.stringify(n.body ?? []);
          for (const fname of wasmInternalFns) {
            if (bodyStr.includes(`"name":"${fname}"`)) return true;
          }
          return false;
        })();

        if (callsInternal) {
          ctx.pushScope();
          for (const p of (n.params ?? []) as any[]) {
            ctx.declare(p.name);
          }
          const body = emitBodyWithImplicitReturn(n.body ?? [], ctx, 1);
          ctx.popScope();

          const paramConvIn = (n.params ?? []).map((p: any) => {
            const wt = wasmBoundaryType(p.typeName);
            const conv = wt === 'i32' || wt === 'i64' ? `Any::Num(${rustIdent(p.name)} as f64)`
                       : wt === 'f64' || wt === 'f32' ? `Any::Num(${rustIdent(p.name)} as f64)`
                       : wt === 'bool'   ? `Any::Bool(${rustIdent(p.name)})`
                       : wt === 'String' && wasmIsI128Bridge(p.typeName)
                         ? `Any::BigInt(${rustIdent(p.name)}.parse::<i128>().unwrap_or(0))`
                       : wt === 'String' ? `Any::Str(${rustIdent(p.name)}.clone())`
                       : `Any::Nil`;
            return `    let mut ${rustIdent(p.name)}: Any = ${conv};`;
          }).join('\n');

          const retConv = rustRet === 'i32'   ? `spork_to_num(&__wasm_ret) as i32`
                        : rustRet === 'i64'   ? `spork_to_num(&__wasm_ret) as i64`
                        : rustRet === 'f64'   ? `spork_to_num(&__wasm_ret)`
                        : rustRet === 'f32'   ? `spork_to_num(&__wasm_ret) as f32`
                        : rustRet === 'bool'  ? `spork_truthy(&__wasm_ret)`
                        : rustRet === 'String' && wasmIsI128Bridge(n.returnType)
                          ? `match &__wasm_ret { Any::BigInt(v) => v.to_string(), Any::Num(v) => (*v as i128).to_string(), _ => "0".to_string() }`
                        : rustRet === 'String'? `spork_to_str(&__wasm_ret)`
                        : `spork_to_num(&__wasm_ret) as i32`;

          libParts.push([
            `#[wasm_bindgen]`,
            `pub fn ${sig} {`,
            paramConvIn,
            `    let __wasm_ret: Any = (|| -> Any {`,
            body.split('\n').map(l => '    ' + l).join('\n'),
            `    })();`,
            `    ${retConv}`,
            `}`,
          ].join('\n'));

        } else {
          const hasI128Ret = wasmIsI128Bridge(n.returnType ?? undefined);

          ctx.pushScope();
          for (const p of (n.params ?? []) as any[]) {
            ctx.declare(p.name);
            ctx.setNativeType(p.name, wasmIsI128Bridge(p.typeName) ? 'i128' : wasmBoundaryType(p.typeName));
          }
          const innerRet = hasI128Ret ? 'i128' : rustRet;
          const body = emitBodyNativeReturn(n.body ?? [], ctx, innerRet, 1);
          ctx.popScope();

          const i128ParamConv = (n.params ?? [])
            .filter((p: any) => wasmIsI128Bridge(p.typeName))
            .map((p: any) => `    let ${rustIdent(p.name)}: i128 = ${rustIdent(p.name)}.parse::<i128>().unwrap_or(0);`)
            .join('\n');

          if (hasI128Ret) {
            const bodyLines = body.split('\n').map((l: string) => '    ' + l).join('\n');
            libParts.push([
              `#[wasm_bindgen]`,
              `pub fn ${sig} {`,
              ...(i128ParamConv ? [i128ParamConv] : []),
              `    let __i128_ret: i128 = (|| -> i128 {`,
              bodyLines,
              `    })();`,
              `    __i128_ret.to_string()`,
              `}`,
            ].join('\n'));
          } else {
            libParts.push([
              `#[wasm_bindgen]`,
              `pub fn ${sig} {`,
              ...(i128ParamConv ? [i128ParamConv] : []),
              body,
              `}`,
            ].join('\n'));
          }
        }

      } else {
        ctx.pushScope();
        (n.params ?? []).forEach((p: any) => ctx.declare(p.name));
        const body = emitBodyWithImplicitReturn(n.body ?? [], ctx, 1);
        ctx.popScope();

        const plist = (n.params ?? []).map((p: any) =>
          `mut ${rustIdent(p.name)}: Any`
        ).join(', ');

        libParts.push([
          `fn ${rustIdent(n.name)}(${plist}) -> Any {`,
          body,
          `}`,
        ].join('\n'));
      }
      continue;
    }

    if (n.type === 'RawRust') {
      const raw = resolveRawCode(n, ctx.cwd, ctx.warnings);
      libParts.push(raw);
      continue;
    }

    if (['RawBun','RawHtml','RawPython','RawJs','RawTs'].includes(n.type)) {
      ctx.warnings.push(`${n.type} — ignorado dentro de wasm{} (solo Spork y rust{} son válidos aquí)`);
      continue;
    }

    ctx.warnings.push(`Sentencia de nivel superior dentro de wasm{} ignorada — wasm{} solo exporta funciones (def). Mueve esta lógica dentro de una función.`);
  }

  const code = [
    '// Generado por emitter_rs.ts — Spork wasm{} → Rust+wasm_bindgen',
    '// No editar manualmente.',
    '#![allow(unused_variables, unused_mut, dead_code, unused_imports, non_snake_case, unreachable_code, unused_assignments, static_mut_refs, unused_parens, non_camel_case_types)]',
    '',
    'use wasm_bindgen::prelude::*;',
    'use wasm_bindgen::JsValue;',
    '',
    'mod runtime;',
    'mod prelude;',
    '',
    'use runtime::*;',
    'use prelude::*;',
    'use std::rc::Rc;',
    'use std::cell::RefCell;',
    '',
    '// ── Memoria lineal zero-copy ────────────────────────────────────────────',
    '// spk_alloc/spk_free: asignar buffers en la memoria WASM que JS puede leer',
    '// directamente via __spkWasm.__mem.buffer sin serializar nada.',
    '//',
    '// Patrón de uso (emulador, procesamiento de imágenes, audio, etc.):',
    '//   Rust: static mut BUF: Vec<u8> = Vec::new();',
    '//         #[wasm_bindgen] pub fn buf_ptr() -> *const u8 { unsafe { BUF.as_ptr() } }',
    '//         #[wasm_bindgen] pub fn buf_len() -> usize      { unsafe { BUF.len() } }',
    '//   JS:   const px = __spkWasm.u8(buf_ptr(), buf_len()); // zero-copy',
    '//         ctx.putImageData(new ImageData(px, w, h), 0, 0);',
    '//',
    '// spk_alloc — asigna N bytes en el heap WASM y devuelve el puntero.',
    '// JS lo llama para reservar un buffer compartido antes de escribir datos.',
    '#[wasm_bindgen]',
    'pub fn spk_alloc(len: usize) -> *mut u8 {',
    '    let mut buf = Vec::with_capacity(len);',
    '    let ptr = buf.as_mut_ptr();',
    '    std::mem::forget(buf); // JS gestiona la vida útil vía spk_free',
    '    ptr',
    '}',
    '',
    '// spk_free — libera memoria reservada con spk_alloc.',
    '#[wasm_bindgen]',
    'pub fn spk_free(ptr: *mut u8, len: usize) {',
    '    unsafe { drop(Vec::from_raw_parts(ptr, len, len)); }',
    '}',
    '',
    '// Helpers de conversión Any ↔ JsValue (via serde_json)',
    'fn spork_from_jsvalue(v: &JsValue) -> Any {',
    '    if let Some(n) = v.as_f64() { return Any::Num(n); }',
    '    if let Some(b) = v.as_bool() { return Any::Bool(b); }',
    '    if let Some(s) = v.as_string() { return Any::Str(s); }',
    '    if v.is_null() || v.is_undefined() { return Any::Nil; }',
    '    // Array u objeto → serializar a JSON y parsear como Any',
    '    if let Ok(json) = js_sys::JSON::stringify(v) {',
    '        let s: String = json.into();',
    '        return spork_parse_json_str(&s);',
    '    }',
    '    Any::Nil',
    '}',
    '',
    'fn spork_to_jsvalue(v: &Any) -> JsValue {',
    '    match v {',
    '        Any::Num(n)  => JsValue::from_f64(*n),',
    '        Any::Bool(b) => JsValue::from_bool(*b),',
    '        Any::Str(s)  => JsValue::from_str(s),',
    '        Any::Nil     => JsValue::NULL,',
    '        _                   => {',
    '            // Tipos complejos → JSON string → objeto JS',
    '            let json = spork_to_json_str(v);',
    '            js_sys::JSON::parse(&json).unwrap_or(JsValue::NULL)',
    '        }',
    '    }',
    '}',
    '',
    ...libParts,
  ].filter((l, i, a) => !(l === '' && a[i-1] === '')).join('\n');

  const _FIXED_WASM_DEPS = new Set(['wasm-bindgen', 'js-sys']);
  const _extraCrates = (opts?.crates ?? []).filter(c => !_FIXED_WASM_DEPS.has(c.name));
  const _extraDepLines = _extraCrates.map(c =>
    c.version.trim().startsWith('{') ? `${c.name} = ${c.version}` : `${c.name} = "${c.version}"`
  );
  const cargoToml = [
    `[package]`,
    `name = "${moduleName.toLowerCase().replace(/[^a-z0-9_]/g, '_')}"`,
    `version = "0.1.0"`,
    `edition = "2021"`,
    ``,
    `[lib]`,
    `crate-type = ["cdylib"]`,
    ``,
    `[features]`,
    `dates = []   # activa funciones de fecha en prelude.rs`,
    `http  = []   # activa funciones http en prelude.rs`,
    ``,
    `[dependencies]`,
    `wasm-bindgen = "0.2"`,
    `js-sys = "0.3"`,
    ..._extraDepLines,
    ``,
    `[profile.release]`,
    `opt-level = "s"      # optimizar por tamaño del .wasm`,
    `lto = true`,
    ``,
  ].join('\n');

  return {
    code,
    cargoToml,
    exportedFns,
    errors:   ctx.errors,
    warnings: ctx.warnings,
  };
}

class RustCtx {
  errors:   string[] = [];
  warnings: string[] = [];
  usesAsync = false;
  /** Crates que el emitter necesita inyectar en Cargo.toml (async → tokio). */
  requiredCrates = new Set<string>();
  cwd?: string;
  private indent = 0;

  declared = new Set<string>();
  private scopes:   Set<string>[] = [];
  vecFuncs   = new Set<string>();
  userFns    = new Set<string>();
  userFnParams = new Map<string, number>();
  structNames   = new Set<string>();
  /** enum Color { Rojo, … } → variantes. Cada variante es el valor Any::Str("Color.Rojo") (igual que en Bun/Kotlin al imprimir). */
  enumNames     = new Map<string, string[]>();
  strictMode    = false;
  globalVars    = new Set<string>();
  /** Nombres que dentro de la función actual son locales/params y por tanto
   *  SOMBREAN a un global del mismo nombre (scanReads promueve por nombre). */
  shadowed      = new Set<string>();
  /** Variables locales de la función en curso que una lambda/bloque reasigna: viven en un Rc<RefCell> (`x__c`) compartido con la closure. */
  cellVars      = new Set<string>();
  isGlobal(name: string) { return this.globalVars.has(name) && !this.shadowed.has(name); }
  inFunction    = false;
  typedFuncs = new Map<string, { params: ParamDef[]; ret: string }>();
  /** Funciones que tienen rust{} en su body — aunque estén en typedFuncs,
   *  su retorno real es Any (el rust{} ya lo construye). No aplicar
   *  nativeToSpork al llamarlas desde código Spork normal. */
  sporkValueFns = new Set<string>();
  typeEnv    = new Map<string, string>();
  inNativeCtx   = false;
  /** Profundidad de bucle actual — para avisar de conversiones de frontera caras
   *  (num_array ↔ Any) dentro de bucles calientes. */
  loopDepth     = 0;
  /** Vars hoisted que son arrays nativos: nombre → tipo Rust (Vec<f64>/Vec<i64>).
   *  Para pre-declararlas con su tipo real en vez de Any::Nil. */
  hoistNativeTypes = new Map<string, string>();
  _tmpCounter   = 0;
  tmpVar(prefix = 'tmp') { return `__${prefix}_${this._tmpCounter++}`; }
  wasmMode         = false;
  implBlocks       = new Map<string, any[]>();

  /** Variables escalares tipadas que viven nativas en código genérico. Se guardan
   *  en typeEnv (clave `__gn:nombre`) para que push/restoreTypeEnv las acoten. */
  markGenericNative(name: string, rustT: string) { this.typeEnv.set(name, rustT); this.typeEnv.set('__gn:' + name, '1'); }
  isGenericNative(name: string): boolean { return this.typeEnv.has('__gn:' + name) && isScalarNative(this.typeEnv.get(name)); }
  /** Al entrar en una función los nativos del ámbito exterior no son visibles. */
  clearGenericNatives() { for (const k of [...this.typeEnv.keys()]) if (k.startsWith('__gn:')) { this.typeEnv.delete(k); this.typeEnv.delete(k.slice(5)); } }
  /** false si el programa tiene bloques foreign (bun{}/python{}/rust{}…): leen variables por nombre. */
  nativeScalarsOk = true;
  /** Constantes escalares tipadas de nivel superior (`N: i64 = 1000`, nunca reasignadas) → `const N: i64 = 1000;`
   *  a nivel de módulo, visibles desde cualquier función (antes: "cannot find value `N`"). */
  /** Tipo nativo declarado de las variables globales tipadas (`M: i64 = 0` leída/escrita desde funciones). */
  globalTypes = new Map<string, string>();
  /** Globals escalares inferidos como f64 (rs_infer): viven en un `G64` (Cell<f64>), no en un RefCell<Any>. */
  typedGlobals = new Set<string>();
  /** Arrays tipados globales (rs_numemit): nombre → Vec<f32|f64|u8>; viven en RefCell<Vec<T>>. */
  vecGlobals = new Map<string, string>();
  /** Funciones emitidas por rs_numemit (cuerpo nativo f64/Vec). */
  numCode = new Map<string, string>();
  constNatives = new Map<string, string>();
  /** `f = -> |x| { expr }` / `fn(x){ expr }` asignada UNA sola vez y de cuerpo escalar puro: las llamadas con
   *  argumentos escalares nativos se inlinean (sin Any ni spork_call). */
  inlineLambdas = new Map<string, any>();
  inlineDepth = 0;
  constDecls   = new Set<any>();
  constLines: string[] = [];
  setNativeType(name: string, rustT: string) { this.typeEnv.set(name, rustT); }
  getNativeType(name: string): string | null  { return this.typeEnv.get(name) ?? null; }
  pushTypeEnv(): Map<string,string> { const s = new Map(this.typeEnv); return s; }
  restoreTypeEnv(s: Map<string,string>) { this.typeEnv = s; }

  pushScope()  { this.scopes.push(new Set(this.declared)); }
  popScope()   { if (this.scopes.length) this.declared = this.scopes.pop()!; }

  isDeclared(name: string) { return this.declared.has(name); }
  declare(name: string)    { this.declared.add(name); }
  getDeclared(): Set<string> { return new Set(this.declared); }

  mapImport(path: string): string | null {
    const MAP: Record<string, string> = {
    };
    if (MAP[path]) return MAP[path];
    // "spkui" (y cualquier librería .spk resuelta por resolveImportsRs en
    // spork_rs.ts) ya llega acá con su contenido INLINEADO en el source
    // antes de parsear — el statement `import "spkui"` que sigue viendo el
    // emitter es solo el residuo textual, no un import real sin resolver.
    // Avisar "ignorado en target Rust" acá es directamente falso: spkui SÍ
    // se usa (sus funciones ya están compiladas en el mismo archivo) — el
    // warning salía SIEMPRE en todo programa Rust nativo que usa spkui,
    // incluso cuando todo funciona, confundiendo con un import real roto.
    // Se acepta tanto "spkui" como "spkui.spk" (con extensión) porque
    // resolveImportsRs puede dejar el path con o sin .spk según cómo lo
    // escriba el usuario en su import "spkui.spk".
    if (path.replace(/\.spk$/, '') === 'spkui' || path.replace(/\.spk$/, '') === 'vspk') return null;
    // "web" / "gui": marcadores históricos de app visual (no hay nada que importar en Rust de consola): sin aviso.
    // "sqlite" también llega inlineado (libs/sqlite.spk) y activa la feature rusqlite: tampoco es un import ignorado.
    if (/^(web|gui|sqlite)$/.test(path.replace(/\.spk$/, ''))) return null;
    if (path.endsWith('.spk')) return null;
    this.warnings.push(`import "${path}" ignorado en target Rust`);
    return null;
  }
}

function ind(depth: number): string {
  return '    '.repeat(depth);
}

function stripOuterIfParens(val: string): string {
  if (!val.startsWith('(if ') || !val.endsWith(')')) return val;
  let depth = 0;
  for (let i = 0; i < val.length; i++) {
    if (val[i] === '(') depth++;
    else if (val[i] === ')') {
      depth--;
      if (depth === 0) return i === val.length - 1 ? val.slice(1, -1) : val;
    }
  }
  return val;
}

/** Marca cada ForLoop con `__nativeOk` = su variable NO se usa fuera de su propio `for` (en su ámbito, ni
 *  capturada por funciones anidadas). Hoy la variable de bucle sobrevive al `for` (con el último valor);
 *  un bucle nativo la deja sin efecto fuera, así que solo se usa cuando nadie más la mira. */
function annotateForLoops(stmts: any[]): void {
  const walk = (x: any, bound: Set<string>, refs: Set<string>, fnParams?: Set<string>): void => {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) { for (const y of x) walk(y, bound, refs); return; }
    const t = x.type;
    if (t === 'FunctionDef' || t === 'AsyncFunctionDef' || t === 'Lambda') {
      const params = new Set<string>((x.params ?? []).map((p: any) => typeof p === 'string' ? p : p?.name).filter(Boolean));
      const inner = new Set<string>();
      const nb = new Set<string>([...bound, ...params]);
      for (const k in x) if (k !== 'type' && k !== 'params') walk(x[k], nb, inner);
      // refs libres del ámbito anidado (no ligadas por sus params) → cuentan para el ámbito exterior
      for (const r of inner) if (!params.has(r)) refs.add(r);
      // además, sus propios ForLoops se anotan en su ámbito
      annotateScope(x.body ?? [], params);
      return;
    }
    if (t === 'ForLoop') {
      walk(x.iterable, bound, refs);
      const nb = new Set(bound); nb.add(x.var);
      walk(x.body, nb, refs);
      return;
    }
    if (t === 'Identifier' && x.name && !bound.has(x.name)) refs.add(x.name);
    if ((t === 'Assign' || t === 'TypedAssign' || t === 'LocalVar' || t === 'CompoundAssign') && typeof x.name === 'string' && !bound.has(x.name)) refs.add(x.name);
    for (const k in x) if (k !== 'type') walk(x[k], bound, refs);
  };
  const annotateScope = (body: any[], params: Set<string>): void => {
    const refs = new Set<string>();
    walk(body, new Set(), refs);
    const mark = (x: any): void => {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(mark); return; }
      if (x.type === 'FunctionDef' || x.type === 'AsyncFunctionDef' || x.type === 'Lambda') return;   // su ámbito se anota aparte
      if (x.type === 'ForLoop') x.__nativeOk = !refs.has(x.var) && !params.has(x.var);
      for (const k in x) if (k !== 'type') mark(x[k]);
    };
    mark(body);
  };
  annotateScope(stmts, new Set());
}

/** Si `iter` es un rango `a..b` / `a...b` / `range(a[,b])`: {from,to,inclusive} (nodos). */
function rangeParts(iter: any, ctx: RustCtx): { from: any; to: any; inclusive: boolean; step?: any } | null {
  if (iter?.type === 'RangeOp') return { from: iter.from, to: iter.to, inclusive: iter.op === '..' };
  if (iter?.type === 'Call' && iter.name === 'range' && !iter.isMethod && !ctx.userFns.has('range')) {
    const a = iter.args as any[];
    if (a.length === 1) return { from: { type: 'Literal', value: '0' }, to: a[0], inclusive: false };
    if (a.length === 2) return { from: a[0], to: a[1], inclusive: false };
    if (a.length === 3) return { from: a[0], to: a[1], inclusive: false, step: a[2] };   // range(a, b, paso): b exclusivo, paso<0 descendente, 0 → vacío
  }
  return null;
}

/** Tipo de elemento ('f64'|'i64') si `o` es un identificador de array primitivo nativo y local (no global). */
const PUSHN = new Set(['push', 'append']);
function nativeVecElem(o: any, ctx: RustCtx): string | null {
  if (o?.type !== 'Identifier' || ctx.isGlobal(o.name)) return null;
  const t = ctx.getNativeType(o.name);
  return t === 'Vec<f64>' ? 'f64' : t === 'Vec<i64>' ? 'i64' : null;
}

/** Variable de texto nativa (NStr) en el ámbito actual — rs_nstr.ts. */
function nstrOf(o: any, ctx: RustCtx): boolean {
  return o?.type === 'Identifier' && !!(ctx as any).__nstr?.has(o.name) && !ctx.isGlobal(o.name) && !ctx.cellVars.has(o.name) && ctx.isDeclared(o.name);
}
function nstrStr(v: any, ctx: RustCtx, depth: number): string {
  if (v?.type === 'Literal' && typeof v.value === 'string' && /^["']/.test(v.value) === false && false) return '';
  const c = stripOuterIfParens(emitExpr(v, ctx, depth));
  const m = /^Any::Str\((".*")\.to_string\(\)\)$/.exec(c);
  return m ? `${m[1]}.to_string()` : `spork_to_str(&${c})`;
}
function nstrStmt(n: any, ctx: RustCtx, pad: string, depth: number): string | null {
  const nm: Set<string> | undefined = (ctx as any).__nstr;
  if (typeof n.name !== 'string' || !nm?.has(n.name) || ctx.isGlobal(n.name) || ctx.cellVars.has(n.name)) return null;
  const id = rustIdent(n.name);
  if (!ctx.isDeclared(n.name)) {
    if (n.type === 'CompoundAssign') return null;
    const init = nstrStr(n.value, ctx, depth);
    ctx.declare(n.name);
    return `${pad}let mut ${id}: NStr = NStr::new(${init});`;
  }
  if (n.type === 'CompoundAssign') {
    if (n.op !== '+=') return null;
    return `${pad}{ let __x = ${nstrStr(n.value, ctx, depth)}; ${id}.push_str(&__x); }`;
  }
  // s = s + a + b  →  añadir al final
  const parts: any[] = []; let cur = n.value;
  while (cur?.type === 'BinaryOp' && cur.op === '+') { parts.unshift(cur.right); cur = cur.left; }
  if (cur?.type === 'Identifier' && cur.name === n.name && parts.length) {
    const xs = parts.map(p => `{ let __x = ${nstrStr(p, ctx, depth)}; ${id}.push_str(&__x); }`).join(' ');
    return `${pad}${xs}`;
  }
  return `${pad}${id} = NStr::new(${nstrStr(n.value, ctx, depth)});`;
}
/** Struct del array nativo `Identifier` (arrays de structs nativos, rs_nsa.ts) en el ámbito actual, o null. */
function nsaOf(o: any, ctx: RustCtx): string | null {
  if (o?.type !== 'Identifier') return null;
  const m: Map<string, string> | undefined = (ctx as any).__nsa;
  const st = m?.get(o.name);
  return st && ctx.isDeclared(o.name) !== undefined && !ctx.isGlobal(o.name) && !ctx.cellVars.has(o.name) ? st : null;
}
function nsaPushCode(n: any, ctx: RustCtx, depth: number): string | null {
  const st = nsaOf(n.object, ctx); if (!st) return null;
  const sn = rustTypeName(st);
  let c = emitExpr((n.args as Node[])[0], ctx, depth);
  if (c.endsWith('.clone()')) c = c.slice(0, -8);
  if (!c.startsWith(`${rustIdent(st)}(`)) return null;
  return `${rustIdent(n.object.name)}.borrow_mut().push(__nat_${sn}(${c.slice(rustIdent(st).length + 1)});`;
}
/** Declaración de un array nativo (`let ps = []`) o de un elemento (`let p = ps[i]`) — rs_nsa.ts. null si no aplica. */
function nsaDecl(n: any, ctx: RustCtx, pad: string, depth: number): string | null {
  if (typeof n.name !== 'string' || ctx.isGlobal(n.name) || ctx.cellVars.has(n.name)) return null;
  const nm: Map<string, string> | undefined = (ctx as any).__nsa;
  const st0 = nm?.get(n.name);
  if (st0 && !ctx.isDeclared(n.name) && n.value?.type === 'ArrayLiteral' && (n.value.elements ?? []).length === 0) {
    ctx.declare(n.name);
    return `${pad}let ${rustIdent(n.name)}: NA_${rustTypeName(st0)} = Rc::new(RefCell::new(Vec::new()));`;
  }
  const st = nsaOf(n.value?.object, ctx);
  if (n.value?.type === 'IndexAccess' && st && !ctx.isDeclared(n.name) && ((ctx as any).__asgCount?.get(n.name) ?? 2) === 1) {
    const k = emitPure(n.value.key, ctx, depth);
    const kc = k && k.type === 'f64' ? k.code : `spork_to_num(&${stripOuterIfParens(emitExpr(n.value.key, ctx, depth))})`;
    const sn = rustTypeName(st), id = rustIdent(n.name), arr = rustIdent(n.value.object.name);
    ctx.declare(n.name);
    (ctx as any).__objAlias ??= new Map<string, string>();
    (ctx as any).__objAlias.set(n.name, sn);
    return `${pad}let ${id}__r: Rc<${sn}> = ${arr}.borrow()[(${kc}) as usize].clone();\n${pad}let ${id}__o: &${sn} = &${id}__r;\n${pad}let mut ${id} = Any::Obj(${id}__r.clone());`;
  }
  return null;
}
function emitStmt(node: Node, ctx: RustCtx, depth: number): string { const r = emitStmt0(node, ctx, depth); return LM.on ? markLine(node, r) : r; }
function emitStmt0(node: Node, ctx: RustCtx, depth: number): string {
  const n   = node as any;
  const pad = ind(depth);
  if (node.type === 'Call' && n.isMethod && PUSHN.has(n.name) && (n.args as Node[]).length === 1) { const c = nsaPushCode(n, ctx, depth); if (c) return `${pad}${c}`; }

  // push / a[i] = v sobre un array primitivo nativo: operar sobre el Vec real. Antes se emitía
  // spork_push(&spork_f64_vec_to_value(a.clone()), ..) → mutaba una COPIA y el array no cambiaba.
  if (node.type === 'Call' && n.isMethod && n.name === 'push' && (n.args as Node[]).length === 1) {
    const et = nativeVecElem(n.object, ctx);
    if (et) return `${pad}${rustIdent(n.object.name)}.push(${emitScalarRhs((n.args as Node[])[0], et, ctx, depth)});`;
  }
  if (node.type === 'Call' && n.isMethod && n.name === 'push' && (n.args as Node[]).length === 1 && isNatMat(n.object, ctx) && (n.args as any[])[0]?.type === 'Identifier' && nativeVecElem((n.args as any[])[0], ctx) === 'f64')
    return `${pad}${rustIdent(n.object.name)}.push(${rustIdent((n.args as any[])[0].name)});`;   // la fila se mueve a la matriz
  if (node.type === 'IndexAssign' && matRead({ type: 'IndexAccess', object: n.object }, ctx)) {
    const mv = matRead({ type: 'IndexAccess', object: n.object }, ctx);
    return `${pad}{ let __i: f64 = ${matKeyF64(n.object.key, ctx, depth)}; let __k: f64 = ${matKeyF64(n.key, ctx, depth)}; let __v: f64 = ${emitScalarRhs(n.value, 'f64', ctx, depth)}; spork_nmat_set(&mut ${rustIdent(mv.name)}, __i, __k, __v); }`;
  }
  if (node.type === 'IndexAssign') {
    const et = nativeVecElem(n.object, ctx);
    if (et) {
      const ix = natIndexNeg(n.object.name, n.key, ctx, depth);
      const rhs = emitScalarRhs(n.value, et, ctx, depth);
      // el índice (con a.len()) se calcula antes: dentro de a[...] = .. chocaría con el préstamo mutable
      // como spork_index_set: un índice >= len extiende el array (con 0 / 0.0: un Vec nativo no guarda nil)
      const v = rustIdent(n.object.name), zero = et === 'f64' ? '0.0_f64' : '0_i64';
      return `${pad}{ let __ix: usize = ${ix}; if __ix >= ${v}.len() { ${v}.resize(__ix + 1, ${zero}); } ${v}[__ix] = ${rhs}; }`;
    }
  }

  switch (node.type) {

    case 'Assign': {
      { const __ns = nstrStmt(n, ctx, pad, depth); if (__ns) return __ns; }
      { const __nd = nsaDecl(n, ctx, pad, depth); if (__nd) return __nd; }
      if (ctx.cellVars.has(n.name)) return emitCellAssign(n.name, n.value, ctx, depth, pad);
      if (ctx.strictMode && !ctx.isDeclared(n.name) && depth > 0) {
        ctx.errors.push(`[STRICT] variable '${n.name}' sin tipo — usa '${n.name}: int = ...' en vez de '${n.name} = ...'`);
      }
      if (n.value && (n.value as any).type === 'NewInstance') {
        const className = (n.value as any).className as string;
        if (ctx.structNames.has(className)) {
          if (!(ctx as any).__varTypes) (ctx as any).__varTypes = new Map<string, string>();
          (ctx as any).__varTypes.set(rustIdent(n.name), className);
        }
      }
      if (ctx.isGenericNative(n.name) && !ctx.isGlobal(n.name)) {
        return `${pad}${rustIdent(n.name)} = ${emitScalarRhs(n.value, ctx.getNativeType(n.name)!, ctx, depth)};`;
      }
      if (ctx.isGlobal(n.name) && ctx.typedGlobals.has(n.name)) {
        if (!ctx.isDeclared(n.name)) ctx.declare(n.name);
        return `${pad}__G_${rustIdent(n.name).toUpperCase()}.with(|__g| __g.set(${emitTypedExpr(n.value, ctx, 'f64', depth)}));`;
      }
      // `s = s + a + b` sobre una variable local dinámica → append en sitio (spork_append): evita crear un String nuevo en cada vuelta
      // (la concatenación en bucle era cuadrática). Los operandos se evalúan ANTES (en temporales), igual que en la forma original.
      if (!ctx.isGlobal(n.name) && ctx.isDeclared(n.name) && !ctx.getNativeType(n.name) && n.value?.type === 'BinaryOp' && n.value.op === '+') {
        const parts: any[] = []; let cur: any = n.value, ok = true;
        while (cur?.type === 'BinaryOp' && cur.op === '+') { parts.unshift(cur.right); cur = cur.left; }
        if (cur?.type === 'Identifier' && cur.name === n.name && parts.length) {
          const tmps = parts.map((pt, i) => `let __ap${i} = ${cloneArg(stripOuterIfParens(emitExpr(pt, ctx, depth)))};`);
          const apps = parts.map((_, i) => `spork_append(&mut ${rustIdent(n.name)}, __ap${i});`);
          return `${pad}{ ${tmps.join(' ')} ${apps.join(' ')} }`;
        }
      }
      const val = cloneArg(stripOuterIfParens(emitExpr(n.value, ctx, depth)));  // `a = b` clona b (no lo mueve)
      if (ctx.isGlobal(n.name)) {
        const tname = `__G_${rustIdent(n.name).toUpperCase()}`;
        if (!ctx.isDeclared(n.name)) ctx.declare(n.name);
        return `${pad}${tname}.with(|__g| *__g.borrow_mut() = ${val});`;
      }
      if (ctx.isDeclared(n.name)) {
        return `${pad}${rustIdent(n.name)} = ${val};`;
      } else {
        ctx.declare(n.name);
        return `${pad}let mut ${rustIdent(n.name)} = ${val};` + structAliasLine(n, ctx, pad);
      }
    }

    case 'TypedAssign': {
      { const __ns = nstrStmt(n, ctx, pad, depth); if (__ns) return __ns; }
      { const __nd = nsaDecl(n, ctx, pad, depth); if (__nd) return __nd; }
      if (ctx.cellVars.has(n.name)) return emitCellAssign(n.name, n.value, ctx, depth, pad);
        const declRust = rustType(n.typeName, ctx);
      if (ctx.constDecls.has(node)) {
        ctx.constLines.push(`const ${rustIdent(n.name)}: ${declRust} = ${emitScalarRhs(n.value, declRust!, ctx, 0)};`);
        return '';
      }
      if (ctx.nativeScalarsOk && isScalarNative(declRust) && !ctx.isGlobal(n.name)) {
        const rhsN = emitScalarRhs(n.value, declRust, ctx, depth);
        ctx.markGenericNative(n.name, declRust);
        if (ctx.isDeclared(n.name)) return `${pad}${rustIdent(n.name)} = ${rhsN};`;
        ctx.declare(n.name);
        return `${pad}let mut ${rustIdent(n.name)}: ${declRust} = ${rhsN};`;
      }
      if (declRust === 'Vec<Vec<f64>>') {
        ctx.setNativeType(n.name, declRust);
        if (ctx.isDeclared(n.name)) return `${pad}${rustIdent(n.name)} = Vec::new();`;
        ctx.declare(n.name);
        return `${pad}let mut ${rustIdent(n.name)}: Vec<Vec<f64>> = Vec::new();`;
      }
      if (declRust === 'Vec<f64>' || declRust === 'Vec<i64>') {
        const elemT = declRust === 'Vec<f64>' ? 'f64' : 'i64';
        let rhs: string;
        if ((n.value as any)?.type === 'ArrayLiteral') {
            const savedEnv = ctx.pushTypeEnv();
          ctx.setNativeType('__literalHint', elemT);
          const elems = ((n.value as any).elements as Node[])
            .map((e: Node) => {
              // Vec<f64>: los literales enteros (1) deben ser f64 (1_f64), no i64
              if (elemT === 'f64') { const pe = emitPure(e, ctx, depth); if (pe && (pe.type === '#int' || pe.type === '#float')) return /^-/.test(pe.code) ? `(${pe.code}_f64)` : `${pe.code}_f64`; return `((${emitNativeExpr(e, ctx, depth)}) as f64)`; }
              return emitNativeExpr(e, ctx, depth);
            });
          ctx.restoreTypeEnv(savedEnv);
          rhs = `vec![${elems.join(', ')}]`;
        } else if ((n as any).autoArr && declRust === 'Vec<f64>' && (n.value as any)?.type === 'Call' && (n.value as any).isMethod && (n.value as any).name === 'sort'
                   && (n.value as any).object?.type === 'Identifier' && nativeVecElem((n.value as any).object, ctx) === 'f64' && ((n.value as any).args ?? []).length === 0) {
          // sort nativo: copia + orden estable (mismo comparador que spork_cmp para números)
          rhs = `{ let mut __s = ${rustIdent((n.value as any).object.name)}.clone(); __s.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal)); __s }`;
        } else if ((n as any).autoArr && declRust === 'Vec<f64>' && (n.value as any)?.type === 'Call' && (n.value as any).isMethod && ((n.value as any).name === 'map' || (n.value as any).name === 'filter')
                   && (n.value as any).object?.type === 'Identifier' && nativeVecElem((n.value as any).object, ctx) === 'f64'
                   && (() => { const nl = nativeLambda((n.value as any).args as Node[], 'f64', ctx, depth); if (!nl) return false;
                        const src = rustIdent((n.value as any).object.name);
                        if ((n.value as any).name === 'map' && (nl.outTy === 'f64' || nl.outTy === 'i64')) { rhs = `${src}.iter().map(|&${nl.param}| ${nl.outTy === 'i64' ? `(${nl.body}) as f64` : nl.body}).collect::<Vec<f64>>()`; return true; }
                        if ((n.value as any).name === 'filter' && nl.outTy === 'bool') { rhs = `${src}.iter().copied().filter(|&${nl.param}| ${nl.body}).collect::<Vec<f64>>()`; return true; }
                        return false; })()) {
          // map/filter nativo sobre Vec<f64> (rs_autoann: lambda simple de un parámetro)
        } else {
            rhs = sporkToNative(stripOuterIfParens(emitExpr(n.value, ctx, depth)), declRust);
        }
        ctx.setNativeType(n.name, declRust);
        if ((n as any).autoArr) (((ctx as any).__autoArrs ??= new Set<string>()) as Set<string>).add(n.name);   // array promovido por rs_autoann: lecturas seguras
        if (!(ctx as any).__varTypes) (ctx as any).__varTypes = new Map<string, string>();
        (ctx as any).__varTypes.set(rustIdent(n.name), n.typeName.toLowerCase());
        if (ctx.isDeclared(n.name)) {
          return `${pad}${rustIdent(n.name)} = ${rhs};`;
        }
        ctx.declare(n.name);
        return `${pad}let mut ${rustIdent(n.name)}: ${declRust} = ${rhs};`;
      }

      if (ctx.isGlobal(n.name)) {
        // global (leída/escrita desde otra función): vive en el thread_local como Any; el valor se
        // convierte antes al tipo declarado (x: i64 = 7.9 → 7), igual que una variable nativa
        const tnameG = `__G_${rustIdent(n.name).toUpperCase()}`;
        const valG = isScalarNative(declRust)
          ? nativeToSpork(`(${emitScalarRhs(n.value, declRust!, ctx, depth)})`, declRust!)
          : cloneArg(stripOuterIfParens(emitExpr(n.value, ctx, depth)));
        if (!ctx.isDeclared(n.name)) ctx.declare(n.name);
        return `${pad}${tnameG}.with(|__g| *__g.borrow_mut() = ${valG});`;
      }
      const val = cloneArg(stripOuterIfParens(emitExpr(n.value, ctx, depth)));  // `a = b` clona b (no lo mueve)
      if (ctx.isDeclared(n.name)) {
        return `${pad}${rustIdent(n.name)} = ${val};`;
      } else {
        ctx.declare(n.name);
        return `${pad}let mut ${rustIdent(n.name)} = ${val};`;
      }
    }

    case 'LocalVar': {
      { const __ns = nstrStmt(n, ctx, pad, depth); if (__ns) return __ns; }
      { const __nd = nsaDecl(n, ctx, pad, depth); if (__nd) return __nd; }
      if (ctx.cellVars.has(n.name)) return emitCellAssign(n.name, n.value, ctx, depth, pad);
      const fastIdx = emitTypedIndex(n.value, ctx, depth);
      const val = fastIdx ?? cloneArg(stripOuterIfParens(emitExpr(n.value, ctx, depth)));  // `a = b` clona b (no lo mueve)
      ctx.declare(n.name);
      // Si este nombre quedó marcado como global (porque se lee o reasigna
      // desde otra función top-level), el `let` original tiene que escribir
      // el valor inicial en el thread_local — si no, cualquier lectura desde
      // otra función ve el Nil por defecto en vez del valor real. Antes solo
      // Assign/CompoundAssign escribían al thread_local; el LocalVar (el
      // `let` de toda la vida) nunca lo tocaba.
      if (ctx.isGlobal(n.name)) {
        const tname = `__G_${rustIdent(n.name).toUpperCase()}`;
        return `${pad}${tname}.with(|__g| *__g.borrow_mut() = ${val});`;
      }
      const aliasLine = structAliasLine(n, ctx, pad);
      if (n.isConst) {
        // val → immutable in Rust
        return `${pad}let ${rustIdent(n.name)} = ${val};` + aliasLine;
      } else {
        // let → mutable in Rust
        return `${pad}let mut ${rustIdent(n.name)} = ${val};` + aliasLine;
      }
    }

    case 'CompoundAssign': {
      { const __ns = nstrStmt(n, ctx, pad, depth); if (__ns) return __ns; }
      if (ctx.cellVars.has(n.name)) {
        const bop = String(n.op).slice(0, -1);
        return emitCellAssign(n.name, { type: 'BinaryOp', op: bop, left: { type: 'Identifier', name: n.name }, right: n.value }, ctx, depth, pad);
      }
      if (ctx.isGenericNative(n.name) && !ctx.isGlobal(n.name)) {
        const T = ctx.getNativeType(n.name)!;
        const l = rustIdent(n.name);
        const bitop  = ['&=','|=','^=','<<=','>>='];
        if (['+=','-=','*='].includes(n.op) || (bitop.includes(n.op) && T !== 'f32' && T !== 'f64' && T !== 'bool')) {
          const r = emitScalarRhs(n.value, T, ctx, depth);
          return `${pad}${l} = ${l} ${n.op.slice(0, -1)} (${r});`;
        }
        if (n.op === '/=' || n.op === '%=') {
          // misma semántica que `x = x / v` / `x = x % v` (ver emitPure)
          const fake = { type: 'BinaryOp', op: n.op.slice(0, -1), left: { type: 'Identifier', name: n.name }, right: n.value };
          return `${pad}${l} = ${emitScalarRhs(fake as any, T, ctx, depth)};`;
        }
        // ** , // y demás: vía runtime dinámico y de vuelta al tipo nativo
        const fnMap: Record<string,string> = { '**=': 'spork_pow', '//=': 'spork_floor_div' };
        if (fnMap[n.op]) {
          const r = emitScalarRhs(n.value, T, ctx, depth);
          return `${pad}${l} = ${sporkToNative(`${fnMap[n.op]}(&${nativeToSpork(l, T)}, &${nativeToSpork(`(${r})`, T)})`, T)};`;
        }
      }
      if (ctx.isGlobal(n.name) && ctx.typedGlobals.has(n.name) && ['+=','-=','*=','/=','%='].includes(n.op)) {
        const tn = `__G_${rustIdent(n.name).toUpperCase()}`;
        return `${pad}${tn}.with(|__g| __g.set(__g.get() ${n.op.slice(0, -1)} (${emitTypedExpr(n.value, ctx, 'f64', depth)})));`;
      }
      const val = emitExpr(n.value, ctx, depth);
      if (ctx.isGlobal(n.name)) {
        const tname = `__G_${rustIdent(n.name).toUpperCase()}`;
        const lhsExpr = `${tname}.with(|__g| __g.borrow().clone())`;
        let expr: string;
        switch(n.op) {
          case '+=':  expr = `spork_add(${lhsExpr}, ${clTmp(val)})`; break;
          case '-=':  expr = `spork_sub(&${lhsExpr}, &${val})`; break;
          case '*=':  expr = `spork_mul(&${lhsExpr}, &${val})`; break;
          case '/=':  expr = `spork_div(&${lhsExpr}, &${val})`; break;
          default:    expr = `spork_add(${lhsExpr}, ${clTmp(val)})`;
        }
        return `${pad}${tname}.with(|__g| *__g.borrow_mut() = ${expr});`;
      }
      const lhs = rustIdent(n.name);
      switch(n.op) {
        case '+=':  return `${pad}{ let __ap = ${clTmp(val)}; spork_append(&mut ${lhs}, __ap); }`;   // en sitio (ver Assign)
        case '-=':  return `${pad}${lhs} = spork_sub(&${lhs}, &${val});`;
        case '*=':  return `${pad}${lhs} = spork_mul(&${lhs}, &${val});`;
        case '/=':  return `${pad}${lhs} = spork_div(&${lhs}, &${val});`;
        case '%=':  return `${pad}${lhs} = spork_mod(&${lhs}, &${val});`;
        case '**=': return `${pad}${lhs} = spork_pow(&${lhs}, &${val});`;
        case '//=': return `${pad}${lhs} = spork_floor_div(&${lhs}, &${val});`;
        case '&=':  return `${pad}${lhs} = spork_band(&${lhs}, &${val});`;
        case '|=':  return `${pad}${lhs} = spork_bor(&${lhs}, &${val});`;
        case '^=':  return `${pad}${lhs} = spork_bxor(&${lhs}, &${val});`;
        case '<<=': return `${pad}${lhs} = spork_shl(&${lhs}, &${val});`;
        case '>>=': return `${pad}${lhs} = spork_shr(&${lhs}, &${val});`;
        default: { const op = n.op.replace('=','').trim(); return op === '-' ? `${pad}${lhs} = spork_sub(&${lhs}, &${val});` : `${pad}${lhs} = spork_add(${lhs}.clone(), ${clTmp(val)}); // ${n.op}`; }
      }
    }

    case 'SelfAssign': {
      const val = emitExpr(n.value, ctx, depth);
      return `${pad}spork_prop_set(&self_val, "${n.attr}", ${cloneArg(val)});`;
    }

    case 'PropAssign': {
      const fld = structFieldNative(n.object, n.prop, ctx);
      if (fld) {   // escritura directa al campo nativo (Cell::set); el valor se calcula antes (evita préstamos solapados)
        const al = n.object?.type === 'Identifier' ? (ctx as any).__objAlias?.get(n.object.name) : undefined;
        const ob = al === fld.sname ? `${rustIdent(n.object.name)}` : stripOuterIfParens(emitExpr(n.object, ctx, depth));
        if (al === fld.sname) {
          const rhsA = fld.k === 'b' ? sporkToNative(stripOuterIfParens(emitExpr(n.value, ctx, depth)), 'bool') : emitScalarRhs(n.value, fld.t, ctx, depth);
          return `${pad}{ let __v = ${rhsA}; ${ob}__o.${fld.id}.set(__v); }`;
        }
        const rhs = fld.k === 'b' ? sporkToNative(stripOuterIfParens(emitExpr(n.value, ctx, depth)), 'bool') : emitScalarRhs(n.value, fld.t, ctx, depth);
        return `${pad}{ let __v = ${rhs}; __obj_${fld.sname}(&${ob}).${fld.id}.set(__v); }`;
      }
      const obj = emitExpr(n.object, ctx, depth);
      const val = emitExpr(n.value, ctx, depth);
      {
        const objBase = (obj as string).replace(/\.clone\(\)$/, '');
        const varTypes: Map<string, string> = (ctx as any).__varTypes ?? new Map();
      }
      return `${pad}spork_prop_set(&${obj}, "${n.prop}", ${cloneArg(val)});`;
    }

    case 'IndexAssign': {
      if (isNatVec(n.object, ctx)) return natVecSetStmt(n, ctx, depth, pad);
      const obj = emitExpr(n.object, ctx, depth);
      const key = emitExpr(n.key, ctx, depth);
      const val = emitExpr(n.value, ctx, depth);
      // En JS, escribir en un Uint8ClampedArray redondea y satura a 0–255; aquí es un Array dinámico, así que se hace al asignar
      if (n.object?.type === 'Identifier' && CLAMPED_VARS.has(n.object.name)) return `${pad}spork_index_set(&${obj}, &${key}, spork_clamp_u8(&${clTmp(val)}));`;
      return `${pad}spork_index_set(&${obj}, &${key}, ${clTmp(val)});`;
    }

    case 'DestructureAssign': {
      const val  = emitExpr(n.value, ctx, depth);
      const tmp  = ctx.tmpVar('destr');
      const lines = [`${pad}let ${tmp} = ${val};`];
      (n.names as string[]).forEach((name, i) => {
        if (!ctx.isDeclared(name)) {
          ctx.declare(name);
          lines.push(`${pad}let mut ${rustIdent(name)} = spork_index(&${tmp}, &Any::Num(${i}.0));`);
        } else {
          lines.push(`${pad}${rustIdent(name)} = spork_index(&${tmp}, &Any::Num(${i}.0));`);
        }
      });
      return lines.join('\n');
    }

    case 'Return':
      return n.value
        ? `${pad}return ${stripOuterIfParens(emitExpr(n.value, ctx, depth))};`
        : `${pad}return Any::Nil;`;

    case 'Break':    return `${pad}break;`;
    case 'Continue': return `${pad}continue;`;

    case 'FunctionDef':
    case 'AsyncFunctionDef':
      return emitNestedFunc(n, ctx, depth);

    case 'IfStatement': {
      const hoistNames = collectHoistVars([...(n.consequent ?? []), ...(n.alternate ?? [])], ctx);
      const hoistDecls = hoistNames.map(v => hoistDeclLine(v, ctx, pad)).join("\n");
      ctx.pushScope();
      const isMainCheck = n.test?.type === 'Identifier' && n.test?.name === '__main__';
      const nativeTest = !isMainCheck && emitNativeCond(n.test, ctx, depth);
      const test  = isMainCheck ? 'Any::Bool(true)' : (nativeTest ?? emitExpr(n.test, ctx, depth));
      const cons  = emitBody(n.consequent ?? [], ctx, depth + 1);
      ctx.popScope();
      let s = (hoistDecls ? hoistDecls + '\n' : '') + (isMainCheck
        ? `${pad}{\n${cons}\n${pad}}`
        : `${pad}if ${nativeTest ? test : `spork_truthy(&${test})`} {\n${cons}\n${pad}}`);
      if (n.alternate?.length) {
        ctx.pushScope();
        const alt = emitBody(n.alternate, ctx, depth + 1);
        ctx.popScope();
        s += ` else {\n${alt}\n${pad}}`;
      }
      return s;
    }

    case 'WhileLoop': {
      const nativeTest = emitNativeCond(n.test, ctx, depth);
      const test = nativeTest ?? emitExpr(n.test, ctx, depth);
      const hoistNames = collectHoistVars(n.body ?? [], ctx);
      const hoistDecls = hoistNames.map(v => hoistDeclLine(v, ctx, pad)).join("\n");
      ctx.pushScope();
      ctx.loopDepth++;
      const body = emitBody(n.body ?? [], ctx, depth + 1);
      ctx.loopDepth--;
      ctx.popScope();
      // while true { } → loop { } (el compilador de Rust avisa de lo contrario)
      const head = nativeTest && test.trim() === 'true' ? 'loop' : `while ${nativeTest ? test : `spork_truthy(&${test})`}`;
      return (hoistDecls ? hoistDecls + '\n' : '') + `${pad}${head} {\n${body}\n${pad}}`;
    }

    case 'InfiniteLoop': {
      const hoistNames = collectHoistVars(n.body ?? [], ctx);
      const hoistDecls = hoistNames.map(v => hoistDeclLine(v, ctx, pad)).join("\n");
      ctx.pushScope();
      ctx.loopDepth++;
      const body = emitBody(n.body ?? [], ctx, depth + 1);
      ctx.loopDepth--;
      ctx.popScope();
      return (hoistDecls ? hoistDecls + '\n' : '') + `${pad}loop {\n${body}\n${pad}}`;
    }

    case 'ForLoop': {
      let rp = (n as any).__nativeOk && ctx.nativeScalarsOk && !ctx.isGlobal(n.var) ? rangeParts(n.iterable, ctx) : null;
      // `for i in a..b step n` (el parser lo deja en n.step): el camino nativo solo lo hace con paso entero literal;
      // con otro paso (variable o decimal) va por el genérico, que avanza como el JS (|paso| hacia b, con aritmética f64).
      const stepN = (n as any).step;
      if (rp && stepN && !rp.step) {
        if (stepN.type === 'Literal' && /^\d+$/.test(String(stepN.value))) rp = { ...rp, step: stepN };
        else rp = null;
      }
      if (rp) {
        // for i in a..b con i entero nativo: `i` no existe fuera del bucle (annotateForLoops lo garantiza).
        const bound = (e: any): string => {
          const p = emitPure(e, ctx, depth);
          if (p && (p.type === '#int')) return `${p.code}_i64`;
          if (p && /^[iu](?:8|16|32|64|size)$/.test(p.type)) return p.type === 'i64' ? p.code : `(${p.code} as i64)`;
          return `(spork_to_num(&${emitExpr(e, ctx, depth)}) as i64)`;
        };
        const f = ctx.tmpVar('f'), t = ctx.tmpVar('t'), dir = ctx.tmpVar('dir'), end = ctx.tmpVar('end'), kk = ctx.tmpVar('k');
        const fromE = bound(rp.from), toE = bound(rp.to);
        const hoistNamesN = collectHoistVars(n.body ?? [], ctx);
        const hoistDeclsN = hoistNamesN.map(v => hoistDeclLine(v, ctx, ind(depth + 1))).join("\n");
        const savedEnvN = ctx.pushTypeEnv();
        ctx.pushScope();
        ctx.declare(n.var);
        ctx.markGenericNative(n.var, 'i64');
        ctx.loopDepth++;
        const isLitI64 = (x: string) => /^\(?(-?\d+)_i64\)?$/.test(x);
        const litFast = RS_NATIVE_OPT && !rp.step && isLitI64(fromE) && isLitI64(toE);
        const bodyN = emitBody(n.body ?? [], ctx, litFast ? depth + 1 : depth + 3);
        ctx.loopDepth--;
        ctx.popScope();
        for (const hv of hoistNamesN) ctx.declared.delete(hv);   // su `let` queda dentro del bloque { } del bucle: fuera ya no existe
        ctx.restoreTypeEnv(savedEnvN);
        if (rp.step) {
          const st = ctx.tmpVar('st'), cnt = ctx.tmpVar('n');
          const stE = bound(rp.step);
          return [
            `${pad}{`,
            hoistDeclsN,
            `${ind(depth + 1)}let ${f}: i64 = ${fromE}; let ${st}: i64 = ${stE}; let ${t}: i64 = ${toE}${rp.inclusive && (n as any).step ? ` + if ${f} <= ${toE} { 1 } else { -1 }` : ''};`,
            `${ind(depth + 1)}let ${cnt}: i64 = if ${st} > 0 && ${f} < ${t} { (${t} - ${f} + ${st} - 1) / ${st} } else if ${st} < 0 && ${f} > ${t} { (${f} - ${t} - ${st} - 1) / (-${st}) } else { 0 };`,
            `${ind(depth + 1)}for ${kk} in 0..${cnt} {`,
            `${ind(depth + 2)}let mut ${rustIdent(n.var)}: i64 = ${f} + ${kk} * ${st};`,
            bodyN,
            `${ind(depth + 1)}}`,
            `${pad}}`,
          ].filter(Boolean).join('\n');
        }
        const inc = rp.inclusive ? 1 : 0;
        // Extremos literales: rango nativo de Rust, sin temporales ni cálculo de dirección.
        const litN = (x: string) => { const m = /^\(?(-?\d+)_i64\)?$/.exec(x); return m ? BigInt(m[1]) : null; };
        const lf = litN(fromE), lt = litN(toE);
        if (RS_NATIVE_OPT && lf !== null && lt !== null) {
          const asc = lf <= lt;
          const iter = asc ? (inc ? `${lf}_i64..=${lt}_i64` : `${lf}_i64..${lt}_i64`)
                           : (inc ? `(${lt}_i64..=${lf}_i64).rev()` : `(${lt + 1n}_i64..=${lf}_i64).rev()`);
          const writesVar = (x: any): boolean => !!x && typeof x === 'object' && (Array.isArray(x) ? x.some(writesVar)
            : (((x.type === 'Assign' || x.type === 'TypedAssign' || x.type === 'CompoundAssign') && x.name === n.var) ||
               ((x.type === 'PrefixIncDec' || x.type === 'PostfixOp') && x.argument?.name === n.var) ||
               Object.values(x).some((v: any) => v && typeof v === 'object' && writesVar(v))));
          const loop = `${pad}for ${writesVar(n.body) ? 'mut ' : ''}${rustIdent(n.var)} in ${iter} {\n${bodyN}\n${pad}}`;
          return hoistDeclsN ? [`${pad}{`, hoistDeclsN, loop, `${pad}}`].join('\n') : loop;
        }
        return [
          `${pad}{`,
          hoistDeclsN,
          `${ind(depth + 1)}let ${f}: i64 = ${fromE}; let ${t}: i64 = ${toE};`,
          `${ind(depth + 1)}let ${dir}: i64 = if ${f} <= ${t} { 1 } else { -1 };`,
          `${ind(depth + 1)}let ${end}: i64 = if ${f} <= ${t} { ${t} + ${inc} } else { ${t} - ${inc} };`,
          `${ind(depth + 1)}for ${kk} in 0..(${end} - ${f}).abs() {`,
          `${ind(depth + 2)}let mut ${rustIdent(n.var)}: i64 = ${f} + ${dir} * ${kk};`,
          bodyN,
          `${ind(depth + 1)}}`,
          `${pad}}`,
        ].filter(Boolean).join('\n');
      }
      // for x in <array nativo Vec<f64>/Vec<i64>>: x escalar nativo (iteración sobre una copia, como spork_iter)
      const ve = (n as any).__nativeOk && ctx.nativeScalarsOk && !ctx.isGlobal(n.var) ? nativeVecElem(n.iterable, ctx) : null;
      if (ve) {
        const hoistNamesV = collectHoistVars(n.body ?? [], ctx);
        const hoistDeclsV = hoistNamesV.map(v => hoistDeclLine(v, ctx, ind(depth + 1))).join("\n");
        const savedEnvV = ctx.pushTypeEnv();
        ctx.pushScope();
        ctx.declare(n.var);
        ctx.markGenericNative(n.var, ve);
        ctx.loopDepth++;
        const bodyV = emitBody(n.body ?? [], ctx, depth + 2);
        ctx.loopDepth--;
        ctx.popScope();
        for (const hv of hoistNamesV) ctx.declared.delete(hv);
        ctx.restoreTypeEnv(savedEnvV);
        return [
          `${pad}{`,
          hoistDeclsV,
          `${ind(depth + 1)}for ${rustIdent(n.var)} in ${rustIdent(n.iterable.name)}.clone() {`,
          `${ind(depth + 2)}let mut ${rustIdent(n.var)}: ${ve} = ${rustIdent(n.var)};`,
          bodyV,
          `${ind(depth + 1)}}`,
          `${pad}}`,
        ].filter(Boolean).join('\n');
      }
      // Nativo: `for [a, b] in pares` — desestructura cada elemento en variables propias del bucle.
      if (RS_NATIVE_OPT && /^\[.*\]$/.test(n.var)) {
        const names = n.var.slice(1, -1).split(',').map((x: string) => x.trim()).filter(Boolean);
        const iterD = emitExpr(n.iterable, ctx, depth);
        const hoistDeclsD = collectHoistVars(n.body ?? [], ctx).map(v => hoistDeclLine(v, ctx, pad)).join("\n");
        ctx.pushScope();
        names.forEach((nm: string) => ctx.declare(nm));
        ctx.loopDepth++;
        const bodyD = emitBody(n.body ?? [], ctx, depth + 1);
        ctx.loopDepth--;
        ctx.popScope();
        const itD = ctx.tmpVar('it'), partsD = ctx.tmpVar('p');
        return [
          hoistDeclsD,
          `${pad}for ${itD} in spork_iter(&${iterD}) {`,
          `${ind(depth + 1)}let ${partsD} = spork_to_vec(&${itD});`,
          ...names.map((nm: string, i: number) => `${ind(depth + 1)}let mut ${rustIdent(nm)}: Any = ${partsD}.get(${i}).cloned().unwrap_or(Any::Nil);`),
          bodyD,
          `${pad}}`,
        ].filter(Boolean).join('\n');
      }
      const iter = (n as any).step && n.iterable?.type === 'RangeOp'
        ? `spork_range_stepped(&${emitExpr(n.iterable.from, ctx, depth)}, &${emitExpr(n.iterable.to, ctx, depth)}, &${emitExpr((n as any).step, ctx, depth)}, ${n.iterable.op === '..'})`
        : emitExpr(n.iterable, ctx, depth);
      const alreadyHoisted = ctx.isDeclared(n.var);
      if (!alreadyHoisted) ctx.declare(n.var);
      const hoistNames = collectHoistVars(n.body ?? [], ctx);
      const hoistDecls = hoistNames.map(v => hoistDeclLine(v, ctx, pad)).join("\n");
      ctx.pushScope();
      ctx.declare(n.var);
      ctx.loopDepth++;
      const body = emitBody(n.body ?? [], ctx, depth + 1);
      ctx.loopDepth--;
      ctx.popScope();
      const v = rustIdent(n.var);
      return [
        hoistDecls,
        alreadyHoisted ? '' : `${pad}let mut ${v}: Any = Any::Nil;`,
        `${pad}for __spk_it in spork_iter(&${iter}) {`,
        `${ind(depth + 1)}${v} = __spk_it;`,
        body,
        `${pad}}`,
      ].filter(Boolean).join('\n');
    }

    case 'BeginRescue': {
      ctx.pushScope();
      const body = emitBody(n.body ?? [], ctx, depth + 1);
      ctx.popScope();
      ctx.pushScope();
      if (n.rescueVar) ctx.declare(n.rescueVar);
      const rescue = emitBody(n.rescue ?? [], ctx, depth + 1);
      ctx.popScope();
      const ensure = n.ensure?.length
        ? emitBody(n.ensure, ctx, depth + 1)
        : null;
      const lines = [
        `${pad}// try/rescue`,
        `${pad}let __rescue_result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {`,
        body,
        `${pad}}));`,
        `${pad}if let Err(__e) = __rescue_result {`,
        `${pad}    let __err_msg = if let Some(s) = __e.downcast_ref::<String>() { s.clone() }`,
        `${pad}                   else if let Some(s) = __e.downcast_ref::<&str>() { s.to_string() }`,
        `${pad}                   else { "error".to_string() };`,
        n.rescueVar ? `${pad}    let mut ${rustIdent(n.rescueVar)} = Any::Str(__err_msg);` : '',
        rescue,
        `${pad}}`,
        ensure ? `${pad}// finally` : null,
        ensure ?? null,
      ].filter(l => l !== null && l !== '');
      return lines.join('\n');
    }

    case 'CaseStatement': {
      const subj = emitExpr(n.subject, ctx, depth);
      const tmp  = ctx.tmpVar('case');
      const lines = [`${pad}let ${tmp} = ${cloneArg(subj)};`];
      let first = true;
      for (const when of n.whens ?? []) {
        const conds = (when.ranges as Node[]).map(r => {
          const rn = r as any;
          if (rn.type === 'RangeLiteral' || rn.op === '..' || rn.op === '...') {
            return `spork_truthy(&spork_include_q(&${emitExpr(r, ctx, depth)}, &${tmp}))`;
          }
          return `spork_eq(&${tmp}, &${emitExpr(r, ctx, depth)})`;
        }).join(' || ');
        ctx.pushScope();
        const wbody = emitBody(when.body ?? [], ctx, depth + 1);
        ctx.popScope();
        lines.push(`${pad}${first ? 'if' : '} else if'} ${conds} {\n${wbody}`);
        first = false;
      }
      if (n.otherwise?.length) {
        ctx.pushScope();
        const obody = emitBody(n.otherwise, ctx, depth + 1);
        ctx.popScope();
        lines.push(`${pad}${first ? '' : '} else {\n'}${obody}`);
      }
      if (!first) lines.push(`${pad}}`);
      return lines.join('\n');
    }

    case 'RawBun':
      return emitForeignBlock('bun', resolveRawCode(n as any, ctx.cwd, ctx.warnings), ctx.globalVars, ctx, depth, (n as any).useFile ? extname((n as any).useFile).slice(1) : undefined);
    case 'RawPython':  return emitForeignBlock('python',  resolveRawCode(n as any, ctx.cwd, ctx.warnings), ctx.globalVars, ctx, depth);
    case 'RawRust':
      return emitRawRustBlock(resolveRawCode(n as any, ctx.cwd, ctx.warnings), depth);
    case 'GlobalDecl':
      return '';
    case 'EnumDef':
      return '';
    case 'RawHtml':
      ctx.warnings.push(`${node.type} — bloque ignorado en el target Rust. Si esta lógica hace falta también en Rust, añade un bloque rust{} equivalente.`);
      return 'Any::Nil';

    default: {
      const e = emitExpr(node, ctx, depth);
      if (!e.trim()) return '';
      // `{ spork_print(..); Any::Nil }` como sentencia: basta la llamada
      const pm = /^\{ (spork_print\(vec!\[[\s\S]*\]\)); Any::Nil \}$/.exec(e.trim());
      if (RS_NATIVE_OPT && pm && e.split('Any::Nil }').length === 2) return `${pad}${pm[1]};`;
      return `${pad}let _ = ${e};`;
    }
  }
}

function emitBody(stmts: Node[], ctx: RustCtx, depth: number): string {
  return stmts.map(s => emitStmt(s, ctx, depth)).filter(Boolean).join('\n');
}

const STMT_NODES = new Set([
  'Assign','TypedAssign','CompoundAssign','SelfAssign','PropAssign',
  'IndexAssign','DestructureAssign','Return','Break','Continue',
  'FunctionDef','AsyncFunctionDef','StructDef','EnumDef',
  'WhileLoop','ForLoop','InfiniteLoop','RawBun','RawRust','RawHtml','RawPython',
  'RawJs','RawTs',
  'TargetBlock','Import','GlobalDecl',
  'CaseStatement','BeginRescue',
]);

/**
 * Emite el body de una función convirtiendo el último nodo en return implícito
 * si es una expresión (no un statement puro como Assign, While, etc.).
 * Así `def suma(a,b) { a + b }` devuelve el valor de a+b en vez de nil.
 */
function emitBodyWithImplicitReturn(stmts: Node[], ctx: RustCtx, depth: number): string {
  if (!stmts.length) return '';
  const last = stmts[stmts.length - 1];
  // BeginRescue (try/catch) como ÚLTIMA statement de una función debe
  // devolver el VALOR de la rama que corrió (igual que IfStatement, caso de
  // abajo) — no solo ejecutar sus efectos y tirar el resultado. Antes caía
  // en la rama genérica de STMT_NODES (que trata BeginRescue como
  // statement puro, "solo corre efectos, sin producir un valor usable" —
  // ver comentario de emitBeginRescueExpr), así que una función como
  // `load_weather()` cuyo cuerpo termina en `try {...} catch(err) {...}`
  // SIEMPRE devolvía Nil sin importar qué rama corriera — el valor real
  // (el Hash con ok/localidad/dia/etc.) se descartaba en silencio. Bug real
  // detectado con tu_tiempo.spk: data0 = load_weather() daba Nil, por eso
  // "Error: \(data0.error)" imprimía literalmente "Error: null".
  if (last.type === 'BeginRescue') {
    const head = emitBody(stmts.slice(0, -1), ctx, depth);
    const ret  = `${ind(depth)}return ${emitBeginRescueExpr(last as any, ctx, depth)};`;
    return head ? head + '\n' + ret : ret;
  }
  if (STMT_NODES.has(last.type)) {
    return emitBody(stmts, ctx, depth);
  }
  if (last.type === 'IfStatement') {
    const head = emitBody(stmts.slice(0, -1), ctx, depth);
    const s = emitIfWithReturn(last as any, ctx, depth);
    return head ? head + '\n' + s : s;
  }
  const head = emitBody(stmts.slice(0, -1), ctx, depth);
  const ret  = `${ind(depth)}return ${emitExpr(last, ctx, depth)};`;
  return head ? head + '\n' + ret : ret;
}

function emitIfWithReturn(n: any, ctx: RustCtx, depth: number): string {
  const pad  = ind(depth);
  if (n.test?.type === 'Identifier' && n.test?.name === '__main__') {
    const cons = emitBodyWithImplicitReturn(n.consequent ?? [], ctx, depth + 1);
    return `${pad}{\n${cons}\n${pad}}`;
  }
  const test = emitExpr(n.test, ctx, depth);
  const cons = emitBodyWithImplicitReturn(n.consequent ?? [], ctx, depth + 1);
  if (n.alternate?.length) {
    const alt = emitBodyWithImplicitReturn(n.alternate, ctx, depth + 1);
    return `${pad}if spork_truthy(&${test}) {\n${cons}\n${pad}} else {\n${alt}\n${pad}}`;
  }
  return `${pad}if spork_truthy(&${test}) {\n${cons}\n${pad}}`;
}

/** if/else como expresión de valor — hermano de emitIfWithReturn (esa es
 *  para la posición de retorno implícito al final de una función; esta es
 *  para cualquier otra posición donde se necesite el VALOR del if/else,
 *  sin usar `return`). */
function emitIfExpr(n: any, ctx: RustCtx, depth: number): string {
  const pad  = ind(depth);
  const test = emitExpr(n.test, ctx, depth);
  const cons = emitBlockAsExprValue(n.consequent ?? [], ctx, depth + 1);
  const alt  = (n.alternate?.length)
    ? emitBlockAsExprValue(n.alternate, ctx, depth + 1)
    : `${ind(depth + 1)}Any::Nil`;
  return `if spork_truthy(&${test}) {\n${cons}\n${pad}} else {\n${alt}\n${pad}}`;
}

/** Emite un cuerpo de statements cuyo VALOR es el de su última statement
 *  (si produce valor) o Nil (si la última es algo sin valor, como un
 *  Assign) — el mismo criterio que ya usa emitBodyWithImplicitReturn, pero
 *  terminando en una expresión tail en vez de un `return`. */
function emitBlockAsExprValue(stmts: Node[], ctx: RustCtx, depth: number): string {
  const pad = ind(depth);
  if (!stmts.length) return `${pad}Any::Nil`;
  const last = stmts[stmts.length - 1] as any;
  const headStmts = stmts.slice(0, -1);
  const head = headStmts.length ? emitBody(headStmts, ctx, depth) : '';
  if (last.type === 'IfStatement') {
    const tail = pad + emitIfExpr(last, ctx, depth);
    return head ? head + '\n' + tail : tail;
  }
  if (STMT_NODES.has(last.type)) {
    const lastStr = emitStmt(last, ctx, depth);
    return (head ? head + '\n' : '') + lastStr + '\n' + pad + 'Any::Nil';
  }
  const tail = pad + stripOuterIfParens(emitExpr(last, ctx, depth));
  return head ? head + '\n' + tail : tail;
}

/** try { ... } catch(e) { ... } como expresión de valor — hermano del
 *  emitIfExpr de arriba, y de la versión statement de BeginRescue (que
 *  solo corre efectos, sin producir un valor usable). Mismo problema que
 *  el if: `let data = try { ... } else { ... }` necesita el VALOR de la
 *  rama que corrió, no solo ejecutarla. */
function emitBeginRescueExpr(n: any, ctx: RustCtx, depth: number): string {
  const pad = ind(depth);
  ctx.pushScope();
  const bodyVal = emitBlockAsExprValue(n.body ?? [], ctx, depth + 2);
  ctx.popScope();
  ctx.pushScope();
  if (n.rescueVar) ctx.declare(n.rescueVar);
  const rescueVal = emitBlockAsExprValue(n.rescue ?? [], ctx, depth + 2);
  ctx.popScope();
  const ensure = n.ensure?.length ? emitBody(n.ensure, ctx, depth + 1) : null;
  const lines = [
    `{`,
    `${ind(depth + 1)}let __rescue_result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| -> Any {`,
    bodyVal,
    `${ind(depth + 1)}}));`,
    `${ind(depth + 1)}let __try_value = match __rescue_result {`,
    `${ind(depth + 2)}Ok(__v) => __v,`,
    `${ind(depth + 2)}Err(__e) => {`,
    `${ind(depth + 3)}let __err_msg = if let Some(s) = __e.downcast_ref::<String>() { s.clone() }`,
    `${ind(depth + 3)}               else if let Some(s) = __e.downcast_ref::<&str>() { s.to_string() }`,
    `${ind(depth + 3)}               else { "error".to_string() };`,
    n.rescueVar ? `${ind(depth + 3)}let mut ${rustIdent(n.rescueVar)} = Any::Str(__err_msg);` : '',
    rescueVal,
    `${ind(depth + 2)}}`,
    `${ind(depth + 1)}};`,
    ensure ? `${ind(depth + 1)}// finally` : null,
    ensure ?? null,
    `${ind(depth + 1)}__try_value`,
    `${pad}}`,
  ].filter(l => l !== null && l !== '');
  return lines.join('\n');
}

function emitExpr(node: Node, ctx: RustCtx, depth = 0): string {
  const n = node as any;

  switch (node.type) {

    case 'Literal': {
      const v = n.value;
      if (v === '$null' || v === 'null' || v === 'nil' || v === 'None')
        return 'Any::Nil';
      if (v === 'true')  return 'Any::Bool(true)';
      if (v === 'false') return 'Any::Bool(false)';
      if (/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(String(v))) {
        const asInt = parseInt(String(v));
        if (!String(v).includes('.') && Math.abs(asInt) > 9007199254740992) {
          let asBigInt: bigint;
          try { asBigInt = BigInt(String(v)); } catch { asBigInt = 0n; }
          const I128_MAX = 170141183460469231731687303715884105727n;
          const I128_MIN = -170141183460469231731687303715884105728n;
          if (asBigInt > I128_MAX || asBigInt < I128_MIN) {
            ctx.errors.push(
              `Literal entero ${v} excede el rango de enteros nativos del target Rust ` +
              `(i128: ±2^127 ≈ ±1.7×10^38, hasta ~39 dígitos).\n` +
              `Rust no trae enteros mayores en su librería estándar. ` +
              `así que para números de este tamaño usá un crate de precisión extendida dentro ` +
              `de un bloque rust{}:\n` +
              `\n` +
              `    @crate "ethnum"\n` +
              `    rust {\n` +
              `        use ethnum::I256;\n` +
              `        let n = I256::from_str_radix("${v}", 10).unwrap();\n` +
              `        // ... operá con n (I256: ±2^255, ~77 dígitos)\n` +
              `    }\n` +
              `\n` +
              `Para precisión arbitraria (sin límite) usá el crate 'num-bigint' del mismo modo.`
            );
            return 'Any::Nil';
          }
          return `Any::BigInt(${v}_i128)`;
        }
        return `Any::Num(${v}_f64)`;
      }
      if (/^0x[0-9a-fA-F]+$/i.test(String(v)))
        return `Any::Num(${parseInt(v, 16)}_f64)`;
      if (/^0b[01]+$/i.test(String(v)))
        return `Any::Num(${parseInt(v.slice(2), 2)}_f64)`;
      const str = unescapeSpork(String(v).replace(/^["']|["']$/g, ''));
      return `Any::Str("${escapeRust(str)}".to_string())`;
    }

    case 'Identifier': {
      if (nstrOf(n, ctx)) return `${rustIdent(n.name)}.val()`;
      if (n.name === '_') return '__spork_item.clone()';
      if (ctx.cellVars.has(n.name) && ctx.isDeclared(n.name)) return `${rustIdent(n.name)}__c.borrow().clone()`;
      if (n.name === 'undefined' && !ctx.isDeclared('undefined')) return 'Any::Nil';
      if (/^(document|window|navigator|localStorage|sessionStorage|AudioContext|webkitAudioContext|ImageData)$/.test(n.name) && !ctx.isDeclared(n.name) && !ctx.userFns.has(n.name)) {
        const seen: Set<string> = ((ctx as any).__browserOnly ??= new Set<string>());
        if (!seen.has(n.name)) { seen.add(n.name); ctx.errors.push(`'${n.name}' es una API de navegador y no existe en el target Rust. Compila este .htx/.spk con el target web (o aísla esa parte en un bloque rust{}).`); }
        return 'Any::Nil';
      }
      if (ctx.isGlobal(n.name) && (ctx.isDeclared(n.name) || ctx.inFunction)) {   // inFunction: la función puede estar antes que la asignación top-level
        return `__G_${rustIdent(n.name).toUpperCase()}.with(|__g| __g.borrow().clone())`;
      }
      const RUST_CONSTANTS: Record<string, string> = {
        PI:        'Any::Num(std::f64::consts::PI)',
        TAU:       'Any::Num(std::f64::consts::TAU)',
        E:         'Any::Num(std::f64::consts::E)',
        INF:       'Any::Num(f64::INFINITY)',
        NAN:       'Any::Num(f64::NAN)',
        undefined: 'Any::Nil',
        null:      'Any::Nil',
        nil:       'Any::Nil',
        None:      'Any::Nil',
        true:      'Any::Bool(true)',
        false:     'Any::Bool(false)',
      };
      if (RUST_CONSTANTS[n.name]) return RUST_CONSTANTS[n.name];
      if (ctx.userFns.has(n.name) && !ctx.isDeclared(n.name)) {
        const fnName = rustIdent(n.name);
        if (ctx.typedFuncs.has(n.name)) {
          ctx.warnings.push(`'${n.name}' usada como valor (call/partial/etc.) pero tiene tipos nativos — no soportado, usa una lambda equivalente`);
          return fnName;
        }
        if (ctx.vecFuncs.has(n.name)) {
          return `Any::Func(Rc::new(RefCell::new(move |__args: Vec<Any>| -> Any { ${fnName}(__args) })))`;
        }
        const arity = ctx.userFnParams.get(n.name) ?? 0;
        const argNames = Array.from({ length: arity }, (_, i) => `__a${i}`);
        const unpack = argNames.map((a, i) =>
          `let ${a} = __args.get(${i}).cloned().unwrap_or(Any::Nil);`
        ).join(' ');
        return `Any::Func(Rc::new(RefCell::new(move |__args: Vec<Any>| -> Any { ${unpack} ${fnName}(${argNames.join(', ')}) })))`;
      }
      // Si la var es un array primitivo nativo (Vec<f64>/Vec<i64>) y aquí se la
      // consume en contexto dinámico, se envuelve en Any::Array. Si ocurre
      // dentro de un bucle, se avisa: la conversión se paga en cada iteración.
      const __nvT = ctx.getNativeType(n.name);
      if (ctx.constNatives.has(n.name) && !ctx.isDeclared(n.name)) return nativeToSpork(rustIdent(n.name), ctx.constNatives.get(n.name)!);
      if (ctx.isGenericNative(n.name) && __nvT) return nativeToSpork(rustIdent(n.name), __nvT);
      // Parámetro/variable escalar nativa (str/int/float/bool tipado) usada en contexto dinámico (p. ej. "hola " + s): se envuelve en Any.
      // Sin esto `spork_add(Any, String)` no compila.
      if (__nvT && (isScalarNative(__nvT) || __nvT === 'String') && !ctx.isGlobal(n.name)) return nativeToSpork(`${rustIdent(n.name)}.clone()`, __nvT);
      if (__nvT === 'Vec<f64>' || __nvT === 'Vec<i64>') {
        if (ctx.loopDepth > 0) {
          ctx.warnings.push(
            `'${n.name}': conversión array nativo → dinámico dentro de un bucle. ` +
            `Se paga en cada iteración; mantén las operaciones en el dominio nativo ` +
            `(map/filter/sum/reduce tipados) para evitarlo.`
          );
        }
        return nativeToSpork(`${rustIdent(n.name)}.clone()`, __nvT);
      }
      return rustIdent(n.name);
    }

    case 'InterpolatedString': {
      const parts: string[] = [];
      const args:  string[] = [];
      for (const span of n.spans ?? []) {
        if (span.kind === 'text') {
          parts.push(span.raw.replace(/\{/g, '{{').replace(/\}/g, '}}'));
        } else {
          parts.push('{}');
          // Si el span tiene tipo nativo conocido, emitir nativo directamente
          // para evitar spork_to_str(&Any::Str(...)) sobre un rvalue temporal
          // Expresiones compuestas: inferType puede dar tipo si UN lado es nativo y el otro es Any
          // (p.ej. `n * i` con `i` de for nativo): solo se emite nativo si TODO es puro nativo.
          const compound = ['BinaryOp', 'UnaryOp', 'Ternary'].includes(span.node.type);
          const pureSpan = compound ? emitPure(span.node, ctx, depth) : null;
          const spanNativeType = compound ? null : inferType(span.node, ctx);
          if (pureSpan) {
            args.push(pureSpan.type === 'f64' ? `SporkFNum(${pureSpan.code})` : pureSpan.code);
          } else if (spanNativeType) {
            const nativeExpr = emitNativeExpr(span.node, ctx, depth);
            if (spanNativeType === 'String') {
              args.push(nativeExpr);
            } else {
              // tipos numéricos/bool: format! los maneja con {}; f64 con camino rápido de enteros
              args.push(spanNativeType === 'f64' ? `SporkFNum(${nativeExpr})` : nativeExpr);
            }
          } else {
            args.push(`spork_to_str(&${emitExpr(span.node, ctx, depth)})`);
          }
        }
      }
      if (args.length === 0) return `Any::Str("${parts.join('')}".to_string())`;
      return `Any::Str(format!("${parts.join('')}", ${args.join(', ')}))`;
    }

    case 'BinaryOp': {
      // Híbrido: + - * con todos los operandos f64 nativos → aritmética Rust directa, envuelta una sola vez (sin spork_add/sub/mul)
      if (n.op === '+' || n.op === '-' || n.op === '*') {
        const pp = emitPure(n, ctx, depth);
        if (pp && pp.type === 'f64') return `Any::Num(${pp.code})`;
      }
      const l = emitExpr(n.left,  ctx, depth);
      const r = emitExpr(n.right, ctx, depth);
      if (n.op === '??') return `{ let __l = ${l}; if matches!(__l, Any::Nil) { ${r} } else { __l } }`;
      switch (n.op) {
        case '+':   return `spork_add(${clTmp(l)}, ${clTmp(r)})`;
        case '-':   return `spork_sub(&${l}, &${r})`;
        case '*':   return `spork_mul(&${l}, &${r})`;
        case '/':   return `spork_div(&${l}, &${r})`;
        case '%':   return `spork_mod(&${l}, &${r})`;
        case '**':  return `spork_pow(&${l}, &${r})`;
        case '//':  return `spork_floor_div(&${l}, &${r})`;
        case '==':  return `Any::Bool(spork_eq(&${l}, &${r}))`;
        case '!=':  return `Any::Bool(!spork_eq(&${l}, &${r}))`;
        case '<':   return `Any::Bool(spork_cmp(&${l}, &${r}) == std::cmp::Ordering::Less)`;
        case '>':   return `Any::Bool(spork_cmp(&${l}, &${r}) == std::cmp::Ordering::Greater)`;
        case '<=':  return `Any::Bool(spork_cmp(&${l}, &${r}) != std::cmp::Ordering::Greater)`;
        case '>=':  return `Any::Bool(spork_cmp(&${l}, &${r}) != std::cmp::Ordering::Less)`;
        case '&&':
        case 'and':
        case '||':
        case 'or': {
          // Si el operando izquierdo es una variable/campo/índice, `let __l = x;` MUEVE el valor y
          // un uso posterior de x falla en rustc (E0382: borrow of moved value). Se clona.
          const _lt = n.left?.type;
          const lv = (_lt === 'Identifier' || _lt === 'Prop' || _lt === 'PropAccess' || _lt === 'MemberAccess' || _lt === 'Index' || _lt === 'IndexAccess')
            ? `${clTmp(l)}` : l;
          const _rt = n.right?.type;
          const rv = (_rt === 'Identifier' || _rt === 'Prop' || _rt === 'PropAccess' || _rt === 'MemberAccess' || _rt === 'Index' || _rt === 'IndexAccess')
            ? `${clTmp(r)}` : r;
          return (n.op === '&&' || n.op === 'and')
            ? `{ let __l = ${lv}; if spork_truthy(&__l) { ${rv} } else { __l } }`
            : `{ let __l = ${lv}; if spork_truthy(&__l) { __l } else { ${rv} } }`;
        }
        case '|':   return `spork_pipe(${l}, ${r})`;
        case '&':   return `spork_band(&${l}, &${r})`;
        case '^':   return `spork_bxor(&${l}, &${r})`;
        case '<<':  return `spork_shl(&${l}, &${r})`;
        case '>>':  return `spork_shr(&${l}, &${r})`;
        case '>>>': return `spork_ushr(&${l}, &${r})`;
        default:    return `spork_add(${clTmp(l)}, ${clTmp(r)}) /* ${n.op} */`;
      }
    }

    case 'UnaryOp': {
      const arg = emitExpr(n.argument, ctx, depth);
      switch (n.op) {
        case '-':
        case 'neg': return `Any::Num(-spork_to_num(&${arg}))`;
        case '!':
        case 'not': return `Any::Bool(!spork_truthy(&${arg}))`;
        default:    return arg;
      }
    }

    case 'PostfixOp': {
      const arg = emitExpr(n.argument, ctx, depth);
      const delta = n.op === '++' ? 1 : -1;
      return `{ let __old = ${arg}.clone(); ${emitStmt({ type: 'CompoundAssign', name: (n.argument as any).name, op: n.op === '++' ? '+=' : '-=', value: { type: 'Literal', value: '1' } } as any, ctx, 0).trim()} __old }`;
    }

    case 'PrefixIncDec': {
      const name = rustIdent((n.argument as any).name);
      const op   = n.op === '++' ? '+' : '-';
      return `{ ${name} = spork_add(${name}.clone(), Any::Num(${op}1.0)); ${name}.clone() }`;
    }

    case 'Ternary': {
      const test = emitExpr(n.test, ctx, depth);
      const cons = emitExpr(n.consequent, ctx, depth);
      const alt  = emitExpr(n.alternate,  ctx, depth);
      return `(if spork_truthy(&${test}) { ${cons} } else { ${alt} })`;
    }

    case 'RangeOp': {
      const from = emitExpr(n.from, ctx, depth);
      const to   = emitExpr(n.to,   ctx, depth);
      const incl = n.op === '...' ? 'false' : 'true';
      return `spork_range(&${from}, &${to}, ${incl})`;
    }

    case 'Pipe': {
      const l = emitExpr(n.left, ctx, depth);
      if (n.right.type === 'Identifier') {
        const name = (n.right as any).name;
        const prelude = RUST_PRELUDE_MAP[name];
        if (prelude && !ctx.userFns.has(name)) return prelude([l]);
        if (ctx.userFns.has(name)) {
          if (ctx.vecFuncs.has(name)) return `${rustIdent(name)}(vec![${l}])`;
          return `${rustIdent(name)}(${l})`;
        }
        return `spork_call(&${rustIdent(name)}, vec![${cloneArg(l)}])`;
      }
      if (n.right.type === 'Call') {
        const rn   = n.right as any;
        const name = rn.name as string | undefined;
        if (!name) {
          const fn_ = emitExpr(rn.callee ?? n.right, ctx, depth);
          return `spork_call(&${fn_}, vec![${cloneArg(l)}])`;
        }
        const extra = (rn.args as Node[]).map((a: Node) =>
          (a as any).type === 'Block' ? emitLambda(a, ctx, depth) : emitExpr(a, ctx, depth)
        );
        const args  = [l, ...extra];
        const prelude = RUST_PRELUDE_MAP[name];
        if (prelude && !ctx.userFns.has(name)) return prelude(args);
        if (ctx.userFns.has(name)) {
          if (ctx.vecFuncs.has(name)) return `${rustIdent(name)}(vec![${args.map(cloneArg).join(', ')}])`;
          return `${rustIdent(name)}(${args.join(', ')})`;
        }
        return `spork_call(&${rustIdent(name)}, vec![${args.map(cloneArg).join(', ')}])`;
      }
      if (n.right.type === 'Block' || n.right.type === 'Lambda') {
        return `spork_pipe(${l}, ${emitLambda(n.right, ctx, depth)})`;
      }
      return `spork_pipe(${l}, ${emitExpr(n.right, ctx, depth)})`;
    }

    case 'Await': {
      ctx.usesAsync = true;
      ctx.requiredCrates.add('tokio');
      const inner = emitExpr(n.argument, ctx, depth);
      // Nativo: `await` sobre una llamada a builtin síncrono (http_get, ...) no es un Future en Rust: se omite.
      if (RS_NATIVE_OPT && n.argument?.type === 'Call' && typeof n.argument.name === 'string' && !(ctx as any).__asyncFns?.has(n.argument.name)) return inner;
      return `${stripOuterIfParens(inner)}.await`;
    }

    case 'ArrayLiteral': {
      const elems: string[] = [];
      for (const e of (n.elements as Node[])) {
        if ((e as any).type === 'Spread') {
          elems.push(`@SPREAD@${emitExpr((e as any).argument, ctx, depth)}@SPREAD@`);
        } else {
          // cloneArg: si el elemento es una variable simple (bare identifier),
          // clonarla en vez de moverla — si no, cualquier variable usada otra
          // vez después de construir este array (p.ej. spawn([_exe, htv_path])
          // y luego f_delete(htv_path)) revienta en Rust con "borrow/use of
          // moved value".
          elems.push(cloneArg(emitExpr(e, ctx, depth)));
        }
      }
      if (elems.some(e => e.startsWith('@SPREAD@'))) {
        const stmts = elems.map(e => {
          if (e.startsWith('@SPREAD@')) {
            const arr = e.slice(8, e.lastIndexOf('@SPREAD@'));
            return `__va.extend(spork_to_vec(&${arr}));`;
          }
          return `__va.push(${e});`;
        }).join(' ');
        return `{ let mut __va: Vec<Any> = Vec::new(); ${stmts} Any::Array(Rc::new(RefCell::new(__va))) }`;
      }
      return `Any::Array(Rc::new(RefCell::new(vec![${elems.join(', ')}])))`;
    }

    case 'TupleLiteral': {
      const elems = (n.elements as Node[]).map(e => emitExpr(e, ctx, depth));
      if (elems.some(e => e.startsWith('@SPREAD@'))) {
        const stmts = elems.map(e => {
          if (e.startsWith('@SPREAD@')) {
            const arr = e.slice(8, e.lastIndexOf('@SPREAD@'));
            return `__va.extend(spork_to_vec(&${arr}));`;
          }
          return `__va.push(${e});`;
        }).join(' ');
        return `{ let mut __va: Vec<Any> = Vec::new(); ${stmts} Any::Array(Rc::new(RefCell::new(__va))) }`;
      }
      return `Any::Array(Rc::new(RefCell::new(vec![${elems.join(', ')}])))`;
    }

    case 'HashLiteral': {
      const pairs = (n.pairs as [Node, Node][]).map(([k, v]) => {
        const kStr = emitHashKey(k, ctx, depth);
        // cloneArg: un valor que es una variable simple (bare identifier) se
        // clona en vez de moverse — objetos literales tipo `{ name, get, set,
        // __str__: fn(){ to_html() } }` reusan la misma variable varias veces
        // (como valor directo Y adentro de un closure más abajo en el mismo
        // literal); sin esto, la primera vez que aparece la mueve y revienta
        // con "use of moved value" en cuanto se usa de nuevo.
        const val  = cloneArg(emitExpr(v, ctx, depth));
        return `(${kStr}.to_string(), ${val})`;
      });
      if (pairs.length === 0)
        return 'Any::Hash(Rc::new(RefCell::new(SporkHash::new())))';
      // SporkHash implementa From<[(String, Any); N]> igual que
      // HashMap::from, así que esto sigue siendo un literal de array normal
      // — pero ahora el Hash resultante preserva el orden de estos pairs
      // (antes, std::collections::HashMap lo desordenaba).
      return `Any::Hash(Rc::new(RefCell::new(SporkHash::from([${pairs.join(', ')}]))))`;
    }

    case 'IndexAccess': {
      { const mv = matRead(n, ctx); if (mv) return `match spork_nmat_get(&${rustIdent(mv.name)}, ${matKeyF64(n.object.key, ctx, depth)}, ${matKeyF64(n.key, ctx, depth)}) { Some(__v) => Any::Num(__v), None => Any::Nil }`; }
      if (nstrOf(n.object, ctx)) {
        const k = emitPure(n.key, ctx, depth);
        return `${rustIdent(n.object.name)}.at(${k && k.type === 'f64' ? k.code : `spork_to_num(&${stripOuterIfParens(emitExpr(n.key, ctx, depth))})`})`;
      }
      if (nsaOf(n.object, ctx)) {
        const k = emitPure(n.key, ctx, depth);
        const kc = k && k.type === 'f64' ? k.code : `spork_to_num(&${stripOuterIfParens(emitExpr(n.key, ctx, depth))})`;
        return `Any::Obj(${rustIdent(n.object.name)}.borrow()[(${kc}) as usize].clone())`;
      }
      { const et = nativeVecElem(n.object, ctx); if (et) {
        if ((ctx as any).__autoArrs?.has(n.object.name) && et === 'f64')   // fuera de rango → nil (como el array dinámico), no panic
          return `match ${rustIdent(n.object.name)}.get(${natIndexNeg(n.object.name, n.key, ctx, depth)}) { Some(__v) => Any::Num(*__v), None => Any::Nil }`;
        return nativeToSpork(`${rustIdent(n.object.name)}[${natIndexNeg(n.object.name, n.key, ctx, depth)}]`, et); } }
      if (n.object?.type === 'IndexAccess' && n.object.object?.type === 'Identifier' && !nstrOf(n.object.object, ctx) && !nsaOf(n.object.object, ctx) && !nativeVecElem(n.object.object, ctx)) {
        // a[i][k]: sin clonar la fila (Rc) intermedia
        const o1 = emitExpr(n.object.object, ctx, depth), k1 = emitExpr(n.object.key, ctx, depth), k2 = emitExpr(n.key, ctx, depth);
        return `spork_index2(&${o1}, &${k1}, &${k2})`;
      }
      const obj = emitExpr(n.object, ctx, depth);
      const key = emitExpr(n.key, ctx, depth);
      return `spork_index(&${obj}, &${key})`;
    }

    case 'SliceAccess': {
      const obj  = emitExpr(n.object, ctx, depth);
      const from = n.from ? emitExpr(n.from, ctx, depth) : 'Any::Nil';
      const to   = n.to   ? emitExpr(n.to,   ctx, depth) : 'Any::Nil';
      const step = n.step ? emitExpr(n.step, ctx, depth) : 'Any::Nil';
      return `spork_slice(&${obj}, &${from}, &${to}, &${step})`;
    }

    case 'PropAccess': {
      // xs.len / xs.length sobre un array nativo (Vec<f64>): longitud directa, sin convertir el array a Any
      if ((n.prop === 'len' || n.prop === 'length') && (isNatVec(n.object, ctx) || isNatMat(n.object, ctx))) return `Any::Num(${rustIdent(n.object.name)}.len() as f64)`;
      // Color.Rojo (enum declarado, y Color no es una variable) → Any::Str("Color.Rojo")
      if (n.object?.type === 'Identifier' && ctx.enumNames.has(n.object.name) && !ctx.isDeclared(n.object.name)) {
        const vs = ctx.enumNames.get(n.object.name)!;
        if (!vs.includes(n.prop)) ctx.errors.push(`El enum ${n.object.name} no tiene la variante '${n.prop}' (variantes: ${vs.join(', ')})`);
        return `Any::Str(${JSON.stringify(n.object.name + '.' + n.prop)}.to_string())`;
      }
      // import.meta.dir / import.meta.url → en un binario Rust compilado no
      // existe "la carpeta del script en ejecución"; script_dir() (ya
      // existente en prelude.rs para el mismo problema) usa la carpeta del
      // .exe actual como la aproximación más cercana. Hay que chequear esto
      // ANTES de llamar emitExpr sobre n.object, porque el identificador
      // suelto `import` no existe como variable Rust (de ahí el "cannot
      // find value `import`" de antes).
      if (
        n.prop === 'dir' &&
        n.object?.type === 'PropAccess' && n.object.prop === 'meta' &&
        n.object.object?.type === 'Identifier' && n.object.object.name === 'import'
      ) {
        return 'spork_script_dir()';
      }

      if ((n.prop === 'len' || n.prop === 'length') && nstrOf(n.object, ctx)) return `Any::Num(${rustIdent(n.object.name)}.len_f64())`;
      if ((n.prop === 'len' || n.prop === 'length') && nsaOf(n.object, ctx)) return `Any::Num(${rustIdent(n.object.name)}.borrow().len() as f64)`;
      // Math.PI / Math.E / … → constante Rust (antes salía spork_prop(&Math, "PI") y no compilaba: `Math` no es un valor)
      if (n.object?.type === 'Identifier' && n.object.name === 'Math' && !ctx.isDeclared('Math')) {
        const MC: Record<string, string> = { PI: 'PI', E: 'E', LN2: 'LN_2', LN10: 'LN_10', LOG2E: 'LOG2_E', LOG10E: 'LOG10_E', SQRT2: 'SQRT_2', SQRT1_2: 'FRAC_1_SQRT_2' };
        if (MC[n.prop]) return `Any::Num(std::f64::consts::${MC[n.prop]})`;
      }
      const obj = emitExpr(n.object, ctx, depth);
      if (n.prop === 'len' || n.prop === 'length')
        return `spork_len(&${obj})`;
      {
        const objBase = (obj as string).replace(/\.clone\(\)$/, '');
        const varTypes: Map<string, string> = (ctx as any).__varTypes ?? new Map();
        const knownClass = varTypes.get(objBase);
      }
      return `spork_prop(&${obj}, "${n.prop}")`;
    }

    case 'Call': {
      if (!n.isMethod && ctx.inlineLambdas.has(n.name)) {
        const pl = emitPure(n, ctx, depth);
        if (pl) return nativeToSpork(pl.type.startsWith('#') ? (pl.type === '#int' ? `${pl.code}_i64` : `${pl.code}_f64`) : pl.code, pl.type === '#int' ? 'i64' : pl.type === '#float' ? 'f64' : pl.type);
      }
      if (!n.isMethod && ['sum','product','min','max','len','length'].includes(n.name) && !ctx.userFns.has(n.name)
          && (n.args as Node[])?.length === 1 && (n.args as any[])[0]?.type === 'Identifier') {
        const asMethod = emitNativeChain({ ...n, isMethod: true, object: (n.args as any[])[0], args: [] }, ctx, depth);
        if (asMethod) return asMethod;
      }
      return emitCall(n, ctx, depth);
    }

    case 'IfStatement': {
      // if/else usado como VALOR (let x = if cond {a} else {b}, dentro de
      // una interpolación de string, como argumento de función, etc.) —
      // antes no existía ningún case para esto acá, así que cualquier if
      // fuera de la posición "última statement del cuerpo de una función"
      // (la única con manejo propio, vía emitIfWithReturn) caía al default
      // y se perdía como Any::Nil. Rust permite `if cond { a } else
      // { b }` directo como expresión siempre que haya rama else — por eso
      // sin alternate el valor es Nil, igual que el resto del lenguaje.
      return emitIfExpr(n, ctx, depth);
    }

    case 'BeginRescue': {
      // try/catch usado como valor (ej. `let data = try { ... } else {
      // nil }`, que yo mismo metí en spkui_rust.spk). Antes caía al default,
      // igual que IfStatement.
      return emitBeginRescueExpr(n, ctx, depth);
    }

    case 'NewInstance': {
      const args = (n.args as Node[]).map((a: Node) => emitExpr(a, ctx, depth));
      if (ctx.structNames.has(n.className)) {
        // Constructor de struct nativo: Punto(x, y)
        return `${rustIdent(n.className)}(${args.join(', ')})`;
      }
      return `${rustIdent(n.className)}(${args.join(', ')})`;
    }

    case 'Block':
    case 'Lambda':
    case 'FunctionExpr': {
      // fn(params) { body } anónima usada como valor (ej. app.on_click(fn()
      // { fetch_weather() })) caía siempre al default de abajo porque
      // FunctionExpr nunca tenía case propio — emitLambda ya construye
      // closures completos (con captura de variables libres y mutadas) y
      // funciona igual para esta forma, solo le faltaba estar en este grupo.
      return emitLambda(n, ctx, depth);
    }

    case 'Assign':
      return emitExpr(n.value, ctx, depth);

    case 'KwargsSpread':
      return cloneArg(emitExpr((n as any).argument, ctx, depth));

    case 'Spread':
      return emitExpr((n as any).argument, ctx, depth);

    default:
      ctx.warnings.push(`Nodo no soportado en Rust: ${node.type}`);
      return 'Any::Nil';
  }
}

const INT_TYPES  = new Set(['i8','i16','i32','i64','i128','u8','u16','u32','u64','u128','usize','isize']);
const FLOAT_TYPES = new Set(['f32','f64']);
const isInt  = (t: string | null): boolean => !!t && INT_TYPES.has(t);
const isFloat= (t: string | null): boolean => !!t && FLOAT_TYPES.has(t);
const isNum  = (t: string | null): boolean => isInt(t) || isFloat(t);
const INT_RANK: Record<string,number> = {
  i8:1,u8:1, i16:2,u16:2, i32:3,u32:3, i64:4,u64:4,isize:4,usize:4, i128:5,u128:5
};

/**
 * Infiere el tipo Rust nativo de una expresión.
 * hint: tipo esperado por el contexto (ej: tipo de retorno de la función).
 *   Permite que literales como 42 infieran i128 en vez de i64 cuando el
 *   contexto lo requiere.
 */
const MATH_CONSTS: Record<string, string> = { PI: 'PI', E: 'E', LN2: 'LN_2', LN10: 'LN_10', LOG2E: 'LOG2_E', LOG10E: 'LOG10_E', SQRT2: 'SQRT_2', SQRT1_2: 'FRAC_1_SQRT_2' };
function inferType(node: Node, ctx: RustCtx, hint: string | null = null): string | null {
  const n = node as any;
  switch (node.type) {
    case 'PropAccess':
      return n.object?.type === 'Identifier' && n.object.name === 'Math' && !ctx.isDeclared('Math') && MATH_CONSTS[n.prop] ? 'f64' : null;
    case 'Literal': {
      const v = String(n.value);
      if (v === 'true' || v === 'false') return 'bool';
      if (/^-?\d+(\.|[eE][+-]?\d)/.test(v)) return (hint && isFloat(hint)) ? hint : 'f64';
      if (/^-?\d+$/.test(v)) {
        if (hint && isInt(hint)) return hint;
        const ctxHint = ctx?.getNativeType?.('__literalHint');
        if (ctxHint && isInt(ctxHint)) return ctxHint;
        return 'i64';
      }
      if (/^["\'"]/.test(v))  return 'String';
      return null;
    }
    case 'InterpolatedString': return 'String';
    case 'Identifier':
      if (ctx.isGlobal(n.name) && ctx.isDeclared(n.name) !== undefined && ctx.globalTypes.has(n.name) && !ctx.getNativeType(n.name)) return ctx.globalTypes.get(n.name)!;
      return ctx.getNativeType(n.name);
    case 'BinaryOp': {
      const lt = inferType(n.left,  ctx);
      const rt = inferType(n.right, ctx);
      if (['==','!=','<','<=','>','>='].includes(n.op)) {
        return (lt || rt) ? 'bool' : null;
      }
      if (['and','or','&&','||'].includes(n.op)) return 'bool';
      if (lt && isNum(lt) && !rt) return lt;
      if (rt && isNum(rt) && !lt) return rt;
      if (lt === rt && isNum(lt)) return lt;
      if (isInt(lt) && isInt(rt)) {
        return (INT_RANK[lt!] ?? 0) >= (INT_RANK[rt!] ?? 0) ? lt : rt;
      }
      if (isInt(lt) && isFloat(rt)) return rt;
      if (isFloat(lt) && isInt(rt)) return lt;
      if (isFloat(lt) && isFloat(rt)) return (lt === 'f32' && rt === 'f32') ? 'f32' : 'f64';
      return null;
    }
    case 'UnaryOp':
      if (n.op === '!' || n.op === 'not') return 'bool';
      return inferType(n.argument, ctx);
    case 'Ternary': {
      const ct = inferType(n.consequent, ctx);
      const at = inferType(n.alternate,  ctx);
      return ct === at ? ct : null;
    }
    case 'IndexAccess':
      return (isNatVec(n.object, ctx) || matRead(n, ctx)) ? 'f64' : null;
    case 'Call': {
      if ((n.name === 'len' || n.name === 'length') && !n.isMethod && (n.args as Node[]).length === 1 && (isNatVec((n.args as any[])[0], ctx) || isNatMat((n.args as any[])[0], ctx))) return 'i64';
      const tf = ctx.typedFuncs.get(n.name);
      // sporkValueFns tienen rust{} — devuelven Any, no tipo nativo
      if (tf && !ctx.sporkValueFns.has(n.name)) return rustType(tf.ret);
      if (ctx.inNativeCtx && !ctx.userFns.has(n.name)) {
        const as = n.args as Node[];
        if (NATIVE_MATH1[n.name] && as.length === 1 && isNativeNumType(inferType(as[0], ctx))) return 'f64';
        if ((n.name === 'min' || n.name === 'max') && as.length === 2 && as.every(a => isNativeNumType(inferType(a, ctx)))) return 'f64';
      }
      return null;
    }
    default:
      return null;
  }
}

/** ¿`o` es una variable que es un Vec<f64> nativo? */
const isNatMat = (o: any, ctx: RustCtx): boolean => o?.type === 'Identifier' && !ctx.isGlobal(o.name) && ctx.getNativeType(o.name) === 'Vec<Vec<f64>>';
/** m[i][k] con m matriz nativa: devuelve el nodo de m, si no null. */
const matRead = (n: any, ctx: RustCtx): any => (n?.type === 'IndexAccess' && n.object?.type === 'IndexAccess' && isNatMat(n.object.object, ctx)) ? n.object.object : null;
/** índice como f64 para spork_nmat_get/set */
function matKeyF64(k: any, ctx: RustCtx, depth: number): string {
  const pure = emitPure(k, ctx, 0);
  if (pure) {
    if (pure.type === 'f64') return pure.code;
    if (pure.type === '#int') return `${pure.code}_f64`;
    if (/^[iu](?:8|16|32|64|size)$/.test(pure.type)) return `(${pure.code}) as f64`;
  }
  return `spork_to_num(&${emitExpr(k, ctx, depth)})`;
}
const isNatVec = (o: any, ctx: RustCtx): boolean => o?.type === 'Identifier' && ctx.getNativeType(o.name) === 'Vec<f64>';
/** Índice → `(expr) as usize`, nativo si se conoce su tipo numérico. */
function natIndex(k: Node, ctx: RustCtx, depth: number): string {
  const t = inferType(k, ctx);
  return (t && isNum(t)) ? `(${emitNativeExpr(k, ctx, depth)}) as usize` : `spork_to_num(&${emitExpr(k, ctx, depth)}) as usize`;
}

/** Índice para arrays primitivos en código genérico (main / funciones sin tipar): igual que el modo
 *  dinámico, un índice negativo cuenta desde el final (a[-1] = último). Fuera de rango → panic de Rust
 *  («index out of bounds»). Los literales no negativos van directos, sin comprobación. */
function natIndexNeg(arrName: string, k: Node, ctx: RustCtx, depth: number): string {
  const kn = k as any;
  const lit = kn?.type === 'Literal' && /^-?\d+$/.test(String(kn.value)) ? Number(kn.value) : null;
  if (lit !== null && lit >= 0) return `${lit}_usize`;
  if (lit !== null) return `(${rustIdent(arrName)}.len() - ${-lit}_usize)`;
  const pure = emitPure(k, ctx, 0);
  const isInt = pure && (pure.type === '#int' || /^[iu](?:8|16|32|64|size)$/.test(pure.type));
  const isF64 = pure && pure.type === 'f64';   // índice f64 nativo (contador de while): se trunca igual que spork_index
  const ke = isInt ? (pure!.type === '#int' ? `${pure!.code}_i64` : pure!.code) : isF64 ? `${pure!.code} as i64` : `spork_to_num(&${emitExpr(k, ctx, depth)}) as i64`;
  const a = rustIdent(arrName);
  return `{ let __i = (${ke}) as i64; if __i < 0 { (${a}.len() as i64 + __i) as usize } else { __i as usize } }`;
}

/** `v[k] = x` sobre Vec<f64> nativo: dentro de rango va directo; fuera de rango / negativo → semántica dinámica (extiende con NaN). */
function natVecSetStmt(n: any, ctx: RustCtx, depth: number, pad: string): string {
  const a = rustIdent(n.object.name);
  const pure = emitPure(n.key, ctx, 0);
  const isInt = pure && (pure.type === '#int' || /^[iu](?:8|16|32|64|size)$/.test(pure.type));
  const ke = pure && isInt ? (pure.type === '#int' ? `${pure.code}_i64` : pure.code) : pure && pure.type === 'f64' ? `${pure.code} as i64` : `spork_to_num(&${emitExpr(n.key, ctx, depth)}) as i64`;
  const val = emitTypedExpr(n.value, ctx, 'f64', depth);
  return `${pad}{ let __i = (${ke}) as i64; let __v: f64 = ${val}; if __i >= 0 && (__i as usize) < ${a}.len() { ${a}[__i as usize] = __v; } else { spork_vec_set(&mut ${a}, __i, __v); } }`;
}

/** Funciones matemáticas de un argumento que en contexto nativo se emiten como método f64 (x.sqrt()). */
const NATIVE_MATH1: Record<string, string> = { sqrt: 'sqrt', abs: 'abs', floor: 'floor', ceil: 'ceil', round: 'round', sin: 'sin', cos: 'cos', tan: 'tan', exp: 'exp' };
const isNativeNumType = (t: string | null) => !!t && /^(f32|f64|[iu](8|16|32|64|128)|usize|isize)$/.test(t);

/**
 * Emite una expresión en Rust nativo si todos los operandos tienen tipo conocido.
 * Si no es posible, emite en Any y añade la conversión necesaria.
 *
 * targetType: el tipo nativo esperado por el contexto llamante (para la conversión final).
 * Si targetType es null, devuelve Any normal.
 */
function emitTypedExpr(node: Node, ctx: RustCtx, targetType: string | null, depth = 0): string {
  if (targetType) ctx.setNativeType('__literalHint', targetType);
  const exprType = inferType(node, ctx, targetType);

  if (exprType && targetType && exprType === targetType) {
    return emitNativeExpr(node, ctx, depth);
  }

  if (exprType && targetType) {
    const native = emitNativeExpr(node, ctx, depth);
    if (isNum(exprType) && isNum(targetType)) {
      return exprType === targetType ? native : `${native} as ${targetType}`;
    }
    return native;
  }

  const sv = emitExpr(node, ctx, depth);
  if (targetType) return sporkToNative(sv, targetType);
  return sv;
}

/**
 * Emite una expresión asumiendo que todos los operandos son del tipo correcto.
 * Solo llamar cuando inferType() ha devuelto un tipo no-null.
 */
function emitNativeExpr(node: Node, ctx: RustCtx, depth = 0): string {
  const n = node as any;
  switch (node.type) {
    case 'PropAccess':
      if (n.object?.type === 'Identifier' && n.object.name === 'Math' && MATH_CONSTS[n.prop]) return `std::f64::consts::${MATH_CONSTS[n.prop]}`;
      return sporkToNative(emitExpr(node, ctx, depth), 'f64');
    case 'Literal': {
      const v = String(n.value);
      if (v === 'true')  return 'true';
      if (v === 'false') return 'false';
      if (/^-?\d+(\.|[eE][+-]?\d)/.test(v)) {
        const t = ctx.getNativeType('__literalHint') ?? 'f64';
        const ft = isFloat(t) ? t : 'f64';
        return `${v}_${ft}`;
      }
      if (/^-?\d+$/.test(v)) {
        const t = ctx.getNativeType('__literalHint') ?? 'i64';
        const it = isInt(t) ? t : 'i64';
        return `${v}_${it}`;
      }
      const str = v.replace(/^["\'"]|["\'"]$/g, '');
      return `"${escapeRust(str)}".to_string()`;
    }
    case 'Identifier': {
      if (ctx.isGlobal(n.name) && !ctx.getNativeType(n.name)) {
        // global (thread_local de Any) leída desde código nativo: se convierte al tipo declarado
        let gt = ctx.globalTypes.get(n.name);
        if (!gt) { gt = 'f64'; ctx.warnings.push(`variable global '${n.name}' sin tipo leída desde código nativo — anótala (p.ej. '${n.name}: i64 = ...') para que el tipo sea exacto; se usa f64`); }
        if (ctx.typedGlobals.has(n.name) && gt === 'f64') return `__G_${rustIdent(n.name).toUpperCase()}.with(|__g| __g.get())`;
        const rd = `__G_${rustIdent(n.name).toUpperCase()}.with(|__g| __g.borrow().clone())`;
        return gt === 'bool' ? `spork_truthy(&${rd})` : `(spork_to_num(&${rd}) as ${gt})`;
      }
      return rustIdent(n.name);
    }
    case 'BinaryOp': {
      const lt = inferType(n.left,  ctx);
      const rt = inferType(n.right, ctx);
      const knownType = lt ?? rt;
      if (knownType && isNum(knownType)) ctx.setNativeType('__literalHint', knownType);
      const knownSideType = lt ?? rt;
      if (knownSideType && isNum(knownSideType)) {
        ctx.setNativeType('__literalHint', knownSideType);
      }
      const l0 = emitNativeExpr(n.left,  ctx, depth);
      const r0 = emitNativeExpr(n.right, ctx, depth);
      const l  = (n.left.type  === 'BinaryOp' || n.left.type  === 'Ternary') ? `(${l0})` : l0;
      const r  = (n.right.type === 'BinaryOp' || n.right.type === 'Ternary') ? `(${r0})` : r0;
      const hint2 = ctx.getNativeType('__literalHint');
      const isCmp = ['==','!=','<','<=','>','>='].includes(n.op);
      const targetT = inferType(node, ctx, isCmp ? null : hint2) ?? lt ?? rt ?? 'i64';
      const lc = (!isCmp && lt && lt !== targetT && isNum(lt)) ? `${l} as ${targetT}` : l;
      const rc = (!isCmp && rt && rt !== targetT && isNum(rt)) ? `${r} as ${targetT}` : r;
      const ops: Record<string, string> = {
        '+': '+', '-': '-', '*': '*', '/': '/',
        '%': '%', '**': 'pow_native',
        '==': '==', '!=': '!=', '<': '<', '<=': '<=', '>': '>', '>=': '>=',
        '&&': '&&', '||': '||',
        'and': '&&', 'or': '||',
      };
      if (n.op === '**') {
        const baseT = lt ?? 'f64';
        if (isInt(baseT)) return `${lc}.pow(${rc} as u32)`;
        if (baseT === 'f32') return `${lc}.powf(${rc})`;
        return `${lc}.powf(${rc} as f64)`;
      }
      const op = ops[n.op];
      if (op) return `${lc} ${op} ${rc}`;
      return emitExpr(node, ctx, depth);
    }
    case 'UnaryOp': {
      const arg = emitNativeExpr(n.argument, ctx, depth);
      if (n.op === '-') return `-${arg}`;
      if (n.op === '!' || n.op === 'not') return `!(${arg})`;
      return arg;
    }
    case 'InterpolatedString': {
      const parts: string[] = [];
      const args:  string[] = [];
      for (const span of n.spans ?? []) {
        if (span.kind === 'text') {
          parts.push(span.raw.replace(/\{/g, '{{').replace(/\}/g, '}}'));
        } else {
          parts.push('{}');
          const spanType = inferType(span.node, ctx);
          if (spanType && spanType !== 'String') {
            args.push(emitNativeExpr(span.node, ctx, depth));
          } else if (spanType === 'String') {
            args.push(emitNativeExpr(span.node, ctx, depth));
          } else {
            args.push(`spork_to_str(&${emitExpr(span.node, ctx, depth)})`);
          }
        }
      }
      if (args.length === 0) return `"${parts.join('')}".to_string()`;
      return `format!("${parts.join('')}", ${args.join(', ')})`;
    }
    case 'IndexAccess':
      { const mv = matRead(n, ctx); if (mv) return `spork_nmat_get(&${rustIdent(mv.name)}, ${matKeyF64(n.object.key, ctx, depth)}, ${matKeyF64(n.key, ctx, depth)}).unwrap_or(f64::NAN)`; }
      if (isNatVec(n.object, ctx)) return `${rustIdent(n.object.name)}[${natIndex(n.key, ctx, depth)}]`;
      return emitExpr(node, ctx, depth);
    case 'Ternary': {
      const t  = inferType(n.test, ctx);
      const tc = t === 'bool'
        ? emitNativeExpr(n.test, ctx, depth)
        : `spork_truthy(&${emitExpr(n.test, ctx, depth)})`;
      const c = emitNativeExpr(n.consequent, ctx, depth);
      const a = emitNativeExpr(n.alternate,  ctx, depth);
      return `(if ${tc} { ${c} } else { ${a} })`;
    }
    case 'Call': {
      if ((n.name === 'len' || n.name === 'length') && !n.isMethod && (n.args as Node[]).length === 1 && (isNatVec((n.args as any[])[0], ctx) || isNatMat((n.args as any[])[0], ctx)))
        return `(${rustIdent((n.args as any[])[0].name)}.len() as i64)`;
      const tf = ctx.typedFuncs.get(n.name);
      // sporkValueFns tienen rust{} en el body — su firma es Any aunque
      // estén en typedFuncs; no convertir args a tipos nativos
      if (tf && !ctx.sporkValueFns.has(n.name)) {
        const args = (n.args as Node[]).map((a: Node, i: number) => {
          const paramType = rustType(tf.params[i]?.typeName);
          return paramType ? emitTypedExpr(a, ctx, paramType, depth) : emitExpr(a, ctx, depth);
        });
        const md = (ctx as any).__multiDispatch as Map<string, Array<{params: string[], rustName: string}>> | undefined;
        const overload = md?.get(n.name)?.[0];
        const callName = (overload && overload.rustName !== rustIdent(n.name))
          ? overload.rustName : rustIdent(n.name);
        return `${callName}(${args.join(', ')})`;
      }
      return emitExpr(node, ctx, depth);
    }
    default:
      return emitExpr(node, ctx, depth);
  }
}

/**
 * Como emitBodyWithImplicitReturn pero el return final convierte a tipo nativo Rust.
 * Usado en funciones con anotaciones de tipo completas.
 */
function emitBodyNativeReturn(stmts: Node[], ctx: RustCtx, rustRetType: string, depth: number): string {
  if (!stmts.length) return `    return ${RUST_DEFAULTS[rustRetType] ?? '0'};`;
  const last = stmts[stmts.length - 1];
  if (STMT_NODES.has(last.type)) {
    return emitBodyNativeStmts(stmts, ctx, rustRetType, depth);
  }
  if (last.type === 'IfStatement') {
    const head = emitBodyNativeStmts(stmts.slice(0, -1), ctx, rustRetType, depth);
    const s    = emitIfNativeReturn(last as any, ctx, rustRetType, depth);
    return head ? head + '\n' + s : s;
  }
  const head = emitBodyNativeStmts(stmts.slice(0, -1), ctx, rustRetType, depth);
  const ret  = `${ind(depth)}return ${emitTypedExpr(last, ctx, rustRetType, depth)};`;
  return head ? head + '\n' + ret : ret;
}

/**
 * Emite una lista de statements en contexto tipado:
 * las asignaciones a variables de tipo conocido se emiten como tipo nativo.
 */
function emitBodyNativeStmts(stmts: Node[], ctx: RustCtx, rustRetType: string, depth: number): string {
  return stmts.map(s => emitNativeStmt(s, ctx, rustRetType, depth)).filter(Boolean).join('\n');
}

function emitNativeStmt(node: Node, ctx: RustCtx, rustRetType: string, depth: number): string {
  const n   = node as any;
  const pad = ind(depth);
  if (node.type === 'Assign' || node.type === 'TypedAssign') {
    const varType = node.type === 'TypedAssign' ? rustType(n.typeName, ctx) : inferType(n.value, ctx);
    if (varType === 'Vec<f64>' && node.type === 'TypedAssign') {
      ctx.setNativeType(n.name, varType);
      let rhs: string;
      if (n.value?.type === 'ArrayLiteral')
        rhs = `vec![${((n.value as any).elements as Node[]).map((e: Node) => emitTypedExpr(e, ctx, 'f64', depth)).join(', ')}]`;
      else if (n.value?.type === 'Identifier' && isNatVec(n.value, ctx)) rhs = `${rustIdent(n.value.name)}.clone()`;
      else rhs = emitTypedExpr(n.value, ctx, varType, depth);
      if (!ctx.isDeclared(n.name)) { ctx.declare(n.name); return `${pad}let mut ${rustIdent(n.name)}: Vec<f64> = ${rhs};`; }
      return `${pad}${rustIdent(n.name)} = ${rhs};`;
    }
    if (varType) {
      ctx.setNativeType(n.name, varType);
      const val = emitTypedExpr(n.value, ctx, varType, depth);
      if (!ctx.isDeclared(n.name)) {
        ctx.declare(n.name);
        return `${pad}let mut ${rustIdent(n.name)}: ${varType} = ${stripOuterParens(val)};`;
      }
      return `${pad}${rustIdent(n.name)} = ${val};`;
    }
  }
  if (node.type === 'Return' && n.value) {
    return `${pad}return ${emitTypedExpr(n.value, ctx, rustRetType, depth)};`;
  }
  // ── arrays y bucles nativos (wasmc{}) ──
  if (node.type === 'WhileLoop') {
    const test = emitTestNative(n.test, ctx, depth);
    ctx.pushScope(); ctx.loopDepth++;
    const body = emitBodyNativeStmts(n.body ?? [], ctx, rustRetType, depth + 1);
    ctx.loopDepth--; ctx.popScope();
    return `${pad}while ${test} {\n${body}\n${pad}}`;
  }
  if (node.type === 'IndexAssign' && isNatVec(n.object, ctx) && (n.object as any).name && (ctx as any).__autoArrs?.has((n.object as any).name))
    return natVecSetStmt(n, ctx, depth, pad);
  if (node.type === 'IndexAssign' && isNatVec(n.object, ctx))
    return `${pad}${rustIdent(n.object.name)}[${natIndex(n.key, ctx, depth)}] = ${emitTypedExpr(n.value, ctx, nativeVecElem(n.object, ctx) ?? 'f64', depth)};`;
  if (node.type === 'CompoundAssign') {
    const vt = ctx.getNativeType(n.name);
    if (vt && isNum(vt) && ['+=', '-=', '*=', '/=', '%='].includes(n.op))
      return `${pad}${rustIdent(n.name)} ${n.op} ${emitTypedExpr(n.value, ctx, vt, depth)};`;
  }
  if (node.type === 'Call' && n.isMethod && n.name === 'push' && isNatVec(n.object, ctx) && (n.args as Node[]).length === 1)
    return `${pad}${rustIdent(n.object.name)}.push(${emitTypedExpr((n.args as Node[])[0], ctx, nativeVecElem(n.object, ctx) ?? 'f64', depth)});`;
  // Bloque rust{} crudo dentro de función tipada — emitir tal cual sin transformación.
  // El usuario escribe Rust nativo que ya usa los tipos correctos de la firma.
  if (node.type === 'RawRust') {
    return emitRawRustBlock(resolveRawCode(n, ctx.cwd, ctx.warnings), depth);
  }
  if (node.type === 'IfStatement') {
    const test = emitTestNative(n.test, ctx, depth);
    const cons = emitBodyNativeStmts(n.consequent ?? [], ctx, rustRetType, depth + 1);
    if (n.alternate?.length) {
      const alt = emitBodyNativeStmts(n.alternate, ctx, rustRetType, depth + 1);
      return `${pad}if ${test} {\n${cons}\n${pad}} else {\n${alt}\n${pad}}`;
    }
    return `${pad}if ${test} {\n${cons}\n${pad}}`;
  }
  // Si el iterable es una var Vec<f64>/Vec<i64>, se itera el Vec directamente y
  // la var del bucle es el primitivo (f64/i64), sin re-envolver en Any.
  if (node.type === 'ForLoop' && n.iterable?.type === 'Identifier') {
    const itT = ctx.getNativeType(n.iterable.name);
    if (itT === 'Vec<f64>' || itT === 'Vec<i64>') {
      const elemT = itT === 'Vec<f64>' ? 'f64' : 'i64';
      const v = rustIdent(n.var);
      const savedEnv = ctx.pushTypeEnv();
      ctx.setNativeType(n.var, elemT);
      ctx.declare(n.var);
      const body = emitBodyNativeStmts(n.body ?? [], ctx, rustRetType, depth + 1);
      ctx.restoreTypeEnv(savedEnv);
      // .iter().copied() → v es f64/i64 por valor (ambos son Copy).
      return `${pad}for ${v} in ${rustIdent(n.iterable.name)}.iter().copied() {\n${body}\n${pad}}`;
    }
  }
  return emitStmt(node, ctx, depth);
}

function emitTestNative(test: Node, ctx: RustCtx, depth: number): string {
  ctx.typeEnv.delete('__literalHint');
  const t = inferType(test, ctx);
  if (t === 'bool') return emitNativeExpr(test, ctx, depth);
  return `spork_truthy(&${emitExpr(test, ctx, depth)})`;
}

function emitIfNativeReturn(n: any, ctx: RustCtx, rustRetType: string, depth: number): string {
  const pad  = ind(depth);
  if (n.test?.type === 'Identifier' && n.test?.name === '__main__') {
    const cons = emitBodyNativeReturn(n.consequent ?? [], ctx, rustRetType, depth + 1);
    return `${pad}{\n${cons}\n${pad}}`;
  }
  ctx.typeEnv.delete('__literalHint');
  const test = emitTestNative(n.test, ctx, depth);
  const cons = emitBodyNativeReturn(n.consequent ?? [], ctx, rustRetType, depth + 1);
  if (n.alternate?.length) {
    const alt = emitBodyNativeReturn(n.alternate, ctx, rustRetType, depth + 1);
    return `${pad}if ${test} {\n${cons}\n${pad}} else {\n${alt}\n${pad}}`;
  }
  return `${pad}if ${test} {\n${cons}\n${pad}}`;
}

/** Añade .clone() a un arg de vec![] si es un identificador simple (evita move) */
/** Un literal recién construido (`Any::Num(1_f64)`) es un temporal: clonarlo es ruido. */
function clTmp(x: string): string {
  if (!RS_NATIVE_OPT) return `${x}.clone()`;
  return (/^Any::(Num|Bool)\([^()]*\)$/.test(x) || /^Any::Str\("[^"]*"\.to_string\(\)\)$/.test(x)) ? x : `${x}.clone()`;
}
function cloneArg(arg: string): string {
  if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(arg)) return `${arg}.clone()`;
  return arg;
}

function emitCall(n: any, ctx: RustCtx, depth: number): string {
  // Callee arbitrario: hola()(), arr[0](), (-> x)(y), etc.
  if (!n.name && n.callee) {
    const calleeCode = emitExpr(n.callee, ctx, depth);
    const args = (n.args as Node[]).map((a: Node) => emitExpr(a, ctx, depth));
    return `spork_call(&${calleeCode}, vec![${args.map(cloneArg).join(', ')}])`;
  }

  {
    const md: Map<string, Array<{params: string[], rustName: string}>> =
      (ctx as any).__multiDispatch ?? new Map();
    const overloads = md.get(n.name);
    if (overloads && overloads.length >= 1 && overloads[0].rustName !== rustIdent(n.name)) {
      const varTypes: Map<string, string> = (ctx as any).__varTypes ?? new Map();
      const argNodes = (n.args as Node[]).filter((a: Node) => (a as any).type !== 'Spread');
      const argTypesList = argNodes.map((a: Node) => {
        const an = a as any;
        if (an.type === 'Identifier') return varTypes.get(rustIdent(an.name)) ?? '*';
        if (an.type === 'NewInstance') return an.className ?? '*';
        if (an.type === 'Literal') {
          const v = String(an.value);
          if (/^-?\d+\.\d+/.test(v) || /^-?\d+\.0$/.test(v)) return 'float';
          if (/^-?\d+$/.test(v)) return 'int';
          if (v === 'true' || v === 'false') return 'bool';
          if (v.startsWith('"') || v.startsWith("'")) return 'string';
        }
        return '*';
      });
      const best = overloads.find((ov: any) =>
        ov.params.length === argTypesList.length &&
        ov.params.every((t: string, i: number) => t === '*' || t === argTypesList[i] || t === argTypesList[i])
      ) ?? overloads.find((ov: any) =>
        ov.params.length === argTypesList.length &&
        ov.params.every((t: string, i: number) =>
          t === '*' || argTypesList[i] === '*' ||
          (t.startsWith('f') && argTypesList[i].startsWith('f')) ||
          (t.startsWith('i') && argTypesList[i] === 'int') ||
          t === argTypesList[i]
        )
      ) ?? overloads[0];
      const hasSpread = argNodes.some((a: Node) => (a as any).type === 'Spread');
      if (!hasSpread) {
        const args = argNodes.map((a: Node, i: number) => {
          const raw = cloneArg(emitExpr(a, ctx, depth));
          if (ctx.inNativeCtx) return raw;
          const pType = best.params[i];
          if (!pType || pType === '*') return raw;
          const rt = rustType(pType, ctx);
          if (rt === 'i64') return `spork_to_num(&${raw}) as i64`;
          if (rt === 'f64') return `spork_to_num(&${raw})`;
          if (rt === 'bool') return `spork_truthy(&${raw})`;
          if (rt === 'String') return `spork_to_str(&${raw})`;
          return raw;
        });
        const retRustType = (() => {
          const md2 = (ctx as any).__multiDispatch as Map<string, Array<{params: string[], rustName: string, returnType?: string}>> | undefined;
          const entry = md2?.get(n.name)?.find((e: any) => e.rustName === best.rustName) as any;
          return entry?.returnType ?? null;
        })();
        const call = ctx.vecFuncs.has(n.name)
          ? `${best.rustName}(vec![${args.join(', ')}])`
          : `${best.rustName}(${args.join(', ')})`;
        if (ctx.inNativeCtx) return call;
        if (retRustType === 'i64') return `Any::Num(${call} as f64)`;
        if (retRustType === 'f64') return `Any::Num(${call})`;
        if (retRustType === 'bool') return `Any::Bool(${call})`;
        if (retRustType === 'String') return `Any::Str(${call})`;
        return call;
      }
    }
  }

  const hasSpread = (n.args as Node[]).some((a: Node) => (a as any).type === 'Spread');
  if (hasSpread) {
    const segments: string[] = [];
    for (const a of (n.args as Node[])) {
      if ((a as any).type === 'Spread') {
        const arr = emitExpr((a as any).argument, ctx, depth);
        segments.push(`..spork_to_vec(&${arr})`);
      } else {
        segments.push(cloneArg(emitExpr(a, ctx, depth)));
      }
    }
    const vecExpr = `{ let mut __sv: Vec<Any> = Vec::new(); ${
      segments.map(s => s.startsWith('..') ? `__sv.extend(${s.slice(2)});` : `__sv.push(${s});`).join(' ')
    } __sv }`;
    const prelude = RUST_PRELUDE_MAP[n.name];
    if (prelude && !ctx.userFns.has(n.name)) {
      return `spork_call(&${rustIdent(n.name)}, ${vecExpr})`;
    }
    if (ctx.userFns.has(n.name)) {
      if (ctx.vecFuncs.has(n.name)) return `${rustIdent(n.name)}(${vecExpr})`;
      const paramCount = ctx.userFnParams.get(n.name) ?? 0;
      if (paramCount > 0) {
        const unpackArgs = Array.from({length: paramCount}, (_, i) => `__spread_args.get(${i}).cloned().unwrap_or(Any::Nil)`);
        return `{ let __spread_args = ${vecExpr}; ${rustIdent(n.name)}(${unpackArgs.join(', ')}) }`;
      }
      return `spork_call(&${rustIdent(n.name)}, ${vecExpr})`;
    }
    return `spork_call(&${rustIdent(n.name)}, ${vecExpr})`;
  }
  const args = (n.args as Node[]).map((a: Node) => emitExpr(a, ctx, depth));

  // Float32Array(n) / Float64Array(n) / Uint8ClampedArray(n) (o a partir de una lista) → Array dinámico de números.
  // Es la misma representación que usa el emisor numérico (rs_numemit) al entrar/salir de una función nativa.
  if (!n.isMethod && !n.object && TYPED_ARRAY_CTORS.has(n.name) && !ctx.userFns.has(n.name) && !ctx.isDeclared(n.name)) {
    return `spork_typed_array(&${args.length ? args[0] : 'Any::Num(0.0)'})`;
  }

  // Llamada encadenada: hola()() — n.name es '' y n.callee tiene la expresión
  if (n.name === '' && n.callee) {
    const calleeCode = emitExpr(n.callee, ctx, depth);
    return `spork_call(&${calleeCode}, vec![${args.map(cloneArg).join(', ')}])`;
  }

  // ── spk.X(args) como expresión en Rust ────────────────────────────────────
  if (n.isMethod && n.object) {
    const obj0 = n.object as any;
    if (obj0?.name === 'spk' || obj0 === 'spk') {
      const spkFn = n.name as string;
      const sArgs = (n.args ?? []).filter((a: any) => a?.type !== 'Block')
        .map((a: any) => emitExpr(a, ctx, depth));
      // Mapear spk.X → código Rust equivalente
      if (spkFn === 'read') {
        const a = sArgs[0] ?? 'Any::Str(String::new())';
        return `spork_f_read(&${a})`;
      }
      if (spkFn === 'write') {
        const a = sArgs[0] ?? 'Any::Str(String::new())';
        const b = sArgs[1] ?? 'Any::Str(String::new())';
        return `spork_f_write(&${a}, &${b})`;
      }
      if (spkFn === 'append') {
        const a = sArgs[0] ?? 'Any::Str(String::new())';
        const b = sArgs[1] ?? 'Any::Str(String::new())';
        return `spork_f_append(&${a}, &${b})`;
      }
      if (spkFn === 'spawn') {
        const cmd = sArgs[0] ? `spork_to_str(&${sArgs[0]})` : 'String::new()';
        const spawnArgs = sArgs[1] ? `spork_to_vec(&${sArgs[1]}).iter().map(|v| spork_to_str(v)).collect::<Vec<_>>()` : 'vec![]';
        return `{ std::process::Command::new(${cmd}).args(${spawnArgs}).status().ok(); Any::Nil }`;
      }
      if (spkFn === 'env') {
        const key = sArgs[0] ? `spork_to_str(&${sArgs[0]})` : 'String::new()';
        return `Any::Str(std::env::var(${key}).unwrap_or_default())`;
      }
      if (spkFn === 'exit') {
        const code = sArgs[0] ? `spork_to_num(&${sArgs[0]}) as i32` : '0';
        return `{ std::process::exit(${code}); #[allow(unreachable_code)] Any::Nil }`;
      }
      if (spkFn === 'sleep') {
        const ms = sArgs[0] ? `spork_to_num(&${sArgs[0]}) as u64` : '0';
        return `{ std::thread::sleep(std::time::Duration::from_millis(${ms})); Any::Nil }`;
      }
      if (spkFn === 'args') {
        return `Any::Array(Rc::new(RefCell::new(std::env::args().skip(1).map(Any::Str).collect())))`;
      }
      // spk.server/get/post — no deberían llegar aquí como expresión
    }
    {
      const nativeChain = emitNativeChain(n, ctx, depth);
      if (nativeChain) return nativeChain;
    }
    const obj = emitExpr(n.object, ctx, depth);
    const staticClass = null; // clases eliminadas
    return emitMethodCall(obj, n.name, args, ctx, staticClass);
  }
  // ────────────────────────────────────────────────────────────────────────────

  if (ctx.inNativeCtx && (n.name === 'print' || n.name === 'printn' || n.name === 'puts')) {
    const fmtArgs = (n.args as Node[]).map((a: Node) => {
      const t = inferType(a, ctx);
      return t ? emitNativeExpr(a, ctx, depth) : `spork_to_str(&${emitExpr(a, ctx, depth)})`;
    });
    const fmt = fmtArgs.map(() => '{}').join(' ');
    return `println!("${fmt}", ${fmtArgs.join(', ')})`;
  }

  if ((n.name === 'len' || n.name === 'length') && (n.args as Node[]).length === 1 && (isNatVec((n.args as any[])[0], ctx) || isNatMat((n.args as any[])[0], ctx)))
    return `Any::Num(${rustIdent((n.args as any[])[0].name)}.len() as f64)`;
  if (ctx.inNativeCtx && !ctx.userFns.has(n.name)) {
    const as = n.args as Node[];
    if (NATIVE_MATH1[n.name] && as.length === 1 && isNativeNumType(inferType(as[0], ctx)))
      return `((${emitNativeExpr(as[0], ctx, depth)}) as f64).${NATIVE_MATH1[n.name]}()`;
    if ((n.name === 'min' || n.name === 'max') && as.length === 2 && as.every(a => isNativeNumType(inferType(a, ctx))))
      return `((${emitNativeExpr(as[0], ctx, depth)}) as f64).${n.name}((${emitNativeExpr(as[1], ctx, depth)}) as f64)`;
  }

  const prelude = RUST_PRELUDE_MAP[n.name];
  if (prelude && !ctx.userFns.has(n.name)) return prelude(args);

  if (ctx.userFns.has(n.name)) {
    const typed = ctx.typedFuncs.get(n.name);
    if (typed) {
      if (ctx.inNativeCtx && !ctx.sporkValueFns.has(n.name)) {
        const nativeArgs = (n.args as Node[]).map((a: Node, i: number) => {
          const rt = rustType(typed.params[i]?.typeName);
          return rt ? emitTypedExpr(a, ctx, rt, depth) : emitExpr(a, ctx, depth);
        });
        return `${rustIdent(n.name)}(${nativeArgs.join(', ')})`;
      }
      // Funciones con rust{} en su body ya devuelven Any directamente
      // — no aplicar conversión de tipos al llamarlas desde código Spork
      if (ctx.sporkValueFns.has(n.name)) {
        return `${rustIdent(n.name)}(${args.map(cloneArg).join(', ')})`;
      }
      const nativeArgs = args.map((a, i) => {
        const rt = rustType(typed.params[i]?.typeName);
        return rt ? sporkToNative(a, rt) : a;
      });
      const call = `${rustIdent(n.name)}(${nativeArgs.join(', ')})`;
      return nativeToSpork(call, rustType(typed.ret)!);
    }
    if (ctx.vecFuncs.has(n.name)) {
      return `${rustIdent(n.name)}(vec![${args.map(cloneArg).join(', ')}])`;
    }
    return `${rustIdent(n.name)}(${args.map(cloneArg).join(', ')})`;
  }
  return `spork_call(&${rustIdent(n.name)}, vec![${args.map(cloneArg).join(', ')}])`;
}
/** Fase 2a — HOF nativos sin lambda sobre Vec<f64>/Vec<i64>.
 *  Devuelve Rust nativo (iteradores) o null si el método no aplica (→ dinámico).
 *  `v` es el identificador del array; `.iter()` sólo lo toma prestado (no mueve). */
function emitNativeArrayReduce(
  v: string, vecT: string, method: string, argCount: number
): string | null {
  const elemT = vecT === 'Vec<f64>' ? 'f64' : 'i64';
  switch (method) {
    case 'sum':
      return `Any::Num(${v}.iter().sum::<${elemT}>() as f64)`;
    case 'product':
      return `Any::Num(${v}.iter().product::<${elemT}>() as f64)`;
    case 'len':
    case 'length':
      return argCount === 0 ? `Any::Num(${v}.len() as f64)` : null;
    case 'min':
      return elemT === 'f64'
        ? `Any::Num(${v}.iter().cloned().fold(f64::INFINITY, f64::min))`
        : `Any::Num(*${v}.iter().min().unwrap_or(&0) as f64)`;
    case 'max':
      return elemT === 'f64'
        ? `Any::Num(${v}.iter().cloned().fold(f64::NEG_INFINITY, f64::max))`
        : `Any::Num(*${v}.iter().max().unwrap_or(&0) as f64)`;
    default:
      return null;
  }
}

/** Fase 2b — map/filter con lambda NATIVO sobre Vec<f64>/Vec<i64>.
 *  Emite un closure Rust real (|x: f64| ...) dentro de .iter().map/filter.
 *  Devuelve null si el lambda es complejo (multi-statement, captura, tipo no
 *  numérico) → cae al camino dinámico. `v` es el identificador del array. */
function emitNativeArrayHOF(
  v: string, vecT: string, method: string, argNodes: Node[], ctx: RustCtx, depth: number
): string | null {
  if ((method !== 'map' && method !== 'filter') || argNodes.length !== 1) return null;
  const lam = argNodes[0] as any;
  if (lam.type !== 'Lambda' && lam.type !== 'FunctionExpr') return null;
  const params = (lam.params ?? []).map((p: any) => typeof p === 'string' ? p : p.name);
  if (params.length !== 1) return null;
  const body = lam.body ?? [];
  if (body.length !== 1) return null;              // sólo cuerpo de una expresión
  const exprNode = body[0] as any;
  const stmtTypes = ['Assign','TypedAssign','CompoundAssign','IfStatement','WhileLoop',
    'ForLoop','InfiniteLoop','Return','BeginRescue','CaseStatement'];
  if (stmtTypes.includes(exprNode.type)) return null;

  const elemT = vecT === 'Vec<f64>' ? 'f64' : 'i64';
  const p = rustIdent(params[0]);

  const savedEnv = ctx.pushTypeEnv();
  ctx.pushScope();
  ctx.setNativeType(params[0], elemT);
  ctx.declare(params[0]);
  const bodyType = inferType(exprNode, ctx);
  let out: string | null = null;

  if (method === 'map') {
    if (bodyType === 'f64' || bodyType === 'i64') {
      const bodyExpr = emitNativeExpr(exprNode, ctx, depth);
      const outVecT  = bodyType === 'f64' ? 'Vec<f64>' : 'Vec<i64>';
      const wrapFn   = bodyType === 'f64' ? 'spork_f64_vec_to_value' : 'spork_i64_vec_to_value';
      out = `${wrapFn}(${v}.iter().map(|&${p}| ${bodyExpr}).collect::<${outVecT}>())`;
    }
  } else { // filter — el lambda debe devolver bool; conserva el tipo de elemento
    if (bodyType === 'bool') {
      const bodyExpr = emitNativeExpr(exprNode, ctx, depth);
      const wrapFn   = vecT === 'Vec<f64>' ? 'spork_f64_vec_to_value' : 'spork_i64_vec_to_value';
      out = `${wrapFn}(${v}.iter().filter(|&&${p}| ${bodyExpr}).cloned().collect::<${vecT}>())`;
    }
  }

  ctx.popScope();
  ctx.restoreTypeEnv(savedEnv);
  return out;
}

// ── Encadenado nativo · cadenas de HOF sobre arrays primitivos ───────────────
// Modela la cadena como ITERADOR, no como valor: map(...).sum() se fusiona en
// notas.iter().copied().map(...).sum() sin materializar el Vec intermedio.

/** Emite el cuerpo de un lambda de un parámetro como expresión nativa.
 *  Devuelve {param, body, outTy} o null si el lambda no es simple/numérico. */
function nativeLambda(
  argNodes: Node[], elemT: string, ctx: RustCtx, depth: number
): { param: string, body: string, outTy: string } | null {
  if (argNodes.length !== 1) return null;
  const lam = argNodes[0] as any;
  if (lam.type !== 'Lambda' && lam.type !== 'FunctionExpr') return null;
  const params = (lam.params ?? []).map((p: any) => typeof p === 'string' ? p : p.name);
  if (params.length !== 1) return null;
  const body = lam.body ?? [];
  if (body.length !== 1) return null;
  const exprNode = body[0] as any;
  const stmtTypes = ['Assign','TypedAssign','CompoundAssign','IfStatement','WhileLoop',
    'ForLoop','InfiniteLoop','Return','BeginRescue','CaseStatement'];
  if (stmtTypes.includes(exprNode.type)) return null;

  const p = rustIdent(params[0]);
  const savedEnv = ctx.pushTypeEnv();
  ctx.pushScope();
  ctx.setNativeType(params[0], elemT);
  ctx.declare(params[0]);
  // emitPure inserta los casts/sufijos de literal necesarios (x > 1 con x: f64 → x > 1_f64);
  // si no puede garantizar los tipos, se usa el emisor nativo de siempre.
  ctx.markGenericNative(params[0], elemT);
  const pure = emitPure(exprNode, ctx, depth);
  let outTy: string | null, bodyExpr: string;
  if (pure) {
    outTy = pure.type === '#int' ? 'i64' : pure.type === '#float' ? 'f64' : pure.type;
    bodyExpr = pure.type === '#int' ? `${pure.code}_i64` : pure.type === '#float' ? `${pure.code}_f64` : pure.code;
    if (bodyExpr.startsWith('(') && bodyExpr.endsWith(')')) {   // sin paréntesis exteriores redundantes (unused_parens)
      let d = 0, wraps = true;
      for (let q = 0; q < bodyExpr.length - 1; q++) { if (bodyExpr[q] === '(') d++; else if (bodyExpr[q] === ')') d--; if (d === 0) { wraps = false; break; } }
      if (wraps) bodyExpr = bodyExpr.slice(1, -1);
    }
  } else {
    outTy = inferType(exprNode, ctx);
    bodyExpr = emitNativeExpr(exprNode, ctx, depth);
  }
  ctx.popScope();
  ctx.restoreTypeEnv(savedEnv);

  if (outTy !== 'f64' && outTy !== 'i64' && outTy !== 'bool') return null;
  return { param: p, body: bodyExpr, outTy };
}

/** Resuelve un nodo a un ITERADOR nativo {iter, elemTy}, o null si no procede.
 *  Base: identificador de array nativo. Recursivo: map/filter encadenados. */
function tryNativeIter(
  node: any, ctx: RustCtx, depth: number
): { iter: string, elemTy: string } | null {
  if (node.type === 'Identifier') {
    const nt = ctx.getNativeType(node.name);
    if (nt === 'Vec<f64>') return { iter: `${rustIdent(node.name)}.iter().copied()`, elemTy: 'f64' };
    if (nt === 'Vec<i64>') return { iter: `${rustIdent(node.name)}.iter().copied()`, elemTy: 'i64' };
    return null;
  }
  if (node.type === 'Call' && node.isMethod && node.object) {
    const recv = tryNativeIter(node.object, ctx, depth);
    if (!recv) return null;
    if (node.name === 'map') {
      const r = nativeLambda(node.args as Node[], recv.elemTy, ctx, depth);
      if (!r || (r.outTy !== 'f64' && r.outTy !== 'i64')) return null;
      return { iter: `${recv.iter}.map(|${r.param}| ${r.body})`, elemTy: r.outTy };
    }
    if (node.name === 'filter') {
      const r = nativeLambda(node.args as Node[], recv.elemTy, ctx, depth);
      if (!r || r.outTy !== 'bool') return null;
      return { iter: `${recv.iter}.filter(|&${r.param}| ${r.body})`, elemTy: recv.elemTy };
    }
    return null; // las reducciones no producen iterador (son terminales)
  }
  return null;
}

/** Cierra una cadena con una reducción terminal, envuelta en Any para
 *  consumo dinámico. `it` es la expresión-iterador; `e` el tipo de elemento. */
function reduceTerminalWrapped(
  recv: { iter: string, elemTy: string }, method: string, argCount: number
): string | null {
  const it = recv.iter, e = recv.elemTy;
  switch (method) {
    case 'sum':     return `Any::Num((${it}).sum::<${e}>() as f64)`;
    case 'product': return `Any::Num((${it}).product::<${e}>() as f64)`;
    case 'min':     return e === 'f64'
      ? `Any::Num((${it}).fold(f64::INFINITY, f64::min))`
      : `Any::Num((${it}).min().unwrap_or(0) as f64)`;
    case 'max':     return e === 'f64'
      ? `Any::Num((${it}).fold(f64::NEG_INFINITY, f64::max))`
      : `Any::Num((${it}).max().unwrap_or(0) as f64)`;
    case 'len':
    case 'length':  return argCount === 0 ? `Any::Num((${it}).count() as f64)` : null;
    default:        return null;
  }
}

/** Punto de entrada: intenta emitir la llamada-método `node` como cadena nativa
 *  completa (identificador, map/filter encadenados, reducción terminal).
 *  Devuelve Rust envuelto en Any o null → cae al camino dinámico. */
function emitNativeChain(node: any, ctx: RustCtx, depth: number): string | null {
  if (node.type !== 'Call' || !node.isMethod || !node.object) return null;
  const method = node.name;
  if ((method === 'len' || method === 'length') && node.object.type === 'Identifier'
      && (node.args as Node[]).length === 0) {
    const nt = ctx.getNativeType(node.object.name);
    if (nt === 'Vec<f64>' || nt === 'Vec<i64>')
      return `Any::Num(${rustIdent(node.object.name)}.len() as f64)`;
  }
  const REDUCTIONS = ['sum','product','min','max','len','length'];
  if (REDUCTIONS.includes(method)) {
    const recv = tryNativeIter(node.object, ctx, depth);
    if (!recv) return null;
    return reduceTerminalWrapped(recv, method, (node.args as Node[]).length);
  }
  if (method === 'map' || method === 'filter') {
    const self = tryNativeIter(node, ctx, depth);
    if (!self) return null;
    const vecT   = self.elemTy === 'f64' ? 'Vec<f64>' : 'Vec<i64>';
    const wrapFn = self.elemTy === 'f64' ? 'spork_f64_vec_to_value' : 'spork_i64_vec_to_value';
    return `${wrapFn}(${self.iter}.collect::<${vecT}>())`;
  }
  return null;
}

/** para rs_typed: despacho clásico de métodos sobre un valor Any (tabla METHODS + prelude); devuelve null si solo existe el fallback dinámico */
export function anyMethodCall(obj: string, method: string, args: string[]): string | null {
  const ctx: any = { isDeclared: () => false, preludeFns: new Set<string>(), userFnParams: new Map<string, number>(), userFns: new Set<string>(), vecFuncs: new Set<string>(), __varTypes: new Map<string, string>() };
  const r = emitMethodCall(obj, method, args, ctx);
  return r.startsWith('spork_call(&spork_prop(') ? null : r;
}

function emitMethodCall(obj: string, method: string, args: string[], ctx: RustCtx, _staticClass?: string | null): string {
  // `Math.cos(x)` → cos(x): el receptor es el namespace Math, no un valor (antes salía spork_cos(&Math), perdiendo los argumentos).
  if (obj === 'Math' && !ctx.isDeclared('Math')) {
    const jsMath: Record<string, string> = { trunc: 'truncate' };
    const m = jsMath[method] ?? method;
    if (RUST_PRELUDE_MAP[m]) return RUST_PRELUDE_MAP[m](args);
    if (m === 'random') return 'spork_call(&spork_prop(&Any::Nil, "random"), vec![])';
  }


  const METHODS: Record<string, (o: string, args: string[]) => string> = {
    push:      (o, [v])     => `spork_push(&${o}, ${v}.clone())`,
    pop:       (o, [])      => `spork_pop(&${o})`,
    shift:     (o, [])      => `spork_shift(&${o})`,
    // métodos de arrays tipados de JS sobre el Array dinámico (Float32Array/Float64Array/Uint8ClampedArray)
    copyWithin: (o, [t, a, b]) => `spork_copy_within(&${o}, &${t}, &${a}, &${b ?? 'Any::Nil'})`,
    set:        (o, [src, off]) => `spork_arr_set(&${o}, &${src}, &${off ?? 'Any::Num(0.0)'})`,
    subarray:   (o, [a, b]) => `spork_slice_any(&${o}, &${a ?? 'Any::Num(0.0)'}, ${b ? `Some(&${b})` : 'None'})`,
    toFixed:    (o, [d])    => `spork_to_fixed(&${o}, &${d ?? 'Any::Num(0.0)'})`,
    unshift:   (o, [v])     => `spork_unshift(&${o}, ${v})`,
    map:       (o, [f])     => `spork_map(&${o}, &${f})`,
    filter:    (o, [f])     => `spork_filter(&${o}, &${f})`,
    each:      (o, [f])     => `spork_each(&${o}, &${f})`,
    times:     (o, [f])     => `spork_times(&${o}, &${f})`,
    find:      (o, [f])     => `spork_find(&${o}, &${f})`,
    // intersection/union/difference solo existían en RUST_PRELUDE_MAP como
    // función libre (([a,b]) => ...) — llamados como método
    // (english.intersection(spanish)) caían al fallback genérico de
    // spork_prop+spork_call ("cannot find value 'intersection' in this
    // scope", porque ahí se trataba como una PROPIEDAD, no un método).
    // Mismas funciones runtime, con (o, [b]) en vez de ([a,b]). Bug real
    // detectado con set.spk.
    intersec:     (o, [b])  => `spork_intersection(&${o}, &${b})`,
    intersection: (o, [b])  => `spork_intersection(&${o}, &${b})`,
    union:        (o, [b])  => `spork_union(&${o}, &${b})`,
    difference:   (o, [b])  => `spork_difference(&${o}, &${b})`,
    any:       (o, [f])     => `spork_any_q(&${o}, &${f})`,
    all:       (o, [f])     => `spork_all_q(&${o}, &${f})`,
    none:      (o, [f])     => `spork_none_q(&${o}, &${f})`,
    reduce:    (o, [f, i])  => i ? `spork_reduce(&${o}, &${f}, Some(${i}))` : `spork_reduce(&${o}, &${f}, None)`,
    join:      (o, [s])     => `spork_join(&${o}, &${s ?? 'Any::Str("".to_string())'})`,
    sort:      (o, [])      => `spork_sort(&${o})`,
    reverse:   (o, [])      => `spork_reverse(&${o})`,
    first:     (o, [])      => `spork_first(&${o})`,
    last:      (o, [])      => `spork_last(&${o})`,
    flat:      (o, [])      => `spork_flatten(&${o})`,
    flatten:   (o, [])      => `spork_flatten(&${o})`,
    uniq:      (o, [])      => `spork_uniq(&${o})`,
    compact:   (o, [])      => `spork_compact(&${o})`,
    take:      (o, [n])     => `spork_take(&${o}, &${n})`,
    drop:      (o, [n])     => `spork_drop(&${o}, &${n})`,
    sum:       (o, [])      => `spork_sum(&${o})`,
  product:   (o, [])      => `spork_product(&${o})`,
    min:       (o, [])      => `spork_min_a(&${o})`,
    max:       (o, [])      => `spork_max_a(&${o})`,
    len:       (o, [])      => `spork_len(&${o})`,
    length:    (o, [])      => `spork_len(&${o})`,
    count:     (o, [f])     => f ? `spork_count(&${o}, Some(&${f}))` : `spork_count(&${o}, None)`,
    upcase:    (o, [])      => `spork_upcase(&${o})`,
    downcase:  (o, [])      => `spork_downcase(&${o})`,
    strip:     (o, [])      => `spork_strip(&${o})`,
    trim:      (o, [])      => `spork_strip(&${o})`,
    split:     (o, [s])     => s === undefined ? `spork_split_ws(&${o})` : `spork_split(&${o}, &${s})`,   // split() sin separador: por espacios en blanco (como Python)
    replace:   (o, [f,t])   => `spork_replace(&${o}, &${f}, &${t})`,
    includes:  (o, [s])     => `spork_include_q(&${o}, &${s})`,
    starts_with:(o,[s])     => `spork_starts_q(&${o}, &${s})`,
    gsub:      (o, args)    => `spork_gsub(vec![${[o,...args].map(cloneArg).join(', ')}])`,
    sub:       (o, args)    => `spork_str_sub(vec![${[o,...args].map(cloneArg).join(', ')}])`,
    scan:      (o, [p])     => `spork_scan(&${o}, &${p})`,
    match_q:   (o, [p])     => `spork_match_q(&${o}, &${p})`,
    ends_with: (o, [s])     => `spork_ends_q(&${o}, &${s})`,
    repeat:    (o, [n])     => `spork_repeat(&${o}, &${n})`,
    chars:     (o, [])      => `spork_chars(&${o})`,
    lines:     (o, [])      => `spork_lines(&${o})`,
    keys:      (o, [])      => `spork_keys(&${o})`,
    values:    (o, [])      => `spork_values(&${o})`,
    has_key:   (o, [k])     => `spork_has_key_q(&${o}, &${k})`,
    // `has` es un alias que spkui.spk usa (_callbacks.has(id), _events.has(name))
    // — sin esta entrada caía al mismo fallback dinámico que "entries" (ver
    // comentario ahí): spork_prop buscaba una clave literal "has" en el
    // hash, nunca la encontraba, daba Nil, y _callbacks[msg.id]() JAMÁS se
    // ejecutaba porque el if que lo guarda siempre leía falsy — los clics de
    // botón no habrían hecho nada, en silencio, sin ese error de "llamar a
    // Nil" (porque el if ya lo evitaba) pero rompiendo toda la interactividad.
    has:       (o, [k])     => `spork_has_key_q(&${o}, &${k})`,
    merge:     (o, [b])     => `spork_merge(&${o}, &${b})`,
    delete:    (o, [k])     => `spork_delete_key(&${o}, &${k})`,
    to_a:      (o, [])      => `spork_to_a(&${o})`,
    // entries() no existía como método reconocido → caía al fallback
    // dinámico spork_call(&spork_prop(&attrs, "entries"), ...), que trata
    // "entries" como una CLAVE del hash (no un método), nunca la encuentra,
    // da Nil, y entonces se intenta llamar a Nil como función — exactamente
    // el error repetido "[Spork] Error: se intentó llamar a Nil como
    // función" que aparecía ~1 vez por cada tag()/Select() al construir la
    // UI (attrs.entries().map(...)). spork_to_a ya devuelve [[k,v],...],
    // que es lo mismo que entries() en JS/Ruby-style.
    entries:   (o, [])      => `spork_to_a(&${o})`,
    invert:    (o, [])      => `spork_invert(&${o})`,
    to_json:   (o, [])      => `spork_to_json(&${o})`,
    to_s:      (o, [])      => `spork_str(&${o})`,
    to_i:      (o, [])      => `spork_int(&${o})`,
    to_f:      (o, [])      => `spork_float(&${o})`,
  };

  const fn_ = METHODS[method];
  if (fn_) return fn_(obj, args);

  // Método no reconocido en METHODS → antes de caer al fallback de
  // spork_prop+spork_call (que trata el nombre como una PROPIEDAD, no un
  // método — por eso english.intersection(spanish) daba "cannot find
  // value 'intersection' in this scope": intersection NUNCA es una
  // variable, solo existe en RUST_PRELUDE_MAP), reintentar como llamada
  // LIBRE con el objeto como primer argumento. Mismo bug, mismo mecanismo
  // de arreglo que ya tiene emitter_core.ts/JS (ctx.preludeFns +
  // NATIVE_METHOD_NAMES) — aquí sin lista de exclusión porque Any
  // es un tipo propio (ver runtime.rs) sin métodos inherentes llamados
  // fill/max/min/sorted que pudieran colisionar como sí pasa con los
  // tipos nativos de Kotlin/JVM. Si el nombre tampoco existe en
  // RUST_PRELUDE_MAP, se sigue cayendo al mismo fallback de siempre más
  // abajo — sin regresión posible para un nombre que no existe en ningún
  // lado. Bug real detectado con set.spk (english.intersection(spanish)).
  // Builtins de sistema/proceso: son funciones libres (run(exe, args), exec, ps_*, hostname…), NO métodos de un valor.
  // Sin esta exclusión `gui.run()` / `obj.run()` se reescribía como spork_run(&gui, &[]) y lanzaba un proceso en vez de llamar al campo-función.
  const NO_METHOD_UFCS = new Set(['run','run_args','run_lines','exec','hostname','whoami','my_ip','today',
    'ps_list','ps_start','ps_kill','ps_output','ps_wait','ps_exists_q','ping_q','port_open_q','service_q','dns_resolve']);
  if (RUST_PRELUDE_MAP[method] && !NO_METHOD_UFCS.has(method)) {
    return RUST_PRELUDE_MAP[method]([obj, ...args]);
  }

  // Julia-style dispatch: p.distancia(q) → distancia(p.clone(), q)
  // Si el método es una función libre definida por el usuario, llamarla
  // directamente con el objeto como primer argumento.
  // Solo si la aridad cuadra (receptor + args == params) y no es variadica:
  // si no, es un campo-funcion de un hash (app.state("x", 1) con
  // fn state(name, initial) -> E0061 "takes 2 but 3 supplied").
  if (ctx.userFns.has(method) && !ctx.vecFuncs.has(method) &&
      (ctx.userFnParams.get(method) ?? args.length + 1) === args.length + 1) {
    const recv = obj.endsWith('.clone()') ? obj : `${obj}.clone()`;
    return `${method}(${[recv, ...args].join(', ')})`;
  }

  const isUserObj = !obj.startsWith('Any') && !obj.startsWith('spork_');
  if (isUserObj) {
    const argList = args.length ? args.join(', ') : '';
    const varTypes: Map<string, string> = (ctx as any).__varTypes ?? new Map();
    const objBase = obj.replace(/\.clone\(\)$/, '');
    const knownClass = varTypes.get(objBase);
    return `spork_call(&spork_prop(&${obj}, "${method}"), vec![${args.map(cloneArg).join(', ')}])`;
  }
  return `spork_call(&spork_prop(&${obj}, "${method}"), vec![${args.map(cloneArg).join(', ')}])`;
}

export const RUST_PRELUDE_MAP: Record<string, (args: string[]) => string> = {
  print:       (args) => `{ spork_print(vec![${args.map(cloneArg).join(', ')}]); Any::Nil }`,
  write:       (args) => `{ spork_write(vec![${args.map(cloneArg).join(', ')}]); Any::Nil }`,
  write_:      (args) => `{ spork_write(vec![${args.map(cloneArg).join(', ')}]); Any::Nil }`,
  puts:        (args) => `{ spork_print(vec![${args.map(cloneArg).join(', ')}]); Any::Nil }`,
  printn:      (args) => `{ spork_print(vec![${args.map(cloneArg).join(', ')}]); Any::Nil }`,
  pp:          ([a])  => `{ spork_pp(vec![${cloneArg(a)}]); Any::Nil }`,
  warn:        ([a])  => `{ spork_warn(vec![${cloneArg(a)}]); Any::Nil }`,
  print_err:   ([a])  => `{ spork_print_err(vec![${cloneArg(a)}]); Any::Nil }`,
  input:       (args) => `spork_input(vec![${args.map(cloneArg).join(', ')}])`,
  raise:       ([a])  => `spork_raise(vec![${cloneArg(a)}])`,
  download:         ([url, path]) => `spork_download(&${url}, &${path})`,
  http_get:         ([url])       => `spork_http_get(&${url})`,
  http_post:        ([url, body]) => `spork_http_post(&${url}, &${body ?? 'Any::Nil'})`,
  http_head:        ([url])       => `spork_http_head(&${url})`,
  fetch_json:       ([url])       => `spork_fetch_json(&${url})`,
  fetch_encoding:   ([url, enc])  => `spork_fetch_encoding(&${url}, &${enc ?? 'Any::Str("UTF-8".to_string())'})`,
  fetch_auto:       ([url])       => `spork_fetch_encoding(&${url}, &Any::Str("auto".to_string()))`,
  fetch_all:        ([urls])      => `spork_fetch_all(&${urls})`,
  fetch_all_json:   ([urls])      => `spork_fetch_all_json(&${urls})`,
  fetch_all_encoding: ([urls, enc]) => `spork_fetch_all_encoding(&${urls}, &${enc ?? 'Any::Str("UTF-8".to_string())'})`,

  xml_tag:          ([text, tag]) => `spork_xml_tag(&${text}, &${tag})`,
  xml_section:      ([text, tag]) => `spork_xml_section(&${text}, &${tag})`,

  int:         ([a])  => `spork_int(&${a})`,
  bigint:      ([a])  => `spork_bigint(&${a})`,
  int64:       ([a])  => `spork_int64(&${a})`,
  long:        ([a])  => `spork_long(&${a})`,
  float:       ([a])  => `spork_float(&${a})`,
  str:         ([a])  => `spork_str(&${a})`,
  bool:        ([a])  => `spork_bool_cast(&${a})`,
  array:       ([a])  => `spork_array_cast(&${a})`,

  type:        ([a])  => `spork_type_of(&${a})`,
  type_of:     ([a])  => `spork_type_of(&${a})`,
  len:         ([a])  => `spork_len(&${a})`,
  length:      ([a])  => `spork_len(&${a})`,
  nil_q:       ([a])  => `spork_nil_q(&${a})`,
  not_nil_q:   ([a])  => `Any::Bool(!matches!(&${a}, Any::Nil))`,
  defined_q:   ([a])  => `Any::Bool(!matches!(&${a}, Any::Nil))`,
  empty_q:     ([a])  => `spork_empty_q(&${a})`,
  is_str_q:    ([a])  => `spork_is_str_q(&${a})`,
  is_int_q:    ([a])  => `spork_is_int_q(&${a})`,
  is_array_q:  ([a])  => `spork_is_array_q(&${a})`,
  is_hash_q:   ([a])  => `spork_is_hash_q(&${a})`,
  is_bool_q:   ([a])  => `spork_is_bool_q(&${a})`,

  upcase:      ([a])     => `spork_upcase(&${a})`,
  downcase:    ([a])     => `spork_downcase(&${a})`,
  to_upper:    ([a])     => `spork_upcase(&${a})`,
  to_lower:    ([a])     => `spork_downcase(&${a})`,
  strip:       ([a])     => `spork_strip(&${a})`,
  gsub:        (args)     => `spork_gsub(vec![${args.map(cloneArg).join(', ')}])`,
  sub:         (args)     => `spork_str_sub(vec![${args.map(cloneArg).join(', ')}])`,
  scan:        ([s,p])    => `spork_scan(&${s}, &${p})`,
  match_q:     ([s,p])    => `spork_match_q(&${s}, &${p})`,
  chomp:       ([a])     => `spork_trim_end(&${a})`,
  trim_start:  ([a])     => `spork_trim_start(&${a})`,
  trim_end:    ([a])     => `spork_trim_end(&${a})`,
  chars:       ([a])     => `spork_chars(&${a})`,
  lines:       ([a])     => `spork_lines(&${a})`,
  split:       ([a,b])   => b === undefined ? `spork_split_ws(&${a})` : `spork_split(&${a}, &${b})`,
  replace:     ([a,b,c]) => `spork_replace(&${a}, &${b}, &${c})`,
  include_q:   ([a,b])   => `spork_include_q(&${a}, &${b})`,
  contains:    ([a,b])   => `spork_include_q(&${a}, &${b})`,
  starts_q:    ([a,b])   => `spork_starts_q(&${a}, &${b})`,
  starts_with: ([a,b])   => `spork_starts_q(&${a}, &${b})`,
  ends_q:      ([a,b])   => `spork_ends_q(&${a}, &${b})`,
  ends_with:   ([a,b])   => `spork_ends_q(&${a}, &${b})`,
  index_of:    ([a,b])   => `spork_index_of(&${a}, &${b})`,
  repeat:      ([a,n])   => `spork_repeat(&${a}, &${n})`,
  pad_left:    ([a,n])   => `spork_pad_left(&${a}, &${n})`,
  pad_right:   ([a,n])   => `spork_pad_right(&${a}, &${n})`,
  substring:   ([a,b,c]) => c ? `spork_substring(&${a}, &${b}, Some(&${c}))` : `spork_substring(&${a}, &${b}, None)`,
  slice:       ([a,b,c]) => `spork_slice_any(&${a}, &${b ?? 'Any::Num(0.0)'}, ${c ? `Some(&${c})` : 'None'})`,   // array (copia, índices como JS) o texto; xs.slice() sin argumentos = copia
  reverse:     ([a])     => `spork_reverse(&${a})`,
  to_hex:      ([a])     => `spork_to_hex(&${a})`,
  from_hex:    ([a])     => `spork_from_hex(&${a})`,
  unichr:      ([a])     => `spork_unichr(&${a})`,

  push:        ([a,b])   => `spork_push(&${a}, ${b}.clone())`,
  pop:         ([a])     => `spork_pop(&${a})`,
  shift:       ([a])     => `spork_shift(&${a})`,
  unshift:     ([a,b])   => `spork_unshift(&${a}, ${b})`,
  first:       ([a])     => `spork_first(&${a})`,
  last:        ([a])     => `spork_last(&${a})`,
  join:        ([a,b])   => `spork_join(&${a}, &${b ?? 'Any::Str("".to_string())'})`,
  uniq:        ([a])     => `spork_uniq(&${a})`,
  sort:        ([a])     => `spork_sort(&${a})`,
  sort_by:     ([a,f])   => `spork_sort_by(&${a}, &${f})`,
  reverse_a:   ([a])     => `spork_reverse(&${a})`,
  flat:        ([a])     => `spork_flatten(&${a})`,
  flatten:     ([a])     => `spork_flatten(&${a})`,
  compact:     ([a])     => `spork_compact(&${a})`,
  take:        ([a,n])   => `spork_take(&${a}, &${n})`,
  drop:        ([a,n])   => `spork_drop(&${a}, &${n})`,
  sum:         ([a])     => `spork_sum(&${a})`,
  zip_hash:    ([a,b])   => `spork_zip_hash(&${a}, &${b})`,
  product:     ([a])     => `spork_product(&${a})`,
  mean:        ([a])     => `spork_mean(&${a})`,
  min_a:       ([a])     => `spork_min_a(&${a})`,
  max_a:       ([a])     => `spork_max_a(&${a})`,
  zip:         ([a,b])   => `spork_zip(&${a}, &${b})`,
  sample:      ([a])     => `spork_sample(&${a})`,
  shuffle:     ([a])     => `spork_shuffle(&${a})`,
  map:         ([a,f])   => `spork_map(&${a}, &${f})`,
  filter:      ([a,f])   => `spork_filter(&${a}, &${f})`,
  reduce:      ([a,f,i]) => i ? `spork_reduce(&${a}, &${f}, Some(${i}))` : `spork_reduce(&${a}, &${f}, None)`,
  // each(valor, bloque) — estilo Ruby: el bloque es solo efecto secundario y
  // SIEMPRE debe devolver el valor original (mismo patrón que spork_tap, que
  // sí lo hace bien). Antes se descartaba el resultado y se forzaba
  // Any::Nil — bug detectado con prelude_pipeline.spk ("each orig"
  // obtenía null). Se liga `a` a una variable local para no evaluarlo dos
  // veces (si viniera de una expresión con efectos, como un pipe encadenado).
  each:        ([a,f])   => `{ let __v = ${a}; spork_each(&__v, &${f}); __v }`,
  find:        ([a,f])   => `spork_find(&${a}, &${f})`,
  any_q:       ([a,f])   => `spork_any_q(&${a}, &${f})`,
  all_q:       ([a,f])   => `spork_all_q(&${a}, &${f})`,
  none_q:      ([a,f])   => `spork_none_q(&${a}, &${f})`,
  count:       ([a,f])   => f ? `spork_count(&${a}, Some(&${f}))` : `spork_count(&${a}, None)`,
  flat_map:    ([a,f])   => `spork_flat_map(&${a}, &${f})`,
  group_by:    ([a,f])   => `spork_group_by(&${a}, &${f})`,
  reject:      ([a,f])   => `spork_reject(&${a}, &${f})`,
  pluck:       ([a,k])   => `spork_pluck(&${a}, &${k})`,
  sum_by:      ([a,f])   => `spork_sum_by(&${a}, &${f})`,
  min_by:      ([a,f])   => `spork_min_by(&${a}, &${f})`,
  max_by:      ([a,f])   => `spork_max_by(&${a}, &${f})`,
  sort_by_key: ([a,f])   => `spork_sort_by(&${a}, &${f})`,
  zip_with:    ([a,b,f]) => `spork_zip_with(&${a}, &${b}, &${f})`,
  partition:   ([a,f])   => `spork_partition(&${a}, &${f})`,
  chunk:       ([a,n])   => `spork_chunk(&${a}, &${n})`,
  frequencies: ([a])     => `spork_frequencies(&${a})`,
  tally:       ([a])     => `spork_tally(&${a})`,
  count_by:    ([a,f])   => `spork_count_by(&${a}, &${f})`,
  find_index:  ([a,f])   => `spork_find_index(&${a}, &${f})`,
  index_of_q:  ([a,f])   => `spork_index_of_q(&${a}, &${f})`,
  average:     ([a])     => `spork_average(&${a})`,
  average_by:  ([a,f])   => `spork_average_by(&${a}, &${f})`,
  sliding:     ([a,n])   => `spork_sliding(&${a}, &${n})`,
  flat_map_deep:([a,f])  => `spork_flat_map_deep(&${a}, &${f})`,
  to_pairs:    ([a])     => `spork_to_pairs(&${a})`,
  from_pairs:  ([a])     => `spork_from_pairs(&${a})`,
  tap:         ([a,f])   => `spork_tap(&${a}, &${f})`,
  intersec:    ([a,b])   => `spork_intersection(&${a}, &${b})`,
  intersection:([a,b])   => `spork_intersection(&${a}, &${b})`,
  union:       ([a,b])   => `spork_union(&${a}, &${b})`,
  difference:  ([a,b])   => `spork_difference(&${a}, &${b})`,
  fill:        ([n,v])   => `spork_fill(&${n}, &${v})`,
  rotate:      ([a,n])   => `spork_rotate(&${a}, &${n})`,

  keys:        ([a])     => `spork_keys(&${a})`,
  select_keys: (args)     => `spork_select_keys(vec![${args.map(cloneArg).join(', ')}])`,
  reject_keys: (args)     => `spork_reject_keys(vec![${args.map(cloneArg).join(', ')}])`,
  values:      ([a])     => `spork_values(&${a})`,
  has_key_q:   ([a,k])   => `spork_has_key_q(&${a}, &${k})`,
  merge:       ([a,b])   => `spork_merge(&${a}, &${b})`,
  delete:      ([a,k])   => `spork_delete_key(&${a}, &${k})`,
  to_a:        ([a])     => `spork_to_a(&${a})`,
  invert:      ([a])     => `spork_invert(&${a})`,
  map_values:  ([a,f])   => `spork_map_values(&${a}, &${f})`,

  abs:         ([a])     => `spork_abs(&${a})`,
  sqrt:        ([a])     => `spork_sqrt(&${a})`,
  ceil:        ([a])     => `spork_ceil(&${a})`,
  floor:       ([a])     => `spork_floor(&${a})`,
  truncate:    ([a])     => `Any::Num(spork_to_num(&${a}).trunc())`,
  round:       ([a,d])   => d ? `spork_round(&${a}, Some(&${d}))` : `spork_round(&${a}, None)`,
  sin:         ([a])     => `spork_sin(&${a})`,
  cos:         ([a])     => `spork_cos(&${a})`,
  tan:         ([a])     => `spork_tan(&${a})`,
  asin:        ([a])     => `spork_asin(&${a})`,
  acos:        ([a])     => `spork_acos(&${a})`,
  atan:        ([a])     => `spork_atan(&${a})`,
  atan2:       ([a,b])   => `spork_atan2(&${a}, &${b})`,
  log:         ([a,b])   => b ? `spork_log(&${a}, Some(&${b}))` : `spork_log(&${a}, None)`,
  log10:       ([a])     => `spork_log10(&${a})`,
  exp:         ([a])     => `spork_exp(&${a})`,
  pow:         ([a,b])   => `spork_pow_fn(&${a}, &${b})`,
  clamp:       ([a,b,c]) => `spork_clamp(&${a}, &${b}, &${c})`,
  gcd:         ([a,b])   => `spork_gcd(&${a}, &${b})`,
  lcm:         ([a,b])   => `spork_lcm(&${a}, &${b})`,
  sign:        ([a])     => `spork_sign(&${a})`,
  cbrt:        ([a])     => `spork_cbrt(&${a})`,
  deg_to_rad:  ([a])     => `spork_deg_to_rad(&${a})`,
  rad_to_deg:  ([a])     => `spork_rad_to_deg(&${a})`,
  divmod:      ([a,b])   => `spork_divmod(&${a}, &${b})`,
  even_q:      ([a])     => `spork_even_q(&${a})`,
  odd_q:       ([a])     => `spork_odd_q(&${a})`,
  mod:         ([a,b])   => `spork_mod(&${a}, &${b})`,
  max:    (args) => args.length === 1
    ? `spork_max_a(&${args[0]})`
    : `spork_max_n(vec![${args.join(', ')}])`,
  min:    (args) => args.length === 1
    ? `spork_min_a(&${args[0]})`
    : `spork_min_n(vec![${args.join(', ')}])`,
  is_prime:    ([a])     => `spork_is_prime(&${a})`,

  mat_new:     ([r,c,fill]) => fill
    ? `spork_mat_new(&${r}, &${c}, Some(&${fill}))`
    : `spork_mat_new(&${r}, &${c}, None)`,
  mat_get:     ([m,i,j])    => `spork_nmat_get(&${m}, &${i}, &${j})`,
  mat_set:     ([m,i,j,v])  => `spork_nmat_set(&${m}, &${i}, &${j}, &${v})`,
  mat_add:     ([a,b])      => `spork_mat_add(&${a}, &${b})`,
  mat_sub:     ([a,b])      => `spork_mat_sub(&${a}, &${b})`,
  mat_mul:     ([a,b])      => `spork_mat_mul(&${a}, &${b})`,
  mat_scale:   ([m,k])      => `spork_mat_scale(&${m}, &${k})`,
  mat_t:       ([m])        => `spork_mat_t(&${m})`,
  mat_rows:    ([m])        => `spork_mat_rows(&${m})`,
  mat_cols:    ([m])        => `spork_mat_cols(&${m})`,
  mat_eye:     ([n])        => `spork_mat_eye(&${n})`,
  mat_trace:   ([m])        => `spork_mat_trace(&${m})`,
  mat_print:   ([m])        => `{ spork_mat_print(&${m}); Any::Nil }`,
  mat_eq:      ([a,b])      => `spork_mat_eq(&${a}, &${b})`,

  // ── Bitwise (band/bor/bxor/shl/shr ya existen en runtime.rs) ────────────────
  bit_and: ([a,b]) => `spork_band(&${a}, &${b})`,
  bit_or:  ([a,b]) => `spork_bor(&${a}, &${b})`,
  bit_xor: ([a,b]) => `spork_bxor(&${a}, &${b})`,
  bit_not: ([a])   => `spork_bit_not(&${a})`,
  shl:     ([a,b]) => `spork_shl(&${a}, &${b})`,
  shr:     ([a,b]) => `spork_shr(&${a}, &${b})`,

  // ── Predicados numéricos ─────────────────────────────────────────────────────
  is_nan_q:    ([a]) => `spork_is_nan_q(&${a})`,
  is_inf_q:    ([a]) => `spork_is_inf_q(&${a})`,
  is_finite_q: ([a]) => `spork_is_finite_q(&${a})`,
  is_nil:      ([a]) => `spork_is_nil(&${a})`,

  // ── Array utils ──────────────────────────────────────────────────────────────
  size:  ([a])   => `spork_size(&${a})`,
  index: ([a,b]) => `spork_arr_index_of(&${a}, &${b})`,
  sorted: (args) => `spork_sorted(&[${args.join(', ')}])`,
  list:   (args) => args.length ? `spork_list(Some(&${args[0]}))` : `spork_list(None)`,

  // ── Hash utils ───────────────────────────────────────────────────────────────
  pick:           (args) => `spork_pick(&${args[0]}, &[${args.slice(1).join(', ')}])`,
  omit:           (args) => `spork_omit(&${args[0]}, &[${args.slice(1).join(', ')}])`,
  assoc:          ([a,b,c]) => `spork_assoc(&${a}, &${b}, &${c})`,
  dissoc:         ([a,b])   => `spork_dissoc(&${a}, &${b})`,
  merge_b:        ([a,b])   => `spork_merge_b(&${a}, &${b})`,
  deep_merge:     ([a,b])   => `spork_deep_merge(&${a}, &${b})`,
  transform_keys: ([a,b])   => `spork_transform_keys(&${a}, &${b})`,
  rename_key:     ([a,b,c]) => `spork_rename_key(&${a}, &${b}, &${c})`,
  deep_get:       ([a,b])   => `spork_deep_get(&${a}, &${b})`,
  deep_set:       ([a,b,c]) => `spork_deep_set(&${a}, &${b}, &${c})`,
  from_json_ht:   ([a])     => `spork_from_json_ht(&${a})`,

  // ── Strings adicionales ──────────────────────────────────────────────────────
  center:       ([a,n]) => `spork_center(&${a}, &${n})`,
  count_substr: ([a,b]) => `spork_count_substr(&${a}, &${b})`,
  word_wrap:    ([a,n]) => `spork_word_wrap(&${a}, &${n})`,
  format:  (args) => `spork_format(&${args[0]}, &[${args.slice(1).join(', ')}])`,
  sprintf: (args) => `spork_sprintf(&${args[0]}, &[${args.slice(1).map(a => RS_NATIVE_OPT ? cloneArg(a) : a).join(', ')}])`,

  // ── Debug / consola ──────────────────────────────────────────────────────────
  debug:   ([a]) => `{ spork_debug(&${a}); Any::Nil }`,
  verbose: ([a]) => `{ spork_verbose(&${a}); Any::Nil }`,
  cls:     ([])  => `{ spork_cls(); Any::Nil }`,

  // ── Closures de orden superior (requieren Any::Func) ─────────────────
  call:    (args) => `spork_call(&${args[0]}, vec![${args.slice(1).join(', ')}])`,
  invoke:  (args) => `spork_invoke(&${args[0]}, vec![${args.slice(1).join(', ')}])`,
  partial: (args) => `spork_partial(${args[0]}.clone(), vec![${args.slice(1).join(', ')}])`,
  compose: (args) => `spork_compose_fns(vec![${args.map(cloneArg).join(', ')}])`,
  pipe:    (args) => `spork_pipe_fns(vec![${args.map(cloneArg).join(', ')}])`,

  // ── each_with_index / each_slice / group_by_key / reduce_compat ─────────────
  each_with_index: ([a,b])   => `{ spork_each_with_index(&${a}, &${b}); Any::Nil }`,
  each_slice:      ([a,n,b]) => `{ spork_each_slice(&${a}, &${n}, &${b}); Any::Nil }`,
  group_by_key:    ([a,b])   => `spork_group_by_key(&${a}, &${b})`,
  reduce_compat:   ([a,b,c]) => c
    ? `spork_reduce_compat(&${a}, &${b}, Some(&${c}))`
    : `spork_reduce_compat(&${a}, &${b}, None)`,

  // ── Filesystem adicional ─────────────────────────────────────────────────────
  f_copy:        ([a,b]) => `spork_f_copy(&${a}, &${b})`,
  f_move:        ([a,b]) => `spork_f_move(&${a}, &${b})`,
  f_rename:      ([a,b]) => `spork_f_rename(&${a}, &${b})`,
  f_delete:      ([a])   => `spork_f_delete(&${a})`,
  f_append:      ([a,b]) => `spork_f_append(&${a}, &${b})`,
  deltree:       ([a])   => `spork_deltree(&${a})`,
  dir_exists_q:  ([a])   => `spork_dir_exists_q(&${a})`,
  dir_move_q:    ([a,b]) => `spork_dir_move_q(&${a}, &${b})`,
  file_exists_q: ([a])   => `spork_file_exists(&${a})`,
  dir_list:       ([a])  => `spork_dir_list(&${a})`,
  dir_list_files: ([a])  => `spork_dir_list_files(&${a})`,

  // ── Path utils ───────────────────────────────────────────────────────────────
  path_name:     ([a])   => `spork_path_name(&${a})`,
  path_noextension: ([a]) => `spork_path_name(&${a})`,
  path_exists_q: ([a])   => `spork_path_exists_q(&${a})`,
  path_combine:  (args)  => `spork_path_combine(&[${args.map(cloneArg).join(', ')}])`,
  f_glob:        ([a])   => `spork_f_glob(&${a})`,
  read_csv:      ([a])   => `spork_read_csv(&${a})`,
  write_csv:     ([a,b]) => `spork_write_csv(&${a}, &${b})`,
  sha256:        ([a])   => `spork_sha256(&${a})`,
  sha1:          ([a])   => `spork_sha1(&${a})`,
  md5:           ([a])   => `spork_md5(&${a})`,
  base64_encode: ([a])   => `spork_base64_encode(&${a})`,
  base64_decode: ([a])   => `spork_base64_decode(&${a})`,
  run:           (args)  => `spork_run(&${args[0]}, &[${args.slice(1).map(cloneArg).join(', ')}])`,
  run_args:      ([a,b]) => `spork_run_args(&${a}, &${b})`,
  run_lines:     ([a,b]) => `spork_run_lines(&${a}, &${b ?? 'Any::Array(Rc::new(RefCell::new(vec![])))'})`,
  exec:          ([a])   => `spork_exec(&${a})`,
  today:         ([])    => `spork_today()`,
  date_parse:    ([a])   => `spork_date_parse(&${a})`,
  date_format:   ([a,b]) => `spork_date_format(&${a}, &${b ?? 'Any::Str("medium".to_string())'})`,
  date_add:      ([a,b]) => `spork_date_add(&${a}, &${b})`,
  date_diff:     ([a,b]) => `spork_date_diff(&${a}, &${b})`,
  date_before_q: ([a,b]) => `spork_date_before_q(&${a}, &${b})`,
  date_after_q:  ([a,b]) => `spork_date_after_q(&${a}, &${b})`,
  await_map:     ([a,f]) => `spork_map(&${a}, &${f})`,
  await_filter:  ([a,f]) => `spork_filter(&${a}, &${f})`,
  await_all:     ([a])   => `${a}`,
  read_bytes:    ([a])   => `spork_read_bytes(&${a})`,
  write_bytes:   ([a,b]) => `spork_write_bytes(&${a}, &${b})`,
  whoami:        ([])    => `spork_whoami()`,
  hostname:      ([])    => `spork_hostname()`,
  my_ip:         ([])    => `spork_http_get(&Any::Str("https://api.ipify.org".to_string()))`,
  ping_q:        ([a])   => `spork_ping_q(&${a})`,
  port_open_q:   ([a,b]) => `spork_port_open_q(&${a}, &${b})`,
  dns_resolve:   ([a])   => `spork_dns_resolve(&${a})`,
  ps_exists_q:   ([a])   => `spork_ps_exists_q(&${a})`,
  ps_kill:       ([a])   => `spork_ps_kill(&${a})`,
  ps_list:       ([])    => `spork_ps_list()`,
  ps_start:      ([a])   => `spork_ps_start(&${a})`,
  ps_wait:       ([a])   => `spork_ps_wait(&${a})`,
  ps_output:     ([a])   => `spork_exec(&${a})`,
  service_q:     ([a])   => `spork_service_q(&${a})`,

  path_join:     ([a,b]) => `spork_path_join(&${a}, &${b})`,
  path_dir:      ([a])   => `spork_path_dir(&${a})`,
  path_base:     ([a])   => `spork_path_base(&${a})`,
  path_ext:      ([a])   => `spork_path_ext(&${a})`,
  path_extension:([a])   => `spork_path_ext(&${a})`,
  path_stem:     ([a])   => `spork_path_stem(&${a})`,
  path_abs:      ([a])   => `spork_path_abs(&${a})`,
  path_absolute: ([a])   => `spork_path_abs(&${a})`,
  path_relative: ([a,b]) => `spork_path_relative(&${a}, &${b})`,
  cd:            ([a])   => `spork_cd(&${a})`,
  script_dir:    ([])    => `spork_script_dir()`,

  // ── Sistema / proceso ──────────────────────────────────────────────────────
  // Antes ninguno de estos cuatro existía en el mapa: caían al fallback
  // genérico de "esto debe ser una variable que guarda una función"
  // (spork_call(&env, ...)) y fallaban con "cannot find value" porque esa
  // variable nunca existió.
  env:        ([a])   => `spork_env(&${a})`,
  which:      ([a])   => `spork_which(&${a})`,
  temp_file:  ([a,b]) => `spork_temp_file(&${a}, &${b})`,
  platform:   ([])    => `spork_platform()`,

  complex:     ([r,i])      => `spork_complex(&${r}, &${i})`,
  cpow:        ([base,exp]) => `spork_cpow(&${base}, &${exp})`,
  conj:        ([c])        => `spork_conj(&${c})`,
  phase:       ([c])        => `spork_phase(&${c})`,
  magnitude:   ([c])        => `spork_magnitude(&${c})`,
  fmt_c:       ([c])        => `spork_fmt_c(&${c})`,

  PI:          ([])      => `Any::Num(std::f64::consts::PI)`,
  TAU:         ([])      => `Any::Num(std::f64::consts::TAU)`,
  INF:         ([])      => `Any::Num(f64::INFINITY)`,
  NAN:         ([])      => `Any::Num(f64::NAN)`,
  E:           ([])      => `Any::Num(std::f64::consts::E)`,

  times: ([n, f]) => `spork_times(&${n}, &${f})`,

  f_read:      ([a])     => `spork_f_read(&${a})`,
  f_write:     ([a,b])   => `spork_f_write(&${a}, &${b})`,
  f_exists_q:  ([a])     => `spork_f_exists_q(&${a})`,
  f_lines:     ([a])     => `spork_f_lines(&${a})`,
  mkdir:       ([a])     => `spork_mkdir(&${a})`,
  pwd:         ([])      => `spork_pwd()`,
  ls:          ([a])     => `spork_ls(&${a ?? 'Any::Str(".".to_string())'})`,
  dir:         ([a])     => `spork_ls(&${a ?? 'Any::Str(".".to_string())'})`,

  now:         ([])      => `spork_now()`,
  timestamp:   ([])      => `spork_timestamp()`,
  year:        ([])      => `spork_year()`,
  month:       ([])      => `spork_month()`,
  day:         ([])      => `spork_day()`,
  hour:        ([])      => `spork_hour()`,
  minute:      ([])      => `spork_minute()`,
  second:      ([])      => `spork_second()`,
  date:        ([])      => `spork_date()`,
  time:        ([])      => `spork_time()`,
  exitp:       ([a])     => `{ std::process::exit(${a ? `spork_to_num(&${a}) as i32` : '0'}); #[allow(unreachable_code)] Any::Nil }`,
  exit:        ([a])     => `{ std::process::exit(${a ? `spork_to_num(&${a}) as i32` : '0'}); #[allow(unreachable_code)] Any::Nil }`,

  // ── WASI / sistema ────────────────────────────────────────────────────────
  sys_args:    ([])      => `spork_sys_args()`,
  stdin_read:  ([])      => `spork_stdin_read()`,
  file_read:   ([a])     => `spork_file_read(&${a})`,
  file_write:  ([a, b])  => `spork_file_write(&${a}, &${b})`,
  file_exists: ([a])     => `spork_file_exists(&${a})`,
  sleep:       ([a])     => `{ spork_sleep(&${a}); Any::Nil }`,

  // ── spkui native bridge (spk.* es solo top-level; estos son invocables
  //    desde cualquier función, incluso anidada) ──────────────────────────
  spkui_bridge_start:    ([a]) => `spork_spkui_bridge_start(&${a})`,
  spkui_bridge_push_sse: ([a]) => `spork_spkui_bridge_push_sse(&${a})`,
  spkui_bridge_poll:     ([])  => `spork_spkui_bridge_poll()`,

  // spawn() plano — spk.spawn solo funciona a nivel top-level; esta versión
  // sirve dentro de run()/funciones anidadas. Misma forma (wait/exited) que
  // el codegen inline de spk.spawn más arriba.
  spawn: ([arrCode]) => [
    `{`,
    `    let __spawn_argv: Vec<String> = spork_to_vec(&${arrCode}).iter().map(spork_to_str).collect();`,
    `    let mut __spawn_cmd = std::process::Command::new(__spawn_argv.get(0).cloned().unwrap_or_default());`,
    `    if __spawn_argv.len() > 1 { __spawn_cmd.args(&__spawn_argv[1..]); }`,
    `    let __dll_done = spork_spkui_dll_spawn(&__spawn_argv); let __dll_b = __dll_done.clone(); let __dll_w = __dll_done.clone();`,
    `    let __spawn_child  = std::rc::Rc::new(std::cell::RefCell::new(if __dll_done.is_some() { None } else { __spawn_cmd.spawn().ok() }));`,
    `    let __spawn_child2 = __spawn_child.clone();`,
    `    let __spawn_child3 = __spawn_child.clone();`,
    `    let __spawn_done   = std::rc::Rc::new(std::cell::RefCell::new(false));`,
    `    let __spawn_done2  = __spawn_done.clone();`,
    `    let mut __m = SporkHash::new();`,
    `    __m.insert("wait".to_string(), Any::Func(Rc::new(RefCell::new(`,
    `        move |_a: Vec<Any>| -> Any {`,
    `            if let Some(d) = &__dll_w { while !d.load(std::sync::atomic::Ordering::SeqCst) { std::thread::sleep(std::time::Duration::from_millis(20)); } }`,
    `            if let Some(mut __c) = __spawn_child2.borrow_mut().take() { let _ = __c.wait(); }`,
    `            *__spawn_done.borrow_mut() = true;`,
    `            Any::Nil`,
    `        }`,
    `    ))));`,
    `    __m.insert("exited".to_string(), Any::Func(Rc::new(RefCell::new(`,
    `        move |_a: Vec<Any>| -> Any {`,
    `            if let Some(d) = &__dll_b { return Any::Bool(d.load(std::sync::atomic::Ordering::SeqCst)); }`,
    `            if *__spawn_done2.borrow() { return Any::Bool(true); }`,
    `            let mut __b = __spawn_child3.borrow_mut();`,
    `            let __r = match __b.as_mut() {`,
    `                Some(__c) => match __c.try_wait() {`,
    `                    Ok(Some(_)) => true,`,
    `                    Ok(None) => false,`,
    `                    Err(_) => true,`,
    `                },`,
    `                None => true,`,
    `            };`,
    `            if __r { *__spawn_done2.borrow_mut() = true; }`,
    `            Any::Bool(__r)`,
    `        }`,
    `    ))));`,
    `    Any::Hash(Rc::new(RefCell::new(__m)))`,
    `}`,
  ].join('\n'),

  rand:        (args)     => {
    if (args.length > 1) {
      const [minE, maxE] = args;
      const span = `spork_add(spork_sub(&${maxE}, &${minE}).clone(), Any::Num(1_f64).clone())`;
      return `spork_add(${minE}.clone(), spork_rand_int(&(${span})).clone())`;
    }
    const [a] = args;
    return a ? `spork_rand_int(&${a})` : `spork_rand()`;
  },

  to_json:     ([a])     => `spork_to_json(&${a})`,
  from_json:   ([a])     => `spork_parse_json(&${a})`,
  write_json:  ([path, data]) => `spork_write_json(&${path}, &${data})`,
  read_json:   ([path])       => `spork_read_json(&${path})`,
  to_csv:      ([a])     => `spork_to_csv(&${a})`,
  from_csv:    ([a])     => `spork_from_csv(&${a})`,

  id:          ([a])     => a,
  dig:    (args) => {
    if (args.length === 0) return 'Any::Nil';
    return args.slice(1).reduce(
      (acc, k) => `{ let __d = &${acc}; if matches!(__d, Any::Nil) { Any::Nil } else { spork_index(__d, &Any::Str(spork_to_str(&${k}))) } }`,
      args[0]
    );
  },
  range: (args) => {
    if (args.length === 1)
      return `spork_range(&Any::Num(0.0), &${args[0]}, false)`;
    if (args.length === 2)
      return `spork_range(&${args[0]}, &${args[1]}, false)`;
    return `spork_range_step(&${args[0]}, &${args[1]}, &${args[2]})`;
  },

  // ── spk.* como funciones directas (fallback si llegan sin isMethod) ─────────
  'spk.read':   ([a])    => `spork_f_read(&${a})`,
  'spk.write':  ([a, b]) => `spork_f_write(&${a}, &${b})`,
  'spk.append': ([a, b]) => `spork_f_append(&${a}, &${b})`,
  'spk.sleep':  ([a])    => `{ std::thread::sleep(std::time::Duration::from_millis(spork_to_num(&${a}) as u64)); Any::Nil }`,
  'spk.exit':   ([a])    => `{ std::process::exit(spork_to_num(&${a}) as i32); #[allow(unreachable_code)] Any::Nil }`,
  'spk.env':    ([a])    => `Any::Str(std::env::var(spork_to_str(&${a})).unwrap_or_default())`,
  'spk.args':   ()       => `Any::Array(Rc::new(RefCell::new(std::env::args().skip(1).map(Any::Str).collect())))`,
};

/** Devuelve true si el nodo (o árbol de ifs) garantiza un return en todo camino */
function alwaysReturns(node: any): boolean {
  if (!node) return false;
  if (node.type === 'Return') return true;
  if (node.type === 'IfStatement') {
    if (!node.alternate?.length) return false;
    const consReturns = node.consequent?.length > 0 && alwaysReturns(node.consequent[node.consequent.length - 1]);
    const altReturns  = alwaysReturns(node.alternate[node.alternate.length - 1]);
    return consReturns && altReturns;
  }
  return false;
}

function bodyAlwaysReturns(stmts: any[]): boolean {
  if (!stmts?.length) return false;
  return alwaysReturns(stmts[stmts.length - 1]);
}

/** Variables de una función (parámetros o locales) que se REASIGNAN dentro de una lambda/bloque anidado. Esa closure no puede mutar la
 *  variable de la función (captura por `move`), así que estas variables se guardan en un Rc<RefCell> (`x__c`) compartido por ambas. */
function computeCellVars(fn: any): Set<string> {
  const paramNames = new Set<string>((fn.params ?? []).map((q: any) => typeof q === 'string' ? q : q?.name));
  const mutInLam = new Set<string>(), outside = new Set<string>(), bad = new Set<string>(), lamParams = new Set<string>();
  const walk = (x: any, inLam: boolean): void => {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(v => walk(v, inLam)); return; }
    const t = x.type;
    if (t === 'FunctionDef' || t === 'AsyncFunctionDef') return;   // otra función: sus variables son suyas
    const isLam = t === 'Lambda' || t === 'FunctionExpr' || t === 'Block';
    if (isLam) for (const q of (x.params ?? [])) lamParams.add(typeof q === 'string' ? q : q?.name);
    const lam = inLam || isLam;
    if ((t === 'Assign' || t === 'TypedAssign' || t === 'CompoundAssign' || t === 'LocalVar') && typeof x.name === 'string') {
      (lam ? mutInLam : outside).add(x.name);
    } else if (t === 'ForLoop' && typeof x.var === 'string') bad.add(x.var);
    else if (t === 'DestructureAssign') (x.names ?? []).forEach((nm: any) => { if (typeof nm === 'string') bad.add(nm); });
    else if (t === 'PrefixIncDec' && x.argument?.name) bad.add(x.argument.name);
    else if (t === 'BeginRescue' && x.rescueVar) bad.add(x.rescueVar);
    for (const k in x) if (k !== 'type' && k !== 'line' && !k.startsWith('__')) walk(x[k], lam);
  };
  walk(fn.body ?? [], false);
  const out = new Set<string>();
  for (const v of mutInLam) if ((paramNames.has(v) || outside.has(v)) && !bad.has(v) && !lamParams.has(v) && v !== '_' && v !== 'self') out.add(v);
  return out;
}

/** `x = valor` sobre una variable-celda (ver computeCellVars): el valor se evalúa antes de pedir el borrow_mut. */
function emitCellAssign(name: string, valueNode: any, ctx: RustCtx, depth: number, pad: string): string {
  const val = cloneArg(stripOuterIfParens(emitExpr(valueNode, ctx, depth)));
  return `${pad}{ let __cv = ${val}; *${rustIdent(name)}__c.borrow_mut() = __cv; }`;
}

/** Nombres de variables-celda que una lambda/función anidada usa (leídas o asignadas): hay que clonar su Rc antes del `move`. */
function cellRefsIn(body: any, ctx: RustCtx): string[] {
  const seen = new Set<string>();
  (function w(x: any) {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(w); return; }
    if (x.type === 'Identifier' && ctx.cellVars.has(x.name)) seen.add(x.name);
    if ((x.type === 'Assign' || x.type === 'TypedAssign' || x.type === 'CompoundAssign' || x.type === 'LocalVar') && ctx.cellVars.has(x.name)) seen.add(x.name);
    if ((x.type === 'Call' || x.type === 'MethodCall') && typeof x.name === 'string' && ctx.cellVars.has(x.name)) seen.add(x.name);
    for (const k in x) if (k !== 'type' && k !== 'line') w(x[k]);
  })(body);
  return [...seen];
}

function emitFunctionDef(n: any, ctx: RustCtx, depth = 0): string {
  const isAsync  = n.type === 'AsyncFunctionDef';
  if (!isAsync && ctx.numCode.has(n.name)) { ctx.userFns.add(n.name); return ctx.numCode.get(n.name)!; }   // función puramente numérica (rs_numemit)
  if (isAsync) {
    ctx.usesAsync = true;
    ctx.requiredCrates.add('tokio');
  }
  const hasMemo  = (n.decorators ?? []).includes('@memo');
  if (isAsync && hasMemo) {
    ctx.warnings.push(`@memo + async en '${n.name}': la memoización se ignora para funciones async (por ahora). Se emite 'async fn' sin caché.`);
  }
  const fnParams = (n.params ?? []) as ParamDef[];
  const retAnnot = n.returnType as string | null | undefined;
  const typed    = isFullyTyped(fnParams, retAnnot, ctx);
  if (ctx.strictMode && !typed) {
    const missingParams = fnParams.filter((p: ParamDef) => !rustType(p.typeName, ctx)).map((p: ParamDef) => p.name);
    const msgs: string[] = [];
    if (missingParams.length) msgs.push(`params sin tipo: ${missingParams.join(', ')}`);
    if (!retAnnot || !rustType(retAnnot, ctx)) msgs.push('falta tipo de retorno');
    const example = `def ${n.name}(${fnParams.map((p: ParamDef) => p.name + ': int').join(', ')}) -> int`;
    ctx.errors.push(`[STRICT] '${n.name}': ${msgs.join('; ')}  →  ${example}`);
  }
  const useVec   = !typed && needsVecArgs(fnParams);
  const md: Map<string, Array<{params: string[], rustName: string}>> =
    (ctx as any).__multiDispatch ?? new Map();
  const mdEntries = md.get(n.name) ?? [];
  const paramTypes = (fnParams as any[]).map((p: any) => p.typeName ?? '*');
  const mdEntry = mdEntries.find((e: any) =>
    e.params.length === paramTypes.length &&
    e.params.every((t: string, i: number) => t === paramTypes[i])
  );
  const name = mdEntry ? mdEntry.rustName : rustIdent(n.name);

  ctx.userFns.add(n.name);
  if (useVec) ctx.vecFuncs.add(n.name);
  if (typed)  ctx.typedFuncs.set(n.name, { params: fnParams, ret: retAnnot! });

  const savedInFunction = ctx.inFunction;
  const savedShadow = ctx.shadowed;
  const __savedAlias = (ctx as any).__objAlias, __savedAsg = (ctx as any).__asgCount;
  (ctx as any).__objAlias = new Map<string, string>(); (ctx as any).__asgCount = countAssigns(n.body ?? []);
  ctx.inFunction = true;
  ctx.pushScope();
  fnParams.forEach((p: ParamDef) => ctx.declare(p.name));
  // Params y `let` locales de esta función sombrean globales homónimos.
  // Bug real: hola.spk tiene `let msg = gui.state(...)` top-level y spkui.run()
  // tiene `let msg = spkui_bridge_poll()` local; scanReads promovía `msg` a
  // global y el `let` local pisaba el global en cada vuelta del loop.
  ctx.shadowed = new Set(savedShadow);
  fnParams.forEach((p: ParamDef) => ctx.shadowed.add(p.name));
  (function collectLocals(x: any) {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(collectLocals); return; }
    if (x.type === 'FunctionDef' || x.type === 'AsyncFunctionDef') return;
    if (x.type === 'LocalVar' && x.name) ctx.shadowed.add(x.name);
    if (x.type === 'ForLoop' && x.var) ctx.shadowed.add(x.var);
    for (const k in x) if (k !== 'type') collectLocals(x[k]);
  })(n.body ?? []);

  let params: string;
  let fullBody: string;
  let retType: string;

  // Si el body es solo un bloque rust{} crudo, emitir en modo Any
  // para que spork_to_num / Any::Str funcionen sin conflicto de tipos.
  const bodyIsRawRust = (n.body ?? []).length === 1 && (n.body ?? [])[0]?.type === 'RawRust';

  const __envBeforeFn = ctx.pushTypeEnv();
  const __savedNsa = (ctx as any).__nsa; (ctx as any).__nsa = (ctx as any).__nsaRes?.scopes.get(n.name) ?? new Map<string, string>();
  const __savedNstr = (ctx as any).__nstr; (ctx as any).__nstr = (ctx as any).__nstrRes?.get(n.name) ?? new Set<string>();
  ctx.clearGenericNatives();
  if (typed && !bodyIsRawRust) {
    retType = rustType(retAnnot!)!;
    params  = fnParams.map(p => `${rustIdent(p.name)}: ${rustType(p.typeName!)}`).join(', ');
    const savedEnv = ctx.pushTypeEnv();
    const savedNative = ctx.inNativeCtx;
    fnParams.forEach(p => {
      const rt = rustType(p.typeName!);
      if (rt) ctx.setNativeType(p.name, rt);
    });
    ctx.inNativeCtx = true;
    const rawBody = emitBodyNativeReturn(n.body ?? [], ctx, retType, 1);
    ctx.inNativeCtx = savedNative;
    ctx.restoreTypeEnv(savedEnv);
    fullBody = rawBody;
  } else {
    params = buildParams(fnParams, ctx, true);
    { const np: Map<number, string> | undefined = (ctx as any).__nsaRes?.params.get(n.name);
      if (np && !isAsync && !useVec) for (const [i, st] of np) { const id = rustIdent(fnParams[i].name); params = params.replace(new RegExp(`(^|, )${id}: Any`), `$1${id}: NA_${rustTypeName(st)}`); } }
    const unpack = useVec ? buildArgUnpack(fnParams, 1) : '';
    const savedCells = ctx.cellVars;
    ctx.cellVars = computeCellVars(n);
    const pnames = new Set(fnParams.map((q: any) => q.name));
    const cellPrologue = [...ctx.cellVars].map(v => {
      ctx.declare(v);
      return `    let ${rustIdent(v)}__c = Rc::new(RefCell::new(${pnames.has(v) ? rustIdent(v) + '.clone()' : 'Any::Nil'}));`;
    }).join('\n');
    // Parámetros numéricos que el verificador prueba por los puntos de llamada (y nunca se usan como valor/closure): f64 nativo
    // (`let mut dt: f64 = spork_to_num(&dt);`), así `p.x + p.vx * dt` y el resto de aritmética no pasa por Any.
    const nativeParams: string[] = [];
    {
      const pt: string[] | undefined = (ctx as any).__chkParams?.get(n.name);
      const bodyN: any[] = n.body ?? [];
      let closures = false; const usedAsValue = new Set<string>(); const badAssign = new Set<string>();
      const scan = (x: any): void => {
        if (!x || typeof x !== 'object') return;
        if (Array.isArray(x)) { x.forEach(scan); return; }
        if (/^(Lambda|FunctionExpr|FunctionDef|AsyncFunctionDef|Block)$/.test(x.type)) closures = true;
        if ((x.type === 'Assign' || x.type === 'LocalVar' || x.type === 'TypedAssign' || x.type === 'CompoundAssign') && typeof x.name === 'string'
            && !['int', 'float', 'num'].includes(x.value?.__ty)) badAssign.add(x.name);
        for (const k in x) if (k !== 'line' && !k.startsWith('__')) scan(x[k]);
      };
      scan(bodyN);
      if (pt && !isAsync && !closures && !mdEntry && !useVec && !(ctx as any).__fnUsedAsValue?.has(n.name)) {
        fnParams.forEach((q: any, i: number) => {
          if (!q.splat && !q.kwargs && !q.defaultValue && !q.typeName && ['int', 'float', 'num'].includes(pt[i] ?? '') && !badAssign.has(q.name)) nativeParams.push(q.name);
        });
      }
    }
    const nativePrologue = nativeParams.map(q => { ctx.setNativeType(q, 'f64'); ctx.markGenericNative(q, 'f64'); return `    let mut ${rustIdent(q)}: f64 = spork_to_num(&${rustIdent(q)});`; }).join('\n');
    const body0  = emitBodyWithImplicitReturn(n.body ?? [], ctx, 1);
    ctx.cellVars = savedCells;
    const body   = cellPrologue ? cellPrologue + '\n' + body0 : body0;
    fullBody = unpack ? unpack + '\n' + body : body;
    if (nativePrologue) fullBody = nativePrologue + '\n' + fullBody;
    retType  = 'Any';
  }
  ctx.restoreTypeEnv(__envBeforeFn);

  ctx.popScope();
  ctx.shadowed = savedShadow;
  (ctx as any).__objAlias = __savedAlias; (ctx as any).__asgCount = __savedAsg; (ctx as any).__nsa = __savedNsa; (ctx as any).__nstr = __savedNstr;
  ctx.inFunction = savedInFunction;
  const needsFallback = !typed && !bodyAlwaysReturns(n.body ?? []);

  if (!hasMemo || isAsync) {
    const asyncKw = isAsync ? 'async ' : '';
    return [
      `${asyncKw}fn ${name}(${params}) -> ${retType} {`,
      fullBody,
      needsFallback ? `    Any::Nil` : null,
      `}`,
    ].filter(l => l !== null).join('\n');
  }

  const paramNames = fnParams.map((p: any) => rustIdent(p.name));
  const innerName  = `__${name}_inner`;

  const recursiveCallRe = new RegExp(`\\b${rustIdent(n.name)}\\(`, 'g');
  let innerBody = fullBody.replace(recursiveCallRe, `${name}(`);
  if (typed && retType !== 'Any') {
    innerBody = innerBody
      .replace(new RegExp(`Any::Num\\(${name}\\(([^)]+)\\) as f64\\)`, 'g'), `${name}($1)`)
      .replace(new RegExp(`Any::Num\\(${name}\\(([^)]+)\\)\\)`, 'g'), `${name}($1)`)
      .replace(new RegExp(`Any::Bool\\(${name}\\(([^)]+)\\)\\)`, 'g'), `${name}($1)`)
      .replace(new RegExp(`Any::Str\\(${name}\\(([^)]+)\\)\\)`, 'g'), `${name}($1)`);
  }

  const innerFn = typed
    ? [`fn ${innerName}(${params}) -> ${retType} {`, innerBody, `}`].join('\n')
    : [`fn ${innerName}(${params}) -> ${retType} {`, innerBody,
       needsFallback ? `    Any::Nil` : null, `}`]
      .filter(l => l !== null).join('\n');

  let wrapperFn: string;

  if (typed) {
    const paramRustTypes = fnParams.map((p: ParamDef) => rustType(p.typeName!)!);
    const keyType = paramRustTypes.length === 1
      ? paramRustTypes[0]
      : `(${paramRustTypes.join(', ')})`;
    const keyExpr = paramNames.length === 1 ? paramNames[0] : `(${paramNames.join(', ')})`;
    const isCopy  = paramRustTypes.every(t => t !== 'String');
    const keyInsert = isCopy ? keyExpr : `${keyExpr}.clone()`;

    wrapperFn = [
      `fn ${name}(${params}) -> ${retType} {`,
      `    thread_local! {`,
      `        static CACHE: std::cell::RefCell<std::collections::HashMap<${keyType}, ${retType}>>`,
      `            = std::cell::RefCell::new(std::collections::HashMap::new());`,
      `    }`,
      `    if let Some(__hit) = CACHE.with(|c| c.borrow().get(&${keyExpr}).copied()) {`,
      `        return __hit;`,
      `    }`,
      `    let __result = ${innerName}(${paramNames.join(', ')});`,
      `    CACHE.with(|c| c.borrow_mut().insert(${keyInsert}, __result));`,
      `    __result`,
      `}`,
    ].join('\n');

  } else {
    const cacheKey = paramNames.length === 1
      ? `format!("{}", &${paramNames[0]})`
      : `format!("${paramNames.map(() => '{}').join(',')}", ${paramNames.map((p: string) => `&${p}`).join(', ')})`;

    wrapperFn = [
      `fn ${name}(${params}) -> ${retType} {`,
      `    thread_local! {`,
      `        static CACHE: std::cell::RefCell<std::collections::HashMap<String, Any>>`,
      `            = std::cell::RefCell::new(std::collections::HashMap::new());`,
      `    }`,
      `    let __key = ${cacheKey};`,
      `    if let Some(__hit) = CACHE.with(|c| c.borrow().get(&__key).cloned()) {`,
      `        return __hit;`,
      `    }`,
      `    let __result = ${innerName}(${paramNames.join(', ')});`,
      `    CACHE.with(|c| c.borrow_mut().insert(__key, __result.clone()));`,
      `    __result`,
      `}`,
    ].join('\n');
  }

  return innerFn + '\n\n' + wrapperFn;
}

function emitNestedFunc(n: any, ctx: RustCtx, depth: number): string {
  const pad = ind(depth);
  const { norm, flatNames: paramNames } = normalizeParams(n.params ?? []);
  const outerDeclared = ctx.getDeclared();
  const mutated = collectMutatedVars(n.body ?? [], outerDeclared, paramNames);
  for (const v of Array.from(mutated)) if (ctx.isGlobal(v) || ctx.cellVars.has(v)) mutated.delete(v);   // globales (thread_local) y celdas de función: no se capturan por Rc local
  const freeVars = collectFreeVars(n.body ?? [], outerDeclared, paramNames, mutated);
  // Las variables globales (promovidas a thread_local __G_X) NO se capturan
  // como binding Rust normal — se leen/escriben vía __G_X.with(...) desde
  // cualquier función, nunca como un nombre simple. Si se las deja en
  // freeVars, el clonado de abajo genera `let _states = _states.clone();`
  // y revienta con "cannot find value _states in this scope" (no existe
  // tal binding — solo el thread_local).
  for (const v of Array.from(freeVars)) {
    if (ctx.globalVars.has(v)) freeVars.delete(v);
  }
  ctx.pushScope();
  paramNames.forEach((p: string) => ctx.declare(p));
  mutated.forEach((v: string) => ctx.declare(v));
  const body = emitBodyWithImplicitReturn(n.body ?? [], ctx, depth + 1);
  ctx.popScope();
  ctx.declare(n.name);
  if (mutated.size === 0) {
    const unpack = buildArgUnpackNorm(norm, depth + 1);
    // Clonar las variables libres capturadas ANTES del closure: como es
    // `move`, sin esto la primera función anidada que use una variable del
    // scope exterior (p.ej. `name` en to_html()) se queda con el ownership
    // completo, y la siguiente función anidada que también la use (js_get,
    // get, etc.) o el literal que las agrupa al final revienta en Rust con
    // "use of moved value". Clonar un Any es barato (Rc::clone o
    // copia de primitivo) — mismo patrón que ya usa emitLambda() más abajo.
    //
    // IMPORTANTE: el clone tiene que vivir en su propio bloque `{ }`, no
    // como un `let` suelto al mismo nivel — si no, ESE shadow (no el
    // original) es el que se mueve dentro del closure, y no queda nada
    // para la SIGUIENTE función anidada ni para el literal final que
    // también usan la misma variable (mismo bug, un nivel más adentro).
    // Con el bloque, el shadow muere ahí mismo y el binding de afuera
    // nunca se toca — queda disponible para todo el resto de la función.
    const cloneLines = Array.from(freeVars).filter(v => !ctx.cellVars.has(v)).map(v => {
      const ri = rustIdent(v);
      return ind(depth + 1) + 'let ' + ri + ' = ' + ri + '.clone();';
    }).concat(cellRefsIn(n.body, ctx).map(v => ind(depth + 1) + `let ${rustIdent(v)}__c = ${rustIdent(v)}__c.clone();`));
    const closureExpr = 'Any::Func(Rc::new(RefCell::new(move |__args: Vec<Any>| -> Any {\n'
      + (unpack ? unpack + '\n' : '') + body + '\n' + ind(depth + 1) + 'Any::Nil\n' + pad + '})))';
    const rhs = cloneLines.length
      ? '{\n' + cloneLines.join('\n') + '\n' + ind(depth + 1) + closureExpr + '\n' + pad + '}'
      : closureExpr;
    return pad + 'let ' + rustIdent(n.name) + ' = ' + rhs + ';';
  }
  const rcLines: string[] = [];
  const aliasLines: string[] = [];
  for (const v of mutated) {
    const ri = rustIdent(v);
    rcLines.push(pad + 'let ' + ri + '_rc = Rc::new(RefCell::new(' + ri + '.clone()));');
    aliasLines.push(pad + 'let ' + ri + '_rc2 = ' + ri + '_rc.clone();');
  }
  // Variables libres que NO se reasignan (no están en `mutated`) también
  // necesitan su propio clone antes del `move` — mismo motivo que en la
  // rama de arriba, solo que acá conviven con las `mutated` (que ya van
  // por su propio camino vía Rc<RefCell>).
  const plainFreeVars = Array.from(freeVars).filter(v => !mutated.has(v) && !ctx.cellVars.has(v));
  const cloneLines = plainFreeVars.map(v => {
    const ri = rustIdent(v);
    return ind(depth + 1) + 'let ' + ri + ' = ' + ri + '.clone();';
  }).concat(cellRefsIn(n.body, ctx).map(v => ind(depth + 1) + `let ${rustIdent(v)}__c = ${rustIdent(v)}__c.clone();`));
  let patchedBody = body;
  for (const v of mutated) {
    const ri = rustIdent(v);
    patchedBody = patchedBody.replace(new RegExp('spork_append\\(&mut ' + ri + ',', 'g'), 'spork_append(&mut *' + ri + '_rc2.borrow_mut(),');   // append en sitio sobre la variable capturada
    patchedBody = patchedBody.replace(new RegExp('\\b' + ri + '\\.clone\\(\\)', 'g'), ri + '_rc2.borrow().clone()');
    patchedBody = patchedBody.replace(new RegExp('(\\s+)' + ri + ' = ([^;]+);', 'g'), '$1*' + ri + '_rc2.borrow_mut() = $2;');
    patchedBody = patchedBody.replace(new RegExp('\\b' + ri + '\\b(?!_rc|_rc2|\\.)', 'g'), ri + '_rc2.borrow().clone()');
    patchedBody = patchedBody.replace(
      new RegExp('([ \\t]+)\\*(' + ri + '_rc2)\\.borrow_mut\\(\\) = (.*' + ri + '_rc2\\.borrow\\(\\)\\.clone\\(\\).*);(?=\n|$)', 'g'),
      (_m: string, pad2: string, rc: string, rhs: string) => {
        const tmp = '__prev_' + ri;
        return pad2 + 'let ' + tmp + ' = ' + rc + '.borrow().clone();\n'
             + pad2 + '*' + rc + '.borrow_mut() = ' + rhs.replace(new RegExp(ri + '_rc2\\.borrow\\(\\)\\.clone\\(\\)', 'g'), tmp) + ';';
      }
    );
  }
  const unpack2 = buildArgUnpackNorm(norm, depth + 1);
  const header = rcLines.join('\n') + (rcLines.length ? '\n' : '') + aliasLines.join('\n') + (aliasLines.length ? '\n' : '');
  // Mismo cuidado que en la rama mutated.size === 0: las free vars sin
  // mutar necesitan su clone dentro de un bloque propio, no como shadow
  // suelto — si no, se come la variable y no queda nada para lo que venga
  // después (otra función anidada, o el literal final).
  const closureExpr2 = 'Any::Func(Rc::new(RefCell::new(move |__args: Vec<Any>| -> Any {\n'
    + (unpack2 ? unpack2 + '\n' : '') + patchedBody + '\n' + ind(depth + 1) + 'Any::Nil\n' + pad + '})))';
  const rhs2 = cloneLines.length
    ? '{\n' + cloneLines.join('\n') + '\n' + ind(depth + 1) + closureExpr2 + '\n' + pad + '}'
    : closureExpr2;
  return header + pad + 'let ' + rustIdent(n.name) + ' = ' + rhs2 + ';';
}

function collectMutatedVars(stmts: any[], outerDeclared: Set<string>, params: string[]): Set<string> {
  const mutated = new Set<string>();
  const paramSet = new Set(params);
  function walk(nodes: any[]) {
    for (const s of nodes ?? []) {
      if (!s) continue;
      const t = s.type;
      if ((t === 'Assign' || t === 'TypedAssign' || t === 'CompoundAssign') &&
          outerDeclared.has(s.name) && !paramSet.has(s.name)) mutated.add(s.name);
      if (t !== 'Lambda' && t !== 'Block' && t !== 'FunctionDef' && t !== 'AsyncFunctionDef')
        for (const k of ['body','consequent','alternate','cases'])
          if (Array.isArray(s[k])) walk(s[k]);
    }
  }
  walk(stmts);
  return mutated;
}

function collectFreeVars(stmts: any[], outerDeclared: Set<string>, paramNames: string[], mutated: Set<string>): Set<string> {
  const free = new Set<string>();
  const paramSet = new Set(paramNames);
  function walk(node: any) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const el of node) walk(el); return; }
    if (node.type === 'Identifier' && typeof node.name === 'string' &&
        outerDeclared.has(node.name) && !paramSet.has(node.name) && !mutated.has(node.name)) {
      free.add(node.name);
    }
    // 'Call' (y variantes) guardan el nombre de lo que llaman como string
    // plano en node.name, NO como un nodo Identifier anidado — si ese
    // nombre es en realidad una variable/closure capturada (p.ej. llamar
    // to_html() dentro de otro closure), este walk nunca lo vería como
    // Identifier y el closure se quedaría sin clonarla antes del `move`.
    if ((node.type === 'Call' || node.type === 'MethodCall' || node.type === 'PropCall') &&
        typeof node.name === 'string' &&
        outerDeclared.has(node.name) && !paramSet.has(node.name) && !mutated.has(node.name)) {
      free.add(node.name);
    }
    for (const k in node) {
      if (k === 'type') continue;
      walk(node[k]);
    }
  }
  walk(stmts);
  return free;
}

function emitLambda(n: any, ctx: RustCtx, depth: number): string {
  let { norm, flatNames: paramNames } = normalizeParams(n.params ?? []);
  if (paramNames.length === 0 && JSON.stringify(n.body ?? []).includes('"_"')) {
    paramNames = ['__spork_item'];
    norm = [{ index: 0, name: '__spork_item' }];
  }
  const outerDeclared = ctx.getDeclared();
  const mutated = collectMutatedVars(n.body ?? [], outerDeclared, paramNames);
  for (const v of Array.from(mutated)) if (ctx.isGlobal(v) || ctx.cellVars.has(v)) mutated.delete(v);   // globales (thread_local) y celdas de función: no se capturan por Rc local
  const freeVars = collectFreeVars(n.body ?? [], outerDeclared, paramNames, mutated);
  // Mismo motivo que en emitNestedFunc: una variable global (thread_local
  // __G_X) no es un binding Rust capturable/clonable como tal — se accede
  // siempre vía __G_X.with(...), nunca por nombre simple.
  for (const v of Array.from(freeVars)) {
    if (ctx.globalVars.has(v)) freeVars.delete(v);
  }
  ctx.pushScope();
  paramNames.forEach((p: string) => ctx.declare(p));
  mutated.forEach((v: string) => ctx.declare(v));
  const innerBody = emitBodyWithImplicitReturn(n.body ?? [], ctx, 1);
  ctx.popScope();
  const pad1 = ind(1);
  if (mutated.size === 0) {
    const cloneLines = Array.from(freeVars).filter(v => !ctx.cellVars.has(v)).map(v => {
      const ri = rustIdent(v);
      return ind(depth) + 'let ' + ri + ' = ' + ri + '.clone();';
    }).concat(cellRefsIn(n.body, ctx).map(v => ind(depth) + `let ${rustIdent(v)}__c = ${rustIdent(v)}__c.clone();`));
    const wrap = (expr: string) => cloneLines.length
      ? '{\n' + cloneLines.map(l => '    ' + l).join('\n') + '\n    ' + expr + '\n}'
      : expr;
    const lastNode = n.body?.[n.body.length - 1];
    const lastIsExpr = lastNode && !['Assign','TypedAssign','CompoundAssign','SelfAssign',
      'PropAssign','IndexAssign','DestructureAssign','IfStatement','WhileLoop','ForLoop','InfiniteLoop',
      'BeginRescue','CaseStatement','FunctionDef','AsyncFunctionDef'].includes((lastNode as any).type);
    if (norm.length === 0 && n.body?.length === 1 && lastIsExpr) {
      const expr = emitExpr(n.body[0], ctx, depth);
      return wrap(`Any::Func(Rc::new(RefCell::new(move |_: Vec<Any>| -> Any { ${expr} })))`);
    }
    return wrap(`Any::Func(Rc::new(RefCell::new(move |__args: Vec<Any>| -> Any {\n${
      buildArgUnpackNorm(norm, 1)
    }\n${innerBody}\n${pad1}Any::Nil\n})))`);
  }
  const rcLines: string[] = [];
  const aliasLines: string[] = [];
  for (const v of mutated) {
    const ri = rustIdent(v);
    rcLines.push(ind(depth) + 'let ' + ri + '_rc = Rc::new(RefCell::new(' + ri + '.clone()));');
    aliasLines.push(ind(depth) + 'let ' + ri + '_rc2 = ' + ri + '_rc.clone();');
  }
  let patchedBody = innerBody;
  for (const v of mutated) {
    const ri = rustIdent(v);
    patchedBody = patchedBody.replace(new RegExp('spork_append\\(&mut ' + ri + ',', 'g'), 'spork_append(&mut *' + ri + '_rc2.borrow_mut(),');   // append en sitio sobre la variable capturada
    patchedBody = patchedBody.replace(new RegExp('\\b' + ri + '\\.clone\\(\\)', 'g'), ri + '_rc2.borrow().clone()');
    patchedBody = patchedBody.replace(new RegExp('(\\s+)' + ri + ' = ([^;]+);', 'g'), '$1*' + ri + '_rc2.borrow_mut() = $2;');
    patchedBody = patchedBody.replace(new RegExp('\\b' + ri + '\\b(?!_rc|_rc2|\\.)', 'g'), ri + '_rc2.borrow().clone()');
    patchedBody = patchedBody.replace(
      new RegExp('([ \\t]+)\\*(' + ri + '_rc2)\\.borrow_mut\\(\\) = (.*' + ri + '_rc2\\.borrow\\(\\)\\.clone\\(\\).*);(?=\n|$)', 'g'),
      (_m: string, pad: string, rc: string, rhs: string) => {
        const tmp = '__prev_' + ri;
        return pad + 'let ' + tmp + ' = ' + rc + '.borrow().clone();\n'
             + pad + '*' + rc + '.borrow_mut() = ' + rhs.replace(new RegExp(ri + '_rc2\\.borrow\\(\\)\\.clone\\(\\)', 'g'), tmp) + ';';
      }
    );
  }
  const argUnpack = buildArgUnpackNorm(norm, 1);
  const allLines = rcLines.concat(aliasLines);
  const funcOpen = 'Any::Func(Rc::new(RefCell::new(move |__args: Vec<Any>| -> Any {\n';
  const funcClose = '\n' + pad1 + 'Any::Nil\n})))';
  const funcExpr = funcOpen + (argUnpack ? argUnpack + '\n' : '') + patchedBody + funcClose;
  return '{\n' + allLines.map((l: string) => '    ' + l).join('\n') + '\n    ' + funcExpr + '\n}';
}

const SPORK_TO_RUST: Record<string, string> = {
  int:    'i64',
  i8:     'i8',   i16:  'i16',  i32:  'i32',  i64:  'i64',  i128: 'i128',
  u8:     'u8',   u16:  'u16',  u32:  'u32',  u64:  'u64',  u128: 'u128',
  usize:  'usize', isize: 'isize',
  float:  'f64',  f32:  'f32',  f64:  'f64',
  bool:   'bool',
  str:    'String', string: 'String',
  int8:   'i8',   int16:  'i16',  int32:  'i32',  int64:  'i64',  int128: 'i128',
  uint8:  'u8',   uint16: 'u16',  uint32: 'u32',  uint64: 'u64',  uint128: 'u128',
  float32: 'f32', float64: 'f64',
  // ── Arrays de primitivos nativos (Fase 1) — Vec plano, Send, sin Rc ──────────
  num_array:   'Vec<f64>',   float_vec: 'Vec<f64>',
  int_array:   'Vec<i64>',   int_vec:   'Vec<i64>',
  num_matrix:  'Vec<Vec<f64>>',   // rs_autoann: matriz de filas numéricas
};

const RUST_DEFAULTS: Record<string, string> = {
  int: '0i64',
  i8: '0i8', i16: '0i16', i32: '0i32', i64: '0i64', i128: '0i128',
  u8: '0u8', u16: '0u16', u32: '0u32', u64: '0u64', u128: '0u128',
  usize: '0usize', isize: '0isize',
  f32: '0.0f32', f64: '0.0f64',
  bool: 'false', String: 'String::new()',
  'Vec<f64>': 'Vec::new()', 'Vec<i64>': 'Vec::new()', 'Vec<Vec<f64>>': 'Vec::new()',
};

/** Tipo Rust para un tipo Spork anotado, o null si no hay equivalente nativo */
/** Escalares Copy que el camino genérico (main / funciones sin tipar) puede
 *  mantener como tipo nativo Rust cuando la variable está anotada (`x: i64 = 0`). */
const SCALAR_NATIVE_RE = /^(?:[iu](?:8|16|32|64|size)|f32|f64|bool)$/;
function isScalarNative(t: string | null | undefined): t is string { return !!t && SCALAR_NATIVE_RE.test(t); }

/** Emisor nativo mínimo y seguro para código genérico: solo literales numéricos/bool, variables
 *  escalares nativas, aritmética/comparaciones/lógica y llamadas a funciones tipadas. Inserta los
 *  casts `as` que hagan falta (i64↔f64) y devuelve null si hay algo que no puede garantizar
 *  (en ese caso el llamador usa el camino dinámico). Tipos '#int'/'#float' = literal aún sin tipo. */
/** Campo escalar nativo (float/int/bool) de un struct cuyo tipo prueba el verificador (`obj.__ty === 'S:Nombre'`). */
function structFieldNative(objNode: any, prop: string, ctx: RustCtx): { sname: string; k: string; t: string; id: string } | null {
  const ty = objNode?.__ty;
  if (typeof ty !== 'string' || !ty.startsWith('S:')) return null;
  const sn = ty.slice(2);
  const ks = (ctx as any).__structKinds?.get(sn) as Array<{ k: string; t: string; name: string; id: string }> | undefined;
  const f = ks?.find(x => x.name === prop);
  if (!f || (f.k !== 'f' && f.k !== 'i' && f.k !== 'b')) return null;
  return { sname: rustTypeName(sn), k: f.k, t: f.t, id: f.id };
}

/** nº de asignaciones/declaraciones de cada nombre en un ámbito (sin entrar en funciones anidadas). */
function countAssigns(stmts: any[]): Map<string, number> {
  const m = new Map<string, number>();
  const w = (x: any): void => {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(w); return; }
    if (x.type === 'FunctionDef' || x.type === 'AsyncFunctionDef') return;
    if (['Assign', 'LocalVar', 'TypedAssign', 'CompoundAssign'].includes(x.type) && typeof x.name === 'string') m.set(x.name, (m.get(x.name) ?? 0) + 1);
    if (x.type === 'ForLoop' && typeof x.var === 'string') m.set(x.var, 99);
    if (x.type === 'DestructureAssign') (x.names ?? []).forEach((q: any) => m.set(q, 99));
    for (const k in x) if (k !== 'line' && !k.startsWith('__')) w(x[k]);
  };
  w(stmts);
  return m;
}

/** `let p = ps[i]` (struct conocido, asignado una sola vez): `let p__o: &Particula = __obj_Particula(&p);` — un solo downcast para todos los accesos a p. */
function structAliasLine(n: any, ctx: RustCtx, pad: string): string {
  const ty = n.value?.__ty;
  if (typeof ty !== 'string' || !ty.startsWith('S:') || !(ctx as any).__structKinds?.has(ty.slice(2))) return '';
  if (ctx.isGlobal(n.name) || ctx.cellVars.has(n.name) || ((ctx as any).__asgCount?.get(n.name) ?? 2) !== 1) return '';
  (ctx as any).__objAlias ??= new Map<string, string>();
  (ctx as any).__objAlias.set(n.name, rustTypeName(ty.slice(2)));
  return `\n${pad}let ${rustIdent(n.name)}__o: &${rustTypeName(ty.slice(2))} = __obj_${rustTypeName(ty.slice(2))}(&${rustIdent(n.name)});`;
}

/** `xs[i]` con xs: arr:S:Nombre (verificador) e i numérico nativo → `spork_obj_at(&xs, i)`: sin Any::Num ni spork_index. */
function emitTypedIndex(v: any, ctx: RustCtx, depth: number): string | null {
  if (v?.type !== 'IndexAccess' || typeof v.object?.__ty !== 'string' || !/^arr:S:/.test(v.object.__ty)) return null;
  const k = emitPure(v.key, ctx, depth);
  if (!k || k.type !== 'f64') return null;
  return `spork_obj_at(&${stripOuterIfParens(emitExpr(v.object, ctx, depth))}, ${k.code})`;
}

function emitPure(node: any, ctx: RustCtx, depth: number): { code: string; type: string } | null {
  const isI = (t: string) => /^[iu](?:8|16|32|64|size)$/.test(t);
  const isF = (t: string) => t === 'f32' || t === 'f64';
  const conv = (e: { code: string; type: string }, to: string): string | null => {
    if (e.type === to) return e.code;
    const w = (x: string) => x.startsWith('-') ? `(${x})` : x;
    if (e.type === '#int')   return isI(to) || isF(to) ? w(`${e.code}_${to}`) : null;
    if (e.type === '#float') return isF(to) ? w(`${e.code}_${to}`) : isI(to) ? `(${e.code}_f64 as ${to})` : null;
    if ((isI(e.type) || isF(e.type)) && (isI(to) || isF(to))) return `(${e.code} as ${to})`;
    return null;
  };
  switch (node?.type) {
    case 'Literal': {
      const v = String(node.value);
      if (v === 'true' || v === 'false') return { code: v, type: 'bool' };
      if (/^-?\d+$/.test(v)) return { code: v, type: '#int' };
      if (/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(v)) return { code: v, type: '#float' };
      return null;
    }
    case 'Identifier': {
      if (ctx.constNatives.has(node.name) && !ctx.isDeclared(node.name)) return { code: rustIdent(node.name), type: ctx.constNatives.get(node.name)! };
      const t = ctx.getNativeType(node.name);
      if (!t || !isScalarNative(t) || !ctx.isGenericNative(node.name)) return null;
      return { code: rustIdent(node.name), type: t };
    }
    case 'PropAccess': {
      if (node.object?.type === 'Identifier' && node.object.name === 'Math' && !ctx.isDeclared('Math')) {   // Math.PI y compañía como f64 puro
        const MC: Record<string, string> = { PI: 'PI', E: 'E', LN2: 'LN_2', LN10: 'LN_10', LOG2E: 'LOG2_E', LOG10E: 'LOG10_E', SQRT2: 'SQRT_2', SQRT1_2: 'FRAC_1_SQRT_2' };
        if (MC[node.prop]) return { code: `std::f64::consts::${MC[node.prop]}`, type: 'f64' };
      }
      if ((node.prop === 'len' || node.prop === 'length') && (isNatVec(node.object, ctx) || isNatMat(node.object, ctx))) return { code: `(${rustIdent(node.object.name)}.len() as f64)`, type: 'f64' };
      if ((node.prop === 'len' || node.prop === 'length') && nstrOf(node.object, ctx)) return { code: `${rustIdent(node.object.name)}.len_f64()`, type: 'f64' };
      if ((node.prop === 'len' || node.prop === 'length') && nsaOf(node.object, ctx)) return { code: `(${rustIdent(node.object.name)}.borrow().len() as f64)`, type: 'f64' };
      {
        // ps[i].campo sobre un array nativo de structs: lectura directa
        const ix = node.object;
        const st = ix?.type === 'IndexAccess' ? nsaOf(ix.object, ctx) : null;
        const kinds = st ? (ctx as any).__structKinds?.get(st) as any[] | undefined : undefined;
        const f = kinds?.find((q: any) => q.name === node.prop);
        if (st && f && (f.k === 'f' || f.k === 'i' || f.k === 'b')) {
          const k = emitPure(ix.key, ctx, depth);
          if (k && k.type === 'f64') return { code: `${rustIdent(ix.object.name)}.borrow()[${k.code} as usize].${f.id}.get()`, type: f.t };
        }
      }
      // xs.len / xs.length sobre un array (según el verificador): longitud como f64 sin crear Any
      if ((node.prop === 'len' || node.prop === 'length') && typeof node.object?.__ty === 'string' && node.object.__ty.startsWith('arr:') && !ctx.getNativeType(node.object.name ?? '')) {
        return { code: `spork_len_f64(&${stripOuterIfParens(emitExpr(node.object, ctx, depth))})`, type: 'f64' };
      }
      // campo escalar de un struct conocido por el verificador: lectura directa del campo nativo (Cell::get), sin Any ni búsqueda por nombre
      const fld = structFieldNative(node.object, node.prop, ctx);
      if (fld) {
        const al = node.object?.type === 'Identifier' ? (ctx as any).__objAlias?.get(node.object.name) : undefined;
        if (al === fld.sname) return { code: `${rustIdent(node.object.name)}__o.${fld.id}.get()`, type: fld.t };
        const ob = stripOuterIfParens(emitExpr(node.object, ctx, depth));
        return { code: `__obj_${fld.sname}(&${ob}).${fld.id}.get()`, type: fld.t };
      }
      return null;
    }
    case 'UnaryOp': {
      const a = emitPure(node.argument, ctx, depth); if (!a) return null;
      if (node.op === '!' || node.op === 'not') return a.type === 'bool' ? { code: `(!${a.code})`, type: 'bool' } : null;
      if (node.op === '-' && a.type.startsWith('#')) return { code: `-${a.code}`, type: a.type };
      if (node.op === '-' && a.type !== 'bool') return { code: `(-${a.code})`, type: a.type };
      return null;
    }
    case 'BinaryOp': {
      const l = emitPure(node.left, ctx, depth), r = emitPure(node.right, ctx, depth);
      if (!l || !r) return null;
      if (['and', 'or', '&&', '||'].includes(node.op)) {
        if (l.type !== 'bool' || r.type !== 'bool') return null;
        return { code: `(${l.code} ${node.op === 'and' || node.op === '&&' ? '&&' : '||'} ${r.code})`, type: 'bool' };
      }
      if (l.type === 'bool' || r.type === 'bool') {
        if (l.type === 'bool' && r.type === 'bool' && (node.op === '==' || node.op === '!=')) return { code: `(${l.code} ${node.op} ${r.code})`, type: 'bool' };
        return null;
      }
      // tipo común: concreto si hay alguno; float gana a int; ints distintos → no soportado
      let T: string;
      const lc = !l.type.startsWith('#'), rc = !r.type.startsWith('#');
      if (lc && rc) {
        if (l.type === r.type) T = l.type;
        else if (isF(l.type) && isI(r.type)) T = l.type;
        else if (isI(l.type) && isF(r.type)) T = r.type;
        else return null;
      } else if (lc) T = l.type.startsWith('#') ? r.type : l.type;
      else if (rc) T = r.type;
      else T = (l.type === '#float' || r.type === '#float') ? 'f64' : 'i64';
      // int ⊕ literal float (o viceversa) → promover a f64, no truncar el literal a int
      if (isI(T) && (l.type === '#float' || r.type === '#float')) T = 'f64';
      if (node.op === '/' && isI(T)) T = 'f64';   // `/` es división real (como en JS/dinámico); `//` es la entera
      const lc2 = conv(l, T), rc2 = conv(r, T);
      if (lc2 == null || rc2 == null) return null;
      if (['==', '!=', '<', '<=', '>', '>='].includes(node.op)) return { code: `(${lc2} ${node.op} ${rc2})`, type: 'bool' };
      if (['+', '-', '*', '/'].includes(node.op)) return { code: `(${lc2} ${node.op} ${rc2})`, type: T };
      if (node.op === '%') return { code: T === 'f64' ? `spork_fmod(${lc2}, ${rc2})` : `(${lc2}).rem_euclid(${rc2})`, type: T };   // = spork_mod (resto no negativo)
      return null;
    }
    case 'IndexAccess': {   // a[i] sobre array primitivo nativo, índice entero
      { const mv = matRead(node, ctx); if (mv) return { code: `spork_nmat_get(&${rustIdent(mv.name)}, ${matKeyF64(node.object.key, ctx, depth)}, ${matKeyF64(node.key, ctx, depth)}).unwrap_or(f64::NAN)`, type: 'f64' }; }
      const et = nativeVecElem(node.object, ctx);
      const k = et ? emitPure(node.key, ctx, depth) : null;
      if (!et || !k || !(k.type === '#int' || isI(k.type) || k.type === 'f64')) return null;
      if ((ctx as any).__autoArrs?.has(node.object.name) && et === 'f64')   // fuera de rango → NaN en aritmética (nil → NaN, igual que spork_to_num), no panic
        return { code: `${rustIdent(node.object.name)}.get(${natIndexNeg(node.object.name, node.key, ctx, depth)}).copied().unwrap_or(f64::NAN)`, type: et };
      return { code: `${rustIdent(node.object.name)}[${natIndexNeg(node.object.name, node.key, ctx, depth)}]`, type: et };
    }
    case 'Call': {
      if ((node.name === 'len' || node.name === 'length') && !ctx.userFns.has(node.name)) {
        const arr = node.isMethod ? ((node.args as any[]).length === 0 ? node.object : null) : ((node.args as any[]).length === 1 ? (node.args as any[])[0] : null);
        if (nativeVecElem(arr, ctx) || isNatMat(arr, ctx)) return { code: `(${rustIdent(arr.name)}.len() as i64)`, type: 'i64' };
      }
      const lam = !node.isMethod ? ctx.inlineLambdas.get(node.name) : undefined;
      if (lam && ctx.inlineDepth < 6) {
        const ps = (lam.params ?? []).map((q: any) => typeof q === 'string' ? q : q.name);
        const as = (node.args ?? []) as any[];
        if (as.length !== ps.length) return null;
        const ev = as.map(a => emitPure(a, ctx, depth));
        if (ev.some(e => !e)) return null;
        const tys = ev.map(e => e!.type === '#int' ? 'i64' : e!.type === '#float' ? 'f64' : e!.type);
        const lets: string[] = [], binds: string[] = [];
        ev.forEach((e, i) => {
          const c = conv(e!, tys[i]); if (c == null) return;
          lets.push(`let __la${i}: ${tys[i]} = ${c};`);
          binds.push(`let ${rustIdent(ps[i])}: ${tys[i]} = __la${i};`);
        });
        if (lets.length !== ps.length) return null;
        const saved = ctx.pushTypeEnv();
        ctx.pushScope();
        ps.forEach((pn: string, i: number) => { ctx.setNativeType(pn, tys[i]); ctx.declare(pn); ctx.markGenericNative(pn, tys[i]); });
        ctx.inlineDepth++;
        const bd = emitPure(lam.body[0], ctx, depth);
        ctx.inlineDepth--;
        ctx.popScope();
        ctx.restoreTypeEnv(saved);
        if (!bd) return null;
        const T = bd.type === '#int' ? 'i64' : bd.type === '#float' ? 'f64' : bd.type;
        const bc = bd.type.startsWith('#') ? conv(bd, T) : bd.code;
        if (bc == null) return null;
        return { code: `{ ${lets.join(' ')} ${binds.join(' ')} ${bc} }`, type: T };
      }
      const tf = ctx.typedFuncs.get(node.name);
      if (!tf || node.isMethod || ctx.sporkValueFns.has(node.name)) return null;
      const rt = rustType(tf.ret);
      if (!rt || !isScalarNative(rt)) return null;
      return { code: emitNativeExpr(node, ctx, depth), type: rt };
    }
    default: return null;
  }
}
/** Condición (if/while) como bool nativo, o null → camino dinámico. */
function emitNativeCond(node: any, ctx: RustCtx, depth: number): string | null {
  const e = emitPure(node, ctx, depth);
  return e && e.type === 'bool' ? e.code : null;
}
/** RHS hacia una variable escalar nativa de tipo T: nativo puro si se puede, si no dinámico + conversión. */
function emitScalarRhs(node: Node, T: string, ctx: RustCtx, depth: number): string {
  const e = emitPure(node, ctx, depth);
  if (e && e.type !== 'bool' && T !== 'bool') {
    const isNum = (t: string) => /^[iu](?:8|16|32|64|size)$|^f(?:32|64)$/.test(t);
    const lit = (x: string) => x.startsWith('-') ? `(${x})` : x;
    const c = e.type === '#int' || e.type === '#float'
      ? (/^f/.test(T) ? lit(`${e.code}_${T}`) : e.type === '#int' ? lit(`${e.code}_${T}`) : `(${e.code}_f64 as ${T})`)
      : (e.type === T ? e.code : isNum(e.type) ? `(${e.code} as ${T})` : null);
    if (c != null) return c;
  } else if (e && e.type === 'bool' && T === 'bool') return e.code;
  return sporkToNative(stripOuterIfParens(emitExpr(node, ctx, depth)), T);
}

function rustType(sporkType: string | undefined, ctx?: RustCtx): string | null {
  if (ctx?.wasmMode && sporkType === 'float_array') return 'Vec<f64>';   // wasmc{}: locales float_array = Vec<f64> nativo
  if (ctx && sporkType && (ctx.structNames.has(sporkType) || ctx.enumNames.has(sporkType))) return 'Any';
  if (!sporkType) return null;
  return SPORK_TO_RUST[sporkType.toLowerCase()] ?? null;
}

/** Convierte un Any a tipo nativo Rust */
function sporkToNative(expr: string, rustT: string): string {
  if (rustT === 'f32' || rustT === 'f64') return `spork_to_num(&${expr}) as ${rustT}`;
  if (rustT === 'bool')   return `spork_truthy(&${expr})`;
  if (rustT === 'String') return `spork_to_str(&${expr})`;
  // ── Arrays primitivos: Any::Array → Vec<f64>/Vec<i64> (Fase 1) ────────
  if (rustT === 'Vec<f64>') return `spork_to_f64_vec(&${expr})`;
  if (rustT === 'Vec<i64>') return `spork_to_i64_vec(&${expr})`;
  if (/^[iu]\d+$|^[iu]size$/.test(rustT)) return `spork_to_num(&${expr}) as ${rustT}`;
  return expr;
}

/** Convierte un valor nativo Rust de vuelta a Any */
function nativeToSpork(expr: string, rustT: string): string {
  if (rustT === 'f64') return `Any::Num(${expr})`;
  if (rustT === 'f32') return `Any::Num(${expr} as f64)`;
  if (rustT === 'bool')   return `Any::Bool(${expr})`;
  if (rustT === 'String') return `Any::Str(${expr})`;
  // ── Arrays primitivos: Vec<f64>/Vec<i64> → Any::Array (Fase 1) ────────
  if (rustT === 'Vec<f64>') return `spork_f64_vec_to_value(${expr})`;
  if (rustT === 'Vec<i64>') return `spork_i64_vec_to_value(${expr})`;
  if (/^[iu]\d+$|^[iu]size$/.test(rustT)) return `Any::Num(${expr} as f64)`;
  return expr;
}

/**
 * True si todos los params tienen tipo nativo y returnType también.
 * En ese caso la función se emite con firma Rust nativa (i64, f64, etc.)
 * en vez de Any, maximizando rendimiento para funciones puras.
 */
function isFullyTyped(params: ParamDef[], returnType: string | null | undefined, ctx?: RustCtx): boolean {
  const validReturn = returnType === 'float_array' ? true : !!rustType(returnType);
  if (!returnType || !validReturn) return false;
  if (params.length === 0) return true;
  return params.every(p => !p.splat && !p.defaultValue && !!rustType(p.typeName));
}

function buildParams(params: ParamDef[], ctx?: RustCtx, forceSpork = false): string {
  if (params.length === 0) return '';
  if (params.some(p => p.defaultValue || p.splat)) return '__args: Vec<Any>';
  return params.map(p => {
    const rt = !forceSpork && rustType(p.typeName, ctx);
    const typeStr = (rt && rt !== 'Any') ? rt : 'Any';
    return `${rustIdent(p.name)}: ${typeStr}`;
  }).join(', ');
}

/** True si la función recibe Vec<Any> (tiene defaults o splat) */
function needsVecArgs(params: ParamDef[]): boolean {
  return params.length > 0 && params.some(p => p.defaultValue || p.splat);
}

/** Si `p` (una entrada de n.params) representa un parámetro destructurado
 *  (`fn([k, v]) {...}`), devuelve los nombres individuales (`['k','v']`).
 *  Si es un parámetro simple, devuelve null.
 *
 *  No tengo node.ts (donde vive la forma real del nodo que usa el parser)
 *  para confirmar cuál de estas formas es la verdadera, así que se cubren
 *  varias plausibles a la vez — Array.isArray(p) directo, p.names,
 *  p.pattern, p.elements, p.items, o p.name siendo el array. Si ninguna
 *  coincide con la forma real, el resultado es el mismo bug de antes (nunca
 *  peor que no tener el fix), y cuando consigamos node.ts esto se puede
 *  acotar a la forma exacta en vez de cubrir varias.
 */
function destructuredParamNames(p: any): string[] | null {
  if (p == null) return null;
  const tryNames = (arr: any[]): string[] | null => {
    if (!Array.isArray(arr) || arr.length < 2) return null;
    const names = arr.map((x: any) => typeof x === 'string' ? x : x?.name).filter((x: any) => typeof x === 'string');
    return names.length === arr.length ? names : null;
  };
  if (Array.isArray(p)) {
    const names = tryNames(p);
    if (names) return names;
  }
  for (const key of ['names', 'pattern', 'elements', 'items']) {
    const names = tryNames(p[key]);
    if (names) return names;
  }
  if (Array.isArray(p.name)) {
    const names = tryNames(p.name);
    if (names) return names;
  }
  return null;
}

interface NormParam {
  index: number;
  name?: string;
  destructure?: string[];
  splat?: boolean;
  defaultValue?: any;
}

/** Normaliza n.params a una forma que distingue params simples de
 *  destructurados, y devuelve además la lista plana de nombres hoja (para
 *  que collectMutatedVars/collectFreeVars/ctx.declare sigan funcionando
 *  exactamente igual que antes — para esos, `k` y `v` destructurados no son
 *  distintos de dos params sueltos). */
function normalizeParams(rawParams: any[]): { norm: NormParam[]; flatNames: string[] } {
  const norm: NormParam[] = [];
  const flatNames: string[] = [];
  (rawParams ?? []).forEach((p: any, i: number) => {
    if (typeof p === 'string') {
      norm.push({ index: i, name: p });
      flatNames.push(p);
      return;
    }
    const destructure = destructuredParamNames(p);
    if (destructure) {
      norm.push({ index: i, destructure });
      flatNames.push(...destructure);
      return;
    }
    norm.push({ index: i, name: p?.name, splat: p?.splat, defaultValue: p?.defaultValue });
    if (p?.name) flatNames.push(p.name);
  });
  return { norm, flatNames };
}

/** Como buildArgUnpack, pero also soporta params destructurados: para esos,
 *  en vez de `let mut k = __args.get(i)...`, saca el valor de __args[i] una
 *  vez y lo destructura por posición con spork_index — mismo mecanismo que
 *  ya usa DestructureAssign (`let [a,b] = ...`) para `let`, acá aplicado a
 *  un parámetro de función. */
function buildArgUnpackNorm(params: NormParam[], depth: number): string {
  const pad = ind(depth);
  return params.map((p) => {
    if (p.destructure) {
      const tmp = `__arg${p.index}`;
      const lines = [`${pad}let ${tmp} = __args.get(${p.index}).cloned().unwrap_or(Any::Nil);`];
      p.destructure.forEach((nm, j) => {
        lines.push(`${pad}let mut ${rustIdent(nm)} = spork_index(&${tmp}, &Any::Num(${j}.0));`);
      });
      return lines.join('\n');
    }
    if (p.splat) {
      return `${pad}let mut ${rustIdent(p.name!)} = Any::Array(Rc::new(RefCell::new(__args[${p.index}..].to_vec())));`;
    }
    const def = p.defaultValue
      ? `if ${p.index} < __args.len() { __args[${p.index}].clone() } else { ${emitExpr(p.defaultValue, new RustCtx(), depth)} }`
      : `__args.get(${p.index}).cloned().unwrap_or(Any::Nil)`;
    return `${pad}let mut ${rustIdent(p.name!)} = ${def};`;
  }).join('\n');
}

function buildArgUnpack(params: ParamDef[], depth: number): string {
  const pad = ind(depth);
  return params.map((p, i) => {
    if (p.splat) {
      return `${pad}let mut ${rustIdent(p.name)} = Any::Array(Rc::new(RefCell::new(__args[${i}..].to_vec())));`;
    }
    const def = p.defaultValue
      ? `if ${i} < __args.len() { __args[${i}].clone() } else { ${emitExpr(p.defaultValue, new RustCtx(), depth)} }`
      : `__args.get(${i}).cloned().unwrap_or(Any::Nil)`;
    return `${pad}let mut ${rustIdent(p.name)} = ${def};`;
  }).join('\n');
}

function desugarBridgeApi(code: string): string {
  return code
    .replace(/spk_get_num\s*\(\s*&spk_in\s*,\s*"([^"]+)"\s*\)/g,
      (_, k) => `spork_to_num(&${rustIdent(k)})`)
    .replace(/spk_get_str\s*\(\s*&spk_in\s*,\s*"([^"]+)"\s*\)/g,
      (_, k) => `spork_to_str(&${rustIdent(k)})`)
    .replace(/spk_get_bool\s*\(\s*&spk_in\s*,\s*"([^"]+)"\s*\)/g,
      (_, k) => `spork_truthy(&${rustIdent(k)})`)
    .replace(/spk_out\.set_num\s*\(\s*"([^"]+)"\s*,\s*([^)]+)\)/g,
      (_, k, v) => `${rustIdent(k)} = Any::Num((${v.trim()}) as f64)`)
    .replace(/spk_out\.set_str\s*\(\s*"([^"]+)"\s*,\s*([^)]+)\)/g,
      (_, k, v) => `${rustIdent(k)} = Any::Str((${v.trim()}).to_string())`)
    .replace(/spk_out\.set_bool\s*\(\s*"([^"]+)"\s*,\s*([^)]+)\)/g,
      (_, k, v) => `${rustIdent(k)} = Any::Bool(${v.trim()})`)
    .replace(/spk_out\.set_array_num(?:_bin)?\s*\(\s*"([^"]+)"\s*,\s*&([^)]+)\)/g,
      (_, k, v) => `${rustIdent(k)} = Any::Array(Rc::new(RefCell::new(${v.trim()}.iter().map(|__f| Any::Num(*__f)).collect())))`)
    .replace(/\bspk_in\b/g, '/* spk_in N/A en Rust nativo */')
    .replace(/\bspk_out\b/g, '/* spk_out N/A en Rust nativo */');
}

function emitRawRustBlock(code: string, depth: number): string {
  const pad = ind(depth);

  const hasBridgeApi = /spk_get_(?:num|str|bool)\s*\(|spk_out\.set_/.test(code);
  const emittable = hasBridgeApi ? desugarBridgeApi(code) : code;

  const lines = emittable.split('\n');
  const minIndent = lines
    .filter(l => l.trim().length > 0)
    .reduce((min, l) => Math.min(min, l.match(/^(\s*)/)?.[1].length ?? 0), Infinity);
  const dedented = minIndent > 0 && minIndent < Infinity
    ? lines.map(l => l.slice(minIndent))
    : lines;

  return dedented
    .map(l => l.trim().length > 0 ? `${pad}${l}` : '')
    .join('\n');
}

function emitForeignBlock(
  runtime: 'bun' | 'deno' | 'python' | 'pythonw',
  code: string,
  globalVars: Set<string>,
  ctx: RustCtx,
  depth: number,
  srcExt?: string
): string {
  const pad  = ind(depth);
  const pad2 = ind(depth + 1);

  const words = new Set((code.match(/\b[a-zA-Z_]\w*\b/g) ?? []));
  const allDeclared = (ctx as any).getDeclared ? (ctx as any).getDeclared() : globalVars;
  const usedVars = [...(allDeclared as Set<string>)].filter((v: string) =>
    words.has(v) || words.has(rustIdent(v))
  );
  let assignedVars = (code.match(/\b([a-zA-Z_]\w*)\s*=/g) ?? [])
    .map((m: string) => m.replace(/\s*=$/, '').trim())
    .filter((v: string) => v && v.length > 0 && !/^[=!<>]$/.test(v));
  let exportVars = [...new Set([...usedVars, ...assignedVars])].filter(v => v && v.length > 0);

  const isWin = process.platform === 'win32';
  const exe = (runtime === 'python' || runtime === 'pythonw') ? (isWin ? 'python' : 'python3') : runtime === 'deno' ? 'deno' : 'bun';
  const ext = (runtime === 'python' || runtime === 'pythonw') ? 'py' : (srcExt || 'js');

  let scriptContent: string;

  if (runtime === 'python' || runtime === 'pythonw') {
    const codeLines = code.split('\n');
    const minIndent = codeLines
      .filter((l: string) => l.trim().length > 0)
      .reduce((min: number, l: string) => Math.min(min, l.match(/^(\s*)/)?.[1].length ?? 0), Infinity);
    const dedented = minIndent > 0 && minIndent < Infinity
      ? codeLines.map((l: string) => l.slice(minIndent)).join('\n')
      : code;

    const defMatch = dedented.match(/^def\s+(\w+)\s*\(([^)]*)\)/m);
    let finalCode = dedented;
    if (defMatch) {
      const fnName  = defMatch[1];
      const params  = (defMatch[2] ?? '').split(',')
        .map((p: string) => p.trim().split(':')[0].trim().split('=')[0].trim())
        .filter(Boolean);
      const callArgs = params.map((p: string) => `__in.get(${JSON.stringify(p)}, None)`).join(', ');
      finalCode = dedented + `\n__result__ = ${fnName}(${callArgs})`;
      exportVars   = ['__result__'];
      assignedVars = ['__result__'];
    }

    const pyInject = `import json, sys, os, glob\n` +
      `def __spk_json_default(o):\n` +
      `    # numpy (escalares int64/float64/bool_ y arrays) tienen .tolist(),\n` +
      `    # que los convierte a tipos nativos de Python -- uniforme para\n` +
      `    # escalares y arrays. Sin esto, default=str dejaba un ndarray\n` +
      `    # como el string "[1 2 3]" (formato print de numpy, con espacios,\n` +
      `    # no JSON valido) y un int64 como el string "42" en vez del\n` +
      `    # numero 42. No se importa numpy a la fuerza -- duck typing.\n` +
      `    if hasattr(o, 'tolist'): return o.tolist()\n` +
      `    return str(o)\n` +
      `__in = json.loads(open(sys.argv[1]).read())\n` +
      `__chunk_dir = sys.argv[1] + "_chunks"\n` +
      usedVars.map((v: string) =>
        `if os.path.isdir(__chunk_dir + "_${v}"):\n` +
        `    ${v} = []\n` +
        `    for __f in sorted(glob.glob(__chunk_dir + "_${v}/*.json")):\n` +
        `        ${v} += json.loads(open(__f).read())\n` +
        `else:\n` +
        `    ${v} = __in.get(${JSON.stringify(v)}, None)\n`
      ).join('') + '\n';

    const pyExport =
      `\n__out = {}\n` +
      exportVars.map((v: string) =>
        `try:\n` +
        `    __val = ${v}\n` +
        `    if isinstance(__val, list) and len(__val) > 50000:\n` +
        `        __cdir = sys.argv[2] + "_chunks_${v}"\n` +
        `        os.makedirs(__cdir, exist_ok=True)\n` +
        `        __cs = 50000\n` +
        `        for __i in range(0, len(__val), __cs):\n` +
        `            open(f"{__cdir}/{__i:010d}.json","w").write(json.dumps(__val[__i:__i+__cs], default=__spk_json_default))\n` +
        `        __out[${JSON.stringify(v)}] = "__chunked__"\n` +
        `    else:\n` +
        `        __out[${JSON.stringify(v)}] = __val\n` +
        `except: pass\n`
      ).join('') +
      `open(sys.argv[2], 'w').write(json.dumps(__out, default=__spk_json_default))\n`;

    scriptContent = `# spork python bridge\n` + pyInject + finalCode + pyExport;

  } else {
    const injectCode =
      `const { existsSync: __existsSync, readFileSync: __readFileSync, readdirSync: __readdirSync, mkdirSync: __mkdirSync, writeFileSync: __writeFileSync } = await import('node:fs');\n` +
      `const __in = JSON.parse(__readFileSync(process.argv[2],'utf8'));\n` +
      usedVars.map((v: string) =>
        `let ${v} = (() => {\n` +
        `  const __cd = process.argv[2] + "_chunks_${v}";\n` +
        `  if (__existsSync(__cd)) {\n` +
        `    return __readdirSync(__cd).sort()\n` +
        `      .flatMap(f => JSON.parse(__readFileSync(__cd+'/'+f,'utf8')));\n` +
        `  }\n` +
        `  return __in[${JSON.stringify(v)}] ?? __in[${JSON.stringify(rustIdent(v))}];\n` +
        `})();\n`
      ).join('') + '\n';

    const exportCode =
      `const __out = {};\n` +
      exportVars.map((v: string) =>
        `try { if (typeof ${v} !== 'undefined') {\n` +
        `  if (Array.isArray(${v}) && ${v}.length > 50000) {\n` +
        `    const __cdir = process.argv[3] + "_chunks_${v}";\n` +
        `    __mkdirSync(__cdir, {recursive:true});\n` +
        `    const __cs = 50000;\n` +
        `    for (let __i=0; __i<${v}.length; __i+=__cs) {\n` +
        `      const __n = String(__i).padStart(10,'0');\n` +
        `      __writeFileSync(__cdir+'/'+__n+'.json', JSON.stringify(${v}.slice(__i,__i+__cs)));\n` +
        `    }\n` +
        `    __out[${JSON.stringify(v)}] = "__chunked__";\n` +
        `  } else { __out[${JSON.stringify(v)}] = ${v}; }\n` +
        `}} catch(e){}\n`
      ).join('') +
      `__writeFileSync(process.argv[3], JSON.stringify(__out));\n`;

    const printShim = `function print(...a){console.log(a.map(String).join(' '));}\nfunction printn(...a){console.log(a.map(String).join(' '));}\n`;
    scriptContent = printShim + injectCode + code + exportCode;
  }

  const rustSerialize = usedVars.map((v: string) => {
    const ri = rustIdent(v);
    return `${pad2}// Serializar ${v}\n` +
      `${pad2}if let Any::Array(ref __arr) = ${ri} {\n` +
      `${pad2}    let __arr_len = __arr.borrow().len();\n` +
      `${pad2}    if __arr_len > 50_000 {\n` +
      `${pad2}        let __cdir = format!("{}_chunks_${v}", __in_path.display());\n` +
      `${pad2}        std::fs::create_dir_all(&__cdir).ok();\n` +
      `${pad2}        let __chunk_size = 50_000usize;\n` +
      `${pad2}        let __data = __arr.borrow();\n` +
      `${pad2}        let mut __ci = 0usize;\n` +
      `${pad2}        while __ci < __arr_len {\n` +
      `${pad2}            let __end = (__ci + __chunk_size).min(__arr_len);\n` +
      `${pad2}            let __chunk: Vec<&Any> = __data[__ci..__end].iter().collect();\n` +
      `${pad2}            let __json = format!("[{}]", __chunk.iter().map(|v| spork_to_json_str(v)).collect::<Vec<_>>().join(","));\n` +
      `${pad2}            std::fs::write(format!("{}/{:010}.json", __cdir, __ci), __json).ok();\n` +
      `${pad2}            __ci += __chunk_size;\n` +
      `${pad2}        }\n` +
      `${pad2}        __in_json_parts.push(format!("{}: \\"__chunked\\"", ${JSON.stringify(JSON.stringify(v))}));\n` +
      `${pad2}    } else {\n` +
      `${pad2}        __in_json_parts.push(format!("{}: {}", ${JSON.stringify(JSON.stringify(v))}, spork_to_json_str(&${ri})));\n` +
      `${pad2}    }\n` +
      `${pad2}} else {\n` +
      `${pad2}    __in_json_parts.push(format!("{}: {}", ${JSON.stringify(JSON.stringify(v))}, spork_to_json_str(&${ri})));\n` +
      `${pad2}}\n`;
  }).join('');

  const rustDeserialize = exportVars.map((v: string) => {
    const ri = rustIdent(v);
    return `${pad2}if let Some(__v) = __out_map.get(${JSON.stringify(v)}) {\n` +
      `${pad2}    if spork_to_str(__v) == "__chunked__" {\n` +
      `${pad2}        // Leer chunks de vuelta\n` +
      `${pad2}        let __cdir = format!("{}_chunks_${v}", __out_path.display());\n` +
      `${pad2}        if let Ok(__entries) = std::fs::read_dir(&__cdir) {\n` +
      `${pad2}            let mut __combined: Vec<Any> = Vec::new();\n` +
      `${pad2}            let mut __files: Vec<_> = __entries.filter_map(|e| e.ok()).collect();\n` +
      `${pad2}            __files.sort_by_key(|e| e.file_name());\n` +
      `${pad2}            for __entry in __files {\n` +
      `${pad2}                if let Ok(__chunk_str) = std::fs::read_to_string(__entry.path()) {\n` +
      `${pad2}                    let __chunk_val = spork_parse_json(&Any::Str(__chunk_str));\n` +
      `${pad2}                    if let Any::Array(ref __ca) = __chunk_val {\n` +
      `${pad2}                        __combined.extend(__ca.borrow().clone());\n` +
      `${pad2}                    }\n` +
      `${pad2}                }\n` +
      `${pad2}            }\n` +
      `${pad2}            std::fs::remove_dir_all(&__cdir).ok();\n` +
      `${pad2}            ${ri} = Any::Array(Rc::new(RefCell::new(__combined)));\n` +
      `${pad2}        }\n` +
      `${pad2}    } else {\n` +
      `${pad2}        ${ri} = __v.clone();\n` +
      `${pad2}    }\n` +
      `${pad2}}\n`;
  }).join('');

  const pyPackages = (runtime === 'python' || runtime === 'pythonw') ? detectPythonPackages(code) : [];

  const scriptJson = JSON.stringify(scriptContent);

  const rustCommand = (runtime === 'python' || runtime === 'pythonw')
    ? (() => {
        const withArgs = pyPackages.length > 0
          ? `, "--with", "${pyPackages.join(',')}"` : '';
        const pythonwPrefix = runtime === 'pythonw'
          ? `${pad2}    // pythonw: en Windows usar pythonw.exe (sin ventana de consola)\n` +
            `${pad2}    if cfg!(target_os = "windows") && __has("pythonw") { __py_exe="pythonw".into(); __py_pre=vec![]; }\n` +
            `${pad2}    else ` : '';
        return (
          `${pad2}// Detectar Python o uv — con paquetes: uv primero (gestiona deps aisladas)\n` +
          `${pad2}let __py_exe: String;\n` +
          `${pad2}let __py_pre: Vec<String>;\n` +
          `${pad2}{\n` +
          `${pad2}    let __has = |cmd: &str| std::process::Command::new(cmd)\n` +
          `${pad2}        .arg("--version")\n` +
          `${pad2}        .stdout(std::process::Stdio::null())\n` +
          `${pad2}        .stderr(std::process::Stdio::null())\n` +
          `${pad2}        .status().map(|s| s.success()).unwrap_or(false);\n` +
          (pyPackages.length > 0
            ? `${pad2}    // Con paquetes → uv primero\n` +
              pythonwPrefix +
              `${pad2}    if __has("uv") { __py_exe="uv".into(); __py_pre=vec!["run".into(),"--no-project".into(),"--with".into(),"${pyPackages.join(',')}".into()]; }\n` +
              `${pad2}    else if __has("python3") { __py_exe="python3".into(); __py_pre=vec![]; }\n` +
              `${pad2}    else if __has("python")  { __py_exe="python".into();  __py_pre=vec![]; }\n` +
              `${pad2}    else if __has("py")      { __py_exe="py".into();      __py_pre=vec![]; }\n` +
              `${pad2}    else {\n`
            : `${pad2}    // Sin paquetes → python del sistema primero\n` +
              pythonwPrefix +
              `${pad2}    if __has("python3")      { __py_exe="python3".into(); __py_pre=vec![]; }\n` +
              `${pad2}    else if __has("python")  { __py_exe="python".into();  __py_pre=vec![]; }\n` +
              `${pad2}    else if __has("py")      { __py_exe="py".into();      __py_pre=vec![]; }\n` +
              `${pad2}    else if __has("uv")      { __py_exe="uv".into(); __py_pre=vec!["run".into(),"--no-project".into()]; }\n` +
              `${pad2}    else {\n`
          ) +
          `${pad2}        // uv cacheado o descarga automática\n` +
          `${pad2}        let __uv_cache = if cfg!(target_os = "windows") {\n` +
          `${pad2}            std::env::var("APPDATA").unwrap_or_default() + "\\\\spork\\\\uv.exe"\n` +
          `${pad2}        } else {\n` +
          `${pad2}            std::env::var("HOME").unwrap_or_default() + "/.spork/uv"\n` +
          `${pad2}        };\n` +
          `${pad2}        let __uv_path = std::path::PathBuf::from(&__uv_cache);\n` +
          `${pad2}        if !__uv_path.exists() {\n` +
          `${pad2}            eprintln!("[Spork] Descargando uv (solo la primera vez)...");\n` +
          `${pad2}            let __uv_dir = __uv_path.parent().unwrap();\n` +
          `${pad2}            std::fs::create_dir_all(__uv_dir).ok();\n` +
          `${pad2}            let __uv_url = if cfg!(target_os = "windows") {\n` +
          `${pad2}                "https://github.com/astral-sh/uv/releases/latest/download/uv-x86_64-pc-windows-msvc.zip"\n` +
          `${pad2}            } else if cfg!(target_os = "macos") {\n` +
          `${pad2}                "https://github.com/astral-sh/uv/releases/latest/download/uv-aarch64-apple-darwin.tar.gz"\n` +
          `${pad2}            } else {\n` +
          `${pad2}                "https://github.com/astral-sh/uv/releases/latest/download/uv-x86_64-unknown-linux-gnu.tar.gz"\n` +
          `${pad2}            };\n` +
          `${pad2}            let __archive = __uv_path.with_extension(if cfg!(target_os = "windows") { "zip" } else { "tar.gz" });\n` +
          `${pad2}            // curl viene en Windows 10+, macOS y Linux — sin dependencias extra\n` +
          `${pad2}            let __dl = std::process::Command::new("curl")\n` +
          `${pad2}                .args(["-fsSL", "-o", __archive.to_str().unwrap_or(""), __uv_url])\n` +
          `${pad2}                .status()\n` +
          `${pad2}                .or_else(|_| std::process::Command::new("wget")\n` +
          `${pad2}                    .args(["-q", "-O", __archive.to_str().unwrap_or(""), __uv_url])\n` +
          `${pad2}                    .status());\n` +
          `${pad2}            if __dl.map(|s| s.success()).unwrap_or(false) {\n` +
          `${pad2}                std::process::Command::new("tar")\n` +
          `${pad2}                    .args(["-xf", __archive.to_str().unwrap_or(""), "-C", __uv_dir.to_str().unwrap_or("")])\n` +
          `${pad2}                    .status().ok();\n` +
          `${pad2}                std::fs::remove_file(&__archive).ok();\n` +
          `${pad2}            }\n` +
          `${pad2}        }\n` +
          `${pad2}        __py_exe = __uv_cache;\n` +
          (pyPackages.length > 0
            ? `${pad2}        __py_pre = vec!["run".into(), "--no-project".into(), "--with".into(), "${pyPackages.join(',')}".into()];\n`
            : `${pad2}        __py_pre = vec!["run".into(), "--no-project".into()];\n`) +
          `${pad2}    }\n` +
          `${pad2}}\n` +
          `${pad2}let mut __py_args: Vec<String> = __py_pre;\n` +
          `${pad2}__py_args.extend([__script_path.to_str().unwrap_or("").to_string(), __in_path.to_str().unwrap_or("").to_string(), __out_path.to_str().unwrap_or("").to_string()]);\n` +
          `${pad2}let __status = {\n` +
          `${pad2}    let mut __cmd = std::process::Command::new(&__py_exe);\n` +
          `${pad2}    __cmd.args(&__py_args);\n` +
          `${pad2}    #[cfg(target_os = "windows")]\n` +
          `${pad2}    { use std::os::windows::process::CommandExt; __cmd.creation_flags(0x08000000); }\n` +
          `${pad2}    __cmd.status()\n` +
          `${pad2}};`
        );
      })()
    : `${pad2}let __status = std::process::Command::new("${exe}")\n` +
      `${pad2}    .args([__script_path.to_str().unwrap_or(""), __in_path.to_str().unwrap_or(""), __out_path.to_str().unwrap_or("")])\n` +
      `${pad2}    .status();`;

  const newVarDecls = assignedVars
    .filter((v: string) => v && v.length > 0 && !ctx.isDeclared(v))
    .map((v: string) => `${pad}let mut ${rustIdent(v)} = Any::Nil;`)
    .join('\n');
  const declPrefix = newVarDecls ? newVarDecls + '\n' : '';
  for (const v of assignedVars) {
    if (!ctx.isDeclared(v)) ctx.declare(v);
  }

  return declPrefix + `${pad}{
${pad2}
${pad2}let __script_src = ${scriptJson};
${pad2}let __tmp_base = std::env::temp_dir().join(format!("_spork_${runtime}_{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().subsec_nanos()));
${pad2}let __script_path = __tmp_base.with_extension(${JSON.stringify(ext)});
${pad2}let __in_path     = __tmp_base.with_extension("in.json");
${pad2}let __out_path    = __tmp_base.with_extension("out.json");
${pad2}std::fs::write(&__script_path, __script_src).ok();
${pad2}
${pad2}let mut __in_json_parts: Vec<String> = Vec::new();
${rustSerialize}
${pad2}std::fs::write(&__in_path, format!("{{{}}}", __in_json_parts.join(", "))).ok();
${rustCommand}
${pad2}std::fs::remove_file(&__script_path).ok();
${pad2}std::fs::remove_file(&__in_path).ok();
${pad2}if let Ok(__out_str) = std::fs::read_to_string(&__out_path) {
${pad2}    std::fs::remove_file(&__out_path).ok();
${pad2}    let __out_val = spork_parse_json(&Any::Str(__out_str));
${pad2}    if let Any::Hash(ref __out_h) = __out_val {
${pad2}        let __out_map = __out_h.borrow();
${rustDeserialize}
${pad2}    }
${pad2}}
${pad}}`;
}

function emitMethodDefRust(m: any, ctx: RustCtx): string {
  // def Struct.metodo(self, ...) → fn metodo(&self, ...) { ... }
  const name = rustIdent(m.name);
  const params = (m.params ?? []).filter((p: any) => p.name !== 'self');
  const paramStr = params.map((p: any) => {
    const rType = p.typeName ? (() => {
      const map: Record<string,string> = {
        'str':'&str','String':'&str','int':'i64','float':'f64','bool':'bool',
        'i32':'i32','i64':'i64','f32':'f32','f64':'f64',
      };
      return map[p.typeName] ?? 'Any';
    })() : 'Any';
    return `${rustIdent(p.name)}: ${rType}`;
  }).join(', ');
  const retType = m.returnType ? (() => {
    const map: Record<string,string> = {
      'str':'String','String':'String','int':'i64','float':'f64','bool':'bool',
      'i32':'i32','i64':'i64','f32':'f32','f64':'f64',
    };
    return map[m.returnType] ?? 'Any';
  })() : 'Any';
  const fc = { ...ctx };
  const bodyStmts = (m.body ?? []).map((s: any) => emitStmt(s, fc, 2)).filter(Boolean);
  // Ultimo stmt como return implicito
  if (bodyStmts.length > 0) {
    const last = bodyStmts[bodyStmts.length - 1];
    if (!last.trim().startsWith('return') && !last.trim().endsWith('}')) {
      bodyStmts[bodyStmts.length - 1] = last.replace(/;$/, '');
    }
  }
  const body = bodyStmts.join('\n');
  const selfParam = params.length ? `&self, ${paramStr}` : '&self';
  return `    pub fn ${name}(${selfParam}) -> ${retType} {\n${body}\n    }`;
}

/** Representación nativa de cada campo de un struct: f (f64), i (entero), b (bool), s (String) o v (Any). */
function structKindsOf(fields: Array<{ name: string; typeName?: string }>): Array<{ k: string; t: string }> {
  const INT = /^[iu](?:8|16|32|64|size)$/;
  return fields.map(f => {
    const rt = rustType(f.typeName);
    if (rt === 'f64' || rt === 'f32') return { k: 'f', t: 'f64' };
    if (rt && INT.test(rt)) return { k: 'i', t: rt };
    if (rt === 'bool') return { k: 'b', t: 'bool' };
    if (rt === 'String') return { k: 's', t: 'String' };
    return { k: 'v', t: 'Any' };
  });
}

function emitStructDef(n: any, ctx: RustCtx): string {
  const name = n.name as string;

  const fields: Array<{name: string; typeName?: string; defaultValue?: any}> = [];
  for (const f of (n.fields ?? n.body ?? []) as any[]) {
    if (f.name) fields.push({ name: f.name, typeName: f.typeName, defaultValue: f.defaultValue });
  }

  // Registrar campos para uso en el emitter
  if (!(ctx as any).__structFields) (ctx as any).__structFields = new Map<string, string[]>();
  (ctx as any).__structFields.set(name, fields.map(f => f.name));
  ctx.structNames.add(name);
  ctx.userFns.add(name);

  // Constructor Vec<Any> → Any::Hash
  // Encaja con vecFuncs (llamada como Name(vec![...])) y con variables Any.
  // El orden de los campos define el orden de los argumentos posicionales.
  const argLines = fields.map((f, i) => {
    if (f.defaultValue != null) {
      const dv = emitExpr(f.defaultValue as Node, ctx);
      return `    let __f${i} = __args.get(${i}).cloned().unwrap_or_else(|| ${dv});`;
    }
    return `    let __f${i} = __args.get(${i}).cloned().unwrap_or(Any::Nil);`;
  }).join('\n');

  const insertLines = fields.map((f, i) =>
    `    __m.insert(${JSON.stringify(f.name)}.to_string(), __f${i});`
  ).join('\n');

  const ctorFn = [
    `fn ${rustIdent(name)}(__args: Vec<Any>) -> Any {`,
    argLines,
    `    let mut __m = SporkHash::new();`,
    insertLines,
    `    __m.insert("__sporkType".to_string(), Any::Str(${JSON.stringify(name)}.to_string()));`,
    `    Any::Hash(Rc::new(RefCell::new(__m)))`,
    `}`,
  ].join('\n');

  // ── struct nativo Rust ───────────────────────────────────────────────────────
  // Cada `struct` es un tipo Rust real con campos Cell/RefCell (mutables por referencia compartida: semántica de objeto como en JS) y
  // vive dentro de Any::Obj(Rc<dyn SporkObj>). El código dinámico accede por nombre (get/set); el código tipado, directo al campo.
  const sname = rustTypeName(name);
  const kinds = structKindsOf(fields);
  (ctx as any).__structDefaults ??= new Map<string, any[]>();
  (ctx as any).__structDefaults.set(name, fields.map(f => f.defaultValue ?? null));
  (ctx as any).__structKinds ??= new Map<string, Array<{ k: string; t: string; name: string; id: string }>>();
  (ctx as any).__structKinds.set(name, fields.map((f, i) => ({ ...kinds[i], name: f.name, id: rustIdent(f.name) })));
  const decl = (i: number) => kinds[i].k === 's' ? 'RefCell<String>' : kinds[i].k === 'v' ? 'RefCell<Any>' : `Cell<${kinds[i].t}>`;
  const fromV = (i: number, v: string) => {
    switch (kinds[i].k) {
      case 'f': return `Cell::new(spork_to_num(&${v}))`;
      case 'i': return `Cell::new(spork_to_num(&${v}) as ${kinds[i].t})`;
      case 'b': return `Cell::new(spork_truthy(&${v}))`;
      case 's': return `RefCell::new(if let Any::Nil = ${v} { String::new() } else { spork_to_str(&${v}) })`;
      default:  return `RefCell::new(${v})`;
    }
  };
  const getF = (i: number) => {
    const id = `self.${rustIdent(fields[i].name)}`;
    switch (kinds[i].k) {
      case 'f': return `Any::Num(${id}.get())`;
      case 'i': return `Any::Num(${id}.get() as f64)`;
      case 'b': return `Any::Bool(${id}.get())`;
      case 's': return `Any::Str(${id}.borrow().clone())`;
      default:  return `${id}.borrow().clone()`;
    }
  };
  const setF = (i: number) => {
    const id = `self.${rustIdent(fields[i].name)}`;
    switch (kinds[i].k) {
      case 'f': return `${id}.set(spork_to_num(&v))`;
      case 'i': return `${id}.set(spork_to_num(&v) as ${kinds[i].t})`;
      case 'b': return `${id}.set(spork_truthy(&v))`;
      case 's': return `*${id}.borrow_mut() = if let Any::Nil = v { String::new() } else { spork_to_str(&v) }`;
      default:  return `*${id}.borrow_mut() = v`;
    }
  };
  const structDecl = [
    `pub struct ${sname} {`,
    ...fields.map((f, i) => `    pub ${rustIdent(f.name)}: ${decl(i)},`),
    `}`,
    `static __TAG_${sname}: std::sync::atomic::AtomicU8 = std::sync::atomic::AtomicU8::new(0);   // identidad del tipo: una sola llamada virtual en __obj_${sname}`,
    `impl SporkObj for ${sname} {`,
    `    fn type_name(&self) -> &'static str { ${JSON.stringify(name)} }`,
    `    fn get(&self, f: &str) -> Any {`,
    `        match f {`,
    ...fields.map((f, i) => `            ${JSON.stringify(f.name)} => ${getF(i)},`),
    `            _ => Any::Nil,`,
    `        }`,
    `    }`,
    `    fn set(&self, f: &str, v: Any) {`,
    `        match f {`,
    ...fields.map((f, i) => `            ${JSON.stringify(f.name)} => { ${setF(i)}; }`),
    `            _ => {}`,
    `        }`,
    `    }`,
    `    fn to_hash(&self) -> SporkHash {`,
    `        let mut __m = SporkHash::new();`,
    ...fields.map((f, i) => `        __m.insert(${JSON.stringify(f.name)}.to_string(), ${getF(i)});`),
    `        __m`,
    `    }`,
    `    fn as_any(&self) -> &dyn std::any::Any { self }`,
    `    fn tag(&self) -> usize { &__TAG_${sname} as *const _ as usize }`,
    `}`,
    `#[allow(dead_code)]`,
    `fn __obj_${sname}(v: &Any) -> &${sname} {`,
    `    match v {`,
    `        Any::Obj(o) => if o.tag() == &__TAG_${sname} as *const _ as usize { unsafe { &*(Rc::as_ptr(o) as *const ${sname}) } } else { o.as_any().downcast_ref::<${sname}>().expect("se esperaba un ${name}") },`,
    `        _ => panic!("TypeError: se esperaba un ${name} y hay {}", v),`,
    `    }`,
    `}`,
  ].join('\n');

  const objCtor = [
    `#[allow(dead_code)] type NA_${sname} = Rc<RefCell<Vec<Rc<${sname}>>>>;`,
    `fn __nat_${sname}(__args: Vec<Any>) -> Rc<${sname}> {`,
    argLines,
    `    Rc::new(${sname} {`,
    ...fields.map((f, i) => `        ${rustIdent(f.name)}: ${fromV(i, `__f${i}`)},`),
    `    })`,
    `}`,
    `fn ${rustIdent(name)}(__args: Vec<Any>) -> Any { Any::Obj(__nat_${sname}(__args)) }`,
  ].join('\n');

  return structDecl + '\n' + objCtor;
}

function rustIdent(name: string): string {
  const RESERVED = new Set([
    'type','move','ref','use','mod','pub','fn','let','mut','match',
    'if','else','for','while','return','struct','enum','impl',
    'trait','where','self','super','crate','static','const','unsafe',
    'extern','as','in','box','true','false','continue','break','yield',
    'async','await','dyn','abstract','final','override','typeof','virtual',
    'format','print','println','eprintln','panic','assert','vec','todo',
    'unimplemented','unreachable','write','writeln','dbg',
  ]);
  let id = name.replace(/-/g, '_').replace(/[^a-zA-Z0-9_]/g, '_');
  if (/^\d/.test(id)) id = '_' + id;
  if (RESERVED.has(id)) id = id + '_';
  return id;
}

/** PascalCase para nombres de tipos Rust */
function rustTypeName(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Escapa caracteres especiales en strings Rust */
function unescapeSpork(s: string): string {
  return s
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\0/g, '\0')
    .replace(/\\\\/g, '\\')
    .replace(/\\"/g,  '"')
    .replace(/\\'/g,  "'");
}

function escapeRust(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/"/g,  '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t');
}

/** Emite la clave de un hash literal */
function emitHashKey(node: Node, ctx: RustCtx, depth: number): string {
  const n = node as any;
  if (node.type === 'Literal') {
    const v = unescapeSpork(String(n.value).replace(/^["']|["']$/g, ''));
    return `"${escapeRust(v)}"`;
  }
  if (node.type === 'Identifier') return `"${n.name}"`;
  return `"${emitExpr(node, ctx, depth).replace(/"/g, '\\"')}"`;
}

export interface WasmExportMeta {
  name:       string;
  params:     { name: string; type: string; fields?: { name: string; type: string }[] }[];
  returns:    string;
  returnKind: 'scalar' | 'str' | 'float_array' | 'struct';
  retFields?: { name: string; type: string }[];
}

export interface RustWasmPureEmitResult {
  code:        string;
  exportedFns: string[];
  exportMeta:  WasmExportMeta[];
  glueJs:      string;
  manifestJson: string;
  warnings:    string[];
}

/** Parámetro de frontera wasm → Any (cuerpo dinámico). Bool solo si se declaró bool; los enteros siempre Num. */
function wasmParamToValue(p: any): string {
  const id = rustIdent(p.name);
  if (p.typeName === 'float_array')
    return `    let mut ${id}: Any = Any::Array(Rc::new(RefCell::new(std::slice::from_raw_parts(${id}_ptr as *const f64, ${id}_len as usize).iter().map(|v| Any::Num(*v)).collect())));`;
  const wt = wasmPureType(p.typeName);
  const conv = p.typeName === 'bool' ? `Any::Bool(${id} != 0)`
             : wt === 'f64' ? `Any::Num(${id})`
             : `Any::Num(${id} as f64)`;
  return `    let mut ${id}: Any = ${conv};`;
}

/** Firma Rust de los parámetros en la frontera: float_array entra como (ptr, len). */
function wasmSigParams(params: any[]): string {
  return params.map((p: any) => p.typeName === 'float_array'
    ? `${rustIdent(p.name)}_ptr: i32, ${rustIdent(p.name)}_len: i32`
    : `${rustIdent(p.name)}: ${wasmPureType(p.typeName) === 'str' ? 'i64' : wasmPureType(p.typeName)}`).join(', ');
}
function wasmMetaParams(params: any[]): Array<{ name: string; type: string }> {
  return params.map((p: any) => ({ name: p.name, type: p.typeName === 'float_array' ? 'float_array' : wasmPureType(p.typeName) }));
}

/** Prólogo Rust: cada parámetro float_array → Vec<f64> nativo (copia de la memoria de entrada). */
function wasmArrPrologue(params: any[]): string {
  return params.filter((p: any) => p.typeName === 'float_array').map((p: any) => {
    const id = rustIdent(p.name);
    return `    let mut ${id}: Vec<f64> = std::slice::from_raw_parts(${id}_ptr as *const f64, ${id}_len as usize).to_vec();`;
  }).join('\n');
}
/** ¿Se puede emitir todo el cuerpo en Rust nativo? Sí si hay al menos un local tipado y no queda ninguno sin tipo. */
function wasmNativeBody(n: any): boolean {
  const typed = new Set<string>((n.params ?? []).map((p: any) => p.name));
  let hasTyped = false, ok = true;
  const walk = (stmts: any[]) => {
    for (const s of stmts ?? []) {
      if (!s || typeof s !== 'object') continue;
      if (s.type === 'TypedAssign') { typed.add(s.name); hasTyped = true; }
      else if (s.type === 'LocalVar' || s.type === 'DestructureAssign') ok = false;
      else if (s.type === 'Assign' && !typed.has(s.name)) ok = false;
      for (const k of ['consequent', 'alternate', 'body']) if (Array.isArray(s[k])) walk(s[k]);
    }
  };
  walk(n.body);
  return ok && hasTyped;
}

function wasmPureType(sporkType?: string): string {
  switch (sporkType) {
    case 'int':                      return 'i64';
    case 'i8':  case 'int8':         return 'i8';
    case 'i16': case 'int16':        return 'i16';
    case 'i32': case 'int32':        return 'i32';
    case 'i64': case 'int64':        return 'i64';
    case 'i128': case 'int128':      return 'i128';
    case 'u8':  case 'uint8':        return 'u8';
    case 'u16': case 'uint16':       return 'u16';
    case 'u32': case 'uint32':       return 'u32';
    case 'u64': case 'uint64':       return 'u64';
    case 'u128': case 'uint128':     return 'u128';
    case 'usize':                    return 'usize';
    case 'isize':                    return 'isize';
    case 'float': case 'f64': case 'float64': return 'f64';
    case 'f32':  case 'float32':     return 'f32';
    case 'bool':                     return 'i32';
    case 'float_array':              return 'i32';
    case 'str':                      return 'str';
    default:                         return 'i64';
  }
}

function emitWasmGlue(moduleName: string, meta: WasmExportMeta[]): string {
  const dec = new Set<string>();
  const fns: string[] = [];

  for (const fn of meta) {
    const paramNames = fn.params.map(p => p.name);
    const jsParams   = paramNames.join(', ');

    // Conversión de parámetros JS → WASM
    const arrPar = fn.params.filter(p => p.type === 'float_array' || p.type === 'str');
    const paramConv = fn.params.map(p => {
      if (p.type === 'struct') return (p.fields ?? []).map(f => (f.type === 'i64' || f.type === 'u64') ? `BigInt(${p.name}.${f.name})` : `${p.name}.${f.name}`).join(', ');
      if (p.type === 'float_array' || p.type === 'str') return `__in_${p.name}[0], __in_${p.name}[1]`;
      if (p.type === 'i64' || p.type === 'u64') return `BigInt(${p.name})`;
      return p.name;
    }).join(', ');
    if (arrPar.some(p => p.type === 'float_array')) dec.add('__writeF64Array');
    if (arrPar.some(p => p.type === 'str')) dec.add('__writeStr');

    let body: string;
    if (fn.returnKind === 'float_array') {
      dec.add('__readF64Array');
      body = [
        `  __exports.${fn.name}(${paramConv});`,
        `  return __readF64Array(__exports.__${fn.name}_ptr(), __exports.__${fn.name}_len());`,
      ].join('\n');
    } else if (fn.returnKind === 'struct') {
      dec.add('__readF64Array');
      body = [
        `  __exports.${fn.name}(${paramConv});`,
        `  const __r = __readF64Array(__exports.__${fn.name}_ptr(), __exports.__${fn.name}_len());`,
        `  return { ${(fn.retFields ?? []).map((f, i) => `${f.name}: ${f.type === 'bool' ? `__r[${i}] !== 0` : `__r[${i}]`}`).join(', ')} };`,
      ].join('\n');
    } else if (fn.returnKind === 'str') {
      dec.add('__readStr');
      body = [
        `  __exports.${fn.name}(${paramConv});`,
        `  return __readStr(__exports.__${fn.name}_ptr(), __exports.__${fn.name}_len());`,
      ].join('\n');
    } else {
      // escalar — devuelve directo; convierte BigInt a Number si es i64
      const retConv = (fn.returns === 'i64' || fn.returns === 'u64')
        ? `Number(__exports.${fn.name}(${paramConv}))`
        : `__exports.${fn.name}(${paramConv})`;
      body = `  return ${retConv};`;
    }

    if (arrPar.length) {
      body = [
        ...arrPar.map(p => `  const __in_${p.name} = ${p.type === 'str' ? '__writeStr' : '__writeF64Array'}(${p.name});`),
        `  try {`,
        body.split('\n').map(l => '  ' + l).join('\n'),
        `  } finally { __exports.__free_inputs(); }`,
      ].join('\n');
    }

    const jsDoc = [
      `/**`,
      ...fn.params.map(p => ` * @param {${jsDocType(p.type)}} ${p.name}`),
      ` * @returns {${jsDocType(fn.returns)}}`,
      ` */`,
    ].join('\n');

    fns.push(`${jsDoc}\nexport function ${fn.name}(${jsParams}) {\n${body}\n}`);
  }

  const helpers: string[] = [];
  if (dec.has('__readStr') || dec.has('__readF64Array') || dec.has('__writeF64Array') || dec.has('__writeStr')) {
    helpers.push(`const __mem = () => new Uint8Array(__exports.memory.buffer);`);
  }
  if (dec.has('__readStr')) {
    helpers.push(
      `const __dec = new TextDecoder();`,
      `function __readStr(ptr, len) { return __dec.decode(__mem().subarray(ptr, ptr + len)); }`,
    );
  }
  if (dec.has('__writeStr')) {
    helpers.push(
      `const __enc = new TextEncoder();`,
      `// Copia una cadena JS (UTF-8) a la memoria wasm y devuelve [puntero, longitud en bytes].`,
      `function __writeStr(s) {`,
      `  const b = __enc.encode(String(s));`,
      `  const p = __exports.__alloc_u8(b.length);`,
      `  new Uint8Array(__exports.memory.buffer, p, b.length).set(b);`,
      `  return [p, b.length];`,
      `}`,
    );
  }
  if (dec.has('__writeF64Array')) {
    helpers.push(
      `// Copia un array de JS a la memoria wasm y devuelve [puntero, longitud].`,
      `function __writeF64Array(a) {`,
      `  const f = a instanceof Float64Array ? a : Float64Array.from(a);`,
      `  const p = __exports.__alloc_f64(f.length);`,
      `  new Float64Array(__exports.memory.buffer, p, f.length).set(f);`,
      `  return [p, f.length];`,
      `}`,
    );
  }
  if (dec.has('__readF64Array')) {
    helpers.push(
      `function __readF64Array(ptr, len) {`,
      `  return new Float64Array(__exports.memory.buffer, ptr, len).slice();`,
      `}`,
    );
  }

  return [
    `// ${moduleName}.wasm.js — generado por Spork, no editar manualmente`,
    `const __wasmUrl = new URL("./${moduleName}.wasm", import.meta.url);`,
    `const __wasmBuf = typeof Bun !== "undefined"`,
    `  ? await Bun.file(__wasmUrl).arrayBuffer()`,
    `  : await fetch(__wasmUrl).then(r => r.arrayBuffer());`,
    `const __wasm = await WebAssembly.instantiate(__wasmBuf);`,
    `const __exports = __wasm.instance.exports;`,
    helpers.length ? helpers.join('\n') : '',
    '',
    fns.join('\n\n'),
  ].filter(l => l !== '').join('\n');
}

function jsDocType(rustType: string): string {
  switch (rustType) {
    case 'i32': case 'u32': case 'f32': case 'f64':
    case 'i8':  case 'u8':  case 'i16': case 'u16':
    case 'usize': case 'isize':          return 'number';
    case 'i64': case 'u64': case 'i128': case 'u128': return 'number';
    case 'bool':                          return 'boolean';
    case 'str':                           return 'string';
    case 'float_array':                   return 'Float64Array';
    default:                              return 'any';
  }
}

function emitWasmManifest(moduleName: string, meta: WasmExportMeta[]): string {
  return JSON.stringify({
    module:  `${moduleName}.wasm`,
    exports: meta.map(fn => ({
      name:    fn.name,
      params:  fn.params,
      returns: fn.returns,
    })),
  }, null, 2);
}

/** Como isFullyTyped, pero en la frontera wasm también vale float_array como parámetro (entra como puntero + longitud). */
function wasmFullyTyped(params: any[], returnType: string | null | undefined): boolean {
  return isFullyTyped(params.map((p: any) => p.typeName === 'float_array' ? { ...p, typeName: 'f64' } : p), returnType);
}

export function emitRustWasmPure(
  wasmBody: any[],
  moduleName: string,
  opts?: { cwd?: string }
): RustWasmPureEmitResult {
  RS_NATIVE_OPT = false;
  const ctx = new RustCtx();
  ctx.wasmMode = true;
  ctx.cwd = opts?.cwd;

  const exportedFns: string[]       = [];
  const exportMeta:  WasmExportMeta[] = [];
  const libParts:    string[]       = [];
  const staticBufs:  string[]       = [];
  let usesArrIn = false;

  // Camino tipado: si todas las funciones son escalares (int/float/bool) y están totalmente anotadas, Rust puro sin Any
  {
    const SC = new Set(['int','i8','i16','i32','i64','u8','u16','u32','u64','usize','isize','float','f64','f32','bool']);
    const fns = (wasmBody as any[]).filter(n => n.type === 'FunctionDef');
    // structs con todos los campos escalares: se aplanan en la frontera (parámetros) o se devuelven como objeto
    const sdefs = new Map<string, { name: string; type: string }[]>();
    for (const n of wasmBody as any[]) if (n.type === 'StructDef' && (n.fields ?? []).length && n.fields.every((f: any) => SC.has(f.typeName))) sdefs.set(n.name, n.fields.map((f: any) => ({ name: f.name, type: f.typeName === 'bool' ? 'bool' : wasmPureType(f.typeName) })));
    const BD = (t: any) => SC.has(t) || t === 'float_array' || t === 'str' || sdefs.has(t);
    const typedOk = fns.length > 0 && (wasmBody as any[]).every((n: any) => n.type === 'FunctionDef' || n.type === 'StructDef') && fns.every((n: any) => n.type === 'FunctionDef' && (n.decorators ?? []).every((d: string) => d === '@memo')
      && (n.params ?? []).every((p: any) => BD(p.typeName) && !p.splat && !p.defaultValue) && BD(n.returnType));
    const pureSpork = fns.length > 0 && (wasmBody as any[]).every((n: any) => n.type === 'FunctionDef' || n.type === 'StructDef');
    if (pureSpork && !typedOk) {
      // sin anotar o con tipos no soportados: error claro (ya no se cae a Any)
      for (const n of fns) {
        for (const p of n.params ?? []) if (!BD(p.typeName) || p.splat || p.defaultValue) throw new Error(`wasmc{}: el parámetro '${p.name}' de '${n.name}' necesita un tipo soportado (int, i32, f64, bool, str, float_array o un struct de campos escalares)${p.typeName ? `; encontrado '${p.typeName}'` : ''}`);
        if (!BD(n.returnType)) throw new Error(`wasmc{}: '${n.name}' necesita un tipo de retorno soportado (-> int, f64, bool, str, float_array o struct escalar)${n.returnType ? `; encontrado '${n.returnType}'` : ''}`);
        const bad = (n.decorators ?? []).find((d: string) => d !== '@memo');
        if (bad) throw new Error(`wasmc{}: decorador ${bad} no soportado en '${n.name}'`);
      }
    }
    if (typedOk && !/^\s*#\s*TYPED\s*:\s*false/m.test(String((opts as any)?.source ?? ''))) {
      const r = emitTyped({ type: 'Program', body: wasmBody } as any, { wasm: true });
      if (!r.errors.length) {
        const meta: WasmExportMeta[] = fns.map((n: any) => ({
          name: n.name,
          params: (n.params ?? []).map((p: any) => sdefs.has(p.typeName) ? { name: p.name, type: 'struct', fields: sdefs.get(p.typeName) } : wasmMetaParams([p])[0]),
          returns: sdefs.has(n.returnType) ? 'struct' : n.returnType === 'float_array' ? 'float_array' : wasmPureType(n.returnType),
          returnKind: sdefs.has(n.returnType) ? 'struct' : n.returnType === 'float_array' ? 'float_array' : n.returnType === 'str' ? 'str' : 'scalar',
          ...(sdefs.has(n.returnType) ? { retFields: sdefs.get(n.returnType) } : {}),
        } as any));
        const code = ['// Generado por Spork (wasmc{} tipado): Rust puro, sin runtime.', '', r.code.replace(/^\/\/ Generado[^\n]*\n\n/, '')].join('\n');
        return { code, exportedFns: fns.map((n: any) => n.name), exportMeta: meta, glueJs: emitWasmGlue(moduleName, meta), manifestJson: emitWasmManifest(moduleName, meta), warnings: r.warnings };
      }
      throw new Error(`wasmc{}: ${r.errors[0]}${r.errors.length > 1 ? ` (+${r.errors.length - 1} más)` : ''}`);
    }
  }

  for (const node of wasmBody) {
    const n = node as any;
    if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') {
      ctx.userFns.add(n.name);
      ctx.userFnParams.set(n.name, (n.params ?? []).filter((p: any) => !p.splat).length);
      if (isFullyTyped(n.params ?? [], n.returnType)) {
        ctx.typedFuncs.set(n.name, { params: n.params ?? [], ret: n.returnType });
        if ((n.decorators ?? []).includes('@memo')) {
          const innerName = `__${rustIdent(n.name)}_inner`;
          ctx.userFns.add(innerName);
          ctx.userFnParams.set(innerName, (n.params ?? []).filter((p: any) => !p.splat).length);
          ctx.typedFuncs.set(innerName, { params: n.params ?? [], ret: n.returnType });
        }
      }
    }
  }

  for (const node of wasmBody) {
    const n = node as any;

    if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') {
      if (!wasmFullyTyped(n.params ?? [], n.returnType)) {
        ctx.warnings.push(`wasmc{}: función '${n.name}' ignorada — todos los parámetros y el tipo de retorno deben estar anotados`);
        continue;
      }

      const safeName = rustIdent(n.name);
      const hasArrIn = (n.params ?? []).some((p: any) => p.typeName === 'float_array');
      if (hasArrIn) usesArrIn = true;
      const nativeMode = (hasArrIn || n.returnType === 'float_array') && wasmNativeBody(n);
      const paramSig = hasArrIn
        ? wasmSigParams(n.params ?? [])
        : (n.params ?? []).map((p: any) =>
            `${rustIdent(p.name)}: ${wasmPureType(p.typeName)}`
          ).join(', ');
      const retType  = wasmPureType(n.returnType);

      if (n.returnType === 'float_array' && nativeMode) {
        const bufName = `__BUF_${safeName.toUpperCase()}`;
        staticBufs.push(`static mut ${bufName}: Vec<f64> = Vec::new();`);
        ctx.pushScope();
        const savedEnvA = ctx.pushTypeEnv();
        const savedNativeA = ctx.inNativeCtx;
        for (const p of (n.params ?? []) as any[]) {
          ctx.declare(p.name);
          ctx.setNativeType(p.name, p.typeName === 'float_array' ? 'Vec<f64>' : wasmPureType(p.typeName));
        }
        ctx.inNativeCtx = true;
        const nbody = emitBodyNativeReturn(n.body ?? [], ctx, 'Vec<f64>', 1);
        ctx.inNativeCtx = savedNativeA;
        ctx.restoreTypeEnv(savedEnvA);
        ctx.popScope();
        libParts.push([
          `#[unsafe(no_mangle)]`,
          `pub unsafe extern "C" fn ${safeName}(${paramSig}) {`,
          wasmArrPrologue(n.params ?? []),
          `    let __vec: Vec<f64> = (|| -> Vec<f64> {`,
          nbody.split('\n').map((l: string) => '    ' + l).join('\n'),
          `    })();`,
          `    ${bufName} = __vec;`,
          `}`,
          ``,
          `#[unsafe(no_mangle)]`,
          `pub unsafe extern "C" fn __${safeName}_ptr() -> i32 { ${bufName}.as_ptr() as i32 }`,
          ``,
          `#[unsafe(no_mangle)]`,
          `pub unsafe extern "C" fn __${safeName}_len() -> i32 { ${bufName}.len() as i32 }`,
        ].join('\n'));
        exportedFns.push(n.name, `__${n.name}_ptr`, `__${n.name}_len`);
        exportMeta.push({ name: n.name, params: wasmMetaParams(n.params ?? []), returns: 'float_array', returnKind: 'float_array' });
        continue;
      }

      if (n.returnType === 'float_array') {
        const bufName = `__BUF_${safeName.toUpperCase()}`;
        staticBufs.push(`static mut ${bufName}: Vec<f64> = Vec::new();`);

        ctx.pushScope();
        for (const p of (n.params ?? []) as any[]) ctx.declare(p.name);
        const body = emitBodyWithImplicitReturn(n.body ?? [], ctx, 1);
        ctx.popScope();

        const faConv = (n.params ?? []).map((p: any) => wasmParamToValue(p)).join('\n');

        libParts.push([
          `#[unsafe(no_mangle)]`,
          `pub unsafe extern "C" fn ${safeName}(${paramSig}) {`,
          faConv,
          `    let __result: Any = (|| -> Any {`,
          body.split('\n').map(l => '    ' + l).join('\n'),
          `    })();`,
          `    let vec: Vec<f64> = match &__result {`,
          `        Any::Array(rc) => rc.borrow().iter().map(|v| spork_to_num(v)).collect(),`,
          `        Any::Num(x) => vec![*x],`,
          `        _ => vec![],`,
          `    };`,
          `    ${bufName} = vec;`,
          `}`,
          ``,
          `#[unsafe(no_mangle)]`,
          `pub unsafe extern "C" fn __${safeName}_ptr() -> i32 { ${bufName}.as_ptr() as i32 }`,
          ``,
          `#[unsafe(no_mangle)]`,
          `pub unsafe extern "C" fn __${safeName}_len() -> i32 { ${bufName}.len() as i32 }`,
        ].join('\n'));

        exportedFns.push(n.name, `__${n.name}_ptr`, `__${n.name}_len`);
        exportMeta.push({
          name:       n.name,
          params:     wasmMetaParams(n.params ?? []),
          returns:    'float_array',
          returnKind: 'float_array',
        });
        continue;
      }

      if (n.returnType === 'str') {
        const safeName = rustIdent(n.name);
        const bufName  = `__STRBUF_${safeName.toUpperCase()}`;
        staticBufs.push(`static mut ${bufName}: Vec<u8> = Vec::new();`);

        ctx.pushScope();
        for (const p of (n.params ?? []) as any[]) ctx.declare(p.name);
        const body = emitBodyWithImplicitReturn(n.body ?? [], ctx, 1);
        ctx.popScope();

        const paramConvIn = (n.params ?? []).map((p: any) => wasmParamToValue(p)).join('\n');

        libParts.push([
          `#[unsafe(no_mangle)]`,
          `pub unsafe extern "C" fn ${safeName}(${wasmSigParams(n.params ?? [])}) {`,
          paramConvIn,
          `    let __ret: Any = (|| -> Any {`,
          body.split('\n').map((l: string) => '    ' + l).join('\n'),
          `    })();`,
          `    let s = spork_to_str(&__ret);`,
          `    ${bufName} = s.into_bytes();`,
          `}`,
          ``,
          `#[unsafe(no_mangle)]`,
          `pub unsafe extern "C" fn __${safeName}_ptr() -> i32 { ${bufName}.as_ptr() as i32 }`,
          ``,
          `#[unsafe(no_mangle)]`,
          `pub unsafe extern "C" fn __${safeName}_len() -> i32 { ${bufName}.len() as i32 }`,
        ].join('\n'));

        exportedFns.push(n.name, `__${n.name}_ptr`, `__${n.name}_len`);
        exportMeta.push({
          name:       n.name,
          params:     wasmMetaParams(n.params ?? []),
          returns:    'str',
          returnKind: 'str',
        });
        continue;
      }

      if (hasArrIn && !nativeMode) {
        ctx.pushScope();
        for (const p of (n.params ?? []) as any[]) ctx.declare(p.name);
        const body = emitBodyWithImplicitReturn(n.body ?? [], ctx, 1);
        ctx.popScope();
        const conv = retType === 'i32' && n.returnType === 'bool' ? `if spork_truthy(&__r) { 1 } else { 0 }`
                   : `spork_to_num(&__r) as ${retType}`;
        libParts.push([
          `#[unsafe(no_mangle)]`,
          `pub unsafe extern "C" fn ${safeName}(${paramSig}) -> ${retType} {`,
          (n.params ?? []).map((p: any) => wasmParamToValue(p)).join('\n'),
          `    let __r: Any = (|| -> Any {`,
          body.split('\n').map((l: string) => '    ' + l).join('\n'),
          `    })();`,
          `    ${conv}`,
          `}`,
        ].join('\n'));
        exportedFns.push(n.name);
        exportMeta.push({ name: n.name, params: wasmMetaParams(n.params ?? []), returns: retType, returnKind: 'scalar' });
        continue;
      }

      const hasMemoWasmc = (n.decorators ?? []).includes('@memo');

      ctx.pushScope();
      const savedEnv    = ctx.pushTypeEnv();
      const savedNative = ctx.inNativeCtx;
      for (const p of (n.params ?? []) as any[]) {
        ctx.declare(p.name);
        ctx.setNativeType(p.name, p.typeName === 'float_array' ? 'Vec<f64>' : wasmPureType(p.typeName));
      }
      ctx.inNativeCtx = true;
      let nativeBody = emitBodyNativeReturn(n.body ?? [], ctx, retType, 1);
      ctx.inNativeCtx = savedNative;
      ctx.restoreTypeEnv(savedEnv);
      ctx.popScope();

      if (hasMemoWasmc) {
        const innerName = `__${safeName}_inner`;
        const isCopy = !['String'].includes(retType);
        const keyType = (n.params ?? []).length === 1
          ? wasmPureType((n.params as any[])[0].typeName)
          : `(${(n.params ?? []).map((p: any) => wasmPureType(p.typeName)).join(', ')})`;
        const keyExpr = (n.params ?? []).length === 1
          ? rustIdent((n.params as any[])[0].name)
          : `(${(n.params ?? []).map((p: any) => rustIdent(p.name)).join(', ')})`;
        const paramNames = (n.params ?? []).map((p: any) => rustIdent(p.name));
        const recursiveRe = new RegExp(`\\b${safeName}\\(`, 'g');
        const innerBodyCached = nativeBody.replace(recursiveRe, `${innerName}(`).replace(
          /return ([^;]+);/g,
          `let __memo_r = $1;\n    CACHE.with(|c| c.borrow_mut().insert(${keyExpr}, __memo_r));\n    return __memo_r;`
        );
        libParts.push([
          `fn ${innerName}(${paramSig}) -> ${retType} {`,
          `    thread_local! {`,
          `        static CACHE: std::cell::RefCell<std::collections::HashMap<${keyType}, ${retType}>>`,
          `            = std::cell::RefCell::new(std::collections::HashMap::new());`,
          `    }`,
          `    if let Some(__hit) = CACHE.with(|c| c.borrow().get(&${keyExpr}).copied()) { return __hit; }`,
          innerBodyCached,
          `}`,
          ``,
          `#[unsafe(no_mangle)]`,
          `pub extern "C" fn ${safeName}(${paramSig}) -> ${retType} {`,
          `    ${innerName}(${paramNames.join(', ')})`,
          `}`,
        ].join('\n'));
      } else {
        libParts.push([
          `#[unsafe(no_mangle)]`,
          `pub ${hasArrIn ? 'unsafe ' : ''}extern "C" fn ${safeName}(${paramSig}) -> ${retType} {`,
          wasmArrPrologue(n.params ?? []),
          nativeBody,
          `}`,
        ].join('\n'));
      }

      exportedFns.push(n.name);
      exportMeta.push({
        name:       n.name,
        params:     wasmMetaParams(n.params ?? []),
        returns:    retType,
        returnKind: 'scalar',
      });
      continue;
    }

    if (n.type === 'RawRust') {
      const raw = resolveRawCode(n, ctx.cwd, ctx.warnings);
      libParts.push(raw);
      continue;
    }

    if (['RawBun','RawHtml','RawPython','RawJs','RawTs'].includes(n.type)) {
      ctx.warnings.push(`${n.type} — ignorado dentro de wasmc{}`);
      continue;
    }
  }

  if (usesArrIn) {
    libParts.push([
      `static mut __INBUFS: Vec<Vec<f64>> = Vec::new();`,
      `// Reserva n f64 en la memoria wasm para que JS escriba un array de entrada; se liberan con __free_inputs() tras la llamada.`,
      `#[unsafe(no_mangle)]`,
      `pub unsafe extern "C" fn __alloc_f64(n: i32) -> i32 { let mut v: Vec<f64> = vec![0.0; n.max(1) as usize]; let p = v.as_mut_ptr() as i32; __INBUFS.push(v); p }`,
      ``,
      `#[unsafe(no_mangle)]`,
      `pub unsafe extern "C" fn __free_inputs() { __INBUFS.clear(); }`,
    ].join('\n'));
    exportedFns.push('__alloc_f64', '__free_inputs');
  }

  const code = [
    '// Generado por emitter_rs.ts — Spork wasmc{} → Rust puro (sin wasm-bindgen)',
    '// No editar manualmente.',
    '#![allow(unused_variables, unused_mut, dead_code, unused_imports, non_snake_case,',
    '         unreachable_code, unused_assignments, static_mut_refs, unused_parens, non_camel_case_types)]',
    '',
    'mod runtime;',
    'mod prelude;',
    '',
    'use runtime::*;',
    'use prelude::*;',
    'use std::rc::Rc;',
    'use std::cell::RefCell;',
    '',
    ...staticBufs,
    staticBufs.length ? '' : '',
    ...libParts,
  ].filter((l, i, arr) => !(l === '' && arr[i-1] === '')).join('\n');

  const glueJs      = emitWasmGlue(moduleName, exportMeta);
  const manifestJson = emitWasmManifest(moduleName, exportMeta);

  return { code, exportedFns, exportMeta, glueJs, manifestJson, warnings: ctx.warnings };
}

/** quita los paréntesis que envuelven TODA la expresión (rustc avisa de unused_parens en `let x: T = (e);`); si solo envuelven un tramo, no toca nada */
function stripOuterParens(e: string): string {
  const t = e.trim();
  if (t.length < 2 || t[0] !== '(' || t[t.length - 1] !== ')') return e;
  let d = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '(') d++;
    else if (t[i] === ')' && --d === 0 && i < t.length - 1) return e;
  }
  return d === 0 ? t.slice(1, -1) : e;
}
