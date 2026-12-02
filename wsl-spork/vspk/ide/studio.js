// studio.js — Spork Studio: diseñador de formularios (cuadrícula, estilo VB) + Preview real compilada + editor + ejecutar.
// Backend (vspk_bridge.js): apiListFiles, apiReadFile, apiSave, apiNewProject, apiPreview, openFileNative, _call, onFsChange.
const $ = s => document.querySelector(s);
const E = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const Q = s => String(s ?? '').replace(/"/g, "'").replace(/\s*\n\s*/g, ' ');   // texto seguro dentro de "..."
const snap = n => Math.round(n / 8) * 8;
const ext = n => (n.split('.').pop() || '').toLowerCase();
const isGui = c => /^\s*import\s+["'](gui|web|vspk)["']/m.test(c || '') || /^\s*app\s+["']/m.test(c || '');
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
  label:    ['A',  'Label',     100, 24,  { text: 'Label1' }, TXT],
  h1:       ['H1', 'Heading 1', 220, 40,  { text: 'Título' }, TXT],
  h2:       ['H2', 'Heading 2', 200, 34,  { text: 'Subtítulo' }, TXT],
  h3:       ['H3', 'Heading 3', 180, 28,  { text: 'Encabezado' }, TXT],
  p:        ['¶',  'Párrafo',   220, 48,  { text: 'Texto del párrafo.' }, MULTI],
  link:     ['🔗', 'Link',      120, 24,  { text: 'Enlace', href: '#' }, [...TXT, ['href', 'URL', 'text'], ['target', 'Target', ['_self', '_blank']]]],
  button:   ['▭',  'Button',    112, 40,  { text: 'Button', variant: 'filled' }, [...TXT, ['variant', 'Variant', ['filled', 'outlined', 'text', 'danger']], ['onClick', 'Click', 'text']]],
  input:    ['▤',  'TextBox',   160, 40,  { placeholder: 'Escribe...', type: 'text' }, [['label', 'Label', 'text'], ['placeholder', 'Placeholder', 'text'], ['type', 'InputType', ['text', 'password', 'email', 'tel', 'url', 'search']], BIND]],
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
  Plantillas: ['tpl:side', 'tpl:bar', 'tpl:full', 'tpl:page', 'tpl:two', 'tpl:cards', 'tpl:login'], Layout: ['row', 'col', 'grid', 'card', 'bar', 'status', 'frame', 'hr'], Datos: ['list', 'table', 'progress', 'spinner'], Media: ['img', 'video', 'audio', 'avatar', 'canvas', 'chart'], Estado: ['badge', 'chip', 'alert', 'details'], Avanzado: ['raw'] };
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
  try { const d = (await apiReadFile(n)).content; if (d !== S.lastDisk[n]) { logEv('DISCO CAMBIÓ POR FUERA ' + n + ' antes=' + sig(S.lastDisk[n]) + ' ahora=' + sig(d)); S.lastDisk[n] = d; } } catch (e) { }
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
    + '<div style="color:var(--tx2);margin:6px 0 14px">Hecho con Spork sobre vspk</div>'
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
  const re = /https?:\/\/[^\s"'<>)\]]+/g; let last = 0, m;
  while ((m = re.exec(t))) {
    if (m.index > last) d.appendChild(document.createTextNode(t.slice(last, m.index)));
    const u = m[0], a = document.createElement('a');
    a.textContent = u; a.href = u; a.className = 'lnk'; a.title = 'Abrir en el navegador';
    a.onclick = e => { e.preventDefault(); openUrl(u); };
    d.appendChild(a); last = m.index + u.length;
  }
  if (last < t.length) d.appendChild(document.createTextNode(t.slice(last)));
  o.appendChild(d); o.scrollTop = 1e9; if (c === 'e' && typeof outTab === 'function') outTab('out');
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
  if (num(p.bw) && +p.bw) s.push(`border:${p.bw}px solid ${p.bc || '#cccccc'}`);
  if (num(p.opacity)) s.push('opacity:' + (+p.opacity / 100));
  return s.join(';');
}
const csv = s => String(s || '').split(',').map(x => x.trim());
function view(c) {
  const p = c.p, i = inl(p), f = 'width:100%;height:100%;box-sizing:border-box;';
  const btn = { filled: 'sz-btn-filled', outlined: 'sz-btn-outlined', text: 'sz-btn-text', danger: 'sz-btn-danger' }[p.variant] || 'sz-btn-filled';
  switch (c.t) {
    case 'raw': return p.kind === 'html' ? `<div class="rawv">${(p.src || '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+="[^"]*"/gi, '')}</div>`
      : p.kind === 'stmt' ? `<div class="rawv">${rawHtml(rawParse(p.src || ''))}</div>`
      : `<div class="rawc">‹${E(p.kind)}› ${(p.src || '').split('\n').filter(x => x.trim()).length} líneas</div>`;
    case 'label': return `<div class="sz-label" style="${i}">${+p.expr ? '{' + E(p.text) + '}' : E(p.text)}</div>`;
    case 'h1': case 'h2': case 'h3': return `<${c.t} class="sz-${c.t}" style="margin:0;${i}">${E(p.text)}</${c.t}>`;
    case 'p': return `<p class="sz-p" style="margin:0;${i}">${E(p.text)}</p>`;
    case 'link': return `<a style="color:var(--sz-primary);text-decoration:underline;${i}">${E(p.text)}</a>`;
    case 'button': return `<button class="sz-btn ${btn}" style="${f}${i}">${E(p.text)}</button>`;
    case 'input': return p.label ? `<div style="display:flex;flex-direction:column;gap:4px;width:100%"><div class="sz-label" style="font-size:.8em;opacity:.7;height:auto;text-align:center">${E(p.label)}</div><input class="sz-input" type="${E(p.type || 'text')}" placeholder="${E(p.placeholder)}" style="width:100%;height:auto;box-sizing:border-box;${i}"></div>`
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
    case 'img': return `<div style="${f}border:1px dashed #999;display:flex;align-items:center;justify-content:center;color:#888;overflow:hidden;${i}">${p.src ? `<img src="${E(bgUrl(p.src, true))}" style="width:100%;height:100%;object-fit:${p.fit || 'cover'}" onerror="this.replaceWith('🖼')">` : '🖼'}</div>`;
    case 'video': return `<div style="${f}background:#111;color:#fff;display:flex;align-items:center;justify-content:center;border-radius:6px">▶ ${E(p.src) || 'video'}</div>`;
    case 'audio': return `<div style="${f}background:#f1f3f4;border-radius:99px;display:flex;align-items:center;padding:0 14px;color:#555">🔊 ${E(p.src) || 'audio'}</div>`;
    case 'avatar': return p.src ? `<img src="${E(bgUrl(p.src, true))}" style="${f}object-fit:cover;border-radius:50%">` : `<div style="${f}border-radius:50%;background:#ddd;display:flex;align-items:center;justify-content:center">👤</div>`;
    case 'chart': return `<div style="${f}display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;border:1px dashed #aaa;border-radius:8px;color:#666;background:rgba(98,0,238,.05);${+p.width ? 'max-width:' + (+p.width) + 'px;' : ''}">📈 ${E(p.title || p.label || 'chart')}<small>${E(p.type)}</small></div>`;
    case 'canvas': return `<div style="${f}${i};display:flex;align-items:center;justify-content:center;color:#888;border:1px dashed #aaa">canvas</div>`;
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
function nodeHtml(c) {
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
    case 'raw': return p.kind === 'stmt' ? ind + (p.src || '').trim().replace(/\n/g, '\n' + ind) : `${ind}${p.kind || 'html'} {\n${p.src || ''}\n${ind}}`;
    case 'label': return `${ind}${p.tag === 'text' ? 'text' : 'label'} ${+p.expr ? p.text : `"${Q(p.text)}"`}${sty || !+p.expr ? ` { ${sty} }` : ''}`;
    case 'h1': case 'h2': case 'h3': case 'p': return `${ind}${c.t} "${Q(p.text)}" { ${sty} }`;
    case 'link': return `${ind}a { text:"${Q(p.text)}" href:"${Q(p.href || '#')}"${A('target', p.target)} ${sty} }`;
    case 'button': {
      const ac = S.form.color, v = { outlined: `;background:transparent;color:${ac};border:2px solid ${ac}`, text: `;background:transparent;color:${ac};box-shadow:none`, danger: ';background:#b3261e;color:#fff' }[p.variant] || '';
      const oc = (p.onClick || '').trim(), onc = oc ? (+p.arrow ? ` onClick: -> { ${oc} }` : /[^=!<>]=(?!=)|[(;\n]/.test(oc) ? ` onClick:{ ${oc} }` : ` onClick:"${Q(oc)}"`) : '';
      return `${ind}button "${Q(p.text)}" { style:"${cstyle(c, v)}"${onc} }`;
    }
    case 'input': return `${ind}input${p.name ? ' ' + p.name : ''} {${A('label', p.label)}${p.placeholder !== undefined && p.placeholder !== '' || !p.label ? ` placeholder:"${Q(p.placeholder)}"` : ''}${A('type', p.type !== 'text' ? p.type : '')}${bind} ${sty} }`;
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
    case 'chart': { const q = (k, v) => v !== undefined && v !== '' ? `\n${ind}  ${k}: ${/^[\[{]|^[A-Za-z_][\w.]*$/.test(String(v).trim()) && (k === 'xs' || k === 'ys') ? String(v).trim() : `"${Q(v)}"`}` : ''; return `${ind}chart {${q('type', p.type)}${q('label', p.label)}${q('xs', p.xs)}${q('ys', p.ys)}${q('title', p.title)}${q('xlabel', p.xlabel)}${q('ylabel', p.ylabel)}${+p.width ? `\n${ind}  width: "${+p.width}"` : ''}\n${ind}}`; }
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
function splitOutside(code) {   // lo que hay fuera de app{ } (imports, bloques python{}/bun{}…) se conserva al regenerar
  const ap = /\bapp\s+"[^"]*"\s*\{/.exec(code); if (!ap) return { pre: '', post: '' };
  const end = rawBlock(code, ap.index + ap[0].length - 1);
  const pre = code.slice(0, ap.index).split('\n').filter(l => (!/^\s*#/.test(l) || /^\s*#\s*@(?!(title|color|bgColor|windowW|windowH)\b)/.test(l)) && !/^\s*import\s+["']web["']\s*;?\s*$/.test(l)).join('\n').trim();
  return { pre, post: code.slice(end + 1).trim() };
}
function gen() {
  const f = S.form, ind = '      ';
  const st = f.state.trim() ? `    state {\n${f.state.trim().split('\n').map(l => '      ' + l.trim()).join('\n')}\n    }\n\n` : '';
  const rec = (pid, d) => kids(pid).map(c => {
    const pad = ind + '  '.repeat(d), head = `${pad}#ctl ${JSON.stringify(c)}\n`;
    if (!CONT.has(c.t)) return head + cline(c, pad);
    const inner = rec(c.id, d + 1), tag = { row: 'row', col: 'col', grid: 'grid' }[c.t], cls = { card: +c.p.center ? 'sz-card sz-center' : 'sz-card', shell: shellCls(c), side: 'sz-sidebar', main: 'sz-main', bar: 'sz-toolbar', status: 'sz-statusbar', tabbar: 'sz-toolbar' }[c.t], st = contStyle(c, true);
    return head + (tag ? `${pad}${tag} {` : `${pad}div { ${CLSA}:"${cls}"`) + (st ? ` style:"${st}"` : '') + (inner ? '\n' + inner : '') + `\n${pad}}`;
  }).join('\n');
  const body = flow() ? rec(null, 0) : S.ctl.map(c => `${ind}#ctl ${JSON.stringify(c)}\n${cline(c, ind)}`).join('\n');
  return `# @title "${Q(f.title)}"\n# @color "${f.color}"\n${f.bg ? `# @bgColor "${f.bg}"\n` : ''}# @windowW ${f.w}\n# @windowH ${f.h}\n#form ${JSON.stringify({ ...f, pre: undefined, post: undefined })}\n\nimport "web"\n${f.pre ? f.pre + '\n' : ''}\n` +
    `app "${Q(f.title)}" {\n  page Home "/" {\n${st}    ${flow() ? 'col' : 'div'} { ${flow() ? `${+f.dark ? CLSA + ':"sz-col sz-dark"' : ''}${themeCss(f) ? ` style:"${themeCss(f)}"` : ''}` : `${+f.dark ? CLSA + ':"sz-dark" ' : ''}style:"position:relative;width:${f.w}px;height:${f.h}px${themeCss(f) ? ';' + themeCss(f) : ''}"`}\n${body}\n    }\n  }\n}\n${f.post ? '\n' + f.post + '\n' : ''}`;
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
  return '';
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
      if (c.t === 'button') {   // onClick escrito en el código → de vuelta al diseñador
        const a = m.index + m[0].length, b = i + 1 < ms.length ? ms[i + 1].index : code.length;
        c.p = c.p || {}; const ev = evOf(code.slice(a, b)); if (ev) c.p.onClick = ev; else delete c.p.onClick;
      }
      return c;
    }).filter(Boolean);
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
    } else { const nl = t.indexOf('\n', j); const rest = t.slice(j, nl < 0 ? n : nl); if (!/^\s*$/.test(rest)) { extra = true; j = nl < 0 ? n : nl; } }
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
function convertRaw() {
  const code = S.code, mt = k => { const m = new RegExp('^#\\s*@' + k + '\\s+"?([^"\\n]*?)"?\\s*$', 'm').exec(code); return m ? m[1] : ''; };
  S.form.title = mt('title') || /app\s+"([^"]*)"/.exec(code)?.[1] || 'Form1';
  if (+mt('windowW')) S.form.w = +mt('windowW'); if (+mt('windowH')) S.form.h = +mt('windowH');
  if (mt('color')) S.form.color = mt('color'); if (mt('bgColor')) S.form.bg = mt('bgColor');
  S.form.layout = 'flow'; S.ctl = []; S.sel = null; Object.assign(S.form, splitOutside(code)); S.convertedFrom = { name: S.active, code };
  let body = code; const pg = /\bpage\s+\w+\s+"[^"]*"\s*\{/.exec(code);
  if (pg) { const o = pg.index + pg[0].length - 1; body = code.slice(o + 1, rawBlock(code, o)); }
  const add = (t, par, p) => { const c = mkCtl(t); Object.assign(c.p, p); if (par) c.par = par; S.ctl.push(c); return c; };
  const walk = (nodes, par) => nodes.forEach(x => {
    const tg = x.tag.toLowerCase(), plain = !x.attrs.style && !x.attrs.class && !x.extra;
    if (tg === 'state' && !par && x.body != null) { S.form.state = dedent(x.body); return; }
    if (['html', 'js', 'ts', 'css'].includes(tg) && x.body != null) { add('raw', par, { kind: tg, src: dedent(x.body) }); return; }
    if (tg === 'text' && !par0(x)) {   // text "…" { style:"text-align:center" } · text variable · text "a" + b
      const bp = x.body != null ? propScan(x.body) : [], okb = bp.every(([k, v]) => k === 'style' && /^"\s*text-align\s*:\s*(left|center|right)\s*;?\s*"$/.test(v || ''));
      if (okb && !x.attrs.class && !x.attrs.style) {
        const al = bp.length ? /(left|center|right)/.exec(bp[0][1])[1] : '', p = x.body == null && x.extra ? { text: x.src.slice(x.tag.length).trim(), expr: 1, tag: 'text' } : x.arg && !x.extra ? { text: x.arg, tag: 'text' } : null;
        if (p) { if (al) p.align = al; add('label', par, p); return; }
      }
    }
    if (['h1', 'h2', 'h3', 'p', 'label'].includes(tg) && plain) { add(tg, par, { text: x.arg }); return; }
    if (tg === 'button' && plain) {   // button [nombre] { text: "…" onClick: -> { … } }
      const b = x.body || '', oi = b.indexOf('onClick'); let rest = b;
      if (oi >= 0) { const ob = b.indexOf('{', oi); rest = ob < 0 ? b : b.slice(0, oi) + b.slice(rawBlock(b, ob) + 1); }
      const keys = [...rest.matchAll(/([\w-]+)\s*:/g)].map(m => m[1]), ev = x.body ? evOf(x.body) : '', tx = x.arg || rawProp(x, 'text') || '';
      if (keys.every(k => k === 'text') && (oi < 0 || ev) && !/^\{/.test(tx)) {
        const p = { text: tx }; if (ev) p.onClick = ev; if (/onClick\s*:\s*->/.test(b)) p.arrow = 1; if (x.name) p.name = x.name; add('button', par, p); return;
      }
    }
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
          if (tg === 'chart') { if (['xs', 'ys'].includes(k)) p[k] = v; else if (v && v[0] === '"') p[k] = unqv(v); else { okc = false; break; } }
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
  walk(rawParse(body), null);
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
const TPL = {
  'tpl:side': ['◫', 'App con lateral', ['shell', {}, [['side', {}, [['h3', { text: 'Mi app' }], ['button', { text: 'Inicio', variant: 'text' }], ['button', { text: 'Ajustes', variant: 'text' }]]],
    ['main', {}, [['h2', { text: 'Inicio' }], ['card', {}, [['p', { text: 'Contenido de la página.' }]]]]]]]],
  'tpl:bar': ['▬', 'App con barra superior', ['shell', {}, [['bar', { pad: '8' }, [['label', { text: 'Mi app' }]]],
    ['main', {}, [['h2', { text: 'Inicio' }], ['card', {}, [['p', { text: 'Contenido de la página.' }]]]]]]]],
  'tpl:full': ['▤', 'Barra + lateral + estado', ['shell', {}, [['bar', { pad: '8' }, [['label', { text: 'Mi app' }]]], ['side', {}, [['button', { text: 'Inicio', variant: 'text' }], ['button', { text: 'Ajustes', variant: 'text' }]]],
    ['main', {}, [['h2', { text: 'Inicio' }], ['card', {}, [['p', { text: 'Contenido de la página.' }]]]]], ['status', { pad: '0' }, [['label', { text: 'Listo' }]]]]]],
  'tpl:page': ['▯', 'Página centrada', ['col', { pad: '24', gap: '16', items: 'center' }, [['h1', { text: 'Título' }], ['p', { text: 'Descripción de la página.' }], ['row', {}, [['button', { text: 'Aceptar' }], ['button', { text: 'Cancelar', variant: 'outlined' }]]]]]],
  'tpl:two': ['◫', 'Dos columnas', ['row', { wrap: '0', items: 'start', gap: '16' }, [['col', { grow: '1' }, [['card', {}, [['h3', { text: 'Columna 1' }], ['p', { text: 'Texto.' }]]]]], ['col', { grow: '1' }, [['card', {}, [['h3', { text: 'Columna 2' }], ['p', { text: 'Texto.' }]]]]]]]],
  'tpl:cards': ['⊞', 'Tarjetas en rejilla', ['grid', { cols: '3' }, [1, 2, 3].map(n => ['card', {}, [['h3', { text: 'Título ' + n }], ['p', { text: 'Descripción.' }]]])]],
  'tpl:login': ['🔑', 'Formulario de acceso', ['col', { items: 'center', justify: 'center', pad: '16' }, [['card', { fw: '320' }, [['h2', { text: 'Iniciar sesión' }], ['input', { placeholder: 'Usuario' }], ['input', { placeholder: 'Contraseña', type: 'password' }], ['button', { text: 'Entrar' }]]]]]],
};
const TB = [['button', { text: '🏠 Inicio', variant: 'text', grow: '1' }], ['button', { text: '🔍 Buscar', variant: 'text', grow: '1' }], ['button', { text: '👤 Perfil', variant: 'text', grow: '1' }]];
const ITEM = (n, m) => ['row', { items: 'center', justify: 'start', gap: '12', pad: '12', wrap: '0' }, [['avatar', {}], ['col', { grow: '1', gap: '2', pad: '0' }, [['label', { text: n, bold: '1' }], ['p', { text: m }]]], ['badge', { text: '2' }]]];
const BUB = (t, mine) => ['card', mine ? { bg: '#6750a4', color: '#ffffff', bw: '1', bc: 'transparent', radius: '16', pad: '10', self: 'end', fw: '240' } : { bg: '#f1f3f4', bw: '1', bc: 'transparent', radius: '16', pad: '10', self: 'start', fw: '240' }, [['p', { text: t }]]];
const APPBAR = t => ['bar', { pad: '8' }, [['label', { text: t }]]];
Object.assign(TPL, {
  'tpl:tabs': ['▭', 'Pestañas inferiores', ['shell', {}, [
    APPBAR('Inicio'),
    ['main', {}, [['h2', { text: 'Bienvenido' }], ['card', {}, [['p', { text: 'Contenido de la pestaña.' }]]]]],
    ['tabbar', {}, TB],
  ]]],
  'tpl:list': ['≣', 'Lista de mensajes', ['shell', {}, [
    APPBAR('Mensajes'),
    ['main', { pad: '0', gap: '0' }, [ITEM('Ana García', 'Nos vemos mañana'), ITEM('Luis Pérez', 'Gracias por todo'), ITEM('Marta Ruiz', '¿Quedamos?')]],
  ]]],
  'tpl:detail': ['🖼', 'Detalle de producto', ['shell', {}, [
    APPBAR('Detalle'),
    ['main', { pad: '0', gap: '0' }, [
      ['img', { fw: '2000' }, [], { w: 390, h: 220 }],
      ['col', { pad: '16', gap: '8' }, [
        ['h2', { text: 'Título del producto' }], ['label', { text: '19,90 €', bold: '1' }],
        ['p', { text: 'Descripción del producto con sus características principales.' }], ['button', { text: 'Comprar' }],
      ]],
    ]],
  ]]],
  'tpl:home': ['⌂', 'Inicio con tarjetas', ['shell', {}, [
    APPBAR('Hola 👋'),
    ['main', {}, [
      ['grid', { cols: '2', gap: '12' }, [['128', 'Pedidos'], ['4,2k', 'Visitas'], ['32', 'Mensajes'], ['98%', 'Satisfacción']].map(([a, b]) => ['card', { pad: '12' }, [['h2', { text: a }], ['p', { text: b }]]])],
      ['card', {}, [['h3', { text: 'Actividad reciente' }], ['p', { text: 'Sin novedades.' }]]],
    ]],
    ['tabbar', {}, TB],
  ]]],
  'tpl:profile': ['👤', 'Perfil y ajustes', ['shell', {}, [
    APPBAR('Perfil'),
    ['main', {}, [
      ['col', { items: 'center', gap: '4', pad: '0' }, [['avatar', {}, [], { w: 80, h: 80 }], ['h3', { text: 'Nombre Apellido' }], ['p', { text: 'correo@ejemplo.com' }]]],
      ['card', {}, [['switch', { text: 'Notificaciones', checked: '1' }], ['switch', { text: 'Modo oscuro' }], ['switch', { text: 'Sonido', checked: '1' }]]],
      ['button', { text: 'Cerrar sesión', variant: 'danger' }],
    ]],
  ]]],
  'tpl:chat': ['💬', 'Chat', ['shell', {}, [
    APPBAR('Ana García'),
    ['main', { gap: '8' }, [BUB('Hola 👋', false), BUB('Hola, ¿qué tal?', true), BUB('Todo bien, ¿y tú?', false)]],
    ['tabbar', { pad: '8', gap: '8' }, [['input', { placeholder: 'Escribe un mensaje…', grow: '1' }], ['button', { text: 'Enviar' }]]],
  ]]],
  'tpl:onboard': ['👋', 'Bienvenida', ['col', { pad: '32', gap: '16', items: 'center', justify: 'center' }, [
    ['img', {}, [], { w: 240, h: 160 }], ['h1', { text: 'Bienvenido' }], ['p', { text: 'Descubre todo lo que puedes hacer con la app.' }],
    ['button', { text: 'Siguiente' }], ['button', { text: 'Saltar', variant: 'text' }],
  ]]],
  'tpl:search': ['🔍', 'Buscador', ['shell', {}, [
    ['bar', { pad: '8' }, [['input', { placeholder: 'Buscar…', grow: '1' }]]],
    ['main', { gap: '8' }, [1, 2, 3].map(n => ['card', { pad: '12' }, [['label', { text: 'Resultado ' + n, bold: '1' }], ['p', { text: 'Descripción breve del resultado.' }]]])],
  ]]],
  'tpl:gallery': ['▦', 'Tienda (rejilla)', ['shell', {}, [
    APPBAR('Tienda'),
    ['main', {}, [['grid', { cols: '2', gap: '12' }, [1, 2, 3, 4].map(n => ['card', { pad: '8' }, [['img', { fw: '2000' }, [], { w: 150, h: 110 }], ['label', { text: 'Producto ' + n, bold: '1' }], ['p', { text: '19,90 €' }]]])]]],
  ]]],
});
const DT = { w: 900, h: 560 }, MB = { w: 390, h: 700 }, WB = { w: 900, h: 520 };
const TPLMETA = { 'tpl:side': { tags: ['Escritorio'], ...DT }, 'tpl:bar': { tags: ['Escritorio'], ...DT }, 'tpl:full': { tags: ['Escritorio'], ...DT }, 'tpl:two': { tags: ['Escritorio', 'Web'], w: 900, h: 400 },
  'tpl:page': { tags: ['Web'], ...WB }, 'tpl:cards': { tags: ['Web'], ...WB }, 'tpl:login': { tags: ['Móvil', 'Web'], w: 390, h: 640 },
  'tpl:tabs': { tags: ['Móvil'], ...MB }, 'tpl:list': { tags: ['Móvil'], ...MB }, 'tpl:detail': { tags: ['Móvil'], ...MB }, 'tpl:home': { tags: ['Móvil'], ...MB }, 'tpl:profile': { tags: ['Móvil'], ...MB },
  'tpl:chat': { tags: ['Móvil'], ...MB }, 'tpl:onboard': { tags: ['Móvil'], ...MB }, 'tpl:search': { tags: ['Móvil'], ...MB }, 'tpl:gallery': { tags: ['Móvil'], ...MB } };
for (const k in TPL) T[k] = [TPL[k][0], TPL[k][1], 0, 0, {}, []];
function tplBuild(spec, par, idx) {
  const [t, p, ks, sz] = spec, c = mkCtl(t); Object.assign(c.p, p || {}); if (sz) Object.assign(c, sz);
  if (idx !== undefined) insertAt(c, par, idx); else { if (par) c.par = par; S.ctl.push(c); }
  (ks || []).forEach(k => tplBuild(k, c.id));
  return c;
}
function flowCreate(t, par, idx) {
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
    if (n >= 3) { S.lastDown = null; openEvent(id); return; }
    S.lastDown = { id, t: now, n };
    if (S.sel !== id) select(id); return flow() ? flowDrag(e, id) : drag(e, 'm');
  }
  if (S.tool) return draw(e);
  select(null);
});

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
  else if (kind === 'color') inp = `<span class="cw"><input type="color" data-k="${k}" value="${/^#[0-9a-f]{6}$/i.test(v) ? v : (/^#[0-9a-f]{6}$/i.test(dv || '') ? dv : '#000000')}"><input data-k="${k}" value="${E(v)}" placeholder="${E(dv || '')}"></span>`;
  else inp = `<input data-k="${k}" value="${E(v)}" ${kind === 'num' ? 'inputmode="decimal"' : ''} ${dis ? 'disabled' : ''}>`;
  return `<tr><td>${l}</td><td>${inp}</td></tr>`;
}
// Color efectivo por defecto (lo que se ve aunque el campo esté vacío): botón relleno = acento del formulario.
function dflt(c, k) {
  if (c.t !== 'button') return '';
  const v = c.p.variant || 'filled', ac = S.form.color;
  if (k === 'bg') return v === 'filled' ? ac : v === 'danger' ? '#b3261e' : '';
  if (k === 'color') return (v === 'filled' || v === 'danger') ? '#ffffff' : ac;
  if (k === 'bc') return v === 'outlined' ? ac : '';
  return '';
}

// ── Panel inferior: Ajustes (deslizadores) / Salida ────────────────
const sideTab = t => { const sd = $('#side'); sd.classList.toggle('t-files', t === 'files'); sd.classList.toggle('t-props', t === 'props'); document.querySelectorAll('#stabs .ot').forEach(b => b.classList.toggle('on', b.dataset.s === t)); try { sv('stab', t); } catch (e) {} };
document.querySelectorAll('#stabs .ot').forEach(b => b.onclick = () => sideTab(b.dataset.s));
const outTab = t => { const w = $('#outw'); w.classList.toggle('ad', t === 'ad'); document.querySelectorAll('#outw .ot').forEach(b => b.classList.toggle('on', b.dataset.o === t)); };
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
  else rows = [['title', 'Caption', 'text', S.form.title], ['w', 'Width', 'num', S.form.w], ['h', 'Height', 'num', S.form.h], ['layout', 'Layout', ['Flujo', 'Libre'], flow() ? 'Flujo' : 'Libre'], ['color', 'Color', 'color', S.form.color], ['bg', 'Fondo', 'color', S.form.bg || '', '#ffffff'], ['fg', 'Texto', 'color', S.form.fg || '', '#1c1c1e'], ['bg2', 'Degradado a', 'color', S.form.bg2 || '', '#6200ee'], ['bgimg', 'Imagen fondo', 'text', S.form.bgimg || ''], ['bgfit', 'Ajuste', ['cover', 'contain', 'repeat'], S.form.bgfit || 'cover'],
    ['font', 'Fuente', FONTS, S.form.font || ''], ['radius', 'Radio', 'range', S.form.radius ?? '', 8], ['dark', 'Modo oscuro', 'bool', S.form.dark || 0],
    ['state', 'Estado', 'multi', S.form.state], ['css', 'CSS', 'ro', themeText(S.form)]];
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

// ── Vista previa: la app REAL compilada, en una ventana vspk independiente (fuera del IDE) ──
let pvSeq = 0, pvTimer = 0;
const metaN = (k, d) => { const m = new RegExp('^#\\s*@' + k + '\\s+"?([^"\\n]*?)"?\\s*$', 'm').exec(S.code); return m ? m[1] : d; };
const pvUi = on => { S.pvOpen = on; document.querySelector('#tabs [data-t=preview]').classList.toggle('on', on); };
window.__pv_closed = () => pvUi(false);     // el backend avisa cuando cierras la ventana de vista previa
async function preview() {
  if (!S.pvOpen || !S.active) return;
  if (!isGui(S.code)) return status('La vista previa solo funciona con proyectos visuales (import "web")', true);
  const w = +metaN('windowW', S.form.w) || 390, h = +metaN('windowH', S.form.h) || 350;
  const title = metaN('title', /app\s+"([^"]*)"/.exec(S.code)?.[1] || 'Form1');
  const seq = ++pvSeq; status('Compilando vista previa…');
  if (S.dirty.has(S.active) && !(await save(true))) return status('No se pudo guardar el archivo antes de compilar', true);
  try {
    const r = await _call('pv_show', { name: S.active, title, w: w + 16, h: h + 39 }, 120000); if (seq !== pvSeq) return;
    if (!r || r.ok === false) { const er = r?.errors?.length ? r.errors : [r?.error || 'error desconocido']; er.forEach(x => out('✘ ' + x, 'e')); return status('Vista previa: error de compilación', true); }
    status('Vista previa actualizada');
  } catch (e) { if (seq === pvSeq) { out('✘ Vista previa: ' + e.message, 'e'); status('Vista previa: ' + e.message, true); } }
}
function togglePv(on = !S.pvOpen) {
  pvUi(on);
  if (on) preview(); else _call('pv_close', {}).catch(() => { });
}
// Se actualiza sola un instante después de cada cambio (diseño o código); si no compila, la ventana conserva la última versión buena.
const schedulePv = () => { if (!S.pvOpen) return; clearTimeout(pvTimer); pvTimer = setTimeout(preview, 900); };

// ── Archivos ────────────────────────────────────────────────────────
function treeOf(files) {
  const root = { d: {}, f: [] };
  for (const f of files) { let n = root; const p = f.split('/').slice(1); p.slice(0, -1).forEach(s => n = n.d[s] ??= { d: {}, f: [] }); n.f.push(f); }
  return root;
}
function renderTree() {
  const T0 = $('#tree'); T0.innerHTML = '';
  if (!S.projects.length) { T0.innerHTML = '<div class="fi dir">Sin proyectos — pulsa Nuevo</div>'; return; }
  const rw = (txt, pad, cls, fn, title, ctx) => { const d = document.createElement('div'); d.className = 'fi ' + cls; d.style.paddingLeft = pad + 'px'; d.textContent = txt; d.title = title || txt; d.onclick = () => { if (ctx) S.ctxT = ctx; fn(); }; if (ctx) d.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); showCtx(e, ctx); }; T0.appendChild(d); };
  const walk = (n, key, depth) => {
    for (const k of Object.keys(n.d).sort()) {
      const kk = key + '/' + k, o = S.open.has(kk);
      rw((o ? '📂 ' : '📁 ') + k, 10 + depth * 12, 'dir', () => { o ? S.open.delete(kk) : S.open.add(kk); renderTree(); }, kk, { path: kk, dir: true });
      if (o) walk(n.d[k], kk, depth + 1);
    }
    for (const f of n.f.sort()) {
      const nm = f.split('/').pop(), x = ext(nm);
      rw((IMG.has(x) ? '🖼 ' : x === 'spk' ? '🟣 ' : '📄 ') + nm + (S.dirty.has(f) ? ' ●' : ''), 10 + depth * 12, f === S.active ? 'on' : '', () => openFile(f), f, { path: f, dir: false });
    }
  };
  for (const p of S.projects) {
    const o = S.open.has(p.name);
    rw((o ? '📂 ' : '📁 ') + p.name, 6, 'dir', () => { o ? S.open.delete(p.name) : S.open.add(p.name); renderTree(); }, p.name, { path: p.name, dir: true, root: true });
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
    monaco.languages.register({ id: 'spork' });
    monaco.languages.setMonarchTokensProvider('spork', { tokenizer: { root: [
      [/#.*$/, 'comment'], [/"([^"\\]|\\.)*"/, 'string'], [/\b\d+(\.\d+)?\b/, 'number'],
      [/\b(app|page|state|def|if|else|for|in|while|return|break|next|loop|import|val|var|true|false|nil|match|try|except|struct|rust|wasmc|kotlin|bun|python)\b/, 'keyword'],
      [/\b(label|button|input|card|row|div|span|img|select|option|textarea|hr|p|h1|h2|h3|text|gap)\b/, 'type'],
    ] } });
    const ed = monaco.editor.create($('#code'), { value: S.code, language: 'spork', automaticLayout: true, minimap: { enabled: false }, mouseWheelZoom: true, fontSize: (() => { try { return clamp8(+localStorage.getItem('spk_fs') || 13); } catch (e) { return 13; } })(), theme: document.documentElement.classList.contains('light') ? 'vs' : 'vs-dark' });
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
const TARGET = { rust: 'rust', kt: 'kt', web: 'web', pwa: 'pwa' };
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
  if (!S.active || IMG.has(ext(S.active)) || BIN.has(ext(S.active))) return status('Abre un archivo .spk para ejecutar', true);
  if (!(await save(true))) return;
  const args = t === 'run' ? ['run', S.active] : ['build', S.active, '-t', TARGET[t]];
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
  { const pt = document.querySelector('#stabs [data-s=props]'); if (pt) pt.style.display = v ? '' : 'none'; if (!v) sideTab('files'); }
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
  try { S.ctl = []; S.sel = null; S.form = { ...S.form, layout: 'flow', w: m.w, h: m.h }; tplBuild(TPL[k][2], null, undefined); html = kids(null).map(nodeHtml).join(''); }
  finally { S.ctl = sv.ctl; S.form = sv.form; S.sel = sv.sel; }
  const sc = Math.min(176 / m.w, 132 / m.h);
  return thumbs[k] = `<div class="tpv" style="width:${m.w}px;height:${m.h}px;transform:translateX(-50%) scale(${sc.toFixed(3)});--sz-primary:#6200ee">${html}</div>`;
}
function wGallery() {
  const vis = wKind === 'visual'; $('#welcome').classList.toggle('wv', vis); $('#tplg').style.display = vis ? 'flex' : 'none'; if (!vis) return;
  const keys = ['blank', ...Object.keys(TPL).filter(k => wTag === 'Todas' || TPLMETA[k].tags.includes(wTag))];
  $('#tplt').innerHTML = ['Todas', 'Escritorio', 'Móvil', 'Web'].map(t => `<button class="tg${t === wTag ? ' on' : ''}" data-g="${t}">${t}</button>`).join('');
  $('#tpll').innerHTML = keys.map(k => `<div class="tc${k === wTpl ? ' on' : ''}" data-k="${k}"><div class="tth">${k === 'blank' ? '<span class="tbl">＋</span>' : tplThumb(k)}</div><b>${k === 'blank' ? 'En blanco' : E(TPL[k][1])}</b></div>`).join('');
  $('#tplt').querySelectorAll('.tg').forEach(b => b.onclick = () => { wTag = b.dataset.g; wGallery(); });
  $('#tpll').querySelectorAll('.tc').forEach(c => c.onclick = () => { wTpl = c.dataset.k; try { localStorage.setItem('spk_tpl', wTpl); } catch (e) { } wGallery(); });
}
async function applyTpl(k) {   // monta la plantilla elegida en el formulario recién creado
  if (!S.managed || !TPL[k]) return;
  const m = TPLMETA[k]; S.form.w = m.w; S.form.h = m.h; S.form.layout = 'flow'; S.ctl = []; S.sel = null;
  tplBuild(TPL[k][2], null, undefined); touch(); render(); props();
  try { await save(true); } catch (e) { }
}
const wShow = v => { $('#welcome').style.display = v ? 'flex' : 'none'; if (v) { wGallery(); wProjects(); } };
// Proyectos existentes (carpetas del workspace): se elige uno y se trabaja DENTRO de esa carpeta
function wProjects() {
  const box = $('#wproj'), tt = $('#wprojt'); if (!box) return;
  const ps = S.projects.filter(p => p.files.some(f => /\/(app|main)\.spk$/.test(f)));
  tt.style.display = ps.length ? '' : 'none'; box.innerHTML = '';
  ps.forEach(p => {
    const main = p.files.find(f => /\/app\.spk$/.test(f)) || p.files.find(f => /\/main\.spk$/.test(f));
    const b = document.createElement('button'); b.className = 'b'; b.textContent = '📁 ' + p.name; b.title = main;
    b.onclick = async () => { wShow(0); S.open.add(p.name); setMode(/\/app\.spk$/.test(main) ? 'visual' : 'console'); await openFile(main); };
    box.appendChild(b);
  });
}
const wPre = () => $('#wpre').textContent = `workspace/${$('#wn').value || '…'}/${wKind === 'visual' ? 'app.spk' : 'main.spk'}`;
document.querySelectorAll('.wc').forEach(c => c.onclick = () => { wKind = c.dataset.k; document.querySelectorAll('.wc').forEach(x => x.classList.toggle('on', x === c)); wPre(); wGallery(); });
wGallery();
$('#wn').oninput = wPre; wPre();
$('#wn').onkeydown = e => { if (e.key === 'Enter') $('#wCreate').click(); };
$('#wCreate').onclick = async () => {
  const name = $('#wn').value.trim().replace(/[^\w-]/g, '_'); if (!name) return;
  try {
    const r = await apiNewProject(name, wKind);
    if (!r || r.ok === false) throw new Error(r?.error || 'no se pudo crear');
    wShow(0); setMode(wKind); S.open.add(r.projectName || name); await loadList();
    if (r.mainFile) {
      let c = (await apiReadFile(r.mainFile)).content ?? '';
      if (/^\s*import\s+"gui"/m.test(c)) { c = c.replace(/^(\s*import\s+)"gui"/m, '$1"web"'); await apiSave(r.mainFile, c); }
      S.cache[r.mainFile] = c; await openFile(r.mainFile, true);
      if (wKind === 'visual' && wTpl !== 'blank') await applyTpl(wTpl);
    }
  } catch (e) { wShow(0); status('Error al crear: ' + e.message, true); out('✘ Crear proyecto: ' + e.message, 'e'); }
};
$('#wOpen').onclick = () => { wShow(0); $('#bOpen').click(); };
// Abrir una carpeta de proyecto REAL (se trabaja en su sitio, nada se copia)
async function pickDir() {
  const r = await new Promise(res => { window.__dir_picked = v => { window.__dir_picked = null; res(v); }; _call('pickdir', {}, 10000).catch(() => res(null)); });
  if (!r) return;
  S.cache = {}; S.dirty = new Set(); S.active = ''; S.open = new Set([r.project]);
  await loadList();
  const p = S.projects.find(x => x.name === r.project);
  const main = p && (p.files.find(f => /\/app\.spk$/.test(f)) || p.files.find(f => /\/main\.spk$/.test(f)) || p.files[0]);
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
$('#bOpen').onclick = async () => {   // importa archivos del disco: copia a una carpeta NUEVA del workspace (nunca pisa un proyecto existente)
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
  if (S.mon) S.mon.editor.setTheme(l ? 'vs' : 'vs-dark');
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
document.addEventListener('click', e => { if (e.target.id === 'bSplit') return splitRaw(); if (e.target.id === 'bConv') { S.managed = true; convertRaw(); touch(); tab('design'); } });
addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || document.activeElement.closest?.('.monaco-editor');
  if (e.ctrlKey && e.key === 's') { e.preventDefault(); save(); }
  else if (e.ctrlKey && e.key === 'o') { e.preventDefault(); pickDir(); }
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
// Autoguardado del diseño: la ventana de vspk no muestra el aviso de beforeunload, así que sin esto cerrar = perder los cambios.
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

// ── Barra de menús ──────────────────────────────────────────────────
(() => {
  const bar = $('#menubar'); let open = null;
  const close = () => { document.querySelectorAll('.mb-dropdown.show').forEach(d => d.classList.remove('show')); open = null; };
  const edDo = id => { if (S.tab !== 'code') tab('code'); S.ed?.focus?.(); S.ed?.trigger?.('menu', id); };
  const edAct = id => { tab('code'); setTimeout(() => S.ed?.getAction?.(id)?.run?.(), 60); };
  const light = l => { if (document.documentElement.classList.contains('light') !== l) toggleTheme(); };
  const A = {
    'mb-new': () => wShow(1), 'mb-home': () => wShow(1), 'mb-open': () => pickDir(), 'mb-save': () => save(),
    'mb-undo': () => edDo('undo'), 'mb-redo': () => edDo('redo'),
    'mb-delete': () => { const c = cur(); if (!c || !S.managed) return status('Selecciona un control del formulario', true); delCtl(c); S.sel = null; touch(); render(); props(); },
    'mb-find': () => edAct('actions.find'), 'mb-replace': () => edAct('editor.action.startFindReplace'),
    'mb-run': () => run('run'), 'mb-rust': () => run('rust'), 'mb-kt': () => run('kt'), 'mb-web': () => run('web'), 'mb-pwa': () => run('pwa'),
    'mb-preview': () => togglePv(), 'mb-theme-dark': () => light(false), 'mb-theme-light': () => light(true),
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
