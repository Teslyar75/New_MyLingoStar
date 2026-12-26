import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { asrCheck, asrStatus } from '../src/api/client';
import { STUDY_LANGUAGES } from '../src/curriculum/languageStore';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function answer(body: unknown) {
  const calls: Array<{ url: string; body: unknown }> = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), body: init?.body });
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  return calls;
}

test('модель спрашивается для своего языка, старый сервер не выдаёт английскую за немецкую', async () => {
  const calls = answer({ ok: true, lang: 'de' });
  assert.equal((await asrStatus('de')).ok, true);
  assert.match(calls[0].url, /asr\/status\?lang=de$/);
  answer({ ok: true });
  assert.equal((await asrStatus('de')).ok, false);
  assert.equal((await asrStatus()).ok, true);
});

test('запись уходит с языком', async () => {
  const calls = answer({ ok: true, transcript: '', alternatives: [], score: 0, marks: [] });
  await asrCheck({ file: new Blob(['x']), mode: 'word', expected: 'für', lang: 'de' });
  await asrCheck({ file: new Blob(['x']), mode: 'word', expected: 'for' });
  assert.deepEqual(calls.map((c) => (c.body as FormData).get('lang')), ['de', 'en']);
});

test('речь проверяется на всех языках изучения', () => {
  for (const l of STUDY_LANGUAGES) assert.equal(l.asrCode, l.code);
});
