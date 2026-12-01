// spork_zero.ts — Spork + PixiJS (`import "pixi"`).
//
// No hay API propia: el .spk usa PixiJS tal cual. Todo lo exportado por PIXI está disponible como global
// (Application, Sprite, Graphics, Text, Container, Assets, Ticker…), y una llamada con mayúscula que no
// sea una función tuya sale como `new` (Application() → new Application()), igual que en el resto de Spork.
//
//   import "pixi"
//   app = Application()
//   await app.init({ width: 480, height: 320, background: "#1099bb" })
//   document.body.appendChild(app.canvas)
//   box = Graphics()
//   box.rect(-25, -25, 50, 50).fill(0xff5533)
//   box.x = 240
//   box.y = 160
//   app.stage.addChild(box)
//   app.ticker.add(-> |t| { box.rotation = box.rotation + 0.05 * t.deltaTime })
//
// compilePixi() devuelve lo mismo que compileVisual() (html, meta, errores…), así que `spork run`, `spork web`,
// spkui (--print-html) y `#@rs` (ventana wry) funcionan sin tocar nada más. Pixi va incrustado en el HTML
// (autónomo y offline, sin CDN); los assets (imágenes, fuentes) son archivos reales junto al .spk: Assets.load("player.png").
import { compile } from './spork';
import { parseMeta, type WebResult } from './core/emitter_web';
import { basename, dirname, join } from 'path';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'fs';
// @ts-ignore  — se importa como texto: queda dentro de un ejecutable `bun build --compile`
import PIXI_JS from './libs/assets/pixi.min.js' with { type: 'text' };
// @ts-ignore  — runtime Canvas2D de SporkZero (window.SporkZero, SZActor…), para `import "zero"`
import ZERO_JS from './libs/assets/SporkZero.runtime.js' with { type: 'text' };
import THREE_MODULE_JS from './libs/assets/three.module.js' with { type: 'text' };
import ZERO_GL_JS from './libs/assets/SporkZeroWebGL.runtime.js' with { type: 'text' };

export async function compilePixi(abs: string, source: string): Promise<WebResult & { nodes: any[] }> {
  const meta = parseMeta(source, basename(abs).replace(/\.spk$/, ''));
  const { code, errors, warnings } = await compile(abs);
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const safe = (js: string) => js.replace(/<\/script/gi, '<\\/script');
  // Pixi (~800 KB) no va dentro del HTML: se deja en assets/pixi.min.js junto al .spk y la página lo enlaza
  // (navegador, spkui, .wsk —spork pack recoge assets/ entero— y APK lo cogen de ahí). Solo se reescribe si cambió.
  const assetsDir = join(dirname(abs), 'assets'), pixiFile = join(assetsDir, 'pixi.min.js');
  const pixiText = PIXI_JS as unknown as string;
  if (!existsSync(pixiFile) || statSync(pixiFile).size !== Buffer.byteLength(pixiText)) {
    mkdirSync(assetsDir, { recursive: true });
    writeFileSync(pixiFile, pixiText, 'utf8');
  }
  const pref = /^[ \t]*#?[ \t]*@renderer[ \t]+["']?webgl/m.test(source) ? 'webgl' : 'webgpu';   // WebGPU si hay (Pixi cae solo a WebGL); '# @renderer webgl' lo fuerza
  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="theme-color" content="${meta.color}">
<title>${esc(meta.title)}</title>
<!--HEAD-->
<style>html,body{margin:0;height:100%;background:${meta.bgColor};overflow:hidden}canvas{display:block;width:100vw;height:100vh;object-fit:contain;touch-action:none;-webkit-tap-highlight-color:transparent;user-select:none}</style>
</head>
<body>
<script src="assets/pixi.min.js"></script>
<script>Object.assign(window, PIXI);
// Defaults baratos para móvil/WebView: WebGPU→WebGL, sin antialias, resolución limitada, canvas escalado por CSS.
PIXI.AbstractRenderer.defaultOptions.preference = '${pref}';
PIXI.AbstractRenderer.defaultOptions.antialias = false;
PIXI.AbstractRenderer.defaultOptions.resolution = /Android/i.test(navigator.userAgent) ? 1.5 : Math.min(window.devicePixelRatio || 1, 2);
PIXI.AbstractRenderer.defaultOptions.autoDensity = false;</script>
<script type="module">
${safe(code)}
</script>
</body>
</html>
`;
  return { html, backend: null, meta, errors, warnings, nodes: [] };
}


/** Ajustes mínimos de sintaxis clásica de SporkZero antes de compilar: `Actor { … }` → `Actor({ … })`, `keys.X` → `_zkeys.X` */
function zeroXform(src: string): string {
  let out = '', i = 0;
  const re = /\b(Actor|Spritesheet)[ \t]*\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const open = m.index + m[0].length - 1;
    let d = 0, j = open, q = '';
    for (; j < src.length; j++) {
      const c = src[j];
      if (q) { if (c === '\\') j++; else if (c === q) q = ''; continue; }
      if (c === '"' || c === "'") q = c; else if (c === '{') d++; else if (c === '}' && --d === 0) break;
    }
    out += src.slice(i, m.index) + m[1] + '(' + src.slice(open, j + 1) + ')';
    i = j + 1; re.lastIndex = i;
  }
  out += src.slice(i);
  return out.replace(/\bkeys\./g, '_zkeys.');
}

// ── import "zero": API clásica de SporkZero (Actor, fill_rect, text, keyboard, clock, update/draw…) sobre el runtime Canvas2D ──
// El runtime va en assets/SporkZero.runtime.js (junto al .spk, como pixi.min.js); la capa de funciones globales y el enganche de
// update/draw/on_key_down/on_touch… se generan aquí. WIDTH/HEIGHT/TITLE/BG se leen del propio .spk (asignaciones de cabecera).
export async function compileZero(abs: string, source: string): Promise<WebResult & { nodes: any[] }> {
  const meta = parseMeta(source, basename(abs).replace(/\.spk$/, ''));
  const { code, errors, warnings, lineMap } = await compile(abs, zeroXform);
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const safe = (js: string) => js.replace(/<\/script/gi, '<\\/script');
  const gl = /^[ \t]*#?[ \t]*@mode[ \t]+["']?webgl/m.test(source);   // `# @mode "webgl"` → renderer WebGL2 (misma API)
  const rtName = gl ? 'SporkZeroWebGL.runtime.js' : 'SporkZero.runtime.js', cls = gl ? 'SporkZeroWebGL' : 'SporkZero';
  const assetsDir = join(dirname(abs), 'assets'), rtFile = join(assetsDir, rtName);
  const rtText = (gl ? ZERO_GL_JS : ZERO_JS) as unknown as string;
  if (!existsSync(rtFile) || readFileSync(rtFile, 'utf8') !== rtText) { mkdirSync(assetsDir, { recursive: true }); writeFileSync(rtFile, rtText, 'utf8'); }
  const stripped = source.replace(/^[ \t]*#.*$/gm, '');
  const PRE = '(?:(?:val|var|let(?:[ \\t]+mut)?)[ \\t]+)?';   // `val WIDTH = 800`, `var BG = "…"`, `let mut …` también valen
  const num = (k: string, d: number) => { const m = stripped.match(new RegExp('^[ \\t]*' + PRE + k + '[ \\t]*=[ \\t]*(-?\\d+(?:\\.\\d+)?)[ \\t]*$', 'm')); return m ? +m[1] : d; };
  const w = num('WIDTH', 480), h = num('HEIGHT', 320), fps = num('TARGET_FPS', 0);
  const tm = stripped.match(new RegExp('^[ \\t]*' + PRE + 'TITLE[ \\t]*=[ \\t]*("(?:[^"\\\\]|\\\\.)*")', 'm')), title = tm ? tm[1] : JSON.stringify(meta.title);
  const bm = stripped.match(new RegExp('^[ \\t]*' + PRE + 'BG[ \\t]*=[ \\t]*(\\([^)\\n]*\\)|"[^"\\n]*")', 'm'));
  const bg = bm ? (bm[1].startsWith('(') ? '[' + bm[1].slice(1, -1) + ']' : bm[1]) : '"#000000"';
  const has = (n: string) => new RegExp('^[ \\t]*def[ \\t]+' + n + '\\b', 'm').test(stripped);
  const hooks: [string, string][] = [['update', 'update'], ['draw', 'draw'], ['on_key_down', 'key_down'], ['on_key_up', 'key_up'], ['on_touch', 'touch'], ['on_touch_move', 'touch_move'], ['on_collide', 'collide']];
  const bind = hooks.filter(([fn]) => has(fn)).map(([fn, ev]) => `_SZ.on(${JSON.stringify(ev)}, ${fn});`).join('\n');
  const defs = ['WIDTH', 'HEIGHT', 'TITLE', 'BG', 'TARGET_FPS'].filter(k => !new RegExp('^[ \\t]*' + PRE + k + '[ \\t]*=', 'm').test(stripped));
  const dflt = (k: string) => k === 'WIDTH' ? w : k === 'HEIGHT' ? h : k === 'TITLE' ? title : k === 'TARGET_FPS' ? (fps || 60) : bg;
  const glue = `const _SZ = new ${cls}({ w:${w}, h:${h}, bg:${bg}, title:${title}${fps ? ', fps:' + fps : ''} });
${defs.map(k => `var ${k} = ${dflt(k)};`).join(' ')}
var PI = Math.PI;
function random(a, b) { return a === undefined ? Math.random() : Math.random() * (b - a) + a; }
function sin(n){return Math.sin(n)} function cos(n){return Math.cos(n)} function tan(n){return Math.tan(n)} function sqrt(n){return Math.sqrt(n)} function abs(n){return Math.abs(n)} function floor(n){return Math.floor(n)} function ceil(n){return Math.ceil(n)} function round(n){return Math.round(n)} function pow(a,b){return Math.pow(a,b)} function atan2(y,x){return Math.atan2(y,x)} function min(a,b){return Math.min(a,b)} function max(a,b){return Math.max(a,b)} function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
for (const [k, f] of [['add', function(x) { this.push(x); return this; }], ['remove', function(x) { const i = this.indexOf(x); if (i >= 0) this.splice(i, 1); return this; }]]) if (!Array.prototype[k]) Object.defineProperty(Array.prototype, k, { value: f, writable: true, configurable: true });
function Actor(o) { return _SZ.Actor(o); } function Spritesheet(o) { return _SZ.Spritesheet(o); } const text = (s, o) => _SZ.text(s, o);
const fill_rect = (x,y,w,h,o) => _SZ.fill_rect(x,y,w,h,o), fill_circle = (x,y,r,o) => _SZ.fill_circle(x,y,r,o), stroke_circle = (x,y,r,o) => _SZ.stroke_circle(x,y,r,o);
const fill_poly = (xs,ys,o) => _SZ.fill_poly(xs,ys,o), stroke_poly = (xs,ys,o) => _SZ.stroke_poly(xs,ys,o), stroke_rect = (x,y,w,h,o) => _SZ.stroke_rect(x,y,w,h,o);
const draw_line = (x1,y1,x2,y2,o) => _SZ.draw_line(x1,y1,x2,y2,o), fill_ellipse = (x,y,rx,ry,o) => _SZ.fill_ellipse(x,y,rx,ry,o), stroke_ellipse = (x,y,rx,ry,o) => _SZ.stroke_ellipse(x,y,rx,ry,o);
const spawn = (a,o) => _SZ.spawn(a,o), kill = a => _SZ.kill(a), watch_collide = (a,b) => _SZ.watch_collide(a,b), on = (ev,fn) => _SZ.on(ev,fn), camera = (dx,dy,fn) => _SZ.camera(dx,dy,fn);
function chocan(a,b) { return a.x<b.x+b.w && a.x+a.w>b.x && a.y<b.y+b.h && a.y+a.h>b.y; }
const keyboard = _SZ.keyboard, _zkeys = _SZ.keys, clock = _SZ.clock;
window._spkAudioInit = window._spkAudioInit || function() { var AC = window.AudioContext || window.webkitAudioContext; return AC ? new AC() : null; };
if (!_SZ.mouse) _SZ.mouse = { x:0, y:0, left:false, left_pressed:false, left_released:false, right:false, right_pressed:false, right_released:false };
const mouse = _SZ.mouse;
function transform() { var a = [].slice.call(arguments), fn = a.pop(); return _SZ.transform(a[0], a[1], a[2], a[3], fn); }
const push_transform = (x,y,a,s) => _SZ.push_transform(x,y,a,s), pop_transform = () => _SZ.pop_transform(), draw_image = (img,x,y,o) => _SZ.draw_image(img,x,y,o);
var _zaud = null, _zmute = false;
function _zctx() { if (!_zaud) { var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; _zaud = new AC(); } if (_zaud.state === 'suspended') _zaud.resume(); return _zaud; }
['keydown','mousedown','touchstart'].forEach(function(ev) { window.addEventListener(ev, function() { _zctx(); }, { passive: true }); });
function sound_mute(m) { _zmute = m === undefined ? !_zmute : !!m; return _zmute; }
function beep(freq, dur, type, vol, slide) {
  var c = _zctx(); if (!c || _zmute) return;
  freq = freq || 440; dur = dur || 0.1; vol = vol === undefined ? 0.2 : vol;
  var t = c.currentTime, o = c.createOscillator(), g = c.createGain();
  o.type = type || 'square'; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol, f0, f1) {
  var c = _zctx(); if (!c || _zmute) return;
  dur = dur || 0.2; vol = vol === undefined ? 0.3 : vol; f0 = f0 || 1200; f1 = f1 || 60;
  var n = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
  for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  var t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = b; f.type = 'lowpass'; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(c.destination); s.start(t);
}`;
  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>${esc(meta.title)}</title>
<!--HEAD-->
<style>*{margin:0;padding:0;box-sizing:border-box}html,body{width:100%;height:100%;overflow:hidden;background:#000;touch-action:none}</style>
</head>
<body tabindex="-1" autofocus>
<script>
(function(){var _dpr=Math.min(window.devicePixelRatio||1,/Mobi|Android/i.test(navigator.userAgent)?1:2);Object.defineProperty(window,'devicePixelRatio',{get:function(){return _dpr;},configurable:true});
var _o=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,o){if(t==='2d')o=Object.assign({alpha:false,desynchronized:true},o||{});return _o.call(this,t,o);};
function g(){try{window.focus();document.body.focus();var c=document.querySelector('canvas');if(c){c.setAttribute('tabindex','-1');c.focus();}}catch(e){}}
g();[50,150,300,600].forEach(function(ms){setTimeout(g,ms);});window.addEventListener('load',g);document.addEventListener('mousedown',g);document.addEventListener('click',g);})();
</script>
<script>
window.__SPKMAP=/*__SPKMAP__*/null;
(function(){var box=null,seen={};function show(m){if(seen[m]||Object.keys(seen).length>4)return;seen[m]=1;
if(!box){box=document.createElement('pre');box.title='clic para cerrar';box.style.cssText='position:fixed;left:0;right:0;top:0;max-height:45%;overflow:auto;margin:0;padding:8px 12px;z-index:99999;background:rgba(120,0,0,.93);color:#fff;font:13px/1.4 Consolas,monospace;white-space:pre-wrap;cursor:pointer';box.onclick=function(){box.remove();box=null;seen={};};document.body.appendChild(box);}
box.textContent+=(box.textContent?'\\n':'')+'\u26A0 '+m;}
function pos(n){var m=window.__SPKMAP;if(!n)return '';if(m&&n>=m.s){var c=n-m.s+1,k;for(k=c;k>0&&k>c-80;k--){if(m.m[k]){return '  (línea '+m.m[k]+' de tu .spk)';}}}return '  (línea JS '+n+')';}
window.addEventListener('error',function(e){show((e.message||'error')+pos(e.lineno));});
window.addEventListener('unhandledrejection',function(e){show('promesa rechazada: '+((e.reason&&e.reason.message)||e.reason));});})();
</script>
<script src="assets/${rtName}"></script>
<script>
${safe(glue)}
${safe(code)}
${bind}
_SZ.start();
</script>
</body>
</html>
`;
  const _cs = html.indexOf(safe(code)), _start = _cs < 0 ? 0 : html.slice(0, _cs).split('\n').length;
  const _m: Record<number, number> = {}; for (const [jsl, sl] of lineMap) _m[jsl] = sl;
  const html2 = _cs < 0 ? html : html.replace('/*__SPKMAP__*/null', JSON.stringify({ s: _start, m: _m }));
  return { html: html2, backend: null, meta, errors, warnings, nodes: [] };
}


// ── `# @mode "three"`: Three.js r170 local (libs/assets/three.module.js → IIFE clásico en assets/three.r170.js, sin CDN ni módulos ES) ──
// El .spk define setup() / draw(dt) / onResize(); constructores THREE disponibles como globals (Mesh(), Vector3()…, con `new` implícito).
const THREE_CTORS = ['Mesh','Group','Points','Line','LineSegments','Sprite','InstancedMesh','BoxGeometry','SphereGeometry','PlaneGeometry','CylinderGeometry','ConeGeometry','TorusGeometry','TorusKnotGeometry','RingGeometry','CircleGeometry','DodecahedronGeometry','IcosahedronGeometry','OctahedronGeometry','TetrahedronGeometry','BufferGeometry','EdgesGeometry','WireframeGeometry','MeshBasicMaterial','MeshStandardMaterial','MeshPhongMaterial','MeshLambertMaterial','MeshNormalMaterial','MeshDepthMaterial','MeshToonMaterial','LineBasicMaterial','PointsMaterial','SpriteMaterial','AmbientLight','DirectionalLight','PointLight','SpotLight','HemisphereLight','PerspectiveCamera','OrthographicCamera','Vector2','Vector3','Vector4','Quaternion','Euler','Matrix3','Matrix4','Color','Fog','FogExp2','TextureLoader','CubeTextureLoader','DataTexture','CanvasTexture','Raycaster','Clock','AnimationMixer','Scene','Object3D','BufferAttribute','Float32BufferAttribute','MathUtils','DoubleSide','BackSide','FrontSide','RepeatWrapping','NearestFilter','LinearFilter','AdditiveBlending'];

function threeClassic(): string {
  const src = THREE_MODULE_JS as unknown as string;
  const i = src.lastIndexOf('export {');
  const names = src.slice(i + 8, src.lastIndexOf('}')).split(',').map(s => s.trim()).filter(Boolean);
  const map = names.map(n => { const m = n.match(/^(\w+)\s+as\s+(\w+)$/); return m ? `${m[2]}:${m[1]}` : n; }).join(',');
  return `(function(){\n${src.slice(0, i)}\nwindow.THREE={${map}};\n})();\n`;
}

export function isThreeMode(src: string): boolean { return /^[ \t]*#?[ \t]*@mode[ \t]+["']?three/m.test(src); }

export async function compileThreeZero(abs: string, source: string): Promise<WebResult & { nodes: any[] }> {
  const meta = parseMeta(source, basename(abs).replace(/\.spk$/, ''));
  const { code, errors, warnings } = await compile(abs, zeroXform);
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const safe = (js: string) => js.replace(/<\/script/gi, '<\\/script');
  const assetsDir = join(dirname(abs), 'assets'), f = join(assetsDir, 'three.r170.js');
  const text = threeClassic();
  if (!existsSync(f) || readFileSync(f, 'utf8') !== text) { mkdirSync(assetsDir, { recursive: true }); writeFileSync(f, text, 'utf8'); }
  const stripped = source.replace(/^[ \t]*#.*$/gm, '');
  const tm = stripped.match(/^[ \t]*TITLE[ \t]*=[ \t]*("(?:[^"\\]|\\.)*")/m);
  const title = tm ? JSON.parse(tm[1]) : meta.title;
  const boot = `(function() {
  var _exp = ${JSON.stringify(THREE_CTORS)};
  for (var i = 0; i < _exp.length; i++) if (THREE[_exp[i]] !== undefined) window[_exp[i]] = THREE[_exp[i]];
  window.on = function(ev, fn) { window.addEventListener(ev, fn); };
  window.random = function(a, b) { return a === undefined ? Math.random() : Math.random() * (b - a) + a; };
  window.sin = Math.sin; window.cos = Math.cos; window.tan = Math.tan; window.sqrt = Math.sqrt; window.abs = Math.abs;
  window.floor = Math.floor; window.ceil = Math.ceil; window.round = Math.round; window.pow = Math.pow; window.atan2 = Math.atan2;
  window.min = Math.min; window.max = Math.max; window.PI = Math.PI;
  window._spkAudioInit = window._spkAudioInit || function() { var AC = window.AudioContext || window.webkitAudioContext; return AC ? new AC() : null; };
  window.__initThree = function() {
    var app = document.getElementById('app') || document.body;
    window.scene = new THREE.Scene(); window.clock = new THREE.Clock();
    window.camera = new THREE.PerspectiveCamera(75, (app.clientWidth || innerWidth) / (app.clientHeight || innerHeight), 0.01, 1000);
    window.renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(app.clientWidth || innerWidth, app.clientHeight || innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 1);
    renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;';
    app.appendChild(renderer.domElement);
    if (typeof window.setup === 'function') window.setup();
    window.addEventListener('resize', function() {
      var w = app.clientWidth || innerWidth, h = app.clientHeight || innerHeight;
      camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h);
      if (typeof window.onResize === 'function') window.onResize();
    });
    (function animate() { requestAnimationFrame(animate); if (typeof window.draw === 'function') window.draw(clock.getDelta()); renderer.render(scene, camera); })();
  };
  setTimeout(function t() { if (innerWidth > 0 && innerHeight > 0) window.__initThree(); else setTimeout(t, 50); }, 0);
})();`;
  const hook = (n: string) => new RegExp('^[ \\t]*(?:async[ \\t]+)?function[ \\t]+' + n + '\\b', 'm').test(code) ? `window.${n} = ${n};` : '';
  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no">
<title>${esc(title)}</title>
<!--HEAD-->
<style>*{margin:0;padding:0;box-sizing:border-box}html,body{width:100%;height:100%;overflow:hidden;background:#000;touch-action:none}canvas{display:block}</style>
</head>
<body tabindex="-1" autofocus>
<script src="assets/three.r170.js"></script>
<script>
${safe(boot)}
${safe(code)}
${hook('setup')} ${hook('draw')} ${hook('onResize')}
</script>
</body>
</html>
`;
  return { html, backend: null, meta, errors, warnings, nodes: [] };
}
