/** Чистая логика каталога грамматики: книги, номера и группировка.
 *
 * Никаких уроков и переводов здесь нет — только работа с тем, что отдал сервер.
 */
export type GrammarSource = 'murphy' | 'advanced';

export type GrammarModule = {
  id: string;
  title: string;
  en?: string;
  about?: string;
  level?: string;
  source?: string;
};

export type GrammarLessonLike = {
  id?: string;
  n?: number | string;
  number?: number;
  level?: string;
  module?: string;
  source?: string;
};

export const isAdvancedId = (id: string): boolean => /^adv\d{3}$/i.test(id.trim());

export const sourceOfLesson = (lesson: GrammarLessonLike | null | undefined): GrammarSource =>
  lesson?.source === 'advanced' || isAdvancedId(lesson?.id ?? '') ? 'advanced' : 'murphy';

/** Мёрфи хранит номер числом, Advanced — строкой `adv001`; на экране оба — `01`. */
export const lessonNumber = (value: number | string | undefined): string => {
  const digits = String(value ?? '').match(/(\d+)$/)?.[1] ?? String(value ?? '');
  return String(Number(digits) || 0).padStart(2, '0');
};

/** Advanced отдаёт `number` как счёт внутри уровня; `advNNN` — ключ прогресса, не номер на экране. */
export const displayLessonNumber = (lesson: GrammarLessonLike): string =>
  sourceOfLesson(lesson) === 'advanced' && lesson.number != null
    ? lessonNumber(lesson.number)
    : lessonNumber(lesson.n ?? lesson.number ?? lesson.id);

export const filterLessons = <T extends GrammarLessonLike>(
  lessons: T[],
  source: GrammarSource | undefined,
  level: string | undefined,
): T[] =>
  lessons.filter((lesson) => {
    const sourceOk = !source || sourceOfLesson(lesson) === source;
    const levelOk = !level || String(lesson.level ?? '').toUpperCase() === level.toUpperCase();
    return sourceOk && levelOk;
  });

/** Модули идут в порядке уроков; заголовок берётся из ответа сервера. */
export const groupLessonsByModule = <T extends GrammarLessonLike>(lessons: T[]): Array<[string, T[]]> => {
  const groups = new Map<string, T[]>();
  for (const lesson of lessons) {
    const key = lesson.module || '';
    const group = groups.get(key);
    if (group) group.push(lesson);
    else groups.set(key, [lesson]);
  }
  return Array.from(groups.entries());
};

export const moduleTitle = (
  modules: GrammarModule[] | undefined,
  moduleId: string | undefined,
  level?: string,
): string => {
  if (!moduleId) return '';
  const found = modules?.find(
    (row) => row.id === moduleId && (!level || String(row.level ?? '').toUpperCase() === level.toUpperCase()),
  );
  return found?.title || moduleId;
};

export type GrammarCheckPayload = {
  lesson_id: string;
  drill_id: string;
  answer: string;
  source?: GrammarSource;
};

/** Для плагинов `source` не отправляем: у них свой контракт проверки. */
export const grammarCheckPayload = (
  lessonId: string,
  drillId: string,
  answer: string,
  source?: GrammarSource,
): GrammarCheckPayload =>
  source
    ? { lesson_id: lessonId, drill_id: drillId, answer, source }
    : { lesson_id: lessonId, drill_id: drillId, answer };
