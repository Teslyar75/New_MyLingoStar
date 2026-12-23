/**
 * Ленивый перевод: строка из словаря показывается сразу, а её перевод на язык интерфейса
 * запрашивается, только когда она появилась на экране (пачками, POST /api/localize).
 */
import { useEffect, useSyncExternalStore } from 'react';

import { apiPost } from '../api/client';
import { getStudyLangCode } from '../curriculum/languageStore';
import type { PathItem } from '../curriculum/types';
import { getUiLanguage } from './uiLanguageStore';

const ask = (body: object) => apiPost<{ tr: Record<string, string> }>('/api/localize', body).then((r) => r.tr);

const MAX = 60;
const done = new Map<string, string>();
const queue = new Map<string, { study: string; dst: string; text: string; tries: number }>();
const subs = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

const key = (study: string, dst: string, text: string) => `${study}|${dst}|${text}`;

/** Перевод на языке интерфейса уже есть или не нужен? Русский глосс — кириллица, запасной английский — нет. */
function needs(text: string, study: string, dst: string): boolean {
  if (!text || dst === study) return false;
  const cyrillic = /[а-яё]/i.test(text);
  return cyrillic ? dst !== 'ru' : dst !== 'en' && /^[a-z][a-z ;,.()'!?-]*$/i.test(text);
}

function plan(ms: number) {
  timer ??= setTimeout(() => void flush(), ms);
}

async function flush() {
  timer = null;
  const first = queue.values().next().value;
  if (!first) return;
  const { study, dst } = first;
  const part = [...queue.entries()].filter(([, j]) => j.study === study && j.dst === dst).slice(0, MAX);
  part.forEach(([k]) => queue.delete(k));
  let tr: Record<string, string> | null = null;
  try {
    tr = await ask({ study, dst, texts: part.map(([, j]) => j.text) });
  } catch {
    /* нет сети — спросим позже */
  }
  let again = false;
  for (const [k, j] of part) {
    const got = tr?.[j.text];
    if (got) done.set(k, got);
    else if (j.tries < 4) {
      queue.set(k, { ...j, tries: j.tries + 1 });
      again = true;
    } else done.set(k, j.text);
  }
  if (queue.size) plan(again ? 5000 : 60); // отказ переводчика — чуть позже ещё раз
  subs.forEach((cb) => cb());
}

function request(study: string, dst: string, text: string) {
  const k = key(study, dst, text);
  if (done.has(k) || queue.has(k)) return;
  queue.set(k, { study, dst, text, tries: 0 });
  plan(60);
}

const subscribe = (cb: () => void) => {
  subs.add(cb);
  return () => void subs.delete(cb);
};

/** Подпись строки списка («перевод · транскрипция · …»): переводится первая часть. */
export function useLazyTr(line: string | undefined): string | undefined {
  const [head = '', ...rest] = (line ?? '').split(' · ');
  const study = getStudyLangCode();
  const dst = getUiLanguage();
  const got = useSyncExternalStore(subscribe, () => done.get(key(study, dst, head)), () => undefined);
  const want = got === undefined && needs(head, study, dst);
  useEffect(() => {
    if (want) request(study, dst, head);
  }, [want, study, dst, head]);
  return got ? [got, ...rest].join(' · ') : line;
}

/** Открытая карточка: перевод слова и всех примеров на языке интерфейса; нет сети — исходный. */
export async function localizeItem(item: PathItem): Promise<PathItem> {
  const study = getStudyLangCode();
  const dst = getUiLanguage();
  const all = [item.translation, ...item.examples.map((e) => e.ru)].filter((x): x is string => !!x && needs(x, study, dst));
  if (!all.length) return item;
  try {
    const tr = await ask({ study, dst, texts: [...new Set(all)].slice(0, MAX) });
    return {
      ...item,
      translation: item.translation && (tr[item.translation] ?? item.translation),
      examples: item.examples.map((e) => ({ ...e, ru: e.ru && (tr[e.ru] ?? e.ru) })),
    };
  } catch {
    return item;
  }
}
