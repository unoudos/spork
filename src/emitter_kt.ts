import { LM, markLine, stripMarks, saveMap } from './errmap';
// emitter_kt.ts — Compila Spork a Kotlin nativo (sin WebView)
//
// Emite código Kotlin puro (.kt) desde el AST de Spork, igual que
// emitter_rs.ts produce Rust. Cada def → fun, struct → data class,
// loop → while(true), case → when, etc.
//
// Se activa con la directiva #@kt en la primera línea del .spk,
// SIN import "gui" (o con "# @kt native" forzando este modo aunque
// el .spk tenga import "gui").
//
// Para .spk con import "gui" + #@kt (Android WebView + OkHttp bridge +
// kotlin{} como @JavascriptInterface), ver './emitter_gui_kt' —
// buildKtGui() allí importa hasKtHeader() de este archivo.
//
// Uso en spork_kt.ts:
//   import { compileKtNative, hasKtHeader, ktMode, isKtSpk } from './emitter_kt';
//   import { buildKtGui } from './emitter_gui_kt';
//
// Directiva de activación (en la primera línea del .spk):
//   # @kt android
//   # @kt native          ← fuerza modo native aunque tenga import "gui"
//
// ─────────────────────────────────────────────────────────────────────────────

import { isVisual as isGuiSpk } from './core/emitter_web';
import { shakeKt } from './deadcode';
import { KT_PRELUDE_D } from './emitter_kt_prelude_d';
import { emitKtExprBase, unparen, ktChild, ktCompoundAssign, KT_PRELUDE_FUNCS, isKtFloatLiteral, sanitizeKtId, isBigIntLiteralValue, ktBigIntFromDigits } from './emitter_kt_shared';
import { trySplit, isFnNode } from './retype_split';
import { checkTypes } from './core/checker';   // anota cada nodo con su tipo inferido (n.__ty) antes de emitir
import { collectUserFuncs } from './spork';

// emitter_core.ts aún no está en el proyecto. Hasta entonces:
//  · resolveRawCode: spork.ts ya lee los `use: "archivo"` al cargar (rellena n.code).
//  · bun{} / rust{} dentro de #@kt (analyze*/build*Bridge*): sin soporte → se avisa y se omiten.
const resolveRawCode = (n: any, _cwd?: string, _warnings?: string[]): string => n.code ?? '';
import { tokenize } from './core/lexer';
import { Parser } from './core/parser';
import { resolveNamedArgs } from './core/named_args';
import * as path from 'node:path';
import * as fs   from 'node:fs';

// ── Colores CLI ───────────────────────────────────────────────────────────────

const C = {
  reset: '\x1b[0m', bright: '\x1b[1m',
  green: '\x1b[32m', red: '\x1b[31m',
  yellow: '\x1b[33m', cyan: '\x1b[36m', gray: '\x1b[90m',
};
const ok   = (m: string) => process.stdout.write(`${C.green}✔${C.reset} ${m}\n`);
const err  = (m: string) => process.stdout.write(`${C.red}✘${C.reset} ${m}\n`);
const warn = (m: string) => process.stdout.write(`${C.yellow}⚠${C.reset} ${m}\n`);
const info = (m: string) => process.stdout.write(`${C.cyan}ℹ${C.reset} ${m}\n`);

// ── Detección de archivos #@kt ────────────────────────────────────────────────

/** Devuelve true si el .spk tiene la directiva # @kt en el encabezado */
export function hasKtHeader(source: string): boolean {
  return /^#\s*@kt\b/m.test(source);
}

/** Devuelve el modo kt: 'gui' (WebView) | 'compose' (Jetpack Compose nativo) | 'native' (Kotlin puro) | null.
 *  #@kt jetpack  (alias: compose, jp; también con prefijo "--": #@kt --jp) → Compose nativo, sin import "web". */
export function ktMode(source: string, dir?: string): 'gui' | 'compose' | 'native' | 'service' | null {
  if (!hasKtHeader(source)) return null;
  const m = source.match(/^#\s*@kt\s+(?:--)?(\w+)/m);
  if (m && /^(jetpack|compose|jp)$/i.test(m[1])) return 'compose';
  if (m && m[1] === 'native') return 'native';
  if (m && /^(service|servicio|daemon|bg)$/i.test(m[1])) return 'service';   // #@kt service → foreground service Android
  // Si tiene import "gui" y no se especifica native → GUI
  if (isGuiSpk(source, dir)) return 'gui';
  return 'native';
}

/** True si el archivo debe compilarse con el target kt */
export function isKtSpk(source: string): boolean {
  return hasKtHeader(source);
}

/** Igual que hasRustBlock (spork_rs.ts): detecta un kotlin{} suelto en
 *  cualquier parte del archivo, SIN necesitar la directiva #@kt — así
 *  "spork run archivo.spk" puede auto-redirigir a compileKtNative aunque
 *  el .spk no diga explícitamente que es un archivo kt. */
export function hasKotlinBlock(source: string): boolean {
  for (const line of source.split('\n')) {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('#')) continue;
    if (/\bkotlin\s*\{/.test(trimmed)) return true;
  }
  return false;
}

// ─────────────────────────────────────────────────────────────────────────────
// MODO 2 — NATIVE: emisor AST → Kotlin puro
// ─────────────────────────────────────────────────────────────────────────────

// ── Tipos Spork → Kotlin ──────────────────────────────────────────────────────

// Busca una librería .spk: carpeta del fuente, su libs/, y lo mismo subiendo hasta 3 carpetas (y SPORK_LIBS si existe)
function ktFindLib(dir: string, libFile: string): string | undefined {
  const dirs: string[] = [];
  let d = path.resolve(dir);
  for (let i = 0; i < 4; i++) { dirs.push(d, path.join(d, 'libs')); const up = path.dirname(d); if (up === d) break; d = up; }
  if (process.env.SPORK_LIBS) dirs.push(path.resolve(process.env.SPORK_LIBS));
  return dirs.map(x => path.join(x, libFile)).find(x => fs.existsSync(x));
}

function sporkTypeToKt(t: string | null | undefined): string {
  if (!t) return 'Any?';
  // Tipos parametrizados: array<T>, list<T>, dict<K,V>, hash<K,V> — el
  // parser (parseStructFieldType/parseTypeAnnotation, parser.ts) los
  // deja como un string literal "base<inner>" sin descomponer. Sin este
  // chequeo caían al default de más abajo, que solo capitaliza la
  // PRIMERA letra del string completo: "array<Producto>" se convertía
  // en "Array<Producto>" — el Array nativo de tamaño FIJO de Kotlin, no
  // MutableList — que no compila contra un mutableListOf(...) ni
  // soporta .add()/.push(). Bug real (struck2.spk, campo
  // `productos: array<Producto>`).
  const genericMatch = /^([A-Za-z_][A-Za-z0-9_]*)<(.+)>$/.exec(t);
  if (genericMatch) {
    const [, base, innerRaw] = genericMatch;
    if (base === 'array' || base === 'list') {
      return `MutableList<${sporkTypeToKt(innerRaw)}>`;
    }
    if (base === 'dict' || base === 'hash') {
      // Corta en la primera coma de profundidad 0 (clave, valor). Si no
      // hay coma (alguien escribió solo "dict<Tipo>"), asume String
      // como clave — mismo default que el 'dict'/'hash' simple de abajo.
      let depth = 0, splitAt = -1;
      for (let i = 0; i < innerRaw.length; i++) {
        if (innerRaw[i] === '<') depth++;
        else if (innerRaw[i] === '>') depth--;
        else if (innerRaw[i] === ',' && depth === 0) { splitAt = i; break; }
      }
      if (splitAt !== -1) {
        const k = innerRaw.slice(0, splitAt).trim();
        const v = innerRaw.slice(splitAt + 1).trim();
        return `MutableMap<${sporkTypeToKt(k)}, ${sporkTypeToKt(v)}>`;
      }
      return `MutableMap<String, ${sporkTypeToKt(innerRaw)}>`;
    }
    // Genérico desconocido (p. ej. un struct de usuario parametrizado) —
    // se deja pasar recursando solo la parte interna, en vez del
    // capitalize-de-todo-el-string del default.
    return `${base.charAt(0).toUpperCase() + base.slice(1)}<${sporkTypeToKt(innerRaw)}>`;
  }
  switch (t) {
    case 'Float32Array': case 'Float64Array': case 'Uint8ClampedArray': case 'Int32Array': return 'SporkTyped';
    case 'int':    return 'Int';
    case 'float':  return 'Double';
    case 'bool':   return 'Boolean';
    case 'str':
    case 'string': return 'String';
    // 'array' SIN parámetro genérico ("nums: array = [...]") es alias de
    // 'list' — Spork no distingue entre los dos cuando no se anota el
    // tipo de elemento. Sin este alias, "array" (a diferencia de
    // "array<Producto>", que SÍ tiene su propio case más arriba — ver
    // genericMatch) caía al default de abajo, que solo capitaliza la
    // primera letra del string ENTERO: "array" → "Array" — el Array
    // nativo de tamaño FIJO de Kotlin, que además exige un parámetro de
    // tipo ("Array<T>"); sin él, "one type argument expected for class
    // Array<T>". Bug real (typed_assign.spk: `nums: array = [1, 2, 3]`).
    case 'list':
    case 'array':  return 'MutableList<Any?>';
    case 'dict':
    case 'hash':   return 'MutableMap<String, Any?>';
    case 'void':
    case 'nil':    return 'Unit';
    case 'any':    return 'Any?';
    // Tipos numéricos con tamaño explícito (mismos nombres que usa el
    // target Rust): Kotlin no tiene un tipo de 128 bits nativo, así que
    // i128/u128 van a BigInteger; el resto mapea 1:1 a su equivalente JVM.
    case 'f32':    return 'Float';
    case 'f64':    return 'Double';
    case 'i8':     return 'Byte';
    case 'i16':    return 'Short';
    case 'i32':    return 'Int';
    case 'i64':    return 'Long';
    case 'i128':   return 'java.math.BigInteger';
    case 'u8':     return 'UByte';
    case 'u16':    return 'UShort';
    case 'u32':    return 'UInt';
    case 'u64':    return 'ULong';
    case 'u128':   return 'java.math.BigInteger';
    case 'isize':
    case 'usize':  return 'Long';
    default:       return t.charAt(0).toUpperCase() + t.slice(1);
  }
}

/** Construye la lista de parámetros Kotlin de una función/método a partir
 *  de los ParamDef de Spork — honra los tres casos que antes se perdían
 *  en silencio al generar solo `nombre: Tipo`:
 *  - `*nums`   (splat)  → `vararg nums: ElemTipo` (Int por defecto si no
 *    se anotó; así `nums` queda usable como IntArray dentro del cuerpo —
 *    .reduce(), indexado, iteración — y el call-site puede pasar N
 *    argumentos sueltos en vez de una lista).
 *  - `**kwargs` (kwargs) → `kwargs: Map<String, Any?> = emptyMap()` (no
 *    hay equivalente nativo de kwargs en Kotlin; un Map con default vacío
 *    es lo más parecido sin forzar al llamador a pasar algo siempre).
 *  - `nombre = valor` (defaultValue) → `nombre: Tipo = valor`, para que
 *    el call-site pueda omitir el argumento como en Spork.
 */
function emitKtParamList(
  params: any[],
  ctx: KtCtx,
  inferredParams: (string | null)[] = [],
): string {
  return (params ?? []).map((p: any, i: number) => {
    const pname = sanitizeId(p.name ?? p);
    if (p?.splat) {
      const elemT = p.typeName ? sporkTypeToKt(p.typeName) : 'Any?';
      return `vararg ${pname}: ${elemT}`;
    }
    if (p?.kwargs) {
      const elemT = p.typeName ? sporkTypeToKt(p.typeName) : 'Any?';
      return `${pname}: Map<String, ${elemT}> = emptyMap()`;
    }
    const t = p?.typeName
      ? sporkTypeToKt(p.typeName)
      : (inferredParams[i] ?? 'Any?');
    let sig = `${pname}: ${t}`;
    if (p?.defaultValue) sig += ` = ${emitExprKt(p.defaultValue, ctx)}`;
    return sig;
  }).join(', ');
}

/** Para una llamada que reenvía los parámetros tal cual (p.ej. el wrapper
 *  @memo llamando a su __memoImpl): un parámetro splat hay que reesparcirlo
 *  con `*` o Kotlin lo pasaría como un único array donde se esperan
 *  elementos sueltos. */
function emitKtForwardArgs(params: any[]): string {
  return (params ?? []).map((p: any) => {
    const pname = sanitizeId(p.name ?? p);
    return p?.splat ? `*${pname}` : pname;
  }).join(', ');
}

/** Si `value` es un lambda literal (`->(x) { ... }`) asignado directamente
 *  a una variable sin tipo Spork explícito, Kotlin exige un tipo explícito
 *  en los parámetros del lambda — salvo que la propia variable lleve una
 *  anotación de tipo función (`(Int) -> Int`), de la que Kotlin SÍ puede
 *  inferir los parámetros. `var doble = { x -> x * 2 }` no compila; `var
 *  doble: (Int) -> Int = { x -> x * 2 }` sí. inferKtExprType ya sabe
 *  calcular esa firma (heurística sobre cómo se usa cada parámetro en el
 *  cuerpo) — aquí solo se conecta con la emisión de Assign/LocalVar, que
 *  antes la ignoraba por completo. */
/** Un lambda sin parámetros que usa `it` (de `_`) y se castea a (Any?) -> Any? necesita `it` explícito. */
function ktItParam(fn: string): string {
  if (!fn.startsWith('{') || !/\bit\b/.test(fn)) return fn;
  if (/^\{\s*\w+(\s*:\s*[^,>]+)?(\s*,\s*\w+(\s*:\s*[^,>]+)?)*\s*->/.test(fn)) return fn;
  return fn.replace(/^\{\s*/, '{ it: Any? -> ');
}

/** ¿El cuerpo usa el parámetro implícito `_` (→ `it` en Kotlin)? */
function usesImplicitIt(n: any): boolean {
  if (!n || typeof n !== 'object') return false;
  if (n.type === 'Identifier' && (n.name ?? n.value) === '_') return true;
  if (n.type === 'Lambda' && (n.params ?? []).length === 0) return false;   // un lambda anidado sin params tiene su propio `it`
  for (const k of Object.keys(n)) { const v = (n as any)[k]; if (Array.isArray(v) ? v.some(usesImplicitIt) : usesImplicitIt(v)) return true; }
  return false;
}

function lambdaTypeSuffix(value: any, ctx: KtCtx): string {
  if (!value || value.type !== 'Lambda') return '';
  if ((value.params ?? []).length === 0 && (value.body ?? []).some(usesImplicitIt)) return ': (Any?) -> Any?';
  const t = inferKtExprType(value, new Map(), ctx.inferredReturnTypes);
  return t ? `: ${t}` : '';
}

function sanitizeId(name: string): string {
  // Delegado por completo a sanitizeKtId (emitter_kt_shared.ts) — mismo
  // patrón que rustIdent en emitter_rs.ts: una sola tabla combinada de
  // reservadas+colisiones de stdlib y un único punto de rename, usado
  // tanto por este archivo como por el emitter base compartido, para que
  // las dos rutas de emisión de Call/FunctionDef nunca diverjan.
  return sanitizeKtId(name);
}

// ── Contexto de emisión ───────────────────────────────────────────────────────

interface KtCtx {
  impSeq?: number;
  usesTyped?: boolean;
  indent:    number;
  errors:    string[];
  warnings:  string[];
  structs:   Set<string>;   // nombres de data class ya declarados
  /** campos de cada struct (nombres): permite emitir `p.campo` nativo (tipado) en vez de __sporkProp(p, "campo") (Any?) */
  structFieldNames: Map<string, string[]>;
  enums:     Map<string, string[]>;   // enum Color { Rojo, … } → variantes (se emite como `enum class`)
  // Tipos Kotlin (ya resueltos vía sporkTypeToKt) de los campos de cada
  // struct, en orden — usado por el hook structFieldKtType que se pasa
  // a emitKtExprBase (ver el comentario largo en KtExprOpts,
  // emitter_kt_shared.ts) para tipar correctamente un argumento de
  // colección vacía ([] / {}) en una llamada a un constructor de
  // struct.
  structFieldTypes: Map<string, string[]>;
  globalVars: Set<string>;
  /** Tipo Kotlin inferido de cada variable global en su punto de declaración.
   *  Usado para añadir cast (as T) cuando se reasigna con un valor Any?. */
  globalVarKtType: Map<string, string>;
  localVars:  Set<string>;
  /** Nombres de funciones ANIDADAS (def dentro de otro def) declaradas en
   *  el scope de la función actual — mismo ciclo de vida que localVars
   *  (se guarda/restaura al entrar/salir de cada función), pero aparte
   *  porque isUserFunc necesita distinguir "es una función" de "es una
   *  variable local" para decidir si una referencia suelta al nombre
   *  (sin llamarla) debe emitirse como ::nombre. Antes no existía ningún
   *  registro de nombres de función anidados — collectUserFuncs solo
   *  recorre el body de nivel superior — así que `return
   *  funcion_anidada` (devolverla como valor en vez de llamarla) se
   *  emitía como el Identifier suelto de siempre, que Kotlin no acepta
   *  como referencia invocable sin el prefijo ::. Bug real con pru.spk. */
  localFuncs: Set<string>;
  // Funciones con parámetros por defecto -> {n: nº params, req: nº obligatorios}; ver wrapFnValue
  defaultFuncs: Map<string, { n: number; req: number }>;
  inFunction: boolean;
  target:     string;       // 'kt'
  // Pila de etiquetas para `return@label` dentro de lambdas-valor (closures
  // ->(){...} asignados a una var, no lambdas inline de función). Kotlin
  // prohíbe un `return` no-local ahí ("'return' is prohibited here") salvo
  // que esté etiquetado — ver el override de 'Lambda' en emitExprKt. Vacío
  // = no estamos dentro de ninguna lambda que lo necesite, así que
  // case 'Return' sigue emitiendo un `return` normal (dentro de una
  // función de verdad, donde sí es válido).
  lambdaLabelStack: string[];
  lambdaLabelSeq:   number;
  // Nombres de variables que en algún punto del programa pasan por bigint().
  // Kotlin es estático (a diferencia de C#, que usa "dynamic" para esto) —
  // así que una var que empieza como Int y luego recibe un BigInteger no
  // compila salvo que se declare como BigInteger desde su primera asignación.
  // Se detecta con un escaneo previo (collectBigIntTaint) antes de emitir nada.
  bigIntVars: Set<string>;
  // Nombres de variable cuya asignación es (en algún punto) un literal de
  // hash (Dict/Object/HashLiteral) — se usan en 'IndexAssign' para saber
  // si releer el mismo índice en un compound-assign (`h["a"] += 5`)
  // necesita !! (Map.get() es nullable) o no (List.get() no lo es).
  // Escaneo plano vía collectMapVars, mismo estilo que bigIntVars.
  mapVars: Set<string>;
  // Para cada función de nivel superior con algún parámetro anotado
  // i128/u128 en el .spk: el índice (0-based) de esos parámetros. Sirve
  // para envolver en .toBigInteger() los argumentos pasados en la LLAMADA
  // (p.ej. un literal `fib(164)`), porque dentro del propio cuerpo de la
  // función el parámetro ya está cubierto por bigIntVars, pero eso no
  // afecta a quien la llama desde fuera.
  fnBigIntParamIdx: Map<string, Set<number>>;
  // true mientras se emite el cuerpo de una función cuyo tipo de retorno
  // resolvió a BigInteger (explícito i128/u128, o inferido) — así un
  // `return 1` literal dentro de ella se envuelve en .toBigInteger() en
  // vez de intentar devolver un Int donde Kotlin exige BigInteger.
  curFnRetIsBig: boolean;
  // Nombres de función de nivel superior cuyo returnType explícito es
  // i128/u128 — para que isBigIntExpr reconozca `fib(n-1)` como "ya
  // BigInteger" y no la envuelva otra vez (BigInteger no tiene su propio
  // .toBigInteger() identidad; llamarlo sobre algo que ya es BigInteger
  // es un error de compilación, no un no-op).
  fnBigIntReturn: Set<string>;
  // Nombres de variable que, en algún punto del programa, se reasignan a un
  // valor de categoría Kotlin incompatible con su primera asignación (Int
  // → String, Int → Boolean, null → Int, ...) — detectado por
  // collectReassignTaint antes de emitir nada. Igual que bigIntVars pero
  // generalizado a cualquier choque de tipo, no solo bigint(). Una variable
  // aquí se declara `: Any?` desde su primera línea en vez de inferir el
  // tipo Kotlin de ese primer valor, y entra en dynamicVars para que su
  // aritmética (si la tiene) se enrute por sporkAdd/sporkSub/...
  forcedDynamicVars: Set<string>;
  ktImports: Set<string>;  // import lines hoisted from kotlin{} blocks
  ktDeps:    string[];     // @ktDependency declarations
  // Parámetros sin typeName declarado (quedan como Any?) y variables que
  // heredan ese "Any?" al ser asignadas desde uno de ellos o desde una
  // llamada a una función sin tipo de retorno declarado. Mientras una
  // variable esté aquí, la aritmética sobre ella se enruta por las
  // funciones runtime sporkAdd/sporkSub/... en vez de +/-/*// nativos de
  // Kotlin (que no existen para Any?). Alcance de función, igual que
  // localVars — se guarda/restaura al entrar/salir de cada FunctionDef.
  dynamicVars: Set<string>;
  /** variables inicializadas con [] / {} sin tipo: Kotlin las emite MutableList<Any?> / MutableMap<Any?, Any?>, sus elementos son Any? */
  anyColls: Set<string>;
  // Tipo Kotlin concreto YA conocido (por anotación explícita de Spork)
  // de cada parámetro/variable visible en el scope actual — "Int",
  // "Double", etc. (sporkTypeToKt ya resuelto). Se guarda/restaura al
  // entrar/salir de una función, igual que localVars/dynamicVars. Único
  // uso hoy: evitar un `.toInt()`/`.toDouble()` redundante cuando
  // int()/float() se llaman sobre algo que YA es ese tipo — ver el
  // override de 'Call' (int/parse_int/to_int, float/parse_float/
  // to_float) en emitExprKt. Sin tracking de tipo por variable antes de
  // esto, esos cuatro casts envolvían SIEMPRE, sin mirar si hacía falta.
  varKtType: Map<string, string>;
  /** 'Struct.campo' de los campos struct que reciben `nil` en algún constructor: se emiten como `Tipo?` en la data class */
  nullableFields: Set<string>;
  /** la función actual no declara ni infiere tipo de retorno (Unit en Kotlin): un `return` sin valor es `return`, no `return null` */
  curFnRetUnit: boolean;
  // Nombres de funciones de nivel superior sin returnType declarado — una
  // llamada a una de estas es, por definición, una expresión dinámica
  // (Any?), aunque sus argumentos sean valores concretos.
  dynamicFns: Set<string>;
  // true en cuanto se emite algún sporkAdd/sporkSub/... — así el archivo
  // final solo incluye el bloque de runtime helpers si hace falta.
  usesSporkRuntime: boolean;
  // Igual que usesSporkRuntime pero para los bloques de runtime JSON/CSV
  // (KT_SPORK_JSON_RUNTIME / KT_SPORK_CSV_RUNTIME) — independientes entre
  // sí y de usesSporkRuntime porque no tienen nada que ver con la
  // aritmética dinámica; cada uno se inyecta en el .kt solo si el .spk
  // usa de verdad to_json/from_json o to_csv/from_csv.
  usesSporkJson: boolean;
  usesSporkCsv: boolean;
  // Igual que usesSporkJson/usesSporkCsv pero para las librerías de
  // matrices (mat_new/mat_get/...) y números complejos (complex/cpow/...)
  // portadas de prelude.rs — ver KT_SPORK_MATRIX_RUNTIME/KT_SPORK_COMPLEX_RUNTIME.
  usesSporkMatrix: boolean;
  usesSporkComplex: boolean;
  // Igual que usesSporkJson/usesSporkCsv pero para KT_SPORK_PRELUDE_B_RUNTIME
  // (deep_get/deep_set/word_wrap del grupo A — prelude_a.spk).
  usesSporkPreludeB: boolean;
  // __sporkProp (ver KT_SPORK_PROP_RUNTIME) — se inyecta solo si el .spk
  // usa de verdad acceso a propiedad (obj.campo) en algún punto.
  usesSporkProp: boolean;
  // __sporkIndex (ver KT_SPORK_INDEX_RUNTIME) — se inyecta solo si el
  // .spk indexa algo sin tipo estático conocido (obj.campo[i], etc.).
  usesSporkIndex: boolean;
  /** __sporkSlice (ver KT_SPORK_SLICE_RUNTIME) — se inyecta solo si el .spk
   *  usa slicing estilo Python/Ruby (str[a:b], arr[::-1], etc.). */
  usesSporkSlice: boolean;
  /** __sporkCall (ver KT_SPORK_CALL_RUNTIME) — se inyecta solo si el .spk
   *  invoca un callee arbitrario (hola()(), arr[0](), etc.), no una
   *  llamada con nombre simple. */
  usesSporkCall: boolean;
  usesSqlite: boolean;
  usesSporkOs: boolean;
  osUsed: Set<string>;   // qué funciones del runtime OS se usan (solo se emite esa parte)
  usesSporkBun: boolean;   // bloques bun { } → KT_SPORK_BUN_RUNTIME (requiere el runtime JSON)
  // __sporkFlattenDeep (ver KT_SPORK_PRELUDE_C_RUNTIME) — solo para
  // flat_map_deep (prelude_pipeline.spk).
  usesSporkPreludeC: boolean;
  // Resultado del pase inferDynamicSignatures — tipos Kotlin concretos
  // probados para parámetros/retornos que el .spk no anotó.
  inferredParamTypes: KtTypeMap;
  inferredReturnTypes: KtRetMap;
  /** nombres asignados exactamente una vez en todo el programa → se declaran con `val` */
  singleWrite: Set<string>;
  /** Variables de escritura única que guardan `lista[i]` de una lista tipada: `val y = xs.getOrNull(i)` (T?, nil si el índice
   *  está fuera de rango). Fuera de print/interpolación/`== nil` se leen con `!!`. */
  nilVars: Set<string>;
  /** Funciones de nivel superior que el verificador da por «sin valor» (nil) y cuyo resultado nadie usa: `fun f(...)` (Unit), no `: Any?`. */
  unitFns: Set<string>;
  /** Funciones «factoría»: su última expresión es un hash `{ f, g, ... }` con funciones. Devuelven una clase `SporkObj_<f>` que sigue siendo un
   *  MutableMap (todo el acceso dinámico del runtime funciona igual) pero con métodos tipados: `app.state(...)`/`ciudad.set(...)` son llamadas directas. */
  factories: Map<string, KtFactory>;      // clase → info
  fnFactory: Map<string, string>;         // función → clase
  factoryVars: Map<string, string>;       // variable global de escritura única → clase
  /** Estamos emitiendo el cuerpo de una función Unit de unitFns: `return x` pasa a `x` + `return`, `return nil` a `return`. */
  curFnUnit: boolean;
  // Nombres de función de nivel superior del propio .spk (de
  // collectUserFuncs) — usado por el hook isUserFunc que se pasa a
  // emitKtExprBase, para que call/invoke/partial/compose/pipe/reduce_compat
  // sepan emitir "::nombre" en vez del nombre suelto cuando una función se
  // pasa por nombre como valor. Ver el comentario de isUserFunc en
  // emitter_kt_shared.ts (KtExprOpts).
  userFuncs: Set<string>;
  // Aridad (número de parámetros declarados) de cada función de nivel
  // superior del propio .spk, y cuáles de ellas tienen un parámetro
  // splat (*nums → vararg en Kotlin). Usado por los hooks fnArity/
  // isVariadicFunc que se pasan a emitKtExprBase (KtExprOpts) para
  // decidir si un Spread (*args/...args) en una llamada puede emitirse
  // como `*expr.toTypedArray()` (solo válido contra vararg) o necesita
  // expandirse a posiciones fijas (expr[0], expr[1], ...) — ver
  // tryExpandFixedAritySpread en emitter_kt_shared.ts. Bug real:
  // suma3(x, y, z) (aridad fija 3) llamada como suma3(*args) generaba
  // "the spread operator (*foo) can only be applied in a vararg
  // position" de kotlinc.
  fnArity: Map<string, number>;
  fnVariadic: Set<string>;
  sourceDir: string;  // directorio del .spk principal
  usesXmlHelpers: boolean;
}

function makeKtCtx(): KtCtx {
  return {
    indent: 0,
    errors: [],
    warnings: [],
    structs: new Set(),
    enums: new Map(),
    structFieldNames: new Map(),
    structFieldTypes: new Map(),
    varKtType: new Map(),
    nullableFields: new Set(),
    curFnRetUnit: false,
    globalVars: new Set(),
    globalVarKtType: new Map(),
    localVars: new Set(),
    localFuncs: new Set(),
    defaultFuncs: new Map(),
    inFunction: false,
    lambdaLabelStack: [],
    lambdaLabelSeq: 0,
    target: 'kt',
    bigIntVars: new Set(),
    mapVars: new Set(),
    fnBigIntParamIdx: new Map(),
    curFnRetIsBig: false,
    fnBigIntReturn: new Set(),
    forcedDynamicVars: new Set(),
    ktImports: new Set(),
    ktDeps: [],
    anyColls: new Set<string>(),
    dynamicVars: new Set(['_']),   // el parámetro implícito `_` (→ it) no tiene tipo conocido: aritmética dinámica
    dynamicFns: new Set(),
    usesSporkRuntime: false,
    usesSporkJson: false,
    usesSporkCsv: false,
    usesSporkMatrix: false,
    usesSporkComplex: false,
    usesSporkPreludeB: false,
    usesSporkProp: false,
    usesSporkIndex: false,
    usesSporkSlice: false,
    usesSporkCall: false,
    usesSqlite: false,
    usesSporkOs: false,
    osUsed: new Set<string>(),
    usesSporkBun: false,
    usesSporkPreludeC: false,
    inferredParamTypes: new Map(),
    inferredReturnTypes: new Map(),
    singleWrite: new Set(),
    nilVars: new Set(),
    unitFns: new Set(),
    factories: new Map(),
    fnFactory: new Map(),
    factoryVars: new Map(),
    curFnUnit: false,
    userFuncs: new Set(),
    fnArity: new Map(),
    fnVariadic: new Set(),
    sourceDir: '',
    usesXmlHelpers: false,
  };
}

/** Bloque de funciones runtime para aritmética sobre valores sin tipo
 *  estático conocido (Any?) — el equivalente ligero, en Kotlin, de
 *  spork_add/spork_sub/spork_mul/spork_div en el target Rust. A diferencia
 *  de Rust, aquí NO se boxea todo el programa: solo entran en juego para
 *  los valores realmente dinámicos (parámetros sin tipo, retornos de
 *  funciones sin tipo declarado); el resto de Spork sigue compilando a
 *  operadores Kotlin nativos como hasta ahora. Se inyecta en el .kt solo
 *  cuando ctx.usesSporkRuntime queda en true tras emitir todo el archivo. */
const KT_SPORK_RUNTIME = `
// ── Runtime dinámico — operandos sin tipo estático conocido ─────────────────
// Generado porque este archivo mezcla aritmética con parámetros o retornos
// sin tipo declarado en el .spk. Equivalente ligero del Any +
// spork_add/sub/mul/div del target Rust: solo entra en juego para los
// valores dinámicos — todo lo demás sigue siendo Kotlin nativo normal.
private fun __sporkNum(v: Any?): Double = when (v) {
    is Int -> v.toDouble()
    is Long -> v.toDouble()
    is Double -> v
    is Float -> v.toDouble()
    is java.math.BigInteger -> v.toDouble()
    is String -> v.toDoubleOrNull() ?: 0.0
    is Boolean -> if (v) 1.0 else 0.0
    else -> 0.0
}
// Índice dinámico (Any?: variable de for, resultado de i-1…) sobre una lista tipada: el miembro get(Int) no aplica con Any?, así que entra esta
// extensión (los miembros tienen prioridad; con un Int normal ni se usa).
@Suppress("EXTENSION_SHADOWED_BY_MEMBER")
private operator fun <T> List<T>.get(i: Any?): T = this[__sporkNum(i).toInt()]
private operator fun <T> MutableList<T>.set(i: Any?, v: T) { this[__sporkNum(i).toInt()] = v }
// Coacciona cualquier valor dinámico a BigInteger SIN pasar por Double
// — a diferencia de __sporkNum, que trunca cualquier BigInteger a
// Double (y con él, toda la precisión de un entero de más de 15-17
// dígitos). Usado por sporkAdd/Sub/Mul/Div/Mod cuando detectan que
// alguno de los dos lados YA es BigInteger: ahí hay que mantener el
// otro lado también como BigInteger de punta a punta, en vez de volver
// a Double para la operación y perder justo la precisión por la que se
// usó BigInteger/i128/u128 en primer lugar. Bug real (sum.spk):
// "n + 1n" con "n" un BigInteger de 70 dígitos pasado vía bigint() —
// antes de este fix, sporkAdd solo miraba Int/String y caía al
// else -> __sporkNum(a) + __sporkNum(b), que convertía el BigInteger a
// Double y devolvía un resultado truncado/aproximado.
private fun __sporkBig(v: Any?): java.math.BigInteger = when (v) {
    is java.math.BigInteger -> v
    is Int -> java.math.BigInteger.valueOf(v.toLong())
    is Long -> java.math.BigInteger.valueOf(v)
    is Double -> v.toBigDecimal().toBigInteger()
    is Float -> v.toDouble().toBigDecimal().toBigInteger()
    is String -> v.toBigIntegerOrNull() ?: java.math.BigInteger.ZERO
    is Boolean -> if (v) java.math.BigInteger.ONE else java.math.BigInteger.ZERO
    else -> java.math.BigInteger.ZERO
}
private fun sporkAdd(a: Any?, b: Any?): Any? = when {
    a is java.math.BigInteger || b is java.math.BigInteger -> __sporkBig(a) + __sporkBig(b)
    a is String || b is String -> "\${a}\${b}"
    a is Int && b is Int       -> a + b
    else                        -> __sporkNum(a) + __sporkNum(b)
}
private fun sporkSub(a: Any?, b: Any?): Any? = when {
    a is java.math.BigInteger || b is java.math.BigInteger -> __sporkBig(a) - __sporkBig(b)
    a is Int && b is Int -> a - b
    else -> __sporkNum(a) - __sporkNum(b)
}
private fun sporkMul(a: Any?, b: Any?): Any? = when {
    a is java.math.BigInteger || b is java.math.BigInteger -> __sporkBig(a) * __sporkBig(b)
    a is Int && b is Int -> a * b
    else -> __sporkNum(a) * __sporkNum(b)
}
private fun sporkDiv(a: Any?, b: Any?): Any? = when {
    a is java.math.BigInteger || b is java.math.BigInteger -> {
        val bb = __sporkBig(b)
        if (bb == java.math.BigInteger.ZERO) 0.0 else __sporkBig(a) / bb
    }
    a is Int && b is Int && b != 0 && a % b == 0 -> a / b
    else -> __sporkNum(a) / __sporkNum(b)
}
private fun sporkMod(a: Any?, b: Any?): Any? = when {
    a is java.math.BigInteger || b is java.math.BigInteger -> __sporkBig(a) % __sporkBig(b)
    a is Int && b is Int -> a % b
    else -> __sporkNum(a) % __sporkNum(b)
}
// '<'/'>'/'<='/'>=' sobre Any? no compilan en Kotlin (Any? no implementa
// Comparable) — a diferencia de sporkAdd, aquí no hace falta el caso
// especial de String porque, igual que en sporkSub/Mul/Div/Mod, solo se
// usan cuando al menos un lado es dinámico de origen numérico (contador
// de bucle, resultado de int()/parse_int, etc.); si algún día hace falta
// comparar Strings dinámicos habrá que añadir ese caso aquí también.
// Igual que arriba, con BigInteger de por medio se compara vía
// __sporkBig (no __sporkNum) para no perder precisión en la propia
// comparación.
private fun sporkLt(a: Any?, b: Any?): Boolean =
    if (a is java.math.BigInteger || b is java.math.BigInteger) __sporkBig(a) < __sporkBig(b) else __sporkNum(a) < __sporkNum(b)
private fun sporkGt(a: Any?, b: Any?): Boolean =
    if (a is java.math.BigInteger || b is java.math.BigInteger) __sporkBig(a) > __sporkBig(b) else __sporkNum(a) > __sporkNum(b)
private fun sporkLte(a: Any?, b: Any?): Boolean =
    if (a is java.math.BigInteger || b is java.math.BigInteger) __sporkBig(a) <= __sporkBig(b) else __sporkNum(a) <= __sporkNum(b)
private fun sporkGte(a: Any?, b: Any?): Boolean =
    if (a is java.math.BigInteger || b is java.math.BigInteger) __sporkBig(a) >= __sporkBig(b) else __sporkNum(a) >= __sporkNum(b)
`.trim();

/** Serializador y parser JSON de mano, sin dependencias — Gson (la
 *  opción obvia) no está disponible en modo native: kotlinc
 *  -include-runtime no trae librerías de terceros al classpath, así que
 *  com.google.gson.Gson() daba "unresolved reference 'google'" en
 *  cualquier .spk que usara to_json/from_json. Cubre exactamente lo que
 *  to_json(datos) puede producir en este codebase: hashes (hacia
 *  Map<*,*>), listas de hashes (hacia List<*>), strings, números,
 *  booleanos y null — sin soporte de unicode \uXXXX en el parser porque
 *  ningún to_json de aquí lo genera. Se inyecta en el .kt solo si
 *  ctx.usesSporkJson queda en true tras emitir todo el archivo. */

/** bun { } en Kotlin: se ejecuta con bun en tiempo de ejecución; variables por JSON (como emitter_rs).
 *  Depende de KT_SPORK_JSON_RUNTIME (__sporkToJson / __SporkJsonParser). */
const KT_SPORK_BUN_RUNTIME = `
// ── Puente bun { } — ejecuta JS con bun; variables entran y salen por JSON ───
private fun __sporkBunRun(script: String, vars: Map<String, Any?>): Map<String, Any?> {
    val dir = java.nio.file.Files.createTempDirectory("spk_bun_").toFile()
    val sp = java.io.File(dir, "s.js")
    val ip = java.io.File(dir, "in.json")
    val op = java.io.File(dir, "out.json")
    sp.writeText(script)
    ip.writeText(__sporkToJson(vars))
    val win = System.getProperty("os.name").lowercase().contains("win")
    val cmd = if (win) listOf("cmd", "/c", "bun", sp.absolutePath, ip.absolutePath, op.absolutePath)
              else listOf("bun", sp.absolutePath, ip.absolutePath, op.absolutePath)
    System.out.flush()
    val rc = try { ProcessBuilder(cmd).inheritIO().start().waitFor() }
             catch (e: Exception) { System.err.println("[spork] no se pudo ejecutar bun: " + e.message); -1 }
    var out: Map<String, Any?> = emptyMap()
    if (op.exists()) {
        @Suppress("UNCHECKED_CAST")
        out = (__SporkJsonParser(op.readText()).parse() as? Map<String, Any?>) ?: emptyMap()
    }
    dir.deleteRecursively()
    if (rc != 0) System.err.println("[spork] el bloque bun terminó con código " + rc)
    return out
}
// Ejecuta un proyecto cargo temporal (bloque rust { }): entrada/salida por JSON
private fun __sporkRustRun(mainRs: String, cargoToml: String, vars: Map<String, Any?>): Map<String, Any?> {
    val dir = java.nio.file.Files.createTempDirectory("spk_rust_").toFile()
    java.io.File(dir, "src").mkdirs()
    val ip = java.io.File(dir, "in.json")
    val op = java.io.File(dir, "out.json")
    java.io.File(dir, "Cargo.toml").writeText(cargoToml)
    java.io.File(dir, "src/main.rs").writeText(mainRs)
    ip.writeText(__sporkToJson(vars))
    val win = System.getProperty("os.name").lowercase().contains("win")
    val base = listOf("cargo", "run", "--quiet", "--manifest-path", java.io.File(dir, "Cargo.toml").absolutePath, "--", ip.absolutePath, op.absolutePath)
    val cmd = if (win) listOf("cmd", "/c") + base else base
    System.out.flush()
    val rc = try { ProcessBuilder(cmd).inheritIO().start().waitFor() }
             catch (e: Exception) { System.err.println("[spork] no se pudo ejecutar cargo: " + e.message); -1 }
    var out: Map<String, Any?> = emptyMap()
    if (op.exists()) {
        @Suppress("UNCHECKED_CAST")
        out = (__SporkJsonParser(op.readText()).parse() as? Map<String, Any?>) ?: emptyMap()
    }
    dir.deleteRecursively()
    if (rc != 0) System.err.println("[spork] el bloque rust terminó con código " + rc)
    return out
}
// Convierte el valor devuelto por bun al tipo de la variable que ya existía (según su valor actual)
@Suppress("UNCHECKED_CAST")
private fun <T> __sporkBunAs(old: T, v: Any?): T = when (old) {
    is Int -> (v as Number).toInt() as T
    is Long -> (v as Number).toLong() as T
    is Double -> (v as Number).toDouble() as T
    is String -> v.toString() as T
    else -> v as T
}
`.trim();

const KT_SPORK_JSON_RUNTIME = `
// ── Runtime JSON — sin dependencias externas (Gson no está disponible) ──────
private fun __sporkJsonEscape(s: String): String {
    val sb = StringBuilder()
    for (c in s) {
        when (c) {
            '"' -> sb.append("\\\\\\"")
            '\\\\' -> sb.append("\\\\\\\\")
            '\\n' -> sb.append("\\\\n")
            '\\r' -> sb.append("\\\\r")
            '\\t' -> sb.append("\\\\t")
            else -> sb.append(c)
        }
    }
    return sb.toString()
}
private fun __sporkToJson(v: Any?): String = when (v) {
    null -> "null"
    is String -> "\\"" + __sporkJsonEscape(v) + "\\""
    is Boolean -> v.toString()
    is Int, is Long, is Double, is Float, is java.math.BigInteger -> v.toString()
    is Map<*, *> -> "{" + v.entries.joinToString(",") { (k, vv) -> "\\"" + __sporkJsonEscape(k.toString()) + "\\":" + __sporkToJson(vv) } + "}"
    is List<*> -> "[" + v.joinToString(",") { __sporkToJson(it) } + "]"
    else -> "\\"" + __sporkJsonEscape(v.toString()) + "\\""
}
private class __SporkJsonParser(val s: String) {
    var i = 0
    fun parse(): Any? { skipWs(); return parseValue() }
    private fun skipWs() { while (i < s.length && s[i].isWhitespace()) i++ }
    private fun parseValue(): Any? {
        skipWs()
        return when {
            i >= s.length -> null
            s[i] == '{' -> parseObject()
            s[i] == '[' -> parseArray()
            s[i] == '"' -> parseString()
            s.startsWith("true", i) -> { i += 4; true }
            s.startsWith("false", i) -> { i += 5; false }
            s.startsWith("null", i) -> { i += 4; null }
            else -> parseNumber()
        }
    }
    private fun parseObject(): MutableMap<String, Any?> {
        val m = mutableMapOf<String, Any?>()
        i++
        skipWs()
        if (i < s.length && s[i] == '}') { i++; return m }
        while (true) {
            skipWs()
            val k = parseString()
            skipWs(); i++
            m[k] = parseValue()
            skipWs()
            if (i < s.length && s[i] == ',') { i++; continue }
            break
        }
        skipWs(); i++
        return m
    }
    private fun parseArray(): MutableList<Any?> {
        val l = mutableListOf<Any?>()
        i++
        skipWs()
        if (i < s.length && s[i] == ']') { i++; return l }
        while (true) {
            l.add(parseValue())
            skipWs()
            if (i < s.length && s[i] == ',') { i++; continue }
            break
        }
        skipWs(); i++
        return l
    }
    private fun parseString(): String {
        i++
        val sb = StringBuilder()
        while (i < s.length && s[i] != '"') {
            if (s[i] == '\\\\' && i + 1 < s.length) {
                i++
                when (s[i]) {
                    'n' -> sb.append('\\n')
                    't' -> sb.append('\\t')
                    'r' -> sb.append('\\r')
                    else -> sb.append(s[i])
                }
            } else sb.append(s[i])
            i++
        }
        i++
        return sb.toString()
    }
    private fun parseNumber(): Any {
        val start = i
        if (i < s.length && (s[i] == '-' || s[i] == '+')) i++
        while (i < s.length && (s[i].isDigit() || s[i] == '.' || s[i] == 'e' || s[i] == 'E' || s[i] == '+' || s[i] == '-')) i++
        val numStr = s.substring(start, i)
        return if (numStr.contains('.') || numStr.contains('e') || numStr.contains('E')) numStr.toDouble()
               else (numStr.toIntOrNull() ?: numStr.toLong())
    }
}
private fun __sporkFromJson(s: String): Any? = __SporkJsonParser(s).parse()
`.trim();

/** to_csv/from_csv sin dependencias — mismo motivo que el runtime JSON de
 *  arriba: no hay ninguna librería CSV en el classpath en modo native.
 *  Asume el caso de uso de este codebase: una lista de hashes CON LAS
 *  MISMAS claves; la cabecera sale de las claves de la primera fila, en
 *  su orden de inserción. from_csv es el inverso aproximado — todas las
 *  celdas vuelven como String, porque un CSV no lleva metadatos de tipo.
 *  Se inyecta en el .kt solo si ctx.usesSporkCsv queda en true. */
const KT_SPORK_CSV_RUNTIME = `
// ── Runtime CSV — sin dependencias externas ──────────────────────────────────
private fun __sporkToCsv(rows: List<*>): String {
    if (rows.isEmpty()) return ""
    val headers = (rows[0] as Map<*, *>).keys.map { it.toString() }
    val sb = StringBuilder()
    sb.append(headers.joinToString(","))
    for (row in rows) {
        val m = row as Map<*, *>
        sb.append("\\n")
        sb.append(headers.joinToString(",") { h -> (m[h] ?: "").toString() })
    }
    return sb.toString()
}
private fun __sporkFromCsv(csv: String): MutableList<MutableMap<String, Any?>> {
    val lines = csv.split("\\n").filter { it.isNotEmpty() }
    val result = mutableListOf<MutableMap<String, Any?>>()
    if (lines.isEmpty()) return result
    val headers = lines[0].split(",")
    for (li in 1 until lines.size) {
        val cells = lines[li].split(",")
        val row = mutableMapOf<String, Any?>()
        for (hi in headers.indices) row[headers[hi]] = cells.getOrNull(hi) ?: ""
        result.add(row)
    }
    return result
}
`.trim();

/** deep_get/deep_set/word_wrap (grupo A, prelude_a.spk) — ver los case
 *  correspondientes en emitter_kt_shared.ts. Independiente de
 *  usesSporkRuntime/usesSporkJson/usesSporkCsv: no tiene que ver con
 *  aritmética dinámica ni con JSON/CSV, así que se inyecta con su propio
 *  flag (ctx.usesSporkPreludeB) solo cuando el .spk usa alguna de las tres. */
/** __sporkProp(obj, "campo") — despachador dinámico para TODO acceso a
 *  propiedad (obj.campo) del lado Spork; portado 1:1 del spork_prop() del
 *  target Rust (emitter_rs.ts) en vez de intentar distinguir en tiempo de
 *  compilación "es esto un hash o un struct" — ver el comentario largo en
 *  el case 'PropAccess' de emitter_kt_shared.ts para el porqué. Si el
 *  valor es un Map (un hash de Spork), indexa por esa clave. Si no —
 *  incluido un struct Kotlin real (data class) — cae a reflexión sobre el
 *  campo con ese nombre; esto es más lento que el acceso nativo .campo
 *  que se emitía antes para structs, pero ningún .spk existente debería
 *  notarlo salvo en código muy caliente, y es el precio de que ambos
 *  casos (hash y struct) compilen sin tener que probar el tipo exacto de
 *  antemano. Cualquier fallo de reflexión (campo que no existe, obj null,
 *  etc.) devuelve null en vez de lanzar — igual de permisivo que el resto
 *  del runtime dinámico de este archivo (__sporkNum, etc.) ante datos que
 *  no encajan. */
const KT_XML_HELPERS = `
// ── Helpers XML ─────────────────────────────────────────────────────────────
private fun __sporkXmlTag(xml: Any?, tag: Any?): String {
    val s = xml.toString(); val t = tag.toString()
    val m = Regex("<${"$"}{t}(?:\\\\s[^>]*)?>([\\\\s\\\\S]*?)</${"$"}{t}>").find(s) ?: return "N/A"
    return m.groupValues.getOrElse(1) { "N/A" }.trim()
}
private fun __sporkXmlSection(xml: Any?, tag: Any?): String {
    val s = xml.toString(); val t = tag.toString()
    return Regex("<${"$"}{t}(?:\\\\s[^>]*)?>[\\\\s\\\\S]*?</${"$"}{t}>").find(s)?.value ?: ""
}
`;


/** Arrays tipados de JS (Float32Array, Float64Array, Uint8ClampedArray, Int32Array) sobre DoubleArray, con la conversión de cada tipo
 *  al guardar: f32 redondea a 32 bits, u8 recorta a 0–255 con redondeo half-even. `subarray` copia (no es una vista). */
const KT_TYPED_RUNTIME = `
// ── Arrays tipados (Float32Array, Float64Array, Uint8ClampedArray, Int32Array) ──
class SporkTyped(val kind: Int, n: Int) {
    val d = DoubleArray(n)
    val size: Int get() = d.size
    val length: Int get() = d.size
    fun st(x: Double): Double = when (kind) {
        0 -> x.toFloat().toDouble()
        2 -> if (x.isNaN() || x <= 0.0) 0.0 else if (x >= 255.0) 255.0 else Math.rint(x)
        3 -> if (x.isNaN() || x.isInfinite()) 0.0 else x.toLong().toInt().toDouble()
        else -> x
    }
    operator fun get(i: Int): Double = if (i >= 0 && i < d.size) d[i] else Double.NaN
    operator fun set(i: Int, v: Double) { if (i >= 0 && i < d.size) d[i] = st(v) }
    operator fun get(i: Any?): Any? { val k = __sporkNum(i).toInt(); return if (k >= 0 && k < d.size) d[k] else null }
    operator fun set(i: Any?, v: Any?) { val k = __sporkNum(i).toInt(); if (k >= 0 && k < d.size) d[k] = st(__sporkNum(v)) }
    override fun toString(): String = d.joinToString(",")
}
private fun __sporkTypedNew(kind: Int, a: Any?): SporkTyped {
    if (a is SporkTyped) { val t = SporkTyped(kind, a.d.size); for (i in a.d.indices) t.d[i] = t.st(a.d[i]); return t }
    if (a is List<*>) { val t = SporkTyped(kind, a.size); for (i in a.indices) t.d[i] = t.st(__sporkNum(a[i])); return t }
    return SporkTyped(kind, __sporkNum(a).toInt())
}
fun Float32Array(a: Any? = 0): SporkTyped = __sporkTypedNew(0, a)
fun Float64Array(a: Any? = 0): SporkTyped = __sporkTypedNew(1, a)
fun Uint8ClampedArray(a: Any? = 0): SporkTyped = __sporkTypedNew(2, a)
fun Int32Array(a: Any? = 0): SporkTyped = __sporkTypedNew(3, a)
// índice relativo estilo JS (negativo cuenta desde el final; se recorta a [0, len])
private fun __sporkRel(v: Any?, len: Int, def: Int): Int {
    if (v == null) return def
    val x = __sporkNum(v)
    return (if (x.isNaN()) 0.0 else if (x < 0) maxOf(0.0, len + x) else minOf(x, len.toDouble())).toInt()
}
@Suppress("UNCHECKED_CAST")
private fun __sporkSliceAny(v: Any?, a: Any? = null, b: Any? = null): Any? = when (v) {
    is String -> { val s = __sporkRel(a, v.length, 0); val e = __sporkRel(b, v.length, v.length); if (s < e) v.substring(s, e) else "" }
    is SporkTyped -> { val s = __sporkRel(a, v.d.size, 0); val e = maxOf(s, __sporkRel(b, v.d.size, v.d.size)); val t = SporkTyped(v.kind, e - s); for (i in 0 until e - s) t.d[i] = v.d[s + i]; t }
    is List<*> -> { val s = __sporkRel(a, v.size, 0); val e = __sporkRel(b, v.size, v.size); if (s < e) (v as List<Any?>).subList(s, e).toMutableList() else mutableListOf<Any?>() }
    else -> v
}
private fun __sporkTypedProp(o: SporkTyped, prop: String): Any? = when (prop) {
    "length", "size" -> o.d.size
    "set" -> ({ a: Array<Any?> ->
        val src = a[0]; val off = if (a.size > 1) __sporkNum(a[1]).toInt() else 0
        val n = if (src is SporkTyped) src.d.size else (src as List<*>).size
        for (i in 0 until n) { val k = off + i; if (k >= 0 && k < o.d.size) o.d[k] = o.st(if (src is SporkTyped) src.d[i] else __sporkNum((src as List<*>)[i])) }
        null } as (Array<Any?>) -> Any?)
    "fill" -> ({ a: Array<Any?> ->
        val v = o.st(__sporkNum(a[0])); val s = __sporkRel(a.getOrNull(1), o.d.size, 0); val e = __sporkRel(a.getOrNull(2), o.d.size, o.d.size)
        for (i in s until e) o.d[i] = v
        o } as (Array<Any?>) -> Any?)
    "copyWithin" -> ({ a: Array<Any?> ->
        val t = __sporkRel(a[0], o.d.size, 0); val s = __sporkRel(a.getOrNull(1), o.d.size, 0); val e = __sporkRel(a.getOrNull(2), o.d.size, o.d.size)
        if (s < e) System.arraycopy(o.d, s, o.d, t, minOf(e - s, o.d.size - t))
        o } as (Array<Any?>) -> Any?)
    "subarray", "slice" -> ({ a: Array<Any?> -> __sporkSliceAny(o, a.getOrNull(0), a.getOrNull(1)) } as (Array<Any?>) -> Any?)
    else -> null
}
`.trim();

const KT_SPORK_PROP_RUNTIME = `
// ── Acceso a propiedad dinámico — obj.campo sobre hash o struct ────────────
private fun __sporkHtmlEscape(s: Any?): String = s.toString().replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"'.toString(), "&quot;").replace("'", "&#39;")
@Suppress("UNCHECKED_CAST")
fun __sporkProp(obj: Any?, prop: String): Any? {
    if (obj == null) return null
    if (obj is SporkTyped) return __sporkTypedProp(obj, prop)
    if (obj is Map<*, *>) return when (prop) {
        // Métodos de mapa que Spork llama como obj.method()
        "entries" -> ({ -> obj.entries.map { listOf(it.key, it.value) } } as () -> Any?)
        "keys"    -> ({ -> obj.keys.toList() } as () -> Any?)
        "values"  -> ({ -> obj.values.toList() } as () -> Any?)
        "has"     -> ({ k: Any? -> obj.containsKey(k) } as (Any?) -> Any?)
        "size", "length" -> obj.size
        else      -> obj[prop]
    }
    if (obj is List<*>) return when (prop) {
        "size", "length" -> obj.size
        "join"    -> ({ sep: Any? -> obj.joinToString(sep?.toString() ?: "") } as (Any?) -> Any?)
        "push"    -> ({ v: Any? -> (obj as MutableList<Any?>).add(v) } as (Any?) -> Any?)
        "includes", "contains" -> ({ v: Any? -> obj.contains(v) } as (Any?) -> Any?)
        "reverse" -> ({ -> (obj as MutableList<Any?>).reversed() } as () -> Any?)
        "first"   -> obj.firstOrNull()
        "last"    -> obj.lastOrNull()
        else      -> null
    }
    if (obj is String) return when (prop) {
        "length", "size" -> obj.length
        else -> null
    }
    return try {
        val field = obj.javaClass.getDeclaredField(prop)
        field.isAccessible = true
        field.get(obj)
    } catch (_: Exception) {
        // Sin campo: ¿método con ese nombre? (p. ej. proc.exited(), proc.wait_exit()) → se devuelve como función
        val m = obj.javaClass.declaredMethods.firstOrNull { it.name == prop && !it.isSynthetic }
        if (m == null) null else {
            m.isAccessible = true
            when (m.parameterCount) {
                0 -> ({ -> m.invoke(obj) } as () -> Any?)
                1 -> ({ a: Any? -> m.invoke(obj, a) } as (Any?) -> Any?)
                else -> ({ a: Any?, b: Any? -> m.invoke(obj, a, b) } as (Any?, Any?) -> Any?)
            }
        }
    }
}
`.trim();

/** __sporkIndex — indexación dinámica (obj[idx]) cuando `obj` no tiene un
 *  tipo estático conocido — típicamente el resultado de __sporkProp
 *  (obj.campo[idx], como factura.productos[0]). Kotlin no tiene un
 *  operador get() definido para Any?, así que `obj[idx]` directo falla con
 *  "no 'get' operator method providing array access". Bug real
 *  (struck2.spk): `factura.productos[0].nombre` →
 *  `__sporkProp(factura, "productos")[0]`.
 *  Despacha en runtime por el tipo real del valor — mismo patrón que
 *  __sporkProp (Map primero) y que el resto de este runtime dinámico
 *  (length()/slice() con when sobre __o): List se indexa por posición
 *  (coaccionando el índice a Int vía __sporkNum, por si llega como
 *  Double desde otra operación dinámica), Map por clave tal cual, String
 *  devuelve el Char en esa posición como String de un carácter (mismo
 *  comportamiento que char_at), y cualquier otra cosa (o un índice fuera
 *  de rango) cae a null en vez de lanzar — igual de permisivo que
 *  __sporkProp ante datos que no encajan. */
const KT_SPORK_INDEX_RUNTIME = `
// ── Indexación dinámica — obj[idx] sobre un valor sin tipo conocido ────────
private fun __sporkIndex(obj: Any?, idx: Any?): Any? = try {
    when (obj) {
        is SporkTyped -> obj[idx]
        is List<*>   -> obj[__sporkNum(idx).toInt()]
        is Map<*, *>  -> obj[idx]
        is String    -> obj[__sporkNum(idx).toInt()].toString()
        else          -> null
    }
} catch (e: Exception) { null }
@Suppress("UNCHECKED_CAST")
private fun __sporkSetIndex(obj: Any?, idx: Any?, v: Any?) {
    when (obj) {
        is SporkTyped -> obj[idx] = v
        is MutableList<*> -> (obj as MutableList<Any?>)[__sporkNum(idx).toInt()] = v
        is MutableMap<*, *> -> (obj as MutableMap<Any?, Any?>)[idx] = v
        else -> {}
    }
}
`.trim();

/** __sporkSlice — slicing estilo Python/Ruby (str[a:b], arr[a:b:step]) sobre
 *  String o List<*>. Bug real detectado con pru.spk: el case 'SliceAccess'
 *  de emitter_kt_shared.ts leía node.start/node.end, campos que no existen
 *  en el AST (el parser los llama node.from/node.to/node.step, igual que ya
 *  usa emitter_rs.ts) — así que start/end siempre caían al default y TODO
 *  slice, sin importar sus límites reales, se emitía como ".drop(0)" (la
 *  cadena/lista intacta). Tampoco había soporte de step en absoluto, con lo
 *  que "x"[::-1] (reverso) no tenía forma de funcionar aunque los índices
 *  se leyeran bien. __sporkSliceIndices calcula los índices con la misma
 *  semántica que Python: from/to negativos cuentan desde el final, step
 *  negativo invierte el recorrido y cambia los defaults de from/to. */
const KT_SPORK_SLICE_RUNTIME = `
// ── Slicing dinámico estilo Python/Ruby — str[a:b], arr[a:b:step] ──────────
private fun __sporkSliceIndices(from: Int?, to: Int?, step: Int?, len: Int): List<Int> {
    val st = step ?: 1
    if (st == 0) return emptyList()
    fun normalize(i: Int): Int = if (i < 0) i + len else i
    fun clamp(i: Int, lo: Int, hi: Int) = if (i < lo) lo else if (i > hi) hi else i
    val result = mutableListOf<Int>()
    if (st > 0) {
        var start = clamp(from?.let { normalize(it) } ?: 0, 0, len)
        val stop  = clamp(to?.let { normalize(it) } ?: len, 0, len)
        while (start < stop) { result.add(start); start += st }
    } else {
        var start = clamp(from?.let { normalize(it) } ?: (len - 1), -1, len - 1)
        val stop  = clamp(to?.let { normalize(it) } ?: -1, -1, len - 1)
        while (start > stop) { result.add(start); start += st }
    }
    return result
}
private fun __sporkSlice(v: Any?, from: Int?, to: Int?, step: Int?): Any? = when (v) {
    is String -> {
        val idx = __sporkSliceIndices(from, to, step, v.length)
        val sb = StringBuilder(idx.size)
        for (i in idx) sb.append(v[i])
        sb.toString()
    }
    is List<*> -> {
        val idx = __sporkSliceIndices(from, to, step, v.size)
        idx.map { v[it] }.toMutableList()
    }
    else -> v
}
`.trim();

/** __sporkCall — invoca dinámicamente un valor Any? que en runtime es
 *  invocable (una referencia de función ::nombre, un lambda) pero cuyo
 *  tipo ESTÁTICO es Any? — Kotlin exige un tipo función conocido
 *  (FunctionN/() -> R) para la sintaxis de invocación directa f(args),
 *  aunque en runtime el valor sí lo sea. Caso real: hola()() — hola()
 *  devuelve ::segunda_llamada como Any? (porque su returnType es Any?,
 *  dinámico), así que "(hola())()" no compila ("Any? no se puede invocar
 *  como función"). Mismo propósito que spork_call(&v, args) en
 *  emitter_rs.ts, adaptado a que Kotlin necesita el cast a la interfaz
 *  FunctionN exacta según la aridad real de args (no hay un "invoke
 *  genérico" único como en Rust). Bug real detectado con pru.spk. */
/** SQLite en Kotlin JVM (#@kt nativo): mismas funciones sqlite_* que libs/sqlite.spk, sobre JDBC (org.xerial:sqlite-jdbc;
 *  spork_kt.ts descarga el jar a ~/.spork/jars y lo pone en el classpath de kotlinc y de java). */
const KT_SQLITE_RUNTIME = `
// ── SQLite (JDBC: org.xerial:sqlite-jdbc) ───────────────────────────────────
private fun __sqlVal(v: Any?): Any? = when (v) { is Long -> if (v >= Int.MIN_VALUE && v <= Int.MAX_VALUE) v.toInt() else v; is Float -> v.toDouble(); else -> v }
private fun __sqlConn(c: Any?): java.sql.Connection = (c as Map<*, *>)["_db"] as java.sql.Connection
private fun __sqlPrep(c: Any?, sql: Any?, params: List<Any?>): java.sql.PreparedStatement {
    val ps = __sqlConn(c).prepareStatement(sql.toString())
    params.forEachIndexed { i, p -> when (p) { null -> ps.setObject(i + 1, null); is Int -> ps.setLong(i + 1, p.toLong()); is Boolean -> ps.setInt(i + 1, if (p) 1 else 0); else -> ps.setObject(i + 1, p) } }
    return ps
}
private fun __sqlRows(rs: java.sql.ResultSet): MutableList<Any?> {
    val out = mutableListOf<Any?>(); val md = rs.metaData
    while (rs.next()) { val row = linkedMapOf<String, Any?>(); for (i in 1..md.columnCount) row[md.getColumnLabel(i)] = __sqlVal(rs.getObject(i)); out.add(row) }
    return out
}
fun sqlite_open(path: Any?): MutableMap<String, Any?> {
    Class.forName("org.sqlite.JDBC")
    return mutableMapOf("_db" to java.sql.DriverManager.getConnection("jdbc:sqlite:" + path.toString()), "path" to path.toString())
}
fun sqlite_close(c: Any?) { __sqlConn(c).close() }
fun sqlite_exec(c: Any?, sql: Any?) { __sqlConn(c).createStatement().use { it.executeUpdate(sql.toString()) } }
fun sqlite_run(c: Any?, sql: Any?, params: List<Any?> = emptyList()) { __sqlPrep(c, sql, params).use { it.executeUpdate() } }
fun sqlite_run1(c: Any?, sql: Any?) { sqlite_run(c, sql) }
fun sqlite_query_params(c: Any?, sql: Any?, params: List<Any?> = emptyList()): MutableList<Any?> = __sqlPrep(c, sql, params).use { ps -> ps.executeQuery().use { __sqlRows(it) } }
fun sqlite_query(c: Any?, sql: Any?): MutableList<Any?> = sqlite_query_params(c, sql)
fun sqlite_get_params(c: Any?, sql: Any?, params: List<Any?> = emptyList()): Any? = sqlite_query_params(c, sql, params).firstOrNull()
fun sqlite_get(c: Any?, sql: Any?): Any? = sqlite_get_params(c, sql)
fun sqlite_last_id(c: Any?): Int = (sqlite_get(c, "SELECT last_insert_rowid() AS id") as Map<*, *>)["id"].let { (it as Number).toInt() }
fun sqlite_changes(c: Any?): Int = (sqlite_get(c, "SELECT changes() AS n") as Map<*, *>)["n"].let { (it as Number).toInt() }
`;

const KT_SPORK_CALL_RUNTIME = `
// ── Invocación dinámica de un callee arbitrario — hola()(), arr[0](), etc. ─
private fun __sporkCall(fn: Any?, args: List<Any?>): Any? {
    if (fn == null) return null
    return try {
        when (args.size) {
            0 -> (fn as Function0<Any?>)()
            1 -> (fn as Function1<Any?, Any?>)(args[0])
            2 -> (fn as Function2<Any?, Any?, Any?>)(args[0], args[1])
            3 -> (fn as Function3<Any?, Any?, Any?, Any?>)(args[0], args[1], args[2])
            4 -> (fn as Function4<Any?, Any?, Any?, Any?, Any?>)(args[0], args[1], args[2], args[3])
            else -> throw SporkError("__sporkCall: aridad no soportada (\${args.size} argumentos)")
        }
    } catch (e: ClassCastException) {
        // Función vararg (::add, ::spawn…): en JVM la referencia tiene firma
        // Function1<Array<Any?>, Any?> — pasar todos los args como array.
        @Suppress("UNCHECKED_CAST")
        (fn as Function1<Any?, Any?>)(args.toTypedArray())
    }
}
// Truthiness estilo Spork/Ruby: nil y false son falsy, todo lo demás truthy.
// Usado en condiciones de if/while cuando el test es un valor dinámico (Any?).
fun __sporkTruthy(v: Any?): Boolean = v != null && v != false
// Itera un resultado dinámico como Iterable<Any?> (p.ej. el retorno de __sporkCall).
@Suppress("UNCHECKED_CAST")
fun __sporkIter(v: Any?): Iterable<Any?> = v as Iterable<Any?>
// for a in x..y step s: acumula a += s como el JS generado; Int si inicio y paso son enteros, Double si no.
fun __sporkRangeStep(from: Any?, to: Any?, excl: Boolean, step: Any?): Iterable<Any?> {
    val f = __sporkNum(from); val t = __sporkNum(to); val st = Math.abs(__sporkNum(step))
    if (st == 0.0) throw IllegalArgumentException("step 0")
    val asInt = f == Math.floor(f) && st == Math.floor(st)
    val out = ArrayList<Any?>()
    var a = f
    if (f <= t) { while (if (excl) a < t else a <= t) { out.add(if (asInt) a.toInt() else a); a += st } }
    else { while (if (excl) a > t else a >= t) { out.add(if (asInt) a.toInt() else a); a -= st } }
    return out
}
// Operadores de bits sobre valores dinámicos (semántica de 32 bits como JS).
fun __sporkBit(op: String, a: Any?, b: Any?): Any? {
    val x = __sporkNum(a).toLong().toInt()
    val y = if (b == null) 0 else __sporkNum(b).toLong().toInt()
    return when (op) { "and" -> x and y; "or" -> x or y; "xor" -> x xor y; "not" -> x.inv(); "shl" -> x shl (y and 31); "shr" -> x shr (y and 31); "ushr" -> x ushr (y and 31); else -> 0 }
}
`.trim();

/** __sporkFlattenDeep — aplana recursivamente listas anidadas a cualquier
 *  profundidad; usada solo por flat_map_deep (ver su case en
 *  emitter_kt_shared.ts). flatten()/flat_map() nativos de Kotlin solo
 *  aplanan UN nivel, insuficiente para flat_map_deep([[1,[2]],[3]]) → que
 *  necesita bajar hasta [1,2,3]. */
const KT_SPORK_PRELUDE_C_RUNTIME = `
// ── Prelude C — aplanado profundo (grupo C) ─────────────────────────────────
private fun __sporkFlattenDeep(v: Any?): List<Any?> {
    val result = mutableListOf<Any?>()
    if (v is List<*>) { for (item in v) result.addAll(__sporkFlattenDeep(item)) }
    else result.add(v)
    return result
}
`.trim();

/** Stubs de SO/filesystem y puente spkui — se inyectan cuando el .spk
 *  usa platform(), f_exists_q(), which(), temp_file(), spawn() o las
 *  funciones spkui_bridge_*. En el target Rust nativo estas existen en
 *  prelude.rs; en Kotlin son implementaciones JVM aproximadas. */
const KT_SPORK_OS_RUNTIME = `
// ── Prelude OS — filesystem, procesos, plataforma ───────────────────────────
private fun platform(): String = System.getProperty("os.name")?.lowercase()?.let {
    when { it.contains("win") -> "win32"; it.contains("mac") -> "darwin"; else -> "linux" }
} ?: "linux"
private fun f_exists_q(path: Any?): Boolean = java.io.File(path.toString()).exists()
private fun which(exe: Any?): String {
    val name = exe.toString()
    val paths = System.getenv("PATH")?.split(java.io.File.pathSeparator) ?: emptyList()
    for (dir in paths) {
        val f = java.io.File(dir, name)
        if (f.canExecute()) return f.absolutePath
    }
    return ""
}
private fun temp_file(prefix: Any?, suffix: Any?): String =
    java.io.File.createTempFile(prefix.toString(), suffix.toString()).absolutePath
private fun f_delete(path: Any?) { java.io.File(path.toString()).delete() }
// spawn — lanza un proceso y devuelve un objeto con .exited()
private class SporkProc(private val proc: Process?, private val th: Thread? = null) {
    fun exited(): Boolean = if (th != null) !th.isAlive else !proc!!.isAlive
    fun wait_exit(): Int { if (th != null) { th.join(); return 0 }; return proc!!.waitFor() }
}
// spkui en el propio proceso: si spawn([spkui.exe, x.htv]) y hay spkui.dll + JNA, la ventana se abre con spkui_open (sin lanzar spkui.exe).
// JNA se usa por reflexión: sin jna.jar o sin dll cae a spkui.exe como antes. SPKUI_NO_DLL=1 fuerza spkui.exe.
@Volatile private var __spkuiDllThread: Thread? = null
private fun __spkuiDllFind(exe: String): java.io.File? {
    val cands = ArrayList<java.io.File>()
    for (ev in listOf("SPKUI_DLL")) System.getenv(ev)?.let { if (it.isNotEmpty()) cands.add(java.io.File(it)) }
    // spkui (nombre actual) primero; spkui = nombre antiguo (la DLL nueva exporta ambos juegos de símbolos)
    val exts = if (platform() == "win32") listOf("spkui.dll", "vspk.dll") else if (platform() == "darwin") listOf("libspkui.dylib", "libvspk.dylib") else listOf("libspkui.so", "libvspk.so")
    for (ext in exts) {
        java.io.File(exe).absoluteFile.parentFile?.let { cands.add(java.io.File(it, ext)) }
        for (v in listOf("SPORK_DIR", "SPKUI_DIR", "SPKUI_DIR")) System.getenv(v)?.let { if (it.isNotEmpty()) cands.add(java.io.File(it, ext)) }
        try { java.io.File(object {}::class.java.protectionDomain.codeSource.location.toURI()).parentFile?.let { cands.add(java.io.File(it, ext)) } } catch (_: Exception) {}
        if (platform() == "win32") { cands.add(java.io.File("C:/spork/" + ext)); cands.add(java.io.File("C:/spork_studio/" + ext)) }
        cands.add(java.io.File(which(exe).let { if (it.isEmpty()) "." else it }).absoluteFile.parentFile?.let { java.io.File(it, ext) } ?: java.io.File(ext))
    }
    System.getenv("VSPK_DLL")?.let { if (it.isNotEmpty()) cands.add(java.io.File(it)) }   // alias antiguo: el último
    return cands.firstOrNull { it.isFile }
}
// JNA: del classpath si está; si no (java -jar suelto), de jna.jar junto al jar, JNA_JAR o la caché ~/.spork/jars que rellena el compilador
private fun __spkuiJnaLoader(): ClassLoader? {
    val sys = Thread.currentThread().contextClassLoader ?: ClassLoader.getSystemClassLoader()
    try { Class.forName("com.sun.jna.NativeLibrary", false, sys); return sys } catch (_: Throwable) {}
    val jarDir = try { java.io.File(object {}::class.java.protectionDomain.codeSource.location.toURI()).parentFile } catch (_: Throwable) { null }
    val home = System.getProperty("user.home")
    val tmp = System.getProperty("java.io.tmpdir")
    val cands = listOfNotNull(System.getenv("JNA_JAR")?.let { java.io.File(it) }, jarDir?.let { java.io.File(it, "jna.jar") },
        java.io.File(home, ".spork/jars/jna-5.14.0.jar"), java.io.File(tmp, "spork-jars/jna-5.14.0.jar"))
    val f = cands.firstOrNull { it.isFile } ?: return null
    return java.net.URLClassLoader(arrayOf(f.toURI().toURL()), sys)
}
private fun __spkuiLog(m: String) {
    System.err.println("[spkui] " + m)
    try { java.io.File(System.getProperty("java.io.tmpdir"), "spkui-jar.log").appendText(java.time.LocalTime.now().toString() + " " + m + "\\n") } catch (_: Throwable) {}
}
private fun __spkuiDllSpawn(cmd: List<String>): SporkProc? {
    if (System.getenv("SPKUI_NO_DLL") == "1" || System.getenv("SPKUI_NO_DLL") == "1" || cmd.size != 2 || !cmd[1].endsWith(".htv")) return null
    val base = java.io.File(cmd[0]).name.lowercase()
    if (base != "spkui" && base != "spkui.exe" && base != "vspk" && base != "vspk.exe") return null
    val dll = __spkuiDllFind(cmd[0]) ?: run { __spkuiLog("no encuentro spkui.dll/spkui.dll (cmd0=" + cmd[0] + "): se usa spkui.exe"); return null }
    val fn: Any; val mth: java.lang.reflect.Method
    try {
        System.setProperty("jna.encoding", "UTF-8")
        val nlc = Class.forName("com.sun.jna.NativeLibrary", true, __spkuiJnaLoader() ?: throw ClassNotFoundException("com.sun.jna.NativeLibrary (sin jna.jar en el classpath ni en ~/.spork/jars)"))
        val nl = nlc.getMethod("getInstance", String::class.java).invoke(null, dll.absolutePath)
        fn = nl.javaClass.getMethod("getFunction", String::class.java).invoke(nl, "spkui_open")
        mth = fn.javaClass.getMethod("invokeInt", Array<Any>::class.java)
    } catch (e: Throwable) { __spkuiLog("sin dll/JNA (" + (e.cause ?: e) + "): se usa spkui.exe"); return null }
    __spkuiLog("abriendo " + cmd[1] + " con " + dll.absolutePath + " (" + dll.length() + " bytes, " + java.util.Date(dll.lastModified()) + ")")
    val t = Thread {
        val rc = try { mth.invoke(fn, arrayOf<Any?>(cmd[1], 0)) as Int } catch (e: Throwable) { __spkuiLog("excepcion " + (e.cause ?: e)); -9 }
        __spkuiLog("spkui_open devolvio " + rc)
        if (rc != 0) { __spkuiLog("se usa spkui.exe"); try { ProcessBuilder(cmd).inheritIO().start().waitFor() } catch (e: Exception) { __spkuiLog("spkui.exe tampoco: " + e) } }
    }
    t.name = "spkui-dll"; t.isDaemon = false; __spkuiDllThread = t; t.start()
    return SporkProc(null, t)
}
@Suppress("UNCHECKED_CAST")
private fun spawn(args: Any?): SporkProc {
    val cmd = (args as List<Any?>).map { it.toString() }
    __spkuiDllSpawn(cmd)?.let { return it }
    try { return SporkProc(ProcessBuilder(cmd).inheritIO().start()) }
    catch (e: java.io.IOException) { throw e }
}
// http_get — petición HTTP GET síncrona (JVM HttpURLConnection, sin deps)
// Sigue redirecciones 301/302/303/307/308 incluso entre HTTP↔HTTPS.
// HttpURLConnection NO sigue redirecciones cross-protocol automáticamente
// (bug histórico de Java). Solución canónica de Stack Overflow #1884230.
private fun http_get(url: Any?): String {
    var target = url.toString()
    val visited = mutableMapOf<String, Int>()
    while (true) {
        visited[target] = (visited[target] ?: 0) + 1
        if ((visited[target] ?: 0) > 5) throw RuntimeException("http_get: demasiadas redirecciones → \$target")
        val base = java.net.URI.create(target)
        val conn = base.toURL().openConnection() as java.net.HttpURLConnection
        conn.requestMethod = "GET"
        conn.setRequestProperty("User-Agent", "Mozilla/5.0")
        conn.connectTimeout = 10_000
        conn.readTimeout    = 10_000
        conn.instanceFollowRedirects = false
        val code = conn.responseCode
        if (code in 301..303 || code == 307 || code == 308) {
            val loc = conn.getHeaderField("Location")
                ?: throw RuntimeException("http_get: redireccion \$code sin Location")
            conn.disconnect()
            target = base.resolve(loc).toString()
            continue
        }
        return try {
            conn.inputStream.bufferedReader(Charsets.UTF_8).readText()
        } catch (e: Exception) {
            val err = conn.errorStream?.bufferedReader(Charsets.UTF_8)?.readText() ?: ""
            throw RuntimeException("http_get(\$url) → HTTP \$code: \$err")
        } finally {
            conn.disconnect()
        }
    }
}
// http_post — POST síncrono, http_post(url[, cuerpo]), con cuerpo JSON como en el target web: Content-Type application/json y el
// valor (hash, array, texto, número…) serializado con __sporkToJson. Devuelve el texto de la respuesta; con un estado HTTP
// de error (4xx/5xx) devuelve igualmente el texto de la respuesta (en APIs tipo Telegram ahí viene el motivo), como Bun y Rust;
// solo un fallo de red lanza excepción. El texto va tal cual; null = sin cuerpo; hash/array/número… como JSON.
// Sección propia (ver ktOsRuntimeFor): depende de __sporkToJson, que solo se emite si se llama a http_post.
private fun http_post(url: Any?, body: Any? = null): String {
    val conn = java.net.URI.create(url.toString()).toURL().openConnection() as java.net.HttpURLConnection
    conn.requestMethod = "POST"
    conn.setRequestProperty("User-Agent", "Mozilla/5.0")
    conn.setRequestProperty("Content-Type", "application/json")
    conn.connectTimeout = 10_000
    conn.readTimeout    = 10_000
    conn.doOutput = true
    val payload = when (body) { null -> ""; is String -> body; else -> __sporkToJson(body) }
    conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
    val code = conn.responseCode
    return try {
        val stream = if (code >= 400) conn.errorStream else conn.inputStream
        stream?.bufferedReader(Charsets.UTF_8)?.readText() ?: ""
    } finally {
        conn.disconnect()
    }
}
// fetch_* — como en el target web: el charset de la cabecera Content-Type manda; si no viene, el indicado (por defecto UTF-8).
// fetch_all* descarga todas en paralelo (un hilo por URL) y devuelve los textos EN EL MISMO ORDEN que las URL.
// La lógica vive en un object APARTE: si una variable global llama a fetch_all* (var datos = fetch_all(urls)), se ejecuta mientras se inicializa
// la clase del archivo, y los hilos del pool no pueden llamar a funciones de esa clase hasta que acabe → interbloqueo. Un object tiene su propia inicialización.
private object __SporkNet {
    fun fetch(url: Any?, enc: String?): String {
        var target = url.toString()
        var hops = 0
        while (true) {
            if (++hops > 6) throw RuntimeException("fetch: demasiadas redirecciones → \$target")
            val base = java.net.URI.create(target)
            val conn = base.toURL().openConnection() as java.net.HttpURLConnection
            conn.requestMethod = "GET"
            conn.setRequestProperty("User-Agent", "Mozilla/5.0")
            conn.connectTimeout = 15_000
            conn.readTimeout    = 20_000
            conn.instanceFollowRedirects = false
            val code = conn.responseCode
            if (code in 301..303 || code == 307 || code == 308) {
                val loc = conn.getHeaderField("Location") ?: throw RuntimeException("fetch: redireccion \$code sin Location")
                conn.disconnect()
                target = base.resolve(loc).toString()
                continue
            }
            try {
                if (code >= 400) throw RuntimeException("fetch(\$url) → HTTP \$code")
                val bytes = conn.inputStream.readBytes()
                val m = Regex("charset=([^;]+)", RegexOption.IGNORE_CASE).find(conn.contentType ?: "")
                val cs = try { java.nio.charset.Charset.forName((m?.groupValues?.get(1)?.trim() ?: enc ?: "UTF-8").trim('"')) } catch (e: Exception) { Charsets.UTF_8 }
                return String(bytes, cs)
            } finally {
                conn.disconnect()
            }
        }
    }
    @Suppress("UNCHECKED_CAST")
    fun many(urls: Any?, enc: String?): List<String> {
        val list = (urls as Iterable<Any?>).toList()
        val pool = java.util.concurrent.Executors.newFixedThreadPool(maxOf(1, list.size))
        try {
            return list.map { u -> pool.submit(java.util.concurrent.Callable<String> { fetch(u, enc) }) }.map { it.get() }
        } finally {
            pool.shutdown()
        }
    }
}
private fun fetch_encoding(url: Any?, enc: Any? = null): String = __SporkNet.fetch(url, enc?.toString())
private fun fetch_auto(url: Any?): String = __SporkNet.fetch(url, null)
private fun fetch_all(urls: Any?): List<String> = __SporkNet.many(urls, null)
private fun fetch_all_encoding(urls: Any?, enc: Any? = null): List<String> = __SporkNet.many(urls, enc?.toString())
// ── Puente spkui — implementación JVM con HttpServer del JDK ─────────────────
// El target Rust usa prelude.rs (WebView nativo). En JVM levantamos un
// servidor HTTP/SSE con com.sun.net.httpserver.HttpServer (JDK puro, sin deps)
// para que spkui.exe pueda conectarse y recibir actualizaciones de estado.
// Cada cliente SSE tiene su propia cola — push_sse encola el mensaje y el
// hilo del handler lo escribe desde su propio contexto (thread-safe).
private val __spkui_sse_queues  = java.util.concurrent.CopyOnWriteArrayList<java.util.concurrent.LinkedBlockingQueue<String>>()
private val __spkui_msg_queue   = java.util.concurrent.LinkedBlockingQueue<Map<String, Any?>>()
private val __spkui_state_cache = java.util.concurrent.ConcurrentHashMap<String, String>()
private var __spkui_started     = false
private fun spkui_bridge_start(port: Any?) {
    val p = __sporkNum(port).toInt()
    val srv = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", p), 0)
    // SSE: el WebView conecta aquí y recibe eventos "state"/"eval"
    srv.createContext("/events") { ex ->
        ex.responseHeaders.add("Content-Type",                "text/event-stream")
        ex.responseHeaders.add("Cache-Control",               "no-cache")
        ex.responseHeaders.add("Access-Control-Allow-Origin", "*")
        ex.sendResponseHeaders(200, 0)
        val q   = java.util.concurrent.LinkedBlockingQueue<String>()
        val out = ex.responseBody.bufferedWriter(Charsets.UTF_8)
        __spkui_sse_queues.add(q)
        // Replay último valor de cada estado al nuevo cliente para que
        // el DOM quede en sync aunque SSE haya reconectado tarde
        for ((_, cached) in __spkui_state_cache) q.offer(cached)
        try {
            while (true) {
                // poll con timeout para detectar cierre del cliente
                val msg = q.poll(30, java.util.concurrent.TimeUnit.SECONDS)
                if (msg != null) { out.write(msg); out.flush() }
            }
        } catch (_: Exception) {}
        __spkui_sse_queues.remove(q)
    }
    // Callbacks: onclick="fetch('/cb/cb_1',{mode:'no-cors'})" → encola para poll()
    srv.createContext("/cb/") { ex ->
        ex.responseHeaders.add("Access-Control-Allow-Origin",  "*")
        ex.responseHeaders.add("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        if (ex.requestMethod == "OPTIONS") {
            ex.sendResponseHeaders(204, -1)
            return@createContext
        }
        val id = ex.requestURI.path.removePrefix("/cb/")
        val ok = "OK".toByteArray()
        ex.sendResponseHeaders(200, ok.size.toLong())
        ex.responseBody.use { it.write(ok) }
        __spkui_msg_queue.offer(mapOf("kind" to "cb", "id" to id))
    }
    // Eventos con cuerpo: POST /event/<nombre> (valores de Input/Checkbox/Select enlazados -> "__v")
    srv.createContext("/event/") { ex ->
        ex.responseHeaders.add("Access-Control-Allow-Origin",  "*")
        ex.responseHeaders.add("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        ex.responseHeaders.add("Access-Control-Allow-Headers", "*")
        if (ex.requestMethod == "OPTIONS") {
            ex.sendResponseHeaders(204, -1)
            return@createContext
        }
        val name = ex.requestURI.path.removePrefix("/event/")
        val body = ex.requestBody.readBytes().toString(Charsets.UTF_8)
        val ok = "OK".toByteArray()
        ex.sendResponseHeaders(200, ok.size.toLong())
        ex.responseBody.use { it.write(ok) }
        __spkui_msg_queue.offer(mapOf("kind" to "event", "name" to name, "body" to body))
    }
    // Favicon: 204 sin contenido en vez de 404 (la página ya declara link rel=icon data:,
    // pero cualquier cliente que lo pida igualmente no debe ver un error en consola)
    srv.createContext("/favicon.ico") { ex ->
        ex.responseHeaders.add("Access-Control-Allow-Origin", "*")
        ex.sendResponseHeaders(204, -1)
        ex.close()
    }
    srv.executor = java.util.concurrent.Executors.newCachedThreadPool()
    srv.start()
    __spkui_started = true
}
private fun spkui_bridge_push_sse(data: Any?) {
    // Antes de run() los set() pre-run son inofensivos: _states ya tiene el
    // valor y _build_html() lo serializa en window.__state del HTML inicial.
    if (!__spkui_started) return
    val msg = "$data"
    // Cachear eventos de estado para replay a clientes SSE que reconecten
    if (msg.startsWith("event: state\\n")) {
        try {
            val dataLine = msg.lineSequence().firstOrNull { it.startsWith("data:") }
            if (dataLine != null) {
                val nameMatch = Regex(""""name"\\s*:\\s*"([^"]+)"""").find(dataLine)
                if (nameMatch != null) __spkui_state_cache[nameMatch.groupValues[1]] = msg
            }
        } catch (_: Exception) {}
    }
    for (q in __spkui_sse_queues) q.offer(msg)
}
private fun spkui_bridge_poll(): Any? = __spkui_msg_queue.poll()
private fun spkui_bridge_icon_dir(): String = try {
    java.io.File(object {}::class.java.protectionDomain.codeSource.location.toURI()).parent ?: ""
} catch (_: Exception) { "" }
// ── Utilidades XML (misma semántica que el prelude Python) ───────────────────
private fun xml_tag(text: Any?, tag: Any?): String {
    val t = text?.toString() ?: return "N/A"
    val g = tag?.toString() ?: return "N/A"
    if (t.isEmpty()) return "N/A"
    val re = Regex("<\${g}(?:[^>]*)?>([^<]*)</\${g}>")
    return re.find(t)?.groupValues?.get(1)?.trim() ?: "N/A"
}
private fun xml_section(text: Any?, tag: Any?): String {
    val t = text?.toString() ?: return ""
    val g = tag?.toString() ?: return ""
    if (t.isEmpty()) return ""
    val re = Regex("<\${g}(?:[^>]*)?>(.+?)</\${g}>", RegexOption.DOT_MATCHES_ALL)
    return re.find(t)?.value ?: ""
}
`.trim();

const KT_SPORK_PRELUDE_B_RUNTIME = `
// ── Prelude B — hash anidado y wrap de texto (grupo A) ───────────────────────
private fun __sporkDeepGet(h: Any?, path: String): Any? {
    var cur: Any? = h
    for (part in path.split(".")) {
        cur = (cur as? Map<*, *>)?.get(part) ?: return null
    }
    return cur
}
@Suppress("UNCHECKED_CAST")
private fun __sporkDeepSet(h: Any?, path: String, value: Any?): MutableMap<String, Any?> {
    val parts = path.split(".")
    val root: MutableMap<String, Any?> = (h as? Map<String, Any?>)?.toMutableMap() ?: mutableMapOf()
    var cur = root
    for (i in 0 until parts.size - 1) {
        val key = parts[i]
        val next = (cur[key] as? Map<String, Any?>)?.toMutableMap() ?: mutableMapOf()
        cur[key] = next
        cur = next
    }
    cur[parts.last()] = value
    return root
}
private fun __sporkWordWrap(s: String, width: Int): String {
    val lines = mutableListOf<String>()
    var line = StringBuilder()
    for (w in s.split(" ")) {
        if (line.isEmpty()) line.append(w)
        else if (line.length + 1 + w.length <= width) line.append(" ").append(w)
        else { lines.add(line.toString()); line = StringBuilder(w) }
    }
    if (line.isNotEmpty()) lines.add(line.toString())
    return lines.joinToString("\\n")
}
`.trim();

/** Librería de matrices (mat_new/mat_get/mat_set/mat_add/mat_sub/mat_mul/
 *  mat_scale/mat_t/mat_rows/mat_cols/mat_eye/mat_trace/mat_eq/mat_print) —
 *  portada de prelude.rs, que ya las tenía para el target Rust pero nunca
 *  llegaron a Kotlin (de ahí el "unresolved reference" al usarlas). Los
 *  datos se guardan en Array<Any?> (no DoubleArray): un entero puesto con
 *  mat_set sigue siendo Int después de mat_add/mat_mul/etc. en vez de
 *  boxearse todo a Double — se apoya en sporkAdd/sporkSub/sporkMul
 *  (KT_SPORK_RUNTIME) para que esa aritmética dinámica elemento a elemento
 *  decida ella misma cuándo el resultado sigue siendo Int. Se inyecta en
 *  el .kt solo si ctx.usesSporkMatrix queda en true. */
const KT_SPORK_MATRIX_RUNTIME = `
// ── Runtime de matrices — mat_new/mat_get/mat_set/... ───────────────────────
class SporkMatrix(val rows: Int, val cols: Int, fill: Any? = 0) {
    val data: Array<Any?> = Array(rows * cols) { fill }
    fun get(r: Int, c: Int): Any? = data[r * cols + c]
    fun set(r: Int, c: Int, v: Any?) { data[r * cols + c] = v }
}
fun mat_new(rows: Int, cols: Int, fill: Any? = 0): SporkMatrix = SporkMatrix(rows, cols, fill)
fun mat_rows(m: SporkMatrix): Int = m.rows
fun mat_cols(m: SporkMatrix): Int = m.cols
fun mat_get(m: SporkMatrix, r: Int, c: Int): Any? = m.get(r, c)
fun mat_set(m: SporkMatrix, r: Int, c: Int, v: Any?) { m.set(r, c, v) }
fun mat_add(a: SporkMatrix, b: SporkMatrix): SporkMatrix {
    val out = SporkMatrix(a.rows, a.cols)
    for (r in 0 until a.rows) for (c in 0 until a.cols) out.set(r, c, sporkAdd(a.get(r, c), b.get(r, c)))
    return out
}
fun mat_sub(a: SporkMatrix, b: SporkMatrix): SporkMatrix {
    val out = SporkMatrix(a.rows, a.cols)
    for (r in 0 until a.rows) for (c in 0 until a.cols) out.set(r, c, sporkSub(a.get(r, c), b.get(r, c)))
    return out
}
// mat_mul — producto matricial estándar (a.cols debe ser igual a b.rows);
// sin chequeo de dimensiones en runtime, igual que el resto de este
// archivo no valida límites (coherente con el estilo "confía en el .spk").
fun mat_mul(a: SporkMatrix, b: SporkMatrix): SporkMatrix {
    val out = SporkMatrix(a.rows, b.cols)
    for (r in 0 until a.rows) for (c in 0 until b.cols) {
        var acc: Any? = 0
        for (k in 0 until a.cols) acc = sporkAdd(acc, sporkMul(a.get(r, k), b.get(k, c)))
        out.set(r, c, acc)
    }
    return out
}
fun mat_scale(m: SporkMatrix, k: Any?): SporkMatrix {
    val out = SporkMatrix(m.rows, m.cols)
    for (r in 0 until m.rows) for (c in 0 until m.cols) out.set(r, c, sporkMul(m.get(r, c), k))
    return out
}
fun mat_t(m: SporkMatrix): SporkMatrix {
    val out = SporkMatrix(m.cols, m.rows)
    for (r in 0 until m.rows) for (c in 0 until m.cols) out.set(c, r, m.get(r, c))
    return out
}
fun mat_eye(n: Int): SporkMatrix {
    val out = SporkMatrix(n, n)
    for (i in 0 until n) out.set(i, i, 1)
    return out
}
fun mat_trace(m: SporkMatrix): Any? {
    var acc: Any? = 0
    for (i in 0 until Math.min(m.rows, m.cols)) acc = sporkAdd(acc, m.get(i, i))
    return acc
}
fun mat_eq(a: SporkMatrix, b: SporkMatrix): Boolean {
    if (a.rows != b.rows || a.cols != b.cols) return false
    for (r in 0 until a.rows) for (c in 0 until a.cols) if (a.get(r, c) != b.get(r, c)) return false
    return true
}
fun mat_print(m: SporkMatrix) {
    for (r in 0 until m.rows) println((0 until m.cols).joinToString("\\t") { c -> m.get(r, c).toString() })
}
`.trim();

/** Librería de números complejos (complex/cpow/conj/phase/magnitude/fmt_c)
 *  — mismo origen que KT_SPORK_MATRIX_RUNTIME (prelude.rs, nunca portada a
 *  kt). A diferencia de las matrices, aquí sí se guarda todo como Double
 *  (re/im): no tiene sentido rastrear Int vs Double para una parte
 *  real/imaginaria, y __sporkNum (KT_SPORK_RUNTIME) ya normaliza cualquier
 *  tipo de entrada. Se inyecta solo si ctx.usesSporkComplex queda en true. */
const KT_SPORK_COMPLEX_RUNTIME = `
// ── Runtime de números complejos — complex/cpow/conj/phase/magnitude/fmt_c ──
class SporkComplex(val re: Double, val im: Double)
fun complex(re: Any?, im: Any?): SporkComplex = SporkComplex(__sporkNum(re), __sporkNum(im))
fun magnitude(z: SporkComplex): Double = Math.sqrt(z.re * z.re + z.im * z.im)
fun phase(z: SporkComplex): Double = Math.atan2(z.im, z.re)
fun conj(z: SporkComplex): SporkComplex = SporkComplex(z.re, -z.im)
private fun __sporkComplexMul(a: SporkComplex, b: SporkComplex): SporkComplex =
    SporkComplex(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re)
// cpow(z, n) — potencia ENTERA no negativa por multiplicación repetida;
// es lo único que necesitan los usos actuales (n=2) y evita montar
// De Moivre (log/exp complejo) solo para ese caso.
fun cpow(z: SporkComplex, n: Any?): SporkComplex {
    var out = SporkComplex(1.0, 0.0)
    repeat(__sporkNum(n).toInt()) { out = __sporkComplexMul(out, z) }
    return out
}
// "3 + 4i" / "1 - 2i": sin el .0 de Double cuando el valor es entero
// (complex(3,4) guarda 3.0/4.0 por dentro), con el signo del término
// imaginario como " + "/" - " en vez de concatenarlo dentro del número
// (que daría "3 + -4i" para complex(3,-4)).
private fun __sporkFmtNum(v: Double): String =
    if (v == Math.floor(v) && !v.isInfinite()) v.toLong().toString() else v.toString()
fun fmt_c(z: SporkComplex): String {
    val sign = if (z.im < 0) "-" else "+"
    return "\${__sporkFmtNum(z.re)} \$sign \${__sporkFmtNum(Math.abs(z.im))}i"
}
`.trim();

/** Excepción propia para raise()/panic()/error() — RuntimeException por sí
 *  sola imprime "java.lang.RuntimeException: mensaje" en toString()/catch
 *  interpolation ("$e"), porque la JVM antepone el nombre cualificado de la
 *  clase. Se sobreescribe toString() para que el formato sea "Error:
 *  mensaje", igual que produce `new Error(msg).toString()` en el target JS
 *  — así el texto capturado es idéntico entre targets. Sigue siendo
 *  Exception (no Error de java.lang, que NO es subclase de Exception y
 *  rompería el `catch (e: Exception)` que genera cada `except` de Spork). */
const KT_ERROR_CLASS = `
class SporkError(message: String) : Exception(message) {
    override fun toString(): String = "Error: $message"
}
`.trim();


/** Quita las líneas que son solo comentario `//` del runtime que se inyecta en el .kt (el .kt generado sale más corto; el código del usuario no se toca). */
const ktStripComments = (src: string): string => src.split('\n').filter(l => !/^\s*\/\/ ?/.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim();

/** Del runtime OS solo emite las secciones que el .spk usa. */
function ktOsRuntimeFor(used: Set<string>): string {
  if (used.size === 0) return KT_SPORK_OS_RUNTIME;   // sin lista (no debería pasar): todo, como antes
  const marks: [string, string[]][] = [
    ['// ── Prelude OS', ['platform', 'f_exists_q', 'which', 'temp_file', 'f_delete', 'spawn']],
    ['// http_get —', ['http_get']],
    ['// http_post —', ['http_post']],
    ['// fetch_* —', ['fetch_encoding', 'fetch_auto', 'fetch_all', 'fetch_all_encoding']],
    ['// ── Puente spkui', ['spkui_bridge_start', 'spkui_bridge_push_sse', 'spkui_bridge_poll', 'spkui_bridge_icon_dir']],
    ['// ── Utilidades XML', ['xml_tag', 'xml_section']],
  ];
  const pos = marks.map(([m]) => KT_SPORK_OS_RUNTIME.indexOf(m));
  if (pos.some(x => x < 0)) return KT_SPORK_OS_RUNTIME;
  const parts: string[] = [];
  for (let k = 0; k < marks.length; k++) {
    const end = k + 1 < marks.length ? pos[k + 1] : KT_SPORK_OS_RUNTIME.length;
    if (marks[k][1].some(n => used.has(n))) parts.push(KT_SPORK_OS_RUNTIME.slice(pos[k], end));
  }
  return parts.join('\n');
}

const DYN_ARITH_OPS = new Set(['+', '-', '*', '/', '%']);
// Nombres que disparan KT_SPORK_MATRIX_RUNTIME / KT_SPORK_COMPLEX_RUNTIME
// (ver el hook en emitExprKt, case 'Call') — deben mantenerse en sync con
// las funciones top-level que de verdad define cada bloque de runtime.
const KT_MAT_FUNCS = new Set([
  'mat_new', 'mat_rows', 'mat_cols', 'mat_get', 'mat_set', 'mat_add',
  'mat_sub', 'mat_mul', 'mat_scale', 'mat_t', 'mat_eye', 'mat_trace',
  'mat_eq', 'mat_print',
]);
const KT_COMPLEX_FUNCS = new Set(['complex', 'cpow', 'conj', 'phase', 'magnitude', 'fmt_c']);

const DYN_ARITH_FN: Record<string, string> = {
  '+': 'sporkAdd', '-': 'sporkSub', '*': 'sporkMul', '/': 'sporkDiv', '%': 'sporkMod',
};
// '<'/'>'/'<='/'>=' entre operandos Any? no compilan en Kotlin (Any? no
// implementa Comparable) — a diferencia de '==' / '!=', que sí valen para
// cualquier Any? vía equals(). Mismo patrón que DYN_ARITH_FN: se enrutan
// por un helper runtime (sporkLt/Gt/Lte/Gte) que coacciona ambos lados a
// Double, igual que ya hace __sporkNum para sporkSub/Mul/Div/Mod. Apareció
// al hacer hoist de variables tipo bucle/condicional a `Any?` (ver
// collectHoistVars) que luego se comparan con < / > — p. ej. `guess` en
// guess.spk.
const DYN_CMP_FN: Record<string, string> = {
  '<': 'sporkLt', '>': 'sporkGt', '<=': 'sporkLte', '>=': 'sporkGte',
};

/** True si el nodo depende de un valor sin tipo estático conocido — un
 *  parámetro sin typeName, o una llamada (directa o vía await) a una
 *  función sin returnType declarado. Se propaga a través de aritmética
 *  anidada igual que isBigIntExpr. */
/** `p.campo` donde p es una variable de tipo struct conocido (p = Punto(..), p: Punto, parámetro tipado) y campo existe:
 *  se emite como acceso nativo tipado en vez de __sporkProp(p, "campo") (que devuelve Any?). */
function isNativeStructField(node: any, ctx: KtCtx): boolean {
  if (node?.type !== 'PropAccess' || node.object?.type !== 'Identifier' || typeof node.prop !== 'string') return false;
  const vt = ctx.varKtType.get(node.object.name)?.replace(/\?$/, '');   // 'Dia?' (variable que puede ser nil) → 'Dia'
  if (!vt || ctx.dynamicVars.has(node.object.name)) return false;
  const sname = [...ctx.structs].find(st => st === vt || (st.charAt(0).toUpperCase() + st.slice(1)) === vt);
  return !!sname && (ctx.structFieldNames.get(sname) ?? []).includes(node.prop);
}

/** Struct dueño de `p.campo` (cuando se emite nativo) y si ese campo es nullable (recibe nil en algún constructor). */
function nativeFieldOwner(node: any, ctx: KtCtx): { sname: string; nullable: boolean } | null {
  if (!isNativeStructField(node, ctx)) return null;
  const vt = ctx.varKtType.get(node.object.name)!.replace(/\?$/, '');
  const sname = [...ctx.structs].find(st => st === vt || (st.charAt(0).toUpperCase() + st.slice(1)) === vt)!;
  return { sname, nullable: ctx.nullableFields.has(`${sname}.${node.prop}`) };
}

/** Tipo Kotlin del struct al que evalúa `v`, o null si no se sabe: constructor, llamada a una función que devuelve un struct,
 *  campo struct de otro struct (`data.dia`, con `?` si puede ser nil) o lo que haya deducido el comprobador de tipos (`__ty`). */
function structTypeOfExpr(v: any, ctx: KtCtx): string | null {
  if (!v) return null;
  { const fc = factoryClassOfExpr(v, ctx); if (fc) return fc; }
  if (v.type === 'Call' && !v.isMethod) {
    if (ctx.structs.has(v.name)) return v.name;
    const r = ctx.inferredReturnTypes.get(v.name);
    if (r && ctx.structs.has(r)) return r;
  }
  if (v.type === 'PropAccess') {
    const o = nativeFieldOwner(v, ctx);
    if (o) {
      const i = (ctx.structFieldNames.get(o.sname) ?? []).indexOf(v.prop);
      const ft = i >= 0 ? (ctx.structFieldTypes.get(o.sname)?.[i] ?? '') : '';
      if (ft && ctx.structs.has(ft)) return o.nullable ? ft + '?' : ft;
    }
  }
  if (typeof v.__ty === 'string' && v.__ty.startsWith('S:') && ctx.structs.has(v.__ty.slice(2))) return v.__ty.slice(2);
  return null;
}

/** 'Struct.campo' de los campos que reciben `nil` en algún constructor (ya con argumentos posicionales) o lo tienen por defecto. */
function collectNullableFields(body: any[]): Set<string> {
  const structs = new Map<string, any>(), out = new Set<string>();
  const find = (n: any): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(find); return; }
    if (n.type === 'StructDef' && n.name) structs.set(n.name, n);
    for (const k in n) if (k !== 'line') find(n[k]);
  };
  find(body);
  const isNil = (a: any) => a?.type === 'Literal' && (a.value === 'null' || a.value === 'nil');
  for (const st of structs.values()) (st.fields ?? []).forEach((f: any) => { if (isNil(f.defaultValue)) out.add(`${st.name}.${f.name}`); });
  const seen = new Set<any>();
  const walk = (n: any): void => {
    if (!n || typeof n !== 'object' || seen.has(n)) return;
    seen.add(n);
    if (Array.isArray(n)) { n.forEach(walk); return; }
    for (const k in n) if (k !== 'line') walk(n[k]);
    if (n.type === 'Call' && !n.isMethod && structs.has(n.name) && Array.isArray(n.args)) {
      const fields = structs.get(n.name).fields ?? [];
      n.args.forEach((a: any, i: number) => { if (isNil(a) && fields[i]) out.add(`${n.name}.${fields[i].name}`); });
    }
  };
  walk(body);
  return out;
}

/** Tipo Kotlin DECLARADO del campo (Double/String/Boolean…) cuando `p.campo` se emite nativo; null si no se sabe. */
function nativeFieldKtType(node: any, ctx: KtCtx): string | null {
  if (!isNativeStructField(node, ctx)) return null;
  const vt = ctx.varKtType.get(node.object.name)!.replace(/\?$/, '');
  const sname = [...ctx.structs].find(st => st === vt || (st.charAt(0).toUpperCase() + st.slice(1)) === vt)!;
  const i = (ctx.structFieldNames.get(sname) ?? []).indexOf(node.prop);
  return i >= 0 ? (ctx.structFieldTypes.get(sname)?.[i] ?? null) : null;
}

const KT_COLL_FNS = new Set(['filter', 'map', 'sort', 'sort_by', 'reverse', 'reverse_a', 'take', 'drop', 'first', 'last', 'uniq', 'flatten', 'compact', 'select', 'reject', 'find', 'group_by', 'take_while', 'drop_while', 'slice', 'shuffle', 'sort_desc', 'pluck', 'min_by', 'max_by', 'each', 'tap']);

function isDynamicExpr(node: any, ctx: KtCtx): boolean {
  if (!node) return false;
  if (node.type === 'Identifier') return ctx.dynamicVars.has(node.name);
  if (node.type === 'Await') {
    return isDynamicExpr(node.expr ?? node.value ?? node.argument ?? node.call ?? node.callee, ctx);
  }
  // Index/IndexAccess/Subscript sobre un valor dinámico (p. ej. opts["x"]
  // donde opts es un **kwargs: Map<String, Any?>) devuelve Any? — hay que
  // seguir mirando dentro del objeto indexado, porque el propio nodo Index
  // nunca es un Identifier y por tanto nunca entraba aquí antes de este fix.
  if (node.type === 'Index' || node.type === 'IndexAccess' || node.type === 'Subscript') {
    { const o = node.object ?? node.obj; if (o?.type === 'Identifier' && ctx.anyColls.has(o.name)) return true; }
    return isDynamicExpr(node.object ?? node.obj, ctx);
  }
  // PropAccess (obj.campo) SIEMPRE es dinámico, sin condición — a
  // diferencia de Index/Identifier de arriba, que dependen de si lo de
  // dentro resulta dinámico. Desde que PropAccess pasa siempre por
  // __sporkProp (Any?, ver emitter_kt_shared.ts), cualquier aritmética
  // sobre su resultado (`_.nombre + " ("`, `_.edad + 1`) necesita
  // sporkAdd/etc. en vez de +/-/* nativos — Any? no tiene esos
  // operadores. Sin este case, un pipeline como `personas | map -> {
  // _.nombre + " (" + str(_.edad) + ")" }` compilaba con "unresolved
  // reference" sobre el '+' (ninguna sobrecarga de Any?.plus(String)).
  if (node.type === 'Prop' || node.type === 'MemberAccess' || node.type === 'PropAccess') {
    // Campo declarado float/str/bool y emitido nativo → tipado (p.x * p.x es Double, no Any?). Los int siguen dinámicos:
    // `c.n / 2` debe dar 2.5 como en Bun, y Int/Int en Kotlin divide como entero.
    const ft = nativeFieldKtType(node, ctx);
    return !(ft === 'Double' || ft === 'String' || ft === 'Boolean' || (!!ft && ctx.structs.has(ft)));
  }
  if (node.type === 'Call' && !node.isMethod && ctx.dynamicFns.has(node.name)) return true;
  if (node.type === 'Call' && !node.isMethod && ['sqlite_open', 'sqlite_query', 'sqlite_query_params', 'sqlite_get', 'sqlite_get_params', 'fetch_json', 'from_json', 'dig', 'sample', 'shift', 'read_csv', 'from_csv', 'sum_by', 'average_by', 'sum', 'average', 'reduce'].includes(node.name)) return true;
  if (node.type === 'Pipe') {
    const r: any = node.right; const rn: string | undefined = r?.name ?? r?.callee?.name;
    if (rn && ['sum_by', 'average_by', 'sum', 'average', 'reduce', 'fetch_json', 'from_json'].includes(rn)) return true;
    if (rn && KT_COLL_FNS.has(rn) && isDynamicExpr(node.left, ctx)) return true;
  }
  // Una función de colección sobre algo dinámico (filas | sort_by … | take(3)) sigue siendo dinámica: sus elementos son Any?
  if (node.type === 'Call' && !node.isMethod && KT_COLL_FNS.has(node.name) && (node.args ?? [])[0] && isDynamicExpr(node.args[0], ctx)) return true;   // devuelven Any? (JSON/elemento dinámico)
  // x.get() sin args (state.get() de spkui) -> __sporkCall(...) : Any?, hay que tratarlo como dinámico
  if (node.type === 'Call' && node.isMethod && node.name === 'get' && (node.args ?? []).length === 0) return true;
  if (node.type === 'Call' && node.isMethod && (node.name === 'slice' || (node.name === 'sort' && (node.args ?? []).length > 0))) return true;   // __sporkSliceAny / sort con comparador devuelven Any?
  if (node.type === 'BinaryOp' && DYN_ARITH_OPS.has(node.op)) {
    return isDynamicExpr(node.left, ctx) || isDynamicExpr(node.right, ctx);
  }
  if (node.type === 'BinaryOp' && ['&', '|', '^', '<<', '>>', '>>>'].includes(node.op)) return isDynamicExpr(node.left, ctx) || isDynamicExpr(node.right, ctx);
  if (node.type === 'Call' && !node.isMethod && ['bit_and', 'bit_or', 'bit_xor', 'bit_not', 'shl', 'shr'].includes(node.name) && (node.args ?? []).some((x: any) => isDynamicExpr(x, ctx))) return true;
  if (node.type === 'UnaryOp' && (node.op === '-' || node.op === 'neg')) return isDynamicExpr(node.operand ?? node.argument, ctx);
  if (node.type === 'Ternary' || node.type === 'IfExpr') {
    return isDynamicExpr(node.consequent ?? node.then, ctx) || isDynamicExpr(node.alternate ?? node.else_, ctx);
  }
  return false;
}

/** Convierte argNode (ya emitido como `emitted`) a Double, consciente de
 *  ctx: si argNode es dinámico (Any? — un parámetro de lambda/función sin
 *  anotar bajo la filosofía "siempre dynamic", ver inferLambdaCalleeType),
 *  usa __sporkNum(Any?):Double en vez de `.toDouble()`, que no compila
 *  sobre Any? ("unresolved reference 'toDouble'"). Única función para
 *  esto — se usa tanto desde el hook opts.toDouble (que llega a
 *  floor/ceil/round/sqrt/trig/pow vía emitKtExprBase) como desde el
 *  override de '**' de aquí abajo; antes cada sitio tenía su propia
 *  copia y el de '**' se quedó con la versión vieja (siempre
 *  `.toDouble()` nativo) cuando se adoptó la filosofía "siempre
 *  dynamic" para lambdas-valor — de ahí el "unresolved reference
 *  'toDouble'" en `cuadrado = ->{x}{x**2}` una vez que x pasó a ser
 *  Any? en vez de Int. */
/** True si `node` se emite SIEMPRE como un Double concreto de Kotlin, sin
 *  necesidad de ningún `.toDouble()`/`__sporkNum(...)` añadido por fuera.
 *  Dos casos:
 *  - `a ** b` → siempre `Math.pow(...)` (ver el case '**' de emitExprKt,
 *    que NUNCA tiene una variante "dinámica" — a diferencia de +/-/*,
 *    sqrt/pow no entran en DYN_ARITH_FN), y Math.pow(Double, Double)
 *    devuelve Double siempre.
 *  - `a + b` / `a - b` / `a * b` / `a / b` emitido con el operador nativo
 *    de Kotlin (no sporkAdd/Sub/Mul/Div — eso exige !isDynamicExpr) donde
 *    alguno de los dos lados ya es, recursivamente, un Double concreto:
 *    la promoción numérica nativa de Kotlin (Double op Int → Double,
 *    Double op Double → Double) garantiza que el resultado es Double.
 *
 *  Bug real (struck1.spk): `sqrt((p.x - q.x)**2 + (p.y - q.y)**2)` — la
 *  suma de dos `**` ya es un Double nativo (dos Math.pow sumados con '+'
 *  nativo, porque isDynamicExpr(nodo '**') es false: '**' no está en
 *  DYN_ARITH_OPS), pero ktToDoubleCtxAware no lo sabía y le añadía un
 *  `.toDouble()` de más por fuera para el argumento de sqrt() — kotlinc
 *  lo acepta pero avisa "redundant call of conversion method". No es un
 *  error, pero ensucia la salida; con este chequeo se evita. */
function isAlwaysDoubleKt(node: any, ctx: KtCtx): boolean {
  if (!node) return false;
  if (isKtFloatLiteral(node)) return true;
  if (node.type === 'BinaryOp') {
    if (node.op === '**') return true;
    if ((node.op === '+' || node.op === '-' || node.op === '*' || node.op === '/') &&
        !isDynamicExpr(node, ctx)) {
      return isAlwaysDoubleKt(node.left, ctx) || isAlwaysDoubleKt(node.right, ctx);
    }
  }
  return false;
}

function ktToDoubleCtxAware(argNode: any, emitted: string, ctx: KtCtx): string {
  if (isKtFloatLiteral(argNode)) return emitted;
  if (isAlwaysDoubleKt(argNode, ctx)) return emitted;
  if (isDynamicExpr(argNode, ctx)) {
    ctx.usesSporkRuntime = true;
    return `__sporkNum(${emitted})`;
  }
  return `${emitted}.toDouble()`;
}

/** True si el cuerpo contiene un `return <valor>` (no un `return` vacío) en
 *  cualquier rama — para decidir si una función sin returnType declarado
 *  necesita de todas formas anotarse `: Any?` (Kotlin exige tipo explícito
 *  en toda función de cuerpo-bloque que no sea Unit). */
function hasValueReturn(stmts: any[]): boolean {
  for (const s of stmts ?? []) {
    if (!s) continue;
    if (s.type === 'Return' && s.value !== undefined && s.value !== null) return true;
    for (const k of ['body', 'consequent', 'alternate', 'otherwise']) {
      if (Array.isArray(s[k]) && hasValueReturn(s[k])) return true;
    }
    if (Array.isArray(s.whens)) {
      for (const w of s.whens) if (hasValueReturn(w.body ?? [])) return true;
    }
  }
  return false;
}

/** Tipos de sentencia que son puro efecto — nunca "valor" aunque estén en
 *  posición final de un bloque. Todo lo que no esté en esta lista (y no sea
 *  un If/Case, tratado aparte abajo) se considera una expresión suelta. */
const KT_NON_VALUE_STMT_TYPES = new Set([
  'Assign', 'TypedAssign', 'LocalVar', 'DestructureAssign', 'CompoundAssign',
  'IndexAssign', 'PropAssign', 'ForLoop', 'WhileLoop', 'InfiniteLoop',
  'Break', 'Continue', 'Import', 'Return',
  'StructDef', 'EnumDef', 'FunctionDef', 'AsyncFunctionDef', 'MethodDef',
]);

/** La expresión "pelada" que representa una sentencia-expresión. */
function tailExprOf(stmt: any): any {
  if (stmt.type === 'ExprStatement') return stmt.expr ?? stmt.expression;
  return stmt;
}

/** Spork trata la última expresión de un bloque como su valor implícito de
 *  retorno — igual que Rust o Ruby. Kotlin NO hace esto en funciones de
 *  cuerpo-bloque (`fun f(): T { ... }`); solo lo hace dentro de lambdas
 *  (`{ x -> x * 2 }`), lo que explica por qué `doble`/`cuadrado` (lambdas)
 *  funcionaban en la captura de pantalla de Victor mientras que
 *  `suma`/`saluda`/`factorial`/`variadic` (funciones de nivel superior con
 *  una expresión suelta como última línea, sin `return` explícito en el
 *  .spk) imprimían "kotlin.Unit": la expresión final se evaluaba y se
 *  descartaba en silencio, sin error de compilación, y la función
 *  devolvía Unit por defecto.
 *
 *  Esta función devuelve una copia de `stmts` donde la última sentencia —
 *  y, si es un if/case, la última sentencia de CADA rama, recursivamente —
 *  se convierte en un nodo `Return` explícito cuando es una expresión
 *  suelta en vez de una sentencia de puro efecto. No muta el AST original
 *  (los arrays/nodos se copian justo en el punto de la rama que cambia),
 *  así que el resto de pasadas (collectUserFuncs, inferDynamicSignatures,
 *  etc.) siguen viendo node.body intacto. */
/** Si TODAS las salidas de la función (última expresión de cada rama if/begin-rescue y cada `return x`) son constructores del mismo struct, devuelve su nombre. */
function structReturnedBy(fn: any, structs: Set<string>): string | null {
  const names = new Set<string>(); let bad = false;
  const leaf = (e: any) => { if (e?.type === 'Call' && !e.isMethod && structs.has(e.name)) names.add(e.name); else bad = true; };
  const tail = (b: any[]): void => {
    if (!b || !b.length) { bad = true; return; }
    const l = b[b.length - 1];
    if (l.type === 'IfStatement' || l.type === 'If') { tail(l.consequent ?? l.body ?? []); if (l.alternate) tail(l.alternate); else bad = true; }
    else if (l.type === 'BeginRescue') { tail(l.body ?? []); if (l.rescue) tail(l.rescue); }
    else if (l.type === 'Return') { if (l.value) leaf(l.value); else bad = true; }
    else if (l.type === 'ExprStatement') leaf(l.expr ?? l.expression);
    else leaf(l);
  };
  tail(fn.body ?? []);
  const walk = (n: any): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef' || n.type === 'Lambda') return;
    if (n.type === 'Return') { if (n.value) leaf(n.value); else bad = true; }
    for (const k in n) if (k !== 'line') walk(n[k]);
  };
  walk(fn.body);
  return !bad && names.size === 1 ? [...names][0] : null;
}

/** ¿Alguna salida de la función puede ser nil / vacía? (entonces no se puede tipar como String/Boolean no nulo) */
function fnMayReturnNil(fn: any): boolean {
  let nil = false;
  const isNil = (e: any) => e?.type === 'Literal' && (e.value === 'null' || e.value === 'nil');
  const walk = (n: any): void => {
    if (!n || typeof n !== 'object' || nil) return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef' || n.type === 'Lambda') return;
    if (n.type === 'Return' && (!n.value || isNil(n.value))) { nil = true; return; }
    for (const k in n) if (k !== 'line') walk(n[k]);
  };
  walk(fn.body);
  const b = fn.body ?? [], l = b[b.length - 1];
  if (!l || isNil(l) || isNil(l.expr ?? l.expression)) nil = true;
  if (l && ['IfStatement', 'If'].includes(l.type) && !l.alternate) nil = true;
  return nil;
}

function fnReturnsNilLiteral(fn: any): boolean {
  let nil = false;
  const walk = (n: any): void => {
    if (!n || typeof n !== 'object' || nil) return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef' || n.type === 'Lambda') return;
    if (n.type === 'Return' && n.value?.type === 'Literal' && (n.value.value === 'null' || n.value.value === 'nil')) { nil = true; return; }
    for (const k in n) if (k !== 'line') walk(n[k]);
  };
  walk(fn.body);
  return nil;
}

function withTailReturn(stmts: any[]): any[] {
  if (!stmts || stmts.length === 0) return stmts ?? [];
  const last = stmts[stmts.length - 1];
  if (!last) return stmts;

  if (last.type === 'IfStatement' || last.type === 'If') {
    const consequent = withTailReturn(last.consequent ?? last.body ?? []);
    const alternate  = last.alternate ? withTailReturn(last.alternate) : last.alternate;
    return [...stmts.slice(0, -1), { ...last, consequent, alternate }];
  }

  if (last.type === 'CaseStatement') {
    const whens = (last.whens ?? []).map((w: any) => ({ ...w, body: withTailReturn(w.body ?? []) }));
    const otherwise = last.otherwise ? withTailReturn(last.otherwise) : last.otherwise;
    return [...stmts.slice(0, -1), { ...last, whens, otherwise }];
  }

  if (KT_NON_VALUE_STMT_TYPES.has(last.type)) return stmts;

  // `print(...)` como última sentencia es puro efecto: no hace falta `return println(...)` (Unit).
  const tail = tailExprOf(last);
  if (tail?.type === 'Call' && !tail.isMethod && ['print', 'println', 'puts', 'eprint', 'eprintln'].includes(tail.name)) return stmts;

  return [...stmts.slice(0, -1), { type: 'Return', value: tail }];
}

// ── Inferencia de firma estilo C# (collectAndApplyNativeVarTypes) ───────────
//
// emitter_cs.ts resuelve esto gratis: una `dynamic` de C# participa del DLR,
// así que `x * 2` compila sin más aunque x no tenga tipo. En Kotlin/JVM no
// existe ese mecanismo (dynamic solo existe en Kotlin/JS) — por eso cualquier
// aritmética sobre Any? necesita pasar por sporkAdd/sporkMul/etc (ver arriba).
// Esta sección es el intento de EVITAR ese rodeo cuando se puede probar con
// certeza qué tipo concreto tiene un parámetro sin anotar: mira todos los
// call-sites de cada función de nivel superior sin tipo declarado y, si
// coinciden en un tipo Kotlin concreto, tipa el parámetro de verdad (Int,
// Double, String, Boolean) en vez de Any? — la aritmética pasa a compilar
// como Kotlin nativo normal, sin sporkAdd de por medio.
//
// Igual que en C#: conservador por diseño. Si algún call-site no se puede
// resolver, simplemente se ignora (no cuenta ni a favor ni en contra); si
// dos call-sites resueltos no coinciden, el parámetro se queda en Any? para
// siempre. Nunca "adivina" — si se equivocara, kotlinc lo marcaría como
// error de tipos en el call-site de todas formas (red de seguridad gratis
// que C#/Rust no tienen de la misma forma).
//
// Corre en varias rondas (fixpoint, acotado) porque funciones que se llaman
// entre sí dependen del resultado de rondas anteriores — ver async_await.spk:
// pipeline(n) le pasa n a fetch_data(x); n solo se resuelve al mirar el
// único call-site de pipeline(3), y hace falta otra ronda para que ese tipo
// se propague a través de pipeline hacia fetch_data.

type KtTypeMap = Map<string, Array<string | null>>; // nombre función → tipo Kotlin por parámetro (null = Any?)
type KtRetMap  = Map<string, string>;                // nombre función → tipo Kotlin de retorno (ausente = Any?)

// Enteros sin tipo declarado infieren 'Int' — el default nativo de
// Kotlin, igual que el default nativo de cada target es el suyo (i32 en
// Rust, number/double en JS). Si el ancho importa de verdad (evitar
// overflow en algo como fib(64), o encajar con un ancho concreto),
// se anota explícitamente en el .spk (`: i64`, `: i128`...) — igual que
// ya hace falta anotar `f64` o `i128` para forzar esos otros anchos. Un
// default global más ancho (se probó con 'Long') no arregla el problema
// de fondo —solo lo retrasa a números más grandes— y rompe la paridad
// entre targets: el mismo .spk sin anotar pasaría a comportarse distinto
// en Kotlin que en Rust.
function inferKtLiteralType(node: any): string | null {
  if (!node || node.type !== 'Literal') return null;
  const v = node.value ?? node.raw;
  if (v === 'true' || v === true || v === 'false' || v === false) return 'Boolean';
  if (typeof v === 'number') return Number.isInteger(v) ? 'Int' : 'Double';
  if (typeof v === 'string') {
    if (!/^["']/.test(v)) {
      // número crudo sin procesar del lexer (ver nota en emitKtExprBase)
      if (/^-?\d+$/.test(v)) return 'Int';
      if (/^-?\d+(\.\d+([eE][+-]?\d+)?|[eE][+-]?\d+)$/.test(v)) return 'Double';
      return null;
    }
    return 'String';
  }
  return null;
}

/** Categoría de tipo Kotlin de un valor asignado, a efectos de detectar
 *  conflictos de reasignación (ver collectReassignTaint). `null` cuenta
 *  como categoría propia a posta: `var n = null` infiere `Nothing?` en
 *  Kotlin, que no admite NINGÚN valor concreto después — así que
 *  null-seguido-de-cualquier-otra-cosa ya es, por sí solo, un conflicto
 *  real (visto en el caso `n = null; n = 7`). Lo que no se puede
 *  determinar con confianza (resultado de una llamada, una lista, etc.)
 *  devuelve null y queda fuera del cálculo — igual de conservador que
 *  collectBigIntTaint: mejor no marcar una variable como conflictiva que
 *  equivocarse y forzar Any? donde no hacía falta. */
function inferAssignCategory(value: any): string | null {
  if (!value) return null;
  if (value.type === 'InterpolatedString') return 'String';
  if (value.type === 'Call' && !value.isMethod && value.name === 'bigint') return 'BigInteger';
  if (value.type !== 'Literal') return null;
  const v = value.value ?? value.raw;
  if (v === 'null' || v === 'nil' || v === null || v === undefined) return 'Null';
  if (v === 'true' || v === true || v === 'false' || v === false) return 'Boolean';
  if (typeof v === 'number') return Number.isInteger(v) ? 'Int' : 'Double';
  if (typeof v === 'string') {
    if (!/^["']/.test(v)) {
      // número crudo sin procesar del lexer (ver nota en inferKtLiteralType)
      if (/^-?\d+$/.test(v)) return 'Int';
      if (/^-?\d+(\.\d+([eE][+-]?\d+)?|[eE][+-]?\d+)$/.test(v)) return 'Double';
      return null;
    }
    return 'String';
  }
  return null;
}

/** Recorre TODO el AST (sin distinguir scopes — mismo alcance "plano" que
 *  collectBigIntTaint) buscando asignaciones (Assign/TypedAssign/LocalVar)
 *  SIN tipo declarado explícitamente. Si el mismo nombre de variable recibe,
 *  en puntos distintos del programa, valores de categorías Kotlin
 *  incompatibles (Int luego String, Int luego Boolean, null luego Int...),
 *  esa variable no puede declararse con un tipo Kotlin concreto desde su
 *  primera asignación — hace falta Any? desde el principio, igual que ya
 *  se hace para los parámetros sin typeName (ver dynamicVars).
 *
 *  Sin este pre-scan: Spork no tiene var/val — cualquier variable puede
 *  cambiar de tipo con una simple reasignación (`x = 1` ... `x = "hola"`) —
 *  así que el emisor generaba "var x = 1" (infiriendo Int de la primera
 *  asignación) y kotlinc reventaba en la reasignación con "assignment type
 *  mismatch", sin ningún aviso en tiempo de compilación de Spork. El caso
 *  número→bigint ya estaba cubierto por collectBigIntTaint; este pre-scan
 *  generaliza la misma idea a cualquier otro choque de tipo (string, bool,
 *  null, ...).
 *
 *  LIMITACIÓN conocida (mismo trade-off que collectBigIntTaint): el scan es
 *  plano, no por scope — una `x` en una función y una `x` distinta en otra
 *  función con tipos distintos entre sí se tratan como la misma variable y
 *  ambas acaban en Any? aunque cada una por separado fuera consistente.
 *  Prefiero ese falso positivo (Any? de más, con sporkAdd/etc. de por
 *  medio) a un falso negativo que vuelva a reventar en kotlinc. */
/** `total += n` / `total = total + n` donde `n` es un parámetro de lambda sin tipo (Any?) o un elemento de una colección
 *  inicializada con [] / {} (Any?): __sporkNum() devuelve Double, así que `total` no puede ser un Int inferido del literal → Any?. */
function collectDynCompound(body: any, out: Set<string>, inferred?: KtTypeMap): void {
  const empties = new Set<string>();
  const walkE = (n: any): void => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) { n.forEach(walkE); return; }
    if (n.type === 'Assign' && !n.typeName && (n.value?.type === 'ArrayLiteral' || n.value?.type === 'HashLiteral') && (n.value.elements ?? n.value.pairs ?? n.value.entries ?? n.value.properties ?? [null]).length === 0) empties.add(n.name);
    for (const k of Object.keys(n)) if (k !== 'type') walkE(n[k]); };
  walkE(body);
  const dynIn = (n: any, dyn: Set<string>): boolean => { if (!n || typeof n !== 'object') return false; if (Array.isArray(n)) return n.some(x => dynIn(x, dyn));
    if (n.type === 'Identifier' && dyn.has(n.name)) return true;
    if ((n.type === 'IndexAccess' || n.type === 'Index') && (n.object ?? n.obj)?.type === 'Identifier' && empties.has((n.object ?? n.obj).name)) return true;
    return Object.keys(n).some(k => k !== 'type' && dynIn(n[k], dyn)); };
  const walk = (n: any, dyn: Set<string>): void => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) { n.forEach(x => walk(x, dyn)); return; }
    if (n.type === 'Lambda') { const d2 = new Set(dyn); for (const q of (n.params ?? [])) if (q?.name && !q.typeName) d2.add(q.name); walk(n.body, d2); return; }
    if ((n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') && Array.isArray(n.params)) { const d2 = new Set(dyn); const ip = inferred?.get(n.name) ?? []; n.params.forEach((q: any, i: number) => { if (q?.name && !q.typeName && !ip[i]) d2.add(q.name); else if (q?.name) d2.delete(q.name); }); walk(n.body, d2); return; }
    if (n.type === 'CompoundAssign' && n.name && ['+=', '-=', '*='].includes(n.op) && dynIn(n.value, dyn)) { out.add(n.name); dyn.add(n.name); }
    else if ((n.type === 'Assign' || n.type === 'LocalVar') && n.name && !n.typeName && n.value && dyn.size && dynIn(n.value, dyn)) dyn.add(n.name);
    for (const k of Object.keys(n)) if (k !== 'type') walk(n[k], dyn); };
  walk(body, new Set<string>());
}

const KT_SPLIT_CONCRETE = /^(Int|Double|String|Boolean|MutableList<(Int|Double|String|Boolean)>)$/;
const ktIsNum = (t: string | null | undefined): boolean => t === 'Int' || t === 'Double';

/** `x = n + 2` … `x = "hola"` (o un array de otro tipo): Spork no tiene var/val, y Kotlin fija el tipo en la primera asignación
 *  (kotlinc: "assignment type mismatch"). collectReassignTaint solo ve literales. Esta pasada usa los tipos inferidos por
 *  inferKtExprType y, cuando el choque está en línea recta (misma lista de sentencias), parte la variable (x → x_v1) con los
 *  mismos criterios de seguridad que rs_typed (retype_split.ts). Lo que no se pueda partir se queda como estaba. */

/** `m = {"a": "x"}` seguido de `m["b"] = expresión_no_literal` (o de otro tipo): el mapa se emite Map<String, Any?> y no Map<String, String>. */
function ktMarkMapAny(root: any): void {
  const litKind = (v: any): string | null => {
    if (v?.type === 'InterpolatedString') return 'String';
    if (v?.type !== 'Literal') return null;
    const t = String(v.value ?? v.raw ?? '');
    if (/^-?\d+$/.test(t)) return 'Int'; if (/^-?\d+\.\d+$/.test(t)) return 'Double'; if (/^["']/.test(t)) return 'String'; if (t === 'true' || t === 'false') return 'Boolean';
    return null;
  };
  const deep = (x: any, f: (n: any) => void): void => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(e => deep(e, f)); return; } f(x); for (const k of Object.keys(x)) if (k !== 'line') deep(x[k], f); };
  const lists = (x: any, f: (l: any[]) => void): void => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { f(x); x.forEach(e => lists(e, f)); return; } for (const k of Object.keys(x)) lists(x[k], f); };
  lists(root, (L) => {
    L.forEach((st, i) => {
      if (!st || (st.type !== 'Assign' && st.type !== 'LocalVar') || typeof st.name !== 'string' || st.typeName || st.value?.type !== 'HashLiteral') return;
      const ps: any[] = st.value.pairs ?? st.value.entries ?? []; if (!ps.length) return;
      const ks = ps.map((e: any) => litKind(Array.isArray(e) ? e[1] : e.value));
      if (!ks[0] || !ks.every((k: string | null) => k === ks[0])) return;
      for (const later of L.slice(i + 1)) deep(later, (n) => {
        if (n.type === 'IndexAssign' && (n.object ?? n.obj)?.type === 'Identifier' && (n.object ?? n.obj).name === st.name && litKind(n.value) !== ks[0]) st.value.__anyVals = true;
      });
    });
  });
}

function ktSplitRetypes(ast: any): Set<string> {
  const unsplit = new Set<string>();   // choques que no se pueden partir con seguridad: esa variable irá como Any? (mecanismo de forcedDynamicVars)
  const retMap: KtRetMap = new Map();
  for (const f of ast.body ?? []) if (isFnNode(f) && f.returnType) retMap.set(f.name, sporkTypeToKt(f.returnType));
  const walk = (n: any, env: Map<string, string | null>, R: any[], ps: Set<string> = new Set()): void => {
    if (!n || typeof n !== 'object' || n.type === 'Lambda') return;
    if (isFnNode(n)) {
      const fenv = new Map<string, string | null>(); const fps = new Set<string>((n.params ?? []).map((p: any) => p?.name));
      for (const p of n.params ?? []) { const t = p?.typeName ? sporkTypeToKt(p.typeName) : null; fenv.set(p?.name, t && KT_SPLIT_CONCRETE.test(t) ? t : null); }
      walk(n.body, fenv, Array.isArray(n.body) ? n.body : R, fps);
      return;
    }
    if (Array.isArray(n)) {
      const env2 = new Map(env);
      for (let i = 0; i < n.length; i++) {
        const st = n[i];
        if (st && (st.type === 'Assign' || st.type === 'LocalVar') && !st.typeName && typeof st.name === 'string') {
          const t = inferKtExprType(st.value, env2, retMap);
          const c = t && KT_SPLIT_CONCRETE.test(t) ? t : null;
          const t0 = env2.get(st.name);
          if (t0 === undefined) env2.set(st.name, c);
          else if (c && t0 && c !== t0 && !(ktIsNum(c) && ktIsNum(t0))) {
            const nn = trySplit(ast, { L: n, i, R });
            if (nn) env2.set(nn, c); else { env2.set(st.name, null); if (!ps.has(st.name)) unsplit.add(st.name); }
          } else if (c !== t0) env2.set(st.name, c && t0 && ktIsNum(c) && ktIsNum(t0) ? 'Double' : null);
        } else if (st && st.type === 'DestructureAssign') for (const q of st.names ?? []) env2.set(q, null);
        walk(st, env2, R, ps);
      }
      return;
    }
    let env3 = env;
    if (n.type === 'ForLoop' && typeof n.var === 'string') {
      env3 = new Map(env);
      const it = n.iterable;   // `for i in a..b` con extremos Int → i es Int
      env3.set(n.var, it?.type === 'RangeOp' && inferKtExprType(it.from, env, retMap) === 'Int' && inferKtExprType(it.to, env, retMap) === 'Int' ? 'Int' : null);
    }
    for (const k of Object.keys(n)) if (k !== 'line') walk(n[k], env3, R, ps);
  };
  walk(ast.body, new Map(), ast.body);
  return unsplit;
}

/** Acumuladores numéricos (`total = 0` … `total = total + 0.5` / `total += 0.5`): Kotlin infiere Int del primer valor y rechaza el
 *  Double. Si TODAS las asignaciones de la variable (en su función o en el programa) son numéricas con tipo conocido y alguna
 *  es Double, se marcan sus asignaciones (`__dbl`) para emitirlas como Double. Las variables que ya van por Any? (taint de
 *  literales) no se tocan. */
function ktMarkWidening(ast: any): void {
  const taint = new Set<string>();
  collectReassignTaint(ast.body ?? [], new Map(), taint); collectDynCompound(ast.body ?? [], taint);
  const retMap: KtRetMap = new Map();
  for (const f of ast.body ?? []) if (isFnNode(f) && f.returnType) retMap.set(f.name, sporkTypeToKt(f.returnType));
  const scope = (root: any[], params: any[]): void => {
    const vars = new Map<string, { nodes: any[]; vals: any[] }>(); const excl = new Set<string>(params.map((p: any) => p?.name));
    const visit = (n: any): void => {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) { n.forEach(visit); return; }
      if (isFnNode(n)) return;
      if (n.type === 'Lambda') for (const p of n.params ?? []) excl.add(p?.name ?? p);
      if ((n.type === 'Assign' || n.type === 'LocalVar') && typeof n.name === 'string') {
        if (n.typeName || n.isRef) excl.add(n.name); else { const v = vars.get(n.name) ?? { nodes: [], vals: [] }; v.nodes.push(n); v.vals.push(n.value); vars.set(n.name, v); }
      } else if (n.type === 'CompoundAssign' && typeof n.name === 'string') {
        const v = vars.get(n.name) ?? { nodes: [], vals: [] }; v.vals.push(n.op === '/=' ? { type: 'Literal', value: '0.5' } : n.value); vars.set(n.name, v);
      } else if (n.type === 'TypedAssign' || n.type === 'SelfAssign') { if (n.name) excl.add(n.name); }
      else if (n.type === 'DestructureAssign') for (const q of n.names ?? []) excl.add(q);
      else if (n.type === 'ForLoop' && typeof n.var === 'string') excl.add(n.var);
      if (n.rescueVar) excl.add(n.rescueVar);
      for (const k of Object.keys(n)) if (k !== 'line') visit(n[k]);
    };
    visit(root);
    const env = new Map<string, string | null>();
    for (const p of params) env.set(p?.name, p?.typeName ? sporkTypeToKt(p.typeName) : null);
    const widened = new Set<string>();
    const cand = new Set([...vars.keys()].filter(k => !excl.has(k) && !taint.has(k)));
    for (const k of cand) env.set(k, 'Int');
    for (let it = 0; it < 6; it++) {
      let changed = false;
      for (const k of [...cand]) {
        const ts = vars.get(k)!.vals.map(v => inferKtExprType(v, env, retMap));
        if (ts.some(t => !ktIsNum(t))) { cand.delete(k); env.set(k, null); changed = true; continue; }
        const t = ts.includes('Double') ? 'Double' : 'Int';
        if (env.get(k) !== t) { env.set(k, t); changed = true; }
      }
      if (!changed) break;
    }
    for (const k of cand) {
      if (env.get(k) !== 'Double') continue;
      const ts = vars.get(k)!.vals.map(v => inferKtExprType(v, env, retMap));
      if (!ts.includes('Int')) continue;   // todo Double: Kotlin ya infiere Double
      vars.get(k)!.nodes.forEach(nd => { nd.__dbl = true; });
      widened.add(k);
    }
    if (!widened.size) return;
    // el comprobador de tipos (checker.ts) ya anotó estas variables como int: sus usos pasan a float / sin tipo (print → __pdShow)
    const strip = (n: any): boolean => {
      if (!n || typeof n !== 'object') return false;
      if (Array.isArray(n)) { let r = false; for (const q of n) if (strip(q)) r = true; return r; }
      if (isFnNode(n)) return false;
      let r = n.type === 'Identifier' && widened.has(n.name);
      if (r) n.__ty = 'float';
      for (const k of Object.keys(n)) if (k !== 'line' && k !== '__ty' && strip(n[k])) r = true;
      if (r && n.__ty === 'int') delete n.__ty;
      return r;
    };
    strip(root);
  };
  scope((ast.body ?? []).filter((s: any) => !isFnNode(s)), []);
  const fns = (n: any): void => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) { n.forEach(fns); return; } if (isFnNode(n)) { scope(n.body ?? [], n.params ?? []); fns(n.body); return; } for (const k of Object.keys(n)) if (k !== 'line') fns(n[k]); };
  fns(ast.body);
}

function collectReassignTaint(node: any, seen: Map<string, Set<string>>, out: Set<string>): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const n of node) collectReassignTaint(n, seen, out);
    return;
  }
  if ((node.type === 'Assign' || node.type === 'TypedAssign' || node.type === 'LocalVar') &&
      !node.typeName && node.name) {
    const cat = inferAssignCategory(node.value);
    if (cat) {
      if (!seen.has(node.name)) seen.set(node.name, new Set());
      const cats = seen.get(node.name)!;
      cats.add(cat);
      if (cats.size > 1) out.add(node.name);
    }
  }
  for (const key of Object.keys(node)) {
    if (key === 'type') continue;
    collectReassignTaint(node[key], seen, out);
  }
}

/** Nombres asignados DIRECTAMENTE en el nivel superior de `stmts` (no
 *  dentro de ningún if/for/while/case anidado) — la línea base contra la
 *  que collectHoistVars decide si un nombre ya tiene su declaración en el
 *  sitio correcto o si hace falta "elevarla" (hoist). */
function topLevelAssignedNames(stmts: any[]): Set<string> {
  const out = new Set<string>();
  for (const s of stmts ?? []) {
    if (!s) continue;
    if ((s.type === 'Assign' || s.type === 'TypedAssign' || s.type === 'LocalVar') && s.name) {
      out.add(s.name);
    }
  }
  return out;
}

/** Nombres Identifier usados en cualquier parte de `node`, salvo dentro
 *  del sub-árbol `exclude` (comparado por REFERENCIA, no por valor —
 *  `exclude` tiene que ser el mismo array/nodo que aparece de verdad en
 *  `node`, no una copia). Sirve para preguntar "¿se usa este nombre FUERA
 *  de este bloque en concreto?" sin tener que serializar ni comparar
 *  nodos a mano. */
function collectIdentifiersExcluding(node: any, exclude: any, out: Set<string>): void {
  if (!node || typeof node !== 'object') return;
  if (node === exclude) return;
  if (Array.isArray(node)) {
    for (const n of node) collectIdentifiersExcluding(n, exclude, out);
    return;
  }
  if (node.type === 'Identifier' && (node.name ?? node.value)) {
    out.add(node.name ?? node.value);
  }
  // Un parámetro de lambda sombrea al nombre de fuera: `|i| { ... i ... }` no es un uso de un `i` externo.
  if (node.type === 'Lambda' && Array.isArray(node.params) && node.params.length) {
    const inner = new Set<string>();
    collectIdentifiersExcluding(node.body, exclude, inner);
    for (const p of node.params) inner.delete(p?.name ?? p);
    inner.forEach(n => out.add(n));
    return;
  }
  for (const key of Object.keys(node)) {
    if (key === 'type') continue;
    collectIdentifiersExcluding(node[key], exclude, out);
  }
}

/** Recorre `root` buscando, dentro de cualquier if/for/while/case/
 *  begin-rescue anidado (a cualquier profundidad), nombres que:
 *    a) se asignan ahí (Assign/TypedAssign/LocalVar) sin tener NINGUNA
 *       asignación directa en el nivel superior de la función (topNames), o
 *    b) son el contador de un `for` (en cualquier nivel de anidamiento),
 *  Y ADEMÁS se usan de verdad en algún punto FUERA del bloque donde
 *  nacen — ver nota larga junto a su uso en FunctionDef/MethodDef/
 *  compileKtNative sobre por qué hace falta el hoist en primer lugar
 *  (Kotlin da scope de bloque a todo `var`/`for` dentro de `{ }`, Spork
 *  no tiene ese concepto).
 *
 *  IMPORTANTE — versión anterior de esta función hoisteaba SIEMPRE que se
 *  cumplía a) o b), sin comprobar el uso real, asumiendo que "hoistear de
 *  más es inocuo". No lo es: forzar a `Any?` el contador de un `for`
 *  puramente interno (`for i in 0..2 { counts[i] += i*2 }`, donde `i`
 *  nunca se lee después del bucle) rompe cualquier sitio donde ese
 *  nombre haga falta con un tipo concreto — aquí, usarlo como índice de
 *  lista. De ahí el cambio a comprobar escape real con
 *  collectIdentifiersExcluding: solo se hoistea si el nombre aparece en
 *  algún Identifier fuera del bloque exacto (el cuerpo del for, o el
 *  array de sentencias donde vive la asignación) donde se declaró. */
/** Variables de módulo declaradas con `global` y sin asignación en el nivel superior (siempre Any?): se siembran en cada función. */
let KT_GLOBAL_DYN = new Set<string>();

/** `global x, y` en cualquier parte del cuerpo (también dentro de funciones): variables de módulo. Devuelve las declaraciones
 *  `var x: Any? = null` de las que no tienen asignación en el nivel superior y las registra como globales dinámicas
 *  (así las funciones las reasignan en vez de crear un local que las tape). */
function declareGlobalNames(body: any[], ctx: KtCtx, topAssigned: Set<string>): string[] {
  const gnames: string[] = [];
  const gs = (x: any): void => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(gs); return; }
    if (x.type === 'GlobalDecl') for (const v of x.vars ?? []) if (!gnames.includes(v)) gnames.push(v);
    for (const k of Object.keys(x)) if (k !== 'line') gs(x[k]); };
  gs(body);
  const out: string[] = [];
  for (const g of gnames) {
    if (topAssigned.has(g) || ctx.globalVars.has(g) || ctx.userFuncs.has(g)) continue;
    ctx.globalVars.add(g); ctx.dynamicVars.add(g); ctx.forcedDynamicVars.add(g); KT_GLOBAL_DYN.add(g);
    out.push(`var ${sanitizeId(g)}: Any? = null`);
  }
  return out;
}

function collectHoistVars(root: any[], topNames: Set<string>, out: Set<string>): void {
  // Primera asignación de nivel superior de cada nombre: si una asignación ANIDADA (en un if/for…) la precede, el nombre también
  // se eleva — si no, `var y` queda dentro del bloque y la asignación posterior de nivel superior (`y = y + 10`) no lo ve.
  // Nombres declarados `global x, y` en esta función: son las variables de módulo, no locales → nunca se elevan (taparían a la global).
  const globalNames = new Set<string>();
  const gscan = (n: any): void => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) { n.forEach(gscan); return; } if (n.type === 'GlobalDecl') for (const v of n.vars ?? []) globalNames.add(v); if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef' || n.type === 'Lambda') return; for (const k of Object.keys(n)) if (k !== 'line') gscan(n[k]); };
  gscan(root);
  const firstTop = new Map<string, number>();
  (root ?? []).forEach((st: any, i: number) => { if (st && (st.type === 'Assign' || st.type === 'TypedAssign' || st.type === 'LocalVar') && st.name && !firstTop.has(st.name)) firstTop.set(st.name, i); });
  function scan(stmts: any[], curTop = -1): void {
    for (const [idx, s] of (stmts ?? []).entries()) {
      if (!s) continue;
      const ct = curTop < 0 ? idx : curTop;
      const late = curTop >= 0 && s.name && !globalNames.has(s.name) && topNames.has(s.name) && (firstTop.get(s.name) ?? -1) > curTop;
      if (late && (s.type === 'Assign' || s.type === 'TypedAssign' || s.type === 'LocalVar') && !out.has(s.name)) out.add(s.name);
      if ((s.type === 'Assign' || s.type === 'TypedAssign' || s.type === 'LocalVar') &&
          s.name && !globalNames.has(s.name) && !topNames.has(s.name) && !out.has(s.name)) {
        // Ámbito real de esta asignación: el array `stmts` donde vive —
        // cualquier uso dentro de ESE MISMO array (antes o después, en
        // otra sentencia del mismo bloque) no cuenta como escape.
        const uses = new Set<string>();
        collectIdentifiersExcluding(root, stmts, uses);
        if (uses.has(s.name)) out.add(s.name);
      }
      if (s.type === 'ForLoop') {
        const v = s.variable ?? s.var;
        if (v && !globalNames.has(v) && !topNames.has(v) && !out.has(v)) {
          const uses = new Set<string>();
          collectIdentifiersExcluding(root, s.body ?? [], uses);
          if (uses.has(v)) out.add(v);
        }
      }
      for (const key of ['body', 'consequent', 'alternate', 'otherwise', 'rescue', 'ensure']) {
        if (Array.isArray(s[key])) scan(s[key], ct);
      }
      if (Array.isArray(s.whens)) {
        for (const w of s.whens) scan(w.body ?? [], ct);
      }
    }
  }
  scan(root);
}

/** Nombres con exactamente UNA escritura en todo el programa (asignación, +=, ++, contador de for, desestructuración).
 *  Conservador: si el mismo nombre se asigna en dos sitios (aunque sean funciones distintas) no cuenta. */
const KT_SYSTEM_LIBS = new Set(['stdlib', 'gui', 'web', 'canvas', 'sqlite', 'plot',
  'turtle', 'three', 'three2', 'q5', 'p5sound', 'graphics', 'geometria',
  'pixi', 'zero', 'md2html']);

interface KtFactoryMember { key: string; mname: string; params: any[]; req: number; retCls: string | null; wrapped: boolean }
interface KtFactory { cls: string; fn: string; members: Map<string, KtFactoryMember> }

const KT_MAP_CLASH = new Set(['put', 'remove', 'clear', 'putAll', 'containsKey', 'containsValue', 'isEmpty', 'toString', 'equals', 'hashCode']);

/** Funciones de nivel superior cuya última expresión es un hash con funciones (`{ state, canvas, ... }`): ver KtCtx.factories. */
function collectFactories(body: any[], ctx: KtCtx): void {
  const top = new Map<string, any>();
  // Funciones de las librerías .spk importadas (spkui.spk…): el Import las parsea y emite más tarde, pero las factorías (App, state) viven ahí
  for (const n of body ?? []) {
    if (n?.type !== 'Import') continue;
    const lib = String(n.path ?? n.name ?? '');
    if (KT_SYSTEM_LIBS.has(lib) || /^(https?|node|bun|js=|cdn=|wasm=)/.test(lib)) continue;
    const libFile = lib.endsWith('.spk') ? lib : `${lib}.spk`;
    const dir = ctx.sourceDir || process.cwd();
    const f = ktFindLib(dir, libFile);
    if (!f) continue;
    try {
      const lb: any[] = ((new Parser(tokenize(fs.readFileSync(f, 'utf8')), undefined, KT_PRELUDE_FUNCS).parse() as any).body ?? []);
      for (const m of lb) if (m?.type === 'FunctionDef' && typeof m.name === 'string' && !top.has(m.name)) top.set(m.name, m);
    } catch { /* el Import ya avisará del error */ }
  }
  for (const n of body ?? []) if (n?.type === 'FunctionDef' && typeof n.name === 'string') top.set(n.name, n);
  const lit = (v: any) => v?.type === 'Literal' && v.value !== undefined && !/^[A-Za-z_]/.test(String(v.value).replace(/^["']/, '')) || (v?.type === 'Literal' && /^(true|false|nil|null)$/.test(String(v.value)));
  const keyOf = (k: any): string | null => k?.type === 'Literal' && typeof k.value === 'string' ? k.value.replace(/^['"]|['"]$/g, '') : null;
  // 1) quién es factoría y qué miembros tiene
  for (const [fname, F] of top) {
    if (F.returnType || F.isAsync || (F.decorators ?? []).length || fname === 'main' || ctx.inferredReturnTypes.has(fname)) continue;
    const tail = (F.body ?? [])[(F.body ?? []).length - 1];
    if (tail?.type !== 'HashLiteral' || !Array.isArray(tail.pairs)) continue;
    const nested = new Map<string, any>();
    for (const st of F.body ?? []) if (st?.type === 'FunctionDef' && typeof st.name === 'string') nested.set(st.name, st);
    const members = new Map<string, KtFactoryMember>();
    for (const [k, v] of tail.pairs) {
      const key = keyOf(k);
      if (!key || v?.type !== 'Identifier') continue;
      const fd = nested.get(v.name) ?? top.get(v.name);
      if (!fd || fd.isAsync || (fd.decorators ?? []).length) continue;
      const params: any[] = fd.params ?? [];
      const inferred = nested.has(v.name) ? [] : (ctx.inferredParamTypes.get(fd.name) ?? []);
      if (params.some((p: any, i: number) => p.splat || p.kwargs || p.typeName || (inferred[i] && inferred[i] !== 'Any?') || (p.defaultValue && !lit(p.defaultValue)))) continue;
      const mname = sanitizeKtId(key);
      if (KT_MAP_CLASH.has(mname) || (mname === 'get' && params.length === 1) || (mname === 'set' && params.length === 2)) continue;
      const req = params.filter((p: any) => !p.defaultValue).length;
      members.set(key, { key, mname, params, req, retCls: null, wrapped: nested.has(v.name) && params.some((p: any) => p.defaultValue) });   // wrapped: el hash guarda el lambda de wrapFnValue (recibe un Array)
    }
    if (!members.size) continue;
    const cls = `SporkObj_${fname.replace(/[^A-Za-z0-9_]/g, '_')}`;
    ctx.factories.set(cls, { cls, fn: fname, members });
    ctx.fnFactory.set(fname, cls);
  }
  // 2) miembros que a su vez son factorías de nivel superior (App.state → SporkObj_state)
  for (const f of ctx.factories.values()) {
    const F = top.get(f.fn);
    const nestedNames = new Set<string>((F.body ?? []).filter((st: any) => st?.type === 'FunctionDef').map((st: any) => st.name));
    for (const [k, v] of F.body[F.body.length - 1].pairs) {
      const key = keyOf(k); const m = key ? f.members.get(key) : null;
      if (m && v?.type === 'Identifier' && !nestedNames.has(v.name) && ctx.fnFactory.has(v.name)) m.retCls = ctx.fnFactory.get(v.name)!;
    }
  }
  for (const [fn, cls] of ctx.fnFactory) ctx.inferredReturnTypes.set(fn, cls);
  // 3) variables globales de escritura única que guardan un objeto factoría (let app = App(...); let ciudad = app.state(...))
  for (const n of body ?? []) {
    if (!n || (n.type !== 'Assign' && n.type !== 'TypedAssign' && n.type !== 'LocalVar') || n.typeName || !ctx.singleWrite.has(n.name)) continue;
    const c = factoryClassOfExpr(n.value, ctx);
    if (c) ctx.factoryVars.set(n.name, c);
  }
}

/** Clase factoría de una variable: la tipada en el scope actual (varKtType) o, si no es local, la global. */
function factoryClassOfVar(name: string, ctx: KtCtx): string | null {
  const lt = ctx.varKtType.get(name);
  if (lt && ctx.factories.has(lt)) return lt;
  if (ctx.localVars.has(name) || ctx.dynamicVars.has(name)) return null;
  return ctx.factoryVars.get(name) ?? null;
}

/** Clase factoría a la que evalúa `v` (`App(..)`, `app.state(..)`, o una variable ya tipada), o null. */
function factoryClassOfExpr(v: any, ctx: KtCtx): string | null {
  if (!v) return null;
  if (v.type === 'Identifier') return factoryClassOfVar(v.name, ctx);
  if (v.type === 'Call' && !v.isMethod && ctx.fnFactory.has(v.name)) return ctx.fnFactory.get(v.name)!;
  if (v.type === 'Call' && v.isMethod) {
    const oc = factoryClassOfExpr(v.object ?? v.obj, ctx);
    const m = oc ? ctx.factories.get(oc)?.members.get(v.name) : null;
    if (m?.retCls) return m.retCls;
  }
  return null;
}

/** Miembro tipado de la factoría que responde a `obj.name(args)`, o null (→ llamada dinámica de siempre). */
function factoryMethodFor(node: any, ctx: KtCtx): string | null {
  const cls = factoryClassOfExpr(node.object ?? node.obj, ctx);
  const m = cls ? ctx.factories.get(cls)?.members.get(node.name) : null;
  if (!m) return null;
  const args: any[] = node.args ?? [];
  if (args.length < m.req || args.length > m.params.length) return null;
  if (args.some((a: any) => a?.type === 'Spread' || a?.type === 'NamedArg' || a?.type === 'KwArg' || a?.name && a?.type === 'Named')) return null;
  return m.mname;
}

/** Texto Kotlin de la clase de una factoría: un Map delegado + un método tipado por función. */
function emitFactoryClass(f: KtFactory, ctx: KtCtx): string {
  const out: string[] = [];
  out.push(`class ${f.cls}(private val m: MutableMap<String, Any?>) : MutableMap<String, Any?> by m {`);
  out.push(`    override fun toString(): String = m.toString()`);
  out.push(`    override fun equals(other: Any?): Boolean = m == other`);
  out.push(`    override fun hashCode(): Int = m.hashCode()`);
  for (const mem of f.members.values()) {
    const ps = mem.params.map((p: any) => {
      let sig = `${sanitizeId(p.name)}: Any?`;
      if (p.defaultValue) sig += ` = ${emitExprKt(p.defaultValue, ctx)}`;
      return sig;
    }).join(', ');
    const names = mem.params.map((p: any) => sanitizeId(p.name)).join(', ');
    const fnType = `(${mem.params.map(() => 'Any?').join(', ')}) -> Any?`;
    const call = mem.wrapped
      ? `(m["${mem.key}"] as (Any?) -> Any?)(arrayOf<Any?>(${names}))`
      : `(m["${mem.key}"] as ${fnType})(${names})`;
    out.push(mem.retCls
      ? `    fun ${mem.mname}(${ps}): ${mem.retCls} = ${call} as ${mem.retCls}`
      : `    fun ${mem.mname}(${ps}): Any? = ${call}`);
  }
  out.push('}');
  return out.join('\n');
}

/** Funciones de nivel superior sin tipo de retorno declarado que el verificador da por `nil` (nunca devuelven valor) y que solo se llaman como
 *  sentencia (o como `return f()` dentro de otra función Unit): en Kotlin son `Unit`, no `Any?`. Punto fijo: si una función deja de ser Unit,
 *  las que hacían `return` de su llamada también. */
function collectUnitFns(root: any, chkReturns: Map<string, string> | undefined, declared: (n: string) => boolean): Set<string> {
  const cand = new Set<string>();
  for (const n of (root ?? []) as any[]) {
    if (n?.type === 'FunctionDef' && !n.returnType && n.name !== 'main' && !declared(n.name) && chkReturns?.get(n.name) === 'nil') cand.add(n.name);
  }
  if (!cand.size) return cand;
  let changed = true;
  while (changed) {
    changed = false;
    const bad = new Set<string>();
    const STMT_KEYS = new Set(['body', 'consequent', 'alternate', 'otherwise', 'block', 'statements', 'handler', 'catchBody', 'finalizer', 'elseBody']);
    const walk = (x: any, parent: any, encl: string | null, key = '', inList = false) => {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { for (const e of x) walk(e, parent, encl, key, true); return; }
      if (x.type === 'FunctionDef' && typeof x.name === 'string') encl = cand.has(x.name) ? x.name : null;
      if (x.type === 'Call' && !x.isMethod && cand.has(x.name)) {
        const asStmt = parent?.type === 'ExprStatement' || (inList && STMT_KEYS.has(key));   // sentencia suelta (también la última de un lambda: el valor es nil/Unit igual)
        const ok = asStmt || (parent?.type === 'Return' && encl !== null);
        if (!ok) { bad.add(x.name); }
      }
      for (const k in x) if (k !== 'type') walk(x[k], x, encl, k, false);
    };
    walk(root, null, null);
    for (const b of bad) { cand.delete(b); changed = true; }
  }
  return cand;
}

/** `y = xs[i]` (única escritura de `y`) sobre una lista de tipo conocido (arr:T según el verificador): índice fuera de rango → nil,
 *  como `undefined` en JS. Nombres que además son parámetro de alguna función se descartan (no se puede saber a cuál se refiere un uso). */
function collectNilIdxVars(root: any, single: Set<string>, forced: Set<string>): Set<string> {
  const cand = new Set<string>(), params = new Set<string>();
  const isIdx = (n: any) => n && (n.type === 'Index' || n.type === 'IndexAccess' || n.type === 'Subscript');
  const walk = (x: any) => {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(walk); return; }
    if ((x.type === 'FunctionDef' || x.type === 'AsyncFunctionDef' || x.type === 'Lambda') && Array.isArray(x.params))
      for (const p of x.params) { const nm = typeof p === 'string' ? p : p?.name; if (typeof nm === 'string') params.add(nm); }
    if ((x.type === 'Assign' || x.type === 'TypedAssign' || x.type === 'LocalVar') && !x.typeName && typeof x.name === 'string' && isIdx(x.value)) {
      const o = x.value.object ?? x.value.obj;
      if (typeof o?.__ty === 'string' && o.__ty.startsWith('arr:') && single.has(x.name) && !forced.has(x.name)) cand.add(x.name);
    }
    for (const k in x) if (k !== 'type') walk(x[k]);
  };
  walk(root);
  for (const p of params) cand.delete(p);
  return cand;
}

function collectSingleWriteNames(root: any): Set<string> {
  const cnt = new Map<string, number>();
  const bump = (k: any) => { if (typeof k === 'string') cnt.set(k, (cnt.get(k) ?? 0) + 1); };
  const walk = (x: any) => {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(walk); return; }
    // Bloques foráneos (python{}, bun{}, kotlin{}…): pueden reasignar por texto las globales que usan → cualquier palabra de su código cuenta como escritura.
    if (typeof x.type === 'string' && /^(Raw|TargetBlock)/.test(x.type)) {
      for (const f of ['code', 'source', 'src', 'text', 'raw']) if (typeof x[f] === 'string') for (const w of x[f].match(/[A-Za-z_]\w*/g) ?? []) { bump(w); bump(w); }
    }
    switch (x.type) {
      case 'Assign': case 'TypedAssign': case 'LocalVar': case 'CompoundAssign': case 'SelfAssign': bump(x.name ?? x.target); break;
      case 'ForLoop': { const v = x.variable ?? x.var; if (typeof v === 'string') { if (v.startsWith('[')) v.slice(1, -1).split(',').forEach((q: string) => bump(q.trim())); else bump(v); } break; }
      case 'DestructureAssign': (x.names ?? []).forEach(bump); break;
      case 'PrefixIncDec': case 'PostfixIncDec': bump(x.argument?.name ?? x.name); break;
    }
    for (const k in x) if (k !== 'type') walk(x[k]);
  };
  walk(root);
  return new Set([...cnt].filter(([, c]) => c === 1).map(([k]) => k));
}

/** Línea(s) `var nombre: Any? = null` para cada nombre hoisted, con el
 *  indent actual de ctx — se insertan justo antes del resto del cuerpo.
 *  Siempre Any? (no se intenta inferir el tipo real): reutiliza el mismo
 *  mecanismo dynamicVars/sporkAdd ya construido para parámetros sin tipo
 *  y para collectReassignTaint — más simple que inferir tipo nativo aquí
 *  y cubre igual todos los casos (a costa de boxear esa variable en
 *  concreto, no todo el programa). */
function emitHoistDecls(names: Set<string>, ctx: KtCtx): string {
  if (!names.size) return '';
  const I = ind(ctx);
  return [...names].map(n => `${I}var ${sanitizeId(n)}: Any? = null`).join('\n');
}

/** Línea(s) `val nombre = nombre.toList()` para cada parámetro splat
 *  (`*nums`) de la función — se insertan justo al entrar al cuerpo,
 *  ANTES de cualquier otra sentencia.
 *
 *  Bug real (spread.spk): `def total(*nums) { return sum(nums) }` emite
 *  el parámetro como `vararg nums: Int` (ver emitKtParamList), que
 *  dentro del cuerpo Kotlin tiene tipo IntArray — un array primitivo de
 *  la JVM. El resto de este emisor asume que cualquier colección puede
 *  castearse con `(x as Iterable<Any?>)` para usar fold/count/etc.
 *  (ver sum()/product()/average()/... en emitter_kt_shared.ts), lo cual
 *  es válido para MutableList<Any?> pero NO para IntArray: los arrays
 *  primitivos de Kotlin no implementan Iterable. kotlinc deja pasar el
 *  cast con un warning ("this cast can never succeed") en vez de un
 *  error, y revienta en runtime con ClassCastException en el primer
 *  sum(nums)/count(nums)/etc.
 *
 *  Sombrear el parámetro con un `val` del mismo nombre es sintaxis
 *  válida en Kotlin (el patrón habitual para "normalizar" un parámetro
 *  al entrar a la función, igual que `val list = list ?: emptyList()`),
 *  así que `nums` pasa a ser un List<Int> real — que SÍ implementa
 *  Iterable — sin tocar ninguna otra referencia a `nums` en el cuerpo. */
function emitSplatCoercions(params: any[], ctx: KtCtx): string {
  const splatNames = (params ?? [])
    .filter((p: any) => p?.splat)
    .map((p: any) => sanitizeId(p.name ?? p));
  if (!splatNames.length) return '';
  const I = ind(ctx);
  return splatNames.map(n => `${I}val ${n} = ${n}.toList()`).join('\n');
}

/** Promoción numérica Int/Long/Double para inferKtExprType — mismo
 *  espíritu que la promoción aritmética real de Kotlin: Double domina
 *  sobre todo, Long domina sobre Int, y si ninguno de los dos lados es
 *  numérico el resultado es desconocido (null). */
const KT_NUMERIC_TYPES = new Set(['Int', 'Long', 'Double']);
function promoteKtNumeric(lt: string | null, rt: string | null): string | null {
  if (!lt || !rt || !KT_NUMERIC_TYPES.has(lt) || !KT_NUMERIC_TYPES.has(rt)) return null;
  if (lt === 'Double' || rt === 'Double') return 'Double';
  if (lt === 'Long' || rt === 'Long') return 'Long';
  return 'Int';
}

/** Infiere el tipo Kotlin de una expresión dado un entorno local conocido
 *  (parámetros/variables ya resueltos). Mismo espíritu que inferType() en
 *  emitter_cs.ts, adaptado a los nombres de tipo Kotlin. */
function inferKtExprType(node: any, env: Map<string, string | null>, retMap: KtRetMap): string | null {
  if (!node) return null;
  switch (node.type) {
    case 'Literal': return inferKtLiteralType(node);
    case 'InterpolatedString': return 'String';
    case 'Identifier': return env.get(node.name) ?? null;
    // a[i] sobre un array tipado (SporkTyped) es un Double: sin esto `acc += a[i] * b[j]` infería Any? y caía a sporkAdd con cajas
    case 'IndexAccess': return node.object && inferKtExprType(node.object, env, retMap) === 'SporkTyped' ? 'Double' : null;
    // return [month, day] — un literal de lista nunca se contemplaba
    // aquí, así que una función cuyo único `return` fuera uno de estos
    // (sin returnType declarado en el .spk) se quedaba sin tipo inferido
    // y caía al fallback ": Any?" (ver FunctionDef más abajo). Any? no
    // tiene operador [], así que `resultado = la_funcion(...); resultado[0]`
    // revienta en kotlinc con "no 'get' operator method providing array
    // access" en cuanto se intenta indexar — el caso que lo disparó:
    // `date = pascua(2015); ... #{date[0]} ...`. List<Any?> (de solo
    // lectura, covariante) en vez de MutableList<Any?>: el emitter de
    // List/Array (emitKtExprBase) siempre construye con mutableListOf(...),
    // que si los elementos ya tienen un tipo concreto (p. ej. dos Int)
    // infiere MutableList<Int> — eso NO es asignable a un retorno
    // declarado MutableList<Any?> (MutableList es invariante), pero SÍ lo
    // es a List<Any?> (List<out T> es covariante), así que List<Any?>
    // es la anotación que compila sea lo que sea que contenga la lista.
    case 'TupleLiteral': {
      const ts = (node.elements ?? []).map((e: any) => inferKtExprType(e, env, retMap));
      if (ts.length === 2 && ts.every((t: string | null) => t && !/\bAny\?/.test(t))) return `Pair<${ts[0]}, ${ts[1]}>`;
      if (ts.length === 3 && ts.every((t: string | null) => t && !/\bAny\?/.test(t))) return `Triple<${ts[0]}, ${ts[1]}, ${ts[2]}>`;
      return null;
    }
    case 'List': case 'Array': case 'ArrayLiteral': {
      // [1, 2, 3] → MutableList<Int> (todos los elementos del mismo tipo primitivo); si no, List<Any?>
      const els: any[] = node.elements ?? [];
      if (els.length) {
        const ts = els.map((e: any) => inferKtExprType(e, env, retMap));
        const t0 = ts[0];
        if (t0 && ['Int', 'Double', 'String', 'Boolean'].includes(t0) && ts.every((t: string | null) => t === t0)) return `MutableList<${t0}>`;
      }
      return 'List<Any?>';
    }
    case 'Await':
      return inferKtExprType(node.expr ?? node.value ?? node.argument ?? node.call ?? node.callee, env, retMap);
    case 'UnaryOp': {
      if (node.op === 'not' || node.op === '!') return 'Boolean';
      if (node.op === 'neg' || node.op === '-') {
        const t = inferKtExprType(node.operand ?? node.argument, env, retMap);
        return (t === 'Int' || t === 'Long' || t === 'Double') ? t : null;
      }
      return null;
    }
    case 'BinaryOp': {
      const lt = inferKtExprType(node.left, env, retMap);
      const rt = inferKtExprType(node.right, env, retMap);
      switch (node.op) {
        case '+':
          if (lt === 'String' || rt === 'String') return 'String';
          return promoteKtNumeric(lt, rt);
        case '/': { const pn = promoteKtNumeric(lt, rt); return pn === 'Int' || pn === 'Long' ? 'Double' : pn; }   // 10/4 = 2.5 como en Bun
        case '-': case '*': case '//':
          return promoteKtNumeric(lt, rt);
        case '%':
          if (lt && rt && (lt === 'Int' || lt === 'Long') && (rt === 'Int' || rt === 'Long')) {
            return (lt === 'Long' || rt === 'Long') ? 'Long' : 'Int';
          }
          return null;
        case '**':
          return (lt != null && rt != null) ? 'Double' : null; // Math.pow siempre Double
        case '==': case '!=': case '<': case '>': case '<=': case '>=':
        case 'and': case 'or': case 'in': case 'not in': case 'is':
          return 'Boolean';
        default: return null;
      }
    }
    case 'Call': {
      // Float32Array(n) & co → SporkTyped (y su .slice()): así los parámetros que reciben solo arrays tipados se tipan de verdad
      // en vez de Any? (indexar un Any? pasa por __sporkIndex/sporkMul con cajas Double, ~15× más lento que el acceso nativo).
      if (node.isMethod) return node.name === 'slice' && node.object && inferKtExprType(node.object, env, retMap) === 'SporkTyped' ? 'SporkTyped' : null;
      if (!node.name) return null;
      if (['Float32Array', 'Float64Array', 'Uint8ClampedArray', 'Int32Array'].includes(node.name) && !env.has(node.name) && !retMap.has(node.name)) return 'SporkTyped';
      const envT = env.get(node.name);
      if (envT) {
        const m = /^\(.*\)\s*->\s*(.+)$/.exec(envT);
        if (m && m[1].trim() !== 'Any?') return m[1].trim();
      }
      return retMap.get(node.name) ?? null;
    }
    case 'Lambda': {
      // Un closure (->(){...}) devuelto o asignado como valor necesita su
      // propio tipo de función Kotlin — "(Int) -> Int", etc. — para que
      // quien lo reciba (otra función, o Kotlin infiriendo el tipo de una
      // var) tenga contexto y pueda tipar sus propios parámetros sin que
      // haga falta anotar el lambda a mano en el sitio de la llamada.
      const lparams: any[] = node.params ?? [];
      const lenv = new Map(env);
      const ptypes: string[] = lparams.map((p: any) => {
        const pname = typeof p === 'string' ? p : (p.name ?? p);
        const t = (typeof p !== 'string' && p.typeName)
          ? sporkTypeToKt(p.typeName)
          : inferLambdaCalleeType(node.body ?? [], pname);
        if (t) lenv.set(pname, t);
        return t ?? 'Any?';
      });
      const bodyNodes: any[] = node.body ?? [];
      let retT: string | null = null;
      if (bodyNodes.length) {
        const lastNode = bodyNodes[bodyNodes.length - 1];
        const tailExpr = lastNode?.type === 'Return' ? lastNode.value : lastNode;
        // Solo se sigue infiriendo el tipo de retorno cuando la cola del
        // cuerpo es, a su vez, OTRO lambda (currying/composición:
        // `->{f,g}{ ->{x}{f(g(x))} }`) — Kotlin necesita ese tipo función
        // de contexto para poder inferir los parámetros del lambda
        // anidado sin anotarlos a mano. Para cualquier otra cola (una
        // llamada, una expresión aritmética, lo que sea) el tipo de
        // retorno es simplemente Any? — misma filosofía de arriba.
        retT = (tailExpr?.type === 'Lambda') ? inferKtExprType(tailExpr, lenv, retMap) : null;
      }
      return `(${ptypes.join(', ')}) -> ${retT ?? 'Any?'}`;
    }
    default:
      return null;
  }
}

/** True si el cuerpo de una lambda-valor contiene un `return` en CUALQUIER
 *  punto (anidado en if/for/while/case/begin-rescue, a cualquier
 *  profundidad) — no solo en la última posición. Si lo hay, la lambda
 *  entera necesita una etiqueta (`label@{ ... }`) para que esos returns
 *  puedan compilar como `return@label` — ver el override de 'Lambda' en
 *  emitExprKt. No desciende dentro de una FunctionDef/MethodDef/Lambda
 *  anidada: esas tienen su propio scope de return y no cuentan aquí. */
function hasReturnAnywhere(stmts: any[]): boolean {
  for (const s of stmts ?? []) {
    if (!s) continue;
    if (s.type === 'Return') return true;
    if (s.type === 'Lambda' || s.type === 'Block' || s.type === 'FunctionDef' ||
        s.type === 'AsyncFunctionDef' || s.type === 'MethodDef') continue;
    for (const key of ['body', 'consequent', 'alternate', 'otherwise', 'rescue', 'ensure']) {
      if (Array.isArray(s[key]) && hasReturnAnywhere(s[key])) return true;
    }
    if (Array.isArray(s.whens)) {
      for (const w of s.whens) if (hasReturnAnywhere(w.body ?? [])) return true;
    }
  }
  return false;
}

// Filosofía "siempre dynamic" para funciones-valor (mismo criterio que
// usa el target C# con `dynamic` para TODO lambda — ver inferType en
// emitter_cs.ts: ningún case 'Lambda' ahí, cualquier función-valor cae
// directo a dynamic). Antes, esta función tenía heurísticas para
// adivinar Int/Double/etc. a partir de cómo se usaba cada parámetro
// dentro del cuerpo (aritmética, comparaciones, rangos, uso como
// argumento) — eso producía tipos de función CONCRETOS pero
// INCOMPATIBLES entre sí en cuanto dos lambdas con esos tipos se
// componían (doble: (Int)->Int, cuadrado: (Int)->Double, chocando al
// pasarlas a compose: (Any?,Any?)->Any?). Un cast en el sitio de
// llamada arreglaba la COMPILACIÓN pero no el runtime — Function1<Int,
// Int> compilado de verdad espera un Integer al invocar, y pasarle un
// Double (de cuadrado) revienta con ClassCastException. La solución de
// fondo, como en C#, es no tipar nunca los parámetros de una
// función-valor como algo más concreto que Any? — toda la aritmética
// interna se enruta por los helpers dinámicos (sporkAdd/sporkMul/__sporkNum/...),
// que SÍ saben resolver Int+Double, Double+Int, etc. en runtime sin
// que el tipo estático de Kotlin se interponga.
//
// Lo único que SIGUE haciendo falta inferir — porque sin ello ni
// siquiera compila, no es una cuestión de rendimiento — es si el
// propio parámetro se usa como la función que se está llamando
// (`f(...)`, `g(...)`): Any? no tiene operador invoke(), así que sin
// esto f/g jamás serían invocables. Mismo criterio que el paso "1.5"
// de inferDynamicSignatures para parámetros de FunctionDef
// (findCalleeUsage), aquí para parámetros de Lambda.
function inferLambdaCalleeType(bodyNodes: any[], paramName: string): string | null {
  let found: string | null = null;
  function walk(n: any) {
    if (found || !n || typeof n !== 'object') return;
    if (Array.isArray(n)) { for (const x of n) walk(x); return; }
    if (n.type === 'Call' && !n.isMethod && n.name === paramName) {
      const argsArr: any[] = n.args ?? [];
      // Bajo esta filosofía ningún argumento se tipa más concreto que
      // Any? tampoco — por eso no hace falta inferir su tipo, basta su
      // número para la aridad de la firma.
      found = `(${argsArr.map(() => 'Any?').join(', ')}) -> Any?`;
      return;
    }
    for (const key of Object.keys(n)) { if (key !== 'type') walk(n[key]); }
  }
  walk(bodyNodes);
  return found;
}

/** Busca, en cualquier parte del cuerpo, un Call cuyo nombre coincida con
 *  `paramName` — es decir, un parámetro que se usa como si fuera una
 *  función (`f(x)`). Recorrido genérico sobre cualquier forma de nodo,
 *  igual que collectBigIntTaint/scanKtCalls. */
function findCalleeUsage(node: any, paramName: string): any {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const n of node) { const r = findCalleeUsage(n, paramName); if (r) return r; }
    return null;
  }
  if (node.type === 'Call' && !node.isMethod && node.name === paramName) return node;
  for (const key of Object.keys(node)) {
    if (key === 'type') continue;
    const r = findCalleeUsage(node[key], paramName);
    if (r) return r;
  }
  return null;
}

/** Entorno de tipos de una función: sus parámetros (ya resueltos hasta el
 *  momento) + un barrido hacia adelante de sus asignaciones locales simples
 *  (mismo patrón que collectAndApplyNativeVarTypes), para que un call-site
 *  que pase una variable local (no un parámetro directo) también pueda
 *  resolverse cuando esa variable viene de algo ya tipado. */
function buildKtLocalEnv(fnNode: any, paramMap: KtTypeMap, retMap: KtRetMap): Map<string, string | null> {
  const env = new Map<string, string | null>();
  const params: any[] = fnNode.params ?? [];
  const ptypes = paramMap.get(fnNode.name) ?? params.map(() => null);
  params.forEach((p: any, i: number) => env.set(p.name ?? p, p.typeName ? sporkTypeToKt(p.typeName) : ptypes[i]));
  function walk(stmts: any[]) {
    for (const s of stmts ?? []) {
      if (!s) continue;
      if (s.type === 'Assign') {
        const t = inferKtExprType(s.value, env, retMap);
        if (t) env.set(s.name, t);
      } else if (s.type === 'TypedAssign') {
        env.set(s.name, sporkTypeToKt(s.typeName));
      } else if (s.type === 'LocalVar') {
        const t = s.typeName ? sporkTypeToKt(s.typeName) : inferKtExprType(s.value, env, retMap);
        if (t) env.set(s.name, t);
      }
      // for x in <rango | lista tipada>: el tipo de x es el del elemento
      if (s.type === 'ForLoop' && typeof (s.variable ?? s.var) === 'string' && !/^[\[(]/.test(s.variable ?? s.var)) {
        const it = s.iterable;
        let et: string | null = null;
        if (it?.type === 'RangeOp' || it?.type === 'Range') {
          const ft = inferKtExprType(it.from ?? it.start, env, retMap), tt = inferKtExprType(it.to ?? it.end, env, retMap);
          if (ft === 'Int' && tt === 'Int') et = 'Int';
        } else {
          const lt = inferKtExprType(it, env, retMap);
          const m = lt && /^(?:Mutable)?List<(.+)>$/.exec(lt);
          if (m && !/\bAny\?/.test(m[1])) et = m[1];
        }
        if (et) env.set(s.variable ?? s.var, et);
      }
      // a, b = (1, 2) / [1, 2]: tipos por posición cuando son literales
      if (s.type === 'DestructureAssign' && (s.value?.type === 'TupleLiteral' || s.value?.type === 'ArrayLiteral')) {
        (s.names as string[]).forEach((nm: string, i: number) => { const t = inferKtExprType(s.value.elements?.[i], env, retMap); if (t) env.set(nm, t); });
      }
      if (s.type === 'FunctionDef' || s.type === 'AsyncFunctionDef') continue;
      for (const k of ['body', 'consequent', 'alternate', 'otherwise']) {
        if (Array.isArray(s[k])) walk(s[k]);
      }
      if (Array.isArray(s.whens)) for (const w of s.whens) walk(w.body ?? []);
    }
  }
  walk(fnNode.body ?? []);
  return env;
}

function inferKtReturnType(stmts: any[], env: Map<string, string | null>, retMap: KtRetMap): string | null {
  const types = new Set<string>();
  function walk(list: any[]) {
    for (const s of list ?? []) {
      if (!s) continue;
      if (s.type === 'Return' && s.value !== undefined && s.value !== null) {
        const t = inferKtExprType(s.value, env, retMap);
        if (t) types.add(t);
      }
      if (s.type === 'FunctionDef' || s.type === 'AsyncFunctionDef') continue;
      for (const k of ['body', 'consequent', 'alternate', 'otherwise']) {
        if (Array.isArray(s[k])) walk(s[k]);
      }
      if (Array.isArray(s.whens)) for (const w of s.whens) walk(w.body ?? []);
    }
  }
  walk(withTailReturn(stmts));   // la última expresión también es un retorno (valor implícito)
  return types.size === 1 ? [...types][0] : null;
}

/** Recorre TODO el AST (cualquier forma de nodo, como collectBigIntTaint)
 *  buscando llamadas a `targetFn` y reporta, para cada una, el entorno de
 *  tipos de la función donde ocurre esa llamada (o el del nivel superior)
 *  junto con el nodo del argumento en `argIndex`. */
function scanKtCalls(
  node: any,
  env: Map<string, string | null>,
  targetFn: string,
  argIndex: number,
  onArg: (env: Map<string, string | null>, argNode: any) => void,
  paramMap: KtTypeMap,
  retMap: KtRetMap,
): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const n of node) scanKtCalls(n, env, targetFn, argIndex, onArg, paramMap, retMap);
    return;
  }
  if (node.type === 'Call' && !node.isMethod && node.name === targetFn) {
    const arg = (node.args ?? [])[argIndex];
    if (arg) onArg(env, arg);
  }
  if (node.type === 'FunctionDef' || node.type === 'AsyncFunctionDef') {
    const fnEnv = buildKtLocalEnv(node, paramMap, retMap);
    for (const key of Object.keys(node)) {
      if (key === 'type' || key === 'name' || key === 'params') continue;
      scanKtCalls(node[key], fnEnv, targetFn, argIndex, onArg, paramMap, retMap);
    }
    return;
  }
  for (const key of Object.keys(node)) {
    if (key === 'type') continue;
    scanKtCalls(node[key], env, targetFn, argIndex, onArg, paramMap, retMap);
  }
}

/** Pase principal: rellena paramMap/retMap para toda función de nivel
 *  superior sin anotar, a partir de la evidencia de sus call-sites. */
function inferDynamicSignatures(astBody: any[], paramMap: KtTypeMap, retMap: KtRetMap): void {
  const fns = new Map<string, any>();
  for (const n of astBody ?? []) {
    if (n?.type === 'FunctionDef' || n?.type === 'AsyncFunctionDef') fns.set(n.name, n);
  }
  if (!fns.size) return;

  // Pre-sembrado: lo ya anotado explícitamente en el .spk no necesita inferencia.
  for (const [name, fnNode] of fns) {
    const params: any[] = fnNode.params ?? [];
    paramMap.set(name, params.map((p: any) => (p.typeName ? sporkTypeToKt(p.typeName) : null)));
    if (fnNode.returnType) retMap.set(name, sporkTypeToKt(fnNode.returnType));
  }

  const execNodes = (astBody ?? []).filter((n: any) => {
    const t = n?.type;
    return !(t === 'FunctionDef' || t === 'AsyncFunctionDef' || t === 'StructDef' || t === 'EnumDef' ||
             t === 'MethodDef' || t === 'Import' || t === 'TargetBlock' || t === 'RawKotlin');
  });

  const MAX_ROUNDS = 6;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    let changed = false;
    const topEnv = buildKtLocalEnv({ name: '__top__', params: [], body: execNodes }, paramMap, retMap);

    for (const [fnName, fnNode] of fns) {
      const params: any[] = fnNode.params ?? [];
      const current = paramMap.get(fnName) ?? params.map(() => null);
      for (let i = 0; i < params.length; i++) {
        if (current[i]) continue;
        const seen = new Set<string>();
        scanKtCalls(astBody, topEnv, fnName, i, (env, argNode) => {
          const t = inferKtExprType(argNode, env, retMap);
          // Un tipo de función ADIVINADO (con "Any?" dentro, p.ej. de un
          // lambda literal cuyos propios parámetros no se pudieron tipar en
          // aislamiento) no cuenta aquí — se deja para el paso 1.5, que lo
          // resuelve con más contexto (cómo esta función usa el parámetro
          // en su propio cuerpo) en vez de con la primera adivinanza vaga.
          if (t && !/\bAny\?/.test(t)) seen.add(t);
          else if (!t && argNode?.type === 'Identifier' && !env.has(argNode.name)) seen.add('Any?');   // parámetro de lambda (Any?): el call-site no es Int/Double/…
        }, paramMap, retMap);
        if (seen.size === 1 && ![...seen][0].startsWith('Any?')) { current[i] = [...seen][0]; changed = true; }
      }
      paramMap.set(fnName, current);
    }

    // 1.5) parámetros que la propia función invoca como `p(args)` — deben
    //      tipar como función Kotlin ("(Int) -> Any?"), no como escalar.
    for (const [fnName, fnNode] of fns) {
      const params: any[] = fnNode.params ?? [];
      const current = paramMap.get(fnName) ?? params.map(() => null);
      let localEnv: Map<string, string | null> | null = null;
      for (let i = 0; i < params.length; i++) {
        if (current[i]) continue;
        const pname = params[i].name ?? params[i];
        const callNode = findCalleeUsage(fnNode.body ?? [], pname);
        if (!callNode) continue;
        if (!localEnv) localEnv = buildKtLocalEnv(fnNode, paramMap, retMap);
        const argTypes = (callNode.args ?? []).map((a: any) => inferKtExprType(a, localEnv!, retMap) ?? 'Any?');
        current[i] = `(${argTypes.join(', ')}) -> Any?`;
        changed = true;
      }
      paramMap.set(fnName, current);
    }

    for (const [fnName, fnNode] of fns) {
      if (retMap.has(fnName)) continue;
      const params: any[] = fnNode.params ?? [];
      const ptypes = paramMap.get(fnName) ?? [];
      if (params.some((_, i) => !ptypes[i])) continue; // aún quedan params Any? — esperar a otra ronda
      const env = buildKtLocalEnv(fnNode, paramMap, retMap);
      const t = inferKtReturnType(fnNode.body ?? [], env, retMap);
      if (t) { retMap.set(fnName, t); changed = true; }
    }

    if (!changed) break;
  }
}

/** True si el nodo es "conocido BigInteger" en tiempo de emisión: una llamada
 *  directa a bigint(...), o un identificador ya marcado en ctx.bigIntVars. */
const BIGINT_ARITH_OPS = new Set(['+', '-', '*', '/', '%', '//']);
// Comparaciones: BigInteger no es un tipo primitivo, así que Kotlin NO
// convierte un literal Int a BigInteger para `<`/`>`/... como sí hace
// con Long (n < 3 revienta en compilación: BigInteger.compareTo exige
// BigInteger, no Int). Para `==`/`!=` ni siquiera revienta — compila y
// da siempre false en runtime, porque equals() acepta Any? — igual de
// mal, solo que en silencio. Por eso estas también necesitan coacción.
const BIGINT_CMP_OPS = new Set(['==', '!=', '<', '>', '<=', '>=']);

function isBigIntExpr(node: any, ctx: KtCtx): boolean {
  if (!node) return false;
  // Literal con sufijo 'n' ("1n", un entero gigante+n) — es BigInteger
  // por construcción propia, sin depender de bigint()/anotación alguna.
  // Ver isBigIntLiteralValue (emitter_kt_shared.ts) y el case 'Literal'
  // que ya lo emite como tal. Bug real (sum.spk): sin este case, `1n`
  // en `n + 1n` nunca se detectaba como BigInt aquí, así que la
  // aritmética dinámica (sporkAdd) nunca sabía que tenía que tratar
  // ese lado como BigInteger.
  if (node.type === 'Literal' && isBigIntLiteralValue(node.value ?? node.raw)) return true;
  if (node.type === 'Call' && !node.isMethod && node.name === 'bigint') return true;
  if (node.type === 'Call' && !node.isMethod && ctx.fnBigIntReturn.has(node.name)) return true;
  if (node.type === 'Identifier' && ctx.bigIntVars.has(node.name)) return true;
  if (node.type === 'BinaryOp' && BIGINT_ARITH_OPS.has(node.op)) {
    return isBigIntExpr(node.left, ctx) || isBigIntExpr(node.right, ctx);
  }
  return false;
}

/** Envuelve `emitted` en .toBigInteger() solo si valueNode no es ya,
 *  por construcción, una expresión BigInteger (evita envolver dos veces). */
function bigIntCoerce(valueNode: any, emitted: string, ctx: KtCtx): string {
  return isBigIntExpr(valueNode, ctx) ? emitted : `(${emitted}).toBigInteger()`;
}

/** Recorre TODO el AST (cualquier profundidad, sin asumir forma de nodo)
 *  buscando bigint(identificador) para marcar esa variable como "pegajosamente"
 *  BigInteger en todo su scope. No emite nada — solo llena bigIntVars antes
 *  de que empiece la emisión real (igual de importante que NO tocar
 *  globalVars/localVars aquí, por la misma razón que rompía el 'var').
 */
function collectBigIntTaint(
  node: any,
  out: Set<string>,
  fnBigParams: Map<string, Set<number>> = new Map(),
  fnBigReturn: Set<string> = new Set(),
): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const n of node) collectBigIntTaint(n, out, fnBigParams, fnBigReturn);
    return;
  }
  if (node.type === 'Call' && !node.isMethod && node.name === 'bigint') {
    const arg = node.args?.[0];
    if (arg?.type === 'Identifier') out.add(arg.name);
  }
  // i128/u128 anotado explícitamente en una firma — mismo tratamiento
  // "pegajoso" que bigint(): el parámetro entra en bigIntVars (así toda
  // la aritmética/comparación dentro del cuerpo se coacciona sola vía
  // isBigIntExpr) y además se registra su posición en fnBigParams, para
  // que las llamadas desde FUERA de la función (p.ej. un literal pasado
  // como argumento) también se envuelvan — eso no lo cubre bigIntVars,
  // que solo ve identificadores, no sitios de llamada.
  if (node.type === 'FunctionDef' || node.type === 'AsyncFunctionDef' || node.type === 'MethodDef') {
    const bigIdx = new Set<number>();
    (node.params ?? []).forEach((p: any, i: number) => {
      if (p?.typeName === 'i128' || p?.typeName === 'u128') {
        out.add(p.name ?? p);
        bigIdx.add(i);
      }
    });
    if (bigIdx.size && node.name) fnBigParams.set(node.name, bigIdx);
    if ((node.returnType === 'i128' || node.returnType === 'u128') && node.name) {
      fnBigReturn.add(node.name);
    }
  }
  // let x: i128 = ... (LocalVar) / x: i128 = ... (TypedAssign) — misma
  // idea para variables locales o de módulo anotadas directamente.
  if ((node.type === 'LocalVar' || node.type === 'TypedAssign') &&
      (node.typeName === 'i128' || node.typeName === 'u128')) {
    out.add(node.name);
  }
  for (const key of Object.keys(node)) {
    if (key === 'type') continue;
    collectBigIntTaint(node[key], out, fnBigParams, fnBigReturn);
  }
}

/** Recorre TODO el AST (mismo alcance "plano" que collectBigIntTaint)
 *  marcando como "Map" cualquier variable cuya asignación sea (en algún
 *  punto) un literal de hash (Dict/Object/HashLiteral). Spork no declara
 *  tipos, así que esta es la única pista disponible para distinguir un
 *  Map de una List a la hora de decidir si una relectura del mismo
 *  índice en un compound-assign necesita !! — ver 'IndexAssign'. */
function collectMapVars(node: any, out: Set<string>): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const n of node) collectMapVars(n, out);
    return;
  }
  if ((node.type === 'Assign' || node.type === 'TypedAssign' || node.type === 'LocalVar') && node.name) {
    const vt = node.value?.type;
    if (vt === 'Dict' || vt === 'Object' || vt === 'HashLiteral') out.add(node.name);
  }
  for (const key of Object.keys(node)) {
    if (key === 'type') continue;
    collectMapVars(node[key], out);
  }
}

/** True si `node` contiene, en cualquier profundidad, una llamada directa
 *  (no método) a `fnName` — igual de genérico que collectBigIntTaint/
 *  scanKtCalls, sin asumir forma de nodo. */
function containsSelfCall(node: any, fnName: string): boolean {
  if (!node || typeof node !== 'object') return false;
  if (Array.isArray(node)) return node.some(n => containsSelfCall(n, fnName));
  if (node.type === 'Call' && !node.isMethod && node.name === fnName) return true;
  for (const key of Object.keys(node)) {
    if (key === 'type') continue;
    if (containsSelfCall(node[key], fnName)) return true;
  }
  return false;
}

/** True si en algún punto del cuerpo hay un `+ - * **` donde alguno de
 *  los dos lados contiene una llamada a la propia función (fib(n-1) +
 *  fib(n-2), n * factorial(n-1)...) — el patrón clásico de crecimiento
 *  sin cota que desborda Int para entradas moderadas. */
const OVERFLOW_RISK_OPS = new Set(['+', '-', '*', '**']);
function hasGrowingSelfRecursion(node: any, fnName: string): boolean {
  if (!node || typeof node !== 'object') return false;
  if (Array.isArray(node)) return node.some(n => hasGrowingSelfRecursion(n, fnName));
  if (node.type === 'BinaryOp' && OVERFLOW_RISK_OPS.has(node.op)) {
    if (containsSelfCall(node.left, fnName) || containsSelfCall(node.right, fnName)) return true;
  }
  for (const key of Object.keys(node)) {
    if (key === 'type') continue;
    if (hasGrowingSelfRecursion(node[key], fnName)) return true;
  }
  return false;
}

function ind(ctx: KtCtx): string {
  return '    '.repeat(ctx.indent);
}

function indented<T>(ctx: KtCtx, fn: () => T): T {
  ctx.indent++;
  const r = fn();
  ctx.indent--;
  return r;
}

// ── Emisión de expresiones ────────────────────────────────────────────────────

/** Envuelve una expresión Kotlin en __sporkTruthy() si puede ser Any?
 *  (p.ej. resultado de __sporkProp/__sporkCall). Evita "condition type
 *  mismatch: inferred type is Any? but Boolean was expected". */
function ktBool(expr: string, node?: any, ctx?: KtCtx): string {
  if (node && ctx && isDynamicExpr(node, ctx) && !expr.startsWith('__sporkTruthy(')) { ctx.usesSporkRuntime = true; ctx.usesSporkCall = true; return `__sporkTruthy(${expr})`; }
  if (expr.startsWith('__sporkProp(') ||
      expr.startsWith('__sporkCall(') ||
      expr.startsWith('__sporkIndex(') ||
      expr.startsWith('__sporkNum(')) {
    return `__sporkTruthy(${expr})`;
  }
  return expr;
}

/** Añade al final del .kt las funciones de KT_PRELUDE_D que el programa llama y que no están ya definidas. */
function ktWithPreludeD(code: string): string {
  // `__sporkTruthy((a != b))` → `(a != b)`: una comparación ya es Boolean, no necesita el envoltorio dinámico
  code = code.replace(/__sporkTruthy\(\(([^()\n]*?(?:==|!=|<=|>=| < | > )[^()\n]*?)\)\)/g, '($1)');
  const need = new Set<string>();
  const defined = (k: string) => new RegExp('fun\\s+(?:<[^>]*>\\s*)?' + k + '\\s*\\(').test(code);
  for (const k of Object.keys(KT_PRELUDE_D)) {
    if (k.startsWith('__pd_')) continue;
    if (new RegExp('(^|[^\\w.])' + k + '\\(').test(code) && !defined(k)) need.add(k);
  }
  if (/__pd_(num|str|json|truthy|pretty|call1|call2)\(/.test(code)) need.add('__pd_core');
  if (code.includes('.coerceIn(') && /BigInteger/.test(code)) { need.add('__pd_bigclamp'); need.add('__pd_core'); }
  if (!need.size) return code;
  // cierre: un bloque puede usar otros (helpers __pd_*, o funciones hermanas)
  let grew = true;
  while (grew) {
    grew = false;
    for (const k of [...need]) {
      const t = KT_PRELUDE_D[k];
      for (const o of Object.keys(KT_PRELUDE_D)) {
        if (need.has(o)) continue;
        const hit = o === '__pd_core' ? /__pd_(str|json|pretty|num|truthy|call1|call2)/.test(t) : o.startsWith('__pd_') ? t.includes(o) : (new RegExp('(^|[^\\w.])' + o + '\\(').test(t) && !defined(o));
        if (hit) { need.add(o); grew = true; }
      }
    }
  }
  const parts = [...need].sort((a, b) => (a.startsWith('__pd_') ? 0 : 1) - (b.startsWith('__pd_') ? 0 : 1)).map(k => KT_PRELUDE_D[k].trim());
  // fetch_json / otros usan __sporkFromJson: si el runtime JSON no está, se añade
  if (need.has('fetch_json') && !/fun\s+__sporkFromJson\s*\(/.test(code)) parts.push(KT_SPORK_JSON_RUNTIME);
  return code + '\n\n// ── Prelude (funciones de librería Spork) ──\n@Suppress("UNCHECKED_CAST")\n' + parts.join('\n\n') + '\n';
}

function emitExprKt(node: any, ctx: KtCtx): string {
  if (!node) return 'null';
  if (node.type === 'FactoryWrap') return `${node.cls}(${emitExprKt(node.inner, ctx)})`;

  // y guarda `lista[i]` (T?): en contextos que no admiten nil se lee con !! (print/interpolación/`== nil` marcan __tol y lo dejan tal cual)
  if (node.type === 'Identifier' && !node.__tol && ctx.nilVars.has(node.name) && !ctx.dynamicVars.has(node.name)) return `${sanitizeId(node.name)}!!`;

  // h["k"] con hash de valores homogéneos (el verificador dice int/float/str/bool) → valor tipado: el mapa es Map<String, Any?> y
  // sin el cast `dob(h["a"])` no compila (Any donde se espera Int). Solo si el objeto no es dinámico.
  if ((node.type === 'IndexAccess' || node.type === 'Index') && !node.__castDone && !node.__tol && typeof node.object?.__ty === 'string' && node.object.__ty.startsWith('hash:') && !isDynamicExpr(node.object, ctx)) {
    const kt = ({ int: 'Int', float: 'Double', str: 'String', bool: 'Boolean' } as Record<string, string>)[node.__ty];
    if (kt) { node.__castDone = true; const base = emitExprKt(node, ctx); node.__castDone = false; return `(${base} as ${kt})`; }
  }

  // xs.length / s.length / xs.size con tipo conocido (array o string según el verificador) → .count(): Int nativo, no __sporkProp (Any?)
  if (node.type === 'PropAccess' && (node.prop === 'length' || node.prop === 'size') && node.object && !isDynamicExpr(node.object, ctx)) {
    const ot = node.object.__ty;
    if (typeof ot === 'string' && (ot.startsWith('arr:') || ot === 'str')) return `${emitExprKt(node.object, ctx)}.count()`;
  }

  // p.campo con p de tipo struct conocido → acceso nativo tipado (ver isNativeStructField)
  if (isNativeStructField(node, ctx)) return `${sanitizeId(node.object.name)}${ctx.varKtType.get(node.object.name)!.endsWith('?') ? '!!' : ''}.${sanitizeId(node.prop)}`;

  // Color.Rojo (enum declarado) → Color.Rojo nativo, no el despachador dinámico __sporkProp
  if (node.type === 'PropAccess' && node.object?.type === 'Identifier' && ctx.enums.has(node.object.name)
      && !ctx.localVars.has(node.object.name) && !ctx.globalVars.has(node.object.name)) {
    return `${sanitizeId(node.object.name)}.${sanitizeId(node.prop)}`;
  }

  // ── Override BigInt: BinaryOp ────────────────────────────────────────────────
  // El shared base emite BinaryOp sin BigInt; aquí añadimos la promoción de
  // tipos cuando alguno de los operandos viene de bigint() o ya es BigInteger.
  if (node.type === 'BinaryOp') {
    if (node.op === '==' || node.op === '!=') {
      const isNilLit = (n: any) => n?.type === 'Literal' && (n.value === null || n.value === 'nil' || n.value === 'null');
      if (isNilLit(node.right) && node.left?.type === 'Identifier') node.left.__tol = true;
      else if (isNilLit(node.left) && node.right?.type === 'Identifier') node.right.__tol = true;
    }
    const leftIsBig  = isBigIntExpr(node.left, ctx);
    const rightIsBig = isBigIntExpr(node.right, ctx);
    const leftIsDyn  = isDynamicExpr(node.left, ctx);
    const rightIsDyn = isDynamicExpr(node.right, ctx);
    let l = emitExprKt(node.left, ctx);
    let r = emitExprKt(node.right, ctx);
    // `/` entre dos enteros estáticos: Spork (Bun/Rust) da 10/4 = 2.5; Kotlin Int/Int truncaría. `//` sigue siendo división entera.
    if (node.op === '/' && !leftIsDyn && !rightIsDyn && !leftIsBig && !rightIsBig) {
      const isI = (n: any) => n?.__ty === 'int' || (n?.type === 'Literal' && /^-?\d+$/.test(String(n.value)));
      if (isI(node.left) && isI(node.right)) l = `(${l}).toDouble()`;
    }
    // Double == literal entero (`x == 3` con x: float / p.x float): kotlinc rechaza Double == Int
    // ("operator '==' cannot be applied to 'Double' and 'Int'"). El literal pasa a 3.0.
    if ((node.op === '==' || node.op === '!=') && !leftIsDyn && !rightIsDyn) {
      const isDbl = (n: any) => n?.__ty === 'float' || nativeFieldKtType(n, ctx) === 'Double' || (n?.type === 'Identifier' && (ctx.varKtType.get(n.name) === 'Double' || ((ctx as any).__dblLocals as Set<string> | undefined)?.has(n.name) === true));
      const isIntLit = (n: any) => n?.type === 'Literal' && /^-?\d+$/.test(String(n.value));
      if (isDbl(node.left) && isIntLit(node.right)) r = `${r}.0`;
      else if (isDbl(node.right) && isIntLit(node.left)) l = `${l}.0`;
    }
    // Si hay BigInt involucrado PERO el otro lado es dinámico (Any? —
    // un parámetro/retorno sin tipo anotado), el camino de abajo
    // (envolver ese lado con ".toBigInteger()" y usar el operador
    // nativo) NO compila: .toBigInteger() es una extensión de
    // Int/Long/Double/Float/String — Any? no resuelve ninguna. Hay que
    // pasar por el runtime dinámico (sporkAdd/Sub/Mul/Div/Mod/Lt/Gt/...,
    // KT_SPORK_RUNTIME), que ahora sabe reconocer BigInteger en
    // cualquiera de los dos lados y operar con precisión completa (ver
    // __sporkBig ahí) en vez de perderla convirtiendo a Double. Bug
    // real (sum.spk): `n + 1n` con `n` parámetro sin tipo — `(n)
    // .toBigInteger()` fallaba con "unresolved reference
    // 'toBigInteger'" porque n: Any?.
    if ((leftIsBig || rightIsBig) && (leftIsDyn || rightIsDyn) &&
        (DYN_ARITH_FN[node.op] || DYN_CMP_FN[node.op])) {
      ctx.usesSporkRuntime = true;
      const fn = DYN_ARITH_FN[node.op] ?? DYN_CMP_FN[node.op];
      return `${fn}(${l}, ${r})`;
    }
    if ((BIGINT_ARITH_OPS.has(node.op) || BIGINT_CMP_OPS.has(node.op)) && (leftIsBig || rightIsBig)) {
      if (leftIsBig  && !rightIsBig) r = `(${r}).toBigInteger()`;
      if (rightIsBig && !leftIsBig)  l = `(${l}).toBigInteger()`;
    }
    if (!leftIsBig && !rightIsBig && DYN_ARITH_FN[node.op] && (leftIsDyn || rightIsDyn)) {
      ctx.usesSporkRuntime = true;
      return `${DYN_ARITH_FN[node.op]}(${l}, ${r})`;
    }
    if (!leftIsBig && !rightIsBig && DYN_CMP_FN[node.op] && (leftIsDyn || rightIsDyn)) {
      ctx.usesSporkRuntime = true;
      return `${DYN_CMP_FN[node.op]}(${l}, ${r})`;
    }
    // && y || con operando dinámico (Any?) — Kotlin necesita Boolean explícito
    if (node.op === 'and' || node.op === 'or') {
      const isDynL = isDynamicExpr(node.left, ctx)  || l.includes('__sporkProp(') || l.includes('__sporkCall(');
      const isDynR = isDynamicExpr(node.right, ctx) || r.includes('__sporkProp(') || r.includes('__sporkCall(');
      const lk = isDynL ? `__sporkTruthy(${l})` : l;
      const rk = isDynR ? `__sporkTruthy(${r})` : r;
      if (lk !== l || rk !== r) {
        ctx.usesSporkRuntime = true;
        const sym = node.op === 'and' ? '&&' : '||';
        return `(${lk} ${sym} ${rk})`;
      }
    }
    if (['&', '|', '^', '<<', '>>', '>>>'].includes(node.op) && (leftIsDyn || rightIsDyn)) {
      const bo = ({ '&': 'and', '|': 'or', '^': 'xor', '<<': 'shl', '>>': 'shr', '>>>': 'ushr' } as any)[node.op];
      return `__sporkBit("${bo}", ${l}, ${r})`;
    }
    switch (node.op) {
      case '**':     return `Math.pow(${ktToDoubleCtxAware(node.left, l, ctx)}, ${ktToDoubleCtxAware(node.right, r, ctx)})`;
      case '//':     return `(${l}) / (${r})`;
      case 'and':    return `(${ktChild(l, node.left, 'and', true)} && ${ktChild(r, node.right, 'and', false)})`;
      case 'or':     return `(${ktChild(l, node.left, 'or', true)} || ${ktChild(r, node.right, 'or', false)})`;
      // Bitwise: Kotlin no tiene estos como símbolos para Int — son
      // funciones infijas (and/or/xor/shl/shr), no &/|/^/<</>>.
      case '&':      return `(${l} and ${r})`;
      case '|':      return `(${l} or ${r})`;
      case '^':      return `(${l} xor ${r})`;
      case '<<':     return `(${l} shl ${r})`;
      case '>>':     return `(${l} shr ${r})`;
      case '>>>':    return `(${l} ushr ${r})`;
      case 'strcat': return `"\${${l}}\${${r}}"`;
      case 'in':     return `(${r}).contains(${l})`;
      case 'not in': return `!(${r}).contains(${l})`;
      case 'is':     return `(${l} is ${r})`;
      default:       return `(${ktChild(l, node.left, node.op, true)} ${node.op} ${ktChild(r, node.right, node.op, false)})`;
    }
  }

  // ── Override BigInt: bigint() call ───────────────────────────────────────────
  if (node.type === 'Call' && !node.isMethod && node.name === 'bigint') {
    const argNode = node.args?.[0];
    if (isBigIntExpr(argNode, ctx)) return emitExprKt(argNode, ctx);
    // Literal numérico puro (sin parte decimal) pasado directamente a
    // bigint(...) — p. ej. bigint(1099999999999999900...990), un
    // entero de 70 dígitos. `(${emitExprKt(argNode, ctx)}).toBigInteger()`
    // emitiría ese numeral TAL CUAL como literal Kotlin antes de
    // llamar .toBigInteger() sobre él — pero un literal Int/Long nativo
    // de Kotlin no puede representar más de 19 dígitos (Long.MAX_VALUE),
    // así que kotlinc rechazaba el propio literal con "value out of
    // range" antes de que el .toBigInteger() importara. Mismo
    // ktBigIntFromDigits que ya usa el case 'Literal' (shared) para "1n":
    // si cabe en Long, (${digits}).toBigInteger(); si no,
    // java.math.BigInteger("${digits}") construido desde su
    // representación en String, sin límite de tamaño. Bug real
    // (sum.spk).
    const rawVal = argNode?.type === 'Literal' ? String(argNode.value ?? argNode.raw ?? '') : null;
    if (rawVal && /^-?\d+$/.test(rawVal)) {
      return ktBigIntFromDigits(rawVal);
    }
    return `(${emitExprKt(argNode, ctx)}).toBigInteger()`;
  }

  // ── Override BigInt: llamada a función de usuario con parámetro i128/u128 ───
  // Dentro del cuerpo de esa función el parámetro ya está en bigIntVars, pero
  // eso no alcanza al SITIO DE LLAMADA — un literal pasado desde fuera
  // (`fib(164)`) sigue sin ser BigInteger por sí solo.
  if (node.type === 'Call' && !node.isMethod && ctx.fnBigIntParamIdx.has(node.name)) {
    const bigIdx  = ctx.fnBigIntParamIdx.get(node.name)!;
    const argsArr = node.args ?? [];
    const args = argsArr.map((a: any, i: number) => {
      const emitted = emitExprKt(a, ctx);
      return (bigIdx.has(i) && !isBigIntExpr(a, ctx)) ? `(${emitted}).toBigInteger()` : emitted;
    }).join(', ');
    return `${sanitizeId(node.name)}(${args})`;
  }

  // emitKtExprBase (compartido con emitter_compose.ts) no tiene acceso a
  // ctx, así que las funciones de I/O "pesadas" (JSON/CSV) que necesitan
  // su propio bloque de runtime se detectan aquí, antes de delegar, y no
  // dentro del switch de abajo.
  if (node.type === 'Call' && !node.isMethod) {
    if (node.name === 'to_json' || node.name === 'read_json' || node.name === 'write_json' || node.name === 'from_json' || node.name === 'from_json_ht' || node.name === 'http_post') ctx.usesSporkJson = true;   // http_post serializa el cuerpo con __sporkToJson
    if (['platform','f_exists_q','which','temp_file','f_delete','spawn',
         'spkui_bridge_start','spkui_bridge_push_sse','spkui_bridge_poll','spkui_bridge_icon_dir',
         'http_get','http_post','fetch_encoding','fetch_auto','fetch_all','fetch_all_encoding','xml_tag','xml_section'].includes(node.name)) { ctx.usesSporkOs = true; ctx.osUsed.add(node.name); }
    if (node.name === 'to_csv' || node.name === 'from_csv') ctx.usesSporkCsv = true;
    // sorted()/product()/min_a()/max_a()/sum_by() usan __sporkNum y/o
    // sporkAdd/sporkMul (KT_SPORK_RUNTIME) — ver sus case en
    // emitter_kt_shared.ts.
    // 'sum' se añadió a esta lista junto con 'sum_by': antes sum() usaba
    // sumOf{}.toLong() (sin sporkAdd, por eso no hacía falta el runtime),
    // pero eso truncaba fracciones (sum([0.1]*10) daba 0) — al corregirlo
    // a fold+sporkAdd (emitter_kt_shared.ts) quedó con la misma dependencia
    // que sum_by, y faltaba aquí: sin esto, usesSporkRuntime nunca se
    // activaba para sum() sola y kotlinc daba "unresolved reference
    // 'sporkAdd'". Bug real con pru.spk.
    if (['sorted', 'sort_by', 'product', 'min_a', 'max_a', 'sum', 'sum_by'].includes(node.name)) {
      ctx.usesSporkRuntime = true;
    }
    // deep_get/deep_set/word_wrap (grupo A) — KT_SPORK_PRELUDE_B_RUNTIME.
    if (node.name === 'deep_get' || node.name === 'deep_set' || node.name === 'word_wrap') {
      ctx.usesSporkPreludeB = true;
    }
    // flat_map_deep/flat/flatten (grupo C) — KT_SPORK_PRELUDE_C_RUNTIME.
    if (['flat_map_deep', 'flat', 'flatten'].includes(node.name)) ctx.usesSporkPreludeC = true;
    // mat_*/complex() — mismo mecanismo; ambas librerías llaman a
    // sporkAdd/sporkSub/sporkMul/__sporkNum (KT_SPORK_RUNTIME), así que
    // forzar usesSporkRuntime aquí evita depender de que algún otro sitio
    // del archivo ya lo hubiera puesto en true por su cuenta.
    if (KT_MAT_FUNCS.has(node.name)) { ctx.usesSporkMatrix = true; ctx.usesSporkRuntime = true; }
    if (KT_COMPLEX_FUNCS.has(node.name)) { ctx.usesSporkComplex = true; ctx.usesSporkRuntime = true; }
  }
  // __sporkProp — cualquier PropAccess (obj.campo), sin condición de
  // node.isMethod (no es un Call). Chequeo aparte porque el bloque de
  // arriba está condicionado a `node.type === 'Call'`.
  if (node.type === 'Prop' || node.type === 'MemberAccess' || node.type === 'PropAccess') {
    ctx.usesSporkProp = true;
  }
  // __sporkSlice — cualquier slicing estilo Python/Ruby (str[a:b],
  // arr[::-1]). Mismo criterio que el bloque de __sporkProp justo arriba.
  if (node.type === 'SliceAccess') {
    ctx.usesSporkSlice = true;
  }
  // __sporkCall — una llamada cuyo callee NO es un nombre simple (p. ej.
  // hola()(), resultado de otra llamada) — ver el case 'Call' de
  // emitter_kt_shared.ts (if (!node.name && node.callee)).
  if (node.type === 'Call' && !node.name && node.callee) {
    ctx.usesSporkCall = true;
  }
  // Range/RangeOp dinámico (from/to dependen de un Any?, p. ej. "2..n" con
  // n: Any?) usa __sporkNum dentro de KT_SPORK_RUNTIME — ver el case
  // 'Range' de emitter_kt_shared.ts. Sin esto, un archivo donde el único
  // uso dinámico fuera un rango (sin ninguna otra aritmética/comparación
  // Any? que ya forzara usesSporkRuntime por su cuenta) daría "unresolved
  // reference '__sporkNum'" — mismo tipo de bug que el de 'sum'/sporkAdd.
  if ((node.type === 'Range' || node.type === 'RangeOp') &&
      (isDynamicExpr(node.from ?? node.left, ctx) || isDynamicExpr(node.to ?? node.right, ctx))) {
    ctx.usesSporkRuntime = true;
  }

  // ── Override: indexación dinámica (obj[idx] con obj sin tipo conocido) ──────
  // Bug real (struck2.spk): `factura.productos[0].nombre` →
  // `__sporkProp(factura, "productos")[0]` — __sporkProp devuelve Any?, y
  // Kotlin no tiene operador get() para Any? ("no 'get' operator method
  // providing array access"). emitKtExprBase (shared) no tiene acceso a
  // ctx/isDynamicExpr, así que este caso se intercepta aquí, antes de
  // delegar — mismo patrón que el resto de overrides de esta función.
  // Solo se activa cuando el objeto indexado es dinámico (ver
  // isDynamicExpr: cualquier Prop/PropAccess, o el resultado de una
  // función sin returnType); un `arr[0]` normal sobre una variable de
  // tipo concreto (List<T> conocida, etc.) sigue el camino de siempre
  // (emitKtExprBase, case 'Index') y no paga este coste de más.
  if ((node.type === 'Index' || node.type === 'IndexAccess' || node.type === 'Subscript')) {
    const objNode = node.object ?? node.obj;
    if (isDynamicExpr(objNode, ctx)) {
      const obj = emitExprKt(objNode, ctx);
      const idx = emitExprKt(node.index ?? node.key, ctx);
      ctx.usesSporkIndex  = true;
      ctx.usesSporkRuntime = true; // __sporkIndex usa __sporkNum
      return `__sporkIndex(${obj}, ${idx})`;
    }
  }

  // ── Override: int()/parse_int()/to_int() sobre algo que YA es Int ───────────
  // Bug real (test5_casts.spk): `int(n)` con `n: int` (parámetro con tipo
  // explícito) generaba `(n).toInt()` — kotlinc lo acepta pero avisa
  // "redundant call of conversion method" porque n YA es Int. El shared
  // (emitKtExprBase) envuelve siempre con .toInt() sin mirar el tipo del
  // argumento porque no tiene ctx ahí; aquí sí lo tenemos (ctx.varKtType,
  // ver su comentario largo en KtCtx) para los dos casos fáciles de
  // reconocer sin inferencia completa: un Identifier cuyo tipo declarado
  // ya es "Int", o un literal entero puro (sin parte decimal ni sufijo
  // BigInt).
  if (node.type === 'Call' && !node.isMethod &&
      (node.name === 'int' || node.name === 'parse_int' || node.name === 'to_int')) {
    const argNode = node.args?.[0];
    const alreadyInt =
      (argNode?.type === 'Identifier' && ctx.varKtType.get(argNode.name) === 'Int') ||
      (argNode?.type === 'Literal' && /^-?\d+$/.test(String(argNode.value ?? argNode.raw ?? '')));
    if (alreadyInt) return emitExprKt(argNode, ctx);
  }

  // ── Override: Lambda (closures ->(){...} asignados a una var) ───────────────
  // El emisor base (emitKtExprBase, en emitter_kt_shared.ts) trata el lambda
  // de forma puramente sintáctica: no abre scope propio para localVars (una
  // primera asignación dentro del lambda, p. ej. `sq = x*x`, hereda el
  // estado de ctx.localVars/globalVars tal cual estaba FUERA del lambda, así
  // que a veces no se detecta como "primera asignación" y se pierde el
  // `var`), no marca sus parámetros sin tipo conocido como dinámicos (así
  // que compararlos/usarlos en aritmética revienta igual que antes del fix
  // de isDynamicExpr para **kwargs), y solo "destapa" un `return` cuando es
  // la ÚLTIMA sentencia del cuerpo — un return anidado en un if/for/case en
  // medio del cuerpo se deja tal cual, y Kotlin lo rechaza con "'return' is
  // prohibited here" (un lambda-valor no admite return no-local sin
  // etiqueta, a diferencia del lambda que recibe una función inline).
  // 'Block' (`filter { |x| x > 12 }`, sintaxis de llaves+pipes sin "->")
  // tiene exactamente la misma forma que 'Lambda' (params, body) y
  // necesita el mismo tratamiento de dinamismo — sin esto, un bloque
  // encadenado tras una etapa de pipe que ya produjo Any? (p. ej.
  // sporkAdd) hereda x:Any? del contexto (Kotlin lo infiere solo desde
  // el receptor List<Any?>), pero el cuerpo seguía emitiéndose con
  // operadores nativos (`x > 12`), que Any? no soporta ("unresolved
  // reference 'compareTo'"). Nunca se notó antes porque todo bloque
  // usado hasta ahora recibía una lista ya tipada (Int) desde un
  // literal, nunca el resultado Any? de una etapa dinámica anterior.
  if (node.type === 'Lambda' || node.type === 'Block' || node.type === 'FunctionExpr') {
    const lparams: any[] = node.params ?? [];
    const pnames: string[] = lparams.map((p: any) => typeof p === 'string' ? p : (p.name ?? p));
    // Filosofía "siempre dynamic" (ver inferLambdaCalleeType): un
    // parámetro de lambda sin typeName explícito se trata SIEMPRE como
    // dinámico aquí abajo (ctx.dynamicVars), salvo que se use como la
    // función que se llama (f(...), necesario para que sea invocable —
    // Any? no tiene operador invoke()). Ya no hace falta construir un
    // outerEnv con las variables del scope exterior: aquella heurística
    // (aritmética/comparación/rango con una variable capturada) es
    // justamente la que producía tipos concretos incompatibles al
    // componer funciones-valor (ver la nota larga en
    // inferLambdaCalleeType) — con ella fuera, make_adder(n) devuelve
    // ahora (Any?) -> Any? en vez de (Int) -> Int, y `x + n` se emite
    // como sporkAdd(x, n) en vez de nativo: sigue siendo correcto
    // (sporkAdd ya sabe devolver Int+Int=Int de verdad en runtime), solo
    // que sin arriesgar el mismatch de tipos de función al componerlo
    // con otra.
    const ptypes: (string | null)[] = lparams.map((p: any, i: number) => {
      const pname = pnames[i];
      return (typeof p !== 'string' && p?.typeName)
        ? sporkTypeToKt(p.typeName)
        : inferLambdaCalleeType(node.body ?? [], pname);
    });

    let bodyNodes: any[] = node.body ?? [];
    // Solo hace falta etiquetar si hay un return FUERA de la última
    // posición del cuerpo — un único return final (el caso normal, p. ej.
    // `process`) sigue "destapándose" a una expresión pelada, sin ruido de
    // etiqueta, exactamente como ya funcionaba antes de este fix.
    const lastNode    = bodyNodes[bodyNodes.length - 1];
    const tailIsReturn = lastNode?.type === 'Return';
    const needsLabel  = hasReturnAnywhere(tailIsReturn ? bodyNodes.slice(0, -1) : bodyNodes);
    let label = '';
    if (needsLabel) {
      label = `__lam${ctx.lambdaLabelSeq++}`;
      ctx.lambdaLabelStack.push(label);
    } else if (bodyNodes.length && bodyNodes[bodyNodes.length - 1]?.type === 'Return') {
      // Sin returns anidados: mismo "destape" de tail-return que el
      // emisor base, para no cambiar el estilo de salida en el caso simple
      // (ya probado y funcionando — p. ej. el lambda `process` de este
      // mismo archivo).
      const last = bodyNodes[bodyNodes.length - 1];
      bodyNodes = [...bodyNodes.slice(0, -1), last.value ?? { type: 'Literal', value: null }];
    }

    // Scope propio: en Kotlin, un `var` declarado dentro de un lambda es
    // local a ESE lambda, nunca al scope donde vive la llamada — así que
    // la detección de "primera asignación" debe empezar en limpio aquí
    // dentro, sin arrastrar nombres ya vistos fuera. Reutilizamos la vía
    // de ctx.localVars (forzando inFunction = true) aunque el lambda esté
    // en el nivel superior del programa, precisamente para no depender de
    // qué haya en ctx.globalVars en ese punto.
    const prevLocalVars  = ctx.localVars;
    const prevInFunction = ctx.inFunction;
    const prevDynamic    = ctx.dynamicVars;
    ctx.localVars  = new Set(prevLocalVars);
    ctx.inFunction = true;
    ctx.dynamicVars = new Set(prevDynamic);
    pnames.forEach((pname, i) => {
      ctx.localVars.add(pname);
      if (!ptypes[i]) ctx.dynamicVars.add(pname);
    });

    const body = bodyNodes.map(s => emitStmtKt(s, ctx, true)).filter(Boolean).map(x => x.replace(/^[ \t]+/, '')).join('; ');

    ctx.localVars   = prevLocalVars;
    ctx.inFunction  = prevInFunction;
    ctx.dynamicVars = prevDynamic;
    if (needsLabel) ctx.lambdaLabelStack.pop();

    const paramsStr  = pnames.map((n, i) => {
      const sn = sanitizeId(n);
      return (!ptypes[i]) ? `${sn}: Any?` : sn;
    }).join(', ');
    const lambdaLit  = paramsStr ? `{ ${paramsStr} -> ${body} }` : `{ ${body} }`;
    return needsLabel ? `${label}@${lambdaLit}` : lambdaLit;
  }

  // ── Delegamos todo lo demás al emisor base compartido ────────────────────────
  
  // ── Override If-expression: aplicar ktBool a la condición ──────────────────
  // emitKtExprBase emite `if (test_) cons else alt` con bare recurse(node.test),
  // pero si la condición es Any? (parámetro dinámico), Kotlin exige Boolean.
  if ((node.type === 'If' || node.type === 'IfStatement') && (node.consequent ?? node.body) !== undefined) {
    // Solo para uso como expresión (tiene alternate); el statement path usa emitStmtKt
    const testNode = node.test;
    const testEmitted = emitExprKt(testNode, ctx);
    const testNeedsBool = isDynamicExpr(testNode, ctx) ||
                       testEmitted.includes('__sporkProp(') ||
                       testEmitted.includes('__sporkCall(') ||
                       testEmitted.includes('__sporkIndex(');
    const testFinal = `__sporkTruthy(${testEmitted})`;
    const consBody = Array.isArray(node.consequent ?? node.body)
      ? (node.consequent ?? node.body ?? []) : [node.consequent ?? node.body];
    const altBody = node.alternate
      ? (Array.isArray(node.alternate) ? node.alternate : [node.alternate]) : null;
    const consExpr = consBody.length ? emitExprKt(consBody[consBody.length - 1], ctx) : 'Unit';
    const altExpr  = altBody?.length ? emitExprKt(altBody[altBody.length - 1], ctx) : 'Unit';
    ctx.usesSporkRuntime = true;
    return `if (${testFinal}) ${consExpr} else ${altExpr}`;
  }

  // ── Override UnaryOp not/! sobre receptor dinámico (Any?) ─────────────────
  // En Kotlin, Any? no tiene operador '!'; hay que coaccionar a Boolean.
  if (node.type === 'UnaryOp' && (node.op === 'not' || node.op === '!')) {
    const operandNode = node.operand ?? node.argument;
    const isMethodCall = operandNode?.type === 'MethodCall' || (operandNode?.type === 'Call' && operandNode?.isMethod);
    if (isDynamicExpr(operandNode, ctx) || isMethodCall) {
      ctx.usesSporkRuntime = true;
      const operand = emitExprKt(operandNode, ctx);
      return `!__sporkTruthy(${operand})`;
    }
  }

return emitKtExprBase(node, {
    recurse: (n: any) => emitExprKt(n, ctx),
    stmts:   (ss: any[]) => ss.map(s => emitStmtKt(s, ctx, true)).filter(Boolean).join('; '),
    warn:    (msg: string) => ctx.warnings.push(msg),
    // Versión ctx-aware de la conversión a Double que usan floor/ceil/
    // round/sqrt/trig/pow/**: un argNode dinámico (parámetro o retorno
    // sin tipo declarado → Any? en Kotlin) no tiene `.toDouble()` — eso
    // es justo lo que rompía `fmt(n) { return round(n, 4) }` con
    // "unresolved reference 'toDouble'" cuando n queda sin tipo inferido.
    // __sporkNum(Any?):Double (ver KT_SPORK_RUNTIME) sí sabe sacarle un
    // Double a cualquier valor dinámico en runtime.
    toDouble: (argNode: any, emitted: string) => ktToDoubleCtxAware(argNode, emitted, ctx),
    // Versión ctx-aware de mapT()/opts.mapCast: el cast a Any? (iter as
    // Iterable<Any?>, fn as (Any?) -> Any?) solo hace falta cuando iter
    // es dinámico de verdad (p. ej. un parámetro de función sin anotar,
    // como el `arr` de `procesar(arr) { ... map(arr, doble) ... }`) — ahí
    // Any? no tiene .map() nativo. Para el caso normal (iter con tipo
    // concreto, como el MutableList<String> que deja split()) se usa la
    // forma simple: necesaria para que un fn literal inline
    // (`{ (it).toInt() }`, típico de `x | map -> { ... }`) pueda tipar su
    // `it` — envolverlo en un cast rompía justo eso con "unresolved
    // reference 'it'", y además el elemento quedaba en Any? en vez de
    // String, así que ni `(it).toInt()` habría resuelto después.
    mapCast: (iterNode: any, iterEmitted: string, fnEmitted: string) => {
      const isMethodCall = iterNode?.type === 'MethodCall' || (iterNode?.type === 'Call' && iterNode?.isMethod);
      if (isDynamicExpr(iterNode, ctx) || isMethodCall ||
          iterEmitted.includes('__sporkCall(') || iterEmitted.includes('__sporkProp(')) {
        return `(${iterEmitted} as Iterable<Any?>).map { __e -> (${ktItParam(fnEmitted)} as (Any?) -> Any?)(__e) }.toMutableList()`;
      }
      const recvE = (/^[\w.]+$/.test(iterEmitted) || (iterEmitted.startsWith('(') && unparen(iterEmitted) !== iterEmitted)) ? iterEmitted : `(${iterEmitted})`;
      return `${recvE}.map(${fnEmitted}).toMutableList()`;
    },
    // ctx.mapVars ya existía (lo usa 'IndexAssign' para el mismo motivo
    // en el compound-assign) — aquí se reutiliza para que CUALQUIER
    // lectura de un índice sobre un Map conocido (no solo la que ya
    // cubría IndexAssign) lleve el !! que Kotlin exige sobre el V?
    // nullable que devuelve Map.get().
    isMapVar: (objNode: any) => objNode?.type === 'Identifier' && ctx.mapVars.has(objNode.name),
    isNilVar: (n: any) => n?.type === 'Identifier' && ctx.nilVars.has(n.name),
    factoryMethod: (n: any) => factoryMethodFor(n, ctx),
    // Ver el comentario de isUserFunc en KtExprOpts (emitter_kt_shared.ts):
    // distingue una función de nivel superior pasada por NOMBRE (necesita
    // "::nombre" en Kotlin) de una variable local que ya guarda un closure
    // (se deja tal cual). ctx.localVars gana si hay sombra (un parámetro
    // o variable local con el mismo nombre que una función de nivel
    // superior) — mismo criterio de "lo más cercano en scope gana" que ya
    // usa el resto del emisor.
    isUserFunc: (name: string) =>
      (ctx.userFuncs.has(name) || ctx.localFuncs.has(name)) && !ctx.localVars.has(name),
    // Una función ANIDADA con parámetros por defecto guardada como valor (p. ej. en el hash que
    // devuelve state() de spkui: "inc" to ::inc) perdía los defaults al invocarse vía __sporkCall:
    // ::inc es Function1, la llamada con 0 args fallaba el cast a Function0 y caía al camino
    // "vararg", que pasaba un Array vacío como primer parámetro (n.inc() / m.js_inc() no hacían
    // nada). Se envuelve en un lambda que acepta el Array de ese camino O un único argumento.
    wrapFnValue: (name: string, ref: string) => {
      const d = ctx.defaultFuncs.get(name);
      if (!d || !ctx.localFuncs.has(name)) return null;
      const f = sanitizeKtId(name);
      const branches: string[] = [];
      for (let k = d.req; k <= d.n; k++) {
        branches.push(`${k} -> ${f}(${Array.from({ length: k }, (_, i) => `__a[${i}]`).join(', ')})`);
      }
      // fuera de aridad: error claro (antes `else -> f()`, que no compila si hay parámetros obligatorios)
      const bad = `throw IllegalArgumentException("${f}: número de argumentos no válido")`;
      return `{ __a: Any? -> if (__a is Array<*>) { when (__a.size) { ${branches.join('; ')}; else -> ${bad} } } else ${d.req <= 1 && d.n >= 1 ? `${f}(__a)` : bad} }`;
    },
    // Usado por el case 'Range'/'RangeOp' (emitter_kt_shared.ts): si from/to
    // dependen de un valor sin tipo estático conocido (p. ej. un parámetro
    // Any? como "n" en fib(n)), ni la comparación <= NI el propio operador
    // ../downTo de Kotlin compilan sobre Any? (exigen Int/Long/Char
    // concretos) — hay que forzarlos a Int primero. Mismo isDynamicExpr que
    // ya decide esto para aritmética/comparaciones normales (DYN_ARITH_FN/
    // DYN_CMP_FN de más abajo).
    isDynamic: (node: any) => isDynamicExpr(node, ctx),
    // Ver el comentario largo de tryExpandFixedAritySpread
    // (emitter_kt_shared.ts) y de fnArity/fnVariadic (KtCtx, arriba):
    // sin estos dos hooks, cualquier Spread se emitía siempre como
    // `*expr.toTypedArray()`, válido solo contra un parámetro `vararg`
    // — kotlinc lo rechaza contra una función de aridad fija.
    fnArity: (name: string) => (ctx.fnArity.has(name) ? ctx.fnArity.get(name)! : null),
    isPreludeFunc: (name: string) => KT_PRELUDE_FUNCS.has(name),
    isVariadicFunc: (name: string) => ctx.fnVariadic.has(name),
    // Ver el comentario largo de structFieldKtType (KtExprOpts,
    // emitter_kt_shared.ts): tipa correctamente [] / {} cuando se pasan
    // como argumento a un constructor de struct, en vez del
    // mutableListOf<Any?>()/mutableMapOf<Any?, Any?>() genérico que no
    // encaja en un parámetro de tipo concreto.
    structFieldKtType: (name: string, argIndex: number) => {
      const types = ctx.structFieldTypes.get(name);
      return types && argIndex < types.length ? types[argIndex] : null;
    },
    markUsed: (flag: string) => { if (flag === 'xml') ctx.usesXmlHelpers = true; if (flag === 'call') ctx.usesSporkCall = true; },
  });
}

function emitStmtKt(node: any, ctx: KtCtx, inline = false): string { const r = emitStmtKt0(node, ctx, inline); return LM.on && !inline ? markLine(node, r) : r; }
function emitStmtKt0(node: any, ctx: KtCtx, inline = false): string {
  if (!node) return '';
  const I = ind(ctx);

  switch (node.type) {

    case 'Assign':
    case 'TypedAssign': {
      const varName = sanitizeId(node.name ?? node.target ?? '');
      const isBig   = ctx.bigIntVars.has(node.name);
      const isForced = !node.typeName && ctx.forcedDynamicVars.has(node.name);
      const isDyn   = !node.typeName && (isDynamicExpr(node.value, ctx) || isForced);
      // y = xs[i] con lista tipada y y escrita una sola vez: fuera de rango → nil (getOrNull), y pasa a ser T?
      if (!node.typeName && ctx.nilVars.has(node.name) && !isDyn && !isDynamicExpr(node.value?.object ?? node.value?.obj, ctx)) node.value.__tol = true;
      else ctx.nilVars.delete(node.name);
      let val        = emitExprKt(node.value, ctx);
      if (isBig) val = bigIntCoerce(node.value, val, ctx);
      val = unparen(val);
      if (node.__dbl) val = /^-?\d+$/.test(val) ? `${val}.0` : `(${val}).toDouble()`;   // acumulador numérico ampliado a Double (ktMarkWidening)
      if (node.typeName && isDynamicExpr(node.value, ctx)) {
        const tk = sporkTypeToKt(node.typeName);
        if (tk === 'SporkTyped') val = `(${val} as SporkTyped)`;
        else if (tk === 'Double') val = `__sporkNum(${val})`;
        else if (tk === 'Int') val = `__sporkNum(${val}).toInt()`;
      }
      if (isDyn) { ctx.dynamicVars.add(node.name); if (!ctx.inFunction) KT_GLOBAL_DYN.add(node.name); }
      if (!node.typeName) { const arrDyn = (v: any): boolean => !!v && ((v.type === 'ArrayLiteral' && (v.elements ?? []).some((e: any) => isDynamicExpr(e, ctx))) || ((v.type === 'Ternary' || v.type === 'IfExpr') && (arrDyn(v.consequent ?? v.then) || arrDyn(v.alternate ?? v.else_)))); if (arrDyn(node.value)) ctx.anyColls.add(node.name); }
      if (!node.typeName && node.value?.type === 'Call' && node.value.isMethod && ['filter', 'map', 'select', 'reject', 'sort', 'sorted', 'reverse', 'take', 'drop', 'uniq', 'compact', 'flat_map', 'slice'].includes(node.value.name) && isDynamicExpr(node.value.object ?? node.value.obj, ctx)) ctx.anyColls.add(node.name);
      if (!node.typeName && (node.value?.type === 'ArrayLiteral' || node.value?.type === 'HashLiteral') && ((node.value.elements ?? node.value.pairs ?? node.value.entries ?? node.value.properties ?? [null]).length === 0)) ctx.anyColls.add(node.name);
      const typeSuffix = node.typeName
        ? `: ${sporkTypeToKt(node.typeName)}`
        : (isBig ? ': java.math.BigInteger' : (isForced || val === 'null') ? ': Any?' : lambdaTypeSuffix(node.value, ctx));
      { const iset: Set<string> = ((ctx as any).__intLocals ??= new Set<string>()); if (!node.typeName && !isDyn && /^-?\d+$/.test(val)) iset.add(node.name); }
      { const dset: Set<string> = ((ctx as any).__dblLocals ??= new Set<string>()); if (!node.typeName && !isDyn && /^-?\d+\.\d+$/.test(val)) dset.add(node.name); else if (node.typeName) dset.delete(node.name); }
      if (node.typeName) ctx.varKtType.set(node.name, sporkTypeToKt(node.typeName));
      else if (!ctx.varKtType.has(node.name)) { const sty = structTypeOfExpr(node.value, ctx); if (sty) ctx.varKtType.set(node.name, sty); }   // p = Punto(1, 2) / data = carga() / d = data.dia → struct conocido
      if (ctx.inFunction) {
        // Antes solo miraba ctx.localVars — si el nombre ya existía como
        // variable de MÓDULO (ok/err del harness de check_, por ejemplo)
        // y esta era la primera asignación dentro de la función actual,
        // creía que era una declaración nueva y anteponía 'var', creando
        // una variable local que sombrea (shadow) a la de fuera: la de
        // fuera nunca se actualiza. Bug real detectado con
        // prelude_pipeline.spk — check_()/check_cerca() incrementaban un
        // 'ok'/'err' local descartado en cada llamada, así que el
        // contador de nivel superior quedaba congelado en 0 para siempre.
        // Antes de declarar, hay que comprobar también ctx.globalVars.
        if (!ctx.localVars.has(node.name) && !ctx.globalVars.has(node.name)) {
          ctx.localVars.add(node.name);
          return `${I}${ctx.singleWrite.has(node.name) ? 'val' : 'var'} ${varName}${typeSuffix} = ${val}`;
        }
        // Reasignación de global desde dentro de función: también cast
        if (isDyn) {
          const knownType = ctx.globalVarKtType.get(node.name);
          if (knownType && knownType !== 'Any?' && knownType !== 'Any') {
            val = `(${val} as ${knownType})`;
          }
        }
        if (isDyn && !node.typeName) { const vt0 = ctx.varKtType.get(node.name);
          if (vt0 === 'SporkTyped') val = `(${val} as SporkTyped)`; else if (vt0 === 'Double') val = `__sporkNum(${val})`; else if (vt0 === 'Int') val = `__sporkNum(${val}).toInt()`; }
        if (isDyn && !node.typeName && ((ctx as any).__intLocals as Set<string> | undefined)?.has(node.name) && (val.startsWith('__sporkBit(') || /^\(?__sporkBit\(/.test(val))) val = `(${val} as Int)`;
        if (isDyn && !node.typeName && ((ctx as any).__dblLocals as Set<string> | undefined)?.has(node.name) && !ctx.dynamicVars.has('\0')) val = `__sporkNum(${val})`;
        return `${I}${varName} = ${val}`;
      }
      if (!ctx.globalVars.has(node.name)) {
        ctx.globalVars.add(node.name);
        // Guardar el tipo inferido para usarlo en reasignaciones posteriores
        const declaredType = node.typeName
          ? sporkTypeToKt(node.typeName)
          : (isBig ? 'java.math.BigInteger' : isForced ? 'Any?' : inferKtExprType(node.value, new Map(), ctx.inferredReturnTypes) ?? '');   // forzada a Any?: sin tipo concreto (si no, la reasignación se castea al tipo del primer valor → ClassCastException)
        if (declaredType) ctx.globalVarKtType.set(node.name, declaredType);
        return `${I}${ctx.singleWrite.has(node.name) ? 'val' : 'var'} ${varName}${typeSuffix} = ${val}`;
      }
      // Reasignación de global: si la rhs es Any? y la global tiene un tipo
      // concreto conocido, añadir cast para que Kotlin acepte la asignación.
      if (isDyn) {
        const knownType = ctx.globalVarKtType.get(node.name);
        if (knownType && knownType !== 'Any?' && knownType !== 'Any') {
          val = `(${val} as ${knownType})`;
        }
      }
      return `${I}${varName} = ${val}`;
    }

    case 'LocalVar': {
      const varName = sanitizeId(node.name);
      const isBig   = ctx.bigIntVars.has(node.name);
      const isForced = !node.typeName && ctx.forcedDynamicVars.has(node.name);
      const isDyn   = !node.typeName && (isDynamicExpr(node.value, ctx) || isForced);
      // y = xs[i] con lista tipada y y escrita una sola vez: fuera de rango → nil (getOrNull), y pasa a ser T?
      if (!node.typeName && ctx.nilVars.has(node.name) && !isDyn && !isDynamicExpr(node.value?.object ?? node.value?.obj, ctx)) node.value.__tol = true;
      else ctx.nilVars.delete(node.name);
      let val        = emitExprKt(node.value, ctx);
      if (isBig) val = bigIntCoerce(node.value, val, ctx);
      val = unparen(val);
      if (node.__dbl) val = /^-?\d+$/.test(val) ? `${val}.0` : `(${val}).toDouble()`;   // acumulador numérico ampliado a Double (ktMarkWidening)
      if (node.typeName && isDynamicExpr(node.value, ctx)) {
        const tk = sporkTypeToKt(node.typeName);
        if (tk === 'SporkTyped') val = `(${val} as SporkTyped)`;
        else if (tk === 'Double') val = `__sporkNum(${val})`;
        else if (tk === 'Int') val = `__sporkNum(${val}).toInt()`;
      }
      if (isDyn) { ctx.dynamicVars.add(node.name); if (!ctx.inFunction) KT_GLOBAL_DYN.add(node.name); }
      const kw      = node.isConst ? 'val' : 'var';
      const typeSuffix = node.typeName
        ? `: ${sporkTypeToKt(node.typeName)}`
        : (isBig ? ': java.math.BigInteger' : (isForced || val === 'null') ? ': Any?' : lambdaTypeSuffix(node.value, ctx));
      { const iset: Set<string> = ((ctx as any).__intLocals ??= new Set<string>()); if (!node.typeName && !isDyn && /^-?\d+$/.test(val)) iset.add(node.name); }
      { const dset: Set<string> = ((ctx as any).__dblLocals ??= new Set<string>()); if (!node.typeName && !isDyn && /^-?\d+\.\d+$/.test(val)) dset.add(node.name); else if (node.typeName) dset.delete(node.name); }
      if (node.typeName) ctx.varKtType.set(node.name, sporkTypeToKt(node.typeName));
      else if (!ctx.varKtType.has(node.name)) { const sty = structTypeOfExpr(node.value, ctx); if (sty) ctx.varKtType.set(node.name, sty); }
      // Igual que en 'Assign': el set correcto depende del scope en el que
      // vive la declaración. Un `let mut` a nivel de módulo (inFunction
      // === false) debe registrarse en globalVars, porque una reasignación
      // posterior sin 'let' dentro de un bloque anidado (if/for/while)
      // comprueba ctx.globalVars cuando inFunction es false. Si aquí
      // seguimos metiendo el nombre solo en localVars, esa comprobación
      // falla, 'Assign' cree que la variable nunca se declaró y vuelve a
      // emitir "var nombre = ...", creando una variable nueva que sombrea
      // (shadowing) a la de fuera en vez de reasignarla.
      if (ctx.inFunction) {
        ctx.localVars.add(node.name);
      } else {
        ctx.globalVars.add(node.name);
        // Guardar tipo para cast en reasignaciones posteriores (igual que Assign)
        const declaredType = node.typeName
          ? sporkTypeToKt(node.typeName)
          : (isBig ? 'java.math.BigInteger' : isForced ? 'Any?' : inferKtExprType(node.value, new Map(), ctx.inferredReturnTypes) ?? '');   // forzada a Any?: sin tipo concreto (si no, la reasignación se castea al tipo del primer valor → ClassCastException)
        if (declaredType) ctx.globalVarKtType.set(node.name, declaredType);
      }
      return `${I}${kw} ${varName}${typeSuffix} = ${val}`;
    }

    case 'DestructureAssign': {
      const val   = emitExprKt(node.value, ctx);
      const names = (node.names as string[]).map(sanitizeId);
      // Kotlin: val (a, b) = pair. Si el valor es una tupla/lista literal o ya tiene tipo, destructura directo;
      // si no (retorno Any? de una función, etc.) pasa por __sporkDestr1 que lo convierte a lista.
      const direct = node.value?.type === 'TupleLiteral' || node.value?.type === 'ArrayLiteral' || !isDynamicExpr(node.value, ctx) && node.value?.type !== 'Call';
      return direct ? `${I}val (${names.join(', ')}) = ${val}` : `${I}val (${names.join(', ')}) = __sporkDestr1(${val})`;
    }

    case 'GlobalDecl': return '';

    case 'CompoundAssign': {
      const varName = sanitizeId(node.name ?? node.target ?? '');
      const val     = emitExprKt(node.value, ctx);
      // Si el lado derecho es dinámico (Any? — típicamente el resultado
      // de sporkAdd/Sub/Mul/Div/Mod sobre un acceso a propiedad, o de
      // una función sin tipo de retorno declarado), el operador
      // compuesto NATIVO de Kotlin (+=, -=, ...) no compila contra él,
      // sea cual sea el tipo de la variable acumuladora: ni
      // Double.plusAssign(Any?) ni Int.plusAssign(Any?) existen.
      // Bug real (struck2.spk): `total += p.precio * p.cantidad` con
      // p.precio/p.cantidad dinámicos (__sporkProp) — "none of the
      // following candidates is applicable: fun plus(other: ...)"
      // porque sporkMul(...) devuelve Any?. Se reescribe como
      // reasignación explícita, coaccionando el resultado con
      // __sporkNum(...) — asume acumulador numérico de punto flotante
      // (el caso real: `total = 0.0` antes del bucle), coherente con el
      // resto de este emisor, que todavía no rastrea el tipo nativo
      // concreto (Int vs Double) de cada variable para decidir mejor.
      const baseOp = (node.op ?? '+=').replace('=', '').trim();
      if (DYN_ARITH_FN[baseOp] && (isDynamicExpr(node.value, ctx) || ctx.dynamicVars.has(node.name ?? node.target))) {
        ctx.usesSporkRuntime = true;
        if (ctx.dynamicVars.has(node.name ?? node.target)) return `${I}${varName} = ${DYN_ARITH_FN[baseOp]}(${varName}, ${val})`;   // acumulador Any?: sporkAdd conserva Int+Int
        return `${I}${varName} = __sporkNum(${DYN_ARITH_FN[baseOp]}(${varName}, ${val}))`;
      }
      return `${I}${ktCompoundAssign(varName, node.op, val)}`;
    }

    case 'IndexAssign': {
      const objNode = node.object ?? node.obj;
      const obj_ = emitExprKt(objNode, ctx);
      const idx_ = emitExprKt(node.index ?? node.key, ctx);
      let val_ = emitExprKt(node.value, ctx);
      // Azúcar de compound-assign (`h["a"] += 5`) ya desugarizado en algún
      // punto anterior a `h["a"] = (h["a"] + 5)`: el lado derecho vuelve a
      // leer el mismo índice. Sobre un Map eso es V? (get() siempre
      // nullable, por si la clave no existe) y Kotlin prohíbe operar
      // directamente sobre un receptor nullable ("operator call is
      // prohibited on a nullable receiver... Use '?.'-qualified call
      // instead"). Con List no pasa (get() no es nullable ahí) — y
      // añadir !! ahí de todas formas compila, pero kotlinc avisa con
      // "unnecessary non-null assertion". Por eso el !! solo se añade
      // cuando el objeto es una variable que collectMapVars pudo
      // confirmar como Map (viene de un literal { ... } en algún punto);
      // para List, o para cualquier objeto que no se pudo identificar
      // con certeza, se deja igual.
      const isMap = objNode?.type === 'Identifier' && ctx.mapVars.has(objNode.name);
      if (isMap) {
        const selfRead = `${obj_}[${idx_}]`;
        if (val_.includes(selfRead) && !val_.includes(`${selfRead}!!`)) {
          val_ = val_.replace(selfRead, `${selfRead}!!`);
        }
      }
      // Si el objeto es un Map conocido (MutableMap<String, Any?>) y el
      // índice es una expresión dinámica (Any?), añadir cast `as String`
      // para que Kotlin acepte la asignación.
      let idx_cast = idx_;
      const idxNode = node.index ?? node.key;
      if (isMap && (
        idx_.startsWith('__sporkProp(') || idx_.startsWith('__sporkCall(') || idx_.startsWith('__sporkIndex(') ||
        (idxNode?.type === 'Identifier' && ctx.dynamicVars.has(idxNode.name))
      )) {
        idx_cast = `(${idx_} as String)`;
      }
      if (objNode?.type === 'Identifier' && ctx.dynamicVars.has(objNode.name)) {
        // parámetro sin tipo (Any?): Kotlin no permite obj[k] = v sobre Any?
        ctx.usesSporkIndex = true;
        return `${I}__sporkSetIndex(${obj_}, ${idx_}, ${val_})`;
      }
      return `${I}${obj_}[${idx_cast}] = ${val_}`;
    }

    case 'PropAssign': {
      const obj_ = emitExprKt(node.object ?? node.obj, ctx);
      const prop_ = sanitizeId(node.property ?? node.prop ?? node.name ?? '');
      const val_  = emitExprKt(node.value, ctx);
      return `${I}${obj_}.${prop_} = ${val_}`;
    }

    case 'Return': {
      let val = emitExprKt(node.value, ctx);
      // Si la función que lo envuelve devuelve BigInteger (i128/u128
      // explícito o inferido), un `return 1` con literal plano no
      // compila: BigInteger no es un tipo primitivo y Kotlin no hace la
      // conversión implícita que sí hace para Long.
      if (node.value && ctx.curFnRetIsBig && !isBigIntExpr(node.value, ctx)) {
        val = `(${val}).toBigInteger()`;
      }
      // Dentro de una lambda-valor etiquetada (ver override de 'Lambda'),
      // un `return` sin etiqueta es "'return' is prohibited here" en
      // Kotlin — solo las funciones de verdad (lambdaLabelStack vacío)
      // admiten el `return` normal.
      const lbl = ctx.lambdaLabelStack.length
        ? `@${ctx.lambdaLabelStack[ctx.lambdaLabelStack.length - 1]}`
        : '';
      if (!node.value && ctx.curFnRetUnit && !lbl) return `${I}return`;
      if (ctx.curFnUnit && !lbl) {
        // función Unit: `return nil` → `return`; `return f(x)` (f también Unit) → `f(x)` y `return`
        const isNil = node.value?.type === 'Literal' && (node.value.value === null || node.value.value === 'nil' || node.value.value === 'null');
        return !node.value || isNil ? `${I}return` : `${I}${unparen(val)}\n${I}return`;
      }
      return `${I}return${lbl} ${unparen(val)}`;
    }

    case 'Break':
      return `${I}break`;

    case 'Continue':
      return `${I}continue`;

    case 'Pass':
      return `${I}// pass`;

    case 'Call':
    case 'Await': {
      const expr = emitExprKt(node, ctx);
      return `${I}${expr}`;
    }

    case 'PostfixOp':
    case 'PrefixIncDec': {
      return `${I}${emitExprKt(node, ctx)}`;
    }

    case 'IfStatement':
    case 'If': {
      const test = unparen(ktBool(emitExprKt(node.test, ctx), node.test, ctx));
      const thenLines = emitBlockKt(node.consequent ?? node.body ?? [], ctx);
      const elseLines = node.alternate ? emitBlockKt(node.alternate, ctx) : null;
      let out = `${I}if (${test}) {\n${thenLines}\n${I}}`;
      if (elseLines) out += ` else {\n${elseLines}\n${I}}`;
      return out;
    }

    case 'PostfixIf': {
      // expr if condition
      const stmt = emitStmtKt(node.body, ctx, true).trim();
      const cond = ktBool(emitExprKt(node.condition, ctx), node.condition, ctx);
      return `${I}if (${cond}) { ${stmt} }`;
    }

    case 'PostfixUnless': {
      const stmt = emitStmtKt(node.body, ctx, true).trim();
      const cond = ktBool(emitExprKt(node.condition, ctx), node.condition, ctx);
      return `${I}if (!(${cond})) { ${stmt} }`;
    }

    case 'ForLoop': {
      const rawName = node.variable ?? node.var ?? 'i';
      // for [a, b] in pares { … } / for (a, b) in … → desestructuración (listas de pares o entradas de hash)
      if (typeof rawName === 'string' && /^[\[(].*[\])]$/.test(rawName.trim())) {
        const names = rawName.trim().slice(1, -1).split(',').map((q: string) => q.trim()).filter(Boolean);
        const prevL = new Set(ctx.localVars);
        names.forEach((q: string) => { ctx.localVars.add(q); ctx.dynamicVars.add(q); });
        const itE = emitExprKt(node.iterable, ctx);
        const bodyD = emitBlockKt(node.body ?? [], ctx);
        ctx.localVars = prevL;
        return `${I}for ((${names.map((q: string) => sanitizeId(q)).join(', ')}) in __sporkDestr(${itE})) {\n${bodyD}\n${I}}`;
      }
      const v    = sanitizeId(rawName);
      // Bug real (struck2.spk): `for p in factura.productos { ... }` —
      // factura.productos es un acceso a propiedad (PropAccess), que
      // isDynamicExpr siempre trata como dinámico (Any? — ver el
      // comentario largo junto a ese case), así que __sporkProp(...)
      // devuelve Any?. Kotlin exige que el rango de un for tenga un
      // iterator() concreto — "for-loop range must have an 'iterator()'
      // method" sobre Any?. Mismo cast unconditional-y-seguro que ya
      // usa el resto de este emisor para Iterable<Any?> (sum()/count()/
      // etc.): no rompe nada cuando iter YA es una colección concreta
      // (cast sin-op en runtime por el borrado de tipos de la JVM), y
      // arregla el caso dinámico.
      let iter = emitExprKt(node.iterable, ctx);
      const itN: any = node.iterable;
      if (node.step && itN && (itN.type === 'Range' || itN.type === 'RangeOp')) {
        // `for a in x..y step s`: Kotlin no admite paso fraccionario ni el `step` de Spork en un rango dinámico; se itera como en el JS generado (a += s, inclusive)
        const exl = !!(itN.exclusive ?? (itN.op === '..<' || itN.op === '...'));
        iter = `__sporkRangeStep(${emitExprKt(itN.from ?? itN.left, ctx)}, ${emitExprKt(itN.to ?? itN.right, ctx)}, ${exl}, ${emitExprKt(node.step, ctx)})`;
        ctx.dynamicVars.add(rawName);
      } else if (isDynamicExpr(node.iterable, ctx)) {
        iter = `(${iter} as Iterable<Any?>)`;
        ctx.dynamicVars.add(rawName);   // los elementos de un iterable dinámico son Any?
      }
      // Si rawName ya está registrado (localVars o globalVars) ANTES de
      // llegar aquí, es porque collectHoistVars lo detectó como "sigue
      // haciendo falta después del bucle" y ya se emitió su `var ...: Any?
      // = null` por delante. Kotlin, aun así, sigue dando scope de SOLO
      // el bucle a cualquier `for (x in ...)` — no hay sintaxis para
      // decirle "usa la var de fuera como contador" — así que iteramos
      // con un nombre sintético y copiamos su valor a la variable hoisted
      // en la primera línea del cuerpo: así el último valor sobrevive al
      // bucle, igual que en Python/BASIC.
      const needsHoist = ctx.localVars.has(rawName) || ctx.globalVars.has(rawName);
      const prevLocal = new Set(ctx.localVars);
      ctx.localVars.add(rawName);
      if (needsHoist) {
        const tmp = `__${v}`;
        const copyLine = indented(ctx, () => `${ind(ctx)}${v} = ${tmp}`);
        const body = emitBlockKt(node.body ?? [], ctx);
        ctx.localVars = prevLocal;
        return `${I}for (${tmp} in ${iter}) {\n${copyLine}\n${body}\n${I}}`;
      }
      const body = emitBlockKt(node.body ?? [], ctx);
      ctx.localVars = prevLocal;
      return `${I}for (${v} in ${iter}) {\n${body}\n${I}}`;
    }

    case 'WhileLoop': {
      const cond = unparen(ktBool(emitExprKt(node.test ?? node.condition, ctx), node.test ?? node.condition, ctx));
      const body = emitBlockKt(node.body ?? [], ctx);
      return `${I}while (${cond}) {\n${body}\n${I}}`;
    }

    case 'InfiniteLoop': {
      const body = emitBlockKt(node.body ?? [], ctx);
      return `${I}while (true) {\n${body}\n${I}}`;
    }

    case 'CaseStatement': {
      let subj = emitExprKt(node.subject, ctx);
      // Rangos numéricos sobre un sujeto String/dinámico: `"x" in 9..10` no compila → se compara el valor numérico.
      if ((node.whens ?? []).some((w: any) => (w.ranges ?? []).some((r: any) => r?.type === 'Range' || r?.type === 'RangeOp')) &&
          (isDynamicExpr(node.subject, ctx) || node.subject?.__ty === 'str' || inferKtExprType(node.subject, new Map(), ctx.inferredReturnTypes) === 'String' ||
           (node.subject?.type === 'Identifier' && ctx.varKtType.get(node.subject.name) === 'String') || node.subject?.type === 'Identifier' && /^".*"$/.test(String(ctx.globalVarKtType.get(node.subject.name) ?? '')))) {
        subj = `__pd_num(${subj}).toInt()`;
      }
      const whenLines: string[] = [];
      for (const w of (node.whens ?? [])) {
        // `when (subj) { (1583 until 1700) -> ... }` (sin "in") compila
        // como "subj == (1583 until 1700)" — comparar un Int contra un
        // IntRange es un tipo incompatible para kotlinc ("incompatible
        // types 'Int' and 'IntRange'"). Un branch de rango en un `when`
        // CON subject necesita el `in` explícito: "in (1583 until 1700)
        // -> ...". Los valores sueltos (no-rango) siguen igual que
        // siempre — ahí sí quieres == (p. ej. "when 5, 6 { ... }").
        const values = (w.ranges ?? []).map((r: any) => {
          const emitted = emitExprKt(r, ctx);
          return (r?.type === 'Range' || r?.type === 'RangeOp') ? `in ${emitted}` : emitted;
        }).join(', ');
        const body   = emitBlockKt(w.body ?? [], ctx);
        whenLines.push(`${I}    ${values} -> {\n${body}\n${I}    }`);
      }
      if (node.otherwise) {
        const body = emitBlockKt(node.otherwise, ctx);
        whenLines.push(`${I}    else -> {\n${body}\n${I}    }`);
      }
      return `${I}when (${subj}) {\n${whenLines.join('\n')}\n${I}}`;
    }

    case 'BeginRescue': {
      const tryBody     = emitBlockKt(node.body ?? [], ctx);
      const rescueVar   = node.rescueVar   ? sanitizeId(node.rescueVar) : 'e';
      const rescueType  = node.rescueType  ? sporkTypeToKt(node.rescueType) : 'Exception';
      const rescueBody  = node.rescue ? emitBlockKt(node.rescue ?? [], ctx) : null;
      const ensureBody  = node.ensure ? emitBlockKt(node.ensure ?? [], ctx) : null;
      let out = `${I}try {\n${tryBody}\n${I}}`;
      if (node.rescue != null) out += ` catch (${rescueVar}: ${rescueType}) {\n${rescueBody ?? ''}\n${I}}`;
      if (ensureBody) out += ` finally {\n${ensureBody}\n${I}}`;
      return out;
    }

    case 'FunctionDef':
    case 'AsyncFunctionDef': {
      const name       = sanitizeId(node.name);
      const suspend_   = node.type === 'AsyncFunctionDef' ? 'suspend ' : '';
      // Parámetros sin typeName: si inferDynamicSignatures logró probar un
      // tipo concreto a partir de los call-sites, se usa ese (Int/Double/
      // String/Boolean) en vez de Any? — misma idea que el `dynamic` + DLR
      // de C#, pero resuelta en compilación porque Kotlin/JVM no tiene DLR.
      const inferredParams = ctx.inferredParamTypes.get(node.name) ?? [];
      const params     = emitKtParamList(node.params ?? [], ctx, inferredParams);
      // Sin returnType declarado: usar el tipo inferido si se pudo probar;
      // si no, Kotlin trataría la función como Unit por defecto (obligatorio
      // en funciones de cuerpo-bloque), lo que revienta en cuanto el body
      // devuelva algo — así que si hay un `return <valor>` en alguna rama,
      // se anota `: Any?` como último recurso en vez de dejarlo implícito.
      const isUnitFn = !node.returnType && ctx.unitFns.has(node.name);
      const factoryCls = !ctx.inFunction ? (ctx.fnFactory.get(node.name) ?? null) : null;
      let srcBody: any[] = node.body ?? [];
      if (factoryCls && srcBody.length && srcBody[srcBody.length - 1]?.type === 'HashLiteral') srcBody = [...srcBody.slice(0, -1), { type: 'FactoryWrap', cls: factoryCls, inner: srcBody[srcBody.length - 1] }];
      const effectiveBody = isUnitFn ? (node.body ?? []) : withTailReturn(srcBody);
      const inferredRet = ctx.inferredReturnTypes.get(node.name);
      const retType    = node.returnType
        ? `: ${sporkTypeToKt(node.returnType)}`
        : inferredRet
        ? `: ${inferredRet}`
        : isUnitFn ? '' : (hasValueReturn(effectiveBody) ? ': Any?' : '');
      {
        const _ps: any[] = node.params ?? [];
        if (_ps.some(p => p?.defaultValue) && !_ps.some(p => p?.splat || p?.variadic || p?.rest)) {
          ctx.defaultFuncs.set(node.name, { n: _ps.length, req: _ps.filter(p => !p?.defaultValue).length });
        }
      }
      const prevInFn    = ctx.inFunction;
      const prevLocals  = ctx.localVars;
      const prevLocalFns = ctx.localFuncs;
      const prevDyn     = ctx.dynamicVars;
      const prevVarKtType = ctx.varKtType;
      const prevRetBig  = ctx.curFnRetIsBig;
      const prevRetUnit = ctx.curFnRetUnit;
      const prevFnUnit  = ctx.curFnUnit;
      ctx.curFnUnit     = isUnitFn;
      ctx.inFunction    = true;
      ctx.localVars     = new Set();
      ctx.localFuncs    = new Set();
      ctx.dynamicVars   = new Set(KT_GLOBAL_DYN); (ctx as any).__dblLocals = new Set<string>(); (ctx as any).__intLocals = new Set<string>();
      ctx.varKtType     = new Map();
      ctx.curFnRetIsBig = retType.includes('BigInteger');
      ctx.curFnRetUnit  = retType === '';
      // Añadir parámetros a los locales para no re-declararlos; los que no
      // traen typeName NI se pudieron inferir quedan además como "dinámicos"
      // (Any?) para que su aritmética se enrute por sporkAdd/sporkSub/...
      // en vez de +/-/* nativos. Los que SÍ traen typeName quedan en
      // varKtType con su tipo Kotlin ya resuelto — ver el comentario
      // largo de varKtType en KtCtx.
      (node.params ?? []).forEach((p: any, i: number) => {
        const pname = p.name ?? p;
        ctx.localVars.add(pname);
        if (!p.typeName && (!inferredParams[i] || inferredParams[i] === 'Any?')) ctx.dynamicVars.add(pname);
        if (p.typeName) ctx.varKtType.set(pname, sporkTypeToKt(p.typeName));
      });
      // Hoist: nombres cuya única asignación vive dentro de un if/for/
      // while/case anidado (o el contador de un for en cualquier nivel)
      // se pre-registran AQUÍ, antes de emitir el cuerpo — así, cuando
      // emitStmtKt llegue a esa asignación/bucle más abajo, ya los ve en
      // ctx.localVars y emite una reasignación plana en vez de volver a
      // declarar un `var` que Kotlin scopearía solo a ese bloque. Ver
      // collectHoistVars para el porqué (patrón "contador del bucle usado
      // después de él", bug de guess.spk).
      const hoistNames = new Set<string>();
      collectHoistVars(node.body ?? [], topLevelAssignedNames(node.body ?? []), hoistNames);
      { const gd = new Set<string>(); const gw = (x: any): void => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(gw); return; } if (x.type === 'FunctionDef' || x.type === 'AsyncFunctionDef' || x.type === 'Lambda') return; if (x.type === 'GlobalDecl') for (const v of x.vars ?? []) gd.add(v); for (const k of Object.keys(x)) if (k !== 'line') gw(x[k]); };
        gw(node.body ?? []); gd.forEach(g => hoistNames.delete(g)); [...hoistNames].forEach(g => { if (KT_GLOBAL_DYN.has(g) && !(node.params ?? []).some((q: any) => (q?.name ?? q) === g)) hoistNames.delete(g); }); }   // `global x` en la función: no se eleva como local (taparía la global)
      hoistNames.forEach(n => { ctx.localVars.add(n); ctx.dynamicVars.add(n); });
      const hoistDecls = indented(ctx, () => emitHoistDecls(hoistNames, ctx));
      const splatDecls = indented(ctx, () => emitSplatCoercions(node.params ?? [], ctx));
      const bodyCore = emitBlockKt(effectiveBody, ctx);
      const lastSt: any = effectiveBody[effectiveBody.length - 1];
      const needRetNull = retType === ': Any?' && !!lastSt && ['IfStatement', 'WhileLoop', 'ForLoop', 'Assign', 'CompoundAssign', 'IndexAssign', 'PropAssign', 'LocalVar'].includes(lastSt.type);
      const tailRet = needRetNull ? indented(ctx, () => `${ind(ctx)}return null`) : '';
      const body = [splatDecls, hoistDecls, bodyCore, tailRet].filter(Boolean).join('\n');
      ctx.inFunction    = prevInFn;
      ctx.localVars     = prevLocals;
      ctx.localFuncs    = prevLocalFns;
      ctx.dynamicVars   = prevDyn;
      ctx.varKtType     = prevVarKtType;
      ctx.curFnRetIsBig = prevRetBig;
      ctx.curFnRetUnit  = prevRetUnit;
      ctx.curFnUnit     = prevFnUnit;
      // Si esta FunctionDef está anidada dentro de otra (prevInFn === true),
      // registrar su nombre en el scope exterior (ya restaurado arriba) para
      // que una referencia suelta a él más adelante en ese mismo cuerpo
      // (p. ej. "return segunda_llamada") se reconozca como función y se
      // emita con ::nombre en vez de como variable — ver isUserFunc y el
      // case 'Identifier' de emitter_kt_shared.ts.
      if (prevInFn) ctx.localFuncs.add(node.name);
      const fnCode = `${I}${suspend_}fun ${name}(${params})${retType} {\n${body}\n${I}}`;

      // @memo — memoización por caché de argumentos, equivalente al wrapper
      // de closure que usa emitter_core.ts para JS (`fib = wrap(fib)`).
      // Kotlin no permite "reasignar" un `fun` de nivel superior como si
      // fuera una variable, así que el equivalente es: la lógica real pasa
      // a una función privada (`fib__memoImpl`), y el nombre público
      // (`fib`) queda como wrapper con caché. Las llamadas recursivas del
      // cuerpo original siguen diciendo `fib(n-1)` (no se tocan), así que
      // en tiempo de compilación resuelven contra el wrapper público —
      // igual que en JS la recursión interna acaba pasando por la versión
      // reasignada — y por tanto también quedan memoizadas.
      const hasMemo = (node.decorators ?? []).some((d: string) => d === '@memo' || d === 'memo');
      if (hasMemo) {
        const implName   = `${name}__memoImpl`;
        const cacheName  = `${name}__memoCache`;
        const retBare    = retType ? retType.replace(/^:\s*/, '') : 'Unit';
        const paramNames = (node.params ?? []).map((p: any) => sanitizeId(p.name ?? p));
        const forwardArgs = emitKtForwardArgs(node.params ?? []);
        const keyExpr    = `listOf<Any?>(${paramNames.join(', ')})`;
        const implCode = `${I}private ${suspend_}fun ${implName}(${params})${retType} {\n${body}\n${I}}`;
        const wrapperCode = [
          `${I}private val ${cacheName} = HashMap<List<Any?>, Any?>()`,
          `${I}${suspend_}fun ${name}(${params})${retType} {`,
          `${I}    val __k = ${keyExpr}`,
          `${I}    ${cacheName}[__k]?.let { return it as ${retBare} }`,
          `${I}    val __r = ${implName}(${forwardArgs})`,
          `${I}    ${cacheName}[__k] = __r`,
          `${I}    return __r`,
          `${I}}`,
        ].join('\n');
        return `${implCode}\n\n${wrapperCode}`;
      }
      if (factoryCls) return `${emitFactoryClass(ctx.factories.get(factoryCls)!, ctx)}\n\n${fnCode}`;
      return fnCode;
    }

    case 'MethodDef': {
      // def TypeName.method_name(params): retType { ... }
      // En Kotlin: fun TypeName.methodName(params): RetType { ... }
      const typeName   = sanitizeId(node.structName ?? '');
      const methodName = sanitizeId(node.name ?? '');
      const suspend_   = node.isAsync ? 'suspend ' : '';
      const params     = emitKtParamList(node.params ?? [], ctx);
      const effectiveBody = withTailReturn(node.body ?? []);
      const retType    = node.returnType
        ? `: ${sporkTypeToKt(node.returnType)}`
        : (hasValueReturn(effectiveBody) ? ': Any?' : '');
      const prevInFn   = ctx.inFunction;
      const prevLocals = ctx.localVars;
      const prevRetBig = ctx.curFnRetIsBig;
      const prevVarKtType = ctx.varKtType;
      ctx.inFunction   = true;
      ctx.localVars    = new Set();
      ctx.varKtType    = new Map();
      ctx.curFnRetIsBig = retType.includes('BigInteger');
      (node.params ?? []).forEach((p: any) => {
        ctx.localVars.add(p.name ?? p);
        if (p?.typeName) ctx.varKtType.set(p.name ?? p, sporkTypeToKt(p.typeName));
      });
      const hoistNames = new Set<string>();
      collectHoistVars(node.body ?? [], topLevelAssignedNames(node.body ?? []), hoistNames);
      { const gd = new Set<string>(); const gw = (x: any): void => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(gw); return; } if (x.type === 'FunctionDef' || x.type === 'AsyncFunctionDef' || x.type === 'Lambda') return; if (x.type === 'GlobalDecl') for (const v of x.vars ?? []) gd.add(v); for (const k of Object.keys(x)) if (k !== 'line') gw(x[k]); };
        gw(node.body ?? []); gd.forEach(g => hoistNames.delete(g)); [...hoistNames].forEach(g => { if (KT_GLOBAL_DYN.has(g) && !(node.params ?? []).some((q: any) => (q?.name ?? q) === g)) hoistNames.delete(g); }); }
      hoistNames.forEach(n => { ctx.localVars.add(n); ctx.dynamicVars.add(n); });
      const hoistDecls = indented(ctx, () => emitHoistDecls(hoistNames, ctx));
      const splatDecls = indented(ctx, () => emitSplatCoercions(node.params ?? [], ctx));
      const bodyCore = emitBlockKt(effectiveBody, ctx);
      const body = [splatDecls, hoistDecls, bodyCore].filter(Boolean).join('\n');
      ctx.inFunction    = prevInFn;
      ctx.localVars     = prevLocals;
      ctx.curFnRetIsBig = prevRetBig;
      ctx.varKtType     = prevVarKtType;

      // @memo sobre un método (función de extensión `TypeName.metodo`).
      // Mismo patrón que en FunctionDef, con `this` (el receptor) añadido
      // a la clave de caché, porque el resultado puede depender de la
      // instancia y no solo de los argumentos. La llamada recursiva sin
      // receptor explícito dentro del cuerpo original (`metodo(x)`) sigue
      // resolviendo, por receptor implícito, contra el wrapper público.
      const hasMemo = (node.decorators ?? []).some((d: string) => d === '@memo' || d === 'memo');
      if (hasMemo) {
        const implName   = `${methodName}__memoImpl`;
        const cacheName  = `${typeName}_${methodName}__memoCache`;
        const retBare    = retType ? retType.replace(/^:\s*/, '') : 'Unit';
        const paramNames = (node.params ?? []).map((p: any) => sanitizeId(p.name ?? p));
        const forwardArgs = emitKtForwardArgs(node.params ?? []);
        const keyExpr     = `listOf<Any?>(this, ${paramNames.join(', ')})`;
        const implCode = `${I}private ${suspend_}fun ${typeName}.${implName}(${params})${retType} {\n${body}\n${I}}`;
        const wrapperCode = [
          `${I}private val ${cacheName} = HashMap<List<Any?>, Any?>()`,
          `${I}${suspend_}fun ${typeName}.${methodName}(${params})${retType} {`,
          `${I}    val __k = ${keyExpr}`,
          `${I}    ${cacheName}[__k]?.let { return it as ${retBare} }`,
          `${I}    val __r = this.${implName}(${forwardArgs})`,
          `${I}    ${cacheName}[__k] = __r`,
          `${I}    return __r`,
          `${I}}`,
        ].join('\n');
        return `${implCode}\n\n${wrapperCode}`;
      }
      return `${I}${suspend_}fun ${typeName}.${methodName}(${params})${retType} {\n${body}\n${I}}`;
    }

    case 'EnumDef': {
      // enum Color { Rojo, Verde }  →  enum class Color { Rojo, Verde; override fun toString() = "Color.$name" }
      // (toString imita a Bun/Rust: "Color.Rojo", no solo "Rojo")
      ctx.enums.set(node.name, node.variants ?? []);
      const name = sanitizeId(node.name);
      const vs = (node.variants ?? []).map((v: string) => sanitizeId(v)).join(', ');
      return `${I}enum class ${name} { ${vs}; override fun toString() = "${node.name}.$name" }`;
    }

    case 'StructDef': {
      // struct Punto { x: float, y: float }        → data class Punto(val x: Double, val y: Double)
      // struct Config { var port: int = 8080 }      → data class Config(var port: Int = 8080)
      //
      // val/var por campo:
      //   - campo sin prefijo o con 'val' → val (inmutable en Kotlin)
      //     → kotlinc rechaza asignación posterior (p.x = 10.0), que es correcto:
      //       el usuario declaró el campo inmutable.
      //   - campo con 'var' → var (mutable en Kotlin)
      //     → p.x = 10.0 funciona correctamente.
      // Antes se usaba 'var' para todos para permitir mutación implícita;
      // ahora el parser propaga 'mutable' y cada campo se emite con su
      // semántica real. Código existente sin prefijo sigue siendo 'val'
      // (f.mutable === false por defecto).
      const name = sanitizeId(node.name);
      ctx.structs.add(node.name);
      ctx.structFieldNames.set(node.name, (node.fields ?? []).map((f: any) => f.name));

      const fields = (node.fields ?? []).map((f: any) => {
        const mutKw  = f.mutable ? 'var' : 'val';
        const fname  = sanitizeId(f.name);
        const ftype  = sporkTypeToKt(f.typeName ?? f.type) + (ctx.nullableFields.has(`${node.name}.${f.name}`) ? '?' : '');
        // Default value: campo: tipo = expr → data class param con default
        if (f.defaultValue != null) {
          const dv = emitExprKt(f.defaultValue, ctx);
          return `${mutKw} ${fname}: ${ftype} = ${dv}`;
        }
        return `${mutKw} ${fname}: ${ftype}`;
      }).join(', ');

      // Métodos inline del struct (si los hay)
      const methods: string[] = [];
      for (const m of (node.methods ?? [])) {
        const mNode = { ...m, type: 'FunctionDef' };
        const saved = ctx.indent;
        ctx.indent = 1;
        methods.push(emitStmtKt(mNode, ctx));
        ctx.indent = saved;
      }
      const body = methods.length ? ` {\n${methods.join('\n')}\n${I}}` : '';
      return `${I}data class ${name}(${fields})${body}`;
    }

    case 'TargetBlock': {
      // @if target == "kt" { ... }  →  incluir
      // @if target == "bun" { ... } →  ignorar
      if (node.target === 'kt') {
        return emitBlockKt(node.body ?? [], ctx);
      }
      return `${I}// @if target == "${node.target}" — ignorado en kt`;
    }

    case 'WasiBlock':
    case 'WasmcBlock':
    case 'WasmBlock': {
      warn(`${node.type} no está soportado en el target kt — ignorado.`);
      return `${I}// ${node.type} — no soportado en target kt`;
    }

    case 'RawKotlin': {
      // kotlin { ... } en modo native → pegar el código directo
      const code = (node.code ?? '').trim();
      // Quitar la línea "// @plugin NombrePlugin" si existe (es para GUI)
      const cleaned = code.replace(/^\/\/\s*@plugin\s+\S+\s*\n?/, '');
      // Recoger @ktDependency del nodo (declarados antes del bloque)
      if (node.ktDeps?.length) node.ktDeps.forEach((d: string) => ctx.ktDeps.push(d));
      // Hoist: separar líneas "import ..." al nivel de archivo
      const lines = cleaned.split('\n');
      const bodyLines: string[] = [];
      for (const l of lines) {
        if (/^\s*import\s+/.test(l)) { ctx.ktImports.add(l.trim()); }
        else { bodyLines.push(l); }
      }
      const body = bodyLines.join('\n').replace(/^\n+/, '');
      return body.split('\n').map((l: string) => `${I}${l}`).join('\n');
    }

    case 'RawBun':
    case 'RawRust': {
      // TODO(emitter_core): analyzeBunBlock / buildBunBridgeScript / analyzeRustBlock / buildRustBridgeFiles
      warn(`${node.type} ignorado en target kt (falta emitter_core.ts)`);
      return '';
    }

    case 'RawTs':
    case 'RawJs':
    case 'RawPython': {
      warn(`${node.type} ignorado en target kt`);
      return `${I}// ${node.type} — ignorado en target kt`;
    }

    case 'Import': {
      const lib = node.path ?? node.name ?? '';
      // Librerías del sistema — sus funciones se mapean directamente
      const SYSTEM_LIBS = KT_SYSTEM_LIBS;
      if (lib === 'plot' || lib === 'graphics') {
        // Chart.js solo existe en el navegador: con #@kt + import "gui" (WebView) sí funciona; en kt native/compose no hay nada que dibuje
        warn(`import "${lib}": las gráficas solo funcionan en web/bun y en #@kt con import "gui" (WebView); en kt native/compose se ignoran.`);
        return `${I}// import "${lib}" — no soportado en kt native/compose`;
      }
      if (SYSTEM_LIBS.has(lib)) {
        return `${I}// import "${lib}" — funciones disponibles via mapeo Spork→Kotlin`;
      }
      // Librería de usuario (.spk) — resolver, compilar e incluir inline
      const spkDir = ctx.sourceDir || process.cwd();
      const libFile = lib.endsWith('.spk') ? lib : `${lib}.spk`;
      const importPath = ktFindLib(spkDir, libFile) ?? path.resolve(spkDir, libFile);
      if (!fs.existsSync(importPath)) {
        ctx.warnings.push(`import "${lib}": '${libFile}' no encontrado en ${spkDir}`);
        return `${I}// import "${lib}" — no encontrado`;
      }
      try {
        const importSrc = fs.readFileSync(importPath, 'utf8');
        const importToks = tokenize(importSrc);
        const importAst = new Parser(importToks, undefined, KT_PRELUDE_FUNCS).parse();
        const importBody: any[] = (importAst as any).body ?? [];
        { const unline = (x: any): void => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(unline); return; } if (typeof x.line === 'number') x.line = 0; for (const k of Object.keys(x)) if (k !== 'line') unline(x[k]); }; unline(importBody); }   // líneas de la librería ≠ líneas del .spk: sin marcas de error
        // Registrar funciones y structs importados en el contexto
        ktMarkMapAny(importBody);
        collectMapVars(importBody, ctx.mapVars);
        // colecciones vacías de nivel superior de la librería ({} / []): sus valores son Any?; hay que saberlo ANTES de emitir las funciones que las usan
        for (const n of importBody) if ((n.type === 'Assign' || n.type === 'LocalVar') && n.name && !n.typeName && (n.value?.type === 'ArrayLiteral' || n.value?.type === 'HashLiteral') && ((n.value.elements ?? n.value.pairs ?? n.value.entries ?? n.value.properties ?? [null]).length === 0)) ctx.anyColls.add(n.name);
        collectBigIntTaint(importBody, ctx.bigIntVars, ctx.fnBigIntParamIdx, ctx.fnBigIntReturn);
        try { inferDynamicSignatures(importBody, ctx.inferredParamTypes, ctx.inferredReturnTypes); } catch { /* sin inferencia: cae a dinámico */ }
        for (const n of importBody) if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') ctx.inferredParamTypes.delete(n.name);   // los call-sites están en otro módulo: parámetros Any?
        { const uf = collectUnitFns(importBody, undefined, (nm: string) => ctx.inferredReturnTypes.has(nm)); uf.forEach((f: string) => ctx.unitFns.add(f));
          for (const n of importBody) if ((n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') && !n.returnType && !ctx.inferredReturnTypes.has(n.name) && !ctx.unitFns.has(n.name)) ctx.dynamicFns.add(n.name); }
        const importedFuncs = collectUserFuncs(importBody);
        importedFuncs.forEach((f: string) => { ctx.globalVars.add(f); ctx.userFuncs.add(f); });
        for (const n of importBody) {
          if (n.type === 'FunctionDef') {
            const params: any[] = n.params ?? [];
            ctx.fnArity.set(n.name, params.length);
            if (params.some((p: any) => p?.splat)) ctx.fnVariadic.add(n.name);
          } else if (n.type === 'EnumDef') {
            ctx.enums.set(n.name, n.variants ?? []);
          } else if (n.type === 'StructDef') {
            ctx.structs.add(n.name);
            ctx.structFieldNames.set(n.name, (n.fields ?? []).map((f: any) => f.name));
            ctx.structFieldTypes.set(n.name,
              (n.fields ?? []).map((f: any) => sporkTypeToKt(f.typeName ?? f.type)));
          }
        }
        // Emitir FunctionDef, LocalVar y todas las asignaciones de nivel superior
        const IMP_EXEC = new Set(['Call', 'ExprStatement', 'ForLoop', 'IfStatement', 'WhileLoop', 'CompoundAssign', 'IndexAssign', 'PropAssign']);
        const lines: string[] = declareGlobalNames(importBody, ctx, new Set<string>(importBody.filter((n: any) => n.type === 'Assign' || n.type === 'TypedAssign' || n.type === 'LocalVar').map((n: any) => n.name)));
        // las sentencias de nivel superior de la librería (p. ej. `MODOS.push(...)`) se ejecutan al cargar el archivo, en orden:
        // `val __imp_N = run { ... }` es una propiedad de archivo, que Kotlin inicializa por orden textual
        let execBuf: string[] = [];
        const flushExec = () => { if (!execBuf.length) return; lines.push(`private val __imp_${ctx.impSeq = (ctx.impSeq ?? 0) + 1}: Unit = run {\n${execBuf.join('\n')}\n}`); execBuf = []; };
        for (const n of importBody) {
          if (n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef' || n.type === 'LocalVar' || n.type === 'Assign' || n.type === 'TypedAssign') {
            flushExec();
            const l = emitStmtKt(n, ctx); if (l) lines.push(l);
          } else if (IMP_EXEC.has(n.type)) {
            const prevInd = ctx.indent; ctx.indent = 1;
            const l = emitStmtKt(n, ctx); ctx.indent = prevInd;
            if (l) execBuf.push(l);
          }
        }
        flushExec();
        return `${I}// ── import "${lib}" ──────────────────────────────────────────────\n${lines.join('\n')}\n${I}// ── fin import "${lib}" ─`;
      } catch (e: any) {
        ctx.warnings.push(`import "${lib}": error compilando '${importPath}': ${e.message}`);
        return `${I}// import "${lib}" — error: ${e.message}`;
      }
    }

    case 'ExprStatement': {
      return emitStmtKt(node.expr ?? node.expression, ctx, inline);
    }

    default: {
      // Intentar emitir como expresión
      const expr = emitExprKt(node, ctx);
      if (expr) return `${I}${expr}`;
      ctx.warnings.push(`emitStmtKt: nodo desconocido '${node.type}'`);
      return `${I}/* ${node.type} */`;
    }
  }
}

function emitBlockKt(stmts: any[], ctx: KtCtx): string {
  const prevIndent = ctx.indent;
  ctx.indent++;
  const lines = stmts.map(s => emitStmtKt(s, ctx)).filter(Boolean);
  ctx.indent = prevIndent;
  return lines.join('\n');
}

// ── Punto de entrada — modo native ────────────────────────────────────────────

export interface KtNativeResult {
  code:     string;
  errors:   string[];
  warnings: string[];
  outFile:  string;
}

/**
 * Compila un .spk con #@kt (sin import "gui") a código Kotlin puro.
 * Devuelve el código .kt y lo escribe en <spkFile>.kt junto al fuente.
 */
export function compileKtNative(
  spkFile: string,
  cwd:     string,
  force  = false,
): KtNativeResult | null {


  const absSpk = path.resolve(cwd, spkFile);
  if (!fs.existsSync(absSpk)) { err(`No encontrado: ${absSpk}`); return null; }

  const source = fs.readFileSync(absSpk, 'utf8');
  // (guardia GUI eliminada — spkui.spk se inlinea como librería normal)
  if (!force && !hasKtHeader(source) && !hasKotlinBlock(source)) {
    err(`'${path.basename(spkFile)}' no tiene la directiva #@kt ni un bloque kotlin{}`);
    return null;
  }

  info(`Compilando ${C.bright}${path.basename(spkFile)}${C.reset} → Kotlin nativo...`);
  const t0 = Date.now();

  // Parsear el AST
  let ast: any;
  try {
    const toks = tokenize(source);
    // Sin el tercer argumento, el Parser arranca con preludeFuncs vacío y
    // parsePipeRhs/isPipeArgToken (parser.ts) nunca reconocen "each"/"map"/
    // etc. como función conocida — "expr | each -> { bloque }" se corta en
    // dos statements sueltos en vez de encadenarse. KT_PRELUDE_FUNCS es la
    // misma lista de nombres que este emisor sabe traducir.
    ast = new Parser(toks, undefined, KT_PRELUDE_FUNCS).parse();
  } catch (e: any) {
    err(`Error de sintaxis: ${e.message}`);
    return null;
  }

  // P(ok: true, …) → posicional (named_args.ts); este camino parsea por su cuenta, sin pasar por load()
  { const na: string[] = []; resolveNamedArgs((ast as any).body ?? [], na); if (na.length) { na.forEach(m => err(m)); return null; } }

  // Análisis de tipos (checker.ts): deja `__ty` en cada nodo cuyo tipo se deduce. Solo es una ayuda: si falla, se emite como antes.
  let chk: any = null;
  try { chk = checkTypes((ast as any).body ?? []); } catch { /* sin anotaciones */ }

  const ctx = makeKtCtx();
  LM.on = true;   // marcas //@L<n> para traducir errores de kotlinc a líneas del .spk (se quitan al guardar)
  ctx.sourceDir = path.dirname(absSpk);

  // Recoger funciones de usuario para resolver llamadas
  const userFuncs = collectUserFuncs((ast as any).body ?? []);
  userFuncs.forEach(f => { ctx.globalVars.add(f); ctx.userFuncs.add(f); });

  // Aridad + detección de vararg por función de nivel superior (ver el
  // comentario largo junto a fnArity/fnVariadic en KtCtx). Solo
  // FunctionDef top-level — un MethodDef/closure anidado no es
  // alcanzable por nombre suelto desde un call-site de nivel superior,
  // así que no participa en esta resolución.
  for (const node of (ast as any).body ?? []) {
    const n = node as any;
    if (n.type === 'FunctionDef') {
      const params: any[] = n.params ?? [];
      ctx.fnArity.set(n.name, params.length);
      if (params.some((p: any) => p?.splat)) ctx.fnVariadic.add(n.name);
    }
  }

  // Pre-scan: registrar structs de nivel superior (para resolver tipos antes de tiempo).
  // NOTA: los Assign/TypedAssign/DestructureAssign NO se pre-registran aquí — eso
  // rompía la detección de "primera asignación" en emitStmtKt (case 'Assign'),
  // que decide si debe emitir "var nombre = valor" o solo "nombre = valor".
  // Kotlin exige declarar con var/val antes de poder asignar sin más.
  for (const node of (ast as any).body ?? []) {
    const n = node as any;
    if (n.type === 'EnumDef') ctx.enums.set(n.name, n.variants ?? []);
    if (n.type === 'StructDef') {
      ctx.structs.add(n.name);
      ctx.structFieldNames.set(n.name, (n.fields ?? []).map((f: any) => f.name));
      ctx.structFieldTypes.set(
        n.name,
        (n.fields ?? []).map((f: any) => sporkTypeToKt(f.typeName ?? f.type))
      );
    }
  }
  ktSplitRetypes(ast as any).forEach(n => ctx.forcedDynamicVars.add(n)); ktMarkWidening(ast as any); ktMarkMapAny(ast as any);
  collectBigIntTaint((ast as any).body ?? [], ctx.bigIntVars, ctx.fnBigIntParamIdx, ctx.fnBigIntReturn);
  collectMapVars((ast as any).body ?? [], ctx.mapVars);
  collectReassignTaint((ast as any).body ?? [], new Map(), ctx.forcedDynamicVars);
  ctx.singleWrite = collectSingleWriteNames((ast as any).body ?? []);
  ctx.nilVars = collectNilIdxVars((ast as any).body ?? [], ctx.singleWrite, ctx.forcedDynamicVars);

  // Inferencia de firma estilo C# — ver sección arriba. Rellena
  // ctx.inferredParamTypes/inferredReturnTypes con lo que se pudo probar
  // desde los call-sites; lo que quede sin resolver cae a dynamicFns
  // (Any? + sporkAdd/etc en cuanto se use en aritmética).
  inferDynamicSignatures((ast as any).body ?? [], ctx.inferredParamTypes, ctx.inferredReturnTypes);
  collectDynCompound((ast as any).body ?? [], ctx.forcedDynamicVars, ctx.inferredParamTypes);   // tras inferir parámetros: un parámetro con tipo deducido (SporkTyped, Double…) ya no es dinámico
  ctx.nilVars = collectNilIdxVars((ast as any).body ?? [], ctx.singleWrite, ctx.forcedDynamicVars);
  // Funciones que devuelven un struct (lo deduce checker.ts): `fun carga(): Pronostico` en vez de `: Any?`, y los call-sites quedan tipados
  ctx.nullableFields = collectNullableFields((ast as any).body ?? []);
  // `return nil` en una función cuyo tipo se dedujo escalar (String, Int…): el tipo es nullable (`String?`), si no kotlinc rechaza el `return null`
  for (const node of (ast as any).body ?? []) {
    const n = node as any;
    if (n.type !== 'FunctionDef' && n.type !== 'AsyncFunctionDef') continue;
    const t = ctx.inferredReturnTypes.get(n.name);
    if (t && /^(String|Boolean|Int|Long|Double)$/.test(t) && fnReturnsNilLiteral(n)) ctx.inferredReturnTypes.set(n.name, t + '?');
  }
  for (const node of (ast as any).body ?? []) {
    const n = node as any;
    if ((n.type !== 'FunctionDef' && n.type !== 'AsyncFunctionDef') || n.returnType || ctx.inferredReturnTypes.has(n.name)) continue;
    const rt = chk?.returnTypes?.get(n.name);
    if (typeof rt === 'string' && rt.startsWith('S:') && ctx.structs.has(rt.slice(2))) ctx.inferredReturnTypes.set(n.name, rt.slice(2));
    else { const sr = structReturnedBy(n, ctx.structs); if (sr) ctx.inferredReturnTypes.set(n.name, sr); }
    if (!ctx.inferredReturnTypes.has(n.name) && (rt === 'str' || rt === 'bool') && !fnMayReturnNil(n)) ctx.inferredReturnTypes.set(n.name, rt === 'str' ? 'String' : 'Boolean');
  }
  collectFactories((ast as any).body ?? [], ctx);
  ctx.unitFns = collectUnitFns((ast as any).body ?? [], chk?.returnTypes, (nm: string) => ctx.inferredReturnTypes.has(nm));
  for (const node of (ast as any).body ?? []) {
    const n = node as any;
    if ((n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') && !n.returnType &&
        !ctx.inferredReturnTypes.has(n.name) && !ctx.unitFns.has(n.name)) {
      ctx.dynamicFns.add(n.name);
    }
  }

  // Aviso de posible overflow: función auto-recursiva cuyo retorno resuelve
  // a Int (32 bits) — anotado o por defecto— y que combina el resultado de
  // su propia llamada recursiva con +/-/*/** (fib, factorial y similares).
  // Kotlin no comprueba overflow de Int: un valor que se pasa de ~2.1 mil
  // millones se trunca en silencio, sin excepción ni warning del propio
  // kotlinc — justo el bug que motivó todo este hilo. No bloquea la
  // compilación ni cambia nada emitido; solo avisa para que decidas tú si
  // anotar `: i64` / `: i128`.
  for (const node of (ast as any).body ?? []) {
    const n = node as any;
    if (n.type !== 'FunctionDef' && n.type !== 'AsyncFunctionDef') continue;
    const retTypeStr = n.returnType
      ? sporkTypeToKt(n.returnType)
      : (ctx.inferredReturnTypes.get(n.name) ?? null);
    if (retTypeStr === 'Int' && hasGrowingSelfRecursion(n.body ?? [], n.name)) {
      ctx.warnings.push(
        `'${n.name}' es auto-recursiva y devuelve Int (32 bits) — con entradas grandes puede ` +
        `desbordarse en silencio (Kotlin trunca, no lanza excepción) en vez de dar un valor ` +
        `incorrecto visible. Si esperas valores grandes, anota el retorno: 'def ${n.name}(...) -> i64 {' ` +
        `(hasta ~9.2×10^18) o '-> i128' para precisión arbitraria.`
      );
    }
  }

  // Encabezado del archivo .kt
  const baseName  = path.basename(spkFile, path.extname(spkFile));
  const className = baseName.charAt(0).toUpperCase() + baseName.slice(1).replace(/[^a-zA-Z0-9]/g, '');

  // ¿El .spk ya define su propio "fun main()" (ej. dentro de un kotlin{})?
  // IMPORTANTE: esto se detecta mirando el AST directamente, SIN llamar a
  // emitStmtKt — cualquier emisión "de prueba" aquí mutaría ctx.globalVars/
  // localVars y dejaría la pasada real de abajo pensando que las variables
  // ya estaban declaradas, perdiendo el "var" en su primera asignación.
  const hasMain = (ast as any).body?.some((n: any) => {
    if ((n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef') && n.name === 'main') return true;
    if (n.type === 'RawKotlin' && typeof n.code === 'string' && /\bfun\s+main\s*\(/.test(n.code)) return true;
    return false;
  }) ?? false;

  const isDeclNode = (n: any) =>
    n.type === 'FunctionDef' || n.type === 'AsyncFunctionDef' ||
    n.type === 'StructDef'   || n.type === 'EnumDef' || n.type === 'MethodDef' ||
    n.type === 'Import'       || n.type === 'TargetBlock' ||
    n.type === 'RawKotlin';

  // Asignaciones y lets de nivel superior (`ok = 0`, `let XML_URL = ...`, ...) — en
  // Spork son estado de MÓDULO: visible y mutable desde CUALQUIER función
  // del archivo, no solo desde el código de nivel superior. check()/
  // check_cerca() haciendo `ok = ok + 1` sobre una `ok` declarada fuera de
  // ellas es justo ese caso. Antes de este fix, isDeclNode no las
  // reconocía, así que cualquier Assign/TypedAssign de nivel superior
  // caía en executableStmts junto con los prints/llamadas sueltas, y
  // acababa como `var` LOCAL dentro de fun main() — invisible para
  // cualquier OTRA función del archivo ("unresolved reference 'ok'" al
  // compilar). Tratarlas como nodo de declaración las deja como
  // propiedad real de nivel superior en Kotlin (física y textualmente
  // FUERA de las llaves de main()), que sí es visible desde cualquier
  // función del mismo archivo — igual que el scope de módulo que Bun/Rust
  // ya tienen de forma nativa. El texto emitido (emitStmtKt) no cambia:
  // ctx.inFunction sigue siendo false en este punto igual que antes, así
  // que ya emitía el "var nombre = valor" correcto — lo único que cambiaba
  // era en qué array (y por tanto dónde, dentro o fuera de main()) caía
  // ese texto ya generado.
  const isTopLevelAssign = (n: any) => n.type === 'Assign' || n.type === 'TypedAssign' || n.type === 'LocalVar';

  // Hoist a nivel de programa (código ejecutable de nivel superior, sin
  // fun main() propio en el .spk) — mismo mecanismo y mismo motivo que
  // dentro de una función (ver collectHoistVars): el contador de un `for`
  // de nivel superior, o cualquier nombre asignado solo dentro de un
  // if/for/while anidado, sigue siendo válido después de ese bloque en
  // Spork aunque Kotlin lo scopee solo a él. Se calcula ANTES del loop de
  // abajo porque ese loop va registrando ctx.globalVars sentencia a
  // sentencia — para cuando llegue al bucle/if donde el nombre se asigna
  // por primera vez, ya tiene que estar ahí.
  const execNodes = ((ast as any).body ?? []).filter((n: any) => !isDeclNode(n));
  const topHoistNames = new Set<string>();
  collectHoistVars(execNodes, topLevelAssignedNames(execNodes), topHoistNames);
  topHoistNames.forEach(n => { ctx.globalVars.add(n); ctx.dynamicVars.add(n); });
  ctx.indent = 1; const topHoistDecls = emitHoistDecls(topHoistNames, ctx); ctx.indent = 0;

  // ¿qué nombres leen las declaraciones (fun/class/...)? Esos tienen que seguir siendo variables de archivo.
  const usedByDecls = new Set<string>();
  collectIdentifiersExcluding(((ast as any).body ?? []).filter((n: any) => isDeclNode(n)), null, usedByDecls);
  // Cierre transitivo: si una variable de nivel superior se queda a nivel de archivo (porque una función la lee),
  // lo que lee SU inicializador también tiene que estarlo. Si no, `val ciudad = app.state(..)` queda fuera de main()
  // mientras `val app = App(..)` se localiza dentro de main() → "unresolved reference 'app'".
  {
    const topAssigns = ((ast as any).body ?? []).filter((n: any) => isTopLevelAssign(n) && n.value);
    let changed = true;
    while (changed) {
      changed = false;
      for (const n of topAssigns) {
        if (!usedByDecls.has(n.name)) continue;
        const deps = new Set<string>();
        collectIdentifiersExcluding(n.value, null, deps);
        for (const d of deps) if (!usedByDecls.has(d)) { usedByDecls.add(d); changed = true; }
      }
    }
  }
  // Un `val x = f()` de nivel superior que llama a una función `suspend` (async) o usa `await` no puede vivir a nivel de archivo: va dentro de main().
  const asyncFnNames = new Set<string>(((ast as any).body ?? []).filter((n: any) => n.type === 'AsyncFunctionDef').map((n: any) => n.name));
  const callsAsync = (n: any): boolean => {
    if (!n || typeof n !== 'object') return false;
    if (n.type === 'Await') return true;
    if (n.type === 'Call' && !n.isMethod && asyncFnNames.has(n.name)) return true;
    for (const k of Object.keys(n)) { const v = (n as any)[k]; if (Array.isArray(v) ? v.some(callsAsync) : callsAsync(v)) return true; }
    return false;
  };
  const canLocalize = !hasMain && execNodes.some((n: any) => !isTopLevelAssign(n) || (asyncFnNames.size > 0 && callsAsync(n.value)));

  // Separar declaraciones de nivel superior vs sentencias ejecutables
  const declarations: string[] = [];
  const executableStmts: string[] = [];
  KT_GLOBAL_DYN = new Set<string>();
  declarations.push(...declareGlobalNames((ast as any).body, ctx, new Set<string>(((ast as any).body ?? []).filter((n: any) => isTopLevelAssign(n)).map((n: any) => n.name))));

  for (const node of (ast as any).body ?? []) {
    const n = node as any;
    // OJO: antes, isTopLevelAssign(n) por sí solo bastaba para mandar
    // CUALQUIER Assign/TypedAssign de nivel superior a `declarations`
    // (fuera de main()) — correcto para la PRIMERA asignación de un
    // nombre (se emite "var nombre = valor", una declaración real y
    // legal a nivel de archivo en Kotlin), pero no para una
    // REASIGNACIÓN de un nombre que YA es una var de módulo: ahí
    // emitStmtKt (case 'Assign') emite solo "nombre = valor" sin "var"
    // — una sentencia de asignación suelta, que Kotlin NO admite fuera
    // de una función ("syntax error: Expecting a top level
    // declaration"). Bug real (struck2.spk): `factura = Factura(...)`
    // (primera, válida fuera de main) seguida de tres
    // `factura = agregar_producto(factura, prodN)` (reasignaciones,
    // inválidas ahí) — compilaba con una página de errores de sintaxis
    // en cascada, uno por cada token de cada línea reasignada.
    // El chequeo `ctx.globalVars.has(n.name)` tiene que hacerse ANTES de
    // emitStmtKt (que es quien decide "var" vs reasignación y quien
    // añade el nombre a ctx.globalVars la primera vez) — así que aquí
    // se usa exactamente la misma condición que emitStmtKt usa
    // internamente para decidir si antepone "var" o no.
    // kotlin{} sin su propio fun main(): las declaraciones (fun/class/val/import…) van a nivel de archivo y las
    // sentencias sueltas (p. ej. `saludar("pepe")`) se mueven a main(), en su orden — Kotlin no admite sentencias fuera de una función.
    if (n.type === 'RawKotlin' && typeof n.code === 'string' && !/\bfun\s+main\s*\(/.test(n.code)) {
      const sp = splitKtTopLevel(n.code);
      if (sp.stmts.trim()) {
        const line = emitStmtKt({ ...n, code: sp.decls }, ctx);
        if (line) declarations.push(line);
        executableStmts.push(sp.stmts);
        continue;
      }
    }
    // Una variable de nivel superior que ninguna función/clase lee puede ser local de main(): así se inicializa
    // en su orden (los print anteriores salen antes) y no corre código con efectos durante la carga de la clase.
    const isFirstTopLevelAssign = isTopLevelAssign(n) && !ctx.globalVars.has(n.name) && !(canLocalize && !usedByDecls.has(n.name));
    if (isDeclNode(n) || isFirstTopLevelAssign) {
      const line = emitStmtKt(n, ctx);
      if (line) declarations.push(line);
    } else {
      ctx.indent = 1;                       // dentro de main(): una sangría
      const line = emitStmtKt(n, ctx);
      ctx.indent = 0;
      if (line) executableStmts.push(line);
    }
  }

  // ¿El .spk declara alguna async def? Si el código de nivel superior llama
  // a una de ellas (vía await), main() tiene que ser `suspend fun main()` —
  // Kotlin lo acepta como entry point desde 1.3 (genera el wrapper solo).
  // Antes del fix del Await esto nunca se notaba porque todo `await` colapsaba
  // a `null` en vez de emitir la llamada real.
  const hasAsyncFns = ((ast as any).body ?? []).some((n: any) => n.type === 'AsyncFunctionDef');

  // Si hay sentencias ejecutables y no hay fun main(), envolverlas en main()
  let mainBlock = '';
  if (executableStmts.length > 0 && !hasMain) {
    const suspendMain = hasAsyncFns ? 'suspend ' : '';
    const utf8Out = '    System.setOut(java.io.PrintStream(java.io.FileOutputStream(java.io.FileDescriptor.out), true, "UTF-8"))';
    const bodyLines = utf8Out + '\n' + (topHoistDecls ? `${topHoistDecls}\n${executableStmts.join('\n')}` : executableStmts.join('\n'));
    // Con puente spkui (HttpServer de hilos no-daemon) la JVM no termina sola al cerrar la ventana → salir explícitamente.
    const usesBridge = declarations.some((d: string) => d && d.includes('spkui_bridge_start('));
    const exitLine = usesBridge ? '\n    if (__spkui_started) kotlin.system.exitProcess(0)' : '';
    mainBlock = `\n${suspendMain}fun main() {\n${bodyLines}${exitLine}\n}`;
  } else if (executableStmts.length === 0 && !hasMain) {
    mainBlock = '\nfun main() {\n    System.setOut(java.io.PrintStream(java.io.FileOutputStream(java.io.FileDescriptor.out), true, "UTF-8"))\n}';
  } else if (executableStmts.length > 0 && hasMain) {
    // Tu kotlin{} ya trae su propio fun main() — el código Spork de fuera
    // (prints, asignaciones, bucles a nivel superior) no tiene dónde ir sin
    // duplicar main(), así que se queda fuera del .kt. Avisamos en vez de
    // descartarlo en silencio.
    ctx.warnings.push(
      `Tu kotlin{} ya define fun main() — ${executableStmts.length} línea(s) de código Spork ` +
      `de nivel superior (fuera del kotlin{}) no se incluyeron en ${path.basename(spkFile)}.kt ` +
      `porque no hay un segundo main() donde meterlas. Muévelas dentro de tu kotlin{}, o quita ` +
      `tu propio fun main() y deja que Spork genere uno.`
    );
  }

  // Sección de dependencias (@ktDependency) — se emite como comentario informativo
  // en modo native (kotlinc no tiene gestión de deps; el usuario debe pasar los JARs con -cp)
  const depsSection = ctx.ktDeps.length
    ? [
        `// ── Dependencias Maven (@ktDependency) ─────────────────────────────────────────`,
        `// Añade estos JARs al classpath al compilar:`,
        ...ctx.ktDeps.map(d => `//   kotlinc -cp <path/${d.split(':')[1] ?? d}.jar> ${path.basename(spkFile, '.spk')}.kt -include-runtime -d out.jar`),
        `//`,
        ...ctx.ktDeps.map(d => `// Maven: ${d}`),
        ``,
      ].join('\n')
    : '';

  // Imports hoisted de todos los kotlin{} blocks
  const importsSection = ctx.ktImports.size
    ? [...ctx.ktImports].sort().join('\n') + '\n'
    : '';

  const fileHeader = [
    `// Generado por Spork (target kt) desde ${path.basename(spkFile)}`,
    `// No editar a mano — se regenera en cada compilación con: spork build kt ${path.basename(spkFile)}`,
    ``,
    depsSection,
    `@file:Suppress("UNCHECKED_CAST", "NAME_SHADOWING", "UNUSED_VARIABLE", "USELESS_CAST", "REDUNDANT_CALL_OF_CONVERSION_METHOD", "UNNECESSARY_NOT_NULL_ASSERTION")`,
    ``,
    importsSection,
  ].filter(Boolean).join('\n');

  // Red de seguridad: si el código emitido usa __sporkProp/__sporkCall (p. ej. `o.metodo(x)` sobre un objeto sin tipo) y nadie marcó el runtime, se incluye.
  { const _emitted = declarations.join('\n') + '\n' + mainBlock;
    if (!ctx.usesSporkProp && /__sporkProp\(/.test(_emitted)) ctx.usesSporkProp = true;
    if (!ctx.usesSporkCall && /__sporkCall\(/.test(_emitted)) ctx.usesSporkCall = true;
    if (/\b(Float32Array|Float64Array|Uint8ClampedArray|Int32Array)\(|__sporkSliceAny\(/.test(_emitted)) { ctx.usesTyped = true; ctx.usesSporkProp = true; ctx.usesSporkIndex = true; ctx.usesSporkCall = true; ctx.usesSporkRuntime = true; }
    if (ctx.usesSporkProp || ctx.usesSporkIndex || ctx.usesSporkCall) ctx.usesSporkRuntime = true;   // KT_TYPED_RUNTIME usa __sporkNum
    if (/\bsqlite_(open|close|exec|run1?|query(_params)?|get(_params)?|last_id|changes)\(/.test(_emitted)) ctx.usesSqlite = true; }

  const rawCode = [
    fileHeader,
    KT_ERROR_CLASS,
    ctx.usesSporkRuntime ? ktStripComments(KT_SPORK_RUNTIME) : '',
    ctx.usesSporkJson ? KT_SPORK_JSON_RUNTIME : '',
    ctx.usesSporkBun ? KT_SPORK_BUN_RUNTIME : '',
    ctx.usesSporkCsv ? KT_SPORK_CSV_RUNTIME : '',
    ctx.usesSporkMatrix ? KT_SPORK_MATRIX_RUNTIME : '',
    ctx.usesSporkComplex ? KT_SPORK_COMPLEX_RUNTIME : '',
    ctx.usesSporkPreludeB ? KT_SPORK_PRELUDE_B_RUNTIME : '',
    ctx.usesXmlHelpers ? KT_XML_HELPERS : '',
    (ctx.usesTyped || ctx.usesSporkProp || ctx.usesSporkIndex || ctx.usesSporkCall) ? KT_TYPED_RUNTIME : '',
    ctx.usesSporkProp ? KT_SPORK_PROP_RUNTIME : '',
    ctx.usesSporkIndex ? KT_SPORK_INDEX_RUNTIME : '',
    ctx.usesSporkSlice ? KT_SPORK_SLICE_RUNTIME : '',
    ctx.usesSporkCall ? KT_SPORK_CALL_RUNTIME : '',
    ctx.usesSqlite ? KT_SQLITE_RUNTIME : '',
    ctx.usesSporkOs ? ktStripComments(ktOsRuntimeFor(ctx.osUsed)) : '',
    ctx.usesSporkPreludeC ? KT_SPORK_PRELUDE_C_RUNTIME : '',
    declarations.filter(Boolean).filter((d: string, i: number, arr: string[]) => !/^(suspend )?fun /.test(d) || arr.findIndex((e: string) => e.replace(/ \/\/@L\d+/g, '') === d.replace(/ \/\/@L\d+/g, '')) === i).reduce((acc: string, cur: string, i: number, arr: string[]) =>
      i === 0 ? cur : acc + (arr[i - 1].includes('\n') || cur.includes('\n') ? '\n\n' : '\n') + cur, ''),
    mainBlock.trim() ? mainBlock.replace(/^\n/, '') : '',
  ].filter(Boolean).join('\n\n');

  LM.on = false;
  // Se quitan las marcas ANTES del shake (que reconoce funciones por la forma de sus líneas) y el mapa se realinea después: el shake solo borra líneas.
  const pre = stripMarks(ktWithPreludeD(rawCode));
  const code = shakeKt(pre.code);
  { const a = pre.code.split('\n'), b = code.split('\n'), map: number[] = [0]; let j = 0;
    for (const line of b) { let k = j; while (k < a.length && a[k] !== line) k++; if (k < a.length) { map.push(pre.map[k + 1] ?? 0); j = k + 1; } else map.push(0); }
    saveMap('kt', absSpk, map); }   // quita del runtime lo que el programa no usa (SporkError, operadores sueltos…)

  // Escribir el archivo .kt
  const outFile = absSpk.replace(/\.spk$/, '.kt');
  fs.writeFileSync(outFile, code, 'utf8');

  ctx.errors.forEach(e => err(e));
  ctx.warnings.forEach(w => warn(w));

  if (ctx.errors.length) return null;

  ok(`Compilado en ${Date.now() - t0}ms → ${C.cyan}${path.relative(cwd, outFile)}${C.reset}`);
  if (ctx.warnings.length === 0) {
    info(`Compilar con kotlinc: kotlinc ${path.basename(outFile)} -include-runtime -d ${baseName}.jar`);
    info(`Ejecutar: java -jar ${baseName}.jar`);
  }

  return { code, errors: ctx.errors, warnings: ctx.warnings, outFile };
}


/** Separa el cuerpo de un kotlin{} en declaraciones de nivel de archivo y sentencias ejecutables (por profundidad de llaves). */
function splitKtTopLevel(code: string): { decls: string; stmts: string } {
  const DECL = /^\s*(@\w+(\([^)]*\))?\s*)*((private|public|internal|protected|inline|infix|operator|data|enum|sealed|abstract|open|final|override|suspend|const|lateinit|tailrec|external|annotation|value|inner|expect|actual)\s+)*(fun|class|object|interface|val|var|typealias|import|package)\b/;
  const lines = code.split('\n');
  const decls: string[] = [], stmts: string[] = [];
  let depth = 0, cur: string[] = [], isDecl = false;
  const flush = () => { if (cur.length) { (isDecl ? decls : stmts).push(...cur); cur = []; } };
  for (const l of lines) {
    const t = l.trim();
    if (depth === 0 && cur.length === 0) {
      if (t === '' || t.startsWith('//')) { decls.push(l); continue; }
      isDecl = DECL.test(l) || t.startsWith('@');
    }
    cur.push(l);
    const clean = l.replace(/"(\\.|[^"\\])*"/g, '""').replace(/'(\\.|[^'\\])*'/g, "''").replace(/\/\/.*$/, '');
    for (const ch of clean) { if (ch === '{') depth++; else if (ch === '}') depth--; }
    if (depth <= 0) { depth = 0; flush(); }
  }
  flush();
  return { decls: decls.join('\n'), stmts: stmts.join('\n') };
}
