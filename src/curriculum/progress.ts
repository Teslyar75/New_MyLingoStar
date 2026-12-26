/**
 * Прогресс дорожки MyLingoStar и агрегация статусов снизу вверх:
 * примеры предложений → слово → набор (блок) → урок → уровень.
 *
 * Хранится локально на устройстве (по аккаунту). Отметки сервера «знаю»
 * учитываются как «в процессе», пока нет оценки произношения.
 */
import { useSyncExternalStore } from 'react';

import { kvGet, kvSet } from '../storage/kv';
import { noteStudy } from './activity';
import type { Lesson, LessonBlock, LevelCurriculum, NodeStatus, PathItem } from './types';

export const PASS_SCORE = 80;
export const REVIEW_AFTER_DAYS = 7;
export const VERB_TENSE_COUNT = 12;

export type ExampleProgress = {
  best: number;
  last: number;
  attempts: number;
  at: number;
  /** Ручная отметка кнопками «Знаю» / «Повторить» (времена глаголов). */
  manual?: 'known' | 'review';
};
export type ItemProgress = {
  examples: Record<number, ExampleProgress>;
  /** Лучшая оценка произношения самого слова/фразы (режим «слово»). */
  wordBest?: number;
  known?: boolean;
  /** Свайп «Не знаю» во вкладке «Наборы» (быстрая сортировка). */
  sortUnknown?: boolean;
  at?: number;
};

type Store = Record<string, ItemProgress>;

let store: Store = {};
let scope = 'guest';
/** Чьё хранилище сейчас действительно прочитано (scope меняется раньше, до чтения). */
let loadedScope: string | null = null;
let version = 0;
const listeners = new Set<() => void>();

function emit() {
  version += 1;
  listeners.forEach((l) => l());
}

const storageKey = () => `mylingo.progress.${scope}`;

export async function loadProgress(pilotId: number | string | null | undefined) {
  scope = pilotId ? String(pilotId) : 'guest';
  const wanted = scope;
  loadedScope = null;
  let next: Store = {};
  try {
    const raw = await kvGet(storageKey());
    next = raw ? (JSON.parse(raw) as Store) : {};
  } catch {
    next = {};
  }
  if (scope !== wanted) return; // пилота сменили, пока читали
  store = next;
  loadedScope = wanted;
  emit();
}

// -- обмен с общим сервером (src/integration/pathSync.ts) --------------------
export function progressScope(): string | null {
  return loadedScope;
}

export function exportProgress(): Record<string, ItemProgress> {
  return store;
}

export function subscribeProgress(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function mergeExample(a: ExampleProgress | undefined, b: ExampleProgress): ExampleProgress {
  if (!a) return b;
  const newer = b.at > a.at ? b : a;
  return { ...newer, best: Math.max(a.best, b.best), attempts: Math.max(a.attempts, b.attempts) };
}

/** Слить прогресс с сервера: новее — побеждает, лучшие оценки не уменьшаются. Возвращает слитые записи. */
export function mergeProgress(incoming: Record<string, ItemProgress>): Record<string, ItemProgress> {
  const merged: Record<string, ItemProgress> = {};
  let changed = false;
  for (const [key, theirs] of Object.entries(incoming)) {
    const mine = store[key];
    if (!mine) {
      merged[key] = theirs;
    } else {
      const examples = { ...mine.examples };
      for (const [idx, ex] of Object.entries(theirs.examples ?? {})) {
        examples[Number(idx)] = mergeExample(examples[Number(idx)], ex);
      }
      const newer = (theirs.at ?? 0) > (mine.at ?? 0) ? theirs : mine;
      const wordBest = Math.max(mine.wordBest ?? 0, theirs.wordBest ?? 0);
      merged[key] = { ...newer, examples };
      if (wordBest) merged[key].wordBest = wordBest;
    }
    if (JSON.stringify(mine) !== JSON.stringify(merged[key])) {
      store[key] = merged[key];
      changed = true;
    }
  }
  if (changed) {
    persist();
    emit();
  }
  return merged;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function persist() {
  if (saveTimer) clearTimeout(saveTimer);
  const key = storageKey();
  const snapshot = JSON.stringify(store);
  saveTimer = setTimeout(() => {
    void kvSet(key, snapshot);
  }, 250);
}

function entry(key: string): ItemProgress {
  if (!store[key]) store[key] = { examples: {} };
  return store[key];
}

export function recordExampleScore(itemKey: string, index: number, score: number) {
  const e = entry(itemKey);
  const prev = e.examples[index];
  e.examples[index] = {
    best: Math.max(prev?.best ?? 0, score),
    last: score,
    attempts: (prev?.attempts ?? 0) + 1,
    at: Date.now(),
  };
  e.at = Date.now();
  noteStudy();
  persist();
  emit();
}

export function recordWordScore(itemKey: string, score: number) {
  const e = entry(itemKey);
  e.wordBest = Math.max(e.wordBest ?? 0, score);
  e.at = Date.now();
  noteStudy();
  persist();
  emit();
}

export function setItemKnown(itemKey: string, known: boolean) {
  const e = entry(itemKey);
  e.known = known;
  e.at = Date.now();
  persist();
  emit();
}

/** Свайп «Не знаю» / снятие отметки в быстрой сортировке наборов. */
export function setItemSortUnknown(itemKey: string, unknown: boolean) {
  const e = entry(itemKey);
  e.sortUnknown = unknown || undefined;
  e.at = Date.now();
  persist();
  emit();
}

/** Ручная отметка примера/времени: «Знаю» → изучено, «Повторить» → повторить. */
export function setExampleManual(itemKey: string, index: number, manual: 'known' | 'review' | undefined) {
  const e = entry(itemKey);
  const prev = e.examples[index] ?? { best: 0, last: 0, attempts: 0, at: Date.now() };
  e.examples[index] = { ...prev, manual, at: Date.now() };
  e.at = Date.now();
  persist();
  emit();
}

export function getItemProgress(itemKey: string): ItemProgress | undefined {
  return store[itemKey];
}

export function useProgressVersion(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => version,
    () => version,
  );
}

export type StatusInfo = {
  status: NodeStatus;
  /** 0…100 */
  pct: number;
  done: number;
  total: number;
};

const DAY = 24 * 3600 * 1000;

export function exampleStatus(itemKey: string, index: number): StatusInfo {
  const p = store[itemKey]?.examples[index];
  if (p?.manual === 'known') return { status: 'mastered', pct: 100, done: 1, total: 1 };
  if (p?.manual === 'review') return { status: 'needs_review', pct: p.best, done: 0, total: 1 };
  if (!p || p.attempts === 0) return { status: 'not_started', pct: 0, done: 0, total: 1 };
  if (p.best >= PASS_SCORE) {
    const stale = Date.now() - p.at > REVIEW_AFTER_DAYS * DAY && p.last < PASS_SCORE;
    return stale
      ? { status: 'needs_review', pct: p.best, done: 0, total: 1 }
      : { status: 'mastered', pct: 100, done: 1, total: 1 };
  }
  if (p.last < PASS_SCORE) return { status: 'needs_review', pct: p.best, done: 0, total: 1 };
  return { status: 'in_progress', pct: p.best, done: 0, total: 1 };
}

export function aggregate(children: StatusInfo[]): StatusInfo {
  const total = children.length;
  if (total === 0) return { status: 'not_started', pct: 0, done: 0, total: 0 };
  const done = children.filter((c) => c.status === 'mastered').length;
  const pct = Math.round(children.reduce((s, c) => s + (c.status === 'mastered' ? 100 : c.pct), 0) / total);
  let status: NodeStatus;
  if (children.some((c) => c.status === 'needs_review')) status = 'needs_review';
  else if (done === total) status = 'mastered';
  else if (children.some((c) => c.status !== 'not_started')) status = 'in_progress';
  else status = 'not_started';
  return { status, pct: status === 'mastered' ? 100 : pct, done, total };
}

export function itemStatus(item: PathItem): StatusInfo {
  const p = store[item.key];
  const n = item.examples.length;
  if (n > 0) {
    const children = item.examples.map((_, i) => exampleStatus(item.key, i));
    const agg = aggregate(children);
    if (agg.status === 'not_started' && p?.sortUnknown) {
      return { status: 'needs_review', pct: 0, done: 0, total: n };
    }
    if (agg.status === 'not_started') {
      if (p?.wordBest !== undefined) {
        return p.wordBest >= PASS_SCORE
          ? { status: 'in_progress', pct: 50, done: 0, total: n }
          : { status: 'needs_review', pct: p.wordBest, done: 0, total: n };
      }
      if (p?.known || item.serverKnown) return { status: 'in_progress', pct: 50, done: 0, total: n };
    }
    return agg;
  }
  // Примеры ещё не загружены (карточка слова открывается отдельно): оцениваем по слову.
  if (p?.wordBest !== undefined) {
    if (p.wordBest >= PASS_SCORE) return { status: 'mastered', pct: 100, done: 1, total: 1 };
    return { status: 'needs_review', pct: p.wordBest, done: 0, total: 1 };
  }
  const ex = Object.values(p?.examples ?? {});
  if (item.kind === 'verb') {
    // Дорожка времён: 12 узлов. Сохранённые оценки/отметки времён агрегируются снизу вверх,
    // даже если карточка глагола ещё не открывалась в этой сессии (список урока).
    const slots = Math.max(VERB_TENSE_COUNT, ...Object.keys(p?.examples ?? {}).map((k) => Number(k) + 1));
    const children = Array.from({ length: slots }, (_, i) => exampleStatus(item.key, i));
    const agg = aggregate(children);
    if (agg.status !== 'not_started') return agg;
    if (p?.wordBest !== undefined) {
      return p.wordBest >= PASS_SCORE
        ? { status: 'in_progress', pct: 50, done: 0, total: slots }
        : { status: 'needs_review', pct: p.wordBest, done: 0, total: slots };
    }
    if (p?.known) return { status: 'mastered', pct: 100, done: slots, total: slots };
    if (p?.sortUnknown) return { status: 'needs_review', pct: 0, done: 0, total: slots };
    if (item.verbMark === 'unknown') return { status: 'needs_review', pct: 0, done: 0, total: slots };
    if (item.verbMark === 'known' || item.serverKnown) return { status: 'in_progress', pct: 50, done: 0, total: slots };
    return { status: 'not_started', pct: 0, done: 0, total: slots };
  }
  if (ex.length) {
    return aggregate(
      ex.map((e) =>
        e.best >= PASS_SCORE
          ? { status: 'mastered', pct: 100, done: 1, total: 1 }
          : { status: 'needs_review', pct: e.best, done: 0, total: 1 },
      ),
    );
  }
  if (p?.known) return { status: 'mastered', pct: 100, done: 1, total: 1 };
  if (p?.sortUnknown) return { status: 'needs_review', pct: 0, done: 0, total: 1 };
  if (item.serverKnown) return { status: 'in_progress', pct: 50, done: 0, total: 1 };
  return { status: 'not_started', pct: 0, done: 0, total: 1 };
}

export function blockStatus(block: LessonBlock): StatusInfo {
  return aggregate(block.items.map(itemStatus));
}

export function lessonStatus(lesson: Lesson): StatusInfo {
  const blocks = lesson.blocks.filter((b) => b.items.length > 0);
  return aggregate(blocks.map(blockStatus));
}

export function levelStatus(level: LevelCurriculum): StatusInfo {
  return aggregate(level.lessons.map(lessonStatus));
}
