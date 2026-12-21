/**
 * Каталог вкладки «Наборы»: уровни CEFR A1–C2, частотные наборы и остальные
 * разделы вкладки «Учить» из Star Typing Mobile (глаголы 12 времён, грамматика,
 * фразовые глаголы, словообразование). Только чтение общего API; ключи карточек
 * совпадают с ключами карты уроков, поэтому прогресс общий для всего приложения.
 */
import {
  contentCefrLevels,
  contentSets,
  getPhrasalVerbs,
  getWordFormation,
  type CefrLevelRow,
  type EnglishSet,
  type GrammarLessonRow,
  type WordFormationCategory,
} from '../api/client';
import { loadFrequencySet, loadGrammarIndex, loadLevelSource, type CefrWord } from './contentApi';
import { getStudyLangCode, languageByCode } from './languageStore';
import type { StudyLangCode } from './languageStore';
import { demoLevel } from './openCurriculum';
import { demoVerbs, loadAllVerbs, loadVerbMarks, verbToItem } from './verbsApi';
import { FREQ_SETS, LEVELS } from './types';
import type { FreqSetId, LevelId, PathItem } from './types';

export type CefrSetData = {
  level: LevelId;
  items: PathItem[];
  offline: boolean;
  unlocked: boolean;
  hint?: string;
};

export type ListData = { items: PathItem[]; offline: boolean; cached?: boolean };

export type FormationData = ListData & { categories: WordFormationCategory[] };

export type HubData = {
  cefr: CefrLevelRow[];
  sets: EnglishSet[];
  offline: boolean;
};

function cefrWordItem(w: CefrWord, level: LevelId, lang: StudyLangCode = getStudyLangCode()): PathItem {
  const prefix = lang === 'en' ? '' : lang + ':';
  const examples = (w.sentences ?? [])
    .map((s) => ({ en: s.text || s.en || '', ru: s.ru || s.translation || '' }))
    .filter((s) => s.en);
  if (!examples.length && w.example) examples.push({ en: w.example, ru: w.example_ru ?? '' });
  return {
    key: prefix + 'w:' + (w.id || w.slug || w.word),
    kind: 'word',
    wordId: w.id || undefined,
    slug: w.slug,
    label: w.word,
    ipa: w.ipa,
    translation: w.translation ?? w.ru,
    pos: w.pos,
    topic: w.topic,
    level,
    rank: w.rank,
    serverKnown: !!w.known,
    examples,
  };
}

const cefrCache = new Map<string, Promise<CefrSetData>>();

/** Все слова уровня CEFR (целиком, как набор). */
export function loadCefrSet(
  level: LevelId,
  force = false,
  lang: StudyLangCode = getStudyLangCode(),
): Promise<CefrSetData> {
  const cacheKey = lang + ':' + level;
  if (force) cefrCache.delete(cacheKey);
  let p = cefrCache.get(cacheKey);
  if (!p) {
    p = loadLevelSource(level, force, lang).then((src): CefrSetData => {
      if (src.offline && src.demo) {
        return { level, items: src.demo.words, offline: true, unlocked: true };
      }
      return {
        level,
        items: src.words.map((w) => cefrWordItem(w, level, lang)),
        offline: src.offline,
        unlocked: src.unlocked,
        hint: src.hint,
      };
    });
    cefrCache.set(cacheKey, p);
  }
  return p;
}

/** Сводка для плашек: уровни CEFR и частотные/экзаменационные наборы активного языка. */
export async function loadSetsHub(lang: StudyLangCode = getStudyLangCode()): Promise<HubData> {
  const info = languageByCode(lang);
  const [cefr, sets] = await Promise.all([
    contentCefrLevels(lang).then((d) => d.levels ?? []).catch(() => null),
    contentSets(lang).catch(() => null),
  ]);
  const cefrRows: CefrLevelRow[] =
    cefr && cefr.length
      ? cefr
      : info.cefrLevels.map((id) => ({
          id,
          total: lang === 'en' ? demoLevel(id).words.length : 0,
          known: 0,
          unlocked: true,
        }));
  const setRows: EnglishSet[] =
    sets && sets.length
      ? sets
      : lang === 'en'
        ? FREQ_SETS.map((f) => ({ id: f.id, title: f.title, total: 0, known: 0, unlocked: true }))
        : [];
  return { cefr: cefrRows, sets: setRows, offline: !cefr && !sets };
}

export function loadFreqSet(
  setId: string,
  lang: StudyLangCode = getStudyLangCode(),
): Promise<ListData & { total: number }> {
  return loadFrequencySet(setId as FreqSetId, 20000, lang);
}

let verbsCache: Promise<ListData> | null = null;

/** Все глаголы (≈1 197) с отметками сервера. */
export function loadVerbsSet(force = false): Promise<ListData> {
  if (force) verbsCache = null;
  if (!verbsCache) {
    verbsCache = (async (): Promise<ListData> => {
      const [cat, marks] = await Promise.all([loadAllVerbs(force), loadVerbMarks(force).catch(() => ({}))]);
      if (cat.verbs.length) {
        return { items: cat.verbs.map((v) => verbToItem(v, undefined, marks)), offline: false, cached: cat.cached };
      }
      const demo = LEVELS.flatMap((lv) => demoVerbs(lv));
      const seen = new Set<string>();
      const items = demo
        .filter((v) => (seen.has(v.lemma) ? false : (seen.add(v.lemma), true)))
        .map((v) => verbToItem(v, undefined, marks));
      return { items, offline: true };
    })();
  }
  return verbsCache;
}

function grammarItem(g: GrammarLessonRow, lang: StudyLangCode = getStudyLangCode()): PathItem {
  const src = g.source === 'advanced' ? 'advanced' : 'murphy';
  const num =
    typeof g.n === 'number'
      ? lang === 'en'
        ? 'U' + g.n
        : ((g.level || '') + ' #' + g.n).trim()
      : String(g.n).toUpperCase();
  const prefix = lang === 'en' ? '' : lang + ':';
  return {
    key: prefix + 'g:' + src + ':' + g.id,
    kind: 'grammar',
    sourceId: g.id,
    grammarSource: src,
    label: num + ' · ' + g.title,
    detail: g.summary || g.en,
    level: g.level,
    topic: g.module,
    serverKnown: !!g.worked,
    examples: [],
  };
}

const grammarCacheByLang = new Map<StudyLangCode, Promise<ListData>>();

/** Все уроки грамматики активного языка. */
export function loadGrammarSet(force = false, lang: StudyLangCode = getStudyLangCode()): Promise<ListData> {
  if (force) grammarCacheByLang.delete(lang);
  let p = grammarCacheByLang.get(lang);
  if (!p) {
    p = loadGrammarIndex(lang)
      .then((rows): ListData => ({ items: rows.map((r) => grammarItem(r, lang)), offline: false }))
      .catch((): ListData => {
        if (lang !== 'en') return { items: [], offline: true };
        const items = LEVELS.flatMap((lv) => demoLevel(lv).grammar);
        const seen = new Set<string>();
        return { items: items.filter((x) => (seen.has(x.key) ? false : (seen.add(x.key), true))), offline: true };
      });
    grammarCacheByLang.set(lang, p);
  }
  return p;
}

let phrasalCache: Promise<ListData> | null = null;

/** Все фразовые глаголы (связки) с примерами. */
export function loadPhrasalSet(force = false): Promise<ListData> {
  if (force) phrasalCache = null;
  if (!phrasalCache) {
    phrasalCache = getPhrasalVerbs()
      .then((res): ListData => {
        const known = res.known_ids ?? [];
        const items = (res.verbs ?? []).flatMap((v) =>
          (v.entries ?? []).map<PathItem>((e) => ({
            key: `p:${e.id}`,
            kind: 'phrasal',
            sourceId: e.id,
            label: e.phrase,
            translation: e.meaning_ru,
            detail: `${v.verb} — ${v.ru}`,
            topic: v.verb,
            level: e.level,
            serverKnown: known.includes(e.id),
            examples: (e.examples ?? []).map((x) => ({ en: x.en, ru: x.ru })),
          })),
        );
        if (!items.length) throw new Error('empty');
        return { items, offline: false };
      })
      .catch((): ListData => {
        const items = LEVELS.flatMap((lv) => demoLevel(lv).phrasal);
        const seen = new Set<string>();
        return { items: items.filter((x) => (seen.has(x.key) ? false : (seen.add(x.key), true))), offline: true };
      });
  }
  return phrasalCache;
}

let formationCache: Promise<FormationData> | null = null;

/** Всё словообразование: префиксы, суффиксы, конверсия, сложные слова, семейства. */
export function loadFormationSet(force = false): Promise<FormationData> {
  if (force) formationCache = null;
  if (!formationCache) {
    formationCache = getWordFormation()
      .then((res): FormationData => {
        const items = (res.entries ?? []).map<PathItem>((e) => ({
          key: `f:${e.id}`,
          kind: 'formation',
          sourceId: e.id,
          label: e.base && e.derived ? `${e.base} → ${e.derived}` : e.derived || e.base || e.id,
          translation: e.meaning_ru,
          detail: [e.affix, e.rule].filter(Boolean).join(' · '),
          ipa: e.ipa,
          level: e.level,
          topic: e.category,
          serverKnown: !!e.known,
          examples: e.example_en ? [{ en: e.example_en, ru: e.example_ru }] : [],
        }));
        if (!items.length) throw new Error('empty');
        return { items, categories: res.categories ?? [], offline: false };
      })
      .catch((): FormationData => {
        const items = LEVELS.flatMap((lv) => demoLevel(lv).formation);
        const seen = new Set<string>();
        return {
          items: items.filter((x) => (seen.has(x.key) ? false : (seen.add(x.key), true))),
          categories: [],
          offline: true,
        };
      });
  }
  return formationCache;
}

export function clearSetsCache() {
  cefrCache.clear();
  verbsCache = null;
  grammarCacheByLang.clear();
  phrasalCache = null;
  formationCache = null;
}
