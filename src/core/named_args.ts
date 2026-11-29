// named_args.ts — argumentos con nombre en los constructores de struct:
//   struct P { ok: bool, nombre: str, error: str = "" }
//   P(ok: true, nombre: "x")      P(true, nombre: "x")      P(nombre = "x", ok = true)
// El parser deja los `clave: valor` / `clave = valor` de una llamada como un HashLiteral final con `isKwargs`; aquí, si la llamada es a un
// struct, se reordenan en argumentos posicionales según el orden de los campos (los que faltan usan su valor por defecto; si no tienen, error).
// Se ejecuta sobre el AST ya unido (con las libs) para que ni el comprobador de tipos ni ningún emitter vean nunca la forma con nombres.
// Solo toca llamadas a structs: en el resto de funciones `f(a: 1)` sigue pasando un hash, como siempre.

function keyOf(k: any): string | null {
  if (!k || k.type !== 'Literal' || typeof k.value !== 'string') return null;
  const m = /^'(.*)'$/s.exec(k.value);
  return m ? m[1].replace(/\\'/g, "'") : null;
}

export function resolveNamedArgs(body: any[], errors: string[]): void {
  const structs = new Map<string, any>();
  const collect = (n: any): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(collect); return; }
    if (n.type === 'StructDef' && n.name) structs.set(n.name, n);
    for (const k in n) if (k !== 'line') collect(n[k]);
  };
  collect(body);
  if (!structs.size) return;

  const seen = new Set<any>();
  const walk = (n: any): void => {
    if (!n || typeof n !== 'object' || seen.has(n)) return;
    seen.add(n);
    if (Array.isArray(n)) { n.forEach(walk); return; }
    for (const k in n) if (k !== 'line') walk(n[k]);   // primero dentro (los valores también pueden ser llamadas a structs)
    if (n.type !== 'Call' || !structs.has(n.name) || !Array.isArray(n.args) || !n.args.length) return;
    const last = n.args[n.args.length - 1];
    if (!last || last.type !== 'HashLiteral' || !last.isKwargs) return;

    const st = structs.get(n.name), fields: any[] = st.fields ?? [];
    const pos: any[] = n.args.slice(0, -1);
    const given = new Map<string, any>();
    for (const [k, v] of last.pairs as Array<[any, any]>) {
      const key = keyOf(k);
      if (key === null) { errors.push(`línea ${n.line}: ${n.name}(): argumento con nombre no válido`); return; }
      const idx = fields.findIndex(f => f.name === key);
      if (idx < 0) { errors.push(`línea ${n.line}: ${n.name}(): '${key}' no es un campo de ${n.name} (campos: ${fields.map(f => f.name).join(', ')})`); return; }
      if (idx < pos.length || given.has(key)) { errors.push(`línea ${n.line}: ${n.name}(): el campo '${key}' se pasa dos veces`); return; }
      given.set(key, v);
    }
    if (pos.length > fields.length) { errors.push(`línea ${n.line}: ${n.name}() recibe como mucho ${fields.length} argumentos`); return; }
    const out: any[] = [...pos];
    for (let i = pos.length; i < fields.length; i++) {
      const f = fields[i];
      if (given.has(f.name)) out.push(given.get(f.name));
      else if (f.defaultValue != null) out.push(f.defaultValue);
      else { errors.push(`línea ${n.line}: ${n.name}(): falta el campo '${f.name}'`); return; }
    }
    n.args = out;
  };
  walk(body);
}
