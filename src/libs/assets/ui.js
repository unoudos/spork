/* ui.js — renderizador de widgets para spkui (una sola capa para C, Python, V, PHP, JS, Go…).
 *
 * Los lenguajes NO escriben HTML: mandan un árbol (JSON) con nombres de HTML y este fichero lo pinta con spork.css.
 *   Ui.build({ theme, primary, state:{clave:valor}, c:[ {t:"input", id:"freq", type:"range", min:430, max:440}, … ] })
 *
 * El VOCABULARIO (etiquetas y atributos) está definido una sola vez, en SCHEMA. De ahí salen:
 *   · el validador (atributo mal escrito → error con sugerencia),
 *   · la conversión de tipos (los bindings pueden mandar todo como texto: "430" → 430),
 *   · y la tabla de UI.md (check_ui.js comprueba que documento y esquema coinciden).
 *
 * Reglas: `id` único por widget y es el nombre del evento que llega al programa: spkui_emit(id, {v: valor}).
 *         input/select crean un estado con su id; `bind` lo leen otros widgets (se resuelve aquí, sin viaje al programa).
 * Desde el programa (spkui_eval): Ui.set(clave, valor) · Ui.plot(id, [..]) · Ui.push(id, v) · Ui.every(nombre, ms) · Ui.cancel(nombre)
 * Programa dentro de la propia página (Spork): Ui.on(id, fn) recibe los eventos aquí, sin spkui_emit.
 * Avisos al programa: spkui_emit("ui:error", {v:"…"}) y spkui_emit("ui:warn", …).
 */
(function (g) {
  "use strict";

  /* ══ 1. VOCABULARIO ═══════════════════════════════════════════════════════════════════════════════════
   * tipos de atributo: "str" | "num" | "bool" | "opts" | "any" | [valores permitidos]
   * `box`: admite hijos (c).  `req`: atributos obligatorios.  `html`: existe en HTML (false = añadido propio). */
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

  /* ══ 2. VALIDACIÓN Y CONVERSIÓN ═══════════════════════════════════════════════════════════════════════ */
  function lev(a, b) {                                          // distancia de edición con transposición (stpe → step = 1)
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
  function hint(word, list) { var s = closest(word, list); return s ? ' ¿Quisiste decir "' + s + '"?' : ""; }

  function parseOpts(v) {                                       // "a=Uno|b=Dos" o [["a","Uno"],…]
    if (Array.isArray(v)) return v.map(function (o) { return Array.isArray(o) ? [String(o[0]), String(o[1] == null ? o[0] : o[1])] : [String(o), String(o)]; });
    return String(v).split("|").filter(function (s) { return s.length; }).map(function (s) {
      var i = s.indexOf("="); return i < 0 ? [s, s] : [s.slice(0, i), s.slice(i + 1)];
    });
  }
  function coerce(v, kind) {                                    // devuelve {v} o {err}
    if (kind === "str") return { v: String(v) };
    if (kind === "num") { var x = typeof v === "number" ? v : (v === "" ? NaN : Number(v)); return isFinite(x) ? { v: x } : { err: "debe ser un número (recibí " + JSON.stringify(v) + ")" }; }
    if (kind === "bool") {
      if (v === true || v === 1 || v === "" || /^(true|1|yes|on)$/i.test(String(v))) return { v: true };
      if (v === false || v === 0 || /^(false|0|no|off)$/i.test(String(v))) return { v: false };
      return { err: "debe ser true o false (recibí " + JSON.stringify(v) + ")" };
    }
    if (kind === "opts") { var o = parseOpts(v); return o.length ? { v: o } : { err: "no tiene ninguna opción (formato \"valor=Texto|valor=Texto\")" }; }
    if (kind === "any") return { v: v };
    if (Array.isArray(kind)) return kind.indexOf(String(v)) >= 0 ? { v: String(v) } : { err: "valor no válido " + JSON.stringify(v) + "; admite: " + kind.join(", ") + hint(v, kind) };
    return { v: v };
  }
  function label(n, idx) { return "<" + n.t + (n.id ? " id=" + n.id : "") + ">" + (n.id ? "" : " nº " + (idx + 1)); }

  /* Recorre el árbol: devuelve una copia normalizada y la lista de problemas [{level, msg}]. */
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
          if (!/^[A-Za-z0-9_.:\-]+$/.test(n.id)) err(where + ': id "' + n.id + '" no válido (solo letras, números y _ . : -).');
          if (ids[n.id]) err("id repetido: \"" + n.id + "\" (cada widget necesita un id único).");
          ids[n.id] = 1;
        }
        if (tag === "input" || tag === "select") { if (n.id) keys[n.id] = 1; }
        if (tag === "input") {
          var ty = n.type || "text";
          if (ty === "range" && n.min !== undefined && n.max !== undefined && !(n.min < n.max)) err(where + ": min (" + n.min + ") debe ser menor que max (" + n.max + ").");
          if (n.step !== undefined && !(n.step > 0)) err(where + ": step debe ser mayor que 0.");
          if (ty !== "range" && ty !== "number" && (n.min !== undefined || n.max !== undefined || n.step !== undefined)) warn(where + ": min/max/step solo tienen efecto con type=range o number.");
          if (ty === "checkbox" && n.value !== undefined) warn(where + ": un checkbox usa \"checked\", no \"value\".");
        }
        if (tag === "button" && !n.id) warn(where + ": sin id, el programa no recibirá su evento.");
        if (n.bind !== undefined) binds.push([where, n.bind]);
        if (tag === "html" && n.html === undefined) n.html = n.text || "";
        out.push(n);
      });
      return out;
    }
    var c = walk(tree.c);
    binds.forEach(function (b) {
      if (!keys[b[1]]) warn(b[0] + ': bind="' + b[1] + '" no corresponde a ningún input/select ni a un estado inicial.' + hint(b[1], Object.keys(keys)));
    });
    return { tree: { theme: tree.theme, primary: tree.primary, state: tree.state || {}, c: c }, issues: issues };
  }

  /* ══ 3. ESTADO (usa Spork si está; si no, un almacén mínimo con el mismo contrato) ═══════════════════ */
  var store = (g.__state = g.__state || {}), watchers = {};
  function get(k) { return store[k]; }
  function set(k, v) {
    if (Object.is(store[k], v)) return v;
    if (g.Spork && g.Spork.set) g.Spork.set(k, v); else store[k] = v;
    (watchers[k] || []).slice().forEach(function (fn) { fn(v); });
    return v;
  }
  function watch(k, fn) { (watchers[k] = watchers[k] || []).push(fn); fn(get(k)); }

  var hnd = {};                                                  // manejadores locales: Ui.on(id, fn) — el programa corre en la propia página (Spork)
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

  /* ══ 4. DOM ═══════════════════════════════════════════════════════════════════════════════════════════ */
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

  /* Gráfica de líneas simple (canvas) */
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
    var padY = 10, padX = 6;                                     // margen interior: la línea nunca roza el borde de la tarjeta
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
  B.row  = function (n, parent, build) {                        // por defecto centrada (aspecto de app móvil); align=start la lleva a la izquierda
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

  function declare(list) {                                      // estado inicial implícito de input/select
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
    if (el && n["class"]) n["class"].split(/\s+/).forEach(function (c) { if (c) el.classList.add(c); });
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
    // temporizador en la página (no bloquea al programa): cada `ms` llega el evento `name` (sin datos)
    every: function (name, ms) {
      Ui_cancel(name);
      timers[name] = setInterval(function () { emit(name); }, Math.max(10, +ms || 100));
    },
    cancel: function (name) { Ui_cancel(name); },
    // programa dentro de la página (Spork): Ui.on("freq", function (v) {…}); "*" recibe (id, v) del resto; "ui:ready" = ventana construida
    on: function (id, fn) { hnd[id] = fn; }
  };
  var timers = {};
  function Ui_cancel(name) { if (timers[name] !== undefined) { clearInterval(timers[name]); delete timers[name]; } }
})(window);
