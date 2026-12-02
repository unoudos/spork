import * as fs from 'node:fs';
import * as path from 'node:path';

const dir  = process.argv[2] || '.';
const port = parseInt(process.argv[3] || '9500');

const MIME: Record<string,string> = {
  '.html':'text/html','.js':'text/javascript','.css':'text/css',
  '.wasm':'application/wasm','.png':'image/png','.jpg':'image/jpeg',
  '.svg':'image/svg+xml','.json':'application/json','.ico':'image/x-icon',
};

Bun.serve({
  port,
  fetch(req) {
    let p = decodeURIComponent(new URL(req.url).pathname);
    if (p === '/') p = '/index.html';
    const file = path.join(dir, p);
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      const ext  = path.extname(file);
      const mime = MIME[ext] || 'application/octet-stream';
      return new Response(fs.readFileSync(file), { headers: { 'Content-Type': mime } });
    }
    return new Response('Not found', { status: 404 });
  },
});

console.log(`\x1b[32m✔\x1b[0m Servidor → http://localhost:${port}`);
console.log(`\x1b[36mℹ\x1b[0m Sirviendo: ${path.resolve(dir)}`);
console.log(`  Ctrl+C para salir`);
