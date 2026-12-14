// Jedna kanoniczna domena: https://zwrotprowizjikredytu.pl (bez www).
// www.zwrotprowizjikredytu.pl -> 301 na ten sam adres bez www. Pozostałe żądania przechodzą bez zmian.
const CANONICAL_HOST = 'zwrotprowizjikredytu.pl';

export function canonicalRedirect(requestUrl) {
  const url = new URL(requestUrl);
  if (url.hostname !== 'www.' + CANONICAL_HOST) return null;
  url.hostname = CANONICAL_HOST;
  url.protocol = 'https:';
  url.port = '';
  return url.toString();
}

export async function onRequest(context) {
  const target = canonicalRedirect(context.request.url);
  if (target) return Response.redirect(target, 301);
  return context.next();
}
