/**
 * SporkZeroWebGL_runtime.ts  v5
 * Renderer WebGL2 nativo — sin dependencias externas (sin q5, sin Three.js).
 *
 * Arquitectura: batcher de quads sobre WebGL2.
 * - Un solo VBO con layout: [x,y, u,v, r,g,b,a]  (8 floats/vértice)
 * - Hasta MAX_QUADS quads por draw call (flush automático al llegar al límite)
 * - Atlas de texturas dinámico: cada HTMLImageElement recibe un slot único en
 *   un array de WebGLTexture (sampler2D array, o uniforme independiente en WebGL2)
 * - Texto: renderizado en un OffscreenCanvas y cacheado como textura
 * - Formas primitivas (rects, círculos, líneas): quad de color sólido o
 *   SDF de círculo vía shader (sin geometría adicional)
 * - WASM: carga módulos .wasm con memoria compartida accesible como _SZ.wasm.*
 *
 * API pública idéntica a SporkZero (Canvas2D) — el código del juego no cambia.
 *
 * Fallback automático: si WebGL2 no está disponible, usa Canvas2D.
 */

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------
const VERT_SRC = `#version 300 es
precision mediump float;
layout(location=0) in vec2 a_pos;
layout(location=1) in vec2 a_uv;
layout(location=2) in vec4 a_color;
layout(location=3) in float a_mode;  // 0=color, 1=texture, 2=circle_sdf, 3=text
uniform vec2 u_res;
uniform vec2 u_off;   // desplazamiento de cámara (px)
out vec2 v_uv;
out vec4 v_color;
out float v_mode;
void main(){
  vec2 clip = (a_pos + u_off) / u_res * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0, 1);
  v_uv = a_uv;
  v_color = a_color;
  v_mode = a_mode;
}`;

const FRAG_SRC = `#version 300 es
precision mediump float;
in vec2 v_uv;
in vec4 v_color;
in float v_mode;
uniform sampler2D u_tex[16];
uniform int u_tex_idx;
out vec4 outColor;

// SDF círculo en quad [0,1]x[0,1]
float circle_sdf(vec2 uv){
  vec2 d = uv - 0.5;
  return length(d) - 0.5;
}

// Sampler array manual (GLSL ES 3.0 no permite indexing dinámico con variable)
vec4 sampleTex(int idx, vec2 uv){
  if(idx==0)  return texture(u_tex[0],  uv);
  if(idx==1)  return texture(u_tex[1],  uv);
  if(idx==2)  return texture(u_tex[2],  uv);
  if(idx==3)  return texture(u_tex[3],  uv);
  if(idx==4)  return texture(u_tex[4],  uv);
  if(idx==5)  return texture(u_tex[5],  uv);
  if(idx==6)  return texture(u_tex[6],  uv);
  if(idx==7)  return texture(u_tex[7],  uv);
  if(idx==8)  return texture(u_tex[8],  uv);
  if(idx==9)  return texture(u_tex[9],  uv);
  if(idx==10) return texture(u_tex[10], uv);
  if(idx==11) return texture(u_tex[11], uv);
  if(idx==12) return texture(u_tex[12], uv);
  if(idx==13) return texture(u_tex[13], uv);
  if(idx==14) return texture(u_tex[14], uv);
  return texture(u_tex[15], uv);
}

void main(){
  int mode = int(floor(v_mode + 0.001));   // 4.xx = stroke con grosor relativo en la parte fraccionaria
  if(mode == 0){
    // Color sólido
    outColor = v_color;
  } else if(mode == 1 || mode == 3){
    // Textura (imagen o texto)
    vec4 t = sampleTex(u_tex_idx, v_uv);
    outColor = t * v_color;
  } else if(mode == 2){
    // Círculo SDF anti-aliased
    float d = circle_sdf(v_uv);
    float a = 1.0 - smoothstep(-0.01, 0.01, d);
    outColor = vec4(v_color.rgb, v_color.a * a);
  } else if(mode == 4){
    // Stroke círculo SDF
    float d = abs(circle_sdf(v_uv)) - fract(v_mode) * 0.5;   // grosor relativo al diámetro
    float a = 1.0 - smoothstep(-0.01, 0.01, d);
    outColor = vec4(v_color.rgb, v_color.a * a);
  }
}`;

// ---------------------------------------------------------------------------
// Constantes del batcher
// ---------------------------------------------------------------------------
const MAX_QUADS   = 4096;
const VERTS_QUAD  = 4;
const FLOATS_VERT = 9; // x,y, u,v, r,g,b,a, mode
const IDX_QUAD    = 6; // 2 triángulos por quad
const MAX_TEXTURES = 16;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function _hexToRgba(hex: string, alpha = 1): [number,number,number,number] {
  let h = hex.replace('#','');
  if (h.length === 3) h = h.split('').map(c=>c+c).join('');
  const n = parseInt(h, 16);
  return [(n>>16&255)/255, (n>>8&255)/255, (n&255)/255, alpha];
}

function _cssToRgba(color: string, alpha = 1): [number,number,number,number] {
  if (!color || color === 'transparent') return [0,0,0,0];
  if (color.startsWith('#')) return _hexToRgba(color, alpha);
  // rgb(r,g,b) / rgba(r,g,b,a)
  const m = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (m) return [+m[1]/255, +m[2]/255, +m[3]/255, m[4] !== undefined ? +m[4] : alpha];
  // Fallback — color desconocido → blanco
  return [1,1,1,alpha];
}

function _aabb(a: SZActorGL, b: SZActorGL) {
  return a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y;
}

function _touchPos(e: TouchEvent, canvas: HTMLCanvasElement) {
  const r = canvas.getBoundingClientRect();
  return { x:(e.touches[0].clientX-r.left)*(canvas.width/r.width),
           y:(e.touches[0].clientY-r.top)*(canvas.height/r.height) };
}

function _mousePos(e: MouseEvent, canvas: HTMLCanvasElement) {
  const r = canvas.getBoundingClientRect();
  return { x:(e.clientX-r.left)*(canvas.width/r.width),
           y:(e.clientY-r.top)*(canvas.height/r.height) };
}

function _keyAlias(code: string): string | null {
  return ({ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down',
           Space:'space',Enter:'enter',ShiftLeft:'shift',ShiftRight:'shift',
           ControlLeft:'ctrl',ControlRight:'ctrl'} as any)[code] ?? null;
}

function _buildKeys(): Record<string,string> {
  const k: Record<string,string> = {
    LEFT:'ArrowLeft',RIGHT:'ArrowRight',UP:'ArrowUp',DOWN:'ArrowDown',
    SPACE:'Space',ENTER:'Enter',SHIFT:'ShiftLeft',CTRL:'ControlLeft'
  };
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach(c => k[c] = `Key${c}`);
  return k;
}

// ---------------------------------------------------------------------------
// TextCache — renderiza texto a textura WebGL con OffscreenCanvas
// ---------------------------------------------------------------------------
class TextCache {
  private _gl: WebGL2RenderingContext;
  private _cache = new Map<string, { tex: WebGLTexture; w: number; h: number }>();

  constructor(gl: WebGL2RenderingContext) { this._gl = gl; }

  get(str: string, font: string, color: string): { tex: WebGLTexture; w: number; h: number } {
    const key = `${str}|${font}|${color}`;
    if (this._cache.has(key)) return this._cache.get(key)!;

    const oc = new OffscreenCanvas(512, 64);
    const ctx = oc.getContext('2d')!;
    ctx.font = font;
    const m = ctx.measureText(str);
    const tw = Math.ceil(m.width) + 4;
    const th = Math.ceil((m.fontBoundingBoxAscent ?? 0) + (m.fontBoundingBoxDescent ?? 0) || parseFloat(font) * 1.3) + 4;
    oc.width = tw; oc.height = th;

    const ctx2 = oc.getContext('2d')!;
    ctx2.font = font;
    ctx2.fillStyle = color;
    ctx2.textBaseline = 'top';
    ctx2.fillText(str, 2, 2);

    const gl = this._gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, oc);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const entry = { tex, w: tw, h: th };
    this._cache.set(key, entry);
    return entry;
  }
}

// ---------------------------------------------------------------------------
// WebGLBatcher — corazón del renderer
// ---------------------------------------------------------------------------
class WebGLBatcher {
  gl: WebGL2RenderingContext;
  private _prog: WebGLProgram;
  private _vao: WebGLVertexArrayObject;
  private _vbo: WebGLBuffer;
  private _ibo: WebGLBuffer;
  private _verts: Float32Array;
  private _vtxCount = 0;
  private _quadCount = 0;

  // Texture slots: index → WebGLTexture
  private _texSlots: (WebGLTexture | null)[] = new Array(MAX_TEXTURES).fill(null);
  private _texMap   = new Map<WebGLTexture, number>(); // tex → slot
  private _texCount = 0;

  // Uniforms
  private _uRes:    WebGLUniformLocation;
  private _uTexIdx: WebGLUniformLocation;
  private _uOff:    WebGLUniformLocation;
  private _off: [number,number] = [0,0];

  // Transformación 2D (a,b,c,d,e,f como canvas) aplicada en CPU a cada vértice: sin flush, vale para todas las primitivas
  private _m: number[] = [1, 0, 0, 1, 0, 0];
  private _ms: number[][] = [];
  private _ident = true;
  pushMatrix(a: number, b: number, c: number, d: number, e: number, f: number) {
    const m = this._m;
    this._ms.push(m);
    this._m = [m[0]*a + m[2]*b, m[1]*a + m[3]*b, m[0]*c + m[2]*d, m[1]*c + m[3]*d, m[0]*e + m[2]*f + m[4], m[1]*e + m[3]*f + m[5]];
    this._ident = false;
  }
  /** traslada a (tx,ty), gira y escala: el origen del dibujo pasa a ser (tx,ty) */
  pushTransform(tx: number, ty: number, angle = 0, scale = 1) {
    const cs = Math.cos(angle) * scale, sn = Math.sin(angle) * scale;
    this.pushMatrix(cs, sn, -sn, cs, tx, ty);
  }
  /** gira `angle` alrededor del punto (cx,cy) sin mover el origen */
  pushRotAround(cx: number, cy: number, angle: number) {
    const cs = Math.cos(angle), sn = Math.sin(angle);
    this.pushMatrix(cs, sn, -sn, cs, cx - cs * cx + sn * cy, cy - sn * cx - cs * cy);
  }
  popTransform() {
    const m = this._ms.pop();
    if (m) this._m = m;
    this._ident = this._ms.length === 0;
  }

  // Cache de texto
  textCache: TextCache;

  // Current draw texture slot
  private _curTexSlot = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this._verts = new Float32Array(MAX_QUADS * VERTS_QUAD * FLOATS_VERT);

    // Shader
    this._prog = _compileProgram(gl, VERT_SRC, FRAG_SRC);
    gl.useProgram(this._prog);

    // VAO + VBO
    this._vao = gl.createVertexArray()!;
    gl.bindVertexArray(this._vao);

    this._vbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this._vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this._verts.byteLength, gl.DYNAMIC_DRAW);

    // Layout: a_pos(2), a_uv(2), a_color(4), a_mode(1)  → 9 floats * 4 bytes = 36
    const stride = FLOATS_VERT * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,2,gl.FLOAT,false,stride,0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1,2,gl.FLOAT,false,stride,8);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2,4,gl.FLOAT,false,stride,16);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3,1,gl.FLOAT,false,stride,32);

    // IBO — índices pre-calculados (0,1,2, 0,2,3 por quad)
    this._ibo = gl.createBuffer()!;
    const idx = new Uint16Array(MAX_QUADS * IDX_QUAD);
    for (let i=0,v=0; i < MAX_QUADS * IDX_QUAD; i+=6,v+=4) {
      idx[i]=v; idx[i+1]=v+1; idx[i+2]=v+2;
      idx[i+3]=v; idx[i+4]=v+2; idx[i+5]=v+3;
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this._ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);

    // Uniforms
    this._uRes    = gl.getUniformLocation(this._prog, 'u_res')!;
    this._uTexIdx = gl.getUniformLocation(this._prog, 'u_tex_idx')!;
    this._uOff    = gl.getUniformLocation(this._prog, 'u_off')!;
    gl.uniform2f(this._uOff, 0, 0);

    // Bind sampler uniforms
    for (let i=0; i<MAX_TEXTURES; i++) {
      const loc = gl.getUniformLocation(this._prog, `u_tex[${i}]`);
      if (loc) gl.uniform1i(loc, i);
    }

    // WebGL state
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);

    this.textCache = new TextCache(gl);
  }

  setResolution(w: number, h: number) {
    this.gl.useProgram(this._prog);
    this.gl.uniform2f(this._uRes, w, h);
  }

  /** Desplaza todo lo que se dibuje a partir de ahora (cámara). Hace flush para no mezclar lotes. */
  setOffset(dx: number, dy: number) {
    this.flush();
    this._off = [dx, dy];
    this.gl.useProgram(this._prog);
    this.gl.uniform2f(this._uOff, dx, dy);
  }
  getOffset(): [number,number] { return this._off; }

  // Obtener/asignar slot de textura
  private _slotFor(tex: WebGLTexture): number {
    if (this._texMap.has(tex)) return this._texMap.get(tex)!;
    if (this._texCount >= MAX_TEXTURES) { this.flush(); this._texMap.clear(); this._texSlots.fill(null); this._texCount = 0; }
    const slot = this._texCount++;
    this._texSlots[slot] = tex;
    this._texMap.set(tex, slot);
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + slot);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    return slot;
  }

  // Añadir un quad al buffer
  // x,y,w,h: posición y tamaño en pantalla
  // uv: [u0,v0,u1,v1] coordenadas de textura
  // color: [r,g,b,a]
  // mode: 0=color, 1=texture, 2=circle_sdf, 3=text, 4=stroke_circle
  // texSlot: slot de textura (si mode>0)
  pushQuad(
    x: number, y: number, w: number, h: number,
    uv: [number,number,number,number],
    color: [number,number,number,number],
    mode: number,
    texSlot = 0,
    angle = 0
  ) {
    const [u0,v0,u1,v1] = uv;
    let x0=x, y0=y, x1=x+w, y1=y, x2=x+w, y2=y+h, x3=x, y3=y+h;
    if (angle !== 0) {
      const cx = x + w/2, cy = y + h/2, c = Math.cos(angle), sn = Math.sin(angle);
      const rot = (px: number, py: number): [number,number] => [cx + (px-cx)*c - (py-cy)*sn, cy + (px-cx)*sn + (py-cy)*c];
      [x0,y0] = rot(x, y); [x1,y1] = rot(x+w, y); [x2,y2] = rot(x+w, y+h); [x3,y3] = rot(x, y+h);
    }
    this._emit(x0,y0,u0,v0, x1,y1,u1,v0, x2,y2,u1,v1, x3,y3,u0,v1, color, mode, texSlot);
  }

  /** Triángulo de color sólido (se emite como quad degenerado: 4º vértice = 3º) */
  pushTri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, color: [number,number,number,number]) {
    this._emit(x0,y0,0,0, x1,y1,1,0, x2,y2,1,1, x2,y2,0,1, color, 0, 0);
  }

  private _emit(
    x0:number,y0:number,u0:number,v0:number, x1:number,y1:number,u1:number,v1:number,
    x2:number,y2:number,u2:number,v2:number, x3:number,y3:number,u3:number,v3:number,
    color: [number,number,number,number], mode: number, texSlot: number
  ) {
    // un solo sampler por lote: si cambia la textura, flush antes de añadir
    if (this._quadCount >= MAX_QUADS || (mode >= 1 && mode < 2 || mode >= 3 && mode < 4) && texSlot !== this._curTexSlot && this._quadCount > 0) this.flush();
    if (mode >= 1 && mode < 2 || mode >= 3 && mode < 4) this._curTexSlot = texSlot;
    if (!this._ident) {
      const m = this._m;
      let tx = m[0]*x0 + m[2]*y0 + m[4]; y0 = m[1]*x0 + m[3]*y0 + m[5]; x0 = tx;
      tx = m[0]*x1 + m[2]*y1 + m[4]; y1 = m[1]*x1 + m[3]*y1 + m[5]; x1 = tx;
      tx = m[0]*x2 + m[2]*y2 + m[4]; y2 = m[1]*x2 + m[3]*y2 + m[5]; x2 = tx;
      tx = m[0]*x3 + m[2]*y3 + m[4]; y3 = m[1]*x3 + m[3]*y3 + m[5]; x3 = tx;
    }
    const [r,g,b,a] = color, v = this._verts;
    let o = this._vtxCount * FLOATS_VERT;
    v[o++]=x0; v[o++]=y0; v[o++]=u0; v[o++]=v0; v[o++]=r; v[o++]=g; v[o++]=b; v[o++]=a; v[o++]=mode;
    v[o++]=x1; v[o++]=y1; v[o++]=u1; v[o++]=v1; v[o++]=r; v[o++]=g; v[o++]=b; v[o++]=a; v[o++]=mode;
    v[o++]=x2; v[o++]=y2; v[o++]=u2; v[o++]=v2; v[o++]=r; v[o++]=g; v[o++]=b; v[o++]=a; v[o++]=mode;
    v[o++]=x3; v[o++]=y3; v[o++]=u3; v[o++]=v3; v[o++]=r; v[o++]=g; v[o++]=b; v[o++]=a; v[o++]=mode;
    this._vtxCount += 4;
    this._quadCount++;
  }

  flush() {
    if (this._quadCount === 0) return;
    const gl = this.gl;
    gl.useProgram(this._prog);
    gl.bindVertexArray(this._vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this._verts, 0, this._vtxCount * FLOATS_VERT);
    gl.uniform1i(this._uTexIdx, this._curTexSlot);

    // Activar texturas usadas
    for (let i=0; i<this._texCount; i++) {
      if (this._texSlots[i]) {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, this._texSlots[i]);
      }
    }

    gl.drawElements(gl.TRIANGLES, this._quadCount * IDX_QUAD, gl.UNSIGNED_SHORT, 0);
    this._quadCount = 0;
    this._vtxCount  = 0;
  }

  uploadTexture(img: HTMLImageElement | ImageBitmap | OffscreenCanvas): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img as any);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }
}

function _compileProgram(gl: WebGL2RenderingContext, vsrc: string, fsrc: string): WebGLProgram {
  const vs = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(vs, vsrc);
  gl.compileShader(vs);
  if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS))
    throw new Error('VS: ' + gl.getShaderInfoLog(vs));

  const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
  gl.shaderSource(fs, fsrc);
  gl.compileShader(fs);
  if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS))
    throw new Error('FS: ' + gl.getShaderInfoLog(fs));

  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
    throw new Error('Link: ' + gl.getProgramInfoLog(prog));
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return prog;
}

// ---------------------------------------------------------------------------
// ImageStore — mapa HTMLImageElement → WebGLTexture
// ---------------------------------------------------------------------------
class ImageStore {
  private _b: WebGLBatcher;
  private _map = new WeakMap<HTMLImageElement, WebGLTexture>();

  constructor(b: WebGLBatcher) { this._b = b; }

  tex(img: HTMLImageElement): WebGLTexture {
    if (!this._map.has(img)) this._map.set(img, this._b.uploadTexture(img));
    return this._map.get(img)!;
  }
}

// ---------------------------------------------------------------------------
// SporkZeroWebGL — API pública
// ---------------------------------------------------------------------------
export class SporkZeroWebGL {
  canvas: HTMLCanvasElement;
  private _gl: WebGL2RenderingContext;
  private _batcher: WebGLBatcher;
  private _imgStore: ImageStore;

  private _w: number;
  private _h: number;
  private _bg: string | [number,number,number];
  private _bgColor: [number,number,number,number] = [0,0,0,1];

  private _running = false;
  private _lastTime = 0;
  private _prev = 0;   // instante del último frame ejecutado (para dt)
  private _fpsInterval: number | null = null;

  private _watchPairs: Array<[Set<SZActorGL>, Set<SZActorGL>]> = [];
  private _hooks: Record<string, Function[]> = {
    draw:[], update:[], key_down:[], key_up:[], touch:[], touch_move:[], collide:[]
  };

  keyboard: Record<string,boolean> = {};
  keys:     Record<string,string>;
  clock:    SZClockGL;
  audio:    SZAudioGL;
  mouse = { x:0, y:0, left:false, left_pressed:false, left_released:false,
             right:false, right_pressed:false, right_released:false };

  // WASM: mapa de módulos cargados { name → { instance, exports, mem } }
  wasm: Record<string, {
    instance: WebAssembly.Instance;
    exports:  Record<string, any>;
    mem:      DataView;
    u8:       Uint8Array;
    i32:      Int32Array;
    f32:      Float32Array;
    f64:      Float64Array;
  }> = {};

  constructor(opts: {
    w: number; h: number;
    bg?: string | [number,number,number];
    title?: string; fps?: number;
  }) {
    this._w = opts.w;
    this._h = opts.h;
    this._bg = opts.bg ?? '#000';
    this._fpsInterval = opts.fps ? 1000/opts.fps : null;
    if (opts.title) document.title = opts.title;

    // Body styles
    document.body.style.cssText = 'margin:0;background:#000;display:flex;align-items:center;justify-content:center;width:100vw;height:100vh;overflow:hidden;touch-action:none;';

    // Canvas
    this.canvas = document.createElement('canvas');
    this.canvas.width  = opts.w;
    this.canvas.height = opts.h;
    this.canvas.style.cssText = 'display:block;max-width:100%;max-height:100%;';
    document.body.appendChild(this.canvas);

    // WebGL2 (con fallback a Canvas2D vía proxy)
    const gl2 = this.canvas.getContext('webgl2', { alpha:false, desynchronized:true, antialias:false });
    if (!gl2) {
      throw new Error('WebGL2 no disponible — usa # @mode "canvas" para Canvas2D');
    }
    this._gl = gl2;
    this._batcher = new WebGLBatcher(this._gl);
    this._imgStore = new ImageStore(this._batcher);
    this._batcher.setResolution(opts.w, opts.h);

    // Parsear color de fondo
    const bgStr = Array.isArray(this._bg)
      ? `rgb(${this._bg[0]},${this._bg[1]},${this._bg[2]})`
      : this._bg;
    this._bgColor = _cssToRgba(bgStr);

    this.keys  = _buildKeys();
    this.clock = new SZClockGL();
    this.audio = new SZAudioGL();

    this._bindInput();
  }

  // -------------------------------------------------------------------------
  // API de hooks
  // -------------------------------------------------------------------------
  on(event: string, fn: Function) {
    if (this._hooks[event]) this._hooks[event].push(fn);
  }

  // -------------------------------------------------------------------------
  // Factory de actores
  // -------------------------------------------------------------------------
  Actor(opts: SZActorGLOpts): SZActorGL {
    return new SZActorGL(opts, this._batcher, this._imgStore);
  }

  Spritesheet(opts: { image: HTMLImageElement; fw?: number; fh?: number }): SZSpritesheetGL {
    return new SZSpritesheetGL(opts, this._batcher, this._imgStore);
  }

  // -------------------------------------------------------------------------
  // Carga de assets
  // -------------------------------------------------------------------------
  load_images(map: Record<string,string>): Promise<Record<string,HTMLImageElement>> {
    const out: Record<string,HTMLImageElement> = {};
    return Promise.all(Object.entries(map).map(([k,src]) =>
      new Promise<void>((res,rej) => {
        const img = new Image();
        img.onload  = () => { out[k]=img; res(); };
        img.onerror = rej;
        img.src = src;
      })
    )).then(() => out);
  }

  load_sounds(map: Record<string,string>): Promise<Record<string,SZSoundGL>> {
    return this.audio.loadAll(map);
  }

  // -------------------------------------------------------------------------
  // WASM — cargar módulo WebAssembly nativo
  // wasm_load(name, url, imports?) → Promise
  // Después accesible como _SZ.wasm[name].exports.fn(...)
  // y como _SZ.wasm[name].f32[idx] para memoria tipada directa
  // -------------------------------------------------------------------------
  async wasm_load(name: string, url: string, imports: Record<string,any> = {}): Promise<void> {
    const defaultImports = {
      env: {
        memory: new WebAssembly.Memory({ initial: 16, maximum: 256 }),
        abort:  (_msg: number, _file: number, _line: number, _col: number) => { throw new Error('WASM abort'); },
        // Math helpers expuestos al módulo wasm
        sin: Math.sin, cos: Math.cos, sqrt: Math.sqrt, abs: Math.abs,
        floor: Math.floor, ceil: Math.ceil, pow: Math.pow, atan2: Math.atan2,
        random: Math.random,
        // Console
        trace: (ptr: number, len: number) => {
          const mem = this.wasm[name]?.u8;
          if (mem) console.log('[wasm]', new TextDecoder().decode(mem.slice(ptr, ptr+len)));
        },
      },
      ...imports,
    };

    const result = await WebAssembly.instantiateStreaming(fetch(url), defaultImports)
      .catch(() => WebAssembly.instantiate(fetch(url).then(r=>r.arrayBuffer()), defaultImports));

    const inst    = result.instance;
    const exports = inst.exports as Record<string,any>;
    // Intentar obtener la memoria del módulo (puede exportarla o estar en imports)
    const memBuf: ArrayBuffer = (exports.memory as WebAssembly.Memory)?.buffer
      ?? defaultImports.env.memory.buffer;

    this.wasm[name] = {
      instance: inst,
      exports,
      mem:  new DataView(memBuf),
      u8:   new Uint8Array(memBuf),
      i32:  new Int32Array(memBuf),
      f32:  new Float32Array(memBuf),
      f64:  new Float64Array(memBuf),
    };
  }

  // Llamar función WASM con args básicos
  wasm_call(name: string, fn: string, ...args: number[]): number {
    const mod = this.wasm[name];
    if (!mod) throw new Error(`WASM módulo '${name}' no cargado`);
    const f = mod.exports[fn];
    if (typeof f !== 'function') throw new Error(`WASM: '${fn}' no es función`);
    return f(...args);
  }

  // -------------------------------------------------------------------------
  // spawn / kill / watch_collide
  // -------------------------------------------------------------------------
  spawn(actor: SZActorGL, opts: { vx?: number; vy?: number } = {}) {
    actor.vx = opts.vx ?? actor.vx;
    actor.vy = opts.vy ?? actor.vy;
  }

  kill(_actor: SZActorGL) {
    for (const [a,b] of this._watchPairs) { a.delete(_actor); b.delete(_actor); }
  }

  watch_collide(a: Set<SZActorGL>, b: Set<SZActorGL>) {
    this._watchPairs.push([a,b]);
  }

  // -------------------------------------------------------------------------
  // Primitivas de dibujo
  // -------------------------------------------------------------------------
  text(str: string, opts: {
    x?: number; y?: number;
    pos?: [number,number] | { x:number; y:number };
    size?: number; color?: string; font?: string;
    align?: string; baseline?: string;
    alpha?: number;
  } = {}) {
    const x = opts.x ?? (Array.isArray(opts.pos) ? opts.pos[0] : (opts.pos as any)?.x ?? 0);
    const y = opts.y ?? (Array.isArray(opts.pos) ? opts.pos[1] : (opts.pos as any)?.y ?? 0);
    const size   = opts.size ?? 16;
    const color  = opts.color ?? '#fff';
    const font   = `${size}px ${opts.font ?? 'sans-serif'}`;
    const alpha  = opts.alpha ?? 1;

    const entry = this._batcher.textCache.get(str, font, color);

    // Ajuste de alineación horizontal
    let rx = x;
    if (opts.align === 'center')  rx = x - entry.w/2;
    if (opts.align === 'right')   rx = x - entry.w;
    let ry = y;
    if (opts.baseline === 'middle') ry = y - entry.h/2;
    if (opts.baseline === 'bottom') ry = y - entry.h;

    const slot = this._batcher['_slotFor'](entry.tex);
    this._batcher.pushQuad(rx, ry, entry.w, entry.h, [0,0,1,1], [1,1,1,alpha], 3, slot);
  }

  fill_rect(x: number, y: number, w: number, h: number, opts: {
    color?: string; alpha?: number; radius?: number;
  } = {}) {
    const [r,g,b] = _cssToRgba(opts.color ?? '#fff');
    const a = opts.alpha ?? 1;
    // radius: aproximado — WebGL rect, sin SDF de esquinas por ahora
    this._batcher.pushQuad(x,y,w,h, [0,0,1,1], [r,g,b,a], 0);
  }

  stroke_rect(x: number, y: number, w: number, h: number, opts: {
    color?: string; alpha?: number; width?: number;
  } = {}) {
    const [r,g,b] = _cssToRgba(opts.color ?? '#fff');
    const a = opts.alpha ?? 1;
    const lw = opts.width ?? 1;
    // 4 rects delgados = borde
    this._batcher.pushQuad(x,     y,     w, lw, [0,0,1,1], [r,g,b,a], 0); // top
    this._batcher.pushQuad(x,     y+h-lw,w, lw, [0,0,1,1], [r,g,b,a], 0); // bottom
    this._batcher.pushQuad(x,     y,     lw,h,  [0,0,1,1], [r,g,b,a], 0); // left
    this._batcher.pushQuad(x+w-lw,y,     lw,h,  [0,0,1,1], [r,g,b,a], 0); // right
  }

  fill_circle(x: number, y: number, radius: number, opts: {
    color?: string; alpha?: number;
  } = {}) {
    const [r,g,b] = _cssToRgba(opts.color ?? '#fff');
    const a = opts.alpha ?? 1;
    this._batcher.pushQuad(x-radius, y-radius, radius*2, radius*2, [0,0,1,1], [r,g,b,a], 2);
  }

  stroke_circle(x: number, y: number, radius: number, opts: {
    color?: string; alpha?: number; width?: number;
  } = {}) {
    const [r,g,b] = _cssToRgba(opts.color ?? '#fff');
    const a = opts.alpha ?? 1;
    const ratio = Math.min(0.99, (opts.width ?? 1) / Math.max(1e-6, radius * 2));
    this._batcher.pushQuad(x-radius, y-radius, radius*2, radius*2, [0,0,1,1], [r,g,b,a], 4 + ratio);
  }

  fill_ellipse(x: number, y: number, rx: number, ry: number, opts: {
    color?: string; alpha?: number;
  } = {}) {
    const [r,g,b] = _cssToRgba(opts.color ?? '#fff');
    const a = opts.alpha ?? 1;
    // Quad con SDF círculo — se estira por las dimensiones del quad
    this._batcher.pushQuad(x-rx, y-ry, rx*2, ry*2, [0,0,1,1], [r,g,b,a], 2);
  }

  stroke_ellipse(x: number, y: number, rx: number, ry: number, opts: {
    color?: string; alpha?: number; width?: number;
  } = {}) {
    const [r,g,b] = _cssToRgba(opts.color ?? '#fff');
    const a = opts.alpha ?? 1;
    const ratio = Math.min(0.99, (opts.width ?? 1) / Math.max(1e-6, Math.min(rx, ry) * 2));
    this._batcher.pushQuad(x-rx, y-ry, rx*2, ry*2, [0,0,1,1], [r,g,b,a], 4 + ratio);
  }

  draw_line(x1: number, y1: number, x2: number, y2: number, opts: {
    color?: string; alpha?: number; width?: number;
  } = {}) {
    const [r,g,b] = _cssToRgba(opts.color ?? '#fff');
    const a = opts.alpha ?? 1;
    const lw = opts.width ?? 1;
    const dx = x2-x1, dy = y2-y1;
    const len = Math.sqrt(dx*dx+dy*dy) || 1;
    // Quad orientado a lo largo de la línea
    const nx = -dy/len * lw/2, ny = dx/len * lw/2;
    // Cuatro vértices de un quad "lineal"
    // Lo hacemos como quad rotado: pushQuad con ángulo
    const angle = Math.atan2(dy,dx);
    const cx = (x1+x2)/2, cy = (y1+y2)/2;
    this._batcher.pushQuad(cx-len/2, cy-lw/2, len, lw, [0,0,1,1], [r,g,b,a], 0, 0, angle);
  }

  fill_poly(xs: number[], ys: number[], opts: { color?: string; alpha?: number } = {}) {
    // Abanico de triángulos desde el centroide: vale para polígonos convexos o en estrella
    if (xs.length < 3) return;
    const [r,g,b] = _cssToRgba(opts.color ?? '#fff');
    const a = opts.alpha ?? 1;
    let cx = 0, cy = 0;
    for (let i = 0; i < xs.length; i++) { cx += xs[i]; cy += ys[i]; }
    cx /= xs.length; cy /= ys.length;
    for (let i = 0; i < xs.length; i++) {
      const j = (i + 1) % xs.length;
      this._batcher.pushTri(cx, cy, xs[i], ys[i], xs[j], ys[j], [r,g,b,a]);
    }
  }

  stroke_poly(xs: number[], ys: number[], opts: { color?: string; alpha?: number; width?: number } = {}) {
    for (let i=0; i<xs.length; i++) {
      const j=(i+1)%xs.length;
      this.draw_line(xs[i],ys[i],xs[j],ys[j],opts);
    }
  }

  // transform(x, y, angle, scale) { ...dibujo... }  → lo de dentro se mueve/rota/escala junto (el origen pasa a ser x,y)
  transform(x: number, y: number, angle: number, scale: any, fn?: () => void) {
    if (typeof scale === "function") { fn = scale; scale = 1; }
    this._batcher.pushTransform(x, y, angle || 0, scale ?? 1);
    try { fn && fn(); } finally { this._batcher.popTransform(); }
  }
  push_transform(x = 0, y = 0, angle = 0, scale = 1) { this._batcher.pushTransform(x, y, angle, scale); }
  pop_transform() { this._batcher.popTransform(); }

  // draw_image(img, x, y, {w, h, angle, alpha, flip_x, flip_y, scale}) — x,y = esquina sup. izq.; rota alrededor de su centro
  draw_image(img: HTMLImageElement, x: number, y: number, opts: {
    w?: number; h?: number; angle?: number; alpha?: number; flip_x?: boolean; flip_y?: boolean; scale?: number;
  } = {}) {
    if (!img) return;
    const sc = opts.scale ?? 1, nat: any = img;
    const w = (opts.w ?? nat.naturalWidth ?? nat.width ?? 32) * sc, h = (opts.h ?? nat.naturalHeight ?? nat.height ?? 32) * sc;
    const slot = this._batcher['_slotFor'](this._imgStore.tex(img));
    const fx = opts.flip_x, fy = opts.flip_y;
    this._batcher.pushQuad(x, y, w, h, [fx ? 1 : 0, fy ? 1 : 0, fx ? 0 : 1, fy ? 0 : 1], [1, 1, 1, opts.alpha ?? 1], 1, slot, opts.angle ?? 0);
  }

  camera(dx: number, dy: number, fn: () => void) {
    const [ox, oy] = this._batcher.getOffset();
    this._batcher.setOffset(ox + dx, oy + dy);
    try { fn(); } finally { this._batcher.setOffset(ox, oy); }
  }

  // -------------------------------------------------------------------------
  // Game loop
  // -------------------------------------------------------------------------
  start() {
    this._running = true;
    requestAnimationFrame(t => { this._lastTime = t; this._prev = t; this._loop(t); });
  }

  stop() { this._running = false; }

  private _loop(ts: number) {
    if (!this._running) return;

    if (this._fpsInterval !== null) {
      const elapsed = ts - this._lastTime;
      if (elapsed < this._fpsInterval) { requestAnimationFrame(t=>this._loop(t)); return; }
      this._lastTime = ts - (elapsed % this._fpsInterval);
    }

    const dt = Math.min((ts - this._prev)/1000, 0.05);   // tiempo real desde el último frame ejecutado
    this._prev = ts;
    this._lastTime = ts;

    // Reset mouse single-frame flags
    this.mouse.left_pressed = false; this.mouse.left_released = false;
    this.mouse.right_pressed = false; this.mouse.right_released = false;

    this.clock._tick(dt);
    for (const fn of this._hooks.update) fn(dt);

    // Colisiones
    for (const [ga,gb] of this._watchPairs)
      for (const a of ga) for (const b of gb)
        if (_aabb(a,b)) for (const fn of this._hooks.collide) fn(a,b);

    // Clear
    const gl = this._gl;
    const [br,bg,bb,ba] = this._bgColor;
    gl.clearColor(br,bg,bb,ba);
    gl.clear(gl.COLOR_BUFFER_BIT);

    for (const fn of this._hooks.draw) fn();

    this._batcher.flush();
    requestAnimationFrame(t => this._loop(t));
  }

  private _bindInput() {
    window.addEventListener('keydown', e => {
      this.keyboard[e.code] = true;
      const a = _keyAlias(e.code); if (a) this.keyboard[a] = true;
      for (const fn of this._hooks.key_down) fn(e.code);
      e.preventDefault();
    });
    window.addEventListener('keyup', e => {
      this.keyboard[e.code] = false;
      const a = _keyAlias(e.code); if (a) this.keyboard[a] = false;
      for (const fn of this._hooks.key_up) fn(e.code);
    });
    this.canvas.addEventListener('touchstart', e => {
      e.preventDefault();
      const p = _touchPos(e, this.canvas);
      for (const fn of this._hooks.touch) fn(p);
    }, { passive:false });
    this.canvas.addEventListener('touchmove', e => {
      e.preventDefault();
      const p = _touchPos(e, this.canvas);
      for (const fn of this._hooks.touch_move) fn(p);
    }, { passive:false });
    this.canvas.addEventListener('mousemove', e => {
      const p = _mousePos(e, this.canvas); this.mouse.x=p.x; this.mouse.y=p.y;
    });
    this.canvas.addEventListener('mousedown', e => {
      const p = _mousePos(e, this.canvas); this.mouse.x=p.x; this.mouse.y=p.y;
      if (e.button===0) { this.mouse.left=true;  this.mouse.left_pressed=true;  }
      if (e.button===2) { this.mouse.right=true; this.mouse.right_pressed=true; }
      for (const fn of this._hooks.touch) fn(p);
    });
    this.canvas.addEventListener('mouseup', e => {
      if (e.button===0) { this.mouse.left=false;  this.mouse.left_released=true;  }
      if (e.button===2) { this.mouse.right=false; this.mouse.right_released=true; }
    });
    this.canvas.addEventListener('contextmenu', e => e.preventDefault());
  }
}

// ---------------------------------------------------------------------------
// SZActorGL
// ---------------------------------------------------------------------------
interface SZActorGLOpts {
  x?: number; y?: number; w?: number; h?: number;
  vx?: number; vy?: number;
  color?: string; image?: HTMLImageElement;
  sheet?: SZSpritesheetGL;
  anims?: Record<string,number[]>; anim?: string; fps?: number;
  alpha?: number; angle?: number; flip_x?: boolean; flip_y?: boolean;
}

export class SZActorGL {
  x: number; y: number; w: number; h: number;
  vx: number; vy: number;
  color: string;
  image?: HTMLImageElement;
  sheet?: SZSpritesheetGL;
  anims: Record<string,number[]>;
  anim: string;
  fps: number;
  frame = 0;
  alpha: number;
  angle: number;
  flip_x: boolean;
  flip_y: boolean;

  private _animT = 0;
  private _b: WebGLBatcher;
  private _is: ImageStore;

  constructor(opts: SZActorGLOpts, b: WebGLBatcher, is: ImageStore) {
    this.x = opts.x??0; this.y = opts.y??0;
    this.w = opts.w??32; this.h = opts.h??32;
    this.vx = opts.vx??0; this.vy = opts.vy??0;
    this.color = opts.color??'#fff';
    this.image = opts.image;
    this.sheet = opts.sheet;
    this.anims = opts.anims??{};
    this.anim  = opts.anim ?? Object.keys(opts.anims??{})[0] ?? '';
    this.fps   = opts.fps??10;
    this.alpha = opts.alpha??1;
    this.angle = opts.angle??0;
    this.flip_x = opts.flip_x??false;
    this.flip_y = opts.flip_y??false;
    this._b = b; this._is = is;
  }

  play(name: string) {
    if (this.anim===name) return;
    this.anim=name; this.frame=0; this._animT=0;
  }

  update(dt: number) {
    const frames = this.anims[this.anim];
    if (!frames || frames.length<=1) return;
    this._animT += dt;
    const interval = 1/this.fps;
    if (this._animT >= interval) {
      this._animT -= interval;
      this.frame = (this.frame+1) % frames.length;
    }
  }

  draw() {
    const b = this._b;
    const angle = this.angle;
    const fx = this.flip_x, fy = this.flip_y;

    if (this.sheet) {
      const frames = this.anims[this.anim];
      const idx    = frames ? frames[this.frame % frames.length] : 0;
      const {sx,sy,sw,sh,iw,ih} = this.sheet.frameRect(idx);
      let u0=sx/iw, v0=sy/ih, u1=(sx+sw)/iw, v1=(sy+sh)/ih;
      if (fx) [u0,u1] = [u1,u0];
      if (fy) [v0,v1] = [v1,v0];
      const tex  = this._is.tex(this.sheet.image);
      const slot = b['_slotFor'](tex);
      b.pushQuad(this.x, this.y, this.w, this.h, [u0,v0,u1,v1],
        [1,1,1,this.alpha], 1, slot, angle);
    } else if (this.image) {
      const tex  = this._is.tex(this.image);
      const slot = b['_slotFor'](tex);
      b.pushQuad(this.x, this.y, this.w, this.h, [fx?1:0, fy?1:0, fx?0:1, fy?0:1],
        [1,1,1,this.alpha], 1, slot, angle);
    } else {
      const [r,g,cr] = _cssToRgba(this.color);
      b.pushQuad(this.x, this.y, this.w, this.h, [0,0,1,1],
        [r,g,cr,this.alpha], 0, 0, angle);
    }
  }

  move_to(x: number, y: number) { this.x=x; this.y=y; }

  move_toward(tx: number, ty: number, speed: number) {
    const dx=tx-this.x, dy=ty-this.y;
    const d=Math.sqrt(dx*dx+dy*dy);
    if (d<=speed) { this.x=tx; this.y=ty; return; }
    this.x+=dx/d*speed; this.y+=dy/d*speed;
  }

  get rect() { return { x:this.x, y:this.y, w:this.w, h:this.h }; }
}

// ---------------------------------------------------------------------------
// SZSpritesheetGL
// ---------------------------------------------------------------------------
export class SZSpritesheetGL {
  image: HTMLImageElement;
  fw: number; fh: number;
  private _cols: number;
  private _b: WebGLBatcher;
  private _is: ImageStore;

  constructor(opts: { image: HTMLImageElement; fw?: number; fh?: number }, b: WebGLBatcher, is: ImageStore) {
    this.image = opts.image;
    this.fw = opts.fw??32; this.fh = opts.fh??32;
    this._cols = Math.floor(this.image.width / this.fw);
    this._b = b; this._is = is;
  }

  frameRect(idx: number) {
    const col = idx % this._cols, row = Math.floor(idx / this._cols);
    return { sx:col*this.fw, sy:row*this.fh, sw:this.fw, sh:this.fh,
             iw:this.image.width, ih:this.image.height };
  }
}

// ---------------------------------------------------------------------------
// SZClockGL
// ---------------------------------------------------------------------------
class SZClockGL {
  private _s: Array<{ fn:Function; remaining:number; repeat?:number }> = [];
  schedule(fn: Function, d: number)          { this._s.push({ fn, remaining:d }); }
  schedule_interval(fn: Function, d: number) { this._s.push({ fn, remaining:d, repeat:d }); }
  unschedule(fn: Function) { this._s = this._s.filter(s => s.fn!==fn); }
  _tick(dt: number) {
    for (let i=this._s.length-1; i>=0; i--) {
      const s=this._s[i]; s.remaining-=dt;
      if (s.remaining<=0) {
        s.fn();
        if (s.repeat!==undefined) s.remaining=s.repeat;
        else this._s.splice(i,1);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// SZAudioGL
// ---------------------------------------------------------------------------
export class SZAudioGL {
  private _ctx?: AudioContext;
  private _getCtx() { return this._ctx ?? (this._ctx = new AudioContext()); }

  async loadAll(map: Record<string,string>): Promise<Record<string,SZSoundGL>> {
    const out: Record<string,SZSoundGL> = {};
    await Promise.all(Object.entries(map).map(async ([k,src]) => {
      const s = new SZSoundGL(this); await s._load(src); out[k]=s;
    }));
    return out;
  }
  async _decode(buf: ArrayBuffer) { return this._getCtx().decodeAudioData(buf); }
  _play(buffer: AudioBuffer, opts: { volume?:number; loop?:boolean }) {
    const ctx = this._getCtx();
    if (ctx.state==='suspended') ctx.resume();
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.loop = opts.loop??false;
    if (opts.volume !== undefined) {
      const g = ctx.createGain(); g.gain.value = opts.volume;
      src.connect(g); g.connect(ctx.destination);
    } else src.connect(ctx.destination);
    src.start(); return src;
  }
}

export class SZSoundGL {
  private _audio: SZAudioGL;
  private _buffer?: AudioBuffer;
  private _src?: AudioBufferSourceNode;
  constructor(a: SZAudioGL) { this._audio=a; }
  async _load(src: string) {
    const buf = await (await fetch(src)).arrayBuffer();
    this._buffer = await this._audio._decode(buf);
  }
  play(opts: { volume?:number; loop?:boolean } = {}) {
    if (!this._buffer) return;
    this._src = this._audio._play(this._buffer, opts);
  }
  stop() { try { this._src?.stop(); } catch {} }
}

// ---------------------------------------------------------------------------
// Exponer al global (para uso sin módulos)
// ---------------------------------------------------------------------------
(window as any).SporkZeroWebGL = SporkZeroWebGL;

// Exponer clases adicionales al global
(window as any).SZActorGL       = SZActorGL;
(window as any).SZSpritesheetGL = SZSpritesheetGL;
(window as any).SZAudioGL       = SZAudioGL;
(window as any).SZSoundGL       = SZSoundGL;
// SporkZeroWebGL ya se expone arriba en el cuerpo del archivo


// opts.angle (radianes) en fill_rect/stroke_rect/fill_ellipse/stroke_ellipse/text (alrededor de su centro) y fill_poly/stroke_poly (centroide)
(function () {
  const P: any = SporkZeroWebGL.prototype;
  const centro: Record<string, (a: any[]) => [number, number]> = {
    fill_rect: a => [a[0] + a[2] / 2, a[1] + a[3] / 2], stroke_rect: a => [a[0] + a[2] / 2, a[1] + a[3] / 2],
    fill_ellipse: a => [a[0], a[1]], stroke_ellipse: a => [a[0], a[1]],
    fill_poly: a => { let x = 0, y = 0; for (let i = 0; i < a[0].length; i++) { x += a[0][i]; y += a[1][i]; } return [x / a[0].length, y / a[1].length]; },
    stroke_poly: a => { let x = 0, y = 0; for (let i = 0; i < a[0].length; i++) { x += a[0][i]; y += a[1][i]; } return [x / a[0].length, y / a[1].length]; },
  };
  for (const name of Object.keys(centro)) {
    const orig = P[name];
    P[name] = function (this: any, ...args: any[]) {
      const o = args[args.length - 1];
      if (!o || typeof o !== "object" || !o.angle) return orig.apply(this, args);
      const [cx, cy] = centro[name](args);
      this._batcher.pushRotAround(cx, cy, o.angle);
      try { return orig.apply(this, args); } finally { this._batcher.popTransform(); }
    };
  }
  const t = P.text;
  P.text = function (this: any, str: string, o: any = {}) {
    if (!o.angle) return t.call(this, str, o);
    const x = o.x ?? (Array.isArray(o.pos) ? o.pos[0] : o.pos?.x ?? 0), y = o.y ?? (Array.isArray(o.pos) ? o.pos[1] : o.pos?.y ?? 0);
    this._batcher.pushRotAround(x, y, o.angle);
    try { return t.call(this, str, o); } finally { this._batcher.popTransform(); }
  };
})();
