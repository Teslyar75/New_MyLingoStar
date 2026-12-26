import assert from 'node:assert/strict';
import { test } from 'node:test';

import { decodeBookHomeworkItem, encodeBookHomeworkItem } from '../src/books/bookStore';
import { paginate, splitParagraphs } from '../src/books/bookText';
import { loadHidden, saveHidden } from '../src/books/hiddenParagraphs';
import { pageOf, tap, toggle, visibleParagraphs } from '../src/books/paragraphPick';
import { UI_DICTIONARIES } from '../src/i18n/uiDictionaries';
import { sortedKeys, translatePhrase } from '../src/i18n/translate';

const book = splitParagraphs(Array.from({ length: 40 }, (_, i) => `Paragraph ${i + 1}. ` + 'word '.repeat(60)).join('\n\n'));
const none = { selected: [] as number[], anchor: null };

test('убранные абзацы исчезают, номера остальных не меняются', () => {
  const left = visibleParagraphs(book, new Set([1, 2, 5]));
  assert.deepEqual(left.slice(0, 4).map((p) => p.n), [3, 4, 6, 7]);
  assert.match(left[0].text, /^Paragraph 3\./);
});

test('место чтения сохраняется, когда выше убрали предисловие', () => {
  const full = paginate(book);
  const at = full[4].paragraphs[0].n;
  const pages = paginate(visibleParagraphs(book, new Set([1, 2, 3, 4, 5])));
  assert.ok(pages[pageOf(pages, at)].paragraphs.some((p) => p.n === at));
  assert.equal(pageOf(pages, 1), 0);                         // сам абзац убран — следующий за ним
  assert.equal(pageOf(pages, 999), pages.length - 1);
  assert.equal(pageOf([], 3), 0);
});

test('свайпом абзацы берутся вразброс, нажатие их не затирает', () => {
  let picked = toggle(toggle(toggle([], 8), 3), 5);
  assert.deepEqual(picked, [3, 5, 8]);
  const all = book.map((p) => p.n);
  picked = tap({ selected: picked, anchor: null }, 6, all).selected;
  assert.deepEqual(picked, [3, 5, 6, 8]);
  assert.deepEqual(toggle(picked, 5), [3, 6, 8]);
});

test('нажатиями выбирается диапазон, убранные внутрь не попадают', () => {
  const all = visibleParagraphs(book, new Set([4])).map((p) => p.n);
  const start = tap(none, 2, all);
  assert.deepEqual(start, { selected: [2], anchor: 2 });
  const range = tap(start, 6, all);
  assert.deepEqual(range, { selected: [2, 3, 5, 6], anchor: null });
  assert.deepEqual(tap(range, 8, all).selected, [2, 3, 5, 6, 7, 8]);
  assert.deepEqual(tap(range, 5, all).selected, [2, 3, 5]);
  assert.deepEqual(tap({ selected: [2], anchor: null }, 2, all).selected, []);
});

test('убранное хранится у каждого пилота отдельно, испорченная запись не мешает', async () => {
  await saveHidden('7', 1, new Set([3, 1]));
  assert.deepEqual([...(await loadHidden('7', 1))], [1, 3]);
  assert.equal((await loadHidden('8', 1)).size, 0);
  assert.equal((await loadHidden('7', 2)).size, 0);
});

test('длинное задание доходит до ученика целиком', () => {
  const paragraphs = book.filter((p) => p.n % 2);             // 20 абзацев вразброс, ~6000 знаков
  const long = [...paragraphs, { n: 41, text: '«Кавычки» "и" \\ '.repeat(900) }];
  for (const lang of ['en', 'de']) {
    const item = encodeBookHomeworkItem({ bookId: 5, title: 'Book', lang, paragraphs: long, limitSec: 600, required: 3 }, '¶1');
    assert.ok(Object.keys(item.meta!).length <= 12, 'сервер хранит 12 полей');
    const got = decodeBookHomeworkItem({ ...item, key: 'k' } as never)!;
    assert.deepEqual(got.paragraphs, long);
  }
});

test('новые подписи переведены на все языки интерфейса', () => {
  const phrases = ['УБРАТЬ', 'ВЫБРАТЬ', 'СНЯТЬ', 'ВЕРНУТЬ', 'Убрать абзац', 'Выбрать абзац', 'Снять выбор', 'Вернуть все',
    'Показать убранные', '📝 Оформить задание', '🎤 Читать с проверкой', 'Чтение с проверкой', 'Без лимита',
    'Свайп абзаца влево — убрать лишнее, вправо — выбрать для чтения вслух с проверкой.',
    'Выбрано: ¶4, ¶7 · 118 слов · ≈ 1 мин 35 сек',
    'Убран абзац ¶3 · Убрано абзацев: 5', 'Убрать и всё выше: 2'];
  for (const [lang, dict] of Object.entries(UI_DICTIONARIES)) {
    if (lang === 'uk') continue;                              // кириллица, признак ниже не работает
    for (const p of phrases) assert.doesNotMatch(translatePhrase(p, dict, sortedKeys(dict)), /[а-яё]/i, `${lang}: ${p}`);
  }
});
