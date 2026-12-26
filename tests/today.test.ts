import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ItemProgress } from '../src/curriculum/progress';
import { dayLevel, yearGrid, DAY_MS, dayOf, dueAt, dueKeys, lastWeek, mergeDays, reviewExample, streak } from '../src/curriculum/today';
import { UI_DICTIONARIES } from '../src/i18n/uiDictionaries';
import { sortedKeys, translatePhrase } from '../src/i18n/translate';

const NOW = new Date(2026, 11, 26, 15).getTime();
const ago = (days: number) => NOW - days * DAY_MS;
const ex = (last: number, attempts: number, at: number, manual?: 'known' | 'review') => ({ best: last, last, attempts, at, manual });
const card = (e: ReturnType<typeof ex>[], more: Partial<ItemProgress> = {}): ItemProgress =>
  ({ examples: Object.fromEntries(e.map((x, i) => [i, x])), at: Math.max(0, ...e.map((x) => x.at)), ...more });

test('карточка возвращается через 1, 3, 7, 21 и 60 дней', () => {
  [1, 3, 7, 21, 60, 60].forEach((days, i) => {
    assert.equal(dueAt(card([ex(90, i + 1, ago(10))])), ago(10) + days * DAY_MS);
  });
});

test('ошибка возвращает сразу, удачный повтор любого примера откладывает всю карточку', () => {
  assert.equal(dueAt(card([ex(95, 2, ago(9)), ex(40, 1, ago(1))])), 0);
  assert.equal(dueAt(card([ex(95, 2, ago(9)), ex(85, 3, ago(0))])), ago(0) + 7 * DAY_MS);
  assert.equal(dueAt(card([ex(95, 2, ago(9), 'review')])), 0);
  assert.equal(dueAt(card([ex(40, 1, ago(9), 'known')])), ago(9) + DAY_MS);
});

test('повторение начинается с примера, где была ошибка', () => {
  assert.equal(reviewExample(card([ex(90, 1, 1), ex(30, 1, 2)])), 1);
  assert.equal(reviewExample(card([ex(90, 1, 1), ex(95, 1, 2)])), 0);
  assert.equal(reviewExample(undefined), 0);
  const spoken = card([ex(90, 1, ago(5))], { at: ago(0), wordBest: 95 });
  assert.equal(dueAt(spoken), ago(0) + DAY_MS);                          // произнёс само слово — повторил
});

test('«Знаю» и «Не знаю» ученика уважаются', () => {
  assert.equal(dueAt(card([], { known: true, at: ago(90) })), null);
  assert.equal(dueAt(card([ex(40, 1, ago(5))], { known: true, at: ago(4) })), null);     // отметил после ошибки
  assert.equal(dueAt(card([ex(40, 1, ago(2))], { known: true, at: ago(2) + 1 })), null);
  assert.equal(dueAt(card([], { sortUnknown: true, at: ago(0) })), 0);
  assert.equal(dueAt(card([])), null);
});

test('на повторение попадают карточки только своего языка, без ключей тренажёров', () => {
  const late = card([ex(90, 1, ago(5))]);
  const store = {
    'w:1': late, 'v:go': card([ex(30, 1, ago(1))]), 'w:2': card([ex(90, 1, ago(0))]),
    'de:w:haus': late, 'de:g:de:1': late, 'de:d:abc': late, 'de:v:x': late, 'de:s:x': late, 'en:d:abc': late,
  };
  assert.deepEqual(dueKeys(store, 'en', NOW), ['v:go', 'w:1']);           // сначала ошибка
  assert.deepEqual(dueKeys(store, 'de', NOW).sort(), ['de:g:de:1', 'de:w:haus']);
  assert.deepEqual(dueKeys(store, 'fr', NOW), []);
});

test('серия не сгорает, пока сегодня не кончилось', () => {
  const days = { '2026-12-25': 3, '2026-12-24': 1, '2026-12-22': 9 };
  assert.equal(streak(days, '2026-12-26'), 2);
  assert.equal(streak({ ...days, '2026-12-26': 1 }, '2026-12-26'), 3);
  assert.equal(streak(days, '2026-12-27'), 0);
  assert.equal(streak({ '2026-12-31': 1, '2027-01-01': 1 }, '2027-01-01'), 2);
});

test('неделя заканчивается сегодня, дни разных устройств не складываются', () => {
  const week = lastWeek({ '2026-12-26': 4 }, dayOf(NOW));
  assert.deepEqual([week.length, week[0].day, week[6]], [7, '2026-12-20', { day: '2026-12-26', count: 4 }]);
  assert.deepEqual(mergeDays({ a: 5, b: 1 }, { a: 3, c: 2 }), { a: 5, b: 1, c: 2 });
});

test('календарь: год неделями с понедельника, будущие дни пустые', () => {
  for (const today of ['2026-12-26', '2026-12-27', '2026-12-28', '2028-02-29', '2026-03-30']) {
    const weeks = yearGrid({ [today]: 4 }, today);
    const flat = weeks.flat();
    const real = flat.filter((d) => d !== null);
    assert.ok(weeks.length === 53 || weeks.length === 54);
    assert.equal(new Date(real[0]!.day + 'T12:00:00').getDay(), 1);
    assert.deepEqual(real.at(-1), { day: today, count: 4 });
    assert.ok(real.length >= 365 && real.length <= 371);
    assert.equal(new Set(real.map((d) => d!.day)).size, real.length);       // переход на летнее время дней не теряет и не двоит
    assert.ok(flat.slice(flat.indexOf(null) === -1 ? flat.length : flat.indexOf(null)).every((d) => d === null));
  }
  assert.deepEqual([0, 1, 2, 3, 5, 6, 10, 11].map(dayLevel), [0, 1, 1, 2, 2, 3, 3, 4]);
});

test('подписи «Сегодня» переведены', () => {
  const phrases = ['Сегодня', '🔥 Дней подряд: 3', '🎯 Цель на сегодня', '🎯 Цель на сегодня выполнена', 'Заданий: 3 / 10',
    '🔁 Повторить сегодня', 'Собираем карточки…', 'Карточек: 5 · house, tree…', '▶ Повторить: 5', '🛤️ Продолжить путь',
    '🧺 Задания: 2', 'Повторение', 'Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб',
    'Всё повторено. Новые карточки вернутся сюда через 1, 3, 7, 21 и 60 дней.',
    '📅 Календарь активности ›', 'Календарь активности', 'Дней подряд', 'Активных дней', 'Заданий за год', 'Меньше', 'Больше',
    'В этот день занятий не было.', 'Считаются занятия в приложении, в программе и на сайте. Нажмите на день, чтобы увидеть число заданий.'];
  for (const [lang, dict] of Object.entries(UI_DICTIONARIES)) {
    const keys = sortedKeys(dict);
    for (const p of phrases) {
      const out = translatePhrase(p, dict, keys);
      if (lang === 'uk') assert.doesNotMatch(out, /[ыэъё]/i, `uk: ${p} → ${out}`);
      else assert.doesNotMatch(out, /[а-яё]/i, `${lang}: ${p} → ${out}`);
    }
  }
});
