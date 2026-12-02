// ==DSP-START==  (sin DOM: se puede probar fuera de la página)
      const MODOS: any[] = [];

      // Martin y Scottie: tres barridos de color (R, G, B) por línea. off = inicio de cada canal respecto al inicio del pulso de sync.
      function modoRgb(nombre: string, vis: number, T: number, scottie: boolean): void {
        const sync = scottie ? 0.009 : 0.004862;
        const pre = scottie ? 0.0015 : 0.000572;
        const sep = scottie ? 0.0015 : 0.000572;
        let off: number[];
        let linea: number;
        let first = 0;
        if (scottie) {
          // Scottie: separador, G, separador, B, SYNC, porche, R. El sync va justo antes del rojo.
          off = [sync + pre, -(2 * T + sep), -T];
          linea = sync + pre + 3 * T + 2 * sep;
          first = 2 * T + 2 * sep;
        } else {
          const g = sync + pre, b = g + T + sep, r = b + T + sep;
          off = [r, g, b];
          linea = sync + pre + 3 * T + 3 * sep;
        }
        MODOS.push({ nombre: nombre, vis: vis, w: 320, h: 256, tipo: "rgb", sync: sync, scan: T, linea: linea, rows: 1, off: off, first: first, fin: Math.max(off[0], off[1], off[2]) + T, ini: Math.min(0, off[0], off[1], off[2]), pre: pre, sep: sep, scott: scottie });
      }
      // PD: una sincronía por pareja de líneas: Y(par), R-Y, B-Y, Y(impar)
      function modoPd(nombre: string, vis: number, w: number, h: number, T: number): void {
        const sync = 0.02, pre = 0.00208;
        const off = [sync + pre, sync + pre + T, sync + pre + 2 * T, sync + pre + 3 * T];
        MODOS.push({ nombre: nombre, vis: vis, w: w, h: h, tipo: "pd", sync: sync, scan: T, linea: sync + pre + 4 * T, rows: 2, off: off, first: 0, fin: off[3] + T, ini: 0, pre: pre });
      }
      modoRgb("Martin M1", 44, 0.146432, false);
      modoRgb("Martin M2", 40, 0.073216, false);
      modoRgb("Scottie S1", 60, 0.13824, true);
      modoRgb("Scottie S2", 56, 0.088064, true);
      modoRgb("Scottie DX", 76, 0.3456, true);
      MODOS.push({ nombre: "Robot 36", vis: 8, w: 320, h: 240, tipo: "r36", sync: 0.009, scan: 0.088, linea: 0.15, rows: 1, off: [0.012], first: 0, fin: 0.15, ini: 0, pre: 0.003 });
      modoPd("PD 50", 93, 320, 256, 0.09152);
      modoPd("PD 90", 99, 320, 256, 0.17024);
      modoPd("PD 120", 95, 640, 496, 0.1216);
      modoPd("PD 160", 98, 512, 400, 0.195584);
      modoPd("PD 180", 96, 640, 496, 0.18304);
      modoPd("PD 240", 97, 640, 496, 0.24448);
      modoPd("PD 290", 94, 800, 616, 0.2288);

      // Demodulador FM: se mezcla con 1900 Hz, se filtra (dos medias móviles) y se acumula el producto de muestras consecutivas.
      // El ángulo de la suma de esos productos en una ventana da la frecuencia media de la ventana, ponderada por la potencia.
      function makeFm(fs: number) {
        const D = Math.max(1, Math.round(fs / 24000));
        const fsd = fs / D;
        const L = Math.max(3, Math.round(fs / 3200));
        const w0 = 2 * Math.PI * 1900 / fs;
        const cr = Math.cos(w0), ci = -Math.sin(w0);
        let pr = 1, pi = 0;
        const b1r = new Float64Array(L), b1i = new Float64Array(L), b2r = new Float64Array(L), b2i = new Float64Array(L);
        let k = 0, s1r = 0, s1i = 0, s2r = 0, s2i = 0, zr0 = 0, zi0 = 0, ar = 0, ai = 0, ac = 0;
        let cap = 1 << 18, len = 0, base = 0;
        let re = new Float32Array(cap), im = new Float32Array(cap), zr = new Float32Array(cap), zi = new Float32Array(cap);

        function append(a: number, b: number, c: number, d: number) {
          if (len === cap) {
            const nc = cap * 2;
            const r2 = new Float32Array(nc), i2 = new Float32Array(nc), r3 = new Float32Array(nc), i3 = new Float32Array(nc);
            r2.set(re); i2.set(im); r3.set(zr); i3.set(zi);
            re = r2; im = i2; zr = r3; zi = i3; cap = nc;
          }
          re[len] = a; im[len] = b; zr[len] = c; zi[len] = d; len++;
        }
        function push(x: Float32Array) {
          for (let n = 0; n < x.length; n++) {
            const v = x[n];
            const mr = v * pr, mi = v * pi;
            const nr = pr * cr - pi * ci;
            pi = pr * ci + pi * cr;
            pr = nr;
            s1r += mr - b1r[k]; b1r[k] = mr;
            s1i += mi - b1i[k]; b1i[k] = mi;
            s2r += s1r - b2r[k]; b2r[k] = s1r;
            s2i += s1i - b2i[k]; b2i[k] = s1i;
            if (++k === L) k = 0;
            ar += s2r * zr0 + s2i * zi0;
            ai += s2i * zr0 - s2r * zi0;
            zr0 = s2r; zi0 = s2i;
            if (++ac === D) { append(ar, ai, s2r, s2i); ar = 0; ai = 0; ac = 0; }
          }
          const m = Math.sqrt(pr * pr + pi * pi);
          pr /= m; pi /= m;
        }
        function dropBefore(idx: number) {
          let d = Math.floor(idx) - base;
          if (d < 60000) return;
          if (d > len) d = len;
          re.copyWithin(0, d, len); im.copyWithin(0, d, len); zr.copyWithin(0, d, len); zi.copyWithin(0, d, len);
          len -= d; base += d;
        }
        // frecuencia media entre dos índices absolutos (a la tasa fsd); NaN si faltan datos
        function freq(i0: number, i1: number): number {
          let a = Math.round(i0) - base, b = Math.round(i1) - base;
          if (b <= a) b = a + 1;
          if (a < 0 || b > len) return NaN;
          let sr = 0, si = 0;
          for (let i = a; i < b; i++) { sr += re[i]; si += im[i]; }
          if (sr === 0 && si === 0) return NaN;
          return 1900 + Math.atan2(si, sr) * fs / (2 * Math.PI);
        }
        // Fracción de la energía de la ventana que es un tono de 1200 Hz (0 a 1). Es un correlador estrecho: un sync de 1200 Hz da casi 1 aunque
        // haya eco, porque los rebotes de los píxeles (1500 a 2300 Hz) casi no aportan a 1200 Hz. La media de frecuencia, en cambio, se sesga hacia el eco.
        function rho(i0: number, i1: number): number {
          let a = Math.round(i0) - base, b = Math.round(i1) - base;
          if (b <= a) b = a + 1;
          if (a < 0 || b > len) return NaN;
          const k = 2 * Math.PI * 700 / fsd;
          let sr = 0, si = 0, pw = 0;
          for (let i = a; i < b; i++) {
            const th = k * (base + i);
            const c = Math.cos(th), sn = Math.sin(th);
            const xr = zr[i], xi = zi[i];
            sr += xr * c - xi * sn;
            si += xr * sn + xi * c;
            pw += xr * xr + xi * xi;
          }
          if (pw === 0) return NaN;
          return (sr * sr + si * si) / ((b - a) * pw);
        }
        return { push: push, freq: freq, rho: rho, dropBefore: dropBefore, fsd: fsd, now: () => (base + len) / fsd };
      }

      // Decodificador SSTV en flujo. cb: onMode(modo), onRow(y, rgba), onDone(), onAbort(), onLog(texto)
      function makeSstv(fs: number, cb: any) {
        const fm = makeFm(fs);
        const fsd = fm.fsd;
        let estado = "buscar";
        let forzado: any = null;
        let scanT = 0;
        let modo: any = null;
        let esperado = 0, fila = 0, fallos = 0, tolActual = 0.02;
        let r36y: Float32Array | null = null, r36cr: Float32Array | null = null;
        const st = { estado: "buscar", f: NaN, level: 0, fila: 0, diag: "" };

        const F = (t0: number, t1: number) => fm.freq(t0 * fsd, t1 * fsd);
        const R = (t0: number, t1: number) => fm.rho(t0 * fsd, t1 * fsd);
        // Ventana del correlador de sync: la mitad del pulso (entre 2,4 y 8 ms). Con umbral 0,25 (solape del 50 % de la ventana con el pulso, porque rho vale
        // aproximadamente el solape al cuadrado) los flancos del pulso quedan en aFirst+W/2 y aLast+W/2, sin sesgo.
        // El umbral es bajo a propósito: en una grabación real el sync suena más flojo que los tonos de datos y, con eco, rho cae a 0,3–0,9 aunque sin eco valga 0,95.
        // Una ventana más larga separa mejor 1200 Hz de los tonos vecinos (1500 Hz) y aguanta mejor el eco.
        const ventanaSync = (syncT: number) => Math.max(0.0024, Math.min(0.008, 0.5 * syncT));
        const WP = 0.004;   // ventana del rastreador genérico de pulsos
        const val = (f: number) => (isNaN(f) ? 0 : Math.max(0, Math.min(255, (f - 1500) / 800 * 255)));
        const log = (m: string) => { if (cb.onLog) cb.onLog(m); };

        function canal(t0: number, T: number, w: number): Float32Array {
          const out = new Float32Array(w);
          for (let j = 0; j < w; j++) out[j] = val(F(t0 + j * T / w, t0 + (j + 1) * T / w));
          return out;
        }
        function ycc(y: Float32Array, cr: Float32Array | null, cb2: Float32Array | null, w: number): Uint8ClampedArray {
          const px = new Uint8ClampedArray(w * 4);
          for (let x = 0; x < w; x++) {
            const Y = y[x];
            const C1 = cr ? cr[Math.min(cr.length - 1, Math.floor(x * cr.length / w))] - 128 : 0;
            const C2 = cb2 ? cb2[Math.min(cb2.length - 1, Math.floor(x * cb2.length / w))] - 128 : 0;
            px[x * 4] = Y + 1.402 * C1;
            px[x * 4 + 1] = Y - 0.344136 * C2 - 0.714136 * C1;
            px[x * 4 + 2] = Y + 1.772 * C2;
            px[x * 4 + 3] = 255;
          }
          return px;
        }
        function emite(y: number, px: Uint8ClampedArray) { if (y >= 0 && y < modo.h) cb.onRow(y, px); }

        // inicio (s) del pulso de sync más largo cerca de esp; NaN si no hay
        function buscaSync(esp: number, tol: number, syncT: number, estricto?: boolean): number {
          const paso = 0.0002, WS = ventanaSync(syncT);
          let ini = -1, fin = -1, mIni = -1, mFin = -1, mLen = -1;
          const a1 = esp + tol + syncT - 0.7 * WS;
          for (let a = esp - tol - 0.3 * WS; a <= a1; a += paso) {
            const r = R(a, a + WS);
            if (r > 0.25) {
              if (ini < 0) ini = a;
              fin = a;
            } else {
              if (ini >= 0 && fin - ini > mLen) { mLen = fin - ini; mIni = ini; mFin = fin; }
              ini = -1;
            }
          }
          if (ini >= 0 && fin - ini > mLen) { mLen = fin - ini; mIni = ini; mFin = fin; }
          if (mIni < 0) return NaN;
          const ancho = mLen;
          if (ancho < 0.55 * syncT) return NaN;
          // ancho = duración real del pulso: distingue sync de 4,9, 9 y 20 ms
          if (estricto && Math.abs(ancho - syncT) > 0.3 * syncT) return NaN;
          // Se usa el flanco de bajada (fin del pulso): en la primera línea el bit de parada del VIS, también a 1200 Hz, queda pegado al inicio del sync.
          return mFin + 0.5 * WS - syncT;
        }

        function empieza(m: any, t0: number, tol: number) {
          modo = m; esperado = t0; fila = 0; fallos = 0; tolActual = tol;
          r36y = null; r36cr = null;
          pulsos.length = 0; rIni = -1;
          estado = "imagen";
          cb.onMode(m);
        }

        // ── Sin VIS: se rastrean los pulsos de 1200 Hz (sync) y se busca una cadena de cuatro a la distancia de línea de algún modo ──
        // de menor a mayor tiempo de línea: Robot 36 (150 ms) antes que Scottie DX (1050 ms = 7 líneas de Robot), que si no se confundiría con él
        const ORDENADOS = MODOS.slice().sort((a: any, b: any) => a.linea - b.linea);
        const pulsos: number[][] = [];   // [instante del flanco de bajada (s), anchura (s)]
        let rIni = -1, rFin = -1, pulsoT = 0, ultimoDiag = 0, ultimoTexto = "";
        function rastreaPulsos() {
          const now = fm.now();
          const lim = now - 0.03;
          if (pulsoT < now - 6) pulsoT = now - 6;
          let a = pulsoT;
          for (; a + WP <= lim; a += 0.0005) {
            const r = R(a, a + WP);
            if (r > 0.25) {
              if (rIni < 0) rIni = a;
              rFin = a;
            } else if (rIni >= 0) {
              const ancho = rFin - rIni;
              if (ancho >= 0.0035 && ancho <= 0.03) pulsos.push([rFin + 0.5 * WP, ancho]);
              rIni = -1;
            }
          }
          pulsoT = a;
          while (pulsos.length > 80) pulsos.shift();
        }
        const TOLP = 0.005;
        function buscaPulso(t: number, sT: number): number[] | null {
          for (let i = pulsos.length - 1; i >= 0; i--) {
            if (pulsos[i][0] < t - TOLP) break;
            if (Math.abs(pulsos[i][0] - t) <= TOLP && Math.abs(pulsos[i][1] - sT) <= 0.35 * sT + 0.0006) return pulsos[i];
          }
          return null;
        }
        function cadenciaPulsos(): boolean {
          const n = pulsos.length;
          for (let i = n - 1; i >= 3 && i >= n - 12; i--) {
            const p3 = pulsos[i];
            for (const m of ORDENADOS) {
              if (Math.abs(p3[1] - m.sync) > 0.35 * m.sync + 0.0006) continue;
              const p2 = buscaPulso(p3[0] - m.linea, m.sync);
              if (!p2) continue;
              const p1 = buscaPulso(p2[0] - m.linea, m.sync);
              if (!p1) continue;
              const p0 = buscaPulso(p1[0] - m.linea, m.sync);
              if (!p0) continue;
              log("modo " + m.nombre + " reconocido por la cadencia de sync (sin VIS)");
              scanT = p0[0] - m.sync + 0.01;
              pulsos.length = 0;
              empieza(m, p0[0] - m.sync, 0.004);
              return true;
            }
          }
          return false;
        }
        function diagnostico() {
          const now = fm.now();
          if (now - ultimoDiag < 3) return;
          ultimoDiag = now;
          const rec = pulsos.filter((p: number[]) => p[0] > now - 8);
          let txt = "";
          if (rec.length < 2) txt = rec.length + " pulsos de 1200 Hz en 8 s";
          else {
            const iv: number[] = [], an: number[] = [];
            for (let i = 1; i < rec.length; i++) iv.push(rec[i][0] - rec[i - 1][0]);
            for (const p of rec) an.push(p[1]);
            const med = (v: number[]) => { const b = v.slice().sort((x: number, y: number) => x - y); return b[Math.floor(b.length / 2)]; };
            const mi = med(iv), ma = med(an);
            let cerca = "";
            for (const m of ORDENADOS) if (Math.abs(m.linea - mi) / m.linea < 0.05) cerca = m.nombre;
            txt = rec.length + " pulsos de sync · cada " + Math.round(mi * 1000) + " ms · ancho " + (ma * 1000).toFixed(1) + " ms" + (cerca ? " → parece " + cerca : "");
          }
          st.diag = txt;
          if (txt !== ultimoTexto) { ultimoTexto = txt; log("sync: " + txt); }
        }

        let ultimoAviso = -10;
        function pasoBuscar(): boolean {
          rastreaPulsos();
          while (scanT + 0.32 <= fm.now()) {
            const p = scanT;
            scanT += 0.004;
            if (!(R(p + 0.010, p + 0.020) > 0.35)) continue;
            const fl = F(p - 0.15, p - 0.012);
            if (!(fl > 1830 && fl < 1970)) continue;
            let s = p;
            for (let a = p - 0.02; a < p + 0.03; a += 0.0005) {
              if (R(a, a + 0.004) > 0.25) { s = a + 0.5 * 0.004; break; }
            }
            let bits = 0, unos = 0, ok = true;
            for (let k = 0; k < 8; k++) {
              const fb = F(s + 0.03 * (k + 1) + 0.006, s + 0.03 * (k + 2) - 0.006);
              if (isNaN(fb) || fb < 1020 || fb > 1380) { ok = false; break; }
              const bit = fb < 1200 ? 1 : 0;
              if (k < 7) bits |= bit << k;
              unos += bit;
            }
            if (!ok || (unos & 1) !== 0) {
              if (s - ultimoAviso > 1) { ultimoAviso = s; log("posible VIS descartado (bits o paridad no válidos): señal con ruido o distorsionada"); }
              continue;
            }
            if (!(R(s + 0.276, s + 0.294) > 0.35)) continue;
            let m: any = null;
            for (const c of MODOS) if (c.vis === bits) m = c;
            if (!m) { log("VIS " + bits + ": modo no soportado"); scanT = s + 0.3; continue; }
            log("VIS " + bits + " → " + m.nombre);
            scanT = s + 0.3;
            empieza(m, s + 0.3 + m.first, 0.03);
            return true;
          }
          if (cadenciaPulsos()) return true;
          diagnostico();
          fm.dropBefore((Math.min(scanT, fm.now()) - 4.0) * fsd);
          return false;
        }

        // Sin VIS: con el modo elegido a mano, se busca una cadena de pulsos de sync a distancia de una línea
        function pasoBloqueo(): boolean {
          const m = forzado;
          while (scanT + 2 * m.linea + 0.03 <= fm.now()) {
            const p = scanT;
            scanT += 0.003;
            const t0 = buscaSync(p, 0.0015, m.sync, true);
            if (isNaN(t0)) continue;
            const t1 = buscaSync(t0 + m.linea, 0.004, m.sync, true);
            if (isNaN(t1)) continue;
            const t2 = buscaSync(t1 + m.linea, 0.004, m.sync, true);
            if (isNaN(t2)) continue;
            scanT = t0 + 0.01;
            log("sync encontrado sin VIS");
            empieza(m, t0, 0.004);
            return true;
          }
          fm.dropBefore((scanT - 1.0) * fsd);
          return false;
        }

        function terminaImagen(fin: boolean) {
          estado = forzado ? "bloqueo" : "buscar";
          scanT = Math.max(scanT, esperado);
          pulsoT = Math.max(pulsoT, esperado); rIni = -1;
          if (fin) { if (cb.onDone) cb.onDone(); } else if (cb.onAbort) cb.onAbort();
        }

        function decodifica(ts: number) {
          const m = modo, w = m.w;
          if (m.tipo === "rgb") {
            const r = canal(ts + m.off[0], m.scan, w), g = canal(ts + m.off[1], m.scan, w), b = canal(ts + m.off[2], m.scan, w);
            const px = new Uint8ClampedArray(w * 4);
            for (let x = 0; x < w; x++) { px[x * 4] = r[x]; px[x * 4 + 1] = g[x]; px[x * 4 + 2] = b[x]; px[x * 4 + 3] = 255; }
            emite(fila, px); fila += 1;
          } else if (m.tipo === "pd") {
            const ye = canal(ts + m.off[0], m.scan, w), ry = canal(ts + m.off[1], m.scan, w), by = canal(ts + m.off[2], m.scan, w), yo = canal(ts + m.off[3], m.scan, w);
            emite(fila, ycc(ye, ry, by, w));
            emite(fila + 1, ycc(yo, ry, by, w));
            fila += 2;
          } else {
            const y = canal(ts + 0.012, 0.088, 320);
            const fsep = F(ts + 0.1007, ts + 0.1038);
            const c = canal(ts + 0.106, 0.044, 160);
            const par = isNaN(fsep) ? ((fila & 1) === 0) : fsep < 1900;
            if (par) {
              r36y = y; r36cr = c;
              emite(fila, ycc(y, c, null, 320));
            } else {
              if (r36y && r36cr) emite(fila - 1, ycc(r36y, r36cr, c, 320));
              emite(fila, ycc(y, r36cr, c, 320));
            }
            fila += 1;
          }
          st.fila = fila;
        }

        function pasoImagen(): boolean {
          const m = modo;
          if (fm.now() < esperado + tolActual + m.fin + 0.003) return false;
          let ts = buscaSync(esperado, tolActual, m.sync);
          if (isNaN(ts)) { fallos++; ts = esperado; } else fallos = 0;
          if (fallos > 10) { log("se perdió la señal en la línea " + fila); terminaImagen(false); return true; }
          decodifica(ts);
          esperado = ts + m.linea;
          tolActual = 0.006;
          if (fila >= m.h) { terminaImagen(true); return true; }
          fm.dropBefore((esperado + m.ini - 0.03) * fsd);
          return true;
        }

        function avanza() {
          for (let guard = 0; guard < 100000; guard++) {
            let seguir = false;
            if (estado === "imagen") seguir = pasoImagen();
            else if (estado === "bloqueo") seguir = pasoBloqueo();
            else seguir = pasoBuscar();
            if (!seguir) break;
          }
        }

        function process(x: Float32Array) {
          let s2 = 0;
          for (let i = 0; i < x.length; i++) s2 += x[i] * x[i];
          st.level = Math.sqrt(s2 / Math.max(1, x.length));
          fm.push(x);
          avanza();
          st.estado = estado;
          const now = fm.now();
          st.f = st.level > 0.003 ? F(now - 0.03, now) : NaN;
        }
        function forzar(m: any) {
          forzado = m;
          if (estado === "imagen") return;
          estado = m ? "bloqueo" : "buscar";
          scanT = Math.max(0, fm.now() - 1.0);
        }
        return { process: process, state: st, forzar: forzar };
      }

      // ── Codificador (para pruebas y para emitir por el altavoz) ──
      function sstvCodifica(m: any, img: Uint8ClampedArray, fs: number): Float32Array {
        const w = m.w, h = m.h;
        const out = new Float32Array(Math.ceil((1.2 + (h / m.rows) * m.linea + 1.5) * fs));
        const DOS = 2 * Math.PI;
        let t = 0, n = 0, ph = 0;
        function tono(f: number, d: number) {
          t += d;
          const fin = Math.min(out.length, Math.round(t * fs));
          const wd = DOS * f / fs;
          for (; n < fin; n++) { ph += wd; if (ph > DOS) ph -= DOS; out[n] = 0.8 * Math.sin(ph); }
        }
        const fv = (v: number) => 1500 + 800 * Math.max(0, Math.min(255, v)) / 255;
        function barrido(vals: ArrayLike<number>, T: number) {
          const d = T / vals.length;
          for (let i = 0; i < vals.length; i++) tono(fv(vals[i]), d);
        }
        const plano = (y: number, c: number) => { const a = new Float32Array(w); for (let x = 0; x < w; x++) a[x] = img[(y * w + x) * 4 + c]; return a; };
        const yccFila = (y: number) => {
          const Y = new Float32Array(w), Cb = new Float32Array(w), Cr = new Float32Array(w);
          for (let x = 0; x < w; x++) {
            const r = img[(y * w + x) * 4], g = img[(y * w + x) * 4 + 1], b = img[(y * w + x) * 4 + 2];
            Y[x] = 0.299 * r + 0.587 * g + 0.114 * b;
            Cb[x] = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
            Cr[x] = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
          }
          return { Y: Y, Cb: Cb, Cr: Cr };
        };
        // cabecera: líder, ruptura, líder, bit de inicio, 7 bits de dato (LSB primero), paridad par, bit de parada
        tono(1900, 0.3); tono(1200, 0.01); tono(1900, 0.3); tono(1200, 0.03);
        let par = 0;
        for (let k = 0; k < 7; k++) { const b = (m.vis >> k) & 1; par ^= b; tono(b ? 1100 : 1300, 0.03); }
        tono(par ? 1100 : 1300, 0.03);
        tono(1200, 0.03);

        if (m.tipo === "rgb") {
          for (let y = 0; y < h; y++) {
            if (m.scott) {
              tono(1500, m.sep); barrido(plano(y, 1), m.scan);
              tono(1500, m.sep); barrido(plano(y, 2), m.scan);
              tono(1200, m.sync); tono(1500, m.pre); barrido(plano(y, 0), m.scan);
            } else {
              tono(1200, m.sync); tono(1500, m.pre);
              barrido(plano(y, 1), m.scan); tono(1500, m.sep);
              barrido(plano(y, 2), m.scan); tono(1500, m.sep);
              barrido(plano(y, 0), m.scan); tono(1500, m.sep);
            }
          }
        } else if (m.tipo === "pd") {
          for (let y = 0; y < h; y += 2) {
            const a = yccFila(y), b = yccFila(y + 1);
            const cr = new Float32Array(w), cb2 = new Float32Array(w);
            for (let x = 0; x < w; x++) { cr[x] = (a.Cr[x] + b.Cr[x]) / 2; cb2[x] = (a.Cb[x] + b.Cb[x]) / 2; }
            tono(1200, m.sync); tono(1500, m.pre);
            barrido(a.Y, m.scan); barrido(cr, m.scan); barrido(cb2, m.scan); barrido(b.Y, m.scan);
          }
        } else {
          for (let y = 0; y < h; y++) {
            const a = yccFila(y - (y & 1)), b = yccFila(y - (y & 1) + 1), c = yccFila(y);
            const ch = new Float32Array(160);
            for (let i = 0; i < 160; i++) {
              const x0 = 2 * i, x1 = 2 * i + 1;
              ch[i] = (y & 1) === 0 ? (a.Cr[x0] + a.Cr[x1] + b.Cr[x0] + b.Cr[x1]) / 4 : (a.Cb[x0] + a.Cb[x1] + b.Cb[x0] + b.Cb[x1]) / 4;
            }
            tono(1200, 0.009); tono(1500, 0.003);
            barrido(c.Y, 0.088);
            tono((y & 1) === 0 ? 1500 : 2300, 0.0045); tono(1900, 0.0015);
            barrido(ch, 0.044);
          }
        }
        return out;
      }

      // Imagen sintética sin DOM (barras de color, degradado, círculo) para las pruebas
      function imagenSintetica(w: number, h: number): Uint8ClampedArray {
        const px = new Uint8ClampedArray(w * h * 4);
        const barras = [[255, 255, 255], [255, 255, 0], [0, 255, 255], [0, 255, 0], [255, 0, 255], [255, 0, 0], [0, 0, 255], [0, 0, 0]];
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          let c = [30, 58, 138];
          if (y < h * 0.25) c = barras[Math.floor(x * 8 / w)];
          else if (y < h * 0.37) { const v = 255 * x / (w - 1); c = [v, v, v]; }
          else {
            const dx = x - w * 0.78, dy = y - h * 0.68;
            if (dx * dx + dy * dy < (h * 0.17) * (h * 0.17)) c = [245, 158, 11];
          }
          const i = (y * w + x) * 4;
          px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255;
        }
        return px;
      }

      // FFT radix-2 con ventana de Hann: magnitud de n/2 bins
      function fftMag(x: Float32Array, n: number): Float32Array {
        const re = new Float32Array(n), im = new Float32Array(n);
        const m = Math.min(n, x.length);
        for (let i = 0; i < m; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)));
        for (let i = 1, j = 0; i < n; i++) {
          let bit = n >> 1;
          for (; j & bit; bit >>= 1) j ^= bit;
          j ^= bit;
          if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; }
        }
        for (let len = 2; len <= n; len <<= 1) {
          const ang = -2 * Math.PI / len;
          const wr = Math.cos(ang), wi = Math.sin(ang);
          for (let i = 0; i < n; i += len) {
            let cr = 1, ci = 0;
            for (let k = 0; k < len / 2; k++) {
              const a = i + k, b = i + k + len / 2;
              const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
              re[b] = re[a] - tr; im[b] = im[a] - ti;
              re[a] += tr; im[a] += ti;
              const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
            }
          }
        }
        const out = new Float32Array(n / 2);
        for (let i = 0; i < n / 2; i++) out[i] = Math.sqrt(re[i] * re[i] + im[i] * im[i]) / n;
        return out;
      }
      
export { MODOS, makeSstv, sstvCodifica, imagenSintetica, fftMag };
