// diagnostics.ts — Errores y análisis estático de Spork
//
// Fusiona errors.ts (mensajes con contexto de fuente, colores ANSI)
// y checker.ts (análisis estático, inferencia de tipos, warnings).
// NOTA: aquí solo va la parte de errores. El checker (checkAst, desde `import type { Node, ParamDef }`)
// depende de ./prelude (PRELUDE_CONSTRAINTS, ARG_TYPE_LABEL) y se añadirá cuando esté ese fichero.


// ── Colores ANSI ─────────────────────────────────────────────────────────────

const C = {
  reset:  '\x1b[0m',
  bold:   '\x1b[1m',
  dim:    '\x1b[2m',
  red:    '\x1b[31m',
  yellow: '\x1b[33m',
  cyan:   '\x1b[36m',
  white:  '\x1b[37m',
  gray:   '\x1b[90m',
};

// ── Tipos ─────────────────────────────────────────────────────────────────────

export type SporkErrorKind = 'parse' | 'emit' | 'runtime' | 'type' | 'import';

export interface SporkError {
  kind:    SporkErrorKind;
  message: string;       // mensaje en términos de Spork
  file?:   string;       // nombre del archivo .spk
  line?:   number;       // línea en el .spk (1-based)
  col?:    number;       // columna (1-based, opcional)
  source?: string;       // línea de fuente (para contexto)
  hint?:   string;       // sugerencia adicional
}

// ── Constructor ───────────────────────────────────────────────────────────────

export function sporkError(
  kind:    SporkErrorKind,
  message: string,
  opts: { file?: string; line?: number; col?: number; source?: string; hint?: string } = {},
): SporkError {
  return { kind, message, ...opts };
}

// ── Formatear un error para consola ──────────────────────────────────────────

export function formatError(e: SporkError, sourceLines?: string[]): string {
  const kindLabel: Record<SporkErrorKind, string> = {
    parse:   'Error de sintaxis',
    emit:    'Error de compilación',
    runtime: 'Error en ejecución',
    type:    'Error de tipo',
    import:  'Error de import',
  };

  const lines: string[] = [];

  // Cabecera: tipo + ubicación
  const loc = e.line ? (e.file ? `${e.file}:${e.line}` : `línea ${e.line}`) : (e.file ?? '');
  const locStr = loc ? ` ${C.cyan}${loc}${C.reset}` : '';
  lines.push(`${C.bold}${C.red}✘ ${kindLabel[e.kind]}${C.reset}${locStr}`);
  lines.push(`  ${C.white}${e.message}${C.reset}`);

  // Contexto de fuente con flecha
  const srcLine = e.source ?? (sourceLines && e.line ? sourceLines[e.line - 1] : undefined);
  if (srcLine !== undefined) {
    const lineNum = e.line ?? '?';
    const numPad  = String(lineNum).padStart(4);
    lines.push('');
    lines.push(`${C.gray}${numPad} │${C.reset} ${srcLine}`);

    // Flecha apuntando a la columna si la tenemos, o al inicio del token relevante
    const col = e.col ?? guessCol(srcLine, e.message);
    if (col > 0) {
      const arrow = ' '.repeat(col - 1) + '^';
      lines.push(`${C.gray}     │${C.reset} ${C.red}${arrow}${C.reset}`);
    }
  }

  // Sugerencia
  if (e.hint) {
    lines.push('');
    lines.push(`  ${C.yellow}💡 ${e.hint}${C.reset}`);
  }

  return lines.join('\n');
}

/** Intenta adivinar la columna de un token a partir del mensaje de error crudo. */
function guessCol(sourceLine: string, message: string): number {
  // Extraer el token del mensaje: "found 'x'" o "Unexpected token 'x'"
  const m = message.match(/found '([^']+)'|token '([^']+)'|'([^']+)'/);
  if (!m) return 0;
  const token = m[1] ?? m[2] ?? m[3];
  if (!token || token === 'EOF') return 0;
  const idx = sourceLine.indexOf(token);
  return idx >= 0 ? idx + 1 : 0;
}

// ── Parsear errores del parser (strings crudos) ───────────────────────────────

/**
 * Convierte un mensaje de error crudo del parser en un SporkError estructurado.
 * Los mensajes tienen el formato: "... (line N, found 'X')" o "... at line N"
 */
export function parseParserError(raw: string, file?: string, sourceLines?: string[]): SporkError {
  // Formato 1: "mensaje (line N, found 'X')"
  let m = raw.match(/^(.*?)\s*\(line (\d+),\s*found '([^']*)'\)\s*$/);
  if (m) {
    const [, msg, lineStr, found] = m;
    const line   = parseInt(lineStr);
    const source = sourceLines?.[line - 1];
    return sporkError('parse', translateParseMessage(msg.trim(), found), {
      file, line, source,
      col: source ? source.indexOf(found) + 1 || undefined : undefined,
      hint: hintForParseMessage(msg.trim(), found),
    });
  }

  // Formato 2: "mensaje at line N"
  m = raw.match(/^(.*?)\s+at line (\d+)\s*$/);
  if (m) {
    const [, msg, lineStr] = m;
    const line   = parseInt(lineStr);
    const source = sourceLines?.[line - 1];
    return sporkError('parse', translateParseMessage(msg.trim(), ''), {
      file, line, source,
      hint: hintForParseMessage(msg.trim(), ''),
    });
  }

  // Formato 3: "Unexpected token 'X' at line N"
  m = raw.match(/Unexpected token '([^']*)' at line (\d+)/);
  if (m) {
    const [, token, lineStr] = m;
    const line   = parseInt(lineStr);
    const source = sourceLines?.[line - 1];
    return sporkError('parse', `Token inesperado: '${token}'`, {
      file, line, source,
      col: source ? source.indexOf(token) + 1 || undefined : undefined,
      hint: hintForUnexpected(token, source ?? ''),
    });
  }

  return sporkError('parse', raw, { file });
}

// ── Traducir mensajes del parser a español más claro ─────────────────────────

function translateParseMessage(msg: string, found: string): string {
  // Mensajes exactos del parser
  const exact: Record<string, string> = {
    "Expected '}'":                        `Falta '}' para cerrar el bloque`,
    "Expected '}' to close block":         `Falta '}' para cerrar el bloque`,
    "Expected '{'":                        `Se esperaba '{' para abrir el bloque`,
    "Expected '{' for function body":      `Falta '{' después de la firma de la función`,
    "Expected '{' for async function body":`Falta '{' después de la firma de async def`,
    "Expected '{' for class body":         `Falta '{' después del nombre de la clase`,
    "Expected '{' for struct body":        `Falta '{' después del nombre del struct`,
    "Expected '{' for try":                `Falta '{' después de 'try'`,
    "Expected '{' for except":             `Falta '{' después de 'except'`,
    "Expected '{' for finally":            `Falta '{' después de 'finally'`,
    "Expected '{' for case":               `Falta '{' después de 'case'`,
    "Expected '{' for when":               `Falta '{' después de 'when'`,
    "Expected '{' for until":              `Falta '{' después de 'until'`,
    "Expected '{' for do block":           `Falta '{' para el bloque do`,
    "Expected '{' for lambda":             `Falta '{' para la lambda`,
    "Expected ')'":                        `Falta ')'`,
    "Missing ')'":                         `Falta ')'`,
    "Missing ')' in bun(...)":             `Falta ')' al cerrar los parámetros de bun(...)`,
    "Expected '('":                        `Se esperaba '('`,
    "Expected ']'":                        `Falta ']'`,
    "Expected ':'":                        `Falta ':'`,
    "Expected ','":                        `Falta ',' entre argumentos`,
    "Expected 'in'":                       `Falta 'in' en el for`,
    "Expected loop variable":              `Se esperaba el nombre de la variable del for`,
    "Expected function name":              `Se esperaba el nombre de la función después de 'def'`,
    "Expected class name":                 `Se esperaba el nombre de la clase después de 'class'`,
    "Expected identifier":                 `Se esperaba un identificador`,
    "Expected parameter name":             `Se esperaba el nombre del parámetro`,
    "Expected variable name in bun(...)":  `Se esperaba el nombre de la variable en bun(...)`,
    "Invalid assignment target":           `El lado izquierdo de '=' no es válido`,
    "Missing closing '|'":                 `Falta '|' para cerrar los parámetros del bloque`,
  };
  if (exact[msg]) return exact[msg];

  // Mensajes con patrón dinámico del parser
  let m = msg.match(/^Expected '\{' after (.+)$/);
  if (m) return `Falta '{' después de '${m[1]}'`;

  m = msg.match(/^Expected '([^']+)'/);
  if (m) return `Se esperaba '${m[1]}'${found ? `, pero se encontró '${found}'` : ''}`;

  return msg;
}

function hintForParseMessage(msg: string, found: string): string | undefined {
  if (msg.includes("Expected '}'") || msg.includes("to close block"))
    return `Comprueba que todos los bloques { } estén correctamente cerrados`;
  if (msg.includes("Expected '{'"))
    return `Los bloques en Spork se abren con '{' — ejemplo: def foo() { ... }`;
  if (msg.includes("Expected 'in'"))
    return `Uso correcto: for i in 1..10 { ... }  o  for x in lista { ... }`;
  if (msg.includes("Expected ')'") || msg.includes("Missing ')'"))
    return `Comprueba que todos los paréntesis estén balanceados`;
  if (msg.includes("Expected ']'"))
    return `Comprueba que todos los corchetes estén balanceados`;
  return undefined;
}

function hintForUnexpected(token: string, sourceLine: string): string | undefined {
  if (token === '=')   return `¿Quisiste decir '==' para comparar?`;
  if (token === '=>')  return `Las lambdas en Spork usan '->': ->(x) { x + 1 }`;
  if (token === ':')   return `¿Estás definiendo un hash? Uso: { clave: valor }`;
  if (token === 'end') return `'end' no es una palabra clave de Spork — los bloques se cierran con '}'`;
  if (token === 'EOF') return `El archivo termina de forma inesperada — ¿falta un '}'?`;
  if (token === 'then' || token === 'do')
    return `Spork no usa '${token}' — los bloques se abren directamente con '{'`;
  return undefined;
}

// ── Parsear errores de runtime de Bun ────────────────────────────────────────

/**
 * Busca en sourceMap la línea .spk correspondiente a tsLine — o, si esa
 * línea exacta no tiene entrada propia, la del mapeo más cercano ANTES de
 * ella (la línea .spk de la que "viene" ese fragmento de código). Esto
 * pasa seguido con expresiones que ocupan varias líneas del .ts generado
 * (objetos/arrays multilínea, cadenas de métodos, etc.) — solo la primera
 * línea del fragmento suele quedar registrada en el mapa, pero una
 * excepción puede señalar cualquier línea física dentro de esa expresión.
 * Devuelve 0 si no hay ninguna entrada en o antes de tsLine.
 */
function findNearestSpkLine(sourceMap: Map<number, number>, tsLine: number): number {
  if (sourceMap.has(tsLine)) return sourceMap.get(tsLine)!;
  let bestTsLine = -1;
  let bestSpkLine = 0;
  for (const [ts, spk] of sourceMap) {
    if (ts <= tsLine && ts > bestTsLine) { bestTsLine = ts; bestSpkLine = spk; }
  }
  return bestSpkLine;
}

/**
 * Traduce un bloque de stderr de Bun a mensajes en términos de Spork.
 * Usa el sourceMap para mapear líneas .ts → líneas .spk.
 */
export function translateRuntimeError(
  stderrRaw: string,
  sourceMap: Map<number, number>,
  spkFile:   string,
  sourceLines?: string[],
): SporkError[] {
  const errors: SporkError[] = [];
  const spkBase = spkFile.replace(/\\/g, '/').split('/').pop() ?? spkFile;

  if (!stderrRaw.trim()) return errors;

  // Bun colorea su output de error con códigos ANSI intercalados —
  // literalmente en el MEDIO de palabras y entre ':'/dígitos (ej.
  // "\x1b[31mReferenceError\x1b[0m\x1b[2m:\x1b[0m\x1b[1mintersec is not
  // defined\x1b[0m", o ".ts\x1b[2m:\x1b[33m6\x1b[2m:\x1b[33m17"). Ningún
  // regex de texto plano puede hacer match contra eso tal cual — por más
  // que se ajustara el patrón del mensaje, "ReferenceError" y ":" nunca
  // quedan uno al lado del otro en el string crudo. Sacar los códigos
  // ANSI es el primer paso, antes de cualquier otro parseo.
  const stderr = stderrRaw.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');

  // Buscar el mensaje de error ("Tipo: mensaje") en CUALQUIER línea del
  // stderr completo — antes esto dividía el stderr en "bloques" separados
  // por líneas que empiezan sin espacio inicial, y solo miraba el PRIMER
  // bloque. Pero el code-frame que imprime Bun (ej. "5 | both =
  // intersec(spanish);", sin indentar) también arranca sin espacio, así
  // que quedaba como su PROPIO bloque, separado del "ReferenceError: ..."
  // real que viene después — el primer bloque terminaba siendo puro
  // código fuente, no el mensaje de error, y toda la ubicación se perdía.
  const lines = stderr.split('\n');
  let jsMessage = '';
  let jsKind    = '';
  for (const l of lines) {
    const m = l.match(/^(\w+(?:Error|Exception)?): (.+)$/);
    if (m) { jsKind = m[1]; jsMessage = m[2]; break; }
  }
  if (!jsKind) {
    // No se encontró un mensaje con el patrón "Tipo: mensaje" en ningún
    // lado — usar la primera línea no vacía como mensaje genérico, mejor
    // que no mostrar nada.
    jsMessage = lines.find(l => l.trim()) ?? '';
  }

  // Buscar la línea .ts en TODO el stderr, sin asumir que está en el
  // mismo "bloque" que el mensaje — puede venir antes o después según el
  // formato exacto del runtime.
  let tsLine = 0;
  let tsCol  = 0;
  for (const l of lines) {
    const m = l.match(/\.ts:(\d+):(\d+)/);
    if (m) { tsLine = parseInt(m[1]); tsCol = parseInt(m[2]); break; }
  }

  // sourceMap.get(tsLine) es una búsqueda EXACTA — si la excepción ocurre
  // en una línea intermedia de una expresión que ocupa varias líneas del
  // .ts compilado (ej. un objeto/array literal partido en varias líneas,
  // o un template string multilínea) y esa línea puntual no tiene su
  // propia entrada en el mapa, antes esto devolvía 0 (falsy) y se perdía
  // TODA la ubicación — el header salía sin ":línea" y sin contexto de
  // fuente, aunque el mapa SÍ tuviera información útil unas líneas antes.
  // findNearestSpkLine busca la entrada más cercana en o antes de tsLine.
  const spkLine  = tsLine ? findNearestSpkLine(sourceMap, tsLine) : 0;
  const srcLine  = spkLine && sourceLines ? sourceLines[spkLine - 1] : undefined;

  const translated = translateRuntimeMessage(jsMessage, jsKind);

  errors.push(sporkError('runtime', translated.message, {
    file:   spkBase,
    line:   spkLine || undefined,
    col:    srcLine && tsCol ? guessRuntimeCol(srcLine, jsMessage) || undefined : undefined,
    source: srcLine,
    hint:   translated.hint,
  }));

  return errors;
}
/** Traduce mensajes de error JS comunes a términos de Spork. */
function translateRuntimeMessage(msg: string, kind: string): { message: string; hint?: string } {
  // ReferenceError — Bun usa JavaScriptCore (motor de Safari), no V8, así
  // que el mensaje real es "Can't find variable: X", no "X is not
  // defined" (que es la frase de V8/Chrome/Node). Se soportan las dos
  // formas por si Bun cambia de motor o normaliza el mensaje en el futuro.
  if (kind === 'ReferenceError') {
    const m = msg.match(/(\w+) is not defined/) ?? msg.match(/Can't find variable:\s*(\w+)/);
    if (m) return {
      message: `'${m[1]}' no está definido`,
      hint: `¿Olvidaste declararlo o importarlo? Revisa el nombre y el scope.`,
    };
  }

  // TypeError
  if (kind === 'TypeError') {
    // "(intermediate value).reduce is not a function" — Bun/V8 con expresiones complejas
    let m = msg.match(/\(intermediate value\)\.(\w+) is not a function/);
    if (m) return {
      message: `El valor no tiene el método '${m[1]}'`,
      hint: `El resultado de la expresión no es un array o no soporta '${m[1]}'. ¿Estás llamando a range() y luego a un método de array?`,
    };

    m = msg.match(/(\w+) is not a function/);
    if (m) return {
      message: `'${m[1]}' no es una función`,
      hint: `¿Es una variable? Comprueba que la estás llamando correctamente.`,
    };

    m = msg.match(/Cannot read propert(?:y|ies) '?(\w+)'? (?:of|reading) (undefined|null)/);
    if (m) return {
      message: `Acceso a '${m[1]}' sobre ${m[2] === 'null' ? 'null' : 'un valor que no existe'}`,
      hint: `Comprueba que el objeto no sea nil antes de acceder a sus propiedades.`,
    };

    m = msg.match(/undefined is not an object \(evaluating '(.+)'\)/);
    if (m) return {
      message: `'${m[1]}' es undefined`,
      hint: `El valor no fue asignado o no se recibió correctamente.`,
    };

    m = msg.match(/(\w+)\.(\w+) is not a function/);
    if (m) return {
      message: `'${m[1]}.${m[2]}' no es una función`,
      hint: `¿El tipo de '${m[1]}' tiene ese método?`,
    };

    // Bun: "value.x is not a function (it is Y)"
    m = msg.match(/is not a function \(it is (\w+)\)/);
    if (m) return {
      message: `No es una función — es de tipo '${m[1]}'`,
      hint: `Comprueba que estás llamando a una función, no a un valor de tipo '${m[1]}'.`,
    };
  }

  // SyntaxError (raro en runtime pero puede pasar con eval)
  if (kind === 'SyntaxError') {
    return {
      message: `Error de sintaxis en código generado: ${msg}`,
      hint: `Esto puede ser un bug del compilador — reporta el código fuente.`,
    };
  }

  // RangeError
  if (kind === 'RangeError') {
    if (msg.includes('Maximum call stack')) return {
      message: `Recursión infinita: la pila de llamadas se desbordó`,
      hint: `Revisa que tu función recursiva tenga un caso base que termine.`,
    };
    if (msg.includes('Invalid array length')) return {
      message: `Longitud de array no válida`,
      hint: `¿Estás creando un array con un tamaño negativo o demasiado grande?`,
    };
  }

  // Error de módulo/import
  if (msg.includes('Cannot find module') || msg.includes('Module not found')) {
    const m = msg.match(/'([^']+)'/);
    return {
      message: `Módulo no encontrado${m ? `: '${m[1]}'` : ''}`,
      hint: `Comprueba el nombre del import y que la librería esté instalada.`,
    };
  }

  // Promise rechazada
  if (msg.includes('UnhandledPromiseRejection') || msg.includes('unhandled promise')) {
    return {
      message: `Promesa rechazada sin manejar`,
      hint: `Usa begin/rescue para capturar errores en operaciones async.`,
    };
  }

  // Mensaje genérico — limpiar rutas de archivos temporales
  const cleaned = msg
    .replace(/C:\\Users\\[^\\]+\\AppData\\Local\\Temp\\[^\s]+/g, '<temporal>')
    .replace(/\/tmp\/[^\s]+/g, '<temporal>')
    .replace(/\._spork_\w+\.ts/g, '<compilado>');

  return { message: cleaned };
}

function guessRuntimeCol(sourceLine: string, jsMessage: string): number {
  // Intentar extraer nombre de variable/propiedad del mensaje
  const m = jsMessage.match(/'(\w+)'/) ?? jsMessage.match(/(\w+) is not/);
  if (!m) return 0;
  const idx = sourceLine.indexOf(m[1]);
  return idx >= 0 ? idx + 1 : 0;
}

// ── Parsear errores de bloques python{} ──────────────────────────────────────

/**
 * Convierte el stderr crudo de Python en un SporkError legible.
 *
 * El stderr de Python tiene siempre esta estructura:
 *
 *   Traceback (most recent call last):
 *     File "<tmp>.py", line N, in <module>
 *       código que falló
 *   TipoError: mensaje
 *
 * Nos interesan dos cosas: la ÚLTIMA entrada del traceback que venga del
 * archivo temporal de Spork (para la línea), y la línea "TipoError: mensaje"
 * al final (para el mensaje). Las entradas de site-packages las ignoramos —
 * el usuario no puede hacer nada con ellas y solo añaden ruido.
 *
 * El número de línea que reporta Python es relativo al .py temporal que
 * genera el emitter, que incluye el prelude de Spork (~30 líneas) más la
 * sección de entrada de variables antes del código del usuario. No tenemos
 * un sourceMap para ese offset, así que no lo mostramos — en cambio,
 * extraemos la línea de CÓDIGO que falló directamente del traceback y la
 * mostramos como contexto. Eso es más útil que un número de línea que no
 * corresponde al .spk.
 */
export function parsePythonError(
  stderrRaw: string,
  spkFile:   string,
): SporkError {
  const spkBase = spkFile.replace(/\\/g, '/').split('/').pop() ?? spkFile;

  // Quitar códigos ANSI por si el subproceso los emite
  const stderr = stderrRaw.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '').trim();

  if (!stderr) {
    return sporkError('runtime', 'El bloque python falló sin mensaje de error', { file: spkBase });
  }

  const lines = stderr.split('\n');

  // ── Extraer "TipoError: mensaje" — siempre la última línea no vacía ────────
  let errorType  = '';
  let errorMsg   = '';
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = lines[i].match(/^(\w+(?:Error|Exception|Warning|KeyboardInterrupt|SystemExit)?): (.+)$/);
    if (m) { errorType = m[1]; errorMsg = m[2]; break; }
    // Errores sin prefijo de tipo ("SyntaxError" a veces va seguido de un "^" en la línea sig.)
    if (lines[i].trim() && !lines[i].startsWith(' ') && !lines[i].startsWith('Traceback')) {
      errorMsg = lines[i].trim();
      break;
    }
  }
  if (!errorMsg) errorMsg = lines[lines.length - 1].trim();

  // ── Extraer la línea de código que falló del traceback ─────────────────────
  // Las entradas del traceback tienen el formato:
  //   File "ruta", line N, in <scope>
  //     código fuente
  // Queremos la ÚLTIMA entrada que NO sea de site-packages ni del prelude
  // del emitter (líneas con "_spork_" en la ruta las filtramos si vienen
  // del propio wrapper, pero la línea de código de usuario sí nos sirve).
  let failedCode: string | undefined;
  for (let i = lines.length - 1; i >= 1; i--) {
    if (lines[i - 1].match(/^\s+File ".+", line \d+/)) {
      const code = lines[i].trim();
      if (code && !code.startsWith('#')) {
        failedCode = code;
        break;
      }
    }
  }

  // ── Traducir los tipos de error más comunes a español ──────────────────────
  const { message, hint } = translatePythonError(errorType, errorMsg);

  return sporkError('runtime', message, {
    file:   spkBase,
    source: failedCode,
    hint,
  });
}

/** Traduce tipos y mensajes de error de Python a términos de Spork. */
function translatePythonError(kind: string, msg: string): { message: string; hint?: string } {
  switch (kind) {
    case 'ModuleNotFoundError':
    case 'ImportError': {
      const m = msg.match(/No module named '([^']+)'/) ?? msg.match(/cannot import name '([^']+)'/);
      if (m) {
        const pkg = m[1].split('.')[0];  // "pydub.audio_segment" → "pydub"
        return {
          message: `Módulo Python no encontrado: '${m[1]}'`,
          hint:    `Añade '${pkg}' al comentario #uv: dentro del bloque python { }`,
        };
      }
      return { message: `Error de importación Python: ${msg}` };
    }

    case 'SyntaxError':
      return {
        message: `Error de sintaxis en el bloque python: ${msg}`,
        hint:    `Revisa la sintaxis del código Python dentro del bloque python { }`,
      };

    case 'NameError': {
      const m = msg.match(/name '(\w+)' is not defined/);
      if (m) return {
        message: `Variable Python no definida: '${m[1]}'`,
        hint:    `'${m[1]}' no existe en el bloque python. ¿Es una variable de Spork? Asegúrate de que se declara antes del bloque.`,
      };
      return { message: `NameError Python: ${msg}` };
    }

    case 'TypeError':
      return {
        message: `Error de tipo en bloque python: ${msg}`,
        hint:    `Comprueba los tipos de los valores que entran al bloque desde Spork.`,
      };

    case 'FileNotFoundError': {
      const m = msg.match(/No such file or directory: '([^']+)'/);
      return {
        message: m ? `Archivo no encontrado: '${m[1]}'` : `Archivo no encontrado: ${msg}`,
        hint:    `Comprueba que la ruta existe y que tienes permisos de lectura.`,
      };
    }

    case 'PermissionError':
      return {
        message: `Sin permisos para la operación: ${msg}`,
        hint:    `Comprueba los permisos del archivo o directorio.`,
      };

    case 'ValueError':
      return {
        message: `Valor no válido en bloque python: ${msg}`,
      };

    case 'KeyboardInterrupt':
      return { message: `El bloque python fue interrumpido por el usuario` };

    case 'MemoryError':
      return {
        message: `Sin memoria suficiente en el bloque python`,
        hint:    `El bloque está procesando demasiados datos a la vez.`,
      };

    default: {
      // Incluir el tipo si es reconocible (termina en Error/Exception)
      const prefix = kind && kind !== '' ? `${kind}: ` : '';
      return { message: `${prefix}${msg}` };
    }
  }
}

// ── Formatear lista de errores ────────────────────────────────────────────────

export function formatErrors(
  errors:      SporkError[],
  warnings:    string[],
  sourceLines?: string[],
): string {
  const parts: string[] = [];

  for (const e of errors) {
    parts.push(formatError(e, sourceLines));
  }

  for (const w of warnings) {
    parts.push(`${C.yellow}⚠ ${w}${C.reset}`);
  }

  return parts.join('\n\n');
}

// ── Construir SporkError desde error del emitter ──────────────────────────────

export function emitError(message: string, file?: string, line?: number, sourceLines?: string[]): SporkError {
  // Los errores del emitter a veces incluyen "línea N: " al inicio
  const m = message.match(/^(?:línea|line) (\d+):\s*(.+)$/i);
  if (m) {
    const l = parseInt(m[1]);
    return sporkError('emit', m[2], {
      file,
      line: l,
      source: sourceLines?.[l - 1],
    });
  }

  // Errores de función no soportada: "funcName: descripción"
  const unsupported = message.match(/^(\w+): (.+ solo disponible .+)$/);
  if (unsupported) {
    return sporkError('emit', `'${unsupported[1]}' no está disponible en este target`, {
      file,
      line,
      source: sourceLines?.[line ? line - 1 : 0],
      hint: unsupported[2],
    });
  }

  return sporkError('emit', message, { file, line, source: sourceLines?.[line ? line - 1 : 0] });
}



