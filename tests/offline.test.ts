import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { ApiError, practice } from '../src/api/client';
import { cacheable, cachedGet, setCacheOwner } from '../src/offline/cache';
import { checkHere, normal } from '../src/offline/answers';
import { isOffline, setOnline } from '../src/offline/net';
import { openTasks, practiceAnswer, practiceExercise, practiceTask, sendWaiting, waitingCount, waitingFor } from '../src/offline/tasks';
import { copies } from './stubs/offlineDb.mjs';
import { disk } from './stubs/kv.mjs';

const lost = async () => {
  throw new TypeError('Network request failed');
};
const word = { key: 'w:1', kind: 'word', label: 'Straße', translation: 'улица' } as never;
const task = (more = {}) => ({
  id: 5, goal: 2, kind: 'homework', done_items: 0, total_items: 2, complete: false, pct: 0,
  items: [{ key: 'w:1', good: 0, attempts: 0, done: false }, { key: 'w:2', good: 0, attempts: 0, done: false }], ...more,
}) as never;

beforeEach(async () => {
  copies.clear();
  disk.clear();
  setOnline(true);
  setCacheOwner(1);
  await openTasks(1);
});

test('хранятся уроки и свои задания, но не отчёты, речь и личное', () => {
  for (const p of ['/api/english/cefr/A1?block=0', '/api/english/words/7', '/api/languages/de/cefr/A1?page=1', '/api/languages/de/lookup?q=x',
    '/api/english/practice/pack', '/api/english/practice/tasks', '/api/english/practice/tasks/5', '/api/teacher/mine', '/api/english/verbs/be/conjugation']) assert.ok(cacheable(p), p);
  for (const p of ['/api/pilots/me', '/api/teacher/groups', '/api/english/asr/status', '/api/journal/days?days=366', '/api/library', '/api/english/warehouse/cards',
    '/api/english/practice/tasks/5/exercise?key=w', '/api/courses/partners?city=x']) assert.ok(!cacheable(p), p);
});

test('без сети отдаём копию, со связью — свежее; чужая копия не видна', async () => {
  const path = '/api/english/words/7';
  assert.equal(await cachedGet(path, 'ru', async () => 'старое'), 'старое');
  assert.equal(await cachedGet(path, 'ru', async () => 'новое'), 'новое');
  assert.equal(await cachedGet(path, 'ru', lost), 'новое');
  assert.ok(isOffline());
  let asked = 0;
  assert.equal(await cachedGet(path, 'ru', async () => String((asked += 1))), 'новое');       // сбой был только что: сервер не дёргаем
  assert.equal(asked, 0);
  await assert.rejects(cachedGet(path, 'de', lost));                                         // на другом языке копии нет
  setCacheOwner(2);
  await assert.rejects(cachedGet(path, 'ru', lost));
});

test('отказ сервера — это ответ: копией его не прячем', async () => {
  const path = '/api/english/practice/tasks/5';
  await cachedGet(path, 'ru', async () => 'задание');
  await assert.rejects(cachedGet(path, 'ru', async () => { throw new ApiError(404, 'нет'); }), /нет/);
  assert.ok(!isOffline());
  assert.equal(await cachedGet(path, 'ru', async () => { throw new ApiError(503, 'шлюз'); }), 'задание');
});

test('проверка на устройстве — как на сервере', () => {
  assert.equal(normal(' It’s  FINE! '), "it's fine");
  assert.deepEqual(checkHere(word, { text: 'strasse' })?.map((p) => p.ok), [true]);
  assert.deepEqual(checkHere(word, { text: 'Strase' })?.map((p) => p.ok), [false]);
  const verb = { key: 'v', kind: 'verb', label: 'get', translation: '', v2: 'got', v3: 'got/gotten' };
  assert.deepEqual(checkHere(verb, { v2: 'got', v3: 'gotten' })?.map((p) => p.ok), [true, true]);
  assert.equal(checkHere({ ...verb, kind: 'lesson' }, {}), null);
  assert.equal(checkHere({ key: 'w', kind: 'word', label: '', translation: 'дом', exam: true }, { text: 'x' }), null);
});

test('ответы без сети: копятся, переживают перезапуск, уходят по порядку и один раз', async () => {
  practice.practiceAnswer = lost;
  practice.practicePack = async () => ({ tasks: [] });
  const first = await practiceAnswer(task(), word, { text: 'Straße' });
  assert.deepEqual([first.kept, first.counted, first.good, first.done, waitingCount()], [true, true, 1, false, 1]);
  await practiceAnswer(task(), word, { text: 'мимо' });
  practice.practiceTask = async () => task();
  assert.deepEqual((await practiceTask(5) as never as { items: Array<{ attempts: number; good: number }> }).items[0], { key: 'w:1', good: 1, attempts: 2, done: false });

  await openTasks(1);                                                                       // приложение закрыли и открыли
  assert.equal(waitingFor(5), 2);
  const sent: unknown[][] = [];
  practice.practiceAnswer = async (...a: unknown[]) => void sent.push(a);
  setOnline(true);
  const [n, same] = await Promise.all([sendWaiting(), sendWaiting()]);
  assert.deepEqual([n, same, waitingCount(), sent.length], [2, 2, 0, 2]);
  assert.deepEqual(sent.map((a) => (a[2] as { text: string }).text), ['Straße', 'мимо']);
  const extra = sent[0][3] as { event_id: string; done_at: string; day: string };
  assert.match(extra.event_id, /^[\w.:-]{8,60}$/);
  assert.match(extra.day, /^\d{4}-\d\d-\d\d$/);
  assert.notEqual(extra.event_id, (sent[1][3] as { event_id: string }).event_id);
});

test('пункт удалили — ответ не держит очередь; вход устарел — ждём', async () => {
  practice.practiceAnswer = lost;
  practice.practicePack = async () => ({ tasks: [] });
  await practiceAnswer(task(), word, { text: 'a' });
  await practiceAnswer(task(), word, { text: 'b' });
  practice.practiceAnswer = async () => { throw new ApiError(401, 'вход'); };
  setOnline(true);
  await sendWaiting();
  assert.equal(waitingCount(), 2);
  practice.practiceAnswer = async () => { throw new ApiError(404, 'нет'); };
  await sendWaiting();
  assert.equal(waitingCount(), 0);
});

test('срез без сети: ответ принят один раз, вердикта нет; чужая очередь не смешивается', async () => {
  practice.practiceAnswer = lost;
  const exam = task({ kind: 'check', goal: 1 });
  const r = await practiceAnswer(exam, { key: 'w:1', kind: 'word', label: '', translation: 'улица', exam: true } as never, { text: 'x' });
  assert.deepEqual([r.done, r.counted, r.parts], [true, false, []]);
  await openTasks(2);
  assert.equal(waitingCount(), 0);
  await openTasks(1);
  assert.equal(waitingCount(), 1);
});

test('упражнение без сети берётся из общей копии заданий', async () => {
  practice.practiceExercise = lost;
  practice.practicePack = async () => ({ tasks: [{ ...(task() as object), exercises: [word] }] });
  assert.equal((await practiceExercise(5, 'w:1')).translation, 'улица');
  practice.practiceTask = lost;
  assert.equal((await practiceTask(5)).id, 5);
  await assert.rejects(practiceExercise(5, 'w:9'));
});
