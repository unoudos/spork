// Generado por Spork — servidor para ver index.html con su wasm (el navegador no carga wasm desde file://)
// Uso: bun server.ts [puerto] [--no-open]      → http://localhost:3100 (abre el navegador)
import { join, resolve } from 'path';
const dir = import.meta.dir;
const wanted = Number(process.argv.slice(2).find(a => /^\d+$/.test(a)) ?? 3100);
const handler = async (req: Request) => {
  const path = decodeURIComponent(new URL(req.url).pathname);
  const rel = path === '/' ? 'index.html' : path.slice(1);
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
console.log(`index → http://localhost:${srv.port}`);
// Abre Chrome como ventana de aplicación.
// --no-open para no abrirlo.
if (!process.argv.includes('--no-open')) {
  const url = `http://localhost:${srv.port}`;

  const candidates: string[] = [];

  if (process.platform === 'win32') {
    const fromPath = Bun.which('chrome.exe');
    if (fromPath) candidates.push(fromPath);

    for (const base of [
      process.env.ProgramFiles,
      process.env['ProgramFiles(x86)'],
      process.env.LOCALAPPDATA,
    ]) {
      if (base) {
        candidates.push(
          join(base, 'Google', 'Chrome', 'Application', 'chrome.exe')
        );
      }
    }
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    );
  } else {
    for (const name of [
      'google-chrome',
      'google-chrome-stable',
      'chromium',
      'chromium-browser',
    ]) {
      const found = Bun.which(name);
      if (found) candidates.push(found);
    }
  }

  let chrome: string | undefined;

  for (const candidate of candidates) {
    if (await Bun.file(candidate).exists()) {
      chrome = candidate;
      break;
    }
  }

  if (chrome) {
    try {
      Bun.spawn(
        [chrome, `--app=${url}`, '--window-size=1280,800'],
        { stdout: 'ignore', stderr: 'ignore' }
      );
    } catch (err) {
      console.error('No se pudo abrir Chrome:', err);
      console.log(`El servidor sigue disponible en ${url}`);
    }
  } else {
    console.error('No se encontró Chrome instalado.');
    console.log(`El servidor sigue disponible en ${url}`);
  }
}