import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalRedirect, onRequest, MOVED } from '../functions/_middleware.js';

test('www -> 301 na domenę bez www, z zachowaniem ścieżki i parametrów', async () => {
  assert.equal(canonicalRedirect('https://www.zwrotprowizjikredytu.pl/poradnik/?a=1'), 'https://zwrotprowizjikredytu.pl/poradnik/?a=1');
  assert.equal(canonicalRedirect('http://www.zwrotprowizjikredytu.pl/'), 'https://zwrotprowizjikredytu.pl/');
  const res = await onRequest({ request: new Request('https://www.zwrotprowizjikredytu.pl/kontakt'), next: () => assert.fail('nie powinno przejść dalej') });
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('location'), 'https://zwrotprowizjikredytu.pl/kontakt');
});
test('domena kanoniczna i /api/verify przechodzą bez zmian', async () => {
  assert.equal(canonicalRedirect('https://zwrotprowizjikredytu.pl/api/verify?ping=1'), null);
  assert.equal(canonicalRedirect('https://projekt.pages.dev/'), null);
  const res = await onRequest({ request: new Request('https://zwrotprowizjikredytu.pl/'), next: () => new Response('ok') });
  assert.equal(await res.text(), 'ok');
});
test('przeniesione strony: 301 ze starych adresów (także z / i .html oraz z www)', async () => {
  for (const [from, to] of Object.entries(MOVED)) {
    for (const v of [from, from + '/', from + '.html']) {
      assert.equal(canonicalRedirect('https://zwrotprowizjikredytu.pl' + v + '?x=1'), 'https://zwrotprowizjikredytu.pl' + to + '?x=1');
    }
    const res = await onRequest({ request: new Request('https://www.zwrotprowizjikredytu.pl' + from), next: () => assert.fail() });
    assert.equal(res.status, 301);
    assert.equal(res.headers.get('location'), 'https://zwrotprowizjikredytu.pl' + to);
  }
  assert.equal(canonicalRedirect('https://zwrotprowizjikredytu.pl/poradnik/'), null);
  assert.equal(canonicalRedirect('https://zwrotprowizjikredytu.pl/poradnik/bank-odmowil-zwrotu-prowizji'), null);
});
