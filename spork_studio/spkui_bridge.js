// spkui_bridge.js — Spork Studio sobre spkui.spk
//
// Mismas funciones que antes (apiListFiles, apiReadFile, apiSave, ...), pero ahora hablan con
// studio.spk a través de __spkui_emit (la inyecta gui.page_file) en vez de con un servidor HTTP propio.
// La respuesta vuelve por SSE llamando a window.__studio_reply(id, resultado).

const __pending = {};
let __callId = 0;

window.__studio_reply = function (id, res) {
  const r = __pending[id];
  if (r) { delete __pending[id]; r(res); }
};

function _call(cmd, args, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const id = ++__callId;
    __pending[id] = resolve;
    setTimeout(() => {
      if (__pending[id]) { delete __pending[id]; reject(new Error('Sin respuesta de studio.spk (' + cmd + ')')); }
    }, timeoutMs);
    if (typeof __spkui_emit !== 'function') { delete __pending[id]; reject(new Error('studio.spk no está conectado')); return; }
    __spkui_emit('studio', { id, cmd, args: args || {} });
  });
}

// ── Archivos ──────────────────────────────────────────────────────────────────

async function apiListFiles()         { return _call('files'); }
async function apiReadFile(name)      { return _call('file', { name }); }
async function apiSave(name, content) { const r = await _call('save', { name, content }); return r.ok; }
async function apiNewProject(name, type) { return _call('new', { name, type }); }
async function apiRename()            { throw new Error('apiRename no implementado'); }
async function apiDeleteFile()        { throw new Error('apiDeleteFile no implementado'); }

// ── Ejecutar ──────────────────────────────────────────────────────────────────

const TARGET_ARGS = {
  'run':               (name) => ['run', name],
  'run-tui':           (name) => ['run', 'tui', name],
  'run-web':           (name) => ['run', 'web', name],
  'build':             (name) => ['build', name],
  'pwa':               (name) => ['build', 'pwa', name],
  'exe':               (name) => ['compile', name],
  'rust-run':          (name) => ['run', 'rust', name],
  'rust-build':        (name) => ['build', 'rust', name],
  'rust-compile':      (name) => ['compile', 'rust', name],
  'capacitor-run':     (name) => ['run', 'capacitor', name],
  'capacitor-build':   (name) => ['build', 'capacitor', name],
  'capacitor-compile': (name) => ['compile', 'capacitor', name],
  'denodesktop-compile': (name) => ['compile', 'denodesktop', name],
  'ispk':              (_name) => ['ispk'],
};

function resolveTarget(endpoint, extra) {
  if (extra.target) return extra.target;
  if (endpoint === '/api/run')     return 'run';
  if (endpoint === '/api/run-web') return 'run-web';
  if (endpoint === '/api/ispk')    return 'ispk';
  return 'run';
}

async function sporkSpawnRaw(args, deno = false) {
  const finalArgs = deno ? ['-d', ...args] : args;
  return _call('run', { args: finalArgs });
}

async function apiPreview(name) { return _call('preview', { name }, 120000); }

// ── Watcher: comparación periódica de la lista de ficheros ───────────────────

let __onFsChange = null;
let __onProcessOutput = null;
let __watchTimer = null;

function onFsChange(cb)      { __onFsChange = cb; }
function onProcessOutput(cb) { __onProcessOutput = cb; }

function _startFsPolling() {
  if (__watchTimer) return;
  let last = null;
  __watchTimer = setInterval(async () => {
    if (!__onFsChange || document.hidden) return;
    try {
      const sig = JSON.stringify(await _call('files', {}, 10000));
      if (last !== null && sig !== last) __onFsChange({ path: '' });
      last = sig;
    } catch {}
  }, 5000);
}
_startFsPolling();

// ── Abrir archivo del disco (selector del navegador) ─────────────────────────

async function openFileNative() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.spk,.spkui,.ts,.js,.py,.rs,.json,.xml,.css,.md,.toml,.yaml,.html';
    input.addEventListener('change', async () => {
      const opened = [];
      for (const file of input.files) {
        const content = await file.text();
        opened.push({ name: file.name, content,
          type: content.includes('import "gui"') || /^\s*app\s+"/m.test(content) ? 'gui' : 'spk' });
      }
      resolve(opened);
    });
    input.click();
  });
}

if (typeof NL_OS === 'undefined')   window.NL_OS = 'Windows';
if (typeof NL_PATH === 'undefined') window.NL_PATH = '.';
