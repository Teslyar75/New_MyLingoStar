/**
 * Загрузка учебного материала для карты уроков через существующий API
 * (D:\Star Typing Web\backend). Ничего на сервере не меняем — только чтение.
 * Если сервер недоступен, уровень собирается из встроенного офлайн-демо.
 */
import {
  API_URL,
  englishCefrLevel,
  getPhrasalVerbs,
  getToken,
  getWordFormation,
  grammarIndex,
  lookupWord,
  setWords,
  wordById,
} from '../api/client';
import type { GrammarLessonRow, PhrasalVerbsResponse, WordFormationResponse } from '../api/client';
import { demoFrequency, demoLevel } from './openCurriculum';
import type { Example, FreqSetId, LevelId, PathItem } from './types';
import { freqTagForRank } from './types';

export type CefrWord = {
  id: number;
  word: string;
  slug: string;
  translation?: string;
  ru?: string;
  ipa?: string;
  pos?: string;
  known?: boolean;
  topic?: string;
  rank?: number;
};

export type LevelSource = {
  level: LevelId;
  offline: boolean;
  unlocked: boolean;
  hint?: string;
  words: CefrWord[];
  grammar: GrammarLessonRow[];
  phrasal: PhrasalVerbsResponse | null;
  formation: WordFormationResponse | null;
  demo?: ReturnType<typeof demoLevel>;
  /** Глаголы уровня для блока «Глаголы (12 времён)» (заполняет lessonBuilder). */
  verbs?: PathItem[];
};

const TIMEOUT_MS = 8000;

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

/** Проверка связи с сервером (без авторизации). */
export async function pingServer(): Promise<boolean> {
  try {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
    const t = setTimeout(() => ctrl?.abort(), 5000);
    const res = await fetch(`${API_URL}/api/health`, { signal: ctrl?.signal });
    clearTimeout(t);
    return res.ok;
  } catch {
    return false;
  }
}

async function loadAllCefr(level: LevelId): Promise<{ words: CefrWord[]; unlocked: boolean; hint?: string }> {
  const words: CefrWord[] = [];
  let offset = 0;
  const limit = 120;
  let unlocked = true;
  let hint: string | undefined;
  for (let guard = 0; guard < 200; guard += 1) {
    const page = await withTimeout(englishCefrLevel(level, { offset, limit, mark: 'all' }));
    if (page.unlocked === false) {
      unlocked = false;
      hint = page.hint;
      break;
    }
    const chunk = (page.words ?? []) as CefrWord[];
    words.push(...chunk);
    offset += chunk.length;
    if (chunk.length === 0 || (page.total != null && offset >= page.total)) break;
  }
  return { words, unlocked, hint };
}

const shared: {
  grammar?: Promise<GrammarLessonRow[]>;
  phrasal?: Promise<PhrasalVerbsResponse>;
  formation?: Promise<WordFormationResponse>;
} = {};

export function loadGrammarIndex(): Promise<GrammarLessonRow[]> {
  if (!shared.grammar) {
    shared.grammar = (async () => {
      const [murphy, advanced] = await Promise.all([
        withTimeout(grammarIndex('murphy')),
        withTimeout(grammarIndex('advanced')).catch(() => null),
      ]);
      const a = (murphy.lessons ?? []).map((l) => ({ ...l, source: 'murphy' as const }));
      const b = (advanced?.lessons ?? []).map((l) => ({ ...l, source: 'advanced' as const }));
      return [...a, ...b];
    })().catch((e) => {
      shared.grammar = undefined;
      throw e;
    });
  }
  return shared.grammar;
}

function loadPhrasal(): Promise<PhrasalVerbsResponse> {
  if (!shared.phrasal) {
    shared.phrasal = withTimeout(getPhrasalVerbs()).catch((e) => {
      shared.phrasal = undefined;
      throw e;
    });
  }
  return shared.phrasal;
}

function loadFormation(): Promise<WordFormationResponse> {
  if (!shared.formation) {
    shared.formation = withTimeout(getWordFormation()).catch((e) => {
      shared.formation = undefined;
      throw e;
    });
  }
  return shared.formation;
}

const levelCache = new Map<LevelId, Promise<LevelSource>>();

export function loadLevelSource(level: LevelId, force = false): Promise<LevelSource> {
  if (force) levelCache.delete(level);
  let p = levelCache.get(level);
  if (!p) {
    p = (async (): Promise<LevelSource> => {
      try {
        const cefr = await loadAllCefr(level);
        const [grammar, phrasal, formation] = await Promise.all([
          loadGrammarIndex().catch(() => [] as GrammarLessonRow[]),
          loadPhrasal().catch(() => null),
          loadFormation().catch(() => null),
        ]);
        if (cefr.words.length === 0 && cefr.unlocked) throw new Error('empty level');
        return { level, offline: false, unlocked: cefr.unlocked, hint: cefr.hint, words: cefr.words, grammar, phrasal, formation };
      } catch {
        return {
          level,
          offline: true,
          unlocked: true,
          words: [],
          grammar: [],
          phrasal: null,
          formation: null,
          demo: demoLevel(level),
        };
      }
    })();
    levelCache.set(level, p);
  }
  return p;
}

export function clearContentCache() {
  levelCache.clear();
  shared.grammar = undefined;
  shared.phrasal = undefined;
  shared.formation = undefined;
  freqRank.clear();
}

// --- Частотные наборы -------------------------------------------------------

const freqRank = new Map<string, number>();

export async function loadFrequencySet(
  setId: FreqSetId,
  max = 20000,
): Promise<{ items: PathItem[]; offline: boolean; total: number }> {
  try {
    const items: PathItem[] = [];
    let offset = 0;
    const limit = 120;
    let total = 0;
    while (offset < max) {
      const page = await withTimeout(setWords(setId, { offset, limit, mark: 'all' }));
      total = page.total ?? total;
      const rows = page.items ?? [];
      for (const r of rows) {
        const rank = r.rank ?? offset + 1;
        if (r.slug) freqRank.set(r.slug, rank);
        items.push({
          key: `w:${r.id || r.slug || r.word}`,
          kind: 'word',
          wordId: r.id || undefined,
          slug: r.slug,
          label: r.word,
          ipa: r.ipa,
          translation: r.translation ?? r.ru,
          rank,
          freqTag: setId === 'dev-interview' ? 'dev-interview' : freqTagForRank(rank) ?? setId,
          serverKnown: !!r.known,
          examples: [],
        });
      }
      offset += rows.length;
      if (rows.length === 0 || (total > 0 && offset >= total)) break;
    }
    if (items.length === 0) throw new Error('empty');
    return { items, offline: false, total };
  } catch {
    const items = demoFrequency(setId);
    return { items, offline: true, total: items.length };
  }
}

/** Ранг частотности слова по slug, если частотный набор уже загружен. */
export function knownRank(slug?: string): number | undefined {
  return slug ? freqRank.get(slug) : undefined;
}

// --- Карточка слова: примеры ---------------------------------------------------

const detailCache = new Map<string, PathItem>();

export async function loadWordDetail(item: PathItem): Promise<PathItem> {
  if (item.kind !== 'word') return item;
  if (item.examples.length > 0 && item.ipa) return item;
  const cached = detailCache.get(item.key);
  if (cached) return { ...item, ...cached, key: item.key };
  try {
    const d = item.wordId ? await withTimeout(wordById(item.wordId)) : await withTimeout(lookupWord(item.label));
    const sentences: Example[] = (d.sentences ?? []).map((s) => ({ en: s.en, ru: s.ru }));
    if (sentences.length === 0 && d.example) sentences.push({ en: d.example, ru: d.example_ru });
    const patch: PathItem = {
      ...item,
      wordId: d.id || item.wordId,
      ipa: d.ipa || item.ipa,
      translation: d.translation || item.translation,
      pos: d.pos || item.pos,
      rank: d.rank ?? item.rank,
      freqTag: item.freqTag ?? freqTagForRank(d.rank),
      serverKnown: d.known ?? item.serverKnown,
      examples: sentences.length ? sentences : item.examples,
    };
    detailCache.set(item.key, patch);
    return patch;
  } catch {
    return item;
  }
}

export async function hasToken(): Promise<boolean> {
  try {
    return !!(await getToken());
  } catch {
    return false;
  }
}
