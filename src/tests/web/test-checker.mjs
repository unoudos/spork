// test-checker.mjs — pruebas de core/checker.ts (verificación de tipos). `node test-checker.mjs`
// Con una carpeta como argumento además mide cuántos .spk/.htx/.htv tienen problemas: `node test-checker.mjs ../old/ejemplos`
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const esbuild = (() => { for (const pkg of ['../../package.json', '../../../spkui-android/tools/package.json']) { try { const e = createRequire(path.join(here, pkg))('esbuild'); e.buildSync({ stdin: { contents: '' }, write: false }); return e; } catch {} } throw new Error('falta esbuild'); })();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chk-')); const out = path.join(tmp, 'chk.mjs');
await esbuild.build({ stdin: { contents: `
import { tokenize } from './lexer'; import { Parser } from './parser'; import { JS_MAPPING } from './prelude_js'; import { checkTypes } from './checker';
const NAMES = Object.keys(JS_MAPPING);
export function run(source){ const userFns = new Set([...source.matchAll(/\\b(?:def|fn)\\s+([A-Za-z_]\\w*[?!]?)/g)].map(m => m[1]));
 const ast = new Parser(tokenize(source), new Set([...NAMES, ...userFns]), new Set(NAMES), true).parse();
 if ((ast.__parseErrors__||[]).length) return { parseError: ast.__parseErrors__[0] };
 return checkTypes(ast.body); }`, resolveDir: path.join(here, '../../core'), loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', outfile: out, loader: { '.css': 'text', '.js': 'text' }, define: { 'import.meta.dir': '"."' }, logLevel: 'error' });
const { run } = await import(out);
const cases = [
 ['mixed-array', 'a = [1, "x"]', 1], ['ok array', 'a = [1, 2.5, 3]', 0], ['ok nil', 'a = [1, nil, 3]', 0], ['ok nested', 'a = [[1,2],[3]]', 0],
 ['mixed-hash', 'h = {a: 1, b: "x"}', 1], ['ok hash', 'h = {a: 1, b: 2}', 0],
 ['untyped', 'fn f(x) { return x }\nputs "hi"', 1], ['typed', 'fn f(x: int) { return x }', 0],
 ['inferido por llamada', 'fn f(x) { return x }\nputs f(3)', 0], ['inferido por uso', 'fn f(x) { return x * 2 + x - 1 }', 0],
 ['default', 'fn f(x = 5) { return x }', 0],
 ['bad +', 'a = 1 + "a"', 1], ['ok str+', 'a = "a" + "b"', 0], ['bad *', 'a = true * 2', 1], ['ok repeat', 'a = "ab" * 3', 0],
 ['bad <', 'a = "a" < 1', 1], ['ok <', 'a = 1 < 2.5', 0], ['bad index', 'n = 5\nb = n[0]', 1],
 ['bad-field', 'struct P { x: int }\np = P(1)\nz = p.y', 1], ['ok field', 'struct P { x: int }\np = P(1)\nz = p.x + 1', 0],
 ['struct arg type', 'struct P { x: int, n: str }\np = P("a", 1)', 2], ['typed mismatch', 'v: int = "a"', 1],
 ['reasignar tipo', 'a = 1\na = "x"', 0], ['interpolación ok', 'n = 3\ns = "v=#{n}"', 0],
 ['enum ok', 'enum Color { Rojo, Verde }\nc = Color.Rojo\ncase c {\n  when Color.Rojo { puts "r" }\n  when Color.Verde { puts "v" }\n}', 0],
 ['enum variante mala', 'enum Color { Rojo, Verde }\nc = Color.Azul', 1],
 ['enum when de otro enum', 'enum A { X, Y }\nenum B { P, Q }\nc = A.X\ncase c {\n  when B.P { puts "p" }\n}', 1],
 ['enum como tipo', 'enum Color { Rojo }\nstruct S { c: Color }\ns = S(Color.Rojo)\nz = S(1)', 1],
];
let fail = 0;
for (const [name, src, want] of cases) { const r = run(src); const got = r.parseError ? 'PARSE:' + r.parseError : r.issues.length; const ok = got === want; if (!ok) fail++; console.log((ok ? 'ok  ' : 'FALLA'), name, ok ? '' : `esperado ${want}, obtenido ${got} ${r.issues?.map(i=>i.message).join(' | ')??''}`); }
console.log(fail ? fail + ' fallos' : 'todo OK');
const dir = process.argv[2];
if (dir) {
  const files = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (['node_modules', 'target', 'dist'].includes(e.name) || e.name.startsWith('.')) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(spk|htx|htv)$/.test(e.name)) files.push(p); } })(dir);
  const tot = {}; let n = 0, con = 0;
  for (const f of files) { let r; try { r = run(fs.readFileSync(f, 'utf8')); } catch { continue; } if (r.parseError) continue; n++; if (r.issues.length) con++; for (const i of r.issues) tot[i.code] = (tot[i.code] || 0) + 1; }
  console.log(`${dir}: ${n} analizados, ${con} con problemas`, tot);
}
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
