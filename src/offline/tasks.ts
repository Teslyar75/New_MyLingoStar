/**
 * Свои задания без сети: сервер заранее отдаёт их вместе с упражнениями (`/practice/pack`),
 * ответы копятся на устройстве и уходят, когда появится связь.
 */
import * as client from '../api/client';
import type { PracticeAnswer, PracticeExercise, PracticeTask } from '../api/client';
import { dayOf } from '../curriculum/today';
import { kvGet, kvSet } from '../storage/kv';
import { checkHere, withWaiting } from './answers';
import type { OfflineExercise, Waiting } from './answers';
import { isNetworkError } from './cache';
import { isOffline, justFailed, setOnline } from './net';

type PackTask = PracticeTask & { exercises?: OfflineExercise[] };
export type Kept = PracticeAnswer & { kept?: boolean };

let owner = 'guest';
let queue: Waiting[] = [];
let ready: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();
const queueKey = (who = owner) => 'mylingo.answers.' + who;
const changed = () => listeners.forEach((l) => l());
const save = () => kvSet(queueKey(), JSON.stringify(queue));

export const waitingCount = () => queue.length;
export const waitingFor = (taskId: number) => queue.filter((w) => w.task === taskId).length;
export function subscribeWaiting(cb: () => void): () => void {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

/** Очередь у каждого пилота своя: чужие ответы под своим именем не уходят. */
export function openTasks(pilotId: number | string | null | undefined): Promise<void> {
  const who = pilotId ? String(pilotId) : 'guest';
  owner = who;
  queue = [];
  ready = kvGet(queueKey(who)).then((raw) => {
    if (owner !== who) return;
    try {
      queue = raw ? (JSON.parse(raw) as Waiting[]) : [];
    } catch {
      queue = [];
    }
    changed();
  });
  return ready;
}

const pack = async (): Promise<PackTask[]> => (await client.practicePack()).tasks as PackTask[];

let packed = 0;
/** Обновить копию заданий с упражнениями — не чаще раза в минуту. */
export async function keepTasks(force = false): Promise<void> {
  if (isOffline() || (!force && Date.now() - packed < 60_000)) return;
  packed = Date.now();
  await pack().catch(() => undefined);
}

export async function practiceTasks(): Promise<{ tasks: PracticeTask[] }> {
  await ready;
  const { tasks } = await client.practiceTasks();
  return { tasks: tasks.map((t) => withWaiting(t, queue)) };
}

export async function practiceTask(id: number): Promise<PracticeTask> {
  await ready;
  let task: PracticeTask | undefined;
  try {
    task = await client.practiceTask(id);
  } catch (error) {
    if (!isNetworkError(error)) throw error;
    task = (await pack()).find((t) => t.id === id);      // само задание не открывали — есть в общей копии
    if (!task) throw error;
  }
  return withWaiting(task, queue);
}

export async function practiceExercise(taskId: number, key: string): Promise<PracticeExercise> {
  if (!justFailed()) {
    try {
      const live = await client.practiceExercise(taskId, key);
      setOnline(true);
      return live;
    } catch (error) {
      if (!isNetworkError(error)) throw error;
      setOnline(false);
    }
  }
  const found = (await pack()).find((t) => t.id === taskId)?.exercises?.find((x) => x.key === key);
  if (!found) throw new TypeError('no copy');
  return found as PracticeExercise;
}

let count = 0;
const newEvent = () => 'app:' + Date.now().toString(36) + '.' + Math.random().toString(36).slice(2, 10) + '.' + (count += 1);

/** Ответ на пункт. Без связи — вердикт устройства, если он возможен, а ответ ждёт в очереди. */
export async function practiceAnswer(task: PracticeTask, ex: PracticeExercise, answers: Record<string, string>): Promise<Kept> {
  await ready;
  const now = new Date();
  const event = newEvent();
  if (!justFailed() && !queue.length) {
    try {
      const live = await client.practiceAnswer(task.id, ex.key, answers, { event_id: event });
      setOnline(true);
      return live;
    } catch (error) {
      if (!isNetworkError(error)) throw error;
      setOnline(false);                                  // мог и дойти: тот же номер второй раз не засчитают
    }
  }
  const parts = checkHere(ex as OfflineExercise, answers);
  const ok = parts ? parts.every((p) => p.ok) : null;
  queue = [...queue, { event, task: task.id, key: ex.key, answers, at: now.toISOString(), day: dayOf(now), ok }];
  await save();
  changed();
  if (!isOffline()) void sendWaiting();
  const row = withWaiting(task, queue.filter((w) => w.event === event)).items.find((i) => i.key === ex.key);
  return {
    kept: true, counted: ok === true, score: ok ? 100 : 0, good: row?.good ?? 0, goal: task.goal, attempts: row?.attempts ?? 1,
    done: row?.done ?? false, item_key: ex.key, parts: parts ?? [],
  };
}

let sending: Promise<number> | null = null;
/** Отправить накопленное по порядку. Возвращает, сколько ушло. */
export function sendWaiting(): Promise<number> {
  sending ??= (async () => {
    await ready;
    const who = owner;
    let sent = 0;
    while (queue.length && owner === who) {
      const w = queue[0];
      try {
        await client.practiceAnswer(w.task, w.key, w.answers, { event_id: w.event, done_at: w.at, day: w.day });
        sent += 1;
      } catch (error) {
        const status = (error as { status?: number }).status ?? 0;
        // Нет связи, вход устарел, сервер занят или сломался — попробуем позже. Иначе пункта уже нет: ждать нечего.
        if (isNetworkError(error) || status === 401 || status === 429 || status >= 500) {
          if (isNetworkError(error)) setOnline(false);
          break;
        }
      }
      if (owner !== who) break;
      queue = queue.filter((x) => x.event !== w.event);
      await save();
      changed();
    }
    if (sent) await keepTasks(true);
    return sent;
  })().finally(() => {
    sending = null;
  });
  return sending;
}
