// formatter.ts — Pretty-printer de Spork
// Reconstruye código Spork canónico desde el AST.
// Uso: spork fmt archivo.spk [--check] [--write]
//
// Reglas de formato:
//   - Indentación: 2 espacios
//   - Operadores binarios con espacios: a + b, x == y
//   - Llamadas sin espacio antes del paréntesis: foo(a, b)
//   - Línea en blanco antes de def/class/if/for/while si no es el primer nodo
//   - Línea en blanco después de def/class
//   - Arrays y hashes cortos en una línea, largos en multilínea (> 60 chars)
//   - Strings con comillas dobles siempre
//   - Bloques raw (bun{}, python{}) se preservan tal cual

import type { Node, ParamDef, TemplateSpan } from './node';

const INDENT = '  ';

// ── Punto de entrada ──────────────────────────────────────────────────────────

// ── Comentarios ───────────────────────────────────────────────────────────────
// El lexer los guarda aparte (ast.__comments__) y el parser marca `__sl` (línea de inicio) en cada sentencia. Antes de emitir una
// sentencia se sacan los comentarios anteriores a su línea (como líneas propias) y el de fin de línea de la suya (pegado al final de su 1ª línea).
type Cmt = { line: number; text: string; own: boolean };
let CM: Cmt[] = [];
let CI = 0;

function withComments(node: Node, depth: number, render: () => string): { before: string[]; text: string } {
  const sl = (node as any).__sl as number | undefined;
  const before: string[] = [];
  let trailing = '';
  if (sl !== undefined) {
    while (CI < CM.length && CM[CI].line < sl) before.push(INDENT.repeat(depth) + CM[CI++].text);
    while (CI < CM.length && CM[CI].line === sl && !CM[CI].own) trailing += ' ' + CM[CI++].text;
  }
  let text = render();
  if (trailing && text) text = text.replace(/\n|$/, trailing + '$&');
  return { before, text };
}

export function format(ast: Node): string {
  if (ast.type !== 'Program') return '';
  CM = ((ast as any).__comments__ ?? []) as Cmt[]; CI = 0;
  const lines: string[] = [];
  const body = (ast as any).body as Node[];

  for (let i = 0; i < body.length; i++) {
    const node = body[i];
    const prev  = body[i - 1];

    // Línea en blanco antes de bloques de alto nivel (excepto el primero)
    if (i > 0 && needsBlankBefore(node, prev)) lines.push('');

    const w = withComments(node, 0, () => fmtStmt(node, 0));
    lines.push(...w.before);
    if (w.text) lines.push(w.text);

    // Línea en blanco después de def/class
    if (node.type === 'FunctionDef' || node.type === 'AsyncFunctionDef') {
      lines.push('');
    }
  }

  while (CI < CM.length) lines.push(CM[CI++].text); // comentarios al final del archivo
  return lines.join('\n').trimEnd() + '\n';
}

// ── Decisión de línea en blanco ───────────────────────────────────────────────

function needsBlankBefore(node: Node, prev: Node | undefined): boolean {
  if (!prev) return false;
  const structural = new Set([
    'FunctionDef', 'AsyncFunctionDef',
    'IfStatement', 'WhileLoop', 'ForLoop',
    'BeginRescue', 'CaseStatement', 'StructDef',
  ]);
  return structural.has(node.type) || structural.has(prev?.type ?? '');
}

// ── Statements ────────────────────────────────────────────────────────────────

function fmtStmt(node: Node, depth: number): string {
  const ind = INDENT.repeat(depth);
  const n   = node as any;

  switch (node.type) {

    case 'Import': {
      if (n.names?.length) return `${ind}import { ${n.names.join(', ')} } from "${n.path}"`;
      if (n.alias)         return `${ind}import "${n.path}" as ${n.alias}`;
      return `${ind}import "${n.path}"`;
    }

    case 'Assign':
      return `${ind}${n.name} = ${fmtExpr(n.value, depth)}`;

    case 'TypedAssign':
      return `${ind}${n.name}: ${n.typeName} = ${fmtExpr(n.value, depth)}`;

    case 'CompoundAssign':
      return `${ind}${n.name} ${n.op} ${fmtExpr(n.value, depth)}`;

    case 'SelfAssign':
      return `${ind}self.${n.attr} = ${fmtExpr(n.value, depth)}`;

    case 'PropAssign' as any:
      return `${ind}${fmtExpr(n.object, depth)}.${n.prop} = ${fmtExpr(n.value, depth)}`;

    case 'DestructureAssign':
      return `${ind}${n.names.join(', ')} = ${fmtExpr(n.value, depth)}`;

    case 'IndexAssign':
      return `${ind}${fmtExpr(n.object, depth)}[${fmtExpr(n.key, depth)}] = ${fmtExpr(n.value, depth)}`;

    // ── Return — crítico: sin este case caía al default→fmtExpr→'' ────────────
    case 'Return' as any:
      return n.value
        ? `${ind}return ${fmtExpr(n.value, depth)}`
        : `${ind}return`;

    case 'Break' as any:
      return `${ind}break`;

    case 'Continue' as any:
      return `${ind}continue`;

    case 'Yield' as any:
      return n.value
        ? `${ind}yield ${fmtExpr(n.value, depth)}`
        : `${ind}yield`;

    case 'FunctionDef':
    case 'AsyncFunctionDef': {
      const async_ = node.type === 'AsyncFunctionDef' ? 'async ' : '';
      const params  = fmtParams(n.params);
      const body    = fmtBody(n.body ?? [], depth + 1);
      return `${ind}${async_}def ${n.name}(${params}) {\n${body}\n${ind}}`;
    }


    case 'StructDef': {
      const fields = n.fields.map((f: any) => `${INDENT.repeat(depth + 1)}${f.name}: ${f.typeName}`).join('\n');
      return `${ind}struct ${n.name} {\n${fields}\n${ind}}`;
    }

    case 'IfStatement': {
      // Guard: consequent puede ser undefined en if sin cuerpo (edge case parser)
      let s = `${ind}if ${fmtExpr(n.test, depth)} {\n${fmtBody(n.consequent ?? [], depth + 1)}\n${ind}}`;
      if (n.alternate?.length) {
        s += ` else {\n${fmtBody(n.alternate, depth + 1)}\n${ind}}`;
      }
      return s;
    }

    case 'WhileLoop':
      return `${ind}while ${fmtExpr(n.test, depth)} {\n${fmtBody(n.body ?? [], depth + 1)}\n${ind}}`;

    case 'ForLoop':
      return `${ind}for ${n.var} in ${fmtExpr(n.iterable, depth)} {\n${fmtBody(n.body ?? [], depth + 1)}\n${ind}}`;

    case 'BeginRescue': {
      let s = `${ind}try {\n${fmtBody(n.body ?? [], depth + 1)}\n${ind}}`;
      const rescueVar  = n.rescueVar  ? ` ${n.rescueVar}`  : '';
      const rescueType = n.rescueType ? ` ${n.rescueType}`    : '';
      s += ` except${rescueType}${rescueVar} {\n${fmtBody(n.rescue ?? [], depth + 1)}\n${ind}}`;
      if (n.ensure?.length) s += ` finally {\n${fmtBody(n.ensure, depth + 1)}\n${ind}}`;
      return s;
    }

    case 'CaseStatement': {
      let s = `${ind}case ${fmtExpr(n.subject, depth)} {`;
      for (const when of n.whens ?? []) {
        const ranges = (when.ranges as Node[]).map((r: Node) => fmtExpr(r, depth)).join(', ');
        s += `\n${ind}  when ${ranges} {\n${fmtBody(when.body ?? [], depth + 2)}\n${ind}  }`;
      }
      if (n.otherwise?.length) s += `\n${ind}  else {\n${fmtBody(n.otherwise, depth + 2)}\n${ind}  }`;
      return s + `\n${ind}}`;
    }

    case 'RawBun':
      return `${ind}bun {\n${n.code}\n${ind}}`;

    case 'RawPython' as any:
      return `${ind}python {\n${n.code}\n${ind}}`;


    case 'RawHtml':
      return `${ind}html {\n${n.code}\n${ind}}`;

    case 'TargetBlock' as any: {
      const body = fmtBody(n.body ?? [], depth + 1);
      return `${ind}@if target == "${n.target}" {\n${body}\n${ind}}`;
    }

    // Expresiones usadas como statement
    default:
      return `${ind}${fmtExpr(node, depth)}`;
  }
}

// ── Cuerpo de bloque ──────────────────────────────────────────────────────────

function fmtBody(stmts: Node[], depth: number): string {
  if (!stmts?.length) return '';
  const lines: string[] = [];
  for (let i = 0; i < stmts.length; i++) {
    const node = stmts[i];
    const prev = stmts[i - 1];
    if (i > 0 && needsBlankBefore(node, prev)) lines.push('');
    const w = withComments(node, depth, () => fmtStmt(node, depth));
    lines.push(...w.before);
    if (w.text) lines.push(w.text);
  }
  return lines.join('\n');
}

// ── Parámetros de función ─────────────────────────────────────────────────────

function fmtParams(params: ParamDef[], depth = 0): string {
  if (!params?.length) return '';
  return params.map(p => {
    const splat = p.splat ? '*' : '';
    const def   = p.defaultValue ? ` = ${fmtExpr(p.defaultValue, depth)}` : '';
    return `${splat}${p.name}${def}`;
  }).join(', ');
}

// ── Expresiones ───────────────────────────────────────────────────────────────

function fmtExpr(node: Node, depth = 0): string {
  const n = node as any;

  switch (node.type) {

    case 'Literal': {
      if (n.value === null)      return 'null';
      if (n.value === undefined) return 'nil';
      if (typeof n.value === 'boolean') return String(n.value);
      if (typeof n.value === 'number')  return String(n.value);
      if (typeof n.value === 'bigint')  return `${n.value}n`;
      if (typeof n.value === 'string') {
        if (n.value === 'true' || n.value === 'false') return n.value;
        if (n.value === 'nil' || n.value === 'null' || n.value === 'None' || n.value === '$null') return 'null';
        if (/^-?\d+n$/.test(n.value))                        return n.value;
        if (/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(n.value)) return n.value;
        if (/^0x[0-9a-fA-F]+$/i.test(n.value))              return n.value;
        if (/^0b[01]+$/i.test(n.value))                     return n.value;
        // If value already has surrounding quotes, strip them and re-emit as-is
        if ((n.value.startsWith('"') && n.value.endsWith('"')) ||
            (n.value.startsWith("'") && n.value.endsWith("'"))) {
          const inner = n.value.slice(1, -1);
          return '"' + inner + '"';
        }
        return '"' + n.value.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
      }
      return String(n.value);
    }

    case 'Identifier':
      return n.name;

    case 'InterpolatedString': {
      const content = (n.spans as TemplateSpan[]).map(s =>
        s.kind === 'text' ? s.raw : `#{${fmtExpr(s.node, depth)}}`
      ).join('');
      return `"${content}"`;
    }

    case 'BinaryOp': {
      const lStr = (n.left as any).type === 'BinaryOp'  ? `(${fmtExpr(n.left, depth)})`  : fmtExpr(n.left, depth);
      const rStr = (n.right as any).type === 'BinaryOp' ? `(${fmtExpr(n.right, depth)})` : fmtExpr(n.right, depth);
      return `${lStr} ${n.op} ${rStr}`;
    }

    case 'UnaryOp':
      return `${n.op}${fmtExpr(n.argument, depth)}`;

    case 'PostfixOp':
      return `${fmtExpr(n.argument, depth)}${n.op}`;

    case 'PrefixIncDec':
      return `${n.op}${fmtExpr(n.argument, depth)}`;

    case 'Ternary':
      return `${fmtExpr(n.test, depth)} ? ${fmtExpr(n.consequent, depth)} : ${fmtExpr(n.alternate, depth)}`;

    case 'RangeOp':
      return `${fmtExpr(n.from, depth)}${n.op}${fmtExpr(n.to, depth)}`;

    case 'Pipe':
      return `${fmtExpr(n.left, depth)} | ${fmtExpr(n.right, depth)}`;

    case 'Await':
      return `await ${fmtExpr(n.argument, depth)}`;

    case 'Call': {
      const args = (n.args as Node[]).map(a => fmtExpr(a, depth)).join(', ');
      if (n.isMethod && n.object) return `${fmtExpr(n.object, depth)}.${n.name}(${args})`;
      return `${n.name}(${args})`;
    }

    case 'NewInstance': {
      const args = (n.args as Node[]).map(a => fmtExpr(a, depth)).join(', ');
      return `${n.className}(${args})`;
    }

    case 'PropAccess':
      return `${fmtExpr(n.object, depth)}.${n.prop}`;

    case 'IndexAccess':
      return `${fmtExpr(n.object, depth)}[${fmtExpr(n.key, depth)}]`;

    case 'SliceAccess': {
      const from = n.from ? fmtExpr(n.from, depth) : '';
      const to   = n.to   ? fmtExpr(n.to,   depth) : '';
      const step = n.step ? `:${fmtExpr(n.step, depth)}` : '';
      return `${fmtExpr(n.object, depth)}[${from}:${to}${step}]`;
    }

    case 'ArrayLiteral': {
      const elems = (n.elements as Node[]).map(e => {
        const en = e as any;
        return en.type === 'Spread' ? `...${fmtExpr(en.argument, depth)}` : fmtExpr(e, depth);
      });
      const inline = `[${elems.join(', ')}]`;
      if (inline.length <= 60) return inline;
      const pad = INDENT.repeat(depth + 1);
      const closePad = INDENT.repeat(depth);
      return `[\n${elems.map(e => `${pad}${e}`).join(',\n')}\n${closePad}]`;
    }

    case 'TupleLiteral': {
      const elems = (n.elements as Node[]).map(e => fmtExpr(e, depth));
      return `(${elems.join(', ')})`;
    }

    case 'HashLiteral': {
      // fmtExpr(k) puede devolver '' si la clave es un nodo inesperado;
      // filtramos pares con clave vacía para no generar ": valor" roto.
      const pairs = (n.pairs as [Node, Node][])
        .map(([k, v]) => {
          const fk = fmtExpr(k, depth);
          return fk ? `${fk}: ${fmtExpr(v, depth)}` : null;
        })
        .filter((p): p is string => p !== null);
      const inline = `{ ${pairs.join(', ')} }`;
      if (inline.length <= 60) return inline;
      const pad = INDENT.repeat(depth + 1);
      const closePad = INDENT.repeat(depth);
      return `{\n${pairs.map(p => `${pad}${p}`).join(',\n')}\n${closePad}}`;
    }

    case 'Block': {
      const params = n.params?.length ? `|${n.params.join(', ')}| ` : '';
      if ((n.body ?? []).length === 1) {
        return `{ ${params}${fmtExpr(n.body[0], depth)} }`;
      }
      const body = fmtBody(n.body ?? [], depth + 1);
      return `{ ${params}\n${body}\n${INDENT.repeat(depth)}}`;
    }

    case 'Lambda': {
      const params = fmtParams(n.params);
      if ((n.body ?? []).length === 1) {
        return `->(${params}) { ${fmtExpr(n.body[0], depth)} }`;
      }
      const body = fmtBody(n.body ?? [], depth + 1);
      return `->(${params}) {\n${body}\n${INDENT.repeat(depth)}}`;
    }

    case 'Assign':
      return `${n.name} = ${fmtExpr(n.value, depth)}`;

    case 'CompoundAssign':
      return `${n.name} ${n.op} ${fmtExpr(n.value, depth)}`;

    case 'TypedAssign':
      return `${n.name}: ${n.typeName} = ${fmtExpr(n.value, depth)}`;

    case 'SelfAssign':
      return `self.${n.attr} = ${fmtExpr(n.value, depth)}`;

    case 'PropAssign' as any:
      return `${fmtExpr(n.object, depth)}.${n.prop} = ${fmtExpr(n.value, depth)}`;

    case 'DestructureAssign':
      return `${(n.names as string[]).join(', ')} = ${fmtExpr(n.value, depth)}`;

    case 'IndexAssign':
      return `${fmtExpr(n.object, depth)}[${fmtExpr(n.key, depth)}] = ${fmtExpr(n.value, depth)}`;

    case 'ListComp' as any: {
      const cond = n.cond ? ` if ${fmtExpr(n.cond, depth)}` : '';
      const vars = n.extraVars?.length ? `${n.var}, ${n.extraVars.join(', ')}` : n.var;
      return `[${fmtExpr(n.expr, depth)} for ${vars} in ${fmtExpr(n.iterable, depth)}${cond}]`;
    }

    case 'DictComp' as any: {
      const cond = n.cond ? ` if ${fmtExpr(n.cond, depth)}` : '';
      return `{${fmtExpr(n.key, depth)}: ${fmtExpr(n.value, depth)} for ${n.var} in ${fmtExpr(n.iterable, depth)}${cond}}`;
    }

    case 'Spread' as any:
      return `...${fmtExpr(n.argument, depth)}`;

    case 'KwargsSpread' as any:
      return `**${fmtExpr(n.argument, depth)}`;

    case 'Return' as any:
      return n.value ? `return ${fmtExpr(n.value, depth)}` : 'return';

    case 'Await':
      return `await ${fmtExpr(n.argument, depth)}`;

    default:
      // Fallback: devolver vacío — no debería ocurrir con código Spork válido
      return '';
  }
}

// ── API para spork fmt ────────────────────────────────────────────────────────

export function formatSource(source: string, ast: Node): {
  formatted: string;
  changed: boolean;
} {
  const formatted = format(ast);
  const changed   = formatted !== source;
  return { formatted, changed };
}
