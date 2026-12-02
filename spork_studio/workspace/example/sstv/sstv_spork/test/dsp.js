const __spkWeb = (() => {
  const mem = new Map(), F = 'spk:file:';
  const st = {
    get: k => { try { return localStorage.getItem(k); } catch { return mem.has(k) ? mem.get(k) : null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { mem.set(k, v); } },
    del: k => { try { localStorage.removeItem(k); } catch { mem.delete(k); } },
  };
  const str = x => typeof x === 'string' ? x : (x !== null && typeof x === 'object'
    ? (() => { try { return JSON.stringify(x, (_, v) => typeof v === 'bigint' ? String(v) : v); } catch { return String(x); } })() : String(x));
  const out = () => document.getElementById('spork-console');
  let active = null;                                   // campo de input() abierto: el texto nuevo se inserta antes
  const show = s => { const e = out(); if (!e) return; const t = document.createTextNode(s);
    active && active.parentNode === e ? e.insertBefore(t, active) : e.append(t); e.scrollTop = e.scrollHeight; };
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
      if (e) { show(p); e.append(inp); e.onclick = () => inp.focus(); e.scrollTop = e.scrollHeight; }
      else { bar = document.createElement('label'); bar.style.cssText = 'position:fixed;left:0;right:0;bottom:0;padding:8px 12px;background:#111;color:#eee;font:14px ui-monospace,Consolas,monospace;z-index:99999';
        bar.append(p + ' ', inp); document.body.append(bar); }
      active = inp; inp.focus();
      inp.addEventListener('keydown', ev => { if (ev.key !== 'Enter') return; ev.preventDefault();
        const v = inp.value; active = null; inp.remove(); if (bar) bar.remove(); if (e) { e.onclick = null; show(v + '\n'); }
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
window.__state = {};

(async () => {
  var fm_fs, fm_D, fm_fsd, fm_L, fm_cr, fm_ci, fm_pr, fm_pi, fm_b1r, fm_b1i, fm_b2r, fm_b2i, fm_k, fm_s1r, fm_s1i, fm_s2r, fm_s2i, fm_zr0, fm_zi0, fm_ar, fm_ai, fm_ac, fm_cap, fm_len, fm_base, fm_re, fm_im, fm_zr, fm_zi, dec_estado, dec_forzado, dec_scanT, dec_modo, dec_esperado, dec_fila, dec_fallos, dec_tol, dec_r36y, dec_r36cr, dec_pulsos, dec_rIni, dec_rFin, dec_pulsoT, dec_ultDiag, dec_ultTexto, dec_ultAviso, st_level, st_f, st_diag, st_fila, st_estado, enc_out, enc_fs, enc_t, enc_n, enc_ph, NAN, DOS_PI, WP, TOLP, MODOS, ORDENADOS;
  function modo_rgb(nombre, vis, T, scott) {
    let sync, pre, sep, g, b, r, off, linea;
    sync = scott ? 0.009 : 0.004862;
    pre = scott ? 0.0015 : 0.000572;
    sep = pre;
    g = sync + pre;
    b = g + T + sep;
    r = b + T + sep;
    off = scott ? [(sync + pre), (-(2 * T + sep)), (-T)] : [r, g, b];
    linea = scott ? (sync + pre + 3 * T + 2 * sep) : (sync + pre + 3 * T + 3 * sep);
    return MODOS.push({ nombre: nombre, vis: vis, w: 320, h: 256, tipo: "rgb", sync: sync, scan: T, linea: linea, rows: 1, off: off, first: (scott ? (2 * T + 2 * sep) : 0), fin: (Math.max(off[0], off[1], off[2]) + T), ini: Math.min(0, off[0], off[1], off[2]), pre: pre, sep: sep, scott: scott });
  }
  function modo_pd(nombre, vis, w, h, T) {
    let sync, pre, off;
    sync = 0.02;
    pre = 0.00208;
    off = [(sync + pre), (sync + pre + T), (sync + pre + 2 * T), (sync + pre + 3 * T)];
    return MODOS.push({ nombre: nombre, vis: vis, w: w, h: h, tipo: "pd", sync: sync, scan: T, linea: (sync + pre + 4 * T), rows: 2, off: off, first: 0, fin: (off[3] + T), ini: 0, pre: pre });
  }
  function modo_por_vis(v) {
    let m;
    for (m of MODOS) {
      if (m.vis === v) {
        return m;
      } else {

      }
    }
    return null;
  }
  function fm_init(fs) {
    let w0;
    fm_fs = fs;
    fm_D = Math.max(1, Math.round(fs / 24000));
    fm_fsd = fs / fm_D;
    fm_L = Math.max(3, Math.round(fs / 3200));
    w0 = 2 * Math.PI * 1900 / fs;
    fm_cr = Math.cos(w0);
    fm_ci = -Math.sin(w0);
    fm_pr = 1.0;
    fm_pi = 0.0;
    fm_b1r = new Float64Array(fm_L);
    fm_b1i = new Float64Array(fm_L);
    fm_b2r = new Float64Array(fm_L);
    fm_b2i = new Float64Array(fm_L);
    fm_k = 0;
    fm_s1r = 0.0;
    fm_s1i = 0.0;
    fm_s2r = 0.0;
    fm_s2i = 0.0;
    fm_zr0 = 0.0;
    fm_zi0 = 0.0;
    fm_ar = 0.0;
    fm_ai = 0.0;
    fm_ac = 0;
    fm_cap = 262144;
    fm_len = 0;
    fm_base = 0;
    fm_re = new Float32Array(fm_cap);
    fm_im = new Float32Array(fm_cap);
    fm_zr = new Float32Array(fm_cap);
    fm_zi = new Float32Array(fm_cap);
  }
  function fm_crece() {
    let nc, r2, i2, r3, i3;
    nc = fm_cap * 2;
    r2 = new Float32Array(nc);
    i2 = new Float32Array(nc);
    r3 = new Float32Array(nc);
    i3 = new Float32Array(nc);
    r2.set(fm_re);
    i2.set(fm_im);
    r3.set(fm_zr);
    i3.set(fm_zi);
    fm_re = r2;
    fm_im = i2;
    fm_zr = r3;
    fm_zi = i3;
    fm_cap = nc;
  }
  function fm_push(x) {
    let i, v, mr, mi, nr, k, m;
    { const __f1 = 0, __t1 = x.length;
    if (__f1 <= __t1) { for (i = __f1; i < __t1; i++) {
      v = x[i];
      mr = v * fm_pr;
      mi = v * fm_pi;
      nr = fm_pr * fm_cr - fm_pi * fm_ci;
      fm_pi = fm_pr * fm_ci + fm_pi * fm_cr;
      fm_pr = nr;
      k = fm_k;
      fm_s1r += mr - fm_b1r[k];
      fm_b1r[k] = mr;
      fm_s1i += mi - fm_b1i[k];
      fm_b1i[k] = mi;
      fm_s2r += fm_s1r - fm_b2r[k];
      fm_b2r[k] = fm_s1r;
      fm_s2i += fm_s1i - fm_b2i[k];
      fm_b2i[k] = fm_s1i;
      fm_k = (k + 1 === fm_L) ? 0 : (k + 1);
      fm_ar += fm_s2r * fm_zr0 + fm_s2i * fm_zi0;
      fm_ai += fm_s2i * fm_zr0 - fm_s2r * fm_zi0;
      fm_zr0 = fm_s2r;
      fm_zi0 = fm_s2i;
      fm_ac += 1;
      if (fm_ac === fm_D) {
        if (fm_len === fm_cap) {
          fm_crece();
        }
        fm_re[fm_len] = fm_ar;
        fm_im[fm_len] = fm_ai;
        fm_zr[fm_len] = fm_s2r;
        fm_zi[fm_len] = fm_s2i;
        fm_len += 1;
        fm_ar = 0.0;
        fm_ai = 0.0;
        fm_ac = 0;
      }
    } }
    else { for (i = __f1; i > __t1; i--) {
      v = x[i];
      mr = v * fm_pr;
      mi = v * fm_pi;
      nr = fm_pr * fm_cr - fm_pi * fm_ci;
      fm_pi = fm_pr * fm_ci + fm_pi * fm_cr;
      fm_pr = nr;
      k = fm_k;
      fm_s1r += mr - fm_b1r[k];
      fm_b1r[k] = mr;
      fm_s1i += mi - fm_b1i[k];
      fm_b1i[k] = mi;
      fm_s2r += fm_s1r - fm_b2r[k];
      fm_b2r[k] = fm_s1r;
      fm_s2i += fm_s1i - fm_b2i[k];
      fm_b2i[k] = fm_s1i;
      fm_k = (k + 1 === fm_L) ? 0 : (k + 1);
      fm_ar += fm_s2r * fm_zr0 + fm_s2i * fm_zi0;
      fm_ai += fm_s2i * fm_zr0 - fm_s2r * fm_zi0;
      fm_zr0 = fm_s2r;
      fm_zi0 = fm_s2i;
      fm_ac += 1;
      if (fm_ac === fm_D) {
        if (fm_len === fm_cap) {
          fm_crece();
        }
        fm_re[fm_len] = fm_ar;
        fm_im[fm_len] = fm_ai;
        fm_zr[fm_len] = fm_s2r;
        fm_zi[fm_len] = fm_s2i;
        fm_len += 1;
        fm_ar = 0.0;
        fm_ai = 0.0;
        fm_ac = 0;
      }
    } } }
    m = Math.sqrt(fm_pr * fm_pr + fm_pi * fm_pi);
    fm_pr /= m;
    fm_pi /= m;
  }
  function fm_drop_before(idx) {
    let d;
    d = Math.floor(idx) - fm_base;
    if (d < 60000) {
      return;
    } else {

    }
    if (d > fm_len) {
      d = fm_len;
    }
    fm_re.copyWithin(0, d, fm_len);
    fm_im.copyWithin(0, d, fm_len);
    fm_zr.copyWithin(0, d, fm_len);
    fm_zi.copyWithin(0, d, fm_len);
    fm_len -= d;
    fm_base += d;
  }
  function fm_now() {
    return (fm_base + fm_len) / fm_fsd;
  }
  function fm_freq(i0, i1) {
    let a, b, sr, si, i;
    a = Math.round(i0) - fm_base;
    b = Math.round(i1) - fm_base;
    if (b <= a) {
      b = a + 1;
    }
    if (a < 0 || b > fm_len) {
      return NAN;
    } else {

    }
    sr = 0.0;
    si = 0.0;
    { const __f2 = a, __t2 = b;
    if (__f2 <= __t2) { for (i = __f2; i < __t2; i++) {
      sr += fm_re[i];
      si += fm_im[i];
    } }
    else { for (i = __f2; i > __t2; i--) {
      sr += fm_re[i];
      si += fm_im[i];
    } } }
    if (sr === 0 && si === 0) {
      return NAN;
    } else {

    }
    return 1900 + Math.atan2(si, sr) * fm_fs / DOS_PI;
  }
  function fm_rho(i0, i1) {
    let a, b, kk, sr, si, pw, i, th, c, sn, xr, xi;
    a = Math.round(i0) - fm_base;
    b = Math.round(i1) - fm_base;
    if (b <= a) {
      b = a + 1;
    }
    if (a < 0 || b > fm_len) {
      return NAN;
    } else {

    }
    kk = 2 * Math.PI * 700 / fm_fsd;
    sr = 0.0;
    si = 0.0;
    pw = 0.0;
    { const __f3 = a, __t3 = b;
    if (__f3 <= __t3) { for (i = __f3; i < __t3; i++) {
      th = kk * (fm_base + i);
      c = Math.cos(th);
      sn = Math.sin(th);
      xr = fm_zr[i];
      xi = fm_zi[i];
      sr += xr * c - xi * sn;
      si += xr * sn + xi * c;
      pw += xr * xr + xi * xi;
    } }
    else { for (i = __f3; i > __t3; i--) {
      th = kk * (fm_base + i);
      c = Math.cos(th);
      sn = Math.sin(th);
      xr = fm_zr[i];
      xi = fm_zi[i];
      sr += xr * c - xi * sn;
      si += xr * sn + xi * c;
      pw += xr * xr + xi * xi;
    } } }
    if (pw === 0) {
      return NAN;
    } else {

    }
    return (sr * sr + si * si) / ((b - a) * pw);
  }
  function dec_init(fs) {
    fm_init(fs);
    dec_estado = "buscar";
    dec_forzado = null;
    dec_scanT = 0.0;
    dec_modo = null;
    dec_esperado = 0.0;
    dec_fila = 0;
    dec_fallos = 0;
    dec_tol = 0.02;
    dec_r36y = null;
    dec_r36cr = null;
    dec_pulsos = [];
    dec_rIni = -1.0;
    dec_rFin = -1.0;
    dec_pulsoT = 0.0;
    dec_ultDiag = 0.0;
    dec_ultTexto = "";
    dec_ultAviso = -10.0;
    st_level = 0.0;
    st_f = NAN;
    st_diag = "";
    st_fila = 0;
    st_estado = "buscar";
  }
  function F(t0, t1) {
    return fm_freq(t0 * fm_fsd, t1 * fm_fsd);
  }
  function R(t0, t1) {
    return fm_rho(t0 * fm_fsd, t1 * fm_fsd);
  }
  function val(f) {
    return (f !== f) ? 0.0 : Math.max(0, Math.min(255, (f - 1500) / 800 * 255));
  }
  function ventana_sync(syncT) {
    return Math.max(0.0024, Math.min(0.008, 0.5 * syncT));
  }
  function canal(t0, T, w) {
    let out, j;
    out = new Float32Array(w);
    { const __f4 = 0, __t4 = w;
    if (__f4 <= __t4) { for (j = __f4; j < __t4; j++) {
      out[j] = val(F(t0 + j * T / w, t0 + (j + 1) * T / w));
    } }
    else { for (j = __f4; j > __t4; j--) {
      out[j] = val(F(t0 + j * T / w, t0 + (j + 1) * T / w));
    } } }
    return out;
  }
  function ycc(y, cr, cb2, w) {
    let px, x, c1, c2;
    px = new Uint8ClampedArray(w * 4);
    { const __f5 = 0, __t5 = w;
    if (__f5 <= __t5) { for (x = __f5; x < __t5; x++) {
      c1 = (cr !== null) ? (cr[Math.min(cr.length - 1, Math.floor(x * cr.length / w))] - 128) : 0.0;
      c2 = (cb2 !== null) ? (cb2[Math.min(cb2.length - 1, Math.floor(x * cb2.length / w))] - 128) : 0.0;
      px[(x * 4)] = (y[x] + 1.402 * c1);
      px[(x * 4 + 1)] = (y[x] - 0.344136 * c2 - 0.714136 * c1);
      px[(x * 4 + 2)] = (y[x] + 1.772 * c2);
      px[(x * 4 + 3)] = 255;
    } }
    else { for (x = __f5; x > __t5; x--) {
      c1 = (cr !== null) ? (cr[Math.min(cr.length - 1, Math.floor(x * cr.length / w))] - 128) : 0.0;
      c2 = (cb2 !== null) ? (cb2[Math.min(cb2.length - 1, Math.floor(x * cb2.length / w))] - 128) : 0.0;
      px[(x * 4)] = (y[x] + 1.402 * c1);
      px[(x * 4 + 1)] = (y[x] - 0.344136 * c2 - 0.714136 * c1);
      px[(x * 4 + 2)] = (y[x] + 1.772 * c2);
      px[(x * 4 + 3)] = 255;
    } } }
    return px;
  }
  function emite(y, px) {
    if (y >= 0 && y < dec_modo.h) {
      ev_fila(y, px);
    }
  }
  function busca_sync(esp, tol, syncT, estricto) {
    let ws, ini, fin, mIni, mFin, mLen, a, a1;
    ws = ventana_sync(syncT);
    ini = -1.0;
    fin = -1.0;
    mIni = -1.0;
    mFin = -1.0;
    mLen = -1.0;
    a = esp - tol - 0.3 * ws;
    a1 = esp + tol + syncT - 0.7 * ws;
    while (a <= a1) {
      if (R(a, a + ws) > 0.25) {
        if (ini < 0) {
          ini = a;
        }
        fin = a;
      } else {
        if (ini >= 0 && fin - ini > mLen) {
          mLen = fin - ini;
          mIni = ini;
          mFin = fin;
        }
        ini = -1.0;
      }
      a += 0.0002;
    }
    if (ini >= 0 && fin - ini > mLen) {
      mLen = fin - ini;
      mIni = ini;
      mFin = fin;
    }
    if (mIni < 0 || mLen < 0.55 * syncT) {
      return NAN;
    } else {

    }
    if (estricto && Math.abs(mLen - syncT) > 0.3 * syncT) {
      return NAN;
    } else {

    }
    return mFin + 0.5 * ws - syncT;
  }
  function dec_empieza(m, t0, tol) {
    dec_modo = m;
    dec_esperado = t0;
    dec_fila = 0;
    dec_fallos = 0;
    dec_tol = tol;
    dec_r36y = null;
    dec_r36cr = null;
    dec_pulsos = [];
    dec_rIni = -1.0;
    dec_estado = "imagen";
    return ev_modo(m);
  }
  function rastrea_pulsos() {
    let now, a, ancho;
    now = fm_now();
    if (dec_pulsoT < now - 6) {
      dec_pulsoT = now - 6;
    }
    a = dec_pulsoT;
    while (a + WP <= now - 0.03) {
      if (R(a, a + WP) > 0.25) {
        if (dec_rIni < 0) {
          dec_rIni = a;
        }
        dec_rFin = a;
      } else if (dec_rIni >= 0) {
        ancho = dec_rFin - dec_rIni;
        if (ancho >= 0.0035 && ancho <= 0.03) {
          dec_pulsos.push([(dec_rFin + 0.5 * WP), ancho]);
        }
        dec_rIni = -1.0;
      }
      a += 0.0005;
    }
    dec_pulsoT = a;
    while (dec_pulsos.length > 80) {
      dec_pulsos.shift();
    }
  }
  function busca_pulso(t, sT) {
    let i, p;
    i = dec_pulsos.length - 1;
    while (i >= 0) {
      p = dec_pulsos[i];
      if (p[0] < t - TOLP) {
        break;
      } else {

      }
      if (Math.abs(p[0] - t) <= TOLP && Math.abs(p[1] - sT) <= 0.35 * sT + 0.0006) {
        return p;
      } else {

      }
      i -= 1;
    }
    return null;
  }
  function cadencia_pulsos() {
    let n, i, p3, m, p2, p1, p0;
    n = dec_pulsos.length;
    i = n - 1;
    while (i >= 3 && i >= n - 12) {
      p3 = dec_pulsos[i];
      for (m of ORDENADOS) {
        if (Math.abs(p3[1] - m.sync) > 0.35 * m.sync + 0.0006) {
          continue;
        } else {

        }
        p2 = busca_pulso(p3[0] - m.linea, m.sync);
        if (p2 === null) {
          continue;
        } else {

        }
        p1 = busca_pulso(p2[0] - m.linea, m.sync);
        if (p1 === null) {
          continue;
        } else {

        }
        p0 = busca_pulso(p1[0] - m.linea, m.sync);
        if (p0 === null) {
          continue;
        } else {

        }
        ev_log("modo " + m.nombre + " reconocido por la cadencia de sync (sin VIS)");
        dec_scanT = p0[0] - m.sync + 0.01;
        dec_empieza(m, p0[0] - m.sync, 0.004);
        return true;
      }
      i -= 1;
    }
    return false;
  }
  function mediana(v) {
    let b;
    b = v.slice().sort((x, y) => (x - y));
    return b[Math.floor(b.length / 2)];
  }
  function diagnostico() {
    let now, rec, txt, iv, an, i, mi, cerca, m;
    now = fm_now();
    if (now - dec_ultDiag < 3) {
      return;
    } else {

    }
    dec_ultDiag = now;
    rec = dec_pulsos.filter((p) => (p[0] > now - 8));
    txt = rec.length + " pulsos de 1200 Hz en 8 s";
    if (rec.length >= 2) {
      iv = [];
      an = rec.map((p) => p[1]);
      { const __f6 = 1, __t6 = rec.length;
      if (__f6 <= __t6) { for (i = __f6; i < __t6; i++) {
        iv.push(rec[i][0] - rec[(i - 1)][0]);
      } }
      else { for (i = __f6; i > __t6; i--) {
        iv.push(rec[i][0] - rec[(i - 1)][0]);
      } } }
      mi = mediana(iv);
      cerca = "";
      for (m of ORDENADOS) {
        if (Math.abs(m.linea - mi) / m.linea < 0.05) {
          cerca = m.nombre;
        }
      }
      txt = rec.length + " pulsos de sync · cada " + Math.round(mi * 1000) + " ms · ancho " + (mediana(an) * 1000).toFixed(1) + " ms" + ((cerca !== "") ? (" → parece " + cerca) : "");
    }
    st_diag = txt;
    if (txt !== dec_ultTexto) {
      dec_ultTexto = txt;
      ev_log("sync: " + txt);
    }
  }
  function paso_buscar() {
    let p, fl, s, a, bits, unos, ok, k, fb, bit, m;
    rastrea_pulsos();
    while (dec_scanT + 0.32 <= fm_now()) {
      p = dec_scanT;
      dec_scanT += 0.004;
      if (!(R(p + 0.010, p + 0.020) > 0.35)) {
        continue;
      } else {

      }
      fl = F(p - 0.15, p - 0.012);
      if (!(fl > 1830 && fl < 1970)) {
        continue;
      } else {

      }
      s = p;
      { const __f7 = (p - 0.02), __t7 = (p + 0.03), __s7 = Math.abs(0.0005);
      if (__s7 === 0) throw new Error('step 0');
      if (__f7 <= __t7) { for (a = __f7; a <= __t7; a += __s7) {
        if (R(a, a + 0.004) > 0.25) {
          s = a + 0.002;
          break;
        }
      } }
      else { for (a = __f7; a >= __t7; a -= __s7) {
        if (R(a, a + 0.004) > 0.25) {
          s = a + 0.002;
          break;
        }
      } } }
      bits = 0;
      unos = 0;
      ok = true;
      for (k = 0; k < 8; k++) {
        fb = F(s + 0.03 * (k + 1) + 0.006, s + 0.03 * (k + 2) - 0.006);
        if (fb !== fb || fb < 1020 || fb > 1380) {
          ok = false;
          break;
        }
        bit = (fb < 1200) ? 1 : 0;
        if (k < 7) {
          bits = (bits) | (bit << k);
        }
        unos += bit;
      }
      if ((!ok) || ((unos) & (1)) !== 0) {
        if (s - dec_ultAviso > 1) {
          dec_ultAviso = s;
          ev_log("posible VIS descartado (bits o paridad no válidos): señal con ruido o distorsionada");
        }
        continue;
      }
      if (!(R(s + 0.276, s + 0.294) > 0.35)) {
        continue;
      } else {

      }
      m = modo_por_vis(bits);
      if (m === null) {
        ev_log("VIS " + bits + ": modo no soportado");
        dec_scanT = s + 0.3;
        continue;
      }
      ev_log("VIS " + bits + " → " + m.nombre);
      dec_scanT = s + 0.3;
      dec_empieza(m, s + 0.3 + m.first, 0.03);
      return true;
    }
    if (cadencia_pulsos()) {
      return true;
    } else {

    }
    diagnostico();
    fm_drop_before((Math.min(dec_scanT, fm_now()) - 4.0) * fm_fsd);
    return false;
  }
  function paso_bloqueo() {
    let m, p, t0, t1, t2;
    m = dec_forzado;
    while (dec_scanT + 2 * m.linea + 0.03 <= fm_now()) {
      p = dec_scanT;
      dec_scanT += 0.003;
      t0 = busca_sync(p, 0.0015, m.sync, true);
      if (t0 !== t0) {
        continue;
      } else {

      }
      t1 = busca_sync(t0 + m.linea, 0.004, m.sync, true);
      if (t1 !== t1) {
        continue;
      } else {

      }
      t2 = busca_sync(t1 + m.linea, 0.004, m.sync, true);
      if (t2 !== t2) {
        continue;
      } else {

      }
      dec_scanT = t0 + 0.01;
      ev_log("sync encontrado sin VIS");
      dec_empieza(m, t0, 0.004);
      return true;
    }
    fm_drop_before((dec_scanT - 1.0) * fm_fsd);
    return false;
  }
  function termina_imagen(fin) {
    dec_estado = (dec_forzado !== null) ? "bloqueo" : "buscar";
    dec_scanT = Math.max(dec_scanT, dec_esperado);
    dec_pulsoT = Math.max(dec_pulsoT, dec_esperado);
    dec_rIni = -1.0;
    return fin ? ev_fin() : ev_aborta();
  }
  function decodifica(t_s) {
    let m, w, r, g, b, px, x, ye, ry, by, yo, y, fsep, c, par;
    m = dec_modo;
    w = m.w;
    if (m.tipo === "rgb") {
      r = canal(t_s + m.off[0], m.scan, w);
      g = canal(t_s + m.off[1], m.scan, w);
      b = canal(t_s + m.off[2], m.scan, w);
      px = new Uint8ClampedArray(w * 4);
      { const __f8 = 0, __t8 = w;
      if (__f8 <= __t8) { for (x = __f8; x < __t8; x++) {
        px[(x * 4)] = r[x];
        px[(x * 4 + 1)] = g[x];
        px[(x * 4 + 2)] = b[x];
        px[(x * 4 + 3)] = 255;
      } }
      else { for (x = __f8; x > __t8; x--) {
        px[(x * 4)] = r[x];
        px[(x * 4 + 1)] = g[x];
        px[(x * 4 + 2)] = b[x];
        px[(x * 4 + 3)] = 255;
      } } }
      emite(dec_fila, px);
      dec_fila += 1;
    } else if (m.tipo === "pd") {
      ye = canal(t_s + m.off[0], m.scan, w);
      ry = canal(t_s + m.off[1], m.scan, w);
      by = canal(t_s + m.off[2], m.scan, w);
      yo = canal(t_s + m.off[3], m.scan, w);
      emite(dec_fila, ycc(ye, ry, by, w));
      emite(dec_fila + 1, ycc(yo, ry, by, w));
      dec_fila += 2;
    } else {
      y = canal(t_s + 0.012, 0.088, 320);
      fsep = F(t_s + 0.1007, t_s + 0.1038);
      c = canal(t_s + 0.106, 0.044, 160);
      par = (fsep === fsep) ? (fsep < 1900) : (((dec_fila) & (1)) === 0);
      if (par) {
        dec_r36y = y;
        dec_r36cr = c;
        emite(dec_fila, ycc(y, c, null, 320));
      } else {
        if (dec_r36y !== null && dec_r36cr !== null) {
          emite(dec_fila - 1, ycc(dec_r36y, dec_r36cr, c, 320));
        }
        emite(dec_fila, ycc(y, dec_r36cr, c, 320));
      }
      dec_fila += 1;
    }
    st_fila = dec_fila;
  }
  function paso_imagen() {
    let m, t_s;
    m = dec_modo;
    if (fm_now() < dec_esperado + dec_tol + m.fin + 0.003) {
      return false;
    } else {

    }
    t_s = busca_sync(dec_esperado, dec_tol, m.sync, false);
    if (t_s !== t_s) {
      dec_fallos += 1;
      t_s = dec_esperado;
    } else {
      dec_fallos = 0;
    }
    if (dec_fallos > 10) {
      ev_log("se perdió la señal en la línea " + dec_fila);
      termina_imagen(false);
      return true;
    }
    decodifica(t_s);
    dec_esperado = t_s + m.linea;
    dec_tol = 0.006;
    if (dec_fila >= m.h) {
      termina_imagen(true);
      return true;
    }
    fm_drop_before((dec_esperado + m.ini - 0.03) * fm_fsd);
    return true;
  }
  function dec_avanza() {
    let guard, seguir;
    for (guard = 0; guard < 100000; guard++) {
      seguir = (dec_estado === "imagen") ? paso_imagen() : ((dec_estado === "bloqueo") ? paso_bloqueo() : paso_buscar());
      if (!seguir) {
        break;
      } else {

      }
    }
  }
  function dec_process(x) {
    let s2, i, now;
    s2 = 0.0;
    { const __f9 = 0, __t9 = x.length;
    if (__f9 <= __t9) { for (i = __f9; i < __t9; i++) {
      s2 += x[i] * x[i];
    } }
    else { for (i = __f9; i > __t9; i--) {
      s2 += x[i] * x[i];
    } } }
    st_level = Math.sqrt(s2 / Math.max(1, x.length));
    fm_push(x);
    dec_avanza();
    st_estado = dec_estado;
    now = fm_now();
    st_f = (st_level > 0.003) ? F(now - 0.03, now) : NAN;
  }
  function dec_forzar(m) {
    dec_forzado = m;
    if (dec_estado === "imagen") {
      return;
    } else {

    }
    dec_estado = (m !== null) ? "bloqueo" : "buscar";
    dec_scanT = Math.max(0, fm_now() - 1.0);
  }
  function enc_tono(f, d) {
    let fin, wd;
    enc_t += d;
    fin = Math.min(enc_out.length, Math.round(enc_t * enc_fs));
    wd = DOS_PI * f / enc_fs;
    while (enc_n < fin) {
      enc_ph += wd;
      if (enc_ph > DOS_PI) {
        enc_ph -= DOS_PI;
      }
      enc_out[enc_n] = (0.8 * Math.sin(enc_ph));
      enc_n += 1;
    }
  }
  function enc_barrido(vals, T) {
    let d, i;
    d = T / vals.length;
    { const __f10 = 0, __t10 = vals.length;
    if (__f10 <= __t10) { for (i = __f10; i < __t10; i++) {
      enc_tono(1500 + 800 * Math.max(0, Math.min(255, vals[i])) / 255, d);
    } }
    else { for (i = __f10; i > __t10; i--) {
      enc_tono(1500 + 800 * Math.max(0, Math.min(255, vals[i])) / 255, d);
    } } }
  }
  function enc_plano(img, w, y, c) {
    let a, x;
    a = new Float32Array(w);
    { const __f11 = 0, __t11 = w;
    if (__f11 <= __t11) { for (x = __f11; x < __t11; x++) {
      a[x] = img[((y * w + x) * 4 + c)];
    } }
    else { for (x = __f11; x > __t11; x--) {
      a[x] = img[((y * w + x) * 4 + c)];
    } } }
    return a;
  }
  function enc_ycc_fila(img, w, y) {
    let yy, cb, cr, x, i, r, g, b;
    yy = new Float32Array(w);
    cb = new Float32Array(w);
    cr = new Float32Array(w);
    { const __f12 = 0, __t12 = w;
    if (__f12 <= __t12) { for (x = __f12; x < __t12; x++) {
      i = (y * w + x) * 4;
      r = img[i];
      g = img[(i + 1)];
      b = img[(i + 2)];
      yy[x] = (0.299 * r + 0.587 * g + 0.114 * b);
      cb[x] = (128 - 0.168736 * r - 0.331264 * g + 0.5 * b);
      cr[x] = (128 + 0.5 * r - 0.418688 * g - 0.081312 * b);
    } }
    else { for (x = __f12; x > __t12; x--) {
      i = (y * w + x) * 4;
      r = img[i];
      g = img[(i + 1)];
      b = img[(i + 2)];
      yy[x] = (0.299 * r + 0.587 * g + 0.114 * b);
      cb[x] = (128 - 0.168736 * r - 0.331264 * g + 0.5 * b);
      cr[x] = (128 + 0.5 * r - 0.418688 * g - 0.081312 * b);
    } } }
    return { Y: yy, Cb: cb, Cr: cr };
  }
  function sstv_codifica(m, img, fs) {
    let w, h, par, k, b, y, c, a, cr, cb2, x, y0, ch, i, x0, x1;
    w = m.w;
    h = m.h;
    enc_out = new Float32Array(Math.ceil((1.2 + h / m.rows * m.linea + 1.5) * fs));
    enc_fs = fs;
    enc_t = 0.0;
    enc_n = 0;
    enc_ph = 0.0;
    enc_tono(1900, 0.3);
    enc_tono(1200, 0.01);
    enc_tono(1900, 0.3);
    enc_tono(1200, 0.03);
    par = 0;
    for (k = 0; k < 7; k++) {
      b = (m.vis >> k) & (1);
      par = (par) ^ (b);
      enc_tono((b === 1) ? 1100 : 1300, 0.03);
    }
    enc_tono((par === 1) ? 1100 : 1300, 0.03);
    enc_tono(1200, 0.03);
    if (m.tipo === "rgb") {
      { const __f13 = 0, __t13 = h;
      if (__f13 <= __t13) { for (y = __f13; y < __t13; y++) {
        if (m.scott) {
          enc_tono(1500, m.sep);
          enc_barrido(enc_plano(img, w, y, 1), m.scan);
          enc_tono(1500, m.sep);
          enc_barrido(enc_plano(img, w, y, 2), m.scan);
          enc_tono(1200, m.sync);
          enc_tono(1500, m.pre);
          enc_barrido(enc_plano(img, w, y, 0), m.scan);
        } else {
          enc_tono(1200, m.sync);
          enc_tono(1500, m.pre);
          for (c of [1, 2, 0]) {
            enc_barrido(enc_plano(img, w, y, c), m.scan);
            enc_tono(1500, m.sep);
          }
        }
      } }
      else { for (y = __f13; y > __t13; y--) {
        if (m.scott) {
          enc_tono(1500, m.sep);
          enc_barrido(enc_plano(img, w, y, 1), m.scan);
          enc_tono(1500, m.sep);
          enc_barrido(enc_plano(img, w, y, 2), m.scan);
          enc_tono(1200, m.sync);
          enc_tono(1500, m.pre);
          enc_barrido(enc_plano(img, w, y, 0), m.scan);
        } else {
          enc_tono(1200, m.sync);
          enc_tono(1500, m.pre);
          for (c of [1, 2, 0]) {
            enc_barrido(enc_plano(img, w, y, c), m.scan);
            enc_tono(1500, m.sep);
          }
        }
      } } }
    } else if (m.tipo === "pd") {
      { const __f15 = 0, __t15 = h, __s15 = Math.abs(2);
      if (__s15 === 0) throw new Error('step 0');
      if (__f15 <= __t15) { for (y = __f15; y < __t15; y += __s15) {
        a = enc_ycc_fila(img, w, y);
        b = enc_ycc_fila(img, w, y + 1);
        cr = new Float32Array(w);
        cb2 = new Float32Array(w);
        { const __f14 = 0, __t14 = w;
        if (__f14 <= __t14) { for (x = __f14; x < __t14; x++) {
          cr[x] = ((a.Cr[x] + b.Cr[x]) / 2);
          cb2[x] = ((a.Cb[x] + b.Cb[x]) / 2);
        } }
        else { for (x = __f14; x > __t14; x--) {
          cr[x] = ((a.Cr[x] + b.Cr[x]) / 2);
          cb2[x] = ((a.Cb[x] + b.Cb[x]) / 2);
        } } }
        enc_tono(1200, m.sync);
        enc_tono(1500, m.pre);
        enc_barrido(a.Y, m.scan);
        enc_barrido(cr, m.scan);
        enc_barrido(cb2, m.scan);
        enc_barrido(b.Y, m.scan);
      } }
      else { for (y = __f15; y > __t15; y -= __s15) {
        a = enc_ycc_fila(img, w, y);
        b = enc_ycc_fila(img, w, y + 1);
        cr = new Float32Array(w);
        cb2 = new Float32Array(w);
        { const __f14 = 0, __t14 = w;
        if (__f14 <= __t14) { for (x = __f14; x < __t14; x++) {
          cr[x] = ((a.Cr[x] + b.Cr[x]) / 2);
          cb2[x] = ((a.Cb[x] + b.Cb[x]) / 2);
        } }
        else { for (x = __f14; x > __t14; x--) {
          cr[x] = ((a.Cr[x] + b.Cr[x]) / 2);
          cb2[x] = ((a.Cb[x] + b.Cb[x]) / 2);
        } } }
        enc_tono(1200, m.sync);
        enc_tono(1500, m.pre);
        enc_barrido(a.Y, m.scan);
        enc_barrido(cr, m.scan);
        enc_barrido(cb2, m.scan);
        enc_barrido(b.Y, m.scan);
      } } }
    } else {
      { const __f16 = 0, __t16 = h;
      if (__f16 <= __t16) { for (y = __f16; y < __t16; y++) {
        y0 = y - ((y) & (1));
        a = enc_ycc_fila(img, w, y0);
        b = enc_ycc_fila(img, w, y0 + 1);
        c = enc_ycc_fila(img, w, y);
        ch = new Float32Array(160);
        for (i = 0; i < 160; i++) {
          x0 = 2 * i;
          x1 = x0 + 1;
          ch[i] = ((((y) & (1)) === 0) ? ((a.Cr[x0] + a.Cr[x1] + b.Cr[x0] + b.Cr[x1]) / 4) : ((a.Cb[x0] + a.Cb[x1] + b.Cb[x0] + b.Cb[x1]) / 4));
        }
        enc_tono(1200, 0.009);
        enc_tono(1500, 0.003);
        enc_barrido(c.Y, 0.088);
        enc_tono((((y) & (1)) === 0) ? 1500 : 2300, 0.0045);
        enc_tono(1900, 0.0015);
        enc_barrido(ch, 0.044);
      } }
      else { for (y = __f16; y > __t16; y--) {
        y0 = y - ((y) & (1));
        a = enc_ycc_fila(img, w, y0);
        b = enc_ycc_fila(img, w, y0 + 1);
        c = enc_ycc_fila(img, w, y);
        ch = new Float32Array(160);
        for (i = 0; i < 160; i++) {
          x0 = 2 * i;
          x1 = x0 + 1;
          ch[i] = ((((y) & (1)) === 0) ? ((a.Cr[x0] + a.Cr[x1] + b.Cr[x0] + b.Cr[x1]) / 4) : ((a.Cb[x0] + a.Cb[x1] + b.Cb[x0] + b.Cb[x1]) / 4));
        }
        enc_tono(1200, 0.009);
        enc_tono(1500, 0.003);
        enc_barrido(c.Y, 0.088);
        enc_tono((((y) & (1)) === 0) ? 1500 : 2300, 0.0045);
        enc_tono(1900, 0.0015);
        enc_barrido(ch, 0.044);
      } } }
    }
    return enc_out;
  }
  function imagen_sintetica(w, h) {
    let px, barras, y, x, c, v, dx, dy, i;
    px = new Uint8ClampedArray(w * h * 4);
    barras = [[255, 255, 255], [255, 255, 0], [0, 255, 255], [0, 255, 0], [255, 0, 255], [255, 0, 0], [0, 0, 255], [0, 0, 0]];
    { const __f18 = 0, __t18 = h;
    if (__f18 <= __t18) { for (y = __f18; y < __t18; y++) {
      { const __f17 = 0, __t17 = w;
      if (__f17 <= __t17) { for (x = __f17; x < __t17; x++) {
        c = [30, 58, 138];
        if (y < h * 0.25) {
          c = barras[Math.floor(x * 8 / w)];
        } else if (y < h * 0.37) {
          v = 255 * x / (w - 1);
          c = [v, v, v];
        } else {
          dx = x - w * 0.78;
          dy = y - h * 0.68;
          if (dx * dx + dy * dy < h * 0.17 * (h * 0.17)) {
            c = [245, 158, 11];
          }
        }
        i = (y * w + x) * 4;
        px[i] = c[0];
        px[(i + 1)] = c[1];
        px[(i + 2)] = c[2];
        px[(i + 3)] = 255;
      } }
      else { for (x = __f17; x > __t17; x--) {
        c = [30, 58, 138];
        if (y < h * 0.25) {
          c = barras[Math.floor(x * 8 / w)];
        } else if (y < h * 0.37) {
          v = 255 * x / (w - 1);
          c = [v, v, v];
        } else {
          dx = x - w * 0.78;
          dy = y - h * 0.68;
          if (dx * dx + dy * dy < h * 0.17 * (h * 0.17)) {
            c = [245, 158, 11];
          }
        }
        i = (y * w + x) * 4;
        px[i] = c[0];
        px[(i + 1)] = c[1];
        px[(i + 2)] = c[2];
        px[(i + 3)] = 255;
      } } }
    } }
    else { for (y = __f18; y > __t18; y--) {
      { const __f17 = 0, __t17 = w;
      if (__f17 <= __t17) { for (x = __f17; x < __t17; x++) {
        c = [30, 58, 138];
        if (y < h * 0.25) {
          c = barras[Math.floor(x * 8 / w)];
        } else if (y < h * 0.37) {
          v = 255 * x / (w - 1);
          c = [v, v, v];
        } else {
          dx = x - w * 0.78;
          dy = y - h * 0.68;
          if (dx * dx + dy * dy < h * 0.17 * (h * 0.17)) {
            c = [245, 158, 11];
          }
        }
        i = (y * w + x) * 4;
        px[i] = c[0];
        px[(i + 1)] = c[1];
        px[(i + 2)] = c[2];
        px[(i + 3)] = 255;
      } }
      else { for (x = __f17; x > __t17; x--) {
        c = [30, 58, 138];
        if (y < h * 0.25) {
          c = barras[Math.floor(x * 8 / w)];
        } else if (y < h * 0.37) {
          v = 255 * x / (w - 1);
          c = [v, v, v];
        } else {
          dx = x - w * 0.78;
          dy = y - h * 0.68;
          if (dx * dx + dy * dy < h * 0.17 * (h * 0.17)) {
            c = [245, 158, 11];
          }
        }
        i = (y * w + x) * 4;
        px[i] = c[0];
        px[(i + 1)] = c[1];
        px[(i + 2)] = c[2];
        px[(i + 3)] = 255;
      } } }
    } } }
    return px;
  }
  function fft_mag(x, n) {
    let re, im, i, j, bit, len, ang, wr, wi, cr, ci, k, a, b, tr, ti, nr, out;
    re = new Float32Array(n);
    im = new Float32Array(n);
    { const __f19 = 0, __t19 = Math.min(n, x.length);
    if (__f19 <= __t19) { for (i = __f19; i < __t19; i++) {
      re[i] = (x[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1))));
    } }
    else { for (i = __f19; i > __t19; i--) {
      re[i] = (x[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1))));
    } } }
    j = 0;
    { const __f20 = 1, __t20 = n;
    if (__f20 <= __t20) { for (i = __f20; i < __t20; i++) {
      bit = n >> 1;
      while (((j) & (bit)) !== 0) {
        j = (j) ^ (bit);
        bit = bit >> 1;
      }
      j = (j) ^ (bit);
      if (i < j) {
        [re[i], re[j]] = [re[j], re[i]];
      } else {

      }
    } }
    else { for (i = __f20; i > __t20; i--) {
      bit = n >> 1;
      while (((j) & (bit)) !== 0) {
        j = (j) ^ (bit);
        bit = bit >> 1;
      }
      j = (j) ^ (bit);
      if (i < j) {
        [re[i], re[j]] = [re[j], re[i]];
      } else {

      }
    } } }
    len = 2;
    while (len <= n) {
      ang = (-2) * Math.PI / len;
      wr = Math.cos(ang);
      wi = Math.sin(ang);
      { const __f24 = 0, __t24 = n, __s24 = Math.abs(len);
      if (__s24 === 0) throw new Error('step 0');
      if (__f24 <= __t24) { for (i = __f24; i < __t24; i += __s24) {
        cr = 1.0;
        ci = 0.0;
        { const __f23 = 0, __t23 = (len / 2);
        if (__f23 <= __t23) { for (k = __f23; k < __t23; k++) {
          a = i + k;
          b = a + len / 2;
          tr = re[b] * cr - im[b] * ci;
          ti = re[b] * ci + im[b] * cr;
          re[b] = (re[a] - tr);
          im[b] = (im[a] - ti);
          { const __k21 = a; re[__k21] = (re[__k21] + tr); }
          { const __k22 = a; im[__k22] = (im[__k22] + ti); }
          nr = cr * wr - ci * wi;
          ci = cr * wi + ci * wr;
          cr = nr;
        } }
        else { for (k = __f23; k > __t23; k--) {
          a = i + k;
          b = a + len / 2;
          tr = re[b] * cr - im[b] * ci;
          ti = re[b] * ci + im[b] * cr;
          re[b] = (re[a] - tr);
          im[b] = (im[a] - ti);
          { const __k21 = a; re[__k21] = (re[__k21] + tr); }
          { const __k22 = a; im[__k22] = (im[__k22] + ti); }
          nr = cr * wr - ci * wi;
          ci = cr * wi + ci * wr;
          cr = nr;
        } } }
      } }
      else { for (i = __f24; i > __t24; i -= __s24) {
        cr = 1.0;
        ci = 0.0;
        { const __f23 = 0, __t23 = (len / 2);
        if (__f23 <= __t23) { for (k = __f23; k < __t23; k++) {
          a = i + k;
          b = a + len / 2;
          tr = re[b] * cr - im[b] * ci;
          ti = re[b] * ci + im[b] * cr;
          re[b] = (re[a] - tr);
          im[b] = (im[a] - ti);
          { const __k21 = a; re[__k21] = (re[__k21] + tr); }
          { const __k22 = a; im[__k22] = (im[__k22] + ti); }
          nr = cr * wr - ci * wi;
          ci = cr * wi + ci * wr;
          cr = nr;
        } }
        else { for (k = __f23; k > __t23; k--) {
          a = i + k;
          b = a + len / 2;
          tr = re[b] * cr - im[b] * ci;
          ti = re[b] * ci + im[b] * cr;
          re[b] = (re[a] - tr);
          im[b] = (im[a] - ti);
          { const __k21 = a; re[__k21] = (re[__k21] + tr); }
          { const __k22 = a; im[__k22] = (im[__k22] + ti); }
          nr = cr * wr - ci * wi;
          ci = cr * wi + ci * wr;
          cr = nr;
        } } }
      } } }
      len = len << 1;
    }
    out = new Float32Array(n / 2);
    { const __f25 = 0, __t25 = (n / 2);
    if (__f25 <= __t25) { for (i = __f25; i < __t25; i++) {
      out[i] = (Math.sqrt(re[i] * re[i] + im[i] * im[i]) / n);
    } }
    else { for (i = __f25; i > __t25; i--) {
      out[i] = (Math.sqrt(re[i] * re[i] + im[i] * im[i]) / n);
    } } }
    return out;
  }
  window.dec_init = dec_init;
  window.dec_process = dec_process;
  window.dec_forzar = dec_forzar;
  window.sstv_codifica = sstv_codifica;
  window.imagen_sintetica = imagen_sintetica;
  window.fft_mag = fft_mag;
  try { Object.defineProperty(window, "MODOS", { configurable: true, get: () => MODOS, set: (x) => { MODOS = x; } }); } catch (_) {}
  NAN = 0.0 / 0.0;
  DOS_PI = 2.0 * Math.PI;
  WP = 0.004;
  TOLP = 0.005;
  MODOS = [];
  modo_rgb("Martin M1", 44, 0.146432, false);
  modo_rgb("Martin M2", 40, 0.073216, false);
  modo_rgb("Scottie S1", 60, 0.13824, true);
  modo_rgb("Scottie S2", 56, 0.088064, true);
  modo_rgb("Scottie DX", 76, 0.3456, true);
  MODOS.push({ nombre: "Robot 36", vis: 8, w: 320, h: 240, tipo: "r36", sync: 0.009, scan: 0.088, linea: 0.15, rows: 1, off: [0.012], first: 0, fin: 0.15, ini: 0, pre: 0.003 });
  modo_pd("PD 50", 93, 320, 256, 0.09152);
  modo_pd("PD 90", 99, 320, 256, 0.17024);
  modo_pd("PD 120", 95, 640, 496, 0.1216);
  modo_pd("PD 160", 98, 512, 400, 0.195584);
  modo_pd("PD 180", 96, 640, 496, 0.18304);
  modo_pd("PD 240", 97, 640, 496, 0.24448);
  modo_pd("PD 290", 94, 800, 616, 0.2288);
  ORDENADOS = MODOS.slice().sort((a, b) => (a.linea - b.linea));
})().catch(__spkWeb.fail);