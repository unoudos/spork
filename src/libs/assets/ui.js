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
  var COMMON = { id: "str", "class": "str", style: "str", title: "str", grow: "num", show: "str" };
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
    spacer:   { html: false, attrs: {} },
    button:   { html: true,  attrs: { text: "str", bind: "str", dec: "num", variant: ["filled", "outlined", "text", "danger"], size: ["sm", "lg"], disabled: "bool", toggle: "bool", checked: "bool", persist: "bool" } },
    input:    { html: true,  req: ["id"], attrs: {
                  type: ["range", "text", "number", "password", "checkbox", "file"], value: "any", checked: "bool",
                  min: "num", max: "num", step: "num", placeholder: "str", disabled: "bool", live: "bool", text: "str",
                  accept: "str", multiple: "bool", persist: "bool" } },
    textarea: { html: true,  req: ["id"], attrs: { value: "str", rows: "num", placeholder: "str", disabled: "bool", live: "bool", persist: "bool" } },
    select:   { html: true,  req: ["id", "options"], attrs: { options: "opts", value: "str", disabled: "bool", persist: "bool" } },
    progress: { html: true,  req: ["bind"], attrs: { bind: "str", min: "num", max: "num" } },
    canvas:   { html: true,  req: ["id"], attrs: { width: "num", height: "num", fill: "bool", events: "str" } },
    img:      { html: true,  req: ["src"], attrs: { src: "str", alt: "str", width: "num", height: "num" } },
    alert:    { html: false, attrs: { text: "str", bind: "str", dec: "num", variant: ["success", "warning", "error"] } },
    plot:     { html: false, req: ["id"], attrs: { height: "num", ymin: "num", ymax: "num", points: "num" } },
    html:     { html: false, attrs: { html: "str", text: "str" } },
    list:     { html: false, box: true, req: ["id", "bind"], attrs: { bind: "str", empty: "str", dir: ["col", "row"], persist: "bool" } },
    dialog:   { html: true,  box: true, req: ["show"], attrs: { text: "str" } },
    shortcut: { html: false, req: ["keys", "emit"], attrs: { keys: "str", emit: "str" } },
    tabs:     { html: false, box: true, req: ["id"], attrs: { value: "str", persist: "bool" } },
    tab:      { html: false, box: true, req: ["text"], attrs: { text: "str", value: "str" } },
    table:    { html: true,  req: ["id", "bind", "cols"], attrs: { bind: "str", cols: "opts", sort: "bool", striped: "bool", empty: "str", persist: "bool" } }
  };

  var CANVAS_EV = ["mouse", "hover", "wheel", "drop", "key", "resize"];   // events="mouse wheel" en <canvas>
  var LAYOUTS = ["app", "wide"];
  /* atajos de teclado: "Space", "Ctrl+S", "Shift+ArrowLeft", "F5"… (ctrl = Cmd en Mac) */
  var MODS = ["ctrl", "shift", "alt", "meta", "cmd"];
  var KEYNAMES = ["space", "enter", "escape", "tab", "backspace", "delete", "insert", "home", "end", "pageup", "pagedown", "arrowleft", "arrowright", "arrowup", "arrowdown"];
  var KEYALIAS = { esc: "escape", left: "arrowleft", right: "arrowright", up: "arrowup", down: "arrowdown", del: "delete", supr: "delete", "return": "enter", intro: "enter", espacio: "space" };
  function parseKey(s) {                                        // "Ctrl+Shift+S" → {ctrl, shift, alt, key:"s"} o {err}
    var parts = String(s).split("+").map(function (x) { return x.trim().toLowerCase(); });
    if (parts.length > 1 && parts[parts.length - 1] === "") { parts.pop(); parts[parts.length - 1] = "+"; }
    var r = { ctrl: false, shift: false, alt: false, key: parts.pop() };
    for (var i = 0; i < parts.length; i++) {
      var m = parts[i];
      if (MODS.indexOf(m) < 0) return { err: 'modificador "' + m + '" no existe; admite: ctrl, shift, alt.' + hint(m, MODS) };
      r[m === "meta" || m === "cmd" ? "ctrl" : m] = true;
    }
    var k = KEYALIAS[r.key] || r.key;
    if (!k) return { err: "falta la tecla." };
    if (k.length > 1 && KEYNAMES.indexOf(k) < 0 && !/^f([1-9]|1[0-2])$/.test(k)) return { err: 'tecla "' + r.key + '" no reconocida.' + hint(r.key, KEYNAMES.concat(Object.keys(KEYALIAS))) };
    r.key = k; return r;
  }                                 // app = centrada con márgenes (móvil) · wide = herramienta de escritorio a todo el ancho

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
    var issues = [], ids = {}, keys = {}, binds = [], inItem = 0;
    function err(m) { issues.push({ level: "error", msg: m }); }
    function warn(m) { issues.push({ level: "warn", msg: m }); }
    Object.keys(tree.state || {}).forEach(function (k) { keys[k] = 1; });

    function walk(list, ptag) {
      var out = [];
      (list || []).forEach(function (raw, idx) {
        var n = {}, def = SCHEMA[raw && raw.t];
        if (!def) {
          err("etiqueta desconocida <" + (raw && raw.t) + ">." + hint(raw && raw.t, Object.keys(SCHEMA)));
          return;
        }
        var tag = raw.t, where = label(raw, idx);
        if (tag === "tab" && ptag !== "tabs") { err(where + ": <tab> solo va dentro de <tabs>."); return; }
        if (ptag === "tabs" && tag !== "tab") { err(where + ": dentro de <tabs> solo van <tab> (una por pestaña)."); return; }
        if (inItem && /^(input|select|textarea|canvas|plot|list|dialog|shortcut|tabs|table)$/.test(tag)) {
          err(where + ": <" + tag + "> no se admite dentro de una <list> (sí: texto, botones, img, progress, alert y contenedores)."); return;
        }
        n.t = tag;
        Object.keys(raw).forEach(function (k) {
          if (k === "t") return;
          if (k === "c") {
            if (def.box && tag === "list") { var sv = ids; ids = {}; inItem++; n.c = walk(raw.c, tag); inItem--; ids = sv; }   // plantilla: sus id son locales a cada elemento
            else if (def.box) n.c = walk(raw.c, tag); else err(where + ": una etiqueta <" + tag + "> no admite hijos."); return; }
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
        if (tag === "input" || tag === "select" || tag === "textarea" || tag === "tabs" || (tag === "button" && n.toggle)) { if (n.id) keys[n.id] = 1; }
        if (n.persist && tag === "button" && !n.toggle) warn(where + ": \"persist\" solo tiene efecto en un botón con toggle.");
        if (n.persist && tag === "input" && n.type === "file") warn(where + ": un input file no puede recordarse (persist).");
        if (tag === "tabs") {
          var tv = (n.c || []).map(function (t) { return t.value != null ? t.value : t.text; }), seen = {};
          if (!tv.length) err(where + ": <tabs> necesita al menos una <tab>.");
          tv.forEach(function (v) { if (seen[v]) err(where + ': dos pestañas con el mismo valor "' + v + '" (usa value para distinguirlas).'); seen[v] = 1; });
          if (n.value !== undefined && !seen[n.value]) warn(where + ': value "' + n.value + '" no es ninguna pestaña.' + hint(n.value, tv));
        }
        if (tag === "input") {
          var ty = n.type || "text";
          if (ty === "range" && n.min !== undefined && n.max !== undefined && !(n.min < n.max)) err(where + ": min (" + n.min + ") debe ser menor que max (" + n.max + ").");
          if (n.step !== undefined && !(n.step > 0)) err(where + ": step debe ser mayor que 0.");
          if (ty !== "range" && ty !== "number" && (n.min !== undefined || n.max !== undefined || n.step !== undefined)) warn(where + ": min/max/step solo tienen efecto con type=range o number.");
          if (ty === "checkbox" && n.value !== undefined) warn(where + ": un checkbox usa \"checked\", no \"value\".");
          if (ty === "file" && n.value !== undefined) warn(where + ": un input file no admite \"value\" (el navegador no deja fijar el archivo).");
          if (ty !== "file" && (n.accept !== undefined || n.multiple !== undefined)) warn(where + ": accept/multiple solo tienen efecto con type=file.");
        }
        if (tag === "button" && !n.id) warn(where + ": sin id, el programa no recibirá su evento.");
        if (tag === "button" && n.checked !== undefined && !n.toggle) warn(where + ": \"checked\" solo tiene efecto con toggle.");
        if (tag === "canvas" && n.events !== undefined) String(n.events).split(/[\s,]+/).forEach(function (ev) {
          if (ev && CANVAS_EV.indexOf(ev) < 0) err(where + ': events: "' + ev + '" no existe; admite: ' + CANVAS_EV.join(", ") + "." + hint(ev, CANVAS_EV));
        });
        if (n.bind !== undefined) binds.push([where, n.bind]);
        if (n.show !== undefined) binds.push([where, n.show.replace(/^!/, ""), "show"]);
        if (tag === "list" && !(n.c && n.c.length)) err(where + ": una <list> necesita hijos: son la plantilla que se repite por cada elemento.");
        if (tag === "shortcut" && n.keys !== undefined) n.keys.split(",").forEach(function (k) { var p = parseKey(k); if (p.err) err(where + ': keys "' + k.trim() + '": ' + p.err); });
        if (tag === "html" && n.html === undefined) n.html = n.text || "";
        out.push(n);
      });
      return out;
    }
    var c = walk(tree.c);
    binds.forEach(function (b) {
      if (!keys[b[1]]) warn(b[0] + ": " + (b[2] || "bind") + '="' + b[1] + '" no corresponde a ningún input/select ni a un estado inicial.' + hint(b[1], Object.keys(keys)));
    });
    if (tree.layout !== undefined && LAYOUTS.indexOf(tree.layout) < 0) err('layout "' + tree.layout + '" no existe; admite: ' + LAYOUTS.join(", ") + "." + hint(tree.layout, LAYOUTS));
    return { tree: { theme: tree.theme, primary: tree.primary, layout: tree.layout, state: tree.state || {}, c: c }, issues: issues };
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
  var routes = {};                                               // botones dentro de <list>: id real "lista.3.quitar" → evento "lista:quitar" con {i, item}
  function emit(id, v) {
    var r = routes[id];
    if (r) { var d = { i: r.i, item: r.item }; if (v !== undefined) d.v = v; id = r.ev; v = d; }
    var f = hnd[id] || (id.indexOf("ui:") !== 0 && hnd["*"] ? function (x) { hnd["*"](id, x); } : null);
    if (f) { try { f(v); } catch (e) { if (g.console) console.error("[ui] error en manejador de " + id + ":", e); } return; }
    var d = v === undefined ? {} : { v: v };
    if (typeof g.spkui_emit === "function") g.spkui_emit(id, d);
    else if (g.console && id.indexOf("ui:") !== 0) console.log("[ui] evento", id, d);
  }
  function fileInfo(f) { return { name: f.name, size: f.size, type: f.type || "", path: f.path || "" }; }
  function emitFiles(id, list, multiple) {                       // Ui.on(id) recibe File (o [File]); un programa de fuera, {name,size,type,path}
    var arr = Array.prototype.slice.call(list || []);
    if (!arr.length) return;
    var local = !!hnd[id] || (hnd["*"] && id.indexOf("ui:") !== 0);
    var v = local ? arr : arr.map(fileInfo);
    emit(id, multiple ? v : v[0]);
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

  B.spacer = function (n, parent) { var e = mk("div", "sz-spacer", parent); e.style.cssText = "flex:1 1 0;min-width:0"; return e; };
  B.button = function (n, parent) {
    var e = mk("button", "sz-btn sz-btn-" + (n.variant || "filled") + (n.size ? " sz-btn-" + n.size : ""), parent);
    e.type = "button"; if (n.id) e.id = n.id; if (n.disabled) e.disabled = true;
    bindText(e, n);
    if (n.toggle && n.id) {                                      // conmutador: estado booleano con su id; pulsado = clase sz-on
      watch(n.id, function (v) { e.classList.toggle("sz-on", !!v); e.setAttribute("aria-pressed", v ? "true" : "false"); });
      e.addEventListener("click", function () { var v = !get(n.id); set(n.id, v); emit(n.id, v); });
    } else e.addEventListener("click", function () { if (n.id) emit(n.id); });
    return e;
  };
  B.input = function (n, parent) {
    var ty = n.type || "text", e, host;
    function wire(readFn, writeFn, evt) {
      watch(n.id, function (v) { writeFn(e, v); });
      e.addEventListener(evt, function () { var v = readFn(e); set(n.id, v); emit(n.id, v); });
    }
    function writeVal(el, v) { if (v != null && String(el.value) !== String(v)) el.value = v; }
    if (ty === "file") {                                         // botón propio + <input type=file> oculto; el estado guarda el nombre del archivo
      host = mk("label", "sz-btn sz-btn-outlined", parent); host.style.cssText = "cursor:pointer";
      mk("span", "", host).textContent = n.text || "Elegir archivo…";
      e = mk("input", "", host); e.type = "file"; e.style.display = "none";
      if (n.accept) e.accept = n.accept; if (n.multiple) e.multiple = true;
      e.addEventListener("change", function () {
        var fs = e.files; if (!fs || !fs.length) return;
        set(n.id, Array.prototype.map.call(fs, function (f) { return f.name; }).join(", "));
        emitFiles(n.id, fs, !!n.multiple); e.value = "";
      });
      e.id = n.id; if (n.disabled) { e.disabled = true; host.classList.add("sz-disabled"); }
      return host;
    }
    if (ty === "checkbox") {
      host = mk("label", "", parent); host.style.cssText = "display:inline-flex;align-items:center;gap:.5rem;cursor:pointer";
      e = mk("input", "", host); e.type = "checkbox";
      mk("span", "", host).textContent = n.text || "";
      wire(function (x) { return x.checked; }, function (x, v) { x.checked = !!v; }, "change");
    } else if (ty === "range") {
      host = mk("div", "sz-range", parent);                    // ancho por CSS: 100 % normal, compacto en layout wide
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
  B.textarea = function (n, parent) {
    var e = mk("textarea", "sz-textarea", parent); e.id = n.id; if (n.rows) e.rows = n.rows;
    if (n.placeholder) e.placeholder = n.placeholder; if (n.disabled) e.disabled = true;
    watch(n.id, function (v) { if (v != null && e.value !== String(v)) e.value = v; });
    e.addEventListener(n.live ? "input" : "change", function () { set(n.id, e.value); emit(n.id, e.value); });
    return e;
  };
  B.img = function (n, parent) {
    var e = mk("img", "sz-img", parent); e.src = n.src; e.alt = n.alt || "";
    if (n.width) e.style.width = n.width + "px"; if (n.height) e.style.height = n.height + "px";
    return e;
  };
  /* canvas: fill = a todo el ancho, alto `height` (px CSS) y resolución nítida (devicePixelRatio) al cambiar de tamaño.
   * events = "mouse hover wheel drop key resize" → eventos id:down, id:move, id:up, id:wheel, id:drop, id:key, id:resize */
  B.canvas = function (n, parent) {
    var e = mk("canvas", "", parent); e.id = n.id;
    var ev = {}; String(n.events || "").split(/[\s,]+/).forEach(function (k) { if (k) ev[k] = 1; });
    if (n.fill) {
      e.style.cssText = "display:block;width:100%;height:" + (n.height || 150) + "px";
      var fit = function () {
        var d = g.devicePixelRatio || 1, w = Math.round(e.clientWidth * d), h = Math.round(e.clientHeight * d);
        if (!w || !h || (e.width === w && e.height === h)) return;
        e.width = w; e.height = h; if (ev.resize) emit(n.id + ":resize", { w: e.clientWidth, h: e.clientHeight, dpr: d });
      };
      /* fuera del callback del observer (frame siguiente, agrupado): evita "ResizeObserver loop completed…" */
      var fq = 0, later = function () { if (!fq) fq = requestAnimationFrame(function () { fq = 0; fit(); }); };
      if (g.ResizeObserver) new ResizeObserver(later).observe(e); else g.addEventListener("resize", later);
      requestAnimationFrame(fit);
    } else { e.width = n.width || 300; e.height = n.height || 150; }
    function pos(x) {
      var r = e.getBoundingClientRect();
      return { x: Math.round((x.clientX - r.left) * 10) / 10, y: Math.round((x.clientY - r.top) * 10) / 10, w: r.width, h: r.height, b: x.button || 0, shift: !!x.shiftKey, ctrl: !!(x.ctrlKey || x.metaKey), alt: !!x.altKey };
    }
    if (ev.mouse || ev.hover) {
      var down = false;
      e.addEventListener("pointerdown", function (x) { down = true; try { e.setPointerCapture(x.pointerId); } catch (er) { } emit(n.id + ":down", pos(x)); });
      e.addEventListener("pointermove", function (x) { if (down || ev.hover) emit(n.id + ":move", Object.assign(pos(x), { down: down })); });
      e.addEventListener("pointerup", function (x) { if (!down) return; down = false; emit(n.id + ":up", pos(x)); });
      e.addEventListener("pointercancel", function (x) { if (down) { down = false; emit(n.id + ":up", pos(x)); } });
      e.style.touchAction = "none";
    }
    if (ev.wheel) e.addEventListener("wheel", function (x) { x.preventDefault(); emit(n.id + ":wheel", Object.assign(pos(x), { dx: x.deltaX, dy: x.deltaY })); }, { passive: false });
    if (ev.drop) {
      e.addEventListener("dragover", function (x) { x.preventDefault(); e.classList.add("sz-drag-over"); });
      e.addEventListener("dragleave", function () { e.classList.remove("sz-drag-over"); });
      e.addEventListener("drop", function (x) { x.preventDefault(); x.stopPropagation(); e.classList.remove("sz-drag-over"); emitFiles(n.id + ":drop", x.dataTransfer && x.dataTransfer.files, true); });
    }
    if (ev.key) {
      e.tabIndex = 0;
      e.addEventListener("keydown", function (x) { emit(n.id + ":key", { key: x.key, code: x.code, shift: !!x.shiftKey, ctrl: !!(x.ctrlKey || x.metaKey), alt: !!x.altKey }); });
    }
    return e;
  };
  B.plot = function (n, parent) {
    var cv = mk("canvas", "sz-card", parent); cv.id = n.id;
    cv.style.cssText = "width:100%;height:" + (n.height || 160) + "px;padding:0;display:block";
    var p = plots[n.id] = { cv: cv, data: [], ymin: n.ymin, ymax: n.ymax, max: n.points || 512, raf: 0 };
    g.addEventListener("resize", function () { schedule(p); });
    schedule(p); return cv;
  };

  /* list: repite sus hijos (plantilla) por cada elemento del estado `bind` (una lista).
   * En los textos: {campo} = item.campo (vale a.b), {} = el elemento entero, {#} = número de orden (1, 2…). */
  function sub(str, item, i) {
    return String(str).replace(/\{(#|[A-Za-z_][\w.]*)?\}/g, function (m, p) {
      if (p === "#") return String(i + 1);
      var v = p ? p.split(".").reduce(function (o, k) { return o == null ? undefined : o[k]; }, item) : item;
      return v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    });
  }
  function inst(tpl, item, i, lid) {
    var n = {};
    Object.keys(tpl).forEach(function (k) {
      var v = tpl[k];
      if (k === "c") n.c = v.map(function (ch) { return inst(ch, item, i, lid); });
      else if (typeof v === "string" && k !== "bind" && k !== "show" && k !== "id" && !(k === "text" && tpl.bind != null)) n[k] = sub(v, item, i);
      else n[k] = v;
    });
    if (tpl.id) { n.id = lid + "." + i + "." + tpl.id; routes[n.id] = { ev: lid + ":" + tpl.id, i: i, item: item }; }
    return n;
  }
  B.list = function (n, parent, build) {
    var e = mk("div", "sz-list", parent); e.id = n.id;
    e.style.cssText = n.dir === "row" ? "display:flex;flex-direction:row;flex-wrap:wrap;gap:.5rem;align-items:center" : "display:flex;flex-direction:column;gap:.5rem;width:100%";
    watch(n.bind, function (arr) {
      Object.keys(routes).forEach(function (k) { if (k.indexOf(n.id + ".") === 0) delete routes[k]; });
      e.textContent = "";
      arr = Array.isArray(arr) ? arr : [];
      if (!arr.length && n.empty) { var p = mk("p", "sz-list-empty", e); p.textContent = n.empty; return; }
      arr.forEach(function (item, i) { (n.c || []).forEach(function (t) { build(inst(t, item, i, n.id), e); }); });
    });
    return e;
  };
  /* dialog: ventana modal; se abre y cierra con su estado `show`. Esc o clic fuera la cierran (evento id:close). */
  B.dialog = function (n, parent, build) {
    var ov = mk("div", "sz-modal-overlay", parent), box = mk("div", "sz-modal", ov);
    if (n.id) ov.id = n.id;
    if (n.text) mk("div", "sz-modal-title", box).textContent = n.text;
    (n.c || []).forEach(function (ch) { build(ch, box); });
    var sk = n.show && n.show[0] !== "!" ? n.show : null;
    function close() { if (sk && get(sk)) { set(sk, false); if (n.id) emit(n.id + ":close"); } }
    ov.addEventListener("mousedown", function (x) { if (x.target === ov) close(); });
    document.addEventListener("keydown", function (x) { if (x.key === "Escape" && !ov.classList.contains("sz-hide")) { x.stopPropagation(); close(); } }, true);
    return ov;
  };
  B.shortcut = function (n) { n.keys.split(",").forEach(function (k) { addKey(k, n.emit); }); return null; };

  /* persist: el valor se recuerda entre sesiones.
   * Con spkui (escritorio con la feature `sql`, o Android) va a SQLite: tabla ui(app, clave, valor) en ui.db, en la carpeta de datos de la app.
   * Si no hay SQLite (navegador normal, dll sin `sql`), al localStorage del navegador. Lo que hubiera en localStorage se pasa a SQLite solo. */
  var PAPP = g.location ? g.location.pathname : "";
  var pdb = null, pcache = {}, pready_ = null, ptimers = {}, ppend = {};
  var painted = false, pkeys = [];                                // Ui.persist() antes de pintar: se cargan junto con los widgets
  function pkey(id) { return "spkui:" + PAPP + ":" + id; }
  function lsGet(id) { try { var x = g.localStorage.getItem(pkey(id)); return x == null ? undefined : JSON.parse(x); } catch (e) { return undefined; } }
  function inv(cmd, a) { return g.__spkui.invoke(cmd, a); }
  function pready() {                                             // una sola vez: abre ui.db y trae todo lo guardado de esta app
    if (pready_) return pready_;
    if (!g.__spkui || typeof g.__spkui.invoke !== "function") return (pready_ = Promise.resolve());
    var tmo = new Promise(function (ok, ko) { setTimeout(function () { ko(new Error("tiempo agotado")); }, 2000); });
    var go = inv("sqlOpen", { name: "ui" }).then(function (r) {
      var db = r && r.db; if (db == null) throw new Error("sin base");
      return inv("sqlExec", { db: db, sql: "CREATE TABLE IF NOT EXISTS ui (app TEXT NOT NULL, clave TEXT NOT NULL, valor TEXT, PRIMARY KEY (app, clave))" })
        .then(function () { return inv("sqlQuery", { db: db, sql: "SELECT clave, valor FROM ui WHERE app = ?", params: [PAPP] }); })
        .then(function (rows) { (rows || []).forEach(function (x) { try { pcache[x.clave] = JSON.parse(x.valor); } catch (e) { } }); pdb = db; });
    });
    return (pready_ = Promise.race([go, tmo]).catch(function () { pdb = null; }));   // sin SQLite → localStorage
  }
  function pload(id) {
    if (pdb != null && id in pcache) return pcache[id];
    var v = lsGet(id);
    if (pdb != null && v !== undefined) psave(id, v);              // migra de localStorage a SQLite
    return v;
  }
  function pflush(id) {
    clearTimeout(ptimers[id]); delete ptimers[id];
    if (!(id in ppend)) return;
    var txt = ppend[id]; delete ppend[id];
    inv("sqlExec", { db: pdb, sql: "INSERT OR REPLACE INTO ui (app, clave, valor) VALUES (?, ?, ?)", params: [PAPP, id, txt] })
      .catch(function (e) { if (g.console) console.warn("[ui] persist " + id + ":", e); });
  }
  function psave(id, v) {
    var txt; try { txt = JSON.stringify(v); } catch (e) { return; }
    if (pdb == null) { try { g.localStorage.setItem(pkey(id), txt); } catch (e) { } return; }
    pcache[id] = v; ppend[id] = txt;                                // agrupa cambios seguidos (arrastrar un slider): 150 ms
    clearTimeout(ptimers[id]); ptimers[id] = setTimeout(function () { pflush(id); }, 150);
  }
  if (g.addEventListener) g.addEventListener("pagehide", function () { Object.keys(ppend).forEach(pflush); });
  function pid(n) { return n.t === "list" || n.t === "table" ? n.bind : n.id; }   // clave que se recuerda
  function usesPersist(list) { return (list || []).some(function (n) { return n.persist || usesPersist(n.c); }); }

  /* tabs: pestañas; el estado con su id guarda la pestaña activa (value de la tab, o su texto) */
  B.tabs = function (n, parent, build) {
    var e = mk("div", "sz-tabs", parent), bar = mk("div", "sz-tab-list", e), btns = {}, pans = {};
    e.id = n.id;
    (n.c || []).forEach(function (t) {
      var v = String(t.value != null ? t.value : t.text);
      var b = mk("button", "sz-tab-btn", bar); b.type = "button"; b.textContent = t.text;
      b.addEventListener("click", function () { if (String(get(n.id)) !== v) { set(n.id, v); emit(n.id, v); } });
      var p = mk("div", "sz-tab-panel", e);
      (t.c || []).forEach(function (ch) { build(ch, p); });
      decorate(p, t);
      if (t.show != null) { var neg = t.show[0] === "!", sk = neg ? t.show.slice(1) : t.show; watch(sk, function (x) { b.classList.toggle("sz-hide", neg ? !!x : !x); }); }
      btns[v] = b; pans[v] = p;
    });
    watch(n.id, function (v) { Object.keys(btns).forEach(function (k) { var on = k === String(v); btns[k].classList.toggle("sz-active", on); pans[k].classList.toggle("sz-active", on); }); });
    return e;
  };
  B.tab = function () { return null; };                          // la pinta su <tabs>

  /* table: filas = lista del estado `bind`; cols = "campo=Título|campo=Título"; clic en fila → id:row {i, item} */
  B.table = function (n, parent) {
    var wrap = mk("div", "sz-table-container", parent), tb = mk("table", "sz-table" + (n.striped ? " sz-table-striped" : ""), wrap);
    wrap.id = n.id;
    var hr = mk("tr", "", mk("thead", "", tb)), body = mk("tbody", "", tb), sortK = null, dir = 1, data = [];
    function val(item, k) { return k.split(".").reduce(function (o, x) { return o == null ? undefined : o[x]; }, item); }
    n.cols.forEach(function (c) {
      var th = mk("th", "", hr);
      if (n.sort) { th.style.cssText = "cursor:pointer;user-select:none"; th.addEventListener("click", function () { if (sortK === c[0]) dir = -dir; else { sortK = c[0]; dir = 1; } paint(); }); }
    });
    function paint() {
      Array.prototype.forEach.call(hr.children, function (th, j) { var c = n.cols[j]; th.textContent = c[1] + (sortK === c[0] ? (dir > 0 ? " ▲" : " ▼") : ""); });
      body.textContent = "";
      if (!data.length && n.empty) { var td = mk("td", "sz-list-empty", mk("tr", "", body)); td.colSpan = n.cols.length; td.textContent = n.empty; return; }
      var idx = data.map(function (_, i) { return i; });
      if (sortK != null) idx.sort(function (a, b) {
        var x = val(data[a], sortK), y = val(data[b], sortK);
        if (x == null) return 1; if (y == null) return -1;
        return dir * (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true }));
      });
      idx.forEach(function (i) {
        var item = data[i], tr = mk("tr", "", body);
        n.cols.forEach(function (c) { var v = val(item, c[0]); mk("td", "", tr).textContent = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v); });
        tr.addEventListener("click", function () { emit(n.id + ":row", { i: i, item: item }); });
      });
    }
    watch(n.bind, function (a) { data = Array.isArray(a) ? a : []; paint(); });
    return wrap;
  };

  function declare(list) {                                      // estado inicial implícito de input/select
    (list || []).forEach(function (n) {
      if (n.t === "input" && !(n.id in store)) {
        var ty = n.type || "text";
        store[n.id] = ty === "checkbox" ? !!n.checked : ty === "file" ? ""
          : n.value !== undefined ? (n.value !== "" && (ty === "range" || ty === "number") ? Number(n.value) : String(n.value))
          : ty === "range" ? (n.min !== undefined ? n.min : 0) : ty === "number" ? 0 : "";
      }
      if (n.t === "select" && !(n.id in store)) store[n.id] = n.value !== undefined ? n.value : (n.options[0] ? n.options[0][0] : "");
      if (n.t === "textarea" && !(n.id in store)) store[n.id] = n.value !== undefined ? String(n.value) : "";
      if (n.t === "button" && n.toggle && n.id && !(n.id in store)) store[n.id] = !!n.checked;
      if (n.t === "tabs" && !(n.id in store)) { var f0 = (n.c || [])[0]; store[n.id] = n.value !== undefined ? n.value : f0 ? String(f0.value != null ? f0.value : f0.text) : ""; }
      if (n.persist && pid(n) && !(n.t === "input" && n.type === "file")) { var pv = pload(pid(n)); if (pv !== undefined) store[pid(n)] = pv; }
      if (n.c) declare(n.c);
    });
  }
  function build(n, parent) {
    var f = B[n.t], el = f(n, parent, build);
    decorate(el, n);
    if (el && n.persist && pid(n)) { var k = pid(n); watch(k, function (v) { psave(k, v); }); }
    return el;
  }
  function decorate(el, n) {
    if (el && n["class"]) n["class"].split(/\s+/).forEach(function (c) { if (c) el.classList.add(c); });
    if (el && n.style) el.style.cssText += ";" + n.style;
    if (el && n.title) el.title = n.title;
    if (el && n.show != null) {                                 // show="clave" / "!clave": visible según el estado
      var neg = n.show[0] === "!", sk = neg ? n.show.slice(1) : n.show;
      watch(sk, function (v) { el.classList.toggle("sz-hide", neg ? !!v : !v); });
    }
    if (el && n.grow != null) { el.style.flexGrow = String(n.grow); el.style.flexBasis = "0"; el.style.minWidth = "0"; el.style.width = "auto"; }
    return el;
  }

  g.Ui = {
    schema: SCHEMA, common: COMMON,
    validate: function (tree) { return check(tree).issues; },
    build: function (tree) {
      var res = check(tree); report(res.issues);                // se pinta igualmente lo que se pueda
      tree = res.tree;
      if (usesPersist(tree.c) || pkeys.length) { pready().then(function () { paint(tree); }); return; }   // con persist: primero lo guardado
      paint(tree);
      function paint(tree) {
      var root = document.getElementById("app") || document.body;
      setTheme(tree.theme || "light");
      if (tree.primary) document.documentElement.style.setProperty("--sz-primary", tree.primary);
      document.body.style.margin = "0"; injectCss();
      if (tree.layout === "wide") { root.classList.add("sz-ui-wide"); root.style.cssText = "padding:0;display:flex;flex-direction:column;gap:0;box-sizing:border-box;min-height:100vh;width:100%"; }
      else root.style.cssText = "padding:16px;display:flex;flex-direction:column;gap:.75rem;box-sizing:border-box;min-height:100vh";
      painted = true;
      Object.keys(tree.state).forEach(function (k) { store[k] = tree.state[k]; });
      var pk = pkeys; pkeys = [];
      pk.forEach(function (k) { var v = pload(k); if (v !== undefined) store[k] = v; });
      declare(tree.c);
      pk.forEach(function (k) { watch(k, function (x) { psave(k, x); }); });
      tree.c.forEach(function (n) { build(n, root); });
      if (g.Spork && g.Spork.init) g.Spork.init(store);
      emit("ui:ready");                                         // el programa ya puede llamar a Ui.set / Ui.plot / ui_plot_data
      }
    },
    set: set, get: get,
    // tema en marcha: Ui.theme("dark" | "light"); sin argumento devuelve el actual
    theme: function (name) { if (name === undefined) return document.documentElement.classList.contains("sz-dark") ? "dark" : "light"; setTheme(name); },
    // cambia un atributo de un widget ya pintado: text, disabled, title, hidden, class (+clase / -clase), style
    attr: function (id, k, v) {
      var e = document.getElementById(id); if (!e) return;
      var host = e.type === "file" || e.type === "checkbox" ? e.parentNode : e;
      if (k === "text") { var sp = e.type === "file" ? host.querySelector("span") : e; sp.textContent = v == null ? "" : v; }
      else if (k === "disabled") { e.disabled = !!v; }
      else if (k === "title") host.title = v == null ? "" : v;
      else if (k === "hidden") host.style.display = v ? "none" : "";
      else if (k === "class") String(v).split(/\s+/).forEach(function (c) { if (c[0] === "-") host.classList.remove(c.slice(1)); else if (c) host.classList.add(c.replace(/^\+/, "")); });
      else if (k === "style") host.style.cssText += ";" + v;
    },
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
    on: function (id, fn) { hnd[id] = fn; },
    // aviso pasajero abajo a la derecha: Ui.toast("Guardado") · variant success / warning / error · ms (por defecto 2500)
    toast: function (text, variant, ms) {
      injectCss();
      var host = document.getElementById("sz-toasts");                // estilos de spork.css: sz-toast-container / sz-toast
      if (!host) { host = mk("div", "sz-toast-container", document.body); host.id = "sz-toasts"; }
      var e = mk("div", "sz-toast" + (variant ? " sz-toast-" + variant : ""), host); e.textContent = text == null ? "" : text;
      setTimeout(function () { e.style.transition = "opacity .3s"; e.style.opacity = "0"; setTimeout(function () { e.remove(); }, 300); }, +ms || 2500);
    },
    // pregunta modal: Ui.ask("borrar", "¿Borrar la pista?") → evento "borrar" con true/false.
    // opciones: {yes:"Sí", no:"No"} (no:false = solo un botón) · {input:"texto inicial", placeholder} → el evento lleva el texto o null
    ask: function (name, text, o) {
      o = o || {}; injectCss();
      var ov = mk("div", "sz-modal-overlay", document.body), box = mk("div", "sz-modal", ov);
      mk("div", "sz-modal-body", box).textContent = text == null ? "" : text;
      var inp = null;
      if (o.input !== undefined) { inp = mk("input", "sz-input", box); inp.type = "text"; inp.value = o.input == null ? "" : o.input; if (o.placeholder) inp.placeholder = o.placeholder; }
      var row = mk("div", "sz-modal-footer", box);
      var no = mk("button", "sz-btn sz-btn-outlined", row), yes = mk("button", "sz-btn sz-btn-filled", row);
      no.type = yes.type = "button"; no.textContent = o.no || "Cancelar"; yes.textContent = o.yes || "Aceptar";
      if (o.no === false) no.style.display = "none";
      function done(ok) { document.removeEventListener("keydown", key, true); ov.remove(); emit(name, inp ? (ok ? inp.value : null) : ok); }
      function key(x) {
        if (x.key === "Escape") { x.preventDefault(); x.stopPropagation(); done(false); }
        else if (x.key === "Enter") { x.preventDefault(); x.stopPropagation(); done(true); }
        else x.stopPropagation();                               // los atajos de la ventana no actúan con la pregunta abierta
      }
      document.addEventListener("keydown", key, true);
      yes.onclick = function () { done(true); }; no.onclick = function () { done(false); };
      ov.addEventListener("mousedown", function (x) { if (x.target === ov) done(false); });
      setTimeout(function () { (inp || yes).focus(); }, 0);
    },
    // recordar cualquier estado entre sesiones: Ui.persist("discos") (lo guardado sustituye al valor actual).
    // Llamado antes de que se pinte la ventana (justo antes o después de Ui.build), ya está cargado en ui:ready;
    // si no, devuelve una promesa que se cumple cuando está cargado.
    persist: function (k) {
      if (!painted) { if (pkeys.indexOf(k) < 0) pkeys.push(k); return pready(); }
      return pready().then(function () { var v = pload(k); if (v !== undefined) set(k, v); watch(k, function (x) { psave(k, x); }); });
    },
    // atajos en marcha: Ui.keys({"Space": "play", "Ctrl+S": "guardar"})
    keys: function (map) { Object.keys(map || {}).forEach(function (k) { addKey(k, map[k]); }); }
  };
  /* atajos: si el evento es el id de un botón, se pulsa el botón (así un conmutador cambia de estado); si no, se emite tal cual */
  var keymap = [], keyOn = false;
  function addKey(combo, ev) {
    var p = parseKey(combo); if (p.err) { if (g.console) console.warn("[ui] atajo " + combo + ": " + p.err); return; }
    keymap = keymap.filter(function (m) { return !(m.p.key === p.key && m.p.ctrl === p.ctrl && m.p.shift === p.shift && m.p.alt === p.alt); });
    keymap.push({ p: p, ev: String(ev) });
    if (!keyOn) { keyOn = true; document.addEventListener("keydown", onKey); }
  }
  function onKey(x) {
    var t = x.target || {}, tn = t.tagName || "";
    var typing = t.isContentEditable || tn === "TEXTAREA" || tn === "SELECT" || (tn === "INPUT" && !/^(range|checkbox|button|file)$/.test(t.type));
    var k = x.key === " " ? "space" : String(x.key || "").toLowerCase(), c = String(x.code || "").toLowerCase();
    var ctrl = x.ctrlKey || x.metaKey;
    for (var i = 0; i < keymap.length; i++) {
      var m = keymap[i], p = m.p;
      if (p.ctrl !== ctrl || p.alt !== x.altKey) continue;
      if (p.shift !== x.shiftKey && !(p.key.length === 1 && !/[a-z0-9]/.test(p.key))) continue;   // "?" o "+" ya llevan Mayús
      if (!(p.key === k || p.key === c || "key" + p.key === c || "digit" + p.key === c)) continue;
      if (typing && !ctrl && !x.altKey) return;                 // escribiendo: las teclas sueltas son del campo
      if (x.repeat && p.key.indexOf("arrow") !== 0) { x.preventDefault(); return; }
      x.preventDefault();
      var el = document.getElementById(m.ev);
      if (el && el.tagName === "BUTTON") { if (!el.disabled) el.click(); } else emit(m.ev);
      return;
    }
  }
  var timers = {};
  function setTheme(name) {
    var dark = name === "dark", h = document.documentElement, b = document.body;
    h.classList.toggle("sz-dark", dark); h.classList.toggle("sz-light", !dark);
    if (b) { b.classList.toggle("sz-dark", dark); b.classList.toggle("sz-light", !dark); }
  }
  // estilos propios de la capa (una vez): botón conmutador pulsado y modo herramienta (wide) compacto
  function injectCss() {
    if (document.getElementById("sz-ui-css")) return;
    var st = document.createElement("style"); st.id = "sz-ui-css";
    st.textContent =
      ".sz-range{width:100%}" +
      ".sz-hide{display:none!important}" +
      ".sz-list-empty{opacity:.6}" +
      ".sz-tab-panel.sz-active{display:flex;flex-direction:column;gap:.75rem}" +
      ".sz-table tbody tr{cursor:pointer}.sz-table tbody tr:hover{background:color-mix(in srgb,var(--sz-primary) 8%,transparent)}" +
      ".sz-modal{color:var(--sz-on-surface)}" +
      ".sz-ui-wide .sz-modal{border-radius:12px;padding:20px;gap:12px}" +
      ".sz-btn.sz-on{background:var(--sz-primary)!important;color:var(--sz-on-primary)!important;border-color:var(--sz-primary)!important}" +
      ".sz-drag-over{outline:2px dashed var(--sz-primary);outline-offset:-2px}" +
      ".sz-ui-wide .sz-row{gap:5px!important;padding:5px 10px;flex-wrap:wrap;width:100%;box-sizing:border-box}" +
      ".sz-ui-wide input[type=number].sz-input{width:74px}" +
      ".sz-ui-wide .sz-col{gap:0}" +
      ".sz-ui-wide .sz-btn{width:auto;padding:3px 10px;border-radius:4px;font-size:.82rem;font-weight:500;box-shadow:none;transform:none}" +
      ".sz-ui-wide .sz-btn-outlined,.sz-ui-wide .sz-btn-text{background:var(--sz-surface);color:var(--sz-on-surface);border:1px solid color-mix(in srgb,var(--sz-on-surface) 22%,transparent)}" +
      ".sz-ui-wide .sz-btn-outlined:hover:not(:disabled),.sz-ui-wide .sz-btn-text:hover:not(:disabled){background:color-mix(in srgb,var(--sz-on-surface) 9%,var(--sz-surface))}" +
      ".sz-ui-wide .sz-btn-filled{border:1px solid var(--sz-primary)}" +
      ".sz-ui-wide .sz-range{width:110px}" +
      ".sz-ui-wide .sz-input,.sz-ui-wide .sz-select{width:auto;padding:3px 8px;border-radius:6px;font-size:.82rem;border-width:1px}" +
      ".sz-ui-wide .sz-select{padding-right:28px;background-position:right 8px center}" +

      ".sz-ui-wide span,.sz-ui-wide p{font-size:.85rem}" +
      ".sz-ui-wide hr.sz-divider{margin:0}" +
      ".sz-ui-wide .sz-card{border-radius:0;box-shadow:none;padding:0;gap:0;border-width:0 0 1px 0}";
    (document.head || document.documentElement).appendChild(st);
  }
  function Ui_cancel(name) { if (timers[name] !== undefined) { clearInterval(timers[name]); delete timers[name]; } }
})(window);
