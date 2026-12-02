
export type TokenType =
  | 'KEYWORD' | 'IDENTIFIER' | 'STRING' | 'NUMBER' | 'BOOL' | 'NIL'
  | 'OPERATOR' | 'INC_DEC' | 'COLON' | 'COMMA' | 'DOT' | 'RANGE'
  | 'LPAREN' | 'RPAREN' | 'BRACE_L' | 'BRACE_R'
  | 'BRACKET_L' | 'BRACKET_R' | 'PIPE' | 'ARROW' | 'FAT_ARROW'
  | 'NEWLINE' | 'RAW_BUN' | 'RAW_PYTHON' | 'RAW_HTML' | 'RAW_JS' | 'RAW_TS' | 'RAW_RUST' | 'RAW_KOTLIN' | 'RAW_SWIFT' | 'RAW_CC' | 'EOF';

export interface Token {
  type: TokenType;
  value: string;
  line: number;
}

const UNICODE_LETTER = /^\p{L}$/u;   // matches any Unicode letter (á é í ó ú ñ ü ...)

function isAlpha(c: string): boolean {
  const code = c.charCodeAt(0);
  if ((code >= 65 && code <= 90)
    || (code >= 97 && code <= 122)
    || code === 95   // _
    || code === 36   // $
    || code === 64)  // @
    return true;
  return code > 127 && UNICODE_LETTER.test(c);
}

function isAlNum(c: string): boolean { return isAlpha(c) || isDigit(c); }
function isDigit(c: string): boolean { const code = c.charCodeAt(0); return code >= 48 && code <= 57; }
function isIdentSuffix(c: string): boolean { return c === '?' || c === '!'; }
function isWhitespace(c: string): boolean {
  return c === ' ' || c === '\t' || c === '\r';
}

const KEYWORDS = new Set([
  'def', 'class', 'struct', 'if', 'else', 'elif', 'return',
  'and', 'or', 'not', 'while', 'case', 'when', 'otherwise',
  'for', 'in', 'pass', 'begin', 'rescue', 'ensure', 'do', 'then',
  'foreach', 'unless', 'until', 'break', 'next', 'continue', 'loop',
  'yield', 'import', 'from', 'as',
  'async', 'await', 'is', 'try', 'except', 'finally',
  'global', 'fn', 'new', 'let', 'mut'
]);

const BOOLS = new Set(['true', 'false', 'True', 'False']);
const NILS  = new Set(['nil', 'None', 'null']);

const KEYWORD_ALIASES: Record<string, string> = {
  foreach:  'for',
  continue: 'next',
  begin:    'try',
  rescue:   'except',
  ensure:   'finally',
  catch:    'except',
  fn:       'def',
};

const TWO_CHAR_OPS: Record<string, TokenType> = {
  '++': 'INC_DEC', '--': 'INC_DEC',
  '**': 'OPERATOR', '//': 'OPERATOR',
  '==': 'OPERATOR', '!=': 'OPERATOR',
  '>=': 'OPERATOR', '<=': 'OPERATOR',
  '&&': 'OPERATOR', '||': 'OPERATOR',
  '+=': 'OPERATOR', '-=': 'OPERATOR',
  '*=': 'OPERATOR', '/=': 'OPERATOR',
  '%=': 'OPERATOR',
  '&=': 'OPERATOR', '|=': 'OPERATOR', '^=': 'OPERATOR',
  '<<': 'OPERATOR', '>>': 'OPERATOR',  // bit shift — compila a shl/shr
  '->': 'ARROW',
  '=>': 'FAT_ARROW',
  '|>': 'PIPE',
  '..': 'RANGE',
};

function isOperatorChar(c: string): boolean {
  return c === '=' || c === '+' || c === '-' || c === '*'
    || c === '/' || c === '<' || c === '>' || c === '!'
    || c === '%' || c === '&' || c === '^' || c === '?';
}

export function tokenize(code: string): Token[] {
  const tokens: Token[] = [];
  let line = 1;
  let i = 0;
  const len = code.length;

  while (i < len) {
    const ch = code[i];

    if (ch === '\n') {
      tokens.push({ type: 'NEWLINE', value: '\n', line });
      line++; i++; continue;
    }

    if (isWhitespace(ch)) { i++; continue; }

    if (ch === ';') {
      tokens.push({ type: 'NEWLINE', value: '\n', line });
      i++; continue;
    }

    // block comment #= ... =# (detectado antes de single-line '#')
    if (ch === '#' && code[i + 1] === '=') {
      i += 2;
      let depth = 1; // soporta anidamiento: #= outer #= inner =# =#
      while (i < len && depth > 0) {
        if (code[i] === '\n') line++;
        if (code[i] === '#' && code[i + 1] === '=') { depth++; i += 2; continue; }
        if (code[i] === '=' && code[i + 1] === '#') { depth--; i += 2; continue; }
        i++;
      }
      continue;
    }

    // NOTA para quien escriba .spk: Spork usa '#' (y '#= =#'/'/* */' para
    // bloques) — '//' NO es comentario de Spork y cae en el tokenizador
    // normal como cualquier otro carácter. Esto solo importa a nivel
    // superior del archivo: DENTRO de un bloque raw (kotlin{}/js{}/rust{})
    // '//' sí es válido — el contenido de esos bloques se captura
    // completo antes de llegar a este punto. Bug real: un "// comentario"
    // a nivel de Spork genera "Unexpected token" en vez de "usa # acá".
    if (ch === '#') {
      while (i < len && code[i] !== '\n') i++;
      continue;
    }

    if (ch === '/' && code[i + 1] === '*') {
      i += 2;
      while (i < len) {
        if (code[i] === '\n') line++;
        if (code[i] === '*' && code[i + 1] === '/') { i += 2; break; }
        i++;
      }
      continue;
    }

    if (ch === '"' && code[i + 1] === '"' && code[i + 2] === '"') {
      const startLine = line;
      let str = '"';
      i += 3;
      while (i < len) {
        if (code[i] === '"' && code[i + 1] === '"' && code[i + 2] === '"') { i += 3; break; }
        if (code[i] === '\n') line++;
        if (code[i] === '\\' && i + 1 < len) { str += code[i]; i++; str += code[i]; i++; continue; }
        if (code[i] === '"') { str += '\\"'; i++; continue; }
        str += code[i];
        i++;
      }
      str += '"';
      tokens.push({ type: 'STRING', value: str, line: startLine });
      continue;
    }


    if (ch === 'p' && code[i+1]==='y' && code[i+2]==='t' && code[i+3]==='h' && code[i+4]==='o' && code[i+5]==='n') {
      const after6 = code[i+6] ?? '';
      if (!isAlNum(after6) && after6 !== '_') {
        let jp = i + 6;
        while (jp < len && (isWhitespace(code[jp]) || code[jp] === '\n')) {
          if (code[jp] === '\n') line++;
          jp++;
        }
        if (jp < len && code[jp] === '{') {
          jp++; // skip opening {
          let raw = ''; let depth = 1;
          while (jp < len && depth > 0) {
            if (code[jp] === '{') depth++;
            else if (code[jp] === '}') { depth--; if (depth === 0) break; }
            if (code[jp] === '\n') line++;
            raw += code[jp]; jp++;
          }
          if (jp < len) jp++;
          i = jp;
          tokens.push({ type: 'RAW_PYTHON', value: raw, line });
          continue;
        }
      }
    }



    // RAW Rust  rust { ... }
    if (ch === 'r' && code[i+1]==='u' && code[i+2]==='s' && code[i+3]==='t') {
      const after4Rust = code[i+4] ?? '';
      if (!isAlNum(after4Rust) && after4Rust !== '_') {
        const startLineRust = line;
        let jr = i + 4;
        while (jr < len && (isWhitespace(code[jr]) || code[jr] === '\n')) {
          if (code[jr] === '\n') line++;
          jr++;
        }
        if (jr < len && code[jr] === '{') {
          jr++; // skip opening {
          let raw = ''; let depth = 1;
          while (jr < len && depth > 0) {
            if (code[jr] === '{') depth++;
            else if (code[jr] === '}') { depth--; if (depth === 0) break; }
            if (code[jr] === '\n') line++;
            raw += code[jr]; jr++;
          }
          if (jr < len) jr++;
          i = jr;
          tokens.push({ type: 'RAW_RUST', value: raw, line: startLineRust });
          continue;
        }
      }
    }

    // RAW Kotlin  kotlin { ... } — solo tiene efecto en target capacitor.
    if (ch === 'k' && code.slice(i, i+6) === 'kotlin') {
      const after6Kotlin = code[i + 6] ?? '';
      if (!isAlNum(after6Kotlin) && after6Kotlin !== '_') {
        const startLineKotlin = line;
        let jk = i + 6;
        while (jk < len && (isWhitespace(code[jk]) || code[jk] === '\n')) {
          if (code[jk] === '\n') line++;
          jk++;
        }
        if (jk < len && code[jk] === '{') {
          jk++; // skip opening {
          let raw = ''; let depth = 1;
          while (jk < len && depth > 0) {
            if (code[jk] === '{') depth++;
            else if (code[jk] === '}') { depth--; if (depth === 0) break; }
            if (code[jk] === '\n') line++;
            raw += code[jk]; jk++;
          }
          if (jk < len) jk++;
          i = jk;
          tokens.push({ type: 'RAW_KOTLIN', value: raw, line: startLineKotlin });
          continue;
        }
      }
    }
    // RAW Swift  swift { ... } — solo tiene efecto en target capacitor (iOS).
    if (ch === 's' && code.slice(i, i+5) === 'swift') {
      const afterSwift = code[i + 5] ?? '';
      if (!isAlNum(afterSwift) && afterSwift !== '_') {
        const startLineSwift = line;
        let js = i + 5;
        while (js < len && (isWhitespace(code[js]) || code[js] === '\n')) {
          if (code[js] === '\n') line++;
          js++;
        }
        if (js < len && code[js] === '{') {
          js++; // skip opening {
          let raw = ''; let depth = 1;
          while (js < len && depth > 0) {
            if (code[js] === '{') depth++;
            else if (code[js] === '}') { depth--; if (depth === 0) break; }
            if (code[js] === '\n') line++;
            raw += code[js]; js++;
          }
          if (js < len) js++;
          i = js;
          tokens.push({ type: 'RAW_SWIFT', value: raw, line: startLineSwift });
          continue;
        }
      }
    }
    // RAW C++  c++ { ... }  y  cpp { ... }  — solo tiene efecto en target cc (C++17).
    // IMPORTANTE: detectar ANTES del bloque isAlpha normal para que 'c' no se
    // consuma como inicio de identificador y '++' quede como token suelto.
    if (ch === 'c' && code[i+1] === '+' && code[i+2] === '+') {
      const afterCpp = code[i+3] ?? '';
      if (!isAlNum(afterCpp) && afterCpp !== '_') {
        const startLineCpp = line;
        let jcc = i + 3;
        while (jcc < len && (isWhitespace(code[jcc]) || code[jcc] === '\n')) {
          if (code[jcc] === '\n') line++;
          jcc++;
        }
        if (jcc < len && code[jcc] === '{') {
          jcc++; // skip opening {
          let raw = ''; let depth = 1;
          while (jcc < len && depth > 0) {
            if (code[jcc] === '{') depth++;
            else if (code[jcc] === '}') { depth--; if (depth === 0) break; }
            if (code[jcc] === '\n') line++;
            raw += code[jcc]; jcc++;
          }
          if (jcc < len) jcc++;
          i = jcc;
          tokens.push({ type: 'RAW_CC', value: raw, line: startLineCpp });
          continue;
        }
      }
    }
    if (ch === 'c' && code.slice(i, i+3) === 'cpp') {
      const afterCppAlias = code[i+3] ?? '';
      if (!isAlNum(afterCppAlias) && afterCppAlias !== '_') {
        const startLineCppAlias = line;
        let jcpp = i + 3;
        while (jcpp < len && (isWhitespace(code[jcpp]) || code[jcpp] === '\n')) {
          if (code[jcpp] === '\n') line++;
          jcpp++;
        }
        if (jcpp < len && code[jcpp] === '{') {
          jcpp++; // skip opening {
          let raw = ''; let depth = 1;
          while (jcpp < len && depth > 0) {
            if (code[jcpp] === '{') depth++;
            else if (code[jcpp] === '}') { depth--; if (depth === 0) break; }
            if (code[jcpp] === '\n') line++;
            raw += code[jcpp]; jcpp++;
          }
          if (jcpp < len) jcpp++;
          i = jcpp;
          tokens.push({ type: 'RAW_CC', value: raw, line: startLineCppAlias });
          continue;
        }
      }
    }

    if (ch === 'h' && code.slice(i, i+4) === 'html') {
      const after = code[i + 4] ?? '';
      if (!isAlNum(after) && after !== '_') {
        let j = i + 4;
        while (j < len && (isWhitespace(code[j]) || code[j] === '\n')) {
          if (code[j] === '\n') line++;
          j++;
        }
        if (j < len && code[j] === '{') {
          i = j + 1;
          let raw = ''; let depth = 1;
          while (i < len && depth > 0) {
            if (code[i] === '{') depth++;
            else if (code[i] === '}') { depth--; if (depth === 0) break; }
            if (code[i] === '\n') line++;
            raw += code[i]; i++;
          }
          if (i < len) i++;
          tokens.push({ type: 'RAW_HTML', value: raw, line });
          continue;
        }
      }
    }

    // `js { … }` y su alias `on_wasm_ready { … }` (JS crudo que corre cuando el wasm{} ya cargó)
    const __jsKw = (ch === 'j' && code.slice(i, i+2) === 'js') ? 2 : (ch === 'o' && code.slice(i, i+13) === 'on_wasm_ready') ? 13 : 0;
    if (__jsKw) {
      const after = code[i + __jsKw] ?? '';
      if (!isAlNum(after) && after !== '_' && (i === 0 || !(isAlNum(code[i - 1]) || code[i - 1] === '_' || code[i - 1] === '.'))) {
        let j = i + __jsKw;
        while (j < len && (isWhitespace(code[j]) || code[j] === '\n')) {
          if (code[j] === '\n') line++;
          j++;
        }
        if (j < len && code[j] === '{') {
          i = j + 1;
          let raw = ''; let depth = 1;
          while (i < len && depth > 0) {
            if (code[i] === '{') depth++;
            else if (code[i] === '}') { depth--; if (depth === 0) break; }
            if (code[i] === '\n') line++;
            raw += code[i]; i++;
          }
          if (i < len) i++;
          tokens.push({ type: 'RAW_JS', value: raw, line });
          continue;
        }
      }
    }

    if (ch === 't' && code.slice(i, i+2) === 'ts') {
      const after = code[i + 2] ?? '';
      if (!isAlNum(after) && after !== '_') {
        let j = i + 2;
        while (j < len && (isWhitespace(code[j]) || code[j] === '\n')) {
          if (code[j] === '\n') line++;
          j++;
        }
        if (j < len && code[j] === '{') {
          i = j + 1;
          let raw = ''; let depth = 1;
          while (i < len && depth > 0) {
            if (code[i] === '{') depth++;
            else if (code[i] === '}') { depth--; if (depth === 0) break; }
            if (code[i] === '\n') line++;
            raw += code[i]; i++;
          }
          if (i < len) i++;
          tokens.push({ type: 'RAW_TS', value: raw, line });
          continue;
        }
      }
    }

    if (ch === 'b' && code[i + 1] === 'u' && code[i + 2] === 'n') {
      const after = code[i + 3] ?? '';
      if (!isAlNum(after) && after !== '_') {
        const startLineBun = line;
        let j = i + 3;
        const lineBeforeScan = line;
        while (j < len && isWhitespace(code[j])) j++;
        if (j < len && code[j] === '(') {
          let depth = 1; j++;
          while (j < len && depth > 0) {
            if (code[j] === '\n') line++;
            if (code[j] === '(') depth++;
            else if (code[j] === ')') depth--;
            j++;
          }
        }
        while (j < len && (isWhitespace(code[j]) || code[j] === '\n')) {
          if (code[j] === '\n') line++;
          j++;
        }
        if (j < len && code[j] === '{') {
          const jSave = i + 3;
          let jCheck = jSave;
          while (jCheck < len && isWhitespace(code[jCheck])) jCheck++;
          if (jCheck < len && code[jCheck] === '{') {
            i = jCheck + 1;
            let raw = '';
            let depth = 1;
            while (i < len && depth > 0) {
              if (code[i] === '{') depth++;
              else if (code[i] === '}') { depth--; if (depth === 0) break; }
              if (code[i] === '\n') line++;
              raw += code[i]; i++;
            }
            if (i < len) i++;
            tokens.push({ type: 'RAW_BUN', value: raw, line: startLineBun });
            continue;
          }
          line = lineBeforeScan;
          tokens.push({ type: 'IDENTIFIER', value: 'bun', line: startLineBun });
          i += 3;
          while (i < len && isWhitespace(code[i])) i++;
          if (i < len && code[i] === '(') {
            tokens.push({ type: 'LPAREN', value: '(', line }); i++;
            while (i < len && code[i] !== ')') {
              if (isWhitespace(code[i]) || code[i] === '\n') { if (code[i] === '\n') line++; i++; continue; }
              if (code[i] === ',') { tokens.push({ type: 'COMMA', value: ',', line }); i++; continue; }
              if (isAlpha(code[i])) {
                let word = '';
                while (i < len && isAlNum(code[i])) { word += code[i]; i++; }
                tokens.push({ type: 'IDENTIFIER', value: word, line });
                continue;
              }
              i++;
            }
            if (i < len) { tokens.push({ type: 'RPAREN', value: ')', line }); i++; }
          }
          while (i < len && (isWhitespace(code[i]) || code[i] === '\n')) {
            if (code[i] === '\n') line++;
            i++;
          }
          if (i < len && code[i] === '{') {
            const startLineBunBlock = line;
            i++;
            let raw = '';
            let depth = 1;
            while (i < len && depth > 0) {
              if (code[i] === '{') depth++;
              else if (code[i] === '}') { depth--; if (depth === 0) break; }
              if (code[i] === '\n') line++;
              raw += code[i]; i++;
            }
            if (i < len) i++;
            tokens.push({ type: 'RAW_BUN', value: raw, line: startLineBunBlock });
          }
          continue;
        }
      }
    }

    if (isAlpha(ch)) {
      let word = '';
      while (i < len && isAlNum(code[i])) { word += code[i]; i++; }

      if (i < len && isIdentSuffix(code[i])) {
        const after = code[i + 1] ?? '';
        if (!isAlNum(after) && after !== '_') { word += code[i]; i++; }
      }

      if ((word === 'f' || word === 'F') && i < len && (code[i] === '"' || code[i] === "'")) {
        const fquote = code[i]; i++;
        let fstr = '"';
        // Outer loop: scan literal text between interpolations.
        // Only three things stop a character from being plain text:
        //   1. backslash escape  2. '{' starts an interpolation  3. fquote closes the f-string
        // altQuote characters in literal text are just plain characters — do NOT
        // enter a special "skip inner string" mode here, because that mode would
        // scan forward looking for a closing altQuote, consuming {…} interpolations
        // along the way (broken for apostrophes in English text, etc.).
        while (i < len && code[i] !== fquote) {
          if (code[i] === '\\' && i + 1 < len) { fstr += code[i]; i++; fstr += code[i]; i++; continue; }
          if (code[i] === '\n') { line++; fstr += code[i]; i++; continue; }
          if (code[i] === '{') {
            // f"#{x}": el '#' previo (sin escapar) es la sintaxis de interpolación de Spork, no texto: se descarta.
            // Para un '#' literal delante de una interpolación: f"##{x}" (solo se descarta uno).
            if (fstr.endsWith('#')) fstr = fstr.slice(0, -1);
            fstr += '#{'; i++;
            let depth = 1;
            while (i < len && depth > 0) {
              const ic = code[i];
              if (ic === '{') { depth++; fstr += ic; i++; continue; }
              if (ic === '}') { depth--; if (depth === 0) { i++; break; } fstr += ic; i++; continue; }
              if (ic === '"' || ic === "'") {
                const iq = ic; fstr += iq; i++;
                while (i < len && code[i] !== iq) {
                  if (code[i] === '\\' && i + 1 < len) { fstr += code[i]; i++; fstr += code[i]; i++; continue; }
                  fstr += code[i]; i++;
                }
                if (i < len) { fstr += code[i]; i++; }
                continue;
              }
              fstr += ic; i++;
            }
            fstr += '}'; continue;
          }
          fstr += code[i]; i++;
        }
        if (i < len) i++;
        fstr += '"';
        tokens.push({ type: 'STRING', value: fstr, line });
        continue;
      }

      if (word === 'var') {
        // 'var' es azúcar sintáctico para 'let mut' (val = let, var = let mut)
        tokens.push({ type: 'KEYWORD', value: 'let', line });
        tokens.push({ type: 'KEYWORD', value: 'mut', line });
        continue;
      }

      if (word === 'val') {
        // 'val x = 1' al empezar sentencia: azúcar de 'let x = 1' (inmutable). En cualquier otro sitio 'val' sigue siendo un identificador normal.
        const prev = tokens[tokens.length - 1];
        const startsStmt = !prev || prev.type === 'NEWLINE' || prev.type === 'BRACE_L' || prev.type === 'BRACE_R';
        if (startsStmt && /^[ \t]+[A-Za-z_]/.test(code.slice(i, i + 40)) && !/^[ \t]+in\b/.test(code.slice(i, i + 40))) {
          tokens.push({ type: 'KEYWORD', value: 'let', line });
          continue;
        }
      }

      const normalized = KEYWORD_ALIASES[word] ?? word;
      if (KEYWORDS.has(normalized))
        tokens.push({ type: 'KEYWORD', value: normalized, line });
      else if (BOOLS.has(word))
        tokens.push({ type: 'BOOL', value: word.toLowerCase(), line });
      else if (NILS.has(word))
        tokens.push({ type: 'NIL', value: word, line });
      else
        tokens.push({ type: 'IDENTIFIER', value: word, line });
      continue;
    }

    if (ch === '"' || ch === "'") {
      const quote = ch;
      let str = quote; i++;
      while (i < len && code[i] !== quote) {
        if (quote === '"' && code[i] === '\\' && code[i + 1] === '(') {
          str += '\\('; i += 2;
          let pdepth = 1;
          while (i < len && pdepth > 0) {
            const pc = code[i];
            if (pc === '(') { pdepth++; str += pc; i++; continue; }
            if (pc === ')') { pdepth--; if (pdepth === 0) { str += pc; i++; break; } str += pc; i++; continue; }
            if (pc === '"' || pc === "'") {
              const piq = pc; str += piq; i++;
              while (i < len && code[i] !== piq) {
                if (code[i] === '\\' && i + 1 < len) { str += code[i]; i++; str += code[i]; i++; continue; }
                if (code[i] === '\n') line++;
                str += code[i]; i++;
              }
              if (i < len) { str += code[i]; i++; }
              continue;
            }
            if (pc === '\n') line++;
            str += pc; i++;
          }
          continue;
        }
        if (code[i] === '\\' && i + 1 < len) { str += code[i]; i++; str += code[i]; i++; continue; }
        if (code[i] === '\n') line++;
        if (quote === '"' && code[i] === '#' && code[i + 1] === '{') {
          str += '#{'; i += 2;
          let depth = 1;
          while (i < len && depth > 0) {
            const ic = code[i];
            if (ic === '{') { depth++; str += ic; i++; continue; }
            if (ic === '}') { depth--; if (depth === 0) { str += ic; i++; break; } str += ic; i++; continue; }
            if (ic === '"' || ic === "'") {
              const iq = ic; str += iq; i++;
              while (i < len && code[i] !== iq) {
                if (code[i] === '\\' && i + 1 < len) { str += code[i]; i++; str += code[i]; i++; continue; }
                if (code[i] === '\n') line++;
                str += code[i]; i++;
              }
              if (i < len) { str += code[i]; i++; }
              continue;
            }
            str += ic; i++;
          }
          continue;
        }
        str += code[i]; i++;
      }
      if (i < len) { str += code[i]; i++; }
      tokens.push({ type: 'STRING', value: str, line });
      continue;
    }

    if (isDigit(ch)) {
      let num = '';
      if (ch === '0' && (code[i + 1] === 'x' || code[i + 1] === 'X')) {
        num = '0x'; i += 2;
        while (i < len) {
          const c = code[i];
          if ((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) { num += c; i++; }
          else if (c === '_') { i++; }
          else break;
        }
        tokens.push({ type: 'NUMBER', value: String(parseInt(num, 16)), line });
        continue;
      }
      if (ch === '0' && (code[i + 1] === 'b' || code[i + 1] === 'B')) {
        num = ''; i += 2;
        while (i < len) {
          if (code[i] === '0' || code[i] === '1') { num += code[i]; i++; }
          else if (code[i] === '_') { i++; }
          else break;
        }
        tokens.push({ type: 'NUMBER', value: String(parseInt(num, 2)), line });
        continue;
      }
      while (i < len) {
        if (isDigit(code[i])) { num += code[i]; i++; }
        else if (code[i] === '_') { i++; }
        else break;
      }
      if (i < len && code[i] === '.' && i + 1 < len && isDigit(code[i + 1])) {
        num += code[i]; i++;
        while (i < len && isDigit(code[i])) { num += code[i]; i++; }
        if (i < len && (code[i] === 'd' || code[i] === 'D')) {
          const after = code[i + 1] ?? '';
          if (!isAlNum(after) && after !== '_') { i++; tokens.push({ type: 'NUMBER', value: num + 'd', line }); continue; }
        }
      } else {
        if (i < len && code[i] === 'n') {
          const after = code[i + 1] ?? '';
          if (!isAlNum(after) && after !== '_') { i++; tokens.push({ type: 'NUMBER', value: num + 'n', line }); continue; }
        }
        if (i < len && (code[i] === 'd' || code[i] === 'D')) {
          const after = code[i + 1] ?? '';
          if (!isAlNum(after) && after !== '_') { i++; tokens.push({ type: 'NUMBER', value: num + 'd', line }); continue; }
        }
      }
      if (i < len && (code[i] === 'e' || code[i] === 'E')) {
        let j = i + 1;
        if (code[j] === '+' || code[j] === '-') j++;
        if (j < len && isDigit(code[j])) {
          num += 'e' + (code[i + 1] === '-' ? '-' : '');
          i = j;
          while (i < len && isDigit(code[i])) { num += code[i]; i++; }
        }
      }
      tokens.push({ type: 'NUMBER', value: num, line });
      continue;
    }

    if (ch === '.' && code[i + 1] === '.' && code[i + 2] === '.') {
      tokens.push({ type: 'RANGE', value: '...', line });
      i += 3; continue;
    }

    if (ch === '.' && (code[i + 1] === '&' || code[i + 1] === '|' || code[i + 1] === '^')) {
      tokens.push({ type: 'OPERATOR', value: '.' + code[i + 1], line });
      i += 2; continue;
    }
    if (ch === '~') { tokens.push({ type: 'OPERATOR', value: '~', line }); i++; continue; }

    const three = code[i] + (code[i + 1] ?? '') + (code[i + 2] ?? '');
    if (three === '**=' || three === '//=' || three === '<<=' || three === '>>=' || three === '||=' || three === '&&=') {
      tokens.push({ type: 'OPERATOR', value: three, line });
      i += 3; continue;
    }

    const two = code[i] + (code[i + 1] ?? '');
    const twoType = TWO_CHAR_OPS[two];
    if (twoType !== undefined) {
      tokens.push({ type: twoType, value: two, line });
      i += 2; continue;
    }

    if (isOperatorChar(ch)) { tokens.push({ type: 'OPERATOR', value: ch, line }); i++; continue; }

    switch (ch) {
      case ':': tokens.push({ type: 'COLON',     value: ch, line }); i++; continue;
      case ',': tokens.push({ type: 'COMMA',     value: ch, line }); i++; continue;
      case '.': tokens.push({ type: 'DOT',       value: ch, line }); i++; continue;
      case '(': tokens.push({ type: 'LPAREN',    value: ch, line }); i++; continue;
      case ')': tokens.push({ type: 'RPAREN',    value: ch, line }); i++; continue;
      case '{': tokens.push({ type: 'BRACE_L',   value: ch, line }); i++; continue;
      case '}': tokens.push({ type: 'BRACE_R',   value: ch, line }); i++; continue;
      case '[': tokens.push({ type: 'BRACKET_L', value: ch, line }); i++; continue;
      case ']': tokens.push({ type: 'BRACKET_R', value: ch, line }); i++; continue;
      case '|': tokens.push({ type: 'PIPE',      value: ch, line }); i++; continue;
    }

    if (ch === '´') {
      // ´ (acento) — error de teclado español en lugar de comilla
      // Intentar recuperar el string hasta la próxima ´ o "
      let str = '"';
      i++;
      while (i < len && code[i] !== '´' && code[i] !== '"' && code[i] !== '\n') {
        str += code[i++];
      }
      if (i < len && code[i] !== '\n') i++;
      str += '"';
      tokens.push({ type: 'STRING', value: str, line });
      continue;
    }
    throw new Error(`Unexpected token: '${ch}' at line ${line} — ¿comilla incorrecta? Usa " o '`)
  }

  tokens.push({ type: 'EOF', value: '', line });
  // Permitir encadenar llamadas en varias líneas cuando la línea siguiente
  // empieza con '.': el '.' nunca puede empezar un statement, así que un
  // NEWLINE justo antes de él es solo continuación de la expresión anterior.
  const out: Token[] = [];
  for (let k = 0; k < tokens.length; k++) {
    if (tokens[k].type === 'NEWLINE') {
      let j = k;
      while (j < tokens.length && tokens[j].type === 'NEWLINE') j++;
      if (j < tokens.length && tokens[j].type === 'DOT') { k = j - 1; continue; }
    }
    out.push(tokens[k]);
  }
  return out;
}
