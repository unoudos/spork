import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = process.argv[2];
http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : f.endsWith('.html') ? 'text/html' : 'text/plain'); r.end(fs.readFileSync(f)); }).listen(8765, () => console.log('listo'));
