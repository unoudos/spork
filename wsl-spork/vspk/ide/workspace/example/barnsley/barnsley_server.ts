// Generado por Spork — servidor para ver barnsley.html con su wasm (el navegador no carga wasm desde file://)
// Uso: bun barnsley_server.ts [puerto] [--no-open]      → http://localhost:3100 (abre el navegador)
import { join, resolve } from 'path';
const dir = import.meta.dir;
const wanted = Number(process.argv.slice(2).find(a => /^\d+$/.test(a)) ?? 3100);
const handler = async (req: Request) => {
  const path = decodeURIComponent(new URL(req.url).pathname);
  const rel = path === '/' ? 'barnsley.html' : path.slice(1);
  const f = resolve(dir, rel);
  if (f.startsWith(dir) && await Bun.file(f).exists()) return new Response(Bun.file(f));   // .js y .wasm con su MIME
  return new Response('not found', { status: 404 });
};
// si el puerto está ocupado prueba los siguientes (hasta 20); si no hay ninguno, muestra el error y espera Enter
let srv: ReturnType<typeof Bun.serve> | null = null, lastErr: any = null;
for (let p = wanted; p < wanted + 20 && !srv; p++) { try { srv = Bun.serve({ port: p, fetch: handler }); } catch (e) { lastErr = e; } }
if (!srv) {
  console.error('No se pudo arrancar el servidor:', lastErr?.message ?? lastErr);
  console.error('Pulsa Enter para cerrar…'); await new Promise(r => process.stdin.once('data', r)); process.exit(1);
}
if (srv.port !== wanted) console.log(`El puerto ${wanted} estaba ocupado, uso el ${srv.port}`);
console.log(`barnsley → http://localhost:${srv.port}`);
// abre el navegador (--no-open para no abrirlo)
if (!process.argv.includes('--no-open')) {
  const url = `http://localhost:${srv.port}`;
  Bun.spawn(process.platform === 'win32' ? ['cmd', '/c', 'start', '', url] : process.platform === 'darwin' ? ['open', url] : ['xdg-open', url], { stdout: 'ignore', stderr: 'ignore' });
}
