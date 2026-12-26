import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

import { exportProgress, loadProgress } from '../src/curriculum/progress';
import { loadSortMarks } from '../src/curriculum/sortMarks';
import { startPathSync, worthRetry } from '../src/integration/pathSync';
// @ts-ignore — заглушки на JavaScript
import { ApiError, server } from './stubs/client.mjs';
// @ts-ignore
import { disk } from './stubs/kv.mjs';

const item = (best: number, at: number) => ({ examples: { 0: { best, last: best, attempts: 1, at } }, at });

async function pilot(id: number, progress: object) {
  disk.set(`mylingo.progress.${id}`, JSON.stringify(progress));
  await loadProgress(id);
  await loadSortMarks(id);
}

/** Дать отработать таймерам и всем обещаниям между ними. */
async function pass(ms: number) {
  mock.timers.tick(ms);
  for (let i = 0; i < 30; i += 1) await Promise.resolve();
}

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  disk.clear();
  server.calls.length = 0;
  server.reply = async () => ({});
});

test('накопленное на телефоне уходит на сервер, сделанное в программе приходит', async () => {
  await pilot(7, { 'w:case': item(85, 100), 'w:time': item(60, 100) });
  server.reply = async () => ({ progress: { 'w:time': item(90, 200), 'w:home': item(95, 200) }, marks: {} });
  const sync = startPathSync(7, { retry: true });
  await pass(0);
  assert.equal(server.calls.length, 1);
  assert.equal(server.calls[0].path, '/api/integration/path');
  assert.equal(server.calls[0].body.full, true);
  assert.deepEqual(Object.keys(server.calls[0].body.progress).sort(), ['w:case', 'w:time']);
  const now = exportProgress();
  assert.equal(now['w:case'].examples[0].best, 85);      // своё цело
  assert.equal(now['w:time'].examples[0].best, 90);      // лучшая оценка из программы
  assert.equal(now['w:home'].examples[0].best, 95);      // новое слово
  await pass(5000);
  assert.equal(server.calls.length, 1, 'ответ сервера не уходит обратно');
  sync.stop();
});

test('меньшая оценка с сервера не портит лучшую на телефоне', async () => {
  await pilot(8, { 'w:case': item(92, 100) });
  server.reply = async () => ({ progress: { 'w:case': item(40, 300) }, marks: {} });
  const sync = startPathSync(8, { retry: true });
  await pass(0);
  assert.equal(exportProgress()['w:case'].examples[0].best, 92);
  sync.stop();
});

test('без сети прогресс цел, повтор уходит сам и всё реже', async () => {
  await pilot(9, { 'w:case': item(85, 100) });
  server.reply = async () => { throw new TypeError('Network request failed'); };
  const sync = startPathSync(9, { retry: true });
  await pass(0);
  assert.equal(server.calls.length, 1);
  await pass(15_000); await pass(0);
  assert.equal(server.calls.length, 2);
  await pass(15_000); await pass(0);
  assert.equal(server.calls.length, 2, 'вторая пауза длиннее первой');
  server.reply = async () => ({ progress: {}, marks: {} });
  await pass(45_000); await pass(0);
  assert.equal(server.calls.length, 3);
  assert.equal(server.calls[2].body.progress['w:case'].examples[0].best, 85);
  await pass(600_000);
  assert.equal(server.calls.length, 3, 'после удачи повторов нет');
  sync.stop();
});

test('встроенный модуль сам не повторяет, а отказ сервера не повторяет никто', async () => {
  await pilot(10, { 'w:case': item(85, 100) });
  server.reply = async () => { throw new TypeError('Network request failed'); };
  const embedded = startPathSync(10);
  await pass(0); await pass(600_000);
  assert.equal(server.calls.length, 1);
  embedded.stop();
  server.calls.length = 0;
  server.reply = async () => { throw new ApiError(404, 'старый сервер'); };
  const phone = startPathSync(10, { retry: true });
  await pass(0); await pass(600_000);
  assert.equal(server.calls.length, 1);
  phone.stop();
  assert.deepEqual([401, 404, 413, 429, 500, 503].map((s) => worthRetry(new ApiError(s, ''))),
    [false, false, false, true, true, true]);
});

test('после выхода и при смене пилота чужой прогресс не отправляется', async () => {
  await pilot(11, { 'w:case': item(85, 100) });
  server.reply = async () => { throw new TypeError('Network request failed'); };
  const first = startPathSync(11, { retry: true });
  await pass(0);
  first.stop();
  server.calls.length = 0;
  await pass(600_000);
  assert.equal(server.calls.length, 0);
  const early = startPathSync(12, { retry: true });       // на экране ещё прогресс пилота 11
  await pass(0); await pass(1000);
  assert.equal(server.calls.length, 0);
  early.stop();
});
