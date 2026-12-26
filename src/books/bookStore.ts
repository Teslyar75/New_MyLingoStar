/**
 * Локальные данные книг: отметки слов из книг «Знаю / Не знаю», последняя страница,
 * прогресс ДЗ по чтению абзацев, а также упаковка ДЗ по книге в пункт practice task.
 *
 * Сервер принимает у пунктов practice task только типы
 * word | sentence | cefr | grammar | warehouse | verb, поэтому ДЗ по книге хранится
 * как пункт type='grammar' с пустым source_id и meta.mls_kind='book_reading'
 * (так же, как уже хранятся фразовые глаголы и словообразование). Тексты абзацев
 * кладутся в meta, потому что ученик не имеет доступа к личной книге преподавателя.
 */
import { useSyncExternalStore } from 'react';

import { apiRequest, contentMark, createPracticeTask } from '../api/client';
import { bookContent } from '../api/client';
import type { LibraryBook } from '../api/client';
import { CEFR_ESTIMATE_VERSION, estimateBookCefr } from './cefrEstimator';
import type { BookCefrEstimate } from './cefrEstimator';
import { splitParagraphs } from './bookText';
import type { PracticeItem, PracticeItemInput, PracticeItemType } from '../api/client';
import { kvGet, kvSet } from '../storage/kv';
import type { BookParagraph } from './bookText';

export type BookMark = '' | 'known' | 'unknown';

let scope = 'guest';
let marks: Record<string, BookMark> = {};
let version = 0;
const listeners = new Set<() => void>();
const marksKey = () => 'mylingo.bookmarks.' + scope;

function emit() {
  version += 1;
  listeners.forEach((l) => l());
}

export async function loadBookMarks(pilotId: number | string | null | undefined) {
  scope = pilotId ? String(pilotId) : 'guest';
  try {
    const raw = await kvGet(marksKey());
    marks = raw ? (JSON.parse(raw) as Record<string, BookMark>) : {};
  } catch {
    marks = {};
  }
  emit();
}

export function useBookMarksVersion(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => version,
    () => version,
  );
}

export function getBookMark(keys: string[]): BookMark {
  for (const k of keys) {
    const m = marks[k];
    if (m === 'known' || m === 'unknown') return m;
  }
  return '';
}

/** Поставить отметку слову книги. Слово из текста НЕ удаляется — меняется только подсветка. */
export function setBookMark(keys: string[], mark: BookMark, wordId?: number | null, lang = 'en') {
  const next = { ...marks };
  for (const k of keys) {
    if (mark) next[k] = mark;
    else delete next[k];
  }
  marks = next;
  void kvSet(marksKey(), JSON.stringify(marks));
  if (wordId) void contentMark(lang === 'en' ? null : lang, { id: wordId }, mark).catch(() => undefined);
  emit();
}

export function bookScope() {
  return scope;
}

// ------------------------------------------------------- позиция чтения ----

const pageKey = (bookId: number) => 'mylingo.bookpage.' + scope + '.' + bookId;

export async function loadLastPage(bookId: number): Promise<number | null> {
  try {
    const raw = await kvGet(pageKey(bookId));
    if (raw == null) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

export function saveLastPage(bookId: number, page: number) {
  void kvSet(pageKey(bookId), String(page));
}

/** Абзац, с которого начинается открытая страница: номера страниц меняются, когда убирают абзацы. */
const paraKey = (bookId: number) => 'mylingo.bookpara.' + scope + '.' + bookId;

export async function loadLastPara(bookId: number): Promise<number | null> {
  try {
    const n = Number(await kvGet(paraKey(bookId)));
    return n > 0 ? n : null;
  } catch {
    return null;
  }
}

export function saveLastPara(bookId: number, n: number) {
  void kvSet(paraKey(bookId), String(n));
}

// ------------------------------------------------------- статистика книг ----

export type BookStats = { paragraphs: number; pages: number };
const statsKey = (bookId: number) => 'mylingo.bookstats.' + bookId;

export async function loadBookStats(bookId: number): Promise<BookStats | null> {
  try {
    const raw = await kvGet(statsKey(bookId));
    return raw ? (JSON.parse(raw) as BookStats) : null;
  } catch {
    return null;
  }
}

export function saveBookStats(bookId: number, stats: BookStats) {
  void kvSet(statsKey(bookId), JSON.stringify(stats));
}

export const deleteLibraryBook = (bookId: number) =>
  apiRequest<{ ok: boolean; removed?: string }>('/api/library/' + bookId, { method: 'DELETE' });

// ------------------------------------------------------------- ДЗ книга ----

export const BOOK_HW_KIND = 'book_reading';
export const READ_PASS_SCORE = 80;

export type BookHomework = {
  bookId: number;
  title: string;
  lang?: string;
  paragraphs: BookParagraph[];
  /** Лимит времени на прочтение, секунд (0 = без лимита). Хранится в meta.limit_sec. */
  limitSec: number;
  /** Точный лимит в секундах — то же значение, что limitSec (для новых заданий). */
  timeLimitSec?: number;
  /** Только для совместимости со старыми записями, где лимит мог храниться в минутах. */
  timeLimitMin?: number;
  /** Нужное число качественных прочтений. */
  required: number;
};

type Meta = Record<string, string | number | boolean | null>;

export function isBookHomeworkItem(it: { type?: string; meta?: Meta; label?: string }): boolean {
  return it.meta?.mls_kind === BOOK_HW_KIND || (it.label ?? '').startsWith('Чтение книги:');
}

export function encodeBookHomeworkItem(hw: BookHomework, ranges: string): PracticeItemInput {
  const meta: Meta = {
    mls_kind: BOOK_HW_KIND,
    book_id: hw.bookId,
    book_title: hw.title.slice(0, 120),
    paras: hw.paragraphs.map((p) => p.n).join(','),
    limit_sec: hw.timeLimitSec ?? hw.limitSec,
    required: hw.required,
    ...(hw.lang && hw.lang !== 'en' ? { book_lang: hw.lang } : {}),
  };
  // Тексты абзацев — кусками; сервер хранит только первые 12 ключей meta, поэтому служебные
  // ключи идут первыми. Длинный текст растягивает куски: раньше хвост терялся, и ученик
  // получал номера абзацев без текста.
  const json = JSON.stringify(hw.paragraphs.map((p) => [p.n, p.text]));
  const room = 12 - Object.keys(meta).length - 1;
  const size = Math.max(1500, Math.ceil(json.length / room));
  const chunks: string[] = [];
  for (let i = 0; i < json.length; i += size) chunks.push(json.slice(i, i + size));
  meta.t_count = chunks.length;
  chunks.forEach((c, i) => {
    meta['t' + i] = c;
  });
  return {
    type: 'grammar' as PracticeItemType,
    source_id: '',
    label: ('Чтение книги: ' + hw.title + ' · ' + ranges).slice(0, 160),
    detail: ('Качественных прочтений: ' + hw.required + ' · время ' + ((hw.timeLimitSec ?? hw.limitSec) > 0 ? Math.floor((hw.timeLimitSec ?? hw.limitSec) / 60) + ':' + String((hw.timeLimitSec ?? hw.limitSec) % 60).padStart(2, '0') : 'без лимита')).slice(0, 240),
    meta,
  };
}

/**
 * Лимит в секундах: meta.limit_sec (точные секунды, 0 = без лимита).
 * Старые записи без limit_sec: time_limit_sec, иначе минуты (time_limit_min / limit_min) × 60, иначе 120.
 */
function decodeLimitSec(meta: Meta): number {
  const raw = meta.limit_sec ?? meta.time_limit_sec;
  if (raw != null && raw !== '' && Number.isFinite(Number(raw))) return Math.max(0, Math.round(Number(raw)));
  const min = meta.time_limit_min ?? meta.limit_min;
  if (min != null && min !== '' && Number.isFinite(Number(min))) return Math.max(0, Math.round(Number(min) * 60));
  return 120;
}

export function decodeBookHomeworkItem(it: PracticeItem): BookHomework | null {
  if (!isBookHomeworkItem(it)) return null;
  const meta = (it.meta ?? {}) as Meta;
  let paragraphs: BookParagraph[] = [];
  const count = Number(meta.t_count ?? 0) || Object.keys(meta).filter((k) => /^t\d+$/.test(k)).length;
  let json = '';
  for (let i = 0; i < count; i += 1) json += String(meta['t' + i] ?? '');
  try {
    const arr = JSON.parse(json) as Array<[number, string]>;
    paragraphs = arr.map(([n, text]) => ({ n: Number(n), text: String(text) }));
  } catch {
    paragraphs = [];
  }
  if (!paragraphs.length) {
    const nums = String(meta.paras ?? '')
      .split(',')
      .map((x) => Number(x))
      .filter((x) => x > 0);
    paragraphs = nums.map((n) => ({ n, text: '' }));
  }
  const limitSec = decodeLimitSec(meta);
  return {
    bookId: Number(meta.book_id ?? 0),
    title: String(meta.book_title ?? it.label ?? 'Книга'),
    lang: meta.book_lang ? String(meta.book_lang) : 'en',
    paragraphs,
    limitSec,
    timeLimitSec: limitSec,
    required: Math.max(1, Number(meta.required ?? 3) || 3),
  };
}

export async function assignBookHomework(opts: {
  hw: BookHomework;
  ranges: string;
  title: string;
  note?: string;
  studentIds: number[];
}): Promise<{ created: number; errors: string[] }> {
  const item = encodeBookHomeworkItem(opts.hw, opts.ranges);
  const targets: Array<number | undefined> = opts.studentIds.length ? opts.studentIds : [undefined];
  let created = 0;
  const errors: string[] = [];
  for (const pid of targets) {
    try {
      await createPracticeTask({
        title: opts.title.slice(0, 120),
        note: (opts.note ?? '').slice(0, 400),
        pilot_id: pid,
        set_id: 'book',
        items: [item],
        goal: Math.min(20, Math.max(1, opts.hw.required)),
      });
      created += 1;
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  return { created, errors };
}

// --------------------------------------------------- прогресс чтения ДЗ ----

export type ReadingProgress = {
  good: number;
  attempts: number;
  bestScore: number;
  history: Array<{ score: number; sec: number; ok: boolean; at: string }>;
};

const readKey = (taskId: number, itemKey: string) => 'mylingo.bookhw.' + scope + '.' + taskId + '.' + itemKey;

export async function loadReadingProgress(taskId: number, itemKey: string): Promise<ReadingProgress> {
  try {
    const raw = await kvGet(readKey(taskId, itemKey));
    if (raw) return JSON.parse(raw) as ReadingProgress;
  } catch {
    /* ignore */
  }
  return { good: 0, attempts: 0, bestScore: 0, history: [] };
}

export function saveReadingProgress(taskId: number, itemKey: string, p: ReadingProgress) {
  void kvSet(readKey(taskId, itemKey), JSON.stringify(p));
}

// ------------------------------------------------ автооценка CEFR книги ----

export type BookItem = LibraryBook & { cefr?: BookCefrEstimate };

const cefrKey = (bookId: number) => 'mylingo.bookcefr.' + bookId;
const cefrListeners = new Set<() => void>();
let cefrVersion = 0;

/** Подписка на изменения сохранённых оценок CEFR (для обновления бейджей). */
export function useBookCefrVersion(): number {
  return useSyncExternalStore(
    (cb) => {
      cefrListeners.add(cb);
      return () => cefrListeners.delete(cb);
    },
    () => cefrVersion,
    () => cefrVersion,
  );
}

export async function loadBookCefr(bookId: number): Promise<BookCefrEstimate | null> {
  try {
    const raw = await kvGet(cefrKey(bookId));
    if (!raw) return null;
    const est = JSON.parse(raw) as BookCefrEstimate;
    return est && est.level && est.v === CEFR_ESTIMATE_VERSION ? est : null;
  } catch {
    return null;
  }
}

/** Сохранить оценку CEFR у уже существующей книги. */
export function saveBookCefr(bookId: number, cefr: BookCefrEstimate) {
  void kvSet(cefrKey(bookId), JSON.stringify(cefr)).then(() => {
    cefrVersion += 1;
    cefrListeners.forEach((l) => l());
  });
}

const cefrPending = new Map<number, Promise<BookCefrEstimate | null>>();

/**
 * Вернуть сохранённую оценку книги или посчитать её (лениво) и сохранить.
 * Без force сохранённая оценка не пересчитывается.
 */
export function ensureBookCefr(bookId: number, force = false): Promise<BookCefrEstimate | null> {
  const running = cefrPending.get(bookId);
  if (running && !force) return running;
  const job = (async () => {
    if (!force) {
      const saved = await loadBookCefr(bookId);
      if (saved) return saved;
    }
    try {
      const doc = await bookContent(bookId);
      if (doc.lang && doc.lang.toLowerCase() !== 'en') return null;
      const paragraphs = splitParagraphs(doc.body || '').map((p) => p.text);
      if (!paragraphs.length) return null;
      const est = await estimateBookCefr(paragraphs);
      if (!est.sampleWords) return null;
      saveBookCefr(bookId, est);
      return est;
    } catch {
      return null;
    }
  })();
  cefrPending.set(bookId, job);
  void job.finally(() => {
    if (cefrPending.get(bookId) === job) cefrPending.delete(bookId);
  });
  return job;
}

/** Посчитать и сохранить оценку по уже загруженному тексту (например, при открытии книги). */
export async function rateBookText(bookId: number, body: string, force = false, lang = 'en'): Promise<BookCefrEstimate | null> {
  if (lang && lang.toLowerCase() !== 'en') return null;
  if (!force) {
    const saved = await loadBookCefr(bookId);
    if (saved) return saved;
  }
  const paragraphs = splitParagraphs(body || '').map((p) => p.text);
  if (!paragraphs.length) return null;
  const est = await estimateBookCefr(paragraphs);
  if (!est.sampleWords) return null;
  saveBookCefr(bookId, est);
  return est;
}
