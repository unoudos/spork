// import_spec.ts — `import "cdn=…"` e `import "js=…"`: librerías JavaScript externas para páginas y workers.
//
//   import "cdn=ml-random-forest@2.1.0"            paquete npm → https://cdn.jsdelivr.net/npm/ml-random-forest@2.1.0
//   import "cdn=d3@7/dist/d3.min.js"               …con ruta de archivo dentro del paquete
//   import "cdn=https://sitio/lib.min.js"          URL completa (cualquier CDN)
//   import "wasm=primos"                         módulo compilado con #@wasm: assets/primos.wasm (+ primos.wasm.json); sus funciones quedan como globales
//   import "js=sstv_dsp.js"                        archivo local: assets/sstv_dsp.js
//
//   · Página: se enlaza con <script src> en el <head> (se carga antes que el programa y que los bloques ts{}).
//   · Worker (#@worker): importScripts(...) al principio del worker (js= es relativo a assets/, donde vive el worker).
//   · Sin versión (`cdn=pkg`) se avisa: un CDN sin versión fijada puede romper la app el día que la librería cambie.
//   · Formas antiguas (sin prefijo): `import "https://…"` ≡ cdn=URL, `import "x.js"` ≡ js=x.js (en páginas y workers).
//   · Las librerías UMD dejan su global (p. ej. window.d3); import no liga ningún nombre.

export interface ImportSpec {
  kind: 'cdn' | 'js' | 'wasm';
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
  const m = /^(cdn|js|wasm)=(.*)$/i.exec(path.trim());
  if (!m) {
    if (!legacy) return null;
    if (/^https?:\/\//i.test(path)) return { kind: 'cdn', src: path };
    if (/\.js$/i.test(path) && !/^(\.{1,2}\/|\/|[a-z]+:)/i.test(path)) return { kind: 'js', src: 'assets/' + path, file: path };
    return null;
  }
  const kind = m[1].toLowerCase() as 'cdn' | 'js' | 'wasm', rest = m[2].trim();
  const bad = (e: string): ImportSpec => ({ kind, src: '', error: e });
  if (!rest) return bad(`import "${kind}=": falta ${kind === 'cdn' ? 'el paquete o la URL' : 'el archivo'}`);
  if (kind === 'wasm') {   // import "wasm=ajedrez" ≡ "wasm=ajedrez.wasm"
    if (!/\.wasm$/i.test(rest) && !/[./\\]/.test(rest)) { const r2 = rest + '.wasm'; return { kind, src: 'assets/' + r2, file: r2 }; }
    if (/^[a-z]+:|^\/|\.\.(\/|\\)|^\.\.$/i.test(rest) || !/\.wasm$/i.test(rest)) return bad(`import "wasm=${rest}": usa un archivo .wasm dentro de assets/ (generado con #@wasm)`);
    return { kind, src: 'assets/' + rest.replace(/\\/g, '/'), file: rest.replace(/\\/g, '/') };
  }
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


/** arranque JS de un módulo #@wasm (assets/<name>.wasm + .wasm.json): carga con fetch y deja cada export como window.<fn>() */
export function wasmImportBoot(wasmName: string, meta: any, prefix = 'assets/'): string {
  if (meta.kind === 'emscripten') {   // módulo de terceros (CanvasKit, sql.js…): <script> del .js + función de arranque; el .wasm lo busca locateFile en assets/
    const g = meta.global || meta.factory, g2 = /Init$/.test(meta.factory ?? '') ? meta.factory.replace(/Init$/, '') : '', fac = /^[\w$.]+$/.test(meta.factory ?? '') ? meta.factory : '';
    return `window.__spkWasmReady=(async function(){if(location.protocol==='file:')throw new Error('abre la página por http, no con doble clic: el navegador bloquea cargar ${wasmName} desde file://');`
      + `await new Promise(function(ok,ko){var s=document.createElement('script');s.src='${prefix}${meta.glue}';s.onload=ok;s.onerror=function(){ko(new Error('no se pudo cargar ${prefix}${meta.glue}'))};document.head.appendChild(s);});`
      + `if(typeof ${fac}!=='function')throw new Error('${meta.glue} no define ${fac}()');`
      + `var m=await ${fac}({locateFile:function(f){return '${prefix}'+f}});window.${g}=m;${g2 && g2 !== g ? `window.${g2}=m;` : ''}window.__spkWasm={exports:m};})();`;
  }
  if (meta.kind === 'bindgen') {   // wasm-bindgen (rust{} en #@wasm): módulo ES de pegamento + .wasm; cada export queda como window.<fn>
    const exp = (meta.exports ?? []).map((n: string) => `window.${n}=m.${n};`).join('');
    return `window.__spkWasmReady=(async function(){if(location.protocol==='file:')throw new Error('abre la página por http, no con doble clic: el navegador bloquea cargar ${wasmName} desde file://');`
      + `var m=await import('${prefix}${meta.glue}');var ex=await m.default({module_or_path:'${prefix}${wasmName}'});${exp}`
      + `window.__spkWasm={mem:ex.memory,exports:ex,u8:function(p,l){return new Uint8Array(ex.memory.buffer,p,l)},f64:function(p,l){return new Float64Array(ex.memory.buffer,p,l)},i32:function(p,l){return new Int32Array(ex.memory.buffer,p,l)}};})();`;
  }
  const fns = (meta.exports ?? []).map((e: any) => {
    const ps: string[] = (e.params ?? []).map((q: any) => q.name);
    const call = (e.params ?? []).map((q: any, i: number) => q.type === 'float_array' ? `p${i},${q.name}.length` : /^[iu](64|128)$/.test(q.type) ? `BigInt(${q.name})` : q.name).join(',');
    const puts = (e.params ?? []).map((q: any, i: number) => q.type === 'float_array' ? `var p${i}=put(${q.name});` : '').join('');
    const ret = e.returns === 'float_array'
      ? `ex.${e.name}(${call});return new Float64Array(ex.memory.buffer,ex.__${e.name}_ptr(),ex.__${e.name}_len()).slice();`
      : `var r=ex.${e.name}(${call});return typeof r==='bigint'?Number(r):r;`;
    return `window.${e.name}=function(${ps.join(',')}){try{${puts}${ret}}finally{if(ex.__free_inputs)ex.__free_inputs();}};`;
  }).join('');
  return `window.__spkWasmReady=(function(){if(location.protocol==='file:')return Promise.reject(new Error('abre la página por http, no con doble clic: el navegador bloquea cargar ${wasmName} desde file://'));`
    + `return fetch('${prefix}${wasmName}').then(function(r){if(!r.ok)throw new Error('no se pudo cargar ${prefix}${wasmName} ('+r.status+')');return r.arrayBuffer();}).then(function(b){return WebAssembly.instantiate(b);}).then(function(r){var ex=r.instance.exports;`
    + `function put(a){var f=a instanceof Float64Array?a:Float64Array.from(a);var p=ex.__alloc_f64(f.length);new Float64Array(ex.memory.buffer,p,f.length).set(f);return p}`
    + `${fns}window.__spkWasm={mem:ex.memory,exports:ex};});})();`;
}

/** separa los nodos WasmImport y devuelve su arranque (varios módulos se encadenan) */
export function takeWasm(nodes: any[], prefix: string): string | undefined {
  const ws = nodes.filter(n => n.type === 'WasmImport');
  if (!ws.length) return undefined;
  for (let i = nodes.length - 1; i >= 0; i--) if (nodes[i].type === 'WasmImport') nodes.splice(i, 1);
  if (ws.length === 1) return wasmImportBoot(ws[0].file, ws[0].meta, prefix);
  const boots = ws.map(w => wasmImportBoot(w.file, w.meta, prefix));
  return boots.map((b, i) => `var __w${i}=(function(){${b}return window.__spkWasmReady;})();`).join('') + `window.__spkWasmReady=Promise.all([${ws.map((_, i) => '__w' + i).join(',')}]);`;
}


/** metadatos de `import "wasm=x"`: assets/x.wasm.json si existe (lo escribe #@wasm); si no, un módulo de terceros (Emscripten: assets/x.js + assets/x.wasm)
 *  se detecta solo leyendo el .js: la función de arranque (module.exports = F / var F = …) y el global (alias de `import … as ck`, o F sin «Init»). */
export function wasmMetaFor(wasmFile: string, read: (rel: string) => string | null, has: (rel: string) => boolean, alias?: string): { meta?: any; error?: string } {
  const j = read('assets/' + wasmFile + '.json');
  if (j !== null) { try { return { meta: JSON.parse(j) }; } catch { return { error: `import "wasm=${wasmFile}": assets/${wasmFile}.json no es JSON válido` }; } }
  const base = wasmFile.replace(/\.wasm$/i, ''), js = read('assets/' + base + '.js');
  if (js !== null && has('assets/' + wasmFile)) {
    const f = /module\.exports\s*=\s*([\w$]+)\s*;/.exec(js)?.[1] ?? /^var\s+([\w$]+)\s*=\s*\(?\s*(?:\(\)\s*=>|async\s+function|function)/m.exec(js)?.[1];
    if (f) return { meta: { kind: 'emscripten', glue: base + '.js', factory: f, global: alias || f.replace(/Init$/, '') } };
    return { error: `import "wasm=${wasmFile}": assets/${base}.js no parece un módulo Emscripten (no encuentro su función de arranque); descríbelo en assets/${wasmFile}.json` };
  }
  return { error: `import "wasm=${wasmFile}": falta assets/${wasmFile}.json — compílalo antes con un fichero #@wasm (spork run módulo.spk), o pon assets/${base}.js + assets/${wasmFile} (módulo Emscripten)` };
}
