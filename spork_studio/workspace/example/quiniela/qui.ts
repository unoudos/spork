const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

__out("Descargando 65 jornadas...");
const urls = (Array.from({ length: 65 }, (_, i) => 1 + i)).map((i) => `http://www.quinielista.es/xml2/porcentajes.asp?jornada=${i}&temporada=2025`);

const contents = (await Promise.all((urls).map(async u => {
    const _r = await fetch(u);
    if (!_r.ok) throw new Error('fetch ' + _r.status + ': ' + u);
    const _b = await _r.arrayBuffer();
    const _ct = _r.headers.get('content-type') || '';
    const _m  = _ct.match(/charset=([^;]+)/i);
    const _e  = _m ? _m[1].trim() : String("ISO-8859-1").replace(/^["]|["]$/g,'');
    return new TextDecoder(_e).decode(_b);
  })));

for (let i = 1; i <= 65; i++) {
  __out(`Jornada ${i}`);
  __out(contents[(i - 1)]);
}

