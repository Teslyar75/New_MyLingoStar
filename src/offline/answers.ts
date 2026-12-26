/** Проверка ответа на самом устройстве — по тем же правилам, что у сервера (`practice_check.py`) и программы. */
export type OfflineExercise = {
  key: string;
  kind: string;
  label: string;
  translation: string;
  v2?: string;
  v3?: string;
  exam?: boolean;
  drills?: Array<{ id: string; type: string; q: string; options: string[] }>;
};
export type Part = { id: string; ok: boolean; answer: string; why: string };

export const normal = (text: string) =>
  text.replace(/[’`]/g, "'").toLowerCase().replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}\p{M}_' ]+/gu, ' ').split(/\s+/).filter(Boolean).join(' ');

/** null — решить может только сервер: урок, произношение и срез, где правильных ответов на устройстве нет. */
export function checkHere(ex: OfflineExercise, answers: Record<string, string>): Part[] | null {
  if (ex.exam) return null;
  const part = (id: string, right: string, forms: string[]): Part => {
    const got = normal(answers[id] ?? '');
    return { id, ok: !!got && forms.some((f) => normal(f) === got), answer: right, why: '' };
  };
  if (ex.kind === 'word' || ex.kind === 'sentence') return [part('text', ex.label, [ex.label])];
  if (ex.kind === 'verb') {
    return (['v2', 'v3'] as const).map((k) => part(k, ex[k] ?? '', [ex[k] ?? '', ...(ex[k] ?? '').split(/[/,]/).filter((x) => x.trim())]));
  }
  return null;
}

/** Ответ, который ждёт связи. `event` не даёт серверу засчитать его дважды. */
export type Waiting = {
  event: string;
  task: number;
  key: string;
  answers: Record<string, string>;
  at: string;
  day: string;
  /** Вердикт устройства; null — ещё не знаем. */
  ok: boolean | null;
};

type Item = { key: string; good: number; attempts: number; done: boolean; passed?: boolean };
type Task<I extends Item> = { id: number; goal: number; kind?: string; items: I[]; done_items: number; total_items: number; complete: boolean; pct: number };

/** Задание с учётом ответов, которые ещё не дошли до сервера. */
export function withWaiting<I extends Item, T extends Task<I>>(task: T, waiting: Waiting[]): T {
  const mine = waiting.filter((w) => w.task === task.id);
  if (!mine.length) return task;
  const exam = task.kind === 'check';
  const items = task.items.map((item) => {
    const own = mine.filter((w) => w.key === item.key);
    if (!own.length) return item;
    const good = item.good + own.filter((w) => w.ok).length;
    return { ...item, attempts: item.attempts + own.length, good, done: item.done || exam || good >= task.goal };
  });
  const done = items.filter((i) => i.done).length;
  return { ...task, items, done_items: done, complete: done === items.length, pct: items.length ? Math.floor((100 * done) / items.length) : 0 };
}
