// sketch.ts — sketches de navegador con las libs q5 / three (+ p5sound opcional). Independiente de Pixi (spork_zero.ts).
//
//   import "q5"        def setup() / draw() / mousePressed() … al estilo p5            (libs/q5.spk)
//   import "three"     def setup() / draw(delta), con scene / camera / renderer globales (libs/three.spk)
//   import "p5sound"   sound_load / sound_play / beep / mic_*  — se puede añadir a cualquiera (libs/p5sound.spk)
//
// Las libs son .spk normales: traen su JS en bloques `@if target == "browser" { html { … } }`. Aquí se cogen esos
// bloques, se compila el resto con emitJs y se monta el HTML. OJO: q5 y three cargan su JS desde un CDN (jsdelivr),
// así que necesitan conexión. compileSketch() devuelve lo mismo que compileVisual(): spork run, spork web, spkui y #@rs lo usan sin más.
import './host_bun';
import './assets_bun';   // registran el Host y los assets de Bun antes de cargar core/ (antes lo hacían los puentes lexer.ts, parser.ts…)
import { load } from './spork';
import { emitJs } from './core/emitter_js';
import { parseMeta, type WebResult } from './core/emitter_web';
import { basename, dirname } from 'path';

const P5_NAMES = ['fill', 'map', 'rotate', 'push', 'pop'];

/** `@if target == "browser" { … }`: se queda el cuerpo; los demás targets se descartan. Propaga la marca de lib. */
function expandBrowser(nodes: any[], lib = false): any[] {
  const out: any[] = [];
  for (const n of nodes) {
    const l = lib || !!n.__lib;
    if (n?.type === 'TargetBlock') { if (n.target === 'browser' || n.target === 'vspork') out.push(...expandBrowser(n.body ?? [], l)); }
    else out.push(l && !n.__lib ? { ...n, __lib: true } : n);
  }
  return out;
}

// q5: espera a que cargue Q5, fija windowWidth/windowHeight y arranca en modo global.
const Q5_BOOT = `<script>(function waitQ5(n){
  if(typeof Q5!=='undefined'){
    var _userSetup = window.setup;
    window.setup = function(){
      var el = document.documentElement;
      Object.defineProperty(window, 'windowWidth',  {get:function(){return el.clientWidth||window.innerWidth;}, configurable:true});
      Object.defineProperty(window, 'windowHeight', {get:function(){return el.clientHeight||window.innerHeight;}, configurable:true});
      if(_userSetup) _userSetup();
    };
    new Q5('global');
  } else if(n>0){setTimeout(function(){waitQ5(n-1);},50);}
  else{console.warn('[spork] Q5 no cargó');}
})(80);</script>`;

export async function compileSketch(abs: string, source: string): Promise<WebResult & { nodes: any[] }> {
  const isQ5 = /^[ \t]*import[ \t]+["']q5["']/m.test(source.replace(/^[ \t]*#.*$/gm, ''));
  const meta = parseMeta(source, basename(abs).replace(/\.spk$/, ''));
  const errors: string[] = [], warnings: string[] = [];

  const nodes = expandBrowser(await load(abs, new Set([abs]), errors, warnings, false));
  const head: string[] = [], body: string[] = [], rawJs: string[] = [], prog: any[] = [];
  for (const n of nodes) {
    switch (n?.type) {
      case 'RawHtml': (n.__lib ? head : body).push((n.code ?? '').trim()); break;
      case 'RawJs': rawJs.push(n.code ?? ''); break;
      case 'RawBun': case 'RawPython': case 'RawRust': case 'RawKotlin': case 'WasiBlock': case 'WasmBlock':
        warnings.push(`${n.type}: ignorado en un sketch de navegador`); break;
      case undefined: break;
      default: prog.push(n);
    }
  }
  // Funciones de la API de p5/q5 que también existen en el prelude de Spork con otra firma (fill(n, v), map(arr, fn),
  // rotate(arr, n), push(arr, x)…): en un sketch ganan las del navegador, no se traducen al prelude.
  const r = emitJs({ type: 'Program', body: prog } as any, { cwd: dirname(abs), globals: P5_NAMES });
  errors.push(...r.errors); warnings.push(...r.warnings);

  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const user = [r.code, ...rawJs].join('\n').replace(/<\/script/gi, '<\\/script');
  const bg = isQ5 && meta.bgColor === '#f6f8fa' ? '#000000' : meta.bgColor;   // q5 pinta su propio fondo

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="theme-color" content="${meta.color}">
<title>${esc(meta.title)}</title>
<!--HEAD-->
<style>* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: 100%; height: 100%; overflow: hidden; background: ${bg}; }
#app { position: fixed; inset: 0; overflow: hidden; }
canvas { display: block; position: absolute; top: 0; left: 0; width: 100% !important; height: 100% !important; }</style>
${head.join('\n')}
</head>
<body>
<div id="app"></div>
${body.join('\n')}
<script>
${user}
</script>
${isQ5 ? Q5_BOOT : ''}
</body>
</html>
`;
  return { html, backend: null, meta, errors, warnings, nodes: [] };
}
