/**
 * Автооценка уровня CEFR (A1–C2) для любой книги.
 *
 * Словарь «слово → уровень» собирается из тех же CEFR-наборов общего сервера,
 * что и вкладка «Наборы» (/api/english/cefr/{level}, уровни сервера A1, A2, B1.1, B1.2,
 * B2.1, B2.2, C1, C2 — всего 8 648 слов). Карта кэшируется в памяти и в хранилище
 * (AsyncStorage / localStorage). Сервер не отдаёт слова уровней, закрытых для ученика,
 * поэтому недостающие уровни дополняются встроенным словарём cefrLexicon.ts —
 * оценка работает и без сервера. Если слово есть на нескольких уровнях, берётся самый лёгкий.
 */
import { apiGet, getToken } from '../api/client';
import { kvGet, kvSet } from '../storage/kv';
import { lemmaCandidates, normalizeWord, splitSentences, tokenize } from './bookText';
import { FALLBACK_CEFR_WORDS } from './cefrLexicon';

export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export const CEFR_LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export type LevelStat = { count: number; pct: number };

export type BookCefrEstimate = {
  level: CefrLevel;
  /** Доля распознанных слов, покрытая уровнями A1…level, %. */
  coveragePct: number;
  /** Текст бейджа, например «B1 · 84% слов A1–B1». */
  summary: string;
  distribution: Record<CefrLevel, LevelStat>;
  /** Доля слов выборки, которых нет в словаре CEFR (имена, редкие слова), %. */
  unknownPct: number;
  /** Сколько слов выборки проанализировано. */
  sampleWords: number;
  /** Средняя длина предложения в словах. */
  avgSentence: number;
  /** full — все уровни с сервера, mixed — часть уровней из встроенного словаря, offline — только встроенный. */
  source: 'full' | 'mixed' | 'offline';
  /** Версия алгоритма: при изменении старые оценки пересчитываются. */
  v: number;
};

export const CEFR_ESTIMATE_VERSION = 1;

export const CEFR_COLORS: Record<CefrLevel, string> = {
  A1: '#2e9e5b',
  A2: '#6aa832',
  B1: '#2f7fd6',
  B2: '#7b5cd6',
  C1: '#d9822b',
  C2: '#c9414f',
};

const RANK: Record<CefrLevel, number> = { A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6 };

/** Уровни сервера → уровень CEFR (B1 и B2 на сервере разбиты на две части). */
const SERVER_LEVELS: Array<{ id: string; level: CefrLevel }> = [
  { id: 'A1', level: 'A1' },
  { id: 'A2', level: 'A2' },
  { id: 'B1.1', level: 'B1' },
  { id: 'B1.2', level: 'B1' },
  { id: 'B2.1', level: 'B2' },
  { id: 'B2.2', level: 'B2' },
  { id: 'C1', level: 'C1' },
  { id: 'C2', level: 'C2' },
];

const CACHE_KEY = 'mylingo.cefrmap.v1';
const SAMPLE_TOKENS = 6000;
/** Порог накопительного покрытия для определения уровня. */
const COVERAGE_THRESHOLD = 0.82;

type CefrMap = Map<string, number>;

let memoryMap: { map: CefrMap; source: BookCefrEstimate['source']; complete: boolean; tokenKey: string } | null = null;
let loading: Promise<{ map: CefrMap; source: BookCefrEstimate['source'] }> | null = null;

function putLowest(map: CefrMap, word: string, rank: number) {
  const w = normalizeWord(word);
  if (!w) return;
  const prev = map.get(w);
  if (prev == null || rank < prev) map.set(w, rank);
}

/** Встроенный словарь: уровень → список слов. */
function fallbackByLevel(): Record<CefrLevel, string[]> {
  const out = {} as Record<CefrLevel, string[]>;
  for (const lv of CEFR_LEVELS) {
    const words = (FALLBACK_CEFR_WORDS[lv] ?? '').split(' ').filter(Boolean);
    const phrases = (FALLBACK_CEFR_WORDS[lv + '_PHRASES'] ?? '').split('|').filter(Boolean);
    out[lv] = [...words, ...phrases];
  }
  return out;
}

type ServerPage = { words?: Array<{ word?: string; slug?: string }>; unlocked?: boolean; blocks?: number; pages?: number };

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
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

/** Все слова одного уровня сервера (block × page, по 24 слова). null — уровень закрыт или недоступен. */
async function fetchServerLevel(id: string): Promise<string[] | null> {
  const page = (block: number, p: number) =>
    withTimeout(
      apiGet<ServerPage>('/api/english/cefr/' + encodeURIComponent(id) + '?block=' + block + '&page=' + p + '&page_size=24&mark=all'),
      10000,
    );
  const first = await page(0, 0);
  if (first.unlocked === false) return null;
  const words: string[] = [];
  const add = (rows?: Array<{ word?: string; slug?: string }>) => {
    for (const w of rows ?? []) {
      const s = (w.word || w.slug || '').trim();
      if (s) words.push(s);
    }
  };
  add(first.words);
  const blocks = Math.max(1, first.blocks ?? 1);
  for (let block = 0; block < Math.min(blocks, 200); block += 1) {
    let pages = block === 0 ? Math.max(1, first.pages ?? 1) : 1;
    for (let p = block === 0 ? 1 : 0; p < Math.min(pages, 60); p += 1) {
      const res = await page(block, p);
      if (res.unlocked === false) return null;
      if (block !== 0 && p === 0) pages = Math.max(1, res.pages ?? 1);
      add(res.words);
    }
  }
  return words.length ? words : null;
}

type StoredMap = { levels: Partial<Record<string, string[]>>; savedAt: number };

async function readStored(): Promise<StoredMap | null> {
  try {
    const raw = await kvGet(CACHE_KEY);
    return raw ? (JSON.parse(raw) as StoredMap) : null;
  } catch {
    return null;
  }
}

/**
 * Загрузить (или взять из кэша) карту «слово → ранг CEFR».
 * Порядок: память → хранилище → сервер; недостающие уровни — из встроенного словаря.
 */
export async function loadCefrMap(): Promise<{ map: CefrMap; source: BookCefrEstimate['source'] }> {
  let tokenKey = '';
  try {
    tokenKey = (await getToken()) ? 'user' : 'guest';
  } catch {
    tokenKey = 'guest';
  }
  if (memoryMap && (memoryMap.complete || memoryMap.tokenKey === tokenKey)) {
    return { map: memoryMap.map, source: memoryMap.source };
  }
  if (loading) return loading;
  loading = (async () => {
    const serverWords: Partial<Record<string, string[]>> = {};
    const stored = await readStored();
    if (stored?.levels) Object.assign(serverWords, stored.levels);
    const missing = SERVER_LEVELS.filter((s) => !(serverWords[s.id]?.length));
    let changed = false;
    // Уровни грузим по очереди: первый закрытый уровень означает, что следующие тоже закрыты.
    let locked = false;
    for (const s of missing) {
      if (locked) break;
      try {
        const rows = await fetchServerLevel(s.id);
        if (rows) {
          serverWords[s.id] = rows;
          changed = true;
        } else locked = true;
      } catch {
        break; // сервер недоступен
      }
    }
    if (changed) void kvSet(CACHE_KEY, JSON.stringify({ levels: serverWords, savedAt: Date.now() } satisfies StoredMap));

    const map: CefrMap = new Map();
    const fallback = fallbackByLevel();
    let fromServer = 0;
    for (const lv of CEFR_LEVELS) {
      const ids = SERVER_LEVELS.filter((s) => s.level === lv);
      const complete = ids.every((s) => (serverWords[s.id]?.length ?? 0) > 0);
      if (complete) {
        fromServer += 1;
        for (const s of ids) for (const w of serverWords[s.id] ?? []) putLowest(map, w, RANK[lv]);
      }
      // Встроенный словарь добавляем всегда: он дополняет пропуски и не повышает уровень слова.
      for (const w of fallback[lv]) putLowest(map, w, RANK[lv]);
    }
    const source: BookCefrEstimate['source'] = fromServer === CEFR_LEVELS.length ? 'full' : fromServer > 0 ? 'mixed' : 'offline';
    memoryMap = { map, source, complete: fromServer === CEFR_LEVELS.length, tokenKey };
    return { map, source };
  })();
  try {
    return await loading;
  } finally {
    loading = null;
  }
}

/** Ранг слова (1..6) или 0, если слова нет в словаре CEFR. */
function rankOf(map: CefrMap, raw: string): number {
  for (const c of lemmaCandidates(raw)) {
    const r = map.get(c);
    if (r) return r;
  }
  // Дефисные слова: проверяем части («well-known» → well, known) — берём самую сложную найденную.
  const w = normalizeWord(raw);
  if (w.includes('-')) {
    let best = 0;
    for (const part of w.split('-')) {
      if (part.length < 2) continue;
      let pr = 0;
      for (const c of lemmaCandidates(part)) {
        const r = map.get(c);
        if (r) {
          pr = r;
          break;
        }
      }
      if (!pr) return 0;
      best = Math.max(best, pr);
    }
    return best;
  }
  return 0;
}

const FRONT_MATTER = /^\s*(\[illustration[^\]]*\]|contents|table of contents)\s*$/i;

function levelLabelRange(level: CefrLevel): string {
  return level === 'A1' ? 'A1' : 'A1–' + level;
}

/**
 * Оценить уровень книги по выборке до первых 6 000 слов.
 * Уровень — самый лёгкий, на котором покрыто ≥ 82% распознанных слов (с поправкой
 * на долю слов вне словаря и на длину предложений).
 */
export async function estimateBookCefr(paragraphs: string[]): Promise<BookCefrEstimate> {
  const { map, source } = await loadCefrMap();

  const tokens: string[] = [];
  /** true — слово стоит не в начале предложения и написано с заглавной буквы (имя собственное). */
  const caps: boolean[] = [];
  let sentenceCount = 0;
  let sentenceWords = 0;
  let started = false;
  for (const para of paragraphs) {
    const text = (para || '').trim();
    if (!text) continue;
    if (FRONT_MATTER.test(text) || /^\[illustration/i.test(text)) continue;
    // Шапка Gutenberg до «*** START OF …» — пропускаем, если она есть в начале.
    if (!started && /^\*\*\*\s*START OF/i.test(text)) {
      started = true;
      tokens.length = 0;
      sentenceCount = 0;
      sentenceWords = 0;
      continue;
    }
    if (/^\*\*\*\s*END OF/i.test(text)) break;
    const words: string[] = [];
    const wordCaps: boolean[] = [];
    let sentenceStart = true;
    for (const tok of tokenize(text)) {
      if (!tok.word) {
        if (/[.!?…]/.test(tok.text)) sentenceStart = true;
        continue;
      }
      words.push(tok.text);
      wordCaps.push(!sentenceStart && /^[A-Z]/.test(tok.text) && tok.text !== tok.text.toUpperCase());
      sentenceStart = false;
    }
    for (const s of splitSentences(text)) {
      const n = tokenize(s).filter((t) => t.word).length;
      if (n > 0) {
        sentenceCount += 1;
        sentenceWords += n;
      }
    }
    words.forEach((w, wi) => {
      const norm = normalizeWord(w);
      if (!norm || /\d/.test(norm)) return;
      if (norm.replace(/[^a-z]/g, '').length < 2 && norm !== 'a' && norm !== 'i') return;
      tokens.push(w);
      caps.push(wordCaps[wi] ?? false);
    });
    if (tokens.length >= SAMPLE_TOKENS) break;
  }
  const sample = tokens.slice(0, SAMPLE_TOKENS);
  const sampleCaps = caps.slice(0, SAMPLE_TOKENS);

  const counts: Record<CefrLevel, number> = { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 };
  let unknown = 0;
  let proper = 0;
  sample.forEach((w, wi) => {
    const r = rankOf(map, w);
    if (r) {
      counts[CEFR_LEVELS[r - 1]] += 1;
      return;
    }
    // Слово с заглавной буквы не в начале предложения — скорее всего имя собственное, не усложняет текст.
    if (sampleCaps[wi]) proper += 1;
    unknown += 1;
  });
  const total = sample.length;
  const recognized = total - unknown;

  const distribution = {} as Record<CefrLevel, LevelStat>;
  for (const lv of CEFR_LEVELS) {
    distribution[lv] = { count: counts[lv], pct: total ? Math.round((counts[lv] * 1000) / total) / 10 : 0 };
  }

  // Знаменатель покрытия: распознанные слова + слова вне словаря (кроме имён собственных),
  // которые считаем сложнее C2.
  const hardUnknown = Math.max(0, unknown - proper);
  const denom = recognized + hardUnknown;
  const avgSentence = sentenceCount ? Math.round((sentenceWords / sentenceCount) * 10) / 10 : 0;

  let idx = CEFR_LEVELS.length - 1;
  let cum = 0;
  const cumAt: number[] = [];
  for (let i = 0; i < CEFR_LEVELS.length; i += 1) {
    cum += counts[CEFR_LEVELS[i]];
    cumAt.push(denom ? cum / denom : 0);
  }
  for (let i = 0; i < CEFR_LEVELS.length; i += 1) {
    if (cumAt[i] >= COVERAGE_THRESHOLD) {
      idx = i;
      break;
    }
  }
  // Поправка на длину предложений: длинные предложения сложнее при том же словаре.
  if (avgSentence >= 24 && idx < CEFR_LEVELS.length - 1) idx += 1;
  else if (avgSentence > 0 && avgSentence <= 7 && idx > 0 && cumAt[idx - 1] >= COVERAGE_THRESHOLD - 0.06) idx -= 1;

  const level = CEFR_LEVELS[idx];
  const coveragePct = Math.round((cumAt[idx] ?? 0) * 100);
  return {
    level,
    coveragePct,
    summary: level + ' · ' + coveragePct + '% слов ' + levelLabelRange(level),
    distribution,
    unknownPct: total ? Math.round((unknown * 100) / total) : 0,
    sampleWords: total,
    avgSentence,
    source,
    v: CEFR_ESTIMATE_VERSION,
  };
}
