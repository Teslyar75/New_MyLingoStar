import assert from 'node:assert/strict';
import { test } from 'node:test';

import { UI_DICTIONARIES } from '../src/i18n/uiDictionaries';
import { parseDay, cleanNote, itemsByDifficulty, KIND_LABELS, nextOpen, reasonOf, reportOfTask, STATE_LABELS, studentsByNeed } from '../src/teacher/report';
import type { ReportStudent } from '../src/teacher/report';

const row = (name: string, state: ReportStudent['state'], pct: number, result: number | null = null): ReportStudent => ({
  id: name.length, name, task_id: 1, state, late: false, pct, done_items: 0, total_items: 2, attempts: 1, result, items: {},
});

test('в отчёте выше те, кому нужна помощь', () => {
  const names = studentsByNeed([row('Готов', 'accepted', 100), row('Половина', 'progress', 50), row('Не начал', 'new', 0), row('Сдал', 'done', 100)]).map((x) => x.name);
  assert.deepEqual(names, ['Не начал', 'Половина', 'Готов', 'Сдал']);
  // в срезе смотрим на результат, а не на число ответов
  assert.deepEqual(studentsByNeed([row('А', 'done', 100, 90), row('Б', 'done', 100, 40)]).map((x) => x.name), ['Б', 'А']);
});

test('трудные пункты выше', () => {
  const item = (key: string, passed: number, misses: number) => ({ key, type: 'word', label: key, detail: '', tried: 3, passed, misses });
  assert.deepEqual(itemsByDifficulty([item('легко', 3, 0), item('ошибки', 1, 5), item('трудно', 1, 9)]).map((i) => i.key), ['трудно', 'ошибки', 'легко']);
});

test('личное задание показывается тем же отчётом', () => {
  const r = reportOfTask({
    id: 7, title: 'Дом', note: '', goal: 2, deadline: '', state: 'progress', late: false, pct: 50, done_items: 1, total_items: 2,
    student: { id: 3, name: 'Аня' },
    items: [
      { key: 'w:1', type: 'word', label: 'house', good: 2, attempts: 3, done: true, misses: 1 },
      { key: 'w:2', type: 'word', label: 'tree', good: 0, attempts: 0, done: false },
    ],
  });
  assert.deepEqual([r.kind, r.average, r.students[0].attempts, r.students[0].items['w:1'].passed], ['homework', null, 3, true]);
  assert.deepEqual(r.items.map((i) => [i.tried, i.passed]), [[1, 1], [0, 0]]);
});

test('следующий пункт: по кругу, книги и сделанное пропускаются', () => {
  const items = [{ done: true }, { done: false, skip: true }, { done: false }, { done: false }];
  assert.equal(nextOpen(items, -1), 2);
  assert.equal(nextOpen(items, 2), 3);
  assert.equal(nextOpen(items, 3), 2);
  assert.equal(nextOpen([{ done: true }, { done: false, skip: true }], 0), -1);
  assert.equal(nextOpen([], -1), -1);
});

test('срок понимается как в программе', () => {
  const now = new Date(2026, 11, 26, 15);
  assert.deepEqual(['', ' 31.12.2026 ', '31.12', '1.2', '5.1.27', '2026-12-31', '26.12'].map((x) => parseDay(x, now)),
    ['', '2026-12-31', '2026-12-31', '2027-02-01', '2027-01-05', '2026-12-31', '2026-12-26']);
  for (const bad of ['31.02.2027', 'завтра', '32.1', '1.13', '31/12']) assert.equal(parseDay(bad, now), null, bad);
});

test('метка урока в примечании не видна, причины понятны и переведены', () => {
  assert.equal(cleanNote('[MLS:A1-L1] Повтори к среде'), 'Повтори к среде');
  assert.equal(reasonOf({ code: 'bad_code', status: 404 }), 'Группы с таким кодом нет. Проверьте код.');
  const reasons = [reasonOf({ code: 'note_required' }), reasonOf({ code: 'not_done' }), reasonOf({ code: 'own_group' }), reasonOf({ code: 'guest' }), reasonOf({ status: 500 }), reasonOf(new TypeError('x'))];
  for (const [lang, dict] of Object.entries(UI_DICTIONARIES)) {
    for (const k of [...Object.values(STATE_LABELS), ...Object.values(KIND_LABELS), ...reasons]) assert.ok(dict[k], `${lang}: ${k}`);
  }
});
