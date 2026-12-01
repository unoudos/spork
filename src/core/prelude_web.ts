// prelude_web.ts — prelude de Spork para el NAVEGADOR (import "web").
// Parte del mismo mapeo que prelude_js.ts (BASE + SHARED: print, map, filter, fechas, matrices, fetch… son JS puro y
// valen igual) y cambia solo lo que en Bun usa Bun.*, process.*, node:* o Buffer:
//   · salida/entrada → consola del navegador (+ <pre id="spork-console"> si existe); input() = campo de texto en esa consola
//   · f_read / f_write / … → ficheros virtuales en localStorage (no hay disco en el navegador)
//   · todo lo que lanza procesos o toca el SO (run, shell, ps_*, zip_*, ls, mkdir…) se detecta SOLO por su salida
//     (si la plantilla contiene Bun./process./node:/Buffer/require) y pasa a WEB_UNSUPPORTED: el emitter avisa al
//     compilar y en ejecución lanza "x() no existe en el navegador".
import { BASE_MAPPING, SHARED_OVERRIDES, harden, csvParse, csvStringify } from './prelude_js';

type Fn = (args: string[]) => string;

/** Código que emitter_web inyecta ANTES del programa: define __spkWeb (lo usan las plantillas de abajo). */
export const WEB_RUNTIME = String.raw`const __spkWeb = (() => {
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
`;

const lastSeg = (a: string) => `String(${a}).split("/").pop()`;
/** Expresión JS (función) que reescribe una URL http(s) para que pase por un proxy sin CORS: en el APK (SporkBridge) `/proxy?url=` lo atiende MainActivity
 *  (OkHttp); en spkui `spk://proxy/` → `/proxy?url=` lo reescribe spkui en el HTML; en un navegador normal la deja igual. */
const SPKUI_URL = `((__x) => /^https?:/i.test(__x) ? ((window.SporkBridge || window.__spkProxy) ? '/proxy?url=' + encodeURIComponent(__x) : window.__spkui ? 'spk://proxy/' + encodeURIComponent(__x) : __x) : __x)`;

// ── Versiones de navegador ──────────────────────────────────────────────────────────
const WEB_OVERRIDES: Record<string, Fn> = {
  // http_get en el navegador: en el APK (target kt) usa el puente nativo SporkBridge (OkHttp, sin CORS); dentro de spkui (window.__spkui) las URL http(s) pasan por su proxy sin CORS (`spk://proxy/` → `/proxy?url=`, lo reescribe spkui
  // en el HTML); en un navegador normal, fetch directo (sujeto a CORS).
  "http_get": ([url, hdrs]) => `(await (async (__u) => { if (window.SporkBridge) { const __b = String(window.SporkBridge.httpGet(__u)); if (__b.startsWith('__ERR__:')) throw new Error(__b.slice(8)); return __b; } const __r = await fetch(/^https?:/i.test(__u) ? (window.__spkProxy ? '/proxy?url=' + encodeURIComponent(__u) : window.__spkui ? 'spk://proxy/' + encodeURIComponent(__u) : __u) : __u${hdrs ? ', { headers: ' + hdrs + ' }' : ''}); if (!__r.ok) throw new Error('http_get ' + __r.status); return __r.text(); })(String(${url})))`,
  // fetch_* en el navegador: dentro de spkui (window.__spkui) las URL http(s) pasan por su proxy (`spk://proxy/` → `/proxy?url=`, sin CORS ni
  // dependencia de --disable-web-security); fuera de spkui, fetch directo (sujeto a CORS). El proxy reenvía el Content-Type, así que el charset se respeta.
  "fetch_json":  ([a]) => `(await fetch(${SPKUI_URL}(${a})).then(r=>r.json()))`,
  "fetch_encoding": ([url, enc]) => `(await (async (__u) => {
    const _r = await fetch(${SPKUI_URL}(__u));
    const _b = await _r.arrayBuffer();
    const _m = (_r.headers.get('content-type') || '').match(/charset=([^;]+)/i);
    return new TextDecoder(_m ? _m[1].trim() : String(${enc ?? '"ISO-8859-1"'}).replace(/^["]|["]$/g,'')).decode(_b);
  })(${url}))`,
  "fetch_auto": ([url]) => `(await (async (__u) => {
    const _r = await fetch(${SPKUI_URL}(__u));
    const _b = await _r.arrayBuffer();
    const _m = (_r.headers.get('content-type') || '').match(/charset=([^;]+)/i);
    return new TextDecoder(_m ? _m[1].trim() : 'UTF-8').decode(_b);
  })(${url}))`,
  "fetch_all":      ([urls]) => `(await Promise.all((${urls}).map(u => fetch(${SPKUI_URL}(u)).then(r=>r.text()))))`,
  "fetch_all_json": ([urls]) => `(await Promise.all((${urls}).map(u => fetch(${SPKUI_URL}(u)).then(r=>r.json()))))`,
  "fetch_all_encoding": ([urls, enc]) => `(await Promise.all((${urls}).map(async u => {
    const _r = await fetch(${SPKUI_URL}(u));
    const _b = await _r.arrayBuffer();
    const _m = (_r.headers.get('content-type') || '').match(/charset=([^;]+)/i);
    return new TextDecoder(_m ? _m[1].trim() : String(${enc ?? '"ISO-8859-1"'}).replace(/^["]|["]$/g,'')).decode(_b);
  })))`,

  // salida / entrada
  "print": (a) => `__spkWeb.print(${a.join(', ')})`,
  "puts":  (a) => `__spkWeb.print(${a.join(', ')})`,
  "printn": (a) => `__spkWeb.print(${a.join(', ')})`,
  "p":     (a) => `__spkWeb.print(${a.join(', ')})`,
  "pp":    ([a]) => `__spkWeb.print(JSON.stringify(${a}, null, 2))`,
  "write":  (a) => `__spkWeb.write(${a.length ? a.map(x => `String(${x})`).join(' + ') : '""'})`,
  "write_": (a) => `__spkWeb.write(${a.length ? a.map(x => `String(${x})`).join(' + ') : '""'})`,
  "print_err": ([a]) => `__spkWeb.err(${a})`,
  "input": ([p]) => `(await __spkWeb.input(${p ?? '""'}))`,
  "cls":   () => `__spkWeb.clear()`,
  "clear": () => `__spkWeb.clear()`,
  "sleep": ([a]) => `(await new Promise((__r) => setTimeout(__r, Number(${a}))))`,
  "spk.sleep": ([a]) => `(await new Promise((__r) => setTimeout(__r, Number(${a ?? '0'}))))`,
  "exitp":     ([a]) => `__spkWeb.exit(${a ?? '0'})`,
  "spk.exit":  ([a]) => `__spkWeb.exit(${a ?? '0'})`,

  // entorno
  "env":      () => `""`,
  "spk.env":  () => `null`,
  "whoami":   () => `""`,
  "hostname": () => `location.hostname`,
  "platform": () => `"web"`,
  "pwd":      () => `location.pathname`,
  "script_dir": () => `location.href.replace(/[^/]*$/, "")`,
  "spk.args": () => `Array.from(new URLSearchParams(location.search).values())`,

  // ficheros virtuales (localStorage)
  "f_read":   ([a]) => `__spkWeb.fread(${a})`,
  "spk.read": ([a]) => `__spkWeb.fread(${a})`,
  "f_write":  ([a, b]) => `__spkWeb.fwrite(${a}, ${b})`,
  "spk.write": ([a, b]) => `__spkWeb.fwrite(${a}, ${b})`,
  "f_append": ([a, b]) => `__spkWeb.fappend(${a}, ${b})`,
  "spk.append": ([a, b]) => `__spkWeb.fappend(${a}, ${b})`,
  "f_exists_q":    ([a]) => `__spkWeb.fhas(${a})`,
  "file_exists_q": ([a]) => `__spkWeb.fhas(${a})`,
  "path_exists_q": ([a]) => `__spkWeb.fhas(${a})`,
  "f_delete": ([a]) => `__spkWeb.fdel(${a})`,
  "f_lines":  ([a]) => `__spkWeb.fread(${a}).split("\\n")`,
  "make":     ([a]) => `__spkWeb.fwrite(${a}, "")`,
  "read_json":  ([a]) => `JSON.parse(__spkWeb.fread(${a}))`,
  "write_json": ([a, b]) => `__spkWeb.fwrite(${a}, JSON.stringify(${b}, null, 2))`,
  "read_csv":   ([a]) => csvParse(`__spkWeb.fread(${a})`),
  "write_csv":  ([a, b]) => `__spkWeb.fwrite(${a}, ${csvStringify(b)})`,
  // download(url, nombre): descarga del navegador
  "download": ([a, b]) => `(await __spkWeb.download(${a}, ${b}))`,

  // hashes y base64 sin Bun/Buffer (md5 no existe en WebCrypto → queda como no disponible)
  "sha256": ([a]) => `(await __spkWeb.hash("SHA-256", ${a}))`,
  "sha1":   ([a]) => `(await __spkWeb.hash("SHA-1", ${a}))`,
  "base64_encode": ([a]) => `__spkWeb.b64e(${a})`,
  "base64_decode": ([a]) => `__spkWeb.b64d(${a})`,

  // rutas como texto (sin node:path)
  "path_join":    (a) => `[${a.join(', ')}].join("/").replace(/\\/+/g, "/")`,
  "path_combine": (a) => `[${a.join(', ')}].join("/").replace(/\\/+/g, "/")`,
  "path_base": ([a]) => lastSeg(a),
  "path_name": ([a]) => lastSeg(a),
  "path_dir":  ([a]) => `(String(${a}).split("/").slice(0, -1).join("/") || ".")`,
  "path_ext":       ([a]) => `((__p) => { const __m = /\\.[^./]*$/.exec(__p); return __m ? __m[0] : ""; })(String(${a}))`,
  "path_extension": ([a]) => `((__p) => { const __m = /\\.[^./]*$/.exec(__p); return __m ? __m[0] : ""; })(String(${a}))`,
  "path_stem":        ([a]) => `${lastSeg(a)}.replace(/\\.[^.]*$/, "")`,
  "path_noextension": ([a]) => `${lastSeg(a)}.replace(/\\.[^.]*$/, "")`,

  "import_": ([m]) => `(await import(${m}))`,

  // workers: en la página `worker("x.htx")` crea el worker y `w.send(x)` / `w.on_message(fn)` (→ send(w, x) / on_message(w, fn)) hablan con él;
  // dentro de un `#@worker` (worker.ts) `send(x)` / `on_message(fn)` hablan con la página.
  "worker":     ([a]) => `__spkWeb.worker(${a})`,
  "proc":       ([a]) => `__spkWeb.proc(${a})`,
  "serial":     ([p, b]) => `__spkWeb.serial(${p}${b !== undefined ? ', ' + b : ''})`,
  "serial_ports": ([scan]) => `(await window.__spkui.invoke('serialList', ${scan !== undefined ? '{ scan: ' + scan + ' }' : '{}'}))`,
  "pool":       ([a, n]) => `__spkWeb.pool(${a}${n !== undefined ? ', ' + n : ''})`,
  "send":       (a) => a.length >= 2 ? `${a[0]}.send(${a[1]})` : `__spkWeb.send(${a[0]})`,
  "on_message": (a) => a.length >= 2 ? `${a[0]}.on_message(${a[1]})` : `__spkWeb.onMessage(${a[0]})`,
  "cores":      () => `(navigator.hardwareConcurrency || 4)`,
  "call":       ([a, ...r]) => `__spkWeb.call(${a}${r.length ? ', ' + r.join(', ') : ''})`,
};

// ── Detección automática de lo que solo existe en Bun/Node ───────────────────────────
const HOST_ONLY = /\b(?:Bun|process|Buffer)\b|node:|\brequire\(|import\.meta/;
const merged: Record<string, Fn> = { ...BASE_MAPPING, ...SHARED_OVERRIDES, ...WEB_OVERRIDES };

/** Funciones del prelude que no tienen versión de navegador (el emitter avisa al compilar). */
export const WEB_UNSUPPORTED = new Set<string>();
for (const [name, fn] of Object.entries(merged)) {
  if (name in WEB_OVERRIDES) continue;
  let probe = '';
  try { probe = fn(['_', '_', '_']); } catch { try { probe = fn([]); } catch { continue; } }
  if (HOST_ONLY.test(probe)) { WEB_UNSUPPORTED.add(name); merged[name] = () => `__spkWeb.nope(${JSON.stringify(name)})`; }
}

export const WEB_MAPPING: Record<string, Fn> = harden(merged);
