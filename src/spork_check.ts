// spork_check.ts — informe externo de tipado: «spork check archivo.spk [--json]»
// Analiza el programa entero con el emisor tipado de Rust (el que decide si sale Rust nativo o cae a Any/SporkValue)
// y dice DÓNDE (archivo:línea) y POR QUÉ. No modifica el .spk ni genera nada en disco.
import './host_bun';
import './assets_bun';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { parseSpk } from './spork_rs';
import { emitTyped } from './rs_typed';

type Item = { kind: 'error' | 'any'; line: number; msg: string; hint?: string };

const HINTS: [RegExp, string][] = [
  [/cambia de tipo/, 'usa otro nombre para el segundo uso (x_v1) o deja que el compilador lo parta solo si la variable es local y no está en closures'],
  [/tipos mezclados|tipos distintos/, 'mezcla de tipos en un array/dict/función: Rust lo guarda como Any (más lento); separa en arrays por tipo o usa un struct'],
  [/lambda modifica|captura/, 'la closure modifica una variable externa: devuelve el valor o usa un array/struct'],
  [/sin tipo/, 'la variable se lee antes de asignarse o su tipo no se pudo deducir; inicialízala con un valor del tipo que tendrá'],
  [/no soportad/, 'construcción que el camino tipado aún no cubre: cae al camino clásico (Any)'],
];
const hint = (m: string) => HINTS.find(([r]) => r.test(m))?.[1];

export function checkFile(file: string): { file: string; ok: boolean; native: boolean; items: Item[]; fixedBySplit: boolean } {
  const abs = resolve(file);
  if (!existsSync(abs)) throw new Error(`No encontrado: ${abs}`);
  const src = readFileSync(abs, 'utf8');
  const ast = parseSpk(src, abs);
  const r: any = emitTyped(ast as any);
  const items: Item[] = [];
  for (const d of r.diag ?? []) items.push({ kind: 'error', line: d.line, msg: d.msg, hint: hint(d.msg) });
  const errLines = new Set(items.map(i => i.line));
  for (const a of r.anyReasons ?? []) if (!errLines.has(a.line)) items.push({ kind: 'any', line: a.line, msg: 'usa Any: ' + a.why.join('; ') });
  items.sort((a, b) => a.line - b.line);
  const fixedBySplit = r.errors.length === 0 && items.some(i => i.kind === 'error');
  return { file: abs, ok: r.errors.length === 0 && items.every(i => i.kind !== 'any'), native: r.errors.length === 0, items, fixedBySplit };
}

export function checkCmd(files: string[], flags: string[]): number {
  const json = flags.includes('--json');
  let bad = 0; const all: any[] = [];
  if (!files.length) { console.error('uso: spork check archivo.spk [--json]'); return 1; }
  for (const f of files) {
    let res;
    try { res = checkFile(f); } catch (e: any) { console.error(`${f}: ${e?.message ?? e}`); bad++; continue; }
    all.push(res);
    if (json) continue;
    const name = basename(res.file);
    if (res.ok) { console.log(`✔ ${name}: tipado completo — Rust nativo puro, sin Any`); continue; }
    if (res.fixedBySplit) console.log(`✔ ${name}: tipado completo — el compilador separa solo variables que cambian de tipo (opcional: renómbralas)`);
    else if (!res.native) { console.log(`✖ ${name}: NO se puede tipar entero → el compilador usará el camino clásico (Any/SporkValue, más lento)`); bad++; }
    else console.log(`⚠ ${name}: tipado, pero con valores dinámicos (Any)`);
    if (res.items.some(i => i.kind === 'any')) {   // resumen por motivo: dónde está el grueso de los Any
      const cnt = new Map<string, number>();
      for (const i of res.items) if (i.kind === 'any') for (const w of i.msg.replace(/^usa Any: /, '').split('; ')) { const k = w.replace(/'[^']*'/g, "'…'").replace(/: .*$/, ''); cnt.set(k, (cnt.get(k) ?? 0) + 1); }
      console.log('  Resumen de Any por motivo: ' + [...cnt.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n}× ${k}`).join(' | '));
    }
    for (const i of res.items) {
      console.log(`  ${i.kind === 'error' ? '✖' : '⚠'} ${name}:${i.line || '?'}  ${i.msg}`);
      if (i.hint) console.log(`      → ${i.hint}`);
    }
  }
  if (json) console.log(JSON.stringify(all, null, 2));
  return bad ? 1 : 0;
}

if (import.meta.main) process.exit(checkCmd(process.argv.slice(2).filter(a => !a.startsWith('--')), process.argv.slice(2).filter(a => a.startsWith('--'))));
