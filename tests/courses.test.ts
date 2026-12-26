import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cleanCity, coursesUrl, safeUrl } from '../src/courses/maps';
import { UI_DICTIONARIES } from '../src/i18n/uiDictionaries';

const query = (url: string) => new URL(url).searchParams.get('query');

test('поиск в Картах: язык изучения, язык интерфейса и город, больше ничего', () => {
  const url = coursesUrl('de', 'ru', '  Одесса ');
  assert.equal(new URL(url).origin + new URL(url).pathname, 'https://www.google.com/maps/search/');
  assert.deepEqual([...new URL(url).searchParams.keys()], ['api', 'query']);
  assert.equal(query(url), 'курсы немецкого языка Одесса');
  assert.equal(query(coursesUrl('en', 'uk', 'Львів')), 'курси англійської мови Львів');
  assert.equal(query(coursesUrl('it', 'de', '')), 'Italienischkurse');
  assert.equal(query(coursesUrl('en', 'en', 'A&B #1')), 'English language courses A&B #1');
});

test('город чистится, ссылка партнёра открывается только обычная', () => {
  assert.equal(cleanCity('  Нью   Йорк '), 'Нью Йорк');
  assert.equal(cleanCity('x'.repeat(200)).length, 80);
  assert.equal(safeUrl('https://school.example/en'), 'https://school.example/en');
  for (const bad of ['', 'javascript:alert(1)', 'intent://x', 'https://', 'school.example']) assert.equal(safeUrl(bad), '');
});

test('подписи «Курсов рядом» переведены', () => {
  for (const [lang, dict] of Object.entries(UI_DICTIONARIES)) {
    for (const key of ['🎓 Курсы рядом', 'Город', 'Город (по желанию)', 'Партнёр', '🔎 Найти в Google Картах', 'Google получит только язык и город.']) {
      assert.ok(dict[key], `${lang}: ${key}`);
    }
  }
});
