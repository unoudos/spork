// jsmin.ts — minificador de espacios para el JS que genera Spork (sin dependencias: funciona en Bun y en el WebView).
// Quita comentarios, sangrías, líneas vacías y espacios innecesarios. NO renombra ni reordena nada, y conserva los saltos
// de línea que podrían importar por la inserción automática de «;» (solo los quita tras { ; , ( [ y antes de } ) ]).
// Entiende cadenas '…' "…", plantillas `…${…}…` (anidadas) y expresiones regulares /…/flags.
// Si algo no cuadra (cadena sin cerrar, etc.) devuelve el código original.

const WORD = /[A-Za-z0-9_$\u0080-￿\\]/;
// tras estas palabras, una «/» empieza una regex (no es una división)
const REGEX_AFTER_WORD = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
// tras estos signos, una «/» empieza una regex
const REGEX_AFTER_PUNCT = '(,=:[!&|?{};+-*%<>~^';

export function minifyJs(src: string): string {
  try {
    const out = new JsMin(src).run();
    return out.length < src.length ? out : src;
  } catch {
    return src;
  }
}

class JsMin {
  private i = 0;
  private o: string[] = [];
  private last = '';          // último carácter escrito
  private lastWord = '';      // última palabra escrita (para decidir regex / división)
  private lastKind: 'none' | 'word' | 'punct' | 'value' = 'none';
  private pendSpace = false;
  private pendNl = false;
  constructor(private s: string) {}

  run(): string {
    this.code(false);
    if (this.i < this.s.length) throw new Error('jsmin: «}» de más');
    return this.o.join('');
  }

  private put(t: string, kind: 'word' | 'punct' | 'value') {
    const c = t[0];
    if (this.pendNl && this.o.length) {
      if (!'{;,(['.includes(this.last) && !'})]'.includes(c)) this.emit('\n');
      else if (this.needSpace(c)) this.emit(' ');
    } else if (this.pendSpace && this.o.length && this.needSpace(c)) this.emit(' ');
    this.pendSpace = this.pendNl = false;
    this.emit(t);
    this.lastKind = kind;
    this.lastWord = kind === 'word' ? t : '';
  }
  private emit(t: string) { this.o.push(t); this.last = t[t.length - 1]; }
  private needSpace(next: string): boolean {
    const a = this.last;
    if (WORD.test(a) && WORD.test(next)) return true;
    if ((a === '+' || a === '-') && (next === a)) return true;         // a + +b, a - -b
    if (/[0-9]/.test(a) && next === '.') return true;                    // 1 .toFixed
    return false;
  }
  private regexAllowed(): boolean {
    if (this.lastKind === 'none') return true;
    if (this.lastKind === 'word') return REGEX_AFTER_WORD.has(this.lastWord);
    if (this.lastKind === 'punct') return REGEX_AFTER_PUNCT.includes(this.last);
    return false;   // tras un valor (número, cadena, ) o ]) es una división
  }

  /** Código normal. Con `inTemplate`, termina en la «}» que cierra un ${…} (y la consume). */
  private code(inTemplate: boolean) {
    const s = this.s;
    let depth = 0;
    while (this.i < s.length) {
      const c = s[this.i];
      const n = s[this.i + 1];
      if (c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === '\v' || c === ' ' || c === '﻿') { this.pendSpace = true; this.i++; continue; }
      if (c === '\n' || c === ' ' || c === ' ') { this.pendNl = true; this.i++; continue; }
      if (c === '/' && n === '/') {                                      // comentario de línea
        const e = s.indexOf('\n', this.i);
        this.i = e < 0 ? s.length : e;
        continue;
      }
      if (c === '/' && n === '*') {                                      // comentario de bloque
        const e = s.indexOf('*/', this.i + 2);
        if (e < 0) throw new Error('jsmin: comentario sin cerrar');
        if (s.slice(this.i, e).includes('\n')) this.pendNl = true; else this.pendSpace = true;
        this.i = e + 2;
        continue;
      }
      if (c === '"' || c === "'") { this.put(this.str(c), 'value'); continue; }
      if (c === '`') { this.template(); continue; }
      if (c === '/' && this.regexAllowed()) { this.put(this.regex(), 'value'); continue; }
      if (WORD.test(c)) {
        let j = this.i + 1;
        while (j < s.length && WORD.test(s[j])) j++;
        // números con exponente o decimales: 1e-5, 1.5 (el «.» y el «-» no son WORD)
        if (/[0-9]/.test(c)) {
          while (j < s.length && (/[0-9A-Za-z_.]/.test(s[j]) || ((s[j] === '-' || s[j] === '+') && /[eE]/.test(s[j - 1]) && !/^0[xX]/.test(s.slice(this.i, j))))) j++;
          this.put(s.slice(this.i, j), 'value');
        } else {
          const w = s.slice(this.i, j);
          // palabra clave tras la que va una regex (return /x/) → 'word'; cualquier otro nombre es un valor («a / b» divide)
          this.put(w, REGEX_AFTER_WORD.has(w) ? 'word' : 'value');
        }
        this.i = j;
        continue;
      }
      if (c === '.' && /[0-9]/.test(n ?? '')) {                          // .5
        let j = this.i + 1;
        while (j < s.length && /[0-9A-Za-z_]/.test(s[j])) j++;
        this.put(s.slice(this.i, j), 'value');
        this.i = j;
        continue;
      }
      if (inTemplate) {
        if (c === '{') depth++;
        else if (c === '}') {
          if (depth === 0) { this.i++; this.pendSpace = this.pendNl = false; return; }
          depth--;
        }
      }
      this.put(c, c === ')' || c === ']' || c === '}' ? 'value' : 'punct');
      if (c === '}') this.lastKind = 'punct';   // tras «}» suele empezar una sentencia: «} /re/.test(x)» es regex
      this.i++;
    }
    if (inTemplate) throw new Error('jsmin: ${ sin cerrar');
  }

  private str(q: string): string {
    const s = this.s;
    let j = this.i + 1;
    while (j < s.length && s[j] !== q) {
      if (s[j] === '\\') j++;
      else if (s[j] === '\n') throw new Error('jsmin: cadena sin cerrar');
      j++;
    }
    if (j >= s.length) throw new Error('jsmin: cadena sin cerrar');
    const t = s.slice(this.i, j + 1);
    this.i = j + 1;
    return t;
  }

  private regex(): string {
    const s = this.s;
    let j = this.i + 1, cls = false;
    while (j < s.length) {
      const c = s[j];
      if (c === '\\') { j += 2; continue; }
      if (c === '\n') throw new Error('jsmin: regex sin cerrar');
      if (cls) { if (c === ']') cls = false; }
      else if (c === '[') cls = true;
      else if (c === '/') break;
      j++;
    }
    if (j >= s.length) throw new Error('jsmin: regex sin cerrar');
    j++;
    while (j < s.length && /[a-z]/i.test(s[j])) j++;                    // flags
    const t = s.slice(this.i, j);
    this.i = j;
    return t;
  }

  /** `…${expr}…` — el texto se copia tal cual; las expresiones se minifican. */
  private template() {
    const s = this.s;
    this.put('`', 'value');
    this.i++;
    let start = this.i;
    while (this.i < s.length) {
      const c = s[this.i];
      if (c === '\\') { this.i += 2; continue; }
      if (c === '`') {
        this.emit(s.slice(start, this.i + 1));
        this.i++;
        this.lastKind = 'value'; this.lastWord = '';
        return;
      }
      if (c === '$' && s[this.i + 1] === '{') {
        this.emit(s.slice(start, this.i + 2));
        this.i += 2;
        this.lastKind = 'punct'; this.last = '{'; this.pendSpace = this.pendNl = false;
        this.code(true);
        this.emit('}');
        start = this.i;
        continue;
      }
      this.i++;
    }
    throw new Error('jsmin: plantilla sin cerrar');
  }
}
