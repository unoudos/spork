// worker generado por Spork desde sstv_worker_wasm.htx — no editar a mano
importScripts("sstv_fm_wasm.js", "sstv_dsp_wasm.js");

const __spkWeb = (() => {
  const mem = new Map();
  const str = x => typeof x === 'string' ? x : (x !== null && typeof x === 'object'
    ? (() => { try { return JSON.stringify(x, (_, v) => typeof v === 'bigint' ? String(v) : v); } catch { return String(x); } })() : String(x));
  const post = m => self.postMessage(m);
  let handler = null, got = 0, inflight = 0, up = false;
  const queue = [];
  // 'idle' (n = mensajes recibidos): programa arrancado, sin manejadores en curso y cola vac\u00EDa. Solo lo usa la consola de pruebas.
  const idle = () => { if (up && !inflight && !queue.length) post({ t: 'idle', n: got }); };
  const run = d => { inflight++; let r; try { r = handler(d); } catch (e) { W.fail(e); }
    Promise.resolve(r).catch(W.fail).finally(() => { inflight--; idle(); }); };
  self.onmessage = e => { got++; handler ? run(e.data) : queue.push(e.data); };   // lo que llega antes de on_message() se guarda
  const W = {
    print: (...a) => post({ t: 'out', s: a.map(str).join(' ') }),
    write: s => post({ t: 'w', s: String(s) }),
    err: s => post({ t: 'err', s: String(s) }),
    fail: e => post({ t: 'fail', s: String((e && e.stack) || e) }),
    clear: () => post({ t: 'clear' }),
    exit: c => { post({ t: 'exit', c: c == null ? 0 : c }); self.close(); throw new Error('exit(' + (c == null ? 0 : c) + ')'); },
    nope: n => { throw new Error(n + '() no existe en un worker'); },
    send: x => post({ t: 'msg', d: x }),
    onMessage: f => { handler = f; while (queue.length) run(queue.shift()); return f; },
    booted: () => { up = true; if (!handler) queue.length = 0; idle(); },
    bootFail: e => { W.fail(e); W.booted(); },
    input: () => W.nope('input'), save: () => W.nope('download'), download: () => W.nope('download'), worker: () => W.nope('worker'), pool: () => W.nope('pool'),
    fread: p => { if (!mem.has(p)) throw new Error('f_read: no existe ' + p); return mem.get(p); },
    fwrite: (p, v) => { mem.set(p, str(v)); },
    fappend: (p, v) => { mem.set(p, (mem.get(p) ?? '') + String(v)); },
    fhas: p => mem.has(p),
    fdel: p => { mem.delete(p); },
    hash: async (alg, s) => Array.from(new Uint8Array(await crypto.subtle.digest(alg, new TextEncoder().encode(String(s))))).map(b => b.toString(16).padStart(2, '0')).join(''),
    b64e: s => { let r = ''; new TextEncoder().encode(String(s)).forEach(x => { r += String.fromCharCode(x); }); return btoa(r); },
    b64d: s => new TextDecoder().decode(Uint8Array.from(atob(String(s)), c => c.charCodeAt(0))),
  };
  return W;
})();

function modo_por_vis(vis) {
  let md;
  for (md of MODOS) {
    if ((md.vis === vis)) {
      return md;
    }
  }
  return null;
}

function espectro(x) {
  let n, mag, eb, et, k, f, e, r, H, db, y, kk;
  n = 4096;
  mag = fftMag(x, n);
  eb = 0.0;
  et = 0.0;
  k = 1;
  while ((k < mag.length)) {
    f = ((k * fs) / n);
    if ((f > 4000)) {
      break;
    }
    e = (mag[k] * mag[k]);
    if ((f >= 100)) {
      et = (et + e);
    }
    if (((f >= 1100) && (f <= 2400))) {
      eb = (eb + e);
    }
    k = (k + 1);
  }
  r = ((et > 0.000000000001) ? (eb / et) : NaN);
  banda = ((isNaN(banda) || isNaN(r)) ? r : ((0.7 * banda) + (0.3 * r)));
  H = 120;
  db = new Float32Array(H);
  { const __f1 = 0, __t1 = H;
  if (__f1 <= __t1) { for (y = __f1; y < __t1; y++) {
    f = ((1 - (y / (H - 1))) * 3000);
    kk = Math.min((mag.length - 1), Math.round(((f * n) / fs)));
    db[y] = (20 * Math.log10((mag[kk] + 0.000000001)));
  } }
  else { for (y = __f1; y > __t1; y--) {
    f = ((1 - (y / (H - 1))) * 3000);
    kk = Math.min((mag.length - 1), Math.round(((f * n) / fs)));
    db[y] = (20 * Math.log10((mag[kk] + 0.000000001)));
  } } }
  return db;
}

var dec, fs, banda;
(async () => {
  dec = null;
  fs = 48000;
  banda = NaN;
  __spkWeb.onMessage((m) => {
    if ((m.c === "start")) {
      fs = m.fs;
      banda = NaN;
      dec = makeSstv(m.fs, { onMode: (md) => __spkWeb.send({ t: "mode", vis: md.vis }), onRow: (y, px) => __spkWeb.send({ t: "row", y: y, px: px }), onDone: () => __spkWeb.send({ t: "done" }), onAbort: () => __spkWeb.send({ t: "abort" }), onLog: (s) => __spkWeb.send({ t: "log", s: s }) });
      return;
    }
    if ((dec === null)) {
      return;
    }
    if ((m.c === "force")) {
      dec.forzar(modo_por_vis(m.vis));
      return;
    }
    if ((m.c === "audio")) {
      dec.process(m.x);
      __spkWeb.send({ t: "spec", db: espectro(m.x) });
      __spkWeb.send({ t: "state", st: { estado: dec.state.estado, f: dec.state.f, level: dec.state.level, diag: dec.state.diag }, banda: banda });
    }
  });
})().then(__spkWeb.booted, __spkWeb.bootFail);
