// emitter_kt_shared.ts — Utilidades compartidas entre emitter_kt.ts y emitter_compose.ts
//
// Exporta:
//   KT_KEYWORDS   — set de palabras reservadas de Kotlin
//   sanitizeKtId  — escapa identificadores que colisionan con keywords
//   ktBinOp       — mapea operadores Spork → Kotlin
//   emitKtExprBase — emisor de expresiones Kotlin sin lógica BigInt
//                    (emitter_kt.ts añade BigInt encima; emitter_compose.ts lo usa directo)
// ─────────────────────────────────────────────────────────────────────────────

/** Quita los paréntesis exteriores de `s` mientras envuelvan la expresión ENTERA (`(a + b)` → `a + b`,
 *  pero no `(a) / (b)`). Si hay un literal de cadena con `${` o algo que no se pueda leer con seguridad, no toca nada. */
export function unparen(s: string): string {
  let cur = s.trim();
  for (;;) {
    if (cur.length < 2 || cur[0] !== '(' || cur[cur.length - 1] !== ')') return cur;
    let depth = 0, ok = true;
    for (let i = 0; i < cur.length; i++) {
      const c = cur[i];
      if (c === '"' || c === "'") {
        const q = c; let j = i + 1;
        for (; j < cur.length && cur[j] !== q; j++) {
          if (cur[j] === '\\') j++;
          else if (q === '"' && cur[j] === '$' && cur[j + 1] === '{') return s;
        }
        if (j >= cur.length) return s;
        i = j; continue;
      }
      if (c === '(') depth++;
      else if (c === ')') { depth--; if (depth === 0 && i < cur.length - 1) { ok = false; break; } }
    }
    if (!ok || depth !== 0) return cur;
    cur = cur.slice(1, -1).trim();
  }
}
/** Precedencia de Kotlin para los operadores binarios cuyo paréntesis se puede omitir con seguridad. */
const KT_PREC: Record<string, number> = { 'or': 2, '||': 2, 'and': 3, '&&': 3, '==': 4, '!=': 4, '<': 5, '>': 5, '<=': 5, '>=': 5, '+': 7, '-': 7, '*': 8, '/': 8, '%': 8 };
export function ktChild(code: string, child: any, parentOp: string, isLeft: boolean): string {
  const pp = KT_PREC[parentOp];
  const cp = child?.type === 'BinaryOp' ? KT_PREC[child.op] : undefined;
  if (pp === undefined || cp === undefined) return code;
  if (cp > pp || (isLeft && cp === pp && (pp === 2 || pp === 3 || pp >= 7))) return unparen(code);
  return code;
}

// Nombres de función "prelude" que este emisor reconoce — debe mantenerse en
// sync con los `case` de abajo (tanto el switch de llamadas sin isMethod
// como el de métodos). Se exporta para que quien construya el Parser (ver
// compileKtNative en emitter_kt.ts) pueda pasarlo como `preludeFuncs`: el
// parser solo conecta "nombre -> { bloque }" / "nombre { bloque }" con un
// pipe de la izquierda (parsePipeRhs → isPipeArgToken, en parser.ts) cuando
// `funcName` ya está en ctx.preludeFuncs o ctx.knownFuncs — si no, lo deja
// como Identifier suelto y el bloque que sigue queda desconectado.
export const KT_PRELUDE_FUNCS = new Set([
  'print', 'println', 'p', 'puts', 'printn', 'write', 'print_err', 'read_line', 'input',
  'str', 'to_string', 'int', 'parse_int', 'float', 'parse_float', 'bigint', 'bool',
  'len', 'length', 'range', 'abs', 'min', 'max', 'sqrt', 'floor', 'ceil', 'round',
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sinh', 'cosh', 'tanh',
  'exp', 'log', 'log2', 'log10', 'pow', 'clamp', 'is_prime', 'array',
  'gcd', 'lcm', 'truncate', 'sign', 'cbrt', 'deg_to_rad', 'rad_to_deg', 'divmod',
  'random', 'rand', 'random_int',
  'upper', 'upcase', 'to_upper', 'lower', 'downcase', 'to_lower', 'trim', 'trim_start', 'trim_end', 'split', 'replace',
  'starts_with', 'ends_with', 'contains', 'index_of', 'char_at', 'pad_left',
  'pad_right', 'repeat_str', 'chr', 'ord', 'format',
  'push', 'pop', 'append', 'insert', 'remove', 'keys', 'values', 'items',
  'sort', 'sort_by', 'reverse', 'map', 'filter', 'find', 'each', 'times',
  'reduce', 'sum', 'count', 'any', 'any_q', 'all', 'all_q', 'zip', 'flat',
  'flatten', 'chunk', 'rotate', 'slice', 'first', 'last', 'take', 'drop',
  'unique', 'uniq', 'distinct', 'flat_map', 'join',
  'has_key', 'has_key_q', 'has', 'delete', 'get', 'select_keys', 'reject_keys',
  'map_values', 'merge',
  'type_of', 'typeof', 'sleep', 'assert', 'panic', 'error', 'raise', 'exit', 'exitp', 'now',
  'year', 'month', 'day', 'hour', 'minute', 'second', 'date', 'time', 'timestamp',
  'env', 'read_file', 'write_file', 'http_get', 'http_post', 'download', 'from_json', 'to_json', 'read_json', 'write_json',
  'to_csv', 'from_csv',
  'html_escape',
  'xml_tag', 'xml_section',
  // Grupo A (prelude_a.spk) — bitwise, predicados numéricos, array/hash
  // utils, strings adicionales, debug/verbose y closures de orden superior.
  // Existían en el target Rust (prelude.rs) pero nunca se habían portado
  // aquí — de ahí los "unresolved reference" al compilar con kotlinc.
  'bit_and', 'bit_or', 'bit_xor', 'bit_not', 'shl', 'shr',
  'is_nan_q', 'is_inf_q', 'is_finite_q', 'is_nil',
  'size', 'index', 'sorted', 'list',
  'pick', 'omit', 'assoc', 'dissoc', 'merge_b', 'rename_key',
  'deep_get', 'deep_set', 'from_json_ht',
  'center', 'count_substr', 'word_wrap',
  'call', 'invoke', 'partial', 'compose', 'pipe',
  'each_with_index', 'each_slice', 'group_by_key', 'reduce_compat',
  'debug', 'verbose',
  // Grupo B (prelude_b.spk) — filesystem adicional y path utils.
  'mkdir', 'path_join', 'path_dir', 'path_base', 'path_ext', 'path_stem',
  'f_write', 'f_read', 'f_append', 'f_copy', 'f_rename', 'f_move', 'f_delete',
  'file_exists_q', 'dir_exists_q', 'dir_move_q', 'dir_list', 'dir_list_files',
  'script_dir', 'pwd', 'cd', 'deltree',
  // Grupo C (prelude_pipeline.spk) — pipeline/colecciones adicionales.
  // TODOS los que aquí aparecen con "-> {block}" en el .spk (none_q,
  // min_by, max_by, sum_by, average_by, find_index, index_of_q, tap,
  // flat_map_deep, group_by, count_by, partition) TENÍAN que estar en
  // este set para que el parser los conecte con el bloque que sigue —
  // sin ello daba "Missing ')' ... found '->'" (si venían anidados dentro
  // de otra llamada, como check(...)) o, más sutil, un bloque totalmente
  // DESCONECTADO como statement suelto (si venían en una asignación de
  // nivel superior) — ver el comentario largo encima del propio
  // KT_PRELUDE_FUNCS sobre parsePipeRhs/isPipeArgToken.
  'reverse_a', 'compact', 'product', 'min_a', 'max_a',
  'intersection', 'union', 'difference', 'zip_hash', 'fill', 'shuffle',
  'tally', 'group_by', 'count_by', 'partition',
  'none_q', 'min_by', 'max_by', 'sum_by', 'average', 'average_by',
  'find_index', 'index_of_q', 'frequencies', 'zip_with', 'sliding',
  'flat_map_deep', 'to_pairs', 'from_pairs', 'tap',
  // Sistema operativo / filesystem — usados por spkui.spk y similares
  'platform', 'f_exists_q', 'which', 'temp_file', 'spawn',
  // Puente spkui (Rust-native en el target nativo, stubs en Kotlin)
  'spkui_bridge_start', 'spkui_bridge_push_sse', 'spkui_bridge_poll',
]);

// Un solo set combinado, mismo patrón que RESERVED en rustIdent
// (emitter_rs.ts): palabras reservadas sintácticas de Kotlin JUNTO con
// funciones top-level de su stdlib que son visibles sin import (vía
// import kotlin.*/kotlin.io.*/kotlin.collections.* implícito) — check,
// print, assert, listOf, etc. Igual que en Rust con print/println/
// assert/vec/todo/dbg, un identificador de usuario con uno de estos
// nombres queda "dormido" mientras encaje con la firma de la función real
// (porque el scope local del archivo tiene prioridad), pero en cuanto una
// llamada no encaja (p.ej. aridad equivocada), Kotlin descarta la función
// del usuario como no aplicable y sigue buscando OTRA función visible con
// ese mismo nombre — y encuentra la de la stdlib, dando errores de tipo
// confusos que apuntan a la función equivocada (bug real visto con
// check() en prelude_pipeline.spk). Por eso el rename de abajo es un
// cambio real de nombre (sufijo "_"), no un escape con backticks: `check`
// y check son el MISMO identificador para el resolver de Kotlin.
export const KT_KEYWORDS = new Set([
  'as','break','class','continue','do','else','false','for','fun','if','in',
  'interface','is','null','object','package','return','super','this','throw',
  'true','try','typealias','typeof','val','var','when','while','by','catch',
  'constructor','delegate','dynamic','field','file','finally','get','import',
  'init','param','property','receiver','set','setparam','value','where',
  'actual','abstract','annotation','companion','const','crossinline','data',
  'enum','expect','external','final','infix','inline','inner','internal',
  'lateinit','noinline','open','operator','out','override','private','protected',
  'public','reified','sealed','suspend','tailrec','vararg',
  'check','require','assert','error','TODO','repeat','synchronized',
  'print','println','readLine','readln',
  'arrayOf','intArrayOf','doubleArrayOf','booleanArrayOf','charArrayOf',
  'listOf','mutableListOf','emptyList',
  'mapOf','mutableMapOf','emptyMap',
  'setOf','mutableSetOf','emptySet',
  'minOf','maxOf','lazy','run',
]);

export function sanitizeKtId(name: string): string {
  let id = name.replace(/[^a-zA-Z0-9_]/g, '_');
  if (/^\d/.test(id)) id = '_' + id;
  if (KT_KEYWORDS.has(id)) id = id + '_';
  return id;
}

/** Traduce un operador de asignación compuesta de Spork a su forma Kotlin
 *  válida. Kotlin solo tiene compound-assignment real para +=/-=/*=///=/%=;
 *  el resto no existe como operador — ni siquiera compuesto, y en el caso
 *  de los bitwise ni siquiera como símbolo (Kotlin usa las funciones infijas
 *  and/or/xor/shl/shr, no &/|/^/<</>>) — así que hay que reescribirlo como
 *  "x = x <op> val". Caso aparte y más insidioso: "//=" ni siquiera da error
 *  al compilar — "//" abre un comentario en Kotlin, así que kotlinc se come
 *  el resto de la línea en silencio y la variable se queda sin tocar.
 *  La potencia (**=) tampoco existe; se reescribe vía Math.pow — se asume
 *  contexto Int (.toInt() al final) porque es el caso típico de Spork
 *  (contadores declarados con un literal entero); si la variable es
 *  realmente Double, truncaría — no hay tracking de tipo nativo por variable
 *  todavía para decidirlo mejor. */
export function ktCompoundAssign(varName: string, op: string, val: string): string {
  switch (op) {
    case '+=': case '-=': case '*=': case '/=': case '%=':
      return `${varName} ${op} ${val}`;
    case '**=':
      return `${varName} = (Math.pow((${varName}).toDouble(), (${val}).toDouble())).toInt()`;
    case '//=':
      return `${varName} = (${varName}) / (${val})`;
    case '&=':
      return `${varName} = ${varName} and ${val}`;
    case '|=':
      return `${varName} = ${varName} or ${val}`;
    case '^=':
      return `${varName} = ${varName} xor ${val}`;
    case '<<=':
      return `${varName} = ${varName} shl ${val}`;
    case '>>=':
      return `${varName} = ${varName} shr ${val}`;
    default:
      return `${varName} ${op} ${val}`;
  }
}

export function ktBinOp(op: string): string {
  const map: Record<string, string> = {
    'and': '&&', 'or': '||', 'not': '!', 'is': '==',
    '==': '==', '!=': '!=', '<': '<', '>': '>', '<=': '<=', '>=': '>=',
    '+': '+', '-': '-', '*': '*', '/': '/', '%': '%',
    '**': '.toDouble().pow', 'in': 'in',
  };
  return map[op] ?? op;
}

// ── Opciones para emitKtExprBase ──────────────────────────────────────────────

export interface KtExprOpts {
  /** Emite un nodo hijo (expresión). */
  recurse: (node: any) => string;
  /** Emite una lista de sentencias (para lambdas/bloques). Opcional. */
  stmts?: (nodes: any[]) => string;
  /** Recolecta advertencias de nodos desconocidos. Opcional. */
  warn?: (msg: string) => void;
  /** Convierte argNode (ya emitido como `emitted`) a Double para Math.*.
   *  emitter_kt.ts pasa una versión ctx-aware que usa __sporkNum(Any?)
   *  cuando argNode es dinámico, en vez de un `.toDouble()` que no
   *  compila sobre Any?. Sin este hook se usa ktAsDouble (solo sabe
   *  distinguir literales decimales, no tipos dinámicos). */
  toDouble?: (argNode: any, emitted: string) => string;
  /** Decide cómo emitir map(iterable, fn) / iterable.map(fn). Sin este
   *  hook (o si decide no intervenir) se usa la forma nativa simple
   *  `(iter).map(fn).toMutableList()`, que es la correcta cuando iter ya
   *  tiene un tipo concreto (p. ej. MutableList<String> de split()) — ahí
   *  Kotlin infiere el tipo del parámetro implícito de fn (`it`) solo,
   *  incluso si fn es un lambda literal inline (`{ (it).toInt() }`).
   *  emitter_kt.ts rellena esto con una versión ctx-aware que SOLO
   *  envuelve con casts (iter as Iterable<Any?>, fn as (Any?) -> Any?)
   *  cuando iterNode es realmente dinámico (Any? — un parámetro sin
   *  anotar, p. ej.) — envolver siempre rompía este caso común (ver nota
   *  larga en el case 'map' de abajo). */
  mapCast?: (iterNode: any, iterEmitted: string, fnEmitted: string) => string;
  /** True si `name` es una función de nivel superior del propio .spk (no
   *  una variable local/parámetro). Sin este hook, pasar una función por
   *  nombre como VALOR (call(doble, 5), partial(sumar, 10), reduce_compat
   *  ([...], sumar)) emitiría el nombre suelto ("doble"), que en Kotlin no
   *  es una referencia de función válida en posición de valor — hay que
   *  escribir "::doble". emitter_kt.ts rellena esto con ctx.userFuncs. */
  isUserFunc?: (name: string) => boolean;
  /** Opcional: envuelve la referencia ::nombre de una función local con parámetros por defecto. */
  wrapFnValue?: (name: string, ref: string) => string | null;
  /** True si argNode depende de un valor sin tipo estático conocido (un
   *  parámetro/retorno sin anotar, Any? en Kotlin). Lo usa el case
   *  'Range'/'RangeOp': ni la comparación <= ni el operador ../downTo de
   *  Kotlin compilan sobre Any?, así que from/to necesitan coaccionarse a
   *  Int primero con __sporkNum(...).toInt(). emitter_kt.ts lo rellena con
   *  isDynamicExpr(node, ctx) — el mismo chequeo que ya usa para decidir
   *  sporkAdd/sporkLt sobre aritmética y comparaciones normales. */
  isDynamic?: (node: any) => boolean;
  /** True si objNode es una variable que se sabe Map (viene de un
   *  literal { ... } en algún punto del programa) — Map.get() en
   *  Kotlin siempre devuelve V?, así que el case 'Index' de abajo
   *  añade !! al resultado cuando esto devuelve true (mismo criterio,
   *  "confía en que la clave existe", que ya usa 'IndexAssign' en
   *  emitter_kt.ts para el compound-assign). Sin este hook no se añade
   *  nada — el comportamiento de siempre. */
  isMapVar?: (objNode: any) => boolean;
  /** True si el nodo es un Identifier que guarda `lista[i]` con índice posiblemente fuera de rango
   *  (Kotlin: `val y = xs.getOrNull(i)`, tipo T?). En contextos que admiten nil (print, interpolación,
   *  comparación con nil) se emite tal cual; en cualquier otro, emitter_kt.ts le añade `!!`. */
  isNilVar?: (node: any) => boolean;
  /** Si `node` (obj.metodo(args)) se resuelve a un método tipado de un objeto factoría (App/state de spkui), su nombre Kotlin; si no, null. */
  factoryMethod?: (node: any) => string | null;
  /** Número de parámetros declarados por la función de usuario `name`
   *  (nivel superior), o null si `name` no es una función conocida del
   *  propio .spk (stdlib, variable, closure, etc.). Junto con
   *  isVariadicFunc, permite distinguir en el case 'Call' si un Spread
   *  (*args / ...args) puede emitirse como `*args.toTypedArray()` —
   *  SOLO válido en Kotlin contra un parámetro `vararg` — o si hace
   *  falta expandirlo a posiciones fijas (args[0], args[1], ...)
   *  porque la función destino tiene aridad fija. emitter_kt.ts lo
   *  rellena con ctx.fnArity. */
  fnArity?: (name: string) => number | null;
  /** True si la función de usuario `name` declara un parámetro splat
   *  (`*nums`) — en ese caso SÍ es válido un vararg Kotlin y el Spread
   *  se puede emitir tal cual con `*expr.toTypedArray()`. emitter_kt.ts
   *  lo rellena con ctx.fnVariadic. */
  isVariadicFunc?: (name: string) => boolean;
  isPreludeFunc?: (name: string) => boolean;
  /** Tipo Kotlin (ya resuelto, p. ej. "MutableList<Producto>") del campo
   *  en la posición `argIndex` del struct `structName`, o null si
   *  `structName` no es un struct conocido o el índice no existe.
   *  emitter_kt.ts lo rellena con ctx.structFieldTypes. Sin esto, un
   *  argumento de colección VACÍA ([] o {}) en una llamada a un
   *  constructor de struct se emite siempre como mutableListOf<Any?>()/
   *  mutableMapOf<Any?, Any?>() — que Kotlin NO acepta como
   *  MutableList<Producto>/MutableMap<K,V> (genéricos invariantes) en la
   *  posición de un parámetro de tipo concreto. Bug real visto con
   *  struck2.spk: `Factura(101, "2026-06-12", [], 0.0)` con
   *  `productos: array<Producto>` → "argument type mismatch: actual
   *  type is 'MutableList<Any?>' [o antes, 'Array<Producto>'], but
   *  'MutableList<Producto>' was expected". */
  structFieldKtType?: (structName: string, argIndex: number) => string | null;
  /** Señala al emisor padre que se usó un helper que requiere inyección de runtime.
   *  emitter_kt.ts rellena esto para activar flags en KtCtx (p. ej. xml). */
  markUsed?: (flag: string) => void;
}

/** 'list' si `node` es un literal de colección VACÍO tipo array
 *  ([] / ArrayLiteral sin elementos), 'map' si es un HashLiteral vacío
 *  ({} sin pares), o null si no es ninguno de los dos (o no está vacío
 *  — con elementos, Kotlin ya infiere el tipo del propio contenido, así
 *  que no hace falta ningún hint externo). */
function emptyCollectionKind(node: any): 'list' | 'map' | null {
  if (!node) return null;
  if (node.type === 'ArrayLiteral' || node.type === 'List' || node.type === 'Array') {
    return (node.elements ?? node.items ?? []).length === 0 ? 'list' : null;
  }
  if (node.type === 'HashLiteral' || node.type === 'Dict' || node.type === 'Object') {
    return (node.pairs ?? node.entries ?? []).length === 0 ? 'map' : null;
  }
  return null;
}

/** Construye `mutableListOf<Inner>()` / `mutableMapOf<K, V>()` a partir
 *  del tipo Kotlin ya resuelto del campo destino (ver structFieldKtType
 *  arriba) — en vez del mutableListOf<Any?>()/mutableMapOf<Any?,
 *  Any?>() genérico que no encaja en un parámetro de tipo concreto. */
function emitTypedEmptyCollection(fieldKtType: string): string {
  if (fieldKtType.startsWith('MutableList<')) {
    return `mutableListOf<${fieldKtType.slice('MutableList<'.length, -1)}>()`;
  }
  if (fieldKtType.startsWith('MutableMap<')) {
    return `mutableMapOf<${fieldKtType.slice('MutableMap<'.length, -1)}>()`;
  }
  return 'mutableListOf<Any?>()';
}

/** Expande un Spread (*args / ...args) contra una función de aridad FIJA
 *  conocida (sin parámetro vararg) en args[0], args[1], ... en la
 *  posición que corresponda, en vez del `*args.toTypedArray()` que
 *  Kotlin solo acepta contra un parámetro `vararg` real.
 *
 *  Bug real (spread.spk): `suma3(x, y, z)` es de aridad fija 3; llamarla
 *  como `suma3(*args)` generaba `suma3(*args.toTypedArray())`, que
 *  kotlinc rechaza con "the spread operator (*foo) can only be applied
 *  in a vararg position" — porque suma3 no tiene ningún parámetro
 *  vararg, tiene tres parámetros normales.
 *
 *  Solo expande cuando hay EXACTAMENTE un nodo Spread en argsArr (el
 *  caso real visto y el único soportado sin ambigüedad: con dos o más
 *  Spreads en la misma llamada no hay forma de saber en runtime cuántas
 *  posiciones cubre cada uno sin conocer su longitud en tiempo de
 *  compilación). Si el argumento del spread no es un Identifier simple
 *  (p.ej. una llamada a función), se evalúa una sola vez en un
 *  `run { val __spreadN = ...; ... }` para no duplicar efectos
 *  secundarios. */
let ktSpreadTmpSeq = 0;
function tryExpandFixedAritySpread(
  name: string,
  argsArr: any[],
  arity: number,
  recurse: (n: any) => string,
): string | null {
  const spreadPositions = argsArr
    .map((a: any, i: number) => (a?.type === 'Spread' ? i : -1))
    .filter((i: number) => i !== -1);
  if (spreadPositions.length !== 1) return null; // 0 o ambiguo (2+) — sin cambios
  const spreadIdx = spreadPositions[0];
  const before = argsArr.slice(0, spreadIdx);
  const after  = argsArr.slice(spreadIdx + 1);
  const countNeeded = arity - before.length - after.length;
  if (countNeeded < 0) return null; // la llamada ya tiene más args fijos que la aridad — déjalo caer al path normal (kotlinc dará su propio error)

  const spreadExpr = recurse(argsArr[spreadIdx].argument);
  const beforeCode = before.map(recurse);
  const afterCode  = after.map(recurse);
  const isSimpleRef = /^[A-Za-z_][A-Za-z0-9_]*$/.test(spreadExpr);

  if (isSimpleRef) {
    const idxCode = Array.from({ length: countNeeded }, (_, i) => `${spreadExpr}[${i}]`);
    return `${name}(${[...beforeCode, ...idxCode, ...afterCode].join(', ')})`;
  }
  const tmp = `__spread${ktSpreadTmpSeq++}`;
  const idxCode = Array.from({ length: countNeeded }, (_, i) => `${tmp}[${i}]`);
  return `run { val ${tmp} = (${spreadExpr}); ${name}(${[...beforeCode, ...idxCode, ...afterCode].join(', ')}) }`;
}

// ── Emisor de expresiones base (sin BigInt) ───────────────────────────────────
//
// Cubre todos los nodos de expresión del AST de Spork salvo el manejo BigInt
// de BinaryOp (que emitter_kt.ts añade encima como override).
//
// Uso en emitter_kt.ts:
//   function emitExprKt(node, ctx) {
//     if (node?.type === 'BinaryOp' && necesita BigInt) { /* override */ }
//     if (node?.type === 'Call' && node.name === 'bigint') { /* override */ }
//     return emitKtExprBase(node, {
//       recurse: n => emitExprKt(n, ctx),
//       stmts:   ss => ss.map(s => emitStmtKt(s, ctx, true)).join('; '),
//       warn:    m  => ctx.warnings.push(m),
//     });
//   }
//
// Uso en emitter_compose.ts:
//   function emitComposeExpr(node, ctx) {
//     return emitKtExprBase(node, {
//       recurse: n => emitComposeExpr(n, ctx),
//       stmts:   ss => ss.map(s => emitComposeStmt(s, ctx, '')).join('; '),
//     });
//   }

// El lexer de Spork deja las secuencias de escape SIN PROCESAR dentro del
// valor del nodo Literal (p. ej. el source "hola\nmundo" llega como los 12
// caracteres h-o-l-a-\-n-m-u-n-d-o, backslash+n literales, no un salto de
// línea real). Hay que convertirlas a los caracteres reales ANTES de
// volver a escaparlas para Kotlin — exactamente el mismo patrón de dos
// pasos que ya usa emitter_cs.ts (unescapeSpork + escapeCs). Sin este
// primer paso, un \n pensado como salto de línea se queda tal cual
// (backslash + 'n' literales) en el .kt generado, que Kotlin interpreta
// letra por letra — no como salto de línea.
function unescapeSpork(s: string): string {
  return s
    .replace(/\\n/g,  '\n')
    .replace(/\\r/g,  '\r')
    .replace(/\\t/g,  '\t')
    .replace(/\\0/g,  '\0')
    .replace(/\\\\/g, '\\')
    .replace(/\\"/g,  '"')
    .replace(/\\'/g,  "'");
}

// Re-escapa los caracteres reales (ya procesados por unescapeSpork) para
// que compilen dentro de un string Kotlin. Además de backslash/comillas/
// \n\r\t (igual que escapeCs en el target C#), Kotlin necesita escapar
// también el '$' literal — a diferencia de C#, en Kotlin CUALQUIER string
// entre comillas dobles trata '$' como inicio de interpolación de
// plantilla ($nombre, ${expr}), incluso uno que el .spk nunca pensó como
// interpolado.
function escapeKt(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/"/g,  '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t')
    .replace(/\$/g, '\\$');
}

/** True si el nodo es un literal numérico con parte decimal (p.ej. "3.2")
 *  — Kotlin ya lo infiere como Double, así que añadirle `.toDouble()`
 *  genera el warning de kotlinc "redundant call of conversion method"
 *  (visto en floor/ceil/round sobre literales). Solo cubre el caso
 *  literal: para variables/expresiones no podemos saber el tipo aquí
 *  sin inferencia completa, así que ahí se mantiene la conversión —
 *  es más seguro asumir Int y convertir de más que arriesgar un Int
 *  sin convertir donde Math.* espera Double. */
// Constantes Identifier que YA son Double en Kotlin (ver KT_CONSTS en el
// case 'Identifier' de abajo) — rad_to_deg(PI)/fmt(TAU)/etc. necesitan
// saber esto para no plantarles un `.toDouble()` redundante encima.
const KT_DOUBLE_CONST_NAMES = new Set(['PI', 'TAU', 'E', 'INF', 'NAN']);

export function isKtFloatLiteral(node: any): boolean {
  if (!node) return false;
  // -3.9 llega como UnaryOp(neg, Literal(3.9)), no como un Literal con el
  // signo dentro — mismo caso que el de abajo pero con un nivel más.
  if (node.type === 'UnaryOp' && (node.op === 'neg' || node.op === '-')) {
    return isKtFloatLiteral(node.operand ?? node.argument);
  }
  if (node.type === 'Identifier') {
    return KT_DOUBLE_CONST_NAMES.has(node.name ?? node.value);
  }
  if (node.type !== 'Literal') return false;
  const v = node.value ?? node.raw;
  return typeof v === 'string' && /^-?\d+(\.\d+([eE][+-]?\d+)?|[eE][+-]?\d+)$/.test(v);
}

/** True si `v` (el `node.value` crudo de un Literal) es un entero con el
 *  sufijo 'n' que el lexer deja para marcar literales i128/u128 ("1n",
 *  "123456789012345678901234567890n" — ver lexer.ts). Un número con
 *  parte decimal nunca lleva este sufijo (el lexer solo lo comprueba
 *  tras acumular dígitos enteros), así que no hace falta excluir el
 *  caso "3.5n" por separado. */
export function isBigIntLiteralValue(v: unknown): boolean {
  return typeof v === 'string' && /^-?\d+n$/.test(v);
}

// Rango de Long en Kotlin — un literal entero que cabe aquí puede
// escribirse tal cual + .toBigInteger() (Int.toBigInteger()/
// Long.toBigInteger() son extensiones reales de kotlin-stdlib desde
// 1.3.50); uno que no cabe tiene que construirse desde un String
// (java.math.BigInteger(String)) porque Kotlin no tiene forma de
// escribir un literal entero de más de 64 bits — "value out of range"
// en kotlinc si se intenta.
const KT_LONG_MIN = BigInt('-9223372036854775808');
const KT_LONG_MAX = BigInt('9223372036854775807');

/** Construye la expresión Kotlin para un entero arbitrariamente grande
 *  ya sin sufijo (`digits`, solo signo y dígitos) como BigInteger.
 *  Bug real (sum.spk): `bigint(109999...999990)` (70 dígitos) se
 *  emitía como `(109999...999990).toBigInteger()` — un literal Int/Long
 *  nativo de Kotlin no puede representar un número tan grande
 *  (Long.MAX_VALUE tiene 19 dígitos), así que kotlinc rechazaba el
 *  propio literal con "value out of range" antes incluso de llegar al
 *  .toBigInteger(). Para esos casos hay que construir el BigInteger
 *  desde su representación en String, que no tiene límite de tamaño. */
export function ktBigIntFromDigits(digits: string): string {
  try {
    const big = BigInt(digits);
    if (big >= KT_LONG_MIN && big <= KT_LONG_MAX) {
      return `(${digits}).toBigInteger()`;
    }
  } catch {
    // digits no era un entero válido para BigInt (no debería pasar si
    // isBigIntLiteralValue ya lo validó) — cae al constructor por
    // String igualmente, que es la opción más robusta.
  }
  return `java.math.BigInteger("${digits}")`;
}

/** True si `node` se emite SIEMPRE como un String concreto de Kotlin,
 *  sin necesidad de ningún `.toString()` añadido por fuera — mismo
 *  espíritu que isAlwaysDoubleKt (emitter_kt.ts) pero para String, y
 *  sin necesitar ctx porque los cuatro casos son puramente sintácticos:
 *  - Un string interpolado (`f"..."` → case 'InterpolatedString')
 *    siempre se emite como un template Kotlin `"...${expr}..."`, que ya
 *    es String por construcción del propio lenguaje.
 *  - `strcat` (BinaryOp) se emite igual, como template `"${l}${r}"`.
 *  - Un literal de string entre comillas (`"hola"`) ya es String.
 *  - str()/to_string()/toString() (función libre o método) devuelven
 *    String por definición — ver sus propios case más abajo.
 *
 *  Bug real (swap.spk): `print(f"{l[i]}", end="")` — el argumento
 *  posicional único (el f-string) ya es un String de Kotlin, pero el
 *  case 'print' con `end=` lo envolvía siempre en `.toString()` sin
 *  mirar qué era: kotlinc lo acepta pero avisa "redundant call of
 *  conversion method". No es un error, pero ensucia la salida. */
/** Nodo Index que debe emitirse tolerante (devuelve nil en vez de lanzar). Lo marcan print/interpolación/comparación con nil. */
let __ktTolerantIndex: any = null;
const isIndexNode = (n: any) => n && (n.type === 'Index' || n.type === 'IndexAccess' || n.type === 'Subscript');

function isAlwaysStringKt(node: any): boolean {
  if (!node) return false;
  if (node.type === 'InterpolatedString') return true;
  if (node.type === 'BinaryOp' && node.op === 'strcat') return true;
  if (node.type === 'Literal') {
    const v = node.value ?? node.raw;
    return typeof v === 'string' && /^["']/.test(v);
  }
  if (node.type === 'Call') {
    const name = node.name;
    if (name === 'str' || name === 'to_string' || name === 'toString') return true;
  }
  return false;
}

/** `emitted` ya evaluado de argNode — añade `.toDouble()` salvo que
 *  argNode sea un literal decimal (ver isKtFloatLiteral arriba). Fallback
 *  usado cuando opts.toDouble no está disponible (ver KtExprOpts.toDouble
 *  más abajo) — no sabe si argNode es dinámico (Any?), así que asume que
 *  es un tipo numérico estático normal. */
function ktAsDouble(argNode: any, emitted: string): string {
  return isKtFloatLiteral(argNode) ? emitted : `${emitted}.toDouble()`;
}

/** Detecta el kwarg `end=valor` de un print()/println() estilo Python
 *  cuando llega como último argumento posicional — Spork lo representa
 *  como un Dict/HashLiteral de una sola entrada ({type:'Dict', pairs:
 *  [{key, value}]} o la forma [key,val] en array). Devuelve el nodo del
 *  VALOR de esa entrada si la clave es 'end' (nombre de Identifier o
 *  Literal de texto — el parser puede representarla de cualquiera de
 *  las dos formas), o null si node no es ese patrón. Confirmado contra
 *  Bun y Rust: ambos tratan 'end' como terminador real, ninguno lo
 *  imprime como dict literal — ver el case 'print' que usa esto. */
/** Misma detección que emitter_core.ts (target Bun) para el kwarg
 *  `end=valor` de print(): busca, entre los pares de un
 *  Dict/HashLiteral, uno cuya clave normalizada (quitando todo lo que
 *  no sea una letra minúscula — así da igual si el parser la dejó
 *  como "end", "'end'" o con mayúsculas) sea 'end', y devuelve el
 *  nodo de su VALOR. A diferencia de la versión anterior (que exigía
 *  que el Dict tuviera EXACTAMENTE un par y buscaba solo .name/.value
 *  sin normalizar), esto acepta cualquier posición dentro del Dict y
 *  cualquier forma de la clave — alineado con la implementación de
 *  referencia que ya funciona en Bun. */
function extractEndKwarg(node: any): any | null {
  if (!node || (node.type !== 'Dict' && node.type !== 'Object' && node.type !== 'HashLiteral')) return null;
  const pairs = node.pairs ?? node.entries ?? [];
  for (const e of pairs) {
    const keyNode = Array.isArray(e) ? e[0] : e.key;
    const rawKeyName = keyNode?.name ?? keyNode?.value;
    const keyName = typeof rawKeyName === 'string' ? rawKeyName.replace(/[^a-z]/g, '') : rawKeyName;
    if (keyName === 'end') return Array.isArray(e) ? e[1] : e.value;
  }
  return null;
}

export function emitKtExprBase(node: any, opts: KtExprOpts): string {
  if (!node) return 'null';
  const { recurse, stmts, warn } = opts;
  // Hook opcional: emitter_kt.ts lo rellena con una versión ctx-aware que
  // sabe distinguir un argumento dinámico (parámetro/retorno sin tipo
  // declarado, tipado Any? en Kotlin) de uno numérico estático normal —
  // sobre Any? un `.toDouble()` a secas no compila ("unresolved reference
  // 'toDouble'"), hace falta el helper runtime __sporkNum(Any?):Double.
  // Sin el hook (p. ej. desde emitter_compose.ts) cae al ktAsDouble de
  // arriba, que no conoce esa distinción y asume tipo estático siempre.
  const toD = (argNode: any, emitted: string): string =>
    opts.toDouble ? opts.toDouble(argNode, emitted) : ktAsDouble(argNode, emitted);
  const mapT = (iterNode: any, iterEmitted: string, fnEmitted: string): string =>
    opts.mapCast
      ? opts.mapCast(iterNode, iterEmitted, fnEmitted)
      : `${recv(ktIter(iterEmitted))}.map(${fnEmitted}).toMutableList()`;
  // Receptor de una llamada encadenada: sin paréntesis si es un identificador/acceso simple o ya viene envuelto.
  const recv = (e: string): string => (/^[\w.]+$/.test(e) || (e.startsWith('(') && unparen(e) !== e)) ? e : `(${e})`;
  // Envuelve expr en __sporkIter() si puede ser Any? (evita "unresolved
  // reference: map/filter/join/etc. on Any?").
  const ktIter = (expr: string): string =>
    (expr.startsWith('__sporkCall(') || expr.startsWith('__sporkProp(') ||
     expr.startsWith('__sporkIndex('))
      ? `__sporkIter(${expr})` : expr;
  const ktIterN = (expr: string): string => (!expr.startsWith('__sporkIter(') && (node.object ?? node.obj) && opts.isDynamic && opts.isDynamic(node.object ?? node.obj)) ? `__sporkIter(${expr})` : ktIter(expr);
  // Emite argNode como VALOR invocable. Si es un Identifier que resuelve a
  // una función de nivel superior (opts.isUserFunc), usa la forma "::nombre"
  // en vez del nombre suelto — ver el comentario de isUserFunc en
  // KtExprOpts. Para cualquier otro nodo (lambda literal, variable que ya
  // guarda un closure, ...) se deja la emisión normal vía recurse().
  const asFnRef = (argNode: any): string => {
    if (argNode && argNode.type === 'Identifier') {
      const nm = argNode.name ?? argNode.value;
      if (opts.isUserFunc && opts.isUserFunc(nm)) return `::${sanitizeKtId(nm)}`;
    }
    return recurse(argNode);
  };

  switch (node.type) {

    // ── Literales ─────────────────────────────────────────────────────────────

    case 'Literal': {
      const v = node.value ?? node.raw;
      if (v === 'null' || v === 'nil' || v === null || v === undefined) return 'null';
      if (v === 'true'  || v === true)  return 'true';
      if (v === 'false' || v === false) return 'false';
      if (typeof v === 'number') return String(v);
      if (typeof v === 'string') {
        // Literal i128/u128 con sufijo 'n' (lexer.ts: NUMBER + 'n' cuando
        // el dígito va seguido de 'n' sin más identificador detrás —
        // "1n", "123456789012345678901234567890n"). Sin este chequeo
        // caía más abajo al passthrough genérico de números y se
        // emitía LITERALMENTE "1n" en el .kt — ni siquiera es sintaxis
        // Kotlin válida ("unresolved reference 'n'", "literals must be
        // surrounded by whitespace"). Bug real (sum.spk): `n + 1n`.
        if (isBigIntLiteralValue(v)) return ktBigIntFromDigits(v.slice(0, -1));
        // El lexer entrega números como texto crudo sin comillas ("1", "3.5")
        // — solo un string real viene envuelto en comillas (' o ").
        if (!/^["']/.test(v)) return v;
        const inner = v.replace(/^["']|["']$/g, '');
        return `"${escapeKt(unescapeSpork(inner))}"`;
      }
      return String(v);
    }

    // ── Identificadores ───────────────────────────────────────────────────────

    case 'Identifier':
      // '_' como parámetro implícito de un bloque sin |x| declarado (p. ej.
      // "each -> { print(_) }") — Kotlin ya tiene 'it' para esto exactamente,
      // así que no hace falta envolver nada (a diferencia de Rust, que
      // sintetiza su propia variable __spork_item): basta con traducir el
      // nombre. Ver emitter_rs.ts, case 'Identifier' (n.name === '_').
      if ((node.name ?? node.value) === '_') return 'it';
      // Constantes matemáticas — llegan como Identifier suelto (PI, no
      // PI()), así que no pasan por el switch de Call de más abajo. Mismo
      // grupo que ya existe en el target C# (ver emitter_cs.ts, CONSTS).
      {
        const KT_CONSTS: Record<string, string> = {
          PI: 'Math.PI', TAU: '(Math.PI * 2)', E: 'Math.E',
          INF: 'Double.POSITIVE_INFINITY', NAN: 'Double.NaN',
          __main__: 'true',   // el script se ejecuta directamente → `if __main__ { … }` siempre entra
        };
        const constName = node.name ?? node.value;
        if (KT_CONSTS[constName]) return KT_CONSTS[constName];
      }
      {
        // Referencia suelta a un nombre de función (sin llamarla, p. ej.
        // "return segunda_llamada" para devolverla como valor) — antes esto
        // SIEMPRE caía al nombre a secas, que Kotlin no acepta como
        // referencia invocable sin el prefijo ::. El helper asFnRef de
        // arriba ya resuelve esto bien, pero solo se usa en sitios
        // puntuales (argumento de función de orden superior); el case
        // 'Identifier' genérico nunca consultaba isUserFunc. Bug real con
        // pru.spk (return de una función anidada).
        const idName = node.name ?? node.value ?? '_';
        if (opts.isUserFunc && opts.isUserFunc(idName)) {
          const _ref = `::${sanitizeKtId(idName)}`;
          return (opts.wrapFnValue && opts.wrapFnValue(idName, _ref)) ?? _ref;
        }
        return sanitizeKtId(idName);
      }

    // ── Strings interpolados ──────────────────────────────────────────────────

    case 'InterpolatedString': {
      const parts: string[] = (node.spans ?? []).map((span: any) => {
        if (span.kind === 'text')
          // El parser deja el '#' de #{...} al final del span de texto — quitarlo
          return escapeKt(unescapeSpork(String(span.raw ?? '').replace(/#$/, '')));
        if (isIndexNode(span.node) || (opts.isNilVar && opts.isNilVar(span.node))) span.node.__tol = true;
        const expr = recurse(span.node);
        // un decimal entero (5.0) se muestra como en JS: 5
        const sty: string = span.node?.__ty ?? '';
        if (sty === 'float' || sty === 'num') return `\${__pdNumStr(${expr})}`;
        // siempre con llaves: "$name_x" se leería como la variable `name_x`
        return `\${${expr}}`;
      });
      return `"${parts.join('')}"`;
    }

    // ── Operadores binarios ───────────────────────────────────────────────────

    case 'BinaryOp': {
      const l = recurse(node.left);
      const r = recurse(node.right);
      switch (node.op) {
        case '**':     return `Math.pow(${toD(node.left, l)}, ${toD(node.right, r)})`;
        case '//':     return `(${l}) / (${r})`;
        case 'and':    return `(${ktChild(l, node.left, 'and', true)} && ${ktChild(r, node.right, 'and', false)})`;
        case 'or':     return `(${ktChild(l, node.left, 'or', true)} || ${ktChild(r, node.right, 'or', false)})`;
        case 'strcat': return `"\${${l}}\${${r}}"`;
        case 'in':     return `(${r}).contains(${l})`;
        case 'not in': return `!(${r}).contains(${l})`;
        case 'is':     return `(${l} is ${r})`;
        case '??':     return `(${l} ?: ${r})`;
        default:       return `(${ktChild(l, node.left, node.op, true)} ${node.op} ${ktChild(r, node.right, node.op, false)})`;
      }
    }

    // ── Operadores unarios ────────────────────────────────────────────────────

    case 'UnaryOp': {
      const operand = recurse(node.operand ?? node.argument);
      const opD = !!(opts.isDynamic && opts.isDynamic(node.operand ?? node.argument));
      if (node.op === 'not' || node.op === '!') return opD ? `!__sporkTruthy(${operand})` : `!${operand}`;
      if (node.op === 'neg' || node.op === '-')  return opD ? `sporkMul(-1, ${operand})` : `-${operand}`;
      return `${node.op}${operand}`;
    }

    case 'PostfixOp': {
      // El objetivo de i++/i-- llega anidado en node.argument.name (así lo
      // usa emitter_rs.ts: (n.argument as any).name), NO en node.operand/
      // node.expr — mi primer intento apuntaba a esos campos (y a node.name/
      // node.target, por el patrón de Assign) y ninguno existía: recurse()
      // sobre undefined caía en el default y devolvía "null" (bug 1,
      // "null++"); luego sanitizeKtId('') devolvía '' (bug 2, "++" solo).
      // Bug detectado con pru.spk (i++ dentro de un while).
      const varName = sanitizeKtId(node.argument?.name ?? node.name ?? node.target ?? node.operand?.name ?? node.expr?.name ?? '');
      return `${varName}${node.op}`;
    }

    case 'PrefixIncDec': {
      const varName = sanitizeKtId(node.argument?.name ?? node.name ?? node.target ?? node.operand?.name ?? node.expr?.name ?? '');
      return `${node.op}${varName}`;
    }

    // ── Asignaciones ─────────────────────────────────────────────────────────

    case 'Assign': {
      const varName = sanitizeKtId(node.name ?? node.target ?? '');
      const val = recurse(node.value);
      const op  = node.op ?? '=';
      return `${varName} ${op} ${val}`;
    }

    case 'CompoundAssign': {
      const varName = sanitizeKtId(node.name ?? node.target ?? '');
      const val = recurse(node.value);
      return ktCompoundAssign(varName, node.op ?? '+=', val);
    }

    case 'AugAssign': {
      const n = sanitizeKtId(node.name);
      const v = recurse(node.value);
      const baseOp = node.op.replace('=', '').trim();
      return `${n} = (${n}) ${baseOp} (${v})`;
    }

    case 'PropAssign': {
      const obj  = recurse(node.object ?? node.obj);
      const prop = sanitizeKtId(node.property ?? node.prop ?? node.name ?? '');
      const val  = recurse(node.value);
      return `${obj}.${prop} = ${val}`;
    }

    case 'IndexAssign': {
      const obj = recurse(node.object ?? node.obj);
      const idx = recurse(node.index ?? node.key);
      const val = recurse(node.value);
      return `${obj}[${idx}] = ${val}`;
    }

    // ── Ternario / if-expresión ───────────────────────────────────────────────

    case 'Ternary':
    case 'IfExpr': {
      const test_ = recurse(node.test ?? node.condition);
      let then_ = recurse(node.consequent ?? node.then);
      let else_ = recurse(node.alternate ?? node.else_);
      // `c ? read_json(f) : []`: read_json/from_json devuelven Any?; con un literal array/hash en la otra rama se castea al tipo del literal,
      // si no la variable queda como Any? y luego no se puede hacer push/size sobre ella.
      const jsonCall = (x: any) => x?.type === 'Call' && !x.isMethod && (x.name === 'read_json' || x.name === 'from_json');
      const litKt = (x: any) => x?.type === 'ArrayLiteral' ? 'MutableList<Any?>' : x?.type === 'HashLiteral' ? 'MutableMap<String, Any?>' : null;
      const tn = node.consequent ?? node.then, en = node.alternate ?? node.else_;
      if (jsonCall(tn) && litKt(en)) then_ = `(${then_} as ${litKt(en)})`;
      else if (jsonCall(en) && litKt(tn)) else_ = `(${else_} as ${litKt(tn)})`;
      { const tn0 = node.test ?? node.condition; const tD = !!(opts.isDynamic && opts.isDynamic(tn0));
        if (tD) return `(if (__sporkTruthy(${unparen(test_)})) ${then_} else ${else_})`; }
      return `(if (${unparen(test_)}) ${then_} else ${else_})`;
    }

    // ── Llamadas a funciones / métodos ────────────────────────────────────────

    case 'Call': {
      const argsArr  = (node.args ?? []);

      // Math.max(...) / Math.floor(...) al estilo JS → función de stdlib de Spork equivalente
      if (node.isMethod && node.name) {
        const mo = node.object ?? node.obj;
        if ((mo?.type === 'Identifier' || mo?.type === 'Name') && (mo.name ?? mo.id) === 'Math') {
          const MAPM: Record<string, string> = { sqrt: 'sqrt', floor: 'floor', ceil: 'ceil', round: 'round', abs: 'abs', min: 'min', max: 'max', sin: 'sin', cos: 'cos', tan: 'tan', asin: 'asin', acos: 'acos', atan: 'atan', atan2: 'atan2', sinh: 'sinh', cosh: 'cosh', tanh: 'tanh', exp: 'exp', log: 'log', log10: 'log10', log2: 'log2', pow: 'pow', cbrt: 'cbrt', trunc: 'truncate', sign: 'sign', random: 'random' };
          const fn = MAPM[node.name];
          if (fn) return recurse({ ...node, name: fn, isMethod: false, object: undefined, obj: undefined });
        }
      }

      // Spread (*args/...args) contra una función de USUARIO de aridad
      // FIJA (sin parámetro vararg) — ver tryExpandFixedAritySpread.
      // Tiene que resolverse ANTES del `args = argsArr.map(recurse)...`
      // genérico de abajo, que emitiría siempre `*expr.toTypedArray()`
      // sin importar si la función destino acepta vararg o no.
      if (node.name && !node.isMethod && opts.fnArity && opts.isVariadicFunc) {
        const arity = opts.fnArity(node.name);
        if (arity != null && !opts.isVariadicFunc(node.name)) {
          const expanded = tryExpandFixedAritySpread(sanitizeKtId(node.name), argsArr, arity, recurse);
          if (expanded != null) return expanded;
        }
      }

      // Constructor de struct con un argumento de colección VACÍA — ver
      // el comentario largo de structFieldKtType (KtExprOpts) y de
      // emptyCollectionKind/emitTypedEmptyCollection arriba. Tiene que
      // resolverse ANTES del `args = argsArr.map(recurse)...` genérico
      // de abajo, que emitiría siempre mutableListOf<Any?>()/
      // mutableMapOf<Any?, Any?>() para cualquier colección vacía sin
      // mirar el tipo del parámetro destino.
      if (node.name && !node.isMethod && opts.structFieldKtType) {
        let sawEmptyCollection = false;
        const typedArgs = argsArr.map((a: any, i: number) => {
          const kind = emptyCollectionKind(a);
          if (!kind) return null;
          const fieldType = opts.structFieldKtType!(node.name, i);
          if (!fieldType) return null;
          sawEmptyCollection = true;
          return emitTypedEmptyCollection(fieldType);
        });
        if (sawEmptyCollection) {
          const finalArgs = argsArr.map((a: any, i: number) => typedArgs[i] ?? recurse(a)).join(', ');
          return `${sanitizeKtId(node.name)}(${finalArgs})`;
        }
      }

      const args     = argsArr.map((a: any) => recurse(a)).join(', ');

      // Callee arbitrario: hola()(), arr[0](), (-> x)(y), etc. — igual que
      // ya resuelve emitCall en emitter_rs.ts (if (!n.name && n.callee)).
      // Antes, al no haber node.name, el fallback final de este case
      // ("Función no reconocida", más abajo) hacía
      // sanitizeKtId(node.name ?? node.callee ?? 'call') — pero node.callee
      // es un NODO, no un string, así que sanitizeKtId (que espera un
      // string) fallaba silenciosamente y el resultado quedaba vacío:
      // hola()() se emitía como "()" a secas. Bug real con pru.spk.
      // OJO: no basta con "(${calleeCode})(${args})" — hola() devuelve
      // Any? (tipo estático), y Kotlin exige un tipo función conocido
      // (FunctionN/() -> R) para la sintaxis de invocación directa, aunque
      // en runtime el valor sí sea invocable (p. ej. ::segunda_llamada).
      // __sporkCall (emitter_kt.ts, KT_SPORK_CALL_RUNTIME) hace el cast
      // dinámico según la aridad real de args, igual que spork_call(&v,
      // args) centraliza esto en Rust.
      if (!node.name && node.callee) {
        const calleeCode = recurse(node.callee);
        return `__sporkCall(${calleeCode}, listOf<Any?>(${args}))`;
      }

      // variable local dinámica (Any?) que guarda una función: acc = make_acc(10); acc(5) → __sporkCall(acc, listOf(5))
      if (!node.isMethod && node.name && opts.isDynamic && !(opts.isUserFunc && opts.isUserFunc(node.name)) && opts.isDynamic({ type: 'Identifier', name: node.name })) {
        opts.markUsed?.('call');
        return `__sporkCall(${sanitizeKtId(node.name)}, listOf<Any?>(${args}))`;
      }

      // ── Funciones stdlib Spork → Kotlin ────────────────────────────────────
      if (!node.isMethod) {
        const a = (i: number) => recurse(argsArr[i]);
        switch (node.name) {
          // I/O
          // print(a, b, c) con varios argumentos POSICIONALES: Kotlin's
          // println()/print() solo aceptan uno — hay que unirlos primero.
          // El propio .spk de prueba confirma que la unión es con UN
          // espacio: pone a propósito dos espacios en el string
          // interpolado ("The area is  #{area}") para que el resultado
          // coincida exactamente con la versión de argumentos sueltos
          // ("The area is " + " " + area) — estilo print() de Python.
          case 'print': case 'println': case 'p': case 'puts': {
            // print(x, end=",") — terminador real, como en Python: si
            // es la última instrucción del programa, el valor de 'end'
            // queda pegado al final SIN salto de línea (justo lo que
            // reemplaza) — eso no es un bug, 'end' sin ningún efecto
            // real sí lo sería. Alineado con emitter_core.ts (Bun):
            // busca un HashLiteral en cualquier posición de argsArr
            // cuya clave sea 'end', y usa su valor como terminador en
            // vez del salto de línea de println.
            const endIdx = argsArr.findIndex((a: any) => extractEndKwarg(a) !== null);
            if (endIdx !== -1) {
              const endNode = extractEndKwarg(argsArr[endIdx]);
              const posArgs = argsArr.filter((_: any, i: number) => i !== endIdx);
              const joined = posArgs.length > 1
                ? `listOf(${posArgs.map((x: any) => recurse(x)).join(', ')}).joinToString(" ")`
                : posArgs.length === 1
                  ? (isAlwaysStringKt(posArgs[0]) ? recurse(posArgs[0]) : `(${recurse(posArgs[0])}).toString()`)
                  : `""`;
              return `print(${joined} + (${recurse(endNode)}))`;
            }
            const showArg = (n: any) => {
              const t: string = n?.__ty ?? '';
              if (isIndexNode(n) || (opts.isNilVar && opts.isNilVar(n))) { n.__tol = true; return `__pdShow(${recurse(n)})`; }
              if (n?.type === 'BinaryOp' && (n.op === '/' || n.op === '**')) return `__pdShow(${recurse(n)})`;   // resultado Double aunque el comprobador diga int: 10/5 → 2, no 2.0
              if (isAlwaysStringKt(n) || t === 'str' || t === 'int' || t === 'bool') return recurse(n);
              return `__pdShow(${recurse(n)})`;
            };
            return argsArr.length > 1
              ? `println(listOf(${argsArr.map(showArg).join(', ')}).joinToString(" "))`
              : `println(${argsArr.length === 1 ? showArg(argsArr[0]) : args})`;
          }
          // write es el alias (estilo IO#write de Ruby) de printn —
          // imprime sin salto de línea. No estaba ni en este switch ni
          // en KT_PRELUDE_FUNCS: caía al fallback "unresolved
          // reference 'write'". Bug real (uno.spk):
          // `for i in range(5) { write("#{i}") }`.
          case 'printn':
          case 'write':
            return argsArr.length > 1
              ? `print(listOf(${args}).joinToString(" "))`
              : `print(${args})`;
          case 'print_err':  return `System.err.println(${args})`;
          case 'read_line':  return `(readlnOrNull() ?: "")`;
          case 'input': {
            const prompt = argsArr[0] ? `print(${a(0)}); ` : '';
            return `run { ${prompt}readlnOrNull() ?: "" }`;
          }
          // Conversión de tipos
          case 'str': case 'to_string': return `(${a(0)}).toString()`;
          case 'int': case 'parse_int': return (opts.isDynamic && opts.isDynamic(argsArr[0])) ? `__pd_num(${a(0)}).toInt()` : `(${a(0)}).toInt()`;
          case 'float': case 'parse_float': return (opts.isDynamic && opts.isDynamic(argsArr[0])) ? `__pd_num(${a(0)})` : `(${a(0)}).toDouble()`;
          case 'bigint': return `(${a(0)}).toBigInteger()`;
          case 'bool':
            return `__pdTruthy(${a(0)})`;
          // Longitud
          // __o se tipa explícitamente como Any?: si se deja sin anotar,
          // Kotlin infiere su tipo del propio argumento (p. ej. List<String>
          // cuando viene de keys()/h.keys.toList()) y entonces puede probar
          // en compilación que `__o is String` es imposible — warning
          // "check for instance is always 'false'" (y error directo desde
          // Kotlin 2.4, según el propio mensaje). Forzando Any? el chequeo
          // vuelve a ser uno de runtime legítimo, porque len/length tiene
          // que servir tanto para strings como para colecciones según lo
          // que le llegue en cada llamada.
          // (${a(0)}) as Collection<*> reventaba en runtime con
          // ClassCastException para un IntRange/LongRange/CharRange (1
          // until 11, etc.): esos SOLO implementan Iterable<T>, NO
          // Collection<T> — no tienen .size, por eso el cast fallaba en
          // vez de dar un error de compilación. Se prueba primero
          // Collection (size O(1)) y, si no, se cae a Iterable (.count(),
          // que sí cubre ranges, iterando). Bug real con range_ops.spk.
          case 'len': {
            const lty: string = (argsArr[0] as any)?.__ty ?? '';
            if (!(opts.isDynamic && opts.isDynamic(argsArr[0]))) {
              if (lty === 'str') return `(${a(0)}).length`;
              if (lty.startsWith('arr:') || lty.startsWith('hash:')) return `(${a(0)}).size`;
            }
            return `run { val __o: Any? = (${a(0)}); when (__o) { is String -> __o.length; is Collection<*> -> __o.size; is Iterable<*> -> __o.count(); else -> 0 } }`;
          }
          // Rango
          case 'range': {
            if (argsArr.length === 1) return `(0 until ${a(0)})`;
            if (argsArr.length === 2) return `(${a(0)} until ${a(1)})`;
            if (argsArr[2]?.type === 'Literal' && /^\d+$/.test(String(argsArr[2].value ?? '')) && Number(argsArr[2].value) > 0) return `(${a(0)} until ${a(1)} step ${a(2)})`;
            return `__pdRange(${a(0)}, ${a(1)}, ${a(2)})`;
          }
          // Matemáticas
          case 'abs':   return `Math.abs(${argsArr.some((x: any) => opts.isDynamic && opts.isDynamic(x)) ? toD(argsArr[0], a(0)) : args})`;
          case 'min':   return (argsArr.some((x: any) => opts.isDynamic && opts.isDynamic(x)) || (argsArr.length > 1 && argsArr.some((x: any) => (x?.type === 'Literal' && /^-?\d+\.\d/.test(String(x.value))) || (x?.type === 'Call' && ['min','max','abs','sqrt','pow','sin','cos','tan','atan','atan2','exp','log'].includes(x.name)) ))) ? `minOf(${argsArr.map((x: any, i: number) => toD(x, a(i))).join(', ')})` : `minOf(${args})`;
          case 'max':   return (argsArr.some((x: any) => opts.isDynamic && opts.isDynamic(x)) || (argsArr.length > 1 && argsArr.some((x: any) => (x?.type === 'Literal' && /^-?\d+\.\d/.test(String(x.value))) || (x?.type === 'Call' && ['min','max','abs','sqrt','pow','sin','cos','tan','atan','atan2','exp','log'].includes(x.name)) ))) ? `maxOf(${argsArr.map((x: any, i: number) => toD(x, a(i))).join(', ')})` : `maxOf(${args})`;
          case 'sqrt':  return `Math.sqrt(${toD(argsArr[0], a(0))})`;
          case 'floor': return `Math.floor(${toD(argsArr[0], a(0))}).toInt()`;
          case 'ceil':  return `Math.ceil(${toD(argsArr[0], a(0))}).toInt()`;
          // round(x) redondea al entero más cercano (Int). round(x, d) —
          // segunda forma, d = número de decimales — antes se colaba por
          // este mismo case ignorando el segundo argumento en silencio
          // (round(3.567, 2) daba 4 en vez de 3.57); ahora se detecta
          // argsArr.length y se calcula round(x*10^d)/10^d envuelto en
          // run{} para no evaluar d dos veces. Devuelve Double, igual que
          // sqrt/pow arriba — coherente con que round(x) de un solo
          // argumento sea el único caso de este grupo que da Int.
          case 'round':
            if (argsArr.length >= 2) {
              return `run {
                val __f = Math.pow(10.0, ${toD(argsArr[1], a(1))})
                Math.round(${toD(argsArr[0], a(0))} * __f) / __f
              }`;
            }
            return `Math.round(${toD(argsArr[0], a(0))}).toInt()`;
          // Trigonometría / logaritmos — mismo grupo que ya existe en el
          // target C# (Math.Sin, Math.Log2, ...; ver emitter_cs.ts) pero
          // que nunca se portó aquí. java.lang.Math, no kotlin.math, para
          // seguir el mismo estilo "totalmente cualificado, sin imports"
          // que ya usan sqrt/floor/ceil/round arriba.
          case 'sin':   return `Math.sin(${toD(argsArr[0], a(0))})`;
          case 'cos':   return `Math.cos(${toD(argsArr[0], a(0))})`;
          case 'tan':   return `Math.tan(${toD(argsArr[0], a(0))})`;
          case 'asin':  return `Math.asin(${toD(argsArr[0], a(0))})`;
          case 'acos':  return `Math.acos(${toD(argsArr[0], a(0))})`;
          case 'atan':  return `Math.atan(${toD(argsArr[0], a(0))})`;
          case 'atan2': return `Math.atan2(${toD(argsArr[0], a(0))}, ${toD(argsArr[1], a(1))})`;
          case 'sinh':  return `Math.sinh(${toD(argsArr[0], a(0))})`;
          case 'cosh':  return `Math.cosh(${toD(argsArr[0], a(0))})`;
          case 'tanh':  return `Math.tanh(${toD(argsArr[0], a(0))})`;
          case 'exp':   return `Math.exp(${toD(argsArr[0], a(0))})`;
          case 'log':   return `Math.log(${toD(argsArr[0], a(0))})`;
          case 'log10': return `Math.log10(${toD(argsArr[0], a(0))})`;
          // java.lang.Math no tiene log2 — a diferencia de log/log10, hay
          // que montarlo a mano con el cambio de base.
          case 'log2':  return `(Math.log(${toD(argsArr[0], a(0))}) / Math.log(2.0))`;
          // pow(a, b) — mismo cálculo que ya usa el operador '**' (ver el
          // override de BinaryOp en emitter_kt.ts): Math.pow siempre
          // devuelve Double. OJO: a diferencia de C#, donde
          // double.ToString() de un número entero no muestra ".0",
          // Kotlin SÍ lo muestra (1024.0, no 1024) — si algún EXPECT
          // esperaba "1024" en vez de "1024.0" es por esta diferencia de
          // plataforma, no un bug de esta función.
          case 'pow':   return `Math.pow(${toD(argsArr[0], a(0))}, ${toD(argsArr[1], a(1))})`;
          // clamp(x, lo, hi) — Kotlin ya tiene coerceIn para esto, nativo
          // y sin boxear nada mientras x/lo/hi sean todos del mismo tipo
          // numérico comparable (mismo criterio ya asumido por abs/min/max
          // arriba: no hay ruta dinámica aquí).
          case 'clamp': return `(${a(0)}).coerceIn(${a(1)}, ${a(2)})`;
          // is_prime(n) — sin runtime propio: criba por división hasta
          // sqrt(n), que es lo mínimo necesario y evita arrastrar una
          // función aparte solo para esto. Envuelto en run{} para que siga
          // siendo una única expresión Kotlin válida en la posición de un
          // Call, igual que ya hacen 'input'/'download' en este archivo.
          case 'is_prime': return `run {
            val __n = (${a(0)})
            if (__n < 2) false else (2..Math.sqrt(__n.toDouble()).toInt()).none { __n % it == 0 }
          }`;
          // gcd(a, b) / lcm(a, b) — ya existían en el target Rust
          // (prelude.rs) pero nunca se portaron al target kt; Kotlin no
          // trae gcd/lcm nativo. Euclides clásico, run{} para quedar como
          // una sola expresión. Math.abs cubre operandos negativos.
          case 'gcd': return `run {
            var __a = Math.abs(${a(0)})
            var __b = Math.abs(${a(1)})
            while (__b != 0) { val __t = __b; __b = __a % __b; __a = __t }
            __a
          }`;
          // lcm reusa el mismo cálculo de gcd en línea (no hay forma de
          // "llamar" a otro case del switch desde aquí sin duplicarlo) —
          // __x/__y guardan los originales una sola vez para no evaluar
          // a(0)/a(1) dos veces si son expresiones con efectos.
          case 'lcm': return `run {
            val __x = (${a(0)}); val __y = (${a(1)})
            var __a = Math.abs(__x); var __b = Math.abs(__y)
            while (__b != 0) { val __t = __b; __b = __a % __b; __a = __t }
            if (__a == 0) 0 else Math.abs(__x * __y) / __a
          }`;
          // truncate(x) — trunca hacia cero (truncate(-3.9) == -3), a
          // diferencia de floor() que redondea hacia -∞ (floor(-3.9) ==
          // -4). .toInt() sobre un Double en Kotlin YA trunca hacia cero,
          // así que basta con la conversión directa, sin Math.floor/ceil.
          case 'truncate': return `(${toD(argsArr[0], a(0))}).toInt()`;
          // sign(x) — Math.signum da -1.0/0.0/1.0 como Double; .toInt()
          // lo deja consistente con floor/ceil/round/truncate de arriba.
          case 'sign': return `Math.signum(${toD(argsArr[0], a(0))}).toInt()`;
          // cbrt(x) — java.lang.Math.cbrt maneja negativos correctamente
          // (cbrt(-8) == -2); Math.pow(x, 1.0/3) daría NaN para x < 0, así
          // que no sirve el mismo truco que usa pow() arriba.
          case 'cbrt': return `Math.cbrt(${toD(argsArr[0], a(0))})`;
          // deg_to_rad / rad_to_deg — java.lang.Math ya trae la conversión
          // hecha (toRadians/toDegrees), sin montar la fórmula a mano.
          case 'deg_to_rad': return `Math.toRadians(${toD(argsArr[0], a(0))})`;
          case 'rad_to_deg': return `Math.toDegrees(${toD(argsArr[0], a(0))})`;
          // divmod(a, b) → [cociente, resto], indexable con resultado[0]/
          // resultado[1] (List.get vía operador [] de Kotlin). División y
          // resto truncados hacia cero, igual que '/' y '%' nativos de
          // Kotlin sobre Int — mismo criterio que ya usa el target Rust.
          // run{} con locales para no evaluar a(0)/a(1) dos veces.
          case 'divmod': return `run {
            val __a = (${a(0)}); val __b = (${a(1)})
            listOf(__a / __b, __a % __b)
          }`;
          // array(iterable) — materializa un Range/Iterable (p. ej. el de
          // range()) en una lista real. mismo .toMutableList() que ya usan
          // split/ListComp/etc. en este archivo para mantener el estilo.
          case 'array': return `(${a(0)}).toMutableList()`;
          case 'random': {
            if (!argsArr.length) return `Math.random()`;
            if (argsArr.length === 1) return `(Math.random() * ${a(0)}).toInt()`;
            return `((${a(0)}) + (Math.random() * ((${a(1)}) - (${a(0)}))).toInt())`;
          }
          case 'rand':
          case 'random_int': {
            // Faltaba la forma de CERO argumentos (rand()) — a
            // diferencia de 'random' (tres ramas arriba: 0/1/2 args),
            // aquí solo había if para 1 argumento y el resto caía
            // directo al cuerpo de 2 argumentos sin comprobar que
            // existieran. rand() con argsArr vacío hacía a(0)=a(1)=
            // recurse(undefined), que emitExprKt devuelve literalmente
            // como el string "null" — de ahí
            // "var a = ((null) + (Math.random() * ((null) - (null))).toInt())"
            // y el "operator call is prohibited on a nullable receiver
            // of type 'Nothing?'" de kotlinc. Bug real
            // (test4_rand_forms.spk, que prueba las tres formas de
            // llamada: rand(), rand(n), rand(min,max)).
            if (!argsArr.length) return `Math.random()`;
            if (argsArr.length === 1) return `(Math.random() * ${a(0)}).toInt()`;
            return `((${a(0)}) + (Math.random() * ((${a(1)}) - (${a(0)}))).toInt())`;
          }
          // Strings
          // Confirmado en emitter_rs.ts: upcase/downcase son los
          // nombres CANÓNICOS del prelude (spork_upcase/spork_downcase,
          // estilo Ruby), con to_upper/to_lower como alias adicionales
          // ahí mismo — ninguno de los cuatro había llegado al target
          // kt, solo upper/lower (que sí existen aquí, a diferencia de
          // Rust). Mismo patrón que exitp/exit.
          case 'upper': case 'upcase': case 'to_upper':   return `${(opts.isDynamic && opts.isDynamic(argsArr[0])) ? `(${a(0)}).toString()` : `(${a(0)})`}.uppercase()`;
          case 'lower': case 'downcase': case 'to_lower': return `${(opts.isDynamic && opts.isDynamic(argsArr[0])) ? `(${a(0)}).toString()` : `(${a(0)})`}.lowercase()`;
          // strip es el alias Python/Ruby de trim — mismo cuerpo, sin
          // case propio caía al fallback "unresolved reference 'strip'"
          // (bug real visto con strings.spk).
          case 'trim': case 'strip': {
            const trimRecv = (opts.isDynamic && opts.isDynamic(argsArr[0])) ? `(${a(0)}).toString()` : `(${a(0)})`;
            return `${trimRecv}.trim()`;
          }
          case 'trim_start': return `(${a(0)}).trimStart()`;
          case 'trim_end':   return `(${a(0)}).trimEnd()`;
          case 'split': {
            // Sin separador: la semántica es "partir en caracteres". El
            // native .split("") de Kotlin NO da eso limpio — mete un ""
            // de más al principio y al final ("12".split("") ==
            // ["", "1", "2", ""]), que revienta más tarde en cualquier
            // .toInt() posterior con "NumberFormatException: For input
            // string \"\"" (justo lo que pasaba en numerico.spk: n =
            // input().split() | map -> { int(_) }). Iterar el propio
            // String con .map { it.toString() } da la lista de
            // caracteres limpia, sin esos huecos — un String ya es
            // Iterable<Char> en Kotlin, así que no hace falta
            // .toCharArray() de más. Con separador explícito (incluso
            // "" explícito) se mantiene el .split nativo de siempre.
            if (!argsArr[1]) return `(${a(0)}).map { it.toString() }.toMutableList()`;
            return `(${a(0)}).split(${a(1)}).toMutableList()`;
          }
          case 'replace': {
            const repRecv = (opts.isDynamic && opts.isDynamic(argsArr[0])) ? `(${a(0)}).toString()` : `(${a(0)})`;
            return `${repRecv}.replace(${a(1)}, ${a(2)})`;
          }
          // starts_q/ends_q/include_q son los alias con sufijo "_q"
          // (estilo predicado Ruby ?) de starts_with/ends_with/contains
          // — mismos tres bugs de "unresolved reference" que strip,
          // vistos en el mismo strings.spk.
          case 'starts_with': case 'starts_q': {
            const swRecv = (opts.isDynamic && opts.isDynamic(argsArr[0])) ? `(${a(0)}).toString()` : `(${a(0)})`;
            return `${swRecv}.startsWith(${a(1)})`;
          }
          case 'ends_with': case 'ends_q': {
            const ewRecv = (opts.isDynamic && opts.isDynamic(argsArr[0])) ? `(${a(0)}).toString()` : `(${a(0)})`;
            return `${ewRecv}.endsWith(${a(1)})`;
          }
          case 'contains': case 'include_q':   return (opts.isDynamic && opts.isDynamic(argsArr[0])) ? `__pdContains(${a(0)}, ${a(1)})` : `(${a(0)}).contains(${a(1)})`;
          case 'index_of':   return `(${a(0)}).indexOf(${a(1)})`;
          // gsub/sub/scan/match_q — estilo Ruby, sobre regex. Ninguno de
          // los cuatro tenía case aquí (ni en KT_PRELUDE_FUNCS): caían al
          // fallback final de 'Call' (sanitizeKtId(node.name)(args)), que
          // Kotlin compila literalmente como una llamada a una función
          // libre de ese nombre — inexistente, "unresolved reference" en
          // kotlinc. Bug real visto con string_advanced.spk.
          // gsub(str, patrón, reemplazo) — reemplaza TODAS las
          // coincidencias; Regex.replace(input, replacement) de Kotlin ya
          // hace exactamente eso.
          case 'gsub':       return `(Regex(${a(1)}).replace(${a(0)}, ${a(2)}))`;
          // sub(str, patrón, reemplazo) — solo la PRIMERA coincidencia;
          // Regex.replaceFirst(input, replacement) es la versión de
          // Kotlin de gsub con límite 1.
          case 'sub':        return `(Regex(${a(1)}).replaceFirst(${a(0)}, ${a(2)}))`;
          // scan(str, patrón) — todas las coincidencias como lista de
          // substrings (estilo Ruby String#scan sin grupos de captura).
          case 'scan':       return `(Regex(${a(1)}).findAll(${a(0)}).map { it.value }.toMutableList())`;
          // match_q(str, patrón) — true si el patrón aparece en
          // cualquier punto del string (no exige match completo, por eso
          // containsMatchIn y no matches()).
          case 'match_q':    return `(Regex(${a(1)}).containsMatchIn(${a(0)}))`;
          case 'char_at':    return `(${a(0)})[${a(1)}].toString()`;
          case 'pad_left':   return `(${a(0)}).padStart(${a(1)}, ${argsArr[2] ? `(${a(2)}).toString().first()` : "' '"})`;
          case 'pad_right':  return `(${a(0)}).padEnd(${a(1)}, ${argsArr[2] ? `(${a(2)}).toString().first()` : "' '"})`;
          case 'repeat_str': return `(${a(0)}).repeat(${a(1)})`;
          case 'chr':        return `(${a(0)}).toChar().toString()`;
          case 'ord':        return `(${a(0)})[0].code`;
          case 'format': {
            const rest = argsArr.slice(1).map((_: any, i: number) => a(i + 1)).join(', ');
            return rest ? `String.format(${a(0)}, ${rest})` : a(0);
          }
          // Listas
          case 'push':    return `${a(0)}.add(${a(1)})`;
          case 'pop':     return `${a(0)}.removeLast()`;
          case 'append':  return `(${a(0)}).add(${a(1)})`;
          case 'insert':  return `(${a(0)}).add(${a(1)}, ${a(2)})`;
          case 'remove':  return `(${a(0)}).remove(${a(1)})`;
          case 'keys':    return `${a(0)}.keys.toList()`;
          case 'values':  return `${a(0)}.values.toList()`;
          case 'items':   return `${a(0)}.entries.toList()`;
          case 'sort':
            return `run { val __tmp = (${a(0)}).toMutableList(); __tmp.sort(); __tmp }`;
          // sortedBy(selector) nativo exige que la clave sea Comparable —
          // compilaba bien mientras el selector devolviera algo con tipo
          // estático concreto, pero ahora que PropAccess (_.edad sobre un
          // hash) pasa SIEMPRE por __sporkProp (Any?, ver el case 'Prop'
          // de arriba), "sortedBy { __sporkProp(it, "edad") }" ya no
          // compila ("Any but Comparable<R> was expected"). sortedWith +
          // un Comparator<Any?> propio (mismo patrón ya usado en 'sorted'
          // más arriba: String compara lexicográfico, lo demás por
          // __sporkNum) evita depender de que Any? sea Comparable. El
          // selector se liga a un val con tipo explícito antes de
          // invocarlo a mano dentro del Comparator — mismo motivo que
          // min_by/max_by/sum_by de más abajo (invocar un lambda literal
          // sin ese val revienta con "an explicit type is required").
          case 'sort_by': return `run {
            val __sel: (Any?) -> Any? = ${a(1)}
            (${a(0)}).sortedWith(Comparator<Any?> { __x, __y ->
              val __kx = __sel(__x); val __ky = __sel(__y)
              if (__kx is String && __ky is String) __kx.compareTo(__ky) else __sporkNum(__kx).compareTo(__sporkNum(__ky))
            }).toMutableList()
          }`;
          case 'reverse':
            if (isAlwaysStringKt(argsArr[0]) || (argsArr[0] as any)?.__ty === 'str') return `(${a(0)}).reversed()`;   // reverse("abc") → "cba", no lista de chars
            return `run { val __tmp = (${a(0)}).toMutableList(); __tmp.reverse(); __tmp }`;
          // map(iterable, fn) — ver mapT()/opts.mapCast arriba: la forma
          // con cast a Any? solo se aplica cuando iterable es realmente
          // dinámico (lo decide emitter_kt.ts vía isDynamicExpr). Por
          // defecto (aquí, y en cualquier otro consumidor de
          // emitKtExprBase sin el hook) se usa la forma nativa simple,
          // que es la que necesita un fn literal inline como
          // `{ (it).toInt() }` para que Kotlin pueda tipar `it` — un
          // `as (Any?) -> Any?` alrededor de un lambda SIN NOMBRE (no
          // una variable ya tipada) no compila, "unresolved reference
          // 'it'", porque el cast no da contexto para elaborar el lambda.
          case 'map':     return mapT(argsArr[0], a(0), a(1));
          case 'filter':  return `${(opts.isDynamic && opts.isDynamic(argsArr[0])) ? `((${a(0)}) as Iterable<Any?>)` : `(${a(0)})`}.filter(${a(1)}).toMutableList()`;
          case 'find':    return `${(opts.isDynamic && opts.isDynamic(argsArr[0])) ? `((${a(0)}) as Iterable<Any?>)` : `(${a(0)})`}.find(${a(1)})`;
          // each(valor, bloque) — estilo Ruby: igual que tap, el bloque es
          // solo efecto secundario y SIEMPRE se devuelve el valor original;
          // forEach() nativo de Kotlin devuelve Unit, así que hay que
          // envolver y devolver ${a(0)} explícitamente (mismo patrón que
          // sort/reverse/tap de más abajo). Bug detectado con
          // prelude_pipeline.spk ("each orig" obtenía "kotlin.Unit").
          case 'each':    return `run { val __v = (${a(0)}); __v.forEach(${a(1)}); __v }`;
          case 'times':   return `repeat(${a(0)}, ${a(1)})`;
          // reduce/fold — bajo la filosofía "siempre dynamic" (ningún
          // parámetro de lambda/bloque sin anotar se tipa más concreto
          // que Any?), el cuerpo de operation SIEMPRE devuelve Any? (via
          // sporkAdd/etc. en cuanto hace cualquier aritmética). Pero
          // Kotlin infiere S/R SOLO desde el receptor y, para fold,
          // también desde `initial` — con una lista Iterable<Int> y sin
          // más pistas, los fija en Int por defecto, y entonces el
          // cuerpo (Any?) no encaja ("return type mismatch: expected
          // 'Int', actual 'Any?'"). A diferencia de map() (mapCast),
          // esto no depende de si el iterable de origen ya era
          // dinámico — el lambda/bloque de reduce SIEMPRE lo es bajo
          // esta filosofía, así que el cast va siempre, sin condición:
          // receptor a Iterable<Any?> (fija T=Any?, y con eso S=Any? es
          // la única solución natural para reduce), y en fold también
          // el valor inicial a Any? (fija R=Any?, ya que ahí Kotlin
          // infiere R desde `initial`, no solo desde T).
          case 'reduce': {
            const init = argsArr[2] ? a(2) : null;
            return init
              ? `(${a(0)} as Iterable<Any?>).fold(${init} as Any?, ${a(1)})`
              : `(${a(0)} as Iterable<Any?>).reduceOrNull(${a(1)})`;
          }
          // sum — igual que sum_by (ver su comentario más abajo): fold +
          // sporkAdd, NO sumOf{...}. La versión anterior hacía
          // ".sumOf { it as Number; it.toLong() }", que TRUNCABA cada
          // elemento a Long antes de sumar — con sum([0.1]*10) cada 0.1
          // truncaba a 0L, dando 0 en vez de ~1.0. sporkAdd suma de verdad
          // (preserva Int cuando ambos lados son Int, usa Double si no),
          // igual que ya hace sum_by correctamente. Bug real con pru.spk.
          case 'sum':     return `(${a(0)} as Iterable<Any?>).fold(0 as Any?) { __acc, __x -> sporkAdd(__acc, __x) }`;
          // Mismo motivo que 'len'/'length' (preventivo — mismo patrón, no
          // disparado todavía): ${a(0)}).size no compila para un
          // IntRange/LongRange/CharRange (no tienen .size, solo
          // Iterable). .count() sí vale para cualquier Iterable.
          case 'count':
            return argsArr.length > 1 ? `(${a(0)}).count(${a(1)})` : `(${a(0)} as Iterable<Any?>).count()`;
          case 'any': case 'any_q': return `(${a(0)}).any(${a(1)})`;
          case 'all': case 'all_q': return `(${a(0)}).all(${a(1)})`;
          case 'zip':
            return `(${a(0)}).zip(${a(1)}) { __a, __b -> mutableListOf<Any?>(__a, __b) }.toMutableList()`;
          // flatten() nativo de Kotlin solo aplana UN nivel — insuficiente
          // para algo con más de un nivel de anidación ([[1,2],[3,[4,5]]]
          // debe dar [1,2,3,4,5], no [1,2,3,[4,5]]). Confirmado con un
          // test real: compilaba bien con .flatten() pero el resultado
          // salía mal — bug silencioso, no un error de compilación.
          // __sporkFlattenDeep (KT_SPORK_PRELUDE_C_RUNTIME, misma función
          // que ya usa flat_map_deep) aplana recursivamente a cualquier
          // profundidad.
          case 'flat':
          case 'flatten': return `__sporkFlattenDeep(${a(0)}).toMutableList()`;
          // Mismo motivo que 'len' justo arriba (ClassCastException real
          // con IntRange — no implementa Collection, solo Iterable).
          case 'length':  return `run { val __o: Any? = (${a(0)}); when (__o) { is String -> __o.length; is Collection<*> -> __o.size; is Iterable<*> -> __o.count(); else -> 0 } }`;
          case 'chunk':
            return `(${a(0)}).chunked(${a(1)}).map { it.toMutableList() }.toMutableList()`;
          case 'rotate':
            return `run { val __l = (${a(0)}).toMutableList(); val __n = (${a(1)}); val __k = if (__l.isEmpty()) 0 else (((__n % __l.size) + __l.size) % __l.size); (__l.drop(__k) + __l.take(__k)).toMutableList() }`;
          // substring es el alias (mismo nombre que el método Kotlin,
          // casualmente) que usa Spork para slice() sobre strings —
          // misma firma (str, from) / (str, from, to), así que comparte
          // cuerpo entero con slice en vez de un case aparte. Bug real:
          // sin este alias caía al fallback "unresolved reference
          // 'substring'" (string.spk la llama suelta, no como método,
          // así que ni siquiera tocaba el .substring() nativo de
          // Kotlin que ya usa el fix de slice de abajo).
          case 'slice': case 'substring':
            // Bug real (string_advanced.spk): slice(s, 0, 4) con s un
            // String generaba `(s).subList(0, 4)` — subList es método de
            // List, String/CharSequence no lo tiene ("unresolved
            // reference 'subList'"). El caso de 1 índice (.drop) no
            // tiene este problema: CharSequence.drop(n) y List.drop(n)
            // existen ambos y devuelven el tipo correcto, así que ese
            // branch se deja igual. Para el de dos índices, se despacha
            // en runtime: substring(from, to) si es String, subList
            // si no.
            return argsArr[2]
              ? `run { val __o: Any? = (${a(0)}); if (__o is String) __o.substring(${a(1)}, ${a(2)}) else (__o as List<Any?>).subList(${a(1)}, ${a(2)}) }`
              : `(${a(0)}).drop(${a(1) ?? '0'})`;
          case 'first':   return `(${a(0)}).first()`;
          case 'last':    return `(${a(0)}).last()`;
          case 'take':    return `(${a(0)}).take(${a(1)}).toMutableList()`;
          case 'drop':    return `(${a(0)}).drop(${a(1)}).toMutableList()`;
          case 'unique':
          case 'uniq':
          case 'distinct': return `(${a(0)}).distinct().toMutableList()`;
          case 'flat_map': return `(${a(0)}).flatMap(${a(1)}).toMutableList()`;
          case 'join':
            { const jr = (opts.isDynamic && opts.isDynamic(argsArr[0])) ? `(${a(0)} as Iterable<Any?>)` : `(${a(0)})`;
              return argsArr.length === 1 ? `${jr}.joinToString("")` : `${jr}.joinToString(${a(1)})`; }
          // Dicts
          case 'has_key': case 'has_key_q': case 'has': return `(${a(0)}).containsKey(${a(1)})`;
          case 'delete':  return `(${a(0)}).remove(${a(1)})`;
          case 'get': {
            // Solo dispatch a prelude getOrDefault cuando hay al menos 2 args
            // (dict + key). Con 0 args es una llamada a método normal (.get())
            // que NO debe resolverse aquí.
            if (argsArr.length < 2) break;
            const def = argsArr[2] ? a(2) : 'null';
            return `(${a(0)}).getOrDefault(${a(1)}, ${def})`;
          }
          // select_keys(h, k1, k2, ...) — nuevo hash solo con esas claves.
          // Spork pasa las claves como argumentos sueltos (no una lista),
          // así que se recogen todas menos la primera (el propio hash).
          case 'select_keys': {
            const wanted = argsArr.slice(1).map((_: any, i: number) => a(i + 1)).join(', ');
            const wantedSet = (argsArr.length === 2 && argsArr[1]?.type === 'ArrayLiteral') ? a(1) : `listOf(${wanted})`;
            return `(${a(0)}).filterKeys { it in ${wantedSet} }.toMutableMap()`;
          }
          // reject_keys(h, k1, k2, ...) — complementario: todo EXCEPTO esas claves.
          case 'reject_keys': {
            const unwanted = argsArr.slice(1).map((_: any, i: number) => a(i + 1)).join(', ');
            const unwantedSet = (argsArr.length === 2 && argsArr[1]?.type === 'ArrayLiteral') ? a(1) : `listOf(${unwanted})`;
            return `(${a(0)}).filterKeys { it !in ${unwantedSet} }.toMutableMap()`;
          }
          // map_values(h, ->(v){...}) — mismas claves, valores transformados.
          // NO vale invocar el lambda ya emitido como "(​{ v -> ... })(it.value)":
          // un lambda literal sin contexto de tipo no permite que Kotlin
          // infiera el tipo de `v` ni el de retorno ("cannot infer type
          // for type parameter 'R'/'V'", "explicit type required on a
          // value parameter" — exactamente el error que daba esto). La
          // forma que SÍ compila es colar el parámetro y el cuerpo del
          // lambda original directamente como el lambda de mapValues,
          // usando la desestructuración de Map.Entry que Kotlin soporta
          // de fábrica: `{ (_, v) -> ... }` — así el tipo de `v` (y el de
          // retorno) se infieren del propio Map<K,V> de mapValues, que es
          // justo el contexto que faltaba.
          case 'map_values': {
            const lambdaNode = argsArr[1];
            if (lambdaNode && lambdaNode.type === 'Lambda') {
              const p0 = (lambdaNode.params ?? [])[0];
              const pName = sanitizeKtId(typeof p0 === 'string' ? p0 : (p0?.name ?? p0) ?? 'it');
              let bodyNodes: any[] = lambdaNode.body ?? [];
              // Mismo "destape" de un `return` final que ya hace el case
              // 'Lambda' de arriba — un lambda Kotlin no admite `return`
              // sin etiqueta.
              if (bodyNodes.length && bodyNodes[bodyNodes.length - 1]?.type === 'Return') {
                const last = bodyNodes[bodyNodes.length - 1];
                bodyNodes = [...bodyNodes.slice(0, -1), last.value ?? { type: 'Literal', value: 'Unit' }];
              }
              const bodyStr = stmts ? stmts(bodyNodes) : bodyNodes.map(recurse).filter(Boolean).join('; ');
              return `(${a(0)}).mapValues { (_, ${pName}) -> ${bodyStr} }.toMutableMap()`;
            }
            // Fallback si el segundo argumento no es un lambda literal
            // (p. ej. el nombre de una función ya definida) — ahí sí hay
            // que invocarlo, pero esa función tiene tipo conocido, así
            // que la inferencia no se rompe igual.
            return `(${a(0)}).mapValues { __e -> (${a(1)})(__e.value) }.toMutableMap()`;
          }
          // merge(h1, h2) — h2 gana en claves repetidas. El operador '+'
          // de Map en Kotlin ya tiene exactamente esa semántica (el de la
          // derecha sobrescribe).
          case 'merge':
            return `((${a(0)}) + (${a(1)})).toMutableMap()`;
          // Misc
          case 'type_of': case 'typeof':
            // Devuelve nombres de tipo Spork ("hash","array","string","number","bool")
            // NO el simpleName de Kotlin ("LinkedHashMap","ArrayList"…) — para que
            // type_of(x) == "hash" funcione igual en todos los targets.
            return `(when (val __tv = (${a(0)})) { null -> "null"; is Map<*, *> -> "hash"; is MutableList<*>, is List<*> -> "array"; is String -> "string"; is Boolean -> "bool"; is Int, is Long, is Double, is Float -> "number"; else -> (__tv::class.simpleName ?: "object") })`;
          // sleep(ms): milisegundos, igual que Rust y JS (antes *1000 = segundos, lo que
          // dejaba el bucle de spkui.run() durmiendo 15 s por vuelta).
          case 'sleep':   return `Thread.sleep((${a(0)}).toLong())`;
          case 'assert': {
            const msg = argsArr[1] ? a(1) : '"Assertion failed"';
            return `check(${a(0)}) { ${msg} }`;
          }
          case 'panic': case 'error': case 'raise': return `throw SporkError(${args})`;
          // exitp es alias de exit — así están definidos ambos en el
          // target Rust (emitter_rs.ts: exitp y exit son literalmente el
          // mismo código, std::process::exit(...)), pero nunca se portó
          // ninguno de los dos nombres a kt hasta ahora; exit() sí
          // existía, exitp() no — de ahí el "unresolved reference
          // 'exitp'" aunque Rust/Bun compilaran bien con la misma línea.
          case 'exit': case 'exitp': return `kotlin.system.exitProcess(${args || '0'})`;
          case 'now':     return `System.currentTimeMillis()`;
          // Tiempo — mismo grupo que ya existe en el target C# (SporkHour,
          // SporkMinute, SporkYear, ...; ver emitter_cs.ts) pero que nunca
          // se portó aquí; solo now()/sleep() habían llegado a Kotlin.
          // java.time.LocalDateTime.now() da hora/fecha del reloj del
          // sistema sin dependencias externas, igual de "sin deps" que el
          // resto del runtime de este archivo.
          case 'year':      return `java.time.LocalDateTime.now().year`;
          case 'month':     return `java.time.LocalDateTime.now().monthValue`;
          case 'day':       return `java.time.LocalDateTime.now().dayOfMonth`;
          case 'hour':      return `java.time.LocalDateTime.now().hour`;
          case 'minute':    return `java.time.LocalDateTime.now().minute`;
          case 'second':    return `java.time.LocalDateTime.now().second`;
          case 'date':      return `java.time.LocalDate.now().toString()`;
          case 'time':      return `java.time.LocalTime.now().toString()`;
          // timestamp = now() pero en SEGUNDOS, no milisegundos — distinto
          // de 'now' a propósito, igual que en el target C#.
          case 'timestamp': return `(System.currentTimeMillis() / 1000)`;
          case 'env':     return `(System.getenv(${a(0)}) ?: "")`;
          case 'read_file': return `java.io.File(${a(0)}).readText()`;
          case 'write_file': return `java.io.File(${a(0)}).writeText(${a(1)})`;
          // http_get delega en la función privada http_get() de KT_SPORK_OS_RUNTIME
          // (inyectada cuando usesSporkOs=true) que sigue redirecciones 301/302
          // entre HTTP y HTTPS — java.net.URI(...).toURL().readText() no lo hace.
          case 'http_get': return `http_get(${a(0)})`;
          // http_post(url[, cuerpo]): cuerpo JSON, igual que en el target web (ver http_post() en KT_SPORK_OS_RUNTIME)
          case 'http_post': return argsArr.length > 1 ? `http_post(${a(0)}, ${a(1)})` : `http_post(${a(0)})`;
          // download(url, path) — equivalente a Invoke-WebRequest del prelude
          // original de PowerShell, pero resuelto en JVM puro (sin deps extra):
          // abre el stream remoto y lo copia byte a byte a un File local.
          // readText()/http_get no sirve aquí porque trunca/corrompe binarios
          // (imágenes, zips, etc.) al forzar una decodificación de texto.
          // Envuelto en run{} para que, igual que 'input'/'sort' arriba, el
          // bloque de varias líneas siga siendo una sola expresión Kotlin
          // válida en la posición de un Call (p. ej. como última línea de
          // una función, donde el fix de tail-return la convierte en
          // `return run { ... }`).
          case 'download':
            return `run { java.net.URI(${a(0)}).toURL().openStream().use { __in -> java.io.File(${a(1)}).outputStream().use { __out -> __in.copyTo(__out) } } }`;
          // Gson no está disponible: kotlinc -include-runtime NO trae
          // librerías de terceros al classpath, así que
          // com.google.gson.Gson() daba "unresolved reference 'google'"
          // en cualquier .spk que usara to_json/from_json — no es que
          // faltara una declaración de dependencia, es que el modo
          // native (sin Gradle/Maven) no tiene manera de traer el JAR.
          // __sporkToJson/__sporkFromJson (en KT_SPORK_JSON_RUNTIME) son
          // un serializador y un parser JSON de mano, sin dependencias,
          // que cubren object/array/string/number/boolean/null — lo
          // único que produce to_json(datos) en este codebase (hashes y
          // listas de hashes).
          case 'from_json':
            // Cast a MutableMap<String, Any?>: el caso de uso real es
            // "parsear un objeto JSON y luego indexarlo por clave"
            // (`parsed["nombre"]`), que no compila sobre Any? (no existe
            // operador [] ahí). Si el JSON es en realidad un array en la
            // raíz, este cast revienta en runtime con
            // ClassCastException — no hay tipado estático en Spork para
            // saberlo de antemano.
            return `(__sporkFromJson(${a(0)}.toString()) as MutableMap<String, Any?>)`;
          case 'to_json':
            return `__sporkToJson(${a(0)})`;
          // read_json(ruta) / write_json(ruta, datos): como en Bun, pero con el JSON de mano de KT_SPORK_JSON_RUNTIME (la raíz puede ser objeto o array).
          case 'read_json':
            return `__sporkFromJson(java.io.File(${a(0)}.toString()).readText())`;
          case 'write_json':
            return `java.io.File(${a(0)}.toString()).writeText(__sporkToJson(${a(1)}))`;
          // to_csv(filas) — filas es una lista de hashes con las MISMAS
          // claves; la cabecera sale de las claves de la primera fila
          // (se asume orden de inserción, como ya hace el resto del
          // emisor con mutableMapOf).
          case 'to_csv':
            return `__sporkToCsv(${a(0)})`;
          // from_csv(csv) — inverso aproximado: todas las celdas vuelven
          // como String (no hay forma de recuperar el tipo original sin
          // metadatos adicionales que el CSV no lleva).
          case 'from_csv':
            return `__sporkFromCsv(${a(0)})`;
          case 'html_escape':
            return `__sporkHtmlEscape(${a(0)})`;
          case 'xml_tag':
            opts.markUsed?.('xml');
            return `__sporkXmlTag(${a(0)}, ${a(1)})`;
          case 'xml_section':
            opts.markUsed?.('xml');
            return `__sporkXmlSection(${a(0)}, ${a(1)})`;

          // ── Grupo A (prelude_a.spk) ──────────────────────────────────────────
          // Bitwise — Spork los expone como funciones infijas (no &/|/^/<</>>,
          // ver el comentario sobre esto en el BinaryOp '>>' de emitter_kt.ts);
          // Int de Kotlin ya trae and/or/xor/inv/shl/shr como métodos nativos.
          case 'bit_and': case 'bit_or': case 'bit_xor': case 'bit_not': case 'shl': case 'shr': {
            const nm = node.name as string;
            const dyn = argsArr.some((x: any) => opts.isDynamic && opts.isDynamic(x));
            const op = { bit_and: 'and', bit_or: 'or', bit_xor: 'xor', bit_not: 'not', shl: 'shl', shr: 'shr' }[nm as 'shl'];
            if (dyn) return `__sporkBit("${op}", ${a(0)}, ${nm === 'bit_not' ? 'null' : a(1)})`;
            return nm === 'bit_not' ? `(${a(0)}).inv()` : `(${a(0)}).${op}(${a(1)})`;
          }
          // Predicados numéricos — Double ya trae isNaN()/isInfinite()/
          // isFinite(); toD() (igual que sqrt/sin/... de arriba) resuelve a
          // __sporkNum() cuando el argumento es dinámico (Any?).
          case 'is_nan_q':    return `(${toD(argsArr[0], a(0))}).isNaN()`;
          case 'is_inf_q':    return `(${toD(argsArr[0], a(0))}).isInfinite()`;
          case 'is_finite_q': return `(${toD(argsArr[0], a(0))}).isFinite()`;
          // El cast a Any? evita el warning espurio de kotlinc "condition
          // is always 'true'/'false'" cuando el argumento es un literal
          // (is_nil(null), is_nil(1)) — sin él, Kotlin puede PROBAR en
          // compilación el resultado de == null sobre un tipo no-nulo
          // conocido, y lo señala como si fuera código muerto. Mismo
          // motivo exacto por el que 'len'/'length' de arriba tipan su
          // variable local como Any? en vez de dejar que Kotlin infiera
          // el tipo concreto del argumento.
          case 'is_nil':      return `((${a(0)} as Any?) == null)`;
          // Array utils
          // size() — a diferencia de len()/length() de arriba, cuenta
          // elementos no-null (lista "esparsa" con huecos); confirmado por
          // el propio .spk de prueba: size([1,2,null,3]) == 3.
          case 'size':  return `(${a(0)}).count { it != null }`;
          // index() — primera posición de un valor, o -1 si no está. Mismo
          // contrato que .indexOf() nativo de Kotlin, así que no hace falta
          // envolver nada.
          case 'index': return `(${a(0)}).indexOf(${a(1)})`;
          // sorted(a, b, c, ...) — variadic (prelude_a.spk: sorted(3,1,2)).
          // PERO con un solo argumento, ese argumento puede ser él mismo
          // una lista existente (prelude_b.spk: sorted(dir_list_files(...))
          // — ahí la intención es ordenar SU CONTENIDO, no envolver la
          // lista entera como único elemento de una lista de un elemento.
          // Con 2+ argumentos no hay ambigüedad posible (sorted(3,1,2) no
          // puede referirse a "ordenar el contenido de 3"), así que ese
          // caso sigue tal cual. Con exactamente 1 argumento, hace falta
          // mirar en RUNTIME si el valor es una List — en tiempo de
          // compilación no se sabe (Spork no tiene tipos estáticos aquí).
          // Comparador dinámico: __sporkNum() solo vale para números
          // (sorted(3,1,2) de prelude_a.spk) — para texto (p. ej.
          // sorted(dir_list_files(...)) de prelude_b.spk, que ordena
          // nombres de archivo) __sporkNum() de un String no numérico da
          // 0.0 PARA TODOS, así que "ordenar" por esa clave no ordena
          // nada de verdad (deja el orden de listFiles(), no alfabético).
          // Cuando ambos lados son String se compara lexicográficamente;
          // en cualquier otro caso (incluido mixto) se cae a __sporkNum(),
          // igual que antes. Fuerza usesSporkRuntime (ver el override en
          // emitter_kt.ts, junto a to_json/from_json/sorted).
          case 'sorted': {
            const cmp = `Comparator<Any?> { __x, __y -> if (__x is String && __y is String) __x.compareTo(__y) else __sporkNum(__x).compareTo(__sporkNum(__y)) }`;
            if (argsArr.length === 1) {
              // __v: Any? explícito — igual que is_nil/len más arriba, evita
              // el warning espurio "check for instance is always 'true'"
              // cuando el único argumento ya tiene un tipo List conocido en
              // tiempo de compilación (p. ej. el literal de dir_list_files);
              // sin la anotación, el chequeo "is List<*>" deja de ser una
              // comprobación de runtime legítima en ESE caso, aunque en
              // otros (un parámetro Any? sin tipo) sí lo sea.
              return `run {
                val __v: Any? = (${a(0)})
                val __elems: List<Any?> = if (__v is List<*>) __v else listOf(__v)
                __elems.sortedWith(${cmp}).toMutableList()
              }`;
            }
            return `(mutableListOf<Any?>(${args})).sortedWith(${cmp}).toMutableList()`;
          }
          // list(x) — envuelve un valor suelto en una lista de un elemento.
          case 'list':  return `mutableListOf<Any?>(${a(0)})`;
          // Hash utils
          // pick/omit — mismo cuerpo que select_keys/reject_keys de arriba,
          // con los nombres que trae prelude_a.spk.
          case 'pick': {
            const wanted = argsArr.slice(1).map((_: any, i: number) => a(i + 1)).join(', ');
            const wantedSet = (argsArr.length === 2 && argsArr[1]?.type === 'ArrayLiteral') ? a(1) : `listOf(${wanted})`;
            return `(${a(0)}).filterKeys { it in ${wantedSet} }.toMutableMap()`;
          }
          case 'omit': {
            const unwanted = argsArr.slice(1).map((_: any, i: number) => a(i + 1)).join(', ');
            const unwantedSet = (argsArr.length === 2 && argsArr[1]?.type === 'ArrayLiteral') ? a(1) : `listOf(${unwanted})`;
            return `(${a(0)}).filterKeys { it !in ${unwantedSet} }.toMutableMap()`;
          }
          // assoc(h, k, v) — nuevo hash con esa clave fijada a v (h2 gana en
          // el operador '+' de Map, igual que merge()/merge_b() de abajo).
          case 'assoc': return `((${a(0)}) + mapOf(${a(1)} to ${a(2)})).toMutableMap()`;
          // dissoc(h, k) — nuevo hash sin esa clave.
          case 'dissoc': return `(${a(0)}).filterKeys { it != ${a(1)} }.toMutableMap()`;
          // merge_b(h1, h2) — mismo caso que merge() de arriba, con el
          // nombre que trae prelude_a.spk.
          case 'merge_b': return `((${a(0)}) + (${a(1)})).toMutableMap()`;
          // rename_key(h, old, new) — mismo valor, nueva clave; si 'old' no
          // existe se deja el hash tal cual (sin lanzar).
          // __m se declara explícitamente MutableMap<String, Any?> (en vez
          // de dejar que toMutableMap() infiera el V concreto del hash de
          // origen, p. ej. Int): remove() siempre devuelve V?, y
          // reasignarlo tal cual a una clave de un MutableMap<String, Int>
          // no compila ("inferred type is Int? but TypeVariable(V) was
          // expected") — Any? sí admite ese V? sin más. El cast previo a
          // Map<String, Any?> es seguro (Map es covariante en V) y es lo
          // que deja que toMutableMap() infiera Any? en vez del tipo
          // concreto original.
          case 'rename_key': return `run {
            val __m: MutableMap<String, Any?> = (${a(0)} as Map<String, Any?>).toMutableMap()
            if (__m.containsKey(${a(1)})) { val __v = __m.remove(${a(1)}); __m[${a(2)}] = __v }
            __m
          }`;
          // deep_get/deep_set — indexado por path "a.b.c" sobre hashes
          // anidados; implementación en __sporkDeepGet/__sporkDeepSet
          // (KT_SPORK_PRELUDE_B_RUNTIME, ver emitter_kt.ts). deep_set NO
          // muta el original — construye una copia nueva por cada nivel
          // del path, igual que el resto de "mutadores" de este archivo
          // (assoc, merge, ...) que en Spork devuelven siempre un valor
          // nuevo.
          case 'deep_get': return `__sporkDeepGet(${a(0)}, ${a(1)})`;
          case 'deep_set': return `__sporkDeepSet(${a(0)}, ${a(1)}, ${a(2)})`;
          // from_json_ht — mismo __sporkFromJson que from_json(), con el
          // mismo cast a MutableMap<String, Any?> (el caso de uso es
          // siempre "parsear un objeto y luego indexarlo por clave").
          case 'from_json_ht':
            return `(__sporkFromJson(${a(0)}.toString()) as MutableMap<String, Any?>)`;
          // Strings adicionales
          // center(s, width) — rellena con espacios a ambos lados; si el
          // string ya es tan largo o más que width, se deja tal cual (sin
          // truncar). Reparto desigual (ancho impar) deja el espacio extra
          // a la derecha, igual que str.center() de Python.
          case 'center': return `run {
            val __s = (${a(0)}); val __total = (${a(1)}) - __s.length
            if (__total <= 0) __s else {
              val __left = __total / 2
              " ".repeat(__left) + __s + " ".repeat(__total - __left)
            }
          }`;
          // count_substr(s, sub) — ocurrencias NO solapadas (igual que
          // String#scan(sub).size de Ruby): tras cada match, busca la
          // siguiente a partir del final del match encontrado, no de +1.
          case 'count_substr': return `run {
            val __s = (${a(0)}); val __sub = (${a(1)})
            var __c = 0; var __i = 0
            if (__sub.isNotEmpty()) {
              while (true) {
                val __p = __s.indexOf(__sub, __i)
                if (__p == -1) break
                __c++; __i = __p + __sub.length
              }
            }
            __c
          }`;
          // word_wrap(s, width) — implementación en __sporkWordWrap
          // (KT_SPORK_PRELUDE_B_RUNTIME): reparte en líneas de como máximo
          // `width` caracteres, cortando solo por palabras completas (nunca
          // a mitad de palabra), unidas con '\n'.
          case 'word_wrap': return `__sporkWordWrap(${a(0)}, ${a(1)})`;
          // Closures de orden superior — call/invoke invocan directamente;
          // partial/compose/pipe devuelven un nuevo closure. asFnRef()
          // resuelve el primer argumento a "::nombre" cuando es una función
          // de nivel superior pasada por nombre (p. ej. `doble`, no un
          // lambda literal) — ver el comentario de isUserFunc en
          // KtExprOpts; sin esto, Kotlin rechaza el nombre suelto en
          // posición de valor ("unresolved reference" otra vez, pero por un
          // motivo distinto al que causó el resto de este bloque).
          // Límite conocido, NO cubierto por el fix de "val con tipo
          // explícito" que sí llevan partial/compose/pipe/each_with_index/
          // each_slice de abajo: si argsArr[0] fuera un lambda literal
          // inline en vez del nombre de una función (asFnRef cae al
          // fallback), esto reventaría con el mismo "an explicit type is
          // required on a value parameter" — aquí no se declaró un val
          // tipado porque la aridad de rest es variable (call admite N
          // argumentos), y (Any?...) -> Any? no es una firma Kotlin válida
          // sin vararg explícito. En la práctica no hace falta: el único
          // uso real de call/invoke en este codebase pasa SIEMPRE una
          // función con nombre (call(doble, 5)), que resuelve a "::doble"
          // (tipo concreto, sin este problema).
          case 'call':
          case 'invoke': {
            const fnRef = asFnRef(argsArr[0]);
            const rest = argsArr.slice(1).map((_: any, i: number) => a(i + 1)).join(', ');
            return `(${fnRef})(${rest})`;
          }
          // partial(fn, arg) — liga UN argumento (el primero de los
          // restantes) y devuelve un closure de un parámetro con el resto;
          // asume fn de dos parámetros, que es el único caso que usa
          // prelude_a.spk (partial(sumar, 10)). Generalizar a aridad N
          // arbitraria necesitaría reflexión (KCallable.call con una lista
          // de argumentos), que no vale la pena solo para este caso.
          // OJO con invocar fnRef/cb directamente como "(${fnRef})(args)":
          // si asFnRef() cayó al fallback (el argumento NO es el nombre de
          // una función conocida, sino un lambda literal inline — p. ej.
          // each_with_index([...], ->(v, i) { ... })), eso deja un lambda
          // SIN tipar en posición de expresión invocada directamente, y
          // Kotlin no tiene de dónde inferir el tipo de sus parámetros
          // ("an explicit type is required on a value parameter") — a
          // diferencia de pasarlo como argumento normal a una función de
          // orden superior (ahí Kotlin SÍ infiere desde la firma esperada;
          // por eso 'reduce_compat' de abajo no necesita este mismo
          // tratamiento). La cura es la misma que ya usa lambdaTypeSuffix
          // en emitter_kt.ts para `var doble: (Int) -> Int = { x -> ... }`:
          // declarar un val con tipo de función EXPLÍCITO y asignarle el
          // lambda/referencia ahí — eso sí le da a Kotlin el contexto que
          // falta, y de paso funciona igual si fnRef es "::nombre" (una
          // referencia ya tiene tipo concreto, así que el val no cambia
          // nada para ese caso, solo blinda el del lambda literal).
          case 'partial': {
            const fnRef = asFnRef(argsArr[0]);
            return `run {
              val __fn: (Any?, Any?) -> Any? = ${fnRef}
              { __x: Any? -> __fn(${a(1)}, __x) }
            }`;
          }
          // compose(f, g)(x) = f(g(x)); pipe(f, g)(x) = g(f(x)) — ambos
          // asumen f/g de un solo parámetro (doble, mas_uno en el .spk de
          // prueba). Mismo asFnRef() que call/invoke/partial.
          case 'compose': {
            const f0 = asFnRef(argsArr[0]); const f1 = asFnRef(argsArr[1]);
            return `run {
              val __f0: (Any?) -> Any? = ${f0}
              val __f1: (Any?) -> Any? = ${f1}
              { __x: Any? -> __f0(__f1(__x)) }
            }`;
          }
          case 'pipe': {
            const f0 = asFnRef(argsArr[0]); const f1 = asFnRef(argsArr[1]);
            return `run {
              val __f0: (Any?) -> Any? = ${f0}
              val __f1: (Any?) -> Any? = ${f1}
              { __x: Any? -> __f1(__f0(__x)) }
            }`;
          }
          // each_with_index(lista, ->(v, i){...}) — OJO al orden: Kotlin's
          // forEachIndexed da (index, value), Spork da (value, index) — hay
          // que invertirlos al invocar el callback, no basta con reenviar
          // los parámetros del forEachIndexed tal cual.
          case 'each_with_index': {
            const cb = asFnRef(argsArr[1]);
            return `run {
              val __cb: (Any?, Any?) -> Any? = ${cb}
              (${a(0)}).forEachIndexed { __i, __v -> __cb(__v, __i) }
            }`;
          }
          // each_slice(lista, n, ->(slice){...}) — trocea y llama una vez
          // por trozo; chunked() ya hace el troceo (último trozo puede ser
          // más corto, igual que en Ruby/Rust).
          case 'each_slice': {
            const cb = asFnRef(argsArr[2]);
            return `run {
              val __cb: (Any?) -> Any? = ${cb}
              (${a(0)}).chunked(${a(1)}).forEach { __s -> __cb(__s) }
            }`;
          }
          // group_by_key(lista_de_hashes, clave) — agrupa por el valor de
          // esa clave en cada elemento; LinkedHashMap para conservar el
          // orden de primera aparición de cada grupo (igual que el resto
          // del emisor usa mutableMapOf, que también es LinkedHashMap por
          // debajo, para hashes literales).
          case 'group_by_key': return `run {
            val __groups = LinkedHashMap<Any?, MutableList<Any?>>()
            for (__item in (${a(0)})) {
              val __k = (__item as Map<String, Any?>)[${a(1)}]
              __groups.getOrPut(__k) { mutableListOf() }.add(__item)
            }
            __groups
          }`;
          // reduce_compat(lista, fn, init?) — mismo fold/reduce que
          // reduce() de arriba, pero fn puede venir por NOMBRE (sumar, no
          // un lambda inline) — de ahí asFnRef() en vez de a(1) a secas.
          case 'reduce_compat': {
            const fn = asFnRef(argsArr[1]);
            const init = argsArr[2] ? a(2) : null;
            return init
              ? `(${a(0)} as Iterable<Any?>).fold(${init} as Any?, ${fn})`
              : `(${a(0)} as Iterable<Any?>).reduceOrNull(${fn})`;
          }
          // debug/verbose — van a stderr, no a stdout (confirmado por el
          // propio .spk de prueba); mismo System.err.println() que
          // print_err() de arriba, sin prefijo añadido.
          case 'debug':
          case 'verbose': return `System.err.println(${args})`;

          // ── Grupo B (prelude_b.spk) — path utils y filesystem adicional ──────
          // path_join(a, b) — java.io.File(parent, child).path ya hace el
          // join con el separador nativo del SO.
          case 'path_join': return `(java.io.File((${a(0)}).toString(), (${a(1)}).toString()).path)`;
          // path_dir/path_base/path_ext/path_stem — propiedades que
          // java.io.File ya trae hechas: parent (null si no hay — "" en su
          // lugar), name (archivo.txt), extension (txt, SIN el punto, ""
          // si no hay), nameWithoutExtension (archivo). Ninguna toca disco
          // — son manipulación de texto sobre el propio path, por eso es
          // seguro llamarlas antes de que el archivo exista de verdad.
          case 'path_dir':  return `(java.io.File((${a(0)}).toString()).parent ?: "")`;
          case 'path_base': return `(java.io.File((${a(0)}).toString()).name)`;
          case 'path_ext':  return `(java.io.File((${a(0)}).toString()).extension)`;
          case 'path_stem': return `(java.io.File((${a(0)}).toString()).nameWithoutExtension)`;
          // mkdir(path) — con 'mkdirs()' (no 'mkdir()') para que cree
          // también los directorios padre que falten, igual que 'mkdir -p'.
          case 'mkdir': return `(java.io.File(${a(0)}).mkdirs())`;
          // f_write/f_read/f_append — mismo cuerpo que write_file/read_file
          // de arriba (nombres del grupo B para prelude_b.spk), más
          // appendText() para f_append, que no tenía alias previo.
          case 'f_write': return `(java.io.File(${a(0)}).writeText(${a(1)}))`;
          case 'f_read':  return `(java.io.File(${a(0)}).readText())`;
          case 'f_append': return `(java.io.File(${a(0)}).appendText(${a(1)}))`;
          // f_copy(src, dst) — overwrite=true porque Spork no distingue
          // "copiar solo si no existe" de "copiar y pisar"; el resto del
          // prelude (f_write, f_rename, ...) tampoco lo distingue.
          case 'f_copy': return `(java.io.File(${a(0)}).copyTo(java.io.File(${a(1)}), overwrite = true))`;
          // f_rename(path, nuevoNombre) — OJO: el segundo argumento es solo
          // el nombre nuevo (sin directorio), el archivo se queda en el
          // MISMO directorio — confirmado por prelude_b.spk:
          // f_rename(f2, "tres.txt") y luego path_join(base, "tres.txt")
          // para reconstruir la ruta. A diferencia de f_move (de abajo),
          // que sí toma una ruta completa de destino.
          case 'f_rename': return `run {
            val __f = java.io.File(${a(0)})
            __f.renameTo(java.io.File(__f.parentFile, ${a(1)}))
          }`;
          // f_move(src, destCompleto) — destino es una ruta completa (puede
          // cambiar de directorio), a diferencia de f_rename de arriba.
          case 'f_move': return `(java.io.File(${a(0)}).renameTo(java.io.File(${a(1)})))`;
          case 'f_delete': return `(java.io.File(${a(0)}).delete())`;
          // file_exists_q/dir_exists_q — isFile/isDirectory en vez de
          // exists() a secas: un path que existe pero es del tipo
          // contrario (una carpeta cuando se pregunta file_exists_q, o
          // viceversa) debe dar false, no true.
          case 'file_exists_q': return `(java.io.File(${a(0)}).isFile)`;
          case 'dir_exists_q':  return `(java.io.File(${a(0)}).isDirectory)`;
          // dir_move_q(src, destCompleto) — pese al sufijo "_q" (que en el
          // resto del prelude marca predicado booleano, is_nan_q/
          // file_exists_q/...), prelude_b.spk la usa como ESTATAMENTO para
          // mover una carpeta (dir_move_q(subdir, otro), seguido de
          // comprobar dir_exists_q por separado) — no como condición. El
          // nombre es el que trae prelude_b.spk; aquí solo se implementa
          // tal cual se usa: renameTo() también sirve para directorios
          // (mismo filesystem), y de paso SÍ devuelve el Boolean de éxito
          // que el sufijo "_q" sugiere, por si algún día se usa como
          // condición.
          case 'dir_move_q': return `(java.io.File(${a(0)}).renameTo(java.io.File(${a(1)})))`;
          // dir_list/dir_list_files — nombres de las entradas directas de
          // path (no recursivo, no rutas completas): solo subcarpetas para
          // dir_list, solo archivos para dir_list_files. listFiles()
          // devuelve null si path no es un directorio o no se puede leer
          // — el ?: emptyList() cubre ese caso en vez de un NPE.
          case 'dir_list': return `(java.io.File(${a(0)}).listFiles { f -> f.isDirectory }?.map { it.name } ?: emptyList()).toMutableList()`;
          case 'dir_list_files': return `(java.io.File(${a(0)}).listFiles { f -> f.isFile }?.map { it.name } ?: emptyList()).toMutableList()`;
          // script_dir() — directorio del .jar/.class en ejecución. El
          // truco de "object {}.javaClass" (una clase anónima sin nombre)
          // en vez de referenciar la clase principal por su nombre evita
          // tener que adivinar el nombre sintético que kotlinc genera para
          // el archivo (MainKt, Prelude_bKt, ... según el nombre del
          // .spk) — cualquier clase del mismo archivo comparte el mismo
          // codeSource. Si location resulta ser un .jar (isFile), se
          // devuelve su carpeta contenedora; si es un directorio de clases
          // sueltas (ejecución sin empaquetar), se devuelve tal cual.
          case 'script_dir': return `run {
            val __loc = java.io.File(object {}.javaClass.protectionDomain.codeSource.location.toURI())
            (if (__loc.isFile) __loc.parentFile else __loc)?.path ?: "."
          }`;
          // pwd()/cd(path) — LIMITACIÓN CONOCIDA de la JVM: a diferencia de
          // un proceso nativo (Rust) o Node/Bun, Java cachea el directorio
          // de trabajo real al arrancar y NO vuelve a leer la property
          // "user.dir" para resolver rutas relativas en operaciones de
          // archivo reales (File("relativo") sigue resolviendo contra el
          // cwd ORIGINAL del proceso, no el que cd() acaba de fijar). Este
          // pwd()/cd() cambian y leen esa property fielmente — por eso
          // pwd()/cd() ENTRE SÍ funcionan de forma consistente (que es
          // justo lo que prueba prelude_b.spk: pwd() cambia tras cd(), y
          // vuelve a coincidir tras cd(original)) — pero si en algún
          // futuro .spk se usa cd() y LUEGO se abre un archivo por ruta
          // relativa esperando que respete ese nuevo cwd, no funcionará en
          // este target. Rust/Bun no tienen esta limitación porque sí
          // pueden cambiar el cwd real del proceso.
          case 'cd': return `run { System.setProperty("user.dir", java.io.File(${a(0)}).absolutePath); Unit }`;
          case 'pwd': return `(System.getProperty("user.dir"))`;
          // deltree(path) — deleteRecursively() ya es exactamente esto en
          // la stdlib de Kotlin, sin necesidad de recorrer el árbol a mano.
          case 'deltree': return `(java.io.File(${a(0)}).deleteRecursively())`;

          // ── Grupo C (prelude_pipeline.spk) — colecciones adicionales ─────────
          // reverse_a — a diferencia de 'reverse' de arriba (que muta en
          // sitio y devuelve la misma referencia), reverse_a devuelve una
          // lista NUEVA sin tocar la original — .reversed() ya hace
          // exactamente eso.
          case 'reverse_a': return `(${a(0)}).reversed().toMutableList()`;
          // compact — quita los null de una lista.
          case 'compact': return `(${a(0)}).filterNotNull().toMutableList()`;
          // product/min_a/max_a — sporkMul (fold) para product porque
          // preserva Int*Int=Int (necesario: el test lo compara con check(),
          // que exige el MISMO json exacto — 24, no 24.0 — a diferencia de
          // average()/average_by() de abajo, que se comparan con
          // check_cerca() y por tanto sí pueden ser Double sin problema).
          // min_a/max_a vía sortedWith+first/last en vez de minWith/maxWith
          // (deprecados en Kotlin moderno) para no arrastrar warnings.
          case 'product': return `(${a(0)} as Iterable<Any?>).fold(1 as Any?) { __acc, __x -> sporkMul(__acc, __x) }`;
          case 'min_a': return `((${a(0)}) as Iterable<Any?>).sortedWith(compareBy<Any?> { __sporkNum(it) }).first()`;
          case 'max_a': return `((${a(0)}) as Iterable<Any?>).sortedWith(compareBy<Any?> { __sporkNum(it) }).last()`;
          // intersection/union/difference — conjuntos sobre listas,
          // preservando el orden del PRIMER argumento (y, en union, los
          // elementos nuevos del segundo al final) en vez de usar Set<T>
          // directamente, que no garantiza orden de inserción.
          case 'intersec':
          case 'intersection': return `(${a(0)}).filter { (${a(1)}).contains(it) }.toMutableList()`;
          case 'union': return `((${a(0)}) + (${a(1)})).distinct().toMutableList()`;
          case 'difference': return `(${a(0)}).filter { !(${a(1)}).contains(it) }.toMutableList()`;
          // zip_hash(keys, values) — combina dos listas en un hash
          // clave→valor; .toString() en la clave porque un hash de Spork
          // siempre tiene claves String (igual que el resto del emisor,
          // ver mutableMapOf(...) para HashLiteral).
          case 'zip_hash': return `(${a(0)}).zip(${a(1)}) { __k, __v -> __k.toString() to __v }.toMap(LinkedHashMap())`;
          // fill(n, valor) — lista de n copias de valor (MutableList(size,
          // init) es el constructor nativo de Kotlin para esto).
          case 'fill': return `MutableList(${a(0)}) { ${a(1)} }`;
          case 'shuffle': return `(${a(0)}).shuffled().toMutableList()`;
          // tally/frequencies — mismo cuerpo exacto (dos nombres del
          // prelude para lo mismo: contar ocurrencias de cada elemento,
          // clave = el propio elemento). groupingBy{it}.eachCount() ya es
          // justo eso, sin tener que construir el conteo a mano.
          case 'tally':
          case 'frequencies': return `(${a(0)}).groupingBy { it }.eachCount().toMutableMap()`;
          // group_by(lista, bloque) — agrupa por la clave que da el bloque;
          // .groupBy() nativo YA es Map<K, List<T>>, exactamente esa forma.
          case 'group_by': return `(${a(0)}).groupBy(${a(1)}).mapValues { it.value.toMutableList() }.toMutableMap()`;
          // count_by(lista, bloque) — como group_by pero solo el TAMAÑO de
          // cada grupo, y con la clave vuelta String ("true"/"false" en vez
          // de Boolean) — confirmado por el propio test: count_r["false"].
          case 'count_by': return `(${a(0)}).groupBy(${a(1)}).mapKeys { it.key.toString() }.mapValues { it.value.size }.toMutableMap()`;
          // partition(lista, bloque) — Kotlin ya tiene .partition(pred) →
          // Pair<List,List>, pero Pair no soporta part[0]/part[1] (el []
          // que Spork usa aquí) — se envuelve en una lista de 2 elementos
          // para que esa indexación funcione tal cual.
          case 'partition': return `run {
            val __p = (${a(0)}).partition(${a(1)})
            mutableListOf<Any?>(__p.first.toMutableList(), __p.second.toMutableList())
          }`;
          // none_q — complementario de any_q: ningún elemento cumple.
          case 'none_q': return `!(${a(0)}).any(${a(1)})`;
          // min_by/max_by — devuelven el ELEMENTO (no la clave) con
          // menor/mayor resultado del selector. El selector se liga a un
          // val con tipo explícito ANTES de invocarlo a mano dentro del
          // trailing lambda de minByOrNull/maxByOrNull — invocarlo
          // directamente sin ese val revienta con "an explicit type is
          // required on a value parameter" si el selector es un lambda
          // literal (ver el mismo arreglo ya aplicado en each_with_index/
          // each_slice/partial/compose/pipe más arriba). minByOrNull()
          // devuelve T? (nullable) — y PropAccess (__sporkProp) ya acepta
          // Any? sin !!, así que encadenar ".nombre" encima compila tal
          // cual (ver (personas | min_by -> {...}).nombre en el test).
          case 'min_by': return `run {
            val __sel: (Any?) -> Any? = ${a(1)}
            (${a(0)}).minByOrNull { __sporkNum(__sel(it)) }
          }`;
          case 'max_by': return `run {
            val __sel: (Any?) -> Any? = ${a(1)}
            (${a(0)}).maxByOrNull { __sporkNum(__sel(it)) }
          }`;
          // sum_by — fold+sporkAdd (NO sumOf{Double}) por el mismo motivo
          // que product de arriba: el test lo compara con check() exacto
          // (90, no 90.0) — sumOf siempre da Double, sporkAdd preserva Int.
          case 'sum_by': return `run {
            val __sel: (Any?) -> Any? = ${a(1)}
            (${a(0)} as Iterable<Any?>).fold(0 as Any?) { __acc, __x -> sporkAdd(__acc, __sel(__x)) }
          }`;
          // average/average_by — aquí SÍ vale sumOf{Double}/n: ambos se
          // comparan con check_cerca() (tolerancia numérica), no con el
          // json exacto de check(), así que un resultado Double (3.0,
          // 30.0) no rompe nada.
          // Mismo motivo que 'len'/'count' (preventivo): .size no compila
          // para un IntRange — ${a(0)}).sumOf{} sí vale igual (es
          // Iterable<T>.sumOf, no Collection<T>.sumOf), así que solo hacía
          // falta cambiar el divisor de .size a .count().
          case 'average': return `((${a(0)}).sumOf { __sporkNum(it) } / (${a(0)} as Iterable<Any?>).count())`;
          case 'average_by': return `run {
            val __sel: (Any?) -> Any? = ${a(1)}
            (${a(0)}).sumOf { __sporkNum(__sel(it)) } / (${a(0)} as Iterable<Any?>).count()
          }`;
          // find_index/index_of_q — mismo cuerpo (dos nombres del prelude
          // para "primer índice que cumple la condición", -1 si ninguno);
          // el predicado se pasa DIRECTO como argumento de indexOfFirst
          // (Kotlin infiere su tipo desde el propio receptor, igual que ya
          // hacen any_q/all_q de arriba) — no necesita el val-con-tipo de
          // min_by/max_by/sum_by porque ahí NO se invoca a mano, se pasa
          // como argumento normal.
          case 'find_index':
          case 'index_of_q': return `(${a(0)}).indexOfFirst(${a(1)})`;
          // zip_with(lista, otra, fn) — como 'zip' de arriba pero con un
          // combinador propio en vez del par [a,b] fijo; fn pasado directo
          // como argumento de .zip(), mismo motivo que find_index arriba.
          case 'zip_with': return `(${a(0)}).zip(${a(1)}, ${a(2)})`;
          // sliding(lista, n) — ventana deslizante; .windowed(n) nativo.
          case 'sliding': return `(${a(0)}).windowed(${a(1)}).map { it.toMutableList() }.toMutableList()`;
          // flat_map_deep(lista, bloque) — aplica bloque a cada elemento
          // de nivel superior y aplana el resultado RECURSIVAMENTE (no
          // solo un nivel, a diferencia de flatten/flat_map de arriba) —
          // ver __sporkFlattenDeep (KT_SPORK_PRELUDE_C_RUNTIME).
          case 'flat_map_deep': return `run {
            val __fn: (Any?) -> Any? = ${a(1)}
            (${a(0)}).flatMap { __sporkFlattenDeep(__fn(it)) }.toMutableList()
          }`;
          // to_pairs(lista) — [[0,v0],[1,v1],...]; from_pairs(pares) —
          // inverso, hash clave→valor a partir de pares [k,v].
          case 'to_pairs': return `(${a(0)}).mapIndexed { __i, __v -> mutableListOf<Any?>(__i, __v) }.toMutableList()`;
          // __item: Any? explícito en el propio parámetro del lambda —
          // igual que is_nil/sorted más arriba, evita el warning espurio
          // "no cast needed" cuando el elemento ya tiene un tipo List
          // concreto conocido en tiempo de compilación. Un solo "as
          // List<*>" ligado a __p, no dos — el smart cast de Kotlin
          // marca como redundante un SEGUNDO "as" sobre la misma
          // variable dentro del mismo scope tras el primero.
          case 'from_pairs': return `(${a(0)}).associate { __item: Any? -> val __p = __item as List<*>; __p[0].toString() to __p[1] }.toMap(LinkedHashMap())`;
          // tap(valor, bloque) — estilo Ruby: invoca el bloque sobre el
          // valor completo (solo para su efecto secundario, p. ej. debug),
          // y SIEMPRE devuelve el valor original sin tocar — por eso el
          // resultado del bloque se descarta.
          case 'tap': return `run {
            val __fn: (Any?) -> Any? = ${a(1)}
            val __v = (${a(0)})
            __fn(__v)
            __v
          }`;
        }
      }

      // ── Métodos (obj.metodo()) ──────────────────────────────────────────────
      if (node.isMethod) {
        const obj0 = recurse(node.object ?? node.obj);
        const a0   = argsArr.map((x: any) => recurse(x));
        { const fm = opts.factoryMethod && opts.factoryMethod(node); if (fm) return `${obj0}.${fm}(${a0.join(', ')})`; }
        switch (node.name) {
          case 'upper': case 'upcase': case 'to_upper':   return `${(opts.isDynamic && opts.isDynamic(node.object ?? node.obj)) ? `(${obj0}).toString()` : `(${obj0})`}.uppercase()`;
          case 'lower': case 'downcase': case 'to_lower': return `${(opts.isDynamic && opts.isDynamic(node.object ?? node.obj)) ? `(${obj0}).toString()` : `(${obj0})`}.lowercase()`;
          case 'trim': case 'strip': {
            const obj0dyn = (opts.isDynamic && opts.isDynamic(node.object ?? node.obj)) ? `(${obj0}).toString()` : `(${obj0})`;
            return `${obj0dyn}.trim()`;
          }
          case 'trim_start': return `(${obj0}).trimStart()`;
          case 'trim_end':   return `(${obj0}).trimEnd()`;
          // Misma razón que la versión libre de split() más arriba: sin
          // separador, .map{it.toString()} evita los "" de borde que
          // mete el .split("") nativo de Kotlin.
          case 'split':      return a0[0]
            ? `(${obj0}).split(${a0[0]}).toMutableList()`
            : `(${obj0}).map { it.toString() }.toMutableList()`;
          case 'replace': {
            const repObj = (opts.isDynamic && opts.isDynamic(node.object ?? node.obj)) ? `(${obj0}).toString()` : `(${obj0})`;
            return `${repObj}.replace(${a0[0]}, ${a0[1]})`;
          }
          case 'starts_with': case 'starts_q': {
            const swObj = (opts.isDynamic && opts.isDynamic(node.object ?? node.obj)) ? `(${obj0}).toString()` : `(${obj0})`;
            return `${swObj}.startsWith(${a0[0]})`;
          }
          case 'ends_with': case 'ends_q': {
            const ewObj = (opts.isDynamic && opts.isDynamic(node.object ?? node.obj)) ? `(${obj0}).toString()` : `(${obj0})`;
            return `${ewObj}.endsWith(${a0[0]})`;
          }
          case 'contains': case 'include_q':   return (opts.isDynamic && opts.isDynamic(node.object ?? node.obj)) ? `__pdContains(${obj0}, ${a0[0]})` : `(${obj0}).contains(${a0[0]})`;
          case 'index_of':   return `(${obj0}).indexOf(${a0[0]})`;
          // Mismas cuatro regex de la versión libre (más arriba) —
          // llamadas como método (str.gsub(...)) caían al mismo
          // fallback "unresolved reference" si no se listan aquí
          // también, igual que ya pasaba con intersection/union/
          // difference antes de añadirlas a este switch.
          case 'gsub':       return `(Regex(${a0[0]}).replace(${obj0}, ${a0[1]}))`;
          case 'sub':        return `(Regex(${a0[0]}).replaceFirst(${obj0}, ${a0[1]}))`;
          case 'scan':       return `(Regex(${a0[0]}).findAll(${obj0}).map { it.value }.toMutableList())`;
          case 'match_q':    return `(Regex(${a0[0]}).containsMatchIn(${obj0}))`;
          case 'char_at':    return `(${obj0})[${a0[0]}].toString()`;
          case 'to_int': case 'toInt':     return `(${obj0}).toInt()`;
          case 'to_float': case 'toDouble': return `(${obj0}).toDouble()`;
          case 'to_string': case 'toString': return `(${obj0}).toString()`;
          // Cast unconditional a MutableList<Any?> — mismo patrón ya
          // establecido en este emisor para Iterable<Any?> (sum()/
          // count()/etc.): sin-op en runtime cuando obj0 YA es una
          // lista concreta (el borrado de tipos de la JVM hace que el
          // cast entre MutableList<T> y MutableList<Any?> siempre
          // "funcione"), y necesario cuando obj0 es dinámico. A
          // diferencia de 'remove' (ver más abajo), estos cuatro son
          // inequívocamente de lista — ninguno existe en Map — así que
          // el cast es seguro sin mirar qué tipo de colección es en
          // realidad. Bug real (struck2.spk):
          // `factura.productos.push(prod)` — factura.productos es un
          // PropAccess (__sporkProp(...), Any?), así que ".add()"
          // daba "unresolved reference 'add'".
          case 'push': case 'append': return `(${obj0} as MutableList<Any?>).add(${a0[0]})`;
          case 'pop':        return `(${obj0} as MutableList<Any?>).removeLast()`;
          // 'remove' SÍ es ambiguo (MutableList.remove(valor) y
          // MutableMap.remove(clave) comparten el mismo nombre aquí) —
          // castear a MutableList<Any?> a ciegas rompería el caso Map
          // con un ClassCastException en runtime, así que se deja sin
          // cast hasta tener una forma de distinguir el tipo real del
          // receptor.
          case 'remove':     return `(${obj0}).remove(${a0[0]})`;
          case 'sort':
            if (a0.length === 1) return `run { val __cmp: (Any?, Any?) -> Any? = ${a0[0]}; (${obj0} as MutableList<Any?>).sortWith { __x, __y -> __sporkNum(__cmp(__x, __y)).let { if (it < 0) -1 else if (it > 0) 1 else 0 } }; ${obj0} }`;
            return `run { (${obj0} as MutableList<Any?>).sort(); ${obj0} }`;
          case 'reverse':    return `run { (${obj0} as MutableList<Any?>).reverse(); ${obj0} }`;
          case 'join':       return `${recv(ktIterN(obj0))}.joinToString(${a0[0] ?? '""'})`;
          // Misma mapT() que la versión libre de map() más arriba.
          case 'map':        return mapT(node.object ?? node.obj, obj0, a0[0]);
          case 'filter':     return `${recv(ktIterN(obj0))}.filter(${a0[0]}).toMutableList()`;
          case 'find':       return `${recv(ktIterN(obj0))}.find(${a0[0]})`;
          // intersection/union/difference solo existían en el switch de
          // función libre (más arriba) — llamados como método
          // (english.intersection(spanish)) caían al fallback genérico
          // "método no reconocido", que Kotlin no tiene nativo
          // ("unresolved reference"). Mismo cuerpo, con obj0/a0 en vez de
          // a(0)/a(1). Bug real detectado con set.spk.
          case 'intersec':
          case 'intersection': return `(${obj0}).filter { (${a0[0]}).contains(it) }.toMutableList()`;
          case 'union':        return `((${obj0}) + (${a0[0]})).distinct().toMutableList()`;
          case 'difference':   return `(${obj0}).filter { !(${a0[0]}).contains(it) }.toMutableList()`;
          // Mismo motivo que la versión libre de each() más arriba: forEach
          // nativo devuelve Unit, each() estilo Ruby debe devolver obj0.
          case 'each':       return `run { val __v = (${obj0}); __v.forEach(${a0[0]}); __v }`;
          case 'times':      return `repeat(${obj0}, ${a0[0]})`;
          case 'any':        return `(${obj0}).any(${a0[0] ?? '{ true }'})`;
          case 'all':        return `(${obj0}).all(${a0[0] ?? '{ true }'})`;
          // Mismo motivo que la versión libre de count()/len() más arriba
          // (preventivo): (${obj0}).size no compila para un IntRange.
          case 'count':      return a0.length ? `(${obj0}).count(${a0[0]})` : `(${obj0} as Iterable<Any?>).count()`;
          case 'len': case 'size': return `(${obj0} as Iterable<Any?>).count()`;
          case 'is_empty':   return `(${obj0}).isEmpty()`;
          case 'keys':       return `(${obj0}).keys.toList()`;
          case 'values':     return `(${obj0}).values.toList()`;
          case 'items':      return `(${obj0}).entries.toList()`;
          case 'has_key': case 'has_key_q': case 'has': return `(${obj0}).containsKey(${a0[0]})`;
          case 'get':
            // .get() SIN argumentos = getter de un closure en un hash (state.get() de spkui),
            // no acceso a Map: antes salía `(obj)[undefined]` -> "no 'get' operator method".
            if (a0.length === 0) return `__sporkCall(__sporkProp(${obj0}, "get"), listOf<Any?>())`;
            return a0[1] ? `(${obj0}).getOrDefault(${a0[0]}, ${a0[1]})` : `(${obj0})[${a0[0]}]`;
          case 'delete':     return `(${obj0}).remove(${a0[0]})`;
          case 'slice': case 'substring':
            // Mismo bug y mismo fix que la versión libre de slice() más
            // arriba — ver el comentario largo ahí.
            if (node.name === 'slice' || a0.length === 0) return `__sporkSliceAny(${obj0}${a0.length ? ', ' + a0.join(', ') : ''})`;
            return a0[1]
              ? `run { val __o: Any? = (${obj0}); if (__o is String) __o.substring(${a0[0]}, ${a0[1]}) else (__o as List<Any?>).subList(${a0[0]}, ${a0[1]}) }`
              : `(${obj0}).drop(${a0[0]})`;
          case 'flat_map':   return `(${obj0}).flatMap(${a0[0]}).toMutableList()`;
          case 'zip':
            return `(${obj0}).zip(${a0[0]}) { __a, __b -> mutableListOf<Any?>(__a, __b) }.toMutableList()`;
          case 'distinct':   return `(${obj0}).distinct().toMutableList()`;
          case 'first':      return `(${obj0}).first()`;
          case 'last':       return `(${obj0}).last()`;
          case 'take':       return `(${obj0}).take(${a0[0]}).toMutableList()`;
          case 'drop':       return `(${obj0}).drop(${a0[0]}).toMutableList()`;
          case 'pad_start':  return `(${obj0}).padStart(${a0[0]}, ${a0[1] ? `(${a0[1]}).toString().first()` : "' '"})`;
          case 'pad_end':    return `(${obj0}).padEnd(${a0[0]}, ${a0[1] ? `(${a0[1]}).toString().first()` : "' '"})`;
          case 'repeat':     return `(${obj0}).repeat(${a0[0]})`;
        }
        // Método no reconocido en el switch de arriba → antes de rendirse,
        // reintentar como llamada LIBRE con el objeto como primer
        // argumento (english.intersection(spanish) → intersection(english,
        // spanish)). Mismo bug, mismo mecanismo de arreglo que ya tiene
        // emitter_core.ts/JS (ctx.preludeFns + NATIVE_METHOD_NAMES) — ver
        // su comentario. Se excluyen los nombres que colisionan con un
        // método NATIVO real de Kotlin con otra semántica:
        //   fill   → MutableList.fill(value) vs fill(n, v) libre (cuenta+valor)
        //   max/min → Iterable.max()/.min() sin args vs maxOf/minOf variádico
        //   sorted  → Iterable.sorted() sin args vs comparador dinámico propio
        // Revisados a mano contra la lista de nombres SOLO libres — no
        // verificado exhaustivamente contra cada método heredado de Java
        // (List/Map/String), así que si algún otro método empieza a
        // comportarse distinto tras esto, probablemente falte añadirlo
        // aquí. Para un nombre que no exista en NINGÚN lado (ni libre ni
        // método), el nodo sintético cae al mismo fallback "Función no
        // reconocida" de más abajo (name(args) sin resolver) — igual de
        // roto que antes (obj0.name(args) sin resolver), sin regresión
        // posible. Bug real detectado con set.spk
        // (english.intersection(spanish)).
        const KT_NATIVE_METHOD_COLLISIONS = new Set(['fill', 'max', 'min', 'sorted']);
        if (!KT_NATIVE_METHOD_COLLISIONS.has(node.name)) {
          // Si el nombre es una función libre conocida (prelude o userFuncs),
          // convertir a llamada libre: intersection(a,b), union(a,b), etc.
          // Si NO es una función conocida, es probablemente un closure
          // almacenado en un hash (p.ej. ciudad.set(val) de spkui) —
          // usar __sporkCall(__sporkProp(obj, "method"), listOf(args)).
          const isKnownFreeFunc = opts.isPreludeFunc
            ? opts.isPreludeFunc(node.name)
            : KT_PRELUDE_FUNCS.has(node.name);
          // No usar isUserFunc aquí: funciones de usuario llamadas como
          // métodos (app.state(), app.run(), etc.) son closures guardados
          // en un hash, NO la función libre top-level — añadir el receptor
          // como primer argumento sería incorrecto (arity mismatch).
          if (isKnownFreeFunc) {
            return recurse({
              type: 'Call', name: node.name, isMethod: false,
              args: [node.object ?? node.obj, ...argsArr],
            });
          }
          // Closure en hash → lookup dinámico
          const dynArgs = argsArr.length > 0 ? `, ${a0.join(', ')}` : '';
          return `__sporkCall(__sporkProp(${obj0}, "${node.name}"), listOf<Any?>(${a0.join(', ')}))`;
        }
        // Método no reconocido → emitir tal cual
        return `${obj0}.${sanitizeKtId(node.name)}(${args})`;
      }

      // Función no reconocida
      return `${sanitizeKtId(node.name ?? node.callee ?? 'call')}(${args})`;
    }

    // ── Acceso a miembros / índices ───────────────────────────────────────────

    // `obj.prop` en Spork es ambiguo en Kotlin: puede ser un campo de
    // struct (Kotlin SÍ tiene esa propiedad nativa) o una clave de hash
    // (Map<String, Any?> — que NO tiene ningún miembro llamado "prop").
    // Confirmado contra emitter_rs.ts: el target Rust jamás emite acceso
    // nativo aquí — TODO PropAccess pasa por spork_prop(&obj, "campo"), un
    // despachador dinámico que en runtime decide si es hash o struct. Se
    // porta el mismo diseño a Kotlin con __sporkProp (ver
    // KT_SPORK_PROP_RUNTIME en emitter_kt.ts) en vez de intentar probar
    // "es esto un struct conocido" en tiempo de compilación — ese intento
    // falla precisamente en el caso que rompía esto: una lista de hashes
    // iterada con el parámetro implícito de un bloque (`personas | sort_by
    // -> { _.edad }`), donde `_`/`it` nunca pasa por el tracking de tipos
    // de struct/mapVars que sí cubre una variable asignada por nombre.
    // __sporkProp acepta Any? (incluido null) sin necesitar !! en la
    // llamada, así que encadenar PropAccess sobre PropAccess (p. ej. el
    // resultado nullable de min_by/max_by seguido de otro ".nombre")
    // tampoco necesita tratamiento especial aquí.
    case 'Prop':
    case 'MemberAccess':
    case 'PropAccess': {
      // import.meta.dir → directorio del ejecutable actual (aproximación Kotlin)
      if (
        (node.prop === 'dir' || node.prop === 'url') &&
        node.object?.type === 'PropAccess' && node.object?.prop === 'meta' &&
        (node.object?.object?.type === 'Identifier' || node.object?.object?.type === 'Name') &&
        (node.object?.object?.name === 'import' || node.object?.object?.id === 'import')
      ) {
        return '(try { java.io.File(object {}::class.java.protectionDomain.codeSource.location.toURI()).parentFile?.absolutePath ?: System.getProperty("user.dir") } catch (_: Exception) { System.getProperty("user.dir") })';
      }
      // import.meta (sin .dir/.url) → directorio también
      if (
        node.prop === 'meta' &&
        (node.object?.type === 'Identifier' || node.object?.type === 'Name') &&
        (node.object?.name === 'import' || node.object?.id === 'import')
      ) {
        return '__sporkMetaObj';
      }
      { const mo = node.object ?? node.obj, mp = node.prop ?? node.property ?? node.name;
        if ((mo?.type === 'Identifier' || mo?.type === 'Name') && (mo.name ?? mo.id) === 'Math') {
          const C: Record<string, string> = { PI: 'Math.PI', E: 'Math.E', TAU: '(2.0 * Math.PI)', SQRT2: 'Math.sqrt(2.0)', LN2: 'Math.log(2.0)', LN10: 'Math.log(10.0)' };
          if (C[mp]) return C[mp];
        } }
      const obj  = recurse(node.object ?? node.obj);
      const prop = String(node.prop ?? node.property ?? node.name ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      return `__sporkProp(${obj}, "${prop}")`;
    }

    case 'Index':
    case 'IndexAccess':
    case 'Subscript': {
      const objNode = node.object ?? node.obj;
      let obj = recurse(objNode);
      // Encadenar índices sobre un hash (nested["user"]["nombre"]) no
      // compila tal cual: Map.get() siempre devuelve V? (nullable, por si
      // la clave no existe), así que volver a indexar sobre ESE resultado
      // hace falta un !! explícito en Kotlin — kotlinc lo rechaza con
      // "only safe (?.) or non-null asserted (!!.) calls are allowed on a
      // nullable receiver". Spork no tiene ese concepto: un hash anidado
      // se indexa en cadena sin más. Solo se añade !! cuando el receptor
      // es, a su vez, OTRO acceso por índice — un acceso simple
      // (`s["a"]`) se deja igual, porque imprimir/usar null ahí es válido
      // y el !! sería ruido (y además podría reventar en runtime si la
      // clave de verdad falta, cosa que un acceso simple no debería hacer).
      const chained = objNode && (objNode.type === 'Index' || objNode.type === 'IndexAccess' || objNode.type === 'Subscript');
      if (chained) obj = `(${obj})!!`;
      const idx = unparen(recurse(node.index ?? node.key));
      // Contexto que admite nil (print, interpolación, comparación con nil): fuera de rango / clave ausente → nil
      const tol = !!node.__tol;
      if (tol) {
        if (opts.isMapVar && opts.isMapVar(objNode)) return `${obj}[${idx}]`;
        const oty: string = objNode?.__ty ?? '';
        if (oty.startsWith('arr:') && !(opts.isDynamic && opts.isDynamic(objNode))) return `${obj}.getOrNull(${idx})`;
        return `__pdIdx(${obj}, ${idx})`;
      }
      const result = `${obj}[${idx}]`;
      // Map.get() en Kotlin siempre devuelve V? — usar el resultado tal
      // cual en aritmética o comparaciones (precios[n] > 1.2) revienta
      // con "operator call is prohibited on a nullable receiver". Si
      // opts.isMapVar confirma que el objeto indexado es un Map
      // conocido, se añade !! al resultado completo — igual de seguro
      // tanto si el contexto exige no-nulidad (ahí hace falta) como si
      // no (println admite V? igual, y !! sobre un tipo genuinamente
      // nullable nunca es "unnecessary" para kotlinc, así que no avisa).
      // Sin el hook (o con una List, donde get() no es nullable) se
      // deja igual que siempre.
      if (opts.isMapVar && opts.isMapVar(objNode)) return `${result}!!`;
      return result;
    }

    case 'SliceAccess': {
      // Los límites llegan en node.from/node.to/node.step (igual que los lee
      // emitter_rs.ts) — NO en node.start/node.end, que no existen en este
      // nodo y antes hacían que from/to cayeran siempre al default y TODO
      // slice (sin importar sus límites reales) se emitiera como
      // ${obj}.drop(0), la cadena/lista intacta. Tampoco había soporte de
      // step, así que "x"[::-1] no tenía forma de funcionar. __sporkSlice
      // (emitter_kt.ts, KT_SPORK_SLICE_RUNTIME) centraliza la semántica de
      // índices negativos/step al estilo Python para String y List<*> por
      // igual. Bug real detectado con pru.spk.
      const obj  = recurse(node.object);
      const from = node.from ? recurse(node.from) : 'null';
      const to   = node.to   ? recurse(node.to)   : 'null';
      const step = node.step ? recurse(node.step) : 'null';
      return `__sporkSlice(${obj}, ${from}, ${to}, ${step})`;
    }

    // ── Colecciones literales ─────────────────────────────────────────────────

    case 'List':
    case 'Array':
    case 'ArrayLiteral': {
      const elemNodes = node.elements ?? node.items ?? [];
      const elems = elemNodes.map((e: any) => recurse(e)).join(', ');
      // Lista vacía ([] en el .spk) sin elementos de los que inferir tipo
      // Y sin contexto que lo fuerce (var resultado = mutableListOf(),
      // sin anotación) — kotlinc no puede inferir T y pide especificarlo
      // explícitamente ("cannot infer type for type parameter 'T'").
      // Mismo Any? dinámico que usa el resto de este runtime. Bug real
      // detectado con range_ops_2.spk (resultado = []).
      if (elemNodes.length) {
        const isNumLit = (e: any) => e?.type === 'Literal' && /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(String(e.value ?? e.raw ?? ''));
        const isFloatLit = (e: any) => isNumLit(e) && /[.eE]/.test(String(e.value ?? e.raw));
        if (elemNodes.every(isNumLit) && elemNodes.some(isFloatLit) && elemNodes.some((e: any) => !isFloatLit(e))) {
          return `mutableListOf<Double>(${elemNodes.map((e: any) => isFloatLit(e) ? recurse(e) : `${recurse(e)}.toDouble()`).join(', ')})`;
        }
      }
      return elemNodes.length ? `mutableListOf(${elems})` : 'mutableListOf<Any?>()';
    }

    case 'Dict':
    case 'Object':
    case 'HashLiteral': {
      const pairs = (node.pairs ?? node.entries ?? []).map((e: any) => {
        // pairs puede ser [key, val] o {key, value}
        const k = Array.isArray(e) ? recurse(e[0]) : recurse(e.key);
        const v = Array.isArray(e) ? recurse(e[1]) : recurse(e.value);
        return `${k} to ${v}`;
      });
      // Mismo motivo que la lista vacía de arriba (preventivo): {} sin
      // pares da "mutableMapOf()", que kotlinc tampoco puede tipar sin
      // contexto (K, V inferibles).
      {
        const pn: any[] = node.pairs ?? node.entries ?? [];
        const lit = (e: any) => Array.isArray(e) ? e[1] : e.value;
        const kind = (v: any): string | null => {
          if (v?.type === 'InterpolatedString') return 'String';
          if (v?.type !== 'Literal') return null;
          const t = String(v.value ?? v.raw ?? '');
          if (/^-?\d+$/.test(t)) return 'Int';
          if (/^-?\d+\.\d+$/.test(t)) return 'Double';
          if (/^["']/.test(t)) return 'String';
          if (t === 'true' || t === 'false') return 'Boolean';
          return null;
        };
        const ks = pn.map((e: any) => kind(lit(e)));
        if (!node.__anyVals && ks.length && ks[0] && ks.every((x: string | null) => x === ks[0])) return `mutableMapOf<String, ${ks[0]}>(${pairs.join(', ')})`;
      }
      return pairs.length ? `mutableMapOf<String, Any?>(${pairs.join(', ')})` : 'mutableMapOf<String, Any?>()';
    }

    case 'TupleLiteral': {
      const elems = (node.elements ?? []).map((e: any) => recurse(e));
      if (elems.length === 2) return `Pair(${elems.join(', ')})`;
      if (elems.length === 3) return `Triple(${elems.join(', ')})`;
      return `listOf(${elems.join(', ')})`;
    }

    // ── Rango ─────────────────────────────────────────────────────────────────

    case 'Range':
    case 'RangeOp': {
      const fromNode = node.from ?? node.left;
      const toNode   = node.to   ?? node.right;
      let from_ = recurse(fromNode);
      let to_   = recurse(toNode);
      const excl  = node.exclusive ?? (node.op === '..<' || node.op === '...');
      // Si from/to dependen de un valor Any? (p. ej. un parámetro sin tipo
      // como "n" en fib(n)), ni from_ <= to_ NI el propio ".."/"downTo" de
      // Kotlin compilan sobre Any? (exigen Int/Long/Char concretos) — se
      // fuerza a Int con __sporkNum(...).toInt(), igual que el resto de
      // este runtime coacciona Any? a Double para aritmética. Una vez
      // coaccionados, el resto del case (comparación y construcción del
      // rango) queda igual, porque ya son Int de verdad. Bug real
      // detectado con recursion_mutual.spk (for i in 2..n dentro de
      // fib(n: Any?)).
      if (opts.isDynamic && (opts.isDynamic(fromNode) || opts.isDynamic(toNode))) {
        from_ = `__sporkNum(${from_}).toInt()`;
        to_   = `__sporkNum(${to_}).toInt()`;
      }
      // Kotlin's ".." SIEMPRE es ascendente: si from > to, "5..1" da un
      // rango VACÍO (no cuenta hacia atrás), no [5,4,3,2,1]. Spork sí
      // espera el paso inferido según la dirección (comentario del propio
      // range_ops_2.spk: "Rango descendente — paso inferido
      // automáticamente"). from/to pueden ser expresiones dinámicas (no
      // solo literales), así que la dirección se decide en RUNTIME con un
      // if, no en compilación. (from..to) y (from downTo to) comparten
      // supertipo IntProgression (IntRange lo extiende), así que el
      // if/else sigue siendo un Iterable<Int> válido en cualquier sitio
      // donde ya se usaba un Range (toMutableList, for, filter, length...).
      // Exclusivo descendente: downTo es inclusivo en ambos extremos, así
      // que excluir "to" al bajar significa parar un paso antes (to + 1).
      // Bug real detectado con range_ops_2.spk.
      // Extremos literales enteros (1..65, 10..1): la dirección se conoce al compilar → rango directo, sin el if de runtime.
      if (/^-?\d+$/.test(from_) && /^-?\d+$/.test(to_)) {
        const a = parseInt(from_, 10), b = parseInt(to_, 10);
        return a <= b ? (excl ? `(${a} until ${b})` : `(${a}..${b})`)
                      : (excl ? `(${a} downTo ${b + 1})` : `(${a} downTo ${b})`);
      }
      return excl
        ? `(if (${from_} <= ${to_}) (${from_} until ${to_}) else (${from_} downTo (${to_} + 1)))`
        : `(if (${from_} <= ${to_}) (${from_}..${to_}) else (${from_} downTo ${to_}))`;
    }

    // ── Pipe ─────────────────────────────────────────────────────────────────

    case 'Pipe': {
      // expr | nombre                 →  nombre(expr)
      // expr | nombre(args..., bloque) →  nombre(expr, args..., bloque)
      // Igual que en emitter_rs.ts (case 'Pipe'): cuando la derecha ya es un
      // Call, no se recursa tal cual (eso perdería el valor de la izquierda
      // como argumento) — se construye un Call sintético con el valor de la
      // izquierda como primer argumento, delante de los que ya traía el Call
      // original (típicamente un Block/Lambda, p. ej. "x | each -> { ... }"),
      // y se reemite como una llamada normal para que pase por el mismo
      // switch de funciones stdlib (case 'Call' de arriba).
      if (node.right?.type === 'Call' && !node.right.isMethod) {
        const syntheticCall = { ...node.right, args: [node.left, ...(node.right.args ?? [])] };
        return recurse(syntheticCall);
      }
      // `datos | uniq` / `... | sort` — identificador SUELTO a la derecha
      // (sin paréntesis ni bloque). Antes esto construía el texto a mano
      // con sanitizeKtId (que solo escapa keywords de Kotlin), nunca
      // pasaba por el switch de funciones del prelude de abajo — así que
      // "uniq"/"sort" salían literales sin traducir a .distinct()/.sort(),
      // mientras que la forma con bloque ("filter -> {...}") sí
      // funcionaba porque ahí node.right ya es un Call de verdad. Mismo
      // arreglo que la rama de arriba: construir un Call sintético (sin
      // argumentos propios, solo el valor de la izquierda) y re-recursar,
      // para que SÍ pase por ese switch.
      if (node.right?.type === 'Identifier') {
        const syntheticCall = { type: 'Call', name: node.right.name, args: [node.left], isMethod: false };
        return recurse(syntheticCall);
      }
      const left_ = recurse(node.left);
      const fn_   = recurse(node.right);
      return `${fn_}(${left_})`;
    }

    // ── Lambdas / bloques ─────────────────────────────────────────────────────

    case 'Lambda': {
      const params = (node.params ?? []).map((p: any) =>
        sanitizeKtId(typeof p === 'string' ? p : (p.name ?? p))
      ).join(', ');
      let bodyNodes: any[] = node.body ?? [];
      // Un lambda Kotlin no admite `return` sin etiqueta salvo que se pase
      // inline a una función inline — y los closures de Spork (->(){...})
      // casi siempre se guardan o se devuelven como valor, no se invocan
      // inline. Como el valor de un lambda Kotlin ya es su última expresión,
      // un `return <valor>` en posición final es exactamente eso: se
      // "destapa" a la expresión pelada en vez de dejar la palabra clave
      // `return`, que kotlinc rechaza ahí con "'return' is prohibited here".
      if (bodyNodes.length && bodyNodes[bodyNodes.length - 1]?.type === 'Return') {
        const last = bodyNodes[bodyNodes.length - 1];
        bodyNodes = [...bodyNodes.slice(0, -1), last.value ?? { type: 'Literal', value: 'Unit' }];
      }
      const body = stmts
        ? stmts(bodyNodes)
        : bodyNodes.map(recurse).filter(Boolean).join('; ');
      return params ? `{ ${params} -> ${body} }` : `{ ${body} }`;
    }

    case 'Block': {
      const params = (node.params ?? []).map((p: any) =>
        sanitizeKtId(typeof p === 'string' ? p : (p.name ?? p))
      ).join(', ');
      const bodyNodes: any[] = node.body ?? [];
      const body = stmts
        ? stmts(bodyNodes)
        : bodyNodes.map(recurse).filter(Boolean).join('; ');
      return params ? `{ ${params} -> ${body} }` : `{ ${body} }`;
    }

    // ── Comprensión de listas ─────────────────────────────────────────────────

    case 'ListComp': {
      const elem   = recurse(node.element);
      const iter   = recurse(node.iterable);
      const varN   = sanitizeKtId(node.variable ?? node.var ?? 'x');
      const filter = node.condition
        ? `.filter { ${varN} -> ${recurse(node.condition)} }`
        : '';
      return `(${iter})${filter}.map { ${varN} -> ${elem} }.toMutableList()`;
    }

    // ── Await / Yield / Spread ────────────────────────────────────────────────

    case 'Await':  return recurse(node.expr ?? node.value ?? node.argument ?? node.call ?? node.callee);
    case 'Yield':  return recurse(node.value ?? node.expr);

    case 'Spread':
      // Campo confirmado en parser.ts:382,422,732 — todos usan 'argument'.
      return `*${recurse(node.argument)}.toTypedArray()`;

    case 'KwargsSpread':
      // **config ya es un Map<String, Any?> en tiempo de ejecución — el
      // parámetro kwargs del lado receptor (ver emitKtParamList) es
      // exactamente eso, así que basta reenviarlo tal cual como argumento
      // posicional. ANTES esto se comentaba (`/* **x */`) y el argumento
      // desaparecía sin error de compilación: opts caía en su default
      // emptyMap() en vez de recibir los valores reales.
      // Campo confirmado en parser.ts:728 — `args.push({ type: 'KwargsSpread',
      // argument: ctx.parseExpr(), line })`.
      return recurse(node.argument);

    // ── Instanciación ─────────────────────────────────────────────────────────

    case 'NewInstance': {
      const cls  = sanitizeKtId(node.className ?? node.name ?? '');
      const args = (node.args ?? []).map((a: any) => recurse(a)).join(', ');
      return `${cls}(${args})`;
    }

    // ── If como expresión ─────────────────────────────────────────────────────

    case 'IfStatement':
    case 'If': {
      const test_     = recurse(node.test);
      const consBody  = Array.isArray(node.consequent ?? node.body)
        ? (node.consequent ?? node.body ?? []) : [node.consequent ?? node.body];
      const altBody   = node.alternate
        ? (Array.isArray(node.alternate) ? node.alternate : [node.alternate]) : null;
      const consExpr  = consBody.length ? recurse(consBody[consBody.length - 1]) : 'Unit';
      const altExpr   = altBody?.length ? recurse(altBody[altBody.length - 1]) : 'Unit';
      return `if (${test_}) ${consExpr} else ${altExpr}`;
    }

    // ── Fallback ──────────────────────────────────────────────────────────────

    case 'FunctionExpr': {
      const feParams = (node.params ?? []).map((p: any) =>
        sanitizeKtId(typeof p === 'string' ? p : (p.name ?? p))
      ).join(', ');
      let feBody: any[] = node.body ?? [];
      if (feBody.length && feBody[feBody.length - 1]?.type === 'Return') {
        const last = feBody[feBody.length - 1];
        feBody = [...feBody.slice(0, -1), last.value ?? { type: 'Literal', value: null }];
      }
      const feBodyStr = stmts
        ? stmts(feBody)
        : feBody.map(recurse).filter(Boolean).join('; ');
      return feParams ? `{ ${feParams} -> ${feBodyStr} }` : `{ ${feBodyStr} }`;
    }

    case 'BeginRescue': {
      const brTryBody = stmts
        ? stmts(node.body ?? [])
        : (node.body ?? []).map(recurse).filter(Boolean).join('; ');
      const brRescueVar = node.rescueVar ?? '_ex';
      const brRescueBody = node.rescue != null
        ? (stmts ? stmts(node.rescue) : (node.rescue ?? []).map(recurse).filter(Boolean).join('; '))
        : null;
      if (brRescueBody != null) {
        return `run { try { ${brTryBody} } catch (${brRescueVar}: Exception) { ${brRescueBody} } }`;
      }
      return `run { try { ${brTryBody} } catch (_ex: Exception) { } }`;
    }

    default: {
      warn?.(`emitKtExprBase: nodo desconocido '${node.type}'`);
      if (node.name)            return sanitizeKtId(node.name);
      if (node.value !== undefined) return JSON.stringify(node.value);
      return `/* ${node.type ?? '?'} */`;
    }
  }
}
