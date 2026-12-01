import { recv } from './jsparen';
// prelude_js.ts — generación de código JS (bun) de cada función del prelude + sobrescrituras de Bun (JS_MAPPING).
// Extraído de prelude.ts;
// se eliminaron las restricciones de tipo en tiempo de ejecución (la inferencia ya las comprueba), PLOT, SQL y WEB.
type TranspilerFunc = (args: string[]) => string;

// ═══ Utilidades de generación ═══════════════════════════════════════════════════════════
// Cada mapeo recibe el TEXTO de sus argumentos y devuelve una expresión JS que el emitter inserta tal cual.
// Reglas que siguen todas las plantillas de este fichero:
//  1. Un argumento que la plantilla usa más de una vez, o dentro de una lambda o bucle, se evalúa UNA sola vez:
//     con once() o pasándolo como parámetro de una IIFE  ((__a, __b) => ...)(a, b).
//  2. Los nombres internos llevan prefijo `__`, para no capturar variables del usuario cuyo texto queda
//     dentro de la plantilla (un `x` o `i` del programa dentro de una lambda con parámetro `x`/`i`).
//  3. La salida es una expresión atómica (usable como operando): ver harden().

const SIMPLE_ARG = /^(?:[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*|-?\d+(?:\.\d+)?n?|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')$/;
/** Identificador, ruta a.b.c o literal: se puede repetir en la plantilla sin evaluar nada dos veces. */
const isSimple = (s?: string): boolean => s === undefined || SIMPLE_ARG.test(s.trim());

/**
 * Evalúa una sola vez cada argumento no trivial: ((__o0) => (cuerpo))(arg).
 * `body` recibe los nombres a usar en la plantilla (el propio texto si es simple).
 * `protect` limita la protección a esos índices (el resto se inserta tal cual: útil si se usa una sola vez).
 * Si el cuerpo contiene `await` la IIFE es async y se espera.
 */
function once(args: string[], body: (...names: string[]) => string, protect?: number[]): string {
  const taken = args.join('\u0000');
  const names: string[] = [], params: string[] = [], vals: string[] = [];
  args.forEach((a, i) => {
    if (isSimple(a) || (protect && !protect.includes(i))) { names.push(a !== undefined && /^-?\d/.test(a.trim()) ? `(${a})` : a); return; }  // (5).length: un número seguido de `.` no es sintaxis válida
    let n = `__o${i}`;
    while (taken.includes(n)) n += '_';
    names.push(n); params.push(n); vals.push(a);
  });
  const out = body(...names);
  if (!params.length) return out;
  const p = params.join(', '), v = vals.join(', ');
  return out.includes('await') ? `(await (async (${p}) => (${out}))(${v}))` : `((${p}) => (${out}))(${v})`;
}

/** `await x` no se puede usar como operando de `.`/`[]` (await f().length espera el .length): se envuelve en paréntesis. */
export const harden = (m: Record<string, TranspilerFunc>): Record<string, TranspilerFunc> =>
  Object.fromEntries(Object.entries(m).map(([k, f]) => [k, (a: string[]) => {
    const s = f(a);
    return /^\s*await\b/.test(s) ? `(${s})` : s;
  }]));

// write: salida SIN salto de línea; concatena los argumentos como texto (no los suma).
const writeCode = (args: string[]): string =>
  `(void process.stdout.write(${args.length ? args.map(a => `String(${a})`).join(' + ') : '""'}))`;

// input(prompt): lee UNA línea de stdin. Un único iterador compartido (globalThis.__spk_stdin) conserva las líneas
// ya recibidas cuando la entrada llega por pipe; devuelve "" al llegar a EOF.
const inputCode = ([p]: string[]): string => `(await (async (__p) => {
  if (__p) process.stdout.write(String(__p));
  const __it = (globalThis.__spk_stdin ??= console[Symbol.asyncIterator]());
  const __r = await __it.next();
  return __r.done ? "" : String(__r.value).replace(/\\r$/, "");
})(${p ?? '""'}))`;

// format("{0}-{1}", a, b): una sola pasada, sustituye TODAS las apariciones y no interpreta `$&` ni `$1` del valor.
const formatCode = ([f, ...args]: string[]): string =>
  `((__f, __v) => String(__f).replace(/\\{(\\d+)\\}/g, (__m, __i) => (+__i < __v.length ? String(__v[+__i]) : __m)))(${f}, [${args.join(', ')}])`;

// min/max sin spread (Math.min(...arr) revienta la pila con arrays grandes); NaN contagia como en Math.min.
const extremum = (a: string, cmp: '<' | '>', init: string): string =>
  `((__a) => { let __m = ${init}; for (const __x of __a) { const __v = Number(__x); if (__v !== __v) return NaN; if (__v ${cmp} __m) __m = __v; } return __m; })(${a})`;

// min_by / max_by: la función de clave se llama una vez por elemento; vacío → null.
const byKey = (a: string, f: string, cmp: '<' | '>'): string =>
  `((__a, __f) => { let __best = null, __bk, __first = true; for (const __x of __a) { const __k = __f(__x); if (__first || __k ${cmp} __bk) { __best = __x; __bk = __k; __first = false; } } return __best; })(${a}, ${f})`;

// Agrupaciones: claves como texto y sin tocar el prototipo ("constructor", "__proto__", "toString" son claves normales).
const countBy = (a: string, f: string): string =>
  `((__a, __f) => { const __m = new Map(); for (const __x of __a) { const __k = String(__f(__x)); __m.set(__k, (__m.get(__k) ?? 0) + 1); } return Object.fromEntries(__m); })(${a}, ${f})`;
const groupBy = (a: string, f: string): string =>
  `((__a, __f) => { const __m = new Map(); for (const __x of __a) { const __k = String(__f(__x)); if (!__m.has(__k)) __m.set(__k, []); __m.get(__k).push(__x); } return Object.fromEntries(__m); })(${a}, ${f})`;

// pick / omit (también select_keys / reject_keys): claves comparadas como texto; admite pick(h, [..]) o pick(h, a, b).
// pick omite las claves que no existen (igual que el runtime de C#).
const KEYLIST = `const __l = (__ks.length === 1 && Array.isArray(__ks[0]) ? __ks[0] : __ks).map(String);`;
const pickCode = (a: string, ks: string[]): string =>
  `((__o, __ks) => { ${KEYLIST} return Object.fromEntries(__l.filter((__k) => Object.hasOwn(__o, __k)).map((__k) => [__k, __o[__k]])); })(${a}, [${ks.join(', ')}])`;
const omitCode = (a: string, ks: string[]): string =>
  `((__o, __ks) => { ${KEYLIST} const __s = new Set(__l); return Object.fromEntries(Object.entries(__o).filter(([__k]) => !__s.has(__k))); })(${a}, [${ks.join(', ')}])`;

// pow(a, b, m): con enteros usa BigInt (Math.pow(a,b) % m pierde precisión por encima de 2^53); resultado en [0, m).
const powCode = ([a, b, c]: string[]): string => c
  ? `((__b, __e, __m) => { const __ok = (v) => typeof v === 'bigint' || Number.isInteger(v); if (__ok(__b) && __ok(__e) && __ok(__m) && BigInt(__e) >= 0n && BigInt(__m) !== 0n) { const __big = [__b, __e, __m].some((v) => typeof v === 'bigint'); const __n = BigInt(__m) < 0n ? -BigInt(__m) : BigInt(__m); let __r = 1n % __n, __x = ((BigInt(__b) % __n) + __n) % __n, __k = BigInt(__e); while (__k > 0n) { if (__k & 1n) __r = (__r * __x) % __n; __x = (__x * __x) % __n; __k >>= 1n; } return __big ? __r : Number(__r); } return Math.pow(Number(__b), Number(__e)) % Number(__m); })(${a}, ${b}, ${c})`
  : `Math.pow(${a}, ${b})`;

// CSV compartido por read_csv/from_csv y write_csv/to_csv: comillas "..." con "" escapado, \r\n o \n, líneas vacías ignoradas.
export const csvParse = (text: string): string => `((__s) => {
  __s = String(__s ?? '');
  const __rows = []; let __row = [], __f = '', __q = false;
  const __end = () => { __row.push(__f); __f = ''; if (!(__row.length === 1 && __row[0] === '')) __rows.push(__row); __row = []; };
  for (let __i = 0; __i < __s.length; __i++) {
    const __c = __s[__i];
    if (__q) { if (__c === '"') { if (__s[__i + 1] === '"') { __f += '"'; __i++; } else __q = false; } else __f += __c; }
    else if (__c === '"' && __f === '') __q = true;
    else if (__c === ',') { __row.push(__f); __f = ''; }
    else if (__c === '\\n') __end();
    else if (__c !== '\\r') __f += __c;
  }
  if (__f !== '' || __row.length) __end();
  const [__h, ...__body] = __rows;
  return __h ? __body.map((__r) => Object.fromEntries(__h.map((__k, __j) => [__k, __r[__j] ?? null]))) : [];
})(${text})`;
export const csvStringify = (rows: string): string => `((__rows) => {
  if (!__rows?.length) return '';
  const __h = Object.keys(__rows[0]);
  const __cell = (__v) => { const __t = __v == null ? '' : Array.isArray(__v) ? __v.join(',') : typeof __v === 'object' ? JSON.stringify(__v) : String(__v); return /[",\\r\\n]/.test(__t) ? '"' + __t.replace(/"/g, '""') + '"' : __t; };
  return [__h.map(__cell).join(','), ...__rows.map((__r) => __h.map((__k) => __cell(__r[__k])).join(','))].join('\\n');
})(${rows})`;

// run / run_args / run_lines: stdout y stderr se leen a la vez (si no, un proceso que llena una tubería se queda colgado);
// args puede ser un array o un texto separado por espacios.
const runCode = (exe: string, args?: string, stdin?: string): string => `(await (async (__exe, __args, __in) => {
  const __argv = Array.isArray(__args) ? __args.map(String) : String(__args ?? '').trim().split(/\\s+/).filter(Boolean);
  const __proc = Bun.spawn([String(__exe), ...__argv], {
    stdin: __in != null ? new TextEncoder().encode(String(__in)) : undefined,
    stdout: 'pipe', stderr: 'pipe'
  });
  const [__out, __err] = await Promise.all([new Response(__proc.stdout).text(), new Response(__proc.stderr).text()]);
  const __code = await __proc.exited;
  return { stdout: __out.trimEnd(), stderr: __err.trimEnd(), exit_code: __code, lines: __out.split(/\\r?\\n/).filter(Boolean) };
})(${exe}, ${args ?? 'undefined'}, ${stdin ?? 'undefined'}))`;

// Comando de shell (cmd /c en Windows, sh -c en el resto): devuelve stdout sin espacios en los extremos.
const shellCode = (a: string): string =>
  `await (async (__c) => { const __sh = process.platform === 'win32' ? ['cmd', '/c'] : ['sh', '-c']; const __p = Bun.spawn([...__sh, String(__c)], { stdout: 'pipe', stderr: 'inherit' }); const __o = await new Response(__p.stdout).text(); await __p.exited; return __o.trim(); })(${a})`;

const appendCode = ([a, b]: string[]): string =>
  `await (async (__f, __d) => { const { appendFile } = await import('node:fs/promises'); await appendFile(__f, String(__d)); })(${a}, ${b})`;

export const BASE_MAPPING: Record<string, TranspilerFunc> = {

    // ── Conversiones de tipo ──────────────────────────────────────────────────
    "int":      ([a]) => `Math.trunc(Number(${a}))`,
    "int64":    ([a]) => `BigInt(Math.trunc(Number(${a})))`,
    "bigint":   ([a]) => `BigInt(${a})`,
    "long":     ([a]) => `BigInt(Math.trunc(Number(${a})))`,
    "float":    ([a]) => `Number(${a})`,
    "str":      ([a]) => `String(${a})`,
    "bool":     ([a]) => `Boolean(${a})`,
    "array":    ([a]) => `Array.from(${a} ?? [])`,

    // ── I/O ───────────────────────────────────────────────────────────────────
    "print":     (args) => `console.log(${args.length ? args.join(', ') : ''})`,
    // write: salida síncrona SIN salto de línea (para construir líneas con write+print)
    // write_ es alias interno usado por print(..., end="")
    "write":     writeCode,
    "write_":    writeCode,
    "p":         (args) => `console.log(${args.length ? args.join(', ') : ''})`,
    "puts":      (args) => `console.log(${args.length ? args.join(', ') : ''})`,
    "printn":    (args) => `console.log(${args.length ? args.join(', ') : ''})`,
    "pp":        ([a])  => `console.log(JSON.stringify(${a}, null, 2))`,
    "input":     inputCode,
    "print_err": ([a])  => `process.stderr.write(String(${a}) + "\\n")`,
    "warn":      ([a])  => `console.warn(${a})`,
    "debug":     ([a])  => `console.debug(${a})`,
    "verbose":   ([a])  => `console.debug("[verbose]", ${a})`,
    "raise":     ([a])  => `(() => { throw new Error(${a}) })()`,

    // ── Inspección ────────────────────────────────────────────────────────────
    "id":         ([a]) => `(${a})`,
    "type":       ([a]) => once([a], A => `(Array.isArray(${A}) ? 'array' : typeof ${A})`),
    "type_of":    ([a]) => once([a], A => `(Array.isArray(${A}) ? 'array' : typeof ${A})`),
    "len":        ([a]) => once([a], A => `(typeof ${A} === 'string' || Array.isArray(${A}) ? ${A}.length : ${A} == null ? 0 : typeof ${A} === 'object' ? Object.keys(${A}).length : String(${A}).length)`),
    "nil_q":      ([a]) => `(${a} == null)`,
    "not_nil_q":  ([a]) => `(${a} != null)`,
    "is_nil":     ([a]) => `(${a} == null)`,
    "is_int_q":   ([a]) => once([a], A => `(typeof ${A} === 'number' && Number.isInteger(${A}))`),
    "is_str_q":   ([a]) => `(typeof ${a} === 'string')`,
    "is_array_q": ([a]) => `Array.isArray(${a})`,
    "is_hash_q":  ([a]) => once([a], A => `(typeof ${A} === 'object' && !Array.isArray(${A}) && ${A} !== null)`),
    "is_bool_q":  ([a]) => `(typeof ${a} === 'boolean')`,
    "defined_q":  ([a]) => `(typeof (${a}) !== 'undefined')`,
    "empty_q":    ([a]) => once([a], A => `(${A} == null || (Array.isArray(${A}) ? ${A}.length === 0 : typeof ${A} === 'object' ? Object.keys(${A}).length === 0 : String(${A}).trim() === ''))`),

    // ── Strings ───────────────────────────────────────────────────────────────
    "upcase":      ([a])       => `${recv(a)}.toUpperCase()`,
    "downcase":    ([a])       => `${recv(a)}.toLowerCase()`,
    "to_upper":    ([a])       => `${recv(a)}.toUpperCase()`,
    "to_lower":    ([a])       => `${recv(a)}.toLowerCase()`,
    "strip":       ([a])       => `${recv(a)}.trim()`,
    "chomp":       ([a])       => `${recv(a)}.trimEnd()`,
    "length":      ([a])       => `${recv(a)}.length`,
    "chars":       ([a])       => `[...(${a})]`,
    "lines":       ([a])       => `${recv(a)}.split("\\n")`,
    "trim_start":  ([a])       => `${recv(a)}.trimStart()`,
    "trim_end":    ([a])       => `${recv(a)}.trimEnd()`,
    "pad_left":    ([a, b])    => `${recv(a)}.padStart(${b})`,
    "pad_right":   ([a, b])    => `${recv(a)}.padEnd(${b})`,
    "index_of":    ([a, b])    => `${recv(a)}.indexOf(${b})`,
    "substring":   ([a, b, c]) => c ? `${recv(a)}.substring(${b}, ${c})` : `${recv(a)}.substring(${b})`,
    "slice":       ([a, b, c]) => c ? `${recv(a)}.slice(${b}, ${c})` : `${recv(a)}.slice(${b})`,
    "include_q":   ([a, b])    => `${recv(a)}.includes(${b})`,
    "contains":    ([a, b])    => `${recv(a)}.includes(${b})`,
    "split":       ([a, b])    => `${recv(a)}.split(${b ?? '" "'})`,
    "replace":     ([a, b, c]) => once([a, b, c], (A, B, C) => `${recv(A)}.replaceAll(${B}, () => ${C})`, [2]),
    "starts_q":    ([a, b])    => `${recv(a)}.startsWith(${b})`,
    "starts_with": ([a, b])    => `${recv(a)}.startsWith(${b})`,
    "ends_q":      ([a, b])    => `${recv(a)}.endsWith(${b})`,
    "ends_with":   ([a, b])    => `${recv(a)}.endsWith(${b})`,
    "repeat":      ([a, n])    => `${recv(a)}.repeat(${n})`,
    "match_q":     ([a, b])    => `(new RegExp(${b}).test(${a}))`,
    "scan":        ([a, b])    => `([...(${a}).matchAll(new RegExp(${b}, 'g'))].map(m => m[0]))`,
    // xml_tag(texto, tag) — extrae el contenido de texto del primer <tag>...</tag>
    // que aparezca en el string (admite atributos en la etiqueta de apertura,
    // p.ej. <fecha formato="iso">...</fecha>). Devuelve "N/A" si no hay match.
    // Pensado para XML simple/plano (feeds, APIs legacy) sin necesidad de un
    // parser DOM completo — uso típico: xml_tag(xml, "temperatura").
    "xml_tag":     ([a, b])    => `(((__s, __t) => { const __m = String(__s).match(new RegExp('<' + __t + '(?:\\\\s[^>]*)?>([\\\\s\\\\S]*?)<\\\\/' + __t + '>')); return __m ? __m[1].trim() : "N/A"; })(${a}, ${b}))`,
    // xml_section(texto, tag) — extrae el bloque <tag>...</tag> COMPLETO (con
    // sus propios sub-tags incluidos) como substring. Útil para acotar el
    // contexto de búsqueda antes de llamar a xml_tag y evitar ambigüedad
    // cuando el mismo nombre de tag se repite en distintas secciones del XML
    // (p.ej. <icono> dentro de <dia> y también dentro de <hora>):
    //   d = xml_section(xml, "dia"); xml_tag(d, "icono")
    "xml_section": ([a, b])    => `(((__s, __t) => { const __m = String(__s).match(new RegExp('<' + __t + '(?:\\\\s[^>]*)?>[\\\\s\\\\S]*?<\\\\/' + __t + '>')); return __m ? __m[0] : ""; })(${a}, ${b}))`,
    "gsub":        ([a, b, c]) => `${recv(a)}.replace(new RegExp(${b}, 'g'), ${c})`,
    "sub":         ([a, b, c]) => `${recv(a)}.replace(new RegExp(${b}), ${c})`,
    "format":      formatCode,
    "sprintf":     formatCode,
    "unichr":      ([a])       => `String.fromCodePoint(${a})`,
    "reverse":     ([a])       => once([a], A => `(typeof ${A} === 'string' ? [...${A}].reverse().join('') : [...${A}].reverse())`),
    "word_wrap":   ([a, n])    => `((__s, __w) => String(__s).replace(new RegExp('(.{1,' + __w + '})(\\\\s|$)', 'g'), (__m) => __m.trim() + '\\n').trimEnd())(${a}, ${n})`,
    "center":      ([a, n])    => once([a, n], (A, N) => `${recv(A)}.padStart(Math.floor((${N} + (${A}).length) / 2)).padEnd(${N})`),
    "count_substr":([a, b])    => `((__s, __t) => { __s = String(__s); __t = String(__t); if (!__t) return 0; let __c = 0, __i = 0; while ((__i = __s.indexOf(__t, __i)) !== -1) { __c++; __i += __t.length; } return __c; })(${a}, ${b})`,
    "to_hex":      ([a])       => `(Number(${a}).toString(16))`,
    "from_hex":    ([a])       => `parseInt(${a}, 16)`,

    // ── Arrays ────────────────────────────────────────────────────────────────
    "size":      ([a])    => once([a], A => `(Array.isArray(${A}) ? ${A}.filter(x => x != null).length : 0)`),
    "first":     ([a])    => `(${a})[0]`,
    "last":      ([a])    => `${recv(a)}.at(-1)`,
    "list":      ([a])    => a ? once([a], A => `(Array.isArray(${A}) || typeof ${A} === 'string' ? [...${A}] : [${A}])`) : `[]`,
    "push":      ([a, b]) => once([a, b], (A, B) => `(${A}.push(${B}), ${A})`, [0]),
    "pop":       ([a])    => `${recv(a)}.pop()`,
    "shift":     ([a])    => `${recv(a)}.shift()`,
    "unshift":   ([a, b]) => once([a, b], (A, B) => `(${A}.unshift(${B}), ${A})`, [0]),
    "uniq":      ([a])    => `[...new Set(${a})]`,
    "sort":      ([a])    => `[...(${a})].sort((a,b) => a < b ? -1 : a > b ? 1 : 0)`,
    "sort_by":   ([a, b]) => `((__a, __f) => Array.from(__a, (__x) => [__f(__x), __x]).sort((__p, __q) => __p[0] < __q[0] ? -1 : __p[0] > __q[0] ? 1 : 0).map((__p) => __p[1]))(${a}, ${b})`,
    "reverse_a": ([a])    => `[...(${a})].reverse()`,
    "sample":    ([a])    => once([a], A => `${A}[Math.floor(Math.random() * ${A}.length)]`),
    "shuffle":   ([a])    => `((__a) => { __a = [...__a]; for (let __i = __a.length - 1; __i > 0; __i--) { const __j = Math.floor(Math.random() * (__i + 1)); [__a[__i], __a[__j]] = [__a[__j], __a[__i]]; } return __a; })(${a})`,
    "compact":   ([a])    => `${recv(a)}.filter(x => x != null)`,
    "join":      ([a, b]) => `${recv(a)}.join(${b ?? '""'})`,
    "flat":      ([a])    => `${recv(a)}.flat(Infinity)`,
    "flatten":   ([a])    => `${recv(a)}.flat(Infinity)`,
    "zip":       ([a, b]) => `((__a, __b) => Array.from(__a, (__v, __i) => [__v, __b[__i]]))(${a}, ${b})`,
    "take":      ([a, b]) => `${recv(a)}.slice(0, ${b})`,
    "drop":      ([a, b]) => `${recv(a)}.slice(${b})`,
    "index":     ([a, b]) => `${recv(a)}.indexOf(${b})`,
    "sum":       ([a])    => `${recv(a)}.reduce((s,x) => s + x, 0)`,
    "mean":      ([a])    => once([a], A => `(${A}.reduce((__s, __x) => __s + __x, 0) / ${A}.length)`),
    "min_a":     ([a])    => extremum(a, '<', 'Infinity'),
    "max_a":     ([a])    => extremum(a, '>', '-Infinity'),
    "map":             ([a, b])    => `${recv(a)}.map(${b})`,
    "filter":          ([a, b])    => `${recv(a)}.filter(${b})`,
    // times: ver SHARED_OVERRIDES
    "any_q":           ([a, b])    => `${recv(a)}.some(${b})`,
    "all_q":           ([a, b])    => `${recv(a)}.every(${b})`,
    "none_q":          ([a, b])    => `(!(${a}).some(${b}))`,

    "partition":       ([a, b])    => `((__a, __f) => { const __y = [], __n = []; for (const __x of __a) (__f(__x) ? __y : __n).push(__x); return [__y, __n]; })(${a}, ${b})`,
    "min_by":          ([a, b])    => byKey(a, b, '<'),
    "max_by":          ([a, b])    => byKey(a, b, '>'),
    "each":            ([a, b])    => `((__a) => { __a.forEach(${b}); return __a; })(${a})`,
    "tap":             ([a, b])    => `((__v) => { (${b})(__v); return __v; })(${a})`,
    "find_index":      ([a, b])    => `${recv(a)}.findIndex(${b})`,
    "index_of_q":      ([a, b])    => `${recv(a)}.findIndex(${b})`,
    "frequencies":     ([a])       => countBy(a, '(__x) => __x'),
    "sum_by":          ([a, b])    => once([a, b], (A, B) => `${A}.reduce((__s, __x) => __s + ${B}(__x), 0)`),
    "average":         ([a])       => once([a], A => `(${A}.reduce((__s, __x) => __s + __x, 0) / ${A}.length)`),
    "average_by":      ([a, b])    => once([a, b], (A, B) => `(${A}.reduce((__s, __x) => __s + ${B}(__x), 0) / ${A}.length)`),
    "zip_with":        ([a, b, f]) => `((__a, __b, __f) => Array.from(__a, (__x, __i) => __f(__x, __b[__i])))(${a}, ${b}, ${f})`,
    "sliding":         ([a, n])    => `((__a, __n) => { __n = Math.max(1, Math.trunc(__n) || 0); const __r = []; for (let __i = 0; __i + __n <= __a.length; __i++) __r.push(__a.slice(__i, __i + __n)); return __r; })(${a}, ${n})`,
    "flat_map_deep":   ([a, b])    => `${recv(a)}.flatMap(${b}).flat(Infinity)`,
    "to_pairs":        ([a])       => `${recv(a)}.map((v,i) => [i,v])`,
    "from_pairs":      ([a])       => `Object.fromEntries(${a})`,
    "find":            ([a, b])    => `${recv(a)}.find(${b})`,
    "tally":           ([a])       => countBy(a, '(__x) => __x'),
    "group_by":        ([a, b])    => groupBy(a, b),
    "count":           ([a, b])    => b ? `${recv(a)}.filter(${b}).length` : `${recv(a)}.length`,

    "reject":          ([a, b])    => once([a, b], (A, B) => `${A}.filter((__x) => !${B}(__x))`),
    "pluck":           ([a, b])    => once([a, b], (A, B) => `${A}.map((__x) => __x[${B}])`),

    "pick":            ([a, ...ks]) => pickCode(a, ks),
    "omit":            ([a, ...ks]) => omitCode(a, ks),
    "assoc":           ([a, b, c]) => `({...(${a}), [${b}]: ${c}})`,
    "dissoc":          ([a, b])    => `((__o, __k) => Object.fromEntries(Object.entries(__o).filter(([__e]) => __e !== String(__k))))(${a}, ${b})`,

    "deep_get":        ([a, b])    => `${recv(b)}.split('.').reduce((o,k)=>o?.[k], ${a})`,
    "deep_set":        ([a, b, c]) => `((o,path,v) => { const keys=path.split('.'); const r=JSON.parse(JSON.stringify(o)); let cur=r; for(let i=0;i<keys.length-1;i++) cur=cur[keys[i]]; cur[keys[keys.length-1]]=v; return r })(${a},${b},${c})`,

    "partial":         ([f, ...args]) => `((__f, __p) => (...__r) => __f(...__p, ...__r))(${f}, [${args.join(', ')}])`,
    "compose":         (fns)       => `((__fs) => (__x) => __fs.reduce((__v, __f) => __f(__v), __x))([${[...fns].reverse().join(', ')}])`,
    "pipe":            (fns)       => `((__fs) => (__x) => __fs.reduce((__v, __f) => __f(__v), __x))([${fns.join(', ')}])`,

    "reduce":          ([a, b, c]) => c
      ? `${recv(a)}.reduce(${b}, ${c})`
      : `((arr,fn) => arr.length===0 ? null : arr.reduce(fn))(${a},${b})`,

    "await_all":       ([a])       => `(await Promise.all(${a}))`,
    "await_map":       ([a, b])    => once([a, b], (A, B) => `(await Promise.all(${A}.map(async (__x) => ${B}(__x))))`),
    "await_filter":    ([a, b])    => once([a, b], (A, B) => `((await Promise.all(${A}.map(async (__x) => [await ${B}(__x), __x]))).filter(([__ok]) => __ok).map(([, __x]) => __x))`),

    // DEPRECATED (kept for compat): use reduce above
    "reduce_compat": ([a, b, c]) => c ? `${recv(a)}.reduce(${b}, ${c})` : `${recv(a)}.reduce(${b})`,
    "each_with_index": ([a, b])    => once([a, b], (A, B) => `${A}.forEach((__v, __i) => ${B}(__v, __i))`),
    "flat_map":        ([a, b])    => `${recv(a)}.flatMap(${b})`,
    "group_by_key":    ([a, b])    => `((__a, __key) => ${groupBy('__a', '(__x) => __x[__key]')})(${a}, ${b})`,
    "product":         ([a])       => `${recv(a)}.reduce((p,x) => p*x, 1)`,
    "each_slice":      ([a, n, b]) => `((__a, __n, __f) => { __n = Math.max(1, Math.trunc(__n) || 0); for (let __i = 0; __i < __a.length; __i += __n) __f(__a.slice(__i, __i + __n)); })(${a}, ${n}, ${b})`,
    "chunk":           ([a, n])    => `((__a, __n) => { __n = Math.max(1, Math.trunc(__n) || 0); const __r = []; for (let __i = 0; __i < __a.length; __i += __n) __r.push(__a.slice(__i, __i + __n)); return __r; })(${a}, ${n})`,
    "intersection":    ([a, b])    => `((__a, __s) => __a.filter((__x) => __s.has(__x)))(${a}, new Set(${b}))`,
    // Alias: "intersect" es el nombre más natural como verbo (ej. Python
    // usa set.intersection(), pero mucha gente escribe intuitivamente
    // intersect() en su lugar) — sin este alias, intersect(...) no
    // coincidía con ningún prelude conocido y se emitía tal cual (llamada
    // a una función inexistente, "intersect is not defined" en runtime).
    "intersect":       ([a, b])    => `((__a, __s) => __a.filter((__x) => __s.has(__x)))(${a}, new Set(${b}))`,
    "intersec":        ([a, b])    => `((__a, __s) => __a.filter((__x) => __s.has(__x)))(${a}, new Set(${b}))`,
    "union":           ([a, b])    => `[...new Set([...(${a}), ...(${b})])]`,
    "difference":      ([a, b])    => `((__a, __s) => __a.filter((__x) => !__s.has(__x)))(${a}, new Set(${b}))`,
    "rotate":          ([a, n])    => `((__a, __n) => __a.slice(__n).concat(__a.slice(0, __n)))(${a}, ${n})`,
    "fill":            ([n, v])    => `Array.from({length: ${n}}, () => ${v})`,
    "count_by":        ([a, b])    => countBy(a, b),
    "zip_hash":        ([a, b])    => `((__k, __v) => Object.fromEntries(Array.from(__k, (__x, __i) => [__x, __v[__i]])))(${a}, ${b})`,

    // ── Hashes ────────────────────────────────────────────────────────────────
    "keys":           ([a])           => `Object.keys(${a})`,
    "values":         ([a])           => `Object.values(${a})`,
    "has_key_q":      ([a, b])        => `((__o, __k) => __o != null && typeof __o === 'object' && !Array.isArray(__o) && Object.hasOwn(__o, __k))(${a}, ${b})`,
    "has":            ([a, b])        => `((__o, __k) => __o != null && typeof __o === 'object' && !Array.isArray(__o) && Object.hasOwn(__o, __k))(${a}, ${b})`,
    // El valor por defecto se pasa como thunk: solo se evalúa si la clave no existe (fetch_or(h, "k", raise("falta"))).
    "fetch_or":       ([a, b, c])     => c ? `((__o, __k, __d) => (__o != null && typeof __o === 'object' && Object.hasOwn(__o, __k) ? __o[__k] : __d()))(${a}, ${b}, () => ${c})` : `(${a})[${b}]`,
    "delete":         ([a, b])        => once([a, b], (A, B) => `(delete ${A}[${B}], ${A})`, [0]),
    "merge":          ([a, b])        => `({...(${a}), ...(${b})})`,
    "merge_b":        ([a, b])        => `(Object.assign(${a}, ${b}))`,
    "deep_merge":     ([a, b])        => `(JSON.parse(JSON.stringify(Object.assign({}, ${a}, ${b}))))`,
    "dig":            ([a, ...keys])  => `(${a})${keys.map(k => `?.[${k}]`).join('')}`,
    "to_a":           ([a])           => `Object.entries(${a})`,
    "invert":         ([a])           => `Object.fromEntries(Object.entries(${a}).map(([k,v]) => [v,k]))`,
    "map_values":     ([a, b])        => once([a, b], (A, B) => `Object.fromEntries(Object.entries(${A}).map(([__k, __v]) => [__k, ${B}(__v)]))`),
    "transform_keys": ([a, b])        => once([a, b], (A, B) => `Object.fromEntries(Object.entries(${A}).map(([__k, __v]) => [${B}(__k), __v]))`),
    "rename_key":     ([a, b, c])     => `(({ [${b}]: _v, ...rest }) => ({ ...rest, [${c}]: _v }))(${a})`,
    "select_keys":    ([a, ...ks])    => pickCode(a, ks),
    "reject_keys":    ([a, ...ks])    => omitCode(a, ks),
    "from_json_ht":   ([a])           => `JSON.parse(${a})`,

    // ── Numeric / Math ────────────────────────────────────────────────────────
    "abs":         ([a])       => `Math.abs(${a})`,
    "sqrt":        ([a])       => `Math.sqrt(${a})`,
    "typeof":      ([a])       => `(typeof (${a}))`,
    "ceil":        ([a])       => `Math.ceil(${a})`,
    "floor":       ([a])       => `Math.floor(${a})`,
    "truncate":    ([a])       => `Math.trunc(${a})`,
    "round":       ([a, b])    => b ? `parseFloat((${a}).toFixed(${b}))` : `Math.round(${a})`,
    "sin":         ([a])       => `Math.sin(${a})`,
    "cos":         ([a])       => `Math.cos(${a})`,
    "tan":         ([a])       => `Math.tan(${a})`,
    "asin":        ([a])       => `Math.asin(${a})`,
    "acos":        ([a])       => `Math.acos(${a})`,
    "atan":        ([a])       => `Math.atan(${a})`,
    "atan2":       ([a, b])    => `Math.atan2(${a}, ${b})`,
    "log":         ([a, b])    => b ? `(Math.log(${a}) / Math.log(${b}))` : `Math.log(${a})`,
    "log10":       ([a])       => `Math.log10(${a})`,
    "exp":         ([a])       => `Math.exp(${a})`,
    "cbrt":        ([a])       => `Math.cbrt(${a})`,
    "sign":        ([a])       => `Math.sign(${a})`,
    "even_q":      ([a])       => `((${a}) % 2 === 0)`,
    "odd_q":       ([a])       => `((${a}) % 2 !== 0)`,
    "is_nan_q":    ([a])       => `Number.isNaN(${a})`,
    "is_inf_q":    ([a])       => `(Math.abs(${a}) === Infinity)`,
    "is_finite_q": ([a])       => `Number.isFinite(${a})`,
    "deg_to_rad":  ([a])       => `((${a}) * Math.PI / 180)`,
    "rad_to_deg":  ([a])       => `((${a}) * 180 / Math.PI)`,
    "pow":         powCode,
    "mod":         ([a, b])    => once([a, b], (A, B) => `(((${A}) % (${B}) + (${B})) % (${B}))`),
    "gcd":         ([a, b])    => `((__x, __y) => { __x = Math.abs(__x); __y = Math.abs(__y); while (__y) { [__x, __y] = [__y, __x % __y]; } return __x; })(${a}, ${b})`,
    "lcm":         ([a, b])    => `((__x, __y) => { __x = Math.abs(__x); __y = Math.abs(__y); let __a = __x, __b = __y; while (__b) { [__a, __b] = [__b, __a % __b]; } return __a ? __x * __y / __a : 0; })(${a}, ${b})`,
    "clamp":       ([a, b, c]) => `Math.min(Math.max(${a}, ${b}), ${c})`,
    "bit_and":     ([a, b])    => `((${a}) & (${b}))`,
    "bit_or":      ([a, b])    => `((${a}) | (${b}))`,
    "bit_xor":     ([a, b])    => `((${a}) ^ (${b}))`,
    "bit_not":     ([a])       => `(~(${a}))`,
    "shl":         ([a, b])    => `((${a}) << (${b}))`,
    "shr":         ([a, b])    => `((${a}) >> (${b}))`,
    "divmod":      ([a, b])    => once([a, b], (A, B) => `[Math.trunc((${A}) / (${B})), (${A}) % (${B})]`),

    // ── Callables ─────────────────────────────────────────────────────────────
    "call":   ([a, ...rest]) => `(${a})(${rest.join(', ')})`,
    "invoke": ([a, ...rest]) => `(${a})(${rest.join(', ')})`,

    // ── Filesystem (Bun/Node) ─────────────────────────────────────────────────
    "pwd":            ()       => `process.cwd()`,
    "script_dir":     ()       => `(import.meta.dir ?? process.cwd())`,
    "cd":             ([a])    => `process.chdir(${a})`,
    "ls":             ([a])    => `await (async()=>{const{readdir}=await import('node:fs/promises');return readdir(${a??'"."'})})()`,
    "dir":            ([a])    => `await (async()=>{const{readdir}=await import('node:fs/promises');return readdir(${a??'"."'})})()`,
    "mkdir":          ([a])    => `await (async()=>{const{mkdir}=await import('node:fs/promises');await mkdir(${a},{recursive:true})})()`,
    "deltree":        ([a])    => `await (async()=>{const{rm}=await import('node:fs/promises');await rm(${a},{recursive:true,force:true})})()`,
    "cls":            ()       => `process.stdout.write("\\x1Bc")`,
    "clear":          ()       => `process.stdout.write("\\x1Bc")`,
    "f_read":         ([a])    => `await Bun.file(${a}).text()`,
    "f_write":        ([a, b]) => `await Bun.write(${a}, ((__v) => (typeof __v === 'string' || ArrayBuffer.isView(__v) || __v instanceof ArrayBuffer || __v instanceof Blob) ? __v : String(__v))(${b}))`,
    "f_append":       appendCode,
    "f_exists_q":     ([a])    => `await Bun.file(${a}).exists()`,
    "file_exists_q":  ([a])    => `await Bun.file(${a}).exists()`,
    "dir_exists_q":   ([a])    => `await (async()=>{try{const{stat}=await import('node:fs/promises');return (await stat(${a})).isDirectory()}catch{return false}})()`,
    "dir_move_q":     ([a, b]) => `await (async()=>{try{const{rename}=await import('node:fs/promises');await rename(${a},${b});return true}catch{return false}})()`,
    "f_delete":       ([a])    => `await (async()=>{const{unlink}=await import('node:fs/promises');await unlink(${a})})()`,
    // process.platform ('win32'/'darwin'/'linux') — usado para decidir
    // nombres/paths de binarios específicos por SO (ej. spkui vs spkui.exe).
    "platform":        ()       => `process.platform`,
    // Archivo temporal con prefijo/extensión dados, en el directorio temp
    // del SO (node:os tmpdir()). No hace falta crearlo: solo devuelve el
    // path, igual que Bun/Node esperan que luego se escriba con f_write.
    "temp_file":       ([a, b]) => `await (async()=>{const{tmpdir}=await import('node:os');const{join}=await import('node:path');return join(tmpdir(), (${a}??'')+Math.random().toString(36).slice(2)+(${b}??''))})()`,
    // Busca un ejecutable en las carpetas de PATH (equivalente a `which`/`where`).
    // Devuelve el path completo, o "" si no se encuentra en ninguna carpeta.
    "which":           ([a])    => `await (async (__n) => { const { delimiter, join } = await import('node:path'); const __exts = process.platform === 'win32' ? ['', ...(process.env.PATHEXT ?? '.EXE;.CMD;.BAT;.COM').toLowerCase().split(';')] : ['']; for (const __d of (process.env.PATH ?? '').split(delimiter)) { if (!__d) continue; for (const __e of __exts) { const __p = join(__d, String(__n) + __e); if (await Bun.file(__p).exists()) return __p; } } return ''; })(${a})`,
    "f_copy":         ([a, b]) => `await (async()=>{const{copyFile}=await import('node:fs/promises');await copyFile(${a},${b})})()`,
    "f_move":         ([a, b]) => `await (async()=>{const{rename}=await import('node:fs/promises');await rename(${a},${b})})()`,
    "f_rename":       ([a, b]) => `await (async (__a, __b) => { const __path = await import('node:path'); const { rename } = await import('node:fs/promises'); await rename(__a, __path.join(__path.dirname(__a), __b)); })(${a}, ${b})`,
    "f_lines":        ([a])    => `(await Bun.file(${a}).text()).split("\\n")`,
    "f_glob":         ([a])    => `await Array.fromAsync(new Bun.Glob(${a}).scan("."))`,
    "make":           ([a])    => `await Bun.write(${a}, "")`,
    "read_bytes":     ([a])    => `await Bun.file(${a}).bytes()`,
    "write_bytes":    ([a, b]) => `await Bun.write(${a}, new Uint8Array(${b}))`,
    "read_json":      ([a])    => `await Bun.file(${a}).json()`,
    "write_json":     ([a, b]) => `await Bun.write(${a}, JSON.stringify(${b}, null, 2))`,
    "read_csv":       ([a])    => csvParse(`await Bun.file(${a}).text()`),
    "write_csv":      ([a, b]) => `await Bun.write(${a}, ${csvStringify(b)})`,
    "dir_list":       ([a])    => `await (async()=>{const{readdir}=await import('node:fs/promises');const es=await readdir(${a},{withFileTypes:true});return es.filter(e=>e.isDirectory()).map(e=>e.name)})()`,
    "dir_list_files": ([a])    => `await (async()=>{const{readdir}=await import('node:fs/promises');const es=await readdir(${a},{withFileTypes:true});return es.filter(e=>e.isFile()).map(e=>e.name)})()`,

    // ── Path (node:path) ──────────────────────────────────────────────────────
    "path_combine":     (args) => `(await import('node:path')).join(${args.join(', ')})`,
    "path_join":        (args) => `(await import('node:path')).join(${args.join(', ')})`,
    "path_combine_q":   (args) => `(await import('node:path')).join(${args.join(', ')})`,
    "path_base":        ([a])    => `(await import('node:path')).basename(${a})`,
    "path_name":        ([a])    => `(await import('node:path')).basename(${a})`,
    "path_dir":         ([a])    => `(await import('node:path')).dirname(${a})`,
    "path_exists_q":    ([a])    => `await (async()=>{try{await(await import('node:fs/promises')).access(${a});return true}catch{return false}})()`,
    "path_extension":   ([a])    => `(await import('node:path')).extname(${a})`,
    "path_ext":         ([a])    => `(await import('node:path')).extname(${a})`,
    "path_noextension": ([a])    => `await (async(__p)=>{const{basename,extname}=await import('node:path');return basename(__p,extname(__p))})(${a})`,
    "path_stem":        ([a])    => `await (async(__p)=>{const{basename,extname}=await import('node:path');return basename(__p,extname(__p))})(${a})`,
    "path_absolute":    ([a])    => `(await import('node:path')).resolve(${a})`,
    "path_abs":         ([a])    => `(await import('node:path')).resolve(${a})`,
    "path_relative":    ([a, b]) => `(await import('node:path')).relative(${a},${b})`,

    // ── Fechas ────────────────────────────────────────────────────────────────
    "now":           ()         => `new Date()`,
    "today":         ()         => `new Date(new Date().toDateString())`,
    "timestamp":     ()         => `new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15)`,
    "year":          ()         => `new Date().getFullYear()`,
    "month":         ()         => `(new Date().getMonth() + 1)`,
    "day":           ()         => `new Date().getDate()`,
    "date_parse":    ([a])      => `new Date(${a})`,
    "date_format":   ([a, b])   => `((__d,__fmt)=>{if(!__fmt||__fmt==='medium')return __d.toLocaleDateString('es',{dateStyle:'medium'});if(__fmt==='iso'||__fmt==="'iso'"||__fmt==='"iso"')return __d.toISOString().slice(0,10);if(__fmt==='long')return __d.toLocaleDateString('es',{dateStyle:'long'});if(__fmt==='short')return __d.toLocaleDateString('es',{dateStyle:'short'});return __d.toLocaleDateString('es',{dateStyle:'medium'})})(${a},${b})`,
    "date_add":      ([a, b])   => `new Date((${a}).getTime() + (${b}) * 86400000)`,
    "date_diff":     ([a, b])   => `(((${b}).getTime() - (${a}).getTime()) / 86400000)`,
    "date_before_q": ([a, b])   => `((${a}) < (${b}))`,
    "date_after_q":  ([a, b])   => `((${a}) > (${b}))`,

    // ── Red ───────────────────────────────────────────────────────────────────
    "http_get":    ([a])    => `(await fetch(${a}).then(r=>r.text()))`,
    // http_post(url[, cuerpo]): el texto va tal cual, nada/null = sin cuerpo, el resto (hash, array, número…) como JSON.
    // Igual en los tres targets (Bun, Rust, Kotlin). Un estado HTTP de error devuelve el texto de la respuesta; solo un fallo de red lanza.
    "http_post":   ([a, b]) => `(await ((__u, __b) => fetch(__u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: __b == null ? undefined : (typeof __b === 'string' ? __b : JSON.stringify(__b)) }).then(r => r.text()))(${a}, ${b}))`,
    "http_head":   ([a])    => `(await fetch(${a},{method:'HEAD'}).then(r=>Object.fromEntries(r.headers.entries())))`,
    "fetch_json":  ([a])    => `(await fetch(${a}).then(r=>r.json()))`,
    "download":    ([a, b]) => `await (async (__u, __f) => { const __r = await fetch(__u); if (!__r.ok) throw new Error('download ' + __r.status + ': ' + __u); await Bun.write(__f, __r); })(${a}, ${b})`,
    "dns_resolve": ([a])    => `await (async()=>{const{promises:{resolve}}=await import('node:dns');return resolve(${a})})()`,
    "port_open_q": ([a, b]) => `await (async (__h, __p) => { try { const __net = await import('node:net'); return await new Promise((__res) => { const __s = __net.createConnection({ host: __h, port: __p }); __s.setTimeout(1000); __s.on('connect', () => { __s.destroy(); __res(true); }); __s.on('error', () => __res(false)); __s.on('timeout', () => { __s.destroy(); __res(false); }); }); } catch { return false; } })(${a}, ${b})`,
    "ping_q":      ([a])    => `await (async (__h) => { try { const __w = process.platform === 'win32' ? ['-n', '1', '-w', '1000'] : process.platform === 'darwin' ? ['-c', '1', '-W', '1000'] : ['-c', '1', '-W', '1']; const __p = Bun.spawn(['ping', ...__w, String(__h)], { stdout: 'ignore', stderr: 'ignore' }); return (await __p.exited) === 0; } catch { return false; } })(${a})`,
    "my_ip":       ()       => `(await fetch('https://api.ipify.org').then(r=>r.text()))`,

    // zip_*: los argumentos se evalúan antes de construir el comando (nunca se pega su TEXTO en PowerShell) y se escapan las comillas simples.
    // stdout y stderr se leen a la vez: con 'pipe' sin leer, un zip con muchos archivos llenaría la tubería y se colgaría.
    "zip_create":  ([a, b]) => `await (async (__z, __src) => { const __q = (s) => String(s).replace(/'/g, "''"); const __sh = process.platform === 'win32' ? ['powershell', '-NoProfile', '-Command', "Compress-Archive -Path '" + __q(__src) + "' -DestinationPath '" + __q(__z) + "' -Force"] : ['zip', '-r', String(__z), String(__src)]; const __p = Bun.spawn(__sh, { stdout: 'pipe', stderr: 'pipe' }); const [__o, __e] = await Promise.all([new Response(__p.stdout).text(), new Response(__p.stderr).text()]); if ((await __p.exited) !== 0) throw new Error('zip_create failed: ' + (__e.trim() || __o.trim())); })(${a}, ${b})`,
    "zip_extract": ([a, b]) => `await (async (__z, __dst) => { const __q = (s) => String(s).replace(/'/g, "''"); const __sh = process.platform === 'win32' ? ['powershell', '-NoProfile', '-Command', "Expand-Archive -LiteralPath '" + __q(__z) + "' -DestinationPath '" + __q(__dst) + "' -Force"] : ['unzip', '-o', '-q', String(__z), '-d', String(__dst)]; const __p = Bun.spawn(__sh, { stdout: 'pipe', stderr: 'pipe' }); const [__o, __e] = await Promise.all([new Response(__p.stdout).text(), new Response(__p.stderr).text()]); if ((await __p.exited) !== 0) throw new Error('zip_extract failed: ' + (__e.trim() || __o.trim())); })(${a}, ${b})`,
    // zip_list: nombres de las entradas (unzip -Z1; tar -tf en Windows, donde bsdtar lee zip).
    "zip_list":    ([a])    => `await (async (__z) => { const __sh = process.platform === 'win32' ? ['tar', '-tf', String(__z)] : ['unzip', '-Z1', String(__z)]; const __p = Bun.spawn(__sh, { stdout: 'pipe', stderr: 'pipe' }); const [__o, __e] = await Promise.all([new Response(__p.stdout).text(), new Response(__p.stderr).text()]); if ((await __p.exited) !== 0) throw new Error('zip_list failed: ' + __e.trim()); return __o.split(/\\r?\\n/).filter(Boolean); })(${a})`,

    // ── Crypto / Hash ─────────────────────────────────────────────────────────
    "sha256":        ([a]) => `new Bun.CryptoHasher('sha256').update(${a}).digest('hex')`,
    "sha1":          ([a]) => `new Bun.CryptoHasher('sha1').update(${a}).digest('hex')`,
    "md5":           ([a]) => `new Bun.CryptoHasher('md5').update(${a}).digest('hex')`,
    "base64_encode": ([a]) => `Buffer.from(${a}).toString('base64')`,
    "base64_decode": ([a]) => `Buffer.from(${a},'base64').toString('utf8')`,

    // ── run / run_args (Bun.spawn) ────────────────────────────────────────────
    "run":      ([exe, args, stdin]) => runCode(exe, args, stdin),
    "run_args": ([exe, args, stdin]) => runCode(exe, args, stdin),

    // ── Matrices ──────────────────────────────────────────────────────────────
    "mat_new":   ([r, c, fill]) => `((__r, __c) => Array.from({ length: __r }, () => Array.from({ length: __c }, () => ${fill ?? '0'})))(${r}, ${c})`,
    "mat_get":   ([m, i, j])    => `(${m})[${i}][${j}]`,
    "mat_set":   ([m, i, j, v]) => once([m, i, j, v], (M, I, J, V) => `(${M}[${I}][${J}] = ${V}, ${M})`, [0]),
    "mat_add":   ([a, b])       => `((__a, __b) => __a.map((__r, __i) => __r.map((__v, __j) => __v + __b[__i][__j])))(${a}, ${b})`,
    "mat_sub":   ([a, b])       => `((__a, __b) => __a.map((__r, __i) => __r.map((__v, __j) => __v - __b[__i][__j])))(${a}, ${b})`,
    "mat_mul":   ([a, b])       => `((__a, __b) => __a.map((__r) => __b[0].map((__c, __j) => __r.reduce((__s, __v, __k) => __s + __v * __b[__k][__j], 0))))(${a}, ${b})`,
    "mat_scale": ([m, k])       => `((__m, __k) => __m.map((__r) => __r.map((__v) => __v * __k)))(${m}, ${k})`,
    "mat_t":     ([m])          => once([m], M => `${M}[0].map((__c, __j) => ${M}.map((__r) => __r[__j]))`),
    "mat_rows":  ([m])          => `${recv(m)}.length`,
    "mat_cols":  ([m])          => `(${m})[0].length`,
    "mat_eye":   ([n])          => `((__n) => Array.from({ length: __n }, (__x, __i) => Array.from({ length: __n }, (__y, __j) => (__i === __j ? 1 : 0))))(${n})`,
    "mat_trace": ([m])          => `${recv(m)}.reduce((s,r,i)=>s+r[i],0)`,
    "mat_print": ([m])          => `${recv(m)}.forEach(r=>console.log(r.join('\\t')))`,
    "mat_eq":    ([a, b])       => `((__a, __b) => __a.every((__r, __i) => __r.every((__v, __j) => __v === __b[__i][__j])))(${a}, ${b})`,

    // ── Números complejos ─────────────────────────────────────────────────────
    "complex":   ([r, i])      => `({re:${r},im:${i}})`,
    "cpow":      ([base, exp]) => `((__b,__e)=>{const r=Math.pow(Math.hypot(__b.re??__b,__b.im??0),__e);const t=Math.atan2(__b.im??0,__b.re??__b)*__e;return{re:Math.round(r*Math.cos(t)*1e14)/1e14,im:Math.round(r*Math.sin(t)*1e14)/1e14}})(${base},${exp})`,
    "fmt_c": ([c]: string[]) =>
        '((__v)=>{if(typeof __v==="object"&&__v!==null&&"re" in __v){const re=Math.round(__v.re*1e10)/1e10;const im=Math.round(__v.im*1e10)/1e10;return(re+" + "+im+"i").replace("+ -","- ")}return String(__v)})'
        + `(${c})`,
    "conj":      ([c])  => once([c], C => `({re: ${C}.re, im: -${C}.im})`),
    "phase":     ([c])  => once([c], C => `Math.atan2(${C}.im, ${C}.re)`),
    "magnitude": ([c])  => once([c], C => `Math.hypot(${C}.re, ${C}.im)`),
    "is_prime":  ([a])  => `((__n)=>{if(__n<=1)return false;if(__n<=3)return true;if(__n%2===0||__n%3===0)return false;for(let i=5;i*i<=__n;i+=6)if(__n%i===0||__n%(i+2)===0)return false;return true})(${a})`,
    // ── JSON / CSV ────────────────────────────────────────────────────────────
    "to_json":   ([a]: string[]) => `JSON.stringify(${a})`,
    "from_json": ([a]: string[]) => `JSON.parse(${a})`,
    "json_parse":([a]: string[]) => `JSON.parse(${a})`,  // alias de from_json
    "to_csv":    ([a]: string[]) => csvStringify(a),
    "from_csv":  ([a]: string[]) => csvParse(a),

    // ── Misc ──────────────────────────────────────────────────────────────────
    "range": (args: string[]) => {
        const from = args.length > 1 ? args[0] : '0';
        const to   = args.length > 1 ? args[1] : args[0];
        const step = args.length > 2 ? args[2] : '1';
        // Extremos y paso enteros literales (range(1, 66)): el tamaño se conoce al compilar → Array.from directo, sin el helper genérico.
        // (hasta 5e6 elementos; más, o valores no literales, usan el helper de abajo)
        if (/^-?\d+$/.test(from) && /^-?\d+$/.test(to) && /^-?\d+$/.test(step) && Number(step) !== 0) {
          const f = Number(from), t = Number(to), st = Number(step);
          const n = Math.max(0, Math.ceil((t - f) / st)) || 0;
          if (n <= 5e6) return n === 0 ? `[]` : `Array.from({ length: ${n} }, (_, i) => ${f} + i${st === 1 ? '' : ' * ' + st})`;
        }
        // Devuelve un Array real (Array.isArray, JSON.stringify, console.log y len funcionan). Los elementos son
        // from + i*step (sin acumular error de coma flotante). Solo un rango enorme (> 5e6 elementos) se devuelve
        // como Proxy perezoso, pensado para `for x in range(1_000_000_000)` con break: length, índices e iteración.
        return `((__f, __t, __s) => {
  __f = Number(__f); __t = Number(__t); __s = Number(__s);
  if (!__s) throw new Error('range: el paso no puede ser 0');
  const __n = Math.max(0, Math.ceil((__t - __f) / __s)) || 0;
  const __at = (i) => __f + i * __s;
  if (__n <= 5e6) return Array.from({ length: __n }, (_, i) => __at(i));
  const __g = function* () { for (let i = 0; i < __n; i++) yield __at(i); };
  return new Proxy([], { get(_, k) {
    if (k === 'length') return __n;
    if (k === Symbol.iterator) return __g;
    if (typeof k === 'string' && /^\\d+$/.test(k)) { const i = +k; return i < __n ? __at(i) : undefined; }
    const a = Array.from(__g()); const v = a[k]; return typeof v === 'function' ? v.bind(a) : v;
  } });
})(${from}, ${to}, ${step})`;
    },
    "rand":      (args: string[]) => {
        // rand()          → Math.random() (float en [0,1)) — comportamiento original
        // rand(n)         → entero en [0, n) — comportamiento original
        // rand(min, max)  → entero INCLUSIVE en [min, max] — antes se ignoraba
        //                    el segundo argumento en silencio (usaba solo args[0]
        //                    vía destructuring [a]), así que rand(1, 20) terminaba
        //                    siendo Math.floor(Math.random() * 1), siempre 0.
        if (args.length > 1) {
          const [min, max] = args;
          return once([min, max], (A, B) => `(Math.floor(Math.random() * ((${B}) - (${A}) + 1)) + (${A}))`);
        }
        const [a] = args;
        return a ? `Math.floor(Math.random() * ${a})` : `Math.random()`;
    },
    "sleep":     ([a]: string[]) => `(await Bun.sleep(${a}))`,
    "exitp":     ([a]: string[]) => `process.exit(${a ?? '0'})`,
    // "" (no undefined) cuando la variable no existe — en Spork no hay
    // undefined, el idioma habitual es comparar contra "" (ej. find_spkui:
    // `if from_env != ""`), y process.env[x] sin esto da undefined, que
    // rompe esa comparación y cualquier llamada posterior que espere string.
    "env":       ([a]: string[]) => `(process.env[${a}] ?? "")`,
    "exec":      ([a]: string[]) => shellCode(a),
    "whoami":    () => `(process.env.USER ?? process.env.USERNAME ?? '')`,
    "hostname":  () => `await (async()=>{const{hostname}=await import('node:os');return hostname()})()`,
    "sorted":    (args: string[]) => `[...[${args.join(',')}]].sort((a,b)=>a<b?-1:a>b?1:0)`,

    // ── Fechas adicionales ────────────────────────────────────────────────────
    "hour":   () => `new Date().getHours()`,
    "minute": () => `new Date().getMinutes()`,
    "second": () => `new Date().getSeconds()`,
    "time":   () => `new Date().toTimeString().slice(0,8)`,
    "date":   () => `new Date().toLocaleDateString('es')`,

    // ── Constantes matemáticas ────────────────────────────────────────────────
    "PI":  () => `Math.PI`,
    "E":   () => `Math.E`,
    "TAU": () => `(Math.PI * 2)`,
    "INF": () => `Infinity`,
    "NAN": () => `NaN`,

    "max": (args: string[]) => args.length === 1
      ? extremum(`[].concat(${args[0]})`, '>', '-Infinity')
      : `Math.max(${args.join(', ')})`,
    "min": (args: string[]) => args.length === 1
      ? extremum(`[].concat(${args[0]})`, '<', 'Infinity')
      : `Math.min(${args.join(', ')})`,

    // ── Procesos ──────────────────────────────────────────────────────────────
    "run_lines": ([exe, args]: string[]) => `${runCode(exe, args)}.lines`,
    "ps_start":    ([a]: string[]) => `Bun.spawn(((__c) => Array.isArray(__c) ? __c : [__c])(${a}), { detached: true, stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' })`,
    // ps_wait acepta el objeto devuelto por ps_start/spawn o un pid (se sondea con kill(pid, 0); `sh -c wait` no ve procesos ajenos).
    "ps_wait":     ([a]: string[]) => `await (async (__x) => { if (__x && typeof __x === 'object' && 'exited' in __x) { await __x.exited; return; } const __pid = Number(__x); while (true) { try { process.kill(__pid, 0); } catch { return; } await Bun.sleep(100); } })(${a})`,
    "ps_output":   ([a]: string[]) => shellCode(a),
    "ps_exists_q": ([a]: string[]) => `await (async (__n) => { __n = String(__n); const __read = async (cmd) => { const __p = Bun.spawn(cmd, { stdout: 'pipe', stderr: 'ignore' }); const __o = await new Response(__p.stdout).text(); return [await __p.exited, __o]; }; try { if (process.platform === 'win32') { if (!/\\.\\w+$/.test(__n)) __n += '.exe'; const [, __o] = await __read(['tasklist', '/FI', 'IMAGENAME eq ' + __n, '/NH']); return __o.toLowerCase().includes(__n.toLowerCase()); } const [__c] = await __read(['pgrep', '-x', __n]); return __c === 0; } catch { try { const [, __o] = await __read(['ps', '-A', '-o', 'comm=']); return __o.split('\\n').some((l) => l.trim().split('/').pop() === __n); } catch { return false; } } })(${a})`,
    "ps_list":     () => `await (async () => { const __p = Bun.spawn(process.platform === 'win32' ? ['tasklist'] : ['ps', 'aux'], { stdout: 'pipe', stderr: 'ignore' }); const __o = await new Response(__p.stdout).text(); await __p.exited; return __o.trim(); })()`,
    "ps_kill":     ([a]: string[]) => `await (async (__n) => { __n = String(__n); try { if (process.platform === 'win32') { if (!/\\.\\w+$/.test(__n)) __n += '.exe'; await Bun.spawn(['taskkill', '/F', '/IM', __n], { stdout: 'ignore', stderr: 'ignore' }).exited; } else await Bun.spawn(['pkill', '-x', __n], { stdout: 'ignore', stderr: 'ignore' }).exited; } catch {} })(${a})`,
    "service_q":   ([a]: string[]) => `await (async (__n) => { try { if (process.platform === 'win32') { const __p = Bun.spawn(['sc', 'query', String(__n)], { stdout: 'pipe', stderr: 'ignore' }); const __o = await new Response(__p.stdout).text(); await __p.exited; return /RUNNING/.test(__o); } return (await Bun.spawn(['systemctl', 'is-active', '--quiet', String(__n)], { stdout: 'ignore', stderr: 'ignore' }).exited) === 0; } catch { return false; } })(${a})`,

    // ── spk.* — API nativa independiente de Bun ───────────────────────────────
    // Estos son alias con namespace spk.X que generan el mismo código que sus
    // equivalentes sin namespace. El emitter los intercepta en top-level para
    // casos especiales (spk.server, spk.get etc.), pero para uso como expresión
    // dentro de funciones o asignaciones el PRELUDE_MAPPING los resuelve aquí.
    // spk.server(puerto) { req => ... spk.respond(cuerpo, cabeceras) }  — servidor HTTP sobre Bun.serve.
    // El valor de retorno del bloque puede ser un spk.respond(...) (Response) o un texto.
    "spk.server":  ([p, h])  => `Bun.serve({ port: ${p}, hostname: '0.0.0.0', idleTimeout: 0, async fetch(__req) { const __r = await (${h ?? '(() => "")'})(__req); return __r instanceof Response ? __r : new Response(__r == null ? '' : (typeof __r === 'object' ? JSON.stringify(__r) : String(__r))); } }), console.log('spk.server corriendo en http://localhost:' + ${p} + '/')`,
    "spk.respond": ([b, h])  => `new Response(${b ?? "''"}, { headers: ${h ?? '{}'} })`,
    // fetch(url[, opciones]) → Response ya resuelta (res.body es un stream, res.status, res.ok…); añade User-Agent si no se dan opciones
    "fetch":       ([a, o])  => `(await fetch(${a}, ${o ?? "{ headers: { 'User-Agent': 'Spork/1.0 (https://github.com/uno_u_dos)' } }"}))`,
    "spk.read":    ([a])    => `await Bun.file(${a}).text()`,
    "spk.write":   ([a, b]) => `await Bun.write(${a}, ${b})`,
    "spk.append":  appendCode,
    "spk.spawn":   ([a, b]) => `Bun.spawn([${a}, ...(${b ?? '[]'})], { stdout: 'inherit', stderr: 'inherit' })`,
    "spk.env":     ([a])    => `(process.env[${a}] ?? null)`,
    "spk.args":    ()       => `process.argv.slice(2)`,
    "spk.exit":    ([a])    => `process.exit(${a ?? '0'})`,
    "spk.sleep":   ([a])    => `await Bun.sleep(${a ?? '0'})`,

};
export const PRELUDE_MAPPING: Record<string, TranspilerFunc> = harden(BASE_MAPPING);

// ── Sobrescrituras del target Bun (sobre PRELUDE_MAPPING) ───────────────────────────
export const SHARED_OVERRIDES: Record<string, (args: string[]) => string> = {
  "puts": (args) => `console.log(${args.join(", ")})`,
  "print":  (args) => `console.log(${args.join(", ")})`,
  "printn": (args) => `console.log(${args.join(", ")})`,
  "p":      (args) => `console.log(${args.join(", ")})`,
  "times":  ([n, fn])    => `((__n, __f) => { for (let __i = 0; __i < __n; __i++) __f(__i); })(Number(${n}), ${fn})`,
  "fetch_encoding": ([url, enc]) => {
    const e = enc ?? '"ISO-8859-1"';
    return `(await (async () => {
    const _r = await fetch(${url});
    if (!_r.ok) throw new Error('fetch ' + _r.status + ': ' + _r.url);
    const _b = await _r.arrayBuffer();
    const _ct = _r.headers.get('content-type') || '';
    const _m  = _ct.match(/charset=([^;]+)/i);
    const _e  = _m ? _m[1].trim() : String(${e}).replace(/^[\"]|[\"]$/g,'');
    return new TextDecoder(_e).decode(_b);
  })())`;
  },
  "fetch_auto": ([url]) => `(await (async () => {
    const _r = await fetch(${url});
    if (!_r.ok) throw new Error('fetch ' + _r.status + ': ' + _r.url);
    const _b = await _r.arrayBuffer();
    const _ct = _r.headers.get('content-type') || '';
    const _m  = _ct.match(/charset=([^;]+)/i);
    return new TextDecoder(_m ? _m[1].trim() : 'UTF-8').decode(_b);
  })())`,
  // fetch_all*: todas las peticiones a la vez (Promise.all, mismo orden que las URL) y error claro si el estado HTTP no es 2xx
  "fetch_all":          ([urls])      => `(await Promise.all((${urls}).map(u => fetch(u).then(r => { if (!r.ok) throw new Error('fetch ' + r.status + ': ' + u); return r.text(); }))))`,
  "fetch_all_json":     ([urls])      => `(await Promise.all((${urls}).map(u => fetch(u).then(r => { if (!r.ok) throw new Error('fetch ' + r.status + ': ' + u); return r.json(); }))))`,
  "fetch_all_encoding": ([urls, enc]) => {
    const e = enc ?? '"ISO-8859-1"';
    return `(await Promise.all((${urls}).map(async u => {
    const _r = await fetch(u);
    if (!_r.ok) throw new Error('fetch ' + _r.status + ': ' + u);
    const _b = await _r.arrayBuffer();
    const _ct = _r.headers.get('content-type') || '';
    const _m  = _ct.match(/charset=([^;]+)/i);
    const _e  = _m ? _m[1].trim() : String(${e}).replace(/^[\"]|[\"]$/g,'');
    return new TextDecoder(_e).decode(_b);
  })))`;
  },
};
const BUN_OVERRIDES: Record<string, (args: string[]) => string> = {
  "http_get":  ([url, hdrs]) => `(await (async()=>{const __r=await fetch(${url}${hdrs ? ',{headers:'+hdrs+'}' : ''});if(!__r.ok)throw new Error('http_get '+__r.status+': '+await __r.text().catch(()=>''));return __r.text();})())`,
  "from_json": ([a]) => `(JSON.parse(${a}))`,
  // spawn([cmd, ...args]) — lanza un proceso hijo SIN esperarlo (igual que
  // Bun.spawn nativo), para el patrón que usa spkui.spk en run(): lanzar
  // spkui.exe y seguir corriendo para atender callbacks mientras la ventana
  // está abierta (`let proc = spawn([_spkui_exe, htv_path])`, después
  // `while !proc.exited() { ... }`). Antes no existía NINGÚN mapping para
  // este nombre en el target bun/spkui — se emitía como llamada suelta a un
  // identificador inexistente ("ReferenceError: spawn is not defined"),
  // tenían implementación nativa en prelude.rs, target Rust).
  // stdio 'inherit' para que la consola/ventana del proceso hijo (spkui.exe
  // es un binario de ventana, no de consola, pero el patrón es genérico
  // para cualquier `spawn()`) se comporte igual que cuando spork.ts lanza
  // sus propios subprocesos (ver Bun.spawn(...) en el `import "spkui"` de
  // spork.ts — mismo stdio).
  "spawn": ([cmdArr]) => `(Bun.spawn(${cmdArr}, { stdin: 'inherit', stdout: 'inherit', stderr: 'inherit' }))`,
  // proc.exited() — chequeo SÍNCRONO de "¿ya terminó?", tal como lo usa el
  // `while !proc.exited() { ...; sleep(15) }` de run(). El Subprocess real
  // de Bun expone `.exited` como una PROMISE (se resuelve cuando termina),
  // no como una función sync — por eso no alcanza con pasar la llamada tal
  // cual. `exitCode` en cambio es `null` mientras el proceso sigue vivo y
  // pasa a ser un número en cuanto termina — chequeo síncrono exacto de lo
  // que spkui.spk necesita, sin await y sin bloquear el loop de polling.
  "exited": ([obj]) => `(${obj}.exitCode !== null)`,
  // Puente HTTP/SSE de spkui.spk en Bun (equivalente a spkui_bridge de libs/rust/prelude.rs):
  //   spkui_bridge_start(puerto)   servidor: GET /events (SSE), GET /cb/<id>, POST /event/<nombre>
  //   spkui_bridge_poll()          siguiente mensaje {kind:'cb',id} | {kind:'event',name,body}, o nil
  //   spkui_bridge_push_sse(texto) envía texto ya con formato SSE a todas las páginas conectadas
  // El estado va en globalThis (__spkuiQ cola, __spkuiC clientes SSE). El `await Bun.sleep` del bucle de run() cede el
  // control al event loop, que es lo que atiende las peticiones.
  "spkui_bridge_start": ([port]) => `((__p) => { const __q = (globalThis.__spkuiQ ??= []); const __c = (globalThis.__spkuiC ??= new Set()); const __enc = new TextEncoder(); const __cors = { 'Access-Control-Allow-Origin': '*' };
    globalThis.__spkuiSrv = Bun.serve({ port: Number(__p), hostname: '0.0.0.0', idleTimeout: 0, async fetch(req) {
      const u = new URL(req.url);
      if (req.method === 'GET' && u.pathname === '/events') { let ctl; return new Response(new ReadableStream({ start(c) { ctl = c; __c.add(c); c.enqueue(__enc.encode(': ok\\n\\n')); }, cancel() { __c.delete(ctl); } }), { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', ...__cors } }); }
      if (req.method === 'GET' && u.pathname.startsWith('/cb/')) { __q.push({ kind: 'cb', id: u.pathname.slice(4) }); return new Response('ok', { headers: __cors }); }
      if (req.method === 'POST' && u.pathname.startsWith('/event/')) { __q.push({ kind: 'event', name: u.pathname.slice(7), body: await req.text() }); return new Response('ok', { headers: __cors }); }
      if (u.pathname === '/favicon.ico') return new Response('', { status: 204 });
      return new Response('Not found', { status: 404 });
    } }); globalThis.__spkuiSrv.unref(); return null; })(${port})`,   // unref: el servidor no mantiene vivo el proceso al terminar run()
  "spkui_bridge_poll": () => `((globalThis.__spkuiQ ??= []).shift() ?? null)`,
  "spkui_bridge_push_sse": ([text]) => `((__t) => { const __e = new TextEncoder().encode(String(__t)); const __c = (globalThis.__spkuiC ??= new Set()); for (const c of [...__c]) { try { c.enqueue(__e); } catch { __c.delete(c); } } return null; })(${text})`,
  // input: ver inputCode (lee una línea con un iterador compartido; el handler 'data' anterior perdía líneas con stdin por pipe).
  "sleep": ([a]) => `(await Bun.sleep(${a}))`,
  "require":  ([m]) => `(require(${m}))`,
  "import_":  ([m]) => `(await import(${m}))`,
};
export const JS_MAPPING: Record<string, (args: string[]) => string> = harden({ ...BASE_MAPPING, ...SHARED_OVERRIDES, ...BUN_OVERRIDES });
