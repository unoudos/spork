// node c.mjs fichero.spk  → escribe fichero.spk.js (solo el script compilado)
import fs from 'node:fs'; import vm from 'node:vm'; import path from 'node:path';
const SPORK = process.env.SPORK_DIR || new URL('../../../../../../spork', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const core = (process.env.CORE || SPORK + '/src-web/dist/core/sporkc.core.js');
const ctx = vm.createContext({ console }); vm.runInContext(fs.readFileSync(core, 'utf8') + '\n;globalThis.SC=SporkCore', ctx);
const host = { readText: p => fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null, readBytes: p => fs.existsSync(p) ? new Uint8Array(fs.readFileSync(p)) : null,
  exists: p => fs.existsSync(p), cwd: process.cwd(), path: path.posix, libDirs: [SPORK + '/src-web/core/libs'] };
const comp = ctx.SC.createCompiler(host);
const f = path.resolve(process.argv[2]);
// EXPOSE="a,b,c": nombres que el test necesita desde fuera. El compilador solo expone en window lo que el HTML crudo de la página menciona,
// así que se añade un bloque html {} con esos nombres (no sale en el JS compilado).
const extra = process.env.EXPOSE ? '\nhtml {\n<!-- ' + process.env.EXPOSE.split(',').join(' ') + ' -->\n}\n' : '';
const r = comp.compileScript(fs.readFileSync(f, 'utf8') + extra, path.basename(f));
if (!r.ok) { console.log('ERRORES:\n' + r.errors.join('\n')); process.exit(1); }
if (r.warnings.length) console.log('avisos:\n' + r.warnings.join('\n'));
fs.writeFileSync(process.argv[3] || f + '.js', r.js); console.log('ok', r.js.length, 'bytes');
