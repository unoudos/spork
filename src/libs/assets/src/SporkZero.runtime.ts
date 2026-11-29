/**
 * SporkZero.runtime.ts  v2
 * Añadido: Spritesheet, animaciones, load_images, load_sounds (Web Audio),
 *          fill_rect global, flip horizontal/vertical en Actor.
 */

export class SporkZero {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  private _w: number;
  private _h: number;
  private _bg: string | [number, number, number];
  private _running = false;
  private _lastTime = 0;
  private _prev = 0;   // instante del último frame ejecutado (para dt)
  private _fpsInterval: number | null = null;  // null = sin límite (rAF nativo)
  private _actors: Set<SZActor> = new Set();
  private _watchPairs: Array<[Set<SZActor>, Set<SZActor>]> = [];
  private _hooks: Record<string, Function[]> = {
    draw: [], update: [], key_down: [], key_up: [],
    touch: [], touch_move: [], collide: []
  };

  keyboard: Record<string, boolean> = {};
  keys: Record<string, string>;
  clock: SZClock;
  audio: SZAudio;
  mouse: {
    x: number; y: number;
    left: boolean; left_pressed: boolean; left_released: boolean;
    right: boolean; right_pressed: boolean; right_released: boolean;
  } = { x:0, y:0, left:false, left_pressed:false, left_released:false,
         right:false, right_pressed:false, right_released:false };

  constructor(opts: { w: number; h: number; bg?: string | [number,number,number]; title?: string; fps?: number }) {
    this._w = opts.w;
    this._h = opts.h;
    this._bg = opts.bg ?? "#000";
    // Limitar FPS: undefined = 60 (rAF nativo), número = intervalo fijo
    // Útil en Android WebView donde 60fps causa jank — usar 30fps para suavidad
    this._fpsInterval = opts.fps ? 1000 / opts.fps : null;

    this.canvas = document.createElement("canvas");
    this.canvas.width = opts.w;
    this.canvas.height = opts.h;
    this.canvas.style.cssText = "display:block;max-width:100%;max-height:100%;image-rendering:pixelated;";
    document.body.style.cssText = "margin:0;background:#000;display:flex;align-items:center;justify-content:center;width:100vw;height:100vh;overflow:hidden;touch-action:none;";
    document.body.appendChild(this.canvas);
    if (opts.title) document.title = opts.title;

    this.ctx = this.canvas.getContext("2d")!;
    this.ctx.imageSmoothingEnabled = false; // pixel-perfect sprites
    this.keys = _buildKeys();
    this.clock = new SZClock();
    this.audio = new SZAudio();

    this._bindInput();
  }

  on(event: string, fn: Function) {
    if (this._hooks[event]) this._hooks[event].push(fn);
  }

  // --- Actor factory ---
  Actor(opts: SZActorOpts): SZActor {
    const a = new SZActor(opts, this.ctx);
    this._actors.add(a);
    return a;
  }

  // --- Spritesheet factory ---
  Spritesheet(opts: SZSpritesheetOpts): SZSpritesheet {
    return new SZSpritesheet(opts);
  }

  // --- load_images: recibe mapa {key: dataURI|URL} → mapa {key: HTMLImageElement} ---
  // El emitter inyecta las imágenes como data URIs en tiempo de build.
  // Retorna una Promise que resuelve cuando todas están cargadas.
  load_images(map: Record<string, string>): Promise<Record<string, HTMLImageElement>> {
    const out: Record<string, HTMLImageElement> = {};
    const promises = Object.entries(map).map(([k, src]) =>
      new Promise<void>((res, rej) => {
        const img = new Image();
        img.onload = () => { out[k] = img; res(); };
        img.onerror = rej;
        img.src = src;
      })
    );
    return Promise.all(promises).then(() => out);
  }

  // --- load_sounds: recibe mapa {key: dataURI|URL} → mapa {key: SZSound} ---
  load_sounds(map: Record<string, string>): Promise<Record<string, SZSound>> {
    return this.audio.loadAll(map);
  }

  spawn(actor: SZActor, opts: { vx?: number; vy?: number } = {}) {
    actor.vx = opts.vx ?? actor.vx;
    actor.vy = opts.vy ?? actor.vy;
    this._actors.add(actor);
  }

  kill(actor: SZActor) {
    this._actors.delete(actor);
    for (const [a, b] of this._watchPairs) { a.delete(actor); b.delete(actor); }
  }

  watch_collide(groupA: Set<SZActor>, groupB: Set<SZActor>) {
    this._watchPairs.push([groupA, groupB]);
  }

  // Rotación opcional alrededor de (cx, cy) para las primitivas: opts.angle en radianes
  private _rot(cx: number, cy: number, angle?: number) {
    if (angle) { this.ctx.translate(cx, cy); this.ctx.rotate(angle); this.ctx.translate(-cx, -cy); }
  }

  // transform(x, y, angle, scale) { ...dibujo... }  → todo lo de dentro se mueve/rota/escala junto (el origen pasa a ser x,y)
  transform(x: number, y: number, angle: number, scale: any, fn?: () => void) {
    if (typeof scale === "function") { fn = scale; scale = 1; }
    this.push_transform(x, y, angle, scale);
    try { fn && fn(); } finally { this.pop_transform(); }
  }
  push_transform(x = 0, y = 0, angle = 0, scale = 1) {
    this.ctx.save();
    this.ctx.translate(x, y);
    if (angle) this.ctx.rotate(angle);
    if (scale !== 1) this.ctx.scale(scale, scale);
  }
  pop_transform() { this.ctx.restore(); }

  // draw_image(img, x, y, {w, h, angle, alpha, flip_x, flip_y, scale}) — x,y = esquina sup. izq.; rota alrededor de su centro
  draw_image(img: CanvasImageSource, x: number, y: number, opts: {
    w?: number; h?: number; angle?: number; alpha?: number; flip_x?: boolean; flip_y?: boolean; scale?: number;
  } = {}) {
    if (!img) return;
    const nat: any = img;
    const sc = opts.scale ?? 1;
    const w = (opts.w ?? nat.naturalWidth ?? nat.width ?? 32) * sc, h = (opts.h ?? nat.naturalHeight ?? nat.height ?? 32) * sc;
    const ctx = this.ctx;
    ctx.save();
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    ctx.translate(x + w / 2, y + h / 2);
    if (opts.angle) ctx.rotate(opts.angle);
    ctx.scale(opts.flip_x ? -1 : 1, opts.flip_y ? -1 : 1);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  camera(dx: number, dy: number, fn: () => void) {
    this.ctx.save();
    this.ctx.translate(dx, dy);
    fn();
    this.ctx.restore();
  }

  text(str: string, opts: {
    x?: number; y?: number;
    pos?: [number,number] | {x:number;y:number};
    size?: number; color?: string; font?: string;
    align?: CanvasTextAlign; baseline?: CanvasTextBaseline;
  angle?: number; } = {}) {
    const ctx = this.ctx;
    const x = opts.x ?? (Array.isArray(opts.pos) ? opts.pos[0] : opts.pos?.x ?? 0);
    const y = opts.y ?? (Array.isArray(opts.pos) ? opts.pos[1] : opts.pos?.y ?? 0);
    ctx.save();
    this._rot(x, y, opts.angle);
    ctx.fillStyle = opts.color ?? "#fff";
    ctx.font = `${opts.size ?? 16}px ${opts.font ?? "sans-serif"}`;
    ctx.textAlign = opts.align ?? "left";
    ctx.textBaseline = opts.baseline ?? "top";
    ctx.fillText(String(str), x, y);
    ctx.restore();
  }

  // fill_rect global — azúcar para dibujar sin Actor
  fill_rect(x: number, y: number, w: number, h: number, opts: {
    color?: string; radius?: number; alpha?: number;
  angle?: number; } = {}) {
    const ctx = this.ctx;
    ctx.save();
    this._rot(x + w / 2, y + h / 2, opts.angle);
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    ctx.fillStyle = opts.color ?? "#fff";
    if (opts.radius) {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, opts.radius);
      ctx.fill();
    } else {
      ctx.fillRect(x, y, w, h);
    }
    ctx.restore();
  }

  stroke_rect(x: number, y: number, w: number, h: number, opts: {
    color?: string; width?: number; alpha?: number; radius?: number;
  angle?: number; } = {}) {
    const ctx = this.ctx;
    ctx.save();
    this._rot(x + w / 2, y + h / 2, opts.angle);
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    ctx.strokeStyle = opts.color ?? "#fff";
    ctx.lineWidth = opts.width ?? 1;
    if (opts.radius) {
      ctx.beginPath(); ctx.roundRect(x, y, w, h, opts.radius); ctx.stroke();
    } else {
      ctx.strokeRect(x, y, w, h);
    }
    ctx.restore();
  }

  fill_circle(x: number, y: number, r: number, opts: {
    color?: string; alpha?: number;
  } = {}) {
    const ctx = this.ctx;
    ctx.save();
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    ctx.fillStyle = opts.color ?? "#fff";
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  stroke_circle(x: number, y: number, r: number, opts: {
    color?: string; width?: number; alpha?: number;
  } = {}) {
    const ctx = this.ctx;
    ctx.save();
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    ctx.strokeStyle = opts.color ?? "#fff";
    ctx.lineWidth = opts.width ?? 1;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  fill_ellipse(x: number, y: number, rx: number, ry: number, opts: {
    color?: string; alpha?: number;
  angle?: number; } = {}) {
    const ctx = this.ctx;
    ctx.save();
    this._rot(x, y, opts.angle);
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    ctx.fillStyle = opts.color ?? "#fff";
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  stroke_ellipse(x: number, y: number, rx: number, ry: number, opts: {
    color?: string; width?: number; alpha?: number;
  angle?: number; } = {}) {
    const ctx = this.ctx;
    ctx.save();
    this._rot(x, y, opts.angle);
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    ctx.strokeStyle = opts.color ?? "#fff";
    ctx.lineWidth = opts.width ?? 1;
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  draw_line(x1: number, y1: number, x2: number, y2: number, opts: {
    color?: string; width?: number; alpha?: number;
  } = {}) {
    const ctx = this.ctx;
    ctx.save();
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    ctx.strokeStyle = opts.color ?? "#fff";
    ctx.lineWidth = opts.width ?? 1;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  fill_poly(xs: number[], ys: number[], opts: {
    color?: string; alpha?: number;
  angle?: number; } = {}) {
    if (xs.length < 2) return;
    const ctx = this.ctx;
    ctx.save();
    if (opts.angle) { let cx = 0, cy = 0; for (let q = 0; q < xs.length; q++) { cx += xs[q]; cy += ys[q]; } this._rot(cx / xs.length, cy / xs.length, opts.angle); }
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    ctx.fillStyle = opts.color ?? "#fff";
    ctx.beginPath();
    ctx.moveTo(xs[0], ys[0]);
    for (let i = 1; i < xs.length; i++) ctx.lineTo(xs[i], ys[i]);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  stroke_poly(xs: number[], ys: number[], opts: {
    color?: string; width?: number; alpha?: number;
  angle?: number; } = {}) {
    if (xs.length < 2) return;
    const ctx = this.ctx;
    ctx.save();
    if (opts.angle) { let cx = 0, cy = 0; for (let q = 0; q < xs.length; q++) { cx += xs[q]; cy += ys[q]; } this._rot(cx / xs.length, cy / xs.length, opts.angle); }
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    ctx.strokeStyle = opts.color ?? "#fff";
    ctx.lineWidth = opts.width ?? 1;
    ctx.beginPath();
    ctx.moveTo(xs[0], ys[0]);
    for (let i = 1; i < xs.length; i++) ctx.lineTo(xs[i], ys[i]);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  start() {
    this._running = true;
    requestAnimationFrame((t) => { this._lastTime = t; this._prev = t; this._loop(t); });
  }

  stop() { this._running = false; }

  private _loop(timestamp: number) {
    if (!this._running) return;

    // Limitar FPS si se configuró TARGET_FPS
    // Si el tiempo transcurrido es menor que el intervalo → saltamos el frame
    if (this._fpsInterval !== null) {
      const elapsed = timestamp - this._lastTime;
      if (elapsed < this._fpsInterval) {
        requestAnimationFrame((t) => this._loop(t));
        return;
      }
      // Ajustar lastTime para mantener el intervalo constante
      // sin acumular desfase (evita "catch-up" de frames perdidos)
      this._lastTime = timestamp - (elapsed % this._fpsInterval);
    }

    // dt = tiempo real desde el último frame ejecutado (no desde el ajuste de _lastTime, que solo sirve para el limitador)
    const dt = Math.min((timestamp - this._prev) / 1000, 0.05);
    this._prev = timestamp;
    this._lastTime = timestamp;

    // Resetear flags de un solo frame
    this.mouse.left_pressed   = false;
    this.mouse.left_released  = false;
    this.mouse.right_pressed  = false;
    this.mouse.right_released = false;

    this.clock._tick(dt);
    for (const fn of this._hooks.update) fn(dt);

    for (const [ga, gb] of this._watchPairs) {
      for (const a of ga) {
        for (const b of gb) {
          if (_aabb(a, b)) for (const fn of this._hooks.collide) fn(a, b);
        }
      }
    }

    const ctx = this.ctx;
    ctx.clearRect(0, 0, this._w, this._h);
    ctx.fillStyle = Array.isArray(this._bg)
      ? `rgb(${this._bg[0]},${this._bg[1]},${this._bg[2]})`
      : this._bg as string;
    ctx.fillRect(0, 0, this._w, this._h);

    for (const fn of this._hooks.draw) fn();

    requestAnimationFrame((t) => this._loop(t));
  }

  private _bindInput() {
    window.addEventListener("keydown", (e) => {
      this.keyboard[e.code] = true;
      const a = _keyAlias(e.code);
      if (a) this.keyboard[a] = true;
      for (const fn of this._hooks.key_down) fn(e.code);
      e.preventDefault();
    });
    window.addEventListener("keyup", (e) => {
      this.keyboard[e.code] = false;
      const a = _keyAlias(e.code);
      if (a) this.keyboard[a] = false;
      for (const fn of this._hooks.key_up) fn(e.code);
    });
    this.canvas.addEventListener("touchstart", (e) => {
      e.preventDefault();
      for (const fn of this._hooks.touch) fn(_touchPos(e, this.canvas));
    }, { passive: false });
    this.canvas.addEventListener("touchmove", (e) => {
      e.preventDefault();
      for (const fn of this._hooks.touch_move) fn(_touchPos(e, this.canvas));
    }, { passive: false });
    this.canvas.addEventListener("mousemove", (e) => {
      const pos = _mousePos(e, this.canvas);
      this.mouse.x = pos.x;
      this.mouse.y = pos.y;
    });
    this.canvas.addEventListener("mousedown", (e) => {
      const pos = _mousePos(e, this.canvas);
      this.mouse.x = pos.x;
      this.mouse.y = pos.y;
      if (e.button === 0) { this.mouse.left = true;  this.mouse.left_pressed  = true; }
      if (e.button === 2) { this.mouse.right = true; this.mouse.right_pressed = true; }
      for (const fn of this._hooks.touch) fn(pos);
    });
    this.canvas.addEventListener("mouseup", (e) => {
      if (e.button === 0) { this.mouse.left = false;  this.mouse.left_released  = true; }
      if (e.button === 2) { this.mouse.right = false; this.mouse.right_released = true; }
    });
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  }
}

// ---------------------------------------------------------------------------
// SZSpritesheet — grid uniforme o atlas JSON (TexturePacker)
// ---------------------------------------------------------------------------
export interface SZSpritesheetOpts {
  image: HTMLImageElement;
  fw?: number;      // frame width  (grid uniforme)
  fh?: number;      // frame height (grid uniforme)
  atlas?: Record<string, { x:number; y:number; w:number; h:number }>;
}

export class SZSpritesheet {
  image: HTMLImageElement;
  fw: number;
  fh: number;
  atlas?: Record<string, { x:number; y:number; w:number; h:number }>;
  private _cols: number;

  constructor(opts: SZSpritesheetOpts) {
    this.image = opts.image;
    this.fw = opts.fw ?? 32;
    this.fh = opts.fh ?? 32;
    this.atlas = opts.atlas;
    this._cols = Math.floor(this.image.width / this.fw);
  }

  // Devuelve {sx, sy, sw, sh} para drawImage dado un índice de frame
  frameRect(index: number): { sx:number; sy:number; sw:number; sh:number } {
    const col = index % this._cols;
    const row = Math.floor(index / this._cols);
    return { sx: col * this.fw, sy: row * this.fh, sw: this.fw, sh: this.fh };
  }

  // Para atlas JSON: frameRect por nombre
  namedRect(name: string): { sx:number; sy:number; sw:number; sh:number } | null {
    const r = this.atlas?.[name];
    if (!r) return null;
    return { sx: r.x, sy: r.y, sw: r.w, sh: r.h };
  }
}

// ---------------------------------------------------------------------------
// SZActor v2 — con soporte de Spritesheet + animaciones + flip
// ---------------------------------------------------------------------------
export interface SZActorOpts {
  x?: number; y?: number;
  w?: number; h?: number;
  vx?: number; vy?: number;
  color?: string;
  image?: HTMLImageElement;
  sheet?: SZSpritesheet;
  anims?: Record<string, number[]>;   // { walk: [0,1,2,1], idle: [3] }
  anim?: string;                       // animación inicial
  fps?: number;                        // velocidad de animación (frames/seg)
  alpha?: number;
  angle?: number;
  flip_x?: boolean;
  flip_y?: boolean;
}

export class SZActor {
  x: number; y: number;
  w: number; h: number;
  vx: number; vy: number;
  color: string;
  image?: HTMLImageElement;
  alpha: number;
  angle: number;
  flip_x: boolean;
  flip_y: boolean;

  // Animación
  sheet?: SZSpritesheet;
  anims: Record<string, number[]>;
  anim: string;
  fps: number;
  frame: number = 0;           // índice dentro de anims[anim]
  private _animT: number = 0;  // acumulador de tiempo
  private _ctx: CanvasRenderingContext2D;

  constructor(opts: SZActorOpts, ctx: CanvasRenderingContext2D) {
    this.x = opts.x ?? 0;
    this.y = opts.y ?? 0;
    this.w = opts.w ?? 32;
    this.h = opts.h ?? 32;
    this.vx = opts.vx ?? 0;
    this.vy = opts.vy ?? 0;
    this.color = opts.color ?? "#fff";
    this.image = opts.image;
    this.sheet = opts.sheet;
    this.anims = opts.anims ?? {};
    this.anim = opts.anim ?? Object.keys(opts.anims ?? {})[0] ?? "";
    this.fps = opts.fps ?? 10;
    this.alpha = opts.alpha ?? 1;
    this.angle = opts.angle ?? 0;
    this.flip_x = opts.flip_x ?? false;
    this.flip_y = opts.flip_y ?? false;
    this._ctx = ctx;
  }

  // Cambia animación sin reiniciarla si ya está activa
  play(name: string) {
    if (this.anim === name) return;
    this.anim = name;
    this.frame = 0;
    this._animT = 0;
  }

  // Avanza el frame de animación — llamar en update(dt)
  update(dt: number) {
    const frames = this.anims[this.anim];
    if (!frames || frames.length <= 1) return;
    this._animT += dt;
    const interval = 1 / this.fps;
    if (this._animT >= interval) {
      this._animT -= interval;
      this.frame = (this.frame + 1) % frames.length;
    }
  }

  draw() {
    const ctx = this._ctx;
    ctx.save();
    ctx.globalAlpha = this.alpha;

    // Centro para transformaciones
    const cx = this.x + this.w / 2;
    const cy = this.y + this.h / 2;
    ctx.translate(cx, cy);
    if (this.angle !== 0) ctx.rotate(this.angle);
    if (this.flip_x || this.flip_y) ctx.scale(this.flip_x ? -1 : 1, this.flip_y ? -1 : 1);
    ctx.translate(-cx, -cy);

    if (this.sheet) {
      // Spritesheet con animación
      const frames = this.anims[this.anim];
      const frameIdx = frames ? frames[this.frame % frames.length] : 0;
      const r = this.sheet.frameRect(frameIdx);
      ctx.drawImage(this.sheet.image, r.sx, r.sy, r.sw, r.sh, this.x, this.y, this.w, this.h);
    } else if (this.image) {
      // Imagen estática
      ctx.drawImage(this.image, this.x, this.y, this.w, this.h);
    } else {
      // Fallback color
      ctx.fillStyle = this.color;
      ctx.fillRect(this.x, this.y, this.w, this.h);
    }

    ctx.restore();
  }

  move_to(x: number, y: number) { this.x = x; this.y = y; }

  move_toward(tx: number, ty: number, speed: number) {
    const dx = tx - this.x, dy = ty - this.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist <= speed) { this.x = tx; this.y = ty; return; }
    this.x += (dx / dist) * speed;
    this.y += (dy / dist) * speed;
  }

  get rect() { return { x: this.x, y: this.y, w: this.w, h: this.h }; }
}

// ---------------------------------------------------------------------------
// SZAudio — Web Audio API, sin <audio> tags
// ---------------------------------------------------------------------------
export class SZAudio {
  private _ctx?: AudioContext;

  private _getCtx(): AudioContext {
    if (!this._ctx) this._ctx = new AudioContext();
    return this._ctx;
  }

  async loadAll(map: Record<string, string>): Promise<Record<string, SZSound>> {
    const out: Record<string, SZSound> = {};
    await Promise.all(Object.entries(map).map(async ([k, src]) => {
      const sound = new SZSound(this);
      await sound._load(src);
      out[k] = sound;
    }));
    return out;
  }

  // Decodifica un ArrayBuffer a AudioBuffer
  async _decode(buf: ArrayBuffer): Promise<AudioBuffer> {
    return this._getCtx().decodeAudioData(buf);
  }

  _play(buffer: AudioBuffer, opts: { volume?: number; loop?: boolean }) {
    const ctx = this._getCtx();
    // Resumir contexto si el browser lo suspendió (política autoplay)
    if (ctx.state === "suspended") ctx.resume();
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = opts.loop ?? false;
    if (opts.volume !== undefined) {
      const gain = ctx.createGain();
      gain.gain.value = opts.volume;
      src.connect(gain);
      gain.connect(ctx.destination);
    } else {
      src.connect(ctx.destination);
    }
    src.start();
    return src;
  }
}

export class SZSound {
  private _audio: SZAudio;
  private _buffer?: AudioBuffer;
  private _src?: AudioBufferSourceNode;

  constructor(audio: SZAudio) { this._audio = audio; }

  async _load(src: string) {
    // src puede ser data URI o URL relativa
    const res = await fetch(src);
    const buf = await res.arrayBuffer();
    this._buffer = await this._audio._decode(buf);
  }

  play(opts: { volume?: number; loop?: boolean } = {}) {
    if (!this._buffer) return;
    this._src = this._audio._play(this._buffer, opts);
  }

  stop() { try { this._src?.stop(); } catch {} }
}

// ---------------------------------------------------------------------------
// SZClock
// ---------------------------------------------------------------------------
class SZClock {
  private _scheduled: Array<{ fn: Function; remaining: number; repeat?: number }> = [];

  schedule(fn: Function, delay: number) {
    this._scheduled.push({ fn, remaining: delay });
  }

  // schedule_interval: llama fn cada `interval` segundos
  schedule_interval(fn: Function, interval: number) {
    this._scheduled.push({ fn, remaining: interval, repeat: interval });
  }

  unschedule(fn: Function) {
    this._scheduled = this._scheduled.filter(s => s.fn !== fn);
  }

  _tick(dt: number) {
    for (let i = this._scheduled.length - 1; i >= 0; i--) {
      const s = this._scheduled[i];
      s.remaining -= dt;
      if (s.remaining <= 0) {
        s.fn();
        if (s.repeat !== undefined) {
          s.remaining = s.repeat;
        } else {
          this._scheduled.splice(i, 1);
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function _aabb(a: SZActor, b: SZActor): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x &&
         a.y < b.y + b.h && a.y + a.h > b.y;
}

function _touchPos(e: TouchEvent, canvas: HTMLCanvasElement) {
  const r = canvas.getBoundingClientRect();
  return {
    x: (e.touches[0].clientX - r.left) * (canvas.width / r.width),
    y: (e.touches[0].clientY - r.top)  * (canvas.height / r.height)
  };
}

function _mousePos(e: MouseEvent, canvas: HTMLCanvasElement) {
  const r = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - r.left) * (canvas.width / r.width),
    y: (e.clientY - r.top)  * (canvas.height / r.height)
  };
}

function _keyAlias(code: string): string | null {
  const m: Record<string,string> = {
    ArrowLeft:"left", ArrowRight:"right", ArrowUp:"up", ArrowDown:"down",
    Space:"space", Enter:"enter", ShiftLeft:"shift", ShiftRight:"shift",
    ControlLeft:"ctrl", ControlRight:"ctrl",
  };
  return m[code] ?? null;
}

function _buildKeys(): Record<string, string> {
  const k: Record<string,string> = {
    LEFT:"ArrowLeft", RIGHT:"ArrowRight", UP:"ArrowUp", DOWN:"ArrowDown",
    SPACE:"Space", ENTER:"Enter", SHIFT:"ShiftLeft", CTRL:"ControlLeft",
  };
  "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").forEach(c => k[c] = `Key${c}`);
  return k;
}

// ---------------------------------------------------------------------------
// Exponer al global — necesario para <script> normal (sin type="module")
// Compilar con: bun build ... --format=iife --minify
// ---------------------------------------------------------------------------
(window as any).SporkZero     = SporkZero;
(window as any).SZActor       = SZActor;
(window as any).SZSpritesheet = SZSpritesheet;
(window as any).SZAudio       = SZAudio;
(window as any).SZSound       = SZSound;
