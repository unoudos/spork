// Generado por Spork — servidor para ver helecho2.html con su wasm (el navegador no carga wasm desde file://)
// Uso: bun helecho2_server.ts [puerto] [--no-open]      → http://localhost:3100 (abre el navegador)
import { join, resolve } from 'path';
const dir = import.meta.dir;
const port = Number(process.argv.slice(2).find(a => /^\d+$/.test(a)) ?? 3100);
const srv = Bun.serve({
  port,
  async fetch(req) {
    const path = decodeURIComponent(new URL(req.url).pathname);
    const rel = path === '/' ? 'helecho2.html' : path.slice(1);
    const f = resolve(dir, rel);
    if (f.startsWith(dir) && await Bun.file(f).exists()) return new Response(Bun.file(f));   // .js y .wasm con su MIME
    return new Response('not found', { status: 404 });
  },
});
console.log(`helecho2 → http://localhost:${srv.port}`);
// abre el navegador (--no-open para no abrirlo)
if (!process.argv.includes('--no-open')) {
  const url = `http://localhost:${srv.port}`;
  Bun.spawn(process.platform === 'win32' ? ['cmd', '/c', 'start', '', url] : process.platform === 'darwin' ? ['open', url] : ['xdg-open', url], { stdout: 'ignore', stderr: 'ignore' });
}
