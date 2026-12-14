// Wspólny szablon podstron (poradniki, O serwisie i kontakt, 404).
// Źródła treści: src/pages/**/*.html – na początku pliku komentarz <!--{…JSON…}--> z metadanymi.
// Wynik trafia do public/ (np. src/pages/poradnik/x.html -> public/poradnik/x.html -> URL /poradnik/x).
// Bez zależności – używane przez build.mjs (zapis) i check.mjs (kontrola aktualności).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { ROOT, loadCalc } from './lib.mjs';

export const SITE = {
  name: 'zwrotprowizjikredytu.pl',
  origin: 'https://zwrotprowizjikredytu.pl',
  sister: { url: 'https://ewidencjasprzedazy.pl/', label: 'ewidencjasprzedazy.pl – ewidencja sprzedaży' }
};

// Ta sama polityka dla wszystkich podstron (bez skryptów własnych; dopuszczona analityka Cloudflare bez cookies).
export const SUBPAGE_CSP = [
  "default-src 'none'",
  "script-src https://static.cloudflareinsights.com",
  "style-src 'self'",
  "img-src 'self'",
  "connect-src 'self' https://cloudflareinsights.com",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
  'upgrade-insecure-requests'
].join('; ');

const PAGES_DIR = path.join(ROOT, 'src', 'pages');

export function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function datePL(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

function listSources(dir = PAGES_DIR) {
  const out = [];
  for (const f of readdirSync(dir).sort()) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) out.push(...listSources(p));
    else if (f.endsWith('.html')) out.push(p);
  }
  return out;
}

export function urlFor(rel) {
  // poradnik/index.html -> /poradnik/ ; kontakt.html -> /kontakt ; 404.html -> /404
  const noExt = rel.replace(/\.html$/, '');
  return '/' + (noExt.endsWith('index') ? noExt.slice(0, -'index'.length) : noExt);
}

const LOGO = '<svg class="h-6 w-6 text-emerald-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m8 12.5 2.5 2.5L16 9.5"/></svg>';

export function footerHtml() {
  return `<footer class="border-t border-slate-100 bg-slate-50/60">
  <div class="wrap py-8 text-xs leading-relaxed text-slate-500">
    <nav aria-label="Stopka" class="-ml-1 flex flex-wrap gap-x-5 text-sm">
      <a href="/#kredyt" class="flink">Kalkulator</a>
      <a href="/poradnik/" class="flink">Poradnik</a>
      <a href="/#faq" class="flink">Pytania</a>
      <a href="/kontakt" class="flink">O serwisie i kontakt</a>
      <a href="/#regulamin" class="flink">Regulamin</a>
      <a href="/#prywatnosc" class="flink">Polityka prywatności</a>
    </nav>
    <p class="mt-3">${SITE.name} · kalkulator zwrotu prowizji metodą liniową co do dnia. Serwis nie jest powiązany z żadnym bankiem. To nie jest porada prawna.</p>
    <p class="mt-1">Nasz drugi serwis: <a href="${SITE.sister.url}" class="inline-flex min-h-[44px] items-center underline underline-offset-2 hover:text-slate-900">${SITE.sister.label}</a></p>
  </div>
</footer>`;
}

function head(m) {
  const url = SITE.origin + m.url;
  const ld = m.noindex ? [] : [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: m.breadcrumbs.map((b, i) => ({ '@type': 'ListItem', position: i + 1, name: b[0], item: SITE.origin + b[1] }))
    },
    m.type === 'article'
      ? {
          '@context': 'https://schema.org', '@type': 'Article', headline: m.h1, description: m.description, inLanguage: 'pl-PL',
          url, mainEntityOfPage: url, datePublished: m.datePublished || m.dateModified, dateModified: m.dateModified,
          author: { '@type': 'Organization', name: SITE.name, url: SITE.origin + '/' },
          publisher: { '@type': 'Organization', name: SITE.name, url: SITE.origin + '/', logo: { '@type': 'ImageObject', url: SITE.origin + '/icon-512.png' } },
          image: SITE.origin + '/og-image.png'
        }
      : { '@context': 'https://schema.org', '@type': m.type === 'contact' ? 'ContactPage' : 'CollectionPage', name: m.h1, description: m.description, inLanguage: 'pl-PL', url, dateModified: m.dateModified, isPartOf: { '@type': 'WebSite', name: SITE.name, url: SITE.origin + '/' } }
  ];
  return `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${SUBPAGE_CSP}">
<meta name="referrer" content="no-referrer">
<title>${esc(m.title)}</title>
<meta name="description" content="${esc(m.description)}">
<meta name="robots" content="${m.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large'}">
<meta name="theme-color" content="#047857">
${m.noindex ? '' : `<link rel="canonical" href="${url}">\n`}<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="stylesheet" href="/assets/site.css">
${m.noindex ? '' : `<meta property="og:type" content="${m.type === 'article' ? 'article' : 'website'}">
<meta property="og:locale" content="pl_PL">
<meta property="og:site_name" content="${SITE.name}">
<meta property="og:title" content="${esc(m.title)}">
<meta property="og:description" content="${esc(m.description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE.origin}/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Kalkulator zwrotu prowizji za wcześniejszą spłatę kredytu">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(m.title)}">
<meta name="twitter:description" content="${esc(m.description)}">
<meta name="twitter:image" content="${SITE.origin}/og-image.png">
`}${ld.map((x) => `<script type="application/ld+json">\n${JSON.stringify(x, null, 2)}\n</script>`).join('\n')}
</head>`;
}

function shell(m, body) {
  const crumbs = m.noindex ? '' : `<nav aria-label="Okruszki" class="text-sm text-slate-500"><ol class="flex flex-wrap items-center gap-x-2">${m.breadcrumbs.map((b, i) => i === m.breadcrumbs.length - 1
    ? `<li aria-current="page" class="text-slate-700">${esc(b[0])}</li>`
    : `<li><a href="${b[1]}" class="inline-flex min-h-[44px] items-center underline-offset-4 hover:text-slate-900 hover:underline">${esc(b[0])}</a></li><li aria-hidden="true">/</li>`).join('')}</ol></nav>`;
  const dates = m.noindex ? '' : `<p class="mt-4 text-sm text-slate-500">Ostatnia aktualizacja: <time datetime="${m.dateModified}">${datePL(m.dateModified)}</time>${m.lawAsOf ? ` · Stan prawny na: <time datetime="${m.lawAsOf}">${datePL(m.lawAsOf)}</time>` : ''}</p>`;
  return `${head(m)}
<body class="flex min-h-screen flex-col">
<a href="#tresc" class="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-3 focus:text-emerald-900 focus:shadow">Przejdź do treści</a>
<header class="border-b border-slate-100">
  <div class="wrap flex h-16 items-center justify-between">
    <a href="/" class="flex min-h-[44px] items-center gap-2 font-semibold tracking-tight text-slate-900" aria-label="${SITE.name} – strona główna">
      ${LOGO}
      <span>zwrotprowizjikredytu<span class="text-slate-500">.pl</span></span>
    </a>
    <nav aria-label="Główna" class="flex text-sm">
      <a href="/poradnik/" class="btn-ghost hidden sm:inline-flex">Poradnik</a>
      <a href="/#kredyt" class="btn-ghost">Kalkulator</a>
    </nav>
  </div>
</header>
<main id="tresc" class="wrap flex-1 py-8 sm:py-14">
  ${crumbs}
  <article>
    ${m.eyebrow ? `<p class="eyebrow mt-6">${esc(m.eyebrow)}</p>` : ''}
    <h1 class="${m.eyebrow ? 'mt-2' : 'mt-6'} text-3xl font-semibold leading-tight tracking-tight text-slate-900 sm:text-4xl">${esc(m.h1)}</h1>
    ${dates}
${body.trim()}
  </article>
</main>
${footerHtml()}
</body>
</html>
`;
}

export function parseSource(file) {
  const src = readFileSync(file, 'utf8');
  const m = /^<!--(\{[\s\S]*?\})-->\n/.exec(src);
  if (!m) throw new Error(`Brak metadanych JSON w ${file}`);
  const meta = JSON.parse(m[1]);
  const rel = path.relative(PAGES_DIR, file).split(path.sep).join('/');
  meta.rel = rel;
  meta.url = urlFor(rel);
  return { meta, body: src.slice(m[0].length) };
}

// Zwraca [{ rel, html, meta }] dla wszystkich podstron.
export function buildPages() {
  return listSources().map((f) => {
    const { meta, body } = parseSource(f);
    return { rel: meta.rel, meta, html: shell(meta, body) };
  });
}

export function sitemapXml(entries) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    entries.map((e) => `  <url>\n    <loc>${SITE.origin}${e.url}</loc>\n    <lastmod>${e.lastmod}</lastmod>\n  </url>\n`).join('') +
    '</urlset>\n';
}

// dateModified strony głównej – z JSON-LD w public/index.html (węzeł WebPage).
export function indexDateModified(html) {
  const m = /"@type": "WebPage",[\s\S]*?"dateModified": "(\d{4}-\d{2}-\d{2})"/.exec(html);
  if (!m) throw new Error('Brak dateModified (WebPage) w index.html');
  return m[1];
}

export function sitemapFor(indexHtml) {
  const pages = buildPages().filter((p) => !p.meta.noindex);
  return sitemapXml([{ url: '/', lastmod: indexDateModified(indexHtml) }, ...pages.map((p) => ({ url: p.meta.url, lastmod: p.meta.dateModified }))]);
}

// Statyczne wiersze tabeli stóp (z modułu obliczeń w index.html) – JavaScript i tak je przerysuje.
export const RATES_BODY_RE = /(<tbody id="rates-body">)([\s\S]*?)(<\/tbody>)/;
export function ratesRowsFor(indexHtml) {
  const C = loadCalc(indexHtml);
  const rates = C.buildRates([]).rates.slice().reverse();
  return rates.map((r) => `<tr class="border-b border-slate-200"><td class="py-1 pr-4">${C.formatDatePL(r.from)}</td><td class="py-1">${C.formatPercent(r.bp)}</td></tr>`).join('');
}
