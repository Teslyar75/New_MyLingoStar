/**
 * Быстрая сортировка свайпом «Знаю / Не знаю» во вкладке «Наборы».
 *
 * Отметки: '' — основной список, 'known' — «Знаю», 'unknown' — «Не знаю».
 * Хранятся локально (kv, по аккаунту и по набору) и синхронизируются с сервером
 * теми же ручками, что и Star Typing Mobile:
 *   слова      → POST /api/english/mark
 *   глаголы    → POST /api/english/verbs/mark
 *   фразовые   → POST /api/english/phrasal-verbs/known (только «знаю» / снять)
 *   словообр.  → POST /api/english/word-formation/known (только «знаю» / снять)
 *   грамматика → только локально (у сервера нет отметок уроков).
 * Карточка, возвращённая в основной список, встаёт в КОНЕЦ основного списка;
 * порядок возвращённых хранится локально по набору.
 */
import { useSyncExternalStore } from 'react';

import {
  contentMark,
  setPhrasalKnown,
  setWordFormationKnown,
} from '../api/client';
import type { WordMark } from '../api/client';
import { kvGet, kvSet } from '../storage/kv';
import { getStudyLangCode } from './languageStore';
import { setExampleManual, setItemKnown, setItemSortUnknown } from './progress';
import { markVerb } from './verbsApi';
import type { PathItem } from './types';

export type SortView = 'main' | 'known' | 'unknown';
export type SortMark = WordMark;

export const SORT_VIEW_LABELS: Record<SortView, string> = {
  main: 'Основной список',
  known: 'Знаю',
  unknown: 'Не знаю',
};

export type SetState = {
  marks: Record<string, SortMark>;
  /** Ключи, возвращённые в основной список, в порядке возврата. */
  returned: string[];
};

let scope = 'guest';
let loadedScope: string | null = null;
let states: Record<string, SetState> = {};
let version = 0;
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  version += 1;
  listeners.forEach((l) => l());
}

const storageKey = () => `mylingo.setsort.${scope}`;

export async function loadSortMarks(pilotId: number | string | null | undefined) {
  scope = pilotId ? String(pilotId) : 'guest';
  const wanted = scope;
  loadedScope = null;
  let next: Record<string, SetState> = {};
  try {
    const raw = await kvGet(storageKey());
    next = raw ? (JSON.parse(raw) as Record<string, SetState>) : {};
  } catch {
    next = {};
  }
  if (scope !== wanted) return; // пилота сменили, пока читали
  states = next;
  loadedScope = wanted;
  loaded = true;
  emit();
}

// -- обмен с общим сервером (src/integration/pathSync.ts) --------------------
export function sortScope(): string | null {
  return loadedScope;
}

export function exportSortStates(): Record<string, SetState> {
  return states;
}

export function subscribeSortMarks(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** Принять отметки сервера; то, что пилот успел изменить после `sent`, не трогаем. */
export function mergeSortStates(incoming: Record<string, SetState>, sent: Record<string, SetState>) {
  let changed = false;
  const next = { ...states };
  for (const [setId, theirs] of Object.entries(incoming)) {
    const mine = states[setId];
    if (JSON.stringify(mine) !== JSON.stringify(sent[setId])) continue;
    if (JSON.stringify(mine) === JSON.stringify(theirs)) continue;
    next[setId] = theirs;
    changed = true;
  }
  if (!changed) return;
  states = next;
  persist();
  emit();
}

export function sortMarksLoaded() {
  return loaded;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function persist() {
  if (saveTimer) clearTimeout(saveTimer);
  const key = storageKey();
  const snapshot = JSON.stringify(states);
  saveTimer = setTimeout(() => {
    void kvSet(key, snapshot);
  }, 200);
}

export function useSortMarksVersion(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => version,
    () => version,
  );
}

function scopedSetId(setId: string): string {
  const lang = getStudyLangCode();
  return lang === 'en' ? setId : lang + ':' + setId;
}

/**
 * Общие отметки слов из Star Typing (веб, десктоп). Приходят только встроенному
 * модулю (src/integration/pathSync.ts); на телефоне этого раздела нет.
 */
export const SHARED_SET = '*';

function sharedMark(key: string): SortMark | undefined {
  return states[SHARED_SET]?.marks[key];
}

function returnedOf(setId: string): string[] {
  const own = stateOf(setId).returned;
  const shared = states[SHARED_SET];
  if (!shared) return own;
  return [...own.filter((k) => shared.marks[k] === undefined), ...shared.returned];
}

function stateOf(setId: string): SetState {
  return states[scopedSetId(setId)] ?? { marks: {}, returned: [] };
}

/** Отметка по умолчанию из данных сервера (если локальной отметки ещё нет). */
export function serverDefaultMark(item: PathItem): SortMark {
  if (item.kind === 'verb') {
    if (item.verbMark === 'known' || item.verbMark === 'unknown') return item.verbMark;
    return '';
  }
  return item.serverKnown ? 'known' : '';
}

export function getSortMark(setId: string, item: PathItem): SortMark {
  const local = stateOf(setId).marks[item.key];
  if (local === 'known' || local === 'unknown' || local === '') return local;
  const shared = sharedMark(item.key);
  if (shared !== undefined) return shared;
  return serverDefaultMark(item);
}

export function countSortMarks(setId: string, items: PathItem[]): Record<SortView, number> {
  const c = { main: 0, known: 0, unknown: 0 };
  for (const it of items) {
    const m = getSortMark(setId, it);
    if (m === 'known') c.known += 1;
    else if (m === 'unknown') c.unknown += 1;
    else c.main += 1;
  }
  return c;
}

/**
 * Список для выбранной плашки. Основной список: сначала нетронутые карточки
 * в исходном порядке, затем возвращённые — в порядке возврата.
 */
export function itemsForView(setId: string, items: PathItem[], view: SortView): PathItem[] {
  const inView = items.filter((it) => {
    const m = getSortMark(setId, it);
    return view === 'main' ? m === '' : m === view;
  });
  if (view !== 'main') return inView;
  const returned = returnedOf(setId);
  if (!returned.length) return inView;
  const pos = new Map(returned.map((k, i) => [k, i]));
  const untouched = inView.filter((it) => !pos.has(it.key));
  const back = inView.filter((it) => pos.has(it.key)).sort((a, b) => pos.get(a.key)! - pos.get(b.key)!);
  return [...untouched, ...back];
}

/** Цель свайпа: из основного списка — в «Знаю»/«Не знаю», из боковых — обратно в основной. */
export function swipeTarget(view: SortView, _direction: 'left' | 'right'): SortMark {
  if (view === 'main') return _direction === 'right' ? 'known' : 'unknown';
  return '';
}

function syncServer(item: PathItem, mark: SortMark) {
  const fail = () => undefined;
  if (item.kind === 'verb') {
    void markVerb(item.lemma ?? item.label, mark).catch(fail);
    return;
  }
  if (item.kind === 'word') {
    const lang = getStudyLangCode();
    if (item.wordId || item.slug) void contentMark(lang === 'en' ? null : lang, { id: item.wordId ?? 0, slug: item.slug }, mark).catch(fail);
    return;
  }
  if (item.kind === 'phrasal' && item.sourceId) {
    void setPhrasalKnown(item.sourceId, mark === 'known').catch(fail);
    return;
  }
  if (item.kind === 'formation' && item.sourceId) {
    void setWordFormationKnown(item.sourceId, mark === 'known').catch(fail);
  }
}

/** Поставить отметку карточке набора и синхронизировать прогресс дорожки. */
export function applySortMark(setId: string, item: PathItem, mark: SortMark, view: SortView) {
  const prev = stateOf(setId);
  const marks = { ...prev.marks, [item.key]: mark };
  let returned = prev.returned.filter((k) => k !== item.key);
  if (mark === '' && view !== 'main') returned = [...returned, item.key];
  states = { ...states, [scopedSetId(setId)]: { marks, returned } };
  const shared = states[SHARED_SET];
  if (shared && item.kind === 'word') {
    const back = shared.returned.filter((k) => k !== item.key);
    if (mark === '' && view !== 'main') back.push(item.key);
    states[SHARED_SET] = { marks: { ...shared.marks, [item.key]: mark }, returned: back };
  }
  persist();

  // Общий прогресс приложения (цвета дорожки во вкладке «Путь»).
  setItemSortUnknown(item.key, mark === 'unknown');
  if (mark === 'known') {
    setItemKnown(item.key, true);
  } else if (mark === 'unknown') {
    setItemKnown(item.key, false);
    if (item.kind === 'verb') {
      for (let i = 0; i < 12; i += 1) setExampleManual(item.key, i, 'review');
    }
  } else {
    setItemKnown(item.key, false);
    if (item.kind === 'verb') {
      for (let i = 0; i < 12; i += 1) setExampleManual(item.key, i, undefined);
    }
  }
  syncServer(item, mark);
  emit();
}

/** Локальная отметка «Не знаю» для карточек без примеров — чтобы дорожка показывала «Повторить». */
export function isMarkedUnknown(itemKey: string): boolean {
  for (const st of Object.values(states)) {
    if (st.marks[itemKey] === 'unknown') return true;
  }
  return false;
}
