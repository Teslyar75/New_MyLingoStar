/**
 * Глаголы и спряжение по 12 временам.
 *
 * Источник — существующий API (только чтение, плюс отметки/баллы пользователя):
 *   GET  /api/english/verbs?q=&limit=   — список (limit ≤ 200, offset НЕТ, total = вся база),
 *   GET  /api/english/verbs/{lemma}    — глагол + 12 времён (форма «I …» и пример),
 *   GET  /api/english/verbs/{lemma}/conjugation — 12 × 5 лиц × (утверждение/отрицание/вопрос),
 *   GET  /api/english/verbs/marks, POST /api/english/verbs/mark — отметки «known»/«unknown»,
 *   GET  /api/english/verbs/scores, POST /api/english/verbs/score — баллы произношения <lemma>:<tense>.
 *
 * У списка нет постраничной выдачи: пустой запрос отдаёт только первые 200 глаголов
 * (в основном неправильные). Поэтому вся база (≈1200) собирается поиском по буквам a–z
 * (совпадения с начала слова идут первыми); если какая-то буква упирается в лимит 200,
 * поиск углубляется на вторую букву. Результаты объединяются и сверяются с total.
 *
 * Офлайн: список, карточки и отметки берутся из локального kv-хранилища.
 */
import {
  englishVerb,
  englishVerbConjugation,
  englishVerbs,
  getVerbMarks,
  getVerbScores,
  saveVerbScore,
  setVerbMark,
} from '../api/client';
import type { VerbConjugation, VerbSummary, VerbTense, WordMark } from '../api/client';
import { getUiLanguage } from '../i18n/uiLanguageStore';
import { kvGet, kvSet } from '../storage/kv';
import type { LevelId, PathItem } from './types';
import { LEVELS } from './types';

const TIMEOUT_MS = 10000;
const LIST_LIMIT = 200;
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');
/** Сохранённые переводы — у каждого языка интерфейса свои; у русского ключ прежний. */
const uiSuffix = () => (getUiLanguage() === 'ru' ? '' : '.' + getUiLanguage());
const listCacheKey = () => 'mylingo.verbs.list.v1' + uiSuffix();
const MARKS_CACHE_KEY = 'mylingo.verbs.marks.v1';
const detailKey = (lemma: string) => `mylingo.verbs.detail.v1.${lemma}${uiSuffix()}`;

function withTimeout<T>(p: Promise<T>, ms = TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

export const TENSES_12: Array<{ key: string; en: string; ru: string; group: 'present' | 'past' | 'future' }> = [
  { key: 'present_simple', en: 'Present Simple', ru: 'Настоящее простое', group: 'present' },
  { key: 'present_continuous', en: 'Present Continuous', ru: 'Настоящее длительное', group: 'present' },
  { key: 'present_perfect', en: 'Present Perfect', ru: 'Настоящее совершенное', group: 'present' },
  { key: 'present_perfect_continuous', en: 'Present Perfect Continuous', ru: 'Настоящее совершенное длительное', group: 'present' },
  { key: 'past_simple', en: 'Past Simple', ru: 'Прошедшее простое', group: 'past' },
  { key: 'past_continuous', en: 'Past Continuous', ru: 'Прошедшее длительное', group: 'past' },
  { key: 'past_perfect', en: 'Past Perfect', ru: 'Прошедшее совершенное', group: 'past' },
  { key: 'past_perfect_continuous', en: 'Past Perfect Continuous', ru: 'Прошедшее совершенное длительное', group: 'past' },
  { key: 'future_simple', en: 'Future Simple', ru: 'Будущее простое', group: 'future' },
  { key: 'future_continuous', en: 'Future Continuous', ru: 'Будущее длительное', group: 'future' },
  { key: 'future_perfect', en: 'Future Perfect', ru: 'Будущее совершенное', group: 'future' },
  { key: 'future_perfect_continuous', en: 'Future Perfect Continuous', ru: 'Будущее совершенное длительное', group: 'future' },
];

export const TENSE_GROUP_RU = { present: 'Настоящее', past: 'Прошедшее', future: 'Будущее' } as const;

/** Неправильный ли глагол — по формам V2/V3 (сервер помечает irregular=true почти всем). */
export function isIrregularVerb(v: { lemma: string; v2?: string; v3?: string }): boolean {
  const lemma = v.lemma.trim().toLowerCase();
  const parts = (x?: string) =>
    String(x ?? '')
      .split('/')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
  const v2 = parts(v.v2);
  const v3 = parts(v.v3);
  if (!v2.length && !v3.length) return false;
  const regular = new Set<string>([`${lemma}ed`]);
  if (lemma.endsWith('e')) regular.add(`${lemma}d`);
  if (lemma.endsWith('y')) regular.add(`${lemma.slice(0, -1)}ied`);
  if (lemma.length > 2) regular.add(`${lemma}${lemma[lemma.length - 1]}ed`);
  if (lemma.endsWith('c')) regular.add(`${lemma}ked`);
  const ok2 = v2.length === 0 || v2.every((f) => regular.has(f));
  const ok3 = v3.length === 0 || v3.every((f) => regular.has(f));
  return !(ok2 && ok3);
}

export function verbFormsLabel(v: { lemma: string; v2?: string; v3?: string }): string {
  return [v.lemma, v.v2 || '—', v.v3 || '—'].join(' – ');
}

export function verbKey(lemma: string): string {
  return `v:${lemma.trim().toLowerCase()}`;
}

// --- Список всех глаголов -----------------------------------------------------

export type VerbsCatalog = { verbs: VerbSummary[]; total: number; offline: boolean; cached?: boolean };

let catalogPromise: Promise<VerbsCatalog> | null = null;

/** Сменился язык интерфейса — переводы глаголов нужны на новом. */
export function clearVerbsCache() {
  catalogPromise = null;
  detailCache.clear();
}

async function collectAllVerbs(): Promise<{ verbs: VerbSummary[]; total: number }> {
  const byLemma = new Map<string, VerbSummary>();
  let total = 0;
  const add = (items: VerbSummary[]) => {
    for (const v of items) {
      const lm = String(v.lemma ?? '').trim().toLowerCase();
      if (lm && !byLemma.has(lm)) byLemma.set(lm, { ...v, lemma: lm });
    }
  };
  const first = await withTimeout(englishVerbs('', LIST_LIMIT));
  total = first.total ?? 0;
  add(first.items ?? []);

  const startsWith = (v: VerbSummary, p: string) => String(v.lemma ?? '').toLowerCase().startsWith(p);
  const walk = async (prefix: string, depth: number): Promise<void> => {
    const page = await withTimeout(englishVerbs(prefix, LIST_LIMIT));
    total = page.total ?? total;
    const items = page.items ?? [];
    add(items);
    const prefixHits = items.filter((v) => startsWith(v, prefix)).length;
    // Совпадения «с начала» идут первыми: если их ровно лимит — часть могла не поместиться.
    if (prefixHits >= LIST_LIMIT && depth < 3) {
      for (const ch of LETTERS) await walk(prefix + ch, depth + 1);
    }
  };
  if (byLemma.size < total || total === 0) {
    for (const ch of LETTERS) await walk(ch, 1);
  }
  return { verbs: [...byLemma.values()], total };
}

async function readCachedList(): Promise<VerbSummary[] | null> {
  try {
    const raw = await kvGet(listCacheKey());
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { verbs?: VerbSummary[] };
    return parsed.verbs?.length ? parsed.verbs : null;
  } catch {
    return null;
  }
}

/** Все глаголы базы (с кэшем в памяти и локальной копией для офлайна). */
export function loadAllVerbs(force = false): Promise<VerbsCatalog> {
  if (force) catalogPromise = null;
  if (!catalogPromise) {
    catalogPromise = (async (): Promise<VerbsCatalog> => {
      try {
        const { verbs, total } = await collectAllVerbs();
        if (!verbs.length) throw new Error('empty verbs');
        void kvSet(listCacheKey(), JSON.stringify({ verbs, total, at: Date.now() }));
        return { verbs, total: total || verbs.length, offline: false };
      } catch {
        const cached = await readCachedList();
        if (cached) return { verbs: cached, total: cached.length, offline: false, cached: true };
        return { verbs: [], total: 0, offline: true };
      }
    })();
  }
  return catalogPromise;
}

// --- Отметки глаголов -----------------------------------------------------------

let marksCache: Record<string, WordMark> | null = null;

async function readLocalMarks(): Promise<Record<string, WordMark>> {
  try {
    const raw = await kvGet(MARKS_CACHE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, WordMark>) : {};
  } catch {
    return {};
  }
}

/** Отметки глаголов: сервер, при ошибке — локальная копия. */
export async function loadVerbMarks(force = false): Promise<Record<string, WordMark>> {
  if (marksCache && !force) return marksCache;
  try {
    const r = await withTimeout(getVerbMarks());
    const local = await readLocalMarks();
    // Локальные отметки, сделанные офлайн, не теряем, если сервер их ещё не знает.
    marksCache = { ...local, ...(r.marks ?? {}) };
    void kvSet(MARKS_CACHE_KEY, JSON.stringify(marksCache));
  } catch {
    marksCache = await readLocalMarks();
  }
  return marksCache;
}

/** Поставить отметку глаголу: сначала локально, затем на сервер (если есть связь). */
export async function markVerb(lemma: string, mark: WordMark): Promise<{ synced: boolean }> {
  const lm = lemma.trim().toLowerCase();
  const local = { ...(marksCache ?? (await readLocalMarks())) };
  if (mark) local[lm] = mark;
  else delete local[lm];
  marksCache = local;
  void kvSet(MARKS_CACHE_KEY, JSON.stringify(local));
  try {
    const r = await withTimeout(setVerbMark(lm, mark));
    if (r.marks) {
      marksCache = { ...local, ...r.marks };
      if (!mark) delete marksCache[lm];
      void kvSet(MARKS_CACHE_KEY, JSON.stringify(marksCache));
    }
    return { synced: true };
  } catch {
    return { synced: false };
  }
}

// --- Карточка глагола: 12 времён + таблица спряжения -----------------------------

export type VerbTenseDetail = {
  key: string;
  tense: string;
  tenseRu: string;
  hint?: string;
  group: 'present' | 'past' | 'future';
  /** Форма «I …», например «I will have gone». */
  form: string;
  example?: { en: string; ru?: string };
  affirmative: Record<string, string>;
  negative: Record<string, string>;
  question: Record<string, string>;
};

export type VerbDetail = {
  verb: VerbSummary;
  forms: { v1: string; s: string; v2: string; v3: string; ing: string };
  irregular: boolean;
  persons: Array<{ key: string; label: string }>;
  tenses: VerbTenseDetail[];
  offline: boolean;
};

const detailCache = new Map<string, Promise<VerbDetail>>();

const DEFAULT_PERSONS = [
  { key: 'I', label: 'I' },
  { key: 'you', label: 'you' },
  { key: 'he', label: 'he / she / it' },
  { key: 'we', label: 'we' },
  { key: 'they', label: 'they' },
];

function cleanExample(t: VerbTense): { en: string; ru?: string } | undefined {
  if (t.example?.en) return { en: t.example.en, ru: t.example.ru || undefined };
  return undefined;
}

function buildDetail(
  verb: VerbSummary,
  tenses: VerbTense[],
  conj: VerbConjugation | null,
  offline: boolean,
): VerbDetail {
  const byKey = new Map(tenses.map((t) => [t.key, t]));
  const order = conj?.tenses?.length
    ? conj.tenses.map((t) => {
        const meta = TENSES_12.find((x) => x.key === t.key);
        return { key: t.key, en: t.en, ru: t.ru, group: meta?.group ?? 'present' };
      })
    : TENSES_12;
  // Всегда 12 времён в каноническом порядке: добавляем недостающие из справочника.
  const seen = new Set(order.map((o) => o.key));
  const full = [...order, ...TENSES_12.filter((t) => !seen.has(t.key))];
  const lemma = verb.lemma;
  const list: VerbTenseDetail[] = full.map((o) => {
    const t = byKey.get(o.key);
    const aff = conj?.tables?.affirmative?.[o.key] ?? {};
    return {
      key: o.key,
      tense: t?.tense || o.en,
      tenseRu: t?.tense_ru || o.ru,
      hint: t?.hint,
      group: o.group,
      form: t?.en || aff.I || lemma,
      example: t ? cleanExample(t) : undefined,
      affirmative: aff,
      negative: conj?.tables?.negative?.[o.key] ?? {},
      question: conj?.tables?.question?.[o.key] ?? {},
    };
  });
  return {
    verb,
    forms: conj?.forms ?? {
      v1: lemma,
      s: verb.s ?? '',
      v2: verb.v2 ?? '',
      v3: verb.v3 ?? '',
      ing: verb.ing ?? '',
    },
    irregular: isIrregularVerb(verb),
    persons: conj?.persons?.length ? conj.persons.map((p) => ({ key: p.key, label: p.label })) : DEFAULT_PERSONS,
    tenses: list,
    offline,
  };
}

/** Подробности глагола (12 времён + спряжение), с кэшем в памяти и локально. */
export function loadVerbDetail(lemma: string, fallback?: VerbSummary): Promise<VerbDetail> {
  const lm = lemma.trim().toLowerCase();
  let p = detailCache.get(lm);
  if (!p) {
    p = (async (): Promise<VerbDetail> => {
      try {
        const [detail, conj] = await Promise.all([
          withTimeout(englishVerb(lm)),
          withTimeout(englishVerbConjugation(lm)).catch(() => null),
        ]);
        const built = buildDetail(detail.verb ?? { lemma: lm }, detail.tenses ?? [], conj, false);
        void kvSet(detailKey(lm), JSON.stringify({ verb: detail.verb, tenses: detail.tenses, conj }));
        return built;
      } catch {
        try {
          const raw = await kvGet(detailKey(lm));
          if (raw) {
            const c = JSON.parse(raw) as { verb: VerbSummary; tenses: VerbTense[]; conj: VerbConjugation | null };
            return buildDetail(c.verb, c.tenses ?? [], c.conj ?? null, true);
          }
        } catch {
          /* ignore */
        }
        return buildDetail(fallback ?? { lemma: lm }, [], null, true);
      }
    })();
    detailCache.set(lm, p);
  }
  return p;
}

// --- Баллы произношения по временам ---------------------------------------------

let scoresCache: Promise<Record<string, number>> | null = null;

export function loadVerbScores(): Promise<Record<string, number>> {
  if (!scoresCache) {
    scoresCache = withTimeout(getVerbScores())
      .then((r) => r.scores ?? {})
      .catch(() => {
        scoresCache = null;
        return {};
      });
  }
  return scoresCache;
}

export async function reportVerbScore(lemma: string, tense: string, score: number): Promise<void> {
  try {
    await withTimeout(saveVerbScore(lemma, tense, Math.round(score)));
    scoresCache = null;
  } catch {
    /* офлайн — остаётся локальный прогресс */
  }
}

// --- Распределение глаголов по уровням A1–C2 ------------------------------------

const CEFR_ORDER: Record<string, number> = { A1: 0, A2: 1, B1: 2, B2: 3, C1: 4, C2: 5 };

function byFrequency(a: VerbSummary, b: VerbSummary): number {
  const ra = a.rank && a.rank > 0 ? a.rank : 1e9;
  const rb = b.rank && b.rank > 0 ? b.rank : 1e9;
  if (ra !== rb) return ra - rb;
  return a.lemma.localeCompare(b.lemma);
}

/**
 * Глаголы уровня: частые и базовые неправильные — в A1–A2, следующие по частотности —
 * в B1.1–B2.2, редкие — в C1–C2. Сначала по уровню CEFR глагола, внутри — по рангу.
 */
export function verbsForLevel(all: VerbSummary[], level: LevelId): VerbSummary[] {
  const sorted = all.slice().sort((a, b) => {
    const ca = CEFR_ORDER[(a.cefr ?? '').toUpperCase()] ?? 3;
    const cb = CEFR_ORDER[(b.cefr ?? '').toUpperCase()] ?? 3;
    if (ca !== cb) return ca - cb;
    return byFrequency(a, b);
  });
  const idx = Math.max(0, (LEVELS as readonly string[]).indexOf(level));
  const start = Math.floor((sorted.length * idx) / LEVELS.length);
  const end = Math.floor((sorted.length * (idx + 1)) / LEVELS.length);
  return sorted.slice(start, end);
}

export function verbToItem(v: VerbSummary, level?: LevelId, marks?: Record<string, WordMark>): PathItem {
  const lemma = v.lemma.trim().toLowerCase();
  const irregular = isIrregularVerb(v);
  const mark = marks?.[lemma] ?? v.mark ?? '';
  return {
    key: verbKey(lemma),
    kind: 'verb',
    lemma,
    sourceId: lemma,
    label: lemma,
    translation: v.ru || undefined,
    ipa: v.ipa || undefined,
    v2: v.v2 || undefined,
    v3: v.v3 || undefined,
    s: v.s || undefined,
    ing: v.ing || undefined,
    irregular,
    cefr: v.cefr || undefined,
    rank: v.rank || undefined,
    level: v.cefr || level,
    pos: 'verb',
    detail: `${irregular ? 'Неправильный' : 'Правильный'} · ${verbFormsLabel({ lemma, v2: v.v2, v3: v.v3 })}`,
    verbMark: mark,
    serverKnown: mark === 'known' || !!v.worked,
    examples: [],
  };
}

// --- Офлайн-демо ---------------------------------------------------------------

const DEMO_VERBS: Array<[string, string, string, string, string, number]> = [
  ['be', 'быть', 'was/were', 'been', 'A1', 29],
  ['have', 'иметь, у меня', 'had', 'had', 'A1', 22],
  ['do', 'делать, сделать', 'did', 'done', 'A1', 24],
  ['go', 'идти, ехать', 'went', 'gone', 'A1', 47],
  ['work', 'работать', 'worked', 'worked', 'A1', 151],
  ['see', 'видеть', 'saw', 'seen', 'A1', 60],
  ['make', 'делать, создавать', 'made', 'made', 'A2', 49],
  ['learn', 'учить, узнавать', 'learnt/learned', 'learnt/learned', 'A2', 300],
  ['travel', 'путешествовать', 'travelled', 'travelled', 'A2', 900],
  ['choose', 'выбирать', 'chose', 'chosen', 'B1', 500],
  ['decide', 'решать', 'decided', 'decided', 'B1', 450],
  ['achieve', 'достигать', 'achieved', 'achieved', 'B2', 1500],
  ['overcome', 'преодолевать', 'overcame', 'overcome', 'B2', 3000],
  ['undertake', 'предпринимать', 'undertook', 'undertaken', 'C1', 5000],
  ['withstand', 'выдерживать', 'withstood', 'withstood', 'C2', 11589],
];

export function demoVerbs(level: LevelId): VerbSummary[] {
  const base = level.replace(/\.\d$/, '');
  const near = DEMO_VERBS.filter((d) => d[4] === base);
  const list = near.length ? near : DEMO_VERBS.slice(0, 5);
  return list.map(([lemma, ru, v2, v3, cefr, rank]) => ({ lemma, ru, v2, v3, cefr, rank }));
}
