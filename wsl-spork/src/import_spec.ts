// import_spec.ts — `import "cdn=…"` e `import "js=…"`: librerías JavaScript externas para páginas y workers.
//
//   import "cdn=ml-random-forest@2.1.0"            paquete npm → https://cdn.jsdelivr.net/npm/ml-random-forest@2.1.0
//   import "cdn=d3@7/dist/d3.min.js"               …con ruta de archivo dentro del paquete
//   import "cdn=https://sitio/lib.min.js"          URL completa (cualquier CDN)
//   import "js=sstv_dsp.js"                        archivo local: assets/sstv_dsp.js
//
//   · Página: se enlaza con <script src> en el <head> (se carga antes que el programa y que los bloques ts{}).
//   · Worker (#@worker): importScripts(...) al principio del worker (js= es relativo a assets/, donde vive el worker).
//   · Sin versión (`cdn=pkg`) se avisa: un CDN sin versión fijada puede romper la app el día que la librería cambie.
//   · Formas antiguas (sin prefijo): `import "https://…"` ≡ cdn=URL, `import "x.js"` ≡ js=x.js (en páginas y workers).
//   · Las librerías UMD dejan su global (p. ej. window.d3); import no liga ningún nombre.

export interface ImportSpec {
  kind: 'cdn' | 'js';
  /** src del <script> en la página (URL completa, o assets/<archivo>) */
  src: string;
  /** js=: nombre dentro de assets/ (en un worker se importa tal cual, es relativo al worker) */
  file?: string;
  warning?: string;
  error?: string;
}

const NPM = /^(@[\w.-]+\/)?[\w.-]+(@[^/\s]+)?(\/\S*)?$/;

/** `legacy`: reconocer también las formas sin prefijo (https://… y *.js). Devuelve null si `path` no es una importación JS externa. */
export function parseImportSpec(path: string, legacy = true): ImportSpec | null {
  const m = /^(cdn|js)=(.*)$/i.exec(path.trim());
  if (!m) {
    if (!legacy) return null;
    if (/^https?:\/\//i.test(path)) return { kind: 'cdn', src: path };
    if (/\.js$/i.test(path) && !/^(\.{1,2}\/|\/|[a-z]+:)/i.test(path)) return { kind: 'js', src: 'assets/' + path, file: path };
    return null;
  }
  const kind = m[1].toLowerCase() as 'cdn' | 'js', rest = m[2].trim();
  const bad = (e: string): ImportSpec => ({ kind, src: '', error: e });
  if (!rest) return bad(`import "${kind}=": falta ${kind === 'cdn' ? 'el paquete o la URL' : 'el archivo'}`);
  if (kind === 'js') {
    if (/^[a-z]+:|^\/|\.\.(\/|\\)|^\.\.$/i.test(rest)) return bad(`import "js=${rest}": usa un archivo dentro de assets/ (sin rutas absolutas ni "..")`);
    return { kind, src: 'assets/' + rest.replace(/\\/g, '/'), file: rest.replace(/\\/g, '/') };
  }
  if (/^https?:\/\//i.test(rest)) return { kind, src: rest };
  if (!NPM.test(rest)) return bad(`import "cdn=${rest}": no es un paquete npm (nombre@versión[/archivo]) ni una URL https://`);
  const name = rest.startsWith('@') ? rest.slice(1) : rest;           // el '@' de un scope no cuenta como versión
  const head = name.split('/')[rest.startsWith('@') ? 1 : 0];
  const spec: ImportSpec = { kind, src: 'https://cdn.jsdelivr.net/npm/' + rest };
  if (!head.includes('@')) spec.warning = `import "cdn=${rest}": sin versión fijada — usa cdn=${rest}@x.y.z para que la app no se rompa si la librería cambia`;
  return spec;
}
