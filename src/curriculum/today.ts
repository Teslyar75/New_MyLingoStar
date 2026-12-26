/**
 * «Сегодня»: что пора повторить, серия дней и цель дня. Только расчёт, без экрана и сети.
 * Всё берётся из общего прогресса, поэтому на телефоне, в программе и на сайте получается одно и то же.
 */
import type { ItemProgress } from './progress';

export const DAY_MS = 86_400_000;
/** Через сколько дней вернуть карточку после 1-й, 2-й… удачи: как в курсах Star Typing. */
export const INTERVALS = [1, 3, 7, 21, 60];
export const GOALS = [10, 20, 30, 50];
const PASS = 80;

/** Когда повторить карточку; 0 — уже пора, null — повторять нечего. */
export function dueAt(p: ItemProgress): number | null {
  const tried = Object.values(p.examples ?? {}).filter((e) => e.attempts > 0 || e.manual);
  const last = Math.max(0, ...tried.map((e) => e.at));
  if (p.known && (p.at ?? 0) >= last) return null;                      // «Знаю» — последнее слово ученика
  if (p.sortUnknown && !tried.length) return 0;                          // отложил в «Не знаю» и не учил
  if (!tried.length) {
    if (p.wordBest === undefined) return null;
    return p.wordBest < PASS ? 0 : (p.at ?? 0) + INTERVALS[0] * DAY_MS;
  }
  if (tried.some((e) => e.manual === 'review' || (e.manual !== 'known' && e.last < PASS))) return 0;
  const wins = Math.max(1, ...tried.map((e) => e.attempts));
  // удачно произнёс само слово — тоже повторил (p.at)
  return Math.max(last, p.at ?? 0) + INTERVALS[Math.min(wins, INTERVALS.length) - 1] * DAY_MS;
}

/** С какого примера начать повторение: где ошибся, иначе — уже знакомый. */
export function reviewExample(p: ItemProgress | undefined): number {
  const tried = Object.entries(p?.examples ?? {}).filter(([, e]) => e.attempts > 0 || e.manual);
  const wrong = tried.find(([, e]) => e.manual === 'review' || (e.manual !== 'known' && e.last < PASS));
  return Number((wrong ?? tried[0])?.[0] ?? 0);
}

/** Ключи карточек языка, которые пора повторить: самые просроченные первыми. */
export function dueKeys(store: Record<string, ItemProgress>, lang: string, now = Date.now()): string[] {
  const rows: Array<[number, number, string]> = [];
  for (const [key, p] of Object.entries(store)) {
    // тренажёры программы и сайта хранят там же свои ключи («de:d:…», «de:v:…»), карточек у них нет
    const m = /^(?:(de|es|fr|it):([wg])|[wvpfg]):/.exec(key);
    if (!m || (m[1] ?? 'en') !== lang) continue;
    const due = dueAt(p);
    if (due !== null && due <= now) rows.push([due, p.at ?? 0, key]);
  }
  return rows.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((r) => r[2]);
}

/** День ученика: «2026-12-26» по его часам. */
export function dayOf(at: number | Date): string {
  const d = new Date(at);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function shift(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return dayOf(new Date(y, m - 1, d + delta, 12));
}

export type Days = Record<string, number>;

/** Свой счёт и журнал сервера об одном дне складывать нельзя: берём больший. */
export function mergeDays(a: Days, b: Days): Days {
  const out = { ...a };
  for (const [day, n] of Object.entries(b)) out[day] = Math.max(out[day] ?? 0, n);
  return out;
}

/** Серия дней подряд. Сегодня ещё не занимались — вчерашняя серия не сгорает. */
export function streak(days: Days, today: string): number {
  let day = days[today] ? today : shift(today, -1);
  let n = 0;
  while (days[day]) {
    n += 1;
    day = shift(day, -1);
  }
  return n;
}

export function lastWeek(days: Days, today: string): Array<{ day: string; count: number }> {
  return Array.from({ length: 7 }, (_, i) => shift(today, i - 6)).map((day) => ({ day, count: days[day] ?? 0 }));
}

/** Год занятий неделями с понедельника; последняя неделя — текущая. null — день ещё не наступил. */
export function yearGrid(days: Days, today: string): Array<Array<{ day: string; count: number } | null>> {
  const first = shift(today, -364);
  const [y, m, d] = first.split('-').map(Number);
  let day = shift(first, -((new Date(y, m - 1, d, 12).getDay() + 6) % 7));
  const weeks: Array<Array<{ day: string; count: number } | null>> = [];
  while (day <= today) {
    const week = Array.from({ length: 7 }, (_, i) => shift(day, i));
    weeks.push(week.map((x) => (x <= today ? { day: x, count: days[x] ?? 0 } : null)));
    day = shift(day, 7);
  }
  return weeks;
}

/** Яркость клетки 0–4: границы как в прежнем календаре Star Typing Mobile. */
export const dayLevel = (count: number) => (count <= 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 10 ? 3 : 4);
