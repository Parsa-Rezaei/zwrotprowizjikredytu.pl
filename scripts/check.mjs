// Kontrola przed publikacją – bez zależności (wystarczy Node.js 18+).
// Sprawdza: CSP i SRI, poprawność JSON (konfiguracja, JSON-LD), zgodność FAQ, nagłówki bezpieczeństwa
// oraz testy obliczeń (wartości oczekiwane policzone niezależnie w Pythonie: datetime + Decimal).
// Użycie: node scripts/check.mjs   (kod wyjścia 1 = błąd, nie publikuj)
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { buildPages, sitemapFor, datePL, esc, homeData } from './site.mjs';
import { ROOT, PUBLIC, INDEX, HEADERS, CSP_RE, HEADER_CSP_RE, VENDOR_RE, inlineHashes, buildCsp, headerCsp, vendorSri, loadCalc } from './lib.mjs';

const html = readFileSync(INDEX, 'utf8');
let failed = 0, passed = 0;
// Domena z <link rel="canonical"> – wszystkie pozostałe adresy muszą jej odpowiadać.
const canonical = /<link rel="canonical" href="(https:\/\/[a-z0-9.-]+)\/">/.exec(html);
if (!canonical) { console.error('BŁĄD: brak <link rel="canonical" href="https://domena/">'); process.exit(1); }
const ORIGIN = canonical[1];
function test(name, fn) {
  try { fn(); passed++; } catch (e) { failed++; console.error(`BŁĄD: ${name}\n  ${e.message}`); }
}

// ---------- Bezpieczeństwo i struktura ----------
test('CSP w index.html odpowiada aktualnym sumom skryptu i stylu', () => {
  const m = CSP_RE.exec(html);
  assert.ok(m, 'brak meta CSP');
  assert.equal(m[2], buildCsp(inlineHashes(html)), 'nieaktualne sumy CSP – uruchom: npm run build');
  const hm = HEADER_CSP_RE.exec(readFileSync(HEADERS, 'utf8'));
  assert.ok(hm, 'brak CSP w _headers');
  assert.equal(hm[2], headerCsp(inlineHashes(html)), 'nieaktualna CSP w _headers – uruchom: npm run build');
});
test('SRI bibliotek w public/vendor jest aktualne', () => {
  const found = [...html.matchAll(VENDOR_RE)];
  assert.equal(found.length, 2, 'oczekiwano 2 bibliotek');
  for (const [, file, sri] of found) assert.equal(sri, vendorSri(file), `nieaktualne SRI dla ${file}`);
});
test('Brak placeholderów BUILD i niebezpiecznych konstrukcji', () => {
  assert.ok(!html.includes('BUILD'), 'pozostał placeholder BUILD');
  const script = /<script id="app-js">([\s\S]*?)<\/script>/.exec(html)[1];
  for (const bad of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function', 'setTimeout(\'', 'setTimeout("']) {
    assert.ok(!script.includes(bad), `niedozwolone: ${bad}`);
  }
  assert.ok(!/\son[a-z]+="/i.test(html.replace(/<script[\s\S]*?<\/script>/g, '')), 'inline event handler w HTML');
  const srcs = [...html.matchAll(/<script[^>]+src="([^"]*)"/g)].map((x) => x[1]);
  assert.deepEqual(srcs, ['assets/config.js', 'https://aiweblifting.com/widget.js'], 'w HTML dozwolony jest tylko <script src="assets/config.js"> (biblioteki ładowane są dynamicznie z SRI)');
  const own = ORIGIN.replace(/^https:\/\//, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Dozwolone: własna domena, źródła prawa (ELI, CURIA, EUR-Lex, RF, NBP), serwis siostrzany, analityka Cloudflare.
  const ok = ['schema\\.org', 'tailwindcss\\.com\\*\\/', own + '\\/', 'eli\\.gov\\.pl\\/', 'curia\\.europa\\.eu\\/', 'eur-lex\\.europa\\.eu\\/', 'rf\\.gov\\.pl\\/', 'www\\.zus\\.pl\\/', 'nbp\\.pl\\/', 'ewidencjasprzedazy\\.pl\\/', 'static\\.cloudflareinsights\\.com', 'cloudflareinsights\\.com', 'aiweblifting\\.com', 'storage\\.googleapis\\.com'].join('|');
  const ext = new RegExp(`https?:\\/\\/(?!${ok})[a-z0-9.-]+`, 'i');
  assert.ok(!ext.test(html), 'nieoczekiwany zewnętrzny adres w index.html');
});
test('Domena jest spójna: canonical, og:url, og:image, JSON-LD, robots.txt, sitemap.xml', () => {
  assert.ok(html.includes(`<meta property="og:url" content="${ORIGIN}/">`), 'og:url');
  assert.ok(html.includes(`<meta property="og:image" content="${ORIGIN}/og-image.png">`), 'og:image');
  assert.ok(html.includes(`"url": "${ORIGIN}/"`), 'JSON-LD url');
  assert.ok(readFileSync(path.join(PUBLIC, 'robots.txt'), 'utf8').includes(`Sitemap: ${ORIGIN}/sitemap.xml`), 'robots.txt');
  assert.ok(readFileSync(path.join(PUBLIC, 'sitemap.xml'), 'utf8').includes(`<loc>${ORIGIN}/</loc>`), 'sitemap.xml');
});
test('Bloki JSON (konfiguracja i JSON-LD) są poprawne', () => {
  const blocks = [...html.matchAll(/<script type="application\/(?:ld\+)?json"[^>]*>([\s\S]*?)<\/script>/g)];
  assert.equal(blocks.length, 1, 'strona główna ma jeden blok JSON-LD (@graph)');
  for (const b of blocks) JSON.parse(b[1]);
});
test('FAQ w JSON-LD jest identyczne z widocznym FAQ (strona główna i podstrony)', () => {
  const faqOf = (h) => { const g = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).flatMap((x) => x['@graph'] || [x]); return g.find((x) => x['@type'] === 'FAQPage'); };
  for (const [n, h] of [['index.html', html], ...buildPages().map((p) => [p.rel, p.html])]) {
    const faq = faqOf(h);
    const visible = [...h.matchAll(/<details class="faq-item"><summary>/g)].length;
    if (!faq) { assert.equal(visible, 0, `${n}: widoczne FAQ bez FAQPage`); continue; }
    assert.equal(faq.mainEntity.length, visible, `${n}: liczba pytań`);
    for (const q of faq.mainEntity) assert.ok(h.includes(`<summary>${esc(q.name)}</summary><p>${esc(q.acceptedAnswer.text)}</p>`), `${n}: niezgodne FAQ: ${q.name}`);
  }
});
test('Pliki wdrożeniowe istnieją, nagłówki bezpieczeństwa są ustawione', () => {
  for (const f of ['_headers', 'robots.txt', 'sitemap.xml', 'favicon.svg', 'og-image.png']) assert.ok(existsSync(path.join(PUBLIC, f)), `brak public/${f}`);
  const h = readFileSync(path.join(PUBLIC, '_headers'), 'utf8');
  for (const k of ["frame-ancestors 'none'", 'X-Frame-Options: DENY', 'X-Content-Type-Options: nosniff', 'Strict-Transport-Security', 'Referrer-Policy: no-referrer', 'Permissions-Policy', 'Cross-Origin-Opener-Policy: same-origin']) {
    assert.ok(h.includes(k), `brak w _headers: ${k}`);
  }
});

test('Płatność: config.js bez kluczy, funkcja weryfikująca z ceną 999 gr', () => {
  const cfg = readFileSync(path.join(PUBLIC, 'assets', 'config.js'), 'utf8');
  assert.ok(!/\b(sk|rk|pk)_(live|test)_/.test(cfg), 'klucz Stripe w publicznym config.js');
  assert.ok(/price: 9\.99,/.test(cfg), 'cena w config.js');
  assert.ok(/verifyEndpoint: '\/api\/verify'/.test(cfg), 'verifyEndpoint');
  const fn = readFileSync(path.join(ROOT, 'functions', 'api', 'verify.js'), 'utf8');
  assert.ok(fn.includes('Number(env.EXPECTED_AMOUNT || 999)'), 'EXPECTED_AMOUNT domyślnie 999');
  assert.ok(!existsSync(path.join(PUBLIC, 'functions')), 'functions/ nie może być w katalogu publikowanym');
  for (const bad of ['buyCoffee', 'buycoffee']) assert.ok(!html.includes(bad), `pozostałość: ${bad}`);
});

test('SEO/GEO: llms.txt, security.txt, 404, kontakt; telefon tylko na /kontakt; brak linków afiliacyjnych', () => {
  const read = (f) => readFileSync(path.join(PUBLIC, f), 'utf8');
  assert.ok(read('sitemap.xml').startsWith('<?xml'), 'sitemap.xml musi zaczynać się od <?xml');
  assert.ok(/^# /.test(read('llms.txt')) && read('llms.txt').includes(`${ORIGIN}/`), 'llms.txt');
  const sec = read('.well-known/security.txt');
  assert.ok(/^Contact: /m.test(sec) && /^Expires: \d{4}-/m.test(sec), 'security.txt: Contact i Expires');
  assert.ok(new Date(/^Expires: (.+)$/m.exec(sec)[1]) > new Date(), 'security.txt wygasł – przedłuż Expires');
  assert.ok(read('404.html').includes('noindex'), '404.html z noindex');
  const kontakt = read('kontakt.html');
  assert.ok(kontakt.includes('Reklama i współpraca') && kontakt.includes('@') && !kontakt.includes('579'), 'kontakt.html: sekcja reklamy, bez telefonu');
  assert.ok(!/579\s?139\s?744/.test(html), 'numer telefonu nie może być na stronie głównej');
  assert.ok(html.includes('Twoja reklama tutaj') && html.includes('href="/kontakt"'), 'boks reklamowy prowadzi do /kontakt');
  for (const f of ['index.html', 'kontakt.html', '404.html', ...buildPages().map((x) => x.rel)]) assert.ok(!/rel="[^"]*sponsored/.test(read(f)), `link afiliacyjny w ${f}`);
  assert.ok(!/partner\s*:/.test(read('assets/config.js')), 'config.js bez slotu partnera');
});

test('Brak tekstów-zaślepek w HTML (widocznych bez JavaScript)', () => {
  const bad = /\[imię i nazwisko|\[adres\]|\[e-mail\]|\[uzupełnij|TWOJA-DOMENA|Wzór regulaminu|Wzór polityki|\[\[|<span data-seller="[a-z]+">\[/i;
  for (const [n, h] of [['index.html', html], ...buildPages().map((p) => [p.rel, p.html])]) assert.ok(!bad.test(h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '')), `zaślepka w ${n}`);
});
test('Adresy e-mail w HTML są chronione przed Cloudflare Email Obfuscation (skrypt łamie CSP)', () => {
  for (const [n, h] of [['index.html', html], ...buildPages().map((p) => [p.rel, p.html])]) {
    const body = h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<!--email_off-->[\s\S]*?<!--\/email_off-->/g, '');
    assert.ok(!/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/.test(body), `${n}: e-mail poza <!--email_off-->`);
  }
});
test('Podstrony i sitemap.xml są aktualne (npm run build)', () => {
  for (const p of buildPages()) assert.equal(readFileSync(path.join(PUBLIC, p.rel), 'utf8'), p.html, `nieaktualna public/${p.rel}`);
  assert.equal(readFileSync(path.join(PUBLIC, 'sitemap.xml'), 'utf8'), sitemapFor(html), 'nieaktualny sitemap.xml');
});
test('SEO każdej strony: lang=pl, 1×h1, tytuł ≤60, opis 120–130 znaków, canonical https, JSON-LD @graph, data aktualizacji', () => {
  const pages = [{ rel: 'index.html', html, url: '/', noindex: false }, ...buildPages().map((p) => ({ rel: p.rel, html: p.html, url: p.meta.url, noindex: !!p.meta.noindex, dm: p.meta.dateModified }))];
  const titles = new Set();
  for (const p of pages) {
    const h = p.html, n = p.rel;
    assert.ok(h.startsWith('<!doctype html>\n<html lang="pl">'), `${n}: lang=pl`);
    assert.equal((h.match(/<h1[\s>]/g) || []).length, 1, `${n}: dokładnie jeden h1`);
    const t = /<title>([^<]*)<\/title>/.exec(h)[1], d = /<meta name="description" content="([^"]*)"/.exec(h)[1];
    assert.ok(!titles.has(t), `${n}: tytuł nieunikalny`); titles.add(t);
    const jsonld = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    if (!p.noindex) assert.equal(jsonld.length, 1, `${n}: dokładnie jeden blok JSON-LD z @graph`);
    if (p.noindex) { assert.ok(h.includes('noindex'), `${n}: noindex`); continue; }
    assert.ok(t.length >= 30 && t.length <= 60, `${n}: tytuł ${t.length} znaków (max 60)`);
    // 120–158 znaków wg wymagań; ≤130, bo dłuższy opis jest ucinany w wynikach (ok. 920 px).
    assert.ok(d.length >= 120 && d.length <= 130, `${n}: opis ${d.length} znaków (120–130)`);
    assert.ok(!/noindex/.test(h), `${n}: przypadkowe noindex`);
    assert.ok(h.includes(`<link rel="canonical" href="${ORIGIN}${p.url}">`), `${n}: canonical`);
    for (const k of ['og:title', 'og:description', 'og:image', 'og:url', 'twitter:card', 'apple-touch-icon', 'site.webmanifest']) assert.ok(h.includes(k), `${n}: brak ${k}`);
    assert.ok(h.includes('<meta property="og:locale" content="pl_PL">'), `${n}: og:locale`);
    assert.ok(jsonld.length > 0, `${n}: brak JSON-LD`);
    const flat = JSON.stringify(jsonld);
    assert.ok(!/aggregateRating|"Review"/.test(flat), `${n}: niedozwolone oceny/recenzje`);
    const dm = p.dm || homeData().dateModified;
    assert.ok(flat.includes(`"dateModified":"${dm}"`), `${n}: dateModified w JSON-LD`);
    assert.ok(h.includes(`Ostatnia aktualizacja: <time datetime="${dm}"${n === 'index.html' ? ' data-dm' : ''}>${datePL(dm)}</time>`), `${n}: widoczna data = dateModified`);
    if (n !== 'index.html') assert.ok(flat.includes('"BreadcrumbList"'), `${n}: BreadcrumbList`);
    if (/^(poradnik\/(?!index)|przedawnienie|zwrot-prowizji|wzor-)/.test(n)) assert.ok(flat.includes('"@type":"Article"'), `${n}: Article`);
    for (const t of ['Organization', 'WebSite', 'WebApplication', 'BreadcrumbList']) assert.ok(flat.includes(`"@type":"${t}"`), `${n}: brak ${t}`);
    assert.ok(flat.includes('"@id":"https://zwrotprowizjikredytu.pl/#organization"'), `${n}: @id organizacji`);
    assert.ok(flat.includes('"price":"9.99"'), `${n}: cena PDF 9.99 PLN w WebApplication`);
    assert.ok((h.match(/ewidencjasprzedazy\.pl\//g) || []).length <= 1, `${n}: najwyżej 1 link do serwisu siostrzanego`);
    assert.ok(!/(pożyczk|kredyt)[^<]{0,40}<\/a>/i.test(h.replace(/<a[^>]*href="(\/|#)[^"]*"[^>]*>[^<]*<\/a>/g, '').replace(/<a[^>]*href="https:\/\/(eli|curia|eur-lex|rf\.gov|nbp)[^"]*"[^>]*>[^<]*<\/a>/g, '')), `${n}: link do oferty kredytu/pożyczki`);
  }
  const g = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1])['@graph'];
  const types = g.map((x) => x['@type']);
  for (const t of ['WebSite', 'Organization', 'WebApplication', 'FAQPage', 'WebPage', 'BreadcrumbList']) assert.ok(types.includes(t), `index: brak ${t}`);
  assert.ok(/"price":"9\.99","priceCurrency":"PLN"/.test(JSON.stringify(g)), 'index: oferta PDF 9.99 PLN');
  const faq = g.find((x) => x['@type'] === 'FAQPage').mainEntity.length;
  assert.ok(faq >= 8 && faq <= 12, `FAQ: ${faq} pytań`);
  assert.ok(/<h1[^>]*>Kalkulator zwrotu prowizji za wcześniejszą spłatę kredytu<\/h1>/.test(html), 'H1 strony głównej');
  assert.ok(/<title>Kalkulator zwrotu prowizji kredytu 2026\/2027, reklamacja PDF<\/title>/.test(html), 'title strony głównej');
});
test('robots.txt: Allow / dla wszystkich i botów AI/wyszukiwarek, Disallow tylko /api/, Sitemap', () => {
  const r = readFileSync(path.join(PUBLIC, 'robots.txt'), 'utf8');
  assert.deepEqual([...new Set([...r.matchAll(/^Disallow:\s*(\S*)/gm)].map((m) => m[1]))], ['/api/'], 'jedyny Disallow to /api/');
  for (const b of ['*', 'Googlebot', 'Bingbot', 'Applebot', 'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User', 'Google-Extended']) assert.ok(new RegExp(`User-agent: ${b.replace('*', '\\*')}\\nAllow: /\\nDisallow: /api/\\n`).test(r), `robots.txt: ${b}`);
  assert.ok(r.includes(`Sitemap: ${ORIGIN}/sitemap.xml`));
  const llms = readFileSync(path.join(PUBLIC, 'llms.txt'), 'utf8');
  for (const k of ['# zwrotprowizjikredytu.pl', '## Strony', '## Zasady', 'Ostatnia aktualizacja: ']) assert.ok(llms.includes(k), `llms.txt: ${k}`);
  assert.ok(/\/llms\.txt\n  X-Robots-Tag: noindex/.test(readFileSync(HEADERS, 'utf8')), '_headers: noindex dla /llms.txt');
  assert.ok(readFileSync(HEADERS, 'utf8').split('\n').filter((l) => l.startsWith('  Content-Security-Policy:')).length === 1, 'CSP bez zmian (jedna linia)');
});
test('Mapa strony zawiera każdą indeksowalną stronę; brak pustych href i #; nowe adresy istnieją', () => {
  const sm = readFileSync(path.join(PUBLIC, 'sitemap.xml'), 'utf8');
  const locs = [...sm.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
  for (const p of [{ url: '/' }, ...buildPages().filter((x) => !x.meta.noindex).map((x) => x.meta)]) assert.ok(locs.includes(ORIGIN + p.url), `sitemap: brak ${p.url}`);
  for (const u of ['/przedawnienie-zwrotu-prowizji', '/zwrot-prowizji-kredyt-hipoteczny', '/wzor-reklamacji-zwrot-prowizji', '/zwrot-prowizji-przy-konsolidacji']) assert.ok(locs.includes(ORIGIN + u), `sitemap: brak ${u}`);
  assert.ok(locs.every((u) => u.startsWith(ORIGIN + '/')) && !locs.some((u) => /poradnik\/(wzor-reklamacji|zwrot-prowizji-kredyt)/.test(u)), 'sitemap: tylko domena kanoniczna, bez starych adresów');
  assert.ok(!existsSync(path.join(PUBLIC, 'poradnik', 'wzor-reklamacji-zwrot-prowizji.html')) && !existsSync(path.join(PUBLIC, 'poradnik', 'zwrot-prowizji-kredyt-hipoteczny.html')), 'stare pliki usunięte (adresy przekierowuje middleware)');
  for (const [n, h] of [['index.html', html], ...buildPages().map((p) => [p.rel, p.html])]) {
    const body = h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
    const hrefs = [...body.matchAll(/<a\b[^>]*\bhref="([^"]*)"/g)].map((m) => m[1]);
    assert.ok(hrefs.every((x) => x.trim() !== '' && x !== '#'), `${n}: pusty href lub #`);
    const ids = new Set([...body.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
    for (const x of hrefs.filter((y) => y.startsWith('#'))) assert.ok(ids.has(x.slice(1)), `${n}: kotwica ${x} bez celu`);
  }
});
// ---------- Obliczenia ----------
const C = loadCalc(html);
// Obiekty z kontekstu vm mają inne prototypy – porównujemy kopie.
const plain = (x) => JSON.parse(JSON.stringify(x));
const D = C.parseISODate;
const RATES = C.buildRates([]).rates;

test('Linki z podstron do kalkulatora mają poprawne wartości wstępne', () => {
  for (const p of buildPages()) for (const m of p.html.matchAll(/href="\/\?([^"#]*)#kredyt"/g)) {
    const q = new URLSearchParams(m[1].replace(/&amp;/g, '&'));
    for (const k of ['start', 'koniec', 'splata']) assert.notEqual(C.parseISODate(q.get(k)), null, `${p.rel}: ${k}`);
    assert.ok(['konsumencki', 'hipoteczny'].includes(q.get('typ')), `${p.rel}: typ`);
    assert.notEqual(C.parseMoney(q.get('prowizja')), null);
  }
});

test('parseISODate odrzuca nieistniejące daty', () => {
  assert.equal(D('2023-02-29'), null);
  assert.notEqual(D('2024-02-29'), null);
  assert.equal(D('2024-2-1'), null);
  assert.equal(D('2024-13-01'), null);
  assert.equal(D(''), null);
  assert.equal(C.dayToISO(D('2024-02-29')), '2024-02-29');
  assert.equal(C.formatDatePL(D('2026-03-05')), '05.03.2026');
});
test('parseMoney – formaty polskie, limity i odrzucanie niejednoznacznych', () => {
  assert.equal(C.parseMoney('3 450,00'), 345000);
  assert.equal(C.parseMoney('3450.5'), 345050);
  assert.equal(C.parseMoney('0,01'), 1);
  assert.equal(C.parseMoney(''), 0);
  assert.equal(C.parseMoney('1.234,56'), null);
  assert.equal(C.parseMoney('-5'), null);
  assert.equal(C.parseMoney('12,345'), null);
  assert.equal(C.parseMoney('abc'), null);
  assert.equal(C.parseMoney('10000000'), 1000000000);
  assert.equal(C.parseMoney('10000000,01'), null);
  assert.equal(C.parseMoney('100000000'), null);
});
test('formatMoney', () => {
  assert.equal(C.formatMoney(198729, ' '), '1 987,29 zł');
  assert.equal(C.formatMoney(1, ' '), '0,01 zł');
  assert.equal(C.formatMoney(123456789, ' '), '1 234 567,89 zł');
});
test('Metoda liniowa co do dnia – przykład z rokiem przestępnym', () => {
  const r = C.computeLoan({ type: 'konsumencki', startDay: D('2022-03-15'), plannedDay: D('2027-03-15'), actualDay: D('2024-09-30'), commission: 345000, otherFees: 60000, refunded: 0, creditAmount: 4000000 }, { docDay: D('2026-10-24'), rates: RATES });
  assert.deepEqual(plain(r.errors), []);
  assert.equal(r.totalDays, 1826);
  assert.equal(r.usedDays, 930);
  assert.equal(r.shortenedDays, 896);
  assert.equal(r.refund, 198729);
  assert.equal(r.claim, 198729);
  assert.equal(C.dayToISO(r.interestFrom), '2024-10-15');
  assert.deepEqual(plain(r.interestPeriods).map((p) => [C.dayToISO(p.from), C.dayToISO(p.to), p.days, p.bp, p.grosze]), [
    ['2024-10-15', '2025-05-07', 205, 1125, 12557],
    ['2025-05-08', '2025-07-02', 56, 1075, 3278],
    ['2025-07-03', '2025-09-03', 63, 1050, 3602],
    ['2025-09-04', '2025-10-08', 35, 1025, 1953],
    ['2025-10-09', '2025-11-05', 28, 1000, 1524],
    ['2025-11-06', '2025-12-03', 28, 975, 1486],
    ['2025-12-04', '2026-03-04', 91, 950, 4707],
    ['2026-03-05', '2026-10-24', 234, 925, 11785]
  ]);
  assert.equal(r.interest, 40892);
  assert.equal(r.total, 198729 + 40892);
});
test('Częściowy zwrot i brak odsetek przed 15. dniem', () => {
  const base = { type: 'konsumencki', startDay: D('2025-01-01'), plannedDay: D('2030-01-01'), actualDay: D('2026-10-20'), commission: 100000, otherFees: 0, refunded: 20000, creditAmount: 0 };
  const r = C.computeLoan(base, { docDay: D('2026-10-24'), rates: RATES });
  assert.equal(r.totalDays, 1826);
  assert.equal(r.shortenedDays, 1169);
  assert.equal(r.refund, 64020); // 100000 × 1169 / 1826 = 64019,71…
  assert.equal(r.claim, 44020);
  assert.equal(r.interest, 0);
  const r2 = C.computeLoan({ ...base, refunded: 70000 }, { docDay: D('2026-10-24'), rates: RATES });
  assert.equal(r2.claim, 0);
  assert.ok(r2.warnings.some((w) => w.includes('zwrócił już')));
});
test('Zaokrąglanie połówek grosza w górę', () => {
  // 1 gr × 1 / 2 = 0,5 gr -> 1 gr
  const r = C.computeLoan({ type: 'konsumencki', startDay: D('2026-01-01'), plannedDay: D('2026-01-03'), actualDay: D('2026-01-02'), commission: 1, otherFees: 0, refunded: 0, creditAmount: 0 }, { docDay: D('2026-01-02'), rates: RATES });
  assert.equal(r.refund, 1);
});
test('Błędy dat i kosztów', () => {
  const ctx = { docDay: D('2026-10-24'), rates: RATES };
  const ok = { type: 'konsumencki', startDay: D('2022-01-01'), plannedDay: D('2025-01-01'), actualDay: D('2023-01-01'), commission: 1000, otherFees: 0, refunded: 0, creditAmount: 0 };
  assert.ok(C.computeLoan({ ...ok, actualDay: D('2025-01-01') }, ctx).errors.length > 0, 'spłata w terminie');
  assert.ok(C.computeLoan({ ...ok, plannedDay: D('2021-12-31') }, ctx).errors.length > 0, 'koniec przed startem');
  assert.ok(C.computeLoan({ ...ok, actualDay: D('2021-06-01') }, ctx).errors.length > 0, 'spłata przed startem');
  assert.ok(C.computeLoan({ ...ok, commission: 0 }, ctx).errors.length > 0, 'brak kosztów');
  assert.ok(C.computeLoan({ ...ok, actualDay: D('2026-12-01'), plannedDay: D('2027-12-01') }, ctx).errors.length > 0, 'spłata po dacie pisma');
  assert.ok(C.computeLoan({ ...ok, commission: null }, ctx).errors.length > 0, 'niepoprawna kwota');
});
test('Kredyt hipoteczny: bez odsetek do daty pisma, ostrzeżenie o sporze', () => {
  const r = C.computeLoan({ type: 'hipoteczny', startDay: D('2019-05-10'), plannedDay: D('2049-05-10'), actualDay: D('2025-05-10'), commission: 500000, otherFees: 0, refunded: 0, creditAmount: 0 }, { docDay: D('2026-10-24'), rates: RATES });
  assert.deepEqual(plain(r.errors), []);
  assert.equal(r.interest, 0);
  assert.equal(r.interestFrom, null);
  assert.ok(r.warnings.some((w) => w.includes('art. 39 ust. 1')));
  assert.ok(!r.warnings.some((w) => /C-\d+\/\d+/.test(w)), 'brak niezweryfikowanych sygnatur orzeczeń w ostrzeżeniach');
});
test('Połowa okresu, spłata w 2020 r. (ramka przedawnienia), zerowa prowizja', () => {
  const ctx = { docDay: D('2026-12-21'), rates: RATES };
  const half = C.computeLoan({ type: 'konsumencki', startDay: D('2022-01-01'), plannedDay: D('2024-01-01'), actualDay: D('2023-01-01'), commission: 100000, otherFees: 0, refunded: 0, creditAmount: 0 }, ctx);
  assert.deepEqual([half.totalDays, half.usedDays, half.shortenedDays, half.refund], [730, 365, 365, 50000], 'dokładnie połowa kosztów');
  const y2020 = C.computeLoan({ type: 'konsumencki', startDay: D('2018-03-01'), plannedDay: D('2023-03-01'), actualDay: D('2020-12-10'), commission: 200000, otherFees: 0, refunded: 0, creditAmount: 0 }, ctx);
  assert.ok(y2020.warnings.some((w) => w.includes('Termin przedawnienia może upłynąć 31.12.2026')), 'ostrzeżenie o przedawnieniu 31.12.2026');
  const late = C.computeLoan({ type: 'konsumencki', startDay: D('2018-03-01'), plannedDay: D('2023-03-01'), actualDay: D('2020-12-28'), commission: 200000, otherFees: 0, refunded: 0, creditAmount: 0 }, ctx);
  assert.ok(!late.warnings.some((w) => w.includes('31.12.2026')), 'spłata 28.12.2020 – wymagalność w 2021 r.');
  const zeroC = C.computeLoan({ type: 'konsumencki', startDay: D('2022-01-01'), plannedDay: D('2025-01-01'), actualDay: D('2023-07-01'), commission: 0, otherFees: 75000, refunded: 0, creditAmount: 0 }, ctx);
  assert.deepEqual(plain(zeroC.errors), []); assert.equal(zeroC.refund, 37637);
});
test('Ostrzeżenia: przedawnienie, limit kwoty, data umowy', () => {
  const ctx = { docDay: D('2026-10-24'), rates: RATES };
  const old = C.computeLoan({ type: 'konsumencki', startDay: D('2016-01-10'), plannedDay: D('2021-01-10'), actualDay: D('2018-01-10'), commission: 100000, otherFees: 0, refunded: 0, creditAmount: 30000000 }, ctx);
  assert.ok(old.warnings.some((w) => w.includes('przedawnione')));
  assert.ok(old.warnings.some((w) => w.includes('255 550')));
  const y2020 = C.computeLoan({ type: 'konsumencki', startDay: D('2019-01-10'), plannedDay: D('2024-01-10'), actualDay: D('2020-06-01'), commission: 100000, otherFees: 0, refunded: 0, creditAmount: 0 }, ctx);
  assert.ok(y2020.warnings.some((w) => w.includes('31.12.2026')));
  const pre2011 = C.computeLoan({ type: 'konsumencki', startDay: D('2011-06-01'), plannedDay: D('2016-06-01'), actualDay: D('2013-06-01'), commission: 100000, otherFees: 0, refunded: 0, creditAmount: 0 }, ctx);
  assert.ok(pre2011.warnings.some((w) => w.includes('18.12.2011')));
});
test('Tabela stóp i dodatkowe stawki z konfiguracji', () => {
  assert.equal(RATES.length, 26);
  assert.equal(C.dayToISO(RATES[RATES.length - 1].from), '2026-03-05');
  assert.equal(RATES[RATES.length - 1].bp, 925);
  for (let i = 1; i < RATES.length; i++) assert.ok(RATES[i].from > RATES[i - 1].from, 'daty rosnąco');
  const ext = C.buildRates([{ od: '2026-11-05', procent: 9 }, { od: '2020-01-01', procent: 5 }, { od: 'zła', procent: 1 }, { od: '2026-12-10', procent: 99 }]);
  assert.equal(ext.rates.length, 27);
  assert.equal(ext.rates[26].bp, 900);
  assert.equal(ext.rejected, 3);
});
test('Przykłady wyliczeń na stronie zgadzają się z kalkulatorem', () => {
  const ex = [
    [{ type: 'konsumencki', startDay: D('2022-03-15'), plannedDay: D('2027-03-15'), actualDay: D('2024-09-30'), commission: 345000, otherFees: 60000, refunded: 0, creditAmount: 0 }, [1826, 930, 896, 198729, 43410]],
    [{ type: 'konsumencki', startDay: D('2023-06-01'), plannedDay: D('2026-06-01'), actualDay: D('2024-12-01'), commission: 240000, otherFees: 0, refunded: 0, creditAmount: 0 }, [1096, 549, 547, 119781, 23876]]
  ];
  for (const [L, [tot, used, sh, refund, interest]] of ex) {
    const r = C.computeLoan(L, { docDay: D('2026-12-13'), rates: RATES });
    assert.deepEqual([r.totalDays, r.usedDays, r.shortenedDays, r.refund, r.interest], [tot, used, sh, refund, interest]);
  }
  for (const s of ['1 987,29 zł', '434,10 zł', '2 421,39 zł', '1 197,81 zł', '238,76 zł', '1 436,57 zł']) assert.ok(html.includes(s), `brak w przykładach: ${s}`);
});
test('Odsetki dla jednego okresu: 1000 zł × 9,25% × 365 dni = 92,50 zł', () => {
  const it = C.computeInterest(100000, D('2026-03-05'), D('2027-03-04'), RATES);
  assert.equal(it.grosze, 9250);
});
test('Kwota słownie', () => {
  const cases = [
    [1, 'zero złotych 01/100'], [100, 'jeden złoty 00/100'], [200, 'dwa złote 00/100'], [500, 'pięć złotych 00/100'],
    [1200, 'dwanaście złotych 00/100'], [1400, 'czternaście złotych 00/100'], [2200, 'dwadzieścia dwa złote 00/100'],
    [2400, 'dwadzieścia cztery złote 00/100'], [11200, 'sto dwanaście złotych 00/100'],
    [123456, 'jeden tysiąc dwieście trzydzieści cztery złote 56/100'], [100100, 'jeden tysiąc jeden złotych 00/100'],
    [2500000, 'dwadzieścia pięć tysięcy złotych 00/100'], [22200000, 'dwieście dwadzieścia dwa tysiące złotych 00/100'],
    [11300000, 'sto trzynaście tysięcy złotych 00/100'], [1200000, 'dwanaście tysięcy złotych 00/100'],
    [100000000, 'jeden milion złotych 00/100'], [120000000, 'jeden milion dwieście tysięcy złotych 00/100'],
    [200000000, 'dwa miliony złotych 00/100'], [500000000, 'pięć milionów złotych 00/100'],
    [12345678900, 'sto dwadzieścia trzy miliony czterysta pięćdziesiąt sześć tysięcy siedemset osiemdziesiąt dziewięć złotych 00/100'],
    [198729, 'jeden tysiąc dziewięćset osiemdziesiąt siedem złotych 29/100']
  ];
  for (const [g, w] of cases) assert.equal(C.amountInWords(g), w, `kwota ${g}`);
});
test('IBAN / NRB i PESEL', () => {
  assert.equal(C.normalizeIBAN('PL61 1090 1014 0000 0712 1981 2874'), 'PL61109010140000071219812874');
  assert.equal(C.normalizeIBAN('61109010140000071219812874'), 'PL61109010140000071219812874');
  assert.equal(C.normalizeIBAN('61-1090-1014-0000-0712-1981-2874'), 'PL61109010140000071219812874');
  assert.equal(C.normalizeIBAN('PL61109010140000071219812875'), null);
  assert.equal(C.normalizeIBAN('PL6110901014000007121981287'), null);
  assert.equal(C.normalizeIBAN('<script>'), null);
  assert.equal(C.formatIBAN('PL61109010140000071219812874'), 'PL61 1090 1014 0000 0712 1981 2874');
  assert.equal(C.validPESEL('44051401359'), true);
  assert.equal(C.validPESEL('44051401358'), false);
  assert.equal(C.validPESEL('4405140135'), false);
});
test('cleanText usuwa znaki sterujące i nadpisanie kierunku tekstu', () => {
  assert.equal(C.cleanText('Jan\u202eKowalski\u0000\n  ', 100), 'Jan Kowalski');
  assert.equal(C.cleanText('a'.repeat(300), 10), 'aaaaaaaaaa');
  assert.equal(C.cleanText(null, 10), '');
  assert.equal(C.slug('Bank Polska Kasa Opieki S.A.'), 'Bank-Polska-Kasa-Opieki-S-A');
  assert.equal(C.slug('Żółć'), 'Zolc');
  assert.equal(C.slug('../../'), 'kredytodawca');
});

console.log(`Testy: ${passed} OK, ${failed} błędów.`);
process.exit(failed ? 1 : 0);
