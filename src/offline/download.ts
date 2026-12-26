/** Скачать урок или уровень целиком: примеры слов, правила и времена глаголов приходят отдельными запросами. */
import { contentGrammarLesson, usesHostSession } from '../api/client';
import { loadWordDetail } from '../curriculum/contentApi';
import type { StudyLangCode } from '../curriculum/languageStore';
import { getLevelCurriculum } from '../curriculum/lessonBuilder';
import type { Lesson, LevelId, PathItem } from '../curriculum/types';
import { loadVerbDetail } from '../curriculum/verbsApi';
import { getUiLanguage } from '../i18n/uiLanguageStore';
import { kvGet, kvSet } from '../storage/kv';
import { cacheOwner, clearCopies } from './cache';
import { isOffline } from './net';

const AT_ONCE = 4;

function itemsOf(lessons: Lesson[]): PathItem[] {
  const out = new Map<string, PathItem>();
  for (const lesson of lessons) for (const block of lesson.blocks) for (const item of block.items) if (!out.has(item.key)) out.set(item.key, item);
  return [...out.values()];
}

async function fetchItem(item: PathItem, lang: StudyLangCode): Promise<void> {
  if (item.kind === 'word') await loadWordDetail(item, lang);
  else if (item.kind === 'grammar' && item.sourceId) await contentGrammarLesson(lang === 'en' ? null : lang, item.sourceId, item.grammarSource);
  else if (item.kind === 'verb') await loadVerbDetail(item.lemma ?? item.label);
}

/** Возвращает, сколько карточек готово; связь пропала — останавливаемся. */
async function fetchAll(items: PathItem[], lang: StudyLangCode, step?: (done: number, total: number) => void, stop?: () => boolean): Promise<number> {
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < items.length && !isOffline() && !stop?.()) {
      const item = items[next++];
      try {
        await fetchItem(item, lang);
        if (isOffline()) return;
        done += 1;
      } catch {
        /* одна карточка не пришла — остальные важнее */
      }
      step?.(done, items.length);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return done;
}

const GENERATION = 'mylingo.kept.generation';
/** Копии свои у каждого пилота и языка интерфейса; после «Удалить скачанное» старые пометки не считаются. */
const lessonKey = async (id: string) => ['mylingo.kept', (await kvGet(GENERATION)) ?? '0', cacheOwner(), getUiLanguage(), id].join('.');

export async function forgetDownloads(): Promise<void> {
  await kvSet(GENERATION, String(Date.now()));
  await clearCopies();
}

const running = new Set<string>();
/** Урок открыли — тихо докачать его карточки, чтобы в дороге он работал. Раз в месяц, не чаще. */
export async function keepLesson(lesson: Lesson, lang: StudyLangCode): Promise<void> {
  if (usesHostSession() || isOffline() || running.has(lesson.id)) return;
  running.add(lesson.id);
  try {
    const key = await lessonKey(lesson.id);
    if (Date.now() - Number((await kvGet(key)) ?? 0) < 30 * 86_400_000) return;
    const items = itemsOf([lesson]);
    if ((await fetchAll(items, lang)) === items.length) await kvSet(key, String(Date.now()));
  } finally {
    running.delete(lesson.id);
  }
}

/** true — скачан весь уровень. */
export async function keepLevel(level: LevelId, lang: StudyLangCode, step: (done: number, total: number) => void, stop: () => boolean): Promise<boolean> {
  const { curriculum, offline } = await getLevelCurriculum(level, false, lang);
  if (offline) return false;
  const items = itemsOf(curriculum.lessons);
  step(0, items.length);
  return (await fetchAll(items, lang, step, stop)) === items.length;
}
