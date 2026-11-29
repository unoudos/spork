// sourcemap.ts — Generador de Source Map V3 estándar
// Convierte el Map<jsLine, spkLine> interno de Spork a un archivo .js.map
// compatible con Chrome DevTools, Firefox, VS Code y cualquier debugger moderno.
//
// Formato Source Map V3: https://sourcemaps.info/spec.html
// El campo "mappings" usa VLQ (Variable Length Quantity) base64.
// Cada segmento codifica deltas de: [colGenerada, idxFuente, líneaOrig, colOrig]

// ── VLQ base64 ────────────────────────────────────────────────────────────────

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function vlqEncode(value: number): string {
  // Convertir a signed VLQ: bit menos significativo = signo
  let vlq = value < 0 ? ((-value) << 1) | 1 : value << 1;
  let result = '';
  do {
    let digit = vlq & 0x1F;  // 5 bits
    vlq >>= 5;
    if (vlq > 0) digit |= 0x20;  // marca de continuación
    result += BASE64[digit];
  } while (vlq > 0);
  return result;
}

function vlqEncodeSegment(genCol: number, srcIdx: number, origLine: number, origCol: number): string {
  return vlqEncode(genCol) + vlqEncode(srcIdx) + vlqEncode(origLine) + vlqEncode(origCol);
}

// ── Interfaz pública ──────────────────────────────────────────────────────────

export interface SourceMapV3 {
  version:        3;
  file:           string;
  sourceRoot:     string;
  sources:        string[];
  sourcesContent: (string | null)[];
  names:          string[];
  mappings:       string;
}

/**
 * Genera un Source Map V3 a partir del mapa interno de Spork.
 *
 * @param jsFile       Nombre del archivo JS generado (ej: "app.js")
 * @param spkFile      Nombre del archivo fuente .spk (ej: "app.spk")
 * @param spkSource    Contenido del archivo .spk (para sourcesContent inline)
 * @param lineMap      Map<jsLine (1-based), spkLine (1-based)>
 * @param totalJsLines Número total de líneas del JS generado
 */
export function generateSourceMap(
  jsFile:       string,
  spkFile:      string,
  spkSource:    string,
  lineMap:      Map<number, number>,
  totalJsLines: number,
): SourceMapV3 {
  const mappings: string[] = [];
  let prevOrigLine = 0;

  for (let jsLine = 1; jsLine <= totalJsLines; jsLine++) {
    const spkLine = lineMap.get(jsLine);

    if (spkLine !== undefined && spkLine > 0) {
      // Segmento con mapeo: [genCol=0, srcIdx=0, origLineDelta, origCol=0]
      const origLineDelta = (spkLine - 1) - prevOrigLine;
      mappings.push(vlqEncodeSegment(0, 0, origLineDelta, 0));
      prevOrigLine = spkLine - 1;
    } else {
      // Línea sin mapeo — segmento vacío (solo columna 0, sin fuente)
      mappings.push(vlqEncode(0));
    }
  }

  return {
    version:        3,
    file:           jsFile,
    sourceRoot:     '',
    sources:        [spkFile],
    sourcesContent: [spkSource],
    names:          [],
    mappings:       mappings.join(';'),
  };
}

/**
 * Serializa el Source Map V3 a JSON string listo para escribir a disco.
 */
export function serializeSourceMap(sm: SourceMapV3): string {
  return JSON.stringify(sm);
}

/**
 * Genera el comentario que apunta al .js.map desde el .js generado.
 * Se añade al final del código JS.
 */
export function sourceMappingComment(mapFile: string): string {
  return `\n//# sourceMappingURL=${mapFile}`;
}

/**
 * Genera el source map inline embebido en el JS (alternativa a archivo externo).
 * Útil para el modo `spork run` donde no hay archivos en disco.
 */
export function inlineSourceMap(sm: SourceMapV3): string {
  const b64 = Buffer.from(serializeSourceMap(sm)).toString('base64');
  return `\n//# sourceMappingURL=data:application/json;base64,${b64}`;
}
