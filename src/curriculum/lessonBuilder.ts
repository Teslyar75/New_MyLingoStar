/**
 * Генератор уроков A1–C2.
 *
 * Урок = тематический блок слов уровня CEFR + частотные слова этих же слов +
 * грамматика (Мёрфи / Advanced) + глаголы (спряжение по 12 временам) + фразовые глаголы +
 * словообразование уровня.
 * A1–B2 делятся по темам из данных CEFR (`topic`), C1–C2 (и слова без темы)
 * режутся на уроки по 25–35 слов с названиями из открытой программы.
 */
import type { GrammarLessonRow } from '../api/client';
import { loadLevelSource, type CefrWord, type LevelSource } from './contentApi';
import { getStudyLangCode } from './languageStore';
import type { StudyLangCode } from './languageStore';
import { demoVerbs, loadAllVerbs, loadVerbMarks, verbToItem, verbsForLevel } from './verbsApi';
import { OPEN_TOPICS, POS_TOPICS, TOPIC_GRAMMAR_HINTS, posTopicTitle } from './openCurriculum';
import type { Lesson, LessonBlock, LevelCurriculum, LevelId, PathItem } from './types';
import { LEVEL_TITLES, baseLevel, freqTagForRank } from './types';

const TARGET_LESSON_SIZE = 30;
const MIN_TOPIC_SIZE = 8;
/** Сколько глаголов кладём в урок (если глаголов уровня хватает). */
const VERBS_PER_LESSON = 6;

function wordItem(w: CefrWord, level: LevelId, lang: StudyLangCode = 'en'): PathItem {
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
    serverKnown: !!w.known,
    examples,
  };
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

type Draft = { title: string; subtitle?: string; words: PathItem[] };

/** Делит слова уровня на уроки. */
export function splitIntoLessons(level: LevelId, words: PathItem[]): Draft[] {
  const drafts: Draft[] = [];
  const themed = new Map<string, PathItem[]>();
  const rest: PathItem[] = [];
  const posGroups = new Map<string, PathItem[]>();

  for (const w of words) {
    const t = (w.topic ?? '').trim();
    if (!t) rest.push(w);
    else if (POS_TOPICS.has(t)) {
      if (!posGroups.has(t)) posGroups.set(t, []);
      posGroups.get(t)!.push(w);
    } else {
      if (!themed.has(t)) themed.set(t, []);
      themed.get(t)!.push(w);
    }
  }

  // Маленькие темы объединяем в «Разное».
  const misc: PathItem[] = [];
  const topics = [...themed.entries()].sort((a, b) => b[1].length - a[1].length);
  for (const [topic, list] of topics) {
    if (list.length < MIN_TOPIC_SIZE) {
      misc.push(...list);
      continue;
    }
    const parts = chunk(list, TARGET_LESSON_SIZE + 5 > list.length ? list.length : TARGET_LESSON_SIZE);
    parts.forEach((p, i) =>
      drafts.push({ title: parts.length > 1 ? `${topic} · часть ${i + 1}` : topic, subtitle: `Тема: ${topic}`, words: p }),
    );
  }
  if (misc.length) {
    chunk(misc, TARGET_LESSON_SIZE).forEach((p, i, all) =>
      drafts.push({ title: all.length > 1 ? `Разные темы · часть ${i + 1}` : 'Разные темы', words: p }),
    );
  }
  for (const [topic, list] of posGroups) {
    const parts = chunk(list, TARGET_LESSON_SIZE);
    parts.forEach((p, i) => drafts.push({ title: posTopicTitle(topic, i + 1, parts.length), words: p }));
  }

  // Слова без темы (C1–C2): уроки по ~30 слов с названиями открытой программы.
  if (rest.length) {
    const names = OPEN_TOPICS[level] ?? OPEN_TOPICS[(level + '.1') as LevelId] ?? OPEN_TOPICS.B1 ?? ['Тематический урок'];
    const count = Math.max(1, Math.ceil(rest.length / TARGET_LESSON_SIZE));
    const size = Math.ceil(rest.length / count);
    chunk(rest, size).forEach((p, i) => {
      const name = names[i % names.length];
      const round = Math.floor(i / names.length);
      drafts.push({ title: round ? `${name} · ${round + 1}` : name, subtitle: 'Тематический урок', words: p });
    });
  }
  return drafts;
}

function grammarItem(g: GrammarLessonRow, lang: StudyLangCode = 'en'): PathItem {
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
    label: `${num} · ${g.title}`,
    detail: g.summary || g.en,
    level: g.level,
    topic: g.module,
    serverKnown: !!g.worked,
    examples: [],
  };
}

function grammarPool(level: LevelId, rows: GrammarLessonRow[]): GrammarLessonRow[] {
  const base = baseLevel(level);
  const half = level.endsWith('.2') ? 2 : level.endsWith('.1') ? 1 : 0;
  let pool = rows.filter((g) => (g.level || '').toUpperCase().startsWith(base));
  if (half && pool.length > 2) {
    const mid = Math.ceil(pool.length / 2);
    pool = half === 1 ? pool.slice(0, mid) : pool.slice(mid);
  }
  return pool;
}

function pickGrammar(draft: Draft, pool: GrammarLessonRow[], cursor: number, n: number, lang: StudyLangCode = 'en'): { items: PathItem[]; cursor: number } {
  if (!pool.length) return { items: [], cursor };
  const hint = TOPIC_GRAMMAR_HINTS.find((h) => h.topic.test(draft.title));
  const picked: GrammarLessonRow[] = [];
  if (hint) {
    for (const g of pool) if (picked.length < n && hint.modules.includes(g.module)) picked.push(g);
  }
  let c = cursor;
  while (picked.length < n && c < cursor + pool.length) {
    const g = pool[c % pool.length];
    if (!picked.includes(g)) picked.push(g);
    c += 1;
  }
  return { items: picked.map((g) => grammarItem(g, lang)), cursor: c };
}

/**
 * Глаголы урока i из n: подряд идущие куски по частотности; если глаголов меньше,
 * чем 5 на урок, берём «окно» из 5–6 глаголов со сдвигом (глагол может повториться
 * в соседнем уроке — прогресс у него общий по ключу v:<lemma>).
 */
function verbsForLesson(pool: PathItem[], n: number, i: number): PathItem[] {
  if (!n || !pool.length) return [];
  if (pool.length >= n * 5) {
    const size = Math.min(8, Math.ceil(pool.length / n));
    const start = Math.floor((i * pool.length) / n);
    const end = Math.min(pool.length, Math.max(start + size, Math.floor(((i + 1) * pool.length) / n)));
    return pool.slice(start, Math.min(end, start + 8));
  }
  const size = Math.min(pool.length, VERBS_PER_LESSON);
  const start = Math.floor((i * pool.length) / n);
  const out: PathItem[] = [];
  for (let k = 0; k < size; k += 1) out.push(pool[(start + k) % pool.length]);
  return out;
}

function distribute<T>(all: T[], lessons: number, i: number): T[] {
  if (!lessons) return [];
  return all.filter((_, k) => k % lessons === i);
}

export function buildLevel(src: LevelSource): LevelCurriculum {
  const level = src.level;
  let drafts: Draft[];
  let grammar: PathItem[][] = [];
  let phrasalAll: PathItem[] = [];
  let formationAll: PathItem[] = [];
  let verbsAll: PathItem[] = [];

  if (src.offline && src.demo) {
    const byTopic = new Map<string, PathItem[]>();
    for (const w of src.demo.words) {
      const t = w.topic ?? 'Урок';
      if (!byTopic.has(t)) byTopic.set(t, []);
      byTopic.get(t)!.push(w);
    }
    drafts = [...byTopic.entries()].map(([title, words]) => ({ title, words }));
    grammar = drafts.map((_, i) => (i === 0 ? src.demo!.grammar : src.demo!.grammar.slice(0, 1)));
    phrasalAll = src.demo.phrasal;
    formationAll = src.demo.formation;
    verbsAll = src.verbs ?? [];
  } else {
    drafts = splitIntoLessons(level, src.words.map((w) => wordItem(w, level, src.lang)));
    const pool = grammarPool(level, src.grammar);
    let cursor = 0;
    grammar = drafts.map((d) => {
      const r = pickGrammar(d, pool, cursor, 2, src.lang);
      cursor = r.cursor;
      return r.items;
    });

    const base = baseLevel(level);
    const known = src.phrasal?.known_ids ?? [];
    phrasalAll = (src.phrasal?.verbs ?? []).flatMap((v) =>
      (v.entries ?? [])
        .filter((e) => (e.level || '').toUpperCase() === base || (!e.level && base === 'B1'))
        .map<PathItem>((e) => ({
          key: `p:${e.id}`,
          kind: 'phrasal',
          sourceId: e.id,
          label: e.phrase,
          translation: e.meaning_ru,
          detail: `${v.verb} — ${v.ru}`,
          level: e.level,
          serverKnown: known.includes(e.id),
          examples: (e.examples ?? []).map((x) => ({ en: x.en, ru: x.ru })),
        })),
    );
    verbsAll = src.verbs ?? [];
    formationAll = (src.formation?.entries ?? [])
      .filter((e) => (e.level || '').toUpperCase() === base)
      .map<PathItem>((e) => ({
        key: `f:${e.id}`,
        kind: 'formation',
        sourceId: e.id,
        label: e.base && e.derived ? `${e.base} → ${e.derived}` : e.derived || e.base || e.id,
        translation: e.meaning_ru,
        detail: [e.affix, e.rule].filter(Boolean).join(' · '),
        ipa: e.ipa,
        level: e.level,
        serverKnown: !!e.known,
        examples: e.example_en ? [{ en: e.example_en, ru: e.example_ru }] : [],
      }));
  }

  const n = drafts.length;
  const lessons: Lesson[] = drafts.map((d, i) => {
    const id = src.lang === 'en' ? level + '-L' + (i + 1) : src.lang + ':' + level + '-L' + (i + 1);
    const freq = d.words
      .filter((w) => !!w.freqTag || !!w.rank)
      .slice()
      .sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9))
      .map((w) => ({ ...w, freqTag: w.freqTag ?? freqTagForRank(w.rank) }));
    const blocks: LessonBlock[] = [
      { id: `${id}:words`, kind: 'words', title: 'Слова темы', items: d.words },
      { id: `${id}:frequency`, kind: 'frequency', title: 'Частотные слова урока', items: freq.length ? freq : d.words },
      { id: `${id}:grammar`, kind: 'grammar', title: 'Грамматика', items: grammar[i] ?? [] },
      { id: `${id}:verbs`, kind: 'verbs', title: 'Глаголы (12 времён)', items: verbsForLesson(verbsAll, n, i) },
      { id: `${id}:phrasal`, kind: 'phrasal', title: 'Фразовые глаголы', items: distribute(phrasalAll, n, i) },
      { id: `${id}:formation`, kind: 'formation', title: 'Словообразование', items: distribute(formationAll, n, i) },
    ];
    return { id, level, index: i + 1, title: d.title, subtitle: d.subtitle, blocks };
  });

  return { level, title: LEVEL_TITLES[level], lessons, unlocked: src.unlocked, hint: src.hint };
}

const built = new Map<string, Promise<{ curriculum: LevelCurriculum; offline: boolean }>>();

export function getLevelCurriculum(
  level: LevelId,
  force = false,
  lang: StudyLangCode = getStudyLangCode(),
): Promise<{ curriculum: LevelCurriculum; offline: boolean }> {
  const cacheKey = lang + ':' + level;
  if (force) built.delete(cacheKey);
  let p = built.get(cacheKey);
  if (!p) {
    p = loadLevelSource(level, force, lang).then(async (src) => {
      let verbs: PathItem[] = [];
      if (lang === 'en') {
        const marks = await loadVerbMarks(force).catch(() => ({}) as Record<string, 'known' | 'unknown'>);
        if (src.offline && src.demo) {
          verbs = demoVerbs(level).map((v) => verbToItem(v, level, marks));
        } else {
          try {
            const cat = await loadAllVerbs(force);
            verbs = verbsForLevel(cat.verbs, level).map((v) => verbToItem(v, level, marks));
          } catch {
            verbs = [];
          }
        }
      }
      return { curriculum: buildLevel({ ...src, verbs }), offline: src.offline };
    });
    built.set(cacheKey, p);
    void p.then((d) => {
      if (d.offline && built.get(cacheKey) === p) built.delete(cacheKey);
    });
  }
  return p;
}

export function resetCurriculum() {
  built.clear();
}

export async function findLesson(level: LevelId, lessonId: string): Promise<Lesson | undefined> {
  const { curriculum } = await getLevelCurriculum(level);
  return curriculum.lessons.find((l) => l.id === lessonId);
}
