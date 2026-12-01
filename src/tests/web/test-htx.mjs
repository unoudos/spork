import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';; import { fileURLToPath } from 'node:url';
const home = path.dirname(fileURLToPath(import.meta.url));
const { JSDOM } = createRequire(home + '/../../../spkui-android/tools/package.json')('jsdom');
const root = home + '/ejemplo-htx';
const port = 8765;   // servidor en otro proceso (el XHR síncrono de jsdom bloquearía uno en el mismo)
for (const page of ['ajedrez.html', 'ajedrez.inline.html']) {
  const errs = []; const dom = await JSDOM.fromURL(`http://localhost:${port}/${page}`, { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true });
  dom.window.console.error = (...a) => errs.push(a.join(' '));
  await new Promise((r) => setTimeout(r, 800));
  const t = dom.window.document.getElementById('spork-console').textContent;
  const lines = t.trim().split('\n');
  console.log(page, '→', lines.length, 'líneas | primera:', JSON.stringify(lines[0]), '| última:', JSON.stringify(lines[lines.length - 1]), errs.length ? 'ERR ' + errs[0].slice(0, 100) : '');
}
process.exit(0);
