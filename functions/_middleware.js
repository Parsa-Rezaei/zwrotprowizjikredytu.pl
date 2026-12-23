// Jedna kanoniczna domena: https://zwrotprowizjikredytu.pl (bez www) + stałe przekierowania 301 po zmianie adresów stron.
const CANONICAL_HOST = 'zwrotprowizjikredytu.pl';

// Stary adres -> nowy adres (strony przeniesione na wyższy poziom, żeby żaden adres nie zniknął).
export const MOVED = {
  '/poradnik/wzor-reklamacji-zwrot-prowizji': '/wzor-reklamacji-zwrot-prowizji',
  '/poradnik/zwrot-prowizji-kredyt-hipoteczny': '/zwrot-prowizji-kredyt-hipoteczny'
};

export function canonicalRedirect(requestUrl) {
  const url = new URL(requestUrl);
  let changed = false;
  if (url.hostname === 'www.' + CANONICAL_HOST) { url.hostname = CANONICAL_HOST; changed = true; }
  const key = url.pathname.replace(/\.html$/, '').replace(/\/+$/, '');
  if (Object.prototype.hasOwnProperty.call(MOVED, key)) { url.pathname = MOVED[key]; changed = true; }
  if (!changed) return null;
  url.protocol = 'https:';
  url.port = '';
  return url.toString();
}

export async function onRequest(context) {
  const target = canonicalRedirect(context.request.url);
  if (target) return Response.redirect(target, 301);
  return context.next();
}
