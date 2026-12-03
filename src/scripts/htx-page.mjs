// htx-page.mjs — plantilla base para un .htx: una página fija + sporkw.js + el script Spork.
//   node htx-page.mjs ajedrez.htx            → ajedrez.html  (referencia el .htx: src="ajedrez.htx"; necesita http, p. ej. spkui)
//   node htx-page.mjs ajedrez.htx --inline   → ajedrez.inline.html (lleva el código dentro; vale con doble clic)
//   --sporkw ruta/sporkw.js  (por defecto assets/sporkw.js junto a la página; --sporkc se sigue aceptando)
import fs from 'node:fs'; import path from 'node:path';
const [file, ...rest] = process.argv.slice(2);
if (!file) { console.error('uso: node htx-page.mjs app.htx [--inline] [--sporkw assets/sporkw.js]'); process.exit(1); }
const inline = rest.includes('--inline'), fl = rest.includes('--sporkw') ? '--sporkw' : '--sporkc', sc = rest.includes(fl) ? rest[rest.indexOf(fl) + 1] : 'assets/sporkw.js';
const src = fs.readFileSync(file, 'utf8'), name = path.basename(file).replace(/\.(htx|spk)$/i, '');
const title = (src.match(/^#\s*@title\s+["']([^"']+)["']/m) || [])[1] || name;
const dir0 = path.dirname(file), fav = fs.existsSync(path.join(dir0, 'assets', 'favicon.png')) && !fs.existsSync(path.join(dir0, 'assets', 'favicon.ico')) ? 'favicon.png' : 'favicon.ico';   // convención: assets/favicon.ico|png (también es el icono de la ventana en spkui)
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const CSS = 'html,body{margin:0;height:100%;background:#111}#spork-console{position:fixed;inset:0;box-sizing:border-box;margin:0;padding:12px 16px;overflow:auto;background:#111;color:#e6e6e6;font:14px/1.45 ui-monospace,Consolas,monospace;white-space:pre-wrap;word-break:break-word}#spork-console:empty{display:none}html:has(canvas),html:has(canvas) body{background:#f6f8fa}#app:has(canvas) #spork-console{top:auto;max-height:30vh;border-top:1px solid #333}';
const body = inline ? `<script type="text/spork">\n${src.replace(/<\/script/gi, '<\\/script')}\n</script>` : `<script type="text/spork" src="${path.basename(file)}"></script>`;
const html = `<!DOCTYPE html>
<html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>${esc(title)}</title>
<link rel="icon" href="assets/${fav}">
<style>${CSS}</style>
</head><body>
<div id="app"><pre id="spork-console"></pre></div>
<script src="${sc}"></script>
${body}
</body></html>
`;
const out = path.join(path.dirname(file), name + (inline ? '.inline.html' : '.html'));
fs.writeFileSync(out, html); console.log('→', out, (html.length / 1024).toFixed(1) + ' KB' + (inline ? ' + sporkw.js' : ''));
