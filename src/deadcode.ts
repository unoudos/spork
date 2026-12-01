// deadcode.ts — bloques de nivel superior y código muerto (compartido por lint_generated.ts y el emisor de Kotlin).
export interface Block { name: string | null; start: number; lines: string[]; leak: boolean }

/** Parte `code` en bloques de nivel superior: una línea sin sangrar abre bloque (con nombre si encaja en `declRe`);
 *  las líneas sangradas o que cierran (`}` `)` `]`) y las vacías siguen en el anterior. */
export function blocks(code: string, declRe: RegExp, leakName: (n: string) => boolean): Block[] {
  const out: Block[] = []; let cur: Block | null = null;
  let pre: string[] = [];                                   // anotaciones (@Suppress…) que van con la declaración siguiente
  const ls = code.split('\n');
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i];
    if (/^@(?!file:)/.test(l) && !declRe.test(l)) { pre.push(l); continue; }
    const cont = l === '' || /^[\s})\]]/.test(l);
    if (!cont || !cur) {
      const m = declRe.exec(l);
      cur = { name: m ? m[1] : null, start: i + 1, lines: [...pre], leak: !!m && leakName(m[1]) }; out.push(cur); pre = [];
    } else if (pre.length) { cur.lines.push(...pre); pre = []; }
    cur.lines.push(l);
  }
  if (pre.length && cur) cur.lines.push(...pre);
  return out;
}

/** Bloques "del runtime" (leak = true) que nadie usa: ni el programa ni otro bloque vivo. Punto fijo. */
export function dead(bs: Block[]): Block[] {
  const live = new Set(bs.filter(b => !b.leak));
  const text = (b: Block) => b.lines.join('\n');
  let changed = true;
  while (changed) {
    changed = false;
    const liveText = [...live].map(text).join('\n');
    for (const b of bs) {
      if (live.has(b) || !b.name) continue;
      const own = b.name.replace(/[$]/g, '\\$');
      if (new RegExp('(?<![\\w$.])' + own + '(?![\\w$])').test(liveText) || new RegExp('::' + own + '\\b').test(liveText)) { live.add(b); changed = true; }
    }
  }
  return bs.filter(b => b.leak && !live.has(b));
}

export const KT_DECL = /^(?:private\s+|internal\s+)?(?:fun|val|var|object|class|data class|typealias)\s+(?:<[^>]+>\s*)?(?:[\w<>?, ]+\.)?([A-Za-z_]\w*)/;
export const KT_RUNTIME_NAME = (n: string) => /^(spork|Spork|__(?!imp_))/.test(n);

/** Quita del .kt generado los bloques del runtime que no se usan. */
export function shakeKt(code: string): string {
  const bs = blocks(code, KT_DECL, KT_RUNTIME_NAME);
  // Lo inlinado desde una librería (`// ── import "spkui" ──` … `// ── fin import "spkui" ─`) también se poda si nadie lo usa:
  // una app que solo usa App/state/Col/Button no necesita Table, Tree, canvas, Menu, diálogos…
  {
    const ls = code.split('\n'); const ranges: Array<[number, number]> = []; let from = -1;
    ls.forEach((l, i) => {
      if (/^\/\/ ── import "/.test(l)) from = i + 1;
      else if (/^\/\/ ── fin import/.test(l) && from >= 0) { ranges.push([from, i + 1]); from = -1; }
    });
    for (const b of bs) if (b.name && !/^__imp_/.test(b.name) && ranges.some(([a, z]) => b.start > a && b.start < z)) b.leak = true;
  }
  const d = new Set(dead(bs));
  if (!d.size) return code;
  return bs.filter(b => !d.has(b)).map(b => b.lines.join('\n')).join('\n').replace(/\n{3,}/g, '\n\n');
}

// ── Rust ───────────────────────────────────────────────────────────────────────────────────────────────────────
// Recorta runtime.rs / prelude.rs a lo que main.rs usa (directa o indirectamente). Trabaja por ítems de nivel superior
// (fn, struct, enum, impl, static, macro…). Es conservador: `use`, `mod`, atributos internos y todo lo que no
// reconoce se mantienen, y un ítem se conserva en cuanto su nombre aparece en cualquier ítem vivo.
interface RsItem { name: string | null; implFor: string | null; always: boolean; lines: string[] }

const RS_NAME = /^(?:pub(?:\([^)]*\))?\s+)?(?:(?:async|unsafe|extern\s+"[^"]*")\s+)*(?:const\s+(?=(?:async\s+|unsafe\s+)*fn\b)\s*)?(?:(fn)|(struct|enum|trait|type|union|static(?:\s+mut)?|const)|(macro_rules!))\s+([A-Za-z_]\w*)/;
const RS_IMPL = /^(?:unsafe\s+)?impl(?:<[^>]*(?:<[^>]*>[^>]*)*>)?\s+(?:[^{]*?\s+for\s+)?([A-Za-z_][\w:]*)/;

function rsItems(code: string): RsItem[] {
  const items: RsItem[] = []; let cur: RsItem | null = null; let pre: string[] = [];
  for (const l of code.split('\n')) {
    if (/^#!\[/.test(l)) { items.push({ name: null, implFor: null, always: true, lines: [...pre, l] }); pre = []; cur = null; continue; }
    if (/^(#\[|\/\/)/.test(l)) { pre.push(l); cur = null; continue; }   // atributo/comentario sin sangrar: va con el ítem siguiente
    const cont = l === '' || /^[\s})\]]/.test(l);
    if (cont && cur) { cur.lines.push(l); continue; }
    if (cont && !cur) { pre.push(l); continue; }
    const it: RsItem = { name: null, implFor: null, always: false, lines: [...pre, l] }; pre = [];
    const m = RS_NAME.exec(l);
    if (m) it.name = m[4];
    else if (/^(pub(\([^)]*\))?\s+)?(use|mod|extern\s+crate)\b/.test(l)) it.always = true;
    else {
      const im = RS_IMPL.exec(l);
      if (im) it.implFor = im[1].split('::').pop()!;
      else if (/^thread_local!/.test(l)) { it.name = '__thread_local__'; }
      else it.always = true;
    }
    items.push(it); cur = it;
  }
  if (pre.length) items.push({ name: null, implFor: null, always: true, lines: pre });
  // thread_local! { static NAME ... }: el nombre es el del static de dentro
  for (const it of items) if (it.name === '__thread_local__') { const m = /static\s+([A-Za-z_]\w*)/.exec(it.lines.join('\n')); it.name = m ? m[1] : null; it.always = !m; }
  return items;
}

const rsCode = (it: RsItem) => it.lines.filter(l => !/^\s*\/\//.test(l)).join('\n').replace(/\/\/[^\n"]*$/gm, '');

export function shakeRust(roots: Record<string, string>, libs: Record<string, string>): Record<string, string> {
  const parsed: Record<string, RsItem[]> = {};
  for (const [f, c] of Object.entries(libs)) parsed[f] = rsItems(c);
  const all = Object.values(parsed).flat();
  const rootText = Object.values(roots).join('\n');
  const defined = new Set(all.filter(i => i.name).map(i => i.name!));
  const live = new Set<RsItem>(all.filter(i => i.always));
  const word = (n: string) => new RegExp('(?<![\\w])' + n + '(?![\\w])');
  const liveNames = new Set<string>();
  let liveText = rootText + '\n' + [...live].map(rsCode).join('\n');
  let changed = true;
  while (changed) {
    changed = false;
    for (const it of all) {
      if (live.has(it)) continue;
      let keep = false;
      if (it.name) keep = word(it.name).test(liveText);
      else if (it.implFor) keep = !defined.has(it.implFor) || liveNames.has(it.implFor);
      if (keep) { live.add(it); if (it.name) liveNames.add(it.name); liveText += '\n' + rsCode(it); changed = true; }
    }
  }
  const out: Record<string, string> = {};
  for (const [f, its] of Object.entries(parsed)) out[f] = its.filter(i => live.has(i)).map(i => i.lines.join('\n')).join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
  return out;
}
