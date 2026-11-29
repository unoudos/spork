// host_bun.ts — el Host del núcleo (./core) para Bun: ficheros con fs, rutas de node:path, Bun.Transpiler.
// Lo importan los shims de este directorio (lexer.ts, parser.ts, emitter_js.ts, emitter_web.ts…): quedan registrados antes de usar el núcleo.
import * as nodePath from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { setHost, peekHost } from './core/host';

if (!peekHost()) setHost({
  readText: (p) => { try { return readFileSync(p, 'utf8'); } catch { return null; } },
  readBytes: (p) => { try { return new Uint8Array(readFileSync(p)); } catch { return null; } },
  exists: (p) => existsSync(p),
  transform: (code, loader, minify) => new Bun.Transpiler(
    minify === 'full' ? { loader, minify: true } : minify === 'ws' ? { loader, minifyWhitespace: true } : { loader }).transformSync(code),
  path: nodePath,
  sporkDir: import.meta.dir,
  cwd: process.cwd(),
  stderr: (s) => { process.stderr.write(s); },
});
