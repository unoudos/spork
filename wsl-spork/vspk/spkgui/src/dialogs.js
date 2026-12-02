// vspk — sistema de diálogos HTML
// Reemplaza alert(), confirm() y prompt() con modales propios
// Inyectado via --initialization-script

(function() {
  // ── Estilos ──────────────────────────────────────────────────────────────
  const style = document.createElement('style');
  style.textContent = `
    #__spk-overlay {
      position: fixed; inset: 0; z-index: 999998;
      background: rgba(0,0,0,0.55);
      display: flex; align-items: center; justify-content: center;
      backdrop-filter: blur(3px);
      animation: __spk-fade-in 0.12s ease;
    }
    @keyframes __spk-fade-in {
      from { opacity: 0; }
      to   { opacity: 1; }
    }
    #__spk-dialog {
      background: #1e1e2e;
      border: 1px solid #3a3a5a;
      border-radius: 12px;
      padding: 24px 28px;
      min-width: 300px;
      max-width: 480px;
      width: 90%;
      box-shadow: 0 24px 64px rgba(0,0,0,0.6);
      font-family: system-ui, -apple-system, sans-serif;
      color: #e0e0f0;
      animation: __spk-slide-in 0.15s ease;
      z-index: 999999;
    }
    @keyframes __spk-slide-in {
      from { transform: translateY(-12px) scale(0.97); opacity: 0; }
      to   { transform: translateY(0)     scale(1);    opacity: 1; }
    }
    #__spk-dialog .__spk-msg {
      font-size: 14px;
      line-height: 1.6;
      margin-bottom: 20px;
      color: #c8c8e8;
      white-space: pre-wrap;
      word-break: break-word;
    }
    #__spk-dialog .__spk-input {
      width: 100%;
      box-sizing: border-box;
      background: #2a2a3e;
      border: 1px solid #4a4a6a;
      border-radius: 7px;
      color: #e0e0f0;
      font-size: 14px;
      padding: 8px 12px;
      margin-bottom: 20px;
      outline: none;
      transition: border-color 0.15s;
    }
    #__spk-dialog .__spk-input:focus {
      border-color: #7c7cff;
    }
    #__spk-dialog .__spk-btns {
      display: flex;
      gap: 8px;
      justify-content: flex-end;
    }
    #__spk-dialog .__spk-btn {
      padding: 8px 20px;
      border: none;
      border-radius: 7px;
      font-size: 13px;
      cursor: pointer;
      font-family: inherit;
      transition: background 0.12s, transform 0.1s;
    }
    #__spk-dialog .__spk-btn:active { transform: scale(0.96); }
    #__spk-dialog .__spk-btn-primary {
      background: #5c5cff;
      color: #fff;
    }
    #__spk-dialog .__spk-btn-primary:hover { background: #7c7cff; }
    #__spk-dialog .__spk-btn-cancel {
      background: #2a2a3e;
      color: #aaa;
      border: 1px solid #3a3a5a;
    }
    #__spk-dialog .__spk-btn-cancel:hover { background: #3a3a5e; color: #ddd; }
  `;
  document.head.appendChild(style);

  // ── Helper: crear overlay ─────────────────────────────────────────────────
  function createOverlay() {
    const ov = document.createElement('div');
    ov.id = '__spk-overlay';
    const dlg = document.createElement('div');
    dlg.id = '__spk-dialog';
    ov.appendChild(dlg);
    document.body.appendChild(ov);
    return { ov, dlg };
  }

  function removeOverlay(ov) {
    ov.style.animation = 'none';
    ov.style.opacity = '0';
    ov.style.transition = 'opacity 0.1s';
    setTimeout(() => ov.remove(), 100);
  }

  // ── alert(msg) ───────────────────────────────────────────────────────────
  window.alert = function(msg) {
    return new Promise(resolve => {
      const { ov, dlg } = createOverlay();

      dlg.innerHTML = `
        <div class="__spk-msg">${String(msg ?? '')}</div>
        <div class="__spk-btns">
          <button class="__spk-btn __spk-btn-primary" id="__spk-ok">Aceptar</button>
        </div>
      `;

      const ok = dlg.querySelector('#__spk-ok');
      ok.focus();

      function done() {
        removeOverlay(ov);
        resolve();
      }

      ok.addEventListener('click', done);
      ov.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === 'Escape') done();
      });
    });
  };

  // ── confirm(msg) → true/false ────────────────────────────────────────────
  window.confirm = function(msg) {
    return new Promise(resolve => {
      const { ov, dlg } = createOverlay();

      dlg.innerHTML = `
        <div class="__spk-msg">${String(msg ?? '')}</div>
        <div class="__spk-btns">
          <button class="__spk-btn __spk-btn-cancel" id="__spk-cancel">Cancelar</button>
          <button class="__spk-btn __spk-btn-primary" id="__spk-ok">Aceptar</button>
        </div>
      `;

      const ok     = dlg.querySelector('#__spk-ok');
      const cancel = dlg.querySelector('#__spk-cancel');
      ok.focus();

      function done(result) {
        removeOverlay(ov);
        resolve(result);
      }

      ok.addEventListener('click',     () => done(true));
      cancel.addEventListener('click', () => done(false));
      ov.addEventListener('keydown', e => {
        if (e.key === 'Enter')  done(true);
        if (e.key === 'Escape') done(false);
      });
    });
  };

  // ── prompt(msg, default) → string | null ────────────────────────────────
  window.prompt = function(msg, defaultValue) {
    return new Promise(resolve => {
      const { ov, dlg } = createOverlay();

      dlg.innerHTML = `
        <div class="__spk-msg">${String(msg ?? '')}</div>
        <input class="__spk-input" id="__spk-input" type="text"
               value="${String(defaultValue ?? '').replace(/"/g, '&quot;')}"
               autocomplete="off" spellcheck="false">
        <div class="__spk-btns">
          <button class="__spk-btn __spk-btn-cancel" id="__spk-cancel">Cancelar</button>
          <button class="__spk-btn __spk-btn-primary" id="__spk-ok">Aceptar</button>
        </div>
      `;

      const input  = dlg.querySelector('#__spk-input');
      const ok     = dlg.querySelector('#__spk-ok');
      const cancel = dlg.querySelector('#__spk-cancel');

      input.focus();
      input.select();

      function done(result) {
        removeOverlay(ov);
        resolve(result);
      }

      ok.addEventListener('click',     () => done(input.value));
      cancel.addEventListener('click', () => done(null));
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter')  done(input.value);
        if (e.key === 'Escape') done(null);
      });
    });
  };

  console.log('[vspk] diálogos HTML activados');
})();

// vspk — widgets de datos: Table (orden + selección), Tree. Se hidratan desde
// <div class="vspk-table" data-vt='{json}'> / <div class="vspk-tree" data-vt='{json}'>.
// Los eventos llaman al código JS que genera la librería (data-on-select, data-on-dblclick, data-on-sort).
(function() {
  if (window.__vspk_table_set) return;
  var CSS = '' +
    '.vspk-table,.vspk-tree{border:1px solid rgba(128,128,128,.35);border-radius:10px;overflow:auto;outline:none;font-size:14px;background:transparent;color:inherit}' +
    '.vspk-table:focus-visible,.vspk-tree:focus-visible{box-shadow:0 0 0 2px rgba(103,80,164,.55)}' +
    '.vspk-table table{border-collapse:collapse;width:100%}' +
    '.vspk-table th,.vspk-table td{padding:8px 12px;text-align:left;white-space:nowrap;border-bottom:1px solid rgba(128,128,128,.18)}' +
    '.vspk-table th{position:sticky;top:0;background:Canvas;font-weight:600;user-select:none;z-index:1}' +
    '.vspk-table.sortable th{cursor:pointer}' +
    '.vspk-table th .vspk-arrow{opacity:.7;margin-left:4px;font-size:11px}' +
    '.vspk-table tbody tr{cursor:default}' +
    '.vspk-table.striped tbody tr:nth-child(even){background:rgba(128,128,128,.07)}' +
    '.vspk-table tbody tr:hover{background:rgba(128,128,128,.14)}' +
    '.vspk-table tbody tr.vspk-sel,.vspk-tree .vspk-node.vspk-sel{background:rgba(103,80,164,.28)!important}' +
    '.vspk-table td.r,.vspk-table th.r{text-align:right}.vspk-table td.c,.vspk-table th.c{text-align:center}' +
    '.vspk-tree{padding:6px}.vspk-tree ul{list-style:none;margin:0;padding-left:18px}.vspk-tree>ul{padding-left:0}' +
    '.vspk-tree .vspk-node{display:flex;align-items:center;gap:6px;padding:4px 8px;border-radius:6px;cursor:default;user-select:none}' +
    '.vspk-tree .vspk-node:hover{background:rgba(128,128,128,.14)}' +
    '.vspk-tree .vspk-tw{width:14px;text-align:center;opacity:.7;font-size:11px}';
  function ready(f) { if (document.readyState !== 'loading') f(); else document.addEventListener('DOMContentLoaded', f); }
  ready(function() { var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); });

  function fire(el, attr, payload) {
    var code = el.getAttribute(attr);
    if (!code) return;
    try { new Function('p', code)(payload); } catch (e) { console.error('[vspk] ' + attr, e); }
  }
  function num(v) { return typeof v === 'number' || (v !== '' && v !== null && !isNaN(Number(v)) && typeof v !== 'boolean'); }
  function cmp(a, b) {
    if (a == null) a = ''; if (b == null) b = '';
    if (num(a) && num(b)) return Number(a) - Number(b);
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  }
  var TABLES = {}, TREES = {};

  // ── Table ────────────────────────────────────────────────────────────────
  function Table(el, cfg) {
    var t = this; t.el = el; t.cfg = cfg;
    t.cols = (cfg.cols || []).map(function(c) { return typeof c === 'string' ? { label: c } : c; });
    t.rows = cfg.rows || []; t.sortCol = -1; t.sortDir = 1; t.sel = []; t.order = [];
    el.tabIndex = 0;
    if (cfg.height) el.style.maxHeight = typeof cfg.height === 'number' ? cfg.height + 'px' : cfg.height;
    el.classList.toggle('sortable', cfg.sortable !== false);
    el.classList.toggle('striped', cfg.striped !== false);
    el.addEventListener('keydown', function(e) {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      var pos = t.order.indexOf(t.sel.length ? t.sel[t.sel.length - 1] : -1), n = t.order.length;
      if (!n) return;
      if (e.key === 'ArrowDown') pos = Math.min(n - 1, pos + 1);
      else if (e.key === 'ArrowUp') pos = Math.max(0, pos < 0 ? 0 : pos - 1);
      else if (e.key === 'Home') pos = 0; else pos = n - 1;
      t.pick(t.order[pos], false, false);
      var tr = el.querySelector('tr[data-i="' + t.order[pos] + '"]'); if (tr && tr.scrollIntoView) tr.scrollIntoView({ block: 'nearest' });
    });
    t.draw();
    if (cfg.selected != null && cfg.selected >= 0) { t.sel = [cfg.selected]; t.paintSel(); }
  }
  Table.prototype.sortOrder = function() {
    var t = this, o = t.rows.map(function(_, i) { return i; });
    if (t.sortCol >= 0) o.sort(function(a, b) { return t.sortDir * cmp(t.rows[a][t.sortCol], t.rows[b][t.sortCol]) || a - b; });
    t.order = o;
  };
  Table.prototype.draw = function() {
    var t = this, h = '', i;
    t.sortOrder();
    var tb = document.createElement('table');
    if (t.cfg.header !== false && t.cols.length) {
      var thead = tb.createTHead().insertRow();
      t.cols.forEach(function(c, ci) {
        var th = document.createElement('th'); th.textContent = c.label == null ? '' : c.label;
        if (c.align) th.className = c.align[0];
        if (c.width) th.style.width = typeof c.width === 'number' ? c.width + 'px' : c.width;
        if (ci === t.sortCol) { var s = document.createElement('span'); s.className = 'vspk-arrow'; s.textContent = t.sortDir > 0 ? '▲' : '▼'; th.appendChild(s); }
        th.addEventListener('click', function() { if (t.cfg.sortable !== false) t.sortBy(ci); });
        thead.appendChild(th);
      });
    }
    var body = tb.createTBody();
    t.order.forEach(function(ri) {
      var tr = body.insertRow(); tr.setAttribute('data-i', ri);
      var row = t.rows[ri], n = Math.max(t.cols.length, row.length);
      for (var c = 0; c < n; c++) {
        var td = tr.insertCell(); var v = row[c]; td.textContent = v == null ? '' : v;
        if (t.cols[c] && t.cols[c].align) td.className = t.cols[c].align[0];
      }
      tr.addEventListener('click', function(e) { t.pick(ri, e.ctrlKey || e.metaKey, e.shiftKey); });
      tr.addEventListener('dblclick', function() { fire(t.el, 'data-on-dblclick', { index: ri, row: t.rows[ri] }); });
    });
    t.el.textContent = ''; t.el.appendChild(tb); t.paintSel();
  };
  Table.prototype.paintSel = function() {
    var t = this;
    Array.prototype.forEach.call(t.el.querySelectorAll('tbody tr'), function(tr) {
      tr.classList.toggle('vspk-sel', t.sel.indexOf(Number(tr.getAttribute('data-i'))) >= 0);
    });
  };
  Table.prototype.pick = function(ri, ctrl, shift) {
    var t = this;
    if (t.cfg.multi && ctrl) { var k = t.sel.indexOf(ri); if (k >= 0) t.sel.splice(k, 1); else t.sel.push(ri); }
    else if (t.cfg.multi && shift && t.sel.length) {
      var a = t.order.indexOf(t.sel[t.sel.length - 1]), b = t.order.indexOf(ri), lo = Math.min(a, b), hi = Math.max(a, b);
      t.sel = t.order.slice(lo, hi + 1);
    } else t.sel = [ri];
    t.paintSel();
    fire(t.el, 'data-on-select', { index: ri, row: t.rows[ri], indexes: t.sel.slice(), rows: t.sel.map(function(i) { return t.rows[i]; }) });
  };
  Table.prototype.sortBy = function(ci, dir) {
    var t = this;
    if (dir != null) { t.sortCol = ci; t.sortDir = dir; }
    else if (t.sortCol === ci) { if (t.sortDir === 1) t.sortDir = -1; else { t.sortCol = -1; t.sortDir = 1; } }
    else { t.sortCol = ci; t.sortDir = 1; }
    t.draw();
    fire(t.el, 'data-on-sort', { col: t.sortCol, dir: t.sortCol < 0 ? 0 : t.sortDir });
  };

  // ── Tree ─────────────────────────────────────────────────────────────────
  function Tree(el, cfg) {
    var t = this; t.el = el; t.cfg = cfg; t.nodes = cfg.nodes || []; t.selPath = null;
    el.tabIndex = 0; t.draw();
  }
  Tree.prototype.draw = function() {
    var t = this;
    function build(nodes, path) {
      var ul = document.createElement('ul');
      nodes.forEach(function(n, i) {
        var p = path.concat(i), li = document.createElement('li'), row = document.createElement('div');
        row.className = 'vspk-node'; row.setAttribute('data-p', p.join('.'));
        var tw = document.createElement('span'); tw.className = 'vspk-tw';
        var kids = n.children && n.children.length;
        tw.textContent = kids ? (n.open ? '▼' : '▶') : '';
        var lb = document.createElement('span'); lb.textContent = n.label == null ? '' : n.label;
        row.appendChild(tw); row.appendChild(lb); li.appendChild(row);
        if (kids && n.open) li.appendChild(build(n.children, p));
        tw.addEventListener('click', function(e) { e.stopPropagation(); n.open = !n.open; t.draw(); });
        row.addEventListener('click', function() { t.selPath = p.join('.'); t.paint(); fire(t.el, 'data-on-select', { path: p, label: n.label, id: n.id == null ? null : n.id }); });
        row.addEventListener('dblclick', function() { if (kids) { n.open = !n.open; t.draw(); } fire(t.el, 'data-on-dblclick', { path: p, label: n.label, id: n.id == null ? null : n.id }); });
        ul.appendChild(li);
      });
      return ul;
    }
    t.el.textContent = ''; t.el.appendChild(build(t.nodes, [])); t.paint();
  };
  Tree.prototype.paint = function() {
    var t = this;
    Array.prototype.forEach.call(t.el.querySelectorAll('.vspk-node'), function(r) { r.classList.toggle('vspk-sel', r.getAttribute('data-p') === t.selPath); });
  };

  function hydrate(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll('.vspk-table[data-vt],.vspk-tree[data-vt]'), function(el) {
      if (el.__vspk) return;
      var cfg; try { cfg = JSON.parse(el.getAttribute('data-vt')); } catch (e) { console.error('[vspk] data-vt', e); return; }
      var isTree = el.classList.contains('vspk-tree');
      var w = isTree ? new Tree(el, cfg) : new Table(el, cfg);
      el.__vspk = w; if (el.id) (isTree ? TREES : TABLES)[el.id] = w;
    });
  }
  ready(function() {
    hydrate();
    new MutationObserver(function() { hydrate(); }).observe(document.body, { childList: true, subtree: true });
  });

  function tbl(id) { var e = document.getElementById(id); return e && e.__vspk; }
  window.__vspk_table_set = function(id, cols, rows) {
    var t = tbl(id); if (!t) return;
    if (cols) t.cols = cols.map(function(c) { return typeof c === 'string' ? { label: c } : c; });
    t.rows = rows || []; t.sel = []; t.draw();
  };
  window.__vspk_table_select = function(id, idx) {
    var t = tbl(id); if (!t || !t.rows[idx]) return; t.pick(idx, false, false);
  };
  window.__vspk_table_sort = function(id, col, dir) { var t = tbl(id); if (t) t.sortBy(col, dir); };
  window.__vspk_tree_set = function(id, nodes) { var t = tbl(id); if (t) { t.nodes = nodes || []; t.selPath = null; t.draw(); } };
})();
