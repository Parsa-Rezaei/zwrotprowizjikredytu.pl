// Buduje CSS (Tailwind) i aktualizuje sumy kontrolne w public/index.html oraz CSP w public/_headers.
// Użycie: npm install && npm run build
// Uruchamiaj po każdej zmianie kodu JavaScript, klas CSS lub plików w public/vendor.
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { ROOT, INDEX, HEADERS, STYLE_RE, CSP_RE, HEADER_CSP_RE, VENDOR_RE, inlineHashes, buildCsp, headerCsp, vendorSri } from './lib.mjs';
import { buildPages, sitemapFor, ratesRowsFor, RATES_BODY_RE, applyHome } from './site.mjs';

let html = readFileSync(INDEX, 'utf8');

// 0. Podstrony z src/pages (wspólny szablon), statyczna tabela stóp (czytelna bez JavaScriptu) i sitemap.xml.
const generated = buildPages();
for (const p of generated) {
  const out = path.join(ROOT, 'public', p.rel);
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, p.html);
}
// Usuń nieaktualne podstrony (np. po przeniesieniu adresu) – tylko wygenerowane z src/pages mają zostać w public/.
{
  const keep = new Set(['index.html', ...generated.map((p) => p.rel)]);
  const walk = (dir, rel = '') => { for (const e of readdirSync(dir, { withFileTypes: true })) { const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) { if (!['vendor', 'assets', '.well-known'].includes(e.name)) walk(path.join(dir, e.name), r); } else if (e.name.endsWith('.html') && !keep.has(r)) rmSync(path.join(dir, e.name)); } };
  walk(path.join(ROOT, 'public'));
}
html = applyHome(html);
html = html.replace(RATES_BODY_RE, (_, a, _b, c) => a + ratesRowsFor(html) + c);
writeFileSync(path.join(ROOT, 'public', 'sitemap.xml'), sitemapFor(html));

// 1. Tailwind: skanujemy index.html bez dotychczasowego CSS, żeby wynik był powtarzalny.
const tmp = path.join(ROOT, '.build');
mkdirSync(tmp, { recursive: true });
const contentFile = path.join(tmp, 'content.html');
writeFileSync(contentFile, html.replace(STYLE_RE, '$1$3'));
const configFile = path.join(tmp, 'tailwind.config.cjs');
// Podstrony korzystają z tego samego CSS jako /assets/site.css.
const pages = [contentFile, ...generated.map((p) => path.join(ROOT, 'public', p.rel))];
writeFileSync(configFile, `module.exports = { content: ${JSON.stringify(pages)}, theme: { extend: {} }, plugins: [] };\n`);
const outFile = path.join(tmp, 'app.css');
execFileSync(process.execPath, [
  path.join(ROOT, 'node_modules', 'tailwindcss', 'lib', 'cli.js'),
  '-c', configFile, '-i', path.join(ROOT, 'src', 'tailwind.css'), '-o', outFile, '--minify'
], { stdio: 'inherit' });
const css = readFileSync(outFile, 'utf8').trim();
if (css.includes('</style')) throw new Error('Niedozwolona sekwencja w CSS');
html = html.replace(STYLE_RE, (_, a, _b, c) => a + css + c);
writeFileSync(path.join(ROOT, 'public', 'assets', 'site.css'), css + '\n');

// 2. SRI bibliotek z public/vendor.
html = html.replace(VENDOR_RE, (_, file) => `{ url: '${file}', sri: '${vendorSri(file)}' }`);

// 3. CSP z sumami SHA-256 skryptu i stylu wbudowanych w stronę.
html = html.replace(CSP_RE, (_, a, _b, c) => a + buildCsp(inlineHashes(html)) + c);

writeFileSync(INDEX, html);

// 4. Ta sama CSP (z frame-ancestors) jako nagłówek HTTP w public/_headers.
const headers = readFileSync(HEADERS, 'utf8');
if (!HEADER_CSP_RE.test(headers)) throw new Error('Brak linii Content-Security-Policy w public/_headers');
writeFileSync(HEADERS, headers.replace(HEADER_CSP_RE, (_, a) => a + headerCsp(inlineHashes(html))));
rmSync(tmp, { recursive: true, force: true });
console.log(`OK: index.html zaktualizowany (CSS ${css.length} B).`);
