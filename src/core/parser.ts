
import { Token, TokenType, tokenize } from './lexer';
import { stderrWrite } from './host';
import { parseParserError, formatError } from './diagnostics';
import { Node, ParamDef, TemplateSpan, AnyNode, UINode, UIProp, StateVar } from './node';

export class TokenCursor {
  private pos = 0;

  constructor(private readonly tokens: Token[]) {}

  peek(offset = 0): Token {
    const i = this.pos + offset;
    return i < this.tokens.length ? this.tokens[i] : this.tokens[this.tokens.length - 1];
  }

  advance(): Token {
    const tok = this.tokens[this.pos];
    if (this.pos < this.tokens.length - 1) this.pos++;
    return tok;
  }

  previous(): Token {
    return this.tokens[Math.max(0, this.pos - 1)];
  }

  get current(): number { return this.pos; }
  set current(v: number) { this.pos = v; }

  get line(): number { return this.peek().line; }

  isAtEnd(): boolean {
    return this.peek().type === 'EOF';
  }

  check(type: TokenType): boolean {
    return !this.isAtEnd() && this.peek().type === type;
  }

  checkValue(type: TokenType, value: string): boolean {
    const t = this.peek();
    return t.type === type && t.value === value;
  }

  checkKW(value: string): boolean {
    return this.checkValue('KEYWORD', value);
  }

  /** Consume and return true if the next token matches, otherwise false. */
  match(type: TokenType): boolean {
    if (this.check(type)) { this.advance(); return true; }
    return false;
  }

  matchValue(type: TokenType, value: string): boolean {
    if (this.checkValue(type, value)) { this.advance(); return true; }
    return false;
  }

  matchKW(value: string): boolean {
    return this.matchValue('KEYWORD', value);
  }

  expect(type: TokenType, message: string): Token {
    if (this.check(type)) return this.advance();
    const t = this.peek();
    throw new Error(`${message} (line ${t.line}, found '${t.value}')`);
  }

  expectKW(value: string): Token {
    if (this.checkKW(value)) return this.advance();
    const t = this.peek();
    throw new Error(`Expected '${value}' (line ${t.line}, found '${t.value}')`);
  }

  skipNewlines(): void {
    while (this.match('NEWLINE'));
  }

  /** Peek past any NEWLINEs without consuming them. */
  peekPastNewlines(): Token {
    let i = this.pos;
    while (i < this.tokens.length && this.tokens[i].type === 'NEWLINE') i++;
    return i < this.tokens.length ? this.tokens[i] : this.tokens[this.tokens.length - 1];
  }

  save(): number { return this.pos; }
  restore(saved: number): void { this.pos = saved; }

  /** Run `fn` speculatively; restore position if it returns false or throws. */
  speculate(fn: () => boolean): boolean {
    const saved = this.save();
    try {
      const ok = fn();
      if (!ok) this.restore(saved);
      return ok;
    } catch (_e) {
      this.restore(saved);
      return false;
    }
  }

  tokenAt(i: number): Token {
    return i < this.tokens.length ? this.tokens[i] : this.tokens[this.tokens.length - 1];
  }

  get length(): number { return this.tokens.length; }
  get allTokens(): readonly Token[] { return this.tokens; }
}

export const BP = {
  NONE:       0,
  ASSIGNMENT: 1,   // =  +=  -=  *=  /=
  PIPE:       2,   // |>
  TERNARY:    3,   // ? :
  NULLISH:    3.5, // ??
  OR:         4,   // or  ||
  AND:        5,   // and  &&
  NOT:        6,   // not  !   (unary, handled in prefix)
  EQUALITY:   7,   // ==  !=  in  not in  is  is not
  COMPARISON: 8,   // <  >  <=  >=
  BITOR:      8.2, // .|
  BITXOR:     8.4, // .^
  BITAND:     8.6, // .&
  SHIFT:      9,   // <<  >>  >>>
  RANGE:      10,  // ..  ...
  TERM:       11,  // +  -
  FACTOR:     12,  // *  /  %  //
  EXPONENT:   13,  // **   (right-assoc → right BP = EXPONENT-1)
  UNARY:      14,  // -x  (unary minus)
  POSTFIX:    15,  // ++  --  (postfix)
  CALL:       16,  // f(  obj.  obj[
} as const;

export interface PrefixParselet {
  parse(token: Token, ctx: ParseContext): Node;
}

export interface InfixParselet {
  /** Left binding power: how eagerly this operator grabs from the left. */
  readonly bp: number;
  parse(left: Node, token: Token, ctx: ParseContext): Node;
}

export class PrattRegistry {
  private readonly prefixes = new Map<string, PrefixParselet>();
  private readonly infixes  = new Map<string, InfixParselet>();

  /**
   * Key convention:  "TYPE" or "TYPE:value"
   *   e.g. "OPERATOR:+"  "KEYWORD:if"  "IDENTIFIER"
   */
  private static key(type: string, value?: string): string {
    return value !== undefined ? `${type}:${value}` : type;
  }

  registerPrefix(type: string, parselet: PrefixParselet, value?: string): void {
    this.prefixes.set(PrattRegistry.key(type, value), parselet);
  }

  registerInfix(type: string, parselet: InfixParselet, value?: string): void {
    this.infixes.set(PrattRegistry.key(type, value), parselet);
  }

  getPrefix(token: Token): PrefixParselet | undefined {
    return (
      this.prefixes.get(PrattRegistry.key(token.type, token.value)) ??
      this.prefixes.get(PrattRegistry.key(token.type))
    );
  }

  getInfix(token: Token): InfixParselet | undefined {
    return (
      this.infixes.get(PrattRegistry.key(token.type, token.value)) ??
      this.infixes.get(PrattRegistry.key(token.type))
    );
  }
}

export interface ParseContext {
  /** The token stream. */
  cursor: TokenCursor;

  /** The parselet registry. */
  registry: PrattRegistry;

  /** Functions that are known at parse time (prelude + user-declared).
   *  Used only to disambiguate no-paren call syntax. */
  knownFuncs: Set<string>;

  /** Prelude functions (used for call disambiguation). */
  preludeFuncs: Set<string>;

  /** Mensajes de advertencia no fatales recogidos durante el parseo
   *  (ej: decoradores sin def, sintaxis obsoleta). */
  warnings?: string[];

  /**
   * Set to true while parsing the condition of if/unless/while/until.
   * Prevents the `{` that opens the consequent block from being consumed
   * as an optional block argument to the last call in the condition.
   */
  inCondition: boolean;

  /** Parse a full expression with the given minimum binding power.
   *  Injected by the Parser so parselets can recurse without importing Parser. */
  parseExpr(minBP?: number): import('./node').Node;

  /** Parse a statement (not an expression). */
  parseStatement(): import('./node').Node | null;

  /** Parse a brace-delimited body, consuming the closing `}`. */
  parseBraceBody(): import('./node').Node[];

  /** Parse an optional block argument after a call on the same line.
   *  Returns null if none found. */
  parseOptionalBlock(callerLine: number): import('./node').Node | null;

  /** Parse a parameter list into `out` until `)` or `|`. */
  parseParamList(out: import('./node').ParamDef[]): void;

  /** Parse a brace block `{ |params| body }` */
  parseBraceBlock(): import('./node').Node;
}

export const NumberParselet: PrefixParselet = {
  parse(token): Node {
    return { type: 'Literal', value: token.value, line: token.line };
  },
};

export const BoolParselet: PrefixParselet = {
  parse(token): Node {
    return { type: 'Literal', value: token.value.toLowerCase(), line: token.line };
  },
};

export const NilParselet: PrefixParselet = {
  parse(token): Node {
    return { type: 'Literal', value: 'null', line: token.line };
  },
};

export const RawBunParselet: PrefixParselet = {
  parse(token): Node {
    return { type: 'RawBun', params: [], line: token.line, ...makeRaw({}, token.value) } as any;
  },
};

export const RawHtmlParselet: PrefixParselet = {
  parse(token): Node {
    return { type: 'RawHtml', line: token.line, ...makeRaw({}, token.value) } as any;
  },
};

export const StringParselet: PrefixParselet = {
  parse(token, ctx): Node {
    return parseStringLiteral(token, ctx);
  },
};

function parseStringLiteral(tok: Token, ctx: ParseContext): Node {
  const raw = tok.value;

  if (!raw.startsWith('"') || (!raw.includes('#{') && !raw.includes('\\('))) {
    return { type: 'Literal', value: raw, line: tok.line };
  }

  const inner = raw.slice(1, -1);
  const spans: TemplateSpan[] = [];
  let text = '';
  let i = 0;

  while (i < inner.length) {
    // Interpolación estilo Swift: \(expr) — se revisa ANTES del escape
    // genérico de más abajo, que si no se desactivara aquí se comería el
    // '\' junto con '(' como si fuera un escape cualquiera.
    if (inner[i] === '\\' && inner[i + 1] === '(') {
      if (text) { spans.push({ kind: 'text', raw: text }); text = ''; }
      const [exprSrc, next] = extractInterpExpr(inner, i + 2, '(', ')');
      i = next;
      const subTokens = tokenize(exprSrc.trim());
      const subParser = new Parser(subTokens, ctx.knownFuncs, ctx.preludeFuncs);
      spans.push({ kind: 'expr', node: subParser.parseExpression() });
      continue;
    }
    if (inner[i] === '\\' && i + 1 < inner.length) {
      text += inner[i] + inner[i + 1];
      i += 2;
      continue;
    }
    if (inner[i] === '#' && inner[i + 1] === '{') {
      if (text) { spans.push({ kind: 'text', raw: text }); text = ''; }
      const [exprSrc, next] = extractInterpExpr(inner, i + 2, '{', '}');
      i = next;
      const subTokens = tokenize(exprSrc.trim());
      const subParser = new Parser(subTokens, ctx.knownFuncs, ctx.preludeFuncs);
      spans.push({ kind: 'expr', node: subParser.parseExpression() });
      continue;
    }
    text += inner[i++];
  }

  if (text) spans.push({ kind: 'text', raw: text });
  if (spans.length === 1 && spans[0].kind === 'text') {
    return { type: 'Literal', value: raw, line: tok.line };
  }
  return { type: 'InterpolatedString', spans, line: tok.line };
}

// openCh/closeCh: '{','}' para #{...} (original), '(',')' para \(...) (Swift-style).
function extractInterpExpr(inner: string, start: number, openCh = '{', closeCh = '}'): [string, number] {
  let depth = 1;
  let src = '';
  let i = start;

  while (i < inner.length && depth > 0) {
    const c = inner[i];

    if (c === '"' || c === "'") {
      const q = c; src += c; i++;
      while (i < inner.length && inner[i] !== q) {
        if (inner[i] === '\\' && i + 1 < inner.length) { src += inner[i] + inner[i + 1]; i += 2; continue; }
        src += inner[i++];
      }
      if (i < inner.length) { src += inner[i++]; }
      continue;
    }
    if (c === openCh) { depth++; src += c; i++; continue; }
    if (c === closeCh) {
      depth--;
      if (depth === 0) { i++; break; }
      src += c; i++; continue;
    }
    if ((c === '[' || c === '(') && c !== openCh) {
      const open = c; const close = c === '[' ? ']' : ')';
      src += c; i++;
      let d = 1;
      while (i < inner.length && d > 0) {
        const ic = inner[i];
        if (ic === '"' || ic === "'") {
          const q = ic; src += q; i++;
          while (i < inner.length && inner[i] !== q) {
            if (inner[i] === '\\' && i + 1 < inner.length) { src += inner[i] + inner[i + 1]; i += 2; continue; }
            src += inner[i++];
          }
          if (i < inner.length) { src += inner[i++]; }
          continue;
        }
        if (ic === open)  { d++; src += ic; i++; continue; }
        if (ic === close) { d--; src += ic; i++; continue; }
        src += ic; i++;
      }
      continue;
    }
    src += c; i++;
  }
  return [src, i];
}

export const GroupParselet: PrefixParselet = {
  parse(_token, ctx): Node {
    const cur = ctx.cursor;

    if (cur.check('RPAREN')) {
      cur.advance();
      return { type: 'TupleLiteral', elements: [] };
    }

    const first = ctx.parseExpr();

    if (cur.match('COMMA')) {
      const elements: Node[] = [first];
      if (!cur.check('RPAREN')) {
        do { elements.push(ctx.parseExpr()); } while (cur.match('COMMA'));
      }
      cur.expect('RPAREN', "Missing ')' in tuple");
      return { type: 'TupleLiteral', elements };
    }

    cur.expect('RPAREN', "Missing ')'");
    return first;
  },
};

export const ArrayParselet: PrefixParselet = {
  parse(token, ctx): Node {
    const cur = ctx.cursor;
    const elements: Node[] = [];
    cur.skipNewlines();
    if (!cur.check('BRACKET_R')) {
      cur.skipNewlines();
      if (cur.check('BRACKET_R')) {
        cur.advance();
        return { type: 'ArrayLiteral', elements, line: token.line };
      }
      if (cur.checkValue('RANGE', '...') || cur.checkValue('OPERATOR', '*')) {
        const line = cur.peek().line;
        cur.advance();
        const arg = ctx.parseExpr();
        elements.push({ type: 'Spread', argument: arg, line } as any);
        cur.skipNewlines();
      } else {
        const firstExpr = ctx.parseExpr();
        cur.skipNewlines();

        // ── List comprehension: [expr for var in iterable (if cond)?] ────────
        if (cur.checkKW('for')) {
          cur.advance(); // consume 'for'
          // y el resto como variables auxiliares (se ignoran en la emisión simple)
          const varName = cur.expect('IDENTIFIER', "Expected variable name after 'for'").value;
          const extraVars: string[] = [];
          while (cur.match('COMMA')) {
            cur.skipNewlines();
            extraVars.push(cur.expect('IDENTIFIER', "Expected variable name").value);
          }
          cur.expectKW('in');
          // BP.PIPE (2) evita que el postfix-if de Spork ("expr if cond") consuma
          // el 'if' de la comprehension como parte del iterable.
          // Sin esto: "[x for x in cuadrados if ...]" → iterable = IfStatement(cuadrados, ...) → ''
          const iterable = ctx.parseExpr(BP.PIPE);
          cur.skipNewlines();
          let cond: Node | undefined;
          if (cur.checkKW('if')) {
            cur.advance();
            cond = ctx.parseExpr(BP.PIPE);
            cur.skipNewlines();
          }
          cur.expect('BRACKET_R', "Missing ']'");
          return { type: 'ListComp', expr: firstExpr, var: varName, extraVars, iterable, cond, line: token.line } as any;
        }

        elements.push(firstExpr);
        cur.skipNewlines();
      }

      // Bucle de comas común: aplica tanto si el primer elemento fue un
      // spread (*a / ...a) como si fue una expresión normal. Antes este
      // bucle solo existía dentro del `else`, así que un array que
      // EMPEZABA con spread (ej. [*a, 4, 5]) no consumía los elementos
      // siguientes y reventaba esperando ']' al encontrar ','.
      while (cur.match('COMMA')) {
        cur.skipNewlines();
        if (cur.check('BRACKET_R')) break;
        if (cur.checkValue('RANGE', '...') || cur.checkValue('OPERATOR', '*')) {
          const line = cur.peek().line;
          cur.advance();
          const arg = ctx.parseExpr();
          elements.push({ type: 'Spread', argument: arg, line } as any);
        } else {
          elements.push(ctx.parseExpr());
        }
        cur.skipNewlines();
      }
    }
    cur.skipNewlines();
    cur.expect('BRACKET_R', "Missing ']'");
    return { type: 'ArrayLiteral', elements, line: token.line };
  },
};

export const BraceParselet: PrefixParselet = {
  parse(token, ctx): Node {
    const cur = ctx.cursor;

    if (cur.check('PIPE')) return parseBraceBlockFromOpen(token, ctx);

    if (looksLikeHash(ctx)) return parseHashFromOpen(token, ctx);

    return parseBraceBlockFromOpen(token, ctx);
  },
};

/**
 * Detecta si el cursor (que puede estar antes o después de '{' según el contexto)
 * apunta a un hash literal.
 *
 * @param ctx            Contexto del parser con el cursor.
 * @param braceConsumed  true  → '{' ya fue consumido; cur.current apunta al primer
 *                               token del interior (comportamiento de BraceParselet).
 *                       false → '{' está todavía en el stream en cur.current
 *                               (comportamiento de parseOptionalBlock).
 */
function looksLikeHash(ctx: ParseContext, braceConsumed = true): boolean {
  const cur = ctx.cursor;
  let i = braceConsumed ? cur.current : cur.current + 1;
  while (i < cur.length && cur.tokenAt(i).type === 'NEWLINE') i++;
  const key = cur.tokenAt(i);
  const sep = cur.tokenAt(i + 1);
  // {} completamente vacío, en posición de VALOR (no de cuerpo de función/
  // if/try, que tienen su propio camino de parseo directo) — la convención
  // en todo este lenguaje es que {} vacío es un hash vacío, igual que en
  // JS/Python/Ruby, nunca un bloque/callback sin parámetros ni cuerpo.
  // Sin este caso, ninguna de las heurísticas de abajo matchea (key sería
  // directamente BRACE_R) y cae al `return false` final → se trataba como
  // bloque, emitiendo `() => {}` en vez de `{}` — esto rompía en silencio
  // TODO uso de {} como valor en el código real (tag(..., {}, ...) para
  // attrs vacíos, let _states = {} como store mutable, etc.): Object.entries
  // de una función vacía da [] (no explota, parece andar), pero
  // JSON.stringify de una función siempre da undefined sin importar qué
  // propiedades se le hayan agregado después.
  if (key.type === 'BRACE_R') return true;
  if (key.type === 'COLON' && sep.type === 'IDENTIFIER') return true;
  if (
    (key.type === 'IDENTIFIER' || key.type === 'STRING' || key.type === 'NUMBER') &&
    (sep.type === 'COLON' || sep.type === 'FAT_ARROW')
  ) {
    // { ident => ...} podría ser bloque con param arrow en vez de hash.
    // Si después del FAT_ARROW hay un statement real (no un literal simple
    // seguido de coma o cierre), es un bloque { param => body }.
    // Heurística: si hay solo UN identificador como key y le sigue FAT_ARROW,
    // miramos el token después del FAT_ARROW — si es NEWLINE, BRACE_L, o
    // el patrón no tiene más pares (sin COMMA antes de BRACE_R) tratamos
    // como bloque param-arrow, no como hash.
    if (sep.type === 'FAT_ARROW' && key.type === 'IDENTIFIER') {
      const afterArrow = cur.tokenAt(i + 2);
      // Si después del => hay otro { o NEWLINE o un statement complejo → bloque
      if (!afterArrow || afterArrow.type === 'NEWLINE' || afterArrow.type === 'BRACE_L') return false;
      // Buscar si hay COMMA antes de BRACE_R — si no hay, es param => expr única (bloque)
      let j = i + 2;
      let depth = 0;
      while (j < cur.length) {
        const t = cur.tokenAt(j);
        if (t.type === 'BRACE_L') { depth++; j++; continue; }
        if (t.type === 'BRACE_R') { if (depth === 0) break; depth--; j++; continue; }
        if (t.type === 'COMMA' && depth === 0) return true; // hay coma → es hash
        j++;
      }
      return false; // sin coma → bloque param-arrow
    }
    return true;
  }
  // Shorthand { a, b, c } — identificador suelto seguido de coma. No cubrimos
  // el caso de un solo identificador { a } para no romper bloques existentes
  // de una sola expresión; con coma de por medio no hay ambigüedad real.
  if (key.type === 'IDENTIFIER' && sep.type === 'COMMA') return true;
  return false;
}

function parseHashFromOpen(token: Token, ctx: ParseContext): Node {
  const cur = ctx.cursor;
  const pairs: Array<[Node, Node]> = [];

  while (!cur.check('BRACE_R') && !cur.isAtEnd()) {
    cur.skipNewlines();
    if (cur.check('BRACE_R')) break;

    // Shorthand { a, b, c } → { "a": a, "b": b, "c": c }
    if (cur.check('IDENTIFIER')) {
      const save = cur.current;
      const idTok = cur.advance();
      let nxt = cur.peek();
      while (nxt.type === 'NEWLINE') { cur.advance(); nxt = cur.peek(); }
      if (nxt.type === 'COMMA' || nxt.type === 'BRACE_R') {
        const key: Node = { type: 'Literal', value: `'${idTok.value.replace(/'/g, "''")}'` };
        const val: Node = { type: 'Identifier', name: idTok.value, line: idTok.line } as any;
        pairs.push([key, val]);
        cur.match('COMMA');
        cur.skipNewlines();
        continue;
      }
      cur.current = save;
    }

    const key = parseHashKey(ctx);
    if (cur.check('FAT_ARROW')) cur.advance();
    else cur.expect('COLON', "Missing ':' or '=>' in hash");
    const val = ctx.parseExpr();
    pairs.push([key, val]);
    cur.match('COMMA');
    cur.skipNewlines();
  }
  cur.expect('BRACE_R', "Missing '}'");
  return { type: 'HashLiteral', pairs, line: token.line };
}

function parseHashKey(ctx: ParseContext): Node {
  const cur = ctx.cursor;
  if (cur.check('COLON')) {
    cur.advance();
    const sym = cur.expect('IDENTIFIER', "Expected symbol name after ':'").value;
    return { type: 'Literal', value: `'${sym.replace(/'/g, "''")}'` };
  }
  if (cur.check('IDENTIFIER')) {
    const tok = cur.advance();
    return { type: 'Literal', value: `'${tok.value.replace(/'/g, "''")}'` };
  }
  if (cur.check('STRING')) {
    const tok = cur.advance();
    return parseStringLiteral(tok, ctx);
  }
  if (cur.check('NUMBER')) {
    return { type: 'Literal', value: cur.advance().value };
  }
  if (cur.check('KEYWORD')) {
    const tok = cur.advance();
    return { type: 'Literal', value: `'${tok.value}'` };
  }
  const t = cur.peek();
  throw new Error(`Invalid hash key at line ${t.line}: '${t.value}'`);
}

function parseBraceBlockFromOpen(token: Token, ctx: ParseContext): Node {
  const cur = ctx.cursor;
  const params: string[] = [];

  if (cur.match('PIPE')) {
    if (!cur.check('PIPE')) {
      do { params.push(cur.expect('IDENTIFIER', "Expected parameter name").value); }
      while (cur.match('COMMA'));
    }
    cur.expect('PIPE', "Missing closing '|'");
  } else if (cur.check('IDENTIFIER') && cur.tokenAt(cur.current + 1)?.type === 'FAT_ARROW') {
    // Sintaxis { param => body } — bloque con param arrow (spk.get, map, etc.)
    params.push(cur.advance().value); // consume el param
    cur.advance(); // consume '=>'
  }

  cur.skipNewlines();
  const body: Node[] = [];
  while (!cur.isAtEnd() && !cur.check('BRACE_R')) {
    if (cur.match('NEWLINE')) continue;
    const stmt = ctx.parseStatement();
    if (stmt) body.push(stmt);
  }
  cur.expect('BRACE_R', "Missing '}'");
  return { type: 'Block', params, body, line: token.line };
}

export const LambdaParselet: PrefixParselet = {
  parse(token, ctx): Node {
    const cur = ctx.cursor;
    const params: ParamDef[] = [];

    if (cur.check('PIPE')) {
      cur.advance();
      if (!cur.check('PIPE')) ctx.parseParamList(params);
      cur.expect('PIPE', "Missing closing '|'");
    } else if (cur.check('LPAREN')) {
      cur.advance();
      if (!cur.check('RPAREN')) ctx.parseParamList(params);
      cur.expect('RPAREN', "Missing ')'");
    } else if (cur.check('BRACE_L') && looksLikeLambdaParams(ctx)) {
      cur.advance();
      if (!cur.check('BRACE_R')) ctx.parseParamList(params);
      cur.expect('BRACE_R', "Missing '}' for parameter list");
    }

    cur.skipNewlines();
    cur.expect('BRACE_L', "Expected '{' for lambda");
    const body = ctx.parseBraceBody();
    return { type: 'Lambda', params, body, line: token.line };
  },
};

function looksLikeLambdaParams(ctx: ParseContext): boolean {
  const cur = ctx.cursor;
  let i = cur.current + 1;

  if (cur.tokenAt(i)?.type === 'BRACE_R') {
    return cur.tokenAt(i + 1)?.type === 'BRACE_L';
  }

  while (i < cur.length) {
    const t = cur.tokenAt(i);
    if (t.type === 'OPERATOR' && t.value === '*') { i++; continue; }
    if (t.type !== 'IDENTIFIER') return false;
    i++;
    if (cur.tokenAt(i)?.type === 'OPERATOR' && cur.tokenAt(i)?.value === '=') {
      i++;
      let depth = 0;
      while (i < cur.length) {
        const tt = cur.tokenAt(i);
        if (tt.type === 'BRACE_L') depth++;
        if (tt.type === 'BRACE_R') { if (depth === 0) break; depth--; }
        if (tt.type === 'COMMA' && depth === 0) break;
        i++;
      }
    }
    if (cur.tokenAt(i)?.type === 'BRACE_R') return cur.tokenAt(i + 1)?.type === 'BRACE_L';
    if (cur.tokenAt(i)?.type === 'COMMA') { i++; continue; }
    return false;
  }
  return false;
}

export class UnaryOpParselet implements PrefixParselet {
  /**
   * @param op     operator string emitted into the AST
   * @param bp     binding power used when THIS token is registered as prefix
   * @param rightBP  minBP passed when recursing for the operand.
   *                 Defaults to `bp`. Set lower than BP.EXPONENT so that
   *                 `-2**4` parses as `-(2**4)` not `(-2)**4`.
   */
  constructor(
    private readonly op: string,
    private readonly bp: number,
    private readonly rightBP?: number,
  ) {}

  parse(_token: Token, ctx: ParseContext): Node {
    const argument = ctx.parseExpr(this.rightBP ?? this.bp);
    return { type: 'UnaryOp', op: this.op, argument };
  }
}

export class PrefixIncDecParselet implements PrefixParselet {
  parse(token: Token, ctx: ParseContext): Node {
    const op = token.value as '++' | '--';
    const argument = ctx.parseExpr(BP.POSTFIX);
    return { type: 'PrefixIncDec', op, argument, line: token.line };
  }
}

export const AwaitParselet: PrefixParselet = {
  parse(token, ctx): Node {
    const argument = ctx.parseExpr(BP.UNARY);
    return { type: 'Await', argument, line: token.line };
  },
};

export const IdentifierParselet: PrefixParselet = {
  parse(token, ctx): Node {
    const cur = ctx.cursor;
    const rawName = token.value;
    const name = rawName === 'self' ? '$this' : rawName;
    const line = token.line;

    if (rawName === 'bun' && !cur.check('DOT')) {
      return parseBunExpr(token, ctx);
    }

    if (cur.check('LPAREN')) {
      cur.advance();
      const args = parseArgList(ctx);
      const block = ctx.inCondition ? null : ctx.parseOptionalBlock(cur.previous().line);
      if (block) args.push(block);

      if (/^[A-Z]/.test(name) && name !== '$this' && !ctx.preludeFuncs.has(name)) {
        return { type: 'Call', name, args, line };
      }
      return { type: 'Call', name, args, line };
    }

    if (isNextTokenCallArg(ctx, line, rawName)) {
      const args = parseArgsNoParen(ctx, line);
      if (/^[A-Z]/.test(name) && name !== '$this' && !ctx.preludeFuncs.has(name)) {
        return { type: 'Call', name, args, line };
      }
      return { type: 'Call', name, args, line };
    }

    return { type: 'Identifier', name, line };
  },
};

function parseBunExpr(token: Token, ctx: ParseContext): Node {
  const cur = ctx.cursor;
  const line = token.line;
  const params: string[] = [];

  if (cur.check('LPAREN')) {
    cur.advance();
    while (!cur.check('RPAREN') && !cur.isAtEnd()) {
      params.push(cur.expect('IDENTIFIER', "Expected variable name in bun(...)").value);
      cur.match('COMMA');
    }
    cur.expect('RPAREN', "Missing ')' in bun(...)");
  }

  if (cur.check('RAW_BUN')) {
    const code = cur.advance().value;
    return { type: 'RawBun', params, line, ...makeRaw({}, code) } as any;
  }
  throw new Error(`Expected bun { ... } block at line ${line}`);
}

function parseArgList(ctx: ParseContext): Node[] {
  const cur = ctx.cursor;
  const args: Node[] = [];
  cur.skipNewlines();   // permitir primer arg en línea siguiente
  if (!cur.check('RPAREN')) {
    do {
      cur.skipNewlines(); // permitir arg después de coma + newline
      if (cur.check('RPAREN')) break; // coma trailing
      const line = cur.peek().line;
      if (cur.checkValue('OPERATOR', '**')) {
        cur.advance();
        args.push({ type: 'KwargsSpread', argument: ctx.parseExpr(), line } as any);
        cur.skipNewlines();
      } else if (cur.checkValue('OPERATOR', '*') || cur.checkValue('RANGE', '...')) {
        cur.advance();
        args.push({ type: 'Spread', argument: ctx.parseExpr(), line } as any);
        cur.skipNewlines();
      // para que el emitter genere propiedades consistentes.
      } else if (cur.check('IDENTIFIER') && cur.tokenAt(cur.current + 1)?.type === 'COLON') {
        const pairs: Array<[any, any]> = [];
        while (cur.check('IDENTIFIER') && cur.tokenAt(cur.current + 1)?.type === 'COLON') {
          const k = cur.advance().value;
          cur.advance();
          const v = ctx.parseExpr(BP.COMPARISON - 1); // permite expresiones aritméticas en named args
          pairs.push([{ type: 'Literal', value: `'${k.replace(/'/g, "\\'")}'`, line }, v]);
          // Solo continuar si la coma va seguida de otro par key:val
          // Skipear newlines entre la coma y el siguiente par (soporte multilinea)
          if (!cur.checkValue('COMMA', ',')) break;
          const savedPos = cur.current;
          cur.advance(); // consumir la coma
          cur.skipNewlines();
          if (!(cur.check('IDENTIFIER') && cur.tokenAt(cur.current + 1)?.type === 'COLON')) {
            cur.current = savedPos; // rewind: la coma la procesará el do..while externo
            break;
          }
        }
        cur.skipNewlines();   // el último par puede ir seguido de un salto de línea antes del ')'
        args.push({ type: 'HashLiteral', pairs, line, isKwargs: true } as any);   // isKwargs: named_args.ts lo reordena si la llamada es a un struct
      // key=val — Python style: end=""
      // Las claves se almacenan con comillas simples para consistencia.
      } else if (cur.check('IDENTIFIER') &&
                 cur.tokenAt(cur.current + 1)?.type === 'OPERATOR' &&
                 cur.tokenAt(cur.current + 1)?.value === '=' &&
                 cur.tokenAt(cur.current + 2)?.value !== '>') {
        const pairs: Array<[any, any]> = [];
        while (cur.check('IDENTIFIER') &&
               cur.tokenAt(cur.current + 1)?.type === 'OPERATOR' &&
               cur.tokenAt(cur.current + 1)?.value === '=' &&
               cur.tokenAt(cur.current + 2)?.value !== '>') {
          const k = cur.advance().value;
          cur.advance();
          const v = ctx.parseExpr(BP.COMPARISON - 1); // permite expresiones aritméticas en named args
          pairs.push([{ type: 'Literal', value: `'${k.replace(/'/g, "\\'")}'`, line }, v]);
          // Skipear newlines entre coma y siguiente par (soporte multilinea)
          if (!cur.checkValue('COMMA', ',')) break;
          const savedPos = cur.current;
          cur.advance(); // consumir la coma
          cur.skipNewlines();
          if (!(cur.check('IDENTIFIER') &&
                cur.tokenAt(cur.current + 1)?.type === 'OPERATOR' &&
                cur.tokenAt(cur.current + 1)?.value === '=' &&
                cur.tokenAt(cur.current + 2)?.value !== '>')) {
            cur.current = savedPos; // rewind
            break;
          }
        }
        cur.skipNewlines();
        args.push({ type: 'HashLiteral', pairs, line, isKwargs: true } as any);
      } else {
        args.push(ctx.parseExpr());
        cur.skipNewlines(); // permitir coma en la línea siguiente al argumento
      }
    } while (cur.match('COMMA') && (cur.skipNewlines(), !cur.check('RPAREN')));
  }
  cur.expect('RPAREN', "Missing ')'");
  return args;
}

function parseArgsNoParen(ctx: ParseContext, line: number): Node[] {
  const cur = ctx.cursor;
  const args: Node[] = [];
  while (!cur.isAtEnd() && cur.peek().line === line && !cur.check('NEWLINE')) {
    args.push(ctx.parseExpr());
    if (!cur.match('COMMA')) break;
  }
  return args;
}

function isNextTokenCallArg(ctx: ParseContext, line: number, funcName: string): boolean {
  const cur = ctx.cursor;
  if (cur.isAtEnd() || cur.peek().line !== line) return false;
  if (!ctx.knownFuncs.has(funcName) && !ctx.preludeFuncs.has(funcName)) return false;
  const t = cur.peek().type;
  // BRACKET_L NO entra aquí a propósito (se quitó deliberadamente): si
  // `funcName` coincide con una función conocida (de usuario o del
  // prelude — gcd, lcm, mat_new, complex, date, time, now, ... la lista
  // ya es larga y sigue creciendo), esto convertía CUALQUIER variable
  // local con ese mismo nombre, al indexarla, en una llamada sin
  // paréntesis con el índice como argumento-lista: `date[0]` se parseaba
  // como Call('date', [ArrayLiteral([0])]) en vez de
  // IndexAccess(Identifier('date'), 0) — el emitter de Kotlin (y
  // cualquier otro target) ignora los args en la expansión de date()
  // porque no los necesita, así que el [0]/[1] desaparecía sin más y
  // "mes #{date[0]}, dia #{date[1]}" colapsaba a la misma llamada
  // java.time.LocalDate.now() repetida dos veces. El caso concreto que
  // lo disparó: `date = pascua(2015); print("... #{date[0]} ...")` —
  // "date" es nombre de variable de usuario Y nombre de función del
  // prelude a la vez. Sin BRACKET_L aquí, `date[0]` cae al Identifier
  // normal y lo recoge el InfixParselet de BRACKET_L (IndexParselet,
  // registrado más abajo) como indexación de verdad. El coste: ya no se
  // puede escribir `nombre_de_funcion [1, 2, 3]` sin paréntesis para
  // pasar un literal de lista como argumento — hay que poner
  // `nombre_de_funcion([1, 2, 3])` explícito. Dado que esa sintaxis es
  // ambigua con indexar una variable que por casualidad se llama igual
  // que una función, y que el prelude no deja de añadir nombres nuevos
  // (cualquier variable podría colisionar en el futuro), parece más
  // seguro perder esa azúcar sintáctica que arriesgar este bug cada vez
  // que alguien llame a una variable como una función ya existente.
  if (['STRING', 'NUMBER', 'BOOL', 'NIL', 'LPAREN', 'IDENTIFIER', 'REGEX'].includes(t)) return true;
  // `puts not x` / `puts !x`: `not` y `!` solo pueden ser prefijos (el binario es `!=`, otro token), así que aquí empieza el argumento.
  // (`puts -x` sigue siendo la resta `puts - x`: sin información de espacios no se puede distinguir.)
  const tk = cur.peek();
  return (t === 'KEYWORD' && tk.value === 'not') || (t === 'OPERATOR' && tk.value === '!');
}

// Re-exported for infix use

// ── Binary operators ──────────────────────────────────────────────────────────

export class BinaryOpParselet implements InfixParselet {
  constructor(
    readonly bp: number,
    private readonly op: string,
    /** Right-associative? If true, right BP = bp-1 */
    private readonly rightAssoc = false,
  ) {}

  parse(left: Node, token: Token, ctx: ParseContext): Node {
    const right = ctx.parseExpr(this.rightAssoc ? this.bp - 1 : this.bp);
    return { type: 'BinaryOp', op: this.op, left, right, line: token.line };
  }
}

// ── is / is not  ─────────────────────────────────────────────────────────────

export const IsParselet: InfixParselet = {
  bp: BP.EQUALITY,
  parse(left, token, ctx): Node {
    let op = 'is';
    if (ctx.cursor.checkKW('not')) { ctx.cursor.advance(); op = 'is not'; }
    const right = ctx.parseExpr(BP.EQUALITY);
    return { type: 'BinaryOp', op, left, right, line: token.line };
  },
};

// ── not in ────────────────────────────────────────────────────────────────────
// Fired when 'not' appears in infix position after an expression.
// Only acts as a binary operator when immediately followed by 'in'.
// When followed by anything else (e.g. `or not true`), we restore the cursor
// so 'not' stays in the stream as a prefix of the next expression.

export const NotInParselet: InfixParselet = {
  bp: BP.EQUALITY,
  parse(left, token, ctx): Node {
    if (!ctx.cursor.checkKW('in')) {
      ctx.cursor.current = ctx.cursor.current - 1;
      return left;
    }
    ctx.cursor.expectKW('in');
    const right = ctx.parseExpr(BP.EQUALITY);
    return { type: 'BinaryOp', op: 'not in', left, right, line: token.line };
  },
};

// ── Ternary  test ? consequent : alternate ────────────────────────────────────

export const TernaryParselet: InfixParselet = {
  bp: BP.TERNARY,
  parse(left, token, ctx): Node {
    const consequent = ctx.parseExpr(0);
    ctx.cursor.expect('COLON', "Missing ':' in ternary");
    const alternate = ctx.parseExpr(BP.TERNARY - 1);
    return { type: 'Ternary', test: left, consequent, alternate, line: token.line };
  },
};

// ── Range  ..  ... ────────────────────────────────────────────────────────────

export const RangeParselet: InfixParselet = {
  bp: BP.RANGE,
  parse(left, token, ctx): Node {
    const op = token.value as '...' | '..';
    const to = ctx.parseExpr(BP.RANGE);
    return { type: 'RangeOp', op, from: left, to, line: token.line };
  },
};

// ── Pipe  |> ─────────────────────────────────────────────────────────────────

export const PipeParselet: InfixParselet = {
  bp: BP.PIPE,
  parse(left, token, ctx): Node {
    ctx.cursor.skipNewlines();
    const right = parsePipeRhs(ctx);
    return { type: 'Pipe', left, right, line: token.line } as any;
  },
};

function parsePipeRhs(ctx: ParseContext): Node {
  const cur = ctx.cursor;
  const line = cur.line;

  if (cur.check('IDENTIFIER')) {
    const tok = cur.advance();
    const name = tok.value;

    if (cur.check('LPAREN')) {
      cur.advance();
      const args = parseArgList(ctx);
      // arr |> reduce(0) { |acc, x| ... }: el bloque final también es argumento
      if (isPipeArgToken(ctx, tok.line, name)) args.push(parsePipeArg(ctx, tok.line));
      return { type: 'Call', name, args, line: tok.line };
    }

    // Pipe into known function with block arg: arr | map { |x| x*2 }
    if (isPipeArgToken(ctx, line, name)) {
      const arg = parsePipeArg(ctx, line);
      return { type: 'Call', name, args: [arg], line: tok.line };
    }

    return { type: 'Identifier', name, line: tok.line };
  }

  return ctx.parseExpr(BP.PIPE);
}

function isPipeArgToken(ctx: ParseContext, line: number, funcName: string): boolean {
  const cur = ctx.cursor;
  if (cur.isAtEnd() || cur.peek().line !== line) return false;
  if (!ctx.knownFuncs.has(funcName) && !ctx.preludeFuncs.has(funcName)) return false;
  const t = cur.peek().type;
  // `for x in a | zip(b) {`: en una condición la { abre el cuerpo, no es un bloque
  if (t === 'BRACE_L' && ctx.inCondition) return false;
  return t === 'BRACE_L' || t === 'ARROW';
}

function parsePipeArg(ctx: ParseContext, _line: number): Node {
  const cur = ctx.cursor;
  if (cur.check('ARROW')) return ctx.parseExpr(BP.PIPE);
  if (cur.check('BRACE_L')) return ctx.parseBraceBlock();
  return ctx.parseExpr(BP.PIPE);
}

// ── Assignment  =  +=  -=  *=  /= ────────────────────────────────────────────

export const AssignParselet: InfixParselet = {
  bp: BP.ASSIGNMENT,
  parse(left, token, ctx): Node {
    const value = ctx.parseExpr(BP.ASSIGNMENT - 1);
    const line = token.line;

    if (left.type === 'Identifier') return { type: 'Assign', name: left.name, value, line };
    if (left.type === 'PropAccess') {
      const obj = left as any;
      // Solo SelfAssign para self.x o this.x — el resto es PropAssign genérico
      if (obj.object?.type === 'Identifier' && (obj.object.name === 'self' || obj.object.name === 'this' || obj.object.name === '$this')) {
        return { type: 'SelfAssign', attr: obj.prop, value, line };
      }
      // p.x = val → PropAssign
      return { type: 'PropAssign', object: obj.object, prop: obj.prop, value, line } as any;
    }
    if (left.type === 'IndexAccess') return { type: 'IndexAssign', object: left.object, key: left.key, value, line };
    throw new Error(`Invalid assignment target at line ${line}`);
  },
};

export const CompoundAssignParselet: InfixParselet = {
  bp: BP.ASSIGNMENT,
  parse(left, token, ctx): Node {
    const op = token.value;
    const value = ctx.parseExpr(BP.ASSIGNMENT - 1);
    const line = token.line;

    if (left.type === 'Identifier') return { type: 'CompoundAssign', name: left.name, op, value, line };
    if (left.type === 'IndexAccess') {
      const binOp = op.slice(0, -1); // '+' from '+=', '**' from '**='
      // Compound assign sobre IndexAccess: marcar _compoundKey para que el emitter cachee la clave.
      return {
        type: 'IndexAssign',
        object: left.object,
        key:    left.key,
        value:  { type: 'BinaryOp', op: binOp, left, right: value },
        _compoundKey: true,
        line,
      } as any;
    }
    if (left.type === 'PropAccess') {
      const binOp = op.slice(0, -1); // '+' from '+=', '-' from '-=', etc.
      const obj = left as any;
      // self.x += val → SelfAssign con valor expandido
      if (obj.object?.type === 'Identifier' && (obj.object.name === 'self' || obj.object.name === 'this' || obj.object.name === '$this')) {
        return {
          type:  'SelfAssign',
          attr:  obj.prop,
          value: { type: 'BinaryOp', op: binOp, left, right: value },
          line,
        } as any;
      }
      // e.y += f → PropAssign con valor expandido
      return {
        type:   'PropAssign',
        object: obj.object,
        prop:   obj.prop,
        value:  { type: 'BinaryOp', op: binOp, left, right: value },
        line,
      } as any;
    }
    throw new Error(`Invalid compound assignment target at line ${line}`);
  },
};

// ── ||=  &&=  →  x = x or v  /  x = x and v ───────────────────────────────────

export const LogicalAssignParselet: InfixParselet = {
  bp: BP.ASSIGNMENT,
  parse(left, token, ctx): Node {
    const value = ctx.parseExpr(BP.ASSIGNMENT - 1);
    const line = token.line;
    const op = token.value === '||=' ? 'or' : 'and';
    const bin = { type: 'BinaryOp', op, left, right: value, line } as any;
    if (left.type === 'Identifier') return { type: 'Assign', name: left.name, value: bin, line };
    if (left.type === 'PropAccess') return { type: 'PropAssign', object: (left as any).object, prop: (left as any).prop, value: bin, line } as any;
    if (left.type === 'IndexAccess') return { type: 'IndexAssign', object: (left as any).object, key: (left as any).key, value: bin, line } as any;
    throw new Error(`Invalid assignment target at line ${line}`);
  },
};

// ── Call  f( ─────────────────────────────────────────────────────────────────

export const CallParselet: InfixParselet = {
  bp: BP.CALL,
  parse(left, _token, ctx): Node {
    const args = parseArgList(ctx);
    const block = ctx.inCondition ? null : ctx.parseOptionalBlock(ctx.cursor.previous().line);
    if (block) args.push(block);

    if (left.type === 'Identifier') {
      const name = left.name;
      if (/^[A-Z]/.test(name) && name !== '$this' && !ctx.preludeFuncs.has(name)) {
        return { type: 'Call', name, args, line: left.line };
      }
      return { type: 'Call', name, args, line: left.line };
    }

    if (left.type === 'PropAccess') {
      return { type: 'Call', name: left.prop, args, isMethod: true, object: left.object, line: left.line };
    }

    // Callee arbitrario: hola()(), arr[0](), (-> x)(y), etc.
    return { type: 'Call', name: '', callee: left, args, line: (left as any).line ?? 0 } as any;
  },
};

// ── Dot access / method call ──────────────────────────────────────────────────

export const DotParselet: InfixParselet = {
  bp: BP.CALL,
  parse(left, token, ctx): Node {
    const cur = ctx.cursor;
    // tras `.` cualquier palabra vale como nombre (p.then, x.from, obj.case…), también las reservadas
    const propTok = cur.peek();
    const prop = (propTok.type === 'KEYWORD' && /^[A-Za-z_]\w*$/.test(String(propTok.value)))
      ? (cur.advance(), String(propTok.value))
      : cur.expect('IDENTIFIER', "Expected property name").value;

    if (cur.check('LPAREN')) {
      cur.advance();
      const args = parseArgList(ctx);
      const block = ctx.inCondition ? null : ctx.parseOptionalBlock(cur.previous().line);
      if (block) args.push(block);
      return { type: 'Call', name: prop, args, isMethod: true, object: left, line: token.line };
    }

    // bloque sin paréntesis: arr.each { |x| ... } o arr.each do |x| { ... }
    const block = ctx.inCondition ? null : ctx.parseOptionalBlock(cur.previous().line);
    if (block) {
      return { type: 'Call', name: prop, args: [block], isMethod: true, object: left, line: token.line };
    }

    return { type: 'PropAccess', object: left, prop, line: token.line };
  },
};

// ── Index access / slice  [ ───────────────────────────────────────────────────

export const IndexParselet: InfixParselet = {
  bp: BP.CALL,
  parse(left, _token, ctx): Node {
    const cur = ctx.cursor;

    const isSlice = (() => {
      if (cur.check('COLON')) return true;
      let depth = 0, j = cur.current;
      while (j < cur.length) {
        const t = cur.tokenAt(j);
        if (t.type === 'BRACKET_L' || t.type === 'LPAREN' || t.type === 'BRACE_L') { depth++; j++; continue; }
        if (t.type === 'BRACKET_R' || t.type === 'RPAREN' || t.type === 'BRACE_R') { if (depth === 0) break; depth--; j++; continue; }
        if (depth === 0 && t.type === 'COLON') return true;
        j++;
      }
      return false;
    })();

    if (isSlice) {
      const from = (cur.check('COLON') || cur.check('BRACKET_R')) ? undefined : parseSlicePart(ctx);
      cur.expect('COLON', "Missing ':' in slice");
      const to = (cur.check('COLON') || cur.check('BRACKET_R')) ? undefined : parseSlicePart(ctx);
      const step = cur.match('COLON') ? (cur.check('BRACKET_R') ? undefined : parseSlicePart(ctx)) : undefined;
      cur.expect('BRACKET_R', "Missing ']'");
      return { type: 'SliceAccess', object: left, from, to, step };
    }

    const key = ctx.parseExpr();
    cur.expect('BRACKET_R', "Missing ']'");
    return { type: 'IndexAccess', object: left, key };
  },
};

function parseSlicePart(ctx: ParseContext): Node | undefined {
  const cur = ctx.cursor;
  if (cur.check('COLON') || cur.check('BRACKET_R')) return undefined;
  return ctx.parseExpr(BP.RANGE);
}

// ── Postfix  ++  -- ───────────────────────────────────────────────────────────

export const PostfixParselet: InfixParselet = {
  bp: BP.POSTFIX,
  parse(left, token): Node {
    return { type: 'PostfixOp', op: token.value as '++' | '--', argument: left, line: token.line };
  },
};

// ── import ────────────────────────────────────────────────────────────────────

export function parseImport(ctx: ParseContext): Node {
  const cur = ctx.cursor;
  const line = cur.line;
  cur.expectKW('import');

  // import { foo, bar } from "path"
  if (cur.match('BRACE_L')) {
    const names: string[] = [];
    do { names.push(cur.expect('IDENTIFIER', "Expected name in import { }").value); }
    while (cur.match('COMMA') && !cur.check('BRACE_R'));
    cur.expect('BRACE_R', "Missing '}'");
    cur.expectKW('from');
    const path = stripQuotes(cur.expect('STRING', "Expected path string").value);
    return { type: 'Import', path, names, line };
  }

  // import * as alias from "path"
  if (cur.checkValue('OPERATOR', '*')) {
    cur.advance();
    cur.expectKW('as');
    const alias = cur.expect('IDENTIFIER', "Expected alias name").value;
    cur.expectKW('from');
    const path = stripQuotes(cur.expect('STRING', "Expected path string").value);
    return { type: 'Import', path, alias, line };
  }

  // import "path"  or  import "path" as alias  or  import assembly "Asm.dll"
  const firstTok = cur.peek();

  // import assembly "System.Windows.Forms"
  if (firstTok.type === 'IDENTIFIER' && firstTok.value === 'assembly') {
    cur.advance();
    const asm = stripQuotes(cur.expect('STRING', "Expected assembly name").value);
    const path = asm;
    let alias: string | undefined;
    let names: string[] | undefined;
    if (cur.matchKW('as')) alias = cur.expect('IDENTIFIER', "Expected alias").value;
    // import assembly "Asm.dll" { Foo, Bar }
    if (cur.check('BRACE_L')) {
      cur.advance();
      names = [];
      do { names.push(cur.expect('IDENTIFIER', "Expected type name").value); }
      while (cur.match('COMMA') && !cur.check('BRACE_R'));
      cur.expect('BRACE_R', "Missing '}'");
    }
    return { type: 'Import', path, assembly: asm, names, alias, line };
  }

  const path = stripQuotes(cur.expect('STRING', "Expected import path").value);
  // import "Utils" from "System.Numerics"  — assembly form
  if (cur.checkKW('from')) {
    cur.advance();
    const assembly = stripQuotes(cur.expect('STRING', "Expected assembly name").value);
    return { type: 'Import', path, assembly, line };
  }
  // import "archivo.wasm.js": fn1, fn2  — named imports from JS/wasm glue
  if (cur.match('COLON')) {
    const names: string[] = [];
    do { names.push(cur.expect('IDENTIFIER', "Expected function name after ':'").value); }
    while (cur.match('COMMA'));
    return { type: 'Import', path, names, line };
  }
  let alias: string | undefined;
  if (cur.matchKW('as')) alias = cur.expect('IDENTIFIER', "Expected alias").value;
  return { type: 'Import', path, alias, line };
}

function stripQuotes(s: string): string {
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s;
}

// ── struct ────────────────────────────────────────────────────────────────────

// Parsea un tipo de campo struct incluyendo genéricos: int, array<Producto>, map<K,V>
function parseStructFieldType(cur: TokenCursor): string {
  const base = cur.expect('IDENTIFIER', "Expected type name").value;
  if (cur.checkValue('OPERATOR', '<')) {
    cur.advance(); // consume '<'
    let depth = 1;
    const parts: string[] = [];
    while (!cur.isAtEnd() && depth > 0) {
      const t = cur.advance();
      if (t.value === '<') { depth++; parts.push(t.value); }
      else if (t.value === '>') { depth--; if (depth > 0) parts.push(t.value); }
      else if (t.type !== 'NEWLINE') parts.push(t.value);
    }
    return `${base}<${parts.join('')}>`;
  }
  return base;
}

export function parseStruct(ctx: ParseContext): Node {
  const cur = ctx.cursor;
  const line = cur.line;
  cur.expectKW('struct');
  const name = cur.expect('IDENTIFIER', "Expected struct name").value;
  cur.skipNewlines();
  if (cur.checkValue('OPERATOR', '=')) cur.advance();  // struct Foo = { ... } form
  cur.expect('BRACE_L', "Expected '{' for struct body");
  cur.skipNewlines();

  const fields: Array<{ name: string; typeName: string; mutable: boolean; defaultValue?: Node }> = [];
  const methods: Node[] = [];
  while (!cur.check('BRACE_R') && !cur.isAtEnd()) {
    if (cur.match('NEWLINE')) continue;
    // def dentro de struct → método
    if (cur.checkKW('def') || cur.checkKW('fn')) {
      methods.push(parseFunctionDef(ctx));
      cur.skipNewlines();
      continue;
    }
    if (cur.checkKW('async')) {
      methods.push(parseAsyncFunctionDef(ctx));
      cur.skipNewlines();
      continue;
    }

    // Mutabilidad por campo — mutable por defecto (Spork es scripting):
    //   campo      → sin prefijo         → mutable: true  (defecto)
    //   var campo  → 'let' + 'mut'       → mutable: true  (explícito, igual que sin prefijo)
    //   val campo  → IDENTIFIER 'val'    → mutable: false (solo val lo bloquea)
    let mutable = true;
    if (cur.checkKW('let')) {
      cur.advance(); // consume 'let'
      if (cur.checkKW('mut')) {
        cur.advance(); // consume 'mut' — sigue siendo mutable
      }
      // 'let campo' sin mut → también mutable (let en Spork es mutable por defecto)
    } else if (cur.checkValue('IDENTIFIER', 'val')) {
      cur.advance(); // consume 'val' → único caso inmutable
      mutable = false;
    }

    const fieldName = cur.expect('IDENTIFIER', "Expected field name").value;

    // Tipo opcional: 'nombre: tipo' o simplemente 'nombre'
    let typeName = '';
    if (cur.check('COLON')) {
      cur.advance();
      if (cur.check('IDENTIFIER')) {
        typeName = parseStructFieldType(cur);
      }
    }

    // Valor por defecto: campo: tipo = expr
    let defaultValue: Node | undefined;
    if (cur.checkValue('OPERATOR', '=')) {
      cur.advance();
      defaultValue = ctx.parseExpr();
    }

    fields.push({ name: fieldName, typeName, mutable, defaultValue });
    cur.match('COMMA');
    cur.skipNewlines();
  }
  cur.expect('BRACE_R', "Missing '}' closing struct");
  return { type: 'StructDef', name, fields, methods, line } as any;
}

// ── enum ──────────────────────────────────────────────────────────────────────
//   enum Color { Rojo, Verde, Azul }   (variantes separadas por coma o salto de línea; sin datos asociados)
export function parseEnum(ctx: ParseContext): Node {
  const cur = ctx.cursor;
  const line = cur.line;
  cur.expectKW('enum');
  const name = cur.expect('IDENTIFIER', "Expected enum name").value;
  cur.skipNewlines();
  cur.expect('BRACE_L', "Expected '{' for enum body");
  cur.skipNewlines();
  const variants: string[] = [];
  while (!cur.check('BRACE_R') && !cur.isAtEnd()) {
    if (cur.match('NEWLINE') || cur.match('COMMA')) continue;
    const v = cur.expect('IDENTIFIER', "Expected enum variant name").value;
    if (variants.includes(v)) throw new Error(`enum ${name}: la variante '${v}' está repetida (line ${cur.line})`);
    variants.push(v);
  }
  cur.expect('BRACE_R', "Missing '}' closing enum");
  if (!variants.length) throw new Error(`enum ${name}: no tiene variantes (line ${line})`);
  return { type: 'EnumDef', name, variants, line } as any;
}

// ── def ───────────────────────────────────────────────────────────────────────

export function parseFunctionDef(ctx: ParseContext): Node {
  const cur = ctx.cursor;
  const line = cur.line;
  const defKw = cur.peek();
  cur.expectKW('def');
  if (cur.check('LPAREN'))
    throw new Error(`'fn' es palabra reservada (definir función): no puede ser nombre de variable ni de parámetro; usa otro nombre, p. ej. 'cb' (line ${defKw.line})`);
  const firstName = cur.expect('IDENTIFIER', "Expected function name").value;

  // def Tipo.metodo(self) → MethodDef
  let structName: string | null = null;
  let name = firstName;
  if (cur.check('DOT')) {
    cur.advance(); // consume '.'
    name = cur.expect('IDENTIFIER', "Expected method name after '.'").value;
    structName = firstName;
  }

  const params: ParamDef[] = [];

  if (cur.match('LPAREN')) {
    if (!cur.check('RPAREN')) ctx.parseParamList(params);
    cur.expect('RPAREN', "Missing ')'");
  }

  let returnType: string | null = null;
  if (cur.match('ARROW')) {
    returnType = parseTypeAnnotation(cur);
  } else if (cur.check('COLON')) {
    // ': Tipo' como alias de '-> Tipo' (estilo TypeScript/Python).
    // Solo consumir si va seguido de IDENTIFIER o LPAREN (tipo de retorno),
    // no si es el ':' de un ternario, dict o slice.
    const nextTok = cur.tokenAt(cur.current + 1);
    if (nextTok && (nextTok.type === 'IDENTIFIER' || nextTok.type === 'LPAREN')) {
      cur.advance(); // consume ':'
      returnType = parseTypeAnnotation(cur);
    }
  }

  cur.skipNewlines();
  cur.expect('BRACE_L', "Expected '{' for function body");
  const body = ctx.parseBraceBody();

  if (structName) {
    return { type: 'MethodDef', structName, name, params, body, returnType, line } as any;
  }
  return { type: 'FunctionDef', name, params, body, returnType, line } as any;
}

export function parseAsyncFunctionDef(ctx: ParseContext): Node {
  const cur = ctx.cursor;
  const line = cur.line;
  cur.expectKW('def');
  const name = cur.expect('IDENTIFIER', "Expected async function name").value;
  const params: ParamDef[] = [];

  if (cur.match('LPAREN')) {
    if (!cur.check('RPAREN')) ctx.parseParamList(params);
    cur.expect('RPAREN', "Missing ')'");
  }

  let returnType: string | null = null;
  if (cur.match('ARROW')) {
    returnType = parseTypeAnnotation(cur);
  } else if (cur.check('COLON')) {
    const nextTok = cur.tokenAt(cur.current + 1);
    if (nextTok && (nextTok.type === 'IDENTIFIER' || nextTok.type === 'LPAREN')) {
      cur.advance(); // consume ':'
      returnType = parseTypeAnnotation(cur);
    }
  }

  cur.skipNewlines();
  cur.expect('BRACE_L', "Expected '{' for async function body");
  const body = ctx.parseBraceBody();
  return { type: 'AsyncFunctionDef', name, params, body, returnType, line } as any;
}

function parseTypeAnnotation(cur: TokenCursor): string {
  if (cur.match('LPAREN')) {
    const types: string[] = [];
    do { types.push(cur.expect('IDENTIFIER', "Expected type name").value); }
    while (cur.match('COMMA'));
    cur.expect('RPAREN', "Missing ')' in return type");
    return `(${types.join(', ')})`;
  }
  return cur.expect('IDENTIFIER', "Expected return type").value;
}

// ── if / unless / elif ────────────────────────────────────────────────────────

export function parseIf(ctx: ParseContext, keyword = 'if'): Node {
  const cur = ctx.cursor;
  const line = cur.line;
  cur.expectKW(keyword);

  ctx.inCondition = true;
  const test = ctx.parseExpr();
  ctx.inCondition = false;

  cur.skipNewlines();
  cur.expect('BRACE_L', `Expected '{' after ${keyword}`);
  const consequent = ctx.parseBraceBody();
  let alternate: Node[] | undefined;

  cur.skipNewlines();
  if (cur.checkKW('elif')) {
    alternate = [parseIf(ctx, 'elif')];
    return { type: 'IfStatement', test, consequent, alternate, line };
  }
  if (cur.matchKW('else')) {
    cur.skipNewlines();
    if (cur.checkKW('if')) {
      // else if cond { ... } — equivalente a elif, encadenado.
      alternate = [parseIf(ctx, 'if')];
      return { type: 'IfStatement', test, consequent, alternate, line };
    }
    cur.expect('BRACE_L', "Expected '{' after else");
    alternate = ctx.parseBraceBody();
  }
  return { type: 'IfStatement', test, consequent, alternate, line };
}

export function parseUnless(ctx: ParseContext): Node {
  const cur = ctx.cursor;
  const line = cur.line;
  cur.expectKW('unless');

  ctx.inCondition = true;
  const test = ctx.parseExpr();
  ctx.inCondition = false;

  cur.skipNewlines();
  cur.expect('BRACE_L', "Expected '{' after unless");
  const consequent = ctx.parseBraceBody();
  let alternate: Node[] | undefined;

  cur.skipNewlines();
  if (cur.matchKW('else')) {
    cur.skipNewlines();
    cur.expect('BRACE_L', "Expected '{' after else");
    alternate = ctx.parseBraceBody();
  }

  const wrappedTest: Node = { type: 'UnaryOp', op: 'not', argument: test };
  return { type: 'IfStatement', test: wrappedTest, consequent, alternate, line };
}

// ── while / until ─────────────────────────────────────────────────────────────

export function parseWhile(ctx: ParseContext): Node {
  const cur = ctx.cursor;
  const line = cur.line;
  cur.expectKW('while');

  let hasParen = false;
  let test: Node;
  {
    const saved = cur.save();
    hasParen = cur.match('LPAREN');
    ctx.inCondition = !hasParen;
    test = ctx.parseExpr();
    ctx.inCondition = false;
    if (hasParen) cur.expect('RPAREN', "Missing ')' in while");
    // while (a .& b) != 0 { … }: tras el ')' sigue una expresión, así que el paréntesis era parte de la condición
    if (hasParen && !cur.isAtEnd() && !cur.check('BRACE_L') && !cur.check('NEWLINE') && cur.peek().line === line && (ctx as any).registry.getInfix(cur.peek())) {
      cur.restore(saved); hasParen = false;
      ctx.inCondition = true; test = ctx.parseExpr(); ctx.inCondition = false;
    }
  }

  cur.skipNewlines();
  if (cur.check('BRACE_L')) {
    cur.advance();
    const body = ctx.parseBraceBody();
    return { type: 'WhileLoop', test, body, line };
  }
  const stmt = ctx.parseStatement();
  return { type: 'WhileLoop', test, body: stmt ? [stmt] : [], line };
}

export function parseUntil(ctx: ParseContext): Node {
  const cur = ctx.cursor;
  const line = cur.line;
  cur.expectKW('until');

  const hasParen = cur.match('LPAREN');
  ctx.inCondition = !hasParen;
  const test = ctx.parseExpr();
  ctx.inCondition = false;
  if (hasParen) cur.expect('RPAREN', "Missing ')' in until");

  cur.skipNewlines();
  if (cur.check('BRACE_L')) {
    cur.advance();
    const body = ctx.parseBraceBody();
    const wrappedTest: Node = { type: 'UnaryOp', op: 'not', argument: test };
    return { type: 'WhileLoop', test: wrappedTest, body, line };
  }
  const stmt = ctx.parseStatement();
  const wrappedTest: Node = { type: 'UnaryOp', op: 'not', argument: test };
  return { type: 'WhileLoop', test: wrappedTest, body: stmt ? [stmt] : [], line };
}

// ── loop ────────────────────────────────────────────────────────────────────────
// Bucle infinito estilo Ruby/Rust: loop { ... }
// En JS emite while (true) { ... }, en Rust emite loop { ... } nativo.

export function parseLoop(ctx: ParseContext): Node {
  const cur = ctx.cursor;
  const line = cur.line;
  cur.expectKW('loop');
  cur.skipNewlines();
  cur.expect('BRACE_L', "Expected '{' after 'loop'");
  const body = ctx.parseBraceBody();
  return { type: 'InfiniteLoop', body, line };
}

// ── for ───────────────────────────────────────────────────────────────────────

export function parseFor(ctx: ParseContext): Node {
  const cur = ctx.cursor;
  const line = cur.line;
  cur.expectKW('for');

  const hasParen = cur.match('LPAREN');

  let varName: string;
  let pairs = false;
  if (cur.check('BRACKET_L')) {
    // for [a, b] in ... — destructuring de array (se emite tal cual, JS lo entiende nativamente)
    cur.advance();
    const names: string[] = [];
    if (!cur.check('BRACKET_R')) {
      do { names.push(cur.expect('IDENTIFIER', "Expected variable name in destructuring").value); }
      while (cur.match('COMMA') && !cur.check('BRACKET_R'));
    }
    cur.expect('BRACKET_R', "Missing ']' in destructuring");
    varName = `[${names.join(', ')}]`;
  } else {
    // Optional type hint before var name: for int x in ...
    if (cur.check('IDENTIFIER') && cur.peek(1)?.type === 'IDENTIFIER') cur.advance();
    varName = cur.expect('IDENTIFIER', "Expected variable name in 'for'").value;
    // for k, v in hash  →  pares clave/valor (en una lista: índice, valor)
    if (cur.match('COMMA')) { pairs = true; varName = `[${varName}, ${cur.expect('IDENTIFIER', "Expected second variable name in 'for'").value}]`; }
  }
  cur.expectKW('in');
  ctx.inCondition = !hasParen;
  const iterable = ctx.parseExpr();
  let step: Node | undefined;
  if (cur.check('IDENTIFIER') && cur.peek().value === 'step') { cur.advance(); step = ctx.parseExpr(); }   // for i in 0..10 step 2
  ctx.inCondition = false;
  if (hasParen) cur.expect('RPAREN', "Missing ')' in for");

  cur.skipNewlines();
  if (cur.check('BRACE_L')) {
    cur.advance();
    const body = ctx.parseBraceBody();
    return { type: 'ForLoop', var: varName, iterable, body, step, line, ...(pairs ? { pairs } : {}) } as Node;
  }
  const stmt = ctx.parseStatement();
  return { type: 'ForLoop', var: varName, iterable, body: stmt ? [stmt] : [], step, line, ...(pairs ? { pairs } : {}) } as Node;
}

// ── try / except / finally ────────────────────────────────────────────────────

export function parseTry(ctx: ParseContext): Node {
  const cur = ctx.cursor;
  const line = cur.line;
  cur.expectKW('try');
  cur.skipNewlines();
  cur.expect('BRACE_L', "Expected '{' for try");
  const body = ctx.parseBraceBody();

  let rescue: Node[] = [];
  let ensure: Node[] | undefined;
  let rescueVar: string | undefined;
  let rescueType: string | undefined;

  cur.skipNewlines();
  if (cur.checkKW('except') || cur.checkKW('else')) {
    cur.advance();
    const hasParen = cur.match('LPAREN');
    if (cur.check('IDENTIFIER') && !checkBrace(cur)) {
      const first = cur.advance().value;
      if (cur.check('IDENTIFIER') && !checkBrace(cur)) {
        rescueType = first;
        rescueVar = cur.advance().value;
      } else if (/^[A-Z]/.test(first)) {
        rescueType = first;
      } else {
        rescueVar = first;
      }
    }
    if (hasParen) cur.expect('RPAREN', "Missing ')'");
    cur.skipNewlines();
    cur.expect('BRACE_L', "Expected '{' for except");
    rescue = ctx.parseBraceBody();
  }

  cur.skipNewlines();
  if (cur.matchKW('finally')) {
    cur.skipNewlines();
    cur.expect('BRACE_L', "Expected '{' for finally");
    ensure = ctx.parseBraceBody();
  }

  return { type: 'BeginRescue', body, rescue, ensure, rescueVar, rescueType, line };
}

function checkBrace(cur: TokenCursor): boolean {
  let i = cur.current;
  while (i < cur.length && cur.tokenAt(i).type === 'NEWLINE') i++;
  return cur.tokenAt(i)?.type === 'BRACE_L';
}

// ── case / when ───────────────────────────────────────────────────────────────

export function parseCase(ctx: ParseContext): Node {
  const cur = ctx.cursor;
  const line = cur.line;
  cur.expectKW('case');
  // case { when ... } — subjectless form, subject is implicitly nil/true
  let subject: import('./node').Node;
  cur.skipNewlines();
  if (cur.check('BRACE_L')) {
    subject = { type: 'Literal', value: 'true' };
  } else {
    const prevCond = ctx.inCondition;
    ctx.inCondition = true;   // `case obj.campo {`: la { abre el case, no es un bloque de método
    try { subject = ctx.parseExpr(); } finally { ctx.inCondition = prevCond; }
  }
  cur.skipNewlines();
  cur.expect('BRACE_L', "Expected '{' for case");
  cur.skipNewlines();

  const whens: Array<{ ranges: Node[]; body: Node[] }> = [];
  let otherwise: Node[] | undefined;

  while (cur.checkKW('when')) {
    cur.expectKW('when');
    const ranges: Node[] = [];
    const prevWhen = ctx.inCondition;
    ctx.inCondition = true;   // `when Color.Rojo {`: la { abre el cuerpo del when, no es un bloque de método
    try { do { ranges.push(ctx.parseExpr()); } while (cur.match('COMMA')); } finally { ctx.inCondition = prevWhen; }
    cur.skipNewlines();
    cur.expect('BRACE_L', "Expected '{' for when");
    const body = ctx.parseBraceBody();
    whens.push({ ranges, body });
    cur.skipNewlines();
  }

  if (cur.matchKW('else') || cur.matchKW('otherwise')) {
    cur.skipNewlines();
    cur.expect('BRACE_L', "Expected '{' for else/otherwise in case");
    otherwise = ctx.parseBraceBody();
    cur.skipNewlines();
  }

  cur.expect('BRACE_R', "Expected '}' closing case");
  return { type: 'CaseStatement', subject, whens, otherwise, line };
}

// ── use: "archivo" — extractor para bloques raw con archivo externo ───────────
// Detecta si el contenido del bloque es solo:
//   use: "ruta"   use: 'ruta'   use = "ruta"   use = 'ruta'
// Retorna la ruta limpia, o null si el bloque es código inline normal.
export function extractUseFile(code: string): string | null {
  // Solo matchea la directiva Spork "use: 'archivo'" o "use = 'archivo'"
  // (con comillas inmediatas después de : o =).
  // NO debe matchear código Rust "use std::collections::HashMap;" ni
  // ningún otro "use" que no vaya seguido de comilla.
  const m = /^\s*use\s*[:=]\s*["']([^"']+)["']\s*$/.exec(code);
  if (!m) return null;
  // Verificación extra: el valor entre comillas debe parecer un path de archivo
  // (contiene / o . o \\) — no un path de módulo Rust (contiene ::)
  const val = m[1];
  if (val.includes('::')) return null;
  return val;
}

// Helper: construye nodo raw con useFile si aplica
function makeRaw<T extends object>(base: T, code: string): T & { code: string; useFile?: string } {
  const useFile = extractUseFile(code);
  return useFile ? { ...base, code: '', useFile } : { ...base, code };
}

// ── bun statement ─────────────────────────────────────────────────────────────

// ── parseWasmSignatureBody — firmas de función sin cuerpo ───────────────────
// Usado dentro de: wasm "archivo.wasm" { def fn(params): tipo }
function parseWasmSignatureBody(cur: any): any[] {
  const fns: any[] = [];
  cur.skipNewlines();
  while (!cur.isAtEnd() && !cur.check('BRACE_R')) {
    cur.skipNewlines();
    if (cur.check('BRACE_R') || cur.isAtEnd()) break;
    const tok = cur.peek();
    // Aceptar 'def' y 'fn' tanto como KEYWORD como IDENTIFIER
    if ((tok.type === 'KEYWORD' || tok.type === 'IDENTIFIER') &&
        (tok.value === 'def' || tok.value === 'fn')) {
      cur.advance(); // consume 'def'/'fn'
      const nameTok = cur.advance();
      const name = nameTok.value;
      const params: any[] = [];
      if (cur.check('LPAREN')) {
        cur.advance(); // consume '('
        while (!cur.check('RPAREN') && !cur.isAtEnd()) {
          if (cur.check('COMMA')) { cur.advance(); continue; }
          if (cur.check('RPAREN')) break;
          const pname = cur.advance().value;
          let typeName: string | null = null;
          if (cur.check('COLON')) {
            cur.advance(); // consume ':'
            typeName = cur.advance().value;
          }
          params.push({ name: pname, typeName });
        }
        if (cur.check('RPAREN')) cur.advance(); // consume ')'
      }
      let returnType: string | null = null;
      // Dentro de wasm "..." { } solo hay firmas — el ':' SIEMPRE introduce el tipo de retorno
      if (cur.check('COLON') || cur.check('ARROW')) {
        cur.advance(); // consume ':' o '->'
        if (cur.check('IDENTIFIER')) returnType = cur.advance().value;
      }
      cur.skipNewlines();
      fns.push({ type: 'FunctionDef', name, params, body: [], returnType, line: nameTok.line });
    } else {
      cur.advance(); // saltar tokens desconocidos
      cur.skipNewlines();
    }
  }
  return fns;
}

// ── wasmc { ... } — bloque WASM puro: compila a .wasm sin wasm-bindgen
//    Solo tipos primitivos: int, float, bool, float_array
//    Compilado con: cargo build --target wasm32-unknown-unknown
// Parse one @crate declaration. Supports three forms:
//   @crate "name" "version"
//   @crate "name" '{ version = "1", features = [...] }'
//   @crate "name" {
//     version = "1"
//     features = ["WebGlRenderingContext", "GpuDevice"]
//   }
function parseCrateDecl(cur: TokenCursor): { name: string; version: string } | null {
  if (!(cur.check('IDENTIFIER') && cur.peek().value === '@crate')) return null;
  cur.advance(); // consume @crate
  const name = cur.check('STRING') ? cur.advance().value.replace(/^['"\u201c\u201d]|['"\u201c\u201d]$/g, '') : '';
  if (!name) return null;
  cur.skipNewlines();

  if (cur.check('BRACE_L')) {
    cur.advance(); // consume {
    const lines: string[] = [];
    let currentLine = '';
    let depth = 1;
    let inArray = 0; // track [ ] depth for comma insertion between strings
    let lastWasString = false;
    while (!cur.isAtEnd() && depth > 0) {
      const tok = cur.advance();
      if (tok.type === 'BRACE_L') {
        depth++; currentLine += '{ '; lastWasString = false;
      } else if (tok.type === 'BRACE_R') {
        depth--;
        if (depth === 0) {
          if (currentLine.trim()) lines.push(currentLine.trim());
          break;
        }
        currentLine += '} '; lastWasString = false;
      } else if (tok.type === 'BRACKET_L') {
        inArray++; currentLine += '['; lastWasString = false;
      } else if (tok.type === 'BRACKET_R') {
        inArray--; currentLine += ']'; lastWasString = false;
      } else if (tok.type === 'NEWLINE') {
        // Don't flush the line when inside an array — the array spans multiple lines
        if (inArray === 0 && currentLine.trim()) { lines.push(currentLine.trim()); currentLine = ''; }
        lastWasString = false;
      } else if (tok.type === 'STRING') {
        // Inside arrays, add comma between consecutive strings
        if (inArray > 0 && lastWasString) currentLine += ', ';
        // Restore quotes for TOML string values
        currentLine += '"' + tok.value.replace(/^['"]|['"]$/g, '') + '"';
        lastWasString = true;
      } else {
        currentLine += tok.value + ' '; lastWasString = false;
      }
    }
    const toml = '{ ' + lines.join(', ') + ' }';
    return { name, version: toml };
  }

  const version = cur.check('STRING') ? cur.advance().value.replace(/^['"\u201c\u201d]|['"\u201c\u201d]$/g, '') : '*';
  return { name, version };
}

// ── @ktDependency "group:artifact:version" ────────────────────────────────────
function parseKtDepDecl(cur: TokenCursor): string | null {
  if (!(cur.check('IDENTIFIER') && cur.peek().value === '@ktDependency')) return null;
  cur.advance(); // consume @ktDependency
  const dep = cur.check('STRING') ? cur.advance().value.replace(/^['"\u201c\u201d]|['"\u201c\u201d]$/g, '') : '';
  if (!dep) return null;
  return dep;
}


export function parseWasmcBlock(ctx: ParseContext, crates: Array<{name:string,version:string}> = [], inside = false): Node {
  const cur = ctx.cursor;
  const line = cur.line;
  cur.advance(); // consume 'wasmc'
  cur.skipNewlines();
  cur.expect('BRACE_L', "Expected '{' after wasmc");
  const body = ctx.parseBraceBody();
  return { type: 'WasmcBlock', body, line, crates, inside } as any;
}

export function parseWasiBlock(ctx: ParseContext, crates: Array<{name:string,version:string}> = [], inside = false): Node {
  const cur = ctx.cursor;
  const line = cur.line;
  cur.advance(); // consume 'wasi'
  cur.skipNewlines();
  cur.expect('BRACE_L', "Expected '{' after wasi");
  const body = ctx.parseBraceBody();
  return { type: 'WasiBlock', body, line, crates, inside } as any;
}

export function parseWasmBlock(ctx: ParseContext, inside = false): Node {
  const cur = ctx.cursor;
  const line = cur.line;
  cur.advance(); // consume 'wasm'
  cur.skipNewlines();

  if (cur.check('STRING')) {
    const srcToken = cur.advance();
    const wasmSrc  = srcToken.value.replace(/^['"]|['"]$/g, '');
    cur.skipNewlines();
    cur.expect('BRACE_L', "Expected '{' after wasm \"path\"");
    const body = parseWasmSignatureBody(cur);
    if (cur.check('BRACE_R')) cur.advance();
    return { type: 'WasmBlock', wasmSrc, body, line, inside } as any;
  }

  cur.expect('BRACE_L', "Expected '{' after wasm");
  cur.skipNewlines();

  const firstTok = cur.peek();
  const isOptionsObj = firstTok && firstTok.type === 'IDENTIFIER' &&
    (firstTok.value === 'use' || firstTok.value === 'js');

  if (isOptionsObj) {
    let wasmSrc: string | undefined;
    let jsSrc: string | undefined;
    while (!cur.check('BRACE_R') && !cur.isAtEnd()) {
      cur.skipNewlines();
      if (cur.check('BRACE_R')) break;
      const key = cur.advance().value;
      if (cur.peek().type === 'COLON' || cur.peek().value === '=') cur.advance();
      cur.skipNewlines();
      const val = cur.advance().value.replace(/^['"]|['"]$/g, '');
      if (key === 'use') wasmSrc = val;
      else if (key === 'js') jsSrc = val;
      cur.skipNewlines();
      if (cur.peek().value === ',') cur.advance();
      cur.skipNewlines();
    }
    cur.expect('BRACE_R', "Expected '}' to close wasm options");
    cur.skipNewlines();
    let body: any[] = [];
    if (cur.check('BRACE_L')) {
      cur.advance();
      body = parseWasmSignatureBody(cur);
      if (cur.check('BRACE_R')) cur.advance();
    }
    return { type: 'WasmBlock', wasmSrc, jsSrc, body, line, inside } as any;
  }

  const body = ctx.parseBraceBody();
  return { type: 'WasmBlock', body, line, inside } as any;
}

export function parseRawBun(ctx: ParseContext): Node {
  const cur = ctx.cursor;
  const line = cur.line;
  cur.advance();  // consume 'bun' identifier

  const params: string[] = [];
  if (cur.match('LPAREN')) {
    while (!cur.check('RPAREN') && !cur.isAtEnd()) {
      params.push(cur.expect('IDENTIFIER', "Expected variable name").value);
      cur.match('COMMA');
    }
    cur.expect('RPAREN', "Missing ')' in bun(...)");
  }

  if (cur.check('RAW_BUN')) {
    const code = cur.advance().value;
    return { type: 'RawBun', params, line, ...makeRaw({}, code) } as any;
  }
  throw new Error(`Expected bun { ... } block at line ${line}`);
}

export function parseRawPython(ctx: ParseContext): Node {
  const cur = ctx.cursor;
  const line = cur.line;
  cur.advance();  // consume 'python' identifier
  if (cur.check('RAW_PYTHON')) {
    const code = cur.advance().value;
    return { type: 'RawPython', line, ...makeRaw({}, code) } as any;
  }
  throw new Error(`Expected python { ... } block at line ${line}`);
}

// Targets válidos: "bun" | "deno" | "browser" | "tui" | "vspork" | "rust"

export function parseTargetBlock(ctx: ParseContext): Node {
  const cur  = ctx.cursor;
  const line = cur.line;
  cur.advance();  // consume '@if'

  if (!cur.check('IDENTIFIER') || cur.peek().value !== 'target') {
    throw new Error(`@if: se esperaba 'target' en línea ${line}`);
  }
  cur.advance();  // consume 'target'

  if (!cur.checkValue('OPERATOR', '==')) {
    throw new Error(`@if: se esperaba '==' en línea ${line}, encontrado '${cur.peek().value}'`);
  }
  cur.advance();  // consume '=='

  const targetToken = cur.advance();
  if (targetToken.type !== 'STRING') {
    throw new Error(`@if: se esperaba un string de target en línea ${line}`);
  }
  const target = targetToken.value.replace(/^["']|["']$/g, '');

  cur.expect('BRACE_L', `@if: se esperaba '{' en línea ${line}`);
  const body = ctx.parseBraceBody();

  return { type: 'TargetBlock', target, body, line } as any;
}

export function parseDoBlock(ctx: ParseContext): Node {
  const cur = ctx.cursor;
  const line = cur.line;
  cur.expectKW('do');
  const params: string[] = [];

  if (cur.match('PIPE')) {
    if (!cur.check('PIPE')) {
      do { params.push(cur.expect('IDENTIFIER', "Expected parameter name").value); }
      while (cur.match('COMMA'));
    }
    cur.expect('PIPE', "Missing closing '|'");
  }

  cur.skipNewlines();
  cur.expect('BRACE_L', "Expected '{' for do block");
  const body = ctx.parseBraceBody();
  return { type: 'Block', params, body, line };
}

// RHS de una asignación múltiple: el `if/unless/while` final es del statement completo, no del último valor.
function noPost(ctx: ParseContext): Node {
  const p = ctx as any, np = p.noPostfix;
  p.noPostfix = true;
  try { return ctx.parseExpr(); } finally { p.noPostfix = np; }
}
export function tryParseDestructure(ctx: ParseContext): Node | null {
  const cur = ctx.cursor;
  const startLine = cur.line;
  const saved = cur.save();

  if (cur.check('LPAREN')) {
    cur.advance();
    const names: string[] = [];
    if (cur.check('IDENTIFIER')) {
      names.push(cur.advance().value);
      while (cur.match('COMMA')) {
        if (!cur.check('IDENTIFIER')) { cur.restore(saved); return null; }
        names.push(cur.advance().value);
      }
    }
    if (names.length > 0 && cur.match('RPAREN') && cur.checkValue('OPERATOR', '=')) {
      cur.advance();
      let value = noPost(ctx);
      if (cur.check('COMMA')) {   // a, b = b, a  →  [a, b] = [b, a]
        const elements = [value];
        while (cur.match('COMMA')) elements.push(noPost(ctx));
        value = { type: 'ArrayLiteral', elements, line: startLine } as Node;
      }
      return { type: 'DestructureAssign', names, value, line: startLine };
    }
    cur.restore(saved);
    return null;
  }

  if (cur.check('IDENTIFIER') && (cur.peek(1)?.type === 'BRACKET_L' || cur.peek(1)?.type === 'DOT')) {
    // objetivos con índice o propiedad: a[i], a[j] = a[j], a[i]  (se emite como destructuring de JS)
    try {
      const targets: Node[] = [];
      do {
        const t = ctx.parseExpr(BP.ASSIGNMENT);
        if (!(t as any).object && (t as any).type !== 'IndexAccess') { cur.restore(saved); return null; }
        targets.push(t);
      } while (cur.match('COMMA'));
      if (targets.length > 1 && cur.checkValue('OPERATOR', '=')) {
        cur.advance();
        let value = noPost(ctx);
        if (cur.check('COMMA')) {
          const elements = [value];
          while (cur.match('COMMA')) elements.push(noPost(ctx));
          value = { type: 'ArrayLiteral', elements, line: startLine } as Node;
        }
        return { type: 'DestructureAssign', names: [], targets, value, line: startLine } as any;
      }
    } catch { /* no era un destructuring */ }
    cur.restore(saved);
    return null;
  }

  if (cur.check('IDENTIFIER')) {
    const names: string[] = [cur.advance().value];
    while (cur.match('COMMA')) {
      if (!cur.check('IDENTIFIER')) { cur.restore(saved); return null; }
      names.push(cur.advance().value);
    }
    if (names.length > 1 && cur.checkValue('OPERATOR', '=')) {
      cur.advance();
      let value = noPost(ctx);
      if (cur.check('COMMA')) {   // a, b = b, a  →  [a, b] = [b, a]
        const elements = [value];
        while (cur.match('COMMA')) elements.push(noPost(ctx));
        value = { type: 'ArrayLiteral', elements, line: startLine } as Node;
      }
      return { type: 'DestructureAssign', names, value, line: startLine };
    }
    cur.restore(saved);
    return null;
  }

  return null;
}

export function tryParseTypedAssign(ctx: ParseContext): Node | null {
  const cur = ctx.cursor;
  if (!cur.check('IDENTIFIER')) return null;
  const saved = cur.save();
  const startLine = cur.line;

  const varName = cur.advance().value;
  if (!cur.check('COLON')) { cur.restore(saved); return null; }
  cur.advance();
  if (!cur.check('IDENTIFIER')) { cur.restore(saved); return null; }
  const typeName = cur.advance().value;
  if (!cur.checkValue('OPERATOR', '=')) { cur.restore(saved); return null; }
  cur.advance();
  const value = ctx.parseExpr();
  return { type: 'TypedAssign', name: varName, typeName, value, line: startLine } as any;
}

function buildRegistry(): PrattRegistry {
  const r = new PrattRegistry();

  r.registerPrefix('NUMBER',     NumberParselet);
  r.registerPrefix('BOOL',       BoolParselet);
  r.registerPrefix('NIL',        NilParselet);
  r.registerPrefix('STRING',     StringParselet);
  r.registerPrefix('REGEX',      { parse(token): Node { return { type: 'RegexLiteral', value: token.value, line: token.line } as any; } });
  r.registerPrefix('LPAREN',     GroupParselet);
  r.registerPrefix('BRACKET_L',  ArrayParselet);
  r.registerPrefix('BRACE_L',    BraceParselet);
  r.registerPrefix('ARROW',      LambdaParselet);
  r.registerPrefix('RAW_BUN',    RawBunParselet);
  r.registerPrefix('RAW_HTML',   RawHtmlParselet);
  // Nota: estos dos registros son código de respaldo para RAW_JS/RAW_PYTHON en
  // posición de expresión-prefix; el camino real (statement-level) está en
  // parseStatement() (línea ~2136) y en el parser UI (línea ~2449). Se corrige
  // aquí el orden de parámetros para que coincida con PrefixParselet.parse(token, ctx).
  r.registerPrefix('RAW_JS',       { parse(token, _ctx) { return { type: 'RawJs',        line: token.line, ...makeRaw({}, token.value) } as any; } });
  r.registerPrefix('RAW_TS',       { parse(token, _ctx) { return { type: 'RawTs',        line: token.line, ...makeRaw({}, token.value) } as any; } });
  r.registerPrefix('RAW_PYTHON',   { parse(token, _ctx) { return { type: 'RawPython',    line: token.line, ...makeRaw({}, token.value) } as any; } });
  r.registerPrefix('IDENTIFIER', IdentifierParselet);

  // if/else y try/except como EXPRESIÓN (no solo como statement), p.ej.
  //   let x = if cond { a } else { b }
  //   let y = try { riesgoso() } else { fallback }
  // Reutilizamos parseIf/parseTry: como el token ya fue consumido por
  // parseExpr() antes de llegar aquí, retrocedemos el cursor una posición
  // para que vuelvan a consumirlo ellos mismos.
  r.registerPrefix('KEYWORD', {
    parse(_token, ctx) {
      ctx.cursor.current = ctx.cursor.current - 1;
      return parseIf(ctx, 'if');
    },
  }, 'if');

  r.registerPrefix('KEYWORD', {
    parse(_token, ctx) {
      ctx.cursor.current = ctx.cursor.current - 1;
      return parseTry(ctx);
    },
  }, 'try');

  // new Ctor(args) — no existe grammar propia para 'new': parseamos el resto
  // como una expresión normal (identifier + llamada), que ya produce un nodo
  // Call vía CallParselet, y lo convertimos al nodo 'NewInstance' que
  // emitter_core.ts YA sabe emitir (`new ${className}(${args})`).
  r.registerPrefix('KEYWORD', {
    parse(token, ctx) {
      const line = token.line;
      const inner = ctx.parseExpr(BP.UNARY) as any;
      if (inner.type === 'Call' && !inner.isMethod && !inner.callee) {
        return { type: 'NewInstance', className: inner.name, args: inner.args, line } as any;
      }
      // new ns.Ctor(args) / new a.b.Ctor(args): ruta con puntos (clase de una librería importada, p. ej. import * as ml from "cdn=…")
      if (inner.type === 'Call' && inner.isMethod && inner.object) {
        const dotted = (o: any): string | null => o?.type === 'Identifier' ? o.name : (o?.type === 'PropAccess' && typeof o.prop === 'string') ? (dotted(o.object) ? dotted(o.object) + '.' + o.prop : null) : null;
        const path = dotted(inner.object);
        if (path) return { type: 'NewInstance', className: path + '.' + inner.name, args: inner.args, line } as any;
      }
      // Callee con dot (new ns.Ctor(...)) o sin paréntesis: no hay forma
      // simple de mapear a NewInstance (que solo acepta un nombre plano),
      // así que lo dejamos pasar tal cual — si termina siendo una llamada a
      // un identificador con mayúscula inicial, el emitter ya hace auto-new.
      return inner;
    },
  }, 'new');

  // import.meta.dir — 'import' normalmente es keyword de statement
  // (import "modulo"), pero aquí aparece en posición de expresión seguido
  // de '.', así que lo tratamos como un Identifier más para permitir el
  // acceso a propiedades encadenado (.meta.dir, etc.).
  r.registerPrefix('KEYWORD', {
    parse(token, ctx) {
      return { type: 'Identifier', name: 'import', line: token.line } as any;
    },
  }, 'import');

  // fn(params) { body } como EXPRESIÓN anónima (sin nombre), p.ej.
  //   xs.map(fn(a) { a * 2 })
  //   xs.map(fn([k, v]) { k })
  // 'fn' ya se normaliza a 'def' en el lexer (KEYWORD_ALIASES), así que
  // basta registrar para 'def'. El dispatch a nivel de statement
  // (función con nombre) ocurre antes en parseStatement() y no pasa por
  // este prefix parselet.
  r.registerPrefix('KEYWORD', {
    parse(token, ctx) {
      const cur = ctx.cursor;
      const line = token.line;
      const params: ParamDef[] = [];
      if (cur.match('LPAREN')) {
        if (!cur.check('RPAREN')) ctx.parseParamList(params);
        cur.expect('RPAREN', "Missing ')'");
      }
      cur.skipNewlines();
      cur.expect('BRACE_L', "Expected '{' for function body");
      const body = ctx.parseBraceBody();
      return { type: 'FunctionExpr', params, body, line } as any;
    },
  }, 'def');

  r.registerPrefix('OPERATOR', new UnaryOpParselet('-',   BP.UNARY, BP.EXPONENT - 1),  '-');
  r.registerPrefix('OPERATOR', { parse(_t, ctx) { return ctx.parseExpr(BP.UNARY); } }, '+');
  r.registerPrefix('OPERATOR', new UnaryOpParselet('not', BP.UNARY),  '!');
  r.registerPrefix('KEYWORD',  new UnaryOpParselet('not', BP.UNARY),  'not');
  r.registerPrefix('INC_DEC',  new PrefixIncDecParselet());

  r.registerPrefix('KEYWORD', AwaitParselet,    'await');
  r.registerPrefix('KEYWORD', { parse(_t, ctx) { ctx.cursor.advance(); return parseDoBlock(ctx); } }, 'do');

  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.TERM,    '+'),   '+');
  // '&' → concatenación de strings. Se registra bajo el token '&' pero con
  // op:'strcat' (no op:'&') para que nunca choque con la semántica de AND
  // bit a bit que otros targets (JS/rust) podrían asignarle a un op '&'
  // literal. Cualquier emisor que no reconozca 'strcat' explícitamente va a
  // fallar en su propio paso de compilación en vez de producir bitwise-AND
  // silenciosamente donde el programador esperaba concatenar strings.
  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.TERM,    'strcat'), '&');
  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.TERM,    '-'),   '-');
  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.FACTOR,  '*'),   '*');
  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.FACTOR,  '/'),   '/');
  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.FACTOR,  '%'),   '%');
  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.FACTOR,  '//'),  '//');
  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.EXPONENT,'**', true), '**');

  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.COMPARISON, '<'),   '<');
  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.COMPARISON, '>'),   '>');
  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.COMPARISON, '<='),  '<=');
  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.COMPARISON, '>='),  '>=');

  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.EQUALITY, '=='), '==');
  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.EQUALITY, '!='), '!=');
  r.registerInfix('KEYWORD',  IsParselet,      'is');
  r.registerInfix('KEYWORD',  NotInParselet,   'not');  // 'not in' compound
  r.registerInfix('KEYWORD',  new BinaryOpParselet(BP.EQUALITY, 'in'), 'in');

  r.registerInfix('KEYWORD',  new BinaryOpParselet(BP.AND, 'and'), 'and');
  r.registerInfix('KEYWORD',  new BinaryOpParselet(BP.OR,  'or'),  'or');
  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.AND, 'and'), '&&');
  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.OR,  'or'),  '||');
  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.NULLISH, '??'), '??');

  const bitInfix = (bp: number, fn: string): InfixParselet => ({
    bp,
    parse(left, token, ctx): Node {
      const right = ctx.parseExpr(bp);
      return { type: 'Call', name: fn, args: [left, right], line: token.line } as Node;
    },
  });
  r.registerInfix('OPERATOR', bitInfix(BP.BITOR,  'bit_or'),  '.|');
  r.registerInfix('OPERATOR', bitInfix(BP.BITXOR, 'bit_xor'), '.^');
  r.registerInfix('OPERATOR', bitInfix(BP.BITAND, 'bit_and'), '.&');
  r.registerPrefix('OPERATOR', { parse(t, ctx) {
    return { type: 'Call', name: 'bit_not', args: [ctx.parseExpr(BP.UNARY)], line: t.line } as Node;
  } }, '~');
  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.SHIFT, '<<'), '<<');
  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.SHIFT, '>>'), '>>');
  r.registerInfix('OPERATOR', new BinaryOpParselet(BP.SHIFT, '>>>'), '>>>');   // desplazamiento lógico (sin signo, 32 bits como en JS)

  r.registerInfix('OPERATOR', TernaryParselet,  '?');
  r.registerInfix('RANGE',    RangeParselet);
  r.registerInfix('PIPE',     PipeParselet);

  r.registerInfix('OPERATOR', AssignParselet,          '=');
  r.registerInfix('OPERATOR', CompoundAssignParselet,  '+=');
  r.registerInfix('OPERATOR', CompoundAssignParselet,  '-=');
  r.registerInfix('OPERATOR', CompoundAssignParselet,  '*=');
  r.registerInfix('OPERATOR', CompoundAssignParselet,  '/=');
  r.registerInfix('OPERATOR', CompoundAssignParselet,  '%=');
  r.registerInfix('OPERATOR', CompoundAssignParselet,  '**=');
  r.registerInfix('OPERATOR', CompoundAssignParselet,  '//=');
  r.registerInfix('OPERATOR', CompoundAssignParselet,  '&=');
  r.registerInfix('OPERATOR', CompoundAssignParselet,  '|=');
  r.registerInfix('OPERATOR', CompoundAssignParselet,  '^=');
  r.registerInfix('OPERATOR', CompoundAssignParselet,  '<<=');
  r.registerInfix('OPERATOR', CompoundAssignParselet,  '>>=');
  r.registerInfix('OPERATOR', LogicalAssignParselet,   '||=');
  r.registerInfix('OPERATOR', LogicalAssignParselet,   '&&=');

  r.registerInfix('LPAREN',    CallParselet);
  r.registerInfix('DOT',       DotParselet);
  r.registerInfix('BRACKET_L', IndexParselet);
  r.registerInfix('INC_DEC',   PostfixParselet);

  return r;
}

export class Parser implements ParseContext {
  readonly cursor: TokenCursor;
  readonly registry: PrattRegistry;
  readonly knownFuncs: Set<string>;
  readonly preludeFuncs: Set<string>;
  inCondition = false;

  readonly parseErrors: string[] = [];
  readonly warnings: string[] = [];
  private sourceLines: string[] | undefined;
  private spkFile: string | undefined;

  constructor(
    tokens: Token[],
    knownFuncs: Set<string> = new Set(),
    preludeFuncs: Set<string> = new Set(),
    private silent: boolean = false,
    opts: { sourceLines?: string[]; file?: string } = {},
  ) {
    this.cursor      = new TokenCursor(tokens);
    this.registry    = buildRegistry();
    this.knownFuncs  = knownFuncs;
    this.preludeFuncs = preludeFuncs;
    this.sourceLines = opts.sourceLines;
    this.spkFile     = opts.file;
  }

parse(): Node {
    const body: Node[] = [];
    const MAX_ERRORS = 5;
    while (!this.cursor.isAtEnd()) {
      const _posBefore = (this.cursor as any).pos;
      try {
        if (this.cursor.match('NEWLINE')) continue;
        const stmt = this.parseStatement();
        if (stmt) body.push(stmt);
      } catch (e: unknown) {
        const raw = (e as Error).message ?? String(e);
        this.parseErrors.push(raw);
        if (!this.silent) {
          try {
                        const structured = parseParserError(raw, this.spkFile, this.sourceLines);
            stderrWrite(formatError(structured, this.sourceLines) + '\n');
          } catch {
            stderrWrite(`\x1b[31m✘ Error de sintaxis:\x1b[0m ${raw}\n`);
          }
              if (this.parseErrors.length >= MAX_ERRORS) {
            stderrWrite(`\x1b[90m  ... (${this.parseErrors.length} errores — deteniendo análisis)\x1b[0m\n`);
            break;
          }
        }
        this.synchronize();
      }
      if ((this.cursor as any).pos === _posBefore && !this.cursor.isAtEnd()) {
        this.cursor.advance();
      }
    }
    return { type: 'Program', body, __parseErrors__: this.parseErrors, __comments__: (this.cursor as any).tokens?.comments ?? [] } as any;
  }

  parseExpression(): Node {
    return this.parseExpr();
  }

  /**
   * Salta tokens hasta encontrar un delimitador de sentencia o el inicio de otra.
   */
  private synchronize(): void {
    this.cursor.advance(); // Consumir el token que causó el error

    while (!this.cursor.isAtEnd()) {
      if (this.cursor.previous().type === 'NEWLINE') return;

      const nextToken = this.cursor.peek();
      if (nextToken.type === 'KEYWORD') {
        switch (nextToken.value) {
          case 'def': case 'fn': case 'if':
          case 'while': case 'for': case 'loop': case 'return':
          case 'ps': case 'bun': case 'try':
          case 'import': case 'async':
            return;
        }
      }
      if (nextToken.type === 'IDENTIFIER' &&
          (nextToken.value === 'python' || nextToken.value === 'deno' || nextToken.value === '@if')) {
        return;
      }

      this.cursor.advance();
    }
  }

  /**
   * Core Pratt expression parser.
   * Loops as long as the next infix parselet has higher BP than minBP.
   */
  // El 'if'/'unless' postfijo ("x = 5 if c", "return v if c") se aplica a la SENTENCIA entera: solo lo consume la expresión más externa.
  private exprDepth = 0;
  private noPostfix = false;
  parseExpr(minBP = 0): Node {
    this.exprDepth++;
    try { return this.parseExprCore(minBP); } finally { this.exprDepth--; }
  }
  private postfixModifier(stmt: Node, line: number): Node {
    const cur = this.cursor;
    if (cur.isAtEnd() || cur.peek().line !== line) return stmt;
    if (cur.checkKW('if')) {
      cur.advance();
      return { type: 'IfStatement', test: this.parseExpr(), consequent: [stmt], alternate: [], line } as Node;
    }
    if (cur.checkKW('unless')) {
      cur.advance();
      const test = this.parseExpr();
      return { type: 'IfStatement', test: { type: 'UnaryOp', op: '!', argument: test, line } as Node, consequent: [stmt], alternate: [], line } as Node;
    }
    if (cur.checkKW('while')) {   // x += 1 while c
      cur.advance();
      return { type: 'WhileLoop', test: this.parseExpr(), body: [stmt], line } as Node;
    }
    if (cur.checkKW('until')) {
      cur.advance();
      const test = this.parseExpr();
      return { type: 'WhileLoop', test: { type: 'UnaryOp', op: '!', argument: test, line } as Node, body: [stmt], line } as Node;
    }
    return stmt;
  }
  parseExprCore(minBP = 0): Node {
    const cur = this.cursor;

    const token = cur.advance();
    const prefix = this.registry.getPrefix(token);
    if (!prefix) {
      const hint = (token.type === 'KEYWORD' && /^[A-Za-z_]\w*$/.test(String(token.value)) && !['when', 'else', 'elif', 'end', 'rescue', 'ensure'].includes(String(token.value)))
        ? ` — '${token.value}' es palabra reservada: no se puede usar como nombre de variable, parámetro o función` : '';
      throw new Error(`Unexpected token '${token.value}' at line ${token.line}${hint}`);
    }
    let left = prefix.parse(token, this);

    while (true) {
      let nextTok = cur.peek();
      if (nextTok.type === 'NEWLINE') {
        const ahead = cur.peekPastNewlines();
        if (ahead.type === 'PIPE') {
          cur.skipNewlines();
          nextTok = cur.peek();
        }
      }

      const infix = this.registry.getInfix(nextTok);
      if (!infix || infix.bp <= minBP) break;

      const posBefore = cur.current;
      cur.advance();
      left = infix.parse(left, nextTok, this);
      if (cur.current <= posBefore) break;
    }

    if (minBP === 0 && this.exprDepth === 1 && !this.noPostfix) {
      if (cur.peek().type === 'KEYWORD' && cur.peek().value === 'if' &&
          !cur.check('NEWLINE')) {
        if ((left as any).type !== 'Return') {
          cur.advance();
          const test = this.parseExpr(1);
          left = { type: 'IfStatement', test, consequent: [left], line: (left as any).line } as Node;
        }
      } else if (cur.peek().type === 'KEYWORD' && cur.peek().value === 'unless' &&
                 !cur.check('NEWLINE')) {
        if ((left as any).type !== 'Return') {
          cur.advance();
          const test = this.parseExpr(1);
          const negated = { type: 'UnaryOp', op: '!', argument: test, line: (left as any).line } as Node;
          left = { type: 'IfStatement', test: negated, consequent: [left], line: (left as any).line } as Node;
        }
      } else if (cur.peek().type === 'KEYWORD' && (cur.peek().value === 'while' || cur.peek().value === 'until') && !cur.check('NEWLINE')) {
        // x += 1 while c  /  x += 1 until c
        const until = cur.peek().value === 'until';
        cur.advance();
        const test = this.parseExpr(1);
        const t2 = until ? { type: 'UnaryOp', op: '!', argument: test, line: (left as any).line } as Node : test;
        left = { type: 'WhileLoop', test: t2, body: [left], line: (left as any).line } as Node;
      }
    }

    return left;
  }

  parseStatement(): Node | null {
    const d = this.exprDepth, np = this.noPostfix;
    this.exprDepth = 0; this.noPostfix = false;
    try {
      while (this.cursor.match('NEWLINE'));
      const sl = this.cursor.peek().line;
      const r: any = this.parseStatementCore();
      if (r && typeof r === 'object' && r.__sl === undefined) r.__sl = sl; // línea de inicio (para recolocar comentarios al formatear)
      return r;
    } finally { this.exprDepth = d; this.noPostfix = np; }
  }

  parseStatementCore(): Node | null {
    const cur = this.cursor;

    while (cur.match('NEWLINE'));
    if (cur.isAtEnd()) return null;
    if (cur.check('BRACE_R')) return null;

    if (cur.checkKW('import')) return parseImport(this);
    if (cur.checkKW('struct')) return parseStruct(this);
    if (cur.checkKW('enum')) return parseEnum(this);

    if (cur.checkKW('async')) {
      const saved = cur.save();
      cur.advance();
      if (cur.checkKW('def') || cur.checkKW('fn')) return parseAsyncFunctionDef(this);
      cur.restore(saved);
    }

    if (cur.check('IDENTIFIER') && cur.peek().value.startsWith('@')
        && cur.peek().value !== '@if' && cur.peek().value !== '@crate') {
      const decoratorName = cur.advance().value; // consume @memo etc.
      cur.skipNewlines();
      if (cur.checkKW('async')) {
        cur.advance();
        const node = parseAsyncFunctionDef(this) as any;
        node.decorators = [...(node.decorators ?? []), decoratorName];
        return node;
      }
      if (cur.checkKW('def') || cur.checkKW('fn')) {
        const node = parseFunctionDef(this) as any;
        node.decorators = [...(node.decorators ?? []), decoratorName];
        return node;
      }
    }

    if (cur.checkKW('def') || cur.checkKW('fn')) return parseFunctionDef(this);
    if (cur.checkKW('if'))     return parseIf(this, 'if');
    if (cur.checkKW('unless')) return parseUnless(this);
    if (cur.checkKW('while'))  return parseWhile(this);
    if (cur.checkKW('loop'))   return parseLoop(this);
    if (cur.checkKW('until'))  return parseUntil(this);
    if (cur.checkKW('for'))    return parseFor(this);
    if (cur.checkKW('try'))    return parseTry(this);
    if (cur.checkKW('case'))   return parseCase(this);
    if (cur.check('IDENTIFIER') && cur.peek().value === '@if')  return parseTargetBlock(this);
    if (cur.check('IDENTIFIER') && cur.peek().value === '@inside') {
      cur.advance(); cur.skipNewlines();
      if (cur.check('IDENTIFIER') && cur.peek().value === 'wasm')  return parseWasmBlock(this, true);
      if (cur.check('IDENTIFIER') && cur.peek().value === 'wasmc') return parseWasmcBlock(this, [], true);
      if (cur.check('IDENTIFIER') && cur.peek().value === 'wasi')  return parseWasiBlock(this, [], true);
    }
    if (cur.check('IDENTIFIER') && cur.peek().value === 'wasm') return parseWasmBlock(this);
    if (cur.check('IDENTIFIER') && cur.peek().value === 'wasmc') return parseWasmcBlock(this);
    if (cur.check('IDENTIFIER') && cur.peek().value === 'wasi') return parseWasiBlock(this);
    if (cur.check('IDENTIFIER') && cur.peek().value === '@crate') {
      const crates: Array<{name:string,version:string}> = [];
      while (cur.check('IDENTIFIER') && cur.peek().value === '@crate') {
        const c = parseCrateDecl(cur);
        if (c) crates.push(c);
        cur.skipNewlines();
      }
      if (cur.check('IDENTIFIER') && cur.peek().value === 'wasmc') return parseWasmcBlock(this, crates);
      if (cur.check('IDENTIFIER') && cur.peek().value === 'wasi')  return parseWasiBlock(this, crates);
      if (cur.check('IDENTIFIER') && cur.peek().value === 'wasm') {
        const node = parseWasmBlock(this as any) as any;
        if (node) node.crates = crates;
        return node;
      }
      if (cur.check('RAW_RUST')) {
        const tok = cur.advance();
        return { type: 'RawRust', line: tok.line, crates, ...makeRaw({}, tok.value) } as any;
      }
    }
    if (cur.check('IDENTIFIER') && cur.peek().value === '@ktDependency') {
      const ktDeps: string[] = [];
      while (cur.check('IDENTIFIER') && cur.peek().value === '@ktDependency') {
        const d = parseKtDepDecl(cur);
        if (d) ktDeps.push(d);
        cur.skipNewlines();
      }
      if (cur.check('RAW_KOTLIN')) {
        const tok = cur.advance();
        return { type: 'RawKotlin', line: tok.line, ktDeps, ...makeRaw({}, tok.value) } as any;
      }
    }
    if (cur.check('IDENTIFIER') && cur.peek().value === 'bun' && cur.tokenAt(cur.current + 1)?.type !== 'DOT') return parseRawBun(this);
    if (cur.check('RAW_BUN')) {
      const tok = cur.advance();
      return { type: 'RawBun', params: [], line: tok.line, ...makeRaw({}, tok.value) } as any;
    }
    if (cur.check('RAW_HTML')) {
      const tok = cur.advance();
      return { type: 'RawHtml', line: tok.line, ...makeRaw({}, tok.value) } as any;
    }
    if (cur.check('RAW_JS')) {
      const tok = cur.advance();
      return { type: 'RawJs', line: tok.line, ...makeRaw({}, tok.value) } as any;
    }
    if (cur.check('RAW_TS')) {
      const tok = cur.advance();
      return { type: 'RawTs', line: tok.line, ...makeRaw({}, tok.value) } as any;
    }
    if (cur.check('IDENTIFIER') && cur.peek().value === 'python') return parseRawPython(this);
    if (cur.check('RAW_PYTHON')) {
      const tok = cur.advance();
      return { type: 'RawPython', line: tok.line, ...makeRaw({}, tok.value) } as any;
    }
    if (cur.check('RAW_RUST')) {
      const tok = cur.advance();
      return { type: 'RawRust', line: tok.line, ...makeRaw({}, tok.value) } as any;
    }
    if (cur.check('RAW_KOTLIN')) {
      const tok = cur.advance();
      return { type: 'RawKotlin', line: tok.line, ...makeRaw({}, tok.value) } as any;
    }
    if (cur.checkKW('return')) {
      const l = cur.peek().line; cur.advance();
      this.noPostfix = true;
      const expr = (cur.isAtEnd() || cur.check('NEWLINE') || cur.check('BRACE_R') || cur.checkKW('if') || cur.checkKW('unless'))
        ? undefined : this.parseExpr();
      this.noPostfix = false;
      return this.postfixModifier({ type: 'Return', value: expr, line: l } as Node, l);
    }
    if (cur.checkKW('break')) {
      const l = cur.peek().line; cur.advance();
      return this.postfixModifier({ type: 'Break', line: l } as Node, l);
    }
    if (cur.checkKW('next')) {
      const l = cur.peek().line; cur.advance();
      return this.postfixModifier({ type: 'Continue', line: l } as Node, l);
    }
    if (cur.checkKW('yield')) {
      const l = cur.peek().line; cur.advance();
      const expr = (cur.isAtEnd() || cur.check('NEWLINE') || cur.check('BRACE_R'))
        ? undefined : this.parseExpr();
      return { type: 'Yield', value: expr, line: l };
    }
    if (cur.checkKW('pass')) { cur.advance(); return null; }

    if (cur.checkKW('global')) {
      const l = cur.peek().line; cur.advance();
      const vars: string[] = [];
      do {
        vars.push(cur.expect('IDENTIFIER', 'Expected variable name after global').value);
      } while (cur.match('COMMA'));
      cur.match('NEWLINE');
      return { type: 'GlobalDecl', vars, line: l } as any;
    }

    // let x = expr     →  LocalVar immutable (const)
    // let mut x = expr →  LocalVar mutable
    if (cur.checkKW('let')) {
      const l = cur.peek().line;
      cur.advance(); // consume let
      const isMut = cur.checkKW('mut');
      if (isMut) cur.advance(); // consume mut
      const isConst = !isMut;
      const name = cur.expect('IDENTIFIER', "Expected variable name after 'let'/'let mut'").value;
      // Tipo opcional: let x: int = 5 / let mut y: string = "a".
      // tryParseTypedAssign (más abajo) cubre la forma SIN 'let' (x: int = 5);
      // esta es la misma sintaxis de tipo pero con 'let'/'let mut' ya consumido.
      let typeName: string | undefined;
      if (cur.check('COLON')) {
        cur.advance();
        typeName = cur.expect('IDENTIFIER', "Expected type name after ':'").value;
      }
      let value: any = { type: 'Literal', value: 'null', line: l };
      if (cur.checkValue('OPERATOR', '=')) {
        cur.advance();
        value = this.parseExpr();
      }
      cur.match('NEWLINE');
      return { type: 'LocalVar', name, value, isConst, typeName, line: l } as any;
    }

    // ref p = items[i]  →  alias mutable (LocalVar con isRef). 'ref' es contextual: solo si va seguido de  nombre =
    if (cur.peek().type === 'IDENTIFIER' && cur.peek().value === 'ref' && cur.peek(1).type === 'IDENTIFIER' && cur.peek(2).type === 'OPERATOR' && cur.peek(2).value === '=') {
      const l = cur.peek().line; cur.advance();
      const name = cur.advance().value;
      cur.advance(); // =
      const value = this.parseExpr();
      cur.match('NEWLINE');
      return { type: 'LocalVar', name, value, isConst: false, isRef: true, line: l } as any;
    }

    const typed = tryParseTypedAssign(this);
    if (typed) { cur.match('NEWLINE'); return typed; }

    const destr = tryParseDestructure(this);
    if (destr) { const m = this.postfixModifier(destr, (destr as any).line); cur.match('NEWLINE'); return m; }

    const expr = this.parseExpr();

    cur.match('NEWLINE');
    return expr;
  }

  parseBraceBody(): Node[] {
    const cur = this.cursor;
    const body: Node[] = [];
    while (!cur.isAtEnd() && !cur.check('BRACE_R')) {
      const _pos = (cur as any).pos;
      if (cur.match('NEWLINE')) continue;
      const stmt = this.parseStatement();
      if (stmt) body.push(stmt);
      // Forzar avance si el cursor no se movió — evita bucle infinito
      if ((cur as any).pos === _pos && !cur.isAtEnd() && !cur.check('BRACE_R')) cur.advance();
    }
    cur.expect('BRACE_R', "Expected '}' to close block");
    return body;
  }

  parseBraceBlock(): Node {
    const token = this.cursor.expect('BRACE_L', "Expected '{'");
    const cur = this.cursor;
    const params: string[] = [];

    if (cur.match('PIPE')) {
      if (!cur.check('PIPE')) {
        do { params.push(cur.expect('IDENTIFIER', "Expected parameter name").value); }
        while (cur.match('COMMA'));
      }
      cur.expect('PIPE', "Missing closing '|'");
    } else if (cur.check('IDENTIFIER') && cur.tokenAt(cur.current + 1)?.type === 'FAT_ARROW') {
      // Sintaxis { param => body } — bloque con param arrow
      params.push(cur.advance().value); // consume el param
      cur.advance(); // consume '=>'
    }

    cur.skipNewlines();
    const body: Node[] = [];
    while (!cur.isAtEnd() && !cur.check('BRACE_R')) {
      if (cur.match('NEWLINE')) continue;
      const stmt = this.parseStatement();
      if (stmt) body.push(stmt);
    }
    cur.expect('BRACE_R', "Missing '}'");
    return { type: 'Block', params, body, line: token.line };
  }

  parseOptionalBlock(callerLine: number): Node | null {
    const cur = this.cursor;
    // { puede estar en la línea siguiente al llamador (e.g. arr.each {\n  |x| ... })
    if (cur.check('BRACE_L') && !looksLikeHash(this, false)) return this.parseBraceBlock();
    // do sí debe estar en la misma línea
    if (cur.peek().line === callerLine && cur.checkKW('do')) return parseDoBlock(this);
    return null;
  }

  parseParamList(out: ParamDef[]): void {
    const cur = this.cursor;
    let sawSplat = false;
    do {
      if (sawSplat) throw new Error(`Parameter after *splat at line ${cur.line}`);
      let splat = false;
      let kwargs = false;
      if (cur.checkValue('OPERATOR', '**')) {
        cur.advance(); kwargs = true; sawSplat = true;
      } else if (cur.checkValue('OPERATOR', '*')) {
        cur.advance(); splat = true; sawSplat = true;
      }
      let pname: string;
      if (cur.check('BRACKET_L')) {
        // Parámetro destructurado: fn([a, b]) { ... } — se emite igual, JS lo soporta nativamente.
        cur.advance();
        const names: string[] = [];
        if (!cur.check('BRACKET_R')) {
          do { names.push(cur.expect('IDENTIFIER', "Expected parameter name in destructuring").value); }
          while (cur.match('COMMA') && !cur.check('BRACKET_R'));
        }
        cur.expect('BRACKET_R', "Missing ']' in destructured parameter");
        pname = `[${names.join(', ')}]`;
      } else {
        // Permitir keywords usadas como nombre de parámetro (fn, def, etc.)
        const _ptok = cur.peek();
        if (_ptok.type === 'KEYWORD' && (_ptok.value === 'fn' || _ptok.value === 'def')) cur.advance();
        else cur.expect('IDENTIFIER', "Expected parameter name");
        pname = _ptok.value;
      }
      let paramType: string | undefined;
      if (!kwargs && cur.check('COLON')) {
        cur.advance(); // consume ':'
        paramType = cur.advance().value; // consume el nombre del tipo
      }
      let defaultValue: Node | undefined;
      if (!splat && !kwargs && cur.checkValue('OPERATOR', '=')) {
        cur.advance();
        defaultValue = this.parseExpr();
      }
      out.push({ name: pname, defaultValue, splat, kwargs, typeName: paramType } as any);
    } while (cur.match('COMMA') && !cur.check('RPAREN') && !cur.check('PIPE') && !cur.check('BRACE_R'));
  }

}

const BLOCK_TAGS = new Set([
  'div', 'section', 'header', 'footer', 'main', 'nav', 'aside', 'article',
  'row', 'col', 'stack', 'hstack', 'vstack', 'grid', 'card', 'container', 'form', 'surface',
]);

const INLINE_TAGS = new Set([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'strong', 'em',
  'label', 'badge', 'code', 'pre', 'blockquote', 'li',
]);

const INPUT_TAGS = new Set([
  'input', 'textarea', 'select', 'checkbox', 'radio', 'switch', 'slider',
]);

const MEDIA_TAGS = new Set([
  'img', 'video', 'audio', 'icon', 'canvas',
]);

const SPECIAL_TAGS = new Set([
  'button', 'link', 'text', 'ul', 'ol', 'table',
  'modal', 'tooltip', 'tabs', 'tab', 'alert',
  'progress', 'spinner', 'avatar', 'divider', 'hr', 'br',
  'chart', 'map', 'calendar', 'markdown', 'code',
  'gap', 'spacer',
]);

export const ALL_UI_TAGS = new Set([
  ...BLOCK_TAGS, ...INLINE_TAGS, ...INPUT_TAGS, ...MEDIA_TAGS, ...SPECIAL_TAGS,
]);

const BOOL_UI_ATTRS = new Set([
  'controls','autoplay','loop','muted','disabled','readonly','checked',
  'selected','required','multiple','autofocus','hidden','open','default',
  'reversed','scoped','allowfullscreen','playsinline','lightbox',
]);

const EVENT_PROPS = new Set([
  'onClick', 'onChange', 'onInput', 'onSubmit', 'onFocus', 'onBlur',
  'onKeydown', 'onKeyup', 'onMouseover', 'onMouseout', 'onLoad',
]);

class Cursor {
  private pos = 0;
  constructor(private tokens: Token[]) {}

  peek(offset = 0): Token {
    return this.tokens[this.pos + offset] ?? { type: 'EOF', value: '', line: -1 };
  }
  advance(): Token { return this.tokens[this.pos++] ?? { type: 'EOF', value: '', line: -1 }; }
  isAtEnd(): boolean { return this.pos >= this.tokens.length; }

  check(type: string): boolean  { return this.peek().type === type; }
  checkVal(val: string): boolean { return this.peek().value === val; }
  checkKW(kw: string): boolean  { return this.peek().type === 'KEYWORD' && this.peek().value === kw; }
  checkIdent(name: string): boolean { return this.peek().type === 'IDENTIFIER' && this.peek().value === name; }

  match(type: string): boolean {
    if (this.check(type)) { this.advance(); return true; }
    return false;
  }
  matchKW(kw: string): boolean {
    if (this.checkKW(kw)) { this.advance(); return true; }
    return false;
  }
  skipNewlines() { while (this.check('NEWLINE')) this.advance(); }

  expect(type: string, msg: string): Token {
    if (!this.check(type)) throw new Error(`${msg} (línea ${this.peek().line}, encontrado '${this.peek().value}')`);
    return this.advance();
  }
  expectKW(kw: string): Token {
    if (!this.checkKW(kw)) throw new Error(`Expected '${kw}' (línea ${this.peek().line}, encontrado '${this.peek().value}')`);
    return this.advance();
  }
}

export class UIParser {
  private cur: Cursor;
  private parseSporkExpr: (tokens: Token[]) => Node;

  private knownFuncs: Set<string>;
  private webFuncs: Set<string>;

  constructor(tokens: Token[], parseExpr: (tokens: Token[]) => Node,
              knownFuncs?: Set<string>, webFuncs?: Set<string>) {
    this.cur = new Cursor(tokens);
    this.knownFuncs = knownFuncs ?? new Set();
    this.webFuncs   = webFuncs   ?? new Set();
      this.parseSporkExpr = (toks: Token[]) => {
      const first = toks[0];
      if (first && first.type === 'KEYWORD' &&
          (first.value === 'for' || first.value === 'while' || first.value === 'if' ||
           first.value === 'return' || first.value === 'break' || first.value === 'continue')) {
        try {
          const innerParser = new Parser(
            [...toks, { type: 'EOF', value: '', line: -1 } as Token],
            this.knownFuncs, this.webFuncs
          );
          const stmts: Node[] = [];
          let s: Node | null;
          while ((s = innerParser.parseStatement()) !== null) stmts.push(s);
          if (stmts.length === 1) return stmts[0];
          if (stmts.length > 1) return { type: 'Block', params: [], body: stmts, line: first.line } as any;
        } catch {}
      }
      const withEof = [...toks, { type: 'EOF', value: '', line: -1 } as Token];
      try {
        const result = parseExpr(withEof);
        if ((result as any).value === 'null' && toks.length > 0) {
          const raw = toks.map(t => t.value).join(' ').trim();
          if (raw && raw !== 'null') {
            return { type: 'RawExpr', code: raw } as unknown as Node;
          }
        }
        return result;
      }
      catch {
        const raw = toks.map(t => t.value).join(' ').trim();
        return { type: 'RawExpr', code: raw } as unknown as Node;
      }
    };
  }

  parse(): AnyNode[] {
    const nodes: AnyNode[] = [];
    let safety = 0;
    while (!this.cur.isAtEnd() && safety++ < 10000) {
      this.cur.skipNewlines();
      if (this.cur.isAtEnd()) break;
      const posBefore = (this.cur as any).pos;
      const node = this.parseTopLevel();
      if (node) nodes.push(node);
      // Si el cursor no avanzó, forzar avance para evitar bucle infinito
      if ((this.cur as any).pos === posBefore) this.cur.advance();
    }
    return nodes;
  }

  private parseTopLevel(): AnyNode | null {
    this.cur.skipNewlines();
    const t = this.cur.peek();

    if (t.type === 'IDENTIFIER' && t.value === '@crate') {
      const crates: Array<{name:string,version:string}> = [];
      while (!this.cur.isAtEnd() && this.cur.peek().value === '@crate') {
        const c = parseCrateDecl(this.cur);
        if (c) crates.push(c);
        this.cur.skipNewlines();
      }
      if (this.cur.peek().value === 'wasm') {
        const line = this.cur.peek().line;
        this.cur.advance(); // consume 'wasm'
        this.cur.skipNewlines();
        if (this.cur.peek().type === 'STRING') {
          const srcToken = this.cur.advance();
          const wasmSrc = srcToken.value.replace(/^['""]|['""]$/g, '');
          this.cur.skipNewlines();
          this.cur.expect('BRACE_L', "Expected '{' after wasm \"path\"");
          const body = parseWasmSignatureBody(this.cur);
          if (this.cur.check('BRACE_R')) this.cur.advance();
          return { type: 'WasmBlock', wasmSrc, body, line, crates } as unknown as AnyNode;
        }
        this.cur.expect('BRACE_L', "Expected '{' after wasm");
        this.cur.skipNewlines();
        const firstTok2 = this.cur.peek();
        const isOpts = firstTok2?.type === 'IDENTIFIER' && (firstTok2.value === 'use' || firstTok2.value === 'js');
        if (isOpts) {
          let wasmSrc: string | undefined; let jsSrc: string | undefined;
          while (!this.cur.check('BRACE_R') && !this.cur.isAtEnd()) {
            this.cur.skipNewlines(); if (this.cur.check('BRACE_R')) break;
            const key = this.cur.advance().value;
            if (this.cur.peek().type === 'COLON' || this.cur.peek().value === '=') this.cur.advance();
            this.cur.skipNewlines();
            const val = this.cur.advance().value.replace(/^['""]|['""]$/g, '');
            if (key === 'use') wasmSrc = val; else if (key === 'js') jsSrc = val;
            this.cur.skipNewlines(); if (this.cur.peek().value === ',') this.cur.advance(); this.cur.skipNewlines();
          }
          this.cur.expect('BRACE_R', "Expected '}' to close wasm options");
          this.cur.skipNewlines();
          let body2: any[] = [];
          if (this.cur.check('BRACE_L')) { this.cur.advance(); body2 = parseWasmSignatureBody(this.cur); if (this.cur.check('BRACE_R')) this.cur.advance(); }
          return { type: 'WasmBlock', wasmSrc, jsSrc, body: body2, line, crates } as unknown as AnyNode;
        }
        const bodyTokens2: Token[] = []; let depth2 = 1;
        while (!this.cur.isAtEnd() && depth2 > 0) {
          const tok = this.cur.advance();
          if (tok.type === 'BRACE_L') depth2++; else if (tok.type === 'BRACE_R') { depth2--; if (depth2 === 0) break; }
          bodyTokens2.push(tok);
        }
        const eof2: Token = { type: 'EOF', value: '', line: -1 };
        const bodyAst2 = bodyTokens2.length > 0
          ? (() => { try { return new Parser([...bodyTokens2, eof2], new Set(), new Set(), false, {}).parse(); } catch { return { body: [] }; } })()
          : { body: [] };
        return { type: 'WasmBlock', body: (bodyAst2 as any).body ?? [], line, crates } as unknown as AnyNode;
      }
      if (this.cur.peek().type === 'RAW_RUST') {
        const tok = this.cur.advance();
        return { type: 'RawRust', line: tok.line, crates, ...makeRaw({}, tok.value) } as unknown as AnyNode;
      }
      if (this.cur.peek().value === 'wasmc') {
        const line = this.cur.peek().line;
        this.cur.advance(); // consume 'wasmc'
        this.cur.skipNewlines();
        this.cur.expect('BRACE_L', "Expected '{' after wasmc");
        const bodyTokens: Token[] = [];
        let depth = 1;
        while (!this.cur.isAtEnd() && depth > 0) {
          const tok = this.cur.advance();
          if (tok.type === 'BRACE_L') depth++;
          else if (tok.type === 'BRACE_R') { depth--; if (depth === 0) break; }
          bodyTokens.push(tok);
        }
        const eof: Token = { type: 'EOF', value: '', line: -1 };
        const bodyAst = bodyTokens.length > 0
          ? (() => { try { return new Parser([...bodyTokens, eof], new Set(), new Set(), false, {}).parse(); } catch { return { body: [] }; } })()
          : { body: [] };
        return { type: 'WasmcBlock', body: (bodyAst as any).body ?? [], line, crates } as unknown as AnyNode;
      }
    }

    if (t.type === 'IDENTIFIER' && t.value === '@inside') {
      this.cur.advance(); this.cur.skipNewlines();
      const nxt = this.cur.peek();
      if (nxt.value === 'wasm') {
        const wline = this.cur.peek().line;
        this.cur.advance(); // consume 'wasm'
        this.cur.skipNewlines();
        if (this.cur.peek().type === 'STRING') {
          const st = this.cur.advance();
          const wasmSrc = st.value.replace(/^['"]|['"]$/g, '');
          this.cur.skipNewlines();
          this.cur.expect('BRACE_L', "Expected '{' after wasm \"path\"");
          const body = parseWasmSignatureBody(this.cur);
          if (this.cur.check('BRACE_R')) this.cur.advance();
          return { type: 'WasmBlock', wasmSrc, body, line: wline, inside: true } as unknown as AnyNode;
        }
        this.cur.expect('BRACE_L', "Expected '{' after wasm");
        this.cur.skipNewlines();
        const ft = this.cur.peek();
        const isOpts = ft && ft.type === 'IDENTIFIER' && (ft.value === 'use' || ft.value === 'js');
        if (isOpts) {
          let wasmSrc: string | undefined; let jsSrc: string | undefined;
          while (!this.cur.check('BRACE_R') && !this.cur.isAtEnd()) {
            this.cur.skipNewlines(); if (this.cur.check('BRACE_R')) break;
            const key = this.cur.advance().value;
            if (this.cur.peek().type === 'COLON' || this.cur.peek().value === '=') this.cur.advance();
            this.cur.skipNewlines();
            const val = this.cur.advance().value.replace(/^['"]|['"]$/g, '');
            if (key === 'use') wasmSrc = val; else if (key === 'js') jsSrc = val;
            this.cur.skipNewlines(); if (this.cur.peek().value === ',') this.cur.advance(); this.cur.skipNewlines();
          }
          this.cur.expect('BRACE_R', "Expected '}' to close wasm options");
          this.cur.skipNewlines();
          let body: any[] = [];
          if (this.cur.check('BRACE_L')) { this.cur.advance(); body = parseWasmSignatureBody(this.cur); if (this.cur.check('BRACE_R')) this.cur.advance(); }
          return { type: 'WasmBlock', wasmSrc, jsSrc, body, line: wline, inside: true } as unknown as AnyNode;
        }
        const bts: Token[] = []; let dp = 1;
        while (!this.cur.isAtEnd() && dp > 0) { const tk = this.cur.advance(); if (tk.type==='BRACE_L') dp++; else if (tk.type==='BRACE_R'){dp--;if(dp===0)break;} bts.push(tk); }
        const eof3: Token = {type:'EOF',value:'',line:-1};
        const ba3 = bts.length>0?(()=>{try{return new Parser([...bts,eof3],new Set(),new Set(),false,{}).parse();}catch{return{body:[]};}})()
          :{body:[]};
        return { type: 'WasmBlock', body: (ba3 as any).body??[], line: wline, inside: true } as unknown as AnyNode;
      }
      if (nxt.value === 'wasmc') {
        this.cur.advance(); this.cur.skipNewlines();
        this.cur.expect('BRACE_L', "Expected '{' after wasmc");
        const btoks: Token[] = []; let d = 1;
        while (!this.cur.isAtEnd() && d > 0) { const t2 = this.cur.advance(); if (t2.type==='BRACE_L') d++; else if (t2.type==='BRACE_R'){d--;if(d===0)break;} btoks.push(t2); }
        const eof2: Token = {type:'EOF',value:'',line:-1};
        const ba = btoks.length>0?(()=>{try{return new Parser([...btoks,eof2],new Set(),new Set(),false,{}).parse();}catch{return{body:[]};}})()
          :{body:[]};
        return { type:'WasmcBlock', body:(ba as any).body??[], line:nxt.line, crates:[], inside:true } as unknown as AnyNode;
      }
      if (nxt.value === 'wasi') {
        this.cur.advance(); this.cur.skipNewlines();
        this.cur.expect('BRACE_L', "Expected '{' after wasi");
        const btoks: Token[] = []; let d = 1;
        while (!this.cur.isAtEnd() && d > 0) { const t2 = this.cur.advance(); if (t2.type==='BRACE_L') d++; else if (t2.type==='BRACE_R'){d--;if(d===0)break;} btoks.push(t2); }
        const eof2: Token = {type:'EOF',value:'',line:-1};
        const ba = btoks.length>0?(()=>{try{return new Parser([...btoks,eof2],new Set(),new Set(),false,{}).parse();}catch{return{body:[]};}})()
          :{body:[]};
        return { type:'WasiBlock', body:(ba as any).body??[], line:nxt.line, crates:[], inside:true } as unknown as AnyNode;
      }
    }
    if (t.type === 'IDENTIFIER' && t.value === 'wasmc') {
      const line = t.line;
      this.cur.advance(); // consume 'wasmc'
      this.cur.skipNewlines();
      this.cur.expect('BRACE_L', "Expected '{' after wasmc");
      const bodyTokens: Token[] = [];
      let depth = 1;
      while (!this.cur.isAtEnd() && depth > 0) {
        const tok = this.cur.advance();
        if (tok.type === 'BRACE_L') depth++;
        else if (tok.type === 'BRACE_R') { depth--; if (depth === 0) break; }
        bodyTokens.push(tok);
      }
      const eof: Token = { type: 'EOF', value: '', line: -1 };
      const bodyAst = bodyTokens.length > 0
        ? (() => { try { return new Parser([...bodyTokens, eof], new Set(), new Set(), false, {}).parse(); } catch { return { body: [] }; } })()
        : { body: [] };
      return { type: 'WasmcBlock', body: (bodyAst as any).body ?? [], line, crates: [] } as unknown as AnyNode;
    }

    if (t.type === 'IDENTIFIER' && t.value === 'wasi') {
      const line = t.line;
      this.cur.advance(); // consume 'wasi'
      this.cur.skipNewlines();
      this.cur.expect('BRACE_L', "Expected '{' after wasi");
      const bodyTokens: Token[] = [];
      let depth = 1;
      while (!this.cur.isAtEnd() && depth > 0) {
        const tok = this.cur.advance();
        if (tok.type === 'BRACE_L') depth++;
        else if (tok.type === 'BRACE_R') { depth--; if (depth === 0) break; }
        bodyTokens.push(tok);
      }
      const eof: Token = { type: 'EOF', value: '', line: -1 };
      const bodyAst = bodyTokens.length > 0
        ? (() => { try { return new Parser([...bodyTokens, eof], new Set(), new Set(), false, {}).parse(); } catch { return { body: [] }; } })()
        : { body: [] };
      return { type: 'WasiBlock', body: (bodyAst as any).body ?? [], line, crates: [] } as unknown as AnyNode;
    }

    // wasm { ... }           — bloque compilado a Rust+wasm_bindgen
    // wasm "archivo.wasm" { } — módulo WASM externo (legacy)
    // wasm {use: "x.wasm", js: "x.mjs"} { def ... } — externo con glue JS
    if (t.type === 'IDENTIFIER' && t.value === 'wasm') {
      const line = t.line;
      this.cur.advance(); // consume 'wasm'
      this.cur.skipNewlines();

          if (this.cur.peek().type === 'STRING') {
        const srcToken = this.cur.advance();
        const wasmSrc = srcToken.value.replace(/^['"]|['"]$/g, '');
        this.cur.skipNewlines();
        this.cur.expect('BRACE_L', "Expected '{' after wasm \"path\"");
        const body = parseWasmSignatureBody(this.cur);
        if (this.cur.check('BRACE_R')) this.cur.advance();
        return { type: 'WasmBlock', wasmSrc, body, line, inside: false } as unknown as AnyNode;
      }

      this.cur.expect('BRACE_L', "Expected '{' after wasm");
      this.cur.skipNewlines();

      const firstTok = this.cur.peek();
      const isOptionsObj = firstTok &&
        firstTok.type === 'IDENTIFIER' &&
        (firstTok.value === 'use' || firstTok.value === 'js');

      if (isOptionsObj) {
        let wasmSrc: string | undefined;
        let jsSrc: string | undefined;
        while (!this.cur.check('BRACE_R') && !this.cur.isAtEnd()) {
          this.cur.skipNewlines();
          if (this.cur.check('BRACE_R')) break;
          const key = this.cur.advance().value;
          if (this.cur.peek().type === 'COLON' || this.cur.peek().value === '=') this.cur.advance();
          this.cur.skipNewlines();
          const val = this.cur.advance().value.replace(/^['"]|['"]$/g, '');
          if (key === 'use') wasmSrc = val;
          else if (key === 'js') jsSrc = val;
          this.cur.skipNewlines();
          if (this.cur.peek().value === ',') this.cur.advance();
          this.cur.skipNewlines();
        }
        this.cur.expect('BRACE_R', "Expected '}' to close wasm options");
        this.cur.skipNewlines();
        let body: any[] = [];
        if (this.cur.check('BRACE_L')) {
          this.cur.advance();
          body = parseWasmSignatureBody(this.cur);
          if (this.cur.check('BRACE_R')) this.cur.advance();
        }
        return { type: 'WasmBlock', wasmSrc, jsSrc, body, line, inside: false } as unknown as AnyNode;
      }

      const bodyTokens: Token[] = [];
      let depth = 1;
      while (!this.cur.isAtEnd() && depth > 0) {
        const tok = this.cur.advance();
        if (tok.type === 'BRACE_L') depth++;
        else if (tok.type === 'BRACE_R') { depth--; if (depth === 0) break; }
        bodyTokens.push(tok);
      }
      const eof: Token = { type: 'EOF', value: '', line: -1 };
      const bodyAst = bodyTokens.length > 0
        ? (() => { try { return new Parser([...bodyTokens, eof], new Set(), new Set(), false, {}).parse(); } catch { return { body: [] }; } })()
        : { body: [] };
      return { type: 'WasmBlock', body: (bodyAst as any).body ?? [], line, inside: false } as unknown as AnyNode;
    }

    // `app "Título" {` / `page nombre "…" {` / `component Nombre(…) {` son bloques solo si lo que sigue encaja;
    // si no (`app.add(...)`, `page = 3`, `component.x`) es una variable normal que se llama igual.
    if (t.type === 'IDENTIFIER' && t.value === 'app' && this.cur.peek(1).type === 'STRING') return this.parseApp();
    if (t.type === 'IDENTIFIER' && t.value === 'component' && this.cur.peek(1).type === 'IDENTIFIER') return this.parseComponent();
    if (t.type === 'IDENTIFIER' && t.value === 'page' && this.cur.peek(1).type === 'IDENTIFIER') return this.parsePage();

    if (t.type === 'RAW_HTML') {
      const tok = this.cur.advance();
      return { type: 'RawHtml', line: tok.line, ...makeRaw({}, tok.value) } as unknown as AnyNode;
    }
    if (t.type === 'RAW_JS') {
      const tok = this.cur.advance();
      return { type: 'RawJs', line: tok.line, ...makeRaw({}, tok.value) } as unknown as AnyNode;
    }
    if (t.type === 'RAW_TS') {
      const tok = this.cur.advance();
      return { type: 'RawTs', line: tok.line, ...makeRaw({}, tok.value) } as unknown as AnyNode;
    }
    // kotlin { // @plugin Nombre ... } — solo tiene efecto en target
    // capacitor (extraído aparte de los tokens, ver extractKotlinPlugins en
    // emitter_gui_capacitor.ts), pero igual necesita convertirse en un nodo
    // acá para que el resto del árbol (bodyNodes de páginas, isRawHtmlPage,
    // etc.) no se rompa si aparece al nivel superior del archivo. emitExpr
    // en emitter_core.ts lo descarta con warning si llega a un target que
    // no sea capacitor.
    if (t.type === 'RAW_KOTLIN') {
      const tok = this.cur.advance();
      return { type: 'RawKotlin', line: tok.line, ...makeRaw({}, tok.value) } as unknown as AnyNode;
    }

    // @memo / @decorador seguido de def/async (puede haber saltos de línea entre medias): el decorador viaja con su función
    if (t.type === 'IDENTIFIER' && t.value.startsWith('@') && t.value !== '@if' && t.value !== '@inside' && t.value !== '@crate') {
      let i = 1;
      while (this.cur.peek(i).type === 'NEWLINE') i++;
      const nx = this.cur.peek(i);
      if (nx.type === 'KEYWORD' && (nx.value === 'def' || nx.value === 'async')) {
        const prefix: Token[] = [];
        for (let k = 0; k < i; k++) prefix.push(this.cur.advance());
        return this.parseSporkBlock(prefix);
      }
    }

    if (t.type === 'KEYWORD' && (t.value === 'def' || t.value === 'async')) {
      return this.parseSporkBlock();
    }

    return this.parseSporkLine();
  }

  private parseSporkBlock(prefix: Token[] = []): AnyNode | null {
    const tokens: Token[] = [...prefix];
    let depth = 0;

    while (!this.cur.isAtEnd()) {
      const t = this.cur.advance();
      tokens.push(t);
      if (t.type === 'BRACE_L') depth++;
      else if (t.type === 'BRACE_R') {
        depth--;
        if (depth === 0) break;
      }
      if (depth === 0 && t.type === 'NEWLINE') break;
    }

    if (tokens.length === 0) return null;
    return this.parseSporkExpr(tokens);
  }

  private parseApp(): UINode & { type: 'AppDef' } {
    const line = this.cur.peek().line;
    this.cur.advance(); // consume 'app'
    const name = this.stripQuotes(this.cur.expect('STRING', "Expected app name").value);
    this.cur.skipNewlines();
    this.cur.expect('BRACE_L', "Expected '{' after app name");

    const pages: AnyNode[]      = [];
    const components: AnyNode[] = [];
    const body: AnyNode[]       = []; // nodos directos (state, state_load, widgets)

    this.cur.skipNewlines();
    while (!this.cur.check('BRACE_R') && !this.cur.isAtEnd()) {
      this.cur.skipNewlines();
      if (this.cur.check('BRACE_R') || this.cur.isAtEnd()) break;
      const posBefore = (this.cur as any).pos;
      if (this.cur.checkIdent('page'))           pages.push(this.parsePage());
      else if (this.cur.checkIdent('component')) components.push(this.parseComponent());
      else {
        const node = this.parseUINode();
        if (node) body.push(node as AnyNode);
      }
      if ((this.cur as any).pos === posBefore) this.cur.advance();
      this.cur.skipNewlines();
    }
    this.cur.expect('BRACE_R', "Expected '}' to close app");

    return { type: 'AppDef', name, pages: pages as Node[], components: components as Node[], body: body as Node[], line };
  }

  private parsePage(): UINode & { type: 'PageDef' } {
    const line = this.cur.peek().line;
    this.cur.advance(); // consume 'page'
    const name  = this.cur.expect('IDENTIFIER', "Expected page name").value;
    const route = this.stripQuotes(this.cur.expect('STRING', "Expected route string").value);
    this.cur.skipNewlines();
    this.cur.expect('BRACE_L', "Expected '{' after page route");
    const body = this.parseUIBody();
    return { type: 'PageDef', name, route, body: body as Node[], line };
  }

  private parseComponent(): UINode & { type: 'ComponentDef' } {
    const line = this.cur.peek().line;
    this.cur.advance(); // consume 'component'
    const name = this.cur.expect('IDENTIFIER', "Expected component name").value;

    const params: string[] = [];
    if (this.cur.check('LPAREN')) {
      this.cur.advance();
      while (!this.cur.check('RPAREN') && !this.cur.isAtEnd()) {
        if (this.cur.check('IDENTIFIER')) params.push(this.cur.advance().value);
        this.cur.match('COMMA');
      }
      this.cur.expect('RPAREN', "Expected ')' after component params");
    }

    this.cur.skipNewlines();
    this.cur.expect('BRACE_L', "Expected '{' after component signature");
    const body = this.parseUIBody();
    return { type: 'ComponentDef', name, params, body: body as Node[], line };
  }

  private parseUIBody(): AnyNode[] {
    const nodes: AnyNode[] = [];
    this.cur.skipNewlines();
    let safety = 0;

    while (!this.cur.check('BRACE_R') && !this.cur.isAtEnd() && safety++ < 5000) {
      this.cur.skipNewlines();
      if (this.cur.check('BRACE_R') || this.cur.isAtEnd()) break;

      const posBefore = (this.cur as any).pos;
      const node = this.parseUINode();
      if (node) nodes.push(node);
      this.cur.skipNewlines();
      this.cur.match('COMMA'); // coma opcional entre elementos — img {...}, img {...}
      this.cur.skipNewlines();
      if ((this.cur as any).pos === posBefore) this.cur.advance();
    }

    this.cur.expect('BRACE_R', "Expected '}' to close UI block");
    return nodes;
  }

  private parseUINode(): AnyNode | null {
    this.cur.skipNewlines();
    const t = this.cur.peek();

    if (t.type === 'IDENTIFIER' && t.value === 'state') return this.parseState();

    if (t.type === 'IDENTIFIER' && t.value === 'state_load') return this.parseStateLoad();

    // load_server { ... }
    // Igual que state_load pero el cuerpo se compila a Bun (servidor), no al
    // navegador: usar para llamadas a APIs externas sin CORS, igual que antes
    // hacía bun{}/deno{}, pero en sintaxis Spork normal (sin JS crudo). El
    // resultado llega al cliente vía el mismo WebSocket que ya usa bunMain().
    if (t.type === 'IDENTIFIER' && t.value === 'load_server') return this.parseLoadServer();

    if (t.type === 'IDENTIFIER' && t.value === 'server_push') return this.parseServerPush();

    if (t.type === 'KEYWORD' && t.value === 'if') return this.parseUIIf();

    if (t.type === 'KEYWORD' && t.value === 'for') return this.parseUIFor();

    if (t.type === 'IDENTIFIER' && t.value === 'text') return this.parseUIText();

    if (t.type === 'IDENTIFIER' && t.value === 'sketch') return this.parseSketch();

    // slot — marca, dentro de un component, dónde van los hijos de la llamada (`Tarjeta { titulo: "x"  p "hijo" }`)
    if (t.type === 'IDENTIFIER' && t.value === 'slot' && this.cur.peek(1).type !== 'COLON') {
      this.cur.advance();
      return { type: 'UISlot', line: t.line } as unknown as AnyNode;
    }

    if (t.type === 'IDENTIFIER' && ALL_UI_TAGS.has(t.value)) return this.parseUIElement();

    if (t.type === 'IDENTIFIER' && /^[A-Z]/.test(t.value)) return this.parseComponentCall();

    return this.parseSporkLine();
  }

  // state_load { ... }  /  state_load async { ... }
  // El contenido se parsea como statements Spork normales (igual que el body
  // de una función) — admite await, try/except, llamadas a funciones del
  // prelude (http_get, xml_tag, etc.) y asignaciones a variables de state.

  private parseStateLoad(): UINode & { type: 'StateLoadDef' } {
    const line = this.cur.peek().line;
    this.cur.advance(); // consume 'state_load'
    this.cur.matchKW('async'); // 'async' opcional — no cambia la semántica, siempre se emite async
    this.cur.skipNewlines();
    this.cur.expect('BRACE_L', "Expected '{' after state_load");
    const tokens = this.collectUntilClosingBrace();
    const eof: Token = { type: 'EOF', value: '', line: -1 };
    const innerParser = new Parser([...tokens, eof], this.knownFuncs, this.webFuncs);
    const body: Node[] = [];
    let s: Node | null;
    while ((s = innerParser.parseStatement()) !== null) body.push(s);
    return { type: 'StateLoadDef', body, line };
  }

  // load_server { ... } — mismo Spork puro que state_load (http_get,
  // xml_tag, try/except, asignaciones a state), pero el emitter lo compila
  // con target Bun en vez de browser. Resuelve llamadas a APIs externas sin
  // cabeceras CORS, ya que el navegador nunca toca esa URL directamente: el
  // fetch ocurre en el servidor y el resultado llega al cliente vía el mismo
  // WebSocket/push que ya usa bunMain() para bun{}.

  private parseLoadServer(): UINode & { type: 'LoadServerDef' } {
    const line = this.cur.peek().line;
    this.cur.advance(); // consume 'load_server'
    this.cur.skipNewlines();
    this.cur.expect('BRACE_L', "Expected '{' after load_server");
    const tokens = this.collectUntilClosingBrace();
    const eof: Token = { type: 'EOF', value: '', line: -1 };
    const innerParser = new Parser([...tokens, eof], this.knownFuncs, this.webFuncs);
    const body: Node[] = [];
    let s: Node | null;
    while ((s = innerParser.parseStatement()) !== null) body.push(s);
    return { type: 'LoadServerDef', body, line };
  }

  // server_push every 5s { ... }   — ejecutar en el servidor cada N segundos y
  // server_push every 1m { ... }     hacer push del resultado al cliente.
  // server_push on start { ... }   — ejecutar una sola vez al arrancar el servidor.
  // El cuerpo es Spork puro (igual que load_server). Las asignaciones a vars de
  // state{} se convierten automáticamente en push({ varName: valor }).
  private parseServerPush(): UINode & { type: 'ServerPushDef' } {
    const line = this.cur.peek().line;
    this.cur.advance(); // consume 'server_push'
    this.cur.skipNewlines();

    let mode: 'interval' | 'start' = 'start';
    let intervalMs = 5000;
    if (this.cur.check('IDENTIFIER') && this.cur.peek().value === 'every') {
      this.cur.advance(); // consume 'every'
      this.cur.skipNewlines();
      const numTok = this.cur.advance();
      let raw = numTok.value;
      if (this.cur.check('IDENTIFIER') && /^[smh]$/.test(this.cur.peek().value)) {
        raw += this.cur.advance().value;
      }
      const match = /^(\d+(?:\.\d+)?)\s*([smh])$/.exec(raw);
      if (match) {
        const n = parseFloat(match[1]);
        const unit = match[2];
        intervalMs = unit === 's' ? n * 1000 : unit === 'm' ? n * 60000 : n * 3600000;
      }
      mode = 'interval';
      this.cur.skipNewlines();
    } else if (this.cur.check('IDENTIFIER') && this.cur.peek().value === 'on') {
      this.cur.advance(); // consume 'on'
      this.cur.skipNewlines();
      this.cur.advance(); // consume 'start' (or any event name)
      mode = 'start';
      this.cur.skipNewlines();
    }

    this.cur.expect('BRACE_L', "Expected '{' after server_push");
    const tokens = this.collectUntilClosingBrace();
    const eof: Token = { type: 'EOF', value: '', line: -1 };
    const innerParser = new Parser([...tokens, eof], this.knownFuncs, this.webFuncs);
    const body: Node[] = [];
    let s: Node | null;
    while ((s = innerParser.parseStatement()) !== null) body.push(s);
    return { type: 'ServerPushDef', body, line, mode, intervalMs } as any;
  }

  private parseState(): UINode & { type: 'StateDef' } {
    const line = this.cur.peek().line;
    this.cur.advance(); // consume 'state'
    this.cur.skipNewlines();
    this.cur.expect('BRACE_L', "Expected '{' after state");

    const vars: StateVar[] = [];
    this.cur.skipNewlines();

    while (!this.cur.check('BRACE_R') && !this.cur.isAtEnd()) {
      this.cur.skipNewlines();
      if (this.cur.check('BRACE_R') || this.cur.isAtEnd()) break;

      if (!this.cur.check('IDENTIFIER')) { this.cur.advance(); continue; }

      const name = this.cur.advance().value;

      if (!this.cur.checkVal('=')) { this.cur.skipNewlines(); continue; }
      this.cur.advance(); // consume '='

      const valTokens: Token[] = [];
      let depth = 0;   // llaves anidadas del propio valor: `x = {}` / `x = { a: 1 }` no cierran el bloque state
      while (!this.cur.isAtEnd()) {
        if (depth === 0 && (this.cur.check('NEWLINE') || this.cur.check('BRACE_R'))) break;
        if (this.cur.check('BRACE_L')) depth++;
        else if (this.cur.check('BRACE_R')) depth--;
        valTokens.push(this.cur.advance());
      }
      this.cur.match('NEWLINE');

      if (valTokens.length === 0) continue;
      const value = this.parseSporkExpr(valTokens);

      const declaredNames = vars.map(v => v.name);
      const computed = declaredNames.some(n => this.tokenListRefs(valTokens, n));

      vars.push({ name, value, computed });
    }

    this.cur.expect('BRACE_R', "Expected '}' to close state");
    return { type: 'StateDef', vars, line };
  }

  private parseUIElement(): UINode & { type: 'UIElement' } {
    const line = this.cur.peek().line;
    const tag  = this.cur.advance().value;

    let id: string | undefined;
    if (this.cur.check('IDENTIFIER')) {
      const next = this.cur.peek();
      const afterNext = this.cur.peek(1);
      if (
        next.type === 'IDENTIFIER' &&
        !ALL_UI_TAGS.has(next.value) &&
        !/^[A-Z]/.test(next.value) &&
        afterNext.type === 'BRACE_L'  // ← solo si va seguido de bloque
      ) {
        id = this.cur.advance().value;
      }
    }

    if (this.cur.check('STRING')) {
      const strTok = this.cur.advance();
      const parsedStr = this.parseSporkExpr([strTok]);
      const textNode = { type: 'UIText', value: parsedStr } as unknown as Node;
      if (this.cur.check('BRACE_L')) {
        this.cur.expect('BRACE_L', `Expected '{' after ${tag} text`);
        const props:    UIProp[]  = [];
        const events:   UIProp[]  = [];
        const children: AnyNode[] = [textNode]; // el texto es el primer hijo
        this.cur.skipNewlines();
        while (!this.cur.check('BRACE_R') && !this.cur.isAtEnd()) {
          this.cur.skipNewlines();
          if (this.cur.check('BRACE_R')) break;
          const pt = this.cur.peek();
          if ((pt.type === 'IDENTIFIER' || (pt.type === 'KEYWORD' && pt.value === 'class')) && this.cur.peek(1).type === 'COLON') {
            const propName = this.cur.advance().value;
            this.cur.advance(); // consume ':'
            if (EVENT_PROPS.has(propName)) {
              const handler = this.parseHandlerValue();
              events.push({ name: propName, value: handler });
            } else if (propName === 'style' && this.cur.check('BRACE_L')) {
              const styleTokens = this.collectBalancedBraces();
              const styleNode   = this.parseSporkExpr(styleTokens);
              props.push({ name: 'style', value: styleNode });
            } else {
              const valTokens = this.collectUntilNewlineOrBrace();
              const valNode   = this.parseSporkExpr(valTokens);
              props.push({ name: propName, value: valNode });
            }
          } else {
            const child = this.parseUINode();
            if (child) children.push(child);
          }
          this.cur.skipNewlines();
        }
        this.cur.expect('BRACE_R', `Expected '}' to close ${tag}`);
        return { type: 'UIElement', tag, id, props, events, children: children as Node[], line };
      }
      return { type: 'UIElement', tag, id, props: [], events: [], children: [textNode], line };
    }

    if (!this.cur.check('BRACE_L')) {
      const exprTokens = this.collectUntilNewline();
      if (exprTokens.length > 0) {
        // `gap 1.5rem` / `gap 10px`: número + unidad (el parser de expresiones descartaría la unidad)
        const unitSize = (tag === 'gap' || tag === 'spacer') && exprTokens.length === 2 && exprTokens[0].type === 'NUMBER' && exprTokens[1].type === 'IDENTIFIER' && /^(px|rem|em|vh|vw|%|pt|ch)$/.test(exprTokens[1].value);
        const val = unitSize
          ? ({ type: 'Literal', value: exprTokens[0].value + exprTokens[1].value, line: exprTokens[0].line } as unknown as Node)
          : this.parseSporkExpr(exprTokens);
        const textNode = { type: 'UIText', value: val } as unknown as Node;
        return { type: 'UIElement', tag, id, props: [], events: [], children: [textNode], line };
      }
      return { type: 'UIElement', tag, id, props: [], events: [], children: [], line };
    }

    this.cur.expect('BRACE_L', `Expected '{' after ${tag}`);
    const props:    UIProp[] = [];
    const events:   UIProp[] = [];
    const children: AnyNode[]  = [];

    this.cur.skipNewlines();
    while (!this.cur.check('BRACE_R') && !this.cur.isAtEnd()) {
      this.cur.skipNewlines();
      if (this.cur.check('BRACE_R')) break;

      const t = this.cur.peek();

      if ((t.type === 'IDENTIFIER' || (t.type === 'KEYWORD' && t.value === 'class')) && this.cur.peek(1).type === 'COLON') {
        const propName = this.cur.advance().value;
        this.cur.advance(); // consume COLON ':'

        if (propName.startsWith('x_') || propName.startsWith('at_')) {
          const alpineName = propName.startsWith('x_')
            ? 'x-' + propName.slice(2).replace(/_/g, '-')
            : '@'  + propName.slice(3).replace(/_/g, '-');
          const valTokens = this.collectUntilNewlineOrBrace(true);
          const valNode   = this.parseSporkExpr(valTokens);
          props.push({ name: alpineName, value: valNode });
        } else if (EVENT_PROPS.has(propName)) {
          const handler = this.parseHandlerValue();
          events.push({ name: propName, value: handler });
        } else if (propName === 'style' && this.cur.check('BRACE_L')) {
          const styleTokens = this.collectBalancedBraces();
          const styleNode   = this.parseSporkExpr(styleTokens);
          props.push({ name: 'style', value: styleNode });
        } else if (propName === 'bind') {
          const bindTokens = this.collectUntilNewline();
          const bindNode   = this.parseSporkExpr(bindTokens);
          props.push({ name: 'bind', value: bindNode });
        } else {
          const valTokens = this.collectUntilNewlineOrBrace(true);
          const valNode   = this.parseSporkExpr(valTokens);
          props.push({ name: propName, value: valNode });
        }
      } else if (
        t.type === 'IDENTIFIER' &&
        this.cur.peek(1).type !== 'COLON' &&
        BOOL_UI_ATTRS.has(t.value)
      ) {
        this.cur.advance(); // consume el identificador
        props.push({ name: t.value, value: { type: 'Literal', value: 'true', line: t.line } as any });
      } else {
        const child = this.parseUINode();
        if (child) children.push(child);
      }

      this.cur.match('COMMA');
      this.cur.skipNewlines();
    }

    this.cur.expect('BRACE_R', `Expected '}' to close ${tag}`);
    return { type: 'UIElement', tag, id, props, events, children: children as Node[], line };
  }

  private parseUIText(): UINode & { type: 'UIText' } {
    const line = this.cur.peek().line;
    this.cur.advance(); // consume 'text'
    const tokens = this.collectUntilNewline();
    const value  = tokens.length > 0 ? this.parseSporkExpr(tokens) : { type: 'Literal', value: '""' } as Node;
    return { type: 'UIText', value, line };
  }

  private parseUIIf(): UINode & { type: 'UIIf' } {
    const line = this.cur.peek().line;
    this.cur.advance(); // consume 'if'

    const testTokens = this.collectUntilBrace();
    const test       = this.parseSporkExpr(testTokens);

    this.cur.expect('BRACE_L', "Expected '{' after if condition");
    const consequent = this.parseUIBody();

    let alternate: AnyNode[] | undefined;
    this.cur.skipNewlines();
    if (this.cur.checkKW('else')) {
      this.cur.advance();
      this.cur.skipNewlines();
      if (this.cur.checkKW('if')) {
        alternate = [this.parseUIIf() as unknown as AnyNode];
      } else {
        this.cur.expect('BRACE_L', "Expected '{' after else");
        alternate = this.parseUIBody();
      }
    }

    return { type: 'UIIf', test, consequent: consequent as Node[], alternate: alternate as Node[] | undefined, line };
  }

  private parseUIFor(): UINode & { type: 'UIFor' } {
    const line = this.cur.peek().line;
    this.cur.advance(); // consume 'for'

    const varName = this.cur.expect('IDENTIFIER', "Expected loop variable").value;
    this.cur.expectKW('in');

    const iterTokens = this.collectUntilBrace();
    const iterable   = this.parseSporkExpr(iterTokens);

    this.cur.expect('BRACE_L', "Expected '{' after for iterable");
    const body = this.parseUIBody();

    return { type: 'UIFor', var: varName, iterable, body: body as Node[], line };
  }

  private parseComponentCall(): UINode & { type: 'ComponentCall' } {
    const line = this.cur.peek().line;
    const name = this.cur.advance().value;
    const props: UIProp[] = [];
    const children: AnyNode[] = [];

    if (this.cur.check('BRACE_L')) {
      this.cur.advance();
      this.cur.skipNewlines();
      while (!this.cur.check('BRACE_R') && !this.cur.isAtEnd()) {
        this.cur.skipNewlines();
        if (this.cur.check('BRACE_R')) break;
        const pt = this.cur.peek();
        if (pt.type === 'IDENTIFIER' && this.cur.peek(1).type === 'COLON') {
          // `nombre: valor` → prop del componente
          const propName = this.cur.advance().value;
          this.cur.advance(); // consume ':'
          const valTokens = this.collectUntilNewlineOrBrace();
          const value     = this.parseSporkExpr(valTokens);
          props.push({ name: propName, value });
        } else {
          // cualquier otra cosa es un hijo (elemento, if, for, otro componente…): va donde el componente pone `slot`
          const posBefore = (this.cur as any).pos;
          const child = this.parseUINode();
          if (child) children.push(child);
          if ((this.cur as any).pos === posBefore) this.cur.advance();   // seguridad: no quedarse parado
        }
        this.cur.match('COMMA');
        this.cur.skipNewlines();
      }
      this.cur.expect('BRACE_R', "Expected '}' to close component call");
    }

    return { type: 'ComponentCall', name, props, children: children as Node[], line };
  }

  private parseSketch(): UINode & { type: 'SketchDef' } {
    const line = this.cur.peek().line;
    this.cur.advance(); // consume 'sketch'
    this.cur.skipNewlines();
    this.cur.expect('BRACE_L', "Expected '{' after 'sketch'");
    this.cur.skipNewlines();

    let use: string | undefined;
    const body: Node[] = [];

    if (this.cur.checkIdent('use')) {
      this.cur.advance(); // consume 'use'
      const sep = this.cur.peek();
      if (sep && (sep.value === ':' || sep.value === '=')) {
        this.cur.advance();
      }
      this.cur.skipNewlines();
      const strTok = this.cur.advance();
      use = strTok.value.replace(/^["']|["']$/g, '');
      this.cur.skipNewlines();
    } else {
        while (!this.cur.check('BRACE_R') && !this.cur.isAtEnd()) {
        this.cur.skipNewlines();
        if (this.cur.check('BRACE_R')) break;
        const stmt = this.parseSporkLine();
        if (stmt) body.push(stmt);
        this.cur.skipNewlines();
      }
    }

    this.cur.expect('BRACE_R', "Expected '}' to close 'sketch'");
    return { type: 'SketchDef', use, body, line };
  }

  private parseHandlerValue(): Node {
    this.cur.skipNewlines();

      const parseBodyStmts = (tokens: Token[], line: number): Node => {
      if (tokens.length === 0) return { type: 'Block', params: [], body: [], line } as any;
      const eof: Token = { type: 'EOF', value: '', line: -1 };
      const innerParser = new Parser([...tokens, eof], this.knownFuncs, this.webFuncs);
      const stmts: Node[] = [];
      let s: Node | null;
      while ((s = innerParser.parseStatement()) !== null) stmts.push(s);
      if (stmts.length === 0) return { type: 'Literal', value: 'null', line } as any;
      if (stmts.length === 1) return stmts[0];
      return { type: 'Block', params: [], body: stmts, line } as any;
    };

    if (this.cur.check('BRACE_L')) {
      const line = this.cur.peek().line;
      this.cur.advance();
      const tokens = this.collectUntilClosingBrace();
      return { type: 'Lambda', params: [], body:
        (() => { const n = parseBodyStmts(tokens, line); return (n as any).type === 'Block' ? (n as any).body : [n]; })(),
        line } as any;
    }

    if (this.cur.check('ARROW')) {
      const arrowTok = this.cur.advance(); // consume ->
      this.cur.skipNewlines();
      if (this.cur.check('BRACE_L')) {
        this.cur.advance(); // consume {
        const tokens = this.collectUntilClosingBrace();
        return { type: 'Lambda', params: [], body:
          (() => { const n = parseBodyStmts(tokens, arrowTok.line); return (n as any).type === 'Block' ? (n as any).body : [n]; })(),
          line: arrowTok.line } as any;
      }
      const exprToks = this.collectUntilNewline();
      return this.parseSporkExpr([
        { type: 'ARROW', value: '->', line: arrowTok.line },
        ...exprToks,
      ]);
    }

    const parts: Node[] = [];
    while (!this.cur.isAtEnd() && !this.cur.check('BRACE_R')) {
      this.cur.skipNewlines();
      if (this.cur.isAtEnd() || this.cur.check('BRACE_R')) break;
      const tok  = this.cur.peek();
      const tok2 = this.cur.peek(1);
      if (tok?.type === 'IDENTIFIER' && tok2?.type === 'COLON') break;
      if (tok?.type === 'KEYWORD'    && tok2?.type === 'COLON') break;
      const lineTokens = this.collectUntilNewline();
      if (lineTokens.length === 0) break;
      parts.push(this.parseSporkExpr(lineTokens));
    }
    if (parts.length === 0) return { type: 'Literal', value: 'null', line: -1 } as any;
    if (parts.length === 1) return parts[0];
    return { type: 'Block', params: [], body: parts, line: (parts[0] as any).line ?? -1 } as any;
  }

  private parseSporkLine(): Node | null {
    const tokens = this.collectUntilNewline();
    if (tokens.length === 0) return null;
    return this.parseSporkExpr(tokens);
  }

  private collectUntilNewline(): Token[] {
    const tokens: Token[] = [];
    let depth = 0;
    while (!this.cur.isAtEnd()) {
      const next = this.cur.peek();
      // Los cortes de abajo (newline, cierre de llave del widget contenedor,
      // "nueva prop en la misma línea") solo tienen sentido a profundidad 0
      // — si ya abrimos un [ o { como parte de ESTA misma expresión (ej. un
      // hash literal dentro de un array: "mapa = [{ x: 0, y: 320 }, ...]"),
      // el "x:"/"y:" de adentro no es una prop nueva de un widget, y el '}'
      // que cierra ESE hash no es el cierre del widget contenedor — sin este
      // chequeo, cada clave del hash cortaba la recolección por separado, y
      // el array multilínea nunca se juntaba en una sola expresión.
      if (depth === 0) {
        if (next.type === 'NEWLINE') break;
        if (next.type === 'BRACE_R') break;
        if ((next.type === 'IDENTIFIER' || (next.type === 'KEYWORD' && next.value === 'class')) && this.cur.peek(1).type === 'COLON' && tokens.length > 0) break;
      }
      const t = this.cur.advance();
      if (t.type === 'BRACE_L' || t.type === 'BRACKET_L') depth++;
      else if (t.type === 'BRACE_R' || t.type === 'BRACKET_R') depth--;
      tokens.push(t);
    }
    this.cur.match('NEWLINE');
    return tokens;
  }

  private collectUntilNewlineOrBrace(stopAtComma = false): Token[] {
    const tokens: Token[] = [];
    let depth = 0;
    let pdepth = 0;
    while (!this.cur.isAtEnd()) {
      const next = this.cur.peek();
      if (depth === 0) {
        if (stopAtComma && pdepth === 0 && next.type === 'COMMA') break;
        if (next.type === 'NEWLINE') break;
        if (next.type === 'BRACE_R') break;
        if (next.type === 'BRACE_L') break;
        if ((next.type === 'IDENTIFIER' || (next.type === 'KEYWORD' && next.value === 'class')) && this.cur.peek(1).type === 'COLON' && tokens.length > 0) break;
      }
      const t = this.cur.advance();
      if (t.type === 'BRACE_L' || t.type === 'BRACKET_L') depth++;
      else if (t.type === 'BRACE_R' || t.type === 'BRACKET_R') depth--;
      else if (t.type === 'LPAREN') pdepth++;
      else if (t.type === 'RPAREN') pdepth--;
      tokens.push(t);
    }
    if (stopAtComma && this.cur.check('COMMA')) this.cur.advance();
    this.cur.match('NEWLINE');
    return tokens;
  }

  private collectUntilBrace(): Token[] {
    const tokens: Token[] = [];
    while (!this.cur.check('BRACE_L') && !this.cur.isAtEnd()) {
      if (this.cur.check('NEWLINE')) { this.cur.advance(); continue; }
      tokens.push(this.cur.advance());
    }
    return tokens;
  }

  private collectBalancedBraces(): Token[] {
      const tokens: Token[] = [];
    let depth = 0;
    while (!this.cur.isAtEnd()) {
      const t = this.cur.advance();
      tokens.push(t);
      if (t.type === 'BRACE_L') depth++;
      else if (t.type === 'BRACE_R') { depth--; if (depth === 0) break; }
    }
    return tokens;
  }

  private collectUntilClosingBrace(): Token[] {
    const tokens: Token[] = [];
    let depth = 1;
    while (!this.cur.isAtEnd() && depth > 0) {
      const t = this.cur.advance();
      if (t.type === 'BRACE_L') depth++;
      else if (t.type === 'BRACE_R') { depth--; if (depth === 0) break; }
      tokens.push(t);
    }
    return tokens;
  }

  private stripQuotes(s: string): string {
    return s.replace(/^["']|["']$/g, '');
  }

  private tokenListRefs(tokens: Token[], name: string): boolean {
    return tokens.some(t => t.type === 'IDENTIFIER' && t.value === name);
  }
}
