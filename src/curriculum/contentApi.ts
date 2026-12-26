/**
 * Загрузка учебного материала для карты уроков через существующий API
 * (D:\Star Typing Web\backend). Ничего на сервере не меняем — только чтение.
 * Поддерживает английский (/api/english/*) и все языки Star Typing (/api/languages/{code}/*).
 * Если сервер недоступен, уровень собирается из встроенного офлайн-демо.
 */
import {
  API_URL,
  apiGet,
  contentGrammarIndex,
  contentLookup,
  contentSetWords,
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
import { getStudyLangCode, onStudyLanguageChange } from './languageStore';
import type { StudyLangCode } from './languageStore';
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
  example?: string;
  example_ru?: string;
  sentences?: Array<{ en?: string; text?: string; ru?: string; translation?: string }>;
};

export type LevelSource = {
  lang: StudyLangCode;
  level: LevelId;
  offline: boolean;
  unlocked: boolean;
  hint?: string;
  words: CefrWord[];
  grammar: GrammarLessonRow[];
  phrasal: PhrasalVerbsResponse | null;
  formation: WordFormationResponse | null;
  demo?: ReturnType<typeof demoLevel>;
  verbs?: PathItem[];
};

const TIMEOUT_MS = 10000;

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

export async function pingServer(): Promise<boolean> {
  try {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
    const t = setTimeout(() => ctrl?.abort(), 5000);
    const res = await fetch(API_URL + '/api/health', { signal: ctrl?.signal });
    clearTimeout(t);
    return res.ok;
  } catch {
    return false;
  }
}

type CefrPage = Awaited<ReturnType<typeof englishCefrLevel>> & { blocks?: number; pages?: number; page?: number };

async function loadAllCefr(
  level: LevelId,
  lang: StudyLangCode = getStudyLangCode(),
): Promise<{ words: CefrWord[]; unlocked: boolean; hint?: string }> {
  const words: CefrWord[] = [];
  const seen = new Set<string>();
  let unlocked = true;
  let hint: string | undefined;
  const add = (chunk: CefrWord[]) => {
    for (const w of chunk) {
      const k = (w.id || '') + '|' + (w.slug || '') + '|' + w.word;
      if (seen.has(k)) continue;
      seen.add(k);
      words.push(w);
    }
  };

  if (lang !== 'en') {
    const fetchPluginPage = (page: number) =>
      withTimeout(
        apiGet<CefrPage>(
          '/api/languages/' + encodeURIComponent(lang) + '/cefr/' + encodeURIComponent(level) + '?page=' + page + '&page_size=100',
        ),
      );
    const first = await fetchPluginPage(1);
    if (first.unlocked === false) return { words, unlocked: false, hint: first.hint };
    add((first.words ?? []) as CefrWord[]);
    const totalPages = Math.min(Math.max(1, first.pages ?? 1), 120);
    for (let p = 2; p <= totalPages; p += 4) {
      const batch: Promise<CefrPage>[] = [];
      for (let k = p; k < p + 4 && k <= totalPages; k += 1) batch.push(fetchPluginPage(k));
      const results = await Promise.all(batch);
      for (const res of results) {
        if (res.unlocked === false) {
          unlocked = false;
          hint = res.hint;
          break;
        }
        add((res.words ?? []) as CefrWord[]);
      }
      if (!unlocked) break;
    }
    return { words, unlocked, hint };
  }

  const fetchPage = (block: number, page: number) =>
    withTimeout(
      apiGet<CefrPage>(
        '/api/english/cefr/' + encodeURIComponent(level) + '?block=' + block + '&page=' + page + '&page_size=24&mark=all',
      ),
    );
  const first = await fetchPage(0, 0);
  if (first.unlocked === false) return { words, unlocked: false, hint: first.hint };
  add((first.words ?? []) as CefrWord[]);
  const blocks = Math.max(1, first.blocks ?? 1);
  for (let block = 0; block < blocks && block < 200; block += 1) {
    let pages = block === 0 ? Math.max(1, first.pages ?? 1) : 1;
    for (let page = block === 0 ? 1 : 0; page < pages && page < 50; page += 1) {
      const res = await fetchPage(block, page);
      if (res.unlocked === false) {
        unlocked = false;
        hint = res.hint;
        break;
      }
      if (block !== 0 && page === 0) pages = Math.max(1, res.pages ?? 1);
      add((res.words ?? []) as CefrWord[]);
    }
    if (!unlocked) break;
  }
  return { words, unlocked, hint };
}

const grammarCacheByLang = new Map<StudyLangCode, Promise<GrammarLessonRow[]>>();
const sharedEn: {
  phrasal?: Promise<PhrasalVerbsResponse>;
  formation?: Promise<WordFormationResponse>;
} = {};

export function loadGrammarIndex(lang: StudyLangCode = getStudyLangCode()): Promise<GrammarLessonRow[]> {
  let cached = grammarCacheByLang.get(lang);
  if (!cached) {
    cached = (async () => {
      if (lang === 'en') {
        const [murphy, advanced] = await Promise.all([
          withTimeout(grammarIndex('murphy')),
          withTimeout(grammarIndex('advanced')).catch(() => null),
        ]);
        const a = (murphy.lessons ?? []).map((l) => ({ ...l, source: 'murphy' as const }));
        const b = (advanced?.lessons ?? []).map((l) => ({ ...l, source: 'advanced' as const }));
        return [...a, ...b];
      }
      const res = await withTimeout(contentGrammarIndex(lang));
      return (res.lessons ?? []).map((l) => ({ ...l, source: 'murphy' as const }));
    })().catch((e) => {
      grammarCacheByLang.delete(lang);
      throw e;
    });
    grammarCacheByLang.set(lang, cached);
  }
  return cached;
}

function loadPhrasal(): Promise<PhrasalVerbsResponse> {
  if (!sharedEn.phrasal) {
    sharedEn.phrasal = withTimeout(getPhrasalVerbs()).catch((e) => {
      sharedEn.phrasal = undefined;
      throw e;
    });
  }
  return sharedEn.phrasal;
}

function loadFormation(): Promise<WordFormationResponse> {
  if (!sharedEn.formation) {
    sharedEn.formation = withTimeout(getWordFormation()).catch((e) => {
      sharedEn.formation = undefined;
      throw e;
    });
  }
  return sharedEn.formation;
}

const levelCache = new Map<string, Promise<LevelSource>>();

export function loadLevelSource(
  level: LevelId,
  force = false,
  lang: StudyLangCode = getStudyLangCode(),
): Promise<LevelSource> {
  const cacheKey = lang + ':' + level;
  if (force) levelCache.delete(cacheKey);
  let p = levelCache.get(cacheKey);
  if (!p) {
    p = (async (): Promise<LevelSource> => {
      try {
        const cefr = await loadAllCefr(level, lang);
        const [grammar, phrasal, formation] = await Promise.all([
          loadGrammarIndex(lang).catch(() => [] as GrammarLessonRow[]),
          lang === 'en' ? loadPhrasal().catch(() => null) : Promise.resolve(null),
          lang === 'en' ? loadFormation().catch(() => null) : Promise.resolve(null),
        ]);
        if (cefr.words.length === 0 && cefr.unlocked) throw new Error('empty level');
        return {
          lang,
          level,
          offline: false,
          unlocked: cefr.unlocked,
          hint: cefr.hint,
          words: cefr.words,
          grammar,
          phrasal,
          formation,
        };
      } catch {
        return {
          lang,
          level,
          offline: true,
          unlocked: true,
          words: [],
          grammar: [],
          phrasal: null,
          formation: null,
          demo: lang === 'en' ? demoLevel(level) : undefined,
        };
      }
    })();
    levelCache.set(cacheKey, p);
    // Демо вместо уровня не запоминаем: связь вернётся — откроется настоящий.
    void p.then((src) => {
      if (src.offline && levelCache.get(cacheKey) === p) levelCache.delete(cacheKey);
    });
  }
  return p;
}

export function clearContentCache() {
  levelCache.clear();
  grammarCacheByLang.clear();
  sharedEn.phrasal = undefined;
  sharedEn.formation = undefined;
  freqRank.clear();
  detailCache.clear();
}

onStudyLanguageChange(() => {
  freqRank.clear();
});

const freqRank = new Map<string, number>();

export async function loadFrequencySet(
  setId: FreqSetId | string,
  max = 20000,
  lang: StudyLangCode = getStudyLangCode(),
): Promise<{ items: PathItem[]; offline: boolean; total: number }> {
  try {
    const items: PathItem[] = [];
    let offset = 0;
    const limit = lang === 'en' ? 120 : 100;
    let total = 0;
    const prefix = lang === 'en' ? '' : lang + ':';
    while (offset < max) {
      const page =
        lang === 'en'
          ? await withTimeout(setWords(setId, { offset, limit, mark: 'all' }))
          : await withTimeout(contentSetWords(lang, setId, { offset, limit }));
      total = page.total ?? total;
      const rows = page.items ?? [];
      for (const r of rows) {
        const rank = r.rank ?? offset + 1;
        if (r.slug) freqRank.set(lang + ':' + r.slug, rank);
        const rawSentences = (r as { sentences?: Array<{ en?: string; text?: string; ru?: string; translation?: string }> }).sentences ?? [];
        const examples: Example[] = rawSentences
          .map((s) => ({ en: s.text || s.en || '', ru: s.ru || s.translation || '' }))
          .filter((s) => s.en);
        items.push({
          key: prefix + 'w:' + (r.id || r.slug || r.word),
          kind: 'word',
          wordId: r.id || undefined,
          slug: r.slug,
          label: r.word,
          ipa: r.ipa,
          translation: r.translation ?? r.ru,
          rank,
          freqTag:
            lang === 'en'
              ? setId === 'dev-interview'
                ? 'dev-interview'
                : freqTagForRank(rank) ?? (setId as FreqSetId)
              : undefined,
          serverKnown: !!r.known,
          examples,
        });
      }
      offset += rows.length;
      if (rows.length === 0 || (total > 0 && offset >= total)) break;
    }
    if (items.length === 0) throw new Error('empty');
    return { items, offline: false, total };
  } catch {
    if (lang === 'en') {
      const items = demoFrequency(setId as FreqSetId);
      return { items, offline: true, total: items.length };
    }
    return { items: [], offline: true, total: 0 };
  }
}

export function knownRank(slug?: string, lang: StudyLangCode = getStudyLangCode()): number | undefined {
  return slug ? freqRank.get(lang + ':' + slug) : undefined;
}

const detailCache = new Map<string, PathItem>();

export async function loadWordDetail(item: PathItem, lang: StudyLangCode = getStudyLangCode()): Promise<PathItem> {
  if (item.kind !== 'word') return item;
  if (item.examples.length > 0 && (lang !== 'en' || item.ipa)) return item;
  const cacheKey = lang + ':' + item.key;
  const cached = detailCache.get(cacheKey);
  if (cached) return { ...item, ...cached, key: item.key };
  try {
    const d =
      lang === 'en'
        ? item.wordId
          ? await withTimeout(wordById(item.wordId))
          : await withTimeout(lookupWord(item.label))
        : await withTimeout(contentLookup(lang, item.label));
    const sentences: Example[] = (d.sentences ?? [])
      .map((s) => ({
        en: (s as { text?: string; en?: string }).text || s.en || '',
        ru: s.ru || (s as { translation?: string }).translation || '',
      }))
      .filter((s) => s.en);
    if (sentences.length === 0 && d.example) sentences.push({ en: d.example, ru: d.example_ru });
    const patch: PathItem = {
      ...item,
      wordId: d.id || item.wordId,
      ipa: d.ipa || item.ipa,
      translation: d.translation || (d as { ru?: string }).ru || item.translation,
      pos: d.pos || item.pos,
      rank: d.rank ?? item.rank,
      freqTag: lang === 'en' ? item.freqTag ?? freqTagForRank(d.rank) : item.freqTag,
      serverKnown: d.known ?? item.serverKnown,
      examples: sentences.length ? sentences : item.examples,
    };
    detailCache.set(cacheKey, patch);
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