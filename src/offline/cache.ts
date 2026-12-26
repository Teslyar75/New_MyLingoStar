/**
 * Копии учебных материалов на устройстве. С сервером всегда идёт свежий ответ, а копия обновляется;
 * без сети или когда сервер молчит — отдаём копию. Личные отчёты, книги и речь сюда не попадают.
 */
import { copyClear, copyGet, copySet } from './db';
import { justFailed, setOnline } from './net';

/** Уроки, слова, грамматика, глаголы, наборы и свои задания. */
const KEEP = [
  /^\/api\/english\/(cefr|sets|words|lookup|grammar|verbs|phrasal-verbs|word-formation)(\/|\?|$)/,
  /^\/api\/languages\/[a-z]{2}\/(cefr|sets|words|lookup|grammar)(\/|\?|$)/,
  /^\/api\/english\/practice\/(pack|tasks|tasks\/\d+)$/,
  /^\/api\/teacher\/mine$/,
];
export const cacheable = (path: string) => KEEP.some((re) => re.test(path));

/** Сколько ждать сервер, если копия уже есть. */
export const PATIENCE_MS = 5000;
const OLD_MS = 120 * 86_400_000;

let owner = 'guest';
/** Копии у каждого пилота свои: в них его отметки и задания. */
export function setCacheOwner(id: number | string | null | undefined) {
  owner = id ? String(id) : 'guest';
}

/** Нет связи — это сбой самой сети или шлюза. Отказ сервера (нет прав, не найдено) — это ответ. */
export function isNetworkError(error: unknown): boolean {
  const status = (error as { status?: number } | null)?.status;
  return status === undefined || status === 0 || (status >= 502 && status <= 504);
}

export async function cachedGet<T>(path: string, lang: string, live: () => Promise<T>): Promise<T> {
  const key = owner + '|' + lang + '|' + path;
  const copy = async (): Promise<{ value: T } | null> => {
    const raw = await copyGet(key);
    if (raw === null) return null;
    try {
      return { value: JSON.parse(raw) as T };
    } catch {
      return null;
    }
  };
  if (justFailed()) {
    const kept = await copy();
    if (kept) return kept.value;
  }

  const answer = live().then((value) => {
    setOnline(true);
    void copySet(key, JSON.stringify(value));
    return value;
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<{ value: T } | null>((resolve) => {
    timer = setTimeout(() => void copy().then(resolve), PATIENCE_MS);
  });
  try {
    const first = await Promise.race([answer.then((value) => ({ value })), slow]);
    if (first) return first.value;
    return await answer;                         // копии нет — остаётся ждать
  } catch (error) {
    if (!isNetworkError(error)) throw error;
    setOnline(false);
    const kept = await copy();
    if (kept) return kept.value;
    throw error;
  } finally {
    clearTimeout(timer);
    answer.catch(() => undefined);
  }
}

export const cacheOwner = () => owner;
export const dropOldCopies = () => copyClear(Date.now() - OLD_MS);
export { copyClear as clearCopies, copySize } from './db';
