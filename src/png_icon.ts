// png_icon.ts — redimensiona un icono PNG a las densidades de Android sin dependencias (solo node:zlib).
// Soporta PNG 8 bits sin entrelazar (RGB, RGBA, gris, gris+alfa y paleta). Si el PNG no es compatible, devuelve null.
// Si las cuatro esquinas son casi blancas y opacas (icono "redondeado" exportado sobre blanco), ese blanco exterior se vuelve transparente.
import * as zlib from 'node:zlib';

export const ICON_DENSITIES: [string, number][] = [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]];

interface Img { w: number; h: number; d: Uint8ClampedArray }   // RGBA

function crc32(buf: Uint8Array): number {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function decodePng(file: Uint8Array): Img | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < 8; i++) if (file[i] !== sig[i]) return null;
  const dv = new DataView(file.buffer, file.byteOffset, file.byteLength);
  let p = 8, w = 0, h = 0, depth = 0, ct = 0, inter = 0;
  const idat: Uint8Array[] = [];
  let plte: Uint8Array | null = null, trns: Uint8Array | null = null;
  while (p + 8 <= file.length) {
    const len = dv.getUint32(p);
    const type = String.fromCharCode(file[p + 4], file[p + 5], file[p + 6], file[p + 7]);
    const body = file.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); depth = file[p + 16]; ct = file[p + 17]; inter = file[p + 20]; }
    else if (type === 'PLTE') plte = body;
    else if (type === 'tRNS') trns = body;
    else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (!w || !h || depth !== 8 || inter !== 0 || ![0, 2, 3, 4, 6].includes(ct)) return null;
  if (ct === 3 && !plte) return null;
  const bpp = ct === 0 ? 1 : ct === 2 ? 3 : ct === 3 ? 1 : ct === 4 ? 2 : 4;
  let raw: Uint8Array;
  try { raw = zlib.inflateSync(Buffer.concat(idat)); } catch { return null; }
  const stride = w * bpp;
  if (raw.length < (stride + 1) * h) return null;
  const px = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[y * stride + x - bpp] : 0;
      const b = y > 0 ? px[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? px[(y - 1) * stride + x - bpp] : 0;
      let v = src[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[y * stride + x] = v & 255;
    }
  }
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    let r, g, b, a = 255;
    if (ct === 6) { r = px[i * 4]; g = px[i * 4 + 1]; b = px[i * 4 + 2]; a = px[i * 4 + 3]; }
    else if (ct === 2) { r = px[i * 3]; g = px[i * 3 + 1]; b = px[i * 3 + 2]; }
    else if (ct === 0) { r = g = b = px[i]; }
    else if (ct === 4) { r = g = b = px[i * 2]; a = px[i * 2 + 1]; }
    else { const k = px[i]; r = plte![k * 3]; g = plte![k * 3 + 1]; b = plte![k * 3 + 2]; if (trns && k < trns.length) a = trns[k]; }
    d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = a;
  }
  return { w, h, d };
}

/** Si las cuatro esquinas son casi blancas y opacas, el blanco conectado a ellas pasa a transparente (con suavizado en el borde). */
export function quitaFondoBlanco(img: Img): boolean {
  const { w, h, d } = img;
  const blanco = (i: number) => d[i * 4 + 3] > 240 && Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) >= 235;
  const corners = [0, w - 1, (h - 1) * w, h * w - 1];
  if (!corners.every(blanco)) return false;
  const seen = new Uint8Array(w * h);
  const stack: number[] = [...corners];
  corners.forEach(c => { seen[c] = 1; });
  while (stack.length) {
    const i = stack.pop()!;
    d[i * 4 + 3] = 0;
    const x = i % w, y = (i - x) / w;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (!seen[j] && blanco(j)) { seen[j] = 1; stack.push(j); }
    }
  }
  return true;
}

/** Reducción por promedio de área (con alfa premultiplicado). */
export function redimensiona(img: Img, size: number): Img {
  const out = new Uint8ClampedArray(size * size * 4);
  const sx = img.w / size, sy = img.h / size;
  for (let y = 0; y < size; y++) {
    const y0 = y * sy, y1 = (y + 1) * sy;
    for (let x = 0; x < size; x++) {
      const x0 = x * sx, x1 = (x + 1) * sx;
      let r = 0, g = 0, b = 0, a = 0, wt = 0;
      for (let yy = Math.floor(y0); yy < Math.min(img.h, Math.ceil(y1)); yy++) {
        const wy = Math.min(yy + 1, y1) - Math.max(yy, y0);
        for (let xx = Math.floor(x0); xx < Math.min(img.w, Math.ceil(x1)); xx++) {
          const wx = Math.min(xx + 1, x1) - Math.max(xx, x0);
          const k = (yy * img.w + xx) * 4, wgt = wx * wy, al = img.d[k + 3] / 255;
          r += img.d[k] * al * wgt; g += img.d[k + 1] * al * wgt; b += img.d[k + 2] * al * wgt; a += al * wgt; wt += wgt;
        }
      }
      const o = (y * size + x) * 4;
      if (a > 0) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; }
      out[o + 3] = wt ? (a / wt) * 255 : 0;
    }
  }
  return { w: size, h: size, d: out };
}

export function encodePng(img: Img): Uint8Array {
  const { w, h, d } = img;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    for (let x = 0; x < w * 4; x++) raw[y * (w * 4 + 1) + 1 + x] = d[y * w * 4 + x];
  }
  const chunk = (t: string, body: Uint8Array) => {
    const out = Buffer.alloc(12 + body.length);
    out.writeUInt32BE(body.length, 0);
    out.write(t, 4, 'latin1');
    Buffer.from(body).copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', new Uint8Array(0))]);
}

/** Devuelve un PNG por densidad (mdpi…xxxhdpi), o null si el PNG no se puede leer. */
export function iconosAndroid(file: Uint8Array): { densidad: string; png: Uint8Array }[] | null {
  const img = decodePng(file);
  if (!img) return null;
  quitaFondoBlanco(img);
  return ICON_DENSITIES.map(([densidad, size]) => ({ densidad, png: encodePng(redimensiona(img, size)) }));
}
