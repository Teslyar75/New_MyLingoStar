import assert from 'node:assert/strict';
import { test } from 'node:test';

import { UI_DICTIONARIES } from '../src/i18n/uiDictionaries';
import { isFocusMode, setFocusMode, verticalSwipe } from '../src/ui/focusMode';

test('свайп: вверх, вниз, короткое и наклонное движение', () => {
  assert.equal(verticalSwipe(4, -60), 'up');
  assert.equal(verticalSwipe(-10, 60), 'down');
  assert.equal(verticalSwipe(0, -20), null);
  assert.equal(verticalSwipe(70, -60), null, 'горизонтальный жест слов и абзацев не перехватываем');
});

test('режим общий и начинается с шапкой', () => {
  assert.equal(isFocusMode(), false);
  setFocusMode(true);
  assert.equal(isFocusMode(), true);
  setFocusMode(false);
  assert.equal(isFocusMode(), false);
});

test('подписи полоски переведены на все языки', () => {
  for (const [lang, words] of Object.entries(UI_DICTIONARIES)) {
    for (const key of ['Скрыть шапку и меню', 'Показать шапку и меню']) assert.ok(words[key], lang + ': ' + key);
  }
});
