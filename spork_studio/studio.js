// studio.js — Spork Studio: diseñador de formularios (cuadrícula, estilo VB) + Preview real compilada + editor + ejecutar.
// Backend (spkui_bridge.js): apiListFiles, apiReadFile, apiSave, apiNewProject, apiPreview, openFileNative, _call, onFsChange.
const $ = s => document.querySelector(s);
const E = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const Q = s => String(s ?? '').replace(/"/g, "'").replace(/\s*\n\s*/g, ' ');   // texto seguro dentro de "..."
const snap = n => Math.round(n / 8) * 8;
const ext = n => (n.split('.').pop() || '').toLowerCase();
const isGui = c => /^\s*import\s+["'](gui|web|spkui)["']/m.test(c || '') || /^\s*app\s+["']/m.test(c || '');
const IMG = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'bmp', 'svg', 'avif']);
const BIN = new Set(['exe', 'dll', 'zip', 'wsk', 'wax', 'apk', 'wasm', 'pdf', 'mp3', 'mp4', 'woff', 'woff2', 'ttf', 'lock', 'db', 'sqlite']);

// ── Catálogo de controles ───────────────────────────────────────────
// [icono, nombre, ancho, alto, valores por defecto, propiedades propias, 0 = sin estilo común]
// tipos de propiedad: text · multi · num · color · bool · [opciones]
const ST = [['color', 'ForeColor', 'color'], ['bg', 'BackColor', 'color'], ['size', 'FontSize', 'num'], ['bold', 'Bold', 'bool'], ['align', 'Align', ['', 'left', 'center', 'right']],
  ['radius', 'Radius', 'num'], ['bw', 'BorderWidth', 'num'], ['bc', 'BorderColor', 'color'], ['opacity', 'Opacity %', 'num']];
const TXT = [['text', 'Caption', 'text']], MULTI = [['text', 'Caption', 'multi']], BIND = ['bind', 'Variable', 'text'];
const GAPP = ['gap', 'Gap px', 'num'], PADP = ['pad', 'Padding px', 'num'];
const JUSTP = ['justify', 'Justify', ['', 'start', 'center', 'end', 'between']], ITEMP = ['items', 'Align', ['', 'start', 'center', 'end', 'stretch']];
const T = {
  row:      ['⇄',  'Row',       200, 56,  { wrap: '1' }, [GAPP, PADP, JUSTP, ITEMP, ['wrap', 'Wrap', 'bool']]],
  col:      ['⇅',  'Column',    200, 80,  {}, [GAPP, PADP, JUSTP, ITEMP]],
  grid:     ['⊞',  'Grid',      200, 80,  { cols: '2' }, [['cols', 'Columns', 'num'], GAPP, PADP]],
  shell:    ['◫',  'App (estructura)', 200, 120, {}, []],
  bar:      ['▬',  'Barra superior', 100, 48, {}, [PADP, GAPP]],
  status:   ['▁',  'Barra de estado', 100, 24, {}, [PADP, GAPP]],
  tabbar:   ['▭',  'Barra inferior', 100, 56, {}, [PADP, GAPP]],
  side:     ['▮',  'Lateral',   100, 100, { width: '220', pad: '12', gap: '4' }, [['width', 'Width px', 'num'], PADP, GAPP]],
  main:     ['▭',  'Contenido', 100, 100, { pad: '20', gap: '16' }, [PADP, GAPP]],
  label:    ['A',  'Label',     100, 24,  { text: 'Label1' }, [...TXT, BIND, ['init', 'Valor inicial', 'text']]],
  h1:       ['H1', 'Heading 1', 220, 40,  { text: 'Título' }, TXT],
  h2:       ['H2', 'Heading 2', 200, 34,  { text: 'Subtítulo' }, TXT],
  h3:       ['H3', 'Heading 3', 180, 28,  { text: 'Encabezado' }, TXT],
  p:        ['¶',  'Párrafo',   220, 48,  { text: 'Texto del párrafo.' }, MULTI],
  link:     ['🔗', 'Link',      120, 24,  { text: 'Enlace', href: '#' }, [...TXT, ['href', 'URL', 'text'], ['target', 'Target', ['_self', '_blank']]]],
  button:   ['▭',  'Button',    112, 40,  { text: 'Button', variant: 'filled' }, [...TXT, ['variant', 'Variant', ['filled', 'outlined', 'text', 'danger']], ['onClick', 'Click', 'text']]],
  input:    ['▤',  'TextBox',   160, 40,  { placeholder: 'Escribe...', type: 'text' }, [['label', 'Label', 'text'], ['lalign', 'Etiqueta', ['left', 'center', 'right']], ['placeholder', 'Placeholder', 'text'], ['type', 'InputType', ['text', 'password', 'email', 'tel', 'url', 'search']], BIND]],
  textarea: ['☰',  'Memo',      200, 80,  { placeholder: 'Escribe...' }, [['placeholder', 'Placeholder', 'text'], BIND]],
  select:   ['▾',  'ComboBox',  160, 40,  { options: 'Opción 1,Opción 2' }, [['options', 'List (csv)', 'multi'], BIND]],
  check:    ['☑',  'CheckBox',  140, 24,  { text: 'CheckBox1' }, [...TXT, ['checked', 'Checked', 'bool'], BIND]],
  radio:    ['◉',  'Radio',     140, 24,  { text: 'Opción 1', name: 'grupo1' }, [...TXT, ['name', 'GroupName', 'text'], ['checked', 'Checked', 'bool']]],
  switch:   ['⏻',  'Switch',    140, 32,  { text: 'Switch1' }, [...TXT, ['checked', 'Checked', 'bool'], BIND]],
  range:    ['⇔',  'Slider',    180, 32,  { min: '0', max: '100', value: '50', step: '1' }, [['min', 'Min', 'num'], ['max', 'Max', 'num'], ['value', 'Value', 'num'], ['step', 'Step', 'num'], BIND]],
  number:   ['№',  'Numeric',   120, 40,  { min: '0', max: '100', value: '0', step: '1' }, [['min', 'Min', 'num'], ['max', 'Max', 'num'], ['value', 'Value', 'num'], ['step', 'Step', 'num'], BIND]],
  color:    ['🎨', 'Color',     64,  40,  { value: '#6200ee' }, [['value', 'Color', 'color'], BIND], 0],
  date:     ['📅', 'Date',      160, 40,  { value: '' }, [['value', 'Value', 'text'], BIND]],
  card:     ['▢',  'Card',      200, 120, { bg: '#ffffff', radius: '16', bw: '1', bc: '#e5e5ea' }, []],
  frame:    ['▣',  'Frame',     200, 152, { text: 'Grupo1', bw: '1', bc: '#cccccc', radius: '8' }, TXT],
  hr:       ['─',  'Line',      200, 8,   { bc: '#cccccc', bw: '1' }, [['bc', 'Color', 'color'], ['bw', 'Grosor', 'num']], 0],
  list:     ['≣',  'ListBox',   160, 104, { options: 'Uno,Dos,Tres', bw: '1', bc: '#cccccc', radius: '6' }, [['options', 'List (csv)', 'multi']]],
  table:    ['▦',  'Table',     264, 112, { cols: 'Col1,Col2,Col3', rows: 'A,B,C|1,2,3' }, [['cols', 'Columns (csv)', 'text'], ['rows', 'Rows (| y ,)', 'multi']]],
  progress: ['▰',  'Progress',  200, 16,  { value: '60' }, [['value', 'Value %', 'num'], ['bar', 'BarColor', 'color']], 0],
  spinner:  ['◌',  'Spinner',   32,  32,  {}, [], 0],
  img:      ['🖼', 'Image',     152, 104, { src: '', alt: 'Imagen', fit: 'cover' }, [['src', 'Picture', 'text'], ['alt', 'ToolTip', 'text'], ['fit', 'Fit', ['cover', 'contain', 'fill']]]],
  video:    ['🎬', 'Video',     240, 136, { src: '', controls: '1' }, [['src', 'Source', 'text'], ['poster', 'Poster', 'text'], ['controls', 'Controls', 'bool'], ['loop', 'Loop', 'bool'], ['autoplay', 'Autoplay', 'bool'], ['muted', 'Muted', 'bool']], 0],
  audio:    ['🔊', 'Audio',     240, 40,  { src: '', controls: '1' }, [['src', 'Source', 'text'], ['controls', 'Controls', 'bool'], ['loop', 'Loop', 'bool'], ['autoplay', 'Autoplay', 'bool']], 0],
  avatar:   ['👤', 'Avatar',    48,  48,  { src: '', alt: 'Avatar' }, [['src', 'Picture', 'text'], ['alt', 'ToolTip', 'text']], 0],
  chart:    ['📈', 'Chart',     300, 160, { type: 'line', label: '', xs: '[]', ys: '[]', title: '', xlabel: '', ylabel: '', width: '' }, [['type', 'Type', 'text'], ['label', 'Label', 'text'], ['title', 'Title', 'text'], ['xlabel', 'X label', 'text'], ['ylabel', 'Y label', 'text'], ['xs', 'X values', 'multi'], ['ys', 'Y values', 'multi'], ['width', 'Width px', 'num']], 0],
  canvas:   ['🖌', 'Canvas',    240, 160, { bg: '#f0f0f0' }, []],
  raw:      ['{ }', 'Código / HTML', 240, 60, { kind: 'html', src: '' }, [['kind', 'Tipo', ['html', 'js', 'ts', 'css', 'stmt']], ['@split', 'Dividir', 'split'], ['src', 'Código', 'multi']], 0],
  badge:    ['●',  'Badge',     72,  24,  { text: 'Badge' }, TXT],
  chip:     ['⬭',  'Chip',      96,  32,  { text: 'Chip' }, TXT],
  alert:    ['⚠',  'Alert',     264, 48,  { text: 'Mensaje de alerta', variant: '' }, [...TXT, ['variant', 'Variant', ['', 'success', 'warning', 'error']]]],
  details:  ['▸',  'Details',   224, 64,  { text: 'Resumen', content: 'Contenido expandible' }, [['text', 'Summary', 'text'], ['content', 'Content', 'multi']]],
};
const GROUPS = { Texto: ['label', 'h1', 'h2', 'h3', 'p', 'link'], Interacción: ['button', 'input', 'textarea', 'select', 'check', 'radio', 'switch', 'range', 'number', 'color', 'date'],
  Plantillas: ['tpl:n-counter', 'tpl:n-form', 'tpl:n-panel', 'tpl:n-cards', 'tpl:n-login', 'tpl:n-page', 'tpl:n-two', 'tpl:n-settings'], Layout: ['row', 'col', 'grid', 'card', 'bar', 'status', 'frame', 'hr'], Datos: ['list', 'table', 'progress', 'spinner'], Media: ['img', 'video', 'audio', 'avatar', 'canvas', 'chart'], Estado: ['badge', 'chip', 'alert', 'details'], Avanzado: ['raw'] };
const keys = t => [...T[t][5], ...(T[t][6] === 0 ? [] : ST.filter(s => !T[t][5].some(k => k[0] === s[0])))];
const SNIP = { print: 'print("Hola, mundo!")', 'if/else': 'x = 10\nif x > 5 {\n  print("mayor")\n} else {\n  print("menor")\n}', 'for in': 'for i in 0..10 {\n  print(i)\n}', def: 'def saludar(nombre) {\n  print("Hola, #{nombre}!")\n}\nsaludar("Spork")', array: 'nums = [1,2,3]\nprint(size(nums))', 'try/except': 'try {\n  x = 10 / 0\n} except e {\n  print("Error:", e)\n}' };

const S = { projects: [], cache: {}, dirty: new Set(), open: new Set(), active: '', code: '', tab: 'design', mode: 'visual',
  form: { title: 'Form1', w: 390, h: 350, color: '#6200ee', state: '', layout: 'flow' }, ctl: [], sel: null, managed: false, tool: null };
// Registro de diagnóstico: workspace/_logs/<instancia>.log (una por ventana abierta) — qué lee, qué guarda y cuándo.
const INST = Date.now().toString(36), LOGL = []; let logTm = 0;
const sig = c => { c = String(c ?? ''); let h = 0; for (let i = 0; i < c.length; i++) h = (h * 31 + c.charCodeAt(i)) | 0; return c.length + 'B#' + (h >>> 0).toString(16) + ' txt=' + [...c.matchAll(/^\s*button "([^"]*)"/gm)].map(m => m[1]).join('|'); };
const logEv = m => { LOGL.push(new Date().toISOString().slice(11, 23) + ' ' + m); if (LOGL.length > 400) LOGL.shift(); clearTimeout(logTm); logTm = setTimeout(() => { try { apiSave('_logs/' + INST + '.log', LOGL.join('\n') + '\n'); } catch (e) { } }, 700); };
addEventListener('error', e => logEv('JS-ERROR ' + e.message));
setInterval(async () => {   // ¿cambió el archivo activo en disco sin que lo escribiera esta ventana?
  const n = S.active; if (!n || !S.lastDisk || !(n in S.lastDisk) || S.loading || __autoBusy) return;
  try {
    const d = (await apiReadFile(n)).content;
    if (d !== S.lastDisk[n]) {
      const antes = S.lastDisk[n]; logEv('DISCO CAMBIÓ POR FUERA ' + n + ' antes=' + sig(antes) + ' ahora=' + sig(d)); S.lastDisk[n] = d;
      try { syncCode(); } catch (e) { }
      if (n !== S.active || S.loading) return;
      if (S.code === antes) {   // el editor no tiene cambios propios (aunque figure como modificado): se recarga lo que hay en disco
        S.dirty.delete(n); delete S.cache[n]; await openFile(n); status('Recargado: «' + n + '» cambió fuera del IDE · ' + new Date().toLocaleTimeString());
      } else status('«' + n + '» cambió fuera del IDE y tienes cambios sin guardar: guardar los pisaría (cierra la pestaña sin guardar para recargarlo)', true);
    }
  } catch (e) { }
}, 1500);
addEventListener('blur', () => logEv('ventana pierde foco'));
addEventListener('focus', () => logEv('ventana gana foco'));
logEv('INSTANCIA ' + INST + ' arrancada');
const status = (m, err) => { const s = $('#st'); s.textContent = m; s.className = err ? 'e' : ''; };
const clamp8 = n => Math.max(8, Math.min(40, Math.round(n)));
async function openUrl(u) {
  try { const r = await _call('openurl', { url: u }, 10000); if (r && r.ok) return; } catch (e) { }
  try { window.open(u, '_blank'); } catch (e) { }
}
// Diálogo "Acerca de Spork Studio" con créditos y enlaces.
function showAbout() {
  document.getElementById('about-dlg')?.remove();
  const ov = document.createElement('div'); ov.id = 'about-dlg';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:flex;align-items:center;justify-content:center';
  const bx = document.createElement('div');
  bx.style.cssText = 'background:var(--bg2);color:var(--tx);border:1px solid var(--bd);border-radius:12px;padding:24px 32px;min-width:320px;text-align:center;font:14px system-ui,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.5)';
  bx.innerHTML = '<div style="font-size:20px;font-weight:600">Spork Studio 3.0</div>'
    + '<div style="color:var(--tx2);margin:6px 0 14px">Hecho con Spork sobre spkui</div>'
    + '<div style="margin-bottom:10px">by <b>@uno_u_dos</b></div>'
    + '<div style="display:flex;gap:16px;justify-content:center;margin-bottom:18px">'
    + '<a href="#" data-u="https://x.com/uno_u_dos" style="color:#9ecbff;text-decoration:underline;font-weight:600">X / Twitter</a>'
    + '<a href="#" data-u="https://github.com/unoudos" style="color:#9ecbff;text-decoration:underline;font-weight:600">GitHub</a></div>'
    + '<button style="background:var(--bg3);color:var(--tx);border:1px solid var(--bd);border-radius:6px;padding:6px 18px;cursor:pointer">Cerrar</button>';
  bx.querySelectorAll('a').forEach(a => a.onclick = e => { e.preventDefault(); openUrl(a.dataset.u); });
  bx.querySelector('button').onclick = () => ov.remove();
  ov.onclick = e => { if (e.target === ov) ov.remove(); };
  ov.appendChild(bx); document.body.appendChild(ov);
}
// Escribe una línea en la salida; las URL (http/https) se vuelven enlaces clicables (clic normal o Ctrl+clic).
const out = (t, c = '') => {
  const o = $('#out'); const d = document.createElement('div'); d.className = c;
  const re = /https?:\/\/[^\s"'<>)\]]+|[\w.\-\/\\]+\.spk:\d+(?::\d+)?/g; let last = 0, m;
  while ((m = re.exec(t))) {
    if (m.index > last) d.appendChild(document.createTextNode(t.slice(last, m.index)));
    const u = m[0], a = document.createElement('a');
    a.textContent = u; a.className = 'lnk';
    if (/^https?:/.test(u)) { a.href = u; a.title = 'Abrir en el navegador'; a.onclick = e => { e.preventDefault(); openUrl(u); }; }
    else {   // archivo.spk:línea (errores de rustc/kotlinc traducidos por spork) → abre el archivo en esa línea
      const [, f, ln] = /^(.*\.spk):(\d+)/.exec(u), b = f.split(/[\\\/]/).pop();
      const target = (S.active && S.active.split('/').pop() === b) ? S.active : ((S.projects || []).flatMap(pr => pr.files || []).find(x => String(x).split('/').pop() === b) || null);
      a.title = target ? 'Ir a la línea ' + ln : 'Archivo no abierto en el proyecto';
      a.href = '#'; a.onclick = e => { e.preventDefault(); if (target && window.spkOpenAt) window.spkOpenAt(target, +ln); };
    }
    d.appendChild(a); last = m.index + u.length;
  }
  if (last < t.length) d.appendChild(document.createTextNode(t.slice(last)));
  if (/wasmc?\{\}(\/wasmc?\{\})? dentro de la app ya no se compila/.test(t)) {
    const b = document.createElement('button'); b.className = 'b'; b.textContent = 'Convertir a #@wasm-spk'; b.style.marginLeft = '10px';
    b.onclick = () => convertWasmBlock(); d.appendChild(b);
  }
  o.appendChild(d); o.scrollTop = 1e9; if (c === 'e' && typeof outTab === 'function') outTab('out'); try { if (window.spkOutHook) spkOutHook(t, c); } catch (e) { }
};
const mark = () => { const d = S.dirty.has(S.active); document.title = (d ? '● ' : '') + 'Spork Studio'; const b = document.getElementById('bSaveD'); if (b) b.classList.toggle('dirty', d); };

// ── Estilo común, vista del control y código .spk ───────────────────
const num = v => v !== undefined && v !== '' && !isNaN(+v);
function inl(p) {
  const s = [];
  if (p.color) s.push('color:' + p.color);
  if (p.bg) s.push('background:' + p.bg);
  if (num(p.size)) s.push('font-size:' + p.size + 'px');
  if (+p.bold) s.push('font-weight:700');
  if (p.align) s.push('text-align:' + p.align);
  if (num(p.radius)) s.push('border-radius:' + p.radius + 'px');
  if (num(p.bw) ? +p.bw : !!p.bc) s.push(`border:${num(p.bw) ? p.bw : 1}px solid ${p.bc || '#cccccc'}`);   // con solo BorderColor, el borde sale de 1px
  if (num(p.opacity)) s.push('opacity:' + (+p.opacity / 100));
  return s.join(';');
}
const csv = s => String(s || '').split(',').map(x => x.trim());

// ── Gráfico en el diseñador: dibuja de verdad bar / line / pie con los datos del control ──
const CH_COL = ['#8fbcff', '#ffb3c1', '#ffd88a', '#9be3b5', '#c9b3ff', '#ffb88a'];
function chartFromRaw(src) {   // «chart { type: tipo … }» escrito a mano → propiedades del control (o null si trae algo que el diseñador no entiende)
  const m = /^\s*chart\s*\{([\s\S]*)\}\s*$/.exec(src || ''); if (!m) return null;
  const p = { type: 'line', label: '', xs: '[]', ys: '[]', title: '', xlabel: '', ylabel: '', width: '' };
  for (const [k, v] of propScan(m[1])) {
    if (!['type', 'label', 'title', 'xlabel', 'ylabel', 'xs', 'ys', 'width'].includes(k) || v == null) return null;
    if (k === 'xs' || k === 'ys') p[k] = v; else if (v[0] === '"') p[k] = unqv(v); else if (/^[A-Za-z_][\w.]*$/.test(v)) p[k] = '=' + v; else return null;
  }
  return p;
}
function chartSvg(c) {
  const p = c.p, W = Math.max(140, +c.w || 300), H = Math.max(90, +c.h || 160);
  const stv = k => { const m = new RegExp('(?:^|\\n)\\s*' + k + '\\s*=\\s*"([^"]*)"').exec(S.form.state || ''); return m ? m[1] : ''; };
  let ty = String(p.type || 'bar').trim(); if (ty[0] === '=') ty = stv(ty.slice(1).trim()) || 'bar';
  const arr = t => { try { const a = JSON.parse(String(t || '[]').replace(/'/g, '"')); return Array.isArray(a) ? a : null; } catch (e) { return null; } };
  let xs = arr(p.xs), ys = arr(p.ys);
  if (!xs || !ys || !ys.length) { xs = ['A', 'B', 'C', 'D']; ys = [3, 5, 4, 6]; }
  ys = ys.map(v => +v || 0); xs = xs.map(String); const n = ys.length;
  const ttl = p.title || (p.label && p.label[0] !== '=' ? p.label : '');
  const T = (x, y, t, a, sz, col) => `<text x="${x}" y="${y}" text-anchor="${a || 'middle'}" font-size="${sz || 10}" fill="${col || '#666'}" font-family="sans-serif">${E(t)}</text>`;
  let g = '';
  if (ttl) g += T(W / 2, 15, ttl, 'middle', 12, '#333');
  if (/^(pie|doughnut|donut)$/.test(ty)) {
    const tot = ys.reduce((a, b) => a + Math.abs(b), 0) || 1, leg = W > 230, r = Math.min((H - (ttl ? 30 : 16)) / 2, leg ? W * 0.28 : W / 2 - 8), cx = leg ? r + 16 : W / 2, cy = (ttl ? 24 : 8) + (H - (ttl ? 24 : 8)) / 2; let a0 = -Math.PI / 2;
    ys.forEach((v, i) => {
      const a1 = a0 + Math.abs(v) / tot * Math.PI * 2, big = a1 - a0 > Math.PI ? 1 : 0, col = CH_COL[i % CH_COL.length];
      g += n === 1 ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${col}"/>` : `<path d="M${cx} ${cy}L${cx + r * Math.cos(a0)} ${cy + r * Math.sin(a0)}A${r} ${r} 0 ${big} 1 ${cx + r * Math.cos(a1)} ${cy + r * Math.sin(a1)}Z" fill="${col}" stroke="#fff" stroke-width="1"/>`;
      if (leg) { const ly = cy - r + 8 + i * 16; g += `<rect x="${cx + r + 16}" y="${ly - 8}" width="10" height="10" rx="2" fill="${col}"/>` + T(cx + r + 31, ly + 1, xs[i] ?? '', 'start'); }
      a0 = a1;
    });
  } else {
    const L = 38, R = 10, Tp = ttl ? 26 : 12, B = 24, pw = W - L - R, ph = H - Tp - B, mx0 = Math.max(...ys, 0) || 1, mag = Math.pow(10, Math.floor(Math.log10(mx0))), st = [1, 2, 2.5, 5, 10].map(k => k * mag).find(s => mx0 / s <= 5) || mag * 10, mx = Math.ceil(mx0 / st) * st;
    for (let v = 0; v <= mx + 1e-9; v += st) { const y = Tp + ph - v / mx * ph; g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="#e3e3e8"/>` + T(L - 6, y + 3, +v.toFixed(2), 'end'); }
    const sl = pw / n, X = i => L + sl * (i + .5), Y = v => Tp + ph - v / mx * ph;
    if (ty === 'line') {
      g += `<polyline fill="none" stroke="#5b9bff" stroke-width="2" points="${ys.map((v, i) => X(i) + ',' + Y(v)).join(' ')}"/>` + ys.map((v, i) => `<circle cx="${X(i)}" cy="${Y(v)}" r="3" fill="#5b9bff"/>`).join('');
    } else ys.forEach((v, i) => { const bw = sl * .7; g += `<rect x="${X(i) - bw / 2}" y="${Y(v)}" width="${bw}" height="${Tp + ph - Y(v)}" fill="#8fbcff" stroke="#5b9bff"/>`; });
    xs.forEach((x, i) => { g += T(X(i), H - 8, x); });
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" style="display:block;background:#fff;border-radius:6px;${+p.width ? 'max-width:' + (+p.width) + 'px;' : ''}">${g}</svg>`;
}

// ── Bloques html{} escritos a mano con <img>/<video>/<audio>: en el diseñador se dibuja al menos su ÁREA (aunque el medio no cargue) ──
const CHK2 = 'background-color:#f4f4f6;background-image:linear-gradient(45deg,rgba(128,128,128,.14) 25%,transparent 25%,transparent 75%,rgba(128,128,128,.14) 75%),linear-gradient(45deg,rgba(128,128,128,.14) 25%,transparent 25%,transparent 75%,rgba(128,128,128,.14) 75%);background-size:16px 16px;background-position:0 0,8px 8px';
function mediaAreas(h) {
  const at = (a, k) => { const m = new RegExp('(?:^|\\s)' + k + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i').exec(a); return m ? (m[1] ?? m[2] ?? '') : ''; };
  const dim = (a, st, k) => { const m = new RegExp('(?:^|;)\\s*' + k + '\\s*:\\s*([^;]+)', 'i').exec(st); if (m) return m[1].trim(); const v = at(a, k); return v ? (/^\d+$/.test(v) ? v + 'px' : v) : ''; };
  return h
    .replace(/<video\b([^>]*)>([\s\S]*?)<\/video>/gi, (m, a, inner) => {
      const st = at(a, 'style'), poster = at(a, 'poster'), src = at(a, 'src') || at(/<source\b([^>]*)>/i.exec(inner)?.[1] || '', 'src'), w = dim(a, st, 'width') || '100%', hh = dim(a, st, 'height');
      return `<div style="${E(st)};box-sizing:border-box;width:${E(w)};${hh ? 'height:' + E(hh) : 'aspect-ratio:16/9'};max-width:100%;background:#111 ${poster ? 'url(' + E(bgUrl(poster, true)) + ') center/cover' : ''};color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;border-radius:${E(dim(a, st, 'border-radius') || '6px')};overflow:hidden;position:relative;font:11px monospace"><span style="width:44px;height:44px;border-radius:50%;background:rgba(0,0,0,.55);border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-size:18px">▶</span><span style="background:rgba(0,0,0,.55);padding:1px 8px;border-radius:4px;max-width:90%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${E(src) || 'video'}</span>${/(^|\s)controls\b/i.test(a) ? '<div style="position:absolute;left:0;right:0;bottom:0;height:22px;background:rgba(0,0,0,.65);display:flex;align-items:center;gap:6px;padding:0 8px"><span>▶</span><div style="flex:1;height:3px;background:#777;border-radius:2px"><div style="width:30%;height:100%;background:#fff;border-radius:2px"></div></div><span>0:00</span></div>' : ''}</div>`;
    })
    .replace(/<audio\b([^>]*)>([\s\S]*?)<\/audio>/gi, (m, a, inner) => {
      const st = at(a, 'style'), src = at(a, 'src') || at(/<source\b([^>]*)>/i.exec(inner)?.[1] || '', 'src');
      return `<div style="${E(st)};box-sizing:border-box;width:${E(dim(a, st, 'width') || '100%')};max-width:100%;height:${E(dim(a, st, 'height') || '40px')};background:#f1f3f4;border-radius:99px;display:flex;align-items:center;gap:8px;padding:0 14px;color:#555;font:11px monospace;overflow:hidden"><span style="font-size:14px">▶</span><span>0:00</span><div style="flex:1;height:4px;background:#cfd3d6;border-radius:2px;min-width:20px"></div><span style="max-width:40%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">🔊 ${E(src) || 'audio'}</span></div>`;
    })
    .replace(/<img\b([^>]*)>/gi, (m, a) => {
      const st = at(a, 'style'), src = at(a, 'src'), alt = at(a, 'alt'), w = dim(a, st, 'width') || '100%', hh = dim(a, st, 'height');
      return `<div style="${E(st)};box-sizing:border-box;width:${E(w)};${hh ? 'height:' + E(hh) : 'aspect-ratio:2/1'};max-width:100%;min-height:48px;${CHK2};border:1px dashed #999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:#888;font:11px monospace;overflow:hidden;position:relative"><b style="font-size:20px">🖼</b><span>${E(alt || 'imagen')}</span>${src ? `<img src="${E(bgUrl(src, true))}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .15s" onload="this.style.opacity=1" onerror="this.remove()">` : ''}</div>`;
    });
}
function view(c) {
  const p = c.p, i = inl(p), f = 'width:100%;height:100%;box-sizing:border-box;';
  const btn = { filled: 'sz-btn-filled', outlined: 'sz-btn-outlined', text: 'sz-btn-text', danger: 'sz-btn-danger' }[p.variant] || 'sz-btn-filled';
  switch (c.t) {
    case 'raw': return p.kind === 'html' ? `<div class="rawv">${mediaAreas((p.src || '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+="[^"]*"/gi, ''))}</div>`
      : p.kind === 'stmt' ? `<div class="rawv">${rawHtml(rawParse(p.src || ''))}</div>`
      : `<div class="rawc">‹${E(p.kind)}› ${(p.src || '').split('\n').filter(x => x.trim()).length} líneas</div>`;
    case 'label': return `<div class="sz-label" style="${i}">${+p.expr ? '{' + E(p.text) + '}' : E(p.text)}</div>`;
    case 'h1': case 'h2': case 'h3': return `<${c.t} class="sz-${c.t}" style="margin:0;${i}">${E(p.text)}</${c.t}>`;
    case 'p': return `<p class="sz-p" style="margin:0;${i}">${E(p.text)}</p>`;
    case 'link': return `<a style="color:var(--sz-primary);text-decoration:underline;${i}">${E(p.text)}</a>`;
    case 'button': return `<button class="sz-btn ${btn}" style="${f}${i}">${E(p.text)}</button>`;
    case 'input': return p.label ? `<div style="display:flex;flex-direction:column;gap:4px;width:100%"><div class="sz-label" style="font-size:.8em;opacity:.7;height:auto;text-align:${E(p.lalign || 'left')}">${E(p.label)}</div><input class="sz-input" type="${E(p.type || 'text')}" placeholder="${E(p.placeholder)}" style="width:100%;height:auto;box-sizing:border-box;${i}"></div>`
      : `<input class="sz-input" type="${E(p.type || 'text')}" placeholder="${E(p.placeholder)}" style="${f}${i}">`;
    case 'textarea': return `<textarea class="sz-input" placeholder="${E(p.placeholder)}" style="${f}${i}"></textarea>`;
    case 'select': return `<select class="sz-select" style="${f}${i}">${csv(p.options).map(o => `<option>${E(o)}</option>`).join('')}</select>`;
    case 'check': return `<label class="sz-label" style="${i}"><input type="checkbox"${+p.checked ? ' checked' : ''}> ${E(p.text)}</label>`;
    case 'radio': return `<label class="sz-label" style="${i}"><input type="radio"${+p.checked ? ' checked' : ''}> ${E(p.text)}</label>`;
    case 'switch': return `<label class="sz-label" style="${i}"><input type="checkbox" role="switch"${+p.checked ? ' checked' : ''}> ${E(p.text)}</label>`;
    case 'range': return `<input type="range" min="${E(p.min)}" max="${E(p.max)}" value="${E(p.value)}" style="width:100%">`;
    case 'number': return `<input class="sz-input" type="number" value="${E(p.value)}" style="${f}${i}">`;
    case 'color': return `<input type="color" value="${E(p.value || '#6200ee')}" style="width:100%;height:100%">`;
    case 'date': return `<input class="sz-input" type="date" style="${f}${i}">`;
    case 'card': return `<div class="sz-card" style="${f}${i}"></div>`;
    case 'frame': return `<fieldset style="${f}${i};padding:4px 10px;margin:0"><legend style="padding:0 4px">${E(p.text)}</legend></fieldset>`;
    case 'hr': return `<div style="border-top:${+p.bw || 1}px solid ${p.bc || '#ccc'};margin-top:3px"></div>`;
    case 'list': return `<div style="${f}overflow:auto;${i}">${csv(p.options).map(o => `<div style="padding:3px 8px">${E(o)}</div>`).join('')}</div>`;
    case 'table': return `<table class="sz-table" style="font-size:12px;width:100%"><thead><tr>${csv(p.cols).map(h => `<th>${E(h)}</th>`).join('')}</tr></thead><tbody>${String(p.rows || '').split('|').map(r => `<tr>${csv(r).map(d => `<td>${E(d)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    case 'progress': return `<div style="${f}background:#e0e0e0;border-radius:99px;overflow:hidden"><div style="width:${+p.value || 0}%;height:100%;background:${p.bar || 'var(--sz-primary)'}"></div></div>`;
    case 'spinner': return `<div style="${f}border:3px solid #ddd;border-top-color:var(--sz-primary);border-radius:50%"></div>`;
    case 'img': return `<div style="${f}border:1px dashed #999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:#888;font:11px monospace;overflow:hidden;position:relative;background-color:#f4f4f6;background-image:linear-gradient(45deg,rgba(128,128,128,.14) 25%,transparent 25%,transparent 75%,rgba(128,128,128,.14) 75%),linear-gradient(45deg,rgba(128,128,128,.14) 25%,transparent 25%,transparent 75%,rgba(128,128,128,.14) 75%);background-size:16px 16px;background-position:0 0,8px 8px;${i}"><b style="font-size:20px">🖼</b><span>${E(p.alt || 'imagen')} · ${Math.round(c.w || 0)}×${Math.round(c.h || 0)}</span>${p.src ? `<img src="${E(bgUrl(p.src, true))}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:${p.fit || 'cover'};opacity:0;transition:opacity .15s" onload="this.style.opacity=1" onerror="this.remove()">` : ''}</div>`;
    case 'video': return `<div style="${f}background:#111 ${p.poster ? 'url(' + E(bgUrl(p.poster, true)) + ') center/cover' : ''};color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;border-radius:6px;overflow:hidden;position:relative;font:11px monospace"><span style="width:44px;height:44px;border-radius:50%;background:rgba(0,0,0,.55);border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-size:18px">▶</span><span style="background:rgba(0,0,0,.55);padding:1px 8px;border-radius:4px;max-width:90%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${E(p.src) || 'video'}</span>${+p.controls ? '<div style="position:absolute;left:0;right:0;bottom:0;height:22px;background:rgba(0,0,0,.65);display:flex;align-items:center;gap:6px;padding:0 8px"><span>▶</span><div style="flex:1;height:3px;background:#777;border-radius:2px"><div style="width:30%;height:100%;background:#fff;border-radius:2px"></div></div><span>0:00</span></div>' : ''}</div>`;
    case 'audio': return `<div style="${f}background:#f1f3f4;border-radius:99px;display:flex;align-items:center;gap:8px;padding:0 14px;color:#555;font:11px monospace;overflow:hidden"><span style="font-size:14px">▶</span><span>0:00</span><div style="flex:1;height:4px;background:#cfd3d6;border-radius:2px;min-width:20px"><div style="width:0;height:100%"></div></div><span style="max-width:40%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">🔊 ${E(p.src) || 'audio'}</span></div>`;
    case 'avatar': return p.src ? `<img src="${E(bgUrl(p.src, true))}" style="${f}object-fit:cover;border-radius:50%">` : `<div style="${f}border-radius:50%;background:#ddd;display:flex;align-items:center;justify-content:center">👤</div>`;
    case 'chart': return chartSvg(c);
    case 'canvas': return `<div style="${f}${i};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:#888;font:11px monospace;border:1px dashed #aaa;background-image:linear-gradient(45deg,rgba(128,128,128,.12) 25%,transparent 25%,transparent 75%,rgba(128,128,128,.12) 75%),linear-gradient(45deg,rgba(128,128,128,.12) 25%,transparent 25%,transparent 75%,rgba(128,128,128,.12) 75%);background-size:16px 16px;background-position:0 0,8px 8px"><b style="font-size:12px">🖌 canvas</b><span>#${E(String(c.id || '').toLowerCase())} · ${Math.round(c.w || 0)}×${Math.round(c.h || 0)}</span></div>`;
    case 'badge': return `<span class="sz-badge" style="${i}">${E(p.text)}</span>`;
    case 'chip': return `<span class="sz-chip" style="${i}">${E(p.text)}</span>`;
    case 'alert': return `<div class="sz-alert ${p.variant ? 'sz-alert-' + p.variant : ''}" style="${f}${i}">${E(p.text)}</div>`;
    case 'details': return `<details style="${i}" open><summary>${E(p.text)}</summary>${E(p.content)}</details>`;
  }
  return '';
}
// ── Tema del formulario (Propiedades → sin control seleccionado): variables CSS y estilo base ──
const FONTS = ['', 'system-ui, sans-serif', 'Georgia, serif', 'Consolas, monospace', 'Arial, sans-serif', "'Segoe UI', sans-serif"];
const THEME_R = ['button', 'input', 'textarea', 'select', 'number', 'date'];   // controles que siguen el radio del formulario
const bgUrl = (path, d) => {   // ruta de la imagen: en el diseñador se resuelve contra la carpeta del archivo abierto
  let u = String(path || '').trim().replace(/'/g, '%27'); if (!u) return '';
  if (d && !/^(https?:|data:|\/)/i.test(u)) { const dir = (S.active || '').split('/').slice(0, -1).join('/'); u = '/workspace/' + (dir ? dir + '/' : '') + encodeURI(u); }
  return u;
};
function bgLayers(f, d) {
  const L = [], ov = num(f.bgov) ? +f.bgov : 0, u = bgUrl(f.bgimg, d);
  if (ov > 0 && (u || f.bg2)) L.push(`linear-gradient(rgba(0,0,0,${(ov / 100).toFixed(2)}),rgba(0,0,0,${(ov / 100).toFixed(2)}))`);
  if (u) L.push({ contain: `url('${u}') center/contain no-repeat`, repeat: `url('${u}') 0 0/auto repeat` }[f.bgfit] || `url('${u}') center/cover no-repeat`);
  else if (f.bg2) L.push(`linear-gradient(${num(f.bgang) ? f.bgang : 135}deg,${f.bg || '#ffffff'},${f.bg2})`);
  return L;
}
function themeCss(f, d) {
  const a = [], L = bgLayers(f, d);
  if (L.length) a.push('background:' + L.join(',') + (f.bg && !f.bg2 ? ',' + f.bg : ''), '--sz-bg:' + (f.bg || '#ffffff'));
  else if (f.bg) a.push('background:' + f.bg, '--sz-bg:' + f.bg);
  if (f.fg) a.push('color:' + f.fg);
  if (f.font) a.push('font-family:' + f.font);
  if (num(f.radius)) a.push('--sz-radius:' + f.radius + 'px');
  return a.join(';');
}
function themeText(f) {
  const v = [['--sz-primary', f.color], ['--sz-bg', f.bg], ['--sz-radius', num(f.radius) ? f.radius + 'px' : ''], ['font-family', f.font], ['color', f.fg]].filter(x => x[1]);
  return `:root {\n${v.map(x => `  ${x[0]}: ${x[1]};`).join('\n')}\n}` + (+f.dark ? '\n/* modo oscuro: class "sz-dark" */' : '');
}
// ── Layout «Flujo»: contenedores con hijos en orden (sin coordenadas) ──
const flow = () => S.form.layout === 'flow';
const CONT = new Set(['row', 'col', 'grid', 'card', 'shell', 'side', 'main', 'bar', 'status', 'tabbar']);
const FLOWONLY = new Set(['row', 'col', 'grid', 'shell', 'side', 'main', 'bar', 'status', 'tabbar']);
const CLSA = 'class';   // atributo de clase del código generado (el compilador actual ya admite `class:`; `x_class` salía como atributo reactivo que no llegaba a aplicarse)
const SIZED = new Set(['progress', 'spinner', 'img', 'video', 'audio', 'avatar', 'canvas', 'list', 'hr', 'color']);
const IDB = { shell: 'Shell', side: 'Sidebar', main: 'Main', col: 'Column', grid: 'Grid', bar: 'Toolbar', status: 'Status', tabbar: 'Tabbar', raw: 'Bloque' };
const isCont = c => flow() && CONT.has(c.t);
const kids = pid => S.ctl.filter(x => (x.par || null) === (pid || null));
function itemStyle(c) {   // tamaño/crecimiento del control dentro de su contenedor
  const a = [];
  if (SIZED.has(c.t)) a.push(`width:${num(c.p.fw) ? c.p.fw : c.w}px;max-width:100%;height:${c.h}px`);
  else if (num(c.p.fw)) a.push(`width:${c.p.fw}px`);
  if (!SIZED.has(c.t) && num(c.p.fh)) a.push(`min-height:${c.p.fh}px`);
  if (+c.p.grow) a.push('flex:1 1 0');
  if (c.p.self) a.push('align-self:' + ({ start: 'flex-start', center: 'center', end: 'flex-end' })[c.p.self]);
  return a.join(';');
}
function contStyle(c, g) {
  const p = c.p, a = [], JU = { start: 'flex-start', center: 'center', end: 'flex-end', between: 'space-between' }, IT = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch' };
  if (c.t === 'shell') a.push(g ? (kids(c.par).length > 1 ? 'position:relative;inset:auto;width:100%;height:auto' : 'position:fixed;inset:0;width:auto;height:auto') : 'width:100%;height:100%');   // a pantalla completa solo si es lo único de su nivel; si no, tapaba a sus hermanos en la app real
  if (num(p.gap)) a.push('gap:' + p.gap + 'px');
  if (num(p.pad)) a.push('padding:' + p.pad + 'px');
  if (JU[p.justify]) a.push('justify-content:' + JU[p.justify]);
  if (IT[p.items]) a.push('align-items:' + IT[p.items]);
  if (c.t === 'row' && p.wrap === '0') a.push('flex-wrap:nowrap');
  if (c.t === 'grid' && num(p.cols)) a.push(`grid-template-columns:repeat(${p.cols},1fr)`);
  if (c.t === 'side' && num(p.width)) a.push('width:' + p.width + 'px');
  if (c.t === 'tabbar') a.push('grid-area:statusbar;height:56px;border-bottom:0;border-top:1px solid rgba(128,128,128,.25);justify-content:space-around;padding:0');
  if (!['shell', 'side', 'main', 'bar', 'status', 'tabbar'].includes(c.t)) { const it = itemStyle(c); if (it) a.push(it); }
  const i = inl(p); if (i) a.push(i);
  return a.join(';');
}
const CL = { row: 'sz-row', col: 'sz-col', grid: 'sz-grid', card: 'sz-card', shell: 'sz-app-shell shell', side: 'sz-sidebar', main: 'sz-main', bar: 'sz-toolbar', status: 'sz-statusbar', tabbar: 'sz-toolbar tabbar' };
const shellCls = c => 'sz-app-shell' + (S.ctl.some(x => x.par === c.id && x.t === 'side') ? '' : ' sz-no-sidebar');   // sin lateral: una sola columna
const NOHANDLE = new Set(['shell', 'main', 'bar', 'status', 'tabbar']);
const TEXTSZ = new Set(['label', 'h1', 'h2', 'h3', 'p', 'link', 'badge', 'chip']);
function handlesOf(c) {
  if (NOHANDLE.has(c.t)) return '';
  const hs = c.t === 'side' ? ['e'] : TEXTSZ.has(c.t) ? ['e', 'se'] : ['e', 's', 'se'];
  return hs.map(h => `<i class="hd" data-h="${h}" title="${h === 'se' && TEXTSZ.has(c.t) ? 'Tamaño de letra' : 'Tamaño'}" style="left:calc(${HP[h][0] * 100}% - 4px);top:calc(${HP[h][1] * 100}% - 4px);cursor:${h}-resize"></i>`).join('');
}
// ── Vista previa «Nativo»: mismo DOM y clases que pinta ui.js (spkui-ui), con la envoltura del diseñador para seleccionar ──
function nativeNode(c) {
  const sel = c.id === S.sel ? ' sel' : '', hd = sel ? handlesOf(c) : '', p = c.p, st = nStyle(c), sa = st ? ` style="${E(st)}"` : '';
  const txt = v => E(String(v ?? '').replace('{}', p.bind ? (p.init ?? 0) : ''));
  if (CONT.has(c.t)) {
    const k = kids(c.id).map(nativeNode).join(''), J = { start: 'flex-start', center: 'center', end: 'flex-end' };
    const row = c.t === 'row', card = c.t === 'card';
    const base = row ? `display:flex;flex-direction:row;gap:.75rem;align-items:center;flex-wrap:wrap;justify-content:${J[p.justify] || 'center'}` : card ? 'display:flex;flex-direction:column;gap:.75rem' : 'display:flex;flex-direction:column;gap:.75rem;width:100%';
    return `<div class="c fl cont ${row ? 'sz-row' : card ? 'sz-card' : 'sz-col'}${sel}" data-id="${E(c.id)}" data-dir="${row ? 'g' : 'v'}" style="${base};${st}">${k || '<span class="ph">arrastra controles aquí</span>'}${hd}</div>`;
  }
  let h;
  switch (c.t) {
    case 'label': h = `<span${sa}>${txt(p.text)}</span>`; break;
    case 'h1': case 'h2': case 'h3': case 'p': h = `<${c.t}${sa}>${txt(p.text)}</${c.t}>`; break;
    case 'button': h = `<button class="sz-btn sz-btn-${p.variant || 'filled'}" type="button"${sa}>${txt(p.text)}</button>`; break;
    case 'input': h = (p.label ? `<span>${E(p.label)}</span>` : '') + `<input class="sz-input" type="${p.type === 'password' ? 'password' : 'text'}" placeholder="${E(p.placeholder || '')}"${sa}>`; break;
    case 'check': case 'switch': h = `<label style="display:inline-flex;align-items:center;gap:.5rem;cursor:pointer"><input type="checkbox"${+p.checked ? ' checked' : ''}><span>${E(p.text)}</span></label>`; break;
    case 'select': h = `<select class="sz-select"${sa}>${csv(p.options).map(o => `<option>${E(o)}</option>`).join('')}</select>`; break;
    case 'range': h = `<div style="width:100%"><input type="range" style="width:100%" min="${+p.min || 0}" max="${p.max === '' ? 100 : +p.max}" value="${+p.value || 0}"></div>`; break;
    case 'number': h = `<input class="sz-input" type="number" value="${+p.value || 0}" min="${+p.min || 0}" max="${p.max === '' ? 100 : +p.max}"${sa}>`; break;
    case 'progress': { const src = p.bind && S.ctl.find(x => nId(x) === p.bind), v = src ? +src.p.value : +p.value || 0; h = `<div class="sz-progress"><div class="sz-progress-bar" style="width:${Math.max(0, Math.min(100, v || 0))}%"></div></div>`; break; }
    case 'hr': h = '<hr class="sz-divider">'; break;
    case 'alert': h = `<div class="sz-alert${p.variant ? ' sz-alert-' + p.variant : ''}"${sa}>${E(p.text)}</div>`; break;
    case 'frame': h = `<div class="sz-card" style="display:flex;flex-direction:column;gap:.75rem"><h3>${E(p.text)}</h3></div>`; break;
    default: h = `<span class="ph">${E(c.t)} (no existe en Nativo)</span>`;
  }
  return `<div class="c fl${sel}" data-id="${E(c.id)}" style="flex:none;max-width:100%"><span style="display:contents;pointer-events:none">${h}</span>${hd}</div>`;
}
function nodeHtml(c) {
  if (+S.form.native) return nativeNode(c);
  const sel = c.id === S.sel ? ' sel' : '', hd = sel ? handlesOf(c) : '';
  if (isCont(c)) {
    const k = kids(c.id).map(nodeHtml).join('');
    return `<div class="c fl cont ${c.t === 'shell' ? shellCls(c) + ' shell' : CL[c.t]}${c.t === 'card' && +c.p.center ? ' sz-center' : ''}${sel}" data-id="${E(c.id)}" data-dir="${['row', 'grid', 'bar', 'status', 'tabbar'].includes(c.t) ? 'g' : 'v'}" style="${contStyle(c)}">${k || '<span class="ph">arrastra controles aquí</span>'}${hd}</div>`;
  }
  return `<div class="c fl${sel}" data-id="${E(c.id)}" style="${itemStyle(c)}${(c.t === 'input' && c.p.label) || c.t === 'raw' ? ';height:auto;flex-shrink:0' : ''}">${view(c)}${hd}</div>`;
}
function cstyle(c, extra = '') {
  const a = [];
  if (flow()) { const it = itemStyle(c); if (it) a.push(it); }
  else a.push(`position:absolute;left:${c.x}px;top:${c.y}px;width:${c.w}px;height:${c.h}px`);
  const i = inl(c.p); if (i && T[c.t][6] !== 0) a.push(i);
  if (num(S.form.radius) && !num(c.p.radius) && THEME_R.includes(c.t)) a.push('border-radius:' + S.form.radius + 'px');
  return (a.join(';') + extra).replace(/^;/, '');
}
function cline(c, ind) {
  const p = c.p, sty = cstyle(c) ? `style:"${cstyle(c)}"` : '', A = (k, v) => v !== undefined && v !== '' ? ` ${k}:"${Q(v)}"` : '', B = k => +p[k] ? ` ${k}:"true"` : '';
  const bind = p.bind ? ` bind:${p.bind}` : '', o = csv(p.options);
  switch (c.t) {
    case 'raw': {
      if (p.kind !== 'stmt') return `${ind}${p.kind || 'html'} {\n${p.src || ''}\n${ind}}`;
      const body = (p.src || '').trim(), is = flow() ? itemStyle(c) : '';
      if (/^bgColor\s*:\s*"[^"]*"$/.test(body)) return '';   // resto de un `card { bgColor }` antiguo: pisaría el style del contenedor   // en el código real, Self/ancho/crecer solo existen si el bloque va dentro de un div con ese estilo
      return is ? `${ind}div { style:"${Q(is)}"\n${ind}  ${body.replace(/\n/g, '\n' + ind + '  ')}\n${ind}}` : ind + body.replace(/\n/g, '\n' + ind);
    }
    case 'label': return `${ind}${p.tag === 'text' ? 'text' : 'label'} ${+p.expr ? p.text : `"${Q(p.text)}"`}${sty || !+p.expr ? ` { ${sty} }` : ''}`;
    case 'h1': case 'h2': case 'h3': case 'p': return `${ind}${c.t} "${Q(p.text)}" { ${sty} }`;
    case 'link': return `${ind}a { text:"${Q(p.text)}" href:"${Q(p.href || '#')}"${A('target', p.target)} ${sty} }`;
    case 'button': {
      const ac = S.form.color, v = { outlined: `;background:transparent;color:${ac};border:2px solid ${ac}`, text: `;background:transparent;color:${ac};box-shadow:none`, danger: ';background:#b3261e;color:#fff' }[p.variant] || '';
      const oc = (p.onClick || '').trim(), onc = oc ? (+p.arrow ? ` onClick: -> { ${oc} }` : /[^=!<>]=(?!=)|[(;\n]/.test(oc) ? ` onClick:{ ${oc} }` : ` onClick:"${Q(oc)}"`) : '';
      const st = cstyle(c, v), bp = (p.bg ? ` bgColor:"${Q(p.bg)}"` : '') + (+p.radius >= 200 ? ' borderRadius:"full"' : '');
      return p.name ? `${ind}button ${p.name} { text:"${Q(p.text)}"${bp}${st ? ` style:"${st}"` : ''}${onc} }` : `${ind}button "${Q(p.text)}" { style:"${st}"${bp}${onc} }`;
    }
    case 'input': { const inp = `${ind}input${p.name ? ' ' + p.name : ''} {${A('label', p.label)}${p.placeholder !== undefined && p.placeholder !== '' || !p.label ? ` placeholder:"${Q(p.placeholder)}"` : ''}${A('type', p.type !== 'text' ? p.type : '')}${bind} ${sty} }`; return p.label && (p.lalign === 'center' || p.lalign === 'right') ? `${ind}div { style:"text-align:${p.lalign}"\n  ${inp}\n${ind}}` : inp; }
    case 'textarea': return `${ind}textarea { placeholder:"${Q(p.placeholder)}"${bind} ${sty} }`;
    case 'select': return `${ind}select {${bind} ${sty}\n${o.map(x => `${ind}  option "${Q(x)}"`).join('\n')}\n${ind}}`;
    case 'check': return `${ind}input { type:"checkbox" label:"${Q(p.text)}"${B('checked')}${bind} ${sty} }`;
    case 'radio': return `${ind}input { type:"radio" label:"${Q(p.text)}" name:"${Q(p.name || 'grupo1')}"${B('checked')} ${sty} }`;
    case 'switch': return `${ind}input { type:"checkbox" role:"switch" label:"${Q(p.text)}"${B('checked')}${bind} ${sty} }`;
    case 'range': return `${ind}input { type:"range" min:"${p.min}" max:"${p.max}" value:"${p.value}" step:"${p.step}"${bind} ${sty} }`;
    case 'number': return `${ind}input { type:"number" min:"${p.min}" max:"${p.max}" value:"${p.value}" step:"${p.step}"${bind} ${sty} }`;
    case 'color': return `${ind}input { type:"color" value:"${p.value || '#6200ee'}"${bind} ${sty} }`;
    case 'date': return `${ind}input { type:"date"${A('value', p.value)}${bind} ${sty} }`;
    case 'card': return `${ind}card { ${sty} }`;
    case 'frame': return `${ind}card { ${sty}\n${ind}  label "${Q(p.text)}"\n${ind}}`;
    case 'hr': return `${ind}hr { style:"${cstyle(c, `;border-top:${+p.bw || 1}px solid ${p.bc || '#ccc'}`)}" }`;
    case 'list': return `${ind}div { style:"${cstyle(c, ';overflow:auto')}"\n${o.map(x => `${ind}  p "${Q(x)}"`).join('\n')}\n${ind}}`;
    case 'table': return `${ind}table { cols:"${Q(p.cols)}" rows:"${Q(p.rows)}" ${sty} }`;
    case 'progress': return `${ind}div { style:"${cstyle(c, ';background:#e0e0e0;border-radius:99px;overflow:hidden')}"\n${ind}  div { style:"width:${+p.value || 0}%;height:100%;background:${p.bar || S.form.color}" }\n${ind}}`;
    case 'spinner': return `${ind}div { class:"sz-spinner" ${sty} }`;
    case 'chart': { const q = (k, v) => v !== undefined && v !== '' ? `\n${ind}  ${k}: ${String(v)[0] === '=' ? String(v).slice(1).trim() : /^[\[{]|^[A-Za-z_][\w.]*$/.test(String(v).trim()) && (k === 'xs' || k === 'ys') ? String(v).trim() : `"${Q(v)}"`}` : ''; return `${ind}chart {${q('type', p.type)}${q('label', p.label)}${q('xs', p.xs)}${q('ys', p.ys)}${q('title', p.title)}${q('xlabel', p.xlabel)}${q('ylabel', p.ylabel)}${+p.width ? `\n${ind}  width: "${+p.width}"` : ''}\n${ind}}`; }
    case 'img': return `${ind}img { src:"${Q(p.src)}" alt:"${Q(p.alt)}"${p.extra ? ' ' + p.extra : ''} style:"${cstyle(c, ';object-fit:' + (p.fit || 'cover'))}" }`;
    case 'video': return `${ind}video { src:"${Q(p.src)}"${A('poster', p.poster)}${B('controls')}${B('loop')}${B('autoplay')}${B('muted')}${p.extra ? ' ' + p.extra : ''} ${sty} }`;
    case 'audio': return `${ind}audio { src:"${Q(p.src)}"${B('controls')}${B('loop')}${B('autoplay')}${p.extra ? ' ' + p.extra : ''} ${sty} }`;
    case 'avatar': return `${ind}img { class:"sz-avatar" src:"${Q(p.src)}" alt:"${Q(p.alt)}" ${sty} }`;
    case 'canvas': return `${ind}canvas { id:"${Q(c.id.toLowerCase())}" ${sty} }`;
    case 'badge': return `${ind}span { class:"sz-badge" ${sty}\n${ind}  text "${Q(p.text)}"\n${ind}}`;
    case 'chip': return `${ind}span { class:"sz-chip" ${sty}\n${ind}  text "${Q(p.text)}"\n${ind}}`;
    case 'alert': return `${ind}div { class:"sz-alert${p.variant ? ' sz-alert-' + p.variant : ''}" ${sty}\n${ind}  text "${Q(p.text)}"\n${ind}}`;
    case 'details': return `${ind}details { text:"${Q(p.text)}" content:"${Q(p.content)}" ${sty} }`;
  }
  return '';
}
function splitOutside(code) {   // lo que hay fuera de app{ } o window{ } (imports, bloques python{}/bun{}…, manejadores) se conservan al regenerar
  let ap = /\bapp\s+"[^"]*"\s*\{/.exec(code), nat = false;
  if (!ap) { const w = /^[ \t]*window[ \t]+["'][^\n]*\{[ \t]*$/m.exec(code); if (w) { ap = { index: w.index, 0: w[0] }; nat = true; } }
  if (!ap) return { pre: '', post: '' };
  const end = rawBlock(code, ap.index + ap[0].length - 1);
  const pre = code.slice(0, ap.index).split('\n').filter(l => (!/^\s*#/.test(l) || /^\s*#\s*@(?!(title|color|bgColor|windowW|windowH)\b)/.test(l)) && !/^\s*import\s+["']web["']\s*;?\s*$/.test(l)).join('\n').trim();
  return { pre, post: code.slice(end + 1).replace(/# <<handlers>>[\s\S]*?# <<\/handlers>>[ \t]*\n?/, '').trim() };
}
function gen() {
  if (+S.form.native) return genNative();
  const f = S.form, ind = '      ';
  const st = f.state.trim() ? `    state {\n${f.state.trim().split('\n').map(l => '      ' + l.trim()).join('\n')}\n    }\n\n` : '';
  const px = (f.pagex || '').trim() ? (f.pagex.trim().split('\n').map(l => l.trim() ? '    ' + l : l).join('\n')) + '\n\n' : '';
  const rec = (pid, d) => kids(pid).map(c => {
    const pad = ind + '  '.repeat(d), head = `${pad}#ctl ${JSON.stringify(c)}\n`;
    if (!CONT.has(c.t)) return head + cline(c, pad);
    const inner = rec(c.id, d + 1), tag = { row: 'row', col: 'col', grid: 'grid' }[c.t], cls = { card: +c.p.center ? 'sz-card sz-center' : 'sz-card', shell: shellCls(c), side: 'sz-sidebar', main: 'sz-main', bar: 'sz-toolbar', status: 'sz-statusbar', tabbar: 'sz-toolbar' }[c.t], st = contStyle(c, true);
    return head + (tag ? `${pad}${tag} {` : `${pad}div { ${CLSA}:"${cls}"`) + (st ? ` style:"${st}"` : '') + (inner ? '\n' + inner : '') + `\n${pad}}`;
  }).join('\n');
  const body = flow() ? rec(null, 0) : S.ctl.map(c => `${ind}#ctl ${JSON.stringify(c)}\n${cline(c, ind)}`).join('\n');
  return `# @title "${Q(f.title)}"\n${f.color ? `# @color "${f.color}"\n` : ''}${f.bg ? `# @bgColor "${f.bg}"\n` : ''}# @windowW ${f.w}\n# @windowH ${f.h}\n#form ${JSON.stringify({ ...f, pre: undefined, post: undefined })}\n\nimport "web"\n${f.pre ? f.pre + '\n' : ''}\n` +
    `app "${Q(f.title)}" {\n  page Home "/" {\n${st}${px}    ${flow() ? 'col' : 'div'} { ${flow() ? `${+f.dark ? CLSA + ':"sz-col sz-dark"' : ''}${themeCss(f) ? ` style:"${themeCss(f)}"` : ''}` : `${+f.dark ? CLSA + ':"sz-dark" ' : ''}style:"position:relative;width:${f.w}px;height:${f.h}px${themeCss(f) ? ';' + themeCss(f) : ''}"`}\n${body}\n    }\n  }\n}\n${f.post ? '\n' + f.post + '\n' : ''}`;
}
// ── Destino «Nativo»: el mismo diseño se escribe como bloque `window` de spkui-ui (ver ui/UI.md) ──
const NSUP = new Set(['row', 'col', 'card', 'frame', 'label', 'h1', 'h2', 'h3', 'p', 'button', 'input', 'check', 'switch', 'select', 'range', 'number', 'progress', 'hr', 'alert']);
const nId = c => String(c.p.name || c.id).toLowerCase().replace(/\W/g, '_');
function nStyle(c) {
  const p = c.p, a = [];
  if (!flow() && c.x !== undefined && !c.par) a.push('position:absolute', 'left:' + c.x + 'px', 'top:' + c.y + 'px', 'width:' + c.w + 'px', 'height:' + c.h + 'px');   // Layout libre: posición fija
  if (+p.pad) a.push('padding:' + p.pad + 'px'); if (+p.gap) a.push('gap:' + p.gap + 'px'); if (p.bg) a.push('background:' + p.bg);
  if (p.color) a.push('color:' + p.color); if (+p.size) a.push('font-size:' + p.size + 'px'); if (+p.bold) a.push('font-weight:700');
  if (p.align) a.push('text-align:' + p.align); if (+p.radius) a.push('border-radius:' + p.radius + 'px');
  if (+p.bw) a.push('border:' + p.bw + 'px solid ' + (p.bc || '#ccc')); if (+p.grow) a.push('flex:' + p.grow);
  return a.join(';');
}
function nodeNat(c, d, X) {
  const ind = '  '.repeat(d + 1), p = c.p, id = nId(c), head = `${ind}#ctl ${JSON.stringify(c)}\n`, s0 = nStyle(c), sty = s0 ? `, style: "${Q(s0)}"` : '';
  const iv = v => (v === undefined || v === '' || isNaN(+v)) ? `"${Q(v ?? '')}"` : +v;
  if (CONT.has(c.t)) {
    const inner = kids(c.id).map(k => nodeNat(k, d + 1, X)).join('\n');
    if (!['row', 'col', 'card'].includes(c.t)) return head + `${ind}# (${c.t}: no existe en Nativo; se muestran sus hijos)\n` + inner;
    const a = []; if (c.t === 'row' && ['start', 'center', 'end'].includes(p.justify)) a.push(`align: "${p.justify}"`); if (s0) a.push(`style: "${Q(s0)}"`);
    return head + `${ind}${c.t}${a.length ? ' ' + a.join(', ') : ''} {\n` + (inner ? inner + '\n' : '') + `${ind}}`;
  }
  switch (c.t) {
    case 'label': case 'h1': case 'h2': case 'h3': case 'p': {
      const tag = c.t === 'label' ? 'span' : c.t;
      if (p.bind) { X.st.set(p.bind, iv(p.init === undefined ? 0 : p.init)); return head + `${ind}bind "${Q(p.bind)}", "${Q(p.text)}"${sty}`; }
      return head + `${ind}${tag} "${Q(p.text)}"${sty}`;
    }
    case 'button': {
      const v = p.variant && p.variant !== 'filled' ? `, variant: "${p.variant}"` : '', oc = (p.onClick || '').trim();
      if (oc) X.hs.push(`ui.on("${id}", fn() {\n  ${oc.replace(/\n/g, '\n  ')}\n})`);
      return head + `${ind}button "${id}", "${Q(p.text)}"${v}${sty}`;
    }
    case 'input': X.dec.add(id); return head + (p.label ? `${ind}span "${Q(p.label)}"\n` : '') + `${ind}input "${id}", "${Q(p.placeholder)}"${p.type === 'password' ? ', type: "password"' : ''}${sty}`;
    case 'check': case 'switch': X.dec.add(id); return head + `${ind}checkbox "${id}", "${Q(p.text)}"${+p.checked ? ', checked: true' : ''}${sty}`;
    case 'select': X.dec.add(id); return head + `${ind}select "${id}", "${Q(csv(p.options).join('|'))}"${sty}`;
    case 'range': case 'number': X.dec.add(id);
      return head + `${ind}input "${id}", type: "${c.t === 'range' ? 'range' : 'number'}", min: ${+p.min || 0}, max: ${p.max === '' ? 100 : +p.max}, value: ${+p.value || 0}${+p.step ? ', step: ' + +p.step : ''}${sty}`;
    case 'progress': { const k = p.bind || id; if (!p.bind) X.st.set(k, +p.value || 0); return head + `${ind}progress "${Q(k)}", 0, 100${sty}`; }
    case 'hr': return head + `${ind}hr`;
    case 'alert': return head + `${ind}alert "${Q(p.text)}"${p.variant ? `, variant: "${p.variant}"` : ''}${sty}`;
    case 'frame': return head + `${ind}card${s0 ? ' style: "' + Q(s0) + '"' : ''} {\n${ind}  h3 "${Q(p.text)}"\n${ind}}`;
  }
  return head + `${ind}# (${c.t}: no existe en Nativo)`;
}
// ── Árbol neutral de ui.js: el mismo diseño como JSON (lo entienden todos los lenguajes vía spkui) ──
function uiNode(c) {
  const p = c.p, id = nId(c), st = nStyle(c), n = {}, num = v => (v === undefined || v === '' || isNaN(+v)) ? undefined : +v;
  const put = (k, v) => { if (v !== undefined && v !== '' && v !== null) n[k] = v; };
  if (CONT.has(c.t)) {
    const k = kids(c.id).map(uiNode).flat();
    if (!['row', 'col', 'card'].includes(c.t)) return k;
    n.t = c.t; if (c.t === 'row' && ['start', 'center', 'end'].includes(p.justify)) n.align = p.justify;
    put('style', st); n.c = k; return [n];
  }
  switch (c.t) {
    case 'label': case 'h1': case 'h2': case 'h3': case 'p': n.t = c.t === 'label' ? 'span' : c.t; put('text', p.text); if (p.bind) { n.bind = p.bind; } break;
    case 'button': n.t = 'button'; n.id = id; put('text', p.text); if (p.variant && p.variant !== 'filled') n.variant = p.variant; break;
    case 'input': n.t = 'input'; n.id = id; put('placeholder', p.placeholder); if (p.type === 'password') n.type = 'password'; break;
    case 'check': case 'switch': n.t = 'input'; n.id = id; n.type = 'checkbox'; put('text', p.text); if (+p.checked) n.checked = true; break;
    case 'select': n.t = 'select'; n.id = id; n.options = csv(p.options).join('|'); break;
    case 'range': case 'number': n.t = 'input'; n.id = id; n.type = c.t; put('min', num(p.min) ?? 0); put('max', p.max === '' ? 100 : num(p.max)); put('value', num(p.value)); put('step', +p.step ? +p.step : undefined); break;
    case 'progress': n.t = 'progress'; n.bind = p.bind || id; break;
    case 'hr': n.t = 'hr'; break;
    case 'alert': n.t = 'alert'; put('text', p.text); if (p.variant) n.variant = p.variant; break;
    case 'frame': return [{ t: 'card', c: [{ t: 'h3', text: p.text || '' }] }];
    default: return [];
  }
  put('style', st); return [n];
}
function genUiTree() {
  const f = S.form, state = {};
  S.ctl.forEach(c => { if (c.t === 'progress' && !c.p.bind) state[nId(c)] = +c.p.value || 0; if (c.t === 'label' && c.p.bind) state[c.p.bind] = num0(c.p.init); });
  return JSON.stringify({ title: f.title, w: +f.w, h: +f.h, theme: +f.dark ? 'dark' : undefined, primary: f.color || undefined, state, c: flow() ? kids(null).map(uiNode).flat() : [{ t: 'col', style: `position:relative;padding:0;gap:0;width:${f.w}px;height:${f.h}px`, c: kids(null).map(uiNode).flat() }] }, null, 2) + '\n';
}
const num0 = v => (v === undefined || v === '' || isNaN(+v)) ? 0 : +v;

// ── Lenguaje del programa: el diseño (árbol de ui.js) se escribe en el lenguaje elegido; Spork es el predeterminado ──
const LANGS = { Spork: null, Python: { ext: 'py', cm: '#' }, TypeScript: { ext: 'ts', cm: '//' }, PHP: { ext: 'php', cm: '//' }, Go: { ext: 'go', cm: '//' }, 'C#': { ext: 'cs', cm: '//' }, C: { ext: 'c', cm: '//' }, 'C++': { ext: 'cpp', cm: '//' }, Rust: { ext: 'rs', cm: '//' }, Java: { ext: 'java', cm: '//' }, Kotlin: { ext: 'kt', cm: '//' }, Julia: { ext: 'jl', cm: '#' } };
// Consola: los mismos lenguajes + JavaScript (en Visual JS aún no tiene generador de interfaz)
const CLANGS = {}; for (const k of Object.keys(LANGS)) { CLANGS[k] = LANGS[k]; if (k === 'TypeScript') CLANGS.JavaScript = { ext: 'js', cm: '//' }; }
const HOLA = {
  py: n => `print("Hola desde ${n}")\n`,
  js: n => `console.log("Hola desde ${n}");\n`,
  ts: n => `const nombre: string = "${n}";\nconsole.log("Hola desde " + nombre);\n`,
  php: n => `<?php\necho "Hola desde ${n}\\n";\n`,
  go: n => `package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("Hola desde ${n}")\n}\n`,
  cs: n => `Console.WriteLine("Hola desde ${n}");\n`,
  c: n => `#include <stdio.h>\n\nint main(void) {\n    printf("Hola desde ${n}\\n");\n    return 0;\n}\n`,
  cpp: n => `#include <iostream>\n\nint main() {\n    std::cout << "Hola desde ${n}" << std::endl;\n    return 0;\n}\n`,
  rs: n => `fn main() {\n    println!("Hola desde ${n}");\n}\n`,
  java: n => `public class main {\n    public static void main(String[] args) {\n        System.out.println("Hola desde ${n}");\n    }\n}\n`,
  kt: n => `fun main() {\n    println("Hola desde ${n}")\n}\n`,
  jl: n => `println("Hola desde ${n}")\n`,
};
const MAIN_RE = /\/(app|main)\.spk$|\/main\.(py|js|ts|php|go|cs|c|cpp|rs|java|kt|jl)$/;
function genLangFiles(base) {   // base = ruta sin extensión → [{name, code, once}]
  const lang = S.form.lang, L = LANGS[lang]; if (!L) return [];
  const T = JSON.parse(genUiTree()), dir = base.slice(0, base.lastIndexOf('/') + 1), nm0 = base.slice(base.lastIndexOf('/') + 1).replace(/\W/g, '_'), nm = /^\d/.test(nm0) ? '_' + nm0 : nm0;
  const ext = L.ext, mod = nm + '_ui', hdr = `${L.cm} Generado por Spork Studio desde el diseño: se reescribe al guardar. Tu código va en ${nm}.${ext}\n`;
  const str = v => JSON.stringify(String(v ?? '')), kstr = v => str(v).replace(/\$/g, '\\$'), pstr = v => "'" + String(v ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
  const ids = []; (function f(l) { l.forEach(n => { if (n.id && ['button', 'input', 'select'].includes(n.t)) ids.push(n.id); if (n.c) f(n.c); }); })(T.c); const uid = [...new Set(ids)];
  const attrs = n => Object.entries(n).filter(([k]) => !['t', 'c', 'text'].includes(k));
  const out = (code, once) => ({ name: dir + (once ? nm : mod) + '.' + ext, code, once });
  const files = (ui, main) => [out(main, true), out(ui, false)];
  const walk = (list, d, F) => list.map(n => {
    const ind = F.ind.repeat(d), a = attrs(n), tx = n.text;
    if (n.c) { const inner = walk(n.c, d + 1, F); return F.box(n, a, ind, inner || (ind + F.ind + F.empty)); }
    return F.leaf(n, a, ind, tx);
  }).join('\n');
  const stEntries = Object.entries(T.state);
  const win = `${str(T.title)}, ${T.w}, ${T.h}`;
  const sc = (s, m) => stEntries.map(([k, v]) => s(k, v)).join('\n');

  if (lang === 'Python' || lang === 'TypeScript') {
    const py = lang === 'Python', lit = v => typeof v === 'string' ? str(v) : typeof v === 'boolean' ? (py ? (v ? 'True' : 'False') : String(v)) : String(v);
    const fa = a => py ? a.map(([k, v]) => `${k === 'class' ? 'class_' : k}=${lit(v)}`).join(', ') : '{ ' + a.map(([k, v]) => `${JSON.stringify(k)}: ${lit(v)}`).join(', ') + ' }';
    const F = py ? { ind: '  ', empty: 'pass',
      box: (n, a, i, inner) => `${i}with ui.box(${str(n.t)}${a.length ? ', ' + fa(a) : ''}):\n${inner}`,
      leaf: (n, a, i, t) => `${i}ui.tag(${str(n.t)}, ${t !== undefined ? str(t) : 'None'}${a.length ? ', ' + fa(a) : ''})` }
      : { ind: '  ', empty: '',
      box: (n, a, i, inner) => `${i}ui.box(${str(n.t)}, ${a.length ? fa(a) + ', ' : ''}() => {\n${inner}\n${i}});`,
      leaf: (n, a, i, t) => `${i}ui.tag(${str(n.t)}, ${a.length ? fa(a) : '{}'}${t !== undefined ? ', ' + str(t) : ''});` };
    const st = sc((k, v) => `ui.state(${str(k)}, ${lit(v)})${py ? '' : ';'}`);
    const w = py ? `ui.window(${win}${T.theme ? ', theme_="dark"' : ''}${T.primary ? ', primary=' + str(T.primary) : ''})` : `ui.window(${win});`;
    const imp = py ? 'from spkui import ui' : 'import * as ui from "spkui/ui";';
    const ui = hdr + imp + '\n\n' + w + '\n' + walk(T.c, 0, F) + (st ? '\n' + st : '') + '\n';
    const main = py ? `import ${mod}   # el diseño (se escribe solo)\nfrom spkui import ui\n\n` + uid.map(i => `@ui.on(${str(i)})\ndef _():\n    pass   # ${i}\n`).join('\n') + '\nui.run()\n'
      : `import "./${mod}.ts";   // el diseño (se escribe solo)\nimport * as ui from "spkui/ui";\n\n` + uid.map(i => `ui.on(${str(i)}, () => {\n  // ${i}\n});\n`).join('\n') + '\nui.run();\n';
    return files(ui, main);
  }
  if (lang === 'Julia') {
    const jk = k => /^[A-Za-z_]\w*$/.test(k) ? k : `var${str(k)}`, lit = v => typeof v === 'string' ? str(v).replace(/\$/g, '\\$') : String(v);
    const fa = a => a.map(([k, v]) => `${jk(k)}=${lit(v)}`).join(', ');
    const F = { ind: '    ', empty: '',
      box: (n, a, i, inner) => `${i}box(${str(n.t)}${a.length ? '; ' + fa(a) : ''}) do\n${inner}\n${i}end`,
      leaf: (n, a, i, t) => `${i}tag(${str(n.t)}, ${t !== undefined ? lit(t) : 'nothing'}${a.length ? '; ' + fa(a) : ''})` };
    const find = 'let d = @__DIR__; c = [joinpath(d, "src", "Ui.jl"), joinpath(d, "..", "src", "Ui.jl"), joinpath(get(ENV, "SPKUI_JL", ""), "Ui.jl"), "C:/spork/julia/src/Ui.jl"]; i = findfirst(isfile, c); i === nothing ? error("No encuentro spkui Ui.jl (pon SPKUI_JL=carpeta src)") : c[i] end';
    const ui = hdr + `include(${find})\nusing .Ui\n\nwindow(${win}${T.theme ? '; theme="dark"' : ''}${T.primary ? '; primary=' + str(T.primary) : ''})\n${walk(T.c, 0, F)}\n${sc((k, v) => `state(${str(k)}, ${lit(v)})`)}\n`;
    const main = `include("${mod}.jl")   # el diseño (se escribe solo)\nusing .Ui\n\n` + uid.map(i => `on(${str(i)}) do\n    # ${i}\nend\n`).join('\n') + '\nrun_ui()\n';
    return files(ui, main);
  }
  if (lang === 'PHP') {
    const lit = v => typeof v === 'string' ? pstr(v) : String(v), fa = a => '[' + a.map(([k, v]) => `${pstr(k)} => ${lit(v)}`).join(', ') + ']';
    const F = { ind: '    ', empty: '',
      box: (n, a, i, inner) => `${i}Ui::box(${pstr(n.t)}, ${a.length ? fa(a) + ', ' : ''}function () {\n${inner}\n${i}});`,
      leaf: (n, a, i, t) => `${i}Ui::tag(${pstr(n.t)}, ${fa(a)}${t !== undefined ? ', ' + pstr(t) : ''});` };
    const ui = `<?php\n${hdr}require_once __DIR__ . '/vendor/autoload.php';\nuse Spkui\\Ui;\n\nUi::window(${pstr(T.title)}, ${T.w}, ${T.h});\n${walk(T.c, 0, F)}\n${sc((k, v) => `Ui::state(${pstr(k)}, ${lit(v)});`)}\n`;
    const main = `<?php\nrequire __DIR__ . '/${mod}.php';   // el diseño (se escribe solo)\nuse Spkui\\Ui;\n\n` + uid.map(i => `Ui::on(${pstr(i)}, function () {\n    // ${i}\n});\n`).join('\n') + '\nUi::run();\n';
    return files(ui, main);
  }
  if (lang === 'Go') {
    const lit = v => typeof v === 'string' ? str(v) : String(v), fa = a => a.length ? 'ui.A{' + a.map(([k, v]) => `${JSON.stringify(k)}: ${lit(v)}`).join(', ') + '}' : 'nil';
    const F = { ind: '\t', empty: '',
      box: (n, a, i, inner) => `${i}ui.Box(${str(n.t)}, ${fa(a)}, func() {\n${inner}\n${i}})`,
      leaf: (n, a, i, t) => `${i}ui.Tag(${str(n.t)}, ${str(t ?? '')}, ${fa(a)})` };
    const ui = `package main\n\n${hdr}\nimport "github.com/unoudos/spkui/go/ui"\n\nfunc buildUI() {\n\tui.Window(${win})\n${walk(T.c, 1, F)}\n${sc((k, v) => `\tui.State(${str(k)}, ${lit(v)})`)}\n}\n`;
    const main = `package main\n\nimport "github.com/unoudos/spkui/go/ui"\n\nfunc main() {\n\tbuildUI() // el diseño (${mod}.go, se escribe solo)\n` + uid.map(i => `\tui.OnClick(${str(i)}, func() {\n\t\t// ${i}\n\t})\n`).join('') + '\tui.Run()\n}\n';
    return files(ui, main);
  }
  if (lang === 'C#') {
    const lit = v => typeof v === 'string' ? str(v) : typeof v === 'boolean' ? String(v) : String(v), fa = a => 'new { ' + a.map(([k, v]) => `${k === 'class' ? '@class' : k} = ${lit(v)}`).join(', ') + ' }';
    const F = { ind: '    ', empty: '',
      box: (n, a, i, inner) => `${i}Ui.Box(${str(n.t)}, ${a.length ? fa(a) + ', ' : ''}() =>\n${i}{\n${inner}\n${i}});`,
      leaf: (n, a, i, t) => `${i}Ui.Tag(${str(n.t)}${a.length ? ', ' + fa(a) : ''}${t !== undefined ? ', ' + str(t) : ''});` };
    const ui = `${hdr}static class ${mod}\n{\n    public static void Build()\n    {\n        Ui.Window(${win});\n${walk(T.c, 2, F)}\n${sc((k, v) => `        Ui.State(${str(k)}, ${lit(v)});`)}\n    }\n}\n`;
    const main = `${L.cm} dotnet run (con Spkui referenciado; mira csharp/README.md de spkui)\n${mod}.Build();   // el diseño (se escribe solo)\n` + uid.map(i => `Ui.On(${str(i)}, () =>\n{\n    // ${i}\n});\n`).join('\n') + '\nUi.Run();\n';
    return files(ui, main);
  }
  if (lang === 'C') {
    const q = v => String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"'), fa = a => a.length ? '"' + a.map(([k, v]) => typeof v === 'string' ? `${k}='${q(v)}'` : `${k}=${v}`).join(' ') + '"' : 'NULL';
    const F = { ind: '    ', empty: '',
      box: (n, a, i, inner) => `${i}UI_BOX(${str(n.t)}, ${fa(a)}) {\n${inner}\n${i}}`,
      leaf: (n, a, i, t) => `${i}ui_tag(${str(n.t)}, ${fa(a)}, ${t !== undefined ? str(t) : 'NULL'});` };
    const ui = `${hdr}#pragma once\n#include "spkui_ui.h"\n\nstatic void build_ui(void) {\n    ui_window(${win});\n${walk(T.c, 1, F)}\n${sc((k, v) => typeof v === 'string' ? `    ui_state_str(${str(k)}, ${str(v)});` : typeof v === 'boolean' ? `    ui_state_bool(${str(k)}, ${v ? 1 : 0});` : `    ui_state_num(${str(k)}, ${v});`)}\n}\n`;
    const main = `#include "${mod}.h"   /* el diseño (se escribe solo) */\n\nstatic void on_event(const char *id, const char *data, void *user) {\n    (void)data; (void)user;\n` + uid.map(i => `    if (!strcmp(id, ${str(i)})) { /* ${i} */ }\n`).join('') + '}\n\nint main(void) {\n    build_ui();\n    ui_on(on_event, NULL);\n    return ui_run(".");\n}\n';
    return [out(main, true), { name: dir + mod + '.h', code: ui }];
  }
  if (lang === 'C++') {
    const lit = v => typeof v === 'string' ? str(v) : String(v), fa = a => '{' + a.map(([k, v]) => `{${str(k)}, ${lit(v)}}`).join(', ') + '}';
    const F = { ind: '  ', empty: '',
      box: (n, a, i, inner) => `${i}ui::box(${str(n.t)}, ${fa(a)}, [] {\n${inner}\n${i}});`,
      leaf: (n, a, i, t) => `${i}ui::tag(${str(n.t)}, ${fa(a)}${t !== undefined ? ', ' + str(t) : ''});` };
    const ui = `${hdr}#pragma once\n#include "spkui_ui.hpp"\n\ninline void build_ui() {\n  using namespace spkui;\n  ui::window(${win});\n${walk(T.c, 1, F)}\n${sc((k, v) => `  ui::state(${str(k)}, ${lit(v)});`)}\n}\n`;
    const main = `#include "${mod}.hpp"   // el diseño (se escribe solo)\nusing namespace spkui;\n\nint main() {\n  build_ui();\n` + uid.map(i => `  ui::on(${str(i)}, [] {\n    // ${i}\n  });\n`).join('') + '  return ui::run();\n}\n';
    return [out(main, true), { name: dir + mod + '.hpp', code: ui }];
  }
  if (lang === 'Java' || lang === 'Kotlin') {   // capa dev.spkui.Ui (spkui/java)
    const java = lang === 'Java', lit = v => typeof v === 'string' ? str(v) : typeof v === 'boolean' ? String(v) : (Number.isInteger(v) ? String(v) : String(v)),
      fa = a => a.map(([k, v]) => `, ${str(k)}, ${lit(v)}`).join('');
    const F = java ? { ind: '    ', empty: '',
      box: (n, a, i, inner) => `${i}Ui.container(${str(n.t)}, () -> {\n${inner}\n${i}}${fa(a)});`,
      leaf: (n, a, i, t) => `${i}Ui.tag(${str(n.t)}, ${t !== undefined ? str(t) : 'null'}${fa(a)});` }
      : { ind: '    ', empty: '',
      box: (n, a, i, inner) => `${i}Ui.container(${str(n.t)}, {\n${inner}\n${i}}${fa(a)})`,
      leaf: (n, a, i, t) => `${i}Ui.tag(${str(n.t)}, ${t !== undefined ? kstr(t) : 'null'}${fa(a)})` };
    const q = java ? str : kstr, e = java ? ';' : '';
    const st = sc((k, v) => `        Ui.state(${str(k)}, ${lit(v)})${e}`);
    const th = (T.theme === 'dark' || T.primary) ? `        Ui.theme(${str(T.theme || 'light')}, ${str(T.primary || '')})${e}\n` : '';
    const ui = java
      ? `${hdr}import dev.spkui.Ui;\n\nfinal class ${mod} {\n    static void build() {\n        Ui.window(${win});\n${th}${walk(T.c, 2, F)}\n${st}\n    }\n}\n`
      : `${hdr}import dev.spkui.Ui\n\nobject ${mod} {\n    fun build() {\n        Ui.window(${win})\n${th}${walk(T.c, 2, F)}\n${st}\n    }\n}\n`;
    const main = java
      ? `import dev.spkui.Ui;\n\npublic class ${nm} {\n    public static void main(String[] args) {\n        ${mod}.build();   // el diseño (se escribe solo)\n` + uid.map(i => `        Ui.on(${str(i)}, () -> {\n            // ${i}\n        });\n`).join('') + `        Ui.run();\n    }\n}\n`
      : `import dev.spkui.Ui\n\nfun main() {\n    ${mod}.build()   // el diseño (se escribe solo)\n` + uid.map(i => `    Ui.on(${str(i)}, Runnable {\n        // ${i}\n    })\n`).join('') + `    Ui.run()\n}\n`;
    return files(ui, main);
  }
  if (lang === 'Rust') {
    const lit = v => typeof v === 'string' ? str(v) : String(v), fa = a => a.length ? '&[' + a.map(([k, v]) => `(${str(k)}, ui::json!(${lit(v)}))`).join(', ') + ']' : '&[]';
    const F = { ind: '    ', empty: '',
      box: (n, a, i, inner) => `${i}ui::container(${str(n.t)}, ${fa(a)}, || {\n${inner}\n${i}});`,
      leaf: (n, a, i, t) => `${i}ui::tag(${str(n.t)}, ${t !== undefined ? 'Some(' + str(t) + ')' : 'None'}, ${fa(a)});` };
    const ui = `${hdr}use spkui::ui;\n\npub fn build() {\n    ui::window(${win.replace(/, (\d+), (\d+)$/, ', $1, $2')});\n${(T.theme === 'dark' || T.primary) ? `    ui::theme(${str(T.theme || 'light')}, ${str(T.primary || '')});\n` : ''}${walk(T.c, 1, F)}\n${sc((k, v) => `    ui::state(${str(k)}, ${lit(v)});`)}\n}\n`;
    const main = `mod ${mod};   // el diseño (se escribe solo)\nuse spkui::ui;\n\nfn main() {\n    ${mod}::build();\n` + uid.map(i => `    ui::on(${str(i)}, |_| {\n        // ${i}\n    });\n`).join('') + `    ui::run().unwrap();\n}\n`;
    return files(ui, main);
  }
  return [];
}

function genNative() {
  const f = S.form, X = { hs: [], st: new Map(), dec: new Set() };
  let body = kids(null).map(c => nodeNat(c, 0, X)).join('\n');
  if (!flow()) body = `  col style: "position:relative;padding:0;gap:0;width:${f.w}px;height:${f.h}px" {\n${body}\n  }`;
  const st = [...X.st].filter(([k]) => !X.dec.has(k)).map(([k, v]) => `  state "${Q(k)}", ${v}`);
  const hdr = `window "${Q(f.title)}", ${f.w}, ${f.h}${+f.dark ? ', theme: "dark"' : ''}${f.color ? `, primary: "${f.color}"` : ''} {`;
  return `# @title "${Q(f.title)}"\n# @windowW ${f.w}\n# @windowH ${f.h}\n#form ${JSON.stringify({ ...f, pre: undefined, post: undefined })}\n\nimport "web"\n${f.pre ? f.pre + '\n' : ''}\n${hdr}\n${body}${st.length ? '\n' + st.join('\n') : ''}\n}\n` +
    `${X.hs.length ? '\n# <<handlers>>\n' + X.hs.join('\n') + '\n# <</handlers>>\n' : ''}${f.post ? '\n' + f.post + '\n' : ''}`;
}
function evOf(seg) {   // código del onClick de un control, a partir de su línea
  const i = seg.indexOf('onClick:'); if (i < 0) return '';
  let j = i + 8; while (/\s/.test(seg[j] || '')) j++;
  if (seg.startsWith('->', j)) { j += 2; while (/\s/.test(seg[j] || '')) j++; }
  if (seg[j] === '{') {
    let d = 0, k = j;
    for (; k < seg.length; k++) { if (seg[k] === '{') d++; else if (seg[k] === '}') { d--; if (d === 0) break; } }
    return seg.slice(j + 1, k).trim();
  }
  if (seg[j] === '"') { let k = j + 1; while (k < seg.length && !(seg[k] === '"' && seg[k - 1] !== '\\')) k++; return seg.slice(j + 1, k).replace(/\\(["\\])/g, '$1'); }
  let e = seg.indexOf('\n', j); if (e < 0) e = seg.length;   // onClick: count = count + 1  (sin llaves)
  let t = seg.slice(j, e).trim();
  while (t.endsWith('}') && (t.match(/}/g) || []).length > (t.match(/{/g) || []).length) t = t.slice(0, -1).trim();
  return t;
}
function parse(code) {
  const fm = /^\s*#form (.+)$/m.exec(code);
  if (!fm) return false;
  try {
    const fj = JSON.parse(fm[1]); Object.assign(S.form, fj); if (!('layout' in fj)) S.form.layout = 'free';   // archivos antiguos: posición libre
    Object.assign(S.form, splitOutside(code));
    const ms = [...code.matchAll(/^\s*#ctl (.+)$/gm)];
    S.ctl = ms.map((m, i) => {
      const c = JSON.parse(m[1]); if (!T[c.t]) return null;
      if (c.t === 'button' && !+S.form.native) {   // onClick escrito en el código → de vuelta al diseñador
        const a = m.index + m[0].length, b = i + 1 < ms.length ? ms[i + 1].index : code.length;
        c.p = c.p || {}; const ev = evOf(code.slice(a, b)); if (ev) c.p.onClick = ev; else delete c.p.onClick;
      }
      return c;
    }).filter(Boolean);
    S.ctl.forEach(c => {   // propiedades de botón de una versión anterior → BackColor / Radius (si había las dos, manda BackColor)
      if (c.t !== 'button' || !c.p) return;
      if (c.p.bgColor !== undefined) { if (!c.p.bg && c.p.bgColor) c.p.bg = c.p.bgColor; delete c.p.bgColor; }
      if (c.p.bradius !== undefined) { if (!c.p.radius && c.p.bradius) c.p.radius = c.p.bradius === 'full' ? '999' : String(parseInt(c.p.bradius) || ''); delete c.p.bradius; }
    });
    S.ctl.forEach(c => {   // bloques «button …» guardados antes de que el diseñador los entendiera
      if (c.t !== 'raw' || !c.p || c.p.kind !== 'stmt') return;
      let nd; try { nd = rawParse(c.p.src || ''); } catch (e) { return; }
      const bp = nd.length === 1 ? btnFromNode(nd[0]) : null; if (!bp) return;
      const keep = {}; ['self', 'fw', 'fh', 'grow'].forEach(k => { if (c.p[k]) keep[k] = c.p[k]; });
      c.t = 'button'; c.p = { ...bp, ...keep }; c.w = 112; c.h = 40;
    });
    S.ctl.forEach(c => { if (c.t === 'raw' && c.p && c.p.kind === 'stmt') { const cp = chartFromRaw(c.p.src); if (cp) { c.t = 'chart'; c.p = cp; c.w = Math.max(+c.w || 0, 320); c.h = Math.max(+c.h || 0, 220); } } });
  }
  catch (e) { return false; }
  if (!S.ctl.some(c => c.id === S.sel)) S.sel = null;
  return true;
}

// ── Diseñador ───────────────────────────────────────────────────────
const HD = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const HP = { nw: [0, 0], n: [.5, 0], ne: [1, 0], e: [1, .5], se: [1, 1], s: [.5, 1], sw: [0, 1], w: [0, .5] };
const cur = () => S.ctl.find(c => c.id === S.sel);

// ── Vista de solo lectura para archivos escritos a mano ─────────────
const RAWTAG = { h1: 'h1', h2: 'h2', h3: 'h3', h4: 'h4', p: 'p', text: 'p', label: 'span', button: 'button', btn: 'button', link: 'a', a: 'a', hr: 'hr', br: 'br', img: 'img', input: 'input', textbox: 'input', title: 'h1' };
const RAWBOX = { row: 'sz-row', col: 'sz-col', column: 'sz-col', card: 'sz-card', grid: 'sz-grid', div: '', section: '', main: 'sz-main', sidebar: 'sz-sidebar', toolbar: 'sz-toolbar', statusbar: 'sz-statusbar' };
const RAWSKIP = new Set(['js', 'ts', 'css', 'script', 'style', 'on', 'fn', 'state', 'let', 'const', 'import']);
function rawBlock(t, i) { // t[i]==='{' → índice de la '}' que cierra (respeta comillas)
  let d = 0, q = '';
  for (; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}' && --d === 0) return i;
  }
  return t.length;
}
function rawStmtEnd(t, j, n) { // fin de una sentencia sin «{» inicial: sigue por líneas mientras haya ( [ { sin cerrar (arrays y llamadas multilínea), respetando comillas y comentarios #
  let d = 0, k = j;
  while (k < n) {
    const c = t[k];
    if (c === '"' || c === "'" || c === '`') { k++; while (k < n && t[k] !== c && (c === '`' || t[k] !== '\n')) { if (t[k] === '\\') k++; k++; } k++; continue; }
    if (c === '#') { while (k < n && t[k] !== '\n') k++; continue; }
    if (c === '(' || c === '[' || c === '{') d++; else if (c === ')' || c === ']' || c === '}') d--;
    if (c === '\n' && d <= 0) return k;
    k++;
  }
  return n;
}
function rawParse(t) { // → [{tag,arg,body,kids}]
  const out = []; let i = 0; const n = t.length;
  while (i < n) {
    const cm = /^([\s;]*)(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/)/.exec(t.slice(i, i + 4000));   // comentarios: se conservan tal cual
    if (cm) { out.push({ tag: '#', arg: '', name: '', attrs: {}, body: null, extra: true, src: cm[2].trim() }); i += cm[0].length; continue; }
    const m = /^[\s;]*([A-Za-z_][\w-]*)/.exec(t.slice(i, i + 80)); if (!m) { if (/^[\s;]*$/.test(t.slice(i))) break; i++; continue; }
    const st0 = i + m[0].length - m[1].length, tag = m[1]; i += m[0].length;
    let j = i; while (j < n && (t[j] === ' ' || t[j] === '\t')) j++;
    let arg = ''; if (t[j] === '"') { let k = j + 1; while (k < n && t[k] !== '"') { if (t[k] === '\\') k++; k++; } arg = t.slice(j + 1, k); j = k + 1; while (j < n && (t[j] === ' ' || t[j] === '\t')) j++; }
    let call = false; if (t[j] === '(') { const m2 = /^\(\s*"((?:[^"\\]|\\.)*)"\s*\)/.exec(t.slice(j, j + 600)); if (m2) { arg = m2[1]; j += m2[0].length; call = true; while (j < n && (t[j] === ' ' || t[j] === '\t')) j++; } }   // h1("texto")
    const attrs = {}; const am = /^(\s*[\w-]+\s*:\s*"[^"]*"\s*)+/.exec(t.slice(j));
    if (am) { for (const x of am[0].matchAll(/([\w-]+)\s*:\s*"([^"]*)"/g)) attrs[x[1]] = x[2]; j += am[0].length; while (j < n && (t[j] === ' ' || t[j] === '\t')) j++; }
    let name = ''; const hm = !am && t[j] !== '{' ? /^([^\n{]*?)\s*\{/.exec(t.slice(j, j + 200)) : null;
    if (hm) { name = hm[1].trim(); j += hm[0].length - 1; }   // «input campo {» / «if cond {»
    let body = null;
    let extra = false;
    if (t[j] === '{') {
      const e = rawBlock(t, j); body = t.slice(j + 1, e); j = e + 1;
      if (/^(if|else|try|catch)$/.test(tag)) for (let g; (g = /^\s*(else|catch|finally)\b[^\n{]*\{/.exec(t.slice(j, j + 300))); ) { j = rawBlock(t, j + g[0].length - 1) + 1; extra = true; }   // if/else y try/catch son un solo bloque
    } else { const nl = t.indexOf('\n', j); const rest = t.slice(j, nl < 0 ? n : nl); if (!/^\s*$/.test(rest)) { extra = true; j = rawStmtEnd(t, j, n); } }
    out.push({ tag, arg, name, attrs, body, extra, src: t.slice(st0, j).trim() }); i = j;
  }
  return out;
}
const rawProp = (x, k) => { if (x.attrs[k] !== undefined) return x.attrs[k]; const m = new RegExp('(?:^|[\\s{])' + k + '\\s*:\\s*("(?:[^"\\\\]|\\\\.)*"|[^\\s"{}]+)').exec(x.body || ''); return m ? (m[1][0] === '"' ? m[1].slice(1, -1) : '{' + m[1] + '}') : undefined; };
function rawHtml(nodes) {
  return nodes.map(x => {
    const tg = x.tag.toLowerCase();
    if (tg === 'html') return (x.body || '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+="[^"]*"/gi, '');
    if (RAWSKIP.has(tg)) return '';
    const st = x.attrs.style ? ` style="${E(x.attrs.style)}"` : '', cl = x.attrs.class ? ` class="${E(x.attrs.class)}"` : '';
    if (tg in RAWTAG) { const h = RAWTAG[tg]; if (h === 'hr' || h === 'br') return `<${h}>`; if (h === 'input') { const lb = rawProp(x, 'label'); return `<div>${lb ? `<div class="sz-label" style="font-size:.8em;opacity:.7">${E(lb)}</div>` : ''}<input class="sz-input" placeholder="${E(x.arg || rawProp(x, 'placeholder') || '')}"${st}></div>`; }
      let tx = x.arg || rawProp(x, 'text') || ''; if (!tx && x.extra && !x.body) tx = '{' + x.src.slice(x.tag.length).trim() + '}';
      if (h === 'button') return `<button class="sz-btn sz-btn-filled"${st}>${E(tx || x.name)}</button>`;
      return `<${h}${cl}${st}>${E(tx)}</${h}>`; }
    if (tg in RAWBOX || x.body != null) { const c = (RAWBOX[tg] ?? '') + (tg === 'card' ? ' sz-center' : ''); return `<div class="${c} ${E(x.attrs.class || '')}"${st}>${x.arg ? `<h3>${E(x.arg)}</h3>` : ''}${rawHtml(rawParse(x.body || ''))}</div>`; }
    return '';
  }).join('');
}

const dedent = t => { const L = t.replace(/^\s*\n/, '').replace(/\s+$/, '').split('\n'); const m = Math.min(...L.filter(l => l.trim()).map(l => l.match(/^\s*/)[0].length), 1e9); return L.map(l => l.slice(m === 1e9 ? 0 : m)).join('\n'); };
function propScan(b) {   // «k: "v"  k: [..]  k: valor  flag» → [[k, valorCrudo|null]] respetando comillas y corchetes
  const o = []; let i = 0; const n = b.length;
  while (i < n) {
    const m = /^[\s,;]*([A-Za-z_][\w-]*)/.exec(b.slice(i)); if (!m) break; i += m[0].length; const k = m[1];
    let j = i; while (j < n && (b[j] === ' ' || b[j] === '\t')) j++;
    if (b[j] !== ':') { o.push([k, null]); continue; }
    j++; while (j < n && /\s/.test(b[j])) j++;
    let e = j;
    if (b[j] === '"') { e = j + 1; while (e < n && b[e] !== '"') { if (b[e] === '\\') e++; e++; } e++; }
    else if (b[j] === '[' || b[j] === '{') { let d = 0, q = ''; for (; e < n; e++) { const c = b[e]; if (q) { if (c === '\\') e++; else if (c === q) q = ''; continue; } if (c === '"' || c === "'") q = c; else if (c === '[' || c === '{') d++; else if (c === ']' || c === '}') { if (--d === 0) { e++; break; } } } }
    else { while (e < n && !/[\s,;]/.test(b[e])) e++; }
    o.push([k, b.slice(j, e)]); i = e;
  }
  return o;
}
const unqv = v => v != null && v[0] === '"' ? v.slice(1, -1).replace(/\\(["\\])/g, '$1') : v;
const par0 = () => false;
// Un «button …» escrito a mano → propiedades del control Button (o null si lleva algo que el diseñador no entiende)
function btnFromNode(x) {
  if (!x || x.tag.toLowerCase() !== 'button' || x.attrs.style || x.attrs.class || x.extra) return null;
      let b = x.body || '', bg = '';
      const bgm = /(?:^|[\s{])style\s*:\s*\{\s*background(?:-color)?\s*:\s*"([^"]*)"\s*;?\s*\}/.exec(b); if (bgm) { bg = bgm[1]; b = b.replace(bgm[0], ' '); }
      const ev = x.body ? evOf(b) : '', oi = b.indexOf('onClick'); let rest = b;
      if (oi >= 0) {
        const ob = /^onClick\s*:\s*(->\s*)?\{/.exec(b.slice(oi));
        if (ob) rest = b.slice(0, oi) + b.slice(rawBlock(b, oi + ob[0].length - 1) + 1);
        else { const q = /^onClick\s*:\s*"(?:[^"\\]|\\.)*"/.exec(b.slice(oi)); let e = q ? oi + q[0].length : b.indexOf('\n', oi); if (e < 0) e = b.length; rest = b.slice(0, oi) + b.slice(e); }
      }
      const keys = [...rest.matchAll(/([\w-]+)\s*:/g)].map(m => m[1]), tx = x.arg || rawProp(x, 'text') || '';
      const bare = oi < 0 && x.body ? dedent(rest.replace(/(?:text|bgColor|borderRadius)\s*:\s*(?:"(?:[^"\\]|\\.)*"|[^\s"{}]+)/g, '')) : '';   // sentencias sueltas = el código del clic
      if (keys.every(k => ['text', 'bgColor', 'borderRadius'].includes(k)) && (oi < 0 || ev) && !/^\{/.test(tx)) {
        const p = { text: tx }; if (ev) p.onClick = ev; else if (bare.trim()) p.onClick = bare.trim(); if (/onClick\s*:\s*->/.test(b)) p.arrow = 1; if (x.name) p.name = x.name;
        const bc = rawProp(x, 'bgColor') || bg; if (bc) p.bg = bc; const br = rawProp(x, 'borderRadius'); if (br) p.radius = br === 'full' ? '999' : /^\d+/.test(br) ? String(parseInt(br)) : '';
        return p;
      }
  return null;
}
function styleToProps(st) {   // "font-size:18; color:red" → propiedades del diseñador (null si alguna declaración no tiene equivalente)
  const o = {}; const px = v => { const m = /^(-?\d+(?:\.\d+)?)(px)?$/.exec(v.trim()); return m ? m[1] : null; };
  for (const d of st.split(';')) {
    if (!d.trim()) continue; const i = d.indexOf(':'); if (i < 0) return null; const k = d.slice(0, i).trim().toLowerCase(), v = d.slice(i + 1).trim();
    if (k === 'font-size' && px(v)) o.size = px(v); else if (k === 'color') o.color = v; else if (k === 'background' || k === 'background-color') o.bg = v;
    else if (k === 'font-weight' && /^(bold|[6-9]00)$/.test(v)) o.bold = '1'; else if (k === 'text-align' && /^(left|center|right)$/.test(v)) o.align = v;
    else if (k === 'border-radius' && px(v)) o.radius = px(v); else return null;
  }
  return o;
}
// ── Convertir un `window` escrito a mano en formulario del diseñador (destino Nativo) ──
function convertWindow(code) {
  const w = /^[ \t]*window[ \t]+(["'])(.*?)\1([^\n]*?)\{[ \t]*$/m.exec(code); if (!w) return false;
  const open = w.index + w[0].lastIndexOf('{'), body = code.slice(open + 1, rawBlock(code, open)), rest = w[3] || '';
  const nums = [...rest.matchAll(/,\s*(\d+)(?=\s*(,|$))/g)].map(m => +m[1]);
  Object.assign(S.form, { title: w[2], w: nums[0] || 400, h: nums[1] || 300, color: (/primary:\s*["']([^"']+)["']/.exec(rest) || [])[1] || '#6200ee', dark: /theme:\s*["']dark["']/.test(rest) ? '1' : '0', layout: 'flow', native: '1', pagex: '' });
  S.ctl = []; S.sel = null; S.convertedFrom = { name: S.active, code };
  Object.assign(S.form, splitOutside(code));
  // manejadores ui.on("id", fn() { … }) → onClick del botón con ese id (se quitan del código aparte)
  const hs = {}; let post = S.form.post || '', m;
  const re = /ui\.on\(\s*"([^"]+)"\s*,\s*fn\s*\(\s*\)\s*\{/g;
  while ((m = re.exec(post))) {
    const o = m.index + m[0].length - 1, e = rawBlock(post, o); let end = e + 1; while (/\s/.test(post[end] || '') && post[end] !== '\n') end++; if (post[end] === ')') end++;
    hs[m[1]] = post.slice(o + 1, e).split('\n').map(l => l.replace(/^ {2}/, '')).join('\n').trim();
    post = post.slice(0, m.index) + post.slice(end); re.lastIndex = m.index;
  }
  S.form.post = post.replace(/\n{3,}/g, '\n\n').trim();
  const states = {}; for (const x of body.matchAll(/^[ \t]*state\s+"([^"]+)"\s*,\s*(.+?)\s*$/gm)) states[x[1]] = x[2].replace(/^"(.*)"$/, '$1');
  const un = v => v === undefined ? undefined : v;
  const val = t => { t = t.trim(); if (/^["'].*["']$/.test(t)) return t.slice(1, -1).replace(/\\(.)/g, '$1'); if (t === 'true') return true; if (t === 'false') return false; if (t !== '' && !isNaN(+t)) return +t; return t; };
  const split = str => { const out = []; let cur = '', q = ''; for (const ch of str) { if (q) { cur += ch; if (ch === q) q = ''; } else if (ch === '"' || ch === "'") { q = ch; cur += ch; } else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur); return out; };
  const add = (t, par, p) => { const c = mkCtl(t); Object.assign(c.p, p); if (par) c.par = par; S.ctl.push(c); return c; };
  const lost = []; let styles = 0, stack = [null];
  for (const raw of body.split('\n')) {
    let ln = raw.trim(); if (!ln || ln[0] === '#') continue;
    if (ln === '}') { if (stack.length > 1) stack.pop(); continue; }
    const opens = ln.endsWith('{'); if (opens) ln = ln.slice(0, -1).trim();
    const tm = /^([A-Za-z_][\w-]*)\s*(.*)$/.exec(ln); if (!tm) continue;
    const tag = tm[1], pos = [], nm = {};
    for (const a of split(tm[2])) { const k = /^\s*([A-Za-z_]\w*)\s*:\s*(.*)$/.exec(a); if (k) nm[k[1].replace(/_$/, '')] = val(k[2]); else if (a.trim()) pos.push(val(a)); }
    if (nm.style) styles++;
    const par = stack[stack.length - 1]; let c = null;
    switch (tag) {
      case 'row': c = add('row', par, nm.align ? { justify: nm.align } : {}); break;
      case 'col': case 'div': c = add('col', par, {}); break;
      case 'card': c = add('card', par, {}); break;
      case 'h1': case 'h2': case 'h3': case 'p': add(tag, par, { text: String(un(pos[0]) ?? nm.text ?? '') }); break;
      case 'span': add('label', par, { text: String(un(pos[0]) ?? nm.text ?? '') }); break;
      case 'bind': add('label', par, { bind: String(pos[0] ?? ''), text: String(pos[1] ?? '{}'), init: states[pos[0]] ?? '0' }); break;
      case 'button': { const id = String(pos[0] ?? ''), p = { text: String(pos[1] ?? nm.text ?? id), name: id }; if (nm.variant) p.variant = nm.variant; if (hs[id]) p.onClick = hs[id]; add('button', par, p); break; }
      case 'checkbox': add('check', par, { name: String(pos[0] ?? ''), text: String(pos[1] ?? nm.text ?? ''), checked: nm.checked ? '1' : '0' }); break;
      case 'slider': add('range', par, { name: String(pos[0] ?? ''), min: String(pos[1] ?? 0), max: String(pos[2] ?? 100), value: String(nm.value ?? states[pos[0]] ?? 0), step: String(nm.step ?? 1) }); break;
      case 'input': {
        const id = String(pos[0] ?? ''), ty = nm.type || 'text';
        if (ty === 'range') add('range', par, { name: id, min: String(nm.min ?? 0), max: String(nm.max ?? 100), value: String(nm.value ?? 0), step: String(nm.step ?? 1) });
        else if (ty === 'number') add('number', par, { name: id, min: String(nm.min ?? 0), max: String(nm.max ?? 100), value: String(nm.value ?? 0), step: String(nm.step ?? 1) });
        else if (ty === 'checkbox') add('check', par, { name: id, text: String(nm.text ?? ''), checked: nm.checked ? '1' : '0' });
        else add('input', par, { name: id, placeholder: String(pos[1] ?? nm.placeholder ?? ''), type: ty === 'password' ? 'password' : 'text' });
        break;
      }
      case 'select': add('select', par, { name: String(pos[0] ?? ''), options: String(pos[1] ?? '').split('|').map(o => o.includes('=') ? o.split('=').slice(1).join('=') : o).join(',') }); break;
      case 'progress': add('progress', par, { bind: String(pos[0] ?? ''), value: String(states[pos[0]] ?? 0) }); break;
      case 'alert': add('alert', par, { text: String(pos[0] ?? nm.text ?? ''), variant: nm.variant || '' }); break;
      case 'hr': add('hr', par, {}); break;
      case 'state': break;
      default: lost.push(tag);
    }
    if (opens) stack.push(c ? c.id : par);
  }
  const msg = [lost.length ? `sin control equivalente (omitidos): ${[...new Set(lost)].join(', ')}` : '', styles ? `${styles} atributos «style» no se conservan` : ''].filter(Boolean).join(' · ');
  if (msg) { status('Convertido a diseñador — ' + msg + '. El original queda en la pestaña por si lo necesitas', true); try { out('⚠ Convertir window: ' + msg, 'w'); } catch (e) { } }
  return true;
}
function convertRaw() {
  if (/^[ \t]*window[ \t]+["']/m.test(S.code) && convertWindow(S.code)) return;
  const code = S.code, mt = k => { const m = new RegExp('^#\\s*@' + k + '\\s+"?([^"\\n]*?)"?\\s*$', 'm').exec(code); return m ? m[1] : ''; };
  S.form.title = mt('title') || /app\s+"([^"]*)"/.exec(code)?.[1] || 'Form1';
  if (+mt('windowW')) S.form.w = +mt('windowW'); if (+mt('windowH')) S.form.h = +mt('windowH');
  if (mt('color')) S.form.color = mt('color'); if (mt('bgColor')) S.form.bg = mt('bgColor');
  S.form.layout = 'flow'; S.form.pagex = ''; S.ctl = []; S.sel = null; Object.assign(S.form, splitOutside(code)); S.convertedFrom = { name: S.active, code };
  let body = code; const pg = /\bpage\s+\w+\s+"[^"]*"\s*\{/.exec(code);
  if (pg) { const o = pg.index + pg[0].length - 1; body = code.slice(o + 1, rawBlock(code, o)); }
  const add = (t, par, p) => { const c = mkCtl(t); Object.assign(c.p, p); if (par) c.par = par; S.ctl.push(c); return c; };
  // Directivas y definiciones que el compilador solo reconoce en el cuerpo de la página (no dentro de col/row): se conservan aparte (form.pagex) y gen() las vuelve a poner a ese nivel
  const PAGEKW = new Set(['load_server', 'server_push', 'state_load', 'fn', 'def', 'async', 'struct', 'enum', 'component', 'on', 'every', 'watch']);
  let pend = [], pagex = [];
  const flushPend = () => { pend.forEach(src => add('raw', null, { kind: 'stmt', src })); pend = []; };
  const reind = src => { const L = src.split('\n'); if (L.length < 2) return src; const m = Math.min(...L.slice(1).filter(l => l.trim()).map(l => l.match(/^\s*/)[0].length), 1e9); return [L[0], ...L.slice(1).map(l => l.slice(m === 1e9 ? 0 : Math.min(m, l.match(/^\s*/)[0].length)))].join('\n'); };
  const walk = (nodes, par) => nodes.forEach(x => {
    const tg = x.tag.toLowerCase(), plain = !x.attrs.style && !x.attrs.class && !x.extra;
    if (!par) {
      if (tg === '#') { pend.push(x.src); return; }
      if (PAGEKW.has(tg) || (x.extra && /^[A-Za-z_]\w*(\s*:\s*[\w<>\[\]?]+)?\s*=(?!=)/.test(x.src))) { pagex.push(...pend, reind(x.src)); pend = []; return; }
      flushPend();
    }
    if (tg === 'state' && !par && x.body != null) { S.form.state = dedent(x.body); return; }
    if (['html', 'js', 'ts', 'css'].includes(tg) && x.body != null) { add('raw', par, { kind: tg, src: dedent(x.body) }); return; }
    if (tg === 'text' && !par0(x)) {   // text "…" { style:"text-align:center" } · text variable · text "a" + b
      const bp = x.body != null ? propScan(x.body) : [], okb = bp.every(([k, v]) => k === 'style' && /^"\s*text-align\s*:\s*(left|center|right)\s*;?\s*"$/.test(v || ''));
      if (okb && !x.attrs.class && !x.attrs.style) {
        const al = bp.length ? /(left|center|right)/.exec(bp[0][1])[1] : '', p = x.body == null && x.extra ? { text: x.src.slice(x.tag.length).trim(), expr: 1, tag: 'text' } : x.arg && !x.extra ? { text: x.arg, tag: 'text' } : null;
        if (p) { if (al) p.align = al; add('label', par, p); return; }
      }
    }
    if (['h1', 'h2', 'h3', 'p', 'label'].includes(tg) && plain) {
      const bp = x.body != null ? propScan(x.body) : [];   // h2 "T" { style:"font-size:18" }: el estilo pasa a propiedades; si algo no tiene propiedad, el bloque se conserva tal cual
      let ex = {}, ok = bp.every(([k, v]) => { if (k !== 'style') return false; const r = styleToProps(v ? String(v).replace(/^"|"$/g, '') : ''); if (!r) return false; Object.assign(ex, r); return true; });
      if (!ok) { add('raw', par, { kind: 'stmt', src: x.src }); return; }
      add(tg, par, { text: x.arg, ...ex }); return;
    }
    if (tg === 'button') { const bp = btnFromNode(x); if (bp) { add('button', par, bp); return; } }
    if (tg === 'input' && plain && x.body != null) {   // input nombre { label: "…" bind: var }
      const pr = { ...x.attrs }; for (const m of x.body.matchAll(/([\w-]+)\s*:\s*("(?:[^"\\]|\\.)*"|[^\s"{}]+)/g)) pr[m[1]] = m[2][0] === '"' ? m[2].slice(1, -1).replace(/\\(["\\])/g, '$1') : m[2];
      if (x.arg && !pr.placeholder) pr.placeholder = x.arg;
      if (Object.keys(pr).every(k => ['label', 'placeholder', 'type', 'bind'].includes(k)) && (!pr.type || ['text', 'password', 'email', 'tel', 'url', 'search'].includes(pr.type)) && !/^\w+\s*\{|\n\s*\w+\s*\{/.test(x.body)) {
        add('input', par, { label: pr.label || '', placeholder: pr.placeholder || '', type: pr.type || 'text', bind: pr.bind || '', name: x.name || '' }); return;
      }
    }
    if (['img', 'video', 'audio', 'chart'].includes(tg) && plain && x.body != null && !x.arg) {
      const pr = propScan(x.body), KN = { img: ['src', 'alt'], video: ['src', 'poster', 'controls', 'loop', 'autoplay', 'muted'], audio: ['src', 'controls', 'loop', 'autoplay'], chart: ['type', 'label', 'title', 'xlabel', 'ylabel', 'xs', 'ys', 'width'] }[tg];
      const p = {}, ex = []; let okc = true, w = 0, h = 0;
      for (const [k, v] of pr) {
        if (k === 'style' || k === 'class' || k === 'id') { okc = false; break; }
        if (tg !== 'chart' && (k === 'width' || k === 'height') && /^"?\d+"?$/.test(v || '')) { if (k === 'width') w = +unqv(v); else h = +unqv(v); continue; }
        if (KN.includes(k)) {
          if (tg === 'chart') { if (['xs', 'ys'].includes(k)) p[k] = v; else if (v && v[0] === '"') p[k] = unqv(v); else if (/^[A-Za-z_][\w.]*$/.test(v || '')) p[k] = '=' + v; else { okc = false; break; } }
          else if (['controls', 'loop', 'autoplay', 'muted'].includes(k)) p[k] = (v == null || v === 'true' || v === '"true"') ? '1' : '0';
          else if (v && v[0] === '"') p[k] = unqv(v); else { okc = false; break; }
        } else if (tg === 'chart') { okc = false; break; }
        else ex.push(v == null ? k : k + ': ' + v);
      }
      if (okc && (tg === 'video' || tg === 'audio')) for (const k of ['controls', 'loop', 'autoplay', 'muted']) if (KN.includes(k) && p[k] === undefined) p[k] = '0';
      if (okc) { if (tg !== 'chart') { if (ex.length) p.extra = ex.join(' '); if (tg === 'img' && !p.alt) p.alt = ''; } const c = add(tg, par, p); if (w) c.w = w; else if (tg === 'img') c.w = 300; if (h) c.h = h; else if (tg === 'img') c.h = 150; return; }
    }
    if (['row', 'col', 'grid', 'card'].includes(tg) && plain && x.body != null) { const c = add(tg, par, tg === 'card' ? { center: 1 } : {}); walk(rawParse(x.body), c.id); return; }
    add('raw', par, { kind: 'stmt', src: x.src });   // lo que no tiene control propio se conserva tal cual
  });
  walk(rawParse(body), null); flushPend();
  S.form.pagex = pagex.join('\n');
}
function rawRender() {
  const f = $('#form'), w = +metaN('windowW', 0) || S.form.w, h = +metaN('windowH', 0) || S.form.h;
  const title = metaN('title', /app\s+"([^"]*)"/.exec(S.code)?.[1] || 'Form1');
  f.style.cssText = `width:${w}px;height:${h}px;overflow:auto;--sz-primary:${metaN('color', '#6750a4')}`; f.classList.remove('flow'); f.classList.add('raw'); f.classList.remove('sz-dark');
  $('#ft').textContent = title + ' — SporkStudio'; $('#sbpos').textContent = `Form: ${w}×${h} (solo lectura)`;
  let body = S.code; const pg = /\bpage\s+\w+\s+"[^"]*"\s*\{/.exec(S.code);
  if (pg) { const o = pg.index + pg[0].length - 1; body = S.code.slice(o + 1, rawBlock(S.code, o)); }
  try { f.innerHTML = `<div class="sz-col" style="min-height:100%">${rawHtml(rawParse(body))}</div>`; } catch (e) { f.innerHTML = '<div style="padding:12px;color:#c00">No se pudo dibujar: ' + E(e.message) + '</div>'; }
}
function render() {
  if (S.active && isGui(S.code) && !S.managed) return rawRender();
  $('#form').classList.remove('raw');
  const f = $('#form'), F = S.form;
  f.style.cssText = `width:${F.w}px;height:${F.h}px;--sz-primary:${F.color};${themeCss(F, true)}`; f.classList.toggle('sz-dark', !!+F.dark); $('#ft').textContent = F.title + ' — SporkStudio'; $('#sbpos').textContent = `Form: ${F.w}×${F.h}`;
  f.classList.toggle('flow', flow());
  if (+F.native && flow()) f.style.cssText += ';padding:16px;display:flex;flex-direction:column;gap:.75rem;box-sizing:border-box;overflow:auto';
  if (flow()) { f.innerHTML = kids(null).map(nodeHtml).join(''); return; }
  f.innerHTML = S.ctl.map(c => `<div class="c${c.id === S.sel ? ' sel' : ''}" data-id="${E(c.id)}" style="left:${c.x}px;top:${c.y}px;width:${c.w}px;height:${c.h}px">${view(c)}` +
    (c.id === S.sel ? HD.map(h => `<i class="hd" data-h="${h}" style="left:calc(${HP[h][0] * 100}% - 4px);top:calc(${HP[h][1] * 100}% - 4px);cursor:${h}-resize"></i>`).join('') : '') + `</div>`).join('');
}
function select(id) { logEv('SELECCIONAR ' + id + ' (antes ' + S.sel + ')'); S.sel = id; render(); props(); if (id) sideTab('props'); }
function touch() {
  logEv('CAMBIO diseño ' + S.active + ' sel=' + S.sel + ' managed=' + S.managed + ' ctl=' + S.ctl.map(c => c.id + ':' + (c.p.text || '')).join(','));
  if (S.managed) { S.code = gen(); if (S.edReady) S.setEd(S.code); }
  S.dirty.add(S.active); mark(); renderTree(); schedulePv();
}
function mkCtl(t) {
  const d = T[t]; let n = 1; const base = IDB[t] || d[1].replace(/\s/g, '');
  while (S.ctl.some(c => c.id === base + n)) n++;
  const c = { id: base + n, t, x: 0, y: 0, w: d[2], h: d[3], p: { ...d[4] } };
  if (t === 'progress') c.p.bar = S.form.color;
  if (typeof c.p.text === 'string' && /1$/.test(c.p.text)) c.p.text = c.p.text.replace(/1$/, n);   // Button1, Button2, Button3… (el texto sigue al número del nombre)
  return c;
}
function insertAt(c, par, idx) {
  if (par) c.par = par; else delete c.par;
  const ks = kids(par).filter(x => x !== c);
  if (idx < ks.length) S.ctl.splice(S.ctl.indexOf(ks[idx]), 0, c); else S.ctl.push(c);
}
// ── Plantillas: estructuras ya montadas (tipo, propiedades, hijos) ──
const TPL = {};
Object.assign(TPL, {
  'tpl:n-counter': ['🔢', 'Contador (nativo)', ['col', { pad: '16', gap: '12', items: 'center' }, [['h1', { text: 'Contador' }], ['label', { text: 'Valor: {}', bind: 'n', init: '0' }],
    ['row', {}, [['button', { text: '+1', name: 'mas', onClick: 'ui.set("n", ui.get("n") + 1)' }], ['button', { text: 'Reset', name: 'reset', variant: 'outlined', onClick: 'ui.set("n", 0)' }]]]]]],
  'tpl:n-form': ['📝', 'Formulario (nativo)', ['col', { pad: '16', gap: '10' }, [['h2', { text: 'Registro' }], ['input', { name: 'nombre', placeholder: 'Tu nombre' }], ['input', { name: 'correo', placeholder: 'Correo electrónico' }],
    ['select', { name: 'pais', options: 'España,México,Argentina' }], ['check', { name: 'acepto', text: 'Acepto las condiciones' }],
    ['button', { text: 'Enviar', name: 'enviar', onClick: 'if ui.get("acepto") {\n  ui.set("msg", "Hola " + ui.get("nombre"))\n} else {\n  ui.set("msg", "Debes aceptar las condiciones")\n}' }],
    ['label', { text: '{}', bind: 'msg', init: '' }]]]],
  'tpl:n-panel': ['🎚', 'Panel con deslizador (nativo)', ['col', { pad: '16', gap: '12' }, [['h2', { text: 'Volumen' }], ['range', { name: 'vol', min: '0', max: '100', value: '30', step: '1' }],
    ['progress', { bind: 'vol' }], ['label', { text: 'Nivel: {}%', bind: 'vol', init: '30' }]]]],
  'tpl:n-cards': ['🗂', 'Tarjetas (nativo)', ['col', { pad: '16', gap: '12' }, [['h1', { text: 'Mi panel' }],
    ['row', { gap: '12' }, [['card', { pad: '12' }, [['h3', { text: 'Pedidos' }], ['p', { text: '128' }]]], ['card', { pad: '12' }, [['h3', { text: 'Visitas' }], ['p', { text: '4,2k' }]]]]],
    ['alert', { text: 'Todo en orden', variant: 'success' }], ['button', { text: 'Aceptar', name: 'ok' }]]]],
  'tpl:n-login': ['🔑', 'Acceso (nativo)', ['col', { pad: '16', items: 'center', justify: 'center' }, [['card', { pad: '16', gap: '10', fw: '320' }, [['h2', { text: 'Iniciar sesión' }],
    ['input', { name: 'usuario', placeholder: 'Usuario' }], ['input', { name: 'clave', placeholder: 'Contraseña', type: 'password' }],
    ['button', { text: 'Entrar', name: 'entrar', onClick: 'ui.set("estado", "Hola " + ui.get("usuario"))' }], ['label', { text: '{}', bind: 'estado', init: '' }]]]]]],
  'tpl:n-page': ['▯', 'Página centrada (nativo)', ['col', { pad: '24', gap: '16', items: 'center' }, [['h1', { text: 'Título' }], ['p', { text: 'Descripción de la página.' }],
    ['row', {}, [['button', { text: 'Aceptar', name: 'aceptar' }], ['button', { text: 'Cancelar', name: 'cancelar', variant: 'outlined' }]]]]]],
  'tpl:n-two': ['◫', 'Dos columnas (nativo)', ['row', { gap: '16', pad: '16', justify: 'start' }, [['card', { pad: '12', grow: '1' }, [['h3', { text: 'Columna 1' }], ['p', { text: 'Texto.' }]]],
    ['card', { pad: '12', grow: '1' }, [['h3', { text: 'Columna 2' }], ['p', { text: 'Texto.' }]]]]]],
  'tpl:n-settings': ['⚙', 'Ajustes (nativo)', ['col', { pad: '16', gap: '12' }, [['h2', { text: 'Ajustes' }], ['card', { pad: '12', gap: '8' }, [['check', { name: 'notif', text: 'Notificaciones', checked: '1' }],
    ['check', { name: 'oscuro', text: 'Modo oscuro' }], ['check', { name: 'sonido', text: 'Sonido', checked: '1' }]]], ['button', { text: 'Cerrar sesión', name: 'salir', variant: 'danger' }]]]],
});
const DT = { w: 900, h: 560 }, MB = { w: 390, h: 700 }, WB = { w: 900, h: 520 };
const TPLMETA = {};
Object.assign(TPLMETA, { 'tpl:n-counter': { tags: ['Panel'], w: 360, h: 260, native: 1 }, 'tpl:n-form': { tags: ['Formulario'], w: 420, h: 440, native: 1 }, 'tpl:n-panel': { tags: ['Panel'], w: 420, h: 300, native: 1 },
  'tpl:n-cards': { tags: ['Panel'], w: 520, h: 360, native: 1 }, 'tpl:n-login': { tags: ['Formulario'], w: 400, h: 400, native: 1 }, 'tpl:n-page': { tags: ['Panel'], w: 480, h: 320, native: 1 }, 'tpl:n-two': { tags: ['Panel'], w: 560, h: 260, native: 1 }, 'tpl:n-settings': { tags: ['Formulario'], w: 380, h: 340, native: 1 } });
for (const k in TPL) T[k] = [TPL[k][0], TPL[k][1], 0, 0, {}, []];
function tplBuild(spec, par, idx) {
  const [t, p, ks, sz] = spec, c = mkCtl(t); Object.assign(c.p, p || {}); if (sz) Object.assign(c, sz);
  if (idx !== undefined) insertAt(c, par, idx); else { if (par) c.par = par; S.ctl.push(c); }
  (ks || []).forEach(k => tplBuild(k, c.id));
  return c;
}
function flowCreate(t, par, idx) {
  if (+S.form.native && !TPL[t] && !NSUP.has(t)) return status('«' + (T[t] ? T[t][1] : t) + '» no existe en el destino Nativo (window); usa Row, Column, Card y los controles básicos', true);
  if (TPL[t]) { const c = tplBuild(TPL[t][2], par, idx); touch(); return select(c.id); }
  const c = mkCtl(t); insertAt(c, par, idx);
  if (t === 'shell') for (const k of ['side', 'main']) { const ch = mkCtl(k); ch.par = c.id; S.ctl.push(ch); }
  touch(); select(c.id);
}
function flowTarget(cx, cy, skip) {   // ¿en qué contenedor y posición cae el puntero?
  const form = $('#form'), bad = el => skip && el.closest(`.c[data-id="${CSS.escape(skip)}"]`);
  let cont = form;
  for (const el of document.elementsFromPoint(cx, cy)) {
    if (!form.contains(el) || bad(el)) continue;
    if (el !== form) {
      cont = el.closest('.c.cont') || form;
      if (cont.classList.contains('shell')) {   // soltar sobre la estructura: va al «Contenido» (main) de esa estructura, o a ella misma si no tiene
        const m = [...cont.children].find(x => x.classList.contains('c') && S.ctl.find(c => c.id === x.dataset.id)?.t === 'main' && !bad(x));
        if (m) cont = m;
      }
    }
    break;
  }
  const ch = [...cont.children].filter(e => e.classList.contains('c') && !bad(e)), g = cont !== form && cont.dataset.dir === 'g';
  let idx = ch.length;
  for (let i = 0; i < ch.length; i++) {
    const r = ch[i].getBoundingClientRect();
    if (g ? (cy < r.top || (cy < r.bottom && cx < r.left + r.width / 2)) : cy < r.top + r.height / 2) { idx = i; break; }
  }
  return { par: cont === form ? null : cont.dataset.id, idx, cont, ch, g };
}
function hideIns() { document.querySelectorAll('#ins').forEach(e => e.remove()); document.querySelectorAll('.dropt').forEach(e => e.classList.remove('dropt')); }
function showIns(tg) {
  hideIns(); if (!tg) return;
  tg.cont.classList.add('dropt');
  const form = $('#form'), fr = form.getBoundingClientRect(), k = tg.ch[tg.idx] || tg.ch[tg.ch.length - 1]; if (!k) return;
  const r = k.getBoundingClientRect(), after = !tg.ch[tg.idx], el = document.createElement('div'); el.id = 'ins';
  const box = tg.g ? [after ? r.right : r.left - 2, r.top, 3, r.height] : [r.left, after ? r.bottom : r.top - 2, r.width, 3];
  Object.assign(el.style, { left: box[0] - fr.left + form.scrollLeft + 'px', top: box[1] - fr.top + form.scrollTop + 'px', width: box[2] + 'px', height: box[3] + 'px' });
  form.appendChild(el);
}
function flowAdd(t, cx, cy) { const tg = flowTarget(cx, cy, null); flowCreate(t, tg.par, tg.idx); }
function flowAppend(t) {   // doble clic en la paleta: al final del contenedor seleccionado (o del formulario)
  const sel = cur(); let par = null;
  if (sel) par = isCont(sel) ? (sel.t === 'shell' ? (S.ctl.find(c => c.par === sel.id && c.t === 'main') || sel).id : sel.id) : (sel.par || null);
  flowCreate(t, par, 1e9);
}
function flowDrag(e, id) {   // arrastrar un control existente: cambiar orden o contenedor
  const x0 = e.clientX, y0 = e.clientY; let moving = false, tg = null;
  const mv = ev => { if (!moving && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return; moving = true; tg = flowTarget(ev.clientX, ev.clientY, id); showIns(tg); };
  const up = () => {
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up); hideIns();
    const c = S.ctl.find(x => x.id === id); if (!moving || !tg || !c) return;
    S.ctl.splice(S.ctl.indexOf(c), 1); insertAt(c, tg.par, tg.idx); touch(); render(); props();
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
}
const delCtl = c => {   // borra el control y todo lo que contiene
  const dead = new Set([c.id]); let ch = true;
  while (ch) { ch = false; for (const x of S.ctl) if (x.par && dead.has(x.par) && !dead.has(x.id)) { dead.add(x.id); ch = true; } }
  S.ctl = S.ctl.filter(x => !dead.has(x.id));
};
function setLayout(L) {
  if (S.form.layout === L) return;
  if (L === 'flow') { S.ctl.forEach(c => { delete c.par; }); S.ctl.sort((a, b) => (a.y - b.y) || (a.x - b.x)); }
  else {
    S.ctl = S.ctl.filter(c => !FLOWONLY.has(c.t)); let y = 8; for (const c of S.ctl) { delete c.par; c.x = 8; c.y = y; y += c.h + 8; }
    status('Layout libre: se han quitado los contenedores (Row, Column, Grid, barras y lateral)');
  }
  S.form.layout = L; S.sel = null; touch(); render(); props();
}
function addCtl(t, x, y, w, h) {
  if (flow()) { const r = $('#form').getBoundingClientRect(); return flowAdd(t, x + r.left, y + r.top); }
  if (FLOWONLY.has(t) || TPL[t]) return status('Row, Column, Grid, las barras y las plantillas solo funcionan con Layout «Flujo» (Propiedades del formulario)', true);
  const d = T[t]; let n = 1; const base = d[1].replace(/\s/g, '');
  while (S.ctl.some(c => c.id === base + n)) n++;
  const c = { id: base + n, t, x: Math.max(0, snap(x)), y: Math.max(0, snap(y)), w: w ? snap(w) || 8 : d[2], h: h ? snap(h) || 8 : d[3], p: { ...d[4] } };
  if (t === 'progress') c.p.bar = S.form.color;
  S.ctl.push(c); touch(); select(c.id);
}
function setTool(t) {
  S.tool = S.tool === t ? null : t;
  document.querySelectorAll('.pi').forEach(b => b.classList.toggle('on', b.dataset.t === S.tool));
  $('#form').classList.toggle('draw', !!S.tool);
}
function drag(e, mode, h) {
  const c = cur(); if (!c) return; const o = { ...c }, x0 = e.clientX, y0 = e.clientY;
  const mv = ev => {
    const dx = ev.clientX - x0, dy = ev.clientY - y0;
    if (mode === 'm') { c.x = Math.max(0, snap(o.x + dx)); c.y = Math.max(0, snap(o.y + dy)); }
    else {
      if (h.includes('e')) c.w = Math.max(8, snap(o.w + dx));
      if (h.includes('s')) c.h = Math.max(4, snap(o.h + dy));
      if (h.includes('w')) { const nx = Math.min(snap(o.x + dx), o.x + o.w - 8); c.w = o.w + o.x - nx; c.x = nx; }
      if (h.includes('n')) { const ny = Math.min(snap(o.y + dy), o.y + o.h - 4); c.h = o.h + o.y - ny; c.y = ny; }
    }
    const el = $(`.c[data-id="${CSS.escape(c.id)}"]`);
    if (el) Object.assign(el.style, { left: c.x + 'px', top: c.y + 'px', width: c.w + 'px', height: c.h + 'px' });
  };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); touch(); render(); props(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
}
function draw(e) {
  if (flow()) { const t = S.tool; setTool(t); flowAdd(t, e.clientX, e.clientY); return; }
  const f = $('#form'), r = f.getBoundingClientRect(), x0 = e.clientX - r.left, y0 = e.clientY - r.top;
  const g = document.createElement('div'); g.id = 'ghost'; f.appendChild(g);
  const box = ev => { const x = ev.clientX - r.left, y = ev.clientY - r.top; return [Math.min(x, x0), Math.min(y, y0), Math.abs(x - x0), Math.abs(y - y0)]; };
  const mv = ev => { const [x, y, w, h] = box(ev); Object.assign(g.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }); };
  const up = ev => {
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up); g.remove();
    const [x, y, w, h] = box(ev), t = S.tool; setTool(t); addCtl(t, x, y, w > 8 ? w : 0, h > 8 ? h : 0);
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
}
// Confirmar lo que se está escribiendo ANTES de que un clic cambie la selección: si no, el 'change' del campo llegaba cuando ya estaba
// seleccionado otro control y el cambio (p. ej. el Caption de Button2) se aplicaba al nuevo (Button1).
document.addEventListener('pointerdown', e => {
  const a = document.activeElement;
  if (a && a !== e.target && !a.contains(e.target) && (a.closest('#props') || a.closest('#adj')) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) a.blur();
}, true);
$('#form').addEventListener('pointerdown', e => {
  if (!S.managed) return; S.ctxT = null;
  const hd = e.target.dataset.h, ce = e.target.closest('.c');
  if (hd) return flow() ? flowResize(e, hd) : drag(e, 'r', hd);
  if (flow() && S.tool) return draw(e);
  if (ce) {
    e.preventDefault(); const id = ce.dataset.id, now = Date.now();
    // doble clic manual: el diseñador re-pinta los controles al pulsar, así que el evento dblclick del navegador no llega
    // triple clic (3 pulsaciones seguidas) para ir al código: con doble clic saltaba sin querer
    const n = S.lastDown && S.lastDown.id === id && now - S.lastDown.t < 500 ? S.lastDown.n + 1 : 1;
    clearTimeout(S.inlT);
    if (n >= 3) { S.lastDown = null; openEvent(id); return; }
    S.lastDown = { id, t: now, n };
    if (n === 2 && S.managed && inlineEdit(id, true)) { inlineEdit(id); return; }   // doble clic: escribir el texto del control en el propio lienzo
    if (S.sel !== id) select(id); return flow() ? flowDrag(e, id) : drag(e, 'm');
  }
  if (S.tool) return draw(e);
  select(null);
});

// ── Doble clic en un control de texto → se edita su texto en el propio lienzo ──
function inlineEdit(id, dry) {
  const c = S.ctl.find(x => x.id === id); if (!c || !['label', 'h1', 'h2', 'h3', 'p', 'link', 'button', 'check', 'radio', 'switch', 'alert', 'badge', 'chip', 'frame'].includes(c.t)) return false;
  const el = $('#form').querySelector(`[data-id="${CSS.escape(id)}"]`); if (!el) return false;
  if (dry) return true;
  const r = el.getBoundingClientRect(), cs = getComputedStyle(el.querySelector('h1,h2,h3,p,span,button,a,label') || el);
  const i = document.createElement('input'); i.value = c.p.text ?? ''; i.spellcheck = false;
  i.style.cssText = `position:fixed;z-index:9999;left:${r.left}px;top:${r.top}px;width:${Math.max(r.width, 120)}px;height:${Math.max(r.height, 26)}px;box-sizing:border-box;font:${cs.font};text-align:${cs.textAlign};color:#111;background:#fff;border:2px solid #6200ee;border-radius:4px;padding:0 6px;outline:none`;
  document.body.appendChild(i); let done = false;
  const end = ok => { if (done) return; done = true; const v = i.value; i.remove(); if (ok && v !== (c.p.text ?? '')) { c.p.text = v; touch(); render(); props(); } };
  i.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') end(true); else if (e.key === 'Escape') end(false); };
  i.onblur = () => end(true);
  i.onmousedown = e => { e.stopPropagation(); if (S.lastDown && S.lastDown.id === id && Date.now() - S.lastDown.t < 600) { e.preventDefault(); done = true; i.remove(); S.lastDown = null; openEvent(id); } };   // 3.er clic seguido: al código
  setTimeout(() => { i.focus(); i.select(); }, 0); return true;
}
// Redimensionar con el ratón en modo flujo: ancho (e), alto (s) y, en textos, el tamaño de la letra (esquina)
function flowResize(e, h) {
  const c = cur(); if (!c) return; e.preventDefault(); e.stopPropagation();
  const el = $('#form').querySelector(`[data-id="${CSS.escape(c.id)}"]`); if (!el) return;
  const r = el.getBoundingClientRect(), w0 = r.width, h0 = r.height, x0 = e.clientX, y0 = e.clientY;
  const text = TEXTSZ.has(c.t), f0 = num(c.p.size) ? +c.p.size : (parseFloat(getComputedStyle(el.firstElementChild || el).fontSize) || 14);
  const mv = ev => {
    const dx = ev.clientX - x0, dy = ev.clientY - y0;
    if (h === 'se' && text) { c.p.size = String(Math.max(8, Math.min(96, Math.round(f0 + dy / 2)))); const n = el.firstElementChild; if (n) n.style.fontSize = c.p.size + 'px'; }
    if (h.includes('e')) { const w = Math.max(24, Math.round(w0 + dx)); if (c.t === 'side') c.p.width = String(w); else c.p.fw = String(w); el.style.width = w + 'px'; }
    if (h.includes('s') && !(text && h === 'se')) { const hh = Math.max(16, Math.round(h0 + dy)); if (SIZED.has(c.t)) c.h = hh; else c.p.fh = String(hh); el.style[SIZED.has(c.t) ? 'height' : 'minHeight'] = hh + 'px'; }
    $('#sbpos').textContent = text && h === 'se' ? `${c.id}: letra ${c.p.size}px` : `${c.id}: ${Math.round(el.getBoundingClientRect().width)}×${Math.round(el.getBoundingClientRect().height)}`;
  };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); touch(); render(); props(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
}

// ── Menú contextual de controles: cortar / copiar / pegar / duplicar / mover / eliminar ──
const subtree = id => { const r = [], add = i => { const c = S.ctl.find(x => x.id === i); if (!c) return; r.push(c); S.ctl.filter(x => x.par === i).forEach(k => add(k.id)); }; add(id); return r; };
const newId = (old, taken) => { const base = String(old).replace(/\d+$/, '') || 'c'; let n = 1; while (S.ctl.some(c => c.id === base + n) || taken.has(base + n)) n++; return base + n; };
function cCopy(c) { S.cclip = JSON.parse(JSON.stringify(subtree(c.id))); status('Copiado: ' + c.id); }
function pasteAt(par, idx) {
  if (!S.cclip || !S.cclip.length) return;
  const map = new Map(), taken = new Set(); for (const o of S.cclip) { const n = newId(o.id, taken); taken.add(n); map.set(o.id, n); }
  const items = JSON.parse(JSON.stringify(S.cclip)).map(o => { o.id = map.get(o.id); return o; });
  const root = items[0];
  for (const o of items.slice(1)) o.par = map.get(o.par);
  if (!flow()) { root.x += 16; root.y += 16; S.cclip[0].x = root.x; S.cclip[0].y = root.y; }
  if (flow()) insertAt(root, par, idx); else { delete root.par; S.ctl.push(root); }
  S.ctl.push(...items.slice(1)); touch(); select(root.id);
}
function pasteTarget(c) {
  if (!c || !flow()) return { par: null, idx: 1e9 };
  if (isCont(c)) return { par: (c.t === 'shell' ? S.ctl.find(x => x.par === c.id && x.t === 'main') || c : c).id, idx: 1e9 };
  return { par: c.par || null, idx: kids(c.par || null).indexOf(c) + 1 };
}
function cMove(c, d) {
  const ks = kids(c.par || null), i = ks.indexOf(c), o = ks[i + d]; if (!o) return;
  const a = S.ctl.indexOf(c), b = S.ctl.indexOf(o); S.ctl[a] = o; S.ctl[b] = c; touch(); render(); props();
}
const cDelete = c => { delCtl(c); S.sel = null; touch(); render(); props(); };
const cDup = c => { cCopy(c); const t = flow() ? { par: c.par || null, idx: kids(c.par || null).indexOf(c) + 1 } : { par: null, idx: 1e9 }; pasteAt(t.par, t.idx); };
function showCtlMenu(e, c) {
  hideCtx();
  const m = document.createElement('div'); m.className = 'fsctx';
  const it = (txt, key, fn, off) => { const d = document.createElement('div'); d.className = 'fsit' + (off ? ' off' : ''); d.innerHTML = '<span></span><kbd>' + key + '</kbd>'; d.firstChild.textContent = txt; if (!off) d.onclick = () => { hideCtx(); fn(); }; m.appendChild(d); };
  const hr = () => m.appendChild(document.createElement('hr'));
  if (c) {
    const h = document.createElement('div'); h.className = 'fsit off'; h.style.fontFamily = 'var(--mono)'; h.textContent = c.id; m.appendChild(h); hr();
    it('Cortar', 'Ctrl+X', () => { cCopy(c); cDelete(c); });
    it('Copiar', 'Ctrl+C', () => cCopy(c));
  }
  const t = pasteTarget(c);
  it('Pegar', 'Ctrl+V', () => pasteAt(t.par, t.idx), !S.cclip);
  if (c) {
    it('Duplicar', 'Ctrl+D', () => cDup(c));
    if (flow()) { hr(); const ks = kids(c.par || null), i = ks.indexOf(c); it('Mover arriba', '', () => cMove(c, -1), i <= 0); it('Mover abajo', '', () => cMove(c, 1), i >= ks.length - 1); }
    hr(); it('Eliminar', 'Supr', () => cDelete(c));
  }
  document.body.appendChild(m);
  m.style.left = Math.min(e.clientX, innerWidth - m.offsetWidth - 4) + 'px'; m.style.top = Math.min(e.clientY, innerHeight - m.offsetHeight - 4) + 'px';
}
$('#form').addEventListener('contextmenu', e => {
  if (!S.managed) return; e.preventDefault(); S.ctxT = null;
  const ce = e.target.closest('.c'), c = ce && S.ctl.find(x => x.id === ce.dataset.id);
  if (c && S.sel !== c.id) select(c.id);
  showCtlMenu(e, c || null);
});
// redimensionar la ventana (formulario) arrastrando sus bordes
document.querySelectorAll('.fh').forEach(h => h.addEventListener('pointerdown', e => {
  if (!S.managed) return; e.preventDefault(); e.stopPropagation();
  const d = h.dataset.d, x0 = e.clientX, y0 = e.clientY, w0 = S.form.w, h0 = S.form.h;
  const mv = ev => {
    if (d.includes('e')) S.form.w = Math.max(160, snap(w0 + ev.clientX - x0));
    if (d.includes('s')) S.form.h = Math.max(80, snap(h0 + ev.clientY - y0));
    $('#form').style.width = S.form.w + 'px'; $('#form').style.height = S.form.h + 'px'; $('#sbpos').textContent = `Form: ${S.form.w}×${S.form.h}`;
  };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); touch(); render(); props(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
}));

// ── Propiedades (por control, según su tipo) ────────────────────────
function row(k, l, kind, v, dis, dv) {
  let inp;
  if (Array.isArray(kind)) inp = `<select data-k="${k}">${kind.map(o => `<option ${o === v ? 'selected' : ''}>${E(o)}</option>`).join('')}</select>`;
  else if (kind === 'bool') inp = `<input type="checkbox" data-k="${k}" ${+v ? 'checked' : ''}>`;
  else if (kind === 'range') inp = `<span class="cw"><input type="range" min="0" max="40" data-k="${k}" value="${num(v) ? v : (dv || 0)}"><b class="rv">${num(v) ? v : (dv || 0)}</b></span>`;
  else if (kind === 'split') inp = `<button class="b" id="bSplit" title="Convierte cada elemento del bloque HTML en su propio bloque, para poder moverlos por separado">Dividir en elementos</button>`;
  else if (kind === 'ro') inp = `<textarea rows="5" readonly spellcheck="false">${E(v)}</textarea>`;
  else if (kind === 'multi') inp = `<textarea rows="2" data-k="${k}">${E(v)}</textarea>`;
  else if (kind === 'color') inp = `<span class="cw${v ? '' : ' empty'}" title="${v ? '' : 'Sin valor: usa el color por defecto'}"><input type="color" data-k="${k}" value="${/^#[0-9a-f]{6}$/i.test(v) ? v : (/^#[0-9a-f]{6}$/i.test(dv || '') ? dv : '#000000')}"><input data-k="${k}" value="${E(v)}" placeholder="${E(dv || '')}"></span>`;
  else inp = `<input data-k="${k}" value="${E(v)}" ${kind === 'num' ? 'inputmode="decimal"' : ''} ${dis ? 'disabled' : ''}>`;
  return `<tr><td>${l}</td><td>${inp}</td></tr>`;
}
// Color efectivo por defecto (lo que se ve aunque el campo esté vacío): botón relleno = acento del formulario.
function dflt(c, k) {
  if (['input', 'textarea', 'select'].includes(c.t)) return { bg: '#ffffff', color: '#1c1b1f', bc: '#cccccc' }[k] || '';
  if (c.t !== 'button') return '';
  const v = c.p.variant || 'filled', ac = S.form.color;
  if (k === 'bg') return v === 'filled' ? ac : v === 'danger' ? '#b3261e' : '';
  if (k === 'color') return (v === 'filled' || v === 'danger') ? '#ffffff' : ac;
  if (k === 'bc') return v === 'outlined' ? ac : '';
  return '';
}

// ── Panel inferior: Ajustes (deslizadores) / Salida ────────────────
const sideTab = t => { const sd = $('#side'); sd.classList.toggle('t-files', t === 'files'); sd.classList.toggle('t-props', t === 'props'); sd.classList.toggle('t-tree', t === 'tree'); if (t === 'tree' && window.renderCtree) renderCtree(); document.querySelectorAll('#stabs .ot').forEach(b => b.classList.toggle('on', b.dataset.s === t)); try { sv('stab', t); } catch (e) {} };
document.querySelectorAll('#stabs .ot').forEach(b => b.onclick = () => sideTab(b.dataset.s));
const outTab = t => { const w = $('#outw'); w.classList.toggle('ad', t === 'ad'); w.classList.toggle('pr', t === 'prob'); w.classList.toggle('sr', t === 'srch'); document.querySelectorAll('#outw .ot').forEach(b => b.classList.toggle('on', b.dataset.o === t)); };
document.querySelectorAll('#outw .ot').forEach(b => b.onclick = () => outTab(b.dataset.o));
// [clave, etiqueta, mín, máx, paso, unidad]
const SL = { radius: ['radius', 'Esquinas', 0, 50, 1, 'px'], pad: ['pad', 'Relleno', 0, 160, 1, 'px'], gap: ['gap', 'Separación', 0, 300, 1, 'px'], size: ['size', 'Letra', 8, 72, 1, 'px'], opacity: ['opacity', 'Opacidad', 10, 100, 1, '%'], bw: ['bw', 'Borde', 0, 12, 1, 'px'] };
const TEXTY = new Set(['label', 'h1', 'h2', 'h3', 'p', 'link', 'button', 'badge', 'chip', 'input', 'textarea', 'select', 'check', 'radio', 'switch', 'number', 'date', 'list', 'table']);
function adjTarget() {
  const c = cur(), a = [];
  if (!c) {
    const F = S.form;
    return { who: F.title + ' (Form)', rows: [['@w', 'Ancho', 200, 1600, 10, 'px', F.w], ['@h', 'Alto', 200, 1200, 10, 'px', F.h], ['@radius', 'Esquinas', 0, 32, 1, 'px', +F.radius || 0]], colors: [['bg', 'Fondo', F.bg || '#ffffff'], ['bg2', 'Degradado', F.bg2 || F.bg || '#6200ee'], ['fg', 'Texto', F.fg || '#1c1c1e'], ['color', 'Color', F.color]], bgrows: [['bgang', 'Ángulo', 0, 360, 5, '°', num(F.bgang) ? +F.bgang : 135], ['bgov', 'Velo', 0, 80, 5, '%', num(F.bgov) ? +F.bgov : 0]], form: true };
  }
  const p = c.p, v = k => num(p[k]) ? +p[k] : (k === 'opacity' ? 100 : 0);
  if (isCont(c) && c.t !== 'shell') { a.push(['pad', ...SL.pad.slice(1), v('pad')], ['gap', ...SL.gap.slice(1), v('gap')]); }
  if (!isCont(c)) {
    if (!flow()) a.push(['@cw', 'Ancho', 8, 800, 2, 'px', c.w], ['@ch', 'Alto', 8, 800, 2, 'px', c.h]);
    else if (SIZED.has(c.t)) a.push(['fw', 'Ancho', 20, 800, 2, 'px', num(p.fw) ? +p.fw : c.w], ['@ch', 'Alto', 8, 600, 2, 'px', c.h]);
  }
  if (T[c.t][6] !== 0 || c.t === 'card') {
    a.push(['radius', ...SL.radius.slice(1), Math.min(50, v('radius'))]);
    if (TEXTY.has(c.t)) a.push(['size', ...SL.size.slice(1), v('size') || 14]);
    a.push(['bw', ...SL.bw.slice(1), v('bw')], ['opacity', ...SL.opacity.slice(1), v('opacity')]);
  }
  return { who: c.id, rows: a, colors: T[c.t][6] !== 0 ? [['bg', 'Fondo', p.bg || '#ffffff'], ['color', 'Texto', p.color || '#1c1c1e']] : [], pill: T[c.t][6] !== 0 };
}

const relPath = (fromFile, to) => {   // ruta de `to` relativa a la carpeta de `fromFile`
  const a = fromFile.split('/').slice(0, -1), b = to.split('/'); let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  return [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/');
};
const projImages = () => { const pr = S.projects.find(p => (S.active || '').startsWith(p.name + '/')); return pr ? pr.files.filter(f => IMG.has(ext(f))).map(f => relPath(S.active, f)) : []; };
const ALG = (p, v, ico, tip, on) => `<button class="b ab${on ? ' on' : ''}" data-p="${p}" data-v="${v}" title="${tip}"><i class="ti ti-${ico}"></i></button>`;
const HKEY = c => ['row', 'bar', 'status', 'tabbar'].includes(c.t) ? 'justify' : 'items';
function alignBtns(c) {
  const g = [];
  if (['label', 'h1', 'h2', 'h3', 'p', 'link'].includes(c.t)) g.push(`<span class="alg" title="Alinear el texto"><em class="algl">Texto</em>${[['left', 'align-left'], ['center', 'align-center'], ['right', 'align-right']].map(([v, i]) => ALG('align', v, i, 'Texto ' + v, c.p.align === v)).join('')}</span>`);
  if (c.t !== 'shell') g.push(`<span class="alg" title="Posición del control dentro de su contenedor"><em class="algl">Control</em>${[['start', 'layout-align-left', 'izquierda'], ['center', 'layout-align-center', 'centro'], ['end', 'layout-align-right', 'derecha']].map(([v, i, t]) => ALG('self', v, i, 'Control a la ' + t, c.p.self === v)).join('')}</span>`);
  if (isCont(c) && !['shell', 'main'].includes(c.t)) { const k = HKEY(c); g.push(`<span class="alg" title="Posición de lo que hay dentro de este contenedor"><em class="algl">Contenido</em>${[['start', 'layout-align-left', 'izquierda'], ['center', 'layout-align-center', 'centro'], ['end', 'layout-align-right', 'derecha']].map(([v, i, t]) => ALG(k, v, i, 'Contenido a la ' + t, c.p[k] === v)).join('')}</span>`); }
  return g.join('');
}
const imgPicker = (key, cur0) => { const l = projImages(); return `<label class="sl co"><span>Imagen</span><select data-k="${key}"><option value="">(ninguna)</option>${l.map(x => `<option ${x === cur0 ? 'selected' : ''}>${E(x)}</option>`).join('')}${cur0 && !l.includes(cur0) ? `<option selected>${E(cur0)}</option>` : ''}</select></label><button class="b" id="adImp" title="Elegir una imagen y copiarla a assets/img del proyecto">Importar…</button>`; };
function importImg() {
  const pr = (S.active || '').split('/')[0]; if (!pr) return status('Abre un proyecto primero', true);
  window.__img_picked = async r => {
    window.__img_picked = null; if (!r) return;
    if (r.error) return status(r.error, true);
    await loadList(); adjSet(cur() ? 'src' : 'bgimg', relPath(S.active, r)); touch(); render(); props(); adj(); status('Imagen guardada en ' + r);
  };
  _call('importimg', { dir: pr + '/assets/img' }).then(x => { if (x && x.ok === false) status(x.error || 'No se pudo importar', true); }).catch(e => status('Importar: ' + e.message + ' (¿recompilaste studio.exe?)', true));
}
function adj() {
  const A = $('#adj'); if (!A) return;
  if (S.mode !== 'visual' || !S.managed) { A.innerHTML = '<div class="adn">Los ajustes están disponibles en formularios del diseñador.</div>'; return; }
  const t = adjTarget(), c = cur();
  A.innerHTML = `<div class="adh">${E(t.who)}</div><div class="adg">` +
    (c && !t.form ? alignBtns(c) : '') + (c && ['img', 'avatar'].includes(c.t) ? imgPicker('src', c.p.src) : '') +
    t.rows.map(r => `<label class="sl"><span>${r[1]}</span><input type="range" data-k="${r[0]}" data-u="${r[5]}" min="${r[2]}" max="${r[3]}" step="${r[4]}" value="${r[6]}"><b>${r[6]}${r[5]}</b></label>`).join('') +
    (t.pill ? `<button class="b" id="adPill" title="Totalmente redondeado">●</button>` : '') +
    (t.bgrows || []).map(r => `<label class="sl"><span>${r[1]}</span><input type="range" data-k="${r[0]}" data-u="${r[5]}" min="${r[2]}" max="${r[3]}" step="${r[4]}" value="${r[6]}"><b>${r[6]}${r[5]}</b></label>`).join('') +
    (t.form ? imgPicker('bgimg', S.form.bgimg) + `<label class="sl co"><span>Ajuste</span><select data-k="bgfit">${['cover', 'contain', 'repeat'].map(o => `<option ${o === (S.form.bgfit || 'cover') ? 'selected' : ''}>${o}</option>`).join('')}</select></label><button class="b" id="adNoBg" title="Quitar degradado e imagen">✕ fondo</button>` : '') +
    (t.colors || []).map(r => `<label class="sl co"><span>${r[1]}</span><input type="color" data-k="${r[0]}" value="${/^#[0-9a-f]{6}$/i.test(r[2]) ? r[2] : '#ffffff'}"></label>`).join('') + '</div>';
}
const adjSet = (k, v) => {
  const c = cur();
  if (!c) { if (k === '@w') S.form.w = +v; else if (k === '@h') S.form.h = +v; else if (k === '@radius') S.form.radius = v; else S.form[k] = v; }
  else if (k === '@cw') c.w = +v; else if (k === '@ch') c.h = +v; else {
    c.p[k] = String(v);
    if (k === 'gap' && isCont(c)) { const ks = kids(c.id); if (ks.length === 1 && ['row', 'col', 'grid'].includes(ks[0].t)) ks[0].p.gap = String(v); }   // tarjeta con una sola fila/columna dentro: la separación se ve en ésta
  }
};
$('#adj').addEventListener('input', e => {
  const t = e.target; if (!S.managed || !t.dataset.k) return;
  adjSet(t.dataset.k, t.value);
  if (t.type === 'range' && t.nextElementSibling) t.nextElementSibling.textContent = t.value + (t.dataset.u || '');
  S.code = gen(); if (S.edReady) S.setEd(S.code); S.dirty.add(S.active); mark();
  render();
});
$('#adj').addEventListener('change', e => { if (!S.managed || !e.target.dataset.k) return; adjSet(e.target.dataset.k, e.target.value); touch(); render(); props(); });
$('#adj').addEventListener('click', e => { const ab = e.target.closest('.ab'); if (ab && cur()) { const c = cur(), k = ab.dataset.p, v = ab.dataset.v; c.p[k] = c.p[k] === v ? '' : v; if (!c.p[k]) delete c.p[k]; touch(); render(); props(); adj(); return; }
  if (e.target.id === 'adImp') return importImg();
  if (e.target.id === 'adPill' && cur()) { cur().p.radius = '999'; touch(); render(); props(); adj(); } if (e.target.id === 'adNoBg' && !cur()) { S.form.bg2 = ''; S.form.bgimg = ''; S.form.bgov = ''; touch(); render(); props(); adj(); } });
function props() {
  const P = $('#props'), c = cur();
  if (S.mode !== 'visual') { adj(); return P.innerHTML = ''; }
  const opts = `<option value="">${E(S.form.title)} (Form)</option>` + S.ctl.map(x => `<option ${x.id === S.sel ? 'selected' : ''} value="${E(x.id)}">${E(x.id)}</option>`).join('');
  let rows;
  if (c) {
    const kr = keys(c.t).map(([k, l, kind]) => [k, l, kind, c.p[k] ?? '', dflt(c, k)]);
    rows = flow()
      ? [['id', 'Name', 'text', c.id], ...kr, ['grow', 'Grow', 'bool', c.p.grow || 0], ['fw', 'Width px', 'num', c.p.fw || ''], ['self', 'Self', ['', 'start', 'center', 'end'], c.p.self || '']]   // el contenedor coloca el control
      : [['id', 'Name', 'text', c.id], ['x', 'Left', 'num', c.x], ['y', 'Top', 'num', c.y], ['w', 'Width', 'num', c.w], ['h', 'Height', 'num', c.h], ...kr];
  }
  else rows = [['title', 'Caption', 'text', S.form.title], ['w', 'Width', 'num', S.form.w], ['h', 'Height', 'num', S.form.h], ['layout', 'Layout', ['Flujo', 'Libre'], flow() ? 'Flujo' : 'Libre'], ['native', 'Destino', ['Web', 'Nativo'], +S.form.native ? 'Nativo' : 'Web'], ...(+S.form.native ? [['lang', 'Lenguaje', Object.keys(LANGS), S.form.lang || 'Spork']] : []), ['color', 'Color', 'color', S.form.color], ['bg', 'Fondo', 'color', S.form.bg || '', '#ffffff'], ['fg', 'Texto', 'color', S.form.fg || '', '#1c1c1e'], ['bg2', 'Degradado a', 'color', S.form.bg2 || '', '#6200ee'], ['bgimg', 'Imagen fondo', 'text', S.form.bgimg || ''], ['bgfit', 'Ajuste', ['cover', 'contain', 'repeat'], S.form.bgfit || 'cover'],
    ['font', 'Fuente', FONTS, S.form.font || ''], ['radius', 'Radio', 'range', S.form.radius ?? '', 8], ['dark', 'Modo oscuro', 'bool', S.form.dark || 0],
    ['state', 'Estado', 'multi', S.form.state], ['pagex', 'Código de página', 'multi', S.form.pagex || ''], ['css', 'CSS', 'ro', themeText(S.form)]];
  P.innerHTML = `<select>${opts}</select><table>${rows.map(r => row(r[0], r[1], r[2], r[3], !S.managed, r[4])).join('')}</table>`;
  adj();
}
$('#props').addEventListener('input', e => {
  const t = e.target; if (t.type !== 'range' || !S.managed || !t.dataset.k) return;
  S.form[t.dataset.k] = t.value; if (t.nextElementSibling) t.nextElementSibling.textContent = t.value; touch(); render();
  const ta = $('#props textarea[readonly]'); if (ta) ta.value = themeText(S.form);
});
$('#props').addEventListener('change', e => {
  if (e.target.tagName === 'SELECT' && !e.target.dataset.k) return select(e.target.value || null);
  const k = e.target.dataset.k; if (!k || !S.managed) return;
  if (k === 'layout' && !cur()) return setLayout(e.target.value === 'Flujo' ? 'flow' : 'free');
  if (k === 'native' && !cur()) { S.form.native = e.target.value === 'Nativo' ? '1' : '0'; touch(); render(); props(); return; }
  let v = e.target.type === 'checkbox' ? (e.target.checked ? '1' : '0') : e.target.value; const c = cur();
  if (c) {
    if (k === 'id') { v = v.trim().replace(/\W/g, ''); if (!v || S.ctl.some(x => x !== c && x.id === v)) return props(); c.id = S.sel = v; }
    else if (['x', 'y', 'w', 'h'].includes(k)) c[k] = Math.max(0, +v || 0);
    else c.p[k] = v;
  } else S.form[k] = ['w', 'h'].includes(k) ? Math.max(100, +v || 0) : v;
  touch(); render(); props();
});

// Rueda del ratón sobre un deslizador: cambia su valor (arriba = más)
let __wheelT = null;
document.addEventListener('wheel', e => {
  const r = e.target; if (!r || r.tagName !== 'INPUT' || r.type !== 'range' || r.disabled) return;
  e.preventDefault();
  const step = +r.step > 0 ? +r.step : 1, min = r.min !== '' ? +r.min : 0, max = r.max !== '' ? +r.max : 100;
  const dir = e.deltaY < 0 ? 1 : -1, mult = e.shiftKey ? 10 : 1;
  const nv = Math.min(max, Math.max(min, +r.value + dir * step * mult));
  if (nv === +r.value) return;
  r.value = nv; r.dispatchEvent(new Event('input', { bubbles: true }));
  clearTimeout(__wheelT); const el = r;
  __wheelT = setTimeout(() => el.isConnected && el.dispatchEvent(new Event('change', { bubbles: true })), 250);
}, { passive: false });

// ── Vista previa: la app REAL compilada, en una ventana spkui independiente (fuera del IDE) ──
let pvSeq = 0, pvTimer = 0;
const metaN = (k, d) => { const m = new RegExp('^#\\s*@' + k + '\\s+"?([^"\\n]*?)"?\\s*$', 'm').exec(S.code); return m ? m[1] : d; };
const pvBtn = () => { const b = document.getElementById('pvDockBtn'); if (b) b.style.display = (S.pvOpen && S.pvMode === 'win') ? '' : 'none'; };
const pvUi = on => { S.pvOpen = on; document.querySelector('#tabs [data-t=preview]').classList.toggle('on', on); pvBtn(); };
// Cerrar la ventana de vista previa con la X la devuelve al IDE (acoplada); las llamadas propias a pv_close no cuentan
const pvCloseWin = () => { S.pvQuiet = true; setTimeout(() => { S.pvQuiet = false; }, 1500); return _call('pv_close', {}).catch(() => { }); };
window.__pv_closed = () => { if (S.pvQuiet) return; if (S.pvMode === 'win' && S.pvOpen) setPvMode('dock'); else pvUi(false); };     // el backend avisa cuando cierras la ventana de vista previa
async function preview() {
  if (!S.pvOpen || !S.active) return;
  if (!isGui(S.code)) { if (S.pvMode === 'dock') { dockClear('Este archivo no es visual: la vista previa solo funciona con import "web"'); document.getElementById('pderr').style.display = 'none'; } return status('La vista previa solo funciona con proyectos visuales (import "web")', true); }
  if (S.pvMode === 'dock') return dockPreview();
  const w = +metaN('windowW', S.form.w) || 390, h = +metaN('windowH', S.form.h) || 350;
  const title = metaN('title', /app\s+"([^"]*)"/.exec(S.code)?.[1] || 'Form1');
  const seq = ++pvSeq; status('Compilando vista previa…');
  if (S.dirty.has(S.active) && !(await save(true))) return status('No se pudo guardar el archivo antes de compilar', true);
  try {
    const r = await _call('pv_show', { name: S.active, title, w: w + 16, h: h + 39 }, 120000); if (seq !== pvSeq) return;
    if (!r || r.ok === false) { const er = (r?.errors?.length ? r.errors : [r?.error || 'error desconocido']).map(x => String(x).replace(/[\uFFFD\x1b]*\[[0-9;]*m[\uFFFD]*/g, '')); er.forEach(x => out('✘ ' + x, 'e')); return status('Vista previa: error de compilación', true); }
    status('Vista previa actualizada');
  } catch (e) { if (seq === pvSeq) { out('✘ Vista previa: ' + e.message, 'e'); status('Vista previa: ' + e.message, true); } }
}
// Modo de la vista previa: 'dock' (acoplada a la derecha del IDE) o 'win' (ventana spkui independiente)
S.pvMode = (() => { try { return localStorage.getItem('spk_pvmode') === 'win' ? 'win' : 'dock'; } catch (e) { return 'dock'; } })();
const pvDockOn = on => { const m = document.getElementById('main'); if (m) m.classList.toggle('pvd', on); };
function pvDockFit() {
  const bd = document.getElementById('pdbody'), fr = document.getElementById('pdframe'); if (!bd || !fr || !fr.dataset.w) return;
  const w = +fr.dataset.w, h = +fr.dataset.h, wrap = document.getElementById('pdwrap');
  const sc = Math.min(1, (bd.clientWidth - 32) / w, (bd.clientHeight - 32) / h) || 1;
  fr.style.width = w + 'px'; fr.style.height = h + 'px'; fr.style.transform = 'scale(' + sc + ')';
  wrap.style.width = Math.round(w * sc) + 'px'; wrap.style.height = Math.round(h * sc) + 'px';
  document.getElementById('pdzoom').textContent = Math.round(sc * 100) + '%';
}
function dockClear(msg) {   // no dejar la app del archivo anterior cuando este no se puede mostrar
  const fr = document.getElementById('pdframe'); if (!fr) return;
  fr.querySelector('iframe').srcdoc = ''; fr.dataset.w = ''; document.getElementById('pdwrap').style.display = 'none';
  const e = document.getElementById('pdempty'); e.style.display = ''; e.textContent = msg || '';
}
async function dockPreview() {
  const w = +metaN('windowW', S.form.w) || 390, h = +metaN('windowH', S.form.h) || 350;
  const title = metaN('title', /app\s+"([^"]*)"/.exec(S.code)?.[1] || 'Form1');
  const seq = ++pvSeq; status('Compilando vista previa…');
  if (S.dirty.has(S.active) && !(await save(true))) return status('No se pudo guardar el archivo antes de compilar', true);
  const err = document.getElementById('pderr');
  try {
    const r = await _call('preview', { name: S.active }, 120000); if (seq !== pvSeq) return;
    if (!r || r.ok === false) { const er = (r?.errors?.length ? r.errors : [r?.error || 'error desconocido']).map(x => String(x).replace(/[\uFFFD\x1b]*\[[0-9;]*m[\uFFFD]*/g, '')); er.forEach(x => out('✘ ' + x, 'e')); dockClear('No se pudo compilar la vista previa de este archivo'); err.style.display = 'block'; err.textContent = er.join('\n'); return status('Vista previa: error de compilación', true); }
    err.style.display = 'none';
    const pdir = S.active.replace(/\\/g, '/').split('/').slice(0, -1).join('/'), wb = '/workspace/' + pdir + '/assets/';
    let html = r.html.split('src="assets/').join('src="' + wb).split("url('assets/").join("url('" + wb).split('poster="assets/').join('poster="' + wb)
      .split("fetch('./assets/").join("fetch('" + wb).split('fetch("./assets/').join('fetch("' + wb);   // wasm/json que carga el JS de la app
    if (!html.includes('<base ')) html = html.includes('<head>') ? html.replace('<head>', '<head><base href="/workspace/' + pdir + '/">') : '<base href="/workspace/' + pdir + '/">' + html;   // el resto de rutas relativas, contra la carpeta del proyecto
    const fr = document.getElementById('pdframe'); fr.dataset.w = w; fr.dataset.h = h;
    document.getElementById('pdt').textContent = title; document.getElementById('pdempty').style.display = 'none'; document.getElementById('pdwrap').style.display = 'block';
    fr.querySelector('iframe').srcdoc = html; pvDockFit(); status('Vista previa actualizada');
  } catch (e) { if (seq === pvSeq) { out('✘ Vista previa: ' + e.message, 'e'); dockClear('No se pudo compilar la vista previa de este archivo'); status('Vista previa: ' + e.message, true); } }
}
function togglePv(on = !S.pvOpen) {
  pvUi(on);
  if (on) { if (S.pvMode === 'dock') { pvDockOn(true); pvCloseWin(); } else pvDockOn(false); preview(); }
  else { pvDockOn(false); pvCloseWin(); }
}
function setPvMode(m) {
  S.pvMode = m; try { localStorage.setItem('spk_pvmode', m); } catch (e) { }
  pvBtn();
  if (S.pvOpen) { pvDockOn(m === 'dock'); if (m === 'dock') pvCloseWin(); preview(); } else togglePv(true);
}
(function () {
  const side = document.getElementById('side'), main = document.getElementById('main'); if (!side || !main) return;
  const d = document.createElement('div'); d.id = 'pvdock';
  d.innerHTML = '<div id="pdh"><span class="ttl"><i class="ti ti-device-mobile"></i><span id="pdt">Vista previa</span></span><span class="sp"></span>' +
    '<button class="b" id="pdre" title="Recompilar"><i class="ti ti-refresh"></i></button>' +
    '<button class="b" id="pdwin" title="Sacar a una ventana"><i class="ti ti-external-link"></i></button>' +
    '<button class="b" id="pdx" title="Cerrar vista previa"><i class="ti ti-minus"></i></button></div>' +
    '<div id="pdbody"><div id="pdempty">Abre un proyecto visual (import "web")<br>para ver aquí la app.</div><div id="pdwrap" style="display:none"><div id="pdframe"><iframe></iframe></div></div><div id="pdzoom"></div><div id="pderr"></div></div>';
  main.insertBefore(d, side);
  document.getElementById('pdre').onclick = () => preview();
  document.getElementById('pvDockBtn').onclick = () => setPvMode('dock');
  document.getElementById('pdwin').onclick = () => setPvMode('win');
  document.getElementById('pdx').onclick = () => togglePv(false);
  new ResizeObserver(pvDockFit).observe(document.getElementById('pdbody'));
  const g = document.createElement('div'); g.className = 'gv gl'; d.appendChild(g);
  g.addEventListener('pointerdown', e => {
    e.preventDefault(); document.body.style.userSelect = 'none';
    const mv = ev => { const r = side.getBoundingClientRect(); const w = Math.max(240, Math.min(900, r.left - ev.clientX)); main.style.setProperty('--pw', w + 'px'); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); document.body.style.userSelect = ''; };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
})();
// Se actualiza sola un instante después de cada cambio (diseño o código); si no compila, la ventana conserva la última versión buena.
const schedulePv = () => { if (!S.pvOpen) return; clearTimeout(pvTimer); pvTimer = setTimeout(preview, 900); };

// ── Archivos ────────────────────────────────────────────────────────
function treeOf(files) {
  const root = { d: {}, f: [] };
  for (const f of files) { let n = root; const p = f.split('/').slice(1); p.slice(0, -1).forEach(s => n = n.d[s] ??= { d: {}, f: [] }); n.f.push(f); }
  return root;
}
// Icono por tipo de archivo (tabler): el rayo es de la familia Spork; el resto, el suyo. [icono, clase de color]
const FILEICO = { spk: ['bolt', 'ic-spk'], htv: ['bolt', 'ic-spk'], htx: ['bolt', 'ic-spk'], wsk: ['bolt', 'ic-spk'],
  py: ['brand-python', 'ic-py'], kt: ['brand-kotlin', 'ic-kt'], kts: ['brand-kotlin', 'ic-kt'], rs: ['brand-rust', 'ic-rs'], js: ['brand-javascript', 'ic-js'], mjs: ['brand-javascript', 'ic-js'],
  ts: ['brand-typescript', 'ic-ts'], html: ['brand-html5', 'ic-html'], htm: ['brand-html5', 'ic-html'], css: ['brand-css3', 'ic-css'], json: ['braces', 'ic-json'],
  md: ['markdown', 'ic-md'], txt: ['file-text', ''], log: ['file-text', ''], cs: ['brand-c-sharp', 'ic-cs'], go: ['brand-golang', 'ic-go'], php: ['brand-php', 'ic-php'],
  java: ['coffee', 'ic-java'], c: ['file-code', 'ic-c'], h: ['file-code', 'ic-c'], cpp: ['brand-cpp', 'ic-c'], sh: ['terminal-2', ''], bat: ['terminal-2', ''], cmd: ['terminal-2', ''],
  zip: ['file-zip', ''], db: ['database', ''], sqlite: ['database', ''], mp3: ['music', ''], wav: ['music', ''], ogg: ['music', ''], mp4: ['video', ''], webm: ['video', ''],
  exe: ['file-settings', ''], dll: ['file-settings', ''], so: ['file-settings', ''] };
const fileIco = (nm, x) => IMG.has(x) ? ['photo', 'ic-img'] : (FILEICO[x] || ['file', '']);
function renderTree() {
  const T0 = $('#tree'); T0.innerHTML = '';
  if (!S.projects.length) { T0.innerHTML = '<div class="fi dir">Sin proyectos — pulsa Nuevo</div>'; return; }
  const rw = (txt, pad, cls, fn, title, ctx, ico) => { const d = document.createElement('div'); d.className = 'fi ' + cls; d.style.paddingLeft = pad + 'px'; if (ico) { const i = document.createElement('i'); i.className = 'ti ti-' + ico[0] + ' fic ' + (ico[1] || ''); d.appendChild(i); const sp = document.createElement('span'); sp.textContent = txt; d.appendChild(sp); } else d.textContent = txt; d.title = title || txt; d.onclick = () => { if (ctx) S.ctxT = ctx; fn(); }; if (ctx) d.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); showCtx(e, ctx); }; T0.appendChild(d); };
  const walk = (n, key, depth) => {
    for (const k of Object.keys(n.d).sort()) {
      const kk = key + '/' + k, o = S.open.has(kk);
      rw(k, 10 + depth * 12, 'dir', () => { o ? S.open.delete(kk) : S.open.add(kk); renderTree(); }, kk, { path: kk, dir: true }, [o ? 'folder-open' : 'folder', 'ic-dir']);
      if (o) walk(n.d[k], kk, depth + 1);
    }
    for (const f of n.f.sort()) {
      const nm = f.split('/').pop(), x = ext(nm);
      rw(nm + (S.dirty.has(f) ? ' ●' : ''), 10 + depth * 12, f === S.active ? 'on' : '', () => openFile(f), f, { path: f, dir: false }, fileIco(nm, x));
    }
  };
  for (const p of S.projects) {
    const o = S.open.has(p.name);
    rw(p.name, 6, 'dir', () => { o ? S.open.delete(p.name) : S.open.add(p.name); renderTree(); }, p.name, { path: p.name, dir: true, root: true }, [o ? 'folder-open' : 'folder', 'ic-dir']);
    if (o) walk(treeOf(p.files), p.name, 1);
  }
}

// ── Menú contextual del árbol: cortar / copiar / pegar / cambiar nombre / eliminar ──
const fsBase = p => p.split('/').pop(), fsDir = p => p.split('/').slice(0, -1).join('/');
const fsAll = () => { const a = new Set(); for (const p of S.projects) { a.add(p.name); for (const f of p.files) { a.add(f); const q = f.split('/'); for (let i = 1; i < q.length; i++) a.add(q.slice(0, i).join('/')); } } return a; };
function fsUnique(path) {
  const all = fsAll(); if (!all.has(path)) return path;
  const d = fsDir(path), b = fsBase(path), i = b.lastIndexOf('.'), n = i > 0 ? b.slice(0, i) : b, x = i > 0 ? b.slice(i) : '';
  for (let k = 1; ; k++) { const c = (d ? d + '/' : '') + n + ' copia' + (k > 1 ? ' ' + k : '') + x; if (!all.has(c)) return c; }
}
function fsModal(msg, input, okTxt) {
  return new Promise(res => {
    const bg = document.createElement('div'); bg.className = 'fsmod';
    const bx = document.createElement('div'); bx.className = 'fsbox';
    const t = document.createElement('div'); t.textContent = msg; bx.appendChild(t);
    let inp = null; if (input !== null) { inp = document.createElement('input'); inp.value = input; bx.appendChild(inp); }
    const bt = document.createElement('div'); bt.className = 'fsbt';
    const no = document.createElement('button'); no.className = 'b'; no.textContent = 'Cancelar';
    const ok = document.createElement('button'); ok.className = 'b pri'; ok.textContent = okTxt || 'Aceptar';
    bt.append(no, ok); bx.appendChild(bt); bg.appendChild(bx); document.body.appendChild(bg);
    const end = v => { bg.remove(); res(v); };
    no.onclick = () => end(null); ok.onclick = () => end(inp ? inp.value.trim() : true);
    bg.onmousedown = e => { if (e.target === bg) end(null); };
    bx.onkeydown = e => { if (e.key === 'Escape') end(null); if (e.key === 'Enter') ok.click(); };
    (inp || ok).focus(); if (inp) { const i = inp.value.lastIndexOf('.'); inp.setSelectionRange(0, i > 0 ? i : inp.value.length); }
  });
}
async function fsDo(op, from, to, dir) {
  try { const r = await _call('fsop', { op, from, to, dir: !!dir }, 60000); if (r && r.ok === false) { status(r.error || 'Error', true); return false; } return true; }
  catch (e) { status('Error: ' + e.message, true); return false; }
}
function fsRemap(from, to) {   // actualiza caché / pestaña activa tras renombrar o mover
  for (const m of [S.cache]) for (const k of Object.keys(m)) if (k === from || k.startsWith(from + '/')) { m[to + k.slice(from.length)] = m[k]; delete m[k]; }
  const d = [...S.dirty].map(k => (k === from || k.startsWith(from + '/')) ? to + k.slice(from.length) : k); S.dirty = new Set(d);
  if (S.active === from || S.active.startsWith(from + '/')) { S.active = to + S.active.slice(from.length); $('#fn').textContent = S.active; }
  const o = [...S.open].map(k => (k === from || k.startsWith(from + '/')) ? to + k.slice(from.length) : k); S.open = new Set(o);
}
async function fsPaste(target) {
  const c = S.clip; if (!c) return;
  const dd = target.dir ? target.path : fsDir(target.path); if (!dd) return;
  let dest = dd + '/' + fsBase(c.path);
  if (dest === c.path && c.cut) return;
  if (c.dir && (dest === c.path || dest.startsWith(c.path + '/'))) return status('No se puede pegar una carpeta dentro de sí misma', true);
  if (c.cut) { if (fsAll().has(dest)) return status('Ya existe: ' + dest, true); }
  else dest = fsUnique(dest);
  if (!(await fsDo(c.cut ? 'rename' : 'copy', c.path, dest, c.dir))) return;
  if (c.cut) { fsRemap(c.path, dest); S.clip = null; }
  S.open.add(dd); await loadList(); status((c.cut ? 'Movido: ' : 'Copiado: ') + dest);
}
async function fsRename(t) {
  const nn = await fsModal('Cambiar nombre', fsBase(t.path), 'Renombrar'); if (!nn || nn === fsBase(t.path)) return;
  if (/[\\/:*?"<>|&%^`]/.test(nn)) return status('Nombre no válido', true);
  const to = (fsDir(t.path) ? fsDir(t.path) + '/' : '') + nn;
  if (fsAll().has(to)) return status('Ya existe: ' + to, true);
  if (!(await fsDo('rename', t.path, to, t.dir))) return;
  fsRemap(t.path, to); await loadList(); status('Renombrado: ' + to);
}
async function fsDelete(t) {
  if (!(await fsModal('¿Eliminar «' + fsBase(t.path) + '»' + (t.dir ? ' y todo su contenido' : '') + '? No se puede deshacer.', null, 'Eliminar'))) return;
  if (!(await fsDo('delete', t.path, '', t.dir))) return;
  for (const k of Object.keys(S.cache)) if (k === t.path || k.startsWith(t.path + '/')) delete S.cache[k];
  for (const k of [...S.dirty]) if (k === t.path || k.startsWith(t.path + '/')) S.dirty.delete(k);
  if (S.active === t.path || S.active.startsWith(t.path + '/')) { S.active = ''; $('#fn').textContent = ''; mark(); }
  if (S.clip && (S.clip.path === t.path || S.clip.path.startsWith(t.path + '/'))) S.clip = null;
  await loadList(); status('Eliminado: ' + t.path);
}
function hideCtx() { document.querySelectorAll('.fsctx').forEach(m => m.remove()); }
function showCtx(e, t) {
  hideCtx();
  const m = document.createElement('div'); m.className = 'fsctx';
  const it = (txt, key, fn, off) => { const d = document.createElement('div'); d.className = 'fsit' + (off ? ' off' : ''); d.innerHTML = '<span></span><kbd>' + key + '</kbd>'; d.firstChild.textContent = txt; if (!off) d.onclick = () => { hideCtx(); fn(); }; m.appendChild(d); };
  it('Cortar', 'Ctrl+X', () => { S.clip = { path: t.path, dir: t.dir, cut: true }; status('Cortado: ' + t.path); }, t.root);
  it('Copiar', 'Ctrl+C', () => { S.clip = { path: t.path, dir: t.dir, cut: false }; status('Copiado: ' + t.path); }, t.root);
  it('Pegar', 'Ctrl+V', () => fsPaste(t), !S.clip);
  m.appendChild(Object.assign(document.createElement('hr')));
  it('Cambiar nombre', 'F2', () => fsRename(t));
  it('Eliminar', 'Supr', () => fsDelete(t));
  document.body.appendChild(m);
  m.style.left = Math.min(e.clientX, innerWidth - m.offsetWidth - 4) + 'px'; m.style.top = Math.min(e.clientY, innerHeight - m.offsetHeight - 4) + 'px';
  S.ctxT = t;
}
document.addEventListener('mousedown', e => { if (!e.target.closest('.fsctx')) hideCtx(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') hideCtx();
  if (e.target.closest && e.target.closest('input,textarea,.monaco-editor')) return;   // no pisar el editor
  const t = S.ctxT; if (!t || !S.projects.length) return;
  if ((e.ctrlKey || e.metaKey) && !t.root && (e.key === 'x' || e.key === 'c')) { e.preventDefault(); S.clip = { path: t.path, dir: t.dir, cut: e.key === 'x' }; status((e.key === 'x' ? 'Cortado: ' : 'Copiado: ') + t.path); }
  if ((e.ctrlKey || e.metaKey) && e.key === 'v' && S.clip) { e.preventDefault(); fsPaste(t); }
  if (e.key === 'F2') { e.preventDefault(); fsRename(t); }
  if (e.key === 'Delete') { e.preventDefault(); fsDelete(t); }
});
async function loadList() {
  try {
    const { projects } = await apiListFiles();
    S.projects = (projects || []).map(p => ({ name: p.name, files: p.files.map(f => String(f).replace(/\\/g, '/')) }));
    if (!S.open.size && S.projects[0]) S.open.add(S.projects[0].name);
    status(`${S.projects.length} proyecto(s)`);
  } catch (e) { S.projects = []; status('Sin servidor: ' + e.message, true); }
  renderTree();
}
// wasm { … } dentro de una app (modo antiguo) → fichero aparte #@wasm-spk + import "wasm=…". Mecánico: el cuerpo se mueve tal cual;
// el modo #@wasm-spk puede pedir locales tipados (x: f64 = …) y `fn f(..) -> tipo`, así que hay que revisarlo antes de ejecutar el módulo.
async function convertWasmBlock() {
  try {
    syncCode();
    if (!S.active || !/\.spk$/.test(S.active)) return out('✘ Abre el .spk que contiene el bloque wasm { }', 'e');
    if (S.managed) return out('✘ Este archivo lo gestiona el diseñador: conviértelo a mano o ábrelo en Código', 'e');
    const code = S.code, m = /^[ \t]*wasmc?[ \t]*\{/m.exec(code);
    if (!m) return out('✘ No hay ningún bloque wasm { } en ' + S.active, 'e');
    let i = code.indexOf('{', m.index), depth = 0, j = i, q = '';
    for (; j < code.length; j++) {
      const ch = code[j];
      if (q) { if (ch === '\\') j++; else if (ch === q) q = ''; continue; }
      if (ch === '"' || ch === "'") { q = ch; continue; }
      if (ch === '{') depth++; else if (ch === '}' && --depth === 0) break;
    }
    if (depth !== 0) return out('✘ No se pudo cerrar el bloque wasm { }', 'e');
    let body = code.slice(i + 1, j).replace(/^\n/, '').replace(/\s+$/, '');
    const ind = Math.min(...body.split('\n').filter(l => l.trim()).map(l => l.match(/^\s*/)[0].length));
    body = body.split('\n').map(l => l.slice(Math.min(ind, l.match(/^\s*/)[0].length))).join('\n');
    const slash = S.active.lastIndexOf('/'), dir = slash >= 0 ? S.active.slice(0, slash + 1) : '', stem = S.active.slice(slash + 1).replace(/\.spk$/, '');
    const modFile = dir + stem + '_wasm.spk', modName = stem;
    const modCode = '#@wasm-spk\n# Generado desde el bloque wasm { } de ' + S.active.slice(slash + 1) + '. Ejecuta este archivo una vez: deja assets/' + modName + '.wasm\n'
      + '# Revisa: aquí los locales suelen ir tipados (x: f64 = 0.0) y las funciones como `fn f(n: i64) -> float_array`.\n' + body + '\n';
    let rest = code.slice(0, m.index) + code.slice(j + 1).replace(/^[ \t]*\n/, '');
    const imp = 'import "wasm=' + modName + '.wasm"';
    const im = [...rest.matchAll(/^[ \t]*import[ \t]+["'][^\n]*$/gm)];
    rest = im.length ? rest.slice(0, im.at(-1).index + im.at(-1)[0].length) + '\n' + imp + rest.slice(im.at(-1).index + im.at(-1)[0].length) : imp + '\n' + rest;
    await apiSave(S.active + '.bak', code);
    if (!(await apiSave(modFile, modCode))) throw new Error('no se pudo escribir ' + modFile);
    S.code = rest; setCode(rest, true); S.dirty.add(S.active); mark(); await save(true);
    try { renderTree(); } catch (e) { }
    out('✓ Bloque wasm { } movido a ' + modFile + ' (copia del original: ' + S.active + '.bak)', 'i');
    out('  Siguiente: abre ' + modFile + ' y pulsa Ejecutar (genera assets/' + modName + '.wasm); luego ejecuta la app. En el JS, las funciones ya devuelven Float64Array (sin .read()).', 'i');
  } catch (e) { out('✘ Convertir wasm: ' + e.message, 'e'); }
}

async function openFile(name, isNew = false) {
  if (S.active && !IMG.has(ext(S.active)) && !BIN.has(ext(S.active))) { syncCode(); S.cache[S.active] = S.code; }
  const x = ext(name); S.active = name; S.sel = null; S.managed = false; S.ctl = []; S.form = { title: 'Form1', w: 390, h: 350, color: '#6200ee', state: '', layout: 'flow' };
  renderTree(); $('#fn').textContent = name; mark();
  if (IMG.has(x)) return showImage(name);
  if (BIN.has(x)) return showView(`Archivo binario (.${E(x)}) — no se puede editar<small>${E(name)}</small>`);
  S.loading = true; S.loadT = Date.now(); if (!/^sin_titulo\//.test(name)) { try { apiSave('_logs/last_open.txt', name); } catch (e) { } }   // mientras carga, S.active ya es el archivo nuevo pero S.code aún es el del anterior: no se debe guardar nada
  try { S.code = S.dirty.has(name) && name in S.cache ? S.cache[name] : (S.cache[name] = (await apiReadFile(name)).content ?? ''); logEv('ABRIR ' + name + ' dirty=' + S.dirty.has(name) + ' ' + sig(S.code)); (S.lastDisk = S.lastDisk || {})[name] = S.code; }
  catch (e) { S.loading = false; return status('No se pudo abrir: ' + e.message, true); }
  $('#view').style.display = 'none';
  S.managed = parse(S.code);
  // Solo un archivo RECIÉN creado (plantilla vacía) pasa a formulario gestionado. Un archivo existente NUNCA se convierte solo:
  // el diseñador lo regeneraría vacío y lo sobrescribiría al guardar. Para uno escrito a mano está el botón «Convertir en formulario».
  if (isNew && !S.managed && isGui(S.code)) {
    S.form.title = /app\s+"([^"]*)"/.exec(S.code)?.[1] || 'Form1'; S.managed = true; S.code = gen(); S.dirty.add(name);
  }
  // Un formulario del diseñador se regenera al abrirlo: así el código en disco (y la vista previa) siempre corresponde con lo que dibuja el diseñador, aunque lo guardó una versión anterior del IDE.
  if (S.managed) { const g2 = gen(); if (g2 !== S.code) { S.code = g2; S.dirty.add(name); } }
  setCode(S.code, true); S.loading = false;
  const g = isGui(S.code); setMode(g ? 'visual' : 'console'); tab(g ? 'design' : 'code'); S.pvHas = false; schedulePv();
}
function showImage(name) {
  const enc = name.split('/').map(encodeURIComponent).join('/'), urls = ['/workspace/' + enc, 'workspace/' + enc, '/' + enc, enc];
  showView(`<small>${E(name)}</small>`);
  const v = $('#view'), im = new Image(); let i = 0;
  im.onerror = () => { if (++i < urls.length) im.src = urls[i]; else v.innerHTML = `No se pudo cargar la imagen<small>${E(name)}</small><small>probado: ${urls.map(E).join(' · ')}</small>`; };
  im.onload = () => status(`${name} (${im.naturalWidth}×${im.naturalHeight}) ← ${urls[i]}`);
  im.src = urls[0]; v.prepend(im);
}
function showView(h) { ['#design', '#code'].forEach(s => $(s).style.display = 'none'); const v = $('#view'); v.style.display = 'flex'; v.innerHTML = h; }
async function save(quiet) {
  if (S.loading && Date.now() - (S.loadT || 0) < 4000) return;
  if (!S.active) { if (!quiet) status('Nada que guardar', true); return; }
  syncCode();
  if (S.managed && S.tab === 'design') S.code = gen();   // el código nunca puede quedarse atrás respecto al diseño
  try {
    const nm = S.active, code = S.code;
    if (S.convertedFrom && S.convertedFrom.name === nm) { try { await apiSave(nm + '.bak', S.convertedFrom.code); out('Copia del original: ' + nm + '.bak', 'i'); } catch (e) {} S.convertedFrom = null; }
    logEv('GUARDAR→ ' + nm + ' ' + sig(code));
    if (!(await apiSave(nm, code))) { logEv('GUARDAR rechazado'); throw new Error('el servidor rechazó el guardado'); }
    // Verificación: el backend da por bueno el guardado aunque Windows rechace la escritura, así que se lee de vuelta y se compara.
    const back = (await apiReadFile(nm)).content;
    logEv('GUARDAR leído de vuelta ' + (back === code ? 'OK' : 'DISTINTO ' + sig(back)));
    if (back === code) (S.lastDisk = S.lastDisk || {})[nm] = code;
    if (S.managed && +S.form.native && LANGS[S.form.lang] && /\.[^./\\]+$/.test(nm)) { try { for (const f of genLangFiles(nm.replace(/\.[^./\\]+$/, ''))) { let ex = null; if (f.once) { try { ex = (await apiReadFile(f.name)).content; } catch (e) { } } if (!ex) await apiSave(f.name, f.code); } out('Lenguaje ' + S.form.lang + ': ' + nm.replace(/\.[^./\\]+$/, '') + ' (código y _ui)', 'i'); } catch (e) { out('✘ Lenguaje: ' + e.message, 'e'); } }
    if (S.managed && +S.form.native && /\.[^./\\]+$/.test(nm)) { try { await apiSave(nm.replace(/([^\/\\]*)\.[^./\\]+$/, 'assets/$1.ui.tree.json'), genUiTree()); } catch (e) {} }   // árbol neutral de ui.js en assets/ (así entra en el .wsk y no ensucia la carpeta)
    if (back !== code) throw new Error('NO se escribió en disco (' + nm + '): el archivo sigue con otro contenido. ¿Está abierto/bloqueado por otro programa?');
    S.cache[S.active] = S.code; S.dirty.delete(S.active); mark(); renderTree(); if (!quiet) status('Guardado: ' + S.active); return true;
  } catch (e) { status('Error al guardar: ' + e.message, true); out('✘ Guardar: ' + e.message, 'e'); }
}

// ── Pestañas y editor (Monaco se carga al abrir Código por primera vez) ─
const syncCode = () => { if (S.edReady && S.tab === 'code') S.code = S.getEd(); };
function setCode(v, fresh) { S.code = v; if (S.edReady) S.setEd(v); else $('#ta').value = v; if (!fresh) { S.dirty.add(S.active); mark(); renderTree(); } }
function tab(t) {
  syncCode(); const from = S.tab; S.tab = t; $('#view').style.display = 'none';
  document.querySelectorAll('#tabs .t').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  $('#design').style.display = t === 'design' ? '' : 'none'; $('#code').style.display = t === 'code' ? 'block' : 'none';
  if (t !== 'code' && isGui(S.code) && !(S.managed && from === 'design')) { S.managed = parse(S.code); if (!S.managed) S.ctl = []; }
  if (t === 'design') {
    const g = isGui(S.code), n = $('#note');
    n.style.display = !g || !S.managed ? 'block' : 'none';
    n.innerHTML = !g ? 'Este archivo no es una app visual (falta <code>import "web"</code>). Edítalo en <b>Código</b>.'
      : 'Archivo escrito a mano: vista aproximada de solo lectura (lo exacto sale en <b>Preview</b>). Convertir lo pasa a formulario editable (html/js se conservan como bloques). <button class="b" id="bConv">Convertir en formulario</button>';
    render(); props();
  } else initEd();
}
function initEd() {
  if (S.edReady) return S.setEd(S.code);
  if (S.edTry) return; S.edTry = true;
  const ta = $('#ta'); ta.value = S.code;
  S.getEd = () => ta.value; S.setEd = v => { ta.value = v; };
  ta.oninput = () => { S.code = ta.value; S.dirty.add(S.active); mark(); renderTree(); schedulePv(); };
  S.edReady = true;
  window.require = { paths: { vs: '/libs/monaco/vs' } };
  const base = location.origin + '/libs/monaco';
  window.MonacoEnvironment = { getWorkerUrl: () => 'data:text/javascript;charset=utf-8,' + encodeURIComponent(`self.MonacoEnvironment={baseUrl:"${base}/"};importScripts("${base}/vs/base/worker/workerMain.js");`) };
  const sc = document.createElement('script'); sc.src = '/libs/monaco/vs/loader.js';
  sc.onload = () => require(['vs/editor/editor.main'], () => {
    monaco.languages.register({ id: 'spork' }); try { sporkLangs(); } catch (e) { }
    monaco.languages.setMonarchTokensProvider('spork', { tokenizer: { root: [
      [/^\s*#(?:ctl|form) .*$/, 'metadata'], [/#.*$/, 'comment'], [/"([^"\\]|\\.)*"/, 'string'], [/\b\d+(\.\d+)?\b/, 'number'],
      [/\b(app|page|state|def|if|else|for|in|while|return|break|next|loop|import|val|var|true|false|nil|match|try|except|struct|rust|wasmc|kotlin|bun|python)\b/, 'keyword'],
      [/\b(label|button|input|card|row|div|span|img|select|option|textarea|hr|p|h1|h2|h3|text|gap)\b/, 'type'],
    ] } });
    try {
      sporkDefineThemes();
    } catch (e) { }
    const ed = monaco.editor.create($('#code'), { value: S.code, language: 'spork', automaticLayout: true, minimap: { enabled: false }, mouseWheelZoom: true, fontSize: (() => { try { return clamp8(+localStorage.getItem('spk_fs') || 13); } catch (e) { return 13; } })(), theme: document.documentElement.classList.contains('light') ? 'spork-light' : 'spork-dark' });
    S.ed = ed; ta.style.display = 'none'; let quiet = false;
    S.getEd = () => ed.getValue(); S.setEd = v => { if (v !== ed.getValue()) { quiet = true; ed.setValue(v); quiet = false; } };
    ed.onDidChangeModelContent(() => { if (quiet) return; S.code = ed.getValue(); S.dirty.add(S.active); mark(); renderTree(); schedulePv(); });
    ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => save());
    // Ctrl+clic en un enlace del código → abrirlo en el navegador (vía backend)
    try { monaco.editor.registerLinkOpener({ open(uri) { openUrl(uri.toString(true)); return true; } }); } catch (e) { }
    // Tamaño de letra: Ctrl+rueda, Ctrl +, Ctrl -, Ctrl 0 (se recuerda; la Salida lo sigue)
    const applyFS = n => { const o = document.getElementById('out'); if (o) o.style.fontSize = Math.max(9, n - 2) + 'px'; };
    applyFS(ed.getOption(monaco.editor.EditorOption.fontSize));
    ed.onDidChangeConfiguration(e => { if (e.hasChanged(monaco.editor.EditorOption.fontSize)) { const n = ed.getOption(monaco.editor.EditorOption.fontSize); applyFS(n); try { localStorage.setItem('spk_fs', n); } catch (x) { } } });
    const bump = d => ed.updateOptions({ fontSize: d === 0 ? 13 : clamp8(ed.getOption(monaco.editor.EditorOption.fontSize) + d) });
    const K = monaco.KeyMod.CtrlCmd, C = monaco.KeyCode;
    ed.addCommand(K | C.Equal, () => bump(1)); ed.addCommand(K | C.NumpadAdd, () => bump(1));
    ed.addCommand(K | C.Minus, () => bump(-1)); ed.addCommand(K | C.NumpadSubtract, () => bump(-1));
    ed.addCommand(K | C.Digit0, () => bump(0)); ed.addCommand(K | C.Numpad0, () => bump(0));
    S.mon = monaco;
  });
  sc.onerror = () => status('Monaco no disponible: usando editor simple', true);
  document.head.appendChild(sc);
}

// ── Ejecutar: un botón por target (el backend abre una consola "Spork" con spork.exe) ──
let lastTarget = 'run';
// spork run <archivo>  |  spork build <archivo> -t <target>   (el archivo va ANTES del target)
const TARGET = { kt: 'kt', web: 'web', pwa: 'pwa', wsk: 'wsk' };
async function pollRun(path) {
  let pos = 0;
  for (;;) {
    let r;
    try { r = await _call('runlog', { path, pos }, 10000); } catch (e) { break; }
    if (!r || !r.ok) break;
    if (r.text) {
      const ls = r.text.replace(/\r/g, '').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').split('\n');
      ls.forEach((l, i) => { if (!(i === ls.length - 1 && l === '')) out(l, /error|✘|panic|✖/i.test(l) ? 'e' : ''); });
    }
    pos = r.pos;
    if (r.done) { out('■ terminó', 'd'); status('Terminado'); break; }
    await new Promise(s => setTimeout(s, 500));
  }
}
async function run(t = lastTarget) {
  if (typeof outTab === 'function') outTab('out');
  lastTarget = t;
  const wskOk = t === 'exe' && ext(S.active || '') === 'wsk';   // un .wsk abierto se puede volver .exe
  if (!S.active || IMG.has(ext(S.active)) || (BIN.has(ext(S.active)) && !wskOk)) return status('Abre un archivo .spk para ejecutar', true);
  if (!wskOk && !(await save(true))) return;
  if ((t === 'wsk' || t === 'exe') && /\.spk$/.test(S.active) && S.packLang) { const r = await S.packLang(t); if (r !== 'fallthrough') return; }
  let tgt = S.active;   // con un lenguaje elegido en el diseño, Ejecutar lanza el fichero de ese lenguaje (app.py, app.php…) y no el .spk
  if (t === 'run' && S.managed && +S.form.native && LANGS[S.form.lang] && /\.spk$/.test(tgt)) tgt = tgt.replace(/\.spk$/, '.' + LANGS[S.form.lang].ext);
  if (t === 'run' && /\.spk$/.test(tgt) && S.mainOf) { try { const m = S.mainOf(tgt); if (m) tgt = m; } catch (e) { } }   // proyecto con pareja app.py + app_ui.py: se ejecuta el .py
  const args = t === 'run' ? ['run', tgt] : t === 'wsk' ? ['pack', S.active] : t === 'exe' ? ['pack', S.active, '--exe'] : ['build', S.active, '-t', TARGET[t]];
  out('▶ spork ' + args.join(' '), 'i'); status('Lanzando…');
  try {
    const r = await _call('run', { args }, 3600000);
    out('← ' + (typeof r === 'string' ? r : JSON.stringify(r)), 'd');
    if (r && r.ok === false) { out('✘ ' + (r.error || 'el servidor no pudo lanzarlo'), 'e'); status('Error al lanzar', true); }
    else if (r && r.log) { out('✔ Lanzado — la salida aparece aquí', 'k'); status('Ejecutando…'); pollRun(r.log); }
    else { out('✔ Lanzado — debería abrirse una consola "Spork"', 'k'); status('Lanzado'); }
  } catch (e) { out('✘ ' + e.message, 'e'); status('Error: ' + e.message, true); }
}
document.querySelectorAll('[data-r]').forEach(b => b.onclick = () => run(b.dataset.r));
const bStop = document.getElementById('bStop');
if (bStop) bStop.onclick = async () => {
  try { await _call('stop', {}, 15000); out('■ detenido', 'd'); status('Detenido'); } catch (e) { out('✘ no se pudo detener', 'e'); }
};

// ── Paleta: clic (dibujar), arrastrar al formulario o doble clic ────
function buildBox() {
  const box = $('#box');
  if (S.mode === 'console') { $('#lt').textContent = 'Snippets'; box.innerHTML = Object.keys(SNIP).map(k => `<div class="pi" data-s="${E(k)}"><i>›</i>${E(k)}</div>`).join(''); return; }
  $('#lt').textContent = 'Controles';
  box.innerHTML = Object.entries(GROUPS).map(([g, ks]) => `<h6>${g}</h6>` + ks.map(k => `<div class="pi" data-t="${k}"><i>${T[k][0]}</i>${T[k][1]}</div>`).join('')).join('');
}
const inForm = (ev, r) => ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
$('#box').addEventListener('pointerdown', e => {
  const it = e.target.closest('.pi'); if (!it) return;
  if (it.dataset.s) { syncCode(); setCode(S.code + (S.code && !S.code.endsWith('\n') ? '\n' : '') + SNIP[it.dataset.s] + '\n'); return status('Snippet añadido'); }
  if (!S.managed || S.tab !== 'design') return status('Abre un formulario en la pestaña Diseño (o pulsa "Convertir en formulario")', true);
  const t = it.dataset.t, x0 = e.clientX, y0 = e.clientY, fly = $('#fly'); let moved = false;
  const mv = ev => {
    if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
    moved = true; fly.style.display = 'block'; fly.textContent = T[t][0] + ' ' + T[t][1]; fly.style.left = ev.clientX + 12 + 'px'; fly.style.top = ev.clientY + 12 + 'px';
    if (flow()) { const r = $('#form').getBoundingClientRect(); inForm(ev, r) ? showIns(flowTarget(ev.clientX, ev.clientY, null)) : hideIns(); }
  };
  const up = ev => {
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up); fly.style.display = 'none'; hideIns();
    if (!moved) return setTool(t);
    const r = $('#form').getBoundingClientRect();
    if (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom) addCtl(t, ev.clientX - r.left, ev.clientY - r.top);
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
});
$('#box').addEventListener('dblclick', e => {
  const t = e.target.closest('.pi')?.dataset.t;
  if (t && S.managed) { if (S.tool) setTool(S.tool); if (flow()) return flowAppend(t); addCtl(t, 16, S.ctl.reduce((m, c) => Math.max(m, c.y + c.h), 8) + 8); }
});


// ── Doble clic en un control → escribir su código de evento (como en VB6) ──
function evModal(title, value) {
  return new Promise(res => {
    const bg = document.createElement('div'); bg.className = 'fsmod'; const bx = document.createElement('div'); bx.className = 'fsbox'; bx.style.width = '460px';
    const t = document.createElement('div'); t.textContent = title; t.style.fontWeight = '600';
    const h = document.createElement('div'); h.textContent = 'Código que se ejecuta. Ej.:  contador = contador + 1   ·   Ctrl+Enter para aceptar'; h.style.cssText = 'font-size:11px;color:var(--tx3)';
    const ta = document.createElement('textarea'); ta.value = value; ta.rows = 8; ta.spellcheck = false;
    ta.style.cssText = 'background:var(--bg);color:var(--tx);border:1px solid var(--bd);border-radius:6px;padding:8px;font:12px/1.5 var(--mono);outline:none;resize:vertical';
    const bt = document.createElement('div'); bt.className = 'fsbt';
    const no = document.createElement('button'); no.className = 'b'; no.textContent = 'Cancelar'; const ok = document.createElement('button'); ok.className = 'b pri'; ok.textContent = 'Aceptar';
    bt.append(no, ok); bx.append(t, h, ta, bt); bg.appendChild(bx); document.body.appendChild(bg);
    const end = v => { bg.remove(); res(v); };
    no.onclick = () => end(null); ok.onclick = () => end(ta.value); bg.onmousedown = e => { if (e.target === bg) end(null); };
    bx.onkeydown = e => { if (e.key === 'Escape') end(null); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) ok.click(); };
    ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  });
}
// Doble clic en un control → pestaña Código, con el cursor en su evento Click (como en VB6)
async function openEvent(id) {
  const c = S.ctl.find(x => x.id === id); if (!c || !S.managed) return;
  tab('code');
  for (let i = 0; i < 80 && !S.edReady; i++) await new Promise(r => setTimeout(r, 50));
  if (!S.edReady || !S.ed) return;
  const ls = S.getEd().split('\n'), li = ls.findIndex(l => /^\s*#ctl /.test(l) && l.includes('"id":' + JSON.stringify(id)));
  if (li < 0 || li + 1 >= ls.length) return;
  let line = ls[li + 1], col = line.search(/\S/) + 1;
  if (c.t === 'button') {
    if (!/onClick:/.test(line)) { line = line.replace(/\s*\}\s*$/, ' onClick:{  } }'); ls[li + 1] = line; const v = ls.join('\n'); S.code = v; S.setEd(v); S.dirty.add(S.active); mark(); renderTree(); }
    const k = line.indexOf('onClick:'); if (k >= 0) col = line.indexOf('{', k) + 3;
  }
  S.ed.setPosition({ lineNumber: li + 2, column: col }); S.ed.revealLineInCenter(li + 2); S.ed.focus();
}
// ── Modo, entrada, nuevo/abrir, tema ────────────────────────────────
function setMode(m) {
  S.mode = m; const v = m === 'visual';
  document.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  $('#ps').style.display = v ? '' : 'none';
  { document.querySelectorAll('#stabs [data-s=props],#stabs [data-s=tree]').forEach(pt => pt.style.display = v ? '' : 'none'); if (!v) sideTab('files'); }
  document.querySelectorAll('#tabs [data-t=design],#tabs [data-t=preview]').forEach(b => b.style.display = v ? '' : 'none');
  buildBox(); props();
}
document.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { setMode(b.dataset.m); if (b.dataset.m === 'console') tab('code'); else if (S.active && isGui(S.code)) tab('design'); });

let wKind = 'visual', wTag = 'Todas', wTpl = 'blank';
try { wTpl = localStorage.getItem('spk_tpl') || 'blank'; } catch (e) { }
const thumbs = {};
function tplThumb(k) {   // miniatura real: se pinta la plantilla con el propio renderer del diseñador
  if (thumbs[k]) return thumbs[k];
  const m = TPLMETA[k], sv = { ctl: S.ctl, form: S.form, sel: S.sel };
  let html = '';
  try { S.ctl = []; S.sel = null; S.form = { ...S.form, layout: 'flow', w: m.w, h: m.h, native: m.native ? '1' : '0' }; tplBuild(TPL[k][2], null, undefined); html = kids(null).map(nodeHtml).join(''); }
  finally { S.ctl = sv.ctl; S.form = sv.form; S.sel = sv.sel; }
  const sc = Math.min(176 / m.w, 132 / m.h);
  return thumbs[k] = `<div class="tpv" style="width:${m.w}px;height:${m.h}px;transform:translateX(-50%) scale(${sc.toFixed(3)});--sz-primary:#6200ee${m.native ? ';padding:16px;display:flex;flex-direction:column;gap:.75rem;box-sizing:border-box' : ''}">${html}</div>`;
}
function wGallery() {
  if (!TPL[wTpl]) wTpl = 'blank';
  const vis = wKind === 'visual'; $('#welcome').classList.toggle('wv', vis); $('#tplg').style.display = vis ? 'flex' : 'none'; if (!vis) return;
  const keys = ['blank', ...Object.keys(TPL).filter(k => wTag === 'Todas' || TPLMETA[k].tags.includes(wTag))];
  $('#tplt').innerHTML = ['Todas', 'Formulario', 'Panel'].map(t => `<button class="tg${t === wTag ? ' on' : ''}" data-g="${t}">${t}</button>`).join('');
  $('#tpll').innerHTML = keys.map(k => `<div class="tc${k === wTpl ? ' on' : ''}" data-k="${k}"><div class="tth">${k === 'blank' ? '<span class="tbl">＋</span>' : tplThumb(k)}</div><b>${k === 'blank' ? 'En blanco' : E(TPL[k][1])}</b></div>`).join('');
  $('#tplt').querySelectorAll('.tg').forEach(b => b.onclick = () => { wTag = b.dataset.g; wGallery(); });
  $('#tpll').querySelectorAll('.tc').forEach(c => c.onclick = () => { wTpl = c.dataset.k; try { localStorage.setItem('spk_tpl', wTpl); } catch (e) { } wGallery(); });
}
async function applyTpl(k) {   // monta la plantilla elegida en el formulario recién creado
  if (!S.managed || !TPL[k]) return;
  const m = TPLMETA[k]; S.form.w = m.w; S.form.h = m.h; S.form.layout = 'flow'; S.form.native = m.native ? '1' : '0'; S.ctl = []; S.sel = null;
  tplBuild(TPL[k][2], null, undefined); touch(); render(); props();
  try { await save(true); } catch (e) { }
}
const wShow = v => { $('#welcome').style.display = v ? 'flex' : 'none'; if (v) { wGallery(); wProjects(); } };
// Proyectos existentes (carpetas del workspace): se elige uno y se trabaja DENTRO de esa carpeta
function wProjects() {
  const box = $('#wproj'), tt = $('#wprojt'); if (!box) return;
  const ps = S.projects.filter(p => p.files.some(f => MAIN_RE.test(f)));
  tt.style.display = ps.length ? '' : 'none'; box.innerHTML = '';
  ps.forEach(p => {
    const main = p.files.find(f => /\/app\.spk$/.test(f)) || p.files.find(f => /\/main\.spk$/.test(f)) || p.files.find(f => MAIN_RE.test(f));
    const b = document.createElement('button'); b.className = 'b'; b.textContent = '📁 ' + p.name; b.title = main;
    b.onclick = async () => { wShow(0); S.open.add(p.name); setMode(/\/app\.spk$/.test(main) ? 'visual' : 'console'); await openFile(main); };
    box.appendChild(b);
  });
}
const wFillLangs = () => { const sel = $('#wl'), cur = sel.value, L = wKind === 'visual' ? LANGS : CLANGS; sel.innerHTML = Object.keys(L).map(k => `<option>${k}${k === 'Spork' ? ' (predeterminado)' : ''}</option>`).join(''); if ([...sel.options].some(o => o.value === cur)) sel.value = cur; };
wFillLangs();
const wLang = () => $('#wl').value.replace(' (predeterminado)', '');
$('#wl').onchange = () => { wPre(); };
const wPre = () => { const L = (wKind === 'visual' ? LANGS : CLANGS)[wLang()], d = `workspace/${$('#wn').value || '…'}/`; $('#wpre').textContent = wKind === 'visual' ? d + 'app.spk' + (L ? ` + app.${L.ext}` : '') : d + 'main.' + (L ? L.ext : 'spk'); };
const wPre0 = () => $('#wpre').textContent = `workspace/${$('#wn').value || '…'}/${wKind === 'visual' ? 'app.spk' : 'main.spk'}`;
document.querySelectorAll('.wc').forEach(c => c.onclick = () => { wKind = c.dataset.k; document.querySelectorAll('.wc').forEach(x => x.classList.toggle('on', x === c)); wFillLangs(); wPre(); wGallery(); });
wGallery();
$('#wn').oninput = wPre; wPre();
$('#wn').onkeydown = e => { if (e.key === 'Enter') $('#wCreate').click(); };
$('#wCreate').onclick = async () => {
  const name = $('#wn').value.trim().replace(/[^\w-]/g, '_'); if (!name) return;
  try {
    const r = await apiNewProject(name, wKind);
    if (!r || r.ok === false) throw new Error(r?.error || 'no se pudo crear');
    wShow(0); setMode(wKind); S.open.add(r.projectName || name); await loadList();
    const CL = wKind === 'console' && CLANGS[wLang()];
    if (CL && r.mainFile) {   // consola en otro lenguaje: solo main.<ext>, sin .spk
      const f = r.mainFile.replace(/\.spk$/, '.' + CL.ext), code = (HOLA[CL.ext] || (n => `${CL.cm} ${n}\n`))(r.projectName || name);
      await apiSave(f, code);
      try { await _call('fsop', { op: 'delete', from: r.mainFile, to: '', dir: false }); } catch (e) { }
      await loadList(); S.cache[f] = code; await openFile(f, true); status('Proyecto de consola en ' + wLang() + ': ' + f);
      return;
    }
    if (r.mainFile) {
      let c = (await apiReadFile(r.mainFile)).content ?? '';
      if (/^\s*import\s+"gui"/m.test(c)) { c = c.replace(/^(\s*import\s+)"gui"/m, '$1"web"'); await apiSave(r.mainFile, c); }
      S.cache[r.mainFile] = c; await openFile(r.mainFile, true);
      if (wKind === 'visual' && wTpl !== 'blank') await applyTpl(wTpl);
      if (wKind === 'visual' && LANGS[wLang()]) {   // lenguaje elegido: el diseño pasa a Nativo y al guardar se escribe en ese lenguaje
        if (wTpl !== 'blank' && !+S.form.native) status('La plantilla elegida es Web: no genera código en ' + wLang() + '. Elige una plantilla «(nativo)» o En blanco.', true);
        else { if (!+S.form.native) S.form.native = '1'; if (wTpl === 'blank' && flow()) setLayout('free'); S.form.lang = wLang(); touch(); render(); props(); await save(true); }
      }
    }
  } catch (e) { wShow(0); status('Error al crear: ' + e.message, true); out('✘ Crear proyecto: ' + e.message, 'e'); }
};
$('#wOpen').onclick = () => { wShow(0); pickFile(); };
// Abrir una carpeta de proyecto REAL (se trabaja en su sitio, nada se copia)
async function pickDir() {
  const r = await new Promise(res => { window.__dir_picked = v => { window.__dir_picked = null; res(v); }; _call('pickdir', {}, 10000).catch(() => res(null)); });
  if (!r) return;
  S.cache = {}; S.dirty = new Set(); S.active = ''; S.open = new Set([r.project]);
  await loadList();
  const p = S.projects.find(x => x.name === r.project);
  const main = p && (p.files.find(f => /\/app\.spk$/.test(f)) || p.files.find(f => /\/main\.spk$/.test(f)) || p.files.find(f => MAIN_RE.test(f)) || p.files[0]);
  if (!main) { status('La carpeta ' + r.project + ' no tiene app.spk ni main.spk', true); wShow(1); return; }
  wShow(0); setMode(/\/app\.spk$/.test(main) ? 'visual' : 'console'); await openFile(main);
  status('Abierto en su carpeta real: ' + r.root + '/' + main);
}
$('#wDir').onclick = pickDir;
$('#wBlank').onclick = async () => {
  wShow(0); setMode(wKind); const n = wKind === 'visual' ? 'sin_titulo/app.spk' : 'sin_titulo/main.spk';
  S.cache[n] = wKind === 'visual' ? 'import "web"\n\napp "sin_titulo" {\n  page Home "/" {\n    h1 "Nuevo formulario"\n  }\n}\n' : 'print("Hola, Spork!")\n';
  S.active = ''; await openFile(n, true); if (wKind === 'visual' && wTpl !== 'blank') await applyTpl(wTpl); S.dirty.add(n); mark(); renderTree();
};
$('#bNew').onclick = () => wShow(1); $('#logo').onclick = () => wShow(1);
// Abrir un archivo EN SU SITIO (su carpeta pasa a ser el proyecto): diálogo nativo, nada se copia
async function openPicked(r) {
  if (!r) return;
  if (r.error) return status(r.error, true);
  S.cache = {}; S.dirty = new Set(); S.active = ''; S.open = new Set([r.project]);
  await loadList();
  const p = S.projects.find(x => x.name === r.project);
  const main = r.file || (p && (p.files.find(f => /\/app\.spk$/.test(f)) || p.files.find(f => /\/main\.spk$/.test(f)) || p.files[0]));
  if (!main) { status('La carpeta ' + r.project + ' no tiene archivos que abrir', true); wShow(1); return; }
  wShow(0); setMode(/\/app\.spk$/.test(main) ? 'visual' : 'console'); await openFile(main);
  status('Abierto en su carpeta real: ' + r.root + '/' + main);
}
async function pickFile() {
  const r = await new Promise(res => { window.__file_picked = v => { window.__file_picked = null; res(v); }; _call('pickfile', {}, 10000).catch(() => res(null)); });
  openPicked(r);
}
$('#bOpen').onclick = pickFile;
$('#bImport').onclick = async () => {   // importa archivos del disco: copia a una carpeta NUEVA del workspace (nunca pisa un proyecto existente)
  try {
    let first;
    for (const f of await openFileNative()) {
      const base = f.name.replace(/\.[^.]*$/, '').replace(/[^\w-]/g, '_') || 'importado';
      let proj = base, k = 2; while (S.projects.some(p => p.name === proj)) proj = base + '_' + k++;
      const n = proj + '/' + f.name; await apiSave(n, f.content); S.cache[n] = f.content; S.open.add(proj); first ??= n;
      status('Importado como ' + n);
    }
    await loadList(); if (first) openFile(first);
  } catch (e) { status('Error al abrir: ' + e.message, true); }
};
$('#bSave').onclick = () => save();
const __bsd = $('#bSaveD'); if (__bsd) __bsd.onclick = async () => { S.dirty.add(S.active); const ok = await save(); if (ok) status('✔ Guardado y verificado en disco: ' + S.active + ' · ' + new Date().toLocaleTimeString()); };
const themeIco = () => { const l = document.documentElement.classList.contains('light'); document.querySelectorAll('.bTheme').forEach(b => { b.innerHTML = `<i class="ti ti-${l ? 'moon' : 'sun'}"></i>`; b.title = l ? 'Cambiar a oscuro' : 'Cambiar a claro'; }); };
const toggleTheme = () => {
  const l = document.documentElement.classList.toggle('light');
  try { localStorage.setItem('spork-theme', l ? 'light' : 'dark'); } catch (e) { }
  if (S.mon) S.mon.editor.setTheme(l ? 'spork-light' : 'spork-dark');
  themeIco();
};
document.querySelectorAll('.bTheme').forEach(b => b.onclick = toggleTheme); themeIco();
document.querySelectorAll('#tabs .t').forEach(b => b.onclick = () => b.dataset.t === 'preview' ? togglePv() : (S.active && tab(b.dataset.t)));
// Dividir un bloque html en un bloque por cada elemento de primer nivel (cada <button>, <div>… se puede mover/reordenar por separado)
function splitRaw() {
  const c = cur(); if (!c || c.t !== 'raw' || (c.p.kind || 'html') !== 'html') return status('Selecciona un bloque html', true);
  const body = new DOMParser().parseFromString('<body>' + (c.p.src || '') + '</body>', 'text/html').body;
  const parts = [...body.childNodes].map(n => n.nodeType === 1 ? n.outerHTML : (n.textContent || '').trim()).filter(Boolean);
  if (parts.length < 2) return status('El bloque solo tiene un elemento', true);
  const par = c.par, idx = kids(par).indexOf(c), x = c.x, y = c.y, h = c.h; S.ctl.splice(S.ctl.indexOf(c), 1);
  let last = null;
  parts.forEach((src, i) => { const n = mkCtl('raw'); n.p.kind = 'html'; n.p.src = src; n.x = x; n.y = y + i * 40; n.w = c.w; n.h = 40; insertAt(n, par, idx + i); last = n; });
  touch(); render(); select(last.id); status('Bloque dividido en ' + parts.length + ' elementos');
}
document.addEventListener('click', e => { if (e.target.id === 'bSplit') return splitRaw(); if (e.target.id === 'bConv') { if (/^\s*wasm\s*\{|^\s*@crate\b|^\s*#\s*@wasm\b/m.test(S.code)) return status('Este archivo usa wasm { } o @crate: el diseñador lo genera como web, que ignora los bloques wasm, y dejaría de funcionar. No se convierte.', true); if ((S.code.match(/^\s*page\s+\w+\s+"/gm) || []).length > 1) return status('Este archivo tiene varias páginas (page …). El diseñador maneja una sola y borraría las demás; no se convierte.', true); S.managed = true; convertRaw(); touch(); tab('design'); } });
addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || document.activeElement.closest?.('.monaco-editor');
  if (e.ctrlKey && e.key === 's') { e.preventDefault(); save(); }
  else if (e.ctrlKey && e.key === 'o') { e.preventDefault(); e.shiftKey ? pickDir() : pickFile(); }
  else if (e.ctrlKey && e.key === 'n') { e.preventDefault(); wShow(1); }
  else if (e.key === 'F5' || (e.ctrlKey && e.key === 'Enter')) { e.preventDefault(); run(); }
  else if (!typing && S.tab === 'design' && S.managed && (e.ctrlKey || e.metaKey) && ['c', 'x', 'v', 'd'].includes(e.key.toLowerCase()) && (cur() || (e.key.toLowerCase() === 'v' && S.cclip))) {
    const k = e.key.toLowerCase(), c = cur(); e.preventDefault();
    if (k === 'c') cCopy(c); else if (k === 'x') { cCopy(c); cDelete(c); } else if (k === 'd') cDup(c); else { const t = pasteTarget(c); pasteAt(t.par, t.idx); }
  }
  else if (!typing && S.tab === 'design' && S.managed && cur()) {
    const c = cur(), d = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.key];
    if (e.key === 'Delete') { delCtl(c); S.sel = null; touch(); render(); props(); }
    else if (d) { e.preventDefault(); c.x = Math.max(0, c.x + d[0]); c.y = Math.max(0, c.y + d[1]); touch(); render(); props(); }
  }
  if (e.key === 'Escape' && S.tool) setTool(S.tool);
});
addEventListener('beforeunload', e => { if (S.dirty.size) e.preventDefault(); });
// Autoguardado del diseño: la ventana de spkui no muestra el aviso de beforeunload, así que sin esto cerrar = perder los cambios.
let __autoT = null, __autoBusy = false;
const autoSave = async () => {
  if (__autoBusy || !S.active || !S.managed || !S.dirty.has(S.active)) return;
  __autoBusy = true; const nm = S.active; try { if (await save(true)) status('Guardado automáticamente: ' + nm + ' · ' + new Date().toLocaleTimeString()); } catch (e) { } finally { __autoBusy = false; }
};
setInterval(() => { if (S.dirty.has(S.active)) { clearTimeout(__autoT); __autoT = setTimeout(autoSave, 800); } }, 1500);
addEventListener('pagehide', () => { logEv('pagehide'); autoSave(); });
addEventListener('blur', () => { autoSave(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) autoSave(); });

try { if (localStorage.getItem('spork-theme') === 'light') document.documentElement.classList.add('light'); } catch (e) { }
if (typeof onFsChange === 'function') onFsChange(() => loadList());
setMode('visual'); render(); props();
loadList().then(() => wProjects());
// Ruta pasada por línea de comandos (studio.exe <archivo|carpeta>)
_call('startup', {}, 10000).then(r => { if (r && (r.project || r.error)) openPicked(r); }).catch(() => { });

// ── Barra de menús ──────────────────────────────────────────────────
(() => {
  const bar = $('#menubar'); let open = null;
  const close = () => { document.querySelectorAll('.mb-dropdown.show').forEach(d => d.classList.remove('show')); open = null; };
  const edDo = id => { if (S.tab !== 'code') tab('code'); S.ed?.focus?.(); S.ed?.trigger?.('menu', id); };
  const edAct = id => { tab('code'); setTimeout(() => S.ed?.getAction?.(id)?.run?.(), 60); };
  const light = l => { if (document.documentElement.classList.contains('light') !== l) toggleTheme(); };
  const A = {
    'mb-new': () => wShow(1), 'mb-home': () => wShow(1), 'mb-open': () => pickDir(), 'mb-openfile': () => pickFile(), 'mb-save': () => save(),
    'mb-undo': () => edDo('undo'), 'mb-redo': () => edDo('redo'),
    'mb-delete': () => { const c = cur(); if (!c || !S.managed) return status('Selecciona un control del formulario', true); delCtl(c); S.sel = null; touch(); render(); props(); },
    'mb-findall': () => window.spkFindAll && spkFindAll(), 'mb-find': () => edAct('actions.find'), 'mb-replace': () => edAct('editor.action.startFindReplace'),
    'mb-run': () => run('run'), 'mb-kt': () => run('kt'), 'mb-web': () => run('web'), 'mb-pwa': () => run('pwa'), 'mb-wsk': () => run('wsk'), 'mb-exe': () => run('exe'),
    'mb-preview': () => setPvMode('win'), 'mb-pvdock': () => setPvMode('dock'), 'mb-theme-dark': () => light(false), 'mb-theme-light': () => light(true),
    'mb-about': () => showAbout(),
  };
  bar.addEventListener('click', e => {
    const b = e.target.closest('.mb-btn');
    if (b) { const dd = b.nextElementSibling, was = dd.classList.contains('show'); close(); if (!was) { dd.classList.add('show'); open = dd; } return; }
    const it = e.target.closest('.mb-item'); if (it) { close(); A[it.id]?.(); }
  });
  bar.addEventListener('mouseover', e => { const b = e.target.closest('.mb-btn'); if (b && open && b.nextElementSibling !== open) { close(); open = b.nextElementSibling; open.classList.add('show'); } });
  document.addEventListener('mousedown', e => { if (!e.target.closest('#menubar')) close(); });
})();


// ── Paneles redimensionables: ancho de los laterales y reparto Archivos / Propiedades (se recuerda) ──
(function () {
  const main = document.getElementById('main'), left = document.getElementById('left'), side = document.getElementById('side'), ps = document.getElementById('ps');
  if (!main || !left || !side || !ps) return;
  const ld = k => { try { return localStorage.getItem('spk_' + k); } catch (e) { return null; } };
  const sv = (k, v) => { try { localStorage.setItem('spk_' + k, v); } catch (e) { } };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const setW = (v, w) => main.style.setProperty(v, w + 'px');
  if (ld('lw')) setW('--lw', +ld('lw')); if (ld('rw')) setW('--rw', +ld('rw'));
  if (ld('ph')) ps.style.flex = '0 0 ' + (+ld('ph')) + 'px';
  const drag = (el, onMove, onEnd) => el.addEventListener('pointerdown', e => {
    e.preventDefault(); document.body.style.userSelect = 'none';
    const mv = ev => onMove(ev), up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); document.body.style.userSelect = ''; onEnd && onEnd(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
  const mk = (cls, parent) => { const h = document.createElement('div'); h.className = cls; parent.appendChild(h); return h; };
  // borde izquierdo del panel derecho
  let rw = side.offsetWidth; drag(mk('gv gl', side), ev => { rw = clamp(innerWidth - ev.clientX, 160, Math.min(700, innerWidth - 400)); setW('--rw', rw); }, () => sv('rw', rw));
  // borde derecho del panel de controles
  let lw = left.offsetWidth; drag(mk('gv gr', left), ev => { lw = clamp(ev.clientX, 120, 400); setW('--lw', lw); }, () => sv('lw', lw));
  // reparto vertical Archivos / Propiedades
  const hs = document.createElement('div'); hs.className = 'gh'; side.insertBefore(hs, ps);
  let ph = ps.offsetHeight; drag(hs, ev => { const r = side.getBoundingClientRect(); ph = clamp(r.bottom - ev.clientY, 80, r.height - 80); ps.style.flex = '0 0 ' + ph + 'px'; }, () => sv('ph', ph));
  hs.ondblclick = () => { ps.style.flex = ''; sv('ph', ''); };
  // altura del panel Ajustes / Salida: se arrastra el borde superior (doble clic = tamaño por defecto)
  const ow = document.getElementById('outw');
  if (ow) {
    const oh0 = +ld('oh'); if (oh0) ow.style.height = oh0 + 'px';
    const ho = document.createElement('div'); ho.className = 'gh'; ho.title = 'Arrastra para cambiar la altura (doble clic: restablecer)'; ho.style.cssText = 'height:10px;margin:-5px 0;'; ow.parentNode.insertBefore(ho, ow);
    let oh = ow.offsetHeight;
    drag(ho, ev => { const r = ow.parentNode.getBoundingClientRect(); oh = clamp(r.bottom - ev.clientY, 60, r.height - 120); ow.style.height = oh + 'px'; }, () => sv('oh', oh));
    ho.ondblclick = () => { ow.style.height = ''; sv('oh', ''); };
  }
})();

// ── Diseñador visual: multiselección, alinear y distribuir, guías al arrastrar, árbol de componentes y archivos de medios ──
(() => {
  S.msel = new Set();
  const ids = () => { const a = [...S.msel].filter(i => S.ctl.some(c => c.id === i)); if (!a.length && S.sel) a.push(S.sel); return a; };
  const items = () => ids().map(i => S.ctl.find(c => c.id === i)).filter(Boolean);
  const vis = () => S.managed && S.mode === 'visual';

  // Selección múltiple (diseño libre): Mays/Ctrl + clic añade o quita un control
  $('#form').addEventListener('pointerdown', e => {
    if (!vis() || flow() || !(e.shiftKey || e.ctrlKey || e.metaKey)) return;
    const ce = e.target.closest('.c'); if (!ce) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const id = ce.dataset.id;
    if (!S.msel.size && S.sel) S.msel.add(S.sel);
    if (S.msel.has(id)) { S.msel.delete(id); if (S.sel === id) S.sel = [...S.msel].pop() || null; }
    else { S.msel.add(id); S.sel = id; }
    render(); props();
  }, true);
  const _select = select;
  select = function (id) { if (!(id && S.msel.size > 1 && S.msel.has(id))) S.msel = new Set(); return _select.apply(this, arguments); };

  // Barra de alinear / distribuir (solo diseño libre)
  const G = [['l', 'layout-align-left', 'Alinear a la izquierda'], ['c', 'layout-align-center', 'Centrar horizontalmente'], ['r', 'layout-align-right', 'Alinear a la derecha'], '|',
    ['t', 'layout-align-top', 'Alinear arriba'], ['m', 'layout-align-middle', 'Centrar verticalmente'], ['b', 'layout-align-bottom', 'Alinear abajo'], '|',
    ['dh', 'layout-distribute-horizontal', 'Distribuir horizontalmente (3 o más)'], ['dv', 'layout-distribute-vertical', 'Distribuir verticalmente (3 o más)']];
  const bar = document.createElement('div'); bar.id = 'algbar'; bar.style.display = 'none';
  bar.innerHTML = '<em id="algn"></em>' + G.map(g => g === '|' ? '<span class="sep"></span>' : `<button class="b" data-a="${g[0]}" title="${g[2]}"><i class="ti ti-${g[1]}"></i></button>`).join('');
  $('#design').insertBefore(bar, $('#frm'));
  bar.addEventListener('pointerdown', e => e.stopPropagation());
  bar.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) alignDo(b.dataset.a); });
  function alignDo(k) {
    const it = items(); if (!it.length) return;
    if (k === 'dh' || k === 'dv') {
      if (it.length < 3) return status('Selecciona 3 o más controles (Mays + clic) para distribuir', true);
      const h = k === 'dh', p = h ? 'x' : 'y', s = h ? 'w' : 'h', a = [...it].sort((u, v) => u[p] - v[p]);
      const span = a[a.length - 1][p] + a[a.length - 1][s] - a[0][p], sum = a.reduce((t, c) => t + c[s], 0), gap = (span - sum) / (a.length - 1);
      let pos = a[0][p]; a.forEach(c => { c[p] = Math.max(0, Math.round(pos)); pos += c[s] + gap; });
    } else {
      const L = it.length === 1 ? 0 : Math.min(...it.map(c => c.x)), T = it.length === 1 ? 0 : Math.min(...it.map(c => c.y));
      const R = it.length === 1 ? +S.form.w : Math.max(...it.map(c => c.x + c.w)), B = it.length === 1 ? +S.form.h : Math.max(...it.map(c => c.y + c.h));
      it.forEach(c => {
        if (k === 'l') c.x = L; else if (k === 'r') c.x = R - c.w; else if (k === 'c') c.x = Math.round((L + R) / 2 - c.w / 2);
        else if (k === 't') c.y = T; else if (k === 'b') c.y = B - c.h; else if (k === 'm') c.y = Math.round((T + B) / 2 - c.h / 2);
        c.x = Math.max(0, c.x); c.y = Math.max(0, c.y);
      });
    }
    touch(); render(); props();
  }
  function barUpdate() {
    const n = ids().length, on = vis() && !flow() && n >= 1;
    bar.style.display = on ? '' : 'none';
    if (on) $('#algn').textContent = n > 1 ? n + ' controles' : 'Al formulario';
  }

  // Guías de alineación y movimiento en grupo al arrastrar
  const _drag = drag;
  drag = function (e, mode, h) {
    const c = cur();
    if (mode !== 'm' || !c || flow()) return _drag.apply(this, arguments);
    const grp = S.msel.size > 1 && S.msel.has(c.id) ? items().filter(x => x !== c) : [];
    const o0 = { x: c.x, y: c.y }, og = grp.map(x => ({ c: x, x: x.x, y: x.y }));
    const moving = new Set([c, ...grp]), others = S.ctl.filter(x => !moving.has(x));
    const F = $('#form'), W = +S.form.w, H = +S.form.h;
    const vx = [0, W / 2, W, ...others.flatMap(o => [o.x, o.x + o.w / 2, o.x + o.w])];
    const hy = [0, H / 2, H, ...others.flatMap(o => [o.y, o.y + o.h / 2, o.y + o.h])];
    _drag.apply(this, arguments);
    const clearG = () => F.querySelectorAll('.guide').forEach(g => g.remove());
    const best = (ps, vs) => { let b = null; for (const p of ps) for (const v of vs) { const d = v - p; if (Math.abs(d) <= 5 && (b === null || Math.abs(d) < Math.abs(b))) b = d; } return b; };
    const place = x => { const el = F.querySelector(`.c[data-id="${CSS.escape(x.id)}"]`); if (el) Object.assign(el.style, { left: x.x + 'px', top: x.y + 'px' }); };
    const mv = () => {
      clearG();
      const bx = best([c.x, c.x + c.w / 2, c.x + c.w], vx), by = best([c.y, c.y + c.h / 2, c.y + c.h], hy);
      if (bx !== null) c.x = Math.max(0, c.x + bx); if (by !== null) c.y = Math.max(0, c.y + by);
      place(c);
      const dx = c.x - o0.x, dy = c.y - o0.y; og.forEach(g => { g.c.x = Math.max(0, g.x + dx); g.c.y = Math.max(0, g.y + dy); place(g.c); });
      const line = (v, vert) => { const d = document.createElement('div'); d.className = 'guide'; d.style.cssText = vert ? `left:${v}px;top:0;width:1px;height:100%` : `top:${v}px;left:0;height:1px;width:100%`; F.appendChild(d); };
      const sx = new Set(), sy = new Set();
      for (const p of [c.x, c.x + c.w / 2, c.x + c.w]) for (const v of vx) if (Math.abs(p - v) < .5) sx.add(v);
      for (const p of [c.y, c.y + c.h / 2, c.y + c.h]) for (const v of hy) if (Math.abs(p - v) < .5) sy.add(v);
      sx.forEach(v => line(v, true)); sy.forEach(v => line(v, false));
    };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); clearG(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };

  // Árbol de componentes
  window.renderCtree = function () {
    const el = $('#ctree'); if (!el) return;
    if (!vis()) { el.innerHTML = '<div class="adn">Abre un proyecto visual para ver sus componentes.</div>'; return; }
    const sel = new Set(ids()), rows = [`<div class="ctr${S.sel ? '' : ' on'}" data-id=""><i>▣</i><b>${E(S.form.title || 'Form')}</b><small>Form</small></div>`];
    const add = (par, d) => kids(par).forEach(c => {
      const t = T[c.t] || ['?', c.t];
      rows.push(`<div class="ctr${sel.has(c.id) ? ' on' : ''}" data-id="${E(c.id)}" style="padding-left:${8 + d * 14}px"><i>${E(t[0])}</i><b>${E(c.id)}</b>` +
        (flow() ? '<span class="mv"><span data-mv="-1" title="Subir">↑</span><span data-mv="1" title="Bajar">↓</span></span>' : '') + `<small>${E(t[1])}</small></div>`);
      if (flow()) add(c.id, d + 1);
    });
    add(null, 0); el.innerHTML = rows.join('');
  };
  $('#ctree').addEventListener('click', e => {
    const row = e.target.closest('.ctr'); if (!row) return;
    const id = row.dataset.id, mvb = e.target.closest('[data-mv]');
    if (mvb) { const c = S.ctl.find(x => x.id === id); if (c) cMove(c, +mvb.dataset.mv); return; }
    if ((e.shiftKey || e.ctrlKey || e.metaKey) && !flow() && id) {
      if (!S.msel.size && S.sel) S.msel.add(S.sel);
      if (S.msel.has(id)) { S.msel.delete(id); if (S.sel === id) S.sel = [...S.msel].pop() || null; } else { S.msel.add(id); S.sel = id; }
    } else { S.msel = new Set(); S.sel = id || null; }
    render(); props();
  });

  // render: pinta la multiselección y refresca barra y árbol
  const _render = render;
  render = function () {
    const r = _render.apply(this, arguments);
    try {
      if (S.msel.size > 1 && !flow()) S.msel.forEach(id => { const el = $(`#form .c[data-id="${CSS.escape(id)}"]`); if (el) el.classList.add('msel'); });
      barUpdate(); if ($('#side').classList.contains('t-tree')) renderCtree();
    } catch (err) { }
    return r;
  };

  // Archivos de imagen, vídeo y audio: botón «Elegir…» junto a las propiedades
  const MEDIA = { img: [['src', 'Elegir imagen…', 'img']], avatar: [['src', 'Elegir imagen…', 'img']], video: [['src', 'Elegir vídeo…', 'video'], ['poster', 'Elegir póster…', 'img']], audio: [['src', 'Elegir audio…', 'audio']] };
  function pickMedia(k, kind) {
    const pr = (S.active || '').split('/')[0]; if (!pr) return status('Abre un proyecto primero', true);
    const c = cur(); if (!c) return; const id = c.id;
    window.__img_picked = async r => {
      window.__img_picked = null; if (!r) return; if (r.error) return status(r.error, true);
      await loadList(); const t = S.ctl.find(x => x.id === id); if (!t) return;
      t.p[k] = relPath(S.active, r); touch(); render(); props(); status('Archivo guardado en ' + r);
    };
    _call('importimg', { dir: pr + '/assets/' + (kind === 'img' ? 'img' : kind) }).then(x => { if (x && x.ok === false) status(x.error || 'No se pudo importar', true); }).catch(err => status('Importar: ' + err.message, true));
  }
  const _props = props;
  props = function () {
    const r = _props.apply(this, arguments);
    try {
      const c = cur(), defs = c && S.managed && MEDIA[c.t];
      if (defs) { const d = document.createElement('div'); d.className = 'mbtn'; defs.forEach(([k, l, kind]) => { const b = document.createElement('button'); b.className = 'b'; b.textContent = l; b.onclick = () => pickMedia(k, kind); d.append(b); }); $('#props').append(d); }
    } catch (err) { }
    return r;
  };
})();

// ── Editor: pestañas de archivos, autocompletado / ayuda / definición, errores (Problemas) y búsqueda en el proyecto ──
// Funciones puras (se pueden probar sin pantalla)
function spkIndexText(file, text, pub) {   // def / function / window.x = … → símbolos con firma y comentario de encima
  text = String(text ?? ''); const out = [], L = text.split('\n'), nl = []; for (let i = -1; (i = text.indexOf('\n', i + 1)) >= 0;) nl.push(i);
  const lineOf = idx => { let lo = 0, hi = nl.length; while (lo < hi) { const m = (lo + hi) >> 1; if (nl[m] < idx) lo = m + 1; else hi = m; } return lo + 1; };
  const add = (m, name, par) => {
    if (!name || (pub && name[0] === '_')) return;
    const line = lineOf(m.index + (text[m.index] === '\n' ? 1 : 0)), doc = [];
    for (let i = line - 2; i >= 0 && /^\s*(#|\/\/)/.test(L[i]) && !/^\s*#(ctl|form)\b/.test(L[i]) && doc.length < 6; i--) doc.unshift(L[i].replace(/^\s*(#+|\/\/+)\s?/, '').trim());
    const params = String(par || '').split(',').map(s => s.trim().replace(/[}$\\]/g, '')).filter(Boolean);
    out.push({ name, params, sig: name + '(' + params.join(', ') + ')', doc: doc.join(' ').slice(0, 240), file, line });
  };
  let m, r1 = /(?:^|\n)[ \t]*(?:export[ \t]+)?(?:async[ \t]+)?(?:def|fn|function)[ \t]+([A-Za-z_]\w*)[ \t]*\(([^)\n]*)\)/g;
  while ((m = r1.exec(text))) add(m, m[1], m[2]);
  let r2 = /(?:^|\n)[ \t]*(?:window|globalThis)\.([A-Za-z]\w*)[ \t]*=[ \t]*(?:async[ \t]*)?(?:function[ \t]*\(([^)\n]*)\)|\(([^)\n]*)\)[ \t]*=>)/g;
  while ((m = r2.exec(text))) add(m, m[1], m[2] ?? m[3]);
  return out;
}
function spkParseErr(t) {   // línea de la salida → { file?, line, col?, msg } si menciona una posición
  t = String(t || ''); let m, o = null;
  if ((m = /([^\s:()"'<>|]+\.\w{1,5}):(\d+)(?::(\d+))?/.exec(t))) o = { file: m[1], line: +m[2], col: +m[3] || 0 };
  else if ((m = /\b(?:l[ií]nea|line)\s+(\d+)(?:\D{1,14}?(\d+))?/i.exec(t))) o = { file: '', line: +m[1], col: +m[2] || 0 };
  else if ((m = /[\[(](\d+):(\d+)[\])]/.exec(t))) o = { file: '', line: +m[1], col: +m[2] };
  if (!o || !o.line) return null;
  o.msg = t.replace(/\x1b\[[0-9;]*m/g, '').trim().slice(0, 300); return o;
}
(() => {
  const KW = ['app', 'page', 'state', 'def', 'if', 'else', 'for', 'in', 'while', 'return', 'break', 'next', 'loop', 'import', 'val', 'var', 'true', 'false', 'nil', 'match', 'try', 'except', 'struct', 'rust', 'wasmc', 'kotlin', 'bun', 'python'];
  const UI = ['label', 'button', 'input', 'card', 'row', 'div', 'span', 'img', 'select', 'option', 'textarea', 'hr', 'p', 'h1', 'h2', 'h3', 'text', 'gap'];
  const LIBS = ['geometria', 'md2html', 'p5sound', 'pixi', 'plot', 'q5', 'sqlite', 'three', 'three2', 'turtle', 'zero'];
  const base = f => f.split('/').pop();
  const projFiles = () => { const pr = (S.active || '').split('/')[0], p = S.projects.find(x => x.name === pr) || S.projects[0]; return p ? p.files : []; };
  const openAt = async (file, line) => {
    if (file && file !== S.active) await openFile(file);
    tab('code');
    setTimeout(() => { if (S.ed && line) { S.ed.revealLineInCenter(line); S.ed.setPosition({ lineNumber: line, column: 1 }); S.ed.focus(); } }, 80);
  };
  window.spkOpenAt = openAt;

  // ── Pestañas de archivos ──
  S.ftabs = [];
  const ft = $('#ftabs');
  function renderFtabs() {
    if (!ft) return;
    ft.style.display = S.ftabs.length ? 'flex' : 'none';
    const dup = f => S.ftabs.some(o => o !== f && base(o) === base(f));
    ft.innerHTML = S.ftabs.map(f => {
      const p = f.split('/'), nm = dup(f) && p.length > 1 ? p.slice(-2).join('/') : base(f);
      return `<div class="fti${f === S.active ? ' on' : ''}" data-f="${E(f)}" title="${E(f)}"><span>${E(nm)}${S.dirty.has(f) ? ' ●' : ''}</span>${S.ftabs.length > 1 ? '<i class="ti ti-x" data-x="1" title="Cerrar"></i>' : ''}</div>`;
    }).join('');
    const on = ft.querySelector('.fti.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  async function closeTab(name) {
    const i = S.ftabs.indexOf(name); if (i < 0 || S.ftabs.length < 2) return;
    if (S.dirty.has(name)) { try { if (name === S.active) await save(true); else if (name in S.cache) { await apiSave(name, S.cache[name]); S.dirty.delete(name); } } catch (e) { } }
    S.ftabs.splice(i, 1);
    if (name === S.active) await openFile(S.ftabs[Math.min(i, S.ftabs.length - 1)]); else renderFtabs();
  }
  ft && ft.addEventListener('click', e => { const t = e.target.closest('.fti'); if (!t) return; if (e.target.dataset.x) closeTab(t.dataset.f); else if (t.dataset.f !== S.active) openFile(t.dataset.f); });
  ft && ft.addEventListener('auxclick', e => { const t = e.target.closest('.fti'); if (t && e.button === 1) { e.preventDefault(); closeTab(t.dataset.f); } });
  const _openFile = openFile;
  openFile = async function (name) {
    if (name && !S.ftabs.includes(name)) { S.ftabs.push(name); if (S.ftabs.length > 20) { const k = S.ftabs.findIndex(f => f !== name && !S.dirty.has(f)); if (k >= 0) S.ftabs.splice(k, 1); } }
    renderFtabs(); const r = await _openFile.apply(this, arguments); renderFtabs(); applyMarkers(); return r;
  };
  const _renderTree = renderTree; renderTree = function () { const r = _renderTree.apply(this, arguments); try { renderFtabs(); } catch (e) { } return r; };
  const _loadList = loadList;
  loadList = async function () {
    const r = await _loadList.apply(this, arguments);
    try { const all = new Set(S.projects.flatMap(p => p.files)); S.ftabs = S.ftabs.filter(f => all.has(f) || f === S.active || S.dirty.has(f)); renderFtabs(); setTimeout(indexProject, 300); } catch (e) { }
    return r;
  };

  // ── Índice de símbolos: archivo actual (en vivo), resto del proyecto y las libs importadas ──
  const fileSyms = new Map(), libSyms = new Map(); let libsReady = null, projKey = '';
  const loadLibs = () => libsReady || (libsReady = Promise.all(LIBS.map(async n => { try { const r = await fetch('/libs/' + n + '.spk', { cache: 'no-store' }); if (r.ok) libSyms.set(n, spkIndexText('libs/' + n + '.spk', await r.text(), true)); } catch (e) { } })));
  async function indexProject() {
    const files = projFiles().filter(f => ext(f) === 'spk' && !/\.bak|\/build\/|node_modules|kt_app/.test(f)).slice(0, 150), key = files.length + ':' + (files[0] || '');
    if (key === projKey) return; projKey = key; fileSyms.clear(); let i = 0;
    await Promise.all(Array.from({ length: 6 }, async () => { while (i < files.length) { const f = files[i++]; if (f === S.active) continue; try { const t = S.dirty.has(f) && f in S.cache ? S.cache[f] : (await apiReadFile(f)).content; fileSyms.set(f, spkIndexText(f, t || '')); } catch (e) { } } }));
  }
  const importsOf = t => [...String(t).matchAll(/^\s*import\s+["']([\w./-]+)["']/gm)].map(m => m[1].replace(/^.*\//, '').replace(/\.spk$/, ''));
  const symsFor = t => {
    const r = [], seen = new Set(), add = a => a.forEach(s => { if (!seen.has(s.name)) { seen.add(s.name); r.push(s); } });
    add(spkIndexText(S.active, t)); fileSyms.forEach((a, f) => { if (f !== S.active) add(a); }); importsOf(t).forEach(n => libSyms.has(n) && add(libSyms.get(n)));
    return r;
  };

  // ── Autocompletado, ayuda al pasar el ratón e ir a la definición ──
  function register(M) {
    const IS = M.languages.CompletionItemInsertTextRule.InsertAsSnippet, K = M.languages.CompletionItemKind;
    M.languages.registerCompletionItemProvider('spork', {
      triggerCharacters: ['.'],
      provideCompletionItems(model, pos) {
        const w = model.getWordUntilPosition(pos), range = { startLineNumber: pos.lineNumber, endLineNumber: pos.lineNumber, startColumn: w.startColumn, endColumn: w.endColumn };
        const dot = w.startColumn > 1 && model.getValueInRange({ startLineNumber: pos.lineNumber, endLineNumber: pos.lineNumber, startColumn: w.startColumn - 1, endColumn: w.startColumn }) === '.', items = [];
        if (!dot) {
          KW.forEach(k => items.push({ label: k, kind: K.Keyword, insertText: k, range }));
          UI.forEach(k => items.push({ label: k, kind: K.Class, insertText: k, range, detail: 'elemento' }));
          Object.keys(SNIP).forEach(k => items.push({ label: k, kind: K.Snippet, insertText: SNIP[k].replace(/[$}\\]/g, '\\$&'), insertTextRules: IS, range, detail: 'snippet', documentation: { value: '```\n' + SNIP[k] + '\n```' } }));
        }
        symsFor(model.getValue()).forEach(s => items.push({
          label: s.name, kind: K.Function, range, detail: s.sig + (s.file === S.active ? '' : '  · ' + base(s.file)), documentation: s.doc || undefined,
          insertText: s.params.length ? s.name + '(' + s.params.map((p, i) => '${' + (i + 1) + ':' + p + '}').join(', ') + ')' : s.name + '()', insertTextRules: IS,
        }));
        return { suggestions: items };
      },
    });
    const look = (model, pos) => { const w = model.getWordAtPosition(pos); if (!w) return null; const s = symsFor(model.getValue()).find(x => x.name === w.word); return s ? { s, w } : null; };
    M.languages.registerHoverProvider('spork', {
      provideHover(model, pos) {
        const h = look(model, pos); if (!h) return null;
        return { range: new M.Range(pos.lineNumber, h.w.startColumn, pos.lineNumber, h.w.endColumn), contents: [{ value: '```\ndef ' + h.s.sig + '\n```' }, ...(h.s.doc ? [{ value: h.s.doc }] : []), { value: base(h.s.file) + ' · línea ' + h.s.line }] };
      },
    });
    M.languages.registerDefinitionProvider('spork', {
      provideDefinition(model, pos) {
        const h = look(model, pos); if (!h || h.s.file.startsWith('libs/')) return null;
        const range = new M.Range(h.s.line, 1, h.s.line, 1);
        return { uri: h.s.file === S.active ? model.uri : M.Uri.parse('spork-file:///' + encodeURI(h.s.file)), range };
      },
    });
    try { M.editor.registerEditorOpener({ openCodeEditor(src, res, sel) { if (res.scheme !== 'spork-file') return false; openAt(decodeURI(res.path.replace(/^\//, '')), sel && (sel.startLineNumber || sel.lineNumber)); return true; } }); } catch (e) { }
    S.ed.addCommand(M.KeyMod.CtrlCmd | M.KeyMod.Shift | M.KeyCode.KeyF, () => window.spkFindAll());
  }
  const boot = setInterval(() => { if (S.mon && S.ed) { clearInterval(boot); try { register(S.mon); } catch (e) { logEv('EDITOR-TOOLS ' + e.message); } loadLibs(); indexProject(); applyMarkers(); } }, 400);

  // ── Errores: líneas de la salida con posición → marcas en el editor y panel Problemas ──
  S.probs = []; const ERRW = /error|✘|panic|✖|fallo|excepci/i;
  const resolveFile = f => { if (!f) return S.active; const n = f.replace(/\\/g, '/'), all = projFiles(); return all.find(x => x === n) || all.find(x => x.endsWith('/' + n)) || all.find(x => base(x) === base(n)) || S.active; };
  function applyMarkers() {
    if (!S.mon || !S.ed) return; const model = S.ed.getModel(); if (!model) return;
    S.mon.editor.setModelMarkers(model, 'spork', S.probs.concat(S.syn || []).filter(p => p.file === S.active).map(p => {
      const ln = Math.max(1, Math.min(p.line, model.getLineCount())), c0 = p.col || model.getLineFirstNonWhitespaceColumn(ln) || 1, w = p.col ? model.getWordAtPosition({ lineNumber: ln, column: p.col }) : null;
      return { severity: p.sev === 'w' ? S.mon.MarkerSeverity.Warning : S.mon.MarkerSeverity.Error, message: p.msg, source: p.kind === 'syn' ? 'sintaxis' : p.kind === 'lsp' ? 'lsp' : 'spork', startLineNumber: ln, startColumn: c0, endLineNumber: ln, endColumn: w ? w.endColumn : model.getLineMaxColumn(ln) };
    }));
  }
  function renderProbs() {
    const all = S.probs.concat(S.syn || []), n = all.length, el = $('#prob'), tb = $('#otProb');
    if (tb) { tb.textContent = 'Problemas' + (n ? ' (' + n + ')' : ''); tb.classList.toggle('has', n > 0); }
    if (!el) return;
    el.innerHTML = n ? all.map((p, i) => `<div class="pe" data-i="${i}"><i class="ti ti-alert-circle"></i><b>${E(base(p.file))}:${p.line}${p.col ? ':' + p.col : ''}</b><span>${E(p.msg)}</span>${p.kind === 'syn' || p.kind === 'lsp' ? '<em style="opacity:.55;margin-left:6px">[' + (p.kind === 'lsp' ? 'lsp' : 'sintaxis') + ']</em>' : ''}</div>`).join('') : '<div class="pn">Sin problemas. Los errores de «Ejecutar» con línea aparecen aquí y subrayados en el editor.</div>';
  }
  $('#prob') && $('#prob').addEventListener('click', e => { const r = e.target.closest('.pe'); if (!r) return; const p = S.probs.concat(S.syn || [])[+r.dataset.i]; if (p) openAt(p.file, p.line); });
  // Python: «File "x.py", line N» guarda el último marco propio; la línea final «XxxError: …» lo convierte en problema
  let pyFrame = null;
  const pyUser = f => /\.pyw?$/i.test(f) && !/site-packages|dist-packages|[\\/]lib[\\/]python|[\\/]Lib[\\/]|<frozen|[\\/]\.venv[\\/]/.test(f);
  function pyHook(t) {
    let m = /^\s*File "(.+?)", line (\d+)/.exec(t);
    if (m) { if (pyUser(m[1])) pyFrame = { file: m[1], line: +m[2] }; return false; }
    if (!pyFrame) return false;
    m = /^([A-Za-z_][\w.]*(?:Error|Exception|Exit|Interrupt)|KeyboardInterrupt|StopIteration)\b:?\s*(.*)$/.exec(t.trim() === t.replace(/^\s+/, '') && !/^\s/.test(t) ? t : '');
    if (!m) return false;
    const p = { file: resolveFile(pyFrame.file), line: pyFrame.line, msg: (m[1] + (m[2] ? ': ' + m[2] : '')).slice(0, 300) }; pyFrame = null;
    if (!S.probs.some(x => x.file === p.file && x.line === p.line && x.msg === p.msg)) { S.probs.push(p); renderProbs(); applyMarkers(); }
    return true;
  }
  // Rust (rustc/cargo): «error[E0425]: mensaje» + « --> src/main.rs:5:13» → problema con el mensaje real; los warning se ignoran
  let rsHead = null;
  function rsHook(t) {
    t = t.replace(/\x1b\[[0-9;]*m/g, '');
    let m = /^\s*(error|warning)(?:\[\w+\])?:\s*(.*)$/.exec(t);
    if (m) { rsHead = m[1] === 'error' ? m[2] : null; return false; }
    m = /^\s*-->\s*(.+?):(\d+):(\d+)\s*$/.exec(t);
    if (!m) return false;
    if (rsHead) {
      const p = { file: resolveFile(m[1]), line: +m[2], col: +m[3], msg: rsHead.slice(0, 300) }; rsHead = null;
      if (!S.probs.some(x => x.file === p.file && x.line === p.line && x.msg === p.msg)) { S.probs.push(p); renderProbs(); applyMarkers(); }
    }
    return true;
  }
  // Kotlin: gradle «e: file:///…/Main.kt:5:13 mensaje» y kotlinc «Main.kt:5:13: error: mensaje»; «w:» / warning se ignoran
  function ktHook(t) {
    t = t.replace(/\x1b\[[0-9;]*m/g, '');
    let m = /^\s*([ew]): (?:file:\/\/\/?)?(.+?\.kts?):(\d+):(\d+)\s+(.*)$/.exec(t), k, f, l, c, msg;
    if (m) { k = m[1]; f = m[2]; l = m[3]; c = m[4]; msg = m[5]; }
    else if ((m = /^\s*(.+?\.kts?):(\d+):(\d+):\s*(error|warning):\s*(.*)$/.exec(t))) { k = m[4][0]; f = m[1]; l = m[2]; c = m[3]; msg = m[5]; }
    else return false;
    if (k === 'e') {
      try { f = decodeURIComponent(f); } catch (e) { }
      const p = { file: resolveFile(f), line: +l, col: +c, msg: msg.slice(0, 300) };
      if (!S.probs.some(x => x.file === p.file && x.line === p.line && x.msg === p.msg)) { S.probs.push(p); renderProbs(); applyMarkers(); }
    }
    return true;
  }
  window.spkOutHook = (t, c) => {
    if (pyHook(String(t))) return;
    if (ktHook(String(t))) return;
    if (rsHook(String(t))) return;
    if (c !== 'e' && !ERRW.test(t)) return;
    const p = spkParseErr(t); if (!p) return;
    p.file = resolveFile(p.file); if (S.probs.some(x => x.file === p.file && x.line === p.line && x.msg === p.msg)) return;
    S.probs.push(p); renderProbs(); applyMarkers();
  };
  const _run = run; run = function () { pyFrame = null; rsHead = null; S.probs = []; renderProbs(); applyMarkers(); return _run.apply(this, arguments); };
  const _setCode = setCode; setCode = function () { const r = _setCode.apply(this, arguments); try { applyMarkers(); } catch (e) { } return r; };
  const _save = save; save = async function () { const r = await _save.apply(this, arguments); if (r && S.active && ext(S.active) === 'spk') fileSyms.set(S.active, spkIndexText(S.active, S.code)); return r; };
  renderProbs();
  S.renderProbs = renderProbs; S.applyMarkers = applyMarkers;

  // ── Buscar en todos los archivos del proyecto ──
  const sp = $('#srch');
  sp.innerHTML = '<div class="sb"><input type="text" class="inp" id="sq" placeholder="Buscar en los archivos del proyecto…" spellcheck="false"><button class="b" id="sCase" title="Distinguir mayúsculas">Aa</button><button class="b" id="sRe" title="Expresión regular">.*</button><button class="b" id="sGo">Buscar</button><span id="sInfo" style="color:var(--tx3)"></span></div><div id="sRes"></div>';
  let stok = 0, sdeb = 0;
  async function searchAll() {
    const q = $('#sq').value, res = $('#sRes'), info = $('#sInfo'); clearTimeout(sdeb);
    if (!q) { ++stok; res.innerHTML = ''; info.textContent = ''; return; }
    let re; try { re = new RegExp($('#sRe').classList.contains('on') ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $('#sCase').classList.contains('on') ? 'g' : 'gi'); } catch (e) { info.textContent = 'Expresión no válida'; return; }
    const tok = ++stok; res.innerHTML = ''; info.textContent = 'Buscando…'; syncCode();
    const files = projFiles().filter(f => !IMG.has(ext(f)) && !BIN.has(ext(f)) && !/\.bak|\.ui\.json$|\/build\/|node_modules|\/\.git\/|_logs\//.test(f)).slice(0, 600);
    let i = 0, nm = 0, nf = 0, cut = false;
    const hl = s => { let o = '', last = 0, m; re.lastIndex = 0; while ((m = re.exec(s))) { if (!m[0]) { re.lastIndex++; continue; } o += E(s.slice(last, m.index)) + '<mark>' + E(m[0]) + '</mark>'; last = m.index + m[0].length; } return o + E(s.slice(last)); };
    const work = async () => {
      while (i < files.length && tok === stok && !cut) {
        const f = files[i++]; let t;
        try { t = f === S.active ? S.code : S.dirty.has(f) && f in S.cache ? S.cache[f] : (await apiReadFile(f)).content; } catch (e) { continue; }
        if (tok !== stok) return; if (typeof t !== 'string' || t.length > 800000 || t.indexOf('\0') >= 0) continue;
        const L = t.split('\n'), hits = [];
        for (let k = 0; k < L.length && hits.length < 100; k++) { re.lastIndex = 0; if (re.test(L[k])) hits.push(k); }
        if (!hits.length) continue; nf++; nm += hits.length; if (nm >= 1500) cut = true;
        res.insertAdjacentHTML('beforeend', `<div class="sf">${E(f)}<small>${hits.length}</small></div>` + hits.map(k => `<div class="sm" data-f="${E(f)}" data-l="${k + 1}"><b>${k + 1}</b><span>${hl(L[k].trim().slice(0, 240))}</span></div>`).join(''));
        info.textContent = nm + ' resultados en ' + nf + ' archivos…';
      }
    };
    await Promise.all(Array.from({ length: 6 }, work)); if (tok !== stok) return;
    info.textContent = nm ? nm + ' resultados en ' + nf + ' archivos' + (cut ? ' (primeros resultados)' : '') : 'Sin resultados';
  }
  $('#sRes').addEventListener('click', e => { const r = e.target.closest('.sm'); if (r) openAt(r.dataset.f, +r.dataset.l); });
  $('#sq').addEventListener('input', () => { clearTimeout(sdeb); sdeb = setTimeout(searchAll, 450); });
  $('#sq').addEventListener('keydown', e => { if (e.key === 'Enter') searchAll(); });
  $('#sGo').onclick = searchAll;
  ['#sCase', '#sRe'].forEach(s => $(s).onclick = () => { $(s).classList.toggle('on'); searchAll(); });
  window.spkFindAll = () => {
    outTab('srch'); const q = $('#sq'); let sel = '';
    try { if (S.ed && S.tab === 'code') { const s = S.ed.getSelection(); if (s && !s.isEmpty()) sel = S.ed.getModel().getValueInRange(s); } } catch (e) { }
    if (sel && sel.indexOf('\n') < 0) q.value = sel; q.focus(); q.select(); if (q.value) searchAll();
  };
  addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.shiftKey && String(e.key).toLowerCase() === 'f') { e.preventDefault(); window.spkFindAll(); } }, true);
  if (S.active && !S.ftabs.includes(S.active)) S.ftabs.push(S.active);
  renderFtabs();
})();

// ── Diseño aparte: el .spk queda limpio y las líneas #form / #ctl del diseñador van en <archivo>.ui.json ──
// En memoria el IDE sigue trabajando con el texto completo (con #ctl); al guardar se separa y al abrir se vuelve a unir.
function spkHash(t) { t = String(t ?? ''); let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return t.length + '#' + (h >>> 0).toString(16); }
function spkSplit(full) {   // texto con #form/#ctl → { clean, side } (null si no es un formulario del diseñador)
  const L = String(full).split('\n'), clean = [], ent = [];
  for (const l of L) {
    const m = /^([ \t]*)#(form|ctl) (.+)$/.exec(l);
    if (m) { let v; try { v = JSON.parse(m[3]); } catch (e) { v = undefined; } if (v !== undefined && JSON.stringify(v) === m[3]) { ent.push({ k: m[2], at: clean.length, ind: m[1], v }); continue; } }
    clean.push(l);
  }
  if (!ent.some(e => e.k === 'form')) return null;
  const c = clean.join('\n');
  return { clean: c, side: '{\n"v":1,\n"hash":' + JSON.stringify(spkHash(c)) + ',\n"entries":[\n' + ent.map(e => JSON.stringify(e)).join(',\n') + '\n]}\n' };
}
function spkInject(clean, meta) {   // inverso de spkSplit
  const L = String(clean).split('\n'), out = [], ent = meta.entries || []; let k = 0;
  for (let i = 0; i <= L.length; i++) {
    while (k < ent.length && ent[k].at === i) { const e = ent[k++]; out.push(e.ind + '#' + e.k + ' ' + JSON.stringify(e.v)); }
    if (i < L.length) out.push(L[i]);
  }
  return out.join('\n');
}
(() => {
  const side = n => n.replace(/([^\/]*)\.spk$/, 'assets/$1.ui.json'), oldSide = n => n.replace(/\.spk$/, '.ui.json'), noSide = {};   // el diseño va en assets/ → siempre entra en el .wsk
  const rdSide = async n => { for (const f of [side(n), oldSide(n)]) { const r = await _arf(f); if (r && typeof r.content === 'string' && r.content.trim()) return { f, r }; } return null; };
  const _arf = apiReadFile, _asv = apiSave, _fsDo = fsDo, _treeOf = treeOf;
  apiReadFile = async function (name) {
    const r = await _arf.apply(this, arguments);
    try {
      if (!/\.spk$/.test(name) || !r || typeof r.content !== 'string' || /^[ \t]*#form /m.test(r.content) || !isGui(r.content)) return r;
      if ((noSide[name] || 0) > Date.now()) return r;
      const sr = (await rdSide(name) || {}).r, meta = sr ? JSON.parse(sr.content) : null;
      if (!meta) { noSide[name] = Date.now() + 20000; return r; }
      if (meta.hash !== spkHash(r.content)) { if (S.loading && name === S.active) status('El .spk cambió fuera del IDE: se abre como archivo escrito a mano (el diseño guardado ya no coincide)', true); return r; }
      return { ...r, content: spkInject(r.content, meta) };
    } catch (e) { return r; }
  };
  apiSave = async function (name, content) {
    if (/\.spk$/.test(name) && typeof content === 'string' && /^[ \t]*#form /m.test(content)) {
      const sp = spkSplit(content);
      if (sp) { const ok = await _asv(name, sp.clean); if (ok) { await _asv(side(name), sp.side); delete noSide[name]; try { const o = await _arf(oldSide(name)); if (o && typeof o.content === 'string' && o.content.trim()) await _call('fsop', { op: 'delete', from: oldSide(name), to: '', dir: false }, 60000); } catch (e) { } } return ok; }
    }
    return _asv.apply(this, arguments);
  };
  fsDo = async function (op, from, to, dir) {   // renombrar / copiar / borrar un .spk lleva consigo su .ui.json
    const ok = await _fsDo.apply(this, arguments);
    try {
      if (ok && !dir && /\.spk$/.test(from) && (op === 'delete' || /\.spk$/.test(to || ''))) {
        const ex = await rdSide(from);
        if (ex) await _call('fsop', { op, from: ex.f, to: op === 'delete' ? '' : (ex.f === side(from) ? side(to) : oldSide(to)), dir: false }, 60000);
      }
    } catch (e) { }
    return ok;
  };
  treeOf = function (files) { return _treeOf.call(this, files.filter(f => !(/\.ui\.json$/.test(f) && (files.includes(f.replace(/\.ui\.json$/, '.spk')) || files.includes(f.replace(/assets\/([^\/]*)\.ui\.json$/, '$1.spk')))))); };   // el .ui.json no ensucia el árbol
})();

// ── Oculta en el editor las líneas #form / #ctl (siguen en el texto, pero no se ven ni estorban) ──
(() => {
  let t = 0, last = '';
  const hide = () => {
    const ed = S.ed, m = ed && ed.getModel && ed.getModel(); if (!m || !ed.setHiddenAreas) return;
    const n = m.getLineCount(), rs = []; let a = 0;
    for (let i = 1; i <= n; i++) {
      const h = /^[ \t]*#(form|ctl) /.test(m.getLineContent(i));
      if (h && !a) a = i;
      if ((!h || i === n) && a) { rs.push(new S.mon.Range(a, 1, h ? i : i - 1, 1)); a = 0; }
    }
    const key = rs.map(r => r.startLineNumber + '-' + r.endLineNumber).join(',');
    last = key;
    try { ed.setHiddenAreas(rs); } catch (e) { }
  };
  const later = () => { clearTimeout(t); t = setTimeout(() => { hide(); setTimeout(hide, 250); }, 30); };
  const iv = setInterval(() => {
    if (!S.ed || !S.mon) return; clearInterval(iv);
    S.ed.onDidChangeModelContent(later); S.ed.onDidChangeModel && S.ed.onDidChangeModel(() => { last = ''; later(); }); later();
  }, 300);
  const _sc = setCode; setCode = function () { last = ''; const r = _sc.apply(this, arguments); later(); return r; };
  const _tb = tab; tab = function () { const r = _tb.apply(this, arguments); later(); setTimeout(hide, 400); return r; };   // al volver a la pestaña Código se vuelven a ocultar
})();

// Selector de color: aplica el color mientras lo arrastras (sin esperar a cerrar el selector) y mantiene el campo de texto al lado sincronizado
$('#props').addEventListener('input', e => {
  const t = e.target; if (t.type !== 'color' || !t.dataset.k || !S.managed) return;
  const k = t.dataset.k, c = cur(); if (c) c.p[k] = t.value; else S.form[k] = t.value;
  const tx = t.parentElement.querySelector('input:not([type=color])'); if (tx) tx.value = t.value; t.parentElement.classList.remove('empty');
  touch(); render();
});

// Selector de color propio: el diálogo nativo de <input type=color> no siempre abre dentro de la ventana de spkui.
// Al pulsar un cuadro de color se abre una paleta (grises + tonos) con campo de texto #rrggbb y «Quitar». Todo pasa por el mismo evento change de siempre.
(function () {
  const hsl = (h, s, l) => { s /= 100; l /= 100; const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return '#' + [f(0), f(8), f(4)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join(''); };
  const GR = ['#000000', '#222222', '#444444', '#666666', '#888888', '#aaaaaa', '#cccccc', '#e5e5e5', '#f5f5f5', '#ffffff'];
  const HUES = [0, 25, 48, 90, 150, 185, 215, 255, 285, 330], LS = [22, 38, 55, 72, 88];
  const PAL = [...GR, ...LS.flatMap(l => HUES.map(h => hsl(h, 78, l)))];
  const HEX = /^#[0-9a-f]{6}$/i, norm = v => { v = String(v || '').trim().toLowerCase(); return /^#[0-9a-f]{3}$/.test(v) ? '#' + [...v.slice(1)].map(c => c + c).join('') : v; };
  const recent = () => { try { return JSON.parse(localStorage.getItem('spk_recent_colors') || '[]'); } catch (e) { return []; } };
  const remember = h => { try { localStorage.setItem('spk_recent_colors', JSON.stringify([h, ...recent().filter(x => x !== h)].slice(0, 12))); } catch (e) { } };
  function used() {   // colores que ya tiene este diseño (controles y formulario) + los últimos elegidos
    const o = []; const add = v => { v = norm(v); if (HEX.test(v) && !o.includes(v)) o.push(v); };
    try { (S.ctl || []).forEach(c => ['color', 'bg', 'bc', 'bar'].forEach(k => add(c.p && c.p[k])));  ['color', 'bg', 'bg2', 'fg'].forEach(k => add(S.form && S.form[k])); } catch (e) { }
    recent().forEach(add); return o.slice(0, 20);
  }
  let pop = null, tgt = null;
  const close = () => { if (pop) pop.remove(); pop = null; tgt = null; };
  function apply(hex, t) {   // t = cuadro de color al que se aplica (close() ya había vaciado tgt)
    if (!t) return; if (HEX.test(hex)) remember(norm(hex));
    const tx = t.parentElement && t.parentElement.classList.contains('cw') ? t.parentElement.querySelector('input:not([type=color])') : null;
    if (tx) { tx.value = hex; tx.dispatchEvent(new Event('change', { bubbles: true })); }
    else { if (hex) t.value = hex; t.dispatchEvent(new Event('change', { bubbles: true })); }
  }
  function open(t) {
    close(); tgt = t;
    const r = t.getBoundingClientRect(), W = 228;
    pop = document.createElement('div');
    pop.style.cssText = `position:fixed;z-index:99999;width:${W}px;padding:8px;background:#1f2023;border:1px solid #3a3b40;border-radius:8px;box-shadow:0 8px 28px rgba(0,0,0,.6);left:${Math.max(4, Math.min(innerWidth - W - 4, r.left))}px;top:${Math.max(4, Math.min(innerHeight - 330, r.bottom + 4))}px`;
    const U = used(), sw = c => `<button type="button" data-c="${c}" title="${c}" style="height:18px;padding:0;border:1px solid rgba(255,255,255,.18);border-radius:3px;background:${c};cursor:pointer"></button>`;
    pop.innerHTML = (U.length ? `<div style="font-size:10px;color:#9a9ba3;margin:0 0 3px">Usados</div><div style="display:grid;grid-template-columns:repeat(10,1fr);gap:3px;margin-bottom:8px">${U.map(sw).join('')}</div><div style="font-size:10px;color:#9a9ba3;margin:0 0 3px">Paleta</div>` : '') +
      `<div style="display:grid;grid-template-columns:repeat(10,1fr);gap:3px">${PAL.map(c => `<button type="button" data-c="${c}" title="${c}" style="height:18px;padding:0;border:1px solid rgba(255,255,255,.18);border-radius:3px;background:${c};cursor:pointer"></button>`).join('')}</div>` +
      `<div style="display:flex;gap:6px;margin-top:8px"><input id="cpHex" value="${/^#[0-9a-f]{6}$/i.test(t.value) ? t.value : ''}" placeholder="#rrggbb" maxlength="7" style="flex:1;min-width:0;padding:3px 6px;background:#141517;color:#eee;border:1px solid #3a3b40;border-radius:4px"><button type="button" id="cpOk" style="padding:3px 8px">OK</button><button type="button" id="cpNo" style="padding:3px 8px" title="Sin valor: usa el color por defecto">Quitar</button></div>`;
    document.body.appendChild(pop);
    pop.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.c) { const h = b.dataset.c, t0 = tgt; close(); apply(h, t0); }
      else if (b.id === 'cpOk') { const v = pop.querySelector('#cpHex').value.trim(); if (/^#[0-9a-f]{6}$/i.test(v)) { const t0 = tgt; close(); apply(v, t0); } }
      else if (b.id === 'cpNo') { const t0 = tgt; close(); apply('', t0); }
    });
    pop.querySelector('#cpHex').addEventListener('keydown', e => { if (e.key === 'Enter') pop.querySelector('#cpOk').click(); if (e.key === 'Escape') close(); });
  }
  document.addEventListener('click', e => {
    const t = e.target;
    if (t.tagName === 'INPUT' && t.type === 'color' && t.closest('#props, #adj')) { e.preventDefault(); e.stopPropagation(); open(t); return; }
    if (pop && !pop.contains(t)) close();
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
})();

// ── Proyecto en otro lenguaje (Python, PHP, Go…): se trabaja con app.py; el .spk del diseño queda oculto como fuente interna ──
(function () {
  const LEXT = () => Object.values(LANGS).filter(Boolean).map(l => l.ext);
  const allFiles = () => new Set(S.projects.flatMap(p => p.files));
  const baseOf = f => f.replace(/\.[^./\\]+$/, '');
  S.pairs = S.pairs || {};
  function mainOf(spk) {   // fichero del lenguaje que acompaña a este .spk, o ''
    if (!/\.spk$/.test(spk || '')) return '';
    if (spk === S.active && S.managed && +S.form.native && LANGS[S.form.lang]) return (S.pairs[spk] = baseOf(spk) + '.' + LANGS[S.form.lang].ext);
    const fs = allFiles(), b = baseOf(spk), e = LEXT().find(x => fs.has(b + '.' + x) && fs.has(b + '_ui.' + x));
    return e ? b + '.' + e : (S.pairs[spk] || '');
  }
  S.mainOf = spk => mainOf(spk);
  const hasPair = spk => { const fs = allFiles(), b = baseOf(spk); return LEXT().some(x => fs.has(b + '.' + x) && fs.has(b + '_ui.' + x)); };
  const apiOf = () => (typeof apiReadFile === 'function' ? apiReadFile : null);
  // explorador: el .spk del diseño no sale
  const _t = treeOf; treeOf = function (files) { return _t.call(this, files.filter(f => !(/\.spk$/.test(f) && f !== S.active && hasPair(f)) && !(/\.spk$/.test(f) && hasPair(f)))); };
  // abrir app.py → abre el diseño (su .spk) y la pestaña Código enseña app.py
  const _o = openFile;
  openFile = async function (name) {
    if (S.pyMode) await leavePy();
    const m = /^(.*)\.([^./\\]+)$/.exec(name || ''); 
    if (m && m[2] !== 'spk' && LEXT().includes(m[2])) { const fs = allFiles(); if (fs.has(m[1] + '.spk') && fs.has(m[1] + '_ui.' + m[2])) { const r = await _o.call(this, m[1] + '.spk'); if (S.tab !== 'design') tab('design'); return r; } }
    return _o.apply(this, arguments);
  };
  // pestaña Código: edita el fichero del lenguaje
  async function enterPy() {
    const main = mainOf(S.active); if (!main || S.pyMode) return;
    let txt = ''; try { txt = (await apiReadFile(main)).content ?? ''; } catch (e) { }
    for (let i = 0; i < 80 && !S.edReady; i++) await new Promise(r => setTimeout(r, 50));
    if (S.tab !== 'code') return;
    S.spkCode = S.code; S.pyMain = main; S.pyMode = true; S.pvWas = S.pvOpen; S.pvOpen = false;   // la vista previa es del Spork, no del .py
    S.code = txt; S.pyDisk = txt; S.setEd(txt);
    try { const L = { py: 'python', ts: 'typescript', php: 'php', go: 'go', cs: 'csharp', c: 'c', cpp: 'cpp', java: 'java', kt: 'kotlin', jl: 'julia' }[main.split('.').pop()]; if (S.ed && L) monaco.editor.setModelLanguage(S.ed.getModel(), L); } catch (e) { }
    $('#fn').textContent = main;
  }
  async function leavePy() {
    if (!S.pyMode) return;
    try { syncCode(); } catch (e) { }
    const txt = S.code, main = S.pyMain; S.pyMode = false; S.code = S.spkCode; if (S.pvWas !== undefined) S.pvOpen = S.pvWas;
    if (txt !== S.pyDisk) { try { await apiSave(main, txt); } catch (e) { status('No se pudo guardar ' + main, true); } }
    try { if (S.edReady) { S.setEd(S.code); if (S.ed) monaco.editor.setModelLanguage(S.ed.getModel(), 'spork'); } } catch (e) { }
  }
  const _tab = tab;
  tab = function (t) {
    const wasPy = S.pyMode;
    if (wasPy && t !== 'code') { const r = leavePy().then(() => _tab.call(this, t)); return r; }
    const r = _tab.apply(this, arguments);
    if (t === 'code' && mainOf(S.active)) enterPy();
    return r;
  };
  const _sv = save;
  save = async function (quiet) {
    if (S.pyMode) {   // en Código de un proyecto Python: se guarda app.py (el .spk no cambia)
      try { syncCode(); await apiSave(S.pyMain, S.code); S.pyDisk = S.code; S.dirty.delete(S.active); mark(); renderTree(); if (!quiet) status('Guardado: ' + S.pyMain); return true; }
      catch (e) { status('Error al guardar: ' + e.message, true); return false; }
    }
    return _sv.apply(this, arguments);
  };
  // etiquetas: la pestaña y la ruta muestran app.py en lugar de app.spk
  function relabel() {
    try {
      document.querySelectorAll('#ftabs .fti').forEach(el => { const f = el.dataset.f, m = mainOf(f); if (m) { const s = el.querySelector('span'); if (s) { const d = S.dirty.has(f) ? ' ●' : ''; const t = m.split('/').pop() + d; if (s.textContent !== t) s.textContent = t; } el.title = m; } });
      const m = mainOf(S.active); if (m) { const t = S.pyMode ? S.pyMain : m; if ($('#fn').textContent !== t) $('#fn').textContent = t; }
    } catch (e) { }
  }
  setInterval(relabel, 500);
})();


// ── Port de lite-editor: lenguaje por archivo, comparar (diff) y vista previa Markdown ──
(() => {
  const EXTL = { py: 'python', ts: 'typescript', tsx: 'typescript', js: 'javascript', mjs: 'javascript', json: 'json', html: 'html', htm: 'html', css: 'css', md: 'markdown', markdown: 'markdown',
    php: 'php', go: 'go', cs: 'csharp', c: 'c', h: 'c', cpp: 'cpp', hpp: 'cpp', java: 'java', kt: 'kotlin', jl: 'julia', rs: 'rust', lua: 'lua', sql: 'sql', sh: 'shell', bat: 'bat', cmd: 'bat', yml: 'yaml', yaml: 'yaml',
    xml: 'xml', svg: 'xml', toml: 'ini', ini: 'ini', cfg: 'ini', jl: 'julia', v: 'go', txt: 'plaintext', csv: 'plaintext', log: 'plaintext' };
  const langOfName = n => { const x = String(n || '').split('.').pop().toLowerCase(); return x === 'spk' || x === 'htv' || x === 'htx' || x === 'wsk' ? 'spork' : (EXTL[x] || 'plaintext'); };
  const setLang = async () => {
    for (let i = 0; i < 80 && !S.ed; i++) await new Promise(r => setTimeout(r, 50));
    try { const n = S.pyMode ? S.pyMain : S.active; if (S.ed && n) monaco.editor.setModelLanguage(S.ed.getModel(), langOfName(n)); } catch (e) { }
  };
  const _of = openFile;
  openFile = async function (...a) { const r = await _of.apply(this, a); setLang(); return r; };
  const _tb = tab;
  tab = function (t) { const r = _tb.apply(this, arguments); if (t === 'code') setLang(); return r; };

  // ── Comparar ──
  const overlay = (title, onClose) => {
    document.getElementById('cmpov')?.remove();
    const o = document.createElement('div'); o.id = 'cmpov';
    o.style.cssText = 'position:fixed;inset:60px 40px 40px 40px;z-index:9999;background:var(--bg2);border:1px solid var(--bd);border-radius:8px;display:flex;flex-direction:column;box-shadow:0 8px 40px rgba(0,0,0,.5)';
    o.innerHTML = '<div style="display:flex;gap:8px;align-items:center;padding:6px 10px;border-bottom:1px solid var(--bd)"><b style="flex:1">' + E(title) + '</b><button class="b" id="cmpPrev">▲ Anterior</button><button class="b" id="cmpNext">▼ Siguiente</button><button class="b" id="cmpInl">En línea</button><button class="b" id="cmpX">✕ Cerrar</button></div><div id="cmpbody" style="flex:1;min-height:0"></div>';
    document.body.appendChild(o);
    o.querySelector('#cmpX').onclick = () => { onClose && onClose(); o.remove(); };
    return o;
  };
  async function showDiff(leftTxt, leftName, rightTxt, rightName) {
    if (!S.mon) return status('El editor aún no ha cargado', true);
    const M = S.mon, lang = langOfName(S.pyMode ? S.pyMain : S.active);
    let de;
    const o = overlay(leftName + '  ⇄  ' + rightName, () => { try { de.dispose(); lm.dispose(); rm.dispose(); } catch (e) { } });
    const lm = M.editor.createModel(leftTxt, lang), rm = M.editor.createModel(rightTxt, lang);
    de = M.editor.createDiffEditor(o.querySelector('#cmpbody'), { automaticLayout: true, readOnly: true, renderSideBySide: true, theme: document.documentElement.classList.contains('light') ? 'spork-light' : 'spork-dark', originalEditable: false });
    de.setModel({ original: lm, modified: rm });
    let side = true;
    o.querySelector('#cmpInl').onclick = () => { side = !side; de.updateOptions({ renderSideBySide: side }); };
    const go = d => { try { const ch = de.getLineChanges() || []; if (!ch.length) return status('Sin diferencias'); const ed = de.getModifiedEditor(), cur = ed.getPosition().lineNumber;
      const L = ch.map(c => c.modifiedStartLineNumber || 1), t = d > 0 ? (L.find(l => l > cur) ?? L[0]) : ([...L].reverse().find(l => l < cur) ?? L[L.length - 1]); ed.revealLineInCenter(t); ed.setPosition({ lineNumber: t, column: 1 }); } catch (e) { } };
    o.querySelector('#cmpNext').onclick = () => go(1); o.querySelector('#cmpPrev').onclick = () => go(-1);
    setTimeout(() => { const n = (de.getLineChanges() || []).length; status(n ? n + ' bloque(s) con diferencias' : 'Los dos textos son iguales'); }, 400);
  }
  const curName = () => S.pyMode ? S.pyMain : S.active;
  async function cmpDisk() {
    const n = curName(); if (!n) return status('No hay archivo abierto', true);
    if (typeof syncCode === 'function') try { syncCode(); } catch (e) { }
    let disk = ''; try { disk = (await apiReadFile(n)).content ?? ''; } catch (e) { return status('No se pudo leer ' + n + ' del disco', true); }
    showDiff(disk, n + ' (disco)', S.code, n + ' (editor)');
  }
  async function cmpFile() {
    const n = curName(); if (!n) return status('No hay archivo abierto', true);
    const files = (S.projects || []).flatMap(p => p.files.map(f => p.name + '/' + f)).filter(f => f !== n && !IMG.has(ext(f)) && !BIN.has(ext(f)));
    if (!files.length) return status('No hay otros archivos', true);
    const o = overlay('Comparar ' + n + ' con…');
    const b = o.querySelector('#cmpbody'); o.querySelector('#cmpPrev').remove(); o.querySelector('#cmpNext').remove(); o.querySelector('#cmpInl').remove();
    b.style.cssText = 'padding:14px;overflow:auto';
    b.innerHTML = '<input class="inp" id="cmpq" placeholder="filtrar…" style="width:100%;margin-bottom:8px"><div id="cmpl"></div>';
    const draw = () => { const q = b.querySelector('#cmpq').value.toLowerCase(); b.querySelector('#cmpl').innerHTML = files.filter(f => f.toLowerCase().includes(q)).slice(0, 200).map(f => '<div class="pi" data-f="' + E(f) + '" style="padding:4px 8px;cursor:pointer">' + E(f) + '</div>').join(''); };
    draw(); b.querySelector('#cmpq').oninput = draw; b.querySelector('#cmpq').focus();
    b.querySelector('#cmpl').onclick = async e => { const it = e.target.closest('.pi'); if (!it) return; const f = it.dataset.f; let t = ''; try { t = (await apiReadFile(f)).content ?? ''; } catch (x) { return status('No se pudo leer ' + f, true); }
      try { syncCode(); } catch (x) { } o.remove(); showDiff(S.code, n, t, f); };
  }

  // ── Markdown ──
  const mdEsc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function mdInline(s) {
    const codes = [];
    s = mdEsc(s).replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_, a, c) => { codes.push('<code>' + c.trim() + '</code>'); return '\u0001' + (codes.length - 1) + '\u0001'; });
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^)]*&quot;)?\)/g, '<img alt="$1" src="$2">')
      .replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+(?:&quot;|")[^)]*(?:&quot;|"))?\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>')
      .replace(/\*\*([^*\n]+?)\*\*|__([^_\n]+?)__/g, (_, a, b) => '<strong>' + (a || b) + '</strong>')
      .replace(/(^|[^*\w])\*([^*\n]+?)\*(?!\*)|(^|[^_\w])_([^_\n]+?)_(?![_\w])/g, (_, p1, a, p2, b) => (p1 || p2 || '') + '<em>' + (a || b) + '</em>')
      .replace(/~~([^~\n]+?)~~/g, '<del>$1</del>');
    return s.replace(/\u0001(\d+)\u0001/g, (_, i) => codes[+i]);
  }
  function mdBlocks(L) {
    let h = '', i = 0; const n = L.length, isBlank = l => /^\s*$/.test(l);
    const startsBlock = l => /^(\s{0,3}#{1,6}\s|\s{0,3}(```|~~~)|\s{0,3}>|\s*([-*+]|\d+[.)])\s+|\s{0,3}([-*_])(\s*\4){2,}\s*$)/.test(l);
    while (i < n) {
      const l = L[i]; if (isBlank(l)) { i++; continue; } let m;
      if ((m = /^\s{0,3}(```|~~~)\s*([\w+-]*)/.exec(l))) { const f = m[1], buf = []; i++; while (i < n && !L[i].trim().startsWith(f)) { buf.push(L[i]); i++; } i++; h += '<pre><code>' + mdEsc(buf.join('\n')) + '</code></pre>'; continue; }
      if ((m = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l))) { h += '<h' + m[1].length + '>' + mdInline(m[2]) + '</h' + m[1].length + '>'; i++; continue; }
      if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(l)) { h += '<hr>'; i++; continue; }
      if (/^\s{0,3}>/.test(l)) { const b = []; while (i < n && /^\s{0,3}>/.test(L[i])) { b.push(L[i].replace(/^\s{0,3}>\s?/, '')); i++; } h += '<blockquote>' + mdBlocks(b) + '</blockquote>'; continue; }
      if (l.includes('|') && i + 1 < n && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(L[i + 1])) {
        const cells = r => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(x => x.trim()), hd = cells(l); i += 2;
        let t = '<table><thead><tr>' + hd.map(c => '<th>' + mdInline(c) + '</th>').join('') + '</tr></thead><tbody>';
        while (i < n && L[i].includes('|') && !isBlank(L[i])) { t += '<tr>' + cells(L[i]).map(c => '<td>' + mdInline(c) + '</td>').join('') + '</tr>'; i++; }
        h += t + '</tbody></table>'; continue;
      }
      if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) {
        const items = [];
        while (i < n && (!isBlank(L[i]) || (i + 1 < n && /^\s+([-*+]|\d+[.)])\s+/.test(L[i + 1])))) {
          if (isBlank(L[i])) { i++; continue; }
          const mm = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(L[i]);
          if (mm) items.push({ ind: mm[1].replace(/\t/g, '    ').length, ol: /\d/.test(mm[2]), t: mm[3] });
          else if (items.length && !startsBlock(L[i])) items[items.length - 1].t += ' ' + L[i].trim(); else break; i++;
        }
        let k = 0;
        const lvl = ind => { const tag = items[k].ol ? 'ol' : 'ul'; let o = '<' + tag + '>';
          while (k < items.length && items[k].ind === ind) { const it = items[k++]; let tx = mdInline(it.t).replace(/^\[( |x|X)\]\s+/, (_, c) => '<input type="checkbox" disabled' + (c === ' ' ? '' : ' checked') + '> ');
            if (k < items.length && items[k].ind > ind) tx += lvl(items[k].ind); o += '<li>' + tx + '</li>'; }
          return o + '</' + tag + '>'; };
        while (k < items.length) { const b = k; h += lvl(items[k].ind); if (k === b) k++; }
        continue;
      }
      const p = [l]; i++; while (i < n && !isBlank(L[i]) && !startsBlock(L[i])) { p.push(L[i]); i++; }
      h += '<p>' + p.map(x => mdInline(x.replace(/\s+$/, ''))).join('\n') + '</p>';
    }
    return h;
  }
  function mdDoc(t) {
    const dark = !document.documentElement.classList.contains('light');
    const css = `body{font:15px/1.6 "Segoe UI",system-ui,sans-serif;max-width:860px;margin:0 auto;padding:16px 22px;color:${dark ? '#d4d4d4' : '#1f2328'};background:${dark ? '#1e1e1e' : '#fff'}}h1,h2{border-bottom:1px solid ${dark ? '#444' : '#d8dee4'};padding-bottom:.25em}h1,h2,h3,h4{margin:1.2em 0 .5em}code{font-family:Consolas,monospace;background:${dark ? '#2d2d2d' : '#eff1f3'};padding:.15em .35em;border-radius:4px}pre{background:${dark ? '#2d2d2d' : '#f6f8fa'};padding:12px 14px;border-radius:6px;overflow:auto}pre code{background:none;padding:0}blockquote{margin:0 0 1em;padding:0 1em;border-left:4px solid ${dark ? '#555' : '#d0d7de'}}table{border-collapse:collapse}th,td{border:1px solid ${dark ? '#555' : '#d0d7de'};padding:5px 12px}img{max-width:100%}a{color:${dark ? '#6cb6ff' : '#0969da'}}`;
    return '<!DOCTYPE html><meta charset="utf-8"><style>' + css + '</style><body>' + mdBlocks(t.replace(/\r\n?/g, '\n').split('\n'));
  }
  function mdPrev() {
    const n = curName(); if (!n || !/\.(md|markdown)$/i.test(n)) return status('Abre un archivo .md', true);
    try { syncCode(); } catch (e) { }
    const o = overlay('Vista previa — ' + n); const b = o.querySelector('#cmpbody');
    ['#cmpPrev', '#cmpNext', '#cmpInl'].forEach(s => o.querySelector(s)?.remove());
    const f = document.createElement('iframe'); f.style.cssText = 'width:100%;height:100%;border:0;background:#fff'; f.srcdoc = mdDoc(S.code); b.appendChild(f);
  }
  document.getElementById('menubar').addEventListener('click', e => {
    const it = e.target.closest('.mb-item'); if (!it) return;
    ({ 'mb-cmpdisk': cmpDisk, 'mb-cmpfile': cmpFile, 'mb-mdprev': mdPrev })[it.id]?.();
  });
  S.liteCmp = { cmpDisk, cmpFile, mdPrev };
})();


// ── Colores de sintaxis (port del esquema de lite-editor) ──
const SYNK = [['kw', 'Palabras clave', 'keyword'], ['str', 'Cadenas', 'string'], ['num', 'Números', 'number'], ['com', 'Comentarios', 'comment'], ['fn', 'Tipos / funciones', 'type']];
const SYNP = { clasico: { n: 'Clásico', light: {}, dark: {} },
  claude: { n: 'Claude', light: { kw: '#7c3aed', str: '#0a7d4f', num: '#c2410c', com: '#6b7280', fn: '#2563eb' }, dark: { kw: '#c4a1ff', str: '#7ee0a8', num: '#ffb27a', com: '#7d8590', fn: '#7cb7ff' } } };
let SYN = { light: {}, dark: {} }, SYNU = {};
try { const j = JSON.parse(localStorage.getItem('spk_syn') || 'null'); if (j && j.light && j.dark) SYN = j; } catch (e) { }
try { SYNU = JSON.parse(localStorage.getItem('spk_synu') || '{}') || {}; } catch (e) { }
function sporkDefineThemes() {
  const M = window.monaco; if (!M) return;
  const hex = v => /^#[0-9a-f]{6}$/i.test(v || '') ? v.slice(1) : null;
  const rules = (mode, base) => { const o = SYN[mode] || {}; const r = base.slice(); SYNK.forEach(([k, , tok]) => { const c = hex(o[k]); if (c) r.push({ token: tok, foreground: c }); if (k === 'fn' && c) r.push({ token: 'predefined', foreground: c }); }); return r; };
  const _r = (t, f) => ({ token: t, foreground: f });
  M.editor.defineTheme('spork-dark', { base: 'vs-dark', inherit: true, rules: rules('dark', [_r('metadata', '4E5157'), _r('comment', '7A7E85'), _r('string', '6AAB73'), _r('number', '2AACB8'), _r('keyword', 'CF8E6D'), _r('type', '56A8F5')]),
    colors: { 'editor.background': '#1E1F22', 'editor.foreground': '#DFE1E5', 'editorLineNumber.foreground': '#4B5059', 'editorLineNumber.activeForeground': '#A1A3AB', 'editor.lineHighlightBackground': '#26282E', 'editor.selectionBackground': '#1F4D3A', 'editorCursor.foreground': '#CED0D6', 'editorWidget.background': '#2B2D30', 'editorIndentGuide.background1': '#2E3035', 'scrollbarSlider.background': '#80848C55' } });
  M.editor.defineTheme('spork-light', { base: 'vs', inherit: true, rules: rules('light', [_r('metadata', 'C9CCD3'), _r('comment', '8C8C8C'), _r('string', '067D17'), _r('number', '1750EB'), _r('keyword', '0033B3'), _r('type', '871094')]),
    colors: { 'editor.background': '#FFFFFF', 'editorLineNumber.foreground': '#AEB3C2', 'editor.lineHighlightBackground': '#F3FAF6', 'editor.selectionBackground': '#BFE6CE' } });
}
function synApply() {
  try { localStorage.setItem('spk_syn', JSON.stringify(SYN)); } catch (e) { }
  if (!window.monaco) return;
  sporkDefineThemes(); monaco.editor.setTheme(document.documentElement.classList.contains('light') ? 'spork-light' : 'spork-dark');
}
(() => {
  const DEF = { dark: { kw: '#cf8e6d', str: '#6aab73', num: '#2aacb8', com: '#7a7e85', fn: '#56a8f5' }, light: { kw: '#0033b3', str: '#067d17', num: '#1750eb', com: '#8c8c8c', fn: '#871094' } };
  const synGet = id => id.startsWith('u:') ? SYNU[id.slice(2)] : SYNP[id];
  const saveU = () => { try { localStorage.setItem('spk_synu', JSON.stringify(SYNU)); } catch (e) { } };
  function dlg() {
    if (document.getElementById('synp')) { document.getElementById('synp').remove(); return; }
    const t = document.documentElement.classList.contains('light') ? 'light' : 'dark', $$ = s => document.querySelector('#synp ' + s);
    const p = document.createElement('div'); p.id = 'synp';
    p.style.cssText = 'position:fixed;right:24px;top:90px;z-index:9999;width:300px;background:var(--bg2);color:var(--tx);border:1px solid var(--bd);border-radius:10px;padding:14px;box-shadow:0 8px 32px rgba(0,0,0,.5);display:flex;flex-direction:column;gap:8px';
    p.innerHTML = '<b>Colores de sintaxis</b><div style="color:var(--tx3)">Tema ' + (t === 'dark' ? 'oscuro' : 'claro') + '</div><select id="synsel" class="inp"></select>' +
      SYNK.map(([k, n]) => '<label style="display:flex;justify-content:space-between;align-items:center">' + n + '<input type="color" data-k="' + k + '"></label>').join('') +
      '<div style="display:flex;gap:6px"><input id="synnm" class="inp" placeholder="Nombre del esquema" maxlength="30" style="flex:1"><button class="b" id="synsv">Guardar</button></div>' +
      '<div style="display:flex;gap:6px"><button class="b" id="synrm">Borrar este</button><button class="b" id="synrs">Restablecer</button><button class="b" id="synx">Cerrar</button></div>';
    document.body.appendChild(p);
    const fill = () => document.querySelectorAll('#synp input[data-k]').forEach(i => { i.value = (SYN[t] || {})[i.dataset.k] || DEF[t][i.dataset.k]; });
    const same = (o, q) => SYNK.every(([k]) => (o[k] || '') === (q[k] || ''));
    const which = () => { const o = SYN[t] || {}; for (const id of ['clasico', 'claude', ...Object.keys(SYNU).map(n => 'u:' + n)]) { const q = synGet(id); if (q && same(o, q[t] || {})) return id; } return 'custom'; };
    const list = sel => { $$('#synsel').innerHTML = '<option value="clasico">Clásico</option><option value="claude">Claude</option>' + Object.keys(SYNU).map(n => '<option value="u:' + E(n) + '">' + E(n) + '</option>').join('') + '<option value="custom">Personalizado</option>'; $$('#synsel').value = sel; $$('#synrm').disabled = !sel.startsWith('u:'); };
    fill(); list(which());
    $$('#synsel').onchange = e => { const id = e.target.value; if (id === 'custom') return; const q = synGet(id); if (!q) return; SYN = { light: { ...q.light }, dark: { ...q.dark } }; synApply(); fill(); $$('#synrm').disabled = !id.startsWith('u:'); };
    document.querySelectorAll('#synp input[data-k]').forEach(i => i.oninput = () => { SYN[t] = SYN[t] || {}; SYNK.forEach(([k]) => { if (!SYN[t][k]) SYN[t][k] = DEF[t][k]; }); SYN[t][i.dataset.k] = i.value; synApply(); $$('#synsel').value = 'custom'; $$('#synrm').disabled = true; });
    $$('#synsv').onclick = () => { const n = $$('#synnm').value.trim(); if (!n) return $$('#synnm').focus();
      if (/^(clásico|clasico|claude|personalizado)$/i.test(n)) return status('Ese nombre está reservado', true);
      const full = m => { const o = {}; SYNK.forEach(([k]) => { o[k] = (SYN[m] || {})[k] || ''; }); return o; };
      SYNU[n] = { light: full('light'), dark: full('dark') }; saveU(); list('u:' + n); $$('#synnm').value = ''; status('Esquema «' + n + '» guardado'); };
    $$('#synrm').onclick = () => { const id = $$('#synsel').value; if (!id.startsWith('u:')) return; delete SYNU[id.slice(2)]; saveU(); list('custom'); status('Esquema borrado (los colores actuales se mantienen)'); };
    $$('#synrs').onclick = () => { SYN = { light: {}, dark: {} }; synApply(); fill(); list('clasico'); };
    $$('#synx').onclick = () => p.remove();
  }
  document.getElementById('menubar').addEventListener('click', e => { if (e.target.closest('#mb-syn')) dlg(); });
})();

// ── Resaltado de lenguajes (el Monaco incluido no trae basic-languages): tokenizador genérico con las palabras clave de lite-editor ──
function sporkLangs() {
  const M = window.monaco; if (!M || M.__spkLangs) return; M.__spkLangs = true;
  const KW = {"python": ["def", "if", "elif", "else", "for", "while", "return", "import", "from", "class", "True", "False", "None", "in", "not", "and", "or", "pass", "lambda", "with", "as", "try", "except", "finally", "raise", "yield"], "php": ["php", "function", "class", "public", "private", "protected", "static", "return", "if", "elseif", "else", "foreach", "for", "while", "do", "switch", "case", "default", "break", "continue", "echo", "print", "new", "use", "namespace", "try", "catch", "finally", "throw", "require", "include", "require_once", "include_once", "true", "false", "null", "array", "isset", "empty", "unset", "as", "extends", "implements", "interface", "trait", "abstract", "final", "const", "fn", "match", "global", "and", "or", "xor", "self", "parent"], "c": ["if", "else", "for", "while", "do", "switch", "case", "default", "break", "continue", "return", "goto", "sizeof", "typedef", "struct", "union", "enum", "static", "const", "extern", "volatile", "register", "inline", "void", "int", "char", "short", "long", "float", "double", "signed", "unsigned", "auto", "NULL", "true", "false", "bool"], "cpp": ["if", "else", "for", "while", "do", "switch", "case", "default", "break", "continue", "return", "goto", "sizeof", "typedef", "struct", "union", "enum", "static", "const", "extern", "volatile", "register", "inline", "void", "int", "char", "short", "long", "float", "double", "signed", "unsigned", "auto", "class", "public", "private", "protected", "virtual", "override", "final", "template", "typename", "namespace", "using", "new", "delete", "this", "try", "catch", "throw", "nullptr", "true", "false", "bool", "constexpr", "noexcept", "operator", "friend", "explicit", "mutable", "decltype", "std"], "csharp": ["using", "namespace", "class", "struct", "interface", "enum", "public", "private", "protected", "internal", "static", "readonly", "const", "void", "int", "long", "short", "byte", "float", "double", "decimal", "bool", "char", "string", "object", "var", "new", "this", "base", "if", "else", "for", "foreach", "while", "do", "switch", "case", "default", "break", "continue", "return", "try", "catch", "finally", "throw", "null", "true", "false", "async", "await", "in", "is", "as", "out", "ref", "params", "virtual", "override", "abstract", "sealed", "partial", "get", "set", "record", "yield", "lock", "delegate", "event", "explicit", "implicit", "operator", "unsafe", "checked", "unchecked", "fixed", "goto", "stackalloc", "sizeof", "typeof", "nameof", "extern", "volatile", "uint", "ulong", "ushort", "sbyte", "nint", "nuint", "dynamic", "with", "required"], "kotlin": ["fun", "val", "var", "class", "object", "interface", "enum", "data", "sealed", "open", "abstract", "override", "private", "public", "protected", "internal", "import", "package", "if", "else", "when", "for", "while", "do", "return", "break", "continue", "try", "catch", "finally", "throw", "null", "true", "false", "in", "is", "as", "by", "init", "constructor", "companion", "lateinit", "suspend", "inline", "const", "typealias", "this", "super", "it", "Int", "Long", "Double", "Float", "String", "Boolean", "Unit", "Any"], "go": ["break", "default", "func", "interface", "select", "case", "defer", "go", "map", "struct", "chan", "else", "goto", "package", "switch", "const", "fallthrough", "if", "range", "type", "continue", "for", "import", "return", "var", "nil", "true", "false", "iota", "int", "int8", "int16", "int32", "int64", "uint", "uint8", "uint16", "uint32", "uint64", "uintptr", "float32", "float64", "complex64", "complex128", "string", "bool", "byte", "rune", "error", "any", "make", "new", "len", "cap", "append", "copy", "delete", "panic", "recover", "print", "println", "close"], "java": ["abstract", "assert", "boolean", "break", "byte", "case", "catch", "char", "class", "const", "continue", "default", "do", "double", "else", "enum", "extends", "final", "finally", "float", "for", "goto", "if", "implements", "import", "instanceof", "int", "interface", "long", "native", "new", "package", "private", "protected", "public", "return", "short", "static", "strictfp", "super", "switch", "synchronized", "this", "throw", "throws", "transient", "try", "void", "volatile", "while", "var", "record", "sealed", "permits", "yield", "null", "true", "false", "String", "Object", "System"], "lua": ["and", "break", "do", "else", "elseif", "end", "false", "for", "function", "goto", "if", "in", "local", "nil", "not", "or", "repeat", "return", "then", "true", "until", "while", "self", "require", "print", "pairs", "ipairs", "table", "string", "math", "os", "io", "type", "tostring", "tonumber", "setmetatable", "getmetatable", "pcall", "error", "assert"], "julia": ["function", "end", "if", "elseif", "else", "for", "while", "begin", "let", "do", "try", "catch", "finally", "return", "break", "continue", "module", "baremodule", "using", "import", "export", "struct", "mutable", "abstract", "primitive", "type", "macro", "quote", "const", "global", "local", "in", "isa", "where", "true", "false", "nothing", "missing", "Int", "Int8", "Int16", "Int32", "Int64", "Int128", "UInt", "UInt8", "UInt16", "UInt32", "UInt64", "Float16", "Float32", "Float64", "Bool", "Char", "String", "Symbol", "Vector", "Matrix", "Array", "Dict", "Set", "Tuple", "Any", "Union", "Number", "Real", "Integer", "BigInt", "BigFloat", "Nothing", "Function", "println", "print", "show", "length", "push!", "pop!", "append!", "size", "zeros", "ones", "rand", "sum", "map", "filter", "reduce", "collect", "range", "enumerate", "zip", "first", "last", "sort", "sort!", "unique", "join", "split", "replace", "parse", "string", "repeat", "typeof", "isempty", "haskey", "get", "keys", "values", "min", "max", "abs", "sqrt", "floor", "ceil", "round", "div", "mod", "rem", "open", "close", "readline", "readlines", "eof", "error", "throw"], "rust": ["fn", "let", "mut", "const", "static", "struct", "enum", "impl", "trait", "type", "use", "mod", "pub", "crate", "self", "Self", "super", "as", "in", "if", "else", "match", "while", "for", "loop", "break", "continue", "return", "where", "move", "ref", "dyn", "async", "await", "unsafe", "extern", "true", "false", "Some", "None", "Ok", "Err", "Box", "Vec", "String", "Option", "Result", "i8", "i16", "i32", "i64", "i128", "isize", "u8", "u16", "u32", "u64", "u128", "usize", "f32", "f64", "bool", "char", "str"], "sql": ["select", "from", "where", "insert", "into", "values", "update", "set", "delete", "create", "table", "drop", "alter", "add", "index", "view", "join", "left", "right", "inner", "outer", "full", "cross", "on", "group", "by", "order", "having", "limit", "offset", "union", "all", "distinct", "as", "and", "or", "not", "null", "is", "in", "like", "between", "exists", "case", "when", "then", "else", "end", "primary", "key", "foreign", "references", "default", "unique", "check", "begin", "commit", "rollback", "transaction", "pragma", "with", "asc", "desc", "count", "sum", "avg", "min", "max"], "shell": ["if", "then", "else", "elif", "fi", "for", "while", "until", "do", "done", "case", "esac", "function", "in", "return", "exit", "echo", "export", "local", "readonly", "set", "unset", "source", "cd", "test", "true", "false"], "bat": ["echo", "set", "if", "else", "for", "in", "do", "goto", "call", "exit", "pause", "cd", "md", "mkdir", "rd", "rmdir", "del", "copy", "move", "type", "start", "setlocal", "endlocal", "not", "exist", "errorlevel", "defined", "enabledelayedexpansion"], "yaml": ["true", "false", "null", "yes", "no", "on", "off"], "ini": ["true", "false", "yes", "no", "on", "off"], "toml": ["true", "false"], "markdown": [], "vlang": ["as", "asm", "assert", "atomic", "break", "const", "continue", "defer", "dump", "else", "enum", "fn", "for", "go", "goto", "if", "import", "in", "interface", "is", "isreftype", "lock", "match", "module", "mut", "nil", "none", "or", "pub", "return", "rlock", "select", "shared", "sizeof", "spawn", "static", "struct", "true", "false", "type", "typeof", "union", "unsafe", "volatile", "__global", "__offsetof", "comptime", "int", "i8", "i16", "i32", "i64", "u8", "u16", "u32", "u64", "f32", "f64", "string", "bool", "rune", "byte", "voidptr", "char", "usize", "isize", "any", "map", "thread", "chan", "println", "print", "eprintln", "eprint", "panic", "exit", "error"]}, COM = {"python": "#", "php": "//#", "c": "//", "cpp": "//", "csharp": "//", "kotlin": "//", "go": "//", "java": "//", "lua": "--", "julia": "#", "rust": "//", "sql": "--", "shell": "#", "bat": "rem", "yaml": "#", "ini": ";#", "toml": "#", "vlang": "//"}, BLK = {"php": 1, "c": 1, "cpp": 1, "csharp": 1, "kotlin": 1, "go": 1, "java": 1, "rust": 1, "sql": 1, "vlang": 1};
  const have = new Set(M.languages.getLanguages().map(l => l.id));
  const esc = s => s.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&');
  for (const id of Object.keys(KW)) {
    if (!have.has(id)) M.languages.register({ id });
    const lc = COM[id] || '', ci = id === 'sql' || id === 'bat';
    const root = [];
    if (BLK[id]) root.push([/\/\*/, 'comment', '@block']);
    if (id === 'lua') root.push([/--\[\[/, 'comment', '@block']);
    if (id === 'python' || id === 'julia') root.push([/(?:"""|\'\'\')/, 'string', '@tq']);
    if (id === 'bat') root.push([/(?:^|\s)(?:rem|::).*$/, 'comment']);
    else for (const c of lc.match(/\/\/|--|[#;]/g) || []) root.push([new RegExp(esc(c) + '.*$'), 'comment']);
    root.push([/"(?:[^"\\]|\\.)*"/, 'string'], [/'(?:[^'\\]|\\.)*'/, 'string'], [/`(?:[^`\\]|\\.)*`/, 'string']);
    root.push([/\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/, 'number']);
    root.push([/[A-Za-z_$][\w$]*(?=\s*\()/, { cases: { '@kw': 'keyword', '@default': 'predefined' } }]);
    root.push([/[A-Za-z_$][\w$]*/, { cases: { '@kw': 'keyword', '@default': 'identifier' } }]);
    const tok = { defaultToken: '', ignoreCase: ci, kw: KW[id], tokenizer: { root, block: [[/\*\/|\]\]/, 'comment', '@pop'], [/[^*\]]+|./, 'comment']], tq: [[/(?:"""|\'\'\')/, 'string', '@pop'], [/[^"']+|./, 'string']] } };
    try { M.languages.setMonarchTokensProvider(id, tok); } catch (e) { }
    try { M.languages.setLanguageConfiguration(id, { comments: { lineComment: (lc.match(/\/\/|--|[#;]/) || [''])[0] || undefined, blockComment: BLK[id] ? ['/*', '*/'] : undefined }, brackets: [['{', '}'], ['[', ']'], ['(', ')']], autoClosingPairs: [{ open: '{', close: '}' }, { open: '[', close: ']' }, { open: '(', close: ')' }, { open: '"', close: '"' }, { open: "'", close: "'" }] }); } catch (e) { }
  }
  try { M.languages.register({ id: 'ini' }); } catch (e) { }
  try { sporkWebLangs(M); } catch (e) { }
}

// ── HTML, CSS, JS/TS, JSON y XML (tampoco vienen en el Monaco incluido). Usa los mismos tokens que el esquema de colores:
//    etiquetas = palabras clave, atributos = tipos, valores = cadenas
function sporkWebLangs(M) {
  const have = new Set(M.languages.getLanguages().map(l => l.id));
  const reg = id => { if (!have.has(id)) M.languages.register({ id }); };
  const conf = (id, c) => { try { M.languages.setLanguageConfiguration(id, c); } catch (e) { } };
  const pairs = [{ open: '{', close: '}' }, { open: '[', close: ']' }, { open: '(', close: ')' }, { open: '"', close: '"' }, { open: "'", close: "'" }];
  // JavaScript / TypeScript
  const JSKW = ['break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else', 'export', 'extends', 'finally', 'for', 'from', 'function', 'if', 'import', 'in', 'instanceof', 'let', 'new', 'of', 'return', 'super', 'switch', 'this', 'throw', 'try', 'typeof', 'var', 'void', 'while', 'with', 'yield', 'async', 'await', 'static', 'get', 'set', 'true', 'false', 'null', 'undefined', 'NaN', 'Infinity'];
  const TSKW = JSKW.concat(['interface', 'type', 'enum', 'implements', 'namespace', 'declare', 'abstract', 'public', 'private', 'protected', 'readonly', 'as', 'is', 'keyof', 'infer', 'never', 'unknown', 'any', 'string', 'number', 'boolean', 'symbol', 'bigint', 'object', 'satisfies']);
  const jsTok = kw => ({ defaultToken: '', kw, tokenizer: {
    root: [
      [/\/\*/, 'comment', '@block'], [/\/\/.*$/, 'comment'],
      [/`/, 'string', '@tpl'], [/"(?:[^"\\]|\\.)*"/, 'string'], [/'(?:[^'\\]|\\.)*'/, 'string'],
      [/\b0[xX][0-9a-fA-F_]+n?\b|\b\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?n?\b/, 'number'],
      [/[A-Z][\w$]*/, { cases: { '@kw': 'keyword', '@default': 'type' } }],
      [/[a-z_$][\w$]*(?=\s*\()/, { cases: { '@kw': 'keyword', '@default': 'predefined' } }],
      [/[a-z_$][\w$]*/, { cases: { '@kw': 'keyword', '@default': 'identifier' } }],
    ],
    block: [[/\*\//, 'comment', '@pop'], [/[^*]+|./, 'comment']],
    tpl: [[/\$\{/, 'keyword', '@tplx'], [/`/, 'string', '@pop'], [/\\./, 'string'], [/[^`\\$]+|./, 'string']],
    tplx: [[/\}/, 'keyword', '@pop'], { include: 'root' }],
  } });
  reg('javascript'); reg('typescript');
  M.languages.setMonarchTokensProvider('javascript', jsTok(JSKW));
  M.languages.setMonarchTokensProvider('typescript', jsTok(TSKW));
  for (const id of ['javascript', 'typescript']) conf(id, { comments: { lineComment: '//', blockComment: ['/*', '*/'] }, brackets: [['{', '}'], ['[', ']'], ['(', ')']], autoClosingPairs: pairs.concat([{ open: '`', close: '`' }]) });
  // CSS
  reg('css');
  M.languages.setMonarchTokensProvider('css', { defaultToken: '', tokenizer: {
    root: [
      [/\/\*/, 'comment', '@block'],
      [/@[\w-]+/, 'keyword'],
      [/[.#][\w-]+|::?[\w-]+|\*|&/, 'type'],
      [/[a-zA-Z][\w-]*/, 'keyword'],
      [/\{/, '', '@decl'],
      [/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/, 'string'],
    ],
    decl: [
      [/\/\*/, 'comment', '@block'],
      [/\}/, '', '@pop'],
      [/--[\w-]+|[a-zA-Z-]+(?=\s*:)/, 'type'],
      [/:/, '', '@value'],
      [/\{/, '', '@decl'],
      [/[.#][\w-]+|::?[\w-]+|[a-zA-Z][\w-]*/, 'keyword'],
    ],
    value: [
      [/\/\*/, 'comment', '@block'],
      [/;/, '', '@pop'], [/(?=\})/, '', '@pop'],
      [/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/, 'string'],
      [/#[0-9a-fA-F]{3,8}\b/, 'number'],
      [/-?\d*\.?\d+(?:%|[a-zA-Z]+)?/, 'number'],
      [/!important/, 'keyword'],
      [/[\w-]+(?=\()/, 'predefined'],
      [/[\w-]+/, 'string'],
    ],
    block: [[/\*\//, 'comment', '@pop'], [/[^*]+|./, 'comment']],
  } });
  conf('css', { comments: { blockComment: ['/*', '*/'] }, brackets: [['{', '}'], ['[', ']'], ['(', ')']], autoClosingPairs: pairs });
  // JSON
  reg('json');
  M.languages.setMonarchTokensProvider('json', { defaultToken: '', tokenizer: { root: [
    [/"(?:[^"\\]|\\.)*"(?=\s*:)/, 'type'], [/"(?:[^"\\]|\\.)*"/, 'string'],
    [/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/, 'number'], [/\b(?:true|false|null)\b/, 'keyword'], [/\/\/.*$/, 'comment'],
  ] } });
  conf('json', { brackets: [['{', '}'], ['[', ']']], autoClosingPairs: pairs });
  // HTML (con <script> y <style> coloreados como JS y CSS) y XML
  const tagStates = (embed) => {
    const t = {
      root: [
        [/<!--/, 'comment', '@comment'],
        [/<!DOCTYPE[^>]*>|<!doctype[^>]*>|<\?[^>]*\?>/, 'metadata'],
        [/<!\[CDATA\[/, 'string', '@cdata'],
        [/&[#\w]+;/, 'number'],
        [/(<\/)([\w:.-]+)(\s*)(>)/, ['delimiter', 'keyword', '', 'delimiter']],
        [/(<)([\w:.-]+)/, embed ? { cases: { '$2~script': ['delimiter', { token: 'keyword', next: '@tag.script' }], '$2~style': ['delimiter', { token: 'keyword', next: '@tag.style' }], '@default': ['delimiter', { token: 'keyword', next: '@tag.none' }] } } : ['delimiter', { token: 'keyword', next: '@tag.none' }]],
      ],
      comment: [[/-->/, 'comment', '@pop'], [/[^-]+|./, 'comment']],
      cdata: [[/\]\]>/, 'string', '@pop'], [/[^\]]+|./, 'string']],
      tag: [
        [/\/>/, 'delimiter', '@pop'],
        [/>/, { cases: { '$S2==script': { token: 'delimiter', switchTo: '@embJs', nextEmbedded: 'javascript' }, '$S2==style': { token: 'delimiter', switchTo: '@embCss', nextEmbedded: 'css' }, '@default': { token: 'delimiter', next: '@pop' } } }],
        [/[\w:.-]+(?=\s*=)/, 'type'], [/[\w:.-]+/, 'type'],
        [/=/, 'delimiter'],
        [/"[^"]*"|'[^']*'/, 'string'],
        [/[^\s>"'=\/]+/, 'string'],
      ],
    };
    if (embed) {
      t.embJs = [[/<\/script\s*>/, { token: '@rematch', next: '@pop', nextEmbedded: '@pop' }], [/[^<]+|</, '']];
      t.embCss = [[/<\/style\s*>/, { token: '@rematch', next: '@pop', nextEmbedded: '@pop' }], [/[^<]+|</, '']];
    }
    return t;
  };
  reg('html'); reg('xml');
  M.languages.setMonarchTokensProvider('html', { defaultToken: '', ignoreCase: true, tokenizer: tagStates(true) });
  M.languages.setMonarchTokensProvider('xml', { defaultToken: '', tokenizer: tagStates(false) });
  for (const id of ['html', 'xml']) conf(id, { comments: { blockComment: ['<!--', '-->'] }, brackets: [['<', '>'], ['{', '}'], ['(', ')']], autoClosingPairs: [{ open: '"', close: '"' }, { open: "'", close: "'" }, { open: '<!--', close: '-->' }] });
}


// ── Empaquetar (WSK / EXE) un proyecto cuyo programa está en otro lenguaje: el paquete lleva el diseño + el código ──
// Python: el .wsk es un lanzador que ejecuta assets/app.py con proc(); app.py abre su ventana con el paquete spkui (incluido) y spkui.dll.
const SPKUI_PKG = { '__init__.py': "\"\"\"spkui \u2014 ventanas de escritorio con HTML/CSS/JS desde Python (WebView nativo). Sin spkui.exe, sin servidor HTTP.\n\n    import spkui\n    def on_msg(name, data): print(name, data)\n    spkui.on_message(on_msg)\n    spkui.run(\"<h1>Hola</h1>\", title=\"Demo\", width=400, height=300)   # bloquea hasta cerrar (hilo principal)\n\nDesde la p\u00e1gina:  spkui_emit(\"clic\", {n: 1})  \u2192  on_msg(\"clic\", '{\"n\":1}')\nDesde Python:     spkui.eval(\"document.title = 'x'\")   (tambi\u00e9n desde dentro de on_msg)\n\"\"\"\nimport ctypes\nimport os, sys\n\nDEVTOOLS, FRAMELESS, ALWAYS_ON_TOP, NO_DMABUF = 1, 2, 4, 8   # NO_DMABUF: solo Linux (pantalla en blanco con algunas NVIDIA)\n\ndef _find():\n    here = os.path.dirname(os.path.abspath(__file__))\n    names = {\"win32\": [\"spkui.dll\"], \"darwin\": [\"libspkui.dylib\"]}.get(sys.platform, [\"libspkui.so\"])\n    env = os.environ.get(\"SPKUI_DLL\")\n    cands = ([env] if env else []) + [os.path.join(here, \"_lib\", n) for n in names] + \\\n            [os.path.join(here, n) for n in names] + \\\n            [os.path.join(here, \"..\", \"..\", \"..\", \"target\", \"release\", n) for n in names]   # desarrollo: cargo build\n    if sys.platform == 'win32': cands += [os.path.join(d, 'spkui.dll') for d in (r'C:\\spork', r'C:\\spork_studio')]   # instalaci\u00f3n habitual\n    cands.append(os.environ.get(\"VSPK_DLL\"))   # alias antiguo: el \u00faltimo, por si apunta a una librer\u00eda vieja\n    for c in cands:\n        if c and os.path.exists(c):\n            return c\n    raise FileNotFoundError(\"No encuentro la librer\u00eda de spkui; pon SPKUI_DLL=ruta (o instala la wheel de tu sistema)\")\n\ntry:\n    _lib = ctypes.CDLL(_find()); _err = None\nexcept FileNotFoundError as e:   # sin librer\u00eda no se pueden abrir ventanas (se avisa al llamar a run)\n    _lib = None; _err = e\nif _lib:\n    _CB = ctypes.CFUNCTYPE(None, ctypes.c_char_p, ctypes.c_char_p, ctypes.c_void_p)\n    _lib.spkui_version.restype = ctypes.c_char_p\n    _lib.spkui_set_message_callback.argtypes = [_CB, ctypes.c_void_p]\n    _lib.spkui_eval.argtypes = [ctypes.c_char_p]\n    _lib.spkui_run_html.argtypes = [ctypes.c_char_p, ctypes.c_char_p, ctypes.c_uint32, ctypes.c_uint32,\n                                   ctypes.c_char_p, ctypes.c_uint32]\n_keep = []   # el callback tiene que seguir vivo mientras la librer\u00eda lo pueda llamar\n\ndef _need():\n    if _lib is None: raise _err\n    return _lib\n\ndef version():\n    _need()\n    return _lib.spkui_version().decode()\n\ndef on_message(fn):\n    \"\"\"fn(nombre: str, datos: str). Se llama en el hilo del bucle de la ventana.\"\"\"\n    _need()\n    cb = _CB(lambda n, d, _u: fn(n.decode(\"utf-8\", \"replace\"), d.decode(\"utf-8\", \"replace\")))\n    _keep.append(cb)\n    _lib.spkui_set_message_callback(cb, None)\n\ndef eval(js):\n    _need()\n    return _lib.spkui_eval(js.encode(\"utf-8\"))\n\ndef close():\n    _need()\n    return _lib.spkui_close()\n\ndef run(html, title=\"spkui\", width=800, height=600, base_dir=\".\", flags=0):\n    \"\"\"Abre la ventana y NO vuelve hasta que se cierra. Llamar desde el hilo principal.\"\"\"\n    _need()\n    return _lib.spkui_run_html(html.encode(\"utf-8\"), title.encode(\"utf-8\"), width, height,\n                              base_dir.encode(\"utf-8\"), flags)\n\n", 'ui.py': "\"\"\"spkui.ui \u2014 ventanas con widgets desde Python, sin escribir HTML (misma capa que spkui_ui.h de C).\n\n    from spkui import ui\n\n    ui.window(\"Contador\", 360, 260)\n    ui.h1(\"Contador\")\n    ui.bind(\"n\", \"Valor: {}\")\n    with ui.row():\n        ui.button(\"mas\", \"+1\")\n        ui.button(\"reset\", \"Reset\", variant=\"outlined\")\n    ui.state(\"n\", 0)\n\n    n = 0\n    @ui.on(\"mas\")\n    def _():\n        global n; n += 1; ui.set(\"n\", n)\n    @ui.on(\"reset\")\n    def _():\n        global n; n = 0; ui.set(\"n\", n)\n\n    ui.run()          # bloquea hasta cerrar la ventana\n\nLos nombres de etiquetas y atributos son los de HTML (input type=range, select, progress\u2026); ver UI.md.\nForma gen\u00e9rica:  ui.tag(\"input\", id=\"freq\", type=\"range\", min=430, max=440)   \u00b7   ui.tag(\"button\", \"+1\", id=\"mas\")\nContenedores como bloque:  with ui.row(): \u2026   (tambi\u00e9n ui.col(), ui.card(), ui.div(), ui.box(\"row\", class_=\"x\"))\nPalabras reservadas de Python: usa class_ (el guion bajo final se quita).\n\nEventos: @ui.on(\"id\") \u2192 fn(valor) para sliders/inputs/selects/checkbox, fn() para botones.\n         @ui.on(\"*\") \u2192 fn(id, valor) para todos los dem\u00e1s; \"ui:ready\" = ventana construida (carga aqu\u00ed los datos).\nUn atributo mal escrito se avisa por stderr al abrir la ventana (\"[spkui-ui] warn: \u2026 \u00bfquisiste decir \"step\"?\").\n\"\"\"\nimport json\nimport math\nimport sys\nimport traceback\n\nfrom . import on_message as _on_message, eval as _eval, close as _close, run as _run\nfrom . import DEVTOOLS, FRAMELESS, ALWAYS_ON_TOP, NO_DMABUF   # noqa: F401  (se reexportan)\n\n__all__ = [\"window\", \"theme\", \"run\", \"on\", \"state\", \"set\", \"every\", \"cancel\", \"plot_data\", \"push\", \"eval\", \"close\",\n           \"div\", \"row\", \"col\", \"card\", \"box\", \"h1\", \"h2\", \"h3\", \"p\", \"span\", \"hr\", \"bind\", \"button\",\n           \"slider\", \"input\", \"checkbox\", \"select\", \"progress\", \"alert\", \"plot\", \"canvas\", \"html\", \"tag\",\n           \"DEVTOOLS\", \"FRAMELESS\", \"ALWAYS_ON_TOP\", \"NO_DMABUF\"]\n\n_MAXDEPTH = 32\n\n\nclass _Ctx:\n    def __init__(self):\n        self.title, self.w, self.h, self.flags = \"spkui\", 480, 360, 0\n        self.theme, self.primary = \"light\", \"\"\n        self.root = []            # hijos de primer nivel\n        self.stack = [self.root]  # lista donde se a\u00f1ade el siguiente hijo\n        self.state = {}\n        self.handlers = {}\n\n\n_g = _Ctx()\n\n\ndef window(title=\"spkui\", width=480, height=360, theme_=\"light\", primary=\"\", flags=0):\n    \"\"\"Empieza una ventana nueva (descarta lo anterior).\"\"\"\n    global _g\n    handlers = _g.handlers\n    _g = _Ctx()\n    _g.handlers = handlers      # los @ui.on ya registrados se conservan\n    _g.title, _g.w, _g.h, _g.flags = str(title), int(width), int(height), int(flags)\n    _g.theme, _g.primary = theme_, primary or \"\"\n\n\ndef theme(name=\"light\", primary=\"\"):\n    \"\"\"'light' | 'dark' y, opcional, color primario ('#7c3aed').\"\"\"\n    _g.theme, _g.primary = name, primary or \"\"\n\n\ndef _attrs(kw):\n    out = {}\n    for k, v in kw.items():\n        if k.endswith(\"_\") and len(k) > 1:\n            k = k[:-1]\n        if k in (\"t\", \"c\") or not k or not all(ch.isalnum() or ch in \"_-\" for ch in k):\n            print(f'[spkui-ui] atributo ignorado: nombre no v\u00e1lido \"{k}\"', file=sys.stderr)\n            continue\n        if v is None:\n            continue\n        if isinstance(v, float) and not math.isfinite(v):\n            v = 0\n        out[k] = v\n    return out\n\n\ndef _add(tag, text=None, **kw):\n    node = {\"t\": tag}\n    node.update(_attrs(kw))\n    if text is not None:\n        node[\"text\"] = str(text)\n    _g.stack[-1].append(node)\n    return node\n\n\nclass _Block:\n    \"\"\"Contenedor usable como `with ui.row():` (o sin with: ui.row() a\u00f1ade el nodo vac\u00edo).\"\"\"\n    def __init__(self, node):\n        self.node = node\n\n    def __enter__(self):\n        if len(_g.stack) >= _MAXDEPTH:\n            raise RuntimeError(\"spkui.ui: demasiados contenedores anidados\")\n        _g.stack.append(self.node[\"c\"])\n        return self\n\n    def __exit__(self, *exc):\n        _g.stack.pop()\n        return False\n\n\ndef box(tag, **attrs):\n    node = _add(tag, None, **attrs)\n    node[\"c\"] = []\n    return _Block(node)\n\n\ndef div(**attrs):  return box(\"div\", **attrs)\ndef row(**attrs):  return box(\"row\", **attrs)\ndef col(**attrs):  return box(\"col\", **attrs)\ndef card(**attrs): return box(\"card\", **attrs)\n\n\ndef tag(name, text=None, **attrs):\n    \"\"\"Forma gen\u00e9rica: cualquier etiqueta de UI.md.\"\"\"\n    return _add(name, text, **attrs)\n\n\n# texto\ndef h1(text, **kw):   return _add(\"h1\", text, **kw)\ndef h2(text, **kw):   return _add(\"h2\", text, **kw)\ndef h3(text, **kw):   return _add(\"h3\", text, **kw)\ndef p(text, **kw):    return _add(\"p\", text, **kw)\ndef span(text, **kw): return _add(\"span\", text, **kw)\ndef hr(**kw):         return _add(\"hr\", None, **kw)\n\n\ndef bind(key, fmt=\"{}\", dec=None, **kw):\n    \"\"\"Texto que lee el estado `key`; en fmt, {} es el valor.\"\"\"\n    return _add(\"p\", fmt, bind=key, dec=dec, **kw)\n\n\n# controles\ndef button(id, text, variant=None, **kw):\n    return _add(\"button\", text, id=id, variant=variant, **kw)\n\n\ndef slider(id, min, max, value=None, step=None, live=True, **kw):\n    return _add(\"input\", None, id=id, type=\"range\", min=min, max=max,\n                value=min if value is None else value, step=step, live=live, **kw)\n\n\ndef input(id, placeholder=None, value=\"\", type=\"text\", **kw):   # noqa: A001\n    return _add(\"input\", None, id=id, type=type, placeholder=placeholder, value=value, **kw)\n\n\ndef checkbox(id, text=None, checked=False, **kw):\n    return _add(\"input\", text, id=id, type=\"checkbox\", checked=checked, **kw)\n\n\ndef select(id, options, value=None, **kw):\n    \"\"\"options: \"a=Uno|b=Dos\", [\"Uno\", \"Dos\"], [(\"a\", \"Uno\"), \u2026] o {\"a\": \"Uno\", \u2026}.\"\"\"\n    if isinstance(options, dict):\n        options = options.items()\n    if not isinstance(options, str):\n        options = \"|\".join(o if isinstance(o, str) else f\"{o[0]}={o[1]}\" for o in options)\n    return _add(\"select\", None, id=id, options=options, value=value, **kw)\n\n\ndef progress(bind, min=0, max=100, **kw):\n    return _add(\"progress\", None, bind=bind, min=min, max=max, **kw)\n\n\ndef alert(text, variant=None, **kw):\n    return _add(\"alert\", text, variant=variant, **kw)\n\n\ndef plot(id, height=160, ymin=0, ymax=0, points=512, **kw):\n    \"\"\"Gr\u00e1fica de l\u00edneas; ymin == ymax \u2192 autoescala.\"\"\"\n    return _add(\"plot\", None, id=id, height=height, ymin=ymin, ymax=ymax, points=points, **kw)\n\n\ndef canvas(id, width=300, height=150, **kw):\n    return _add(\"canvas\", None, id=id, width=width, height=height, **kw)\n\n\ndef html(code, **kw):\n    \"\"\"Escape: HTML propio, tal cual.\"\"\"\n    return _add(\"html\", None, html=code, **kw)\n\n\ndef state(key, value):\n    \"\"\"Estado inicial que no es de ning\u00fan widget.\"\"\"\n    _g.state[str(key)] = value\n\n\n# eventos\ndef on(id, fn=None):\n    \"\"\"ui.on(\"freq\", fn)  \u00b7  @ui.on(\"freq\")  \u00b7  @ui.on(\"*\") para todos los eventos sin manejador propio.\"\"\"\n    def reg(f):\n        _g.handlers[id] = f\n        return f\n    return reg(fn) if fn is not None else reg\n\n\ndef _call(f, args):\n    try:\n        f(*args)\n    except Exception:\n        traceback.print_exc()\n\n\ndef _dispatch(name, data):\n    if name.startswith(\"ui:\") and name != \"ui:ready\":\n        try:\n            m = json.loads(data).get(\"v\", \"\")\n        except ValueError:\n            m = data\n        print(f\"[spkui-ui] {name[3:]}: {m}\", file=sys.stderr)\n        return\n    try:\n        v = json.loads(data) if data else {}\n    except ValueError:\n        v = {}\n    has_v = isinstance(v, dict) and \"v\" in v\n    val = v[\"v\"] if has_v else None\n    f = _g.handlers.get(name)\n    if f is not None:\n        _call(f, (val,) if has_v else ())\n    elif \"*\" in _g.handlers:\n        _call(_g.handlers[\"*\"], (name, val))\n\n\n# ejecuci\u00f3n\ndef _json(obj):\n    s = json.dumps(obj, ensure_ascii=True, separators=(\",\", \":\"), allow_nan=False)\n    return s.replace(\"<\", \"\\\\u003c\").replace(\">\", \"\\\\u003e\").replace(\"&\", \"\\\\u0026\")\n\n\ndef page():\n    \"\"\"El HTML de la ventana (para depurar). Necesita ui.js junto a la p\u00e1gina o servido por la DLL.\"\"\"\n    tree = {\"theme\": _g.theme, \"primary\": _g.primary, \"state\": _g.state, \"c\": _g.root}\n    return (\"<!doctype html><meta charset=utf-8><meta name=viewport content=\\\"width=device-width,initial-scale=1\\\">\"\n            \"<link rel=stylesheet href=\\\"spork.min.css\\\"><body><div id=app></div>\"\n            \"<script src=\\\"spork.min.js\\\"></script><script src=\\\"ui.js\\\"></script>\"\n            \"<script>Ui.build(\" + _json(tree) + \");</script>\")\n\n\ndef run(base_dir=\".\"):\n    \"\"\"Arma la p\u00e1gina y abre la ventana (hilo principal; bloquea hasta cerrarla). Devuelve el c\u00f3digo de salida.\"\"\"\n    _on_message(_dispatch)\n    return _run(page(), title=_g.title, width=_g.w, height=_g.h, base_dir=base_dir, flags=_g.flags)\n\n\n# cambios en la ventana abierta (desde un manejador o desde otro hilo)\ndef eval(js):   # noqa: A001\n    return _eval(js)\n\n\ndef close():\n    return _close()\n\n\ndef set(key, value):   # noqa: A001\n    if isinstance(value, float) and not math.isfinite(value):\n        value = 0\n    return _eval(f\"Ui.set({json.dumps(str(key))},{json.dumps(value)})\")\n\n\ndef _plot_call(fn, id, data):\n    vals = [0 if (isinstance(v, float) and not math.isfinite(v)) else v for v in data]\n    return _eval(f\"Ui.{fn}({json.dumps(str(id))},{json.dumps(vals)})\")\n\n\ndef every(name, ms):\n    \"\"\"Temporizador en la p\u00e1gina: cada `ms` llega el evento `name` (sin datos) a @ui.on(name).\"\"\"\n    return _eval(f\"Ui.every({json.dumps(str(name))},{int(ms)})\")\n\n\ndef cancel(name):\n    return _eval(f\"Ui.cancel({json.dumps(str(name))})\")\n\n\ndef plot_data(id, data):\n    \"\"\"Sustituye los datos de una gr\u00e1fica.\"\"\"\n    return _plot_call(\"plot\", id, data)\n\n\ndef push(id, data):\n    \"\"\"A\u00f1ade un valor o una lista a una gr\u00e1fica (se desplaza).\"\"\"\n    return _plot_call(\"push\", id, [data] if isinstance(data, (int, float)) else data)\n" };   // copia del paquete spkui de Python (usa spkui.dll: C:\\spork, SPKUI_DLL o junto al programa)
(() => {
  const dirOf = f => f.slice(0, f.lastIndexOf('/') + 1), stemOf = f => f.slice(f.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '');
  S.packLang = async function (t) {
    const spk = S.active, main = S.mainOf ? S.mainOf(spk) : '';
    if (!main) return 'fallthrough';
    const x = ext(main);
    if (['go', 'rs', 'c', 'cpp', 'cs', 'java', 'kt'].includes(x)) {
      // lenguajes que generan su propio ejecutable: spork build compila y deja exe + spkui.dll + assets/ en dist/
      if (t === 'wsk') { out('ℹ Para ' + x + ' no hay .wsk: usa EXE (compila y deja la carpeta dist/ con el ejecutable y spkui.dll)', 'w'); return 'done'; }
      const dir0 = dirOf(spk);
      out('▶ spork build ' + main, 'i'); status('Compilando…');
      try {
        const r = await _call('run', { args: ['build', main] }, 3600000);
        if (r && r.ok === false) { out('✘ ' + (r.error || 'el servidor no pudo lanzarlo'), 'e'); return 'done'; }
        if (r && r.log) await pollRun(r.log);
        out('✔ ' + dir0 + 'dist/ (ejecutable + spkui.dll + assets)', 'k'); status('Compilado'); loadList();
      } catch (e) { out('✘ ' + e.message, 'e'); }
      return 'done';
    }
    if (!['py', 'php', 'js', 'ts', 'mjs', 'jl'].includes(x)) { out('⚠ El empaquetado de ' + x + ' todavía no incluye el código: se empaqueta solo el diseño', 'w'); return 'fallthrough'; }
    const dir = dirOf(spk), base = stemOf(main);
    // spork pack app.py: mete app.py + *_ui.py + assets/ + paquete spkui + run.json; al abrir el .wsk/.exe ejecuta Python (que usa spkui.dll)
    const args = ['pack', main].concat(t === 'exe' ? ['--exe'] : []);
    out('▶ spork ' + args.join(' '), 'i'); status('Empaquetando…');
    try {
      const r = await _call('run', { args }, 3600000);
      if (r && r.ok === false) { out('✘ ' + (r.error || 'el servidor no pudo lanzarlo'), 'e'); return 'done'; }
      if (r && r.log) await pollRun(r.log);
      out('✔ ' + dir + base + '.' + (t === 'exe' ? 'exe' : 'wsk') + ' (abre la app de ' + x.toUpperCase() + ' con spkui.dll)', 'k'); status('Paquete listo'); loadList();
    } catch (e) { out('✘ ' + e.message, 'e'); }
    return 'done';
  };
  const _t = treeOf; treeOf = function (files) { return _t.call(this, files.filter(f => !/(^|\/)_wsk\//.test(f))); };
})();


// ── Comprobador de sintaxis al escribir (port del de lite-editor): (), [], {} y cadenas sin cerrar, sin servidor de lenguaje ──
(() => {
  const CFAM = { c: 1, cpp: 1, cc: 1, cs: 1, java: 1, kt: 1, go: 1, rs: 1, js: 1, mjs: 1, ts: 1, php: 1 };
  const OPEN = { ')': '(', ']': '[', '}': '{' };
  // regiones «html { … }» de Spork: HTML/JS crudo; se tapan con espacios (mismas líneas) para que no confundan al comprobador
  function maskHtml(t) {
    const re = /^[ \t]*html[ \t]*\{[ \t]*$/gm; let o = '', last = 0, m;
    while ((m = re.exec(t))) {
      const a = m.index + m[0].length; let e = -1;
      if (/^\s*<(?:!doctype|html)/i.test(t.slice(a, a + 40))) { const k = t.toLowerCase().indexOf('</html>', a); e = k < 0 ? -1 : t.indexOf('}', k); }
      if (e < 0) { const r = /\n\}[ \t]*(?:\n|$)/g; r.lastIndex = a; const x = r.exec(t); e = x ? x.index + 1 : -1; }
      if (e < 0) break;
      o += t.slice(last, a) + t.slice(a, e).replace(/[^\n]/g, ' '); last = e; re.lastIndex = e;
    }
    return o + t.slice(last);
  }
  function check(text, x) {
    if (text.length > 400000) return [];
    let line = '//', block = true;
    if (x === 'py') { if (/"""|'''/.test(text)) return []; line = '#'; block = false; }
    else if (x === 'spk') { line = '#'; text = maskHtml(text); if (text.includes('`')) return []; }
    else if (CFAM[x]) {
      if (x === 'go' && text.includes('`')) return [];
      if (x === 'php') { if (/\?>\s*\S/.test(text) || text.includes('<<<')) return []; }
      if (x === 'rs' && (/'[A-Za-z_]\w*(?!['\w])/.test(text) || /\br#*"|\bb"/.test(text))) return [];
      if (/^(?:c|cpp|cc|cs|kt|java)$/.test(x) && (/"""|\bR"|@"|\$"|`/.test(text) || /^\s*#\s*(?:if|ifdef|ifndef|define|region)/m.test(text))) return [];
      if ((x === 'js' || x === 'ts' || x === 'mjs') && (text.includes('`') || /[=(,:!&|?]\s*\/(?![\/*])/.test(text))) return [];
    } else return [];
    const out = [], st = [], last = {};
    let ln = 1, col = 1, i = 0; const n = text.length;
    const adv = ch => { if (ch === '\n') { ln++; col = 1; } else col++; };
    while (i < n) {
      const ch = text[i];
      if (line.length === 1 ? ch === line : text.startsWith(line, i)) { while (i < n && text[i] !== '\n') { i++; col++; } continue; }
      if (x === 'php' && ch === '#') { while (i < n && text[i] !== '\n') i++; continue; }
      if (block && ch === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2); const stop = e < 0 ? n : e + 2; for (; i < stop; i++) adv(text[i]); continue; }
      if (ch === '"' || ch === "'") {
        const sl = ln, sc = col; let j = i + 1, ok = false;
        while (j < n && text[j] !== '\n') { if (text[j] === '\\') { j += 2; continue; } if (text[j] === ch) { ok = true; break; } j++; }
        if (!ok) { out.push({ line: sl, col: sc, msg: 'Cadena sin cerrar', kind: 'syn' }); { const e = Math.min(j, n); col += e - i; i = e; } continue; }
        col += j + 1 - i; i = j + 1; continue;
      }
      if (ch === '(' || ch === '[' || ch === '{') st.push({ c: ch, line: ln, col });
      else if (ch === ')' || ch === ']' || ch === '}') {
        const want = OPEN[ch]; let d = st.length - 1; while (d >= 0 && st[d].c !== want) d--;
        if (d < 0) {
          const lc = last[want];
          out.push({ line: ln, col, msg: `«${ch}» sin abrir` + (lc && lc.ol !== lc.cl && lc.cl !== ln ? ` (la «${want}» de la línea ${lc.ol} ya se cerró en la línea ${lc.cl})` : ''), kind: 'syn' });
        } else {
          for (let j = st.length - 1; j > d; j--) out.push({ line: st[j].line, col: st[j].col, msg: `«${st[j].c}» sin cerrar`, kind: 'syn' });
          const o = st[d]; st.length = d; last[want] = { ol: o.line, cl: ln };
        }
      }
      adv(ch); i++;
    }
    for (const o of st) out.push({ line: o.line, col: o.col, msg: `«${o.c}» sin cerrar`, kind: 'syn' });
    return out.slice(0, 50);
  }
  let tm = 0;
  function run() {
    clearTimeout(tm);
    tm = setTimeout(() => {
      try {
        const f = S.active; if (!f) return;
        const x = ext(f);
        const txt = (S.ed && S.ed.getValue) ? S.ed.getValue() : (S.code || '');
        const L = S.lspD && S.lspD[f];
        S.syn = L ? L.slice() : check(txt, x).map(p => ({ file: f, line: p.line, col: p.col, msg: p.msg, kind: 'syn', sev: 'e' }));
        S.renderProbs && S.renderProbs(); S.applyMarkers && S.applyMarkers();
      } catch (e) { }
    }, 450);
  }
  S.synCheck = run;
  const boot = setInterval(() => {
    if (S.ed && S.ed.onDidChangeModelContent && !S.ed._synHook) {
      S.ed._synHook = true;
      S.ed.onDidChangeModelContent(run);
      S.ed.onDidChangeModel && S.ed.onDidChangeModel(() => { S.syn = []; run(); });
      run();
    }
    if (S.ed && S.ed._synHook) clearInterval(boot);
  }, 800);
  // al cambiar de archivo, los avisos del anterior se quitan
  const _oF = openFile; openFile = async function () { S.syn = []; const r = await _oF.apply(this, arguments); run(); return r; };
})();


// ── LSP: diagnósticos de servidores de lenguaje (gopls, clangd, rust-analyzer, pylsp, typescript-language-server), port de lite-editor ──
// El servidor lo lanza studio_rs desde una lista cerrada; aquí solo se habla JSON-RPC (lsp_start / lsp_send / lsp_poll).
(() => {
  const LSPID = { go: 'go', c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', hpp: 'cpp', rs: 'rust', py: 'python', ts: 'typescript', js: 'javascript', mjs: 'javascript' };
  const GROUP = { go: 'go', c: 'c', h: 'c', cpp: 'c', cc: 'c', hpp: 'c', rs: 'rs', py: 'py', ts: 'ts', js: 'ts', mjs: 'ts' };
  const MARK = ['go.mod', 'Cargo.toml', 'package.json', 'tsconfig.json', 'pyproject.toml', 'compile_commands.json', 'CMakeLists.txt', '.clangd'];
  let ON = true; try { ON = localStorage.getItem('lspon') !== '0'; } catch (e) { }
  const sess = {}, warned = {};
  S.lspD = S.lspD || {};
  const norm = p => String(p).replace(/\\/g, '/');
  const toUri = p => { p = norm(p); return (p[0] === '/' ? 'file://' : 'file:///') + p.split('/').map(encodeURIComponent).join('/'); };
  const fromUri = u => { let p = decodeURIComponent(String(u).replace(/^file:\/\//, '')); if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1); return norm(p); };
  const allF = () => new Set(S.projects.flatMap(p => p.files));
  const dirOfF = f => f.slice(0, f.lastIndexOf('/'));
  function rootOf(file) {
    const fs = allF(); let d = dirOfF(file);
    for (let i = 0; i < 8 && d !== ''; i++) {
      if (MARK.some(m => fs.has(d + '/' + m))) return d;
      const u = dirOfF(d); if (u === d) break; d = u;
    }
    return dirOfF(file);
  }
  const send = (s, o) => { o.jsonrpc = '2.0'; return _call('lsp_send', { id: s.id, msg: JSON.stringify(o) }); };
  const note = m => { try { status('LSP: ' + m); } catch (e) { } };
  function fail(s, why) {
    if (s.failed) return; s.failed = true; s.ready = false; clearInterval(s.timer);
    for (const k in s.pend) { try { s.pend[k].rej(new Error(why)); } catch (e) { } } s.pend = {};
    if (!warned[s.group]) { warned[s.group] = 1; note('no se pudo usar el servidor de ' + s.group + ' (' + why + '). Instálalo y ponlo en el PATH; mientras, se usa la comprobación básica.'); }
  }
  function req(s, method, params, ms) {
    return new Promise((res, rej) => {
      const id = ++s.seq, t = setTimeout(() => { delete s.pend[id]; rej(new Error('tiempo agotado')); }, ms || 8000);
      s.pend[id] = { res: r => { clearTimeout(t); res(r); }, rej: e => { clearTimeout(t); rej(e); } };
      send(s, { id, method, params }).catch(e => { clearTimeout(t); delete s.pend[id]; rej(e); });
    });
  }
  function onMsg(s, raw) {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (m.id != null && (m.result !== undefined || m.error) && !m.method) { const p = s.pend[m.id]; if (p) { delete s.pend[m.id]; m.error ? p.rej(new Error(m.error.message || 'error')) : p.res(m.result); } return; }
    if (m.id != null && m.method) { send(s, { id: m.id, result: m.method === 'workspace/configuration' ? ((m.params && m.params.items) || []).map(() => null) : null }).catch(() => { }); return; }
    if (m.method === 'textDocument/publishDiagnostics') {
      const p = fromUri(m.params.uri).toLowerCase(), base = norm(s.rootAbs).replace(/\/+$/, '').toLowerCase();
      if (!p.startsWith(base + '/')) return;
      const rel = (s.rootRel ? s.rootRel + '/' : '') + p.slice(base.length + 1);
      const file = [...allF()].find(f => f.toLowerCase() === rel);
      if (!file) return;
      S.lspD[file] = (m.params.diagnostics || []).filter(g => !g.severity || g.severity <= 2).map(g => ({ file, line: g.range.start.line + 1, col: g.range.start.character + 1, msg: String(g.message).split('\n')[0] + (g.source ? ' [' + g.source + ']' : ''), kind: 'lsp', sev: g.severity === 2 ? 'w' : 'e' }));
      if (file === S.active) { S.syn = S.lspD[file].slice(); S.renderProbs && S.renderProbs(); S.applyMarkers && S.applyMarkers(); }
    }
  }
  function start(group, lang, rootRel) {
    const key = group + '|' + rootRel; if (sess[key]) return sess[key];
    const s = sess[key] = { key, group, rootRel, id: 0, seq: 0, pend: {}, ready: false, failed: false, open: {}, rootAbs: '' };
    s.readyP = (async () => {
      try {
        const r = await _call('lsp_start', { lang, root: rootRel });
        if (!r || r.ok === false) throw new Error((r && r.error) || 'no arranca');
        s.id = r.id; s.rootAbs = norm(r.root);
        s.timer = setInterval(async () => {
          try { const p = await _call('lsp_poll', { id: s.id }); (p.msgs || []).forEach(x => onMsg(s, x)); if (p.alive === false) fail(s, 'el servidor terminó'); } catch (e) { }
        }, 400);
        const ini = await req(s, 'initialize', { processId: null, clientInfo: { name: 'spork-studio' }, rootUri: toUri(s.rootAbs), rootPath: s.rootAbs, workspaceFolders: [{ uri: toUri(s.rootAbs), name: 'root' }],
          capabilities: { textDocument: { synchronization: { didSave: true }, publishDiagnostics: {} }, workspace: { configuration: true, workspaceFolders: true } } }, 45000);
        await send(s, { method: 'initialized', params: {} });
        s.ready = true; note('listo (' + group + ')'); return true;
      } catch (e) { fail(s, (e && e.message) || String(e)); return false; }
    })();
    return s;
  }
  async function sync() {
    if (!ON) return;
    const f = S.active; if (!f) return; const x = (f.split('.').pop() || '').toLowerCase();
    if (!LSPID[x]) return;
    const rootRel = rootOf(f), s = start(GROUP[x], x, rootRel);
    if (!(await s.readyP) || s.failed) return;
    const text = (S.ed && S.ed.getValue) ? S.ed.getValue() : (S.code || '');
    const abs = s.rootAbs.replace(/\/+$/, '') + '/' + (rootRel ? f.slice(rootRel.length + 1) : f), o = s.open[f];
    if (!o) { s.open[f] = { v: 1, text }; await send(s, { method: 'textDocument/didOpen', params: { textDocument: { uri: toUri(abs), languageId: LSPID[x], version: 1, text } } }); }
    else if (o.text !== text) { o.v++; o.text = text; await send(s, { method: 'textDocument/didChange', params: { textDocument: { uri: toUri(abs), version: o.v }, contentChanges: [{ text }] } }); }
  }
  let tm = 0; const later = ms => { clearTimeout(tm); tm = setTimeout(() => { sync().catch(() => { }); }, ms); };
  const boot = setInterval(() => {
    if (S.ed && S.ed.onDidChangeModelContent && !S.ed._lspHook) {
      S.ed._lspHook = true; clearInterval(boot);
      S.ed.onDidChangeModelContent(() => later(700));
      S.ed.onDidChangeModel && S.ed.onDidChangeModel(() => later(200));
      later(500);
    }
  }, 900);
  S.lspToggle = on => { ON = !!on; try { localStorage.setItem('lspon', ON ? '1' : '0'); } catch (e) { } if (!ON) { S.lspD = {}; S.syn = []; S.synCheck && S.synCheck(); } else later(100); return ON; };
})();
