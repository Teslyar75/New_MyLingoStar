import assert from 'node:assert/strict';
import { test } from 'node:test';

import { canRecognize, NO_MODEL, statusFor } from '../src/api/asrLang';
import { UI_DICTIONARIES } from '../src/i18n/uiDictionaries';

test('слушаем все пять языков изучения, чужой язык книги — нет', () => {
  for (const lang of ['en', 'de', 'es', 'fr', 'it']) assert.ok(canRecognize(lang));
  for (const lang of ['uk', 'und', '']) assert.ok(!canRecognize(lang));
});

test('старый сервер не выдаёт английскую модель за немецкую', () => {
  assert.equal(statusFor('de', { ok: true, lang: 'de' }).ok, true);
  assert.deepEqual(statusFor('de', { ok: true }), { ok: false, lang: 'de', reason: NO_MODEL });
  assert.equal(statusFor('de', { ok: false, lang: 'de', reason: 'vosk model not found' }).reason, 'vosk model not found');
  assert.equal(statusFor('en', { ok: true }).ok, true);
});

test('пояснение про модель переведено', () => {
  for (const [lang, dict] of Object.entries(UI_DICTIONARIES)) {
    assert.ok(dict['На сервере пока нет модели речи для этого языка. Можно слушать озвучку и повторять фразу самостоятельно.'], lang);
  }
});
