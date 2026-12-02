// spork_zero.ts — Spork + PixiJS (`import "pixi"`).
//
// No hay API propia: el .spk usa PixiJS tal cual. Todo lo exportado por PIXI está disponible como global
// (Application, Sprite, Graphics, Text, Container, Assets, Ticker…), y una llamada con mayúscula que no
// sea una función tuya sale como `new` (Application() → new Application()), igual que en el resto de Spork.
//
//   import "pixi"
//   app = Application()
//   await app.init({ width: 480, height: 320, background: "#1099bb" })
//   document.body.appendChild(app.canvas)
//   box = Graphics()
//   box.rect(-25, -25, 50, 50).fill(0xff5533)
//   box.x = 240
//   box.y = 160
//   app.stage.addChild(box)
//   app.ticker.add(-> |t| { box.rotation = box.rotation + 0.05 * t.deltaTime })
//
// compilePixi() devuelve lo mismo que compileVisual() (html, meta, errores…), así que `spork run`, `spork web`,
// vspk (--print-html) y `#@rs` (ventana wry) funcionan sin tocar nada más. Pixi va incrustado en el HTML
// (autónomo y offline, sin CDN); los assets (imágenes, fuentes) son archivos reales junto al .spk: Assets.load("player.png").
import { compile } from './spork';
import { parseMeta, type WebResult } from './emitter_web';
import { basename } from 'path';
// @ts-ignore  — se importa como texto: queda dentro de un ejecutable `bun build --compile`
import PIXI_JS from './libs/assets/pixi.min.js' with { type: 'text' };

export async function compilePixi(abs: string, source: string): Promise<WebResult & { nodes: any[] }> {
  const meta = parseMeta(source, basename(abs).replace(/\.spk$/, ''));
  const { code, errors, warnings } = await compile(abs);
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const safe = (js: string) => js.replace(/<\/script/gi, '<\\/script');
  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="theme-color" content="${meta.color}">
<title>${esc(meta.title)}</title>
<!--HEAD-->
<style>html,body{margin:0;height:100%;background:${meta.bgColor};overflow:hidden}canvas{display:block;width:100vw;height:100vh;object-fit:contain;touch-action:none;-webkit-tap-highlight-color:transparent;user-select:none}</style>
</head>
<body>
<script>${safe(PIXI_JS)}</script>
<script>Object.assign(window, PIXI);
// Defaults baratos para móvil/WebView: WebGL, sin antialias, resolución limitada, canvas escalado por CSS.
PIXI.AbstractRenderer.defaultOptions.preference = 'webgl';
PIXI.AbstractRenderer.defaultOptions.antialias = false;
PIXI.AbstractRenderer.defaultOptions.resolution = /Android/i.test(navigator.userAgent) ? 1.5 : Math.min(window.devicePixelRatio || 1, 2);
PIXI.AbstractRenderer.defaultOptions.autoDensity = false;</script>
<script type="module">
${safe(code)}
</script>
</body>
</html>
`;
  return { html, backend: null, meta, errors, warnings, nodes: [] };
}
