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
