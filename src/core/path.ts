// path.ts — rutas POSIX mínimas (sin node:path). El compilador web trabaja con rutas virtuales '/app/…', '/spork/…'.
const norm = (p: string): string => {
  const abs = p.startsWith('/'), out: string[] = [];
  for (const s of p.split('/')) { if (!s || s === '.') continue; if (s === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else if (!abs) out.push('..'); } else out.push(s); }
  return (abs ? '/' : '') + out.join('/') || (abs ? '/' : '.');
};
const px = () => getHost0()?.path;
export const resolve = (...ps: string[]): string => {
  if (px()) return px()!.resolve(...ps);
  let r = '';
  for (let i = ps.length - 1; i >= 0 && !r.startsWith('/'); i--) if (ps[i]) r = ps[i] + (r ? '/' + r : '');
  if (!r.startsWith('/')) r = (hostCwd() + '/' + r);
  return norm(r);
};
export const join = (...ps: string[]): string => px() ? px()!.join(...ps) : norm(ps.filter(Boolean).join('/'));
export const dirname = (p: string): string => { if (px()) return px()!.dirname(p); const n = norm(p); const i = n.lastIndexOf('/'); return i < 0 ? '.' : i === 0 ? '/' : n.slice(0, i); };
export const basename = (p: string, ext?: string): string => { if (px()) return px()!.basename(p, ext); let b = p.replace(/\/+$/, '').split('/').pop() ?? ''; if (ext && b.endsWith(ext) && b !== ext) b = b.slice(0, -ext.length); return b; };
export const extname = (p: string): string => { if (px()) return px()!.extname(p); const b = basename(p), i = b.lastIndexOf('.'); return i > 0 ? b.slice(i) : ''; };
import { hostCwd, peekHost as getHost0 } from './host';
