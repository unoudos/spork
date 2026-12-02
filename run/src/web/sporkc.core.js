var SporkCore=(()=>{var __defProp=Object.defineProperty;var __getOwnPropDesc=Object.getOwnPropertyDescriptor;var __getOwnPropNames=Object.getOwnPropertyNames;var __hasOwnProp=Object.prototype.hasOwnProperty;var __export=(target,all)=>{for(var name in all)__defProp(target,name,{get:all[name],enumerable:!0})},__copyProps=(to,from,except,desc)=>{if(from&&typeof from=="object"||typeof from=="function")for(let key of __getOwnPropNames(from))!__hasOwnProp.call(to,key)&&key!==except&&__defProp(to,key,{get:()=>from[key],enumerable:!(desc=__getOwnPropDesc(from,key))||desc.enumerable});return to};var __toCommonJS=mod=>__copyProps(__defProp({},"__esModule",{value:!0}),mod);var entry_web_exports={};__export(entry_web_exports,{compileScript:()=>compileScript,compileVisual:()=>compileVisual,createCompiler:()=>createCompiler,detectTarget:()=>detectTarget,extractRawHtml:()=>extractRawHtml,formatSporkSource:()=>formatSporkSource,isVisual:()=>isVisual,load:()=>load,normalizeImports:()=>normalizeImports,parseMeta:()=>parseMeta,parseVisual:()=>parseVisual,withFavicon:()=>withFavicon});var spork_default=`/* Spork Core v4.0 - reactive micro-runtime by @uno_u_dos
 *
 * Directives:
 *   data-spork-text="expr"           \u2192 textContent reactivo
 *   data-spork-html="expr"           \u2192 innerHTML reactivo (se sanea por defecto, ver Spork.configure)
 *   data-spork-if="expr"             \u2192 muestra/oculta el elemento
 *   data-spork-style="{ prop: expr}" \u2192 estilos inline reactivos
 *   data-spork-class='{"cls":expr}'  \u2192 clases condicionales (JSON o literal JS)
 *   data-spork-attrs='{"attr":expr}' \u2192 atributos condicionales (JSON o literal JS)
 *   data-spork-bind="key"            \u2192 two-way binding (input/select/checkbox), admite rutas: "form.name"
 *   data-spork-on="click:expr"       \u2192 eventos (cualquier evento DOM); separa varios con ";"
 *   data-spork-ref="name"            \u2192 expone el elemento en state.$refs.name
 *   data-spork-for-src="expr"        \u2192 lista reactiva (necesita <template data-spork-for-template="id">)
 *   data-spork-for-var="varName"     \u2192 variable de iteraci\xF3n (por defecto "item")
 *   data-spork-for-key="expr"        \u2192 clave para reconciliar el DOM (recomendado)
 *
 * v4.0
 *   \xB7 SIN eval / new Function: las expresiones las ejecuta un int\xE9rprete propio \u2192 funciona con una CSP
 *     estricta (script-src 'self') y NO necesita 'unsafe-eval'.
 *   \xB7 Dependencias por binding: al cambiar una clave solo se reeval\xFAan los bindings que la leen.
 *   \xB7 data-spork-html se sanea por defecto (scripts, on*, javascript:).
 *   \xB7 Las expresiones son c\xF3digo del DESARROLLADOR: nunca metas texto de usuarios dentro de atributos data-spork-*.
 *     Est\xE1n bloqueados: constructor, __proto__, prototype, eval, Function.
 */
(function (global) {
  "use strict";

  /* \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
   *  1. INT\xC9RPRETE DE EXPRESIONES (tokenizer \u2192 parser \u2192 evaluador)
   * \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550 */

  var PUNCT = ["**=", "===", "!==", "...", "&&=", "||=", "??=", "=>", "==", "!=", "<=", ">=", "&&", "||", "??",
    "?.", "++", "--", "+=", "-=", "*=", "/=", "%=", "**", "+", "-", "*", "/", "%", "<", ">", "=", "!", "?", ":",
    ".", ",", ";", "(", ")", "[", "]", "{", "}"];
  var ASSIGN_OPS = { "=": 1, "+=": 1, "-=": 1, "*=": 1, "/=": 1, "%=": 1, "**=": 1, "&&=": 1, "||=": 1, "??=": 1 };
  var BIN_PREC = { "??": 1, "||": 2, "&&": 3, "==": 4, "!=": 4, "===": 4, "!==": 4,
    "<": 5, ">": 5, "<=": 5, ">=": 5, "in": 5, "instanceof": 5, "+": 6, "-": 6, "*": 7, "/": 7, "%": 7, "**": 8 };
  var BLOCKED = { "constructor": 1, "__proto__": 1, "prototype": 1, "eval": 1, "Function": 1,
    "__defineGetter__": 1, "__defineSetter__": 1, "__lookupGetter__": 1, "__lookupSetter__": 1 };
  var MUTATORS = { push: 1, pop: 1, shift: 1, unshift: 1, splice: 1, sort: 1, reverse: 1, fill: 1, copyWithin: 1, add: 1, delete: 1, set: 1, clear: 1, assign: 1 };
  var NUM_RE = /^(?:0[xX][0-9a-fA-F]+|(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?)/;
  var ID_RE = /^[A-Za-z_$\xC0-\uFFFF][\\w$\xC0-\uFFFF]*/;

  function SyntaxErr(msg, src) { var e = new Error("Spork: " + msg + " en \xAB" + src + "\xBB"); e.sporkSyntax = true; return e; }

  function tokenize(src) {
    var toks = [], i = 0, n = src.length, m;
    while (i < n) {
      var c = src[i];
      if (c === " " || c === "\\t" || c === "\\n" || c === "\\r") { i++; continue; }
      if (c === "'" || c === '"') {
        var q = c, s = ""; i++;
        while (i < n && src[i] !== q) {
          if (src[i] === "\\\\") {
            i++; var e = src[i];
            s += e === "n" ? "\\n" : e === "t" ? "\\t" : e === "r" ? "\\r" : e === "u" ? (function () { var h = src.substr(i + 1, 4); i += 4; return String.fromCharCode(parseInt(h, 16)); })() : e;
          } else s += src[i];
          i++;
        }
        if (i >= n) throw SyntaxErr("cadena sin cerrar", src);
        i++; toks.push({ t: "str", v: s }); continue;
      }
      if (c === "\`") {
        var parts = [], cur = ""; i++;
        while (i < n && src[i] !== "\`") {
          if (src[i] === "\\\\") { i++; cur += src[i] === "n" ? "\\n" : src[i]; i++; continue; }
          if (src[i] === "$" && src[i + 1] === "{") {
            var depth = 1, j = i + 2;
            while (j < n && depth) { if (src[j] === "{") depth++; else if (src[j] === "}") depth--; j++; }
            parts.push(cur); parts.push(src.slice(i + 2, j - 1)); cur = ""; i = j; continue;
          }
          cur += src[i++];
        }
        if (i >= n) throw SyntaxErr("plantilla sin cerrar", src);
        i++; parts.push(cur); toks.push({ t: "tpl", v: parts }); continue;
      }
      if ((c >= "0" && c <= "9") || (c === "." && src[i + 1] >= "0" && src[i + 1] <= "9")) {
        m = NUM_RE.exec(src.slice(i));
        toks.push({ t: "num", v: Number(m[0]) }); i += m[0].length; continue;
      }
      m = ID_RE.exec(src.slice(i));
      if (m) { toks.push({ t: "id", v: m[0] }); i += m[0].length; continue; }
      var hit = null;
      for (var k = 0; k < PUNCT.length; k++) {
        if (src.substr(i, PUNCT[k].length) === PUNCT[k]) { hit = PUNCT[k]; break; }
      }
      if (!hit) throw SyntaxErr("car\xE1cter inesperado \xAB" + c + "\xBB", src);
      if (hit === "?." && src[i + 2] >= "0" && src[i + 2] <= "9") hit = "?";   /* a?.5:1 */
      toks.push({ t: "p", v: hit }); i += hit.length;
    }
    toks.push({ t: "eof" });
    return toks;
  }

  function Parser(src) { this.src = src; this.toks = tokenize(src); this.i = 0; }
  var P = Parser.prototype;
  P.peek = function (o) { return this.toks[Math.min(this.i + (o || 0), this.toks.length - 1)]; };
  P.next = function () { return this.toks[this.i++]; };
  P.isP = function (v, o) { var t = this.peek(o); return t.t === "p" && t.v === v; };
  P.isId = function (v) { var t = this.peek(); return t.t === "id" && t.v === v; };
  P.eatP = function (v) { if (this.isP(v)) { this.i++; return true; } return false; };
  P.expectP = function (v) { if (!this.eatP(v)) throw SyntaxErr("se esperaba \xAB" + v + "\xBB", this.src); };
  P.expectEOF = function () { if (this.peek().t !== "eof") throw SyntaxErr("token inesperado", this.src); };

  P.parseStatements = function (endP) {
    var body = [];
    while (this.peek().t !== "eof" && !(endP && this.isP(endP))) {
      if (this.eatP(";")) continue;
      body.push(this.parseStatement());
      this.eatP(";");
    }
    return { type: "Seq", body: body };
  };
  P.parseStatement = function () {
    if (this.isId("if")) {
      this.next(); this.expectP("(");
      var test = this.parseExpression(); this.expectP(")");
      var cons = this.parseStatement(), alt = null;
      if (this.isP(";") && this.peek(1).t === "id" && this.peek(1).v === "else") this.next();
      if (this.isId("else")) { this.next(); alt = this.parseStatement(); }
      return { type: "If", test: test, cons: cons, alt: alt };
    }
    if (this.isP("{")) { this.next(); var b = this.parseStatements("}"); this.expectP("}"); return b; }
    if (this.isId("return")) {
      this.next();
      var arg = (this.isP(";") || this.isP("}") || this.peek().t === "eof") ? null : this.parseExpression();
      return { type: "Return", arg: arg };
    }
    return this.parseExpression();
  };

  P.parseExpression = function () { return this.parseAssignment(); };

  P.isArrowParen = function () {
    var depth = 0, j = this.i;
    for (; j < this.toks.length; j++) {
      var t = this.toks[j];
      if (t.t === "p" && t.v === "(") depth++;
      else if (t.t === "p" && t.v === ")") { depth--; if (!depth) break; }
      else if (t.t === "eof") return false;
    }
    var nx = this.toks[j + 1];
    return !!nx && nx.t === "p" && nx.v === "=>";
  };
  P.parseArrowBody = function (params) {
    this.expectP("=>");
    if (this.isP("{")) { this.next(); var b = this.parseStatements("}"); this.expectP("}"); return { type: "Arrow", params: params, body: b, block: true }; }
    return { type: "Arrow", params: params, body: this.parseAssignment(), block: false };
  };
  P.parseAssignment = function () {
    var t = this.peek();
    if (t.t === "id" && this.isP("=>", 1) && !BIN_PREC[t.v]) { this.next(); return this.parseArrowBody([t.v]); }
    if (t.t === "p" && t.v === "(" && this.isArrowParen()) {
      this.next(); var params = [];
      while (!this.isP(")")) { var id = this.next(); if (id.t !== "id") throw SyntaxErr("par\xE1metro inv\xE1lido", this.src); params.push(id.v); if (!this.eatP(",")) break; }
      this.expectP(")");
      return this.parseArrowBody(params);
    }
    var left = this.parseTernary();
    var op = this.peek();
    if (op.t === "p" && ASSIGN_OPS[op.v]) {
      if (left.type !== "Ident" && left.type !== "Member") throw SyntaxErr("asignaci\xF3n inv\xE1lida", this.src);
      this.next();
      return { type: "Assign", op: op.v, target: left, value: this.parseAssignment() };
    }
    return left;
  };
  P.parseTernary = function () {
    var test = this.parseBinary(1);
    if (this.eatP("?")) {
      var a = this.parseAssignment(); this.expectP(":");
      var b = this.parseAssignment();
      return { type: "Cond", test: test, a: a, b: b };
    }
    return test;
  };
  P.parseBinary = function (minPrec) {
    var left = this.parseUnary();
    for (;;) {
      var t = this.peek(), op = (t.t === "p" || (t.t === "id" && (t.v === "in" || t.v === "instanceof"))) ? t.v : null;
      var prec = op && BIN_PREC[op];
      if (!prec || prec < minPrec) break;
      this.next();
      var right = this.parseBinary(op === "**" ? prec : prec + 1);
      left = (op === "&&" || op === "||" || op === "??") ? { type: "Logical", op: op, l: left, r: right } : { type: "Binary", op: op, l: left, r: right };
    }
    return left;
  };
  P.parseUnary = function () {
    var t = this.peek();
    if (t.t === "p" && (t.v === "!" || t.v === "-" || t.v === "+")) { this.next(); return { type: "Unary", op: t.v, arg: this.parseUnary() }; }
    if (t.t === "id" && (t.v === "typeof" || t.v === "void")) { this.next(); return { type: "Unary", op: t.v, arg: this.parseUnary() }; }
    if (t.t === "p" && (t.v === "++" || t.v === "--")) {
      this.next(); var a = this.parseUnary();
      if (a.type !== "Ident" && a.type !== "Member") throw SyntaxErr("operando inv\xE1lido", this.src);
      return { type: "Update", op: t.v, prefix: true, target: a };
    }
    var e = this.parseCallMember();
    var nx = this.peek();
    if (nx.t === "p" && (nx.v === "++" || nx.v === "--") && (e.type === "Ident" || e.type === "Member")) {
      this.next(); return { type: "Update", op: nx.v, prefix: false, target: e };
    }
    return e;
  };
  P.parseArgs = function () {
    var args = [];
    this.expectP("(");
    while (!this.isP(")")) {
      if (this.eatP("...")) args.push({ type: "Spread", arg: this.parseAssignment() });
      else args.push(this.parseAssignment());
      if (!this.eatP(",")) break;
    }
    this.expectP(")");
    return args;
  };
  P.parseCallMember = function () {
    var e = this.parsePrimary(), optional = false;
    for (;;) {
      if (this.eatP(".")) {
        var id = this.next(); if (id.t !== "id") throw SyntaxErr("propiedad inv\xE1lida", this.src);
        e = { type: "Member", obj: e, prop: { type: "Lit", v: id.v }, opt: false };
      } else if (this.eatP("?.")) {
        optional = true;
        if (this.isP("(")) e = { type: "Call", callee: e, args: this.parseArgs(), opt: true };
        else if (this.eatP("[")) { var pr = this.parseExpression(); this.expectP("]"); e = { type: "Member", obj: e, prop: pr, opt: true }; }
        else { var id2 = this.next(); if (id2.t !== "id") throw SyntaxErr("propiedad inv\xE1lida", this.src); e = { type: "Member", obj: e, prop: { type: "Lit", v: id2.v }, opt: true }; }
      } else if (this.eatP("[")) {
        var pe = this.parseExpression(); this.expectP("]");
        e = { type: "Member", obj: e, prop: pe, opt: false };
      } else if (this.isP("(")) {
        e = { type: "Call", callee: e, args: this.parseArgs(), opt: false };
      } else break;
    }
    return optional ? { type: "Chain", expr: e } : e;
  };
  P.parsePrimary = function () {
    var t = this.next();
    if (t.t === "num" || t.t === "str") return { type: "Lit", v: t.v };
    if (t.t === "tpl") {
      var parts = t.v.map(function (p, idx) { return idx % 2 ? parseExpr(p) : { type: "Lit", v: p }; });
      return { type: "Tpl", parts: parts };
    }
    if (t.t === "id") {
      if (t.v === "true") return { type: "Lit", v: true };
      if (t.v === "false") return { type: "Lit", v: false };
      if (t.v === "null") return { type: "Lit", v: null };
      if (t.v === "undefined") return { type: "Lit", v: undefined };
      return { type: "Ident", name: t.v };
    }
    if (t.t === "p") {
      if (t.v === "(") { var e = this.parseExpression(); this.expectP(")"); return e; }
      if (t.v === "[") {
        var els = [];
        while (!this.isP("]")) {
          if (this.eatP("...")) els.push({ type: "Spread", arg: this.parseAssignment() });
          else els.push(this.parseAssignment());
          if (!this.eatP(",")) break;
        }
        this.expectP("]");
        return { type: "Arr", els: els };
      }
      if (t.v === "{") {
        var props = [];
        while (!this.isP("}")) {
          if (this.eatP("...")) { props.push({ spread: this.parseAssignment() }); }
          else {
            var kt = this.next(), key, computed = null;
            if (kt.t === "id" || kt.t === "str" || kt.t === "num") key = String(kt.v);
            else if (kt.t === "p" && kt.v === "[") { computed = this.parseExpression(); this.expectP("]"); }
            else throw SyntaxErr("clave de objeto inv\xE1lida", this.src);
            if (this.eatP(":")) props.push({ key: key, computed: computed, value: this.parseAssignment() });
            else if (kt.t === "id") props.push({ key: key, value: { type: "Ident", name: key } });
            else throw SyntaxErr("se esperaba \xAB:\xBB", this.src);
          }
          if (!this.eatP(",")) break;
        }
        this.expectP("}");
        return { type: "Obj", props: props };
      }
    }
    throw SyntaxErr("token inesperado", this.src);
  };

  var parseCache = new Map();
  function parseExpr(src) {
    var p = new Parser(src), n = p.parseExpression(); p.expectEOF(); return n;
  }
  function parse(src, stmt) {
    var key = (stmt ? "S:" : "E:") + src, hit = parseCache.get(key);
    if (hit) { if (hit.err) throw hit.err; return hit.ast; }
    try {
      var p = new Parser(src), ast;
      if (stmt) { ast = p.parseStatements(); p.expectEOF(); }
      else { ast = p.parseExpression(); p.expectEOF(); }
      parseCache.set(key, { ast: ast }); return ast;
    } catch (err) { parseCache.set(key, { err: err }); throw err; }
  }

  /* \u2500\u2500 Evaluador \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */

  var SC = {};                               /* se\xF1al de cortocircuito de ?. */
  function Ret(v) { this.v = v; }            /* se\xF1al de return */
  var tracker = null;                        /* Set donde se anotan las claves de estado le\xEDdas */
  var mutated = false;                       /* hubo asignaci\xF3n a miembros o llamadas (mutaci\xF3n in situ) */

  function guardKey(k) {
    if (typeof k === "string" && BLOCKED[k]) throw new Error("Spork: acceso bloqueado a \xAB" + k + "\xBB");
    return k;
  }

  /* Proxy "de lectura": anota las claves le\xEDdas (dependencias) y enruta escrituras por set() */
  var proxyCache = new WeakMap();
  function trackingState() {
    var raw = getState(), p = proxyCache.get(raw);
    if (!p) {
      p = new Proxy(raw, {
        get: function (t, k, r) { if (tracker && typeof k === "string") tracker.add(k); return Reflect.get(t, k, r); },
        set: function (t, k, v) { set(k, v); return true; }
      });
      proxyCache.set(raw, p);
    }
    return p;
  }

  function resolve(name, ctx) {
    if (BLOCKED[name]) throw new Error("Spork: acceso bloqueado a \xAB" + name + "\xBB");
    for (var i = 0; i < ctx.frames.length; i++) if (name in ctx.frames[i]) return { v: ctx.frames[i][name], th: undefined };
    if (ctx.extras && name in ctx.extras) return { v: ctx.extras[name], th: undefined };
    if (ctx.row && name in ctx.row) return { v: ctx.row[name], th: undefined };
    if (name in getState()) { var sp = trackingState(); return { v: sp[name], th: sp }; }
    if (name in global) return { v: global[name], th: undefined };
    return { v: undefined, th: undefined, missing: true };
  }

  function assignIdent(name, value, ctx) {
    guardKey(name);
    for (var i = 0; i < ctx.frames.length; i++) if (name in ctx.frames[i]) { ctx.frames[i][name] = value; return; }
    if (ctx.row && name in ctx.row) { ctx.row[name] = value; mutated = true; return; }
    if (name in getState() || !(name in global)) { set(name, value); return; }
    global[name] = value;
  }

  function applyOp(op, a, b) {
    switch (op) {
      case "+": return a + b; case "-": return a - b; case "*": return a * b; case "/": return a / b;
      case "%": return a % b; case "**": return Math.pow(a, b);
      case "==": return a == b; case "!=": return a != b; case "===": return a === b; case "!==": return a !== b; // eslint-disable-line eqeqeq
      case "<": return a < b; case ">": return a > b; case "<=": return a <= b; case ">=": return a >= b;
      case "in": return a in b; case "instanceof": return a instanceof b;
    }
    throw new Error("Spork: operador \xAB" + op + "\xBB no soportado");
  }

  function ev(n, ctx) {
    switch (n.type) {
      case "Lit": return n.v;
      case "Ident": return resolve(n.name, ctx).v;
      case "Tpl": return n.parts.map(function (p) { return p.type === "Lit" ? p.v : String(ev(p, ctx)); }).join("");
      case "Arr": {
        var out = [];
        n.els.forEach(function (e) { if (e.type === "Spread") out.push.apply(out, Array.from(ev(e.arg, ctx))); else out.push(ev(e, ctx)); });
        return out;
      }
      case "Obj": {
        var o = {};
        n.props.forEach(function (p) {
          if (p.spread) { Object.assign(o, ev(p.spread, ctx)); return; }
          var k = p.computed ? guardKey(String(ev(p.computed, ctx))) : guardKey(p.key);
          o[k] = ev(p.value, ctx);
        });
        return o;
      }
      case "Seq": { var last; for (var i = 0; i < n.body.length; i++) last = ev(n.body[i], ctx); return last; }
      case "If": return ev(n.test, ctx) ? ev(n.cons, ctx) : (n.alt ? ev(n.alt, ctx) : undefined);
      case "Return": throw new Ret(n.arg ? ev(n.arg, ctx) : undefined);
      case "Cond": return ev(n.test, ctx) ? ev(n.a, ctx) : ev(n.b, ctx);
      case "Logical": {
        var l = ev(n.l, ctx);
        if (n.op === "&&") return l ? ev(n.r, ctx) : l;
        if (n.op === "||") return l ? l : ev(n.r, ctx);
        return l != null ? l : ev(n.r, ctx);
      }
      case "Binary": return applyOp(n.op, ev(n.l, ctx), ev(n.r, ctx));
      case "Unary": {
        if (n.op === "typeof" && n.arg.type === "Ident") { var r0 = resolve(n.arg.name, ctx); return r0.missing ? "undefined" : typeof r0.v; }
        var a = ev(n.arg, ctx);
        switch (n.op) { case "!": return !a; case "-": return -a; case "+": return +a; case "typeof": return typeof a; case "void": return undefined; }
        break;
      }
      case "Chain": try { return ev(n.expr, ctx); } catch (e) { if (e === SC) return undefined; throw e; }
      case "Member": {
        var obj = ev(n.obj, ctx);
        if (obj == null) { if (n.opt) throw SC; throw new TypeError("Spork: no se puede leer una propiedad de " + obj); }
        return obj[guardKey(ev(n.prop, ctx))];
      }
      case "Call": {
        var fn, th, mname;
        if (n.callee.type === "Member") {
          th = ev(n.callee.obj, ctx);
          if (th == null) { if (n.callee.opt) throw SC; throw new TypeError("Spork: no se puede llamar sobre " + th); }
          mname = guardKey(ev(n.callee.prop, ctx));
          fn = th[mname];
        } else if (n.callee.type === "Ident") {
          var rs = resolve(n.callee.name, ctx); fn = rs.v; th = rs.th;
        } else fn = ev(n.callee, ctx);
        if (fn == null && n.opt) throw SC;
        if (typeof fn !== "function") throw new TypeError("Spork: \xAB" + (n.callee.name || "expresi\xF3n") + "\xBB no es una funci\xF3n");
        var args = [];
        n.args.forEach(function (x) { if (x.type === "Spread") args.push.apply(args, Array.from(ev(x.arg, ctx))); else args.push(ev(x, ctx)); });
        if (mname && MUTATORS[mname]) mutated = true;       /* push/splice/sort/add... mutan datos in situ */
        return fn.apply(th, args);
      }
      case "Arrow": {
        return function () {
          var frame = {}, args = arguments;
          n.params.forEach(function (p, idx) { frame[p] = args[idx]; });
          var c = { frames: [frame].concat(ctx.frames), extras: ctx.extras, row: ctx.row };
          if (!n.block) return ev(n.body, c);
          try { ev(n.body, c); } catch (e) { if (e instanceof Ret) return e.v; throw e; }
          return undefined;
        };
      }
      case "Assign": {
        var val;
        if (n.op === "=") val = ev(n.value, ctx);
        else {
          var cur = ev(n.target, ctx), bop = n.op.slice(0, -1);
          if (bop === "&&") { if (!cur) return cur; val = ev(n.value, ctx); }
          else if (bop === "||") { if (cur) return cur; val = ev(n.value, ctx); }
          else if (bop === "??") { if (cur != null) return cur; val = ev(n.value, ctx); }
          else val = applyOp(bop, cur, ev(n.value, ctx));
        }
        return store(n.target, val, ctx);
      }
      case "Update": {
        var old = Number(ev(n.target, ctx)), nv = n.op === "++" ? old + 1 : old - 1;
        store(n.target, nv, ctx);
        return n.prefix ? nv : old;
      }
      case "Spread": throw new Error("Spork: spread no permitido aqu\xED");
    }
    throw new Error("Spork: nodo \xAB" + n.type + "\xBB no soportado");
  }

  function store(target, value, ctx) {
    if (target.type === "Ident") { assignIdent(target.name, value, ctx); return value; }
    var obj = ev(target.obj, ctx);
    if (obj == null) throw new TypeError("Spork: no se puede asignar sobre " + obj);
    var k = guardKey(ev(target.prop, ctx));
    if (obj === trackingState()) set(k, value);
    else { obj[k] = value; mutated = true; }
    return value;
  }

  /* API de evaluaci\xF3n: o = { extras, row, stmt } */
  function evaluate(src, o) {
    o = o || {};
    var ctx = { frames: [], extras: o.extras || null, row: o.row || null };
    mutated = false;
    try { return ev(parse(src, !!o.stmt), ctx); }
    catch (err) {
      if (err instanceof Ret) return err.v;
      warn(err, src); return undefined;
    } finally {
      if (o.stmt) { if (mutated) dirtyAll = true; requestRender(); }
    }
  }

  /* \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
   *  2. ESTADO Y RENDER CON DEPENDENCIAS
   * \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550 */

  var stateStore = global.__state || {};
  var watchers = new Map();
  var index = emptyIndex();
  var dirtyKeys = new Set();
  var dirtyAll = false;
  var renderQueued = false;
  var batchDepth = 0;
  var pendingRender = false;
  var debug = !!global.SPORK_DEBUG;
  var sanitizeOpt = true;                    /* true | false | function(html) \u2192 html */
  var delegationSetUp = false;
  var destroyCallbacks = [];
  var stats = { evals: 0, renders: 0 };

  function emptyIndex() { return { text: [], html: [], if_: [], style: [], attrs: [], class_: [], bind: [], for_: [], refs: [] }; }
  function getState() { return global.__state || stateStore; }
  function warn(error, expression) { if (debug && global.console) console.warn("[Spork]", expression, error); }

  function set(key, value) {
    var state = getState(), previous = state[key];
    if (Object.is(previous, value)) return value;
    state[key] = value;
    dirtyKeys.add(key);
    var list = watchers.get(key) || [];
    list.slice().forEach(function (fn) { fn(value, previous); });
    requestRender();
    return value;
  }

  function requestRender() {
    if (batchDepth) { pendingRender = true; return; }
    if (renderQueued) return;
    renderQueued = true;
    queueMicrotask(function () { renderQueued = false; render(); });
  }

  /* \u2500\u2500 Sanitizado de HTML (data-spork-html) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */

  function sanitize(html) {
    if (sanitizeOpt === false) return html;
    if (typeof sanitizeOpt === "function") return sanitizeOpt(html);
    var tpl = document.createElement("template");
    tpl.innerHTML = html;                                 /* template es inerte: no ejecuta nada */
    tpl.content.querySelectorAll("script,iframe,object,embed,link,meta,base,style,form").forEach(function (el) { el.remove(); });
    tpl.content.querySelectorAll("*").forEach(function (el) {
      Array.from(el.attributes).forEach(function (a) {
        var name = a.name.toLowerCase(), val = a.value.replace(/[\\s\\u0000-\\u001f]/g, "").toLowerCase();
        if (name.indexOf("on") === 0 || name === "srcdoc" ||
            ((name === "href" || name === "src" || name === "xlink:href" || name === "action" || name === "formaction") &&
             (val.indexOf("javascript:") === 0 || val.indexOf("data:text/html") === 0 || val.indexOf("vbscript:") === 0))) {
          el.removeAttribute(a.name);
        }
      });
    });
    return tpl.innerHTML;
  }

  /* \u2500\u2500 Control de formularios \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */

  function controlValue(el) {
    if (el.type === "checkbox") return el.checked;
    if (el.type === "radio") return el.checked ? el.value : undefined;
    if (el.multiple) return Array.from(el.selectedOptions).map(function (o) { return o.value; });
    if (el.type === "number" || el.type === "range") return el.value === "" ? null : Number(el.value);
    return el.value;
  }
  function writeControl(el, value) {
    if (value == null) return;
    if (el.type === "checkbox") el.checked = !!value;
    else if (el.type === "radio") el.checked = String(el.value) === String(value);
    else if (el.multiple && Array.isArray(value)) Array.from(el.options).forEach(function (o) { o.selected = value.includes(o.value); });
    else if (String(el.value) !== String(value)) el.value = value;
  }

  /* \u2500\u2500 Contexto de fila (data-spork-for) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */

  function rowOf(node) {
    var rowEl = node && node.closest ? node.closest("[data-spork-row-managed]") : null;
    return rowEl && rowEl.__sporkRow ? rowEl.__sporkRow : null;
  }

  /* Mapas { clave: expr } para class/attrs: acepta JSON ('{"a":"expr"}') o literal JS ('{"a": expr}') */
  function resolveMap(src, row) {
    try {
      var m = JSON.parse(src), out = {};
      Object.keys(m).forEach(function (k) { out[k] = typeof m[k] === "string" ? evaluate(m[k], { row: row }) : m[k]; });
      return out;
    } catch (_) {
      var v = evaluate("(" + src + ")", { row: row });
      return v && typeof v === "object" ? v : {};
    }
  }

  /* \u2500\u2500 Event delegation \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */

  function setupDelegation() {
    if (delegationSetUp) return;
    delegationSetUp = true;

    function onInput(e) {
      var el = e.target.closest ? e.target.closest("[data-spork-bind]") : null;
      if (!el) return;
      var value = controlValue(el);
      if (value === undefined) return;
      evaluate(el.dataset.sporkBind + " = __v", { extras: { __v: value }, row: rowOf(el), stmt: true });
    }
    document.addEventListener("input", onInput);
    document.addEventListener("change", onInput);
    destroyCallbacks.push(function () {
      document.removeEventListener("input", onInput);
      document.removeEventListener("change", onInput);
    });

    var boundEvents = new Set();
    function ensureEvent(eventName) {
      if (boundEvents.has(eventName)) return;
      boundEvents.add(eventName);
      var handler = function (e) {
        var el = e.target;
        while (el && el !== document) {
          if (el.dataset) {
            var spec = el.dataset.sporkOn;
            if (spec) {
              spec.split(";").forEach(function (pair) {
                var idx = pair.indexOf(":");
                if (idx === -1) return;
                if (pair.slice(0, idx).trim() === eventName) {
                  evaluate(pair.slice(idx + 1).trim(), { extras: { "$event": e, "$element": el }, row: rowOf(el), stmt: true });
                }
              });
            }
            if (eventName === "click" && el.dataset.sporkOnClick) {
              evaluate(el.dataset.sporkOnClick, { extras: { "$event": e, "$element": el }, row: rowOf(el), stmt: true });
            }
          }
          el = el.parentElement;
        }
      };
      document.addEventListener(eventName, handler);
      destroyCallbacks.push(function () { document.removeEventListener(eventName, handler); });
    }

    /* Registra eventos del DOM y de las plantillas <template> (cuyo contenido es inerte) */
    function scan(root) {
      root.querySelectorAll("[data-spork-on]").forEach(function (el) {
        (el.dataset.sporkOn || "").split(";").forEach(function (pair) {
          var name = pair.split(":")[0].trim();
          if (name && pair.indexOf(":") !== -1) ensureEvent(name);
        });
      });
      if (root.querySelector("[data-spork-on-click]")) ensureEvent("click");
    }
    function indexEvents() {
      scan(document);
      document.querySelectorAll("template").forEach(function (t) { scan(t.content); });
    }
    indexEvents();
    destroyCallbacks._indexEvents = indexEvents;
  }

  /* \u2500\u2500 Construcci\xF3n del \xEDndice \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */

  function entry(el, expr) { return { el: el, expr: expr, deps: null }; }
  function outsideRows(el) { return !el.closest("[data-spork-row-managed]"); }

  function buildIndex() {
    index = emptyIndex();
    function collect(sel, bucket, attr) {
      document.querySelectorAll(sel).forEach(function (el) { if (outsideRows(el)) index[bucket].push(entry(el, el.getAttribute(attr))); });
    }
    collect("[data-spork-text]", "text", "data-spork-text");
    collect("[data-spork-html]", "html", "data-spork-html");
    collect("[data-spork-if]", "if_", "data-spork-if");
    collect("[data-spork-style]", "style", "data-spork-style");
    collect("[data-spork-attrs]", "attrs", "data-spork-attrs");
    collect("[data-spork-class]", "class_", "data-spork-class");
    collect("[data-spork-bind]", "bind", "data-spork-bind");
    document.querySelectorAll("[data-spork-for-src]").forEach(function (el) { index.for_.push({ el: el, id: el.id, deps: null }); });
    var refs = {};
    document.querySelectorAll("[data-spork-ref]").forEach(function (el) { refs[el.dataset.sporkRef] = el; index.refs.push([el, el.dataset.sporkRef]); });
    getState().$refs = refs;
    setupDelegation();
    if (destroyCallbacks._indexEvents) destroyCallbacks._indexEvents();
  }

  /* \u2500\u2500 Aplicadores (compartidos entre ra\xEDz y filas) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */

  function applyText(el, expr, row) { var v = evaluate(expr, { row: row }); el.textContent = v == null ? "" : String(v); }
  function applyHtml(el, expr, row) { var v = evaluate(expr, { row: row }); el.innerHTML = v == null ? "" : sanitize(String(v)); }
  function applyIf(el, expr, row) { el.style.display = evaluate(expr, { row: row }) ? "" : "none"; }
  function applyStyle(el, expr, row) {
    var o = evaluate("(" + expr + ")", { row: row });
    if (o && typeof o === "object") Object.keys(o).forEach(function (k) { el.style[k] = o[k] == null ? "" : String(o[k]); });
  }
  function applyAttrs(el, expr, row) {
    var map = resolveMap(expr, row);
    Object.keys(map).forEach(function (a) {
      var v = map[a];
      if (v == null || v === false) el.removeAttribute(a); else el.setAttribute(a, v === true ? "" : String(v));
    });
  }
  function applyClass(el, expr, row) {
    var map = resolveMap(expr, row);
    Object.keys(map).forEach(function (c) { el.classList.toggle(c, !!map[c]); });
  }
  function applyBind(el, expr, row) {
    var v = evaluate(expr, { row: row });
    writeControl(el, v);
  }

  var APPLIERS = [
    ["text", "data-spork-text", applyText], ["html", "data-spork-html", applyHtml], ["if_", "data-spork-if", applyIf],
    ["style", "data-spork-style", applyStyle], ["attrs", "data-spork-attrs", applyAttrs],
    ["class_", "data-spork-class", applyClass], ["bind", "data-spork-bind", applyBind]
  ];

  function allIn(root, sel) {
    var list = Array.from(root.querySelectorAll(sel));
    if (root.matches && root.matches(sel)) list.unshift(root);
    return list;
  }
  function applyRow(root, row) {
    APPLIERS.forEach(function (a) {
      allIn(root, "[" + a[1] + "]").forEach(function (el) { stats.evals++; a[2](el, el.getAttribute(a[1]), row); });
    });
  }

  /* \u2500\u2500 Listas \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */

  function renderList(entryObj) {
    var container = entryObj.el, template = document.querySelector('template[data-spork-for-template="' + entryObj.id + '"]');
    if (!template) return;
    var values = evaluate(container.dataset.sporkForSrc);
    if (!Array.isArray(values)) values = [];
    var variable = container.dataset.sporkForVar || "item", keyExpr = container.dataset.sporkForKey;
    var fragment = document.createDocumentFragment();

    function rowFor(item) { var r = {}; r[variable] = item; return r; }

    if (keyExpr) {
      var existing = new Map();
      Array.from(container.children).forEach(function (child) { if (child.dataset.sporkKey != null) existing.set(child.dataset.sporkKey, child); });
      values.forEach(function (item) {
        var row = rowFor(item), key = String(evaluate(keyExpr, { row: row })), node = existing.get(key);
        if (node) {
          existing.delete(key); node.__sporkRow = row; applyRow(node, row); fragment.appendChild(node);
        } else {
          Array.from(template.content.cloneNode(true).children).forEach(function (child) {
            child.dataset.sporkRowManaged = ""; child.dataset.sporkKey = key; child.__sporkRow = row;
            applyRow(child, row); fragment.appendChild(child);
          });
        }
      });
      existing.forEach(function (node) { node.remove(); });
      container.appendChild(fragment);
    } else {
      values.forEach(function (item) {
        var row = rowFor(item);
        Array.from(template.content.cloneNode(true).children).forEach(function (child) {
          child.dataset.sporkRowManaged = ""; child.__sporkRow = row;
          applyRow(child, row); fragment.appendChild(child);
        });
      });
      container.replaceChildren(fragment);
    }
  }

  /* \u2500\u2500 Render principal (solo bindings afectados) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */

  function track(e, fn) {
    var prev = tracker, deps = new Set();
    tracker = deps;
    try { fn(); } finally { tracker = prev; }
    e.deps = deps;
    stats.evals++;
  }
  function affected(e, keys, all) {
    if (all || !e.deps) return true;
    for (var k of keys) if (e.deps.has(k)) return true;
    return false;
  }

  function render() {
    pendingRender = false;
    var keys = dirtyKeys, all = dirtyAll;
    dirtyKeys = new Set(); dirtyAll = false;
    if (!keys.size && !all) return;
    stats.renders++;
    try {
      index.for_.forEach(function (e) {
        if (affected(e, keys, all)) {
          track(e, function () { renderList(e); });
          if (destroyCallbacks._indexEvents) destroyCallbacks._indexEvents();
        }
      });
      APPLIERS.forEach(function (a) {
        index[a[0]].forEach(function (e) {
          if (affected(e, keys, all)) track(e, function () { a[2](e.el, e.expr, null); });
        });
      });
    } catch (error) {
      if (debug && global.console) console.error("[Spork] Error en render:", error);
    }
  }

  /* \u2500\u2500 API p\xFAblica \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */

  function batch(fn) {
    batchDepth++;
    try { fn(); }
    finally { batchDepth--; if (!batchDepth && pendingRender) requestRender(); }
  }

  function watch(key, fn) {
    var list = watchers.get(key) || [];
    list.push(fn); watchers.set(key, list);
    return function () { watchers.set(key, (watchers.get(key) || []).filter(function (f) { return f !== fn; })); };
  }

  function init(values) {
    Object.keys(values || {}).forEach(function (key) { getState()[key] = values[key]; dirtyKeys.add(key); });
    requestRender();
  }

  function state(initial) {
    init(initial);
    return new Proxy(initial || {}, {
      get: function (_, key) { return getState()[key]; },
      set: function (_, key, value) { set(key, value); return true; }
    });
  }

  function refresh() { dirtyAll = true; requestRender(); }
  function touch(key) { dirtyKeys.add(key); requestRender(); }

  function destroy() {
    destroyCallbacks.forEach(function (fn) { if (typeof fn === "function") fn(); });
    destroyCallbacks.length = 0;
    delegationSetUp = false;
    watchers.clear();
    index = emptyIndex();
    dirtyKeys = new Set(); dirtyAll = false; renderQueued = false; pendingRender = false;
  }

  global.Spork = {
    version:   "4.0",
    set:       set,
    init:      init,
    state:     state,
    batch:     batch,
    watch:     watch,
    touch:     touch,          /* marca una clave como cambiada (tras mutar un objeto/array in situ) */
    refresh:   refresh,        /* reeval\xFAa todos los bindings */
    destroy:   destroy,
    rebuild:   function () { buildIndex(); dirtyAll = true; render(); },
    _eval:     function (src, o) { return evaluate(src, o); },
    _stats:    stats,
    configure: function (options) {
      options = options || {};
      if ("debug" in options) debug = !!options.debug;
      if ("sanitize" in options) sanitizeOpt = options.sanitize;
    }
  };

  /* Atajos globales \u2014 permiten usar state(), batch(), watch() sin prefijo Spork. */
  global.state = state;
  global.batch = batch;
  global.watch = watch;

  global.addEventListener("DOMContentLoaded", function () {
    if (global.__state) stateStore = global.__state;
    buildIndex();
    dirtyAll = true;
    render();
  });

})(window);`;var spork_default2=`/* Spork CSS v3.2 \u2014 versi\xF3n OFICIAL (CSS plano)
 * Sin @layer ni anidado nativo: funciona en cualquier navegador moderno, tambi\xE9n abriendo el HTML con file://.
 * No mezcles esta hoja con la variante "@layer/nesting": el anidado nativo no admite el sufijo "&-item" (eso es Sass)
 * y deja sin estilo la sidebar, la toolbar, el modal, etc.  by @uno_u_dos */
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}

:root {
  --sz-bg: #f6f8fa;
  --sz-surface: #ffffff;
  --sz-on-surface: #1c1b1f;
  --sz-primary: #6750A4;
  --sz-on-primary: #ffffff;
  --sz-error: #b3261e;
  --sz-font: system-ui, -apple-system, sans-serif;
  --sz-font-size: 16px;
}

.sz-dark, [data-theme="dark"] {
  --sz-bg: #121212;
  --sz-surface: #1e1e1e;
  --sz-on-surface: #e3e3e3;
  --sz-primary: #d0bcff;
  --sz-on-primary: #381e72;
  --sz-error: #f2b8b5;
  color: var(--sz-on-surface);
}
.sz-dark:not(html):not(body), [data-theme="dark"]:not(html):not(body) { background: var(--sz-bg); }

html,body{width:100%;min-height:100%;font-family:var(--sz-font);font-size:var(--sz-font-size);background:var(--sz-bg);color:var(--sz-on-surface);-webkit-font-smoothing:antialiased;transition:background-color .2s,color .2s}
#app{width:100%;min-height:100vh}
img,svg{display:block;max-width:100%}
button,input,select,textarea{font:inherit}

/* Layout */
.sz-page{width:100%;padding:16px 12px;display:flex;flex-direction:column;gap:12px;align-items:center}
@media(min-width:480px){.sz-page{padding:20px 16px;gap:14px}}
@media(min-width:768px){.sz-page{padding:28px 24px;gap:16px;max-width:800px;margin:0 auto}}
@media(min-width:1280px){.sz-page{padding:36px 32px;gap:20px;max-width:1100px}}

.sz-col{display:flex;flex-direction:column;gap:12px;width:100%}
@media(min-width:480px){.sz-col{gap:14px}}
@media(min-width:768px){.sz-col{gap:16px}}

.sz-row{display:flex;flex-direction:row;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap;width:100%}
@media(min-width:480px){.sz-row{gap:12px}}
@media(min-width:768px){.sz-row{gap:16px}}

.sz-grid{display:grid;grid-template-columns:1fr;gap:12px;width:100%}
@media(min-width:480px){.sz-grid{grid-template-columns:repeat(2,1fr);gap:14px}}
@media(min-width:768px){.sz-grid{grid-template-columns:repeat(2,1fr);gap:16px}}
@media(min-width:1280px){.sz-grid{grid-template-columns:repeat(3,1fr);gap:20px}}

.sz-center{align-items:center;text-align:center}
.sz-start{align-items:flex-start;text-align:left}
.sz-end{align-items:flex-end;text-align:right}
.sz-spread{justify-content:space-between}
.sz-grow{flex:1 1 0}
.sz-wrap{flex-wrap:wrap}
.sz-scroll{overflow-y:auto;-webkit-overflow-scrolling:touch}

/* Contenedor */
.sz-container{width:100%;max-width:32rem;margin-left:auto;margin-right:auto}

.sz-card{color:var(--sz-on-surface);background:var(--sz-surface);border-radius:16px;padding:16px;box-shadow:0 4px 20px rgba(0,0,0,.08);border:1px solid color-mix(in srgb,var(--sz-primary) 12%,transparent);width:100%;display:flex;flex-direction:column;gap:12px}
@media(min-width:480px){.sz-card{border-radius:20px;padding:18px;gap:14px}}
@media(min-width:768px){.sz-card{border-radius:24px;padding:24px;gap:16px}}
@media(min-width:1280px){.sz-card{padding:28px;gap:18px}}

.sz-divider{width:100%;height:1px;background:color-mix(in srgb,var(--sz-on-surface) 10%,transparent);margin:6px 0}

/* Tipograf\xEDa */
.sz-h1{font-size:clamp(1.4rem,5vw,2.5rem);font-weight:700;line-height:1.2;letter-spacing:-.02em;text-align:center}
.sz-h2{font-size:clamp(1.05rem,3vw,1.5rem);font-weight:600;line-height:1.3}
.sz-h3{font-size:clamp(1rem,2.5vw,1.25rem);font-weight:600;line-height:1.4}
.sz-h4{font-size:1rem;font-weight:600;line-height:1.4}
.sz-p{font-size:1rem;line-height:1.6}
.sz-label{font-size:.875rem;font-weight:500;line-height:1.4;display:block}
.sz-caption{font-size:.8rem;line-height:1.4;opacity:.7}
.sz-subtitle{font-size:clamp(1.1rem,2.5vw,1.375rem);font-weight:600;line-height:1.3}
.sz-body{font-size:1rem;line-height:1.6}
.sz-mono{font-family:ui-monospace,monospace;font-size:.9em}
.sz-muted{opacity:.6}
.sz-bold{font-weight:700}

/* Bot\xF3n */
.sz-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:10px 20px;border:none;border-radius:99px;font-size:.875rem;font-weight:600;cursor:pointer;transition:opacity .15s,transform .1s;user-select:none;-webkit-tap-highlight-color:transparent;white-space:nowrap;width:100%}
@media(min-width:480px){.sz-btn{width:auto;padding:11px 24px;font-size:.9rem}}
@media(min-width:768px){.sz-btn{padding:12px 28px}}
.sz-btn:active{transform:scale(.97)}
.sz-btn:disabled{opacity:.4;cursor:not-allowed;transform:none}
.sz-btn-filled{background:var(--sz-primary);color:var(--sz-on-primary);box-shadow:0 4px 12px color-mix(in srgb,var(--sz-primary) 35%,transparent)}
.sz-btn-filled:hover:not(:disabled){opacity:.9}
.sz-btn-outlined{background:transparent;color:var(--sz-primary);border:2px solid color-mix(in srgb,var(--sz-primary) 40%,transparent)}
.sz-btn-outlined:hover:not(:disabled){background:color-mix(in srgb,var(--sz-primary) 7%,transparent)}
.sz-btn-text{background:transparent;color:var(--sz-primary);padding-left:8px;padding-right:8px}
.sz-btn-text:hover:not(:disabled){background:color-mix(in srgb,var(--sz-primary) 7%,transparent)}
.sz-btn-danger{background:var(--sz-error);color:#fff}
.sz-btn-sm{padding:7px 14px;font-size:.8rem}
.sz-btn-lg{padding:13px 28px;font-size:1rem}
@media(min-width:768px){.sz-btn-lg{padding:15px 36px;font-size:1.1rem}}
.sz-btn-full{width:100%}
.sz-btn-icon{padding:10px;border-radius:50%;aspect-ratio:1}
.sz-btn-row{width:100%}
@media(min-width:480px){.sz-btn-row{width:auto}}

/* Input */
.sz-input{width:100%;padding:10px 14px;border:2px solid color-mix(in srgb,var(--sz-on-surface) 13%,transparent);border-radius:12px;font-size:1rem;background:var(--sz-surface);color:var(--sz-on-surface);outline:none;transition:border-color .15s,box-shadow .15s}
@media(min-width:480px){.sz-input{padding:11px 16px;border-radius:14px}}
.sz-input:focus{border-color:var(--sz-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--sz-primary) 13%,transparent)}
.sz-input::placeholder{opacity:.4}
.sz-input:disabled{opacity:.5;cursor:not-allowed}
.sz-textarea{width:100%;padding:10px 14px;border:2px solid color-mix(in srgb,var(--sz-on-surface) 13%,transparent);border-radius:12px;font-size:1rem;background:var(--sz-surface);color:var(--sz-on-surface);outline:none;resize:vertical;min-height:80px;line-height:1.6;transition:border-color .15s}
@media(min-width:480px){.sz-textarea{padding:11px 16px;border-radius:14px}}
.sz-textarea:focus{border-color:var(--sz-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--sz-primary) 13%,transparent)}
.sz-select{width:100%;padding:10px 36px 10px 14px;border:2px solid color-mix(in srgb,var(--sz-on-surface) 13%,transparent);border-radius:12px;font-size:1rem;background:var(--sz-surface);color:var(--sz-on-surface);outline:none;-webkit-appearance:none;cursor:pointer;transition:border-color .15s}
@media(min-width:480px){.sz-select{padding:11px 36px 11px 16px;border-radius:14px}}
.sz-select:focus{border-color:var(--sz-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--sz-primary) 13%,transparent)}

/* Badge */
.sz-badge{display:inline-flex;align-items:center;padding:2px 10px;border-radius:99px;font-size:.75rem;font-weight:600;line-height:1.4;background:color-mix(in srgb,var(--sz-primary) 13%,transparent);color:var(--sz-primary)}

/* Listas */
.sz-ul{list-style:none;width:100%;display:flex;flex-direction:column;gap:4px}
.sz-ol{list-style:decimal;list-style-position:inside;width:100%;display:flex;flex-direction:column;gap:4px}
.sz-li{font-size:.875rem;padding:4px 0}

/* Multimedia */
.sz-img{border-radius:12px;object-fit:cover;width:100%}
@media(min-width:480px){.sz-img{border-radius:14px}}
.sz-video{border-radius:12px;width:100%}
.sz-audio{width:100%}

/* Nav / footer */
.sz-nav{display:flex;align-items:center;gap:12px;width:100%}
.sz-footer{margin-top:2rem;padding-top:1rem;border-top:1px solid color-mix(in srgb,var(--sz-on-surface) 10%,transparent);font-size:.875rem;opacity:.7;width:100%}

/* Nuevos Componentes: Alertas, Progreso y Tablas */
.sz-alert{padding:12px 16px;border-radius:12px;font-size:.9rem;background:color-mix(in srgb,var(--sz-primary) 10%,transparent);border-left:4px solid var(--sz-primary);color:var(--sz-on-surface);width:100%;display:flex;align-items:center;gap:10px}
.sz-alert-error{background:color-mix(in srgb,var(--sz-error) 10%,transparent);border-left-color:var(--sz-error)}

.sz-progress{width:100%;height:8px;background:color-mix(in srgb,var(--sz-on-surface) 10%,transparent);border-radius:99px;overflow:hidden}
.sz-progress-bar{height:100%;background:var(--sz-primary);border-radius:99px;transition:width .3s ease}

.sz-table-container{width:100%;overflow-x:auto;border-radius:12px;border:1px solid color-mix(in srgb,var(--sz-on-surface) 10%,transparent)}
.sz-table{width:100%;border-collapse:collapse;text-align:left;font-size:.9rem}
.sz-table th,.sz-table td{padding:10px 14px;border-bottom:1px solid color-mix(in srgb,var(--sz-on-surface) 8%,transparent)}
.sz-table th{font-weight:600;background:color-mix(in srgb,var(--sz-primary) 6%,transparent)}
.sz-table tr:last-child td{border-bottom:none}
.sz-table-striped tbody tr:nth-child(even){background:color-mix(in srgb,var(--sz-on-surface) 3%,transparent)}

/* Utilidades de Espaciado At\xF3mico */
.sz-m-0{margin:0}.sz-mt-1{margin-top:8px}.sz-mt-2{margin-top:16px}.sz-mt-3{margin-top:24px}
.sz-mb-1{margin-bottom:8px}.sz-mb-2{margin-bottom:16px}.sz-mb-3{margin-bottom:24px}
.sz-p-0{padding:0}.sz-p-1{padding:8px}.sz-p-2{padding:16px}.sz-p-3{padding:24px}

/* Utilidades Generales */
.sz-w-full{width:100%}
.sz-hidden{display:none!important}
.sz-truncate{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sz-no-select{user-select:none;-webkit-user-select:none}

/* Ripple */
[data-ripple]{position:relative;overflow:hidden}
[data-ripple]::after{content:'';position:absolute;inset:0;background:currentColor;opacity:0;transition:opacity 200ms;pointer-events:none;border-radius:inherit}
[data-ripple]:hover::after{opacity:.08}[data-ripple]:active::after{opacity:.12}

/* Scrollbar */
::-webkit-scrollbar{width:4px}::-webkit-scrollbar-thumb{background:#cac4d0;border-radius:4px}

/* Animaci\xF3n */
@keyframes sz-fade-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.sz-fade-in{animation:sz-fade-in .2s ease both}
/* Utilidades de Estado Din\xE1mico */
.sz-active { opacity: 1; font-weight: 600; }
.sz-disabled { opacity: 0.4; pointer-events: none; }

/* \u2500\u2500 Modal \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-modal-overlay{position:fixed;inset:0;z-index:9998;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;backdrop-filter:blur(4px);animation:sz-fade-in .15s ease}
.sz-modal{background:var(--sz-surface);border-radius:20px;padding:24px;width:90%;max-width:480px;max-height:90vh;overflow-y:auto;box-shadow:0 24px 64px rgba(0,0,0,.25);border:1px solid color-mix(in srgb,var(--sz-primary) 10%,transparent);z-index:9999;animation:sz-slide-in .18s ease;display:flex;flex-direction:column;gap:16px}
@media(min-width:480px){.sz-modal{padding:28px}}
@keyframes sz-slide-in{from{transform:translateY(-16px) scale(.97);opacity:0}to{transform:none;opacity:1}}
.sz-modal-header{display:flex;align-items:center;justify-content:space-between;gap:12px}
.sz-modal-title{font-size:1.1rem;font-weight:700}
.sz-modal-close{background:transparent;border:none;cursor:pointer;color:var(--sz-on-surface);opacity:.5;font-size:1.2rem;padding:4px;border-radius:6px;transition:opacity .15s}
.sz-modal-close:hover{opacity:1}
.sz-modal-body{font-size:.95rem;line-height:1.6;color:var(--sz-on-surface);opacity:.85}
.sz-modal-footer{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}

/* \u2500\u2500 Tooltip \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-tooltip-wrap{position:relative;display:inline-flex}
.sz-tooltip-wrap .sz-tooltip{position:absolute;bottom:calc(100% + 8px);left:50%;transform:translateX(-50%);background:#1c1b1f;color:#fff;font-size:.78rem;padding:5px 10px;border-radius:7px;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .15s;z-index:9997}
.sz-tooltip-wrap .sz-tooltip::after{content:'';position:absolute;top:100%;left:50%;transform:translateX(-50%);border:5px solid transparent;border-top-color:#1c1b1f}
.sz-tooltip-wrap:hover .sz-tooltip{opacity:1}

/* \u2500\u2500 Tabs \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-tabs{display:flex;flex-direction:column;gap:0;width:100%}
.sz-tab-list{display:flex;gap:0;border-bottom:2px solid color-mix(in srgb,var(--sz-on-surface) 10%,transparent);overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none}
.sz-tab-list::-webkit-scrollbar{display:none}
.sz-tab-btn{padding:10px 18px;border:none;background:transparent;color:var(--sz-on-surface);font-size:.9rem;font-weight:500;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-2px;transition:color .15s,border-color .15s;white-space:nowrap;font-family:inherit}
.sz-tab-btn:hover{color:var(--sz-primary)}
.sz-tab-btn.sz-active{color:var(--sz-primary);border-bottom-color:var(--sz-primary);font-weight:600}
.sz-tab-panel{padding:16px 0;display:none}
.sz-tab-panel.sz-active{display:block;animation:sz-fade-in .18s ease}

/* \u2500\u2500 Spinner \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-spinner{display:inline-block;width:24px;height:24px;border:3px solid color-mix(in srgb,var(--sz-primary) 25%,transparent);border-top-color:var(--sz-primary);border-radius:50%;animation:sz-spin .7s linear infinite;flex-shrink:0}
.sz-spinner-sm{width:16px;height:16px;border-width:2px}
.sz-spinner-lg{width:40px;height:40px;border-width:4px}
.sz-spinner-center{display:flex;justify-content:center;align-items:center;width:100%;padding:32px 0}
@keyframes sz-spin{to{transform:rotate(360deg)}}

/* \u2500\u2500 Avatar \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-avatar{display:inline-flex;align-items:center;justify-content:center;border-radius:50%;overflow:hidden;background:color-mix(in srgb,var(--sz-primary) 20%,transparent);color:var(--sz-primary);font-weight:700;flex-shrink:0;width:40px;height:40px;font-size:1rem}
.sz-avatar-sm{width:28px;height:28px;font-size:.75rem}
.sz-avatar-lg{width:56px;height:56px;font-size:1.4rem}
.sz-avatar-xl{width:80px;height:80px;font-size:2rem}
.sz-avatar img{width:100%;height:100%;object-fit:cover}
.sz-avatar-group{display:flex;flex-direction:row-reverse;justify-content:flex-end}
.sz-avatar-group .sz-avatar{margin-left:-8px;border:2px solid var(--sz-bg)}

/* \u2500\u2500 Switch \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-switch{position:relative;display:inline-flex;align-items:center;gap:8px;cursor:pointer;user-select:none}
.sz-switch input{position:absolute;opacity:0;width:0;height:0}
.sz-switch-track{position:relative;width:44px;height:24px;background:color-mix(in srgb,var(--sz-on-surface) 20%,transparent);border-radius:99px;transition:background .2s;flex-shrink:0}
.sz-switch input:checked ~ .sz-switch-track{background:var(--sz-primary)}
.sz-switch-thumb{position:absolute;left:3px;top:3px;width:18px;height:18px;background:#fff;border-radius:50%;transition:transform .2s;box-shadow:0 1px 4px rgba(0,0,0,.25)}
.sz-switch input:checked ~ .sz-switch-track .sz-switch-thumb{transform:translateX(20px)}
.sz-switch-label{font-size:.9rem}

/* \u2500\u2500 Slider \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-slider{-webkit-appearance:none;appearance:none;width:100%;height:4px;border-radius:99px;background:color-mix(in srgb,var(--sz-primary) 20%,transparent);outline:none;cursor:pointer}
.sz-slider::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:18px;height:18px;border-radius:50%;background:var(--sz-primary);box-shadow:0 2px 6px color-mix(in srgb,var(--sz-primary) 40%,transparent);transition:transform .1s}
.sz-slider::-webkit-slider-thumb:hover{transform:scale(1.2)}
.sz-slider::-moz-range-thumb{width:18px;height:18px;border-radius:50%;background:var(--sz-primary);border:none;box-shadow:0 2px 6px color-mix(in srgb,var(--sz-primary) 40%,transparent)}

/* \u2500\u2500 Skeleton \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-skeleton{background:linear-gradient(90deg,color-mix(in srgb,var(--sz-on-surface) 8%,transparent) 25%,color-mix(in srgb,var(--sz-on-surface) 14%,transparent) 50%,color-mix(in srgb,var(--sz-on-surface) 8%,transparent) 75%);background-size:200% 100%;animation:sz-shimmer 1.4s infinite;border-radius:8px}
.sz-skeleton-text{height:1em;width:100%;border-radius:4px}
.sz-skeleton-title{height:1.5em;width:60%;border-radius:4px}
.sz-skeleton-avatar{width:40px;height:40px;border-radius:50%;flex-shrink:0}
.sz-skeleton-btn{height:38px;width:100px;border-radius:99px}
.sz-skeleton-card{height:120px;width:100%;border-radius:16px}
@keyframes sz-shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}

/* \u2500\u2500 Toast \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-toast-container{position:fixed;bottom:24px;right:24px;z-index:9999;display:flex;flex-direction:column;gap:8px;pointer-events:none}
.sz-toast{background:var(--sz-surface);border-radius:12px;padding:12px 16px;font-size:.875rem;box-shadow:0 8px 24px rgba(0,0,0,.18);border-left:4px solid var(--sz-primary);display:flex;align-items:center;gap:10px;pointer-events:all;animation:sz-toast-in .2s ease;max-width:360px;color:var(--sz-on-surface)}
.sz-toast-success{border-left-color:#2e7d32}
.sz-toast-error  {border-left-color:var(--sz-error)}
.sz-toast-warning{border-left-color:#f57c00}
@keyframes sz-toast-in{from{transform:translateX(24px);opacity:0}to{transform:none;opacity:1}}

/* \u2500\u2500 Card variantes \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-card-flat{box-shadow:none;border:1px solid color-mix(in srgb,var(--sz-on-surface) 10%,transparent)}
.sz-card-interactive{cursor:pointer;transition:transform .15s,box-shadow .15s}
.sz-card-interactive:hover{transform:translateY(-2px);box-shadow:0 8px 28px rgba(0,0,0,.13)}
.sz-card-interactive:active{transform:translateY(0)}

/* \u2500\u2500 Bot\xF3n con loading \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-btn.sz-loading{pointer-events:none;opacity:.75}
.sz-btn.sz-loading::after{content:'';display:inline-block;width:14px;height:14px;border:2px solid currentColor;border-top-color:transparent;border-radius:50%;animation:sz-spin .6s linear infinite;margin-left:6px}

/* \u2500\u2500 Input variantes \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-input-error,.sz-textarea-error,.sz-select-error{border-color:var(--sz-error)!important}
.sz-input-error:focus,.sz-textarea-error:focus,.sz-select-error:focus{box-shadow:0 0 0 3px color-mix(in srgb,var(--sz-error) 15%,transparent)!important}
.sz-input-success,.sz-textarea-success{border-color:#2e7d32!important}
.sz-input-success:focus,.sz-textarea-success:focus{box-shadow:0 0 0 3px rgba(46,125,50,.15)!important}
.sz-field{display:flex;flex-direction:column;gap:6px;width:100%}
.sz-field-hint{font-size:.8rem;opacity:.65}
.sz-field-error{font-size:.8rem;color:var(--sz-error)}

/* \u2500\u2500 Animaciones extra \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
@keyframes sz-slide-up{from{transform:translateY(12px);opacity:0}to{transform:none;opacity:1}}
@keyframes sz-slide-down{from{transform:translateY(-12px);opacity:0}to{transform:none;opacity:1}}
@keyframes sz-bounce{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@keyframes sz-pulse{0%,100%{opacity:1}50%{opacity:.4}}
.sz-slide-up  {animation:sz-slide-up   .2s ease both}
.sz-slide-down{animation:sz-slide-down .2s ease both}
.sz-bounce    {animation:sz-bounce     .6s ease infinite}
.sz-pulse     {animation:sz-pulse      1.2s ease infinite}

/* \u2500\u2500 Estado \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-active   {opacity:1;font-weight:600}
.sz-disabled {opacity:.4;pointer-events:none;cursor:not-allowed}
.sz-loading  {opacity:.6;cursor:wait;pointer-events:none}
.sz-selected {outline:2px solid var(--sz-primary);outline-offset:2px}
.sz-error-state  {border-color:var(--sz-error)!important;color:var(--sz-error)}
.sz-success-state{color:#2e7d32}
.sz-clickable{cursor:pointer;user-select:none;-webkit-tap-highlight-color:transparent}
.sz-hoverable:hover{background:color-mix(in srgb,var(--sz-primary) 7%,transparent)}

/* \u2500\u2500 Texto sem\xE1ntico \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-text-primary{color:var(--sz-primary)}
.sz-text-error  {color:var(--sz-error)}
.sz-text-success{color:#2e7d32}
.sz-text-warning{color:#f57c00}
.sz-text-muted  {opacity:.55}

/* \u2500\u2500 Sombras \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-shadow-sm{box-shadow:0 1px 4px rgba(0,0,0,.08)}
.sz-shadow   {box-shadow:0 4px 16px rgba(0,0,0,.10)}
.sz-shadow-lg{box-shadow:0 12px 40px rgba(0,0,0,.16)}
.sz-shadow-xl{box-shadow:0 24px 64px rgba(0,0,0,.22)}
.sz-shadow-none{box-shadow:none}

/* \u2500\u2500 Border radius \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-rounded-none{border-radius:0}
.sz-rounded-sm  {border-radius:4px}
.sz-rounded     {border-radius:8px}
.sz-rounded-lg  {border-radius:16px}
.sz-rounded-xl  {border-radius:24px}
.sz-rounded-full{border-radius:9999px}

/* \u2500\u2500 Gap \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-gap-0{gap:0}.sz-gap-1{gap:4px}.sz-gap-2{gap:8px}.sz-gap-3{gap:12px}
.sz-gap-4{gap:16px}.sz-gap-5{gap:20px}.sz-gap-6{gap:24px}.sz-gap-8{gap:32px}

/* \u2500\u2500 Overflow \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-overflow-hidden {overflow:hidden}
.sz-overflow-auto   {overflow:auto}
.sz-overflow-x-auto {overflow-x:auto}
.sz-overflow-y-auto {overflow-y:auto}
.sz-overflow-x-hidden{overflow-x:hidden}

/* \u2500\u2500 Posici\xF3n \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-relative{position:relative}
.sz-absolute{position:absolute}
.sz-fixed   {position:fixed}
.sz-sticky  {position:sticky;top:0;z-index:10}

/* \u2500\u2500 Flex / Grid utilidades \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-flex        {display:flex}
.sz-inline-flex {display:inline-flex}
.sz-grid-auto   {display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:16px}
.sz-items-start {align-items:flex-start}
.sz-items-center{align-items:center}
.sz-items-end   {align-items:flex-end}
.sz-justify-start  {justify-content:flex-start}
.sz-justify-center {justify-content:center}
.sz-justify-end    {justify-content:flex-end}
.sz-justify-between{justify-content:space-between}
.sz-flex-col    {flex-direction:column}
.sz-flex-row    {flex-direction:row}
.sz-flex-1      {flex:1 1 0}
.sz-flex-none   {flex:none}
.sz-self-start  {align-self:flex-start}
.sz-self-center {align-self:center}
.sz-self-end    {align-self:flex-end}
.sz-self-stretch{align-self:stretch}

/* \u2500\u2500 Display \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-block       {display:block}
.sz-inline-block{display:inline-block}
.sz-inline      {display:inline}
.sz-contents    {display:contents}

/* \u2500\u2500 Dimensiones \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-w-auto {width:auto}
.sz-w-half {width:50%}
.sz-w-full {width:100%}
.sz-h-full {height:100%}
.sz-h-screen{height:100vh}
.sz-min-h-0{min-height:0}
.sz-max-w-sm {max-width:24rem}
.sz-max-w-md {max-width:36rem}
.sz-max-w-lg {max-width:48rem}
.sz-max-w-xl {max-width:64rem}
.sz-max-w-full{max-width:100%}

/* \u2500\u2500 Tema claro expl\xEDcito \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
/* Fuerza tema claro en cualquier elemento, incluso dentro de sz-dark        */
.sz-light, [data-theme="light"] {
  --sz-bg: #f6f8fa;
  --sz-surface: #ffffff;
  --sz-on-surface: #1c1b1f;
  --sz-primary: #6750A4;
  --sz-on-primary: #ffffff;
  --sz-error: #b3261e;
  background: var(--sz-bg);
  color: var(--sz-on-surface);
}

/* Toggle autom\xE1tico seg\xFAn preferencia del sistema (sin JS) */
@media (prefers-color-scheme: dark) {
  :root:not(.sz-light):not([data-theme="light"]) {
    --sz-bg: #121212;
    --sz-surface: #1e1e1e;
    --sz-on-surface: #e3e3e3;
    --sz-primary: #d0bcff;
    --sz-on-primary: #381e72;
    --sz-error: #f2b8b5;
  }
}

/* Transici\xF3n suave al cambiar de tema */
html, body, .sz-card, .sz-modal, .sz-toast, .sz-input, .sz-textarea, .sz-select {
  transition: background-color .25s ease, color .25s ease, border-color .25s ease;
}

/* \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550 */
/* Componentes de App                                                         */
/* \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550 */

/* \u2500\u2500 App Shell \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
/* Layout ra\xEDz de app: toolbar + (sidebar | contenido) + statusbar           */
.sz-app-shell {
  display: grid;
  grid-template-rows: auto 1fr auto;
  grid-template-columns: auto 1fr;
  grid-template-areas:
    "toolbar  toolbar"
    "sidebar  main"
    "statusbar statusbar";
  height: 100vh;
  width: 100vw;
  overflow: hidden;
  background: var(--sz-bg);
  color: var(--sz-on-surface);
}
.sz-app-shell.sz-no-sidebar {
  grid-template-columns: 1fr;
  grid-template-areas:
    "toolbar"
    "main"
    "statusbar";
}

/* \u2500\u2500 Toolbar \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-toolbar {
  grid-area: toolbar;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 8px;
  height: 48px;
  background: var(--sz-surface);
  border-bottom: 1px solid color-mix(in srgb, var(--sz-on-surface) 8%, transparent);
  user-select: none;
  z-index: 100;
  flex-shrink: 0;
}
.sz-toolbar-title {
  font-size: .9rem;
  font-weight: 600;
  padding: 0 8px;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sz-toolbar-sep {
  width: 1px;
  height: 20px;
  background: color-mix(in srgb, var(--sz-on-surface) 12%, transparent);
  margin: 0 4px;
  flex-shrink: 0;
}
.sz-toolbar-spacer { flex: 1; }

/* Toolbar draggable (frameless) */
.sz-toolbar-drag {
  -webkit-app-region: drag;
  flex: 1;
  height: 100%;
  min-width: 20px;
}
.sz-toolbar-drag * { -webkit-app-region: no-drag; }

/* Botones de toolbar */
.sz-toolbar-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--sz-on-surface);
  cursor: pointer;
  font-size: .85rem;
  transition: background .12s;
  flex-shrink: 0;
  font-family: inherit;
}
.sz-toolbar-btn:hover  { background: color-mix(in srgb, var(--sz-on-surface) 8%, transparent); }
.sz-toolbar-btn:active { background: color-mix(in srgb, var(--sz-on-surface) 14%, transparent); }
.sz-toolbar-btn.sz-active { background: color-mix(in srgb, var(--sz-primary) 15%, transparent); color: var(--sz-primary); }
.sz-toolbar-btn-wide { width: auto; padding: 0 10px; gap: 6px; font-size: .82rem; font-weight: 500; }

/* \u2500\u2500 Sidebar \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-sidebar {
  grid-area: sidebar;
  display: flex;
  flex-direction: column;
  width: 220px;
  background: var(--sz-surface);
  border-right: 1px solid color-mix(in srgb, var(--sz-on-surface) 8%, transparent);
  overflow-y: auto;
  overflow-x: hidden;
  flex-shrink: 0;
  z-index: 50;
  transition: width .2s ease;
}
.sz-sidebar.sz-collapsed { width: 48px; }
.sz-sidebar.sz-collapsed .sz-sidebar-label { display: none; }
.sz-sidebar.sz-collapsed .sz-sidebar-section-title { display: none; }

.sz-sidebar-section { padding: 8px 0; }
.sz-sidebar-section-title {
  font-size: .7rem;
  font-weight: 700;
  letter-spacing: .08em;
  text-transform: uppercase;
  opacity: .45;
  padding: 8px 14px 4px;
}
.sz-sidebar-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  margin: 1px 6px;
  border-radius: 8px;
  cursor: pointer;
  font-size: .875rem;
  color: var(--sz-on-surface);
  text-decoration: none;
  transition: background .12s, color .12s;
  user-select: none;
  white-space: nowrap;
  overflow: hidden;
}
.sz-sidebar-item:hover  { background: color-mix(in srgb, var(--sz-on-surface) 6%, transparent); }
.sz-sidebar-item.sz-active {
  background: color-mix(in srgb, var(--sz-primary) 12%, transparent);
  color: var(--sz-primary);
  font-weight: 600;
}
.sz-sidebar-icon {
  width: 20px;
  text-align: center;
  flex-shrink: 0;
  font-size: 1rem;
}
.sz-sidebar-label { flex: 1; overflow: hidden; text-overflow: ellipsis; }
.sz-sidebar-badge {
  background: var(--sz-primary);
  color: var(--sz-on-primary);
  font-size: .65rem;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 99px;
  flex-shrink: 0;
}
.sz-sidebar-divider {
  height: 1px;
  background: color-mix(in srgb, var(--sz-on-surface) 8%, transparent);
  margin: 4px 12px;
}

/* \u2500\u2500 Main content \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-main {
  grid-area: main;
  overflow: auto;
  position: relative;
  display: flex;
  flex-direction: column;
}

/* \u2500\u2500 Statusbar \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-statusbar {
  grid-area: statusbar;
  display: flex;
  align-items: center;
  gap: 0;
  height: 24px;
  padding: 0 8px;
  background: var(--sz-primary);
  color: var(--sz-on-primary);
  font-size: .72rem;
  user-select: none;
  flex-shrink: 0;
  z-index: 100;
  overflow: hidden;
}
.sz-statusbar-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0 8px;
  height: 100%;
  cursor: default;
  transition: background .12s;
  white-space: nowrap;
}
.sz-statusbar-item:hover { background: rgba(255,255,255,.12); cursor: pointer; }
.sz-statusbar-sep { width: 1px; height: 14px; background: rgba(255,255,255,.25); margin: 0 2px; }
.sz-statusbar-spacer { flex: 1; }

/* \u2500\u2500 Context Menu \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-context-menu {
  position: fixed;
  background: var(--sz-surface);
  border: 1px solid color-mix(in srgb, var(--sz-on-surface) 12%, transparent);
  border-radius: 10px;
  padding: 4px;
  min-width: 180px;
  box-shadow: 0 8px 32px rgba(0,0,0,.22);
  z-index: 99999;
  animation: sz-fade-in .1s ease;
  font-size: .875rem;
}
.sz-context-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 10px;
  border-radius: 7px;
  cursor: pointer;
  color: var(--sz-on-surface);
  transition: background .1s;
  white-space: nowrap;
  user-select: none;
}
.sz-context-item:hover { background: color-mix(in srgb, var(--sz-primary) 10%, transparent); color: var(--sz-primary); }
.sz-context-item.sz-danger:hover { background: color-mix(in srgb, var(--sz-error) 10%, transparent); color: var(--sz-error); }
.sz-context-item:active { background: color-mix(in srgb, var(--sz-primary) 18%, transparent); }
.sz-context-item-icon { width: 16px; text-align: center; opacity: .7; flex-shrink: 0; }
.sz-context-item-shortcut { margin-left: auto; opacity: .4; font-size: .75rem; font-family: ui-monospace, monospace; }
.sz-context-sep { height: 1px; background: color-mix(in srgb, var(--sz-on-surface) 8%, transparent); margin: 3px 8px; }
.sz-context-item.sz-disabled { opacity: .35; pointer-events: none; }

/* \u2500\u2500 Panels (split view) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-panels {
  display: flex;
  width: 100%;
  height: 100%;
  overflow: hidden;
}
.sz-panels.sz-vertical { flex-direction: column; }
.sz-panel {
  overflow: auto;
  position: relative;
  flex: 1 1 0;
  min-width: 0;
  min-height: 0;
}
.sz-panel-resizer {
  flex-shrink: 0;
  background: color-mix(in srgb, var(--sz-on-surface) 7%, transparent);
  transition: background .15s;
  position: relative;
  z-index: 10;
}
.sz-panels:not(.sz-vertical) .sz-panel-resizer {
  width: 4px;
  cursor: col-resize;
}
.sz-panels.sz-vertical .sz-panel-resizer {
  height: 4px;
  cursor: row-resize;
}
.sz-panel-resizer:hover,
.sz-panel-resizer.sz-dragging { background: var(--sz-primary); }

/* \u2500\u2500 Drag & Drop \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-draggable {
  cursor: grab;
  user-select: none;
}
.sz-draggable:active { cursor: grabbing; }
.sz-draggable.sz-dragging {
  opacity: .5;
  outline: 2px dashed var(--sz-primary);
  outline-offset: 2px;
}
.sz-drop-zone {
  border: 2px dashed color-mix(in srgb, var(--sz-on-surface) 20%, transparent);
  border-radius: 12px;
  transition: border-color .15s, background .15s;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 80px;
}
.sz-drop-zone.sz-drag-over {
  border-color: var(--sz-primary);
  background: color-mix(in srgb, var(--sz-primary) 8%, transparent);
}

/* \u2500\u2500 Breadcrumb \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-breadcrumb {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: .82rem;
  flex-wrap: wrap;
  color: var(--sz-on-surface);
  opacity: .7;
}
.sz-breadcrumb-item { cursor: pointer; }
.sz-breadcrumb-item:hover { color: var(--sz-primary); opacity: 1; }
.sz-breadcrumb-item.sz-active { opacity: 1; font-weight: 600; cursor: default; }
.sz-breadcrumb-sep { opacity: .35; user-select: none; }

/* \u2500\u2500 Empty state \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 48px 24px;
  text-align: center;
  opacity: .6;
}
.sz-empty-icon { font-size: 3rem; line-height: 1; }
.sz-empty-title { font-size: 1rem; font-weight: 600; }
.sz-empty-desc { font-size: .875rem; max-width: 280px; line-height: 1.5; }

/* \u2500\u2500 Kbd / Shortcut \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
kbd, .sz-kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--sz-on-surface) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--sz-on-surface) 18%, transparent);
  border-bottom-width: 2px;
  border-radius: 5px;
  padding: 1px 6px;
  font-family: ui-monospace, monospace;
  font-size: .75rem;
  line-height: 1.6;
  white-space: nowrap;
}

/* \u2500\u2500 Chip / Tag \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 99px;
  font-size: .8rem;
  background: color-mix(in srgb, var(--sz-on-surface) 8%, transparent);
  color: var(--sz-on-surface);
  border: 1px solid color-mix(in srgb, var(--sz-on-surface) 12%, transparent);
  cursor: default;
  user-select: none;
  white-space: nowrap;
}
.sz-chip-close {
  opacity: .5;
  cursor: pointer;
  font-size: .75rem;
  transition: opacity .12s;
  line-height: 1;
}
.sz-chip-close:hover { opacity: 1; }
.sz-chip-primary { background: color-mix(in srgb, var(--sz-primary) 15%, transparent); color: var(--sz-primary); border-color: color-mix(in srgb, var(--sz-primary) 25%, transparent); }

/* \u2500\u2500 Scrollbar app (m\xE1s estrecha) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-main::-webkit-scrollbar,
.sz-sidebar::-webkit-scrollbar,
.sz-panel::-webkit-scrollbar { width: 3px; height: 3px; }
.sz-main::-webkit-scrollbar-thumb,
.sz-sidebar::-webkit-scrollbar-thumb,
.sz-panel::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--sz-on-surface) 20%, transparent); border-radius: 3px; }

/* \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550 */
/* Spork CSS v3.1 \u2014 Adiciones sobre v2.1                                      */
/* \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550 */

/* \u2500\u2500 Tokens nuevos: success y warning \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
:root {
  --sz-success: #2e7d32;
  --sz-warning: #f57c00;
  --sz-on-success: #ffffff;
  --sz-on-warning: #ffffff;
}
.sz-dark, [data-theme="dark"] {
  --sz-success: #66bb6a;
  --sz-warning: #ffa726;
}
@media (prefers-color-scheme: dark) {
  :root:not(.sz-light):not([data-theme="light"]) {
    --sz-success: #66bb6a;
    --sz-warning: #ffa726;
  }
}

/* \u2500\u2500 Badge variantes \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-badge-primary { background: color-mix(in srgb, var(--sz-primary) 15%, transparent); color: var(--sz-primary); }
.sz-badge-success { background: color-mix(in srgb, var(--sz-success) 15%, transparent); color: var(--sz-success); }
.sz-badge-warning { background: color-mix(in srgb, var(--sz-warning) 15%, transparent); color: var(--sz-warning); }
.sz-badge-error   { background: color-mix(in srgb, var(--sz-error)   15%, transparent); color: var(--sz-error);   }

/* \u2500\u2500 Alert variantes \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-alert-success { background: color-mix(in srgb, var(--sz-success) 10%, transparent); border-left-color: var(--sz-success); }
.sz-alert-warning { background: color-mix(in srgb, var(--sz-warning) 10%, transparent); border-left-color: var(--sz-warning); }

/* \u2500\u2500 Color sem\xE1ntico \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-on-success { color: var(--sz-success); }
.sz-on-warning { color: var(--sz-warning); }

/* \u2500\u2500 Drag & Drop (sortable lists) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-drag-handle {
  cursor: grab;
  opacity: .4;
  user-select: none;
  padding: 0 6px;
  font-size: 1rem;
  flex-shrink: 0;
  transition: opacity .12s;
}
.sz-drag-handle:hover { opacity: 1; }
.sz-drag-handle:active { cursor: grabbing; }

[draggable="true"] {
  cursor: grab;
  transition: opacity .15s, box-shadow .15s, transform .15s;
}
[draggable="true"]:active { cursor: grabbing; }

.sz-dragging {
  opacity: .3;
  transform: scale(.98);
}
.sz-drag-over-item {
  box-shadow: 0 -2px 0 var(--sz-primary) inset !important;
  background: color-mix(in srgb, var(--sz-primary) 6%, transparent) !important;
}

/* \u2500\u2500 Tooltip direcciones \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
/* bottom */
.sz-tooltip-wrap .sz-tooltip-bottom {
  position: absolute;
  top: calc(100% + 8px);
  bottom: auto;
  left: 50%;
  transform: translateX(-50%);
  background: #1c1b1f;
  color: #fff;
  font-size: .78rem;
  padding: 5px 10px;
  border-radius: 7px;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity .15s;
  z-index: 9997;
}
.sz-tooltip-wrap .sz-tooltip-bottom::after {
  content: '';
  position: absolute;
  bottom: 100%;
  left: 50%;
  transform: translateX(-50%);
  border: 5px solid transparent;
  border-bottom-color: #1c1b1f;
}
/* left */
.sz-tooltip-wrap .sz-tooltip-left {
  position: absolute;
  right: calc(100% + 8px);
  left: auto;
  bottom: auto;
  top: 50%;
  transform: translateY(-50%);
  background: #1c1b1f;
  color: #fff;
  font-size: .78rem;
  padding: 5px 10px;
  border-radius: 7px;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity .15s;
  z-index: 9997;
}
.sz-tooltip-wrap .sz-tooltip-left::after {
  content: '';
  position: absolute;
  left: 100%;
  top: 50%;
  transform: translateY(-50%);
  border: 5px solid transparent;
  border-left-color: #1c1b1f;
}
/* right */
.sz-tooltip-wrap .sz-tooltip-right {
  position: absolute;
  left: calc(100% + 8px);
  right: auto;
  bottom: auto;
  top: 50%;
  transform: translateY(-50%);
  background: #1c1b1f;
  color: #fff;
  font-size: .78rem;
  padding: 5px 10px;
  border-radius: 7px;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity .15s;
  z-index: 9997;
}
.sz-tooltip-wrap .sz-tooltip-right::after {
  content: '';
  position: absolute;
  right: 100%;
  top: 50%;
  transform: translateY(-50%);
  border: 5px solid transparent;
  border-right-color: #1c1b1f;
}
.sz-tooltip-wrap:hover .sz-tooltip-bottom,
.sz-tooltip-wrap:hover .sz-tooltip-left,
.sz-tooltip-wrap:hover .sz-tooltip-right { opacity: 1; }

/* \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550 */
/* Spork CSS v3.2 \u2014 Mejoras rescatadas de la versi\xF3n @layer (todo CSS plano)  */
/* \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550 */

/* \u2500\u2500 Tokens z-index \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
:root { --sz-z-overlay: 1000; --sz-z-modal: 1001; --sz-z-toast: 1100; }

/* \u2500\u2500 Accesibilidad: foco visible solo con teclado \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
:where(button, a, input, select, textarea, [tabindex]):focus-visible {
  outline: 3px solid color-mix(in srgb, var(--sz-primary) 48%, transparent);
  outline-offset: 2px;
}
:where(button, a, input, select, textarea, [tabindex]):focus:not(:focus-visible) { outline: none; }
button:disabled, [aria-disabled="true"] { cursor: not-allowed; }
[aria-busy="true"] { cursor: progress; }
.sz-switch input:focus-visible ~ .sz-switch-track {
  outline: 3px solid color-mix(in srgb, var(--sz-primary) 48%, transparent);
  outline-offset: 2px;
}

/* \u2500\u2500 Formularios \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
/* Select con flecha visible */
.sz-select {
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1l5 5 5-5' stroke='%236750A4' stroke-width='1.8' fill='none' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 14px center;
  appearance: none;
}
.sz-dark .sz-select, [data-theme="dark"] .sz-select {
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1l5 5 5-5' stroke='%23d0bcff' stroke-width='1.8' fill='none' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
}
.sz-input-success:focus, .sz-textarea-success:focus { box-shadow: 0 0 0 3px color-mix(in srgb, var(--sz-success) 15%, transparent) !important; }
.sz-input-success, .sz-textarea-success { border-color: var(--sz-success) !important; }

/* Switch / slider: detalles */
.sz-switch:hover .sz-switch-track { filter: brightness(1.1); }
.sz-switch-label { color: var(--sz-on-surface); }
.sz-slider { accent-color: var(--sz-primary); height: 6px; }
.sz-slider::-webkit-slider-thumb { width: 20px; height: 20px; cursor: pointer; }
.sz-slider::-moz-range-thumb { width: 20px; height: 20px; cursor: pointer; }

/* Tooltip tambi\xE9n al enfocar con teclado */
.sz-tooltip-wrap:focus-within .sz-tooltip,
.sz-tooltip-wrap:focus-within .sz-tooltip-bottom,
.sz-tooltip-wrap:focus-within .sz-tooltip-left,
.sz-tooltip-wrap:focus-within .sz-tooltip-right { opacity: 1; }

/* Drop zone clicable */
.sz-drop-zone { cursor: pointer; }
.sz-drop-zone:hover { border-color: var(--sz-primary); background: color-mix(in srgb, var(--sz-primary) 5%, transparent); }

/* Modal usa los tokens z-index */
.sz-modal-overlay { z-index: var(--sz-z-overlay); }
.sz-modal { z-index: var(--sz-z-modal); }
.sz-toast-container { z-index: var(--sz-z-toast); }

/* Scrollbars Firefox */
.sz-sidebar, .sz-main, .sz-panel {
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--sz-on-surface) 20%, transparent) transparent;
}

/* \u2500\u2500 App shell responsive (m\xF3vil) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
@media (max-width: 767px) {
  .sz-app-shell:not(.sz-mobile-sidebar-open) {
    grid-template-columns: 1fr;
    grid-template-areas: "toolbar" "main" "statusbar";
  }
  .sz-app-shell:not(.sz-mobile-sidebar-open) .sz-sidebar { display: none; }
  .sz-app-shell.sz-mobile-sidebar-open { grid-template-columns: 220px minmax(0, 1fr); }
}
.sz-mobile-only { display: none; }
@media (max-width: 479px) {
  .sz-btn.sz-btn-mobile-full { width: 100%; }
  .sz-mobile-only { display: initial; }
}

/* \u2500\u2500 Utilidades extra \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.sz-row-center { justify-content: center; }
.sz-row-end    { justify-content: flex-end; }
.sz-vertical   { flex-direction: column; }
.sz-flex-wrap  { flex-wrap: wrap; }
.sz-m-1{margin:4px}.sz-m-2{margin:8px}.sz-m-3{margin:12px}.sz-m-4{margin:16px}.sz-m-auto{margin:auto}
.sz-mt-4{margin-top:32px}.sz-mb-4{margin-bottom:32px}
.sz-p-4{padding:16px}.sz-p-6{padding:24px}.sz-p-8{padding:32px}

/* \u2500\u2500 Animaciones extra \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
@keyframes sz-slide-in-down { from { transform: translateY(16px) scale(.97); opacity: 0; } to { transform: none; opacity: 1; } }

/* \u2500\u2500 Fallback para navegadores sin color-mix() \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
@supports not (color: color-mix(in srgb, red, blue)) {
  .sz-card { border-color: rgba(103, 80, 164, .12); }
  .sz-divider { background: rgba(28, 27, 31, .10); }
  .sz-btn-filled { box-shadow: 0 4px 12px rgba(103, 80, 164, .35); }
  .sz-input, .sz-textarea, .sz-select { border-color: rgba(28, 27, 31, .20); }
}

/* \u2500\u2500 Respeta "reducir movimiento" del sistema \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: .01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .01ms !important;
    scroll-behavior: auto !important;
  }
}

/* \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550 */
/* Spork CSS v3.3 \u2014 Compat Tailwind (antes tw-mini.css)                       */
/* Utilidades SIN prefijo sz- con los nombres de Tailwind que usa Spork Studio.*/
/* Colores fijos (no siguen el tema). El reset de borde de tw-mini se omite:   */
/* spork.css ya trae box-sizing y reset de margin/padding.                     */
/* \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550 */
.flex{display:flex}.inline-flex{display:inline-flex}.flex-col{flex-direction:column}
.items-center{align-items:center}.justify-between{justify-content:space-between}.justify-center{justify-content:center}
.gap-2{gap:.5rem}.gap-3{gap:.75rem}
.w-full{width:100%}.w-4{width:1rem}.w-7{width:1.75rem}
.h-full{height:100%}.h-2{height:.5rem}.h-4{height:1rem}.h-7{height:1.75rem}.h-8{height:2rem}.h-20{height:5rem}.h-24{height:6rem}
.p-0{padding:0}.px-3{padding-left:.75rem;padding-right:.75rem}.px-4{padding-left:1rem;padding-right:1rem}
.py-1{padding-top:.25rem;padding-bottom:.25rem}.py-2{padding-top:.5rem;padding-bottom:.5rem}
.py-2\\.5{padding-top:.625rem;padding-bottom:.625rem}.py-3{padding-top:.75rem;padding-bottom:.75rem}
.text-xs{font-size:.75rem;line-height:1rem}.text-sm{font-size:.875rem;line-height:1.25rem}
.text-base{font-size:1rem;line-height:1.5rem}.text-2xl{font-size:1.5rem;line-height:2rem}.text-3xl{font-size:1.875rem;line-height:2.25rem}
.font-medium{font-weight:500}.font-semibold{font-weight:600}.leading-none{line-height:1}
.tracking-wide{letter-spacing:.025em}.tracking-widest{letter-spacing:.1em}
.uppercase{text-transform:uppercase}.underline{text-decoration:underline}.text-left{text-align:left}
.text-gray-400{color:#9ca3af}.text-gray-600{color:#4b5563}.text-gray-700{color:#374151}.text-violet-700{color:#6d28d9}
.bg-white{background:#fff}.bg-transparent{background:transparent}.bg-gray-50{background:#f9fafb}.bg-gray-100{background:#f3f4f6}
.bg-gray-200{background:#e5e7eb}.bg-gray-900{background:#111827}.bg-violet-50{background:#f5f3ff}
.border{border-width:1px}.border-0{border-width:0}.border-b{border-bottom-width:1px}.border-collapse{border-collapse:collapse}
.border-gray-100{border-color:#f3f4f6}.border-gray-200{border-color:#e5e7eb}.border-gray-300{border-color:#d1d5db}
.rounded{border-radius:.25rem}.rounded-lg{border-radius:.5rem}.rounded-xl{border-radius:.75rem}
.shadow-sm{box-shadow:0 1px 2px 0 rgba(0,0,0,.05)}
.overflow-hidden{overflow:hidden}.cursor-pointer{cursor:pointer}.select-none{user-select:none;-webkit-user-select:none}
.transition-all{transition:all .15s cubic-bezier(.4,0,.2,1)}
.hover\\:bg-gray-50:hover{background:#f9fafb}
.focus\\:border-violet-500:focus{border-color:#8b5cf6}
.focus\\:ring-1:focus{box-shadow:0 0 0 1px #8b5cf6}.focus\\:ring-violet-500:focus{--tw-ring:#8b5cf6}
/* tarjetas dentro de una fila: se reparten el ancho en vez de ocupar cada una la l\xEDnea entera */
.sz-row>.sz-card{width:auto;flex:1 1 0;min-width:0}
`;var ui_default=`/* ui.js \u2014 renderizador de widgets para spkui (una sola capa para C, Python, V, PHP, JS, Go\u2026).
 *
 * Los lenguajes NO escriben HTML: mandan un \xE1rbol (JSON) con nombres de HTML y este fichero lo pinta con spork.css.
 *   Ui.build({ theme, primary, state:{clave:valor}, c:[ {t:"input", id:"freq", type:"range", min:430, max:440}, \u2026 ] })
 *
 * El VOCABULARIO (etiquetas y atributos) est\xE1 definido una sola vez, en SCHEMA. De ah\xED salen:
 *   \xB7 el validador (atributo mal escrito \u2192 error con sugerencia),
 *   \xB7 la conversi\xF3n de tipos (los bindings pueden mandar todo como texto: "430" \u2192 430),
 *   \xB7 y la tabla de UI.md (check_ui.js comprueba que documento y esquema coinciden).
 *
 * Reglas: \`id\` \xFAnico por widget y es el nombre del evento que llega al programa: spkui_emit(id, {v: valor}).
 *         input/select crean un estado con su id; \`bind\` lo leen otros widgets (se resuelve aqu\xED, sin viaje al programa).
 * Desde el programa (spkui_eval): Ui.set(clave, valor) \xB7 Ui.plot(id, [..]) \xB7 Ui.push(id, v) \xB7 Ui.every(nombre, ms) \xB7 Ui.cancel(nombre)
 * Programa dentro de la propia p\xE1gina (Spork): Ui.on(id, fn) recibe los eventos aqu\xED, sin spkui_emit.
 * Avisos al programa: spkui_emit("ui:error", {v:"\u2026"}) y spkui_emit("ui:warn", \u2026).
 */
(function (g) {
  "use strict";

  /* \u2550\u2550 1. VOCABULARIO \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
   * tipos de atributo: "str" | "num" | "bool" | "opts" | "any" | [valores permitidos]
   * \`box\`: admite hijos (c).  \`req\`: atributos obligatorios.  \`html\`: existe en HTML (false = a\xF1adido propio). */
  var COMMON = { id: "str", "class": "str", style: "str" };
  var TEXT = { text: "str", bind: "str", dec: "num" };
  var SCHEMA = {
    div:      { html: true,  box: true,  attrs: {} },
    row:      { html: false, box: true,  attrs: { align: ["start", "center", "end"] } },
    col:      { html: false, box: true,  attrs: {} },
    card:     { html: false, box: true,  attrs: {} },
    h1:       { html: true,  attrs: TEXT },
    h2:       { html: true,  attrs: TEXT },
    h3:       { html: true,  attrs: TEXT },
    p:        { html: true,  attrs: TEXT },
    span:     { html: true,  attrs: TEXT },
    hr:       { html: true,  attrs: {} },
    button:   { html: true,  attrs: { text: "str", variant: ["filled", "outlined", "text", "danger"], size: ["sm", "lg"], disabled: "bool" } },
    input:    { html: true,  req: ["id"], attrs: {
                  type: ["range", "text", "number", "password", "checkbox"], value: "any", checked: "bool",
                  min: "num", max: "num", step: "num", placeholder: "str", disabled: "bool", live: "bool", text: "str" } },
    select:   { html: true,  req: ["id", "options"], attrs: { options: "opts", value: "str", disabled: "bool" } },
    progress: { html: true,  req: ["bind"], attrs: { bind: "str", min: "num", max: "num" } },
    canvas:   { html: true,  req: ["id"], attrs: { width: "num", height: "num" } },
    alert:    { html: false, attrs: { text: "str", bind: "str", dec: "num", variant: ["success", "warning", "error"] } },
    plot:     { html: false, req: ["id"], attrs: { height: "num", ymin: "num", ymax: "num", points: "num" } },
    html:     { html: false, attrs: { html: "str", text: "str" } }
  };

  /* \u2550\u2550 2. VALIDACI\xD3N Y CONVERSI\xD3N \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550 */
  function lev(a, b) {                                          // distancia de edici\xF3n con transposici\xF3n (stpe \u2192 step = 1)
    var m = a.length, n = b.length, d = [], i, j;
    for (i = 0; i <= m; i++) { d[i] = [i]; }
    for (j = 1; j <= n; j++) d[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[m][n];
  }
  function closest(word, list) {
    var best = null, bd = 3;
    list.forEach(function (w) { var d = lev(String(word).toLowerCase(), w); if (d < bd) { bd = d; best = w; } });
    return best;
  }
  function hint(word, list) { var s = closest(word, list); return s ? ' \xBFQuisiste decir "' + s + '"?' : ""; }

  function parseOpts(v) {                                       // "a=Uno|b=Dos" o [["a","Uno"],\u2026]
    if (Array.isArray(v)) return v.map(function (o) { return Array.isArray(o) ? [String(o[0]), String(o[1] == null ? o[0] : o[1])] : [String(o), String(o)]; });
    return String(v).split("|").filter(function (s) { return s.length; }).map(function (s) {
      var i = s.indexOf("="); return i < 0 ? [s, s] : [s.slice(0, i), s.slice(i + 1)];
    });
  }
  function coerce(v, kind) {                                    // devuelve {v} o {err}
    if (kind === "str") return { v: String(v) };
    if (kind === "num") { var x = typeof v === "number" ? v : (v === "" ? NaN : Number(v)); return isFinite(x) ? { v: x } : { err: "debe ser un n\xFAmero (recib\xED " + JSON.stringify(v) + ")" }; }
    if (kind === "bool") {
      if (v === true || v === 1 || v === "" || /^(true|1|yes|on)$/i.test(String(v))) return { v: true };
      if (v === false || v === 0 || /^(false|0|no|off)$/i.test(String(v))) return { v: false };
      return { err: "debe ser true o false (recib\xED " + JSON.stringify(v) + ")" };
    }
    if (kind === "opts") { var o = parseOpts(v); return o.length ? { v: o } : { err: "no tiene ninguna opci\xF3n (formato \\"valor=Texto|valor=Texto\\")" }; }
    if (kind === "any") return { v: v };
    if (Array.isArray(kind)) return kind.indexOf(String(v)) >= 0 ? { v: String(v) } : { err: "valor no v\xE1lido " + JSON.stringify(v) + "; admite: " + kind.join(", ") + hint(v, kind) };
    return { v: v };
  }
  function label(n, idx) { return "<" + n.t + (n.id ? " id=" + n.id : "") + ">" + (n.id ? "" : " n\xBA " + (idx + 1)); }

  /* Recorre el \xE1rbol: devuelve una copia normalizada y la lista de problemas [{level, msg}]. */
  function check(tree) {
    var issues = [], ids = {}, keys = {}, binds = [];
    function err(m) { issues.push({ level: "error", msg: m }); }
    function warn(m) { issues.push({ level: "warn", msg: m }); }
    Object.keys(tree.state || {}).forEach(function (k) { keys[k] = 1; });

    function walk(list) {
      var out = [];
      (list || []).forEach(function (raw, idx) {
        var n = {}, def = SCHEMA[raw && raw.t];
        if (!def) {
          err("etiqueta desconocida <" + (raw && raw.t) + ">." + hint(raw && raw.t, Object.keys(SCHEMA)));
          return;
        }
        var tag = raw.t, where = label(raw, idx);
        n.t = tag;
        Object.keys(raw).forEach(function (k) {
          if (k === "t") return;
          if (k === "c") { if (def.box) n.c = walk(raw.c); else err(where + ": una etiqueta <" + tag + "> no admite hijos."); return; }
          var kind = def.attrs[k] !== undefined ? def.attrs[k] : COMMON[k];
          if (kind === undefined) {
            err(where + ': atributo desconocido "' + k + '".' + hint(k, Object.keys(def.attrs).concat(Object.keys(COMMON))));
            return;
          }
          var r = coerce(raw[k], kind);
          if (r.err) err(where + ': "' + k + '" ' + r.err); else n[k] = r.v;
        });
        (def.req || []).forEach(function (k) { if (n[k] === undefined) err(where + ': falta el atributo obligatorio "' + k + '".'); });
        if (n.id !== undefined) {
          if (!/^[A-Za-z0-9_.:\\-]+$/.test(n.id)) err(where + ': id "' + n.id + '" no v\xE1lido (solo letras, n\xFAmeros y _ . : -).');
          if (ids[n.id]) err("id repetido: \\"" + n.id + "\\" (cada widget necesita un id \xFAnico).");
          ids[n.id] = 1;
        }
        if (tag === "input" || tag === "select") { if (n.id) keys[n.id] = 1; }
        if (tag === "input") {
          var ty = n.type || "text";
          if (ty === "range" && n.min !== undefined && n.max !== undefined && !(n.min < n.max)) err(where + ": min (" + n.min + ") debe ser menor que max (" + n.max + ").");
          if (n.step !== undefined && !(n.step > 0)) err(where + ": step debe ser mayor que 0.");
          if (ty !== "range" && ty !== "number" && (n.min !== undefined || n.max !== undefined || n.step !== undefined)) warn(where + ": min/max/step solo tienen efecto con type=range o number.");
          if (ty === "checkbox" && n.value !== undefined) warn(where + ": un checkbox usa \\"checked\\", no \\"value\\".");
        }
        if (tag === "button" && !n.id) warn(where + ": sin id, el programa no recibir\xE1 su evento.");
        if (n.bind !== undefined) binds.push([where, n.bind]);
        if (tag === "html" && n.html === undefined) n.html = n.text || "";
        out.push(n);
      });
      return out;
    }
    var c = walk(tree.c);
    binds.forEach(function (b) {
      if (!keys[b[1]]) warn(b[0] + ': bind="' + b[1] + '" no corresponde a ning\xFAn input/select ni a un estado inicial.' + hint(b[1], Object.keys(keys)));
    });
    return { tree: { theme: tree.theme, primary: tree.primary, state: tree.state || {}, c: c }, issues: issues };
  }

  /* \u2550\u2550 3. ESTADO (usa Spork si est\xE1; si no, un almac\xE9n m\xEDnimo con el mismo contrato) \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550 */
  var store = (g.__state = g.__state || {}), watchers = {};
  function get(k) { return store[k]; }
  function set(k, v) {
    if (Object.is(store[k], v)) return v;
    if (g.Spork && g.Spork.set) g.Spork.set(k, v); else store[k] = v;
    (watchers[k] || []).slice().forEach(function (fn) { fn(v); });
    return v;
  }
  function watch(k, fn) { (watchers[k] = watchers[k] || []).push(fn); fn(get(k)); }

  var hnd = {};                                                  // manejadores locales: Ui.on(id, fn) \u2014 el programa corre en la propia p\xE1gina (Spork)
  function emit(id, v) {
    var f = hnd[id] || (id.indexOf("ui:") !== 0 && hnd["*"] ? function (x) { hnd["*"](id, x); } : null);
    if (f) { try { f(v); } catch (e) { if (g.console) console.error("[ui] error en manejador de " + id + ":", e); } return; }
    var d = v === undefined ? {} : { v: v };
    if (typeof g.spkui_emit === "function") g.spkui_emit(id, d);
    else if (g.console && id.indexOf("ui:") !== 0) console.log("[ui] evento", id, d);
  }
  function report(issues) {
    issues.forEach(function (i) {
      if (g.console) (i.level === "error" ? console.error : console.warn)("[ui] " + i.msg);
      emit("ui:" + i.level, i.msg);
    });
  }

  /* \u2550\u2550 4. DOM \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550 */
  function mk(tag, cls, parent) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }
  function fmt(tpl, v, dec) {                                   // "Valor: {} MHz"
    if (typeof v === "number" && dec != null && dec >= 0) v = v.toFixed(dec);
    if (v === undefined || v === null) v = "";
    return tpl == null ? String(v) : String(tpl).replace("{}", String(v));
  }
  function bindText(el, n) {
    if (n.bind == null) { el.textContent = n.text == null ? "" : n.text; return; }
    watch(n.bind, function (v) { el.textContent = fmt(n.text, v, n.dec); });
  }

  /* Gr\xE1fica de l\xEDneas simple (canvas) */
  var plots = {};
  function cssVar(name, dflt) { var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); return v || dflt; }
  function drawPlot(p) {
    var cv = p.cv, dpr = g.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    var c = cv.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    var d = p.data, n = d.length, lo = p.ymin, hi = p.ymax, i;
    if (lo == null || hi == null || lo === hi) {                // autoescala
      lo = Infinity; hi = -Infinity;
      for (i = 0; i < n; i++) { if (d[i] < lo) lo = d[i]; if (d[i] > hi) hi = d[i]; }
      if (!isFinite(lo)) { lo = 0; hi = 1; }
      if (lo === hi) { lo -= 1; hi += 1; }
    }
    c.strokeStyle = cssVar("--sz-on-surface", "#888"); c.globalAlpha = 0.15; c.lineWidth = 1;
    for (var k = 1; k < 4; k++) { var gy = Math.round(h * k / 4) + 0.5; c.beginPath(); c.moveTo(0, gy); c.lineTo(w, gy); c.stroke(); }
    c.globalAlpha = 1;
    if (n < 2) return;
    c.strokeStyle = cssVar("--sz-primary", "#6200ee"); c.lineWidth = 2; c.lineJoin = "round"; c.beginPath();
    var padY = 10, padX = 6;                                     // margen interior: la l\xEDnea nunca roza el borde de la tarjeta
    for (i = 0; i < n; i++) {
      var t = (d[i] - lo) / (hi - lo); t = t < 0 ? 0 : t > 1 ? 1 : t;   // fuera de rango: se aplana en el borde del eje
      var x = padX + (w - 2 * padX) * i / (n - 1), y = h - padY - t * (h - 2 * padY);
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.stroke();
  }
  function schedule(p) { if (p.raf) return; p.raf = requestAnimationFrame(function () { p.raf = 0; drawPlot(p); }); }

  /* Constructores (reciben el nodo YA validado y convertido) */
  var B = {};
  ["h1", "h2", "h3", "p", "span"].forEach(function (t) { B[t] = function (n, parent) { var e = mk(t, "", parent); bindText(e, n); return e; }; });
  B.hr = function (n, parent) { return mk("hr", "sz-divider", parent); };
  function box(style, cls) {
    return function (n, parent, build) {
      var e = mk("div", cls, parent); e.style.cssText = style;
      (n.c || []).forEach(function (ch) { build(ch, e); });
      return e;
    };
  }
  B.div  = box("display:flex;flex-direction:column;gap:.75rem;width:100%", "");
  B.col  = box("display:flex;flex-direction:column;gap:.75rem;width:100%", "sz-col");
  B.row  = function (n, parent, build) {                        // por defecto centrada (aspecto de app m\xF3vil); align=start la lleva a la izquierda
    var e = mk("div", "sz-row", parent), J = { start: "flex-start", center: "center", end: "flex-end" };
    e.style.cssText = "display:flex;flex-direction:row;gap:.75rem;align-items:center;flex-wrap:wrap;justify-content:" + J[n.align || "center"];
    (n.c || []).forEach(function (ch) { build(ch, e); });
    return e;
  };
  B.card = box("display:flex;flex-direction:column;gap:.75rem", "sz-card");

  B.button = function (n, parent) {
    var e = mk("button", "sz-btn sz-btn-" + (n.variant || "filled") + (n.size ? " sz-btn-" + n.size : ""), parent);
    e.type = "button"; if (n.id) e.id = n.id; if (n.disabled) e.disabled = true;
    bindText(e, n);
    e.addEventListener("click", function () { if (n.id) emit(n.id); });
    return e;
  };
  B.input = function (n, parent) {
    var ty = n.type || "text", e, host;
    function wire(readFn, writeFn, evt) {
      watch(n.id, function (v) { writeFn(e, v); });
      e.addEventListener(evt, function () { var v = readFn(e); set(n.id, v); emit(n.id, v); });
    }
    function writeVal(el, v) { if (v != null && String(el.value) !== String(v)) el.value = v; }
    if (ty === "checkbox") {
      host = mk("label", "", parent); host.style.cssText = "display:inline-flex;align-items:center;gap:.5rem;cursor:pointer";
      e = mk("input", "", host); e.type = "checkbox";
      mk("span", "", host).textContent = n.text || "";
      wire(function (x) { return x.checked; }, function (x, v) { x.checked = !!v; }, "change");
    } else if (ty === "range") {
      host = mk("div", "", parent); host.style.width = "100%";
      e = mk("input", "", host); e.type = "range"; e.style.width = "100%";
      e.min = n.min !== undefined ? n.min : 0; e.max = n.max !== undefined ? n.max : 100; e.step = n.step !== undefined ? n.step : "any";
      wire(function (x) { return Number(x.value); }, writeVal, n.live === false ? "change" : "input");
    } else {
      host = e = mk("input", "sz-input", parent); e.type = ty;
      if (n.placeholder) e.placeholder = n.placeholder;
      if (ty === "number") { if (n.min !== undefined) e.min = n.min; if (n.max !== undefined) e.max = n.max; if (n.step !== undefined) e.step = n.step; }
      wire(function (x) { return ty === "number" ? Number(x.value) : x.value; }, writeVal, n.live ? "input" : "change");
    }
    e.id = n.id; if (n.disabled) e.disabled = true;
    return host;
  };
  B.select = function (n, parent) {
    var e = mk("select", "sz-select", parent); e.id = n.id; if (n.disabled) e.disabled = true;
    n.options.forEach(function (o) { var op = mk("option", "", e); op.value = o[0]; op.textContent = o[1]; });
    watch(n.id, function (v) { if (v != null && e.value !== String(v)) e.value = v; });
    e.addEventListener("change", function () { set(n.id, e.value); emit(n.id, e.value); });
    return e;
  };
  B.progress = function (n, parent) {
    var wrap = mk("div", "sz-progress", parent), bar = mk("div", "sz-progress-bar", wrap);
    var lo = n.min !== undefined ? n.min : 0, hi = n.max !== undefined ? n.max : 100;
    watch(n.bind, function (v) { var p = hi === lo ? 0 : (Number(v) - lo) / (hi - lo) * 100; bar.style.width = Math.max(0, Math.min(100, p || 0)) + "%"; });
    return wrap;
  };
  B.alert = function (n, parent) { var e = mk("div", "sz-alert" + (n.variant ? " sz-alert-" + n.variant : ""), parent); bindText(e, n); return e; };
  B.html = function (n, parent) { var e = mk("div", "", parent); e.innerHTML = n.html || ""; return e; };   // HTML propio del desarrollador
  B.canvas = function (n, parent) { var e = mk("canvas", "", parent); e.id = n.id; e.width = n.width || 300; e.height = n.height || 150; return e; };
  B.plot = function (n, parent) {
    var cv = mk("canvas", "sz-card", parent); cv.id = n.id;
    cv.style.cssText = "width:100%;height:" + (n.height || 160) + "px;padding:0;display:block";
    var p = plots[n.id] = { cv: cv, data: [], ymin: n.ymin, ymax: n.ymax, max: n.points || 512, raf: 0 };
    g.addEventListener("resize", function () { schedule(p); });
    schedule(p); return cv;
  };

  function declare(list) {                                      // estado inicial impl\xEDcito de input/select
    (list || []).forEach(function (n) {
      if (n.t === "input" && !(n.id in store)) {
        var ty = n.type || "text";
        store[n.id] = ty === "checkbox" ? !!n.checked
          : n.value !== undefined ? (ty === "range" || ty === "number" ? Number(n.value) : String(n.value))
          : ty === "range" ? (n.min !== undefined ? n.min : 0) : ty === "number" ? 0 : "";
      }
      if (n.t === "select" && !(n.id in store)) store[n.id] = n.value !== undefined ? n.value : (n.options[0] ? n.options[0][0] : "");
      if (n.c) declare(n.c);
    });
  }
  function build(n, parent) {
    var f = B[n.t], el = f(n, parent, build);
    if (el && n["class"]) n["class"].split(/\\s+/).forEach(function (c) { if (c) el.classList.add(c); });
    if (el && n.style) el.style.cssText += ";" + n.style;
    return el;
  }

  g.Ui = {
    schema: SCHEMA, common: COMMON,
    validate: function (tree) { return check(tree).issues; },
    build: function (tree) {
      var res = check(tree); report(res.issues);                // se pinta igualmente lo que se pueda
      tree = res.tree;
      var root = document.getElementById("app") || document.body;
      if (tree.theme === "dark") { document.documentElement.classList.add("sz-dark"); document.body.classList.add("sz-dark"); }
      if (tree.primary) document.documentElement.style.setProperty("--sz-primary", tree.primary);
      document.body.style.margin = "0";
      root.style.cssText = "padding:16px;display:flex;flex-direction:column;gap:.75rem;box-sizing:border-box;min-height:100vh";
      Object.keys(tree.state).forEach(function (k) { store[k] = tree.state[k]; });
      declare(tree.c);
      tree.c.forEach(function (n) { build(n, root); });
      if (g.Spork && g.Spork.init) g.Spork.init(store);
      emit("ui:ready");                                         // el programa ya puede llamar a Ui.set / Ui.plot / ui_plot_data
    },
    set: set, get: get,
    plot: function (id, arr) { var p = plots[id]; if (!p) return; p.data = arr.slice(-p.max); schedule(p); },
    push: function (id, v) {
      var p = plots[id]; if (!p) return;
      if (Array.isArray(v)) Array.prototype.push.apply(p.data, v); else p.data.push(v);
      if (p.data.length > p.max) p.data.splice(0, p.data.length - p.max);
      schedule(p);
    },
    // temporizador en la p\xE1gina (no bloquea al programa): cada \`ms\` llega el evento \`name\` (sin datos)
    every: function (name, ms) {
      Ui_cancel(name);
      timers[name] = setInterval(function () { emit(name); }, Math.max(10, +ms || 100));
    },
    cancel: function (name) { Ui_cancel(name); },
    // programa dentro de la p\xE1gina (Spork): Ui.on("freq", function (v) {\u2026}); "*" recibe (id, v) del resto; "ui:ready" = ventana construida
    on: function (id, fn) { hnd[id] = fn; }
  };
  var timers = {};
  function Ui_cancel(name) { if (timers[name] !== undefined) { clearInterval(timers[name]); delete timers[name]; } }
})(window);
`;var A={sporkJs:"",sporkCss:"",chart:"",uiJs:""},setAssets=a=>{Object.assign(A,a)};setAssets({sporkJs:spork_default,sporkCss:spork_default2,uiJs:ui_default});var UNICODE_LETTER=/^\p{L}$/u;function isAlpha(c){let code=c.charCodeAt(0);return code>=65&&code<=90||code>=97&&code<=122||code===95||code===36||code===64?!0:code>127&&UNICODE_LETTER.test(c)}function isAlNum(c){return isAlpha(c)||isDigit(c)}function isDigit(c){let code=c.charCodeAt(0);return code>=48&&code<=57}function isIdentSuffix(c){return c==="?"||c==="!"}function isWhitespace(c){return c===" "||c==="	"||c==="\r"}var KEYWORDS=new Set(["def","class","struct","enum","if","else","elif","return","and","or","not","while","case","when","otherwise","for","in","pass","begin","rescue","ensure","do","then","foreach","unless","until","break","next","continue","loop","yield","import","from","as","async","await","is","try","except","finally","global","fn","new","let","mut"]),BOOLS=new Set(["true","false","True","False"]),NILS=new Set(["nil","None","null"]),KEYWORD_ALIASES={foreach:"for",continue:"next",begin:"try",rescue:"except",ensure:"finally",catch:"except",fn:"def"},TWO_CHAR_OPS={"++":"INC_DEC","--":"INC_DEC","**":"OPERATOR","//":"OPERATOR","==":"OPERATOR","!=":"OPERATOR",">=":"OPERATOR","<=":"OPERATOR","&&":"OPERATOR","||":"OPERATOR","+=":"OPERATOR","-=":"OPERATOR","*=":"OPERATOR","/=":"OPERATOR","%=":"OPERATOR","&=":"OPERATOR","|=":"OPERATOR","^=":"OPERATOR","<<":"OPERATOR",">>":"OPERATOR","->":"ARROW","=>":"FAT_ARROW","|>":"PIPE","..":"RANGE"};function isOperatorChar(c){return c==="="||c==="+"||c==="-"||c==="*"||c==="/"||c==="<"||c===">"||c==="!"||c==="%"||c==="&"||c==="^"||c==="?"}function tokenize(code){let tokens=[],comments=[],isOwn=()=>{let t=tokens[tokens.length-1];return!t||t.type==="NEWLINE"||t.line<line},line=1,i=0,len=code.length;for(;i<len;){let ch=code[i];if(ch===`
`){tokens.push({type:"NEWLINE",value:`
`,line}),line++,i++;continue}if(isWhitespace(ch)){i++;continue}if(ch===";"){tokens.push({type:"NEWLINE",value:`
`,line}),i++;continue}if(ch==="#"&&code[i+1]==="="){let cStart=i,cLine=line,cOwn=isOwn();i+=2;let depth=1;for(;i<len&&depth>0;){if(code[i]===`
`&&line++,code[i]==="#"&&code[i+1]==="="){depth++,i+=2;continue}if(code[i]==="="&&code[i+1]==="#"){depth--,i+=2;continue}i++}comments.push({line:cLine,text:code.slice(cStart,i),own:cOwn});continue}if(ch==="#"){let cStart=i;for(;i<len&&code[i]!==`
`;)i++;comments.push({line,text:code.slice(cStart,i).replace(/\s+$/,""),own:isOwn()});continue}if(ch==="/"&&code[i+1]==="*"){for(i+=2;i<len;){if(code[i]===`
`&&line++,code[i]==="*"&&code[i+1]==="/"){i+=2;break}i++}continue}if(ch==="/"&&code[i+1]!=="/"&&code[i+1]!=="*"&&code[i+1]!=="="&&code[i+1]!==" "){let prev=tokens[tokens.length-1],cmdArg=prev&&prev.type==="IDENTIFIER"&&code[i-1]===" ";if(!(prev&&!cmdArg&&(["IDENTIFIER","NUMBER","STRING","BOOL","NIL","RPAREN","BRACKET_R","BRACE_R","INC_DEC"].includes(prev.type)||prev.type==="KEYWORD"&&!["return","and","or","not","if","unless","while","until","in","when","case","then","else","yield","await"].includes(prev.value)))){let j=i+1,cls=!1,closed=!1;for(;j<len;j++){let c=code[j];if(c===`
`)break;if(c==="\\"){j++;continue}if(c==="[")cls=!0;else if(c==="]")cls=!1;else if(c==="/"&&!cls){closed=!0;break}}if(closed){let k=j+1;for(;k<len&&/[a-z]/.test(code[k]);)k++;tokens.push({type:"REGEX",value:code.slice(i,k),line}),i=k;continue}}}if(ch==='"'&&code[i+1]==='"'&&code[i+2]==='"'){let startLine=line,str='"';for(i+=3;i<len;){if(code[i]==='"'&&code[i+1]==='"'&&code[i+2]==='"'){i+=3;break}if(code[i]===`
`&&line++,code[i]==="\\"&&i+1<len){str+=code[i],i++,str+=code[i],i++;continue}if(code[i]==='"'){str+='\\"',i++;continue}str+=code[i],i++}str+='"',tokens.push({type:"STRING",value:str,line:startLine});continue}if(ch==="p"&&code[i+1]==="y"&&code[i+2]==="t"&&code[i+3]==="h"&&code[i+4]==="o"&&code[i+5]==="n"){let after6=code[i+6]??"";if(!isAlNum(after6)&&after6!=="_"){let jp=i+6;for(;jp<len&&(isWhitespace(code[jp])||code[jp]===`
`);)code[jp]===`
`&&line++,jp++;if(jp<len&&code[jp]==="{"){jp++;let raw="",depth=1;for(;jp<len&&depth>0;){if(code[jp]==="{")depth++;else if(code[jp]==="}"&&(depth--,depth===0))break;code[jp]===`
`&&line++,raw+=code[jp],jp++}jp<len&&jp++,i=jp,tokens.push({type:"RAW_PYTHON",value:raw,line});continue}}}if(ch==="r"&&code[i+1]==="u"&&code[i+2]==="s"&&code[i+3]==="t"){let after4Rust=code[i+4]??"";if(!isAlNum(after4Rust)&&after4Rust!=="_"){let startLineRust=line,jr=i+4;for(;jr<len&&(isWhitespace(code[jr])||code[jr]===`
`);)code[jr]===`
`&&line++,jr++;if(jr<len&&code[jr]==="{"){jr++;let raw="",depth=1;for(;jr<len&&depth>0;){if(code[jr]==="{")depth++;else if(code[jr]==="}"&&(depth--,depth===0))break;code[jr]===`
`&&line++,raw+=code[jr],jr++}jr<len&&jr++,i=jr,tokens.push({type:"RAW_RUST",value:raw,line:startLineRust});continue}}}if(ch==="k"&&code.slice(i,i+6)==="kotlin"){let after6Kotlin=code[i+6]??"";if(!isAlNum(after6Kotlin)&&after6Kotlin!=="_"){let startLineKotlin=line,jk=i+6;for(;jk<len&&(isWhitespace(code[jk])||code[jk]===`
`);)code[jk]===`
`&&line++,jk++;if(jk<len&&code[jk]==="{"){jk++;let raw="",depth=1;for(;jk<len&&depth>0;){if(code[jk]==="{")depth++;else if(code[jk]==="}"&&(depth--,depth===0))break;code[jk]===`
`&&line++,raw+=code[jk],jk++}jk<len&&jk++,i=jk,tokens.push({type:"RAW_KOTLIN",value:raw,line:startLineKotlin});continue}}}if(ch==="s"&&code.slice(i,i+5)==="swift"){let afterSwift=code[i+5]??"";if(!isAlNum(afterSwift)&&afterSwift!=="_"){let startLineSwift=line,js=i+5;for(;js<len&&(isWhitespace(code[js])||code[js]===`
`);)code[js]===`
`&&line++,js++;if(js<len&&code[js]==="{"){js++;let raw="",depth=1;for(;js<len&&depth>0;){if(code[js]==="{")depth++;else if(code[js]==="}"&&(depth--,depth===0))break;code[js]===`
`&&line++,raw+=code[js],js++}js<len&&js++,i=js,tokens.push({type:"RAW_SWIFT",value:raw,line:startLineSwift});continue}}}if(ch==="h"&&code.slice(i,i+4)==="html"){let after=code[i+4]??"";if(!isAlNum(after)&&after!=="_"){let j=i+4;for(;j<len&&(isWhitespace(code[j])||code[j]===`
`);)code[j]===`
`&&line++,j++;if(j<len&&code[j]==="{"){i=j+1;let raw="",depth=1;for(;i<len&&depth>0;){if(code[i]==="{")depth++;else if(code[i]==="}"&&(depth--,depth===0))break;code[i]===`
`&&line++,raw+=code[i],i++}i<len&&i++,tokens.push({type:"RAW_HTML",value:raw,line});continue}}}let __jsKw=ch==="j"&&code.slice(i,i+2)==="js"?2:ch==="o"&&code.slice(i,i+13)==="on_wasm_ready"?13:0;if(__jsKw){let after=code[i+__jsKw]??"";if(!isAlNum(after)&&after!=="_"&&(i===0||!(isAlNum(code[i-1])||code[i-1]==="_"||code[i-1]==="."))){let j=i+__jsKw;for(;j<len&&(isWhitespace(code[j])||code[j]===`
`);)code[j]===`
`&&line++,j++;if(j<len&&code[j]==="{"){i=j+1;let raw="",depth=1;for(;i<len&&depth>0;){if(code[i]==="{")depth++;else if(code[i]==="}"&&(depth--,depth===0))break;code[i]===`
`&&line++,raw+=code[i],i++}i<len&&i++,tokens.push({type:"RAW_JS",value:raw,line});continue}}}if(ch==="t"&&code.slice(i,i+2)==="ts"){let after=code[i+2]??"";if(!isAlNum(after)&&after!=="_"){let j=i+2;for(;j<len&&(isWhitespace(code[j])||code[j]===`
`);)code[j]===`
`&&line++,j++;if(j<len&&code[j]==="{"){i=j+1;let raw="",depth=1;for(;i<len&&depth>0;){if(code[i]==="{")depth++;else if(code[i]==="}"&&(depth--,depth===0))break;code[i]===`
`&&line++,raw+=code[i],i++}i<len&&i++,tokens.push({type:"RAW_TS",value:raw,line});continue}}}if(ch==="b"&&code[i+1]==="u"&&code[i+2]==="n"){let after=code[i+3]??"";if(!isAlNum(after)&&after!=="_"){let startLineBun=line,j=i+3,lineBeforeScan=line;for(;j<len&&isWhitespace(code[j]);)j++;if(j<len&&code[j]==="("){let depth=1;for(j++;j<len&&depth>0;)code[j]===`
`&&line++,code[j]==="("?depth++:code[j]===")"&&depth--,j++}for(;j<len&&(isWhitespace(code[j])||code[j]===`
`);)code[j]===`
`&&line++,j++;if(j<len&&code[j]==="{"){let jCheck=i+3;for(;jCheck<len&&isWhitespace(code[jCheck]);)jCheck++;if(jCheck<len&&code[jCheck]==="{"){i=jCheck+1;let raw="",depth=1;for(;i<len&&depth>0;){if(code[i]==="{")depth++;else if(code[i]==="}"&&(depth--,depth===0))break;code[i]===`
`&&line++,raw+=code[i],i++}i<len&&i++,tokens.push({type:"RAW_BUN",value:raw,line:startLineBun});continue}for(line=lineBeforeScan,tokens.push({type:"IDENTIFIER",value:"bun",line:startLineBun}),i+=3;i<len&&isWhitespace(code[i]);)i++;if(i<len&&code[i]==="("){for(tokens.push({type:"LPAREN",value:"(",line}),i++;i<len&&code[i]!==")";){if(isWhitespace(code[i])||code[i]===`
`){code[i]===`
`&&line++,i++;continue}if(code[i]===","){tokens.push({type:"COMMA",value:",",line}),i++;continue}if(isAlpha(code[i])){let word="";for(;i<len&&isAlNum(code[i]);)word+=code[i],i++;tokens.push({type:"IDENTIFIER",value:word,line});continue}i++}i<len&&(tokens.push({type:"RPAREN",value:")",line}),i++)}for(;i<len&&(isWhitespace(code[i])||code[i]===`
`);)code[i]===`
`&&line++,i++;if(i<len&&code[i]==="{"){let startLineBunBlock=line;i++;let raw="",depth=1;for(;i<len&&depth>0;){if(code[i]==="{")depth++;else if(code[i]==="}"&&(depth--,depth===0))break;code[i]===`
`&&line++,raw+=code[i],i++}i<len&&i++,tokens.push({type:"RAW_BUN",value:raw,line:startLineBunBlock})}continue}}}if(isAlpha(ch)){let word="";for(;i<len&&isAlNum(code[i]);)word+=code[i],i++;if(i<len&&isIdentSuffix(code[i])){let after=code[i+1]??"";!isAlNum(after)&&after!=="_"&&(word+=code[i],i++)}if((word==="f"||word==="F")&&i<len&&(code[i]==='"'||code[i]==="'")){let fquote=code[i];i++;let fstr='"';for(;i<len&&code[i]!==fquote;){if(code[i]==="\\"&&i+1<len){fstr+=code[i],i++,fstr+=code[i],i++;continue}if(code[i]===`
`){line++,fstr+=code[i],i++;continue}if(code[i]==="{"){fstr.endsWith("#")&&(fstr=fstr.slice(0,-1)),fstr+="#{",i++;let depth=1;for(;i<len&&depth>0;){let ic=code[i];if(ic==="{"){depth++,fstr+=ic,i++;continue}if(ic==="}"){if(depth--,depth===0){i++;break}fstr+=ic,i++;continue}if(ic==='"'||ic==="'"){let iq=ic;for(fstr+=iq,i++;i<len&&code[i]!==iq;){if(code[i]==="\\"&&i+1<len){fstr+=code[i],i++,fstr+=code[i],i++;continue}fstr+=code[i],i++}i<len&&(fstr+=code[i],i++);continue}fstr+=ic,i++}fstr+="}";continue}fstr+=code[i],i++}i<len&&i++,fstr+='"',tokens.push({type:"STRING",value:fstr,line});continue}if(word==="var"){tokens.push({type:"KEYWORD",value:"let",line}),tokens.push({type:"KEYWORD",value:"mut",line});continue}if(word==="val"){let prev=tokens[tokens.length-1];if((!prev||prev.type==="NEWLINE"||prev.type==="BRACE_L"||prev.type==="BRACE_R")&&/^[ \t]+[A-Za-z_]/.test(code.slice(i,i+40))&&!/^[ \t]+in\b/.test(code.slice(i,i+40))){tokens.push({type:"KEYWORD",value:"let",line});continue}}let normalized=KEYWORD_ALIASES[word]??word;KEYWORDS.has(normalized)?tokens.push({type:"KEYWORD",value:normalized,line}):BOOLS.has(word)?tokens.push({type:"BOOL",value:word.toLowerCase(),line}):NILS.has(word)?tokens.push({type:"NIL",value:word,line}):tokens.push({type:"IDENTIFIER",value:word,line});continue}if(ch==='"'||ch==="'"){let quote=ch,str=quote;for(i++;i<len&&code[i]!==quote;){if(quote==='"'&&code[i]==="\\"&&code[i+1]==="("){str+="\\(",i+=2;let pdepth=1;for(;i<len&&pdepth>0;){let pc=code[i];if(pc==="("){pdepth++,str+=pc,i++;continue}if(pc===")"){if(pdepth--,pdepth===0){str+=pc,i++;break}str+=pc,i++;continue}if(pc==='"'||pc==="'"){let piq=pc;for(str+=piq,i++;i<len&&code[i]!==piq;){if(code[i]==="\\"&&i+1<len){str+=code[i],i++,str+=code[i],i++;continue}code[i]===`
`&&line++,str+=code[i],i++}i<len&&(str+=code[i],i++);continue}pc===`
`&&line++,str+=pc,i++}continue}if(code[i]==="\\"&&i+1<len){str+=code[i],i++,str+=code[i],i++;continue}if(code[i]===`
`&&line++,quote==='"'&&code[i]==="#"&&code[i+1]==="{"){str+="#{",i+=2;let depth=1;for(;i<len&&depth>0;){let ic=code[i];if(ic==="{"){depth++,str+=ic,i++;continue}if(ic==="}"){if(depth--,depth===0){str+=ic,i++;break}str+=ic,i++;continue}if(ic==='"'||ic==="'"){let iq=ic;for(str+=iq,i++;i<len&&code[i]!==iq;){if(code[i]==="\\"&&i+1<len){str+=code[i],i++,str+=code[i],i++;continue}code[i]===`
`&&line++,str+=code[i],i++}i<len&&(str+=code[i],i++);continue}str+=ic,i++}continue}str+=code[i],i++}i<len&&(str+=code[i],i++),tokens.push({type:"STRING",value:str,line});continue}if(isDigit(ch)){let num="";if(ch==="0"&&(code[i+1]==="x"||code[i+1]==="X")){for(num="0x",i+=2;i<len;){let c=code[i];if(c>="0"&&c<="9"||c>="a"&&c<="f"||c>="A"&&c<="F")num+=c,i++;else if(c==="_")i++;else break}tokens.push({type:"NUMBER",value:String(parseInt(num,16)),line});continue}if(ch==="0"&&(code[i+1]==="b"||code[i+1]==="B")){for(num="",i+=2;i<len;)if(code[i]==="0"||code[i]==="1")num+=code[i],i++;else if(code[i]==="_")i++;else break;tokens.push({type:"NUMBER",value:String(parseInt(num,2)),line});continue}for(;i<len;)if(isDigit(code[i]))num+=code[i],i++;else if(code[i]==="_")i++;else break;if(i<len&&code[i]==="."&&i+1<len&&isDigit(code[i+1])){for(num+=code[i],i++;i<len&&isDigit(code[i]);)num+=code[i],i++;if(i<len&&(code[i]==="d"||code[i]==="D")){let after=code[i+1]??"";if(!isAlNum(after)&&after!=="_"){i++,tokens.push({type:"NUMBER",value:num+"d",line});continue}}}else{if(i<len&&code[i]==="n"){let after=code[i+1]??"";if(!isAlNum(after)&&after!=="_"){i++,tokens.push({type:"NUMBER",value:num+"n",line});continue}}if(i<len&&(code[i]==="d"||code[i]==="D")){let after=code[i+1]??"";if(!isAlNum(after)&&after!=="_"){i++,tokens.push({type:"NUMBER",value:num+"d",line});continue}}}if(i<len&&(code[i]==="e"||code[i]==="E")){let j=i+1;if((code[j]==="+"||code[j]==="-")&&j++,j<len&&isDigit(code[j]))for(num+="e"+(code[i+1]==="-"?"-":""),i=j;i<len&&isDigit(code[i]);)num+=code[i],i++}tokens.push({type:"NUMBER",value:num,line});continue}if(ch==="."&&code[i+1]==="."&&code[i+2]==="."){tokens.push({type:"RANGE",value:"...",line}),i+=3;continue}if(ch==="."&&(code[i+1]==="&"||code[i+1]==="|"||code[i+1]==="^")){tokens.push({type:"OPERATOR",value:"."+code[i+1],line}),i+=2;continue}if(ch==="~"){tokens.push({type:"OPERATOR",value:"~",line}),i++;continue}let three=code[i]+(code[i+1]??"")+(code[i+2]??"");if(three==="**="||three==="//="||three==="<<="||three===">>="||three===">>>"||three==="||="||three==="&&="){tokens.push({type:"OPERATOR",value:three,line}),i+=3;continue}let two=code[i]+(code[i+1]??""),twoType=TWO_CHAR_OPS[two];if(twoType!==void 0){tokens.push({type:twoType,value:two,line}),i+=2;continue}if(isOperatorChar(ch)){tokens.push({type:"OPERATOR",value:ch,line}),i++;continue}switch(ch){case":":tokens.push({type:"COLON",value:ch,line}),i++;continue;case",":tokens.push({type:"COMMA",value:ch,line}),i++;continue;case".":tokens.push({type:"DOT",value:ch,line}),i++;continue;case"(":tokens.push({type:"LPAREN",value:ch,line}),i++;continue;case")":tokens.push({type:"RPAREN",value:ch,line}),i++;continue;case"{":tokens.push({type:"BRACE_L",value:ch,line}),i++;continue;case"}":tokens.push({type:"BRACE_R",value:ch,line}),i++;continue;case"[":tokens.push({type:"BRACKET_L",value:ch,line}),i++;continue;case"]":tokens.push({type:"BRACKET_R",value:ch,line}),i++;continue;case"|":tokens.push({type:"PIPE",value:ch,line}),i++;continue}if(ch==="\xB4"){let str='"';for(i++;i<len&&code[i]!=="\xB4"&&code[i]!=='"'&&code[i]!==`
`;)str+=code[i++];i<len&&code[i]!==`
`&&i++,str+='"',tokens.push({type:"STRING",value:str,line});continue}throw new Error(`Unexpected token: '${ch}' at line ${line} \u2014 \xBFcomilla incorrecta? Usa " o '`)}tokens.push({type:"EOF",value:"",line});let out=[];for(let k=0;k<tokens.length;k++){if(tokens[k].type==="NEWLINE"){let j=k;for(;j<tokens.length&&tokens[j].type==="NEWLINE";)j++;if(j<tokens.length&&tokens[j].type==="DOT"){k=j-1;continue}}out.push(tokens[k])}return out.comments=comments,out}var H=null,setHost=h=>{H=h},getHost=()=>{if(!H)throw new Error("spork core: falta setHost()");return H},peekHost=()=>H,hostCwd=()=>H?.cwd??"/app",existsSync=p=>getHost().exists(p),stderrWrite=s=>{(H?.stderr??(x=>console.error(x.replace(/\n$/,""))))(s)},transformSync=(code,loader,minify=!1)=>{let t=getHost().transform;if(!t)throw new Error("sin transformador "+loader);return t(code,loader,minify)};var C={reset:"\x1B[0m",bold:"\x1B[1m",dim:"\x1B[2m",red:"\x1B[31m",yellow:"\x1B[33m",cyan:"\x1B[36m",white:"\x1B[37m",gray:"\x1B[90m"};function sporkError(kind,message,opts={}){return{kind,message,...opts}}function formatError(e,sourceLines){let kindLabel={parse:"Error de sintaxis",emit:"Error de compilaci\xF3n",runtime:"Error en ejecuci\xF3n",type:"Error de tipo",import:"Error de import"},lines=[],loc=e.line?e.file?`${e.file}:${e.line}`:`l\xEDnea ${e.line}`:e.file??"",locStr=loc?` ${C.cyan}${loc}${C.reset}`:"";lines.push(`${C.bold}${C.red}\u2718 ${kindLabel[e.kind]}${C.reset}${locStr}`),lines.push(`  ${C.white}${e.message}${C.reset}`);let srcLine=e.source??(sourceLines&&e.line?sourceLines[e.line-1]:void 0);if(srcLine!==void 0){let lineNum=e.line??"?",numPad=String(lineNum).padStart(4);lines.push(""),lines.push(`${C.gray}${numPad} \u2502${C.reset} ${srcLine}`);let col=e.col??guessCol(srcLine,e.message);if(col>0){let arrow=" ".repeat(col-1)+"^";lines.push(`${C.gray}     \u2502${C.reset} ${C.red}${arrow}${C.reset}`)}}return e.hint&&(lines.push(""),lines.push(`  ${C.yellow}\u{1F4A1} ${e.hint}${C.reset}`)),lines.join(`
`)}function guessCol(sourceLine,message){let m=message.match(/found '([^']+)'|token '([^']+)'|'([^']+)'/);if(!m)return 0;let token=m[1]??m[2]??m[3];if(!token||token==="EOF")return 0;let idx=sourceLine.indexOf(token);return idx>=0?idx+1:0}function parseParserError(raw,file,sourceLines){let m=raw.match(/^(.*?)\s*\(line (\d+),\s*found '([^']*)'\)\s*$/);if(m){let[,msg,lineStr,found]=m,line=parseInt(lineStr),source=sourceLines?.[line-1];return sporkError("parse",translateParseMessage(msg.trim(),found),{file,line,source,col:source&&source.indexOf(found)+1||void 0,hint:hintForParseMessage(msg.trim(),found)})}if(m=raw.match(/^(.*?)\s+at line (\d+)\s*$/),m){let[,msg,lineStr]=m,line=parseInt(lineStr),source=sourceLines?.[line-1];return sporkError("parse",translateParseMessage(msg.trim(),""),{file,line,source,hint:hintForParseMessage(msg.trim(),"")})}if(m=raw.match(/Unexpected token '([^']*)' at line (\d+)/),m){let[,token,lineStr]=m,line=parseInt(lineStr),source=sourceLines?.[line-1];return sporkError("parse",`Token inesperado: '${token}'`,{file,line,source,col:source&&source.indexOf(token)+1||void 0,hint:hintForUnexpected(token,source??"")})}return sporkError("parse",raw,{file})}function translateParseMessage(msg,found){let exact={"Expected '}'":"Falta '}' para cerrar el bloque","Expected '}' to close block":"Falta '}' para cerrar el bloque","Expected '{'":"Se esperaba '{' para abrir el bloque","Expected '{' for function body":"Falta '{' despu\xE9s de la firma de la funci\xF3n","Expected '{' for async function body":"Falta '{' despu\xE9s de la firma de async def","Expected '{' for class body":"Falta '{' despu\xE9s del nombre de la clase","Expected '{' for struct body":"Falta '{' despu\xE9s del nombre del struct","Expected '{' for try":"Falta '{' despu\xE9s de 'try'","Expected '{' for except":"Falta '{' despu\xE9s de 'except'","Expected '{' for finally":"Falta '{' despu\xE9s de 'finally'","Expected '{' for case":"Falta '{' despu\xE9s de 'case'","Expected '{' for when":"Falta '{' despu\xE9s de 'when'","Expected '{' for until":"Falta '{' despu\xE9s de 'until'","Expected '{' for do block":"Falta '{' para el bloque do","Expected '{' for lambda":"Falta '{' para la lambda","Expected ')'":"Falta ')'","Missing ')'":"Falta ')'","Missing ')' in bun(...)":"Falta ')' al cerrar los par\xE1metros de bun(...)","Expected '('":"Se esperaba '('","Expected ']'":"Falta ']'","Expected ':'":"Falta ':'","Expected ','":"Falta ',' entre argumentos","Expected 'in'":"Falta 'in' en el for","Expected loop variable":"Se esperaba el nombre de la variable del for","Expected function name":"Se esperaba el nombre de la funci\xF3n despu\xE9s de 'def'","Expected class name":"Se esperaba el nombre de la clase despu\xE9s de 'class'","Expected identifier":"Se esperaba un identificador","Expected parameter name":"Se esperaba el nombre del par\xE1metro","Expected variable name in bun(...)":"Se esperaba el nombre de la variable en bun(...)","Invalid assignment target":"El lado izquierdo de '=' no es v\xE1lido","Missing closing '|'":"Falta '|' para cerrar los par\xE1metros del bloque"};if(exact[msg])return exact[msg];let m=msg.match(/^Expected '\{' after (.+)$/);return m?`Falta '{' despu\xE9s de '${m[1]}'`:(m=msg.match(/^Expected '([^']+)'/),m?`Se esperaba '${m[1]}'${found?`, pero se encontr\xF3 '${found}'`:""}`:msg)}function hintForParseMessage(msg,found){if(msg.includes("Expected '}'")||msg.includes("to close block"))return"Comprueba que todos los bloques { } est\xE9n correctamente cerrados";if(msg.includes("Expected '{'"))return"Los bloques en Spork se abren con '{' \u2014 ejemplo: def foo() { ... }";if(msg.includes("Expected 'in'"))return"Uso correcto: for i in 1..10 { ... }  o  for x in lista { ... }";if(msg.includes("Expected ')'")||msg.includes("Missing ')'"))return"Comprueba que todos los par\xE9ntesis est\xE9n balanceados";if(msg.includes("Expected ']'"))return"Comprueba que todos los corchetes est\xE9n balanceados"}function hintForUnexpected(token,sourceLine){if(token==="=")return"\xBFQuisiste decir '==' para comparar?";if(token==="=>")return"Las lambdas en Spork usan '->': ->(x) { x + 1 }";if(token===":")return"\xBFEst\xE1s definiendo un hash? Uso: { clave: valor }";if(token==="end")return"'end' no es una palabra clave de Spork \u2014 los bloques se cierran con '}'";if(token==="EOF")return"El archivo termina de forma inesperada \u2014 \xBFfalta un '}'?";if(token==="then"||token==="do")return`Spork no usa '${token}' \u2014 los bloques se abren directamente con '{'`}var TokenCursor=class{constructor(tokens){this.tokens=tokens}tokens;pos=0;peek(offset=0){let i=this.pos+offset;return i<this.tokens.length?this.tokens[i]:this.tokens[this.tokens.length-1]}advance(){let tok=this.tokens[this.pos];return this.pos<this.tokens.length-1&&this.pos++,tok}previous(){return this.tokens[Math.max(0,this.pos-1)]}get current(){return this.pos}set current(v){this.pos=v}get line(){return this.peek().line}isAtEnd(){return this.peek().type==="EOF"}check(type){return!this.isAtEnd()&&this.peek().type===type}checkValue(type,value){let t=this.peek();return t.type===type&&t.value===value}checkKW(value){return this.checkValue("KEYWORD",value)}match(type){return this.check(type)?(this.advance(),!0):!1}matchValue(type,value){return this.checkValue(type,value)?(this.advance(),!0):!1}matchKW(value){return this.matchValue("KEYWORD",value)}expect(type,message){if(this.check(type))return this.advance();let t=this.peek();throw new Error(`${message} (line ${t.line}, found '${t.value}')`)}expectKW(value){if(this.checkKW(value))return this.advance();let t=this.peek();throw new Error(`Expected '${value}' (line ${t.line}, found '${t.value}')`)}skipNewlines(){for(;this.match("NEWLINE"););}peekPastNewlines(){let i=this.pos;for(;i<this.tokens.length&&this.tokens[i].type==="NEWLINE";)i++;return i<this.tokens.length?this.tokens[i]:this.tokens[this.tokens.length-1]}save(){return this.pos}restore(saved){this.pos=saved}speculate(fn){let saved=this.save();try{let ok=fn();return ok||this.restore(saved),ok}catch{return this.restore(saved),!1}}tokenAt(i){return i<this.tokens.length?this.tokens[i]:this.tokens[this.tokens.length-1]}get length(){return this.tokens.length}get allTokens(){return this.tokens}},BP={NONE:0,ASSIGNMENT:1,PIPE:2,TERNARY:3,OR:4,AND:5,NOT:6,EQUALITY:7,COMPARISON:8,BITOR:8.2,BITXOR:8.4,BITAND:8.6,SHIFT:9,RANGE:10,TERM:11,FACTOR:12,EXPONENT:13,UNARY:14,POSTFIX:15,CALL:16},PrattRegistry=class _PrattRegistry{prefixes=new Map;infixes=new Map;static key(type,value){return value!==void 0?`${type}:${value}`:type}registerPrefix(type,parselet,value){this.prefixes.set(_PrattRegistry.key(type,value),parselet)}registerInfix(type,parselet,value){this.infixes.set(_PrattRegistry.key(type,value),parselet)}getPrefix(token){return this.prefixes.get(_PrattRegistry.key(token.type,token.value))??this.prefixes.get(_PrattRegistry.key(token.type))}getInfix(token){return this.infixes.get(_PrattRegistry.key(token.type,token.value))??this.infixes.get(_PrattRegistry.key(token.type))}},NumberParselet={parse(token){return{type:"Literal",value:token.value,line:token.line}}},BoolParselet={parse(token){return{type:"Literal",value:token.value.toLowerCase(),line:token.line}}},NilParselet={parse(token){return{type:"Literal",value:"null",line:token.line}}},RawBunParselet={parse(token){return{type:"RawBun",params:[],line:token.line,...makeRaw({},token.value)}}},RawHtmlParselet={parse(token){return{type:"RawHtml",line:token.line,...makeRaw({},token.value)}}},StringParselet={parse(token,ctx){return parseStringLiteral(token,ctx)}};function parseStringLiteral(tok,ctx){let raw=tok.value;if(!raw.startsWith('"')||!raw.includes("#{")&&!raw.includes("\\("))return{type:"Literal",value:raw,line:tok.line};let inner=raw.slice(1,-1),spans=[],text="",i=0;for(;i<inner.length;){if(inner[i]==="\\"&&inner[i+1]==="("){text&&(spans.push({kind:"text",raw:text}),text="");let[exprSrc,next]=extractInterpExpr(inner,i+2,"(",")");i=next;let subTokens=tokenize(exprSrc.trim()),subParser=new Parser(subTokens,ctx.knownFuncs,ctx.preludeFuncs);spans.push({kind:"expr",node:subParser.parseExpression()});continue}if(inner[i]==="\\"&&i+1<inner.length){text+=inner[i]+inner[i+1],i+=2;continue}if(inner[i]==="#"&&inner[i+1]==="{"){text&&(spans.push({kind:"text",raw:text}),text="");let[exprSrc,next]=extractInterpExpr(inner,i+2,"{","}");i=next;let subTokens=tokenize(exprSrc.trim()),subParser=new Parser(subTokens,ctx.knownFuncs,ctx.preludeFuncs);spans.push({kind:"expr",node:subParser.parseExpression()});continue}text+=inner[i++]}return text&&spans.push({kind:"text",raw:text}),spans.length===1&&spans[0].kind==="text"?{type:"Literal",value:raw,line:tok.line}:{type:"InterpolatedString",spans,line:tok.line}}function extractInterpExpr(inner,start,openCh="{",closeCh="}"){let depth=1,src="",i=start;for(;i<inner.length&&depth>0;){let c=inner[i];if(c==='"'||c==="'"){let q=c;for(src+=c,i++;i<inner.length&&inner[i]!==q;){if(inner[i]==="\\"&&i+1<inner.length){src+=inner[i]+inner[i+1],i+=2;continue}src+=inner[i++]}i<inner.length&&(src+=inner[i++]);continue}if(c===openCh){depth++,src+=c,i++;continue}if(c===closeCh){if(depth--,depth===0){i++;break}src+=c,i++;continue}if((c==="["||c==="(")&&c!==openCh){let open=c,close=c==="["?"]":")";src+=c,i++;let d=1;for(;i<inner.length&&d>0;){let ic=inner[i];if(ic==='"'||ic==="'"){let q=ic;for(src+=q,i++;i<inner.length&&inner[i]!==q;){if(inner[i]==="\\"&&i+1<inner.length){src+=inner[i]+inner[i+1],i+=2;continue}src+=inner[i++]}i<inner.length&&(src+=inner[i++]);continue}if(ic===open){d++,src+=ic,i++;continue}if(ic===close){d--,src+=ic,i++;continue}src+=ic,i++}continue}src+=c,i++}return[src,i]}var GroupParselet={parse(_token,ctx){let cur=ctx.cursor;if(cur.check("RPAREN"))return cur.advance(),{type:"TupleLiteral",elements:[]};let first=ctx.parseExpr();if(cur.match("COMMA")){let elements=[first];if(!cur.check("RPAREN"))do elements.push(ctx.parseExpr());while(cur.match("COMMA"));return cur.expect("RPAREN","Missing ')' in tuple"),{type:"TupleLiteral",elements}}return cur.expect("RPAREN","Missing ')'"),first}},ArrayParselet={parse(token,ctx){let cur=ctx.cursor,elements=[];if(cur.skipNewlines(),!cur.check("BRACKET_R")){if(cur.skipNewlines(),cur.check("BRACKET_R"))return cur.advance(),{type:"ArrayLiteral",elements,line:token.line};if(cur.checkValue("RANGE","...")||cur.checkValue("OPERATOR","*")){let line=cur.peek().line;cur.advance();let arg=ctx.parseExpr();elements.push({type:"Spread",argument:arg,line}),cur.skipNewlines()}else{let firstExpr=ctx.parseExpr();if(cur.skipNewlines(),cur.checkKW("for")){cur.advance();let varName=cur.expect("IDENTIFIER","Expected variable name after 'for'").value,extraVars=[];for(;cur.match("COMMA");)cur.skipNewlines(),extraVars.push(cur.expect("IDENTIFIER","Expected variable name").value);cur.expectKW("in");let iterable=ctx.parseExpr(BP.PIPE);cur.skipNewlines();let cond;return cur.checkKW("if")&&(cur.advance(),cond=ctx.parseExpr(BP.PIPE),cur.skipNewlines()),cur.expect("BRACKET_R","Missing ']'"),{type:"ListComp",expr:firstExpr,var:varName,extraVars,iterable,cond,line:token.line}}elements.push(firstExpr),cur.skipNewlines()}for(;cur.match("COMMA")&&(cur.skipNewlines(),!cur.check("BRACKET_R"));){if(cur.checkValue("RANGE","...")||cur.checkValue("OPERATOR","*")){let line=cur.peek().line;cur.advance();let arg=ctx.parseExpr();elements.push({type:"Spread",argument:arg,line})}else elements.push(ctx.parseExpr());cur.skipNewlines()}}return cur.skipNewlines(),cur.expect("BRACKET_R","Missing ']'"),{type:"ArrayLiteral",elements,line:token.line}}},BraceParselet={parse(token,ctx){return ctx.cursor.check("PIPE")?parseBraceBlockFromOpen(token,ctx):looksLikeHash(ctx)?parseHashFromOpen(token,ctx):parseBraceBlockFromOpen(token,ctx)}};function looksLikeHash(ctx,braceConsumed=!0){let cur=ctx.cursor,i=braceConsumed?cur.current:cur.current+1;for(;i<cur.length&&cur.tokenAt(i).type==="NEWLINE";)i++;let key=cur.tokenAt(i),sep=cur.tokenAt(i+1);if(key.type==="BRACE_R"||key.type==="COLON"&&sep.type==="IDENTIFIER")return!0;if((key.type==="IDENTIFIER"||key.type==="STRING"||key.type==="NUMBER")&&(sep.type==="COLON"||sep.type==="FAT_ARROW")){if(sep.type==="FAT_ARROW"&&key.type==="IDENTIFIER"){let afterArrow=cur.tokenAt(i+2);if(!afterArrow||afterArrow.type==="NEWLINE"||afterArrow.type==="BRACE_L")return!1;let j=i+2,depth=0;for(;j<cur.length;){let t=cur.tokenAt(j);if(t.type==="BRACE_L"){depth++,j++;continue}if(t.type==="BRACE_R"){if(depth===0)break;depth--,j++;continue}if(t.type==="COMMA"&&depth===0)return!0;j++}return!1}return!0}return key.type==="IDENTIFIER"&&sep.type==="COMMA"}function parseHashFromOpen(token,ctx){let cur=ctx.cursor,pairs=[];for(;!cur.check("BRACE_R")&&!cur.isAtEnd()&&(cur.skipNewlines(),!cur.check("BRACE_R"));){if(cur.check("IDENTIFIER")){let save=cur.current,idTok=cur.advance(),nxt=cur.peek();for(;nxt.type==="NEWLINE";)cur.advance(),nxt=cur.peek();if(nxt.type==="COMMA"||nxt.type==="BRACE_R"){let key2={type:"Literal",value:`'${idTok.value.replace(/'/g,"''")}'`},val2={type:"Identifier",name:idTok.value,line:idTok.line};pairs.push([key2,val2]),cur.match("COMMA"),cur.skipNewlines();continue}cur.current=save}let key=parseHashKey(ctx);cur.check("FAT_ARROW")?cur.advance():cur.expect("COLON","Missing ':' or '=>' in hash");let val=ctx.parseExpr();pairs.push([key,val]),cur.match("COMMA"),cur.skipNewlines()}return cur.expect("BRACE_R","Missing '}'"),{type:"HashLiteral",pairs,line:token.line}}function parseHashKey(ctx){let cur=ctx.cursor;if(cur.check("COLON"))return cur.advance(),{type:"Literal",value:`'${cur.expect("IDENTIFIER","Expected symbol name after ':'").value.replace(/'/g,"''")}'`};if(cur.check("IDENTIFIER"))return{type:"Literal",value:`'${cur.advance().value.replace(/'/g,"''")}'`};if(cur.check("STRING")){let tok=cur.advance();return parseStringLiteral(tok,ctx)}if(cur.check("NUMBER"))return{type:"Literal",value:cur.advance().value};if(cur.check("KEYWORD"))return{type:"Literal",value:`'${cur.advance().value}'`};let t=cur.peek();throw new Error(`Invalid hash key at line ${t.line}: '${t.value}'`)}function parseBraceBlockFromOpen(token,ctx){let cur=ctx.cursor,params=[];if(cur.match("PIPE")){if(!cur.check("PIPE"))do params.push(cur.expect("IDENTIFIER","Expected parameter name").value);while(cur.match("COMMA"));cur.expect("PIPE","Missing closing '|'")}else cur.check("IDENTIFIER")&&cur.tokenAt(cur.current+1)?.type==="FAT_ARROW"&&(params.push(cur.advance().value),cur.advance());cur.skipNewlines();let body=[];for(;!cur.isAtEnd()&&!cur.check("BRACE_R");){if(cur.match("NEWLINE"))continue;let stmt=ctx.parseStatement();stmt&&body.push(stmt)}return cur.expect("BRACE_R","Missing '}'"),{type:"Block",params,body,line:token.line}}var LambdaParselet={parse(token,ctx){let cur=ctx.cursor,params=[];cur.check("PIPE")?(cur.advance(),cur.check("PIPE")||ctx.parseParamList(params),cur.expect("PIPE","Missing closing '|'")):cur.check("LPAREN")?(cur.advance(),cur.check("RPAREN")||ctx.parseParamList(params),cur.expect("RPAREN","Missing ')'")):cur.check("BRACE_L")&&looksLikeLambdaParams(ctx)&&(cur.advance(),cur.check("BRACE_R")||ctx.parseParamList(params),cur.expect("BRACE_R","Missing '}' for parameter list")),cur.skipNewlines(),cur.expect("BRACE_L","Expected '{' for lambda");let body=ctx.parseBraceBody();return{type:"Lambda",params,body,line:token.line}}};function looksLikeLambdaParams(ctx){let cur=ctx.cursor,i=cur.current+1;if(cur.tokenAt(i)?.type==="BRACE_R")return cur.tokenAt(i+1)?.type==="BRACE_L";for(;i<cur.length;){let t=cur.tokenAt(i);if(t.type==="OPERATOR"&&t.value==="*"){i++;continue}if(t.type!=="IDENTIFIER")return!1;if(i++,cur.tokenAt(i)?.type==="OPERATOR"&&cur.tokenAt(i)?.value==="="){i++;let depth=0;for(;i<cur.length;){let tt=cur.tokenAt(i);if(tt.type==="BRACE_L"&&depth++,tt.type==="BRACE_R"){if(depth===0)break;depth--}if(tt.type==="COMMA"&&depth===0)break;i++}}if(cur.tokenAt(i)?.type==="BRACE_R")return cur.tokenAt(i+1)?.type==="BRACE_L";if(cur.tokenAt(i)?.type==="COMMA"){i++;continue}return!1}return!1}var UnaryOpParselet=class{constructor(op,bp,rightBP){this.op=op;this.bp=bp;this.rightBP=rightBP}op;bp;rightBP;parse(_token,ctx){let argument=ctx.parseExpr(this.rightBP??this.bp);return{type:"UnaryOp",op:this.op,argument}}},PrefixIncDecParselet=class{parse(token,ctx){let op=token.value,argument=ctx.parseExpr(BP.POSTFIX);return{type:"PrefixIncDec",op,argument,line:token.line}}},AwaitParselet={parse(token,ctx){return{type:"Await",argument:ctx.parseExpr(BP.UNARY),line:token.line}}},IdentifierParselet={parse(token,ctx){let cur=ctx.cursor,rawName=token.value,name=rawName==="self"?"$this":rawName,line=token.line;if(rawName==="bun"&&!cur.check("DOT"))return parseBunExpr(token,ctx);if(cur.check("LPAREN")){cur.advance();let args=parseArgList(ctx),block=ctx.inCondition?null:ctx.parseOptionalBlock(cur.previous().line);return block&&args.push(block),/^[A-Z]/.test(name)&&name!=="$this"&&!ctx.preludeFuncs.has(name)?{type:"Call",name,args,line}:{type:"Call",name,args,line}}if(isNextTokenCallArg(ctx,line,rawName)){let args=parseArgsNoParen(ctx,line);return/^[A-Z]/.test(name)&&name!=="$this"&&!ctx.preludeFuncs.has(name)?{type:"Call",name,args,line}:{type:"Call",name,args,line}}return{type:"Identifier",name,line}}};function parseBunExpr(token,ctx){let cur=ctx.cursor,line=token.line,params=[];if(cur.check("LPAREN")){for(cur.advance();!cur.check("RPAREN")&&!cur.isAtEnd();)params.push(cur.expect("IDENTIFIER","Expected variable name in bun(...)").value),cur.match("COMMA");cur.expect("RPAREN","Missing ')' in bun(...)")}if(cur.check("RAW_BUN")){let code=cur.advance().value;return{type:"RawBun",params,line,...makeRaw({},code)}}throw new Error(`Expected bun { ... } block at line ${line}`)}function parseArgList(ctx){let cur=ctx.cursor,args=[];if(cur.skipNewlines(),!cur.check("RPAREN"))do{if(cur.skipNewlines(),cur.check("RPAREN"))break;let line=cur.peek().line;if(cur.checkValue("OPERATOR","**"))cur.advance(),args.push({type:"KwargsSpread",argument:ctx.parseExpr(),line}),cur.skipNewlines();else if(cur.checkValue("OPERATOR","*")||cur.checkValue("RANGE","..."))cur.advance(),args.push({type:"Spread",argument:ctx.parseExpr(),line}),cur.skipNewlines();else if(cur.check("IDENTIFIER")&&cur.tokenAt(cur.current+1)?.type==="COLON"){let pairs=[];for(;cur.check("IDENTIFIER")&&cur.tokenAt(cur.current+1)?.type==="COLON";){let k=cur.advance().value;cur.advance();let v=ctx.parseExpr(BP.COMPARISON-1);if(pairs.push([{type:"Literal",value:`'${k.replace(/'/g,"\\'")}'`,line},v]),!cur.checkValue("COMMA",","))break;let savedPos=cur.current;if(cur.advance(),cur.skipNewlines(),!(cur.check("IDENTIFIER")&&cur.tokenAt(cur.current+1)?.type==="COLON")){cur.current=savedPos;break}}cur.skipNewlines(),args.push({type:"HashLiteral",pairs,line,isKwargs:!0})}else if(cur.check("IDENTIFIER")&&cur.tokenAt(cur.current+1)?.type==="OPERATOR"&&cur.tokenAt(cur.current+1)?.value==="="&&cur.tokenAt(cur.current+2)?.value!==">"){let pairs=[];for(;cur.check("IDENTIFIER")&&cur.tokenAt(cur.current+1)?.type==="OPERATOR"&&cur.tokenAt(cur.current+1)?.value==="="&&cur.tokenAt(cur.current+2)?.value!==">";){let k=cur.advance().value;cur.advance();let v=ctx.parseExpr(BP.COMPARISON-1);if(pairs.push([{type:"Literal",value:`'${k.replace(/'/g,"\\'")}'`,line},v]),!cur.checkValue("COMMA",","))break;let savedPos=cur.current;if(cur.advance(),cur.skipNewlines(),!(cur.check("IDENTIFIER")&&cur.tokenAt(cur.current+1)?.type==="OPERATOR"&&cur.tokenAt(cur.current+1)?.value==="="&&cur.tokenAt(cur.current+2)?.value!==">")){cur.current=savedPos;break}}cur.skipNewlines(),args.push({type:"HashLiteral",pairs,line,isKwargs:!0})}else args.push(ctx.parseExpr()),cur.skipNewlines()}while(cur.match("COMMA")&&(cur.skipNewlines(),!cur.check("RPAREN")));return cur.expect("RPAREN","Missing ')'"),args}function parseArgsNoParen(ctx,line){let cur=ctx.cursor,args=[];for(;!cur.isAtEnd()&&cur.peek().line===line&&!cur.check("NEWLINE")&&(args.push(ctx.parseExpr()),!!cur.match("COMMA")););return args}function isNextTokenCallArg(ctx,line,funcName){let cur=ctx.cursor;if(cur.isAtEnd()||cur.peek().line!==line||!ctx.knownFuncs.has(funcName)&&!ctx.preludeFuncs.has(funcName))return!1;let t=cur.peek().type;if(["STRING","NUMBER","BOOL","NIL","LPAREN","IDENTIFIER","REGEX"].includes(t))return!0;let tk=cur.peek();return t==="KEYWORD"&&tk.value==="not"||t==="OPERATOR"&&tk.value==="!"}var BinaryOpParselet=class{constructor(bp,op,rightAssoc=!1){this.bp=bp;this.op=op;this.rightAssoc=rightAssoc}bp;op;rightAssoc;parse(left,token,ctx){let right=ctx.parseExpr(this.rightAssoc?this.bp-1:this.bp);return{type:"BinaryOp",op:this.op,left,right,line:token.line}}},IsParselet={bp:BP.EQUALITY,parse(left,token,ctx){let op="is";ctx.cursor.checkKW("not")&&(ctx.cursor.advance(),op="is not");let right=ctx.parseExpr(BP.EQUALITY);return{type:"BinaryOp",op,left,right,line:token.line}}},NotInParselet={bp:BP.EQUALITY,parse(left,token,ctx){if(!ctx.cursor.checkKW("in"))return ctx.cursor.current=ctx.cursor.current-1,left;ctx.cursor.expectKW("in");let right=ctx.parseExpr(BP.EQUALITY);return{type:"BinaryOp",op:"not in",left,right,line:token.line}}},TernaryParselet={bp:BP.TERNARY,parse(left,token,ctx){let consequent=ctx.parseExpr(0);ctx.cursor.expect("COLON","Missing ':' in ternary");let alternate=ctx.parseExpr(BP.TERNARY-1);return{type:"Ternary",test:left,consequent,alternate,line:token.line}}},RangeParselet={bp:BP.RANGE,parse(left,token,ctx){let op=token.value,to=ctx.parseExpr(BP.RANGE);return{type:"RangeOp",op,from:left,to,line:token.line}}},PipeParselet={bp:BP.PIPE,parse(left,token,ctx){ctx.cursor.skipNewlines();let right=parsePipeRhs(ctx);return{type:"Pipe",left,right,line:token.line}}};function parsePipeRhs(ctx){let cur=ctx.cursor,line=cur.line;if(cur.check("IDENTIFIER")){let tok=cur.advance(),name=tok.value;if(cur.check("LPAREN")){cur.advance();let args=parseArgList(ctx);return isPipeArgToken(ctx,tok.line,name)&&args.push(parsePipeArg(ctx,tok.line)),{type:"Call",name,args,line:tok.line}}if(isPipeArgToken(ctx,line,name)){let arg=parsePipeArg(ctx,line);return{type:"Call",name,args:[arg],line:tok.line}}return{type:"Identifier",name,line:tok.line}}return ctx.parseExpr(BP.PIPE)}function isPipeArgToken(ctx,line,funcName){let cur=ctx.cursor;if(cur.isAtEnd()||cur.peek().line!==line||!ctx.knownFuncs.has(funcName)&&!ctx.preludeFuncs.has(funcName))return!1;let t=cur.peek().type;return t==="BRACE_L"&&ctx.inCondition?!1:t==="BRACE_L"||t==="ARROW"}function parsePipeArg(ctx,_line){let cur=ctx.cursor;return cur.check("ARROW")?ctx.parseExpr(BP.PIPE):cur.check("BRACE_L")?ctx.parseBraceBlock():ctx.parseExpr(BP.PIPE)}var AssignParselet={bp:BP.ASSIGNMENT,parse(left,token,ctx){let value=ctx.parseExpr(BP.ASSIGNMENT-1),line=token.line;if(left.type==="Identifier")return{type:"Assign",name:left.name,value,line};if(left.type==="PropAccess"){let obj=left;return obj.object?.type==="Identifier"&&(obj.object.name==="self"||obj.object.name==="this"||obj.object.name==="$this")?{type:"SelfAssign",attr:obj.prop,value,line}:{type:"PropAssign",object:obj.object,prop:obj.prop,value,line}}if(left.type==="IndexAccess")return{type:"IndexAssign",object:left.object,key:left.key,value,line};throw new Error(`Invalid assignment target at line ${line}`)}},CompoundAssignParselet={bp:BP.ASSIGNMENT,parse(left,token,ctx){let op=token.value,value=ctx.parseExpr(BP.ASSIGNMENT-1),line=token.line;if(left.type==="Identifier")return{type:"CompoundAssign",name:left.name,op,value,line};if(left.type==="IndexAccess"){let binOp=op.slice(0,-1);return{type:"IndexAssign",object:left.object,key:left.key,value:{type:"BinaryOp",op:binOp,left,right:value},_compoundKey:!0,line}}if(left.type==="PropAccess"){let binOp=op.slice(0,-1),obj=left;return obj.object?.type==="Identifier"&&(obj.object.name==="self"||obj.object.name==="this"||obj.object.name==="$this")?{type:"SelfAssign",attr:obj.prop,value:{type:"BinaryOp",op:binOp,left,right:value},line}:{type:"PropAssign",object:obj.object,prop:obj.prop,value:{type:"BinaryOp",op:binOp,left,right:value},line}}throw new Error(`Invalid compound assignment target at line ${line}`)}},LogicalAssignParselet={bp:BP.ASSIGNMENT,parse(left,token,ctx){let value=ctx.parseExpr(BP.ASSIGNMENT-1),line=token.line,bin={type:"BinaryOp",op:token.value==="||="?"or":"and",left,right:value,line};if(left.type==="Identifier")return{type:"Assign",name:left.name,value:bin,line};if(left.type==="PropAccess")return{type:"PropAssign",object:left.object,prop:left.prop,value:bin,line};if(left.type==="IndexAccess")return{type:"IndexAssign",object:left.object,key:left.key,value:bin,line};throw new Error(`Invalid assignment target at line ${line}`)}},CallParselet={bp:BP.CALL,parse(left,_token,ctx){let args=parseArgList(ctx),block=ctx.inCondition?null:ctx.parseOptionalBlock(ctx.cursor.previous().line);if(block&&args.push(block),left.type==="Identifier"){let name=left.name;return/^[A-Z]/.test(name)&&name!=="$this"&&!ctx.preludeFuncs.has(name)?{type:"Call",name,args,line:left.line}:{type:"Call",name,args,line:left.line}}return left.type==="PropAccess"?{type:"Call",name:left.prop,args,isMethod:!0,object:left.object,line:left.line}:{type:"Call",name:"",callee:left,args,line:left.line??0}}},DotParselet={bp:BP.CALL,parse(left,token,ctx){let cur=ctx.cursor,propTok=cur.peek(),prop=propTok.type==="KEYWORD"&&/^[A-Za-z_]\w*$/.test(String(propTok.value))?(cur.advance(),String(propTok.value)):cur.expect("IDENTIFIER","Expected property name").value;if(cur.check("LPAREN")){cur.advance();let args=parseArgList(ctx),block2=ctx.inCondition?null:ctx.parseOptionalBlock(cur.previous().line);return block2&&args.push(block2),{type:"Call",name:prop,args,isMethod:!0,object:left,line:token.line}}let block=ctx.inCondition?null:ctx.parseOptionalBlock(cur.previous().line);return block?{type:"Call",name:prop,args:[block],isMethod:!0,object:left,line:token.line}:{type:"PropAccess",object:left,prop,line:token.line}}},IndexParselet={bp:BP.CALL,parse(left,_token,ctx){let cur=ctx.cursor;if((()=>{if(cur.check("COLON"))return!0;let depth=0,j=cur.current;for(;j<cur.length;){let t=cur.tokenAt(j);if(t.type==="BRACKET_L"||t.type==="LPAREN"||t.type==="BRACE_L"){depth++,j++;continue}if(t.type==="BRACKET_R"||t.type==="RPAREN"||t.type==="BRACE_R"){if(depth===0)break;depth--,j++;continue}if(depth===0&&t.type==="COLON")return!0;j++}return!1})()){let from=cur.check("COLON")||cur.check("BRACKET_R")?void 0:parseSlicePart(ctx);cur.expect("COLON","Missing ':' in slice");let to=cur.check("COLON")||cur.check("BRACKET_R")?void 0:parseSlicePart(ctx),step=cur.match("COLON")?cur.check("BRACKET_R")?void 0:parseSlicePart(ctx):void 0;return cur.expect("BRACKET_R","Missing ']'"),{type:"SliceAccess",object:left,from,to,step}}let key=ctx.parseExpr();return cur.expect("BRACKET_R","Missing ']'"),{type:"IndexAccess",object:left,key}}};function parseSlicePart(ctx){let cur=ctx.cursor;if(!(cur.check("COLON")||cur.check("BRACKET_R")))return ctx.parseExpr(BP.RANGE)}var PostfixParselet={bp:BP.POSTFIX,parse(left,token){return{type:"PostfixOp",op:token.value,argument:left,line:token.line}}};function parseImport(ctx){let cur=ctx.cursor,line=cur.line;if(cur.expectKW("import"),cur.match("BRACE_L")){let names=[];do names.push(cur.expect("IDENTIFIER","Expected name in import { }").value);while(cur.match("COMMA")&&!cur.check("BRACE_R"));return cur.expect("BRACE_R","Missing '}'"),cur.expectKW("from"),{type:"Import",path:stripQuotes(cur.expect("STRING","Expected path string").value),names,line}}if(cur.checkValue("OPERATOR","*")){cur.advance(),cur.expectKW("as");let alias2=cur.expect("IDENTIFIER","Expected alias name").value;return cur.expectKW("from"),{type:"Import",path:stripQuotes(cur.expect("STRING","Expected path string").value),alias:alias2,line}}let firstTok=cur.peek();if(firstTok.type==="IDENTIFIER"&&firstTok.value==="assembly"){cur.advance();let asm=stripQuotes(cur.expect("STRING","Expected assembly name").value),path2=asm,alias2,names;if(cur.matchKW("as")&&(alias2=cur.expect("IDENTIFIER","Expected alias").value),cur.check("BRACE_L")){cur.advance(),names=[];do names.push(cur.expect("IDENTIFIER","Expected type name").value);while(cur.match("COMMA")&&!cur.check("BRACE_R"));cur.expect("BRACE_R","Missing '}'")}return{type:"Import",path:path2,assembly:asm,names,alias:alias2,line}}let path=stripQuotes(cur.expect("STRING","Expected import path").value);if(cur.checkKW("from")){cur.advance();let assembly=stripQuotes(cur.expect("STRING","Expected assembly name").value);return{type:"Import",path,assembly,line}}if(cur.match("COLON")){let names=[];do names.push(cur.expect("IDENTIFIER","Expected function name after ':'").value);while(cur.match("COMMA"));return{type:"Import",path,names,line}}let alias;return cur.matchKW("as")&&(alias=cur.expect("IDENTIFIER","Expected alias").value),{type:"Import",path,alias,line}}function stripQuotes(s){return s.startsWith('"')&&s.endsWith('"')||s.startsWith("'")&&s.endsWith("'")?s.slice(1,-1):s}function parseStructFieldType(cur){let base=cur.expect("IDENTIFIER","Expected type name").value;if(cur.checkValue("OPERATOR","<")){cur.advance();let depth=1,parts=[];for(;!cur.isAtEnd()&&depth>0;){let t=cur.advance();t.value==="<"?(depth++,parts.push(t.value)):t.value===">"?(depth--,depth>0&&parts.push(t.value)):t.type!=="NEWLINE"&&parts.push(t.value)}return`${base}<${parts.join("")}>`}return base}function parseStruct(ctx){let cur=ctx.cursor,line=cur.line;cur.expectKW("struct");let name=cur.expect("IDENTIFIER","Expected struct name").value;cur.skipNewlines(),cur.checkValue("OPERATOR","=")&&cur.advance(),cur.expect("BRACE_L","Expected '{' for struct body"),cur.skipNewlines();let fields=[],methods=[];for(;!cur.check("BRACE_R")&&!cur.isAtEnd();){if(cur.match("NEWLINE"))continue;if(cur.checkKW("def")||cur.checkKW("fn")){methods.push(parseFunctionDef(ctx)),cur.skipNewlines();continue}if(cur.checkKW("async")){methods.push(parseAsyncFunctionDef(ctx)),cur.skipNewlines();continue}let mutable=!0;cur.checkKW("let")?(cur.advance(),cur.checkKW("mut")&&cur.advance()):cur.checkValue("IDENTIFIER","val")&&(cur.advance(),mutable=!1);let fieldName=cur.expect("IDENTIFIER","Expected field name").value,typeName="";cur.check("COLON")&&(cur.advance(),cur.check("IDENTIFIER")&&(typeName=parseStructFieldType(cur)));let defaultValue;cur.checkValue("OPERATOR","=")&&(cur.advance(),defaultValue=ctx.parseExpr()),fields.push({name:fieldName,typeName,mutable,defaultValue}),cur.match("COMMA"),cur.skipNewlines()}return cur.expect("BRACE_R","Missing '}' closing struct"),{type:"StructDef",name,fields,methods,line}}function parseEnum(ctx){let cur=ctx.cursor,line=cur.line;cur.expectKW("enum");let name=cur.expect("IDENTIFIER","Expected enum name").value;cur.skipNewlines(),cur.expect("BRACE_L","Expected '{' for enum body"),cur.skipNewlines();let variants=[];for(;!cur.check("BRACE_R")&&!cur.isAtEnd();){if(cur.match("NEWLINE")||cur.match("COMMA"))continue;let v=cur.expect("IDENTIFIER","Expected enum variant name").value;if(variants.includes(v))throw new Error(`enum ${name}: la variante '${v}' est\xE1 repetida (line ${cur.line})`);variants.push(v)}if(cur.expect("BRACE_R","Missing '}' closing enum"),!variants.length)throw new Error(`enum ${name}: no tiene variantes (line ${line})`);return{type:"EnumDef",name,variants,line}}function parseFunctionDef(ctx){let cur=ctx.cursor,line=cur.line,defKw=cur.peek();if(cur.expectKW("def"),cur.check("LPAREN"))throw new Error(`'fn' es palabra reservada (definir funci\xF3n): no puede ser nombre de variable ni de par\xE1metro; usa otro nombre, p. ej. 'cb' (line ${defKw.line})`);let firstName=cur.expect("IDENTIFIER","Expected function name").value,structName=null,name=firstName;cur.check("DOT")&&(cur.advance(),name=cur.expect("IDENTIFIER","Expected method name after '.'").value,structName=firstName);let params=[];cur.match("LPAREN")&&(cur.check("RPAREN")||ctx.parseParamList(params),cur.expect("RPAREN","Missing ')'"));let returnType=null;if(cur.match("ARROW"))returnType=parseTypeAnnotation(cur);else if(cur.check("COLON")){let nextTok=cur.tokenAt(cur.current+1);nextTok&&(nextTok.type==="IDENTIFIER"||nextTok.type==="LPAREN")&&(cur.advance(),returnType=parseTypeAnnotation(cur))}cur.skipNewlines(),cur.expect("BRACE_L","Expected '{' for function body");let body=ctx.parseBraceBody();return structName?{type:"MethodDef",structName,name,params,body,returnType,line}:{type:"FunctionDef",name,params,body,returnType,line}}function parseAsyncFunctionDef(ctx){let cur=ctx.cursor,line=cur.line;cur.expectKW("def");let name=cur.expect("IDENTIFIER","Expected async function name").value,params=[];cur.match("LPAREN")&&(cur.check("RPAREN")||ctx.parseParamList(params),cur.expect("RPAREN","Missing ')'"));let returnType=null;if(cur.match("ARROW"))returnType=parseTypeAnnotation(cur);else if(cur.check("COLON")){let nextTok=cur.tokenAt(cur.current+1);nextTok&&(nextTok.type==="IDENTIFIER"||nextTok.type==="LPAREN")&&(cur.advance(),returnType=parseTypeAnnotation(cur))}cur.skipNewlines(),cur.expect("BRACE_L","Expected '{' for async function body");let body=ctx.parseBraceBody();return{type:"AsyncFunctionDef",name,params,body,returnType,line}}function parseTypeAnnotation(cur){if(cur.match("LPAREN")){let types=[];do types.push(cur.expect("IDENTIFIER","Expected type name").value);while(cur.match("COMMA"));return cur.expect("RPAREN","Missing ')' in return type"),`(${types.join(", ")})`}return cur.expect("IDENTIFIER","Expected return type").value}function parseIf(ctx,keyword="if"){let cur=ctx.cursor,line=cur.line;cur.expectKW(keyword),ctx.inCondition=!0;let test=ctx.parseExpr();ctx.inCondition=!1,cur.skipNewlines(),cur.expect("BRACE_L",`Expected '{' after ${keyword}`);let consequent=ctx.parseBraceBody(),alternate;if(cur.skipNewlines(),cur.checkKW("elif"))return alternate=[parseIf(ctx,"elif")],{type:"IfStatement",test,consequent,alternate,line};if(cur.matchKW("else")){if(cur.skipNewlines(),cur.checkKW("if"))return alternate=[parseIf(ctx,"if")],{type:"IfStatement",test,consequent,alternate,line};cur.expect("BRACE_L","Expected '{' after else"),alternate=ctx.parseBraceBody()}return{type:"IfStatement",test,consequent,alternate,line}}function parseUnless(ctx){let cur=ctx.cursor,line=cur.line;cur.expectKW("unless"),ctx.inCondition=!0;let test=ctx.parseExpr();ctx.inCondition=!1,cur.skipNewlines(),cur.expect("BRACE_L","Expected '{' after unless");let consequent=ctx.parseBraceBody(),alternate;return cur.skipNewlines(),cur.matchKW("else")&&(cur.skipNewlines(),cur.expect("BRACE_L","Expected '{' after else"),alternate=ctx.parseBraceBody()),{type:"IfStatement",test:{type:"UnaryOp",op:"not",argument:test},consequent,alternate,line}}function parseWhile(ctx){let cur=ctx.cursor,line=cur.line;cur.expectKW("while");let hasParen=!1,test;{let saved=cur.save();hasParen=cur.match("LPAREN"),ctx.inCondition=!hasParen,test=ctx.parseExpr(),ctx.inCondition=!1,hasParen&&cur.expect("RPAREN","Missing ')' in while"),hasParen&&!cur.isAtEnd()&&!cur.check("BRACE_L")&&!cur.check("NEWLINE")&&cur.peek().line===line&&ctx.registry.getInfix(cur.peek())&&(cur.restore(saved),hasParen=!1,ctx.inCondition=!0,test=ctx.parseExpr(),ctx.inCondition=!1)}if(cur.skipNewlines(),cur.check("BRACE_L")){cur.advance();let body=ctx.parseBraceBody();return{type:"WhileLoop",test,body,line}}let stmt=ctx.parseStatement();return{type:"WhileLoop",test,body:stmt?[stmt]:[],line}}function parseUntil(ctx){let cur=ctx.cursor,line=cur.line;cur.expectKW("until");let hasParen=cur.match("LPAREN");ctx.inCondition=!hasParen;let test=ctx.parseExpr();if(ctx.inCondition=!1,hasParen&&cur.expect("RPAREN","Missing ')' in until"),cur.skipNewlines(),cur.check("BRACE_L")){cur.advance();let body=ctx.parseBraceBody();return{type:"WhileLoop",test:{type:"UnaryOp",op:"not",argument:test},body,line}}let stmt=ctx.parseStatement();return{type:"WhileLoop",test:{type:"UnaryOp",op:"not",argument:test},body:stmt?[stmt]:[],line}}function parseLoop(ctx){let cur=ctx.cursor,line=cur.line;return cur.expectKW("loop"),cur.skipNewlines(),cur.expect("BRACE_L","Expected '{' after 'loop'"),{type:"InfiniteLoop",body:ctx.parseBraceBody(),line}}function parseFor(ctx){let cur=ctx.cursor,line=cur.line;cur.expectKW("for");let hasParen=cur.match("LPAREN"),varName;if(cur.check("BRACKET_L")){cur.advance();let names=[];if(!cur.check("BRACKET_R"))do names.push(cur.expect("IDENTIFIER","Expected variable name in destructuring").value);while(cur.match("COMMA")&&!cur.check("BRACKET_R"));cur.expect("BRACKET_R","Missing ']' in destructuring"),varName=`[${names.join(", ")}]`}else cur.check("IDENTIFIER")&&cur.peek(1)?.type==="IDENTIFIER"&&cur.advance(),varName=cur.expect("IDENTIFIER","Expected variable name in 'for'").value;cur.expectKW("in"),ctx.inCondition=!hasParen;let iterable=ctx.parseExpr(),step;if(cur.check("IDENTIFIER")&&cur.peek().value==="step"&&(cur.advance(),step=ctx.parseExpr()),ctx.inCondition=!1,hasParen&&cur.expect("RPAREN","Missing ')' in for"),cur.skipNewlines(),cur.check("BRACE_L")){cur.advance();let body=ctx.parseBraceBody();return{type:"ForLoop",var:varName,iterable,body,step,line}}let stmt=ctx.parseStatement();return{type:"ForLoop",var:varName,iterable,body:stmt?[stmt]:[],step,line}}function parseTry(ctx){let cur=ctx.cursor,line=cur.line;cur.expectKW("try"),cur.skipNewlines(),cur.expect("BRACE_L","Expected '{' for try");let body=ctx.parseBraceBody(),rescue=[],ensure,rescueVar,rescueType;if(cur.skipNewlines(),cur.checkKW("except")||cur.checkKW("else")){cur.advance();let hasParen=cur.match("LPAREN");if(cur.check("IDENTIFIER")&&!checkBrace(cur)){let first=cur.advance().value;cur.check("IDENTIFIER")&&!checkBrace(cur)?(rescueType=first,rescueVar=cur.advance().value):/^[A-Z]/.test(first)?rescueType=first:rescueVar=first}hasParen&&cur.expect("RPAREN","Missing ')'"),cur.skipNewlines(),cur.expect("BRACE_L","Expected '{' for except"),rescue=ctx.parseBraceBody()}return cur.skipNewlines(),cur.matchKW("finally")&&(cur.skipNewlines(),cur.expect("BRACE_L","Expected '{' for finally"),ensure=ctx.parseBraceBody()),{type:"BeginRescue",body,rescue,ensure,rescueVar,rescueType,line}}function checkBrace(cur){let i=cur.current;for(;i<cur.length&&cur.tokenAt(i).type==="NEWLINE";)i++;return cur.tokenAt(i)?.type==="BRACE_L"}function parseCase(ctx){let cur=ctx.cursor,line=cur.line;cur.expectKW("case");let subject;if(cur.skipNewlines(),cur.check("BRACE_L"))subject={type:"Literal",value:"true"};else{let prevCond=ctx.inCondition;ctx.inCondition=!0;try{subject=ctx.parseExpr()}finally{ctx.inCondition=prevCond}}cur.skipNewlines(),cur.expect("BRACE_L","Expected '{' for case"),cur.skipNewlines();let whens=[],otherwise;for(;cur.checkKW("when");){cur.expectKW("when");let ranges=[],prevWhen=ctx.inCondition;ctx.inCondition=!0;try{do ranges.push(ctx.parseExpr());while(cur.match("COMMA"))}finally{ctx.inCondition=prevWhen}cur.skipNewlines(),cur.expect("BRACE_L","Expected '{' for when");let body=ctx.parseBraceBody();whens.push({ranges,body}),cur.skipNewlines()}return(cur.matchKW("else")||cur.matchKW("otherwise"))&&(cur.skipNewlines(),cur.expect("BRACE_L","Expected '{' for else/otherwise in case"),otherwise=ctx.parseBraceBody(),cur.skipNewlines()),cur.expect("BRACE_R","Expected '}' closing case"),{type:"CaseStatement",subject,whens,otherwise,line}}function extractUseFile(code){let m=/^\s*use\s*[:=]\s*["']([^"']+)["']\s*$/.exec(code);if(!m)return null;let val=m[1];return val.includes("::")?null:val}function makeRaw(base,code){let useFile=extractUseFile(code);return useFile?{...base,code:"",useFile}:{...base,code}}function parseWasmSignatureBody(cur){let fns=[];for(cur.skipNewlines();!cur.isAtEnd()&&!cur.check("BRACE_R")&&(cur.skipNewlines(),!(cur.check("BRACE_R")||cur.isAtEnd()));){let tok=cur.peek();if((tok.type==="KEYWORD"||tok.type==="IDENTIFIER")&&(tok.value==="def"||tok.value==="fn")){cur.advance();let nameTok=cur.advance(),name=nameTok.value,params=[];if(cur.check("LPAREN")){for(cur.advance();!cur.check("RPAREN")&&!cur.isAtEnd();){if(cur.check("COMMA")){cur.advance();continue}if(cur.check("RPAREN"))break;let pname=cur.advance().value,typeName=null;cur.check("COLON")&&(cur.advance(),typeName=cur.advance().value),params.push({name:pname,typeName})}cur.check("RPAREN")&&cur.advance()}let returnType=null;(cur.check("COLON")||cur.check("ARROW"))&&(cur.advance(),cur.check("IDENTIFIER")&&(returnType=cur.advance().value)),cur.skipNewlines(),fns.push({type:"FunctionDef",name,params,body:[],returnType,line:nameTok.line})}else cur.advance(),cur.skipNewlines()}return fns}function parseCrateDecl(cur){if(!(cur.check("IDENTIFIER")&&cur.peek().value==="@crate"))return null;cur.advance();let name=cur.check("STRING")?cur.advance().value.replace(/^['"\u201c\u201d]|['"\u201c\u201d]$/g,""):"";if(!name)return null;if(cur.skipNewlines(),cur.check("BRACE_L")){cur.advance();let lines=[],currentLine="",depth=1,inArray=0,lastWasString=!1;for(;!cur.isAtEnd()&&depth>0;){let tok=cur.advance();if(tok.type==="BRACE_L")depth++,currentLine+="{ ",lastWasString=!1;else if(tok.type==="BRACE_R"){if(depth--,depth===0){currentLine.trim()&&lines.push(currentLine.trim());break}currentLine+="} ",lastWasString=!1}else tok.type==="BRACKET_L"?(inArray++,currentLine+="[",lastWasString=!1):tok.type==="BRACKET_R"?(inArray--,currentLine+="]",lastWasString=!1):tok.type==="NEWLINE"?(inArray===0&&currentLine.trim()&&(lines.push(currentLine.trim()),currentLine=""),lastWasString=!1):tok.type==="STRING"?(inArray>0&&lastWasString&&(currentLine+=", "),currentLine+='"'+tok.value.replace(/^['"]|['"]$/g,"")+'"',lastWasString=!0):(currentLine+=tok.value+" ",lastWasString=!1)}let toml="{ "+lines.join(", ")+" }";return{name,version:toml}}let version=cur.check("STRING")?cur.advance().value.replace(/^['"\u201c\u201d]|['"\u201c\u201d]$/g,""):"*";return{name,version}}function parseKtDepDecl(cur){if(!(cur.check("IDENTIFIER")&&cur.peek().value==="@ktDependency"))return null;cur.advance();let dep=cur.check("STRING")?cur.advance().value.replace(/^['"\u201c\u201d]|['"\u201c\u201d]$/g,""):"";return dep||null}function parseWasmcBlock(ctx,crates=[],inside=!1){let cur=ctx.cursor,line=cur.line;return cur.advance(),cur.skipNewlines(),cur.expect("BRACE_L","Expected '{' after wasmc"),{type:"WasmcBlock",body:ctx.parseBraceBody(),line,crates,inside}}function parseWasiBlock(ctx,crates=[],inside=!1){let cur=ctx.cursor,line=cur.line;return cur.advance(),cur.skipNewlines(),cur.expect("BRACE_L","Expected '{' after wasi"),{type:"WasiBlock",body:ctx.parseBraceBody(),line,crates,inside}}function parseWasmBlock(ctx,inside=!1){let cur=ctx.cursor,line=cur.line;if(cur.advance(),cur.skipNewlines(),cur.check("STRING")){let wasmSrc=cur.advance().value.replace(/^['"]|['"]$/g,"");cur.skipNewlines(),cur.expect("BRACE_L",`Expected '{' after wasm "path"`);let body2=parseWasmSignatureBody(cur);return cur.check("BRACE_R")&&cur.advance(),{type:"WasmBlock",wasmSrc,body:body2,line,inside}}cur.expect("BRACE_L","Expected '{' after wasm"),cur.skipNewlines();let firstTok=cur.peek();if(firstTok&&firstTok.type==="IDENTIFIER"&&(firstTok.value==="use"||firstTok.value==="js")){let wasmSrc,jsSrc;for(;!cur.check("BRACE_R")&&!cur.isAtEnd()&&(cur.skipNewlines(),!cur.check("BRACE_R"));){let key=cur.advance().value;(cur.peek().type==="COLON"||cur.peek().value==="=")&&cur.advance(),cur.skipNewlines();let val=cur.advance().value.replace(/^['"]|['"]$/g,"");key==="use"?wasmSrc=val:key==="js"&&(jsSrc=val),cur.skipNewlines(),cur.peek().value===","&&cur.advance(),cur.skipNewlines()}cur.expect("BRACE_R","Expected '}' to close wasm options"),cur.skipNewlines();let body2=[];return cur.check("BRACE_L")&&(cur.advance(),body2=parseWasmSignatureBody(cur),cur.check("BRACE_R")&&cur.advance()),{type:"WasmBlock",wasmSrc,jsSrc,body:body2,line,inside}}return{type:"WasmBlock",body:ctx.parseBraceBody(),line,inside}}function parseRawBun(ctx){let cur=ctx.cursor,line=cur.line;cur.advance();let params=[];if(cur.match("LPAREN")){for(;!cur.check("RPAREN")&&!cur.isAtEnd();)params.push(cur.expect("IDENTIFIER","Expected variable name").value),cur.match("COMMA");cur.expect("RPAREN","Missing ')' in bun(...)")}if(cur.check("RAW_BUN")){let code=cur.advance().value;return{type:"RawBun",params,line,...makeRaw({},code)}}throw new Error(`Expected bun { ... } block at line ${line}`)}function parseRawPython(ctx){let cur=ctx.cursor,line=cur.line;if(cur.advance(),cur.check("RAW_PYTHON")){let code=cur.advance().value;return{type:"RawPython",line,...makeRaw({},code)}}throw new Error(`Expected python { ... } block at line ${line}`)}function parseTargetBlock(ctx){let cur=ctx.cursor,line=cur.line;if(cur.advance(),!cur.check("IDENTIFIER")||cur.peek().value!=="target")throw new Error(`@if: se esperaba 'target' en l\xEDnea ${line}`);if(cur.advance(),!cur.checkValue("OPERATOR","=="))throw new Error(`@if: se esperaba '==' en l\xEDnea ${line}, encontrado '${cur.peek().value}'`);cur.advance();let targetToken=cur.advance();if(targetToken.type!=="STRING")throw new Error(`@if: se esperaba un string de target en l\xEDnea ${line}`);let target=targetToken.value.replace(/^["']|["']$/g,"");cur.expect("BRACE_L",`@if: se esperaba '{' en l\xEDnea ${line}`);let body=ctx.parseBraceBody();return{type:"TargetBlock",target,body,line}}function parseDoBlock(ctx){let cur=ctx.cursor,line=cur.line;cur.expectKW("do");let params=[];if(cur.match("PIPE")){if(!cur.check("PIPE"))do params.push(cur.expect("IDENTIFIER","Expected parameter name").value);while(cur.match("COMMA"));cur.expect("PIPE","Missing closing '|'")}cur.skipNewlines(),cur.expect("BRACE_L","Expected '{' for do block");let body=ctx.parseBraceBody();return{type:"Block",params,body,line}}function noPost(ctx){let p=ctx,np=p.noPostfix;p.noPostfix=!0;try{return ctx.parseExpr()}finally{p.noPostfix=np}}function tryParseDestructure(ctx){let cur=ctx.cursor,startLine=cur.line,saved=cur.save();if(cur.check("LPAREN")){cur.advance();let names=[];if(cur.check("IDENTIFIER"))for(names.push(cur.advance().value);cur.match("COMMA");){if(!cur.check("IDENTIFIER"))return cur.restore(saved),null;names.push(cur.advance().value)}if(names.length>0&&cur.match("RPAREN")&&cur.checkValue("OPERATOR","=")){cur.advance();let value=noPost(ctx);if(cur.check("COMMA")){let elements=[value];for(;cur.match("COMMA");)elements.push(noPost(ctx));value={type:"ArrayLiteral",elements,line:startLine}}return{type:"DestructureAssign",names,value,line:startLine}}return cur.restore(saved),null}if(cur.check("IDENTIFIER")&&(cur.peek(1)?.type==="BRACKET_L"||cur.peek(1)?.type==="DOT")){try{let targets=[];do{let t=ctx.parseExpr(BP.ASSIGNMENT);if(!t.object&&t.type!=="IndexAccess")return cur.restore(saved),null;targets.push(t)}while(cur.match("COMMA"));if(targets.length>1&&cur.checkValue("OPERATOR","=")){cur.advance();let value=noPost(ctx);if(cur.check("COMMA")){let elements=[value];for(;cur.match("COMMA");)elements.push(noPost(ctx));value={type:"ArrayLiteral",elements,line:startLine}}return{type:"DestructureAssign",names:[],targets,value,line:startLine}}}catch{}return cur.restore(saved),null}if(cur.check("IDENTIFIER")){let names=[cur.advance().value];for(;cur.match("COMMA");){if(!cur.check("IDENTIFIER"))return cur.restore(saved),null;names.push(cur.advance().value)}if(names.length>1&&cur.checkValue("OPERATOR","=")){cur.advance();let value=noPost(ctx);if(cur.check("COMMA")){let elements=[value];for(;cur.match("COMMA");)elements.push(noPost(ctx));value={type:"ArrayLiteral",elements,line:startLine}}return{type:"DestructureAssign",names,value,line:startLine}}return cur.restore(saved),null}return null}function tryParseTypedAssign(ctx){let cur=ctx.cursor;if(!cur.check("IDENTIFIER"))return null;let saved=cur.save(),startLine=cur.line,varName=cur.advance().value;if(!cur.check("COLON")||(cur.advance(),!cur.check("IDENTIFIER")))return cur.restore(saved),null;let typeName=cur.advance().value;if(!cur.checkValue("OPERATOR","="))return cur.restore(saved),null;cur.advance();let value=ctx.parseExpr();return{type:"TypedAssign",name:varName,typeName,value,line:startLine}}function buildRegistry(){let r=new PrattRegistry;r.registerPrefix("NUMBER",NumberParselet),r.registerPrefix("BOOL",BoolParselet),r.registerPrefix("NIL",NilParselet),r.registerPrefix("STRING",StringParselet),r.registerPrefix("REGEX",{parse(token){return{type:"RegexLiteral",value:token.value,line:token.line}}}),r.registerPrefix("LPAREN",GroupParselet),r.registerPrefix("BRACKET_L",ArrayParselet),r.registerPrefix("BRACE_L",BraceParselet),r.registerPrefix("ARROW",LambdaParselet),r.registerPrefix("RAW_BUN",RawBunParselet),r.registerPrefix("RAW_HTML",RawHtmlParselet),r.registerPrefix("RAW_JS",{parse(token,_ctx){return{type:"RawJs",line:token.line,...makeRaw({},token.value)}}}),r.registerPrefix("RAW_TS",{parse(token,_ctx){return{type:"RawTs",line:token.line,...makeRaw({},token.value)}}}),r.registerPrefix("RAW_PYTHON",{parse(token,_ctx){return{type:"RawPython",line:token.line,...makeRaw({},token.value)}}}),r.registerPrefix("IDENTIFIER",IdentifierParselet),r.registerPrefix("KEYWORD",{parse(_token,ctx){return ctx.cursor.current=ctx.cursor.current-1,parseIf(ctx,"if")}},"if"),r.registerPrefix("KEYWORD",{parse(_token,ctx){return ctx.cursor.current=ctx.cursor.current-1,parseTry(ctx)}},"try"),r.registerPrefix("KEYWORD",{parse(token,ctx){let line=token.line,inner=ctx.parseExpr(BP.UNARY);if(inner.type==="Call"&&!inner.isMethod&&!inner.callee)return{type:"NewInstance",className:inner.name,args:inner.args,line};if(inner.type==="Call"&&inner.isMethod&&inner.object){let dotted=o=>o?.type==="Identifier"?o.name:o?.type==="PropAccess"&&typeof o.prop=="string"&&dotted(o.object)?dotted(o.object)+"."+o.prop:null,path=dotted(inner.object);if(path)return{type:"NewInstance",className:path+"."+inner.name,args:inner.args,line}}return inner}},"new"),r.registerPrefix("KEYWORD",{parse(token,ctx){return{type:"Identifier",name:"import",line:token.line}}},"import"),r.registerPrefix("KEYWORD",{parse(token,ctx){let cur=ctx.cursor,line=token.line,params=[];cur.match("LPAREN")&&(cur.check("RPAREN")||ctx.parseParamList(params),cur.expect("RPAREN","Missing ')'")),cur.skipNewlines(),cur.expect("BRACE_L","Expected '{' for function body");let body=ctx.parseBraceBody();return{type:"FunctionExpr",params,body,line}}},"def"),r.registerPrefix("OPERATOR",new UnaryOpParselet("-",BP.UNARY,BP.EXPONENT-1),"-"),r.registerPrefix("OPERATOR",{parse(_t,ctx){return ctx.parseExpr(BP.UNARY)}},"+"),r.registerPrefix("OPERATOR",new UnaryOpParselet("not",BP.UNARY),"!"),r.registerPrefix("KEYWORD",new UnaryOpParselet("not",BP.UNARY),"not"),r.registerPrefix("INC_DEC",new PrefixIncDecParselet),r.registerPrefix("KEYWORD",AwaitParselet,"await"),r.registerPrefix("KEYWORD",{parse(_t,ctx){return ctx.cursor.advance(),parseDoBlock(ctx)}},"do"),r.registerInfix("OPERATOR",new BinaryOpParselet(BP.TERM,"+"),"+"),r.registerInfix("OPERATOR",new BinaryOpParselet(BP.TERM,"strcat"),"&"),r.registerInfix("OPERATOR",new BinaryOpParselet(BP.TERM,"-"),"-"),r.registerInfix("OPERATOR",new BinaryOpParselet(BP.FACTOR,"*"),"*"),r.registerInfix("OPERATOR",new BinaryOpParselet(BP.FACTOR,"/"),"/"),r.registerInfix("OPERATOR",new BinaryOpParselet(BP.FACTOR,"%"),"%"),r.registerInfix("OPERATOR",new BinaryOpParselet(BP.FACTOR,"//"),"//"),r.registerInfix("OPERATOR",new BinaryOpParselet(BP.EXPONENT,"**",!0),"**"),r.registerInfix("OPERATOR",new BinaryOpParselet(BP.COMPARISON,"<"),"<"),r.registerInfix("OPERATOR",new BinaryOpParselet(BP.COMPARISON,">"),">"),r.registerInfix("OPERATOR",new BinaryOpParselet(BP.COMPARISON,"<="),"<="),r.registerInfix("OPERATOR",new BinaryOpParselet(BP.COMPARISON,">="),">="),r.registerInfix("OPERATOR",new BinaryOpParselet(BP.EQUALITY,"=="),"=="),r.registerInfix("OPERATOR",new BinaryOpParselet(BP.EQUALITY,"!="),"!="),r.registerInfix("KEYWORD",IsParselet,"is"),r.registerInfix("KEYWORD",NotInParselet,"not"),r.registerInfix("KEYWORD",new BinaryOpParselet(BP.EQUALITY,"in"),"in"),r.registerInfix("KEYWORD",new BinaryOpParselet(BP.AND,"and"),"and"),r.registerInfix("KEYWORD",new BinaryOpParselet(BP.OR,"or"),"or"),r.registerInfix("OPERATOR",new BinaryOpParselet(BP.AND,"and"),"&&"),r.registerInfix("OPERATOR",new BinaryOpParselet(BP.OR,"or"),"||");let bitInfix=(bp,fn)=>({bp,parse(left,token,ctx){let right=ctx.parseExpr(bp);return{type:"Call",name:fn,args:[left,right],line:token.line}}});return r.registerInfix("OPERATOR",bitInfix(BP.BITOR,"bit_or"),".|"),r.registerInfix("OPERATOR",bitInfix(BP.BITXOR,"bit_xor"),".^"),r.registerInfix("OPERATOR",bitInfix(BP.BITAND,"bit_and"),".&"),r.registerPrefix("OPERATOR",{parse(t,ctx){return{type:"Call",name:"bit_not",args:[ctx.parseExpr(BP.UNARY)],line:t.line}}},"~"),r.registerInfix("OPERATOR",new BinaryOpParselet(BP.SHIFT,"<<"),"<<"),r.registerInfix("OPERATOR",new BinaryOpParselet(BP.SHIFT,">>"),">>"),r.registerInfix("OPERATOR",new BinaryOpParselet(BP.SHIFT,">>>"),">>>"),r.registerInfix("OPERATOR",TernaryParselet,"?"),r.registerInfix("RANGE",RangeParselet),r.registerInfix("PIPE",PipeParselet),r.registerInfix("OPERATOR",AssignParselet,"="),r.registerInfix("OPERATOR",CompoundAssignParselet,"+="),r.registerInfix("OPERATOR",CompoundAssignParselet,"-="),r.registerInfix("OPERATOR",CompoundAssignParselet,"*="),r.registerInfix("OPERATOR",CompoundAssignParselet,"/="),r.registerInfix("OPERATOR",CompoundAssignParselet,"%="),r.registerInfix("OPERATOR",CompoundAssignParselet,"**="),r.registerInfix("OPERATOR",CompoundAssignParselet,"//="),r.registerInfix("OPERATOR",CompoundAssignParselet,"&="),r.registerInfix("OPERATOR",CompoundAssignParselet,"|="),r.registerInfix("OPERATOR",CompoundAssignParselet,"^="),r.registerInfix("OPERATOR",CompoundAssignParselet,"<<="),r.registerInfix("OPERATOR",CompoundAssignParselet,">>="),r.registerInfix("OPERATOR",LogicalAssignParselet,"||="),r.registerInfix("OPERATOR",LogicalAssignParselet,"&&="),r.registerInfix("LPAREN",CallParselet),r.registerInfix("DOT",DotParselet),r.registerInfix("BRACKET_L",IndexParselet),r.registerInfix("INC_DEC",PostfixParselet),r}var Parser=class{constructor(tokens,knownFuncs=new Set,preludeFuncs=new Set,silent=!1,opts={}){this.silent=silent;this.cursor=new TokenCursor(tokens),this.registry=buildRegistry(),this.knownFuncs=knownFuncs,this.preludeFuncs=preludeFuncs,this.sourceLines=opts.sourceLines,this.spkFile=opts.file}silent;cursor;registry;knownFuncs;preludeFuncs;inCondition=!1;parseErrors=[];warnings=[];sourceLines;spkFile;parse(){let body=[];for(;!this.cursor.isAtEnd();){let _posBefore=this.cursor.pos;try{if(this.cursor.match("NEWLINE"))continue;let stmt=this.parseStatement();stmt&&body.push(stmt)}catch(e){let raw=e.message??String(e);if(this.parseErrors.push(raw),!this.silent){try{let structured=parseParserError(raw,this.spkFile,this.sourceLines);stderrWrite(formatError(structured,this.sourceLines)+`
`)}catch{stderrWrite(`\x1B[31m\u2718 Error de sintaxis:\x1B[0m ${raw}
`)}if(this.parseErrors.length>=5){stderrWrite(`\x1B[90m  ... (${this.parseErrors.length} errores \u2014 deteniendo an\xE1lisis)\x1B[0m
`);break}}this.synchronize()}this.cursor.pos===_posBefore&&!this.cursor.isAtEnd()&&this.cursor.advance()}return{type:"Program",body,__parseErrors__:this.parseErrors,__comments__:this.cursor.tokens?.comments??[]}}parseExpression(){return this.parseExpr()}synchronize(){for(this.cursor.advance();!this.cursor.isAtEnd();){if(this.cursor.previous().type==="NEWLINE")return;let nextToken=this.cursor.peek();if(nextToken.type==="KEYWORD")switch(nextToken.value){case"def":case"fn":case"if":case"while":case"for":case"loop":case"return":case"ps":case"bun":case"try":case"import":case"async":return}if(nextToken.type==="IDENTIFIER"&&(nextToken.value==="python"||nextToken.value==="deno"||nextToken.value==="@if"))return;this.cursor.advance()}}exprDepth=0;noPostfix=!1;parseExpr(minBP=0){this.exprDepth++;try{return this.parseExprCore(minBP)}finally{this.exprDepth--}}postfixModifier(stmt,line){let cur=this.cursor;return cur.isAtEnd()||cur.peek().line!==line?stmt:cur.checkKW("if")?(cur.advance(),{type:"IfStatement",test:this.parseExpr(),consequent:[stmt],alternate:[],line}):cur.checkKW("unless")?(cur.advance(),{type:"IfStatement",test:{type:"UnaryOp",op:"!",argument:this.parseExpr(),line},consequent:[stmt],alternate:[],line}):cur.checkKW("while")?(cur.advance(),{type:"WhileLoop",test:this.parseExpr(),body:[stmt],line}):cur.checkKW("until")?(cur.advance(),{type:"WhileLoop",test:{type:"UnaryOp",op:"!",argument:this.parseExpr(),line},body:[stmt],line}):stmt}parseExprCore(minBP=0){let cur=this.cursor,token=cur.advance(),prefix=this.registry.getPrefix(token);if(!prefix){let hint=token.type==="KEYWORD"&&/^[A-Za-z_]\w*$/.test(String(token.value))&&!["when","else","elif","end","rescue","ensure"].includes(String(token.value))?` \u2014 '${token.value}' es palabra reservada: no se puede usar como nombre de variable, par\xE1metro o funci\xF3n`:"";throw new Error(`Unexpected token '${token.value}' at line ${token.line}${hint}`)}let left=prefix.parse(token,this);for(;;){let nextTok=cur.peek();nextTok.type==="NEWLINE"&&cur.peekPastNewlines().type==="PIPE"&&(cur.skipNewlines(),nextTok=cur.peek());let infix=this.registry.getInfix(nextTok);if(!infix||infix.bp<=minBP)break;let posBefore=cur.current;if(cur.advance(),left=infix.parse(left,nextTok,this),cur.current<=posBefore)break}if(minBP===0&&this.exprDepth===1&&!this.noPostfix){if(cur.peek().type==="KEYWORD"&&cur.peek().value==="if"&&!cur.check("NEWLINE"))left.type!=="Return"&&(cur.advance(),left={type:"IfStatement",test:this.parseExpr(1),consequent:[left],line:left.line});else if(cur.peek().type==="KEYWORD"&&cur.peek().value==="unless"&&!cur.check("NEWLINE"))left.type!=="Return"&&(cur.advance(),left={type:"IfStatement",test:{type:"UnaryOp",op:"!",argument:this.parseExpr(1),line:left.line},consequent:[left],line:left.line});else if(cur.peek().type==="KEYWORD"&&(cur.peek().value==="while"||cur.peek().value==="until")&&!cur.check("NEWLINE")){let until=cur.peek().value==="until";cur.advance();let test=this.parseExpr(1);left={type:"WhileLoop",test:until?{type:"UnaryOp",op:"!",argument:test,line:left.line}:test,body:[left],line:left.line}}}return left}parseStatement(){let d=this.exprDepth,np=this.noPostfix;this.exprDepth=0,this.noPostfix=!1;try{for(;this.cursor.match("NEWLINE"););let sl=this.cursor.peek().line,r=this.parseStatementCore();return r&&typeof r=="object"&&r.__sl===void 0&&(r.__sl=sl),r}finally{this.exprDepth=d,this.noPostfix=np}}parseStatementCore(){let cur=this.cursor;for(;cur.match("NEWLINE"););if(cur.isAtEnd()||cur.check("BRACE_R"))return null;if(cur.checkKW("import"))return parseImport(this);if(cur.checkKW("struct"))return parseStruct(this);if(cur.checkKW("enum"))return parseEnum(this);if(cur.checkKW("async")){let saved=cur.save();if(cur.advance(),cur.checkKW("def")||cur.checkKW("fn"))return parseAsyncFunctionDef(this);cur.restore(saved)}if(cur.check("IDENTIFIER")&&cur.peek().value.startsWith("@")&&cur.peek().value!=="@if"&&cur.peek().value!=="@crate"){let decoratorName=cur.advance().value;if(cur.skipNewlines(),cur.checkKW("async")){cur.advance();let node=parseAsyncFunctionDef(this);return node.decorators=[...node.decorators??[],decoratorName],node}if(cur.checkKW("def")||cur.checkKW("fn")){let node=parseFunctionDef(this);return node.decorators=[...node.decorators??[],decoratorName],node}}if(cur.checkKW("def")||cur.checkKW("fn"))return parseFunctionDef(this);if(cur.checkKW("if"))return parseIf(this,"if");if(cur.checkKW("unless"))return parseUnless(this);if(cur.checkKW("while"))return parseWhile(this);if(cur.checkKW("loop"))return parseLoop(this);if(cur.checkKW("until"))return parseUntil(this);if(cur.checkKW("for"))return parseFor(this);if(cur.checkKW("try"))return parseTry(this);if(cur.checkKW("case"))return parseCase(this);if(cur.check("IDENTIFIER")&&cur.peek().value==="@if")return parseTargetBlock(this);if(cur.check("IDENTIFIER")&&cur.peek().value==="@inside"){if(cur.advance(),cur.skipNewlines(),cur.check("IDENTIFIER")&&cur.peek().value==="wasm")return parseWasmBlock(this,!0);if(cur.check("IDENTIFIER")&&cur.peek().value==="wasmc")return parseWasmcBlock(this,[],!0);if(cur.check("IDENTIFIER")&&cur.peek().value==="wasi")return parseWasiBlock(this,[],!0)}if(cur.check("IDENTIFIER")&&cur.peek().value==="wasm")return parseWasmBlock(this);if(cur.check("IDENTIFIER")&&cur.peek().value==="wasmc")return parseWasmcBlock(this);if(cur.check("IDENTIFIER")&&cur.peek().value==="wasi")return parseWasiBlock(this);if(cur.check("IDENTIFIER")&&cur.peek().value==="@crate"){let crates=[];for(;cur.check("IDENTIFIER")&&cur.peek().value==="@crate";){let c=parseCrateDecl(cur);c&&crates.push(c),cur.skipNewlines()}if(cur.check("IDENTIFIER")&&cur.peek().value==="wasmc")return parseWasmcBlock(this,crates);if(cur.check("IDENTIFIER")&&cur.peek().value==="wasi")return parseWasiBlock(this,crates);if(cur.check("IDENTIFIER")&&cur.peek().value==="wasm"){let node=parseWasmBlock(this);return node&&(node.crates=crates),node}if(cur.check("RAW_RUST")){let tok=cur.advance();return{type:"RawRust",line:tok.line,crates,...makeRaw({},tok.value)}}}if(cur.check("IDENTIFIER")&&cur.peek().value==="@ktDependency"){let ktDeps=[];for(;cur.check("IDENTIFIER")&&cur.peek().value==="@ktDependency";){let d=parseKtDepDecl(cur);d&&ktDeps.push(d),cur.skipNewlines()}if(cur.check("RAW_KOTLIN")){let tok=cur.advance();return{type:"RawKotlin",line:tok.line,ktDeps,...makeRaw({},tok.value)}}}if(cur.check("IDENTIFIER")&&cur.peek().value==="bun"&&cur.tokenAt(cur.current+1)?.type!=="DOT")return parseRawBun(this);if(cur.check("RAW_BUN")){let tok=cur.advance();return{type:"RawBun",params:[],line:tok.line,...makeRaw({},tok.value)}}if(cur.check("RAW_HTML")){let tok=cur.advance();return{type:"RawHtml",line:tok.line,...makeRaw({},tok.value)}}if(cur.check("RAW_JS")){let tok=cur.advance();return{type:"RawJs",line:tok.line,...makeRaw({},tok.value)}}if(cur.check("RAW_TS")){let tok=cur.advance();return{type:"RawTs",line:tok.line,...makeRaw({},tok.value)}}if(cur.check("IDENTIFIER")&&cur.peek().value==="python")return parseRawPython(this);if(cur.check("RAW_PYTHON")){let tok=cur.advance();return{type:"RawPython",line:tok.line,...makeRaw({},tok.value)}}if(cur.check("RAW_RUST")){let tok=cur.advance();return{type:"RawRust",line:tok.line,...makeRaw({},tok.value)}}if(cur.check("RAW_KOTLIN")){let tok=cur.advance();return{type:"RawKotlin",line:tok.line,...makeRaw({},tok.value)}}if(cur.checkKW("return")){let l=cur.peek().line;cur.advance(),this.noPostfix=!0;let expr3=cur.isAtEnd()||cur.check("NEWLINE")||cur.check("BRACE_R")||cur.checkKW("if")||cur.checkKW("unless")?void 0:this.parseExpr();return this.noPostfix=!1,this.postfixModifier({type:"Return",value:expr3,line:l},l)}if(cur.checkKW("break")){let l=cur.peek().line;return cur.advance(),this.postfixModifier({type:"Break",line:l},l)}if(cur.checkKW("next")){let l=cur.peek().line;return cur.advance(),this.postfixModifier({type:"Continue",line:l},l)}if(cur.checkKW("yield")){let l=cur.peek().line;return cur.advance(),{type:"Yield",value:cur.isAtEnd()||cur.check("NEWLINE")||cur.check("BRACE_R")?void 0:this.parseExpr(),line:l}}if(cur.checkKW("pass"))return cur.advance(),null;if(cur.checkKW("global")){let l=cur.peek().line;cur.advance();let vars=[];do vars.push(cur.expect("IDENTIFIER","Expected variable name after global").value);while(cur.match("COMMA"));return cur.match("NEWLINE"),{type:"GlobalDecl",vars,line:l}}if(cur.checkKW("let")){let l=cur.peek().line;cur.advance();let isMut=cur.checkKW("mut");isMut&&cur.advance();let isConst=!isMut,name=cur.expect("IDENTIFIER","Expected variable name after 'let'/'let mut'").value,typeName;cur.check("COLON")&&(cur.advance(),typeName=cur.expect("IDENTIFIER","Expected type name after ':'").value);let value={type:"Literal",value:"null",line:l};return cur.checkValue("OPERATOR","=")&&(cur.advance(),value=this.parseExpr()),cur.match("NEWLINE"),{type:"LocalVar",name,value,isConst,typeName,line:l}}if(cur.peek().type==="IDENTIFIER"&&cur.peek().value==="ref"&&cur.peek(1).type==="IDENTIFIER"&&cur.peek(2).type==="OPERATOR"&&cur.peek(2).value==="="){let l=cur.peek().line;cur.advance();let name=cur.advance().value;cur.advance();let value=this.parseExpr();return cur.match("NEWLINE"),{type:"LocalVar",name,value,isConst:!1,isRef:!0,line:l}}let typed=tryParseTypedAssign(this);if(typed)return cur.match("NEWLINE"),typed;let destr=tryParseDestructure(this);if(destr){let m=this.postfixModifier(destr,destr.line);return cur.match("NEWLINE"),m}let expr2=this.parseExpr();return cur.match("NEWLINE"),expr2}parseBraceBody(){let cur=this.cursor,body=[];for(;!cur.isAtEnd()&&!cur.check("BRACE_R");){let _pos=cur.pos;if(cur.match("NEWLINE"))continue;let stmt=this.parseStatement();stmt&&body.push(stmt),cur.pos===_pos&&!cur.isAtEnd()&&!cur.check("BRACE_R")&&cur.advance()}return cur.expect("BRACE_R","Expected '}' to close block"),body}parseBraceBlock(){let token=this.cursor.expect("BRACE_L","Expected '{'"),cur=this.cursor,params=[];if(cur.match("PIPE")){if(!cur.check("PIPE"))do params.push(cur.expect("IDENTIFIER","Expected parameter name").value);while(cur.match("COMMA"));cur.expect("PIPE","Missing closing '|'")}else cur.check("IDENTIFIER")&&cur.tokenAt(cur.current+1)?.type==="FAT_ARROW"&&(params.push(cur.advance().value),cur.advance());cur.skipNewlines();let body=[];for(;!cur.isAtEnd()&&!cur.check("BRACE_R");){if(cur.match("NEWLINE"))continue;let stmt=this.parseStatement();stmt&&body.push(stmt)}return cur.expect("BRACE_R","Missing '}'"),{type:"Block",params,body,line:token.line}}parseOptionalBlock(callerLine){let cur=this.cursor;return cur.check("BRACE_L")&&!looksLikeHash(this,!1)?this.parseBraceBlock():cur.peek().line===callerLine&&cur.checkKW("do")?parseDoBlock(this):null}parseParamList(out){let cur=this.cursor,sawSplat=!1;do{if(sawSplat)throw new Error(`Parameter after *splat at line ${cur.line}`);let splat=!1,kwargs=!1;cur.checkValue("OPERATOR","**")?(cur.advance(),kwargs=!0,sawSplat=!0):cur.checkValue("OPERATOR","*")&&(cur.advance(),splat=!0,sawSplat=!0);let pname;if(cur.check("BRACKET_L")){cur.advance();let names=[];if(!cur.check("BRACKET_R"))do names.push(cur.expect("IDENTIFIER","Expected parameter name in destructuring").value);while(cur.match("COMMA")&&!cur.check("BRACKET_R"));cur.expect("BRACKET_R","Missing ']' in destructured parameter"),pname=`[${names.join(", ")}]`}else{let _ptok=cur.peek();_ptok.type==="KEYWORD"&&(_ptok.value==="fn"||_ptok.value==="def")?cur.advance():cur.expect("IDENTIFIER","Expected parameter name"),pname=_ptok.value}let paramType;!kwargs&&cur.check("COLON")&&(cur.advance(),paramType=cur.advance().value);let defaultValue;!splat&&!kwargs&&cur.checkValue("OPERATOR","=")&&(cur.advance(),defaultValue=this.parseExpr()),out.push({name:pname,defaultValue,splat,kwargs,typeName:paramType})}while(cur.match("COMMA")&&!cur.check("RPAREN")&&!cur.check("PIPE")&&!cur.check("BRACE_R"))}},BLOCK_TAGS=new Set(["div","section","header","footer","main","nav","aside","article","row","col","stack","hstack","vstack","grid","card","container","form","surface"]),INLINE_TAGS=new Set(["h1","h2","h3","h4","h5","h6","p","span","strong","em","label","badge","code","pre","blockquote","li"]),INPUT_TAGS=new Set(["input","textarea","select","checkbox","radio","switch","slider"]),MEDIA_TAGS=new Set(["img","video","audio","icon","canvas"]),SPECIAL_TAGS=new Set(["button","link","text","ul","ol","table","modal","tooltip","tabs","tab","alert","progress","spinner","avatar","divider","hr","br","chart","map","calendar","markdown","code","gap","spacer"]),ALL_UI_TAGS=new Set([...BLOCK_TAGS,...INLINE_TAGS,...INPUT_TAGS,...MEDIA_TAGS,...SPECIAL_TAGS]),BOOL_UI_ATTRS=new Set(["controls","autoplay","loop","muted","disabled","readonly","checked","selected","required","multiple","autofocus","hidden","open","default","reversed","scoped","allowfullscreen","playsinline","lightbox"]),EVENT_PROPS=new Set(["onClick","onChange","onInput","onSubmit","onFocus","onBlur","onKeydown","onKeyup","onMouseover","onMouseout","onLoad"]),Cursor=class{constructor(tokens){this.tokens=tokens}tokens;pos=0;peek(offset=0){return this.tokens[this.pos+offset]??{type:"EOF",value:"",line:-1}}advance(){return this.tokens[this.pos++]??{type:"EOF",value:"",line:-1}}isAtEnd(){return this.pos>=this.tokens.length}check(type){return this.peek().type===type}checkVal(val){return this.peek().value===val}checkKW(kw){return this.peek().type==="KEYWORD"&&this.peek().value===kw}checkIdent(name){return this.peek().type==="IDENTIFIER"&&this.peek().value===name}match(type){return this.check(type)?(this.advance(),!0):!1}matchKW(kw){return this.checkKW(kw)?(this.advance(),!0):!1}skipNewlines(){for(;this.check("NEWLINE");)this.advance()}expect(type,msg){if(!this.check(type))throw new Error(`${msg} (l\xEDnea ${this.peek().line}, encontrado '${this.peek().value}')`);return this.advance()}expectKW(kw){if(!this.checkKW(kw))throw new Error(`Expected '${kw}' (l\xEDnea ${this.peek().line}, encontrado '${this.peek().value}')`);return this.advance()}},UIParser=class{cur;parseSporkExpr;knownFuncs;webFuncs;constructor(tokens,parseExpr,knownFuncs,webFuncs){this.cur=new Cursor(tokens),this.knownFuncs=knownFuncs??new Set,this.webFuncs=webFuncs??new Set,this.parseSporkExpr=toks=>{let first=toks[0];if(first&&first.type==="KEYWORD"&&(first.value==="for"||first.value==="while"||first.value==="if"||first.value==="return"||first.value==="break"||first.value==="continue"))try{let innerParser=new Parser([...toks,{type:"EOF",value:"",line:-1}],this.knownFuncs,this.webFuncs),stmts=[],s;for(;(s=innerParser.parseStatement())!==null;)stmts.push(s);if(stmts.length===1)return stmts[0];if(stmts.length>1)return{type:"Block",params:[],body:stmts,line:first.line}}catch{}let withEof=[...toks,{type:"EOF",value:"",line:-1}];try{let result=parseExpr(withEof);if(result.value==="null"&&toks.length>0){let raw=toks.map(t=>t.value).join(" ").trim();if(raw&&raw!=="null")return{type:"RawExpr",code:raw}}return result}catch{return{type:"RawExpr",code:toks.map(t=>t.value).join(" ").trim()}}}}parse(){let nodes=[],safety=0;for(;!this.cur.isAtEnd()&&safety++<1e4&&(this.cur.skipNewlines(),!this.cur.isAtEnd());){let posBefore=this.cur.pos,node=this.parseTopLevel();node&&nodes.push(node),this.cur.pos===posBefore&&this.cur.advance()}return nodes}parseTopLevel(){this.cur.skipNewlines();let t=this.cur.peek();if(t.type==="IDENTIFIER"&&t.value==="@crate"){let crates=[];for(;!this.cur.isAtEnd()&&this.cur.peek().value==="@crate";){let c=parseCrateDecl(this.cur);c&&crates.push(c),this.cur.skipNewlines()}if(this.cur.peek().value==="wasm"){let line=this.cur.peek().line;if(this.cur.advance(),this.cur.skipNewlines(),this.cur.peek().type==="STRING"){let wasmSrc=this.cur.advance().value.replace(/^['""]|['""]$/g,"");this.cur.skipNewlines(),this.cur.expect("BRACE_L",`Expected '{' after wasm "path"`);let body=parseWasmSignatureBody(this.cur);return this.cur.check("BRACE_R")&&this.cur.advance(),{type:"WasmBlock",wasmSrc,body,line,crates}}this.cur.expect("BRACE_L","Expected '{' after wasm"),this.cur.skipNewlines();let firstTok2=this.cur.peek();if(firstTok2?.type==="IDENTIFIER"&&(firstTok2.value==="use"||firstTok2.value==="js")){let wasmSrc,jsSrc;for(;!this.cur.check("BRACE_R")&&!this.cur.isAtEnd()&&(this.cur.skipNewlines(),!this.cur.check("BRACE_R"));){let key=this.cur.advance().value;(this.cur.peek().type==="COLON"||this.cur.peek().value==="=")&&this.cur.advance(),this.cur.skipNewlines();let val=this.cur.advance().value.replace(/^['""]|['""]$/g,"");key==="use"?wasmSrc=val:key==="js"&&(jsSrc=val),this.cur.skipNewlines(),this.cur.peek().value===","&&this.cur.advance(),this.cur.skipNewlines()}this.cur.expect("BRACE_R","Expected '}' to close wasm options"),this.cur.skipNewlines();let body2=[];return this.cur.check("BRACE_L")&&(this.cur.advance(),body2=parseWasmSignatureBody(this.cur),this.cur.check("BRACE_R")&&this.cur.advance()),{type:"WasmBlock",wasmSrc,jsSrc,body:body2,line,crates}}let bodyTokens2=[],depth2=1;for(;!this.cur.isAtEnd()&&depth2>0;){let tok=this.cur.advance();if(tok.type==="BRACE_L")depth2++;else if(tok.type==="BRACE_R"&&(depth2--,depth2===0))break;bodyTokens2.push(tok)}let eof2={type:"EOF",value:"",line:-1};return{type:"WasmBlock",body:(bodyTokens2.length>0?(()=>{try{return new Parser([...bodyTokens2,eof2],new Set,new Set,!1,{}).parse()}catch{return{body:[]}}})():{body:[]}).body??[],line,crates}}if(this.cur.peek().type==="RAW_RUST"){let tok=this.cur.advance();return{type:"RawRust",line:tok.line,crates,...makeRaw({},tok.value)}}if(this.cur.peek().value==="wasmc"){let line=this.cur.peek().line;this.cur.advance(),this.cur.skipNewlines(),this.cur.expect("BRACE_L","Expected '{' after wasmc");let bodyTokens=[],depth=1;for(;!this.cur.isAtEnd()&&depth>0;){let tok=this.cur.advance();if(tok.type==="BRACE_L")depth++;else if(tok.type==="BRACE_R"&&(depth--,depth===0))break;bodyTokens.push(tok)}let eof={type:"EOF",value:"",line:-1};return{type:"WasmcBlock",body:(bodyTokens.length>0?(()=>{try{return new Parser([...bodyTokens,eof],new Set,new Set,!1,{}).parse()}catch{return{body:[]}}})():{body:[]}).body??[],line,crates}}}if(t.type==="IDENTIFIER"&&t.value==="@inside"){this.cur.advance(),this.cur.skipNewlines();let nxt=this.cur.peek();if(nxt.value==="wasm"){let wline=this.cur.peek().line;if(this.cur.advance(),this.cur.skipNewlines(),this.cur.peek().type==="STRING"){let wasmSrc=this.cur.advance().value.replace(/^['"]|['"]$/g,"");this.cur.skipNewlines(),this.cur.expect("BRACE_L",`Expected '{' after wasm "path"`);let body=parseWasmSignatureBody(this.cur);return this.cur.check("BRACE_R")&&this.cur.advance(),{type:"WasmBlock",wasmSrc,body,line:wline,inside:!0}}this.cur.expect("BRACE_L","Expected '{' after wasm"),this.cur.skipNewlines();let ft=this.cur.peek();if(ft&&ft.type==="IDENTIFIER"&&(ft.value==="use"||ft.value==="js")){let wasmSrc,jsSrc;for(;!this.cur.check("BRACE_R")&&!this.cur.isAtEnd()&&(this.cur.skipNewlines(),!this.cur.check("BRACE_R"));){let key=this.cur.advance().value;(this.cur.peek().type==="COLON"||this.cur.peek().value==="=")&&this.cur.advance(),this.cur.skipNewlines();let val=this.cur.advance().value.replace(/^['"]|['"]$/g,"");key==="use"?wasmSrc=val:key==="js"&&(jsSrc=val),this.cur.skipNewlines(),this.cur.peek().value===","&&this.cur.advance(),this.cur.skipNewlines()}this.cur.expect("BRACE_R","Expected '}' to close wasm options"),this.cur.skipNewlines();let body=[];return this.cur.check("BRACE_L")&&(this.cur.advance(),body=parseWasmSignatureBody(this.cur),this.cur.check("BRACE_R")&&this.cur.advance()),{type:"WasmBlock",wasmSrc,jsSrc,body,line:wline,inside:!0}}let bts=[],dp=1;for(;!this.cur.isAtEnd()&&dp>0;){let tk=this.cur.advance();if(tk.type==="BRACE_L")dp++;else if(tk.type==="BRACE_R"&&(dp--,dp===0))break;bts.push(tk)}let eof3={type:"EOF",value:"",line:-1};return{type:"WasmBlock",body:(bts.length>0?(()=>{try{return new Parser([...bts,eof3],new Set,new Set,!1,{}).parse()}catch{return{body:[]}}})():{body:[]}).body??[],line:wline,inside:!0}}if(nxt.value==="wasmc"){this.cur.advance(),this.cur.skipNewlines(),this.cur.expect("BRACE_L","Expected '{' after wasmc");let btoks=[],d=1;for(;!this.cur.isAtEnd()&&d>0;){let t2=this.cur.advance();if(t2.type==="BRACE_L")d++;else if(t2.type==="BRACE_R"&&(d--,d===0))break;btoks.push(t2)}let eof2={type:"EOF",value:"",line:-1};return{type:"WasmcBlock",body:(btoks.length>0?(()=>{try{return new Parser([...btoks,eof2],new Set,new Set,!1,{}).parse()}catch{return{body:[]}}})():{body:[]}).body??[],line:nxt.line,crates:[],inside:!0}}if(nxt.value==="wasi"){this.cur.advance(),this.cur.skipNewlines(),this.cur.expect("BRACE_L","Expected '{' after wasi");let btoks=[],d=1;for(;!this.cur.isAtEnd()&&d>0;){let t2=this.cur.advance();if(t2.type==="BRACE_L")d++;else if(t2.type==="BRACE_R"&&(d--,d===0))break;btoks.push(t2)}let eof2={type:"EOF",value:"",line:-1};return{type:"WasiBlock",body:(btoks.length>0?(()=>{try{return new Parser([...btoks,eof2],new Set,new Set,!1,{}).parse()}catch{return{body:[]}}})():{body:[]}).body??[],line:nxt.line,crates:[],inside:!0}}}if(t.type==="IDENTIFIER"&&t.value==="wasmc"){let line=t.line;this.cur.advance(),this.cur.skipNewlines(),this.cur.expect("BRACE_L","Expected '{' after wasmc");let bodyTokens=[],depth=1;for(;!this.cur.isAtEnd()&&depth>0;){let tok=this.cur.advance();if(tok.type==="BRACE_L")depth++;else if(tok.type==="BRACE_R"&&(depth--,depth===0))break;bodyTokens.push(tok)}let eof={type:"EOF",value:"",line:-1};return{type:"WasmcBlock",body:(bodyTokens.length>0?(()=>{try{return new Parser([...bodyTokens,eof],new Set,new Set,!1,{}).parse()}catch{return{body:[]}}})():{body:[]}).body??[],line,crates:[]}}if(t.type==="IDENTIFIER"&&t.value==="wasi"){let line=t.line;this.cur.advance(),this.cur.skipNewlines(),this.cur.expect("BRACE_L","Expected '{' after wasi");let bodyTokens=[],depth=1;for(;!this.cur.isAtEnd()&&depth>0;){let tok=this.cur.advance();if(tok.type==="BRACE_L")depth++;else if(tok.type==="BRACE_R"&&(depth--,depth===0))break;bodyTokens.push(tok)}let eof={type:"EOF",value:"",line:-1};return{type:"WasiBlock",body:(bodyTokens.length>0?(()=>{try{return new Parser([...bodyTokens,eof],new Set,new Set,!1,{}).parse()}catch{return{body:[]}}})():{body:[]}).body??[],line,crates:[]}}if(t.type==="IDENTIFIER"&&t.value==="wasm"){let line=t.line;if(this.cur.advance(),this.cur.skipNewlines(),this.cur.peek().type==="STRING"){let wasmSrc=this.cur.advance().value.replace(/^['"]|['"]$/g,"");this.cur.skipNewlines(),this.cur.expect("BRACE_L",`Expected '{' after wasm "path"`);let body=parseWasmSignatureBody(this.cur);return this.cur.check("BRACE_R")&&this.cur.advance(),{type:"WasmBlock",wasmSrc,body,line,inside:!1}}this.cur.expect("BRACE_L","Expected '{' after wasm"),this.cur.skipNewlines();let firstTok=this.cur.peek();if(firstTok&&firstTok.type==="IDENTIFIER"&&(firstTok.value==="use"||firstTok.value==="js")){let wasmSrc,jsSrc;for(;!this.cur.check("BRACE_R")&&!this.cur.isAtEnd()&&(this.cur.skipNewlines(),!this.cur.check("BRACE_R"));){let key=this.cur.advance().value;(this.cur.peek().type==="COLON"||this.cur.peek().value==="=")&&this.cur.advance(),this.cur.skipNewlines();let val=this.cur.advance().value.replace(/^['"]|['"]$/g,"");key==="use"?wasmSrc=val:key==="js"&&(jsSrc=val),this.cur.skipNewlines(),this.cur.peek().value===","&&this.cur.advance(),this.cur.skipNewlines()}this.cur.expect("BRACE_R","Expected '}' to close wasm options"),this.cur.skipNewlines();let body=[];return this.cur.check("BRACE_L")&&(this.cur.advance(),body=parseWasmSignatureBody(this.cur),this.cur.check("BRACE_R")&&this.cur.advance()),{type:"WasmBlock",wasmSrc,jsSrc,body,line,inside:!1}}let bodyTokens=[],depth=1;for(;!this.cur.isAtEnd()&&depth>0;){let tok=this.cur.advance();if(tok.type==="BRACE_L")depth++;else if(tok.type==="BRACE_R"&&(depth--,depth===0))break;bodyTokens.push(tok)}let eof={type:"EOF",value:"",line:-1};return{type:"WasmBlock",body:(bodyTokens.length>0?(()=>{try{return new Parser([...bodyTokens,eof],new Set,new Set,!1,{}).parse()}catch{return{body:[]}}})():{body:[]}).body??[],line,inside:!1}}if(t.type==="IDENTIFIER"&&t.value==="app"&&this.cur.peek(1).type==="STRING")return this.parseApp();if(t.type==="IDENTIFIER"&&t.value==="component"&&this.cur.peek(1).type==="IDENTIFIER")return this.parseComponent();if(t.type==="IDENTIFIER"&&t.value==="page"&&this.cur.peek(1).type==="IDENTIFIER")return this.parsePage();if(t.type==="RAW_HTML"){let tok=this.cur.advance();return{type:"RawHtml",line:tok.line,...makeRaw({},tok.value)}}if(t.type==="RAW_JS"){let tok=this.cur.advance();return{type:"RawJs",line:tok.line,...makeRaw({},tok.value)}}if(t.type==="RAW_TS"){let tok=this.cur.advance();return{type:"RawTs",line:tok.line,...makeRaw({},tok.value)}}if(t.type==="RAW_KOTLIN"){let tok=this.cur.advance();return{type:"RawKotlin",line:tok.line,...makeRaw({},tok.value)}}if(t.type==="IDENTIFIER"&&t.value.startsWith("@")&&t.value!=="@if"&&t.value!=="@inside"&&t.value!=="@crate"){let i=1;for(;this.cur.peek(i).type==="NEWLINE";)i++;let nx=this.cur.peek(i);if(nx.type==="KEYWORD"&&(nx.value==="def"||nx.value==="async")){let prefix=[];for(let k=0;k<i;k++)prefix.push(this.cur.advance());return this.parseSporkBlock(prefix)}}return t.type==="KEYWORD"&&(t.value==="def"||t.value==="async")?this.parseSporkBlock():this.parseSporkLine()}parseSporkBlock(prefix=[]){let tokens=[...prefix],depth=0;for(;!this.cur.isAtEnd();){let t=this.cur.advance();if(tokens.push(t),t.type==="BRACE_L")depth++;else if(t.type==="BRACE_R"&&(depth--,depth===0))break;if(depth===0&&t.type==="NEWLINE")break}return tokens.length===0?null:this.parseSporkExpr(tokens)}parseApp(){let line=this.cur.peek().line;this.cur.advance();let name=this.stripQuotes(this.cur.expect("STRING","Expected app name").value);this.cur.skipNewlines(),this.cur.expect("BRACE_L","Expected '{' after app name");let pages=[],components=[],body=[];for(this.cur.skipNewlines();!this.cur.check("BRACE_R")&&!this.cur.isAtEnd()&&(this.cur.skipNewlines(),!(this.cur.check("BRACE_R")||this.cur.isAtEnd()));){let posBefore=this.cur.pos;if(this.cur.checkIdent("page"))pages.push(this.parsePage());else if(this.cur.checkIdent("component"))components.push(this.parseComponent());else{let node=this.parseUINode();node&&body.push(node)}this.cur.pos===posBefore&&this.cur.advance(),this.cur.skipNewlines()}return this.cur.expect("BRACE_R","Expected '}' to close app"),{type:"AppDef",name,pages,components,body,line}}parsePage(){let line=this.cur.peek().line;this.cur.advance();let name=this.cur.expect("IDENTIFIER","Expected page name").value,route=this.stripQuotes(this.cur.expect("STRING","Expected route string").value);this.cur.skipNewlines(),this.cur.expect("BRACE_L","Expected '{' after page route");let body=this.parseUIBody();return{type:"PageDef",name,route,body,line}}parseComponent(){let line=this.cur.peek().line;this.cur.advance();let name=this.cur.expect("IDENTIFIER","Expected component name").value,params=[];if(this.cur.check("LPAREN")){for(this.cur.advance();!this.cur.check("RPAREN")&&!this.cur.isAtEnd();)this.cur.check("IDENTIFIER")&&params.push(this.cur.advance().value),this.cur.match("COMMA");this.cur.expect("RPAREN","Expected ')' after component params")}this.cur.skipNewlines(),this.cur.expect("BRACE_L","Expected '{' after component signature");let body=this.parseUIBody();return{type:"ComponentDef",name,params,body,line}}parseUIBody(){let nodes=[];this.cur.skipNewlines();let safety=0;for(;!this.cur.check("BRACE_R")&&!this.cur.isAtEnd()&&safety++<5e3&&(this.cur.skipNewlines(),!(this.cur.check("BRACE_R")||this.cur.isAtEnd()));){let posBefore=this.cur.pos,node=this.parseUINode();node&&nodes.push(node),this.cur.skipNewlines(),this.cur.match("COMMA"),this.cur.skipNewlines(),this.cur.pos===posBefore&&this.cur.advance()}return this.cur.expect("BRACE_R","Expected '}' to close UI block"),nodes}parseUINode(){this.cur.skipNewlines();let t=this.cur.peek();return t.type==="IDENTIFIER"&&t.value==="state"?this.parseState():t.type==="IDENTIFIER"&&t.value==="state_load"?this.parseStateLoad():t.type==="IDENTIFIER"&&t.value==="load_server"?this.parseLoadServer():t.type==="IDENTIFIER"&&t.value==="server_push"?this.parseServerPush():t.type==="KEYWORD"&&t.value==="if"?this.parseUIIf():t.type==="KEYWORD"&&t.value==="for"?this.parseUIFor():t.type==="IDENTIFIER"&&t.value==="text"?this.parseUIText():t.type==="IDENTIFIER"&&t.value==="sketch"?this.parseSketch():t.type==="IDENTIFIER"&&t.value==="slot"&&this.cur.peek(1).type!=="COLON"?(this.cur.advance(),{type:"UISlot",line:t.line}):t.type==="IDENTIFIER"&&ALL_UI_TAGS.has(t.value)?this.parseUIElement():t.type==="IDENTIFIER"&&/^[A-Z]/.test(t.value)?this.parseComponentCall():this.parseSporkLine()}parseStateLoad(){let line=this.cur.peek().line;this.cur.advance(),this.cur.matchKW("async"),this.cur.skipNewlines(),this.cur.expect("BRACE_L","Expected '{' after state_load");let tokens=this.collectUntilClosingBrace(),eof={type:"EOF",value:"",line:-1},innerParser=new Parser([...tokens,eof],this.knownFuncs,this.webFuncs),body=[],s;for(;(s=innerParser.parseStatement())!==null;)body.push(s);return{type:"StateLoadDef",body,line}}parseLoadServer(){let line=this.cur.peek().line;this.cur.advance(),this.cur.skipNewlines(),this.cur.expect("BRACE_L","Expected '{' after load_server");let tokens=this.collectUntilClosingBrace(),eof={type:"EOF",value:"",line:-1},innerParser=new Parser([...tokens,eof],this.knownFuncs,this.webFuncs),body=[],s;for(;(s=innerParser.parseStatement())!==null;)body.push(s);return{type:"LoadServerDef",body,line}}parseServerPush(){let line=this.cur.peek().line;this.cur.advance(),this.cur.skipNewlines();let mode="start",intervalMs=5e3;if(this.cur.check("IDENTIFIER")&&this.cur.peek().value==="every"){this.cur.advance(),this.cur.skipNewlines();let raw=this.cur.advance().value;this.cur.check("IDENTIFIER")&&/^[smh]$/.test(this.cur.peek().value)&&(raw+=this.cur.advance().value);let match=/^(\d+(?:\.\d+)?)\s*([smh])$/.exec(raw);if(match){let n=parseFloat(match[1]),unit=match[2];intervalMs=unit==="s"?n*1e3:unit==="m"?n*6e4:n*36e5}mode="interval",this.cur.skipNewlines()}else this.cur.check("IDENTIFIER")&&this.cur.peek().value==="on"&&(this.cur.advance(),this.cur.skipNewlines(),this.cur.advance(),mode="start",this.cur.skipNewlines());this.cur.expect("BRACE_L","Expected '{' after server_push");let tokens=this.collectUntilClosingBrace(),eof={type:"EOF",value:"",line:-1},innerParser=new Parser([...tokens,eof],this.knownFuncs,this.webFuncs),body=[],s;for(;(s=innerParser.parseStatement())!==null;)body.push(s);return{type:"ServerPushDef",body,line,mode,intervalMs}}parseState(){let line=this.cur.peek().line;this.cur.advance(),this.cur.skipNewlines(),this.cur.expect("BRACE_L","Expected '{' after state");let vars=[];for(this.cur.skipNewlines();!this.cur.check("BRACE_R")&&!this.cur.isAtEnd()&&(this.cur.skipNewlines(),!(this.cur.check("BRACE_R")||this.cur.isAtEnd()));){if(!this.cur.check("IDENTIFIER")){this.cur.advance();continue}let name=this.cur.advance().value;if(!this.cur.checkVal("=")){this.cur.skipNewlines();continue}this.cur.advance();let valTokens=[],depth=0;for(;!this.cur.isAtEnd()&&!(depth===0&&(this.cur.check("NEWLINE")||this.cur.check("BRACE_R")));)this.cur.check("BRACE_L")?depth++:this.cur.check("BRACE_R")&&depth--,valTokens.push(this.cur.advance());if(this.cur.match("NEWLINE"),valTokens.length===0)continue;let value=this.parseSporkExpr(valTokens),computed=vars.map(v=>v.name).some(n=>this.tokenListRefs(valTokens,n));vars.push({name,value,computed})}return this.cur.expect("BRACE_R","Expected '}' to close state"),{type:"StateDef",vars,line}}parseUIElement(){let line=this.cur.peek().line,tag=this.cur.advance().value,id;if(this.cur.check("IDENTIFIER")){let next=this.cur.peek(),afterNext=this.cur.peek(1);next.type==="IDENTIFIER"&&!ALL_UI_TAGS.has(next.value)&&!/^[A-Z]/.test(next.value)&&afterNext.type==="BRACE_L"&&(id=this.cur.advance().value)}if(this.cur.check("STRING")){let strTok=this.cur.advance(),textNode={type:"UIText",value:this.parseSporkExpr([strTok])};if(this.cur.check("BRACE_L")){this.cur.expect("BRACE_L",`Expected '{' after ${tag} text`);let props2=[],events2=[],children2=[textNode];for(this.cur.skipNewlines();!this.cur.check("BRACE_R")&&!this.cur.isAtEnd()&&(this.cur.skipNewlines(),!this.cur.check("BRACE_R"));){let pt=this.cur.peek();if((pt.type==="IDENTIFIER"||pt.type==="KEYWORD"&&pt.value==="class")&&this.cur.peek(1).type==="COLON"){let propName=this.cur.advance().value;if(this.cur.advance(),EVENT_PROPS.has(propName)){let handler2=this.parseHandlerValue();events2.push({name:propName,value:handler2})}else if(propName==="style"&&this.cur.check("BRACE_L")){let styleTokens=this.collectBalancedBraces(),styleNode=this.parseSporkExpr(styleTokens);props2.push({name:"style",value:styleNode})}else{let valTokens=this.collectUntilNewlineOrBrace(),valNode=this.parseSporkExpr(valTokens);props2.push({name:propName,value:valNode})}}else{let child=this.parseUINode();child&&children2.push(child)}this.cur.skipNewlines()}return this.cur.expect("BRACE_R",`Expected '}' to close ${tag}`),{type:"UIElement",tag,id,props:props2,events:events2,children:children2,line}}return{type:"UIElement",tag,id,props:[],events:[],children:[textNode],line}}if(!this.cur.check("BRACE_L")){let exprTokens=this.collectUntilNewline();if(exprTokens.length>0){let textNode={type:"UIText",value:(tag==="gap"||tag==="spacer")&&exprTokens.length===2&&exprTokens[0].type==="NUMBER"&&exprTokens[1].type==="IDENTIFIER"&&/^(px|rem|em|vh|vw|%|pt|ch)$/.test(exprTokens[1].value)?{type:"Literal",value:exprTokens[0].value+exprTokens[1].value,line:exprTokens[0].line}:this.parseSporkExpr(exprTokens)};return{type:"UIElement",tag,id,props:[],events:[],children:[textNode],line}}return{type:"UIElement",tag,id,props:[],events:[],children:[],line}}this.cur.expect("BRACE_L",`Expected '{' after ${tag}`);let props=[],events=[],children=[];for(this.cur.skipNewlines();!this.cur.check("BRACE_R")&&!this.cur.isAtEnd()&&(this.cur.skipNewlines(),!this.cur.check("BRACE_R"));){let t=this.cur.peek();if((t.type==="IDENTIFIER"||t.type==="KEYWORD"&&t.value==="class")&&this.cur.peek(1).type==="COLON"){let propName=this.cur.advance().value;if(this.cur.advance(),propName.startsWith("x_")||propName.startsWith("at_")){let alpineName=propName.startsWith("x_")?"x-"+propName.slice(2).replace(/_/g,"-"):"@"+propName.slice(3).replace(/_/g,"-"),valTokens=this.collectUntilNewlineOrBrace(!0),valNode=this.parseSporkExpr(valTokens);props.push({name:alpineName,value:valNode})}else if(EVENT_PROPS.has(propName)){let handler2=this.parseHandlerValue();events.push({name:propName,value:handler2})}else if(propName==="style"&&this.cur.check("BRACE_L")){let styleTokens=this.collectBalancedBraces(),styleNode=this.parseSporkExpr(styleTokens);props.push({name:"style",value:styleNode})}else if(propName==="bind"){let bindTokens=this.collectUntilNewline(),bindNode=this.parseSporkExpr(bindTokens);props.push({name:"bind",value:bindNode})}else{let valTokens=this.collectUntilNewlineOrBrace(!0),valNode=this.parseSporkExpr(valTokens);props.push({name:propName,value:valNode})}}else if(t.type==="IDENTIFIER"&&this.cur.peek(1).type!=="COLON"&&BOOL_UI_ATTRS.has(t.value))this.cur.advance(),props.push({name:t.value,value:{type:"Literal",value:"true",line:t.line}});else{let child=this.parseUINode();child&&children.push(child)}this.cur.match("COMMA"),this.cur.skipNewlines()}return this.cur.expect("BRACE_R",`Expected '}' to close ${tag}`),{type:"UIElement",tag,id,props,events,children,line}}parseUIText(){let line=this.cur.peek().line;this.cur.advance();let tokens=this.collectUntilNewline();return{type:"UIText",value:tokens.length>0?this.parseSporkExpr(tokens):{type:"Literal",value:'""'},line}}parseUIIf(){let line=this.cur.peek().line;this.cur.advance();let testTokens=this.collectUntilBrace(),test=this.parseSporkExpr(testTokens);this.cur.expect("BRACE_L","Expected '{' after if condition");let consequent=this.parseUIBody(),alternate;return this.cur.skipNewlines(),this.cur.checkKW("else")&&(this.cur.advance(),this.cur.skipNewlines(),this.cur.checkKW("if")?alternate=[this.parseUIIf()]:(this.cur.expect("BRACE_L","Expected '{' after else"),alternate=this.parseUIBody())),{type:"UIIf",test,consequent,alternate,line}}parseUIFor(){let line=this.cur.peek().line;this.cur.advance();let varName=this.cur.expect("IDENTIFIER","Expected loop variable").value;this.cur.expectKW("in");let iterTokens=this.collectUntilBrace(),iterable=this.parseSporkExpr(iterTokens);this.cur.expect("BRACE_L","Expected '{' after for iterable");let body=this.parseUIBody();return{type:"UIFor",var:varName,iterable,body,line}}parseComponentCall(){let line=this.cur.peek().line,name=this.cur.advance().value,props=[],children=[];if(this.cur.check("BRACE_L")){for(this.cur.advance(),this.cur.skipNewlines();!this.cur.check("BRACE_R")&&!this.cur.isAtEnd()&&(this.cur.skipNewlines(),!this.cur.check("BRACE_R"));){if(this.cur.peek().type==="IDENTIFIER"&&this.cur.peek(1).type==="COLON"){let propName=this.cur.advance().value;this.cur.advance();let valTokens=this.collectUntilNewlineOrBrace(),value=this.parseSporkExpr(valTokens);props.push({name:propName,value})}else{let posBefore=this.cur.pos,child=this.parseUINode();child&&children.push(child),this.cur.pos===posBefore&&this.cur.advance()}this.cur.match("COMMA"),this.cur.skipNewlines()}this.cur.expect("BRACE_R","Expected '}' to close component call")}return{type:"ComponentCall",name,props,children,line}}parseSketch(){let line=this.cur.peek().line;this.cur.advance(),this.cur.skipNewlines(),this.cur.expect("BRACE_L","Expected '{' after 'sketch'"),this.cur.skipNewlines();let use,body=[];if(this.cur.checkIdent("use")){this.cur.advance();let sep=this.cur.peek();sep&&(sep.value===":"||sep.value==="=")&&this.cur.advance(),this.cur.skipNewlines(),use=this.cur.advance().value.replace(/^["']|["']$/g,""),this.cur.skipNewlines()}else for(;!this.cur.check("BRACE_R")&&!this.cur.isAtEnd()&&(this.cur.skipNewlines(),!this.cur.check("BRACE_R"));){let stmt=this.parseSporkLine();stmt&&body.push(stmt),this.cur.skipNewlines()}return this.cur.expect("BRACE_R","Expected '}' to close 'sketch'"),{type:"SketchDef",use,body,line}}parseHandlerValue(){this.cur.skipNewlines();let parseBodyStmts=(tokens,line)=>{if(tokens.length===0)return{type:"Block",params:[],body:[],line};let eof={type:"EOF",value:"",line:-1},innerParser=new Parser([...tokens,eof],this.knownFuncs,this.webFuncs),stmts=[],s;for(;(s=innerParser.parseStatement())!==null;)stmts.push(s);return stmts.length===0?{type:"Literal",value:"null",line}:stmts.length===1?stmts[0]:{type:"Block",params:[],body:stmts,line}};if(this.cur.check("BRACE_L")){let line=this.cur.peek().line;this.cur.advance();let tokens=this.collectUntilClosingBrace();return{type:"Lambda",params:[],body:(()=>{let n=parseBodyStmts(tokens,line);return n.type==="Block"?n.body:[n]})(),line}}if(this.cur.check("ARROW")){let arrowTok=this.cur.advance();if(this.cur.skipNewlines(),this.cur.check("BRACE_L")){this.cur.advance();let tokens=this.collectUntilClosingBrace();return{type:"Lambda",params:[],body:(()=>{let n=parseBodyStmts(tokens,arrowTok.line);return n.type==="Block"?n.body:[n]})(),line:arrowTok.line}}let exprToks=this.collectUntilNewline();return this.parseSporkExpr([{type:"ARROW",value:"->",line:arrowTok.line},...exprToks])}let parts=[];for(;!this.cur.isAtEnd()&&!this.cur.check("BRACE_R")&&(this.cur.skipNewlines(),!(this.cur.isAtEnd()||this.cur.check("BRACE_R")));){let tok=this.cur.peek(),tok2=this.cur.peek(1);if(tok?.type==="IDENTIFIER"&&tok2?.type==="COLON"||tok?.type==="KEYWORD"&&tok2?.type==="COLON")break;let lineTokens=this.collectUntilNewline();if(lineTokens.length===0)break;parts.push(this.parseSporkExpr(lineTokens))}return parts.length===0?{type:"Literal",value:"null",line:-1}:parts.length===1?parts[0]:{type:"Block",params:[],body:parts,line:parts[0].line??-1}}parseSporkLine(){let tokens=this.collectUntilNewline();return tokens.length===0?null:this.parseSporkExpr(tokens)}collectUntilNewline(){let tokens=[],depth=0;for(;!this.cur.isAtEnd();){let next=this.cur.peek();if(depth===0&&(next.type==="NEWLINE"||next.type==="BRACE_R"||(next.type==="IDENTIFIER"||next.type==="KEYWORD"&&next.value==="class")&&this.cur.peek(1).type==="COLON"&&tokens.length>0))break;let t=this.cur.advance();t.type==="BRACE_L"||t.type==="BRACKET_L"?depth++:(t.type==="BRACE_R"||t.type==="BRACKET_R")&&depth--,tokens.push(t)}return this.cur.match("NEWLINE"),tokens}collectUntilNewlineOrBrace(stopAtComma=!1){let tokens=[],depth=0,pdepth=0;for(;!this.cur.isAtEnd();){let next=this.cur.peek();if(depth===0&&(stopAtComma&&pdepth===0&&next.type==="COMMA"||next.type==="NEWLINE"||next.type==="BRACE_R"||next.type==="BRACE_L"||(next.type==="IDENTIFIER"||next.type==="KEYWORD"&&next.value==="class")&&this.cur.peek(1).type==="COLON"&&tokens.length>0))break;let t=this.cur.advance();t.type==="BRACE_L"||t.type==="BRACKET_L"?depth++:t.type==="BRACE_R"||t.type==="BRACKET_R"?depth--:t.type==="LPAREN"?pdepth++:t.type==="RPAREN"&&pdepth--,tokens.push(t)}return stopAtComma&&this.cur.check("COMMA")&&this.cur.advance(),this.cur.match("NEWLINE"),tokens}collectUntilBrace(){let tokens=[];for(;!this.cur.check("BRACE_L")&&!this.cur.isAtEnd();){if(this.cur.check("NEWLINE")){this.cur.advance();continue}tokens.push(this.cur.advance())}return tokens}collectBalancedBraces(){let tokens=[],depth=0;for(;!this.cur.isAtEnd();){let t=this.cur.advance();if(tokens.push(t),t.type==="BRACE_L")depth++;else if(t.type==="BRACE_R"&&(depth--,depth===0))break}return tokens}collectUntilClosingBrace(){let tokens=[],depth=1;for(;!this.cur.isAtEnd()&&depth>0;){let t=this.cur.advance();if(t.type==="BRACE_L")depth++;else if(t.type==="BRACE_R"&&(depth--,depth===0))break;tokens.push(t)}return tokens}stripQuotes(s){return s.replace(/^["']|["']$/g,"")}tokenListRefs(tokens,name){return tokens.some(t=>t.type==="IDENTIFIER"&&t.value===name)}};function unparen(s){let cur=s.trim();for(;;){if(cur.length<2||cur[0]!=="("||cur[cur.length-1]!==")")return cur;if(/[(,=:!&|?]\s*\/[^\/*]/.test(cur))return s;let depth=0,ok=!0;for(let i=0;i<cur.length;i++){let c=cur[i];if(c==='"'||c==="'"||c==="`"){let j=i+1;for(;j<cur.length&&cur[j]!==c;j++)if(cur[j]==="\\")j++;else if(c==="`"&&cur[j]==="$"&&cur[j+1]==="{")return s;if(j>=cur.length)return s;i=j;continue}if(c==="(")depth++;else if(c===")"&&(depth--,depth===0&&i<cur.length-1)){ok=!1;break}}if(!ok||depth!==0)return cur;cur=cur.slice(1,-1).trim()}}function recv(e){return/^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/.test(e)||e.startsWith("(")&&unparen(e)!==e?e:`(${e})`}var PREC={"||":2,"&&":3,"===":4,"!==":4,"==":4,"!=":4,"<":5,">":5,"<=":5,">=":5,"+":7,"-":7,"*":8,"/":8,"%":8};function jsChild(code,childOp,parentOp,isLeft){let pp=PREC[parentOp],cp=childOp?PREC[childOp]:void 0;return pp===void 0||cp===void 0?code:cp>pp||isLeft&&cp===pp&&(pp===2||pp===3||pp>=7)?unparen(code):code}var SIMPLE_ARG=/^(?:[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*|-?\d+(?:\.\d+)?n?|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')$/,isSimple=s=>s===void 0||SIMPLE_ARG.test(s.trim());function once(args,body,protect){let taken=args.join("\0"),names=[],params=[],vals=[];args.forEach((a,i)=>{if(isSimple(a)||protect&&!protect.includes(i)){names.push(a!==void 0&&/^-?\d/.test(a.trim())?`(${a})`:a);return}let n=`__o${i}`;for(;taken.includes(n);)n+="_";names.push(n),params.push(n),vals.push(a)});let out=body(...names);if(!params.length)return out;let p=params.join(", "),v=vals.join(", ");return out.includes("await")?`(await (async (${p}) => (${out}))(${v}))`:`((${p}) => (${out}))(${v})`}var harden=m=>Object.fromEntries(Object.entries(m).map(([k,f])=>[k,a=>{let s=f(a);return/^\s*await\b/.test(s)?`(${s})`:s}])),writeCode=args=>`(void process.stdout.write(${args.length?args.map(a=>`String(${a})`).join(" + "):'""'}))`,inputCode=([p])=>`(await (async (__p) => {
  if (__p) process.stdout.write(String(__p));
  const __it = (globalThis.__spk_stdin ??= console[Symbol.asyncIterator]());
  const __r = await __it.next();
  return __r.done ? "" : String(__r.value).replace(/\\r$/, "");
})(${p??'""'}))`,formatCode=([f,...args])=>`((__f, __v) => String(__f).replace(/\\{(\\d+)\\}/g, (__m, __i) => (+__i < __v.length ? String(__v[+__i]) : __m)))(${f}, [${args.join(", ")}])`,extremum=(a,cmp,init)=>`((__a) => { let __m = ${init}; for (const __x of __a) { const __v = Number(__x); if (__v !== __v) return NaN; if (__v ${cmp} __m) __m = __v; } return __m; })(${a})`,byKey=(a,f,cmp)=>`((__a, __f) => { let __best = null, __bk, __first = true; for (const __x of __a) { const __k = __f(__x); if (__first || __k ${cmp} __bk) { __best = __x; __bk = __k; __first = false; } } return __best; })(${a}, ${f})`,countBy=(a,f)=>`((__a, __f) => { const __m = new Map(); for (const __x of __a) { const __k = String(__f(__x)); __m.set(__k, (__m.get(__k) ?? 0) + 1); } return Object.fromEntries(__m); })(${a}, ${f})`,groupBy=(a,f)=>`((__a, __f) => { const __m = new Map(); for (const __x of __a) { const __k = String(__f(__x)); if (!__m.has(__k)) __m.set(__k, []); __m.get(__k).push(__x); } return Object.fromEntries(__m); })(${a}, ${f})`,KEYLIST="const __l = (__ks.length === 1 && Array.isArray(__ks[0]) ? __ks[0] : __ks).map(String);",pickCode=(a,ks)=>`((__o, __ks) => { ${KEYLIST} return Object.fromEntries(__l.filter((__k) => Object.hasOwn(__o, __k)).map((__k) => [__k, __o[__k]])); })(${a}, [${ks.join(", ")}])`,omitCode=(a,ks)=>`((__o, __ks) => { ${KEYLIST} const __s = new Set(__l); return Object.fromEntries(Object.entries(__o).filter(([__k]) => !__s.has(__k))); })(${a}, [${ks.join(", ")}])`,powCode=([a,b,c])=>c?`((__b, __e, __m) => { const __ok = (v) => typeof v === 'bigint' || Number.isInteger(v); if (__ok(__b) && __ok(__e) && __ok(__m) && BigInt(__e) >= 0n && BigInt(__m) !== 0n) { const __big = [__b, __e, __m].some((v) => typeof v === 'bigint'); const __n = BigInt(__m) < 0n ? -BigInt(__m) : BigInt(__m); let __r = 1n % __n, __x = ((BigInt(__b) % __n) + __n) % __n, __k = BigInt(__e); while (__k > 0n) { if (__k & 1n) __r = (__r * __x) % __n; __x = (__x * __x) % __n; __k >>= 1n; } return __big ? __r : Number(__r); } return Math.pow(Number(__b), Number(__e)) % Number(__m); })(${a}, ${b}, ${c})`:`Math.pow(${a}, ${b})`,csvParse=text=>`((__s) => {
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
})(${text})`,csvStringify=rows=>`((__rows) => {
  if (!__rows?.length) return '';
  const __h = Object.keys(__rows[0]);
  const __cell = (__v) => { const __t = __v == null ? '' : Array.isArray(__v) ? __v.join(',') : typeof __v === 'object' ? JSON.stringify(__v) : String(__v); return /[",\\r\\n]/.test(__t) ? '"' + __t.replace(/"/g, '""') + '"' : __t; };
  return [__h.map(__cell).join(','), ...__rows.map((__r) => __h.map((__k) => __cell(__r[__k])).join(','))].join('\\n');
})(${rows})`,runCode=(exe,args,stdin)=>`(await (async (__exe, __args, __in) => {
  const __argv = Array.isArray(__args) ? __args.map(String) : String(__args ?? '').trim().split(/\\s+/).filter(Boolean);
  const __proc = Bun.spawn([String(__exe), ...__argv], {
    stdin: __in != null ? new TextEncoder().encode(String(__in)) : undefined,
    stdout: 'pipe', stderr: 'pipe'
  });
  const [__out, __err] = await Promise.all([new Response(__proc.stdout).text(), new Response(__proc.stderr).text()]);
  const __code = await __proc.exited;
  return { stdout: __out.trimEnd(), stderr: __err.trimEnd(), exit_code: __code, lines: __out.split(/\\r?\\n/).filter(Boolean) };
})(${exe}, ${args??"undefined"}, ${stdin??"undefined"}))`,shellCode=a=>`await (async (__c) => { const __sh = process.platform === 'win32' ? ['cmd', '/c'] : ['sh', '-c']; const __p = Bun.spawn([...__sh, String(__c)], { stdout: 'pipe', stderr: 'inherit' }); const __o = await new Response(__p.stdout).text(); await __p.exited; return __o.trim(); })(${a})`,appendCode=([a,b])=>`await (async (__f, __d) => { const { appendFile } = await import('node:fs/promises'); await appendFile(__f, String(__d)); })(${a}, ${b})`,BASE_MAPPING={int:([a])=>`Math.trunc(Number(${a}))`,int64:([a])=>`BigInt(Math.trunc(Number(${a})))`,bigint:([a])=>`BigInt(${a})`,long:([a])=>`BigInt(Math.trunc(Number(${a})))`,float:([a])=>`Number(${a})`,str:([a])=>`String(${a})`,bool:([a])=>`Boolean(${a})`,array:([a])=>`Array.from(${a} ?? [])`,print:args=>`console.log(${args.length?args.join(", "):""})`,write:writeCode,write_:writeCode,p:args=>`console.log(${args.length?args.join(", "):""})`,puts:args=>`console.log(${args.length?args.join(", "):""})`,printn:args=>`console.log(${args.length?args.join(", "):""})`,pp:([a])=>`console.log(JSON.stringify(${a}, null, 2))`,input:inputCode,print_err:([a])=>`process.stderr.write(String(${a}) + "\\n")`,warn:([a])=>`console.warn(${a})`,debug:([a])=>`console.debug(${a})`,verbose:([a])=>`console.debug("[verbose]", ${a})`,raise:([a])=>`(() => { throw new Error(${a}) })()`,id:([a])=>`(${a})`,type:([a])=>once([a],A2=>`(Array.isArray(${A2}) ? 'array' : typeof ${A2})`),type_of:([a])=>once([a],A2=>`(Array.isArray(${A2}) ? 'array' : typeof ${A2})`),len:([a])=>once([a],A2=>`(typeof ${A2} === 'string' || Array.isArray(${A2}) ? ${A2}.length : ${A2} == null ? 0 : typeof ${A2} === 'object' ? Object.keys(${A2}).length : String(${A2}).length)`),nil_q:([a])=>`(${a} == null)`,not_nil_q:([a])=>`(${a} != null)`,is_nil:([a])=>`(${a} == null)`,is_int_q:([a])=>once([a],A2=>`(typeof ${A2} === 'number' && Number.isInteger(${A2}))`),is_str_q:([a])=>`(typeof ${a} === 'string')`,is_array_q:([a])=>`Array.isArray(${a})`,is_hash_q:([a])=>once([a],A2=>`(typeof ${A2} === 'object' && !Array.isArray(${A2}) && ${A2} !== null)`),is_bool_q:([a])=>`(typeof ${a} === 'boolean')`,defined_q:([a])=>`(typeof (${a}) !== 'undefined')`,empty_q:([a])=>once([a],A2=>`(${A2} == null || (Array.isArray(${A2}) ? ${A2}.length === 0 : typeof ${A2} === 'object' ? Object.keys(${A2}).length === 0 : String(${A2}).trim() === ''))`),upcase:([a])=>`${recv(a)}.toUpperCase()`,downcase:([a])=>`${recv(a)}.toLowerCase()`,to_upper:([a])=>`${recv(a)}.toUpperCase()`,to_lower:([a])=>`${recv(a)}.toLowerCase()`,strip:([a])=>`${recv(a)}.trim()`,chomp:([a])=>`${recv(a)}.trimEnd()`,length:([a])=>`${recv(a)}.length`,chars:([a])=>`[...(${a})]`,lines:([a])=>`${recv(a)}.split("\\n")`,trim_start:([a])=>`${recv(a)}.trimStart()`,trim_end:([a])=>`${recv(a)}.trimEnd()`,pad_left:([a,b])=>`${recv(a)}.padStart(${b})`,pad_right:([a,b])=>`${recv(a)}.padEnd(${b})`,index_of:([a,b])=>`${recv(a)}.indexOf(${b})`,substring:([a,b,c])=>c?`${recv(a)}.substring(${b}, ${c})`:`${recv(a)}.substring(${b})`,slice:([a,b,c])=>c?`${recv(a)}.slice(${b}, ${c})`:`${recv(a)}.slice(${b})`,include_q:([a,b])=>`${recv(a)}.includes(${b})`,contains:([a,b])=>`${recv(a)}.includes(${b})`,split:([a,b])=>`${recv(a)}.split(${b??'" "'})`,replace:([a,b,c])=>once([a,b,c],(A2,B,C2)=>`${recv(A2)}.replaceAll(${B}, () => ${C2})`,[2]),starts_q:([a,b])=>`${recv(a)}.startsWith(${b})`,starts_with:([a,b])=>`${recv(a)}.startsWith(${b})`,ends_q:([a,b])=>`${recv(a)}.endsWith(${b})`,ends_with:([a,b])=>`${recv(a)}.endsWith(${b})`,repeat:([a,n])=>`${recv(a)}.repeat(${n})`,match_q:([a,b])=>`(new RegExp(${b}).test(${a}))`,scan:([a,b])=>`([...(${a}).matchAll(new RegExp(${b}, 'g'))].map(m => m[0]))`,xml_tag:([a,b])=>`(((__s, __t) => { const __m = String(__s).match(new RegExp('<' + __t + '(?:\\\\s[^>]*)?>([\\\\s\\\\S]*?)<\\\\/' + __t + '>')); return __m ? __m[1].trim() : "N/A"; })(${a}, ${b}))`,xml_section:([a,b])=>`(((__s, __t) => { const __m = String(__s).match(new RegExp('<' + __t + '(?:\\\\s[^>]*)?>[\\\\s\\\\S]*?<\\\\/' + __t + '>')); return __m ? __m[0] : ""; })(${a}, ${b}))`,gsub:([a,b,c])=>`${recv(a)}.replace(new RegExp(${b}, 'g'), ${c})`,sub:([a,b,c])=>`${recv(a)}.replace(new RegExp(${b}), ${c})`,format:formatCode,sprintf:formatCode,unichr:([a])=>`String.fromCodePoint(${a})`,reverse:([a])=>once([a],A2=>`(typeof ${A2} === 'string' ? [...${A2}].reverse().join('') : [...${A2}].reverse())`),word_wrap:([a,n])=>`((__s, __w) => String(__s).replace(new RegExp('(.{1,' + __w + '})(\\\\s|$)', 'g'), (__m) => __m.trim() + '\\n').trimEnd())(${a}, ${n})`,center:([a,n])=>once([a,n],(A2,N)=>`${recv(A2)}.padStart(Math.floor((${N} + (${A2}).length) / 2)).padEnd(${N})`),count_substr:([a,b])=>`((__s, __t) => { __s = String(__s); __t = String(__t); if (!__t) return 0; let __c = 0, __i = 0; while ((__i = __s.indexOf(__t, __i)) !== -1) { __c++; __i += __t.length; } return __c; })(${a}, ${b})`,to_hex:([a])=>`(Number(${a}).toString(16))`,from_hex:([a])=>`parseInt(${a}, 16)`,size:([a])=>once([a],A2=>`(Array.isArray(${A2}) ? ${A2}.filter(x => x != null).length : 0)`),first:([a])=>`(${a})[0]`,last:([a])=>`${recv(a)}.at(-1)`,list:([a])=>a?once([a],A2=>`(Array.isArray(${A2}) || typeof ${A2} === 'string' ? [...${A2}] : [${A2}])`):"[]",push:([a,b])=>once([a,b],(A2,B)=>`(${A2}.push(${B}), ${A2})`,[0]),pop:([a])=>`${recv(a)}.pop()`,shift:([a])=>`${recv(a)}.shift()`,unshift:([a,b])=>once([a,b],(A2,B)=>`(${A2}.unshift(${B}), ${A2})`,[0]),uniq:([a])=>`[...new Set(${a})]`,sort:([a])=>`[...(${a})].sort((a,b) => a < b ? -1 : a > b ? 1 : 0)`,sort_by:([a,b])=>`((__a, __f) => Array.from(__a, (__x) => [__f(__x), __x]).sort((__p, __q) => __p[0] < __q[0] ? -1 : __p[0] > __q[0] ? 1 : 0).map((__p) => __p[1]))(${a}, ${b})`,reverse_a:([a])=>`[...(${a})].reverse()`,sample:([a])=>once([a],A2=>`${A2}[Math.floor(Math.random() * ${A2}.length)]`),shuffle:([a])=>`((__a) => { __a = [...__a]; for (let __i = __a.length - 1; __i > 0; __i--) { const __j = Math.floor(Math.random() * (__i + 1)); [__a[__i], __a[__j]] = [__a[__j], __a[__i]]; } return __a; })(${a})`,compact:([a])=>`${recv(a)}.filter(x => x != null)`,join:([a,b])=>`${recv(a)}.join(${b??'""'})`,flat:([a])=>`${recv(a)}.flat(Infinity)`,flatten:([a])=>`${recv(a)}.flat(Infinity)`,zip:([a,b])=>`((__a, __b) => Array.from(__a, (__v, __i) => [__v, __b[__i]]))(${a}, ${b})`,take:([a,b])=>`${recv(a)}.slice(0, ${b})`,drop:([a,b])=>`${recv(a)}.slice(${b})`,index:([a,b])=>`${recv(a)}.indexOf(${b})`,sum:([a])=>`${recv(a)}.reduce((s,x) => s + x, 0)`,mean:([a])=>once([a],A2=>`(${A2}.reduce((__s, __x) => __s + __x, 0) / ${A2}.length)`),min_a:([a])=>extremum(a,"<","Infinity"),max_a:([a])=>extremum(a,">","-Infinity"),map:([a,b])=>`${recv(a)}.map(${b})`,filter:([a,b])=>`${recv(a)}.filter(${b})`,any_q:([a,b])=>`${recv(a)}.some(${b})`,all_q:([a,b])=>`${recv(a)}.every(${b})`,none_q:([a,b])=>`(!(${a}).some(${b}))`,partition:([a,b])=>`((__a, __f) => { const __y = [], __n = []; for (const __x of __a) (__f(__x) ? __y : __n).push(__x); return [__y, __n]; })(${a}, ${b})`,min_by:([a,b])=>byKey(a,b,"<"),max_by:([a,b])=>byKey(a,b,">"),each:([a,b])=>`((__a) => { __a.forEach(${b}); return __a; })(${a})`,tap:([a,b])=>`((__v) => { (${b})(__v); return __v; })(${a})`,find_index:([a,b])=>`${recv(a)}.findIndex(${b})`,index_of_q:([a,b])=>`${recv(a)}.findIndex(${b})`,frequencies:([a])=>countBy(a,"(__x) => __x"),sum_by:([a,b])=>once([a,b],(A2,B)=>`${A2}.reduce((__s, __x) => __s + ${B}(__x), 0)`),average:([a])=>once([a],A2=>`(${A2}.reduce((__s, __x) => __s + __x, 0) / ${A2}.length)`),average_by:([a,b])=>once([a,b],(A2,B)=>`(${A2}.reduce((__s, __x) => __s + ${B}(__x), 0) / ${A2}.length)`),zip_with:([a,b,f])=>`((__a, __b, __f) => Array.from(__a, (__x, __i) => __f(__x, __b[__i])))(${a}, ${b}, ${f})`,sliding:([a,n])=>`((__a, __n) => { __n = Math.max(1, Math.trunc(__n) || 0); const __r = []; for (let __i = 0; __i + __n <= __a.length; __i++) __r.push(__a.slice(__i, __i + __n)); return __r; })(${a}, ${n})`,flat_map_deep:([a,b])=>`${recv(a)}.flatMap(${b}).flat(Infinity)`,to_pairs:([a])=>`${recv(a)}.map((v,i) => [i,v])`,from_pairs:([a])=>`Object.fromEntries(${a})`,find:([a,b])=>`${recv(a)}.find(${b})`,tally:([a])=>countBy(a,"(__x) => __x"),group_by:([a,b])=>groupBy(a,b),count:([a,b])=>b?`${recv(a)}.filter(${b}).length`:`${recv(a)}.length`,reject:([a,b])=>once([a,b],(A2,B)=>`${A2}.filter((__x) => !${B}(__x))`),pluck:([a,b])=>once([a,b],(A2,B)=>`${A2}.map((__x) => __x[${B}])`),pick:([a,...ks])=>pickCode(a,ks),omit:([a,...ks])=>omitCode(a,ks),assoc:([a,b,c])=>`({...(${a}), [${b}]: ${c}})`,dissoc:([a,b])=>`((__o, __k) => Object.fromEntries(Object.entries(__o).filter(([__e]) => __e !== String(__k))))(${a}, ${b})`,deep_get:([a,b])=>`${recv(b)}.split('.').reduce((o,k)=>o?.[k], ${a})`,deep_set:([a,b,c])=>`((o,path,v) => { const keys=path.split('.'); const r=JSON.parse(JSON.stringify(o)); let cur=r; for(let i=0;i<keys.length-1;i++) cur=cur[keys[i]]; cur[keys[keys.length-1]]=v; return r })(${a},${b},${c})`,partial:([f,...args])=>`((__f, __p) => (...__r) => __f(...__p, ...__r))(${f}, [${args.join(", ")}])`,compose:fns=>`((__fs) => (__x) => __fs.reduce((__v, __f) => __f(__v), __x))([${[...fns].reverse().join(", ")}])`,pipe:fns=>`((__fs) => (__x) => __fs.reduce((__v, __f) => __f(__v), __x))([${fns.join(", ")}])`,reduce:([a,b,c])=>c?`${recv(a)}.reduce(${b}, ${c})`:`((arr,fn) => arr.length===0 ? null : arr.reduce(fn))(${a},${b})`,await_all:([a])=>`(await Promise.all(${a}))`,await_map:([a,b])=>once([a,b],(A2,B)=>`(await Promise.all(${A2}.map(async (__x) => ${B}(__x))))`),await_filter:([a,b])=>once([a,b],(A2,B)=>`((await Promise.all(${A2}.map(async (__x) => [await ${B}(__x), __x]))).filter(([__ok]) => __ok).map(([, __x]) => __x))`),reduce_compat:([a,b,c])=>c?`${recv(a)}.reduce(${b}, ${c})`:`${recv(a)}.reduce(${b})`,each_with_index:([a,b])=>once([a,b],(A2,B)=>`${A2}.forEach((__v, __i) => ${B}(__v, __i))`),flat_map:([a,b])=>`${recv(a)}.flatMap(${b})`,group_by_key:([a,b])=>`((__a, __key) => ${groupBy("__a","(__x) => __x[__key]")})(${a}, ${b})`,product:([a])=>`${recv(a)}.reduce((p,x) => p*x, 1)`,each_slice:([a,n,b])=>`((__a, __n, __f) => { __n = Math.max(1, Math.trunc(__n) || 0); for (let __i = 0; __i < __a.length; __i += __n) __f(__a.slice(__i, __i + __n)); })(${a}, ${n}, ${b})`,chunk:([a,n])=>`((__a, __n) => { __n = Math.max(1, Math.trunc(__n) || 0); const __r = []; for (let __i = 0; __i < __a.length; __i += __n) __r.push(__a.slice(__i, __i + __n)); return __r; })(${a}, ${n})`,intersection:([a,b])=>`((__a, __s) => __a.filter((__x) => __s.has(__x)))(${a}, new Set(${b}))`,intersect:([a,b])=>`((__a, __s) => __a.filter((__x) => __s.has(__x)))(${a}, new Set(${b}))`,intersec:([a,b])=>`((__a, __s) => __a.filter((__x) => __s.has(__x)))(${a}, new Set(${b}))`,union:([a,b])=>`[...new Set([...(${a}), ...(${b})])]`,difference:([a,b])=>`((__a, __s) => __a.filter((__x) => !__s.has(__x)))(${a}, new Set(${b}))`,rotate:([a,n])=>`((__a, __n) => __a.slice(__n).concat(__a.slice(0, __n)))(${a}, ${n})`,fill:([n,v])=>`Array.from({length: ${n}}, () => ${v})`,count_by:([a,b])=>countBy(a,b),zip_hash:([a,b])=>`((__k, __v) => Object.fromEntries(Array.from(__k, (__x, __i) => [__x, __v[__i]])))(${a}, ${b})`,keys:([a])=>`Object.keys(${a})`,values:([a])=>`Object.values(${a})`,has_key_q:([a,b])=>`((__o, __k) => __o != null && typeof __o === 'object' && !Array.isArray(__o) && Object.hasOwn(__o, __k))(${a}, ${b})`,has:([a,b])=>`((__o, __k) => __o != null && typeof __o === 'object' && !Array.isArray(__o) && Object.hasOwn(__o, __k))(${a}, ${b})`,fetch_or:([a,b,c])=>c?`((__o, __k, __d) => (__o != null && typeof __o === 'object' && Object.hasOwn(__o, __k) ? __o[__k] : __d()))(${a}, ${b}, () => ${c})`:`(${a})[${b}]`,delete:([a,b])=>once([a,b],(A2,B)=>`(delete ${A2}[${B}], ${A2})`,[0]),merge:([a,b])=>`({...(${a}), ...(${b})})`,merge_b:([a,b])=>`(Object.assign(${a}, ${b}))`,deep_merge:([a,b])=>`(JSON.parse(JSON.stringify(Object.assign({}, ${a}, ${b}))))`,dig:([a,...keys])=>`(${a})${keys.map(k=>`?.[${k}]`).join("")}`,to_a:([a])=>`Object.entries(${a})`,invert:([a])=>`Object.fromEntries(Object.entries(${a}).map(([k,v]) => [v,k]))`,map_values:([a,b])=>once([a,b],(A2,B)=>`Object.fromEntries(Object.entries(${A2}).map(([__k, __v]) => [__k, ${B}(__v)]))`),transform_keys:([a,b])=>once([a,b],(A2,B)=>`Object.fromEntries(Object.entries(${A2}).map(([__k, __v]) => [${B}(__k), __v]))`),rename_key:([a,b,c])=>`(({ [${b}]: _v, ...rest }) => ({ ...rest, [${c}]: _v }))(${a})`,select_keys:([a,...ks])=>pickCode(a,ks),reject_keys:([a,...ks])=>omitCode(a,ks),from_json_ht:([a])=>`JSON.parse(${a})`,abs:([a])=>`Math.abs(${a})`,sqrt:([a])=>`Math.sqrt(${a})`,typeof:([a])=>`(typeof (${a}))`,ceil:([a])=>`Math.ceil(${a})`,floor:([a])=>`Math.floor(${a})`,truncate:([a])=>`Math.trunc(${a})`,round:([a,b])=>b?`parseFloat((${a}).toFixed(${b}))`:`Math.round(${a})`,sin:([a])=>`Math.sin(${a})`,cos:([a])=>`Math.cos(${a})`,tan:([a])=>`Math.tan(${a})`,asin:([a])=>`Math.asin(${a})`,acos:([a])=>`Math.acos(${a})`,atan:([a])=>`Math.atan(${a})`,atan2:([a,b])=>`Math.atan2(${a}, ${b})`,log:([a,b])=>b?`(Math.log(${a}) / Math.log(${b}))`:`Math.log(${a})`,log10:([a])=>`Math.log10(${a})`,exp:([a])=>`Math.exp(${a})`,cbrt:([a])=>`Math.cbrt(${a})`,sign:([a])=>`Math.sign(${a})`,even_q:([a])=>`((${a}) % 2 === 0)`,odd_q:([a])=>`((${a}) % 2 !== 0)`,is_nan_q:([a])=>`Number.isNaN(${a})`,is_inf_q:([a])=>`(Math.abs(${a}) === Infinity)`,is_finite_q:([a])=>`Number.isFinite(${a})`,deg_to_rad:([a])=>`((${a}) * Math.PI / 180)`,rad_to_deg:([a])=>`((${a}) * 180 / Math.PI)`,pow:powCode,mod:([a,b])=>once([a,b],(A2,B)=>`(((${A2}) % (${B}) + (${B})) % (${B}))`),gcd:([a,b])=>`((__x, __y) => { __x = Math.abs(__x); __y = Math.abs(__y); while (__y) { [__x, __y] = [__y, __x % __y]; } return __x; })(${a}, ${b})`,lcm:([a,b])=>`((__x, __y) => { __x = Math.abs(__x); __y = Math.abs(__y); let __a = __x, __b = __y; while (__b) { [__a, __b] = [__b, __a % __b]; } return __a ? __x * __y / __a : 0; })(${a}, ${b})`,clamp:([a,b,c])=>`Math.min(Math.max(${a}, ${b}), ${c})`,bit_and:([a,b])=>`((${a}) & (${b}))`,bit_or:([a,b])=>`((${a}) | (${b}))`,bit_xor:([a,b])=>`((${a}) ^ (${b}))`,bit_not:([a])=>`(~(${a}))`,shl:([a,b])=>`((${a}) << (${b}))`,shr:([a,b])=>`((${a}) >> (${b}))`,divmod:([a,b])=>once([a,b],(A2,B)=>`[Math.trunc((${A2}) / (${B})), (${A2}) % (${B})]`),call:([a,...rest])=>`(${a})(${rest.join(", ")})`,invoke:([a,...rest])=>`(${a})(${rest.join(", ")})`,pwd:()=>"process.cwd()",script_dir:()=>"(import.meta.dir ?? process.cwd())",cd:([a])=>`process.chdir(${a})`,ls:([a])=>`await (async()=>{const{readdir}=await import('node:fs/promises');return readdir(${a??'"."'})})()`,dir:([a])=>`await (async()=>{const{readdir}=await import('node:fs/promises');return readdir(${a??'"."'})})()`,mkdir:([a])=>`await (async()=>{const{mkdir}=await import('node:fs/promises');await mkdir(${a},{recursive:true})})()`,deltree:([a])=>`await (async()=>{const{rm}=await import('node:fs/promises');await rm(${a},{recursive:true,force:true})})()`,cls:()=>'process.stdout.write("\\x1Bc")',clear:()=>'process.stdout.write("\\x1Bc")',f_read:([a])=>`await Bun.file(${a}).text()`,f_write:([a,b])=>`await Bun.write(${a}, ((__v) => (typeof __v === 'string' || ArrayBuffer.isView(__v) || __v instanceof ArrayBuffer || __v instanceof Blob) ? __v : String(__v))(${b}))`,f_append:appendCode,f_exists_q:([a])=>`await Bun.file(${a}).exists()`,file_exists_q:([a])=>`await Bun.file(${a}).exists()`,dir_exists_q:([a])=>`await (async()=>{try{const{stat}=await import('node:fs/promises');return (await stat(${a})).isDirectory()}catch{return false}})()`,dir_move_q:([a,b])=>`await (async()=>{try{const{rename}=await import('node:fs/promises');await rename(${a},${b});return true}catch{return false}})()`,f_delete:([a])=>`await (async()=>{const{unlink}=await import('node:fs/promises');await unlink(${a})})()`,platform:()=>"process.platform",temp_file:([a,b])=>`await (async()=>{const{tmpdir}=await import('node:os');const{join}=await import('node:path');return join(tmpdir(), (${a}??'')+Math.random().toString(36).slice(2)+(${b}??''))})()`,which:([a])=>`await (async (__n) => { const { delimiter, join } = await import('node:path'); const __exts = process.platform === 'win32' ? ['', ...(process.env.PATHEXT ?? '.EXE;.CMD;.BAT;.COM').toLowerCase().split(';')] : ['']; for (const __d of (process.env.PATH ?? '').split(delimiter)) { if (!__d) continue; for (const __e of __exts) { const __p = join(__d, String(__n) + __e); if (await Bun.file(__p).exists()) return __p; } } return ''; })(${a})`,f_copy:([a,b])=>`await (async()=>{const{copyFile}=await import('node:fs/promises');await copyFile(${a},${b})})()`,f_move:([a,b])=>`await (async()=>{const{rename}=await import('node:fs/promises');await rename(${a},${b})})()`,f_rename:([a,b])=>`await (async (__a, __b) => { const __path = await import('node:path'); const { rename } = await import('node:fs/promises'); await rename(__a, __path.join(__path.dirname(__a), __b)); })(${a}, ${b})`,f_lines:([a])=>`(await Bun.file(${a}).text()).split("\\n")`,f_glob:([a])=>`await Array.fromAsync(new Bun.Glob(${a}).scan("."))`,make:([a])=>`await Bun.write(${a}, "")`,read_bytes:([a])=>`await Bun.file(${a}).bytes()`,write_bytes:([a,b])=>`await Bun.write(${a}, new Uint8Array(${b}))`,read_json:([a])=>`await Bun.file(${a}).json()`,write_json:([a,b])=>`await Bun.write(${a}, JSON.stringify(${b}, null, 2))`,read_csv:([a])=>csvParse(`await Bun.file(${a}).text()`),write_csv:([a,b])=>`await Bun.write(${a}, ${csvStringify(b)})`,dir_list:([a])=>`await (async()=>{const{readdir}=await import('node:fs/promises');const es=await readdir(${a},{withFileTypes:true});return es.filter(e=>e.isDirectory()).map(e=>e.name)})()`,dir_list_files:([a])=>`await (async()=>{const{readdir}=await import('node:fs/promises');const es=await readdir(${a},{withFileTypes:true});return es.filter(e=>e.isFile()).map(e=>e.name)})()`,path_combine:args=>`(await import('node:path')).join(${args.join(", ")})`,path_join:args=>`(await import('node:path')).join(${args.join(", ")})`,path_combine_q:args=>`(await import('node:path')).join(${args.join(", ")})`,path_base:([a])=>`(await import('node:path')).basename(${a})`,path_name:([a])=>`(await import('node:path')).basename(${a})`,path_dir:([a])=>`(await import('node:path')).dirname(${a})`,path_exists_q:([a])=>`await (async()=>{try{await(await import('node:fs/promises')).access(${a});return true}catch{return false}})()`,path_extension:([a])=>`(await import('node:path')).extname(${a})`,path_ext:([a])=>`(await import('node:path')).extname(${a})`,path_noextension:([a])=>`await (async(__p)=>{const{basename,extname}=await import('node:path');return basename(__p,extname(__p))})(${a})`,path_stem:([a])=>`await (async(__p)=>{const{basename,extname}=await import('node:path');return basename(__p,extname(__p))})(${a})`,path_absolute:([a])=>`(await import('node:path')).resolve(${a})`,path_abs:([a])=>`(await import('node:path')).resolve(${a})`,path_relative:([a,b])=>`(await import('node:path')).relative(${a},${b})`,now:()=>"new Date()",today:()=>"new Date(new Date().toDateString())",timestamp:()=>"new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15)",year:()=>"new Date().getFullYear()",month:()=>"(new Date().getMonth() + 1)",day:()=>"new Date().getDate()",date_parse:([a])=>`new Date(${a})`,date_format:([a,b])=>`((__d,__fmt)=>{if(!__fmt||__fmt==='medium')return __d.toLocaleDateString('es',{dateStyle:'medium'});if(__fmt==='iso'||__fmt==="'iso'"||__fmt==='"iso"')return __d.toISOString().slice(0,10);if(__fmt==='long')return __d.toLocaleDateString('es',{dateStyle:'long'});if(__fmt==='short')return __d.toLocaleDateString('es',{dateStyle:'short'});return __d.toLocaleDateString('es',{dateStyle:'medium'})})(${a},${b})`,date_add:([a,b])=>`new Date((${a}).getTime() + (${b}) * 86400000)`,date_diff:([a,b])=>`(((${b}).getTime() - (${a}).getTime()) / 86400000)`,date_before_q:([a,b])=>`((${a}) < (${b}))`,date_after_q:([a,b])=>`((${a}) > (${b}))`,http_get:([a])=>`(await fetch(${a}).then(r=>r.text()))`,http_post:([a,b])=>`(await ((__u, __b) => fetch(__u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: __b == null ? undefined : (typeof __b === 'string' ? __b : JSON.stringify(__b)) }).then(r => r.text()))(${a}, ${b}))`,http_head:([a])=>`(await fetch(${a},{method:'HEAD'}).then(r=>Object.fromEntries(r.headers.entries())))`,fetch_json:([a])=>`(await fetch(${a}).then(r=>r.json()))`,download:([a,b])=>`await (async (__u, __f) => { const __r = await fetch(__u); if (!__r.ok) throw new Error('download ' + __r.status + ': ' + __u); await Bun.write(__f, __r); })(${a}, ${b})`,dns_resolve:([a])=>`await (async()=>{const{promises:{resolve}}=await import('node:dns');return resolve(${a})})()`,port_open_q:([a,b])=>`await (async (__h, __p) => { try { const __net = await import('node:net'); return await new Promise((__res) => { const __s = __net.createConnection({ host: __h, port: __p }); __s.setTimeout(1000); __s.on('connect', () => { __s.destroy(); __res(true); }); __s.on('error', () => __res(false)); __s.on('timeout', () => { __s.destroy(); __res(false); }); }); } catch { return false; } })(${a}, ${b})`,ping_q:([a])=>`await (async (__h) => { try { const __w = process.platform === 'win32' ? ['-n', '1', '-w', '1000'] : process.platform === 'darwin' ? ['-c', '1', '-W', '1000'] : ['-c', '1', '-W', '1']; const __p = Bun.spawn(['ping', ...__w, String(__h)], { stdout: 'ignore', stderr: 'ignore' }); return (await __p.exited) === 0; } catch { return false; } })(${a})`,my_ip:()=>"(await fetch('https://api.ipify.org').then(r=>r.text()))",zip_create:([a,b])=>`await (async (__z, __src) => { const __q = (s) => String(s).replace(/'/g, "''"); const __sh = process.platform === 'win32' ? ['powershell', '-NoProfile', '-Command', "Compress-Archive -Path '" + __q(__src) + "' -DestinationPath '" + __q(__z) + "' -Force"] : ['zip', '-r', String(__z), String(__src)]; const __p = Bun.spawn(__sh, { stdout: 'pipe', stderr: 'pipe' }); const [__o, __e] = await Promise.all([new Response(__p.stdout).text(), new Response(__p.stderr).text()]); if ((await __p.exited) !== 0) throw new Error('zip_create failed: ' + (__e.trim() || __o.trim())); })(${a}, ${b})`,zip_extract:([a,b])=>`await (async (__z, __dst) => { const __q = (s) => String(s).replace(/'/g, "''"); const __sh = process.platform === 'win32' ? ['powershell', '-NoProfile', '-Command', "Expand-Archive -LiteralPath '" + __q(__z) + "' -DestinationPath '" + __q(__dst) + "' -Force"] : ['unzip', '-o', '-q', String(__z), '-d', String(__dst)]; const __p = Bun.spawn(__sh, { stdout: 'pipe', stderr: 'pipe' }); const [__o, __e] = await Promise.all([new Response(__p.stdout).text(), new Response(__p.stderr).text()]); if ((await __p.exited) !== 0) throw new Error('zip_extract failed: ' + (__e.trim() || __o.trim())); })(${a}, ${b})`,zip_list:([a])=>`await (async (__z) => { const __sh = process.platform === 'win32' ? ['tar', '-tf', String(__z)] : ['unzip', '-Z1', String(__z)]; const __p = Bun.spawn(__sh, { stdout: 'pipe', stderr: 'pipe' }); const [__o, __e] = await Promise.all([new Response(__p.stdout).text(), new Response(__p.stderr).text()]); if ((await __p.exited) !== 0) throw new Error('zip_list failed: ' + __e.trim()); return __o.split(/\\r?\\n/).filter(Boolean); })(${a})`,sha256:([a])=>`new Bun.CryptoHasher('sha256').update(${a}).digest('hex')`,sha1:([a])=>`new Bun.CryptoHasher('sha1').update(${a}).digest('hex')`,md5:([a])=>`new Bun.CryptoHasher('md5').update(${a}).digest('hex')`,base64_encode:([a])=>`Buffer.from(${a}).toString('base64')`,base64_decode:([a])=>`Buffer.from(${a},'base64').toString('utf8')`,run:([exe,args,stdin])=>runCode(exe,args,stdin),run_args:([exe,args,stdin])=>runCode(exe,args,stdin),mat_new:([r,c,fill])=>`((__r, __c) => Array.from({ length: __r }, () => Array.from({ length: __c }, () => ${fill??"0"})))(${r}, ${c})`,mat_get:([m,i,j])=>`(${m})[${i}][${j}]`,mat_set:([m,i,j,v])=>once([m,i,j,v],(M,I,J,V)=>`(${M}[${I}][${J}] = ${V}, ${M})`,[0]),mat_add:([a,b])=>`((__a, __b) => __a.map((__r, __i) => __r.map((__v, __j) => __v + __b[__i][__j])))(${a}, ${b})`,mat_sub:([a,b])=>`((__a, __b) => __a.map((__r, __i) => __r.map((__v, __j) => __v - __b[__i][__j])))(${a}, ${b})`,mat_mul:([a,b])=>`((__a, __b) => __a.map((__r) => __b[0].map((__c, __j) => __r.reduce((__s, __v, __k) => __s + __v * __b[__k][__j], 0))))(${a}, ${b})`,mat_scale:([m,k])=>`((__m, __k) => __m.map((__r) => __r.map((__v) => __v * __k)))(${m}, ${k})`,mat_t:([m])=>once([m],M=>`${M}[0].map((__c, __j) => ${M}.map((__r) => __r[__j]))`),mat_rows:([m])=>`${recv(m)}.length`,mat_cols:([m])=>`(${m})[0].length`,mat_eye:([n])=>`((__n) => Array.from({ length: __n }, (__x, __i) => Array.from({ length: __n }, (__y, __j) => (__i === __j ? 1 : 0))))(${n})`,mat_trace:([m])=>`${recv(m)}.reduce((s,r,i)=>s+r[i],0)`,mat_print:([m])=>`${recv(m)}.forEach(r=>console.log(r.join('\\t')))`,mat_eq:([a,b])=>`((__a, __b) => __a.every((__r, __i) => __r.every((__v, __j) => __v === __b[__i][__j])))(${a}, ${b})`,complex:([r,i])=>`({re:${r},im:${i}})`,cpow:([base,exp])=>`((__b,__e)=>{const r=Math.pow(Math.hypot(__b.re??__b,__b.im??0),__e);const t=Math.atan2(__b.im??0,__b.re??__b)*__e;return{re:Math.round(r*Math.cos(t)*1e14)/1e14,im:Math.round(r*Math.sin(t)*1e14)/1e14}})(${base},${exp})`,fmt_c:([c])=>`((__v)=>{if(typeof __v==="object"&&__v!==null&&"re" in __v){const re=Math.round(__v.re*1e10)/1e10;const im=Math.round(__v.im*1e10)/1e10;return(re+" + "+im+"i").replace("+ -","- ")}return String(__v)})(${c})`,conj:([c])=>once([c],C2=>`({re: ${C2}.re, im: -${C2}.im})`),phase:([c])=>once([c],C2=>`Math.atan2(${C2}.im, ${C2}.re)`),magnitude:([c])=>once([c],C2=>`Math.hypot(${C2}.re, ${C2}.im)`),is_prime:([a])=>`((__n)=>{if(__n<=1)return false;if(__n<=3)return true;if(__n%2===0||__n%3===0)return false;for(let i=5;i*i<=__n;i+=6)if(__n%i===0||__n%(i+2)===0)return false;return true})(${a})`,to_json:([a])=>`JSON.stringify(${a})`,from_json:([a])=>`JSON.parse(${a})`,json_parse:([a])=>`JSON.parse(${a})`,to_csv:([a])=>csvStringify(a),from_csv:([a])=>csvParse(a),range:args=>{let from=args.length>1?args[0]:"0",to=args.length>1?args[1]:args[0],step=args.length>2?args[2]:"1";if(/^-?\d+$/.test(from)&&/^-?\d+$/.test(to)&&/^-?\d+$/.test(step)&&Number(step)!==0){let f=Number(from),t=Number(to),st=Number(step),n=Math.max(0,Math.ceil((t-f)/st))||0;if(n<=5e6)return n===0?"[]":`Array.from({ length: ${n} }, (_, i) => ${f} + i${st===1?"":" * "+st})`}return`((__f, __t, __s) => {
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
})(${from}, ${to}, ${step})`},rand:args=>{if(args.length>1){let[min,max]=args;return once([min,max],(A2,B)=>`(Math.floor(Math.random() * ((${B}) - (${A2}) + 1)) + (${A2}))`)}let[a]=args;return a?`Math.floor(Math.random() * ${a})`:"Math.random()"},sleep:([a])=>`(await Bun.sleep(${a}))`,exitp:([a])=>`process.exit(${a??"0"})`,env:([a])=>`(process.env[${a}] ?? "")`,exec:([a])=>shellCode(a),whoami:()=>"(process.env.USER ?? process.env.USERNAME ?? '')",hostname:()=>"await (async()=>{const{hostname}=await import('node:os');return hostname()})()",sorted:args=>`[...[${args.join(",")}]].sort((a,b)=>a<b?-1:a>b?1:0)`,hour:()=>"new Date().getHours()",minute:()=>"new Date().getMinutes()",second:()=>"new Date().getSeconds()",time:()=>"new Date().toTimeString().slice(0,8)",date:()=>"new Date().toLocaleDateString('es')",PI:()=>"Math.PI",E:()=>"Math.E",TAU:()=>"(Math.PI * 2)",INF:()=>"Infinity",NAN:()=>"NaN",max:args=>args.length===1?extremum(`[].concat(${args[0]})`,">","-Infinity"):`Math.max(${args.join(", ")})`,min:args=>args.length===1?extremum(`[].concat(${args[0]})`,"<","Infinity"):`Math.min(${args.join(", ")})`,run_lines:([exe,args])=>`${runCode(exe,args)}.lines`,ps_start:([a])=>`Bun.spawn(((__c) => Array.isArray(__c) ? __c : [__c])(${a}), { detached: true, stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' })`,ps_wait:([a])=>`await (async (__x) => { if (__x && typeof __x === 'object' && 'exited' in __x) { await __x.exited; return; } const __pid = Number(__x); while (true) { try { process.kill(__pid, 0); } catch { return; } await Bun.sleep(100); } })(${a})`,ps_output:([a])=>shellCode(a),ps_exists_q:([a])=>`await (async (__n) => { __n = String(__n); const __read = async (cmd) => { const __p = Bun.spawn(cmd, { stdout: 'pipe', stderr: 'ignore' }); const __o = await new Response(__p.stdout).text(); return [await __p.exited, __o]; }; try { if (process.platform === 'win32') { if (!/\\.\\w+$/.test(__n)) __n += '.exe'; const [, __o] = await __read(['tasklist', '/FI', 'IMAGENAME eq ' + __n, '/NH']); return __o.toLowerCase().includes(__n.toLowerCase()); } const [__c] = await __read(['pgrep', '-x', __n]); return __c === 0; } catch { try { const [, __o] = await __read(['ps', '-A', '-o', 'comm=']); return __o.split('\\n').some((l) => l.trim().split('/').pop() === __n); } catch { return false; } } })(${a})`,ps_list:()=>"await (async () => { const __p = Bun.spawn(process.platform === 'win32' ? ['tasklist'] : ['ps', 'aux'], { stdout: 'pipe', stderr: 'ignore' }); const __o = await new Response(__p.stdout).text(); await __p.exited; return __o.trim(); })()",ps_kill:([a])=>`await (async (__n) => { __n = String(__n); try { if (process.platform === 'win32') { if (!/\\.\\w+$/.test(__n)) __n += '.exe'; await Bun.spawn(['taskkill', '/F', '/IM', __n], { stdout: 'ignore', stderr: 'ignore' }).exited; } else await Bun.spawn(['pkill', '-x', __n], { stdout: 'ignore', stderr: 'ignore' }).exited; } catch {} })(${a})`,service_q:([a])=>`await (async (__n) => { try { if (process.platform === 'win32') { const __p = Bun.spawn(['sc', 'query', String(__n)], { stdout: 'pipe', stderr: 'ignore' }); const __o = await new Response(__p.stdout).text(); await __p.exited; return /RUNNING/.test(__o); } return (await Bun.spawn(['systemctl', 'is-active', '--quiet', String(__n)], { stdout: 'ignore', stderr: 'ignore' }).exited) === 0; } catch { return false; } })(${a})`,"spk.server":([p,h])=>`Bun.serve({ port: ${p}, hostname: '0.0.0.0', idleTimeout: 0, async fetch(__req) { const __r = await (${h??'(() => "")'})(__req); return __r instanceof Response ? __r : new Response(__r == null ? '' : (typeof __r === 'object' ? JSON.stringify(__r) : String(__r))); } }), console.log('spk.server corriendo en http://localhost:' + ${p} + '/')`,"spk.respond":([b,h])=>`new Response(${b??"''"}, { headers: ${h??"{}"} })`,fetch:([a,o])=>`(await fetch(${a}, ${o??"{ headers: { 'User-Agent': 'Spork/1.0 (https://github.com/uno_u_dos)' } }"}))`,"spk.read":([a])=>`await Bun.file(${a}).text()`,"spk.write":([a,b])=>`await Bun.write(${a}, ${b})`,"spk.append":appendCode,"spk.spawn":([a,b])=>`Bun.spawn([${a}, ...(${b??"[]"})], { stdout: 'inherit', stderr: 'inherit' })`,"spk.env":([a])=>`(process.env[${a}] ?? null)`,"spk.args":()=>"process.argv.slice(2)","spk.exit":([a])=>`process.exit(${a??"0"})`,"spk.sleep":([a])=>`await Bun.sleep(${a??"0"})`},PRELUDE_MAPPING=harden(BASE_MAPPING),SHARED_OVERRIDES={puts:args=>`console.log(${args.join(", ")})`,print:args=>`console.log(${args.join(", ")})`,printn:args=>`console.log(${args.join(", ")})`,p:args=>`console.log(${args.join(", ")})`,times:([n,fn])=>`((__n, __f) => { for (let __i = 0; __i < __n; __i++) __f(__i); })(Number(${n}), ${fn})`,fetch_encoding:([url,enc])=>`(await (async () => {
    const _r = await fetch(${url});
    if (!_r.ok) throw new Error('fetch ' + _r.status + ': ' + _r.url);
    const _b = await _r.arrayBuffer();
    const _ct = _r.headers.get('content-type') || '';
    const _m  = _ct.match(/charset=([^;]+)/i);
    const _e  = _m ? _m[1].trim() : String(${enc??'"ISO-8859-1"'}).replace(/^["]|["]$/g,'');
    return new TextDecoder(_e).decode(_b);
  })())`,fetch_auto:([url])=>`(await (async () => {
    const _r = await fetch(${url});
    if (!_r.ok) throw new Error('fetch ' + _r.status + ': ' + _r.url);
    const _b = await _r.arrayBuffer();
    const _ct = _r.headers.get('content-type') || '';
    const _m  = _ct.match(/charset=([^;]+)/i);
    return new TextDecoder(_m ? _m[1].trim() : 'UTF-8').decode(_b);
  })())`,fetch_all:([urls])=>`(await Promise.all((${urls}).map(u => fetch(u).then(r => { if (!r.ok) throw new Error('fetch ' + r.status + ': ' + u); return r.text(); }))))`,fetch_all_json:([urls])=>`(await Promise.all((${urls}).map(u => fetch(u).then(r => { if (!r.ok) throw new Error('fetch ' + r.status + ': ' + u); return r.json(); }))))`,fetch_all_encoding:([urls,enc])=>`(await Promise.all((${urls}).map(async u => {
    const _r = await fetch(u);
    if (!_r.ok) throw new Error('fetch ' + _r.status + ': ' + u);
    const _b = await _r.arrayBuffer();
    const _ct = _r.headers.get('content-type') || '';
    const _m  = _ct.match(/charset=([^;]+)/i);
    const _e  = _m ? _m[1].trim() : String(${enc??'"ISO-8859-1"'}).replace(/^["]|["]$/g,'');
    return new TextDecoder(_e).decode(_b);
  })))`},BUN_OVERRIDES={http_get:([url,hdrs])=>`(await (async()=>{const __r=await fetch(${url}${hdrs?",{headers:"+hdrs+"}":""});if(!__r.ok)throw new Error('http_get '+__r.status+': '+await __r.text().catch(()=>''));return __r.text();})())`,from_json:([a])=>`(JSON.parse(${a}))`,spawn:([cmdArr])=>`(Bun.spawn(${cmdArr}, { stdin: 'inherit', stdout: 'inherit', stderr: 'inherit' }))`,exited:([obj])=>`(${obj}.exitCode !== null)`,spkui_bridge_start:([port])=>`((__p) => { const __q = (globalThis.__spkuiQ ??= []); const __c = (globalThis.__spkuiC ??= new Set()); const __enc = new TextEncoder(); const __cors = { 'Access-Control-Allow-Origin': '*' };
    globalThis.__spkuiSrv = Bun.serve({ port: Number(__p), hostname: '0.0.0.0', idleTimeout: 0, async fetch(req) {
      const u = new URL(req.url);
      if (req.method === 'GET' && u.pathname === '/events') { let ctl; return new Response(new ReadableStream({ start(c) { ctl = c; __c.add(c); c.enqueue(__enc.encode(': ok\\n\\n')); }, cancel() { __c.delete(ctl); } }), { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', ...__cors } }); }
      if (req.method === 'GET' && u.pathname.startsWith('/cb/')) { __q.push({ kind: 'cb', id: u.pathname.slice(4) }); return new Response('ok', { headers: __cors }); }
      if (req.method === 'POST' && u.pathname.startsWith('/event/')) { __q.push({ kind: 'event', name: u.pathname.slice(7), body: await req.text() }); return new Response('ok', { headers: __cors }); }
      if (u.pathname === '/favicon.ico') return new Response('', { status: 204 });
      return new Response('Not found', { status: 404 });
    } }); globalThis.__spkuiSrv.unref(); return null; })(${port})`,spkui_bridge_poll:()=>"((globalThis.__spkuiQ ??= []).shift() ?? null)",spkui_bridge_push_sse:([text])=>`((__t) => { const __e = new TextEncoder().encode(String(__t)); const __c = (globalThis.__spkuiC ??= new Set()); for (const c of [...__c]) { try { c.enqueue(__e); } catch { __c.delete(c); } } return null; })(${text})`,sleep:([a])=>`(await Bun.sleep(${a}))`,require:([m])=>`(require(${m}))`,import_:([m])=>`(await import(${m}))`},JS_MAPPING=harden({...BASE_MAPPING,...SHARED_OVERRIDES,...BUN_OVERRIDES});var norm=p=>{let abs=p.startsWith("/"),out=[];for(let s of p.split("/"))!s||s==="."||(s===".."?out.length&&out[out.length-1]!==".."?out.pop():abs||out.push(".."):out.push(s));return(abs?"/":"")+out.join("/")||(abs?"/":".")},px=()=>peekHost()?.path,resolve=(...ps)=>{if(px())return px().resolve(...ps);let r="";for(let i=ps.length-1;i>=0&&!r.startsWith("/");i--)ps[i]&&(r=ps[i]+(r?"/"+r:""));return r.startsWith("/")||(r=hostCwd()+"/"+r),norm(r)},join=(...ps)=>px()?px().join(...ps):norm(ps.filter(Boolean).join("/")),dirname=p=>{if(px())return px().dirname(p);let n=norm(p),i=n.lastIndexOf("/");return i<0?".":i===0?"/":n.slice(0,i)},basename=(p,ext)=>{if(px())return px().basename(p,ext);let b=p.replace(/\/+$/,"").split("/").pop()??"";return ext&&b.endsWith(ext)&&b!==ext&&(b=b.slice(0,-ext.length)),b};var WEB_RUNTIME=String.raw`const __spkWeb = (() => {
  const mem = new Map(), F = 'spk:file:';
  const st = {
    get: k => { try { return localStorage.getItem(k); } catch { return mem.has(k) ? mem.get(k) : null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { mem.set(k, v); } },
    del: k => { try { localStorage.removeItem(k); } catch { mem.delete(k); } },
  };
  const str = x => typeof x === 'string' ? x : (x !== null && typeof x === 'object'
    ? (() => { try { return JSON.stringify(x, (_, v) => typeof v === 'bigint' ? String(v) : v); } catch { return String(x); } })() : String(x));
  const out = () => document.getElementById('spork-console');
  let active = null, activeP = null;                                   // campo de input() abierto: el texto nuevo se inserta antes
  const show = s => { const e = out(); if (!e) return; const t = document.createTextNode(s);
    active && active.parentNode === e ? e.insertBefore(t, activeP || active) : e.append(t); e.scrollTop = e.scrollHeight; };
  let line = '';
  const W = {
    print: (...a) => { const v = a.map(x => typeof x === 'bigint' ? String(x) : x); if (line) { console.log(line + v.map(str).join(' ')); line = ''; } else console.log(...v); show(a.map(str).join(' ') + '\n'); },
    write: s => { s = String(s); show(s); line += s; const i = line.lastIndexOf('\n'); if (i >= 0) { console.log(line.slice(0, i)); line = line.slice(i + 1); } },
    err: s => { console.error(s); show(String(s) + '\n'); },
    fail: e => { console.error(e); show(String((e && e.stack) || e) + '\n'); },
    clear: () => { const e = out(); if (e) e.textContent = ''; line = ''; console.clear(); },
    // input(): un campo de texto en la consola de la página (o en una barra inferior si no hay consola); Enter lo envía
    input: p => new Promise(res => {
      p = p == null ? '' : String(p);
      const e = out(), inp = document.createElement('input'); let bar = null;
      inp.type = 'text'; inp.autocomplete = 'off'; inp.spellcheck = false;
      inp.style.cssText = 'background:transparent;border:0;outline:0;color:inherit;font:inherit;padding:0;margin:0;width:60%;caret-color:currentColor';
      if (e) { const pt = document.createTextNode(p); e.append(pt); activeP = pt; e.append(inp); e.onclick = () => inp.focus(); e.scrollTop = e.scrollHeight; }
      else { bar = document.createElement('label'); bar.style.cssText = 'position:fixed;left:0;right:0;bottom:0;padding:8px 12px;background:#111;color:#eee;font:14px ui-monospace,Consolas,monospace;z-index:99999';
        bar.append(p + ' ', inp); document.body.append(bar); }
      active = inp; inp.focus();
      inp.addEventListener('keydown', ev => { if (ev.key !== 'Enter') return; ev.preventDefault();
        const v = inp.value; active = null; activeP = null; inp.remove(); if (bar) bar.remove(); if (e) { e.onclick = null; show(v + '\n'); }
        console.log(p + v); res(v); });
    }),
    exit: c => { throw new Error('exit(' + (c == null ? 0 : c) + ')'); },
    nope: n => { throw new Error(n + '() no existe en el navegador'); },
    fread: p => { const v = st.get(F + p); if (v === null) throw new Error('f_read: no existe ' + p); return v; },
    fwrite: (p, v) => { st.set(F + p, str(v)); },
    fappend: (p, v) => { st.set(F + p, (st.get(F + p) ?? '') + String(v)); },
    fhas: p => st.get(F + p) !== null,
    fdel: p => { st.del(F + p); },
    save: (name, data) => { const b = data instanceof Blob ? data : new Blob([data]); const a = document.createElement('a');
      a.href = URL.createObjectURL(b); a.download = String(name).split('/').pop(); document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000); },
    download: async (u, name) => { const r = await fetch(u); if (!r.ok) throw new Error('download ' + r.status + ': ' + u); W.save(name, await r.blob()); },
    hash: async (alg, s) => Array.from(new Uint8Array(await crypto.subtle.digest(alg, new TextEncoder().encode(String(s))))).map(b => b.toString(16).padStart(2, '0')).join(''),
    b64e: s => { let r = ''; new TextEncoder().encode(String(s)).forEach(x => { r += String.fromCharCode(x); }); return btoa(r); },
    b64d: s => new TextDecoder().decode(Uint8Array.from(atob(String(s)), c => c.charCodeAt(0))),
    // worker("x.htx"): Web Worker compilado a assets/x.worker.js. w.send(x) / w.on_message(fn) / w.close(). Lo que el worker imprime sale aquí.
    worker: p => {
      if (/\.wasm$/i.test(String(p))) return W.wasm(p);
      const url = /\.js$/i.test(String(p)) ? String(p) : 'assets/' + String(p).split(/[\\/]/).pop().replace(/\.(htx|htv|spk)$/i, '') + '.worker.js';
      const w = new Worker(url), o = { _h: null, raw: w, send: x => { w.postMessage(x); return o; }, on_message: f => { o._h = f; return o; }, close: () => { w.terminate(); } };
      w.onmessage = e => { const m = e.data;
        if (!m || typeof m !== 'object' || !('t' in m)) { o._h && o._h(m); return; }
        if (m.t === 'msg') { o._h && o._h(m.d); } else if (m.t === 'out') W.print(m.s); else if (m.t === 'w') W.write(m.s);
        else if (m.t === 'err' || m.t === 'fail') W.err(m.s); else if (m.t === 'clear') W.clear(); };
      w.onerror = e => { W.err('worker ' + url + ': ' + (e.message || 'no se pudo cargar')); };
      return o;
    },
    // proc("assets/x.exe" | "x.py"): proceso hijo; habla por líneas. p.send(x) (texto tal cual; lo demás, JSON), p.on_message(fn(m)) por cada línea de stdout
    // (JSON si lo es), p.on_exit(fn(codigo)), p.close(). stderr sale como error. En spkui lo lanza el propio spkui (nativo, sin Bun); si no, el backend (bun).
    proc: p => {
      const nat = window.__spkui && window.__spkui.invoke;
      const T = nat ? {
        open: f => window.__spkui.invoke('procOpen', { path: f }), send: (id, l) => window.__spkui.invoke('procSend', { id: id, line: l }), close: id => window.__spkui.invoke('procClose', { id: id }),
        on: h => addEventListener('message', e => { const d = e.data; if (d && d.__spkui_proc) h({ pid: d.__spkui_proc, k: d.k, line: d.line, code: d.code }); }),
      } : {
        open: f => $backend.spk_proc_open(f), send: (id, l) => $backend.spk_proc_send(id, l), close: id => $backend.spk_proc_close(id),
        on: h => { (window.__bkEv = window.__bkEv || []).push(m => { if (m.ev === 'proc') h(m); }); },
      };
      const o = { _h: null, _x: null, pid: 0, send: x => { q.then(() => T.send(o.pid, typeof x === 'string' ? x : JSON.stringify(x))); return o; },
        on_message: f => { o._h = f; return o; }, on_exit: f => { o._x = f; return o; }, close: () => { q.then(() => T.close(o.pid)); } };
      const rf = () => { try { if (typeof Spork !== 'undefined' && Spork.refresh) Spork.refresh(); } catch {} };   // en apps con estado: repinta tras cada mensaje
      const ev = m => { if (m.pid !== o.pid) return;
        if (m.k === 'out') { let v = m.line; try { v = JSON.parse(m.line); } catch {} o._h && o._h(v); rf(); }
        else if (m.k === 'err') W.err(m.line); else if (m.k === 'exit') { o._x && o._x(m.code); rf(); } };
      const early = [];   // empujes que lleguen antes de conocer el pid
      T.on(m => { o.pid ? ev(m) : early.push(m); });
      const q = T.open(String(p)).then(id => { o.pid = id; early.splice(0).forEach(ev); }, e => { W.err(String(e && e.message || e)); throw e; });
      return o;
    },
    // serial("COM3", 9600): puerto serie (USB, Bluetooth SPP emparejado en Windows; en Android USB y Bluetooth, ver serial_ports()). Solo dentro de spkui.
    // s.send(x) escribe una línea (x en texto tal cual; lo demás, JSON), s.write(x) escribe sin salto de línea, s.on_message(fn(linea)) por cada línea recibida
    // (JSON si lo es), s.on_close(fn), s.close(). Los errores salen como error de la página.
    serial: (port, baud) => {
      if (!(window.__spkui && window.__spkui.invoke)) throw new Error('serial(): solo funciona dentro de spkui');
      const inv = (c, a) => window.__spkui.invoke(c, a);
      const o = { _h: null, _x: null, id: 0,
        send: x => { q.then(() => inv('serialWrite', { id: o.id, line: typeof x === 'string' ? x : JSON.stringify(x) })); return o; },
        write: x => { q.then(() => inv('serialWrite', { id: o.id, line: String(x), nl: false })); return o; },
        on_message: f => { o._h = f; return o; }, on_close: f => { o._x = f; return o; }, close: () => { q.then(() => inv('serialClose', { id: o.id })); } };
      const rf = () => { try { if (typeof Spork !== 'undefined' && Spork.refresh) Spork.refresh(); } catch {} };
      const ev = d => { if (d.__spkui_serial !== o.id) return;
        if (d.k === 'data') { let v = d.line; try { v = JSON.parse(d.line); } catch {} o._h && o._h(v); rf(); }
        else if (d.k === 'err') W.err(d.line); else if (d.k === 'close') { o._x && o._x(); rf(); } };
      const early = [];
      addEventListener('message', e => { const d = e.data; if (d && d.__spkui_serial) { o.id ? ev(d) : early.push(d); } });
      const q = inv('serialOpen', { port: String(port), baud: Number(baud) || 9600 }).then(id => { o.id = id; early.splice(0).forEach(ev); }, e => { W.err(String(e && e.message || e)); throw e; });
      return o;
    },
    // pool("x.htx", n): n workers del mismo archivo (n por defecto = núcleos, máx. 16). p.send(m) reparte por turnos, p.send_to(i, m) elige uno,
    // p.broadcast(m) manda a todos, p.on_message(fn(r, i)) recibe de cualquiera (i = nº de worker), p.size, p.close().
    pool: (p, n) => {
      if (/\.wasm$/i.test(String(p))) throw new Error('pool(): solo para workers de Spork (.htx); para wasm usa worker("x.wasm")');
      const k = Math.max(1, Math.min(16, Math.floor(Number(n) || navigator.hardwareConcurrency || 4)));
      const ws = Array.from({ length: k }, () => W.worker(p));
      let rr = 0;
      const P = { size: k, workers: ws,
        send: m => { ws[rr++ % k].send(m); return P; },
        send_to: (i, m) => { if (!ws[i]) throw new Error('pool: no existe el worker ' + i + ' (hay ' + k + ')'); ws[i].send(m); return P; },
        broadcast: m => { ws.forEach(w => w.send(m)); return P; },
        on_message: f => { ws.forEach((w, i) => w.on_message(r => f(r, i))); return P; },
        close: () => { ws.forEach(w => w.close()); } };
      return P;
    },
    // worker("x.wasm"): un worker genérico (assets/spork.wasm.worker.js) carga x.wasm y x.wasm.json (los genera «spork compile wasmc»).
    // await w.call("suma", 2, 3) llama a la función exportada y devuelve una promesa; i64 → Number, str → string, float_array → Float64Array.
    wasm: p => {
      const base = new URL(String(p), location.href).href, w = new Worker('assets/spork.wasm.worker.js'), pend = new Map();
      let seq = 0;
      const ready = new Promise((ok, no) => { pend.set(0, { ok, no }); });
      ready.catch(() => {});
      w.onmessage = e => { const m = e.data, q = pend.get(m.id); if (!q) return; pend.delete(m.id); m.error ? q.no(new Error(m.error)) : q.ok(m.result); };
      w.onerror = e => { const er = new Error('wasm ' + base + ': ' + (e.message || 'no se pudo cargar el worker')); pend.forEach(q => q.no(er)); pend.clear(); };
      w.postMessage({ id: 0, init: { wasm: base, manifest: base + '.json' } });
      return { __wasm: true, raw: w, ready: () => ready, close: () => { w.terminate(); },
        call: (fn, ...args) => ready.then(() => new Promise((ok, no) => { const id = ++seq; pend.set(id, { ok, no }); w.postMessage({ id, fn: String(fn), args }); })) };
    },
    // call(f, args…) del prelude: f(args…); si f es un worker de wasm, f.call(fn, args…)
    call: (f, ...a) => (f && f.__wasm) ? f.call(...a) : f(...a),
    send: () => W.nope('send'), onMessage: () => W.nope('on_message'),   // solo existen dentro de un #@worker
  };
  return W;
})();
`,lastSeg=a=>`String(${a}).split("/").pop()`,SPKUI_URL="((__x) => /^https?:/i.test(__x) ? ((window.SporkBridge || window.__spkProxy) ? '/proxy?url=' + encodeURIComponent(__x) : window.__spkui ? 'spk://proxy/' + encodeURIComponent(__x) : __x) : __x)",WEB_OVERRIDES={http_get:([url,hdrs])=>`(await (async (__u) => { if (window.SporkBridge) { const __b = String(window.SporkBridge.httpGet(__u)); if (__b.startsWith('__ERR__:')) throw new Error(__b.slice(8)); return __b; } const __r = await fetch(/^https?:/i.test(__u) ? (window.__spkProxy ? '/proxy?url=' + encodeURIComponent(__u) : window.__spkui ? 'spk://proxy/' + encodeURIComponent(__u) : __u) : __u${hdrs?", { headers: "+hdrs+" }":""}); if (!__r.ok) throw new Error('http_get ' + __r.status); return __r.text(); })(String(${url})))`,fetch_json:([a])=>`(await fetch(${SPKUI_URL}(${a})).then(r=>r.json()))`,fetch_encoding:([url,enc])=>`(await (async (__u) => {
    const _r = await fetch(${SPKUI_URL}(__u));
    const _b = await _r.arrayBuffer();
    const _m = (_r.headers.get('content-type') || '').match(/charset=([^;]+)/i);
    return new TextDecoder(_m ? _m[1].trim() : String(${enc??'"ISO-8859-1"'}).replace(/^["]|["]$/g,'')).decode(_b);
  })(${url}))`,fetch_auto:([url])=>`(await (async (__u) => {
    const _r = await fetch(${SPKUI_URL}(__u));
    const _b = await _r.arrayBuffer();
    const _m = (_r.headers.get('content-type') || '').match(/charset=([^;]+)/i);
    return new TextDecoder(_m ? _m[1].trim() : 'UTF-8').decode(_b);
  })(${url}))`,fetch_all:([urls])=>`(await Promise.all((${urls}).map(u => fetch(${SPKUI_URL}(u)).then(r=>r.text()))))`,fetch_all_json:([urls])=>`(await Promise.all((${urls}).map(u => fetch(${SPKUI_URL}(u)).then(r=>r.json()))))`,fetch_all_encoding:([urls,enc])=>`(await Promise.all((${urls}).map(async u => {
    const _r = await fetch(${SPKUI_URL}(u));
    const _b = await _r.arrayBuffer();
    const _m = (_r.headers.get('content-type') || '').match(/charset=([^;]+)/i);
    return new TextDecoder(_m ? _m[1].trim() : String(${enc??'"ISO-8859-1"'}).replace(/^["]|["]$/g,'')).decode(_b);
  })))`,print:a=>`__spkWeb.print(${a.join(", ")})`,puts:a=>`__spkWeb.print(${a.join(", ")})`,printn:a=>`__spkWeb.print(${a.join(", ")})`,p:a=>`__spkWeb.print(${a.join(", ")})`,pp:([a])=>`__spkWeb.print(JSON.stringify(${a}, null, 2))`,write:a=>`__spkWeb.write(${a.length?a.map(x=>`String(${x})`).join(" + "):'""'})`,write_:a=>`__spkWeb.write(${a.length?a.map(x=>`String(${x})`).join(" + "):'""'})`,print_err:([a])=>`__spkWeb.err(${a})`,input:([p])=>`(await __spkWeb.input(${p??'""'}))`,cls:()=>"__spkWeb.clear()",clear:()=>"__spkWeb.clear()",sleep:([a])=>`(await new Promise((__r) => setTimeout(__r, Number(${a}))))`,"spk.sleep":([a])=>`(await new Promise((__r) => setTimeout(__r, Number(${a??"0"}))))`,exitp:([a])=>`__spkWeb.exit(${a??"0"})`,"spk.exit":([a])=>`__spkWeb.exit(${a??"0"})`,env:()=>'""',"spk.env":()=>"null",whoami:()=>'""',hostname:()=>"location.hostname",platform:()=>'"web"',pwd:()=>"location.pathname",script_dir:()=>'location.href.replace(/[^/]*$/, "")',"spk.args":()=>"Array.from(new URLSearchParams(location.search).values())",f_read:([a])=>`__spkWeb.fread(${a})`,"spk.read":([a])=>`__spkWeb.fread(${a})`,f_write:([a,b])=>`__spkWeb.fwrite(${a}, ${b})`,"spk.write":([a,b])=>`__spkWeb.fwrite(${a}, ${b})`,f_append:([a,b])=>`__spkWeb.fappend(${a}, ${b})`,"spk.append":([a,b])=>`__spkWeb.fappend(${a}, ${b})`,f_exists_q:([a])=>`__spkWeb.fhas(${a})`,file_exists_q:([a])=>`__spkWeb.fhas(${a})`,path_exists_q:([a])=>`__spkWeb.fhas(${a})`,f_delete:([a])=>`__spkWeb.fdel(${a})`,f_lines:([a])=>`__spkWeb.fread(${a}).split("\\n")`,make:([a])=>`__spkWeb.fwrite(${a}, "")`,read_json:([a])=>`JSON.parse(__spkWeb.fread(${a}))`,write_json:([a,b])=>`__spkWeb.fwrite(${a}, JSON.stringify(${b}, null, 2))`,read_csv:([a])=>csvParse(`__spkWeb.fread(${a})`),write_csv:([a,b])=>`__spkWeb.fwrite(${a}, ${csvStringify(b)})`,download:([a,b])=>`(await __spkWeb.download(${a}, ${b}))`,sha256:([a])=>`(await __spkWeb.hash("SHA-256", ${a}))`,sha1:([a])=>`(await __spkWeb.hash("SHA-1", ${a}))`,base64_encode:([a])=>`__spkWeb.b64e(${a})`,base64_decode:([a])=>`__spkWeb.b64d(${a})`,path_join:a=>`[${a.join(", ")}].join("/").replace(/\\/+/g, "/")`,path_combine:a=>`[${a.join(", ")}].join("/").replace(/\\/+/g, "/")`,path_base:([a])=>lastSeg(a),path_name:([a])=>lastSeg(a),path_dir:([a])=>`(String(${a}).split("/").slice(0, -1).join("/") || ".")`,path_ext:([a])=>`((__p) => { const __m = /\\.[^./]*$/.exec(__p); return __m ? __m[0] : ""; })(String(${a}))`,path_extension:([a])=>`((__p) => { const __m = /\\.[^./]*$/.exec(__p); return __m ? __m[0] : ""; })(String(${a}))`,path_stem:([a])=>`${lastSeg(a)}.replace(/\\.[^.]*$/, "")`,path_noextension:([a])=>`${lastSeg(a)}.replace(/\\.[^.]*$/, "")`,import_:([m])=>`(await import(${m}))`,worker:([a])=>`__spkWeb.worker(${a})`,proc:([a])=>`__spkWeb.proc(${a})`,serial:([p,b])=>`__spkWeb.serial(${p}${b!==void 0?", "+b:""})`,serial_ports:([scan])=>`(await window.__spkui.invoke('serialList', ${scan!==void 0?"{ scan: "+scan+" }":"{}"}))`,pool:([a,n])=>`__spkWeb.pool(${a}${n!==void 0?", "+n:""})`,send:a=>a.length>=2?`${a[0]}.send(${a[1]})`:`__spkWeb.send(${a[0]})`,on_message:a=>a.length>=2?`${a[0]}.on_message(${a[1]})`:`__spkWeb.onMessage(${a[0]})`,cores:()=>"(navigator.hardwareConcurrency || 4)",call:([a,...r])=>`__spkWeb.call(${a}${r.length?", "+r.join(", "):""})`},HOST_ONLY=/\b(?:Bun|process|Buffer)\b|node:|\brequire\(|import\.meta/,merged={...BASE_MAPPING,...SHARED_OVERRIDES,...WEB_OVERRIDES},WEB_UNSUPPORTED=new Set;for(let[name,fn]of Object.entries(merged)){if(name in WEB_OVERRIDES)continue;let probe="";try{probe=fn(["_","_","_"])}catch{try{probe=fn([])}catch{continue}}HOST_ONLY.test(probe)&&(WEB_UNSUPPORTED.add(name),merged[name]=()=>`__spkWeb.nope(${JSON.stringify(name)})`)}var WEB_MAPPING=harden(merged);function dedentPython(code){let lines=code.split(`
`),ne=lines.filter(l=>l.trim());if(!ne.length)return"";let min=Math.min(...ne.map(l=>l.match(/^\s*/)[0].length));return lines.map(l=>l.slice(min)).join(`
`).trim()}function detectUsedVars(code,globals){let words=new Set(code.match(/\b[a-zA-Z_]\w*\b/g)??[]);return[...globals].filter(v=>words.has(v))}function detectPyAssignedVars(code){let out=new Set;for(let m of code.matchAll(/^([a-zA-Z_]\w*)\s*=/gm))m[1].startsWith("_")||out.add(m[1]);return[...out]}var PRELUDE=`import json as __json, sys as __sys, io as __io, os as __os
__sys.stdout = __io.TextIOWrapper(__sys.stdout.buffer, encoding='utf-8')
__sys.stderr = __io.TextIOWrapper(__sys.stderr.buffer, encoding='utf-8')
__in = __json.loads(__os.environ.get('SPORK_IN') or '{}')
def __default(o):
    return o.tolist() if hasattr(o, 'tolist') else str(o)
`;function buildPythonWrapper(userCode,inputVars,outputVars){let code=dedentPython(userCode),reads=inputVars.map(v=>`${v} = __in.get(${JSON.stringify(v)})`).join(`
`),def=code.match(/^def\s+(\w+)\s*\(([^)]*)\)/m),body,out;if(def){let params=def[2].split(",").map(p=>p.trim().split(":")[0].trim().split("=")[0].trim()).filter(Boolean);body=`${code}

__result__ = ${def[1]}(${params.map(p=>`__in.get(${JSON.stringify(p)})`).join(", ")})`,out='{"__result__": __result__}'}else{body=code;let exp=outputVars?.length?outputVars:[...new Set([...inputVars,...detectPyAssignedVars(code)])];out=exp.length?`{k: v for k, v in [${exp.map(v=>`(${JSON.stringify(v)}, globals().get(${JSON.stringify(v)}))`).join(", ")}]}`:"{k: v for k, v in globals().items() if not k.startswith('_') and isinstance(v, (str, int, float, bool, list, dict, type(None)))}"}return[PRELUDE,reads,"",body,"",`open(__os.environ['SPORK_OUT'], 'w', encoding='utf-8').write(__json.dumps(${out}, default=__default))`].filter(s=>s!==void 0).join(`
`)}function pythonCmd(){if(typeof Bun>"u"||typeof process>"u")return[];let ok=c=>{try{return Bun.spawnSync([...c,"--version"],{stdout:"pipe",stderr:"pipe"}).exitCode===0}catch{return!1}},uvLocal=process.platform==="win32"?(Bun.env.APPDATA??"")+"\\spork\\uv.exe":(Bun.env.HOME??"")+"/.spork/uv";for(let c of[[uvLocal],["uv"],["python3"],["python"],["py"]])if(ok(c))return c[0].includes("uv")?[...c,"run","--no-project","python"]:c;return[]}function checkPythonSyntax(userCode,closingLine=0){let cmd=pythonCmd();if(!cmd.length)return null;let chk=`import ast,sys
try:
    ast.parse(sys.stdin.read())
except SyntaxError as e:
    sys.stderr.write('SyntaxError: '+e.msg+' (linea '+str(e.lineno)+')')
    sys.exit(1)
`,ne=userCode.split(`
`).filter(l=>l.trim()),min=ne.length?Math.min(...ne.map(l=>l.match(/^\s*/)[0].length)):0,code=min>0?userCode.split(`
`).map(l=>l.slice(Math.min(min,l.match(/^\s*/)[0].length))).join(`
`):userCode,r=Bun.spawnSync([...cmd,"-c",chk],{stdin:new TextEncoder().encode(code),stdout:"pipe",stderr:"pipe"});if(r.exitCode===0)return null;let raw=new TextDecoder().decode(r.stderr).trim(),m=raw.match(/\(linea (\d+)\)/);return m&&closingLine>0?raw.replace(/\(linea \d+\)/,`(linea ${closingLine-userCode.split(`
`).length+ +m[1]})`):raw||"SyntaxError en el bloque python"}var PY_MODULE_TO_PKG={PIL:"Pillow",cv2:"opencv-python",sklearn:"scikit-learn",skimage:"scikit-image",bs4:"beautifulsoup4",yaml:"PyYAML",dotenv:"python-dotenv",dateutil:"python-dateutil",pydantic:"pydantic",aiohttp:"aiohttp",httpx:"httpx",flask:"Flask",fastapi:"fastapi",uvicorn:"uvicorn",tzdata:"tzdata"},PY_STDLIB=new Set(["json","sys","os","io","glob","re","math","time","datetime","collections","itertools","functools","pathlib","shutil","subprocess","threading","queue","socket","http","urllib","email","html","xml","csv","sqlite3","hashlib","hmac","base64","struct","copy","pprint","typing","abc","enum","dataclasses","contextlib","warnings","logging","traceback","inspect","ast","dis","gc","weakref","array","heapq","bisect","random","statistics","decimal","fractions","cmath","string","textwrap","unicodedata","codecs","locale","gettext","argparse","optparse","configparser","tomllib","zipfile","tarfile","gzip","bz2","lzma","zlib","pickle","shelve","dbm","tempfile","fnmatch","linecache","tokenize","keyword","token","platform","signal","ctypes","multiprocessing","concurrent","asyncio","selectors","ssl","imaplib","smtplib","ftplib","xmlrpc","uuid","secrets","unittest","doctest","pdb","profile","timeit","trace","sys","builtins","importlib","pkgutil","types","operator","numbers","__future__","__main__","__json","__sys","__io","__os","__glob"]),PY_EXTRA_DEPS={pydub:"audioop-lts; python_version >= '3.13'"},withExtras=pkgs=>{let out=[...pkgs];for(let[pkg,extra]of Object.entries(PY_EXTRA_DEPS))pkgs.some(p=>p.toLowerCase().split(/[<>=!~\[ ;]/)[0]===pkg)&&out.push(extra);return out};function detectPythonPackages(userCode){let uvAnnotation=userCode.match(/^\s*#\s*uv\s*:\s*(.+)$/m);if(uvAnnotation)return withExtras(uvAnnotation[1].split(",").map(p=>p.trim()).filter(Boolean));let pkgs=new Set,importRe=/^[ \t]*(?:from[ \t]+([a-zA-Z_]\w*)|import[ \t]+([a-zA-Z_][\w .,]*))/gm,m;for(;(m=importRe.exec(userCode))!==null;){let mods=m[1]?[m[1]]:m[2].split(",").map(x=>x.trim().split(/[ .]/)[0]).filter(Boolean);for(let mod of mods)PY_STDLIB.has(mod)||mod.startsWith("__")||pkgs.add(PY_MODULE_TO_PKG[mod]??mod)}return withExtras([...pkgs])}function emitKotlinBlock(code,cwd){let lines=code.trim().split(`
`),imports=lines.filter(l=>/^\s*import\s+/.test(l)),rest=lines.filter(l=>!/^\s*import\s+/.test(l)).join(`
`),hasMain=/\bfun\s+main\s*\(/.test(rest),spk=`#@kt
kotlin{
${[...imports,hasMain?rest:`fun main() {
${rest}
}`].join(`
`)}
}
`,cli=resolve(getHost().sporkDir??".","spork.ts");return`await (async () => {
  const __d = (Bun.env.TMPDIR ?? Bun.env.TEMP ?? "/tmp") + "/._spork_kt_" + Date.now() + "_" + Math.random().toString(36).slice(2);
  const __f = __d + "/bloque.spk";
  await Bun.write(__f, ${JSON.stringify(spk)});
  const __p = Bun.spawn([process.execPath, ${JSON.stringify(cli)}, "run", __f], { cwd: __d, stdout: "inherit", stderr: "inherit", env: process.env });
  const __c = await __p.exited;
  try { (await import("fs")).rmSync(__d, { recursive: true, force: true }); } catch {}
  if (__c !== 0) throw new Error("[spork:kotlin] fall\xF3 (exit " + __c + ")");
})();`}function emitPythonBlock(userCode,globals,closingLine=0,outputVars,capture=!1){let err=checkPythonSyntax(userCode,closingLine);if(err)throw new Error(err);let used=detectUsedVars(userCode,globals),wrapper=buildPythonWrapper(userCode,used,outputVars),pkgs=detectPythonPackages(userCode),withArgs=pkgs.length?`,"--with",${JSON.stringify(pkgs.join(","))}`:"",inObj=used.map(v=>`${JSON.stringify(v)}: typeof ${v} !== 'undefined' ? ${v} : null`).join(", "),sync=used.map(v=>`if (globalThis[${JSON.stringify(v)}] !== undefined) ${v} = globalThis[${JSON.stringify(v)}];`).join(`
`);return`await (async () => {
  const __ok = c => { try { return Bun.spawnSync([...c, "--version"], { stdout: "pipe", stderr: "pipe" }).exitCode === 0; } catch { return false; } };
  const __uvLocal = process.platform === "win32" ? (Bun.env.APPDATA ?? "") + "\\\\spork\\\\uv.exe" : (Bun.env.HOME ?? "") + "/.spork/uv";
  const __uv = [["run","--no-project"${withArgs}]][0];
  const __cmd = __ok([__uvLocal]) ? [__uvLocal, ...__uv] : __ok(["uv"]) ? ["uv", ...__uv]
              : __ok(["python3"]) ? ["python3"] : __ok(["python"]) ? ["python"] : ["py"];
  const __tmp = (Bun.env.TMPDIR ?? Bun.env.TEMP ?? "/tmp") + "/._spork_py_" + Date.now() + "_" + Math.random().toString(36).slice(2);
  await Bun.write(__tmp + ".py", ${JSON.stringify(wrapper)});
  const __p = Bun.spawn([...__cmd, __tmp + ".py"], {
    stdout: ${capture?'"pipe"':'"inherit"'}, stderr: "pipe",
    env: { ...process.env, SPORK_IN: JSON.stringify({ ${inObj} }), SPORK_OUT: __tmp + ".out.json" },
  });
  ${capture?"const [__so, __err] = await Promise.all([new Response(__p.stdout).text(), new Response(__p.stderr).text()]); globalThis.__pyOut = __so;":"const __err = await new Response(__p.stderr).text();"}
  const __code = await __p.exited;
  await Bun.file(__tmp + ".py").delete().catch(() => {});
  if (__code !== 0) throw new Error("[spork:python] " + (__err.trim() || "fall\xF3 (exit " + __code + ")"));
  const __of = Bun.file(__tmp + ".out.json");
  if (await __of.exists()) {
    const __vars = JSON.parse(await __of.text() || "{}");
    for (const [k, v] of Object.entries(__vars)) globalThis[k] = v;
    await __of.delete().catch(() => {});
  }
})();${sync?`
`+sync:""}`}var RESERVED=new Set(["var","let","const","function","class","return","if","else","while","for","of","in","new","this","import","export","default","try","catch","finally","throw","typeof","instanceof","delete","void","yield","async","await","static","extends","switch","case","break","continue","debugger","with","arguments","eval","null","undefined","true","false","NaN","Infinity"]),san=n=>n==="undefined"||n==="NaN"||n==="Infinity"?n:n==="True"?"true":n==="False"?"false":n==="None"?"null":n==="super"?n:RESERVED.has(n)?`_spk_${n}`:n,GLOBAL_NS=new Set(["Math","JSON","Object","Array","Number","String","Boolean","Date","Promise","Reflect","Intl","Symbol","Atomics","BigInt","console"]),NATIVE=new Set(["push","pop","shift","unshift","slice","splice","map","filter","reduce","reduceRight","forEach","join","concat","indexOf","lastIndexOf","includes","find","findIndex","findLast","findLastIndex","sort","reverse","flat","flatMap","some","every","fill","copyWithin","keys","values","entries","at","charAt","charCodeAt","codePointAt","endsWith","match","matchAll","normalize","padEnd","padStart","repeat","replace","replaceAll","search","startsWith","substring","substr","toLowerCase","toUpperCase","trim","trimStart","trimEnd","starts_with","ends_with","exec","test","toString","valueOf","hasOwnProperty","constructor","run"]),ALIAS={append:"push",starts_with:"startsWith",ends_with:"endsWith"},BINOP={"==":"===","!=":"!==",and:"&&",or:"||",is:"===","is not":"!==",strcat:"+"},BIG_FNS=new Set(["bigint","big","int64","long"]),PRINT_FNS=new Set(["print","printn","p","puts"]),ind=(s,n=1)=>s.split(`
`).map(l=>l&&"  ".repeat(n)+l).join(`
`),HELPERS={__range:`const __range = (f, t, inc) => { f = Number(f); t = Number(t); const r = [];
  if (f <= t) for (let i = f; inc ? i <= t : i < t; i++) r.push(i); else for (let i = f; inc ? i >= t : i > t; i--) r.push(i); return r; };`,__slice:`const __slice = (a, f, t, s) => { s ??= 1; const n = a.length;
  let i = f ?? (s < 0 ? n - 1 : 0); const e = t ?? (s < 0 ? -1 : n); const r = [];
  if (s > 0) for (; i < e; i += s) r.push(a[i]); else for (; i > e; i += s) r.push(a[i]); return r; };`,__out:"const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));",__memo:"const __memo = f => { const c = new Map(); return (...a) => { const k = JSON.stringify(a, (_, v) => typeof v === 'bigint' ? String(v) : v); if (c.has(k)) return c.get(k); const r = f(...a); c.set(k, r); return r; }; };"},Emitter=class{errors=[];warnings=[];helpers=new Set;imports=[];awaits=0;userFns=new Set;asyncFns=new Set;globals=new Set;explicitGlobals=new Set;scope={locals:new Set,fn:!1};tmp=0;cwd;map=JS_MAPPING;web=!1;topVars=new Set;listVars=new Set;isList(x){return x?x.type==="ArrayLiteral"||x.type==="ListComp"?!0:x.type==="Identifier"?this.listVars.has(x.name):x.type==="BinaryOp"&&x.op==="+"?this.isList(x.left)||this.isList(x.right):!1:!1}constructor(cwd="."){this.cwd=cwd}targetName(){return this.web?"web":"bun"}warnWeb(name){this.web&&WEB_UNSUPPORTED.has(name)&&this.warnings.push(`${name}(): no existe en el navegador (import "web")`)}isAsyncPrelude(name,nargs){let m=this.map[name];if(!m)return!1;try{return m(Array.from({length:Math.max(nargs,2)},()=>"_")).includes("await")}catch{return!1}}hasAwait(nodes){let walk=n=>{if(!n||typeof n!="object")return!1;if(Array.isArray(n))return n.some(walk);if(n.type==="Lambda"||n.type==="Block"||n.type==="FunctionDef"||n.type==="AsyncFunctionDef")return!1;if(n.type==="Await"||n.type==="Call"&&!n.callee&&(n.isMethod&&n.object,this.asyncFns.has(n.name)&&!n.isMethod||!this.userFns.has(n.name)&&this.isAsyncPrelude(n.name,(n.args??[]).length)))return!0;if(n.type==="Pipe"){let r=n.right,nm=r?.type==="Identifier"||r?.type==="Call"?r.name:null;if(nm&&(this.asyncFns.has(nm)||!this.userFns.has(nm)&&this.isAsyncPrelude(nm,1)))return!0}return Object.entries(n).some(([k,v])=>k!=="type"&&k!=="line"&&walk(v))};return walk(nodes)}prescan(body){let fns=[],visit=nodes=>{for(let n of nodes)n.type==="FunctionDef"||n.type==="AsyncFunctionDef"?(this.userFns.add(n.name),fns.push(n),n.type==="AsyncFunctionDef"&&this.asyncFns.add(n.name)):n.type==="StructDef"?this.userFns.add(n.name):n.type==="TargetBlock"&&n.target===this.targetName()&&visit(n.body??[])};visit(body);for(let changed=!0;changed;){changed=!1;for(let f of fns)!this.asyncFns.has(f.name)&&this.hasAwait(f.body)&&(this.asyncFns.add(f.name),changed=!0)}for(let n of this.assignedNames(body))this.globals.add(n)}assignedNames(nodes,out=new Set,loops){for(let n of nodes??[])switch(n.type){case"Assign":case"TypedAssign":case"LocalVar":out.add(n.name);break;case"DestructureAssign":n.names.forEach(x=>out.add(x));break;case"ForLoop":typeof n.var=="string"&&(n.var.startsWith("[")?n.var.slice(1,-1).split(",").map(s=>s.trim()):[n.var]).forEach(x=>{out.add(x),loops?.add(x)}),this.assignedNames(n.body,out,loops);break;case"IfStatement":this.assignedNames(n.consequent,out,loops),this.assignedNames(n.alternate??[],out,loops);break;case"WhileLoop":case"InfiniteLoop":this.assignedNames(n.body,out,loops);break;case"BeginRescue":this.assignedNames(n.body,out,loops),this.assignedNames(n.rescue??[],out,loops),this.assignedNames(n.ensure??[],out,loops);break;case"CaseStatement":for(let w of n.whens)this.assignedNames(w.body,out,loops);this.assignedNames(n.otherwise??[],out,loops);break;case"TargetBlock":n.target===this.targetName()&&this.assignedNames(n.body,out,loops);break}return out}lit(v){let s=String(v);return s==="true"||s==="false"?s:s==="$null"||s==="nil"||s==="null"||s==="None"?"null":/^-?\d+n$/.test(s)||/^-?\d+(\.\d+)?$/.test(s)?s:s.startsWith("'")&&s.endsWith("'")?JSON.stringify(s.slice(1,-1).replace(/\\'/g,"'")):s.startsWith('"')&&s.endsWith('"')&&s.includes(`
`)?"`"+s.slice(1,-1).replace(/`/g,"\\`").replace(/\$\{/g,"\\${")+"`":s}expr(n){if(!n)return'""';switch(n.type){case"Literal":return this.lit(n.value);case"RegexLiteral":return n.value;case"Identifier":return this.ident(n.name);case"InterpolatedString":return"`"+n.spans.map(s=>s.kind==="text"?s.raw.replace(/\\/g,"\\\\").replace(/`/g,"\\`").replace(/\$\{/g,"\\${").replace(/\\\\(["nt])/g,"\\$1"):"${"+unparen(this.expr(s.node))+"}").join("")+"`";case"ArrayLiteral":case"TupleLiteral":return`[${(n.elements??[]).map(e=>this.expr(e)).join(", ")}]`;case"Spread":return`...${this.expr(n.argument)}`;case"KwargsSpread":return this.expr(n.argument);case"HashLiteral":return`{ ${(n.pairs??[]).map(([k,v])=>{let key=this.expr(k),un=key.startsWith('"')||key.startsWith("'")?key.slice(1,-1):null;return`${un!==null?/^[A-Za-z_$][\w$]*$/.test(un)?un:key:`[${key}]`}: ${this.expr(v)}`}).join(", ")} }`;case"ListComp":{let v=n.extraVars?.length?`[${[n.var,...n.extraVars].join(", ")}]`:n.var;return`${this.expr(n.iterable)}${n.cond?`.filter((${v}) => ${this.expr(n.cond)})`:""}.map((${v}) => ${this.expr(n.expr)})`}case"DictComp":return`Object.fromEntries(${this.expr(n.iterable)}${n.cond?`.filter((${n.var}) => ${this.expr(n.cond)})`:""}.map((${n.var}) => [${this.expr(n.key)}, ${this.expr(n.value)}]))`;case"BinaryOp":return this.binary(n);case"UnaryOp":{let op=n.op==="not"?"!":n.op,a=this.expr(n.argument);return op==="-"&&n.argument.type==="BinaryOp"&&n.argument.op==="**"?`-(${a})`:`(${op}${a})`}case"PostfixOp":return`${this.expr(n.argument)}${n.op}`;case"PrefixIncDec":return`${n.op}${this.expr(n.argument)}`;case"Ternary":return`(${this.expr(n.test)} ? ${this.expr(n.consequent)} : ${this.expr(n.alternate)})`;case"RawExpr":return/^(nil|None|null|\$null)$/.test(String(n.code??"").trim())?"null":(this.warnings.push("nodo no soportado como expresi\xF3n: RawExpr"),"undefined");case"NewInstance":return`new ${n.className}(${(n.args??[]).map(a=>this.expr(a)).join(", ")})`;case"RangeOp":return this.helpers.add("__range"),`__range(${this.expr(n.from)}, ${this.expr(n.to)}, ${n.op===".."})`;case"IndexAccess":return`${this.expr(n.object)}[${this.expr(n.key)}]`;case"SliceAccess":{let o=this.expr(n.object);return n.step?(this.helpers.add("__slice"),`__slice(${o}, ${n.from?this.expr(n.from):"undefined"}, ${n.to?this.expr(n.to):"undefined"}, ${this.expr(n.step)})`):`${o}.slice(${n.from?this.expr(n.from):"0"}${n.to?", "+this.expr(n.to):""})`}case"PropAccess":return`${this.expr(n.object)}.${n.prop==="len"?"length":n.prop}`;case"Await":return this.awaits++,`(await ${this.expr(n.argument)})`;case"Lambda":return this.closure(n.params.filter(p=>p.name!=="self"),n.body);case"Block":return this.closure(n.params.map(name=>({name})),n.body);case"FunctionExpr":return this.closure(n.params??[],n.body??[]);case"Pipe":return this.pipe(n);case"Call":return this.call(n);case"Return":return n.value?`return ${this.expr(n.value)}`:"return";case"Break":return"break";case"Continue":return"continue";case"Yield":return n.value?`yield ${this.expr(n.value)}`:"yield";case"IfStatement":case"BeginRescue":case"CaseStatement":{let body=this.injectReturn([n]);return`(() => {
${ind(this.stmts(body))}
})()`}case"RawJs":return(n.code??"").trim();case"RawBun":return this.rawBun(n);default:return this.warnings.push(`nodo no soportado como expresi\xF3n: ${n.type}`),"undefined"}}ident(name){if(name==="bun")return"Bun";if(name==="import")return"import";if(this.map[name]&&!this.scope.locals.has(name)&&!this.globals.has(name)&&!this.userFns.has(name)){let probe=this.map[name]([]);return probe.includes("undefined")?`((__a0) => ${this.map[name](["__a0"])})`:(probe.includes("await")&&this.awaits++,probe)}return san(name)}binary(n){let l=this.expr(n.left),r=this.expr(n.right);if(n.op==="in")return`(Array.isArray(${r}) ? ${r}.includes(${l}) : ${l} in ${r})`;if(n.op==="not in")return`!(Array.isArray(${r}) ? ${r}.includes(${l}) : ${l} in ${r})`;if(n.op==="//")return`Math.trunc((${l}) / (${r}))`;let isArr=x=>this.isList(x);if(n.op==="+"&&(isArr(n.left)||isArr(n.right)))return`(${isArr(n.left)?l:`(${l})`}).concat(${r})`;let op=BINOP[n.op]??n.op,isBig=x=>x.type==="Literal"&&/^-?\d+n$/.test(String(x.value))||x.type==="Call"&&BIG_FNS.has(x.name)&&!x.isMethod,isInt=x=>x.type==="Literal"&&/^-?\d+$/.test(String(x.value));if(isBig(n.left)&&isInt(n.right))return`(${l} ${op} ${n.right.value}n)`;if(isBig(n.right)&&isInt(n.left))return`(${n.left.value}n ${op} ${r})`;let cop=x=>x?.type==="BinaryOp"?BINOP[x.op]??x.op:void 0;return`(${jsChild(l,cop(n.left),op,!0)} ${op} ${jsChild(r,cop(n.right),op,!1)})`}params(ps){return ps.filter(p=>p.name!=="self").map(p=>{let nm=san(p.name);return p.kwargs?nm:p.splat?`...${nm}`:p.defaultValue?`${nm} = ${this.expr(p.defaultValue)}`:nm}).join(", ")}usesImplicit(nodes){let w=n=>!!n&&typeof n=="object"&&(n.type==="Identifier"&&(n.name==="_"||n.name==="it")||Object.values(n).some(v=>Array.isArray(v)?v.some(w):w(v)));return w(nodes)}closure(ps,body){let saved={scope:this.scope,awaits:this.awaits},locals=new Set(this.scope.locals);for(let p of ps)locals.add(p.name);let params=this.params(ps);!params&&this.usesImplicit(body)&&(params="_",locals.add("_")),this.scope={locals,fn:!0},this.awaits=0;let simple=body.length===1&&!["Assign","CompoundAssign","IfStatement","WhileLoop","ForLoop","InfiniteLoop","FunctionDef","BeginRescue","DestructureAssign","TypedAssign","LocalVar","CaseStatement","Return","PropAssign","IndexAssign","InfiniteLoop"].includes(body[0].type),out;if(simple){let e=this.expr(body[0]);out=`${this.awaits?"async ":""}(${params}) => ${e.startsWith("{")?`(${e})`:e}`}else out=`\0ASYNC(${params}) => ${this.fnBody(body,new Set(ps.map(p=>p.name)))}`;let isAsync=this.awaits>0;return this.scope=saved.scope,this.awaits=saved.awaits,out.replace("\0ASYNC",isAsync?"async ":"")}fnBody(body,params){let loops=new Set,own=[...this.assignedNames(body,new Set,loops)].filter(v=>!params.has(v)&&(!this.globals.has(v)||loops.has(v)||this.isLocalVarDecl(body,v))),ownSet=new Set(own);for(let v of this.assignedNames(body)){if(!/^([a-zA-Z]|ii|jj|kk|idx|tmp|temp|cnt)$/.test(v)||!this.globals.has(v)||params.has(v)||ownSet.has(v)||this.explicitGlobals.has(v))continue;let line=0,find=x=>{if(!(!x||typeof x!="object"||line)){if(Array.isArray(x)){x.forEach(find);return}if((x.type==="Assign"||x.type==="TypedAssign"||x.type==="CompoundAssign")&&x.name===v){line=x.line??0;return}for(let k in x)k!=="line"&&find(x[k])}};find(body);let msg=`${line?"l\xEDnea "+line+": ":""}'${v}' es una variable global y esta funci\xF3n la modifica; si es un contador local usa 'let mut ${v} = \u2026', y si es a prop\xF3sito declara 'global ${v}'`;this.warnings.includes(msg)||this.warnings.push(msg)}own.forEach(v=>this.scope.locals.add(v));let decl=own.length?`let ${own.map(san).join(", ")};
`:"";return`{
${ind(decl+this.stmts(this.injectReturn(body)))}
}`}isLocalVarDecl(body,v){return body.some(s=>s.type==="LocalVar"&&s.name===v)}pipe(n){let l=this.expr(n.left),r=n.right;return r.type==="Identifier"?this.callByName(r.name,[l]):r.type==="Call"&&!r.isMethod?this.callByName(r.name,[l,...(r.args??[]).map(a=>this.expr(a))]):`(${this.expr(r)})(${l})`}callByName(name,args){if(this.map[name]&&!this.userFns.has(name)&&!this.scope.locals.has(name)&&!this.globals.has(name)){this.warnWeb(name);let out=this.map[name](args);return(out.includes("await")||this.map[name](args.map(()=>"_")).includes("await"))&&this.awaits++,out}let c=`${san(name)}(${args.join(", ")})`;return this.asyncFns.has(name)?(this.awaits++,`(await ${c})`):c}call(n){if(!n.name&&n.callee)return`(${this.expr(n.callee)})(${(n.args??[]).map(a=>this.expr(a)).join(", ")})`;let raw=n.args??[];if(PRINT_FNS.has(n.name)&&!n.isMethod){let ei=raw.findIndex(a=>a?.type==="HashLiteral"&&a.pairs?.some(([k])=>k.type==="Literal"&&String(k.value).replace(/[^a-z]/g,"")==="end"));if(ei!==-1){let pair=raw[ei].pairs.find(([k])=>String(k.value).replace(/[^a-z]/g,"")==="end"),msg=raw.filter((_,i)=>i!==ei).map(a=>this.expr(a)).join(' + " " + ')||'""';return this.web?`__spkWeb.write(String(${msg}) + ${this.expr(pair[1])})`:`void process.stdout.write(String(${msg}) + ${this.expr(pair[1])})`}return this.web?`__spkWeb.print(${raw.map(a=>unparen(this.expr(a))).join(", ")})`:(this.helpers.add("__out"),`__out(${raw.map(a=>unparen(this.expr(a))).join(", ")})`)}if((n.name==="bigint"||n.name==="big")&&!n.isMethod){let a=raw[0];if(a?.type==="Literal"){let v=String(a.value).replace(/[^0-9\-]/g,"");if(v)return`${v}n`}return`BigInt(${raw[0]?this.expr(raw[0]):0})`}let args=raw.map(a=>unparen(this.expr(a)));if(n.isMethod&&n.object){let o=n.object;if(n.name==="clear"&&!args.length)return`((o) => typeof o.clear === 'function' ? o.clear() : Array.isArray(o) ? (o.length = 0, o) : undefined)(${this.expr(o)})`;if(n.name==="new"&&o.type==="Identifier")return this.callByName(o.name,args);if(o.type==="Identifier"&&o.name==="spk"&&this.map[`spk.${n.name}`])return this.warnWeb(`spk.${n.name}`),this.map[`spk.${n.name}`](args);if(n.name==="entries"&&!args.length)return`Object.entries(${this.expr(o)})`;if(o.type==="Identifier"&&GLOBAL_NS.has(o.name)&&!this.scope.locals.has(o.name)&&!this.globals.has(o.name)&&!this.userFns.has(o.name))return`${o.name}.${n.name}(${args.join(", ")})`;if(!NATIVE.has(n.name)&&this.map[n.name]&&!this.userFns.has(n.name))return this.callByName(n.name,[this.expr(o),...args]);if(this.userFns.has(n.name)){let ufcs=this.callByName(n.name,[this.expr(o),...args]);if(o.type==="Identifier"){let ov=this.expr(o),mem=`${ov}.${n.name}(${args.join(", ")})`,memCall=this.asyncFns.has(n.name)?(this.awaits++,`(await ${mem})`):mem;return`((typeof ${ov} === 'object' && ${ov} !== null && !Array.isArray(${ov}) && typeof ${ov}.${n.name} === 'function') ? ${memCall} : ${ufcs})`}return ufcs}let m=ALIAS[n.name]??n.name;return m==="replace"&&args.length===2&&/^["'`]/.test(args[0])&&(m="replaceAll"),`${this.expr(o)}.${m}(${args.join(", ")})`}return/^[A-Z]/.test(n.name)&&!this.userFns.has(n.name)?`new ${san(n.name)}(${args.join(", ")})`:this.callByName(n.name,args)}rawBun(n){if(this.web)return this.warnings.push(`${n.type==="RawDeno"?"deno":"bun"}{}: no se ejecuta en el navegador (usa un bloque bun{} de nivel superior y ll\xE1malo con $backend)`),"";let src=(n.code??"").trim(),js=src;try{js=transformSync(src,"ts")}catch(e){this.warnings.push(`bun{}: no se pudo transpilar (${e}); se emite tal cual`)}let keep=[];for(let l of js.split(`
`))/^\s*import\s/.test(l)?this.imports.push(l.trim()):keep.push(l);return keep.join(`
`).trim()}rawBlock(n,target="bun"){switch(n.type){case"RawPython":return this.web?(this.warnings.push("python{}: no se ejecuta en el navegador (usa un bloque python{} de nivel superior y ll\xE1malo con $backend)"),""):emitPythonBlock(n.code??"",this.globals,n.line??0);case"RawBun":case"RawDeno":return this.rawBun(n);case"RawJs":return(n.code??"").trim();case"RawTs":try{return transformSync((n.code??"").trim(),"ts")}catch{return(n.code??"").trim()}case"RawKotlin":return this.web?(this.warnings.push("kotlin{}: no se ejecuta en el navegador"),""):emitKotlinBlock(n.code??"",this.cwd);default:return this.warnings.push(`${n.type}: ignorado en el target ${target}`),""}}injectReturn(nodes){if(!nodes.length)return nodes;let out=[...nodes],last=out[out.length-1],T=last.type;return["Return","Break","Continue"].includes(T)?out:T==="IfStatement"?(last.alternate?.length&&(out[out.length-1]={...last,consequent:this.injectReturn(last.consequent??[]),alternate:this.injectReturn(last.alternate)}),out):T==="CaseStatement"?(out[out.length-1]={...last,whens:last.whens.map(w=>({...w,body:this.injectReturn(w.body??[])})),otherwise:last.otherwise?.length?this.injectReturn(last.otherwise):last.otherwise},out):T==="BeginRescue"?(out[out.length-1]={...last,body:this.injectReturn(last.body??[]),rescue:this.injectReturn(last.rescue??[])},out):(["Assign","TypedAssign","LocalVar","CompoundAssign","IndexAssign","DestructureAssign","PropAssign","WhileLoop","ForLoop","InfiniteLoop","FunctionDef","AsyncFunctionDef","StructDef","EnumDef","GlobalDecl","TargetBlock","RawPython","RawBun","RawJs","RawTs","RawRust","Import"].includes(T)||(out[out.length-1]={type:"Return",value:last,line:last.line}),out)}stmts(nodes){return nodes.map(s=>this.stmt(s)).filter(Boolean).join(`
`)}assign(name,val){return`${san(name)} = ${unparen(val)};`}writeCount=new Map;topStmts=new Set;rootBody=[];blockLocals=new Set;markBlockLocals(root){let mentions=(x,name,skip)=>{if(!x||typeof x!="object"||x===skip)return!1;if(Array.isArray(x))return x.some(y=>mentions(y,name,skip));for(let k in x){let v=x[k];if(typeof v=="string"){if((k==="name"||k==="var"||k==="variable")&&v===name)return!0}else if(v&&typeof v=="object"&&mentions(v,name,skip))return!0}return!1},visit=(arr,isRoot)=>{if(Array.isArray(arr))for(let i=0;i<arr.length;i++){let st=arr[i];if(!(!st||typeof st!="object")&&(!isRoot&&st.type==="Assign"&&st.name&&!arr.slice(0,i).some(b=>mentions(b,st.name,null))&&!mentions(root,st.name,arr)&&this.blockLocals.add(st),!(st.type==="FunctionDef"||st.type==="AsyncFunctionDef"||st.type==="StructDef"||st.type==="EnumDef"||st.type==="Lambda"))){for(let k of["body","consequent","alternate","otherwise","rescue","ensure"])Array.isArray(st[k])&&visit(st[k],!1);Array.isArray(st.whens)&&st.whens.forEach(w=>visit(w.body??[],!1))}}};visit(root,!0)}usedOutside(name,exclude){let ids=(x,out2)=>{if(!(!x||typeof x!="object"||x===exclude)){if(Array.isArray(x)){x.forEach(y=>ids(y,out2));return}if(x.type==="Identifier"&&(x.name??x.value)&&out2.add(x.name??x.value),x.type==="Lambda"&&Array.isArray(x.params)&&x.params.length){let inner=new Set;ids(x.body,inner),x.params.forEach(q=>inner.delete(q?.name??q)),inner.forEach(k=>out2.add(k));return}for(let k in x)k!=="type"&&ids(x[k],out2)}},out=new Set;return ids(this.rootBody,out),out.has(name)}countWrites(root){let bump=k=>{typeof k=="string"&&this.writeCount.set(k,(this.writeCount.get(k)??0)+1)},walk=x=>{if(!(!x||typeof x!="object")){if(Array.isArray(x)){x.forEach(walk);return}if(typeof x.type=="string"&&/^(Raw|TargetBlock)/.test(x.type)){for(let f of["code","source","src","text","raw"])if(typeof x[f]=="string")for(let w of x[f].match(/[A-Za-z_]\w*/g)??[])bump(w),bump(w)}switch(x.type){case"Assign":case"TypedAssign":case"LocalVar":case"CompoundAssign":bump(x.name);break;case"ForLoop":{let v=x.var;typeof v=="string"&&(v.startsWith("[")?v.slice(1,-1).split(",").forEach(q=>bump(q.trim())):bump(v));break}case"DestructureAssign":Array.isArray(x.names)?x.names.forEach(bump):bump(x.names);break;case"PrefixIncDec":case"PostfixIncDec":case"PostfixOp":case"PrefixOp":(x.type==="PrefixIncDec"||x.type==="PostfixIncDec"||x.op==="++"||x.op==="--")&&bump(x.argument?.name);break}for(let k in x)k!=="type"&&walk(x[k])}};walk(root)}fnNames=null;usedInFn(name){if(!this.fnNames){let out=new Set,names=x=>{if(!(!x||typeof x!="object")){if(Array.isArray(x)){x.forEach(names);return}(x.type==="Identifier"||x.type==="Assign"||x.type==="CompoundAssign"||x.type==="TypedAssign")&&typeof x.name=="string"&&out.add(x.name);for(let k in x)k!=="type"&&names(x[k])}},walk=x=>{if(!(!x||typeof x!="object")){if(Array.isArray(x)){x.forEach(walk);return}if(x.type==="FunctionDef"||x.type==="AsyncFunctionDef"||x.type==="Lambda"){names(x.body);return}for(let k in x)k!=="type"&&walk(x[k])}};walk(this.rootBody),this.fnNames=out}return this.fnNames.has(name)}topDecl(name,val,direct=!1){if(val=unparen(val),this.web)return this.topVars.add(san(name)),`${san(name)} = ${val};`;if(!this.usedInFn(name)){if(direct&&this.writeCount.get(name)===1)return`const ${san(name)} = ${val};`;if(direct)return`let ${san(name)} = ${val};`}return`var ${san(name)} = ${val};`}marks=!1;stmt(n){let code=this.stmt0(n);return this.marks&&code&&n?.line?`/*@L${n.line}*/${code}`:code}stmt0(n){if(!n)return"";let top=!this.scope.fn;switch(n.type){case"Assign":case"TypedAssign":case"LocalVar":{let v=this.expr(n.value);return top&&!this.declared.has(n.name)?(this.declared.add(n.name),this.topDecl(n.name,v,this.topStmts.has(n)||this.blockLocals.has(n))):this.assign(n.name,v)}case"CompoundAssign":{let v=unparen(this.expr(n.value)),ref2=san(n.name);return n.op==="//="?`${ref2} = Math.trunc((${ref2}) / (${v}));`:n.op==="+="&&this.isList(n.value)&&this.listVars.has(n.name)?`${ref2}.push(...${v});`:`${ref2} ${n.op} ${v};`}case"DestructureAssign":{if(n.targets)return`[${n.targets.map(t=>this.expr(t)).join(", ")}] = ${this.expr(n.value)};`;let names=n.names;if(top){let fresh=names.filter(x=>!this.declared.has(x));return fresh.forEach(x=>this.declared.add(x)),this.web&&fresh.forEach(x=>this.topVars.add(san(x))),`${fresh.length&&!this.web?`var ${fresh.map(san).join(", ")};
`:""}[${names.map(san).join(", ")}] = ${this.expr(n.value)};`}return`[${names.map(san).join(", ")}] = ${this.expr(n.value)};`}case"IndexAssign":{if(n._compoundKey&&n.value.type==="BinaryOp"){let k=`__k${++this.tmp}`,patched={...n.value,left:{type:"IndexAccess",object:n.object,key:{type:"Identifier",name:k}}};return`{ const ${k} = ${this.expr(n.key)}; ${this.expr(n.object)}[${k}] = ${this.expr(patched)}; }`}return`${this.expr(n.object)}[${this.expr(n.key)}] = ${this.expr(n.value)};`}case"PropAssign":return`${this.expr(n.object)}.${n.prop} = ${this.expr(n.value)};`;case"GlobalDecl":return"";case"Return":return n.value?`return ${unparen(this.expr(n.value))};`:"return;";case"Break":return"break;";case"Continue":return"continue;";case"Yield":return n.value?`yield ${this.expr(n.value)};`:"yield;";case"FunctionDef":case"AsyncFunctionDef":return this.funcDef(n);case"StructDef":return this.structDef(n);case"EnumDef":return this.enumDef(n);case"IfStatement":{let out=`if (${n.test?.type==="Identifier"&&n.test.name==="__main__"?this.web?"true":"import.meta.main":unparen(this.expr(n.test))}) {
${ind(this.stmts(n.consequent))}
}`;return n.alternate&&(out+=n.alternate.length===1&&n.alternate[0].type==="IfStatement"?` else ${this.stmt(n.alternate[0])}`:` else {
${ind(this.stmts(n.alternate))}
}`),out}case"WhileLoop":return`while (${unparen(this.expr(n.test))}) {
${ind(this.stmts(n.body))}
}`;case"InfiniteLoop":return`while (true) {
${ind(this.stmts(n.body))}
}`;case"ForLoop":return this.forLoop(n);case"BeginRescue":{let ev=n.rescueVar?san(n.rescueVar):"_e",out=`try {
${ind(this.stmts(n.body))}
} catch (${ev}) {
${ind(this.stmts(n.rescue??[]))}
}`;return n.ensure&&(out+=` finally {
${ind(this.stmts(n.ensure))}
}`),out}case"CaseStatement":return this.caseStmt(n);case"Import":return this.importStmt(n);case"TargetBlock":return n.target===this.targetName()?this.stmts(n.body??[]):"";case"RawPython":case"RawBun":case"RawDeno":case"RawJs":case"RawTs":case"RawRust":case"RawKotlin":case"RawHtml":return this.rawBlock(n);case"WasiBlock":return this.errors.push("wasi{} requiere el target wasm/wasi, no Bun"),"";case"WasmcBlock":return"";case"WasmBlock":return this.wasmLoad(n);case"_ResolvedImport":return"";default:{let e=this.expr(n);return e?e+";":""}}}declared=new Set;wasmN=0;wasmLoad(n){if(this.web)return"";if(!n.wasmSrc)return this.errors.push('wasm{} propio (wasm-pack) solo funciona en apps visuales (import "web"); en Bun usa wasm "archivo.wasm" { def ... }'),"";if(n.jsSrc)return this.errors.push("wasm {use:\u2026, js:\u2026} (m\xF3dulo con glue JS) no est\xE1 soportado en Bun"),"";let file=resolve(this.cwd,n.wasmSrc),mod=`__wasm${++this.wasmN}`,BIG=new Set(["int","i64","u64"]),out=[`const ${mod} = await (async () => { const f = Bun.file(${JSON.stringify(file)}); if (!(await f.exists())) throw new Error(${JSON.stringify(`No se encuentra ${n.wasmSrc} (comp\xEDlalo antes con wasmc{})`)}); return (await WebAssembly.instantiate(await f.arrayBuffer(), {})).instance.exports as any; })();`];for(let fn of(n.body??[]).filter(x=>x?.type==="FunctionDef")){let names=(fn.params??[]).map(p=>san(p.name)),args=(fn.params??[]).map((p,i)=>BIG.has(p.typeName)?`BigInt(${names[i]})`:names[i]),call=`${mod}.${fn.name}(${args.join(", ")})`,body=BIG.has(fn.returnType)?`{ const r = ${call}; return typeof r === 'bigint' && r >= -9007199254740991n && r <= 9007199254740991n ? Number(r) : r; }`:`${call}`;out.push(`const ${san(fn.name)} = (${names.join(", ")}) => ${body};`)}return out.join(`
`)}forLoop(n){let v=n.var,body=this.stmts(n.body),sv=v.startsWith("[")?v:san(v),top=!this.scope.fn,decl="",own=top&&!this.web&&!v.startsWith("[")&&!this.declared.has(v)&&this.writeCount.get(v)===1&&!this.usedOutside(v,n.body);if(!own&&top&&!v.startsWith("[")&&!this.declared.has(v)&&(this.declared.add(v),this.web?this.topVars.add(sv):decl=`var ${sv};
`),v.startsWith("["))return`for (const ${sv} of ${this.expr(n.iterable)}) {
${ind(body)}
}`;let it=n.iterable;if(it.type==="RangeOp"){let inc=it.op==="..",f=this.expr(it.from),t=this.expr(it.to),up=inc?"<=":"<",down=inc?">=":">";if(n.step){let k2=++this.tmp;return`${decl}{ const __f${k2} = ${f}, __t${k2} = ${t}, __s${k2} = Math.abs(${this.expr(n.step)});
if (__s${k2} === 0) throw new Error('step 0');
if (__f${k2} <= __t${k2}) { for (${own?"let ":""}${sv} = __f${k2}; ${sv} ${up} __t${k2}; ${sv} += __s${k2}) {
${ind(body)}
} }
else { for (${own?"let ":""}${sv} = __f${k2}; ${sv} ${down} __t${k2}; ${sv} -= __s${k2}) {
${ind(body)}
} } }`}if(it.from.type==="Literal"&&it.to.type==="Literal"&&Number.isFinite(+it.from.value)&&Number.isFinite(+it.to.value)){let asc=+it.from.value<=+it.to.value;return`${decl}for (${own?"let ":""}${sv} = ${f}; ${sv} ${asc?up:down} ${t}; ${sv}${asc?"++":"--"}) {
${ind(body)}
}`}let k=++this.tmp;return`${decl}{ const __f${k} = ${f}, __t${k} = ${t};
if (__f${k} <= __t${k}) { for (${own?"let ":""}${sv} = __f${k}; ${sv} ${up} __t${k}; ${sv}++) {
${ind(body)}
} }
else { for (${own?"let ":""}${sv} = __f${k}; ${sv} ${down} __t${k}; ${sv}--) {
${ind(body)}
} } }`}if(it.type==="Call"&&!it.isMethod&&it.name==="range"&&(it.args?.length===1||it.args?.length===2)&&!v.startsWith("[")){let a0=it.args.length===2?unparen(this.expr(it.args[0])):"0",a1=unparen(this.expr(it.args[it.args.length-1])),isLit2=x=>/^-?\d+$/.test(x),k=++this.tmp;return isLit2(a0)&&isLit2(a1)?`${decl}for (${own?"let ":""}${sv} = ${a0}; ${sv} < ${a1}; ${sv}++) {
${ind(body)}
}`:own?`for (let ${sv} = ${isLit2(a0)?a0:`Number(${a0})`}, __t${k} = Number(${a1}); ${sv} < __t${k}; ${sv}++) {
${ind(body)}
}`:`${decl}{ const __t${k} = Number(${a1});
for (${sv} = Number(${a0}); ${sv} < __t${k}; ${sv}++) {
${ind(body)}
} }`}return`${decl}for (${own?"const ":""}${sv} of ${this.expr(it)}) {
${ind(body)}
}`}caseStmt(n){let id=`__sw${++this.tmp}`,arms=n.whens.map(w=>`if (${w.ranges.map(r=>r.type==="RangeOp"?`(${id} >= ${this.expr(r.from)} && ${id} ${r.op===".."?"<=":"<"} ${this.expr(r.to)})`:`${id} === ${this.expr(r)}`).join(" || ")}) {
${ind(this.stmts(w.body))}
}`);return n.otherwise&&arms.push(`{
${ind(this.stmts(n.otherwise))}
}`),`{ const ${id} = ${this.expr(n.subject)};
${arms.join(" else ")} }`}importStmt(n){if(n.kind){if(!this.web)return this.warnings.push(`import "${n.kind}=${n.file??n.src}": solo en p\xE1ginas (app/page) y workers \u2014 se ignora`),"";let u=/^(https?:|\.{0,2}\/)/.test(n.src)?n.src:"./"+n.src;return n.alias?`globalThis.${n.alias} = await import('${u}');`:n.names?.length?`{ const __m = await import('${u}'); for (const k of ${JSON.stringify(n.names)}) { if (!(k in __m)) throw new Error('import: "' + k + '" no existe en ${u}'); globalThis[k] = __m[k]; } }`:""}if(n.assembly)return this.warnings.push("import assembly ignorado"),"";let p=String(n.path).replace(/\.spk$/,".js");if(/^https?:/.test(p))return n.alias?`const ${n.alias} = await import('${p}');`:n.names?.length?`const { ${n.names.join(", ")} } = await import('${p}');`:`await import('${p}');`;let rel=p.startsWith(".")||p.startsWith("/")?p:`./${p}`;return this.imports.push(n.names?.length?`import { ${n.names.join(", ")} } from '${rel}';`:n.alias?`import * as ${n.alias} from '${rel}';`:`import '${rel}';`),""}funcDef(n){let saved={scope:this.scope,awaits:this.awaits},locals=new Set;for(let p of n.params)locals.add(p.name);this.scope={locals,fn:!0},this.awaits=0;let params=this.params(n.params),body=this.fnBody(n.body,new Set(n.params.map(p=>p.name))),isAsync=n.type==="AsyncFunctionDef"||this.asyncFns.has(n.name)||this.awaits>0;this.scope=saved.scope,this.awaits=saved.awaits;let out=`${isAsync?"async ":""}function ${san(n.name)}(${params}) ${body}`;return(n.decorators??[]).some(d=>d==="@memo"||d==="memo")&&(this.helpers.add("__memo"),out+=`
${san(n.name)} = __memo(${san(n.name)});`),out}enumDef(n){return`const ${san(n.name)} = Object.freeze({ ${(n.variants??[]).map(v=>`${san(v)}: ${JSON.stringify(n.name+"."+v)}`).join(", ")} });`}structDef(n){let fields=n.fields??[],cls=`__S_${san(n.name)}`,params=fields.map(f=>f.defaultValue!=null?`${san(f.name)} = ${this.expr(f.defaultValue)}`:san(f.name)).join(", "),assigns=fields.map(f=>`    this.${san(f.name)} = ${san(f.name)};`).join(`
`),freeze=fields.every(f=>!f.mutable)?`    Object.freeze(this);
`:"";return`class ${cls} {
  constructor(${params}) {
${assigns}${assigns?`
`:""}${freeze}  }
  get __sporkType() { return ${JSON.stringify(n.name)}; }
}
Object.defineProperty(${cls}, 'name', { value: ${JSON.stringify(n.name)} });
function ${n.name}(${fields.map(f=>san(f.name)).join(", ")}) { return new ${cls}(${fields.map(f=>san(f.name)).join(", ")}); }`}};function computeListVars(body){let assigns=new Map,bad=new Set,markBad=v=>{typeof v=="string"?bad.add(v):v&&typeof v=="object"&&typeof v.name=="string"&&bad.add(v.name)},walk=x=>{if(!(!x||typeof x!="object")){if(Array.isArray(x)){x.forEach(walk);return}switch(x.type){case"Assign":case"TypedAssign":case"LocalVar":typeof x.name=="string"&&(x.value?(assigns.get(x.name)??assigns.set(x.name,[]).get(x.name)).push(x.value):bad.add(x.name));break;case"CompoundAssign":typeof x.name=="string"&&(x.op==="+="?(assigns.get(x.name)??assigns.set(x.name,[]).get(x.name)).push({type:"BinaryOp",op:"+",left:{type:"Identifier",name:x.name},right:x.value}):bad.add(x.name));break;case"DestructureAssign":(x.names??[]).forEach(markBad),(x.targets??[]).forEach(markBad);break;case"ForLoop":markBad(x.var);break}Array.isArray(x.params)&&x.params.forEach(markBad);for(let k in x)k!=="line"&&(/^(var|catchVar|errVar|rescueVar|exName|binding)$/.test(k)&&markBad(x[k]),walk(x[k]))}};walk(body);let set=new Set([...assigns.keys()].filter(k=>!bad.has(k))),isL=x=>!!x&&(x.type==="ArrayLiteral"||x.type==="ListComp"||x.type==="Identifier"&&set.has(x.name)||x.type==="BinaryOp"&&x.op==="+"&&(isL(x.left)||isL(x.right)));for(let changed=!0;changed;){changed=!1;for(let k of[...set])assigns.get(k).every(isL)||(set.delete(k),changed=!0)}return set}function emitJs(ast,opts={}){let em=new Emitter(opts.cwd);if(em.marks=!!opts.lineMap,opts.target==="web"&&(em.web=!0,em.map=WEB_MAPPING),ast.type!=="Program")return{code:"",errors:["Se esperaba un nodo Program"],warnings:[],frags:[],lineMap:new Map};let body=ast.body;try{let gdecl=[],findG=x=>{if(!(!x||typeof x!="object")){if(Array.isArray(x)){x.forEach(findG);return}x.type==="GlobalDecl"&&gdecl.push(...x.vars??[]);for(let k in x)k!=="line"&&findG(x[k])}};findG(body);for(let g of gdecl)em.explicitGlobals.add(g),em.globals.add(g),em.declared.add(g),em.web&&em.topVars.add(san(g));em.listVars=computeListVars(body),em.prescan(body),em.countWrites(body),em.rootBody=body,em.markBlockLocals(body),body.forEach(b=>em.topStmts.add(b)),(opts.globals??[]).forEach(g=>em.globals.add(g));let defs=[],inits=[];for(let s of body){let code2=em.stmt(s);code2&&(s.type==="FunctionDef"||s.type==="AsyncFunctionDef"||s.type==="StructDef"||s.type==="EnumDef"?defs:inits).push(code2)}let frags=(opts.frags??[]).map(f=>{if(em.scope={locals:new Set(f.locals??[]),fn:!0},em.awaits=0,f.expr!==void 0)return em.expr(f.expr);let nodes=f.stmts??[],own=[...em.assignedNames(nodes)].filter(v=>!em.globals.has(v));own.forEach(v=>em.scope.locals.add(v));let code2=(own.length?`let ${own.map(san).join(", ")}; `:"")+em.stmts(nodes).replace(/\n\s*/g," ");return em.awaits>0||em.hasAwait(nodes)?`(async () => { ${code2} })();`:code2});!em.web&&gdecl.length&&inits.unshift(`var ${[...new Set(gdecl)].map(san).join(", ")};`);let helpers=[...em.helpers].map(h=>HELPERS[h]);if(em.web&&opts.scoped&&(inits.length||defs.length)){let vars=[...em.topVars],fns=body.filter(x=>(x.type==="FunctionDef"||x.type==="AsyncFunctionDef"||x.type==="StructDef"||x.type==="EnumDef")&&x.name).map(x=>san(x.name)),raw=opts.rawText??"",used=n=>raw!==""&&new RegExp("\\b"+n.replace(/\$/g,"\\$")+"\\b").test(raw),expo=[...fns.filter(used).map(f=>`window.${f} = ${f};`),...vars.filter(v=>!fns.includes(v)&&used(v)).map(v=>`try { Object.defineProperty(window, ${JSON.stringify(v)}, { configurable: true, get: () => ${v}, set: (x) => { ${v} = x; } }); } catch (_) {}`)],wrapped=`(async () => {
${ind([vars.length?`var ${vars.join(", ")};`:"",...defs,...expo].filter(Boolean).join(`
`))}
${opts.awaitWasm?`  await window.__spkWasmReady;
`:""}${ind(inits.join(`
`))}
})().catch(__spkWeb.fail);`;defs.splice(0,defs.length),inits.splice(0,inits.length,wrapped)}else if(em.web&&inits.length){let vars=[...em.topVars],wrapped=`${vars.length?`var ${vars.join(", ")};
`:""}(async () => {
${opts.awaitWasm?`await window.__spkWasmReady;
`:""}${ind(inits.join(`
`))}
})().catch(__spkWeb.fail);`;inits.splice(0,inits.length,wrapped)}let initBlock=inits.filter(Boolean).reduce((acc,cur,i,arr)=>i===0?cur:acc+(arr[i-1].includes(`
`)||cur.includes(`
`)?`

`:`
`)+cur,""),code=[...em.imports,...helpers,...defs,initBlock].filter(Boolean).join(`

`).replace(/\n{3,}/g,`

`).trim()+`
`,lineMap=new Map;if(em.marks){let cur=0;code=code.split(`
`).map((l,i)=>(l=l.replace(/\/\*@L(\d+)\*\//g,(_,n)=>(cur=+n,"")),cur&&lineMap.set(i+1,cur),l)).join(`
`)}return{code,errors:em.errors,warnings:em.warnings,frags,lineMap}}catch(e){return{code:"",errors:[String(e?.message??e)],warnings:em.warnings,frags:[],lineMap:new Map}}}function minJs(src){try{return transformSync(src,"js","full")}catch{return src}}function minCss(src){try{let keep=[],s=src.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|url\([^)]*\)/g,m=>(keep.push(m),`${keep.length-1}`));return s=s.replace(/\/\*[\s\S]*?\*\//g,"").replace(/\s+/g," ").replace(/\s*([{};,>~])\s*/g,"$1").replace(/:\s+/g,":").replace(/;}/g,"}").trim(),s.replace(/\u0001(\d+)\u0002/g,(_,i)=>keep[+i])}catch{return src}}var _jsMin,_cssMin,jsMin=()=>_jsMin??=minJs(A.sporkJs),cssMin=()=>_cssMin??=minCss(A.sporkCss);function shakeCss(css,corpus){let words=new Set(corpus.match(/[\w-]+/g)??[]),prefixes=[...new Set([...corpus.matchAll(/([A-Za-z_][\w-]*-)(?=['"`])/g)].map(m=>m[1]))],used=cls=>words.has(cls)||prefixes.some(pf=>cls.startsWith(pf)),blocks=src=>{let out2=[],i=0;for(;i<src.length;){let j=i,depth=0,q="",headEnd=-1;for(;j<src.length;j++){let ch=src[j];if(q){ch==="\\"?j++:ch===q&&(q="");continue}if(ch==='"'||ch==="'"){q=ch;continue}if(ch==="(")depth++;else if(ch===")")depth--;else if(depth===0&&ch==="{"){headEnd=j;break}else if(depth===0&&ch===";")break}if(headEnd<0){let t=src.slice(i,j+1).trim();t&&out2.push({head:t,body:null}),i=j+1;continue}let d=1,k=headEnd+1;for(q="";k<src.length&&d>0;k++){let ch=src[k];if(q){ch==="\\"?k++:ch===q&&(q="");continue}ch==='"'||ch==="'"?q=ch:ch==="{"?d++:ch==="}"&&d--}out2.push({head:src.slice(i,headEnd).trim(),body:src.slice(headEnd+1,k-1)}),i=k}return out2},splitSel=h=>{let r=[],d=0,q="",cur="";for(let i=0;i<h.length;i++){let ch=h[i];if(q){cur+=ch,ch==="\\"?cur+=h[++i]??"":ch===q&&(q="");continue}if(ch==='"'||ch==="'"){q=ch,cur+=ch;continue}ch==="("||ch==="["?d++:(ch===")"||ch==="]")&&d--,ch===","&&d===0?(r.push(cur),cur=""):cur+=ch}return r.push(cur),r},keyframes=[],shake=src=>{let out2="";for(let b of blocks(src)){if(b.body===null){out2+=b.head+";";continue}if(/^@keyframes|^@-webkit-keyframes/i.test(b.head)){keyframes.push({name:b.head.replace(/^@\S+\s+/,""),text:`${b.head}{${b.body}}`});continue}if(b.head.startsWith("@")){if(/^@(media|supports|layer|container)/i.test(b.head)){let inner=shake(b.body);inner&&(out2+=`${b.head}{${inner}}`)}else out2+=`${b.head}{${b.body}}`;continue}let keep=splitSel(b.head).filter(sel=>{let clean=sel.replace(/\[[^\]]*\]|"[^"]*"|'[^']*'/g,"");for(let m of clean.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g))if(!used(m[1]))return!1;return!0});keep.length&&(out2+=`${keep.join(",")}{${b.body}}`)}return out2},out=shake(css);for(let k of keyframes)out.includes(k.name)&&(out+=k.text);return out}var WS_PLACEHOLDER=59999;function importsSpkuiLib(s,dir){if(!/^[ \t]*import[ \t]+["'](?:spkui|vspk)["']/m.test(s))return!1;let d=resolve(dir);for(let i=0;i<8;i++){for(let n of["spkui.spk","vspk.spk"])if(existsSync(join(d,n))||existsSync(join(d,"libs",n)))return!0;let up=dirname(d);if(up===d)break;d=up}return!1}function normalizeImports(source){let depth=0;return source.split(`
`).map(line=>{let out=depth===0?normalizeImportLine(line):line,code=line.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g,"").replace(/(^|\s)#.*$/,"").replace(/\/\/.*$/,"");for(let ch of code)ch==="{"?depth++:ch==="}"&&depth>0&&depth--;return out}).join(`
`)}function normalizeImportLine(line){return line.replace(/^([ \t]*)import[ \t]+(.+?)[ \t]*$/,(m,ind2,rest)=>{let tail="",c=rest.match(/^(.*?)([ \t]+#.*)$/);c&&(rest=c[1],tail=c[2]);let segs=rest.split(/[;,]/).map(x=>x.trim());return!segs.every(x=>/^(?:"[^"\s;,]+"|'[^'\s;,]+'|[A-Za-z_][\w.-]*(?:=[\w.@/:+~-]+)?)$/.test(x))||segs.length===1&&/^["']/.test(segs[0])?m:ind2+segs.map(x=>`import "${x.replace(/^["']|["']$/g,"")}"`).join("; ")+tail})}function isVisual(source,dir){let s=normalizeImports(source).replace(/^[ \t]*#.*$/gm,"");if(/^[ \t]*window[ \t]+["']/m.test(s))return!0;let hasBlock=/^[ \t]*(app[ \t]+["']|page[ \t]+\w+[ \t]+["']|component[ \t]+\w+[ \t]*[({])/m.test(s);return dir&&!hasBlock&&importsSpkuiLib(s,dir)?!1:/^[ \t]*import[ \t]+["']wasm=/m.test(s)?!0:/^(?:[^\n#]*;)?[ \t]*import[ \t]+["'](web|gui|spkui|pixi|zero|q5|three|three2|turtle|plot|graphics|canvas)["']/m.test(s)||/;[ \t]*import[ \t]+["'](web|gui|spkui|pixi|zero|q5|three|three2|turtle|plot|graphics|canvas)["']/.test(s)||/^[ \t]*(app[ \t]+["']|page[ \t]+\w+[ \t]+["']|component[ \t]+\w+[ \t]*[({])/m.test(s)}function parseVisual(source){let names=Object.keys(JS_MAPPING),userFns=new Set([...source.matchAll(/\b(?:def|fn)\s+([A-Za-z_]\w*[?!]?)/g)].map(m=>m[1])),known=new Set([...names,...userFns,"$backend"]),webFns=new Set(names),errors=[],parseExpr=toks=>{try{let ast=new Parser(toks,known,webFns,!0).parse();for(let pe of ast.__parseErrors__??[])errors.includes(pe)||errors.push(pe);return ast.body[0]??{type:"Literal",value:"null"}}catch{return{type:"Literal",value:"null"}}};try{return{nodes:new UIParser(tokenize(source),parseExpr,known,webFns).parse(),errors}}catch(e){return{nodes:[],errors:[String(e?.message??e)]}}}function parseMeta(source,fallbackTitle="Spork App"){let m={};for(let l of source.split(`
`)){let x=l.match(/^#\s*@(\w+)\s+(.+)$/);x&&(m[x[1]]=x[2].trim().replace(/^["']|["']$/g,""))}return{title:m.title??fallbackTitle,description:m.description??"App creada con Spork",color:m.color??"#6750A4",bgColor:m.bgColor??"#f6f8fa",icon:m.icon??"",windowW:parseInt(m.windowW)||900,windowH:parseInt(m.windowH)||600,fullscreen:m.fullscreen==="true",orientation:["landscape","portrait"].includes(m.orientation)?m.orientation:"any"}}var esc=s=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"),escAttr=s=>esc(s).replace(/"/g,"&quot;"),unq=v=>String(v??"").replace(/^["']|["']$/g,""),isLit=n=>n?.type==="Literal",kebab=s=>s.replace(/([A-Z])/g,"-$1").toLowerCase(),TAG={text:"span",row:"div",col:"div",stack:"div",card:"div",hstack:"div",vstack:"div",grid:"div",badge:"span",container:"div",surface:"div",divider:"hr",link:"a",gap:"div",spacer:"div"},CLS={card:"sz-card sz-center",container:"sz-container",row:"sz-row",hstack:"sz-row",col:"sz-col",stack:"sz-col",vstack:"sz-col",grid:"sz-grid",h1:"sz-h1",h2:"sz-h2",h3:"sz-h3",h4:"sz-h4",p:"sz-p",label:"sz-label",strong:"sz-bold",button:"sz-btn sz-btn-filled",input:"sz-input",textarea:"sz-textarea",select:"sz-select",badge:"sz-badge",ul:"sz-ul",ol:"sz-ol",li:"sz-li",img:"sz-img",hr:"sz-divider",divider:"sz-divider",nav:"sz-nav",footer:"sz-footer"},VARIANT={filled:"sz-btn-filled",outline:"sz-btn-outlined",outlined:"sz-btn-outlined",text:"sz-btn-text",danger:"sz-btn-danger"},VOID=new Set(["input","img","br","hr"]),RADIUS={full:"99px",lg:"16px",md:"12px",sm:"8px",none:"0"},PAD={compact:"6px 12px",normal:"11px 24px",spacious:"14px 28px"};function sub(n,s){if(!s||!n||typeof n!="object")return n;if(Array.isArray(n))return n.map(x=>sub(x,s));if(n.type==="Identifier"&&s.has(n.name))return s.get(n.name);let o={};for(let k in n)o[k]=sub(n[k],s);if((n.type==="Assign"||n.type==="TypedAssign"||n.type==="CompoundAssign")&&typeof n.name=="string"){let r=s.get(n.name);r&&r.type==="Identifier"&&(o.name=r.name)}return o}var ref=(c,f)=>(c.frags.push({...f,locals:c.locals}),`@@F${c.frags.length-1}@@`),expr=(c,n)=>ref(c,{expr:sub(n,c.subst)}),handler=(c,n)=>ref(c,{stmts:sub(n?.type==="Lambda"||n?.type==="Block"?n.body:[n],c.subst),hand:!0}),forId=0;function ui(n,c){switch(n?.type){case"UIText":return uiText(n.value,c);case"UIElement":return element(n,c);case"UIIf":{let alt=n.alternate?.length?`<div class="sz-contents" data-spork-if="${expr(c,{type:"UnaryOp",op:"not",argument:n.test})}">${uiList(n.alternate,c)}</div>`:"";return`<div class="sz-contents" data-spork-if="${expr(c,n.test)}">${uiList(n.consequent,c)}</div>${alt}`}case"UIFor":{let inner={...c,locals:[...c.locals,n.var]},id=`__for${++forId}`;return`<div id="${id}" class="sz-contents" data-spork-for-src="${expr(c,n.iterable)}" data-spork-for-var="${escAttr(n.var)}"></div><template data-spork-for-template="${id}">${uiList(n.body,inner)}</template>`}case"ComponentCall":{let comp=c.comps.get(n.name);if(!comp)return c.warnings.push(`componente '${n.name}' no definido`),"";let s=new Map;for(let p of comp.params??[])s.set(p,{type:"Literal",value:"null"});for(let p of n.props??[])s.set(p.name,sub(p.value,c.subst));let localDefs=(comp.body??[]).filter(x=>x?.type==="StateDef").flatMap(x=>x.vars??[]);if(localDefs.length&&c.state&&c.inst){let id=++c.inst.n;for(let v of localDefs)s.set(v.name,{type:"Identifier",name:`${n.name}_${id}_${v.name}`});for(let v of localDefs)c.state.set(s.get(v.name).name,{value:sub(v.value,s),computed:!!v.computed})}else localDefs.length&&c.warnings.push(`state{} dentro del componente '${n.name}' no se puede usar aqu\xED`);return uiList(comp.body,{...c,subst:s,slot:{nodes:n.children??[],ctx:c}})}case"UISlot":return c.slot?uiList(c.slot.nodes,c.slot.ctx):(c.warnings.push("'slot' solo tiene sentido dentro de un component"),"");case"RawHtml":return(n.code??"").trim();case"RawJs":return`<script>${n.code}</script>`;case"RawTs":{let js=n.code;try{js=transformSync(n.code,"ts")}catch{}return`<script>${js}</script>`}case"Literal":case"InterpolatedString":case"Identifier":case"BinaryOp":case"Call":case"PropAccess":case"IndexAccess":case"Ternary":case"RawExpr":return uiText(n,c);case"RawKotlin":return"";case"StateDef":case"StateLoadDef":case"FunctionDef":case"AsyncFunctionDef":case"Assign":case"TypedAssign":return"";default:return n?.type&&c.warnings.push(`'${n.type}' no se admite dentro de la UI`),""}}var TEXTY=new Set(["Literal","InterpolatedString","RawExpr"]),uiList=(ns,c)=>(ns??[]).map(n=>ui(n,c)).join("");function uiText(v,c){return isLit(v)?`<span>${esc(unq(v.value))}</span>`:v?.type==="RawExpr"?`<span>${esc(unq(v.code))}</span>`:`<span data-spork-text="${expr(c,v)}"></span>`}var CHART_PROPS=["type","label","title","xlabel","ylabel","xs","ys"],CHART_JS=`<script>(function(){if(window.__sporkChart)return;window.__sporkChart=1;
var COLORS=['#4d96ff','#ff6b6b','#6bcb77','#ffd93d','#ff922b','#cc5de8','#20c997','#f06595','#03dac6','#a78bfa'];
function load(cb){if(window.Chart)return cb();var q=window.__sporkChartQ;if(q){q.push(cb);return}window.__sporkChartQ=[cb];var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js';s.onload=function(){var l=window.__sporkChartQ;window.__sporkChartQ=null;l.forEach(function(f){f()})};document.head.appendChild(s)}
function arr(v){if(v==null||v==='')return[];if(Array.isArray(v))return v;v=String(v);if(v.charAt(0)==='['){try{return JSON.parse(v)}catch(e){}}return v.split(',')}
function draw(el){
  var g=function(k){return el.getAttribute('data-'+k)};
  var type=g('type')||'bar',label=g('label')||'',title=g('title')||'',xl=g('xlabel')||'',yl=g('ylabel')||'';
  var xs=arr(g('xs')),ys=arr(g('ys')).map(Number);
  var key=[type,label,title,xl,yl,g('xs'),g('ys')].join('|');
  if(el.__ck===key)return;el.__ck=key;
  load(function(){
    var cv=el.querySelector('canvas');if(!cv){cv=document.createElement('canvas');el.appendChild(cv)}
    if(cv.__c)cv.__c.destroy();
    var round=type==='pie'||type==='doughnut',col=COLORS[0];
    var data=type==='scatter'?ys.map(function(y,i){return{x:Number(xs[i]),y:y}}):ys;
    var ds={label:label,data:data,borderColor:col,borderWidth:2,fill:type==='line',tension:0.3,
      backgroundColor:round?ys.map(function(_,i){return COLORS[i%COLORS.length]}):col+(type==='line'?'33':'99')};
    cv.__c=new Chart(cv,{type:type,data:{labels:type==='scatter'?undefined:xs,datasets:[ds]},
      options:{responsive:true,plugins:{title:{display:!!title,text:title},legend:{display:round}},
        scales:round?{}:{x:{title:{display:!!xl,text:xl}},y:{title:{display:!!yl,text:yl}}}}});
  });
}
var t=0;function scan(){if(t)return;t=requestAnimationFrame(function(){t=0;document.querySelectorAll('.sz-chart').forEach(draw)})}
new MutationObserver(scan).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['data-type','data-label','data-title','data-xlabel','data-ylabel','data-xs','data-ys']});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',scan);else scan();
})();</script>`;function staticChartVal(v){return isLit(v)?unq(v.value):v?.type==="ArrayLiteral"&&(v.elements??[]).every(isLit)?JSON.stringify(v.elements.map(e=>unq(e.value))):null}function chartEl(n,c){let attrs=[],reactive=[],style="max-width:600px;margin:16px auto;width:100%";for(let p of n.props??[])if(CHART_PROPS.includes(p.name)){let sv=staticChartVal(p.value);sv!==null?attrs.push(`data-${p.name}="${escAttr(sv)}"`):reactive.push(`${JSON.stringify("data-"+p.name)}:${expr(c,p.value)}`)}else p.name==="width"&&isLit(p.value)?style=style.replace("max-width:600px",`max-width:${/^\d+$/.test(unq(p.value.value))?unq(p.value.value)+"px":unq(p.value.value)}`):c.warnings.push(`<chart>: propiedad '${p.name}' no reconocida (usa ${CHART_PROPS.join(", ")})`);n.id&&attrs.unshift(`id="${escAttr(n.id)}"`),reactive.length&&attrs.push(`data-spork-attrs="${escAttr(`{${reactive.join(",")}}`)}"`);let once2=!c.frags.__chartJs;return c.frags.__chartJs=!0,`<div class="sz-chart" style="${escAttr(style)}" ${attrs.join(" ")}></div>${once2?CHART_JS:""}`}function element(n,c){if(n.tag==="chart")return chartEl(n,c);if(n.tag==="sketch")return c.warnings.push(`<${n.tag}> no est\xE1 soportado en esta versi\xF3n`),"";let tag=TAG[n.tag]??n.tag,attrs=[],onAttr=[],reactive=[],style=[],props=n.props??[],cls=CLS[n.tag]??"",dynCls="",inner=null,prop=name=>props.find(p=>p.name===name)?.value,lit=name=>{let v=prop(name);return isLit(v)?unq(v.value):null},on=(evt,v)=>onAttr.push(`${evt.replace(/^@|^on/i,"").toLowerCase()}:${handler(c,v)}`);n.id&&attrs.push(`id="${escAttr(n.id)}"`);for(let p of props){let name=p.name,v=p.value;if(name.startsWith("@")||/^on[A-Z]/.test(name))on(name,v);else if(name==="x-show"||name==="x-if")attrs.push(`data-spork-if="${expr(c,v)}"`);else if(name==="x-text"||name==="text"&&!isLit(v)&&v?.type!=="RawExpr")attrs.push(`data-spork-text="${expr(c,v)}"`);else if(name==="text")inner=esc(unq(isLit(v)?v.value:v.code));else if(name==="bind")attrs.push(`data-spork-bind="${expr(c,isLit(v)?{type:"Identifier",name:unq(v.value)}:v)}"`);else if(name==="class")isLit(v)?cls=(cls+" "+unq(v.value)).trim():dynCls=expr(c,v);else if(name==="style")isLit(v)?style.push(unq(v.value)):v?.type==="HashLiteral"&&v.pairs.every(([,x])=>isLit(x))?style.push(v.pairs.map(([k,x])=>`${kebab(unq(k.value??k.name))}:${unq(x.value)}`).join(";")):attrs.push(`data-spork-style="${expr(c,v)}"`);else if(name==="bgColor"&&isLit(v))style.push(`background:${unq(v.value)}`);else if(name==="textColor"&&isLit(v))style.push(`color:${unq(v.value)}`);else if(name==="borderWidth"&&isLit(v))style.push(`border:${unq(v.value)} solid ${lit("borderColor")??"#ccc"}`);else if(name==="borderRadius"&&isLit(v))style.push(`border-radius:${RADIUS[unq(v.value)]??unq(v.value)}`);else if(name==="align"&&isLit(v)&&["col","row","card","page"].includes(n.tag)){let a=unq(v.value);style.push(a==="center"?"align-items:center;text-align:center":a==="end"||a==="right"?"align-items:flex-end;text-align:right":"align-items:flex-start;text-align:left")}else if(name==="padding"&&isLit(v))style.push(`padding:${PAD[unq(v.value)]??unq(v.value)}`);else{if(name==="borderColor"||name==="label"||name==="size"&&(n.tag==="gap"||n.tag==="spacer"))continue;if(name.startsWith("x-"))reactive.push(`${JSON.stringify(name.slice(2))}:${expr(c,v)}`);else if(name==="variant"&&n.tag==="button"&&isLit(v))cls=cls.replace("sz-btn-filled","")+" "+(VARIANT[unq(v.value)]??"sz-btn-filled");else if(isLit(v)){let s=unq(v.value);s==="true"?attrs.push(escAttr(name)):s!=="false"&&attrs.push(`${escAttr(name)}="${escAttr(s)}"`)}else reactive.push(`${JSON.stringify(name)}:${expr(c,v)}`)}}for(let e of n.events??[])on(e.name,e.value);if(n.tag==="gap"||n.tag==="spacer"){let k=n.children??[],k0=k.length===1?k[0]?.type==="UIText"?k[0].value:k[0]:null,pos=isLit(k0)?unq(k0.value):k0?.type==="RawExpr"?unq(k0.code):null,s=lit("size")??pos,z=s?/^\d+(\.\d+)?$/.test(s)?s+"px":s:"2rem";style.push(`width:${z};height:${z};flex:none`),inner=""}cls&&attrs.push(`class="${escAttr(cls)}"`),dynCls&&reactive.push(`"class":${JSON.stringify(cls.replace(/\s+/g," ").trim()+" ")} + (${dynCls})`),onAttr.length&&attrs.push(`data-spork-on="${onAttr.join(";")}"`),style.length&&attrs.push(`style="${escAttr(style.join(";"))}"`),reactive.length&&attrs.push(`data-spork-attrs="${escAttr(`{${reactive.join(",")}}`)}"`);let open=`<${tag}${attrs.length?" "+attrs.join(" "):""}>`;if(VOID.has(tag)){let l=lit("label");return l?`<label class="sz-field"><span class="sz-label">${esc(l)}</span>${open}</label>`:open}if(inner===null){let kids=n.children??[],only=kids.length===1?kids[0]?.type==="UIText"?kids[0].value:TEXTY.has(kids[0]?.type)?kids[0]:null:null;only&&isLit(only)?inner=esc(unq(only.value)):only?.type==="RawExpr"?inner=esc(unq(only.code)):inner=uiList(kids,c)}return`${open}${inner}</${tag}>`}var PROC_SERVER=`const __procs = new Map<number, any>(); let __pn = 0;
const __procBase = (Bun.env.SPORK_SCRIPT_DIR || import.meta.dir) as string;
const __procPush = (o: any) => { try { (globalThis as any).__ws?.send(JSON.stringify(o)); } catch {} };
async function spk_proc_open(path: string) {
  const { resolve, sep } = await import('node:path');
  let f = resolve(__procBase, String(path));
  if (!/\\.[A-Za-z0-9]+$/.test(f)) { const t = [process.platform === 'win32' ? f + '.exe' : f, f + '.py']; for (const c of t) if (await Bun.file(c).exists()) { f = c; break; } }   // sin extensi\xF3n: .exe / binario / .py
  if (f !== __procBase && !f.startsWith(__procBase + sep)) throw new Error('proc: solo ficheros dentro de la carpeta de la app: ' + path);
  if (!(await Bun.file(f).exists())) throw new Error('proc: no existe ' + path);
  const ext = f.split('.').pop()!.toLowerCase();
  const cmd = ext === 'py' ? (Bun.which('uv') ? [Bun.which('uv')!, 'run', '-q', '--no-project', f] : [Bun.which('python3') ?? Bun.which('python') ?? 'python', '-u', f]) : (ext === 'js' || ext === 'ts' || ext === 'mjs') ? [process.execPath, 'run', f] : [f];
  const id = ++__pn;
  const p = Bun.spawn(cmd, { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe', cwd: __procBase, env: { ...process.env, SPORK_SCRIPT_DIR: __procBase }, windowsHide: true });
  __procs.set(id, p);
  const pump = async (s: ReadableStream<Uint8Array>, k: string) => {
    const dec = new TextDecoder(); let buf = '';
    for await (const ch of s as any) { buf += dec.decode(ch, { stream: true }); let i; while ((i = buf.indexOf('\\n')) >= 0) { __procPush({ ev: 'proc', pid: id, k, line: buf.slice(0, i).replace(/\\r$/, '') }); buf = buf.slice(i + 1); } }
    if (buf) __procPush({ ev: 'proc', pid: id, k, line: buf });
  };
  const o = pump(p.stdout, 'out'), e = pump(p.stderr, 'err');
  p.exited.then(async c => { await Promise.all([o, e]); __procs.delete(id); __procPush({ ev: 'proc', pid: id, k: 'exit', code: c }); });
  return id;
}
function spk_proc_send(id: number, line: string) { const p = __procs.get(id); if (!p) return false; p.stdin.write(String(line).endsWith('\\n') ? String(line) : line + '\\n'); p.stdin.flush(); return true; }
function spk_proc_close(id: number) { const p = __procs.get(id); if (p) { try { p.kill(); } catch {} __procs.delete(id); } return true; }
process.on('exit', () => { for (const p of __procs.values()) { try { p.kill(); } catch {} } });`,PROC_FNS=["spk_proc_open","spk_proc_send","spk_proc_close"];function usesProcCall(n){if(!n||typeof n!="object")return!1;if(Array.isArray(n))return n.some(usesProcCall);if(n.type==="Call"&&!n.isMethod&&n.name==="proc")return!0;for(let k in n)if(k!=="type"&&usesProcCall(n[k]))return!0;return!1}function rawCode(n,cwd,warnings,read){let code=n.code??"",m=code.trim().match(/^use\s*[:=]\s*["']([^"']+)["']$/);if(!m)return code;let text=read(m[1]);return text===null?(warnings.push(`use: "${m[1]}" no encontrado (${cwd})`),""):text}function backendCalls(nodes){let out=[],isB=n=>n?.type==="Call"&&n.isMethod&&n.object?.type==="Identifier"&&n.object.name==="$backend",walk=n=>{if(!n||typeof n!="object")return;if(Array.isArray(n))return n.forEach(walk);let v=n.type==="Assign"?n.value?.type==="Await"?n.value.argument:n.value:n.type==="Await"?n.argument:n;if(isB(v)){out.push({fn:v.name,args:(v.args??[]).map(a=>a?.type==="Identifier"?a.name:null),result:n.type==="Assign"?n.name:null}),n.args&&walk(n.args);return}for(let k in n)k!=="type"&&walk(n[k])};return walk(nodes),out}function buildBackend(bun,py,all,globals,cwd,warnings,errors,read,extra={code:"",fns:[]}){if(!bun.length&&!py.length&&!extra.fns.length)return null;let parts=[],fns=[...extra.fns];extra.code&&parts.push(extra.code);for(let n of bun){let code=rawCode(n,cwd,warnings,read);parts.push(code);for(let m of code.matchAll(/(?:^|\n)\s*(?:export\s+)?(?:async\s+)?function\s+(\w+)\s*\(/g))fns.push(m[1]);for(let m of code.matchAll(/(?:^|\n)\s*(?:export\s+)?const\s+(\w+)\s*=\s*(?:async\s*)?(?:\(|function\b|\w+\s*=>)/g))fns.push(m[1])}let calls=backendCalls(all),ci=0,inl=0;for(let n of py)try{let code=rawCode(n,cwd,warnings,read),def=code.match(/^\s*def\s+(\w+)\s*\(([^)]*)\)/m),name,params,out;if(def)name=def[1],params=def[2].split(",").map(p=>p.trim().split(":")[0].trim().split("=")[0].trim()).filter(Boolean);else{let site=calls[ci++];if(!site){let used=detectUsedVars(code,globals),fn=`py_blk${++inl}`;parts.push(`async function ${fn}(${used.join(", ")}) {
  ${emitPythonBlock(code,new Set(used),n.line??0,void 0,!0)}
  const __vars: Record<string, any> = {};
  for (const k of ${JSON.stringify([...new Set([...used,...detectPyAssignedVars(code)])])}) if ((globalThis as any)[k] !== undefined) __vars[k] = (globalThis as any)[k];
  return { vars: __vars, out: (globalThis as any).__pyOut ?? '' };
}`),fns.push(fn),n.__slot&&(n.__slot.code=`{ const __r = await $backend.${fn}(${used.map(u=>`typeof ${u} !== 'undefined' ? ${u} : null`).join(", ")}); Object.assign(globalThis, __r.vars); __spkWeb.write(__r.out); }`);continue}name=site.fn,params=site.args.map((a,i)=>a??`__arg${i}`),out=site.result?[site.result]:void 0}let res=def||!out?"globalThis.__result__":`globalThis[${JSON.stringify(out[0])}]`;parts.push(`async function ${name}(${params.join(", ")}) {
  ${params.map(p=>`globalThis[${JSON.stringify(p)}] = ${p};`).join(" ")}
  ${emitPythonBlock(code,new Set(params),n.line??0,out)}
  return ${res};
}`),fns.push(name)}catch(e){errors.push(String(e?.message??e))}let names=[...new Set(fns)].filter(f=>!f.startsWith("__"));return`// backend generado por spork (bun{} / python{})
${parts.join(`

`)}

const __fns: Record<string, Function> = { ${names.join(", ")} };
const __okOrigin = (o: string | null) => { if (!o || o === 'null') return true; try { const h = new URL(o).hostname; return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.localhost'); } catch { return false; } };
const __srv = Bun.serve({
  hostname: '127.0.0.1', port: Number(Bun.env.SPORK_WS_PORT ?? 0),
  fetch(req, server) {
    if (!__okOrigin(req.headers.get('origin'))) return new Response('forbidden', { status: 403 });
    return server.upgrade(req) ? undefined : new Response('WS only', { status: 400 });
  },
  websocket: { async message(ws, msg) {
    (globalThis as any).__ws = ws;
    const { id, fn, args } = JSON.parse(String(msg));
    try { ws.send(JSON.stringify({ id, result: (await __fns[fn]?.(...(args ?? []))) ?? null })); }
    catch (e: any) { ws.send(JSON.stringify({ id, error: String(e?.message ?? e) })); }
  } },
});
(globalThis as any).__sporkWsPort = __srv.port;
Bun.write(Bun.stderr, 'WS_PORT=' + __srv.port + '\\n');
`}function emitWeb(nodes,meta,opts){let errors=[],warnings=[],read=opts.read??(()=>null),comps=new Map,prog=[],bun=[],py=[],headHtml=[],bodyHtml=[],rawJs=[],pages=[],app,SKIP=new Set(["RawExpr","Import","_ResolvedImport"]),take=(n,lib)=>{switch(n?.type){case"AppDef":app=n,(n.components??[]).forEach(x=>comps.set(x.name,x));break;case"PageDef":pages.push(n);break;case"ComponentDef":comps.set(n.name,n);break;case"RawBun":bun.push(n);break;case"IfStatement":if(lib&&n.test?.type==="Identifier"&&n.test.name==="__main__")break;prog.push(n);break;case"FunctionDef":case"AsyncFunctionDef":{let only=(n.body??[]).length===1&&n.body[0]?.type==="RawBun"?n.body[0]:null;if(!only||!n.name){prog.push(n);break}let ps=(n.params??[]).map(q=>typeof q=="string"?q:q?.name).filter(Boolean).join(", ");bun.push({...only,code:`async function ${n.name}(${ps}) {
${only.code??""}
}`}),prog.push({...n,body:[{type:"RawJs",code:`return $backend.${n.name}(${ps});`}]});break}case"RawPython":py.push(n),/^\s*def\s+\w+\s*\(/m.test(n.code??"")||(n.__slot={type:"RawJs",code:""},prog.push(n.__slot));break;case"RawHtml":(lib?headHtml:bodyHtml).push(minHtmlScripts((n.code??"").trim()));break;case"RawJs":rawJs.push(minLib(n.code??"","js"));break;case"RawTs":{try{rawJs.push(minLib(transformSync(n.code??"","ts"),"js"))}catch{rawJs.push(n.code??"")}break}case"RawKotlin":break;case"WasmcBlock":break;case"Import":if(n.kind&&n.src&&(n.alias||n.names?.length)){prog.push(n);break}if(n.kind&&n.src){let tag=`<script src="${escAttr(n.src)}"></script>`;headHtml.includes(tag)||headHtml.push(tag)}break;case"RawRust":case"WasiBlock":case"WasmBlock":if(n.type==="WasmBlock"&&opts.wasmBoot)break;warnings.push(`${n.type}: ignorado en Spork web`);break;case"TargetBlock":n.target==="web"&&(n.body??[]).forEach(x=>take(x,lib));break;case void 0:break;default:!SKIP.has(n.type)&&!(n.type==="Literal"&&n.value==="null")&&prog.push(n)}};if(opts.wasmBoot){headHtml.push(`<script>${safeInline(opts.wasmBoot)}</script>`);let seen=new Set,wrap=x=>{if(!(!x||typeof x!="object"||seen.has(x))){if(seen.add(x),Array.isArray(x)){x.forEach(wrap);return}if(x.type==="RawJs"&&typeof x.code=="string"&&!x.__wasmWrapped){x.code=`window.__spkWasmReady.then(function(){
${x.code}
});`,x.__wasmWrapped=!0;return}for(let k of Object.keys(x))k!=="parent"&&wrap(x[k])}};for(let n of nodes)n&&n.type!=="RawJs"&&wrap(n)}for(let n of nodes)take(n,!!n.__lib);let bodies=[];app&&bodies.push({node:{body:app.body??[]},page:!1});for(let p of[...app?.pages??[],...pages])bodies.push({node:p,page:!0});let script=!bodies.length;script&&!prog.length&&!rawJs.length&&!bodyHtml.length&&!headHtml.length&&errors.push("No hay ning\xFAn bloque app ni page ni c\xF3digo en el archivo");let state=new Map,loads=[],servers=[],uiBodies=[],multi=(app?.pages??[]).length+pages.length>1;for(let{node,page}of bodies){let body2=node.body??[],sd=body2.filter(x=>x.type==="StateDef"),vars=sd.length?sd.flatMap(x=>x.vars):body2.filter(x=>x.type==="Assign"||x.type==="TypedAssign").map(x=>({name:x.name,value:x.value,computed:!1}));for(let v of vars)state.set(v.name,{value:v.value,computed:!!v.computed});for(let x of body2)x.type==="StateLoadDef"?loads.push(x):x.type==="LoadServerDef"?(opts.serverless?loads:servers).push(x):(x.type==="FunctionDef"||x.type==="AsyncFunctionDef"||x.type==="StructDef"||x.type==="EnumDef")&&prog.push(x);let ui2=body2.filter(x=>!["StateDef","StateLoadDef","LoadServerDef","Assign","TypedAssign","FunctionDef","AsyncFunctionDef","StructDef","EnumDef"].includes(x.type));uiBodies.push({route:page&&multi?node.route??"/":null,nodes:ui2})}multi&&state.set("__route",{value:{type:"Literal",value:`"${(app?.pages?.[0]??pages[0]).route??"/"}"`},computed:!1});let ctx={frags:[],locals:[],comps,warnings,state,inst:{n:0}},html=uiBodies.map(b=>{let inner=uiList(b.nodes,ctx);return b.route===null?inner:`<div class="sz-contents" data-spork-if="${ref(ctx,{expr:{type:"BinaryOp",op:"==",left:{type:"Identifier",name:"__route"},right:{type:"Literal",value:JSON.stringify(b.route)}}})}">${inner}</div>`}).join(`
`),names=[...state.keys()],initIdx=names.map(n=>ctx.frags.push({expr:state.get(n).value,locals:[]})-1),loadIdx=loads.map(l=>ctx.frags.push({stmts:l.body??[],locals:[]})-1),topNames=new Set([...names,...prog.filter(x=>x.type==="Assign"||x.type==="TypedAssign").map(x=>x.name)]),assignedIn=(n,out)=>{if(!n||typeof n!="object")return out;if(Array.isArray(n))return n.forEach(x=>assignedIn(x,out)),out;(n.type==="Assign"||n.type==="TypedAssign")&&typeof n.name=="string"&&out.add(n.name);for(let k in n)k!=="type"&&assignedIn(n[k],out);return out},srvAssigned=servers.map(l=>[...assignedIn(l.body??[],new Set)].filter(v=>state.has(v))),srvGlobals=[...new Set(srvAssigned.flat())],extra={code:"",fns:[]};if(servers.length){let rr=emitJs({type:"Program",body:[]},{cwd:opts.cwd,globals:srvGlobals,frags:servers.map(l=>({stmts:l.body??[],locals:[]}))});errors.push(...rr.errors),warnings.push(...rr.warnings);let fnCode=servers.map((_,k)=>{let f=rr.frags[k]??"",vs=srvAssigned[k].join(", ");return`async function spk_load_${k}() {
  ${vs?`let ${vs};
  `:""}${/^\(async \(\) =>/.test(f)?"await "+f:f}
  return { ${vs} };
}`});extra={code:[rr.code.trim(),...fnCode].filter(Boolean).join(`

`),fns:servers.map((_,k)=>`spk_load_${k}`)}}usesProcCall([prog,bodies.map(b=>b.node)])&&(extra={code:[extra.code,PROC_SERVER].filter(Boolean).join(`

`),fns:[...extra.fns,...PROC_FNS]});let backend=buildBackend(bun,py,[prog,bodies.map(b=>b.node)],topNames,opts.cwd,warnings,errors,read,extra),r=emitJs({type:"Program",body:prog},{cwd:opts.cwd,globals:names,frags:ctx.frags,target:"web",scoped:script,rawText:[...rawJs,...bodyHtml,...headHtml].join(`
`),awaitWasm:!!(opts.wasmBoot||opts.awaitWasm)});errors.push(...r.errors),warnings.push(...r.warnings,...ctx.warnings);let F=i=>r.frags[i]??"null",hoisted=[],callOf=i=>{let f=ctx.frags[i];if(!f.hand)return F(i);let code=F(i).replace(/^\(async \(\) => \{/,"return (async () => {"),loc=f.locals??[];return hoisted.push(`function __h${i}(event${loc.map(l=>", "+l).join("")}) {
  if (event && event.type === 'submit') event.preventDefault();
  let __r; try { __r = (() => { ${code} })(); } catch (__e) { console.error('[handler]', __e); throw __e; } finally { Spork.refresh(); }
  if (__r && __r.then) __r.then(Spork.refresh, Spork.refresh);
  return __r;
}`),`__h${i}($event${loc.map(l=>", "+l).join("")})`},body=(s=>s.replace(/@@F(\d+)@@/g,(_,i)=>escAttr(callOf(+i))))(html),hasComputed=names.some(n=>state.get(n).computed),stateJs=`window.__state = {};
`+names.map(n=>state.get(n).computed?"":`Object.defineProperty(window, ${JSON.stringify(n)}, { configurable: true, enumerable: true, get: () => __state[${JSON.stringify(n)}], set: v => { Spork.set(${JSON.stringify(n)}, v); } });`).filter(Boolean).join(`
`),computedJs=names.map((n,k)=>state.get(n).computed?`Object.defineProperty(window, ${JSON.stringify(n)}, { configurable: true, enumerable: true, get: () => (${F(initIdx[k])}) });`:"").filter(Boolean).join(`
`),stateInit=names.map((n,k)=>state.get(n).computed?"":`Spork.init({ ${JSON.stringify(n)}: (${F(initIdx[k])}) });`).filter(Boolean).join(`
`),watchJs=hasComputed?names.filter(n=>!state.get(n).computed).map(n=>`Spork.watch(${JSON.stringify(n)}, () => Spork.refresh());`).join(`
`):"",loadJs=loadIdx.map(i=>`(async () => { try { ${F(i)} } catch (e) { console.error('[state_load]', e); } finally { Spork.refresh(); } })();`).join(`
`),serverLoadJs=servers.map((_,k)=>`(async () => { try { const __r = await $backend.spk_load_${k}(); Object.assign(globalThis, __r); } catch (e) { console.error('[load_server]', e); } finally { Spork.refresh(); } })();`).join(`
`),usesBackend=backend!==null||/\$backend\b/.test(JSON.stringify(ctx.frags)),rtCorpus=[body,bodyHtml.join(`
`),headHtml.join(`
`),r.code,hoisted.join(`
`),rawJs.join(`
`),computedJs,stateInit,watchJs,loadJs,serverLoadJs,multi?ROUTER:"",usesBackend?BACKEND_CLIENT:""].join(`
`),needsRt=!script&&(names.length>0||/\bSpork\b|data-spork-|\b(state|batch|watch)\s*\(|__state\b/.test(rtCorpus)),RT_JS=needsRt?jsMin():"",doc=`<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="theme-color" content="${escAttr(meta.color)}">
<title>${esc(meta.title)}</title>
<!--HEAD-->
${script?"":opts.assetsPrefix!==void 0?`<link rel="stylesheet" href="${opts.assetsPrefix}spork.min.css">
`:`<style>${safeInline(shakeCss(cssMin(),['<div class="sz-page"><pre class="sz-console">',body,bodyHtml.join(`
`),headHtml.join(`
`),r.code,hoisted.join(`
`),rawJs.join(`
`),WEB_RUNTIME,RT_JS,ROUTER,BACKEND_CLIENT].join(`
`)))}</style>
`}<style>${script?rawJs.length||headHtml.some(h=>h.includes("<script>"))||/\bdocument\.(createElement|getElementById|querySelector|body)|\bcanvas\b/.test(r.code)?CONSOLE_CSS.replace(/html,body\{margin:0;height:100%;background:#111\}/,"html,body{margin:0;height:100%;background:#f6f8fa}"):CONSOLE_CSS:theme(meta)}</style>${headHtml.length?`
`+headHtml.join(`
`):""}
</head>
<body>
<div id="app"><div class="sz-page">
${body}
${script?`<pre id="spork-console" class="sz-console"></pre>
<script>(function(){var a=document.getElementById("app"),h=document.documentElement;function f(){var c=!!a.querySelector("canvas");a.classList.toggle("sz-hc",c);h.classList.toggle("sz-hc",c)}f();new MutationObserver(f).observe(a,{childList:true,subtree:true})})()</script>`:""}
${bodyHtml.join(`
`)}
</div></div>
${usesBackend?`<script>window.__bunPort = ${WS_PLACEHOLDER};
${BACKEND_CLIENT}</script>
`:""}${script||!needsRt?"":opts.assetsPrefix!==void 0?`<script src="${opts.assetsPrefix}spork.min.js"></script>
`:`<script>${safeInline(jsMin())}</script>
`}<script>
${script?WEB_RUNTIME:"/*@@RT@@*/"}${stateJs}
${safeInline(r.code)}
${safeInline(hoisted.join(`
`))}
${computedJs}
${stateInit}
${watchJs}
${opts.wasmBoot?safeInline(`window.__spkWasmReady.then(function(){
${rawJs.join(`
`)}
window.__spkWasmIsReady=true;window.dispatchEvent(new Event('spork-wasm-ready'));
}).catch(function(e){console.error('wasm:',e);var d=document.createElement('pre');d.style.color='#c00';d.textContent='Error cargando wasm: '+e;document.body.prepend(d);});`):safeInline(rawJs.join(`
`))}
${multi?ROUTER:""}
${loadJs}
${serverLoadJs}
</script>
</body>
</html>
`;return doc=doc.replace("/*@@RT@@*/",()=>doc.includes("__spkWeb")?WEB_RUNTIME:""),{html:doc,backend,meta,errors,warnings,...opts.assetsPrefix!==void 0&&!script?{assets:{...needsRt?{[`${opts.assetsPrefix}spork.min.js`]:jsMin()}:{},[`${opts.assetsPrefix}spork.min.css`]:shakeCss(cssMin(),doc+`
`+RT_JS)}}:{}}}function theme(m){let rgb=h=>{let x=h.replace("#","").padEnd(6,"0");return[0,2,4].map(i=>parseInt(x.slice(i,i+2),16)||0)},[r,g,b]=rgb(m.bgColor),dark=(.299*r+.587*g+.114*b)/255<.4,surface=dark?"#"+[r,g,b].map(v=>Math.round(v*.9).toString(16).padStart(2,"0")).join(""):"#ffffff";return`:root{--sz-primary:${m.color};--sz-bg:${m.bgColor};--sz-surface:${surface};--sz-on-surface:${dark?"#e6e1e5":"#1c1b1f"}}`}var ROUTER=`window.go = p => { __route = p; location.hash = p; };
window.__sporkGo = window.go;   // nombre antiguo (ejemplos anteriores)
Spork.set('__route', location.hash.slice(1) || __route);
addEventListener('hashchange', () => { __route = location.hash.slice(1) || '/'; });`,CONSOLE_CSS="html,body{margin:0;height:100%;background:#111}#spork-console{position:fixed;inset:0;box-sizing:border-box;margin:0;padding:12px 16px;overflow:auto;background:#111;color:#e6e6e6;font:14px/1.45 ui-monospace,Consolas,monospace;white-space:pre-wrap;word-break:break-word}#spork-console:empty{display:none}html:has(canvas),html:has(canvas) body{background:#f6f8fa}#app:has(canvas) #spork-console{top:auto;max-height:30vh;border-top:1px solid #333}html.sz-hc,html.sz-hc body{background:#f6f8fa}#app.sz-hc #spork-console{top:auto;max-height:30vh;border-top:1px solid #333}",minLib=(code,loader)=>{if(!code||code.length<2e3||/\btypeof\s+(exports|module|define)\b/.test(code))return code;try{let out=transformSync(code,loader,"ws");return out&&out.length?out:code}catch{return code}},minHtmlScripts=html=>html.replace(/<script>([\s\S]*?)<\/script>/g,(m,js)=>{let o=minLib(js,"js");return o===js?m:"<script>"+o+"</script>"}),safeInline=code=>code.replace(/<\/script/gi,"<\\/script"),BACKEND_CLIENT=`(() => {
  let ws, id = 0; const P = {}, Q = [];
  const open = () => { if (ws && ws.readyState < 2) return;
    ws = new WebSocket('ws://127.0.0.1:' + window.__bunPort);
    ws.onopen = () => Q.splice(0).forEach(m => ws.send(m));
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.ev) { (window.__bkEv || []).forEach(f => f(m)); return; } const p = P[m.id]; if (!p) return; delete P[m.id]; m.error ? p.rej(new Error(m.error)) : p.res(m.result); };
    ws.onclose = () => { ws = null; }; };
  window.$backend = new Proxy({}, { get: (_, fn) => (...a) => new Promise((res, rej) => {
    const i = ++id; P[i] = { res, rej }; const m = JSON.stringify({ id: i, fn, args: a });
    open(); ws.readyState === 1 ? ws.send(m) : Q.push(m); }) });
})();`;var NPM=/^(@[\w.-]+\/)?[\w.-]+(@[^/\s]+)?(\/\S*)?$/;function parseImportSpec(path,legacy=!0){let m=/^(cdn|js|wasm)=(.*)$/i.exec(path.trim());if(!m)return legacy?/^https?:\/\//i.test(path)?{kind:"cdn",src:path}:/\.js$/i.test(path)&&!/^(\.{1,2}\/|\/|[a-z]+:)/i.test(path)?{kind:"js",src:"assets/"+path,file:path}:null:null;let kind=m[1].toLowerCase(),rest=m[2].trim(),bad=e=>({kind,src:"",error:e});if(!rest)return bad(`import "${kind}=": falta ${kind==="cdn"?"el paquete o la URL":"el archivo"}`);if(kind==="wasm"){if(!/\.wasm$/i.test(rest)&&!/[./\\]/.test(rest)){let r2=rest+".wasm";return{kind,src:"assets/"+r2,file:r2}}return/^[a-z]+:|^\/|\.\.(\/|\\)|^\.\.$/i.test(rest)||!/\.wasm$/i.test(rest)?bad(`import "wasm=${rest}": usa un archivo .wasm dentro de assets/ (generado con #@wasm)`):{kind,src:"assets/"+rest.replace(/\\/g,"/"),file:rest.replace(/\\/g,"/")}}if(kind==="js")return/^[a-z]+:|^\/|\.\.(\/|\\)|^\.\.$/i.test(rest)?bad(`import "js=${rest}": usa un archivo dentro de assets/ (sin rutas absolutas ni "..")`):{kind,src:"assets/"+rest.replace(/\\/g,"/"),file:rest.replace(/\\/g,"/")};if(/^https?:\/\//i.test(rest))return{kind,src:rest};if(!NPM.test(rest))return bad(`import "cdn=${rest}": no es un paquete npm (nombre@versi\xF3n[/archivo]) ni una URL https://`);let head=(rest.startsWith("@")?rest.slice(1):rest).split("/")[rest.startsWith("@")?1:0],spec={kind,src:"https://cdn.jsdelivr.net/npm/"+rest};return head.includes("@")||(spec.warning=`import "cdn=${rest}": sin versi\xF3n fijada \u2014 usa cdn=${rest}@x.y.z para que la app no se rompa si la librer\xEDa cambia`),spec}function wasmImportBoot(wasmName,meta,prefix="assets/"){if(meta.kind==="emscripten"){let g=meta.global||meta.factory,g2=/Init$/.test(meta.factory??"")?meta.factory.replace(/Init$/,""):"",fac=/^[\w$.]+$/.test(meta.factory??"")?meta.factory:"";return`window.__spkWasmReady=(async function(){if(location.protocol==='file:')throw new Error('abre la p\xE1gina por http, no con doble clic: el navegador bloquea cargar ${wasmName} desde file://');await new Promise(function(ok,ko){var s=document.createElement('script');s.src='${prefix}${meta.glue}';s.onload=ok;s.onerror=function(){ko(new Error('no se pudo cargar ${prefix}${meta.glue}'))};document.head.appendChild(s);});if(typeof ${fac}!=='function')throw new Error('${meta.glue} no define ${fac}()');var m=await ${fac}({locateFile:function(f){return '${prefix}'+f}});window.${g}=m;${g2&&g2!==g?`window.${g2}=m;`:""}window.__spkWasm={exports:m};})();`}if(meta.kind==="bindgen"){let exp=(meta.exports??[]).map(n=>`window.${n}=m.${n};`).join("");return`window.__spkWasmReady=(async function(){if(location.protocol==='file:')throw new Error('abre la p\xE1gina por http, no con doble clic: el navegador bloquea cargar ${wasmName} desde file://');var m=await import('${prefix}${meta.glue}');var ex=await m.default({module_or_path:'${prefix}${wasmName}'});${exp}window.__spkWasm={mem:ex.memory,exports:ex,u8:function(p,l){return new Uint8Array(ex.memory.buffer,p,l)},f64:function(p,l){return new Float64Array(ex.memory.buffer,p,l)},i32:function(p,l){return new Int32Array(ex.memory.buffer,p,l)}};})();`}let fns=(meta.exports??[]).map(e=>{let ps=(e.params??[]).map(q=>q.name),call=(e.params??[]).map((q,i)=>q.type==="float_array"?`p${i},${q.name}.length`:/^[iu](64|128)$/.test(q.type)?`BigInt(${q.name})`:q.name).join(","),puts=(e.params??[]).map((q,i)=>q.type==="float_array"?`var p${i}=put(${q.name});`:"").join(""),ret=e.returns==="float_array"?`ex.${e.name}(${call});return new Float64Array(ex.memory.buffer,ex.__${e.name}_ptr(),ex.__${e.name}_len()).slice();`:`var r=ex.${e.name}(${call});return typeof r==='bigint'?Number(r):r;`;return`window.${e.name}=function(${ps.join(",")}){try{${puts}${ret}}finally{if(ex.__free_inputs)ex.__free_inputs();}};`}).join("");return`window.__spkWasmReady=(function(){if(location.protocol==='file:')return Promise.reject(new Error('abre la p\xE1gina por http, no con doble clic: el navegador bloquea cargar ${wasmName} desde file://'));return fetch('${prefix}${wasmName}').then(function(r){if(!r.ok)throw new Error('no se pudo cargar ${prefix}${wasmName} ('+r.status+')');return r.arrayBuffer();}).then(function(b){return WebAssembly.instantiate(b);}).then(function(r){var ex=r.instance.exports;function put(a){var f=a instanceof Float64Array?a:Float64Array.from(a);var p=ex.__alloc_f64(f.length);new Float64Array(ex.memory.buffer,p,f.length).set(f);return p}${fns}window.__spkWasm={mem:ex.memory,exports:ex};});})();`}function takeWasm(nodes,prefix){let ws=nodes.filter(n=>n.type==="WasmImport");if(!ws.length)return;for(let i=nodes.length-1;i>=0;i--)nodes[i].type==="WasmImport"&&nodes.splice(i,1);return ws.length===1?wasmImportBoot(ws[0].file,ws[0].meta,prefix):ws.map(w=>wasmImportBoot(w.file,w.meta,prefix)).map((b,i)=>`var __w${i}=(function(){${b}return window.__spkWasmReady;})();`).join("")+`window.__spkWasmReady=Promise.all([${ws.map((_,i)=>"__w"+i).join(",")}]);`}function wasmMetaFor(wasmFile,read,has,alias){let j=read("assets/"+wasmFile+".json");if(j!==null)try{return{meta:JSON.parse(j)}}catch{return{error:`import "wasm=${wasmFile}": assets/${wasmFile}.json no es JSON v\xE1lido`}}let base=wasmFile.replace(/\.wasm$/i,""),js=read("assets/"+base+".js");if(js!==null&&has("assets/"+wasmFile)){let f=/module\.exports\s*=\s*([\w$]+)\s*;/.exec(js)?.[1]??/^var\s+([\w$]+)\s*=\s*\(?\s*(?:\(\)\s*=>|async\s+function|function)/m.exec(js)?.[1];return f?{meta:{kind:"emscripten",glue:base+".js",factory:f,global:alias||f.replace(/Init$/,"")}}:{error:`import "wasm=${wasmFile}": assets/${base}.js no parece un m\xF3dulo Emscripten (no encuentro su funci\xF3n de arranque); descr\xEDbelo en assets/${wasmFile}.json`}}return{error:`import "wasm=${wasmFile}": falta assets/${wasmFile}.json \u2014 comp\xEDlalo antes con un fichero #@wasm (spork run m\xF3dulo.spk), o pon assets/${base}.js + assets/${wasmFile} (m\xF3dulo Emscripten)`}}function keyOf(k){if(!k||k.type!=="Literal"||typeof k.value!="string")return null;let m=/^'(.*)'$/s.exec(k.value);return m?m[1].replace(/\\'/g,"'"):null}function resolveNamedArgs(body,errors){let structs=new Map,collect=n=>{if(!(!n||typeof n!="object")){if(Array.isArray(n)){n.forEach(collect);return}n.type==="StructDef"&&n.name&&structs.set(n.name,n);for(let k in n)k!=="line"&&collect(n[k])}};if(collect(body),!structs.size)return;let seen=new Set,walk=n=>{if(!n||typeof n!="object"||seen.has(n))return;if(seen.add(n),Array.isArray(n)){n.forEach(walk);return}for(let k in n)k!=="line"&&walk(n[k]);if(n.type!=="Call"||!structs.has(n.name)||!Array.isArray(n.args)||!n.args.length)return;let last=n.args[n.args.length-1];if(!last||last.type!=="HashLiteral"||!last.isKwargs)return;let st=structs.get(n.name),fields=st.fields??[],pos=n.args.slice(0,-1),given=new Map;for(let[k,v]of last.pairs){let key=keyOf(k);if(key===null){errors.push(`l\xEDnea ${n.line}: ${n.name}(): argumento con nombre no v\xE1lido`);return}let idx=fields.findIndex(f=>f.name===key);if(idx<0){errors.push(`l\xEDnea ${n.line}: ${n.name}(): '${key}' no es un campo de ${n.name} (campos: ${fields.map(f=>f.name).join(", ")})`);return}if(idx<pos.length||given.has(key)){errors.push(`l\xEDnea ${n.line}: ${n.name}(): el campo '${key}' se pasa dos veces`);return}given.set(key,v)}if(pos.length>fields.length){errors.push(`l\xEDnea ${n.line}: ${n.name}() recibe como mucho ${fields.length} argumentos`);return}let out=[...pos];for(let i=pos.length;i<fields.length;i++){let f=fields[i];if(given.has(f.name))out.push(given.get(f.name));else if(f.defaultValue!=null)out.push(f.defaultValue);else{errors.push(`l\xEDnea ${n.line}: ${n.name}(): falta el campo '${f.name}'`);return}}n.args=out};walk(body)}var P5_NAMES=["fill","map","rotate","push","pop"];function expandBrowser(nodes,lib=!1){let out=[];for(let n of nodes){let l=lib||!!n.__lib;n?.type==="TargetBlock"?(n.target==="browser"||n.target==="vspork")&&out.push(...expandBrowser(n.body??[],l)):out.push(l&&!n.__lib?{...n,__lib:!0}:n)}return out}var Q5_BOOT=`<script>(function waitQ5(n){
  if(typeof Q5!=='undefined'){
    var _userSetup = window.setup;
    window.setup = function(){
      var el = document.documentElement;
      Object.defineProperty(window, 'windowWidth',  {get:function(){return el.clientWidth||window.innerWidth;}, configurable:true});
      Object.defineProperty(window, 'windowHeight', {get:function(){return el.clientHeight||window.innerHeight;}, configurable:true});
      if(_userSetup) _userSetup();
    };
    new Q5('global');
  } else if(n>0){setTimeout(function(){waitQ5(n-1);},50);}
  else{console.warn('[spork] Q5 no carg\xF3');}
})(80);</script>`;function compileSketch(abs,source){let isQ5=/^[ \t]*import[ \t]+["']q5["']/m.test(source.replace(/^[ \t]*#.*$/gm,"")),meta=parseMeta(source,basename(abs).replace(/\.spk$/,"")),errors=[],warnings=[],nodes=expandBrowser(load(abs,new Set([abs]),errors,warnings,!1)),head=[],body=[],rawJs=[],prog=[];for(let n of nodes)switch(n?.type){case"RawHtml":(n.__lib?head:body).push((n.code??"").trim());break;case"RawJs":rawJs.push(n.code??"");break;case"RawBun":case"RawPython":case"RawRust":case"RawKotlin":case"WasiBlock":case"WasmBlock":warnings.push(`${n.type}: ignorado en un sketch de navegador`);break;case void 0:break;default:prog.push(n)}let r=emitJs({type:"Program",body:prog},{cwd:dirname(abs),globals:P5_NAMES});errors.push(...r.errors),warnings.push(...r.warnings);let esc2=s=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;"),user=[r.code,...rawJs].join(`
`).replace(/<\/script/gi,"<\\/script"),bg=isQ5&&meta.bgColor==="#f6f8fa"?"#000000":meta.bgColor;return{html:`<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="theme-color" content="${meta.color}">
<title>${esc2(meta.title)}</title>
<!--HEAD-->
<style>* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: 100%; height: 100%; overflow: hidden; background: ${bg}; }
#app { position: fixed; inset: 0; overflow: hidden; }
canvas { display: block; position: absolute; top: 0; left: 0; width: 100% !important; height: 100% !important; }</style>
${head.join(`
`)}
</head>
<body>
<div id="app"></div>
${body.join(`
`)}
<script>
${user}
</script>
${isQ5?Q5_BOOT:""}
</body>
</html>
`,backend:null,meta,errors,warnings,nodes:[]}}var WINDOW_RE=/^[ \t]*window[ \t]+["']/m;function tokenize2(src,from,line0){let out=[],i=from,line=line0;for(;i<src.length;){let c=src[i];if(c===`
`)out.push({k:"nl",v:`
`,line,s:i,e:i+1}),line++,i++;else if(c===" "||c==="	"||c==="\r")i++;else if(c==="#")for(;i<src.length&&src[i]!==`
`;)i++;else if(c==='"'||c==="'"){let s=i,l0=line,v="";for(i++;i<src.length&&src[i]!==c;)if(src[i]==="\\"&&i+1<src.length){let n=src[i+1];i+=2,v+=n==="n"?`
`:n==="t"?"	":n}else src[i]===`
`&&line++,v+=src[i++];i++,out.push({k:"str",v,line:l0,s,e:i})}else if(/[0-9]/.test(c)||c==="."&&/[0-9]/.test(src[i+1]??"")){let s=i;for(;i<src.length&&/[0-9._]/.test(src[i]);)i++;if(/[eE]/.test(src[i]??"")&&/[-+0-9]/.test(src[i+1]??""))for(i+=2;i<src.length&&/[0-9]/.test(src[i]);)i++;out.push({k:"num",v:src.slice(s,i).replace(/_/g,""),line,s,e:i})}else if(/[A-Za-z_]/.test(c)){let s=i;for(;i<src.length&&(/\w/.test(src[i])||src[i]==="-"&&/[A-Za-z]/.test(src[i+1]??""));)i++;out.push({k:"id",v:src.slice(s,i),line,s,e:i})}else out.push({k:"sym",v:c,line,s:i,e:i+1}),i++}return out.push({k:"eof",v:"",line,s:src.length,e:src.length}),out}var BOX=new Set(["div","row","col","card"]),POS={div:[],row:[],col:[],card:[],h1:["text"],h2:["text"],h3:["text"],p:["text"],span:["text"],hr:[],bind:["bind","text"],button:["id","text"],slider:["id","min","max"],input:["id","placeholder"],checkbox:["id","text"],select:["id","options"],progress:["bind","min","max"],alert:["text"],plot:["id"],canvas:["id","width","height"],html:["html"],tag:["t","text"]},KNOWN=Object.keys(POS);function lev(a,b){let d=Array.from({length:a.length+1},(_,i)=>[i,...Array(b.length).fill(0)]);for(let j=1;j<=b.length;j++)d[0][j]=j;for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[a.length][b.length]}var suggest=w=>{let best="",bd=3;for(let k of KNOWN){let d=lev(w,k);d<bd&&(bd=d,best=k)}return best?` \xBFquisiste decir \xAB${best}\xBB?`:""},P=class{constructor(t,errors){this.t=t;this.errors=errors}t;errors;i=0;get cur(){return this.t[this.i]}err(line,msg){this.errors.push(`l\xEDnea ${line}: ${msg}`)}skipNl(){for(;this.cur.k==="nl"||this.cur.k==="sym"&&this.cur.v===";";)this.i++}value(){let t=this.cur;if(t.k==="str")return this.i++,t.v;if(t.k==="num")return this.i++,Number(t.v);if(t.k==="sym"&&t.v==="-"&&this.t[this.i+1].k==="num")return this.i+=2,-Number(this.t[this.i-1].v);if(t.k==="id"&&(t.v==="true"||t.v==="false"))return this.i++,t.v==="true";if(t.k==="id"&&(t.v==="nil"||t.v==="null"))return this.i++,null;this.err(t.line,`valor no v\xE1lido \xAB${t.v}\xBB (solo texto, n\xFAmero, true/false o nil; la l\xF3gica va fuera del bloque window)`)}args(){let line=this.cur.line,pos=[],named={};for(;;){let t=this.cur;if(t.k==="nl"||t.k==="eof"||t.k==="sym"&&(t.v==="{"||t.v==="}"||t.v===";"))break;if(t.k==="id"&&this.t[this.i+1].k==="sym"&&this.t[this.i+1].v===":"){this.i+=2;let v=this.value();v!==void 0&&(named[t.v.replace(/_$/,"")]=v)}else{let v=this.value();v===void 0?this.i++:pos.push(v)}if(this.cur.k==="sym"&&this.cur.v===",")for(this.i++;this.cur.k==="nl";)this.i++;else break}return{pos,named,line}}block(spec,top){let nodes=[];for(;;){for(this.skipNl();this.cur.k==="sym"&&this.cur.v===",";)this.i++,this.skipNl();let t=this.cur;if(t.k==="eof"){this.err(t.line,"falta \xAB}\xBB al final del bloque");break}if(t.k==="sym"&&t.v==="}"){this.i++;break}if(t.k!=="id"){this.err(t.line,`se esperaba una etiqueta, no \xAB${t.v}\xBB`),this.i++;continue}this.i++;let a=this.args(),kids=null;if(this.cur.k==="sym"&&this.cur.v==="{"&&(this.i++,kids=this.block(spec,!1)),t.v==="state"){top?typeof a.pos[0]=="string"?spec.state[a.pos[0]]=a.pos.length>1?a.pos[1]:null:this.err(t.line,'state "clave", valor'):this.err(t.line,"\xABstate\xBB va en el nivel superior del bloque window");continue}let n=toNode(t.v,a,kids,this.errors);n&&nodes.push(n)}return nodes}};function toNode(tag,a,kids,errors){let names=POS[tag];if(!names)return errors.push(`l\xEDnea ${a.line}: etiqueta desconocida \xAB${tag}\xBB.${suggest(tag)}`),null;a.pos.length>names.length&&errors.push(`l\xEDnea ${a.line}: \xAB${tag}\xBB admite ${names.length} argumento(s) posicional(es) (${names.join(", ")||"ninguno"}) y recibe ${a.pos.length}`);let at={};names.forEach((nm,i)=>{i<a.pos.length&&a.pos[i]!==null&&(at[nm]=a.pos[i])});for(let[k,v]of Object.entries(a.named))v!==null&&(at[k==="class_"?"class":k]=v);let n={...at};switch(tag){case"tag":{n.t=String(at.t??""),n.t||errors.push(`l\xEDnea ${a.line}: tag "etiqueta", \u2026`);break}case"bind":n.t="p";break;case"slider":n.t="input",n.type="range",n.live??=!0,n.value??=n.min;break;case"checkbox":n.t="input",n.type="checkbox";break;case"input":n.t="input",n.type??="text",n.value??="";break;case"progress":n.t="progress",n.min??=0,n.max??=100;break;case"plot":n.t="plot",n.height??=160,n.ymin??=0,n.ymax??=0,n.points??=512;break;case"canvas":n.t="canvas",n.width??=300,n.height??=150;break;default:n.t=tag}return BOX.has(tag)||tag==="tag"?kids?n.c=kids:BOX.has(tag)&&(n.c=[]):kids&&errors.push(`l\xEDnea ${a.line}: \xAB${tag}\xBB no admite hijos { \u2026 }`),n}function extractWindow(src){let errors=[],blank=src.replace(/^[ \t]*#.*$/gm,m2=>" ".repeat(m2.length)),m=WINDOW_RE.exec(blank);if(!m)return{rest:src,spec:null,errors};let start=m.index+m[0].indexOf("window"),line0=src.slice(0,start).split(`
`).length,toks=tokenize2(src,start+6,line0),p=new P(toks,errors),h=p.args(),spec={title:String(h.pos[0]??"Spork App"),w:Number(h.pos[1]??0)||0,h:Number(h.pos[2]??0)||0,theme:String(h.named.theme??"light"),primary:String(h.named.primary??""),tree:[],state:{}};if(!(p.cur.k==="sym"&&p.cur.v==="{"))return errors.push(`l\xEDnea ${p.cur.line}: falta \xAB{\xBB tras la cabecera de window`),{rest:src,spec,errors};p.i++,spec.tree=p.block(spec,!0);let end=p.t[p.i-1].e;WINDOW_RE.exec(blank.slice(end))&&errors.push("solo se admite un bloque window por fichero");let ls=src.lastIndexOf(`
`,start)+1;return{rest:src.slice(0,ls)+src.slice(ls,end).replace(/[^\n]/g,"")+src.slice(end),spec,errors}}var safeJson=v=>JSON.stringify(v).replace(/</g,"\\u003c").replace(/>/g,"\\u003e").replace(/&/g,"\\u0026").replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029");function compileWindow(abs,source){let{rest,spec,errors:werr}=extractWindow(source),meta=parseMeta(source,basename(abs).replace(/\.spk$/,""));spec&&(meta.title=spec.title,spec.w&&(meta.windowW=spec.w),spec.h&&(meta.windowH=spec.h));let errors=[...werr],warnings=[],h=getHost();setHost({...h,readText:p=>p===abs?rest:h.readText(p),exists:p=>p===abs||h.exists(p)});let nodes=[];try{nodes=load(abs,new Set([abs]),errors,warnings,!1)}finally{setHost(h)}let head=[],body=[],rawJs=[],prog=[];for(let n of nodes)switch(n?.type){case"RawHtml":body.push((n.code??"").trim());break;case"RawJs":rawJs.push(n.code??"");break;case"RawBun":case"RawPython":case"RawRust":case"RawKotlin":case"WasiBlock":case"WasmBlock":warnings.push(`${n.type}: ignorado en una ventana window`);break;case void 0:break;default:prog.push(n)}let r=emitJs({type:"Program",body:prog},{cwd:dirname(abs),globals:["ui"]});errors.push(...r.errors),warnings.push(...r.warnings);let tree=spec?{theme:spec.theme,primary:spec.primary,state:spec.state,c:spec.tree}:{theme:"light",primary:"",state:{},c:[]},esc2=s=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;"),user=[r.code,...rawJs].join(`
`).replace(/<\/script/gi,"<\\/script"),lib=s=>s.replace(/<\/script/gi,"<\\/script");return{html:`<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="theme-color" content="${meta.color}">
<title>${esc2(meta.title)}</title>
<!--HEAD-->
<style>${cssMin()}</style>
${head.join(`
`)}
</head>
<body>
<div id="app"></div>
${body.join(`
`)}
<script>${lib(jsMin())}</script>
<script>${lib(A.uiJs)}</script>
<script>var ui = { on: Ui.on, set: Ui.set, get: Ui.get, every: Ui.every, cancel: Ui.cancel, plot_data: Ui.plot, push: Ui.push, build: Ui.build };</script>
<script>
${user}
</script>
<script>Ui.build(${safeJson(tree)});</script>
</body>
</html>
`,backend:null,meta,errors,warnings,nodes:[]}}var INDENT="  ",OPEN=new Set(["LPAREN","BRACE_L","BRACKET_L"]),CLOSE=new Set(["RPAREN","BRACE_R","BRACKET_R"]),MULTI=new Set(["STRING","REGEX","RAW_BUN","RAW_PYTHON","RAW_HTML","RAW_JS","RAW_TS","RAW_RUST","RAW_KOTLIN","RAW_SWIFT"]),sig=src=>{let toks=tokenize(src),cm=toks.comments;return JSON.stringify([toks.filter(t=>t.type!=="NEWLINE").map(t=>[t.type,t.value]),cm.map(c=>c.text)])};function reindent(src){let toks=tokenize(src),comments=toks.comments??[],lines=src.replace(/\r\n?/g,`
`).split(`
`),prot=new Set,rawLine=new Set;for(let k=0;k<toks.length-1;k++){let t=toks[k];if(t.type.startsWith("RAW_")){let n=(t.value.match(/\n/g)??[]).length+1,endsHere=(lines[t.line-1]??"").trim().startsWith("}"),a=endsHere?t.line-n:t.line,b=endsHere?t.line:t.line+n;for(let l=a;l<=b;l++)rawLine.add(l)}else if(MULTI.has(t.type)&&toks[k+1].line>t.line)for(let l=t.line+1;l<=toks[k+1].line;l++)prot.add(l)}for(let l of rawLine)prot.add(l);for(let c of comments){let n=(c.text.match(/\n/g)??[]).length;for(let l=c.line+1;l<=c.line+n;l++)prot.add(l)}let byLine=new Map;for(let t of toks)t.type!=="NEWLINE"&&t.type!=="EOF"&&!t.type.startsWith("RAW_")&&(byLine.get(t.line)??byLine.set(t.line,[]).get(t.line)).push(t);let level=new Map,depth=0;for(let l=1;l<=lines.length;l++){let ts=byLine.get(l);if(ts){if(!prot.has(l)){let lead=0;for(;lead<ts.length&&CLOSE.has(ts[lead].type);)lead++;level.set(l,Math.max(0,depth-lead)+(ts[0].type==="DOT"?1:0))}for(let t of ts)OPEN.has(t.type)?depth++:CLOSE.has(t.type)&&(depth=Math.max(0,depth-1))}}let out=[],blank=0;for(let l=1;l<=lines.length;l++){let raw=lines[l-1];if(prot.has(l)){out.push(raw),blank=0;continue}if(!raw.trim()){++blank<=1&&out.push("");continue}blank=0;let lv=level.get(l);if(lv===void 0){for(let j=l+1;j<=lines.length;j++){if(level.has(j)){lv=level.get(j);break}if(lines[j-1].trim()&&!lines[j-1].trim().startsWith("#"))break}lv??=0}out.push(INDENT.repeat(lv)+raw.replace(/^\s+/,"").replace(/\s+$/,""))}for(;out.length&&out[0]==="";)out.shift();for(;out.length&&out[out.length-1]==="";)out.pop();return out.join(`
`)+`
`}function formatSporkSource(src){try{let out=reindent(src);return sig(out)!==sig(src)?{ok:!1,reason:"el resultado cambiar\xEDa el c\xF3digo",text:src}:reindent(out)!==out?{ok:!1,reason:"el formato no es estable",text:src}:{ok:!0,text:out,changed:out!==src.replace(/\r\n?/g,`
`)}}catch(e){return{ok:!1,reason:String(e?.message??e).split(`
`)[0],text:src}}}var PRELUDE_NAMES=Object.keys(JS_MAPPING),exists=p=>getHost().exists(p),readText=p=>{let t=getHost().readText(p);if(t==null)throw new Error("no se puede leer "+p);return t};function detectTarget(source){for(let line of source.split(`
`)){let t=line.trim();if(!t)continue;if(!t.startsWith("#"))break;let m=t.match(/^#\s*@(kt|rs|rust|wasi|pwa|worker)\b/);if(m)return m[1]==="kt"?"kt":m[1]==="wasi"?"wasi":m[1]==="pwa"?"pwa":m[1]==="worker"?"worker":"rs"}return"bun"}function findLib(name,spkDir){let n0=name.replace(/\.spk$/,""),r=findLib1(n0,spkDir);if(r)return r;let alt=n0==="spkui"?"vspk":n0==="vspk"?"spkui":"";return alt?findLib1(alt,spkDir):null}function findLib1(n,spkDir){if(n.startsWith(".")){let p=resolve(spkDir,n+".spk");return exists(p)?p:null}for(let dir=spkDir;;dir=dirname(dir)){for(let p of[join(dir,"libs",n+".spk"),join(dir,n+".spk")])if(exists(p))return p;if(dirname(dir)===dir)break}for(let d of getHost().libDirs??["/spork"]){let p=join(d,"libs",n+".spk");if(exists(p))return p}return null}var parseScript=source=>{let userFns=new Set([...source.matchAll(/\b(?:def|fn)\s+([A-Za-z_]\w*[?!]?)/g)].map(m=>m[1])),ast=new Parser(tokenize(source),new Set([...PRELUDE_NAMES,...userFns]),new Set(PRELUDE_NAMES),!0).parse();return{nodes:ast.body??[],errors:ast.__parseErrors__??[]}};function resolveUse(node,dir,warnings){if(!(!node||typeof node!="object")){if(Array.isArray(node)){for(let x of node)resolveUse(x,dir,warnings);return}if(typeof node.useFile=="string"&&!node.code){let p=resolve(dir,node.useFile);exists(p)?node.code=readText(p):warnings.push(`use: "${node.useFile}" no encontrado (${dir})`)}for(let k in node)k!=="type"&&typeof node[k]=="object"&&resolveUse(node[k],dir,warnings)}}function extractRawHtml(src){let lines=src.split(`
`),blocks=[],depth=0,braceDelta=l=>{let t=l.replace(/\\./g,"").replace(/"[^"]*"|'[^']*'|`[^`]*`/g,"").replace(/#.*$/,""),d=0;for(let c of t)c==="{"?d++:c==="}"&&d--;return d};for(let i=0;i<lines.length;i++){let l=lines[i],t=l.trimStart();if(depth===0&&t.startsWith("<")){let m=t.match(/^<([a-zA-Z][\w-]*)\b/),end=i,isComment=t.startsWith("<!--");if(m||isComment){if(isComment)for(;end<lines.length&&!lines[end].includes("-->");)end++;else{let tag=m[1].toLowerCase(),VOID2=/^(br|hr|img|input|meta|link|source|area|base|col|embed|param|track|wbr)$/,opens=x=>(x.match(new RegExp("<"+tag+"(?=[\\s>/])","gi"))??[]).length,closes=x=>(x.match(new RegExp("</"+tag+"\\s*>","gi"))??[]).length;if(!VOID2.test(tag)&&!/\/>\s*$/.test(t)){let bal=0;for(end=i;end<lines.length&&(bal+=opens(lines[end])-closes(lines[end]),!(bal<=0));end++);}}end>=lines.length&&(end=lines.length-1),blocks.push(lines.slice(i,end+1).join(`
`));for(let k=i;k<=end;k++)lines[k]="";i=end;continue}}depth=Math.max(0,depth+braceDelta(l))}return{source:lines.join(`
`),blocks}}function load(file,visited,errors,warnings,visual,isLib=!1){let source=normalizeImports(readText(file));visual&&!isLib&&!/^[ \t]*import[ \t]+["'](web|gui|spkui|plot|graphics|canvas|turtle)["']/m.test(source)&&/^[ \t]*import[ \t]+["'](?:js|cdn|wasm)=/m.test(source)&&(source=source.replace(/^([ \t]*import[ \t]+["'](?:js|cdn|wasm)=[^\n]*?)([ \t]+#.*)?$/m,(_m,a,c)=>`${a}; import "web"${c??""}`));let rawBlocks=[];visual&&!isLib&&({source,blocks:rawBlocks}=extractRawHtml(source));let{nodes,errors:perr}=visual?parseVisual(source):parseScript(source);errors.push(...perr);for(let code of rawBlocks)nodes.push({type:"RawHtml",code});resolveUse(nodes,dirname(file),warnings);let out=[];for(let node of nodes){if(node.type!=="Import"){out.push(isLib?{...node,__lib:!0}:node);continue}let p=String(node.path),spec=parseImportSpec(p,visual);if(spec){if(spec.error){errors.push(spec.error);continue}if(spec.warning&&warnings.push(spec.warning),spec.kind==="cdn"&&/\/\+esm\b|\.mjs$/.test(spec.src)&&!(node.alias||node.names?.length)&&warnings.push(`import "${p}": es un m\xF3dulo ES \u2014 imp\xF3rtalo con nombre: import * as lib from "${p}"`),spec.kind==="wasm"){let r=wasmMetaFor(spec.file,rel=>getHost().readText(resolve(dirname(file),rel)),rel=>exists(resolve(dirname(file),rel)),node.alias);if(r.error){errors.push(r.error);continue}out.push({type:"WasmImport",file:spec.file,meta:r.meta});continue}spec.kind==="js"&&spec.file&&!exists(resolve(dirname(file),"assets",spec.file))&&warnings.push(`import "js=${spec.file}": no existe assets/${spec.file}`),out.push({...node,kind:spec.kind,src:spec.src,file:spec.file});continue}if(p==="pixi"||(visual||isLib)&&/^(web|gui|spkui|vspk)$/.test(p))continue;if(/^(https?|node|bun):/.test(p)||p.endsWith(".js")||p.endsWith(".ts")){out.push(node);continue}let lib=findLib(p,dirname(file));if(!lib){/^(web|gui|spkui|vspk)$/.test(p)||warnings.push(`import "${p}": lib no encontrada \u2014 se omite`);continue}visited.has(lib)||(visited.add(lib),out.push(...load(lib,visited,errors,warnings,visual,!0)))}return isLib||resolveNamedArgs(out,errors),out}function compileVisual(file,source,ext){let abs=resolve(file),cwd=dirname(abs),src0=source??readText(abs),stripped=src0.replace(/^[ \t]*#.*$/gm,"");if(/^[ \t]*import[ \t]+["']pixi["']/m.test(stripped))throw new Error('import "pixi" no est\xE1 disponible en el compilador web (usa spork.exe)');if(/^[ \t]*window[ \t]+["']/m.test(stripped))return compileWindow(abs,src0);if(/^[ \t]*import[ \t]+["'](q5|three)["']/m.test(stripped))return compileSketch(abs,src0);let errors=[],warnings=[],nodes=load(abs,new Set([abs]),errors,warnings,!0),files=new Map;for(let n of nodes){let m=(n.type==="RawBun"||n.type==="RawPython")&&String(n.code??"").trim().match(/^use\s*[:=]\s*["']([^"']+)["']$/);m&&exists(resolve(cwd,m[1]))&&files.set(m[1],readText(resolve(cwd,m[1])))}let meta=parseMeta(src0,basename(abs).replace(/\.spk$/,"")),wasmBoot=takeWasm(nodes,ext?.assetsPrefix?ext.assetsPrefix+"assets/":"assets/"),r=emitWeb(nodes,meta,{cwd,wasmBoot,assetsPrefix:ext?.assetsPrefix,read:p=>files.get(p)??null,serverless:!!ext?.serverless||/^[ \t]*#[ \t]*@kt\b/m.test(src0)});return{...r,nodes,errors:[...errors,...r.errors],warnings:[...warnings,...r.warnings]}}function compileScript(src,name="inline"){let h=getHost(),file="/__inline/"+name.replace(/[^\w.-]/g,"_")+".spk";setHost({...h,readText:p=>p===file?src:h.readText(p),readBytes:p=>p===file?null:h.readBytes(p),exists:p=>p===file||h.exists(p)});try{let errors=[],warnings=[],nodes=load(file,new Set([file]),errors,warnings,!0),wasmBoot=takeWasm(nodes,"assets/"),r=emitWeb(nodes,parseMeta(src,name),{cwd:dirname(file),awaitWasm:!!wasmBoot}),all=[...errors,...r.errors];if(all.length)return{ok:!1,js:"",errors:all.map(String),warnings:[...warnings,...r.warnings].map(String)};let a=r.html.lastIndexOf("<script>"),b=r.html.lastIndexOf("</script>"),js=a>=0&&b>a?r.html.slice(a+8,b).trim():"";return wasmBoot&&(js=wasmBoot+`
`+js),{ok:!0,js,errors:[],warnings:[...warnings,...r.warnings].map(String)}}finally{setHost(h)}}function withFavicon(html,_icon=null){return html.replace("<!--HEAD-->",`<link rel="icon" href="data:,">
<!--HEAD-->`)}function createCompiler(host){return setHost(host),{isVisual:(source,dir)=>isVisual(source,dir),compileScript,compileVisual(file,opts){let r=compileVisual(resolve(file),void 0,opts),warnings=(r.warnings||[]).map(String);return r.errors&&r.errors.length?{ok:!1,errors:r.errors.map(String),warnings}:{ok:!0,html:withFavicon(r.html),assets:r.assets||{},backend:r.backend||null,meta:r.meta||null,warnings}}}}return __toCommonJS(entry_web_exports);})();
