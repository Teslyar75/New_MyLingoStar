/** Общие типы карты уроков и дорожки MyLingoStar. */

export const LEVELS = ['A1', 'A2', 'B1.1', 'B1.2', 'B2.1', 'B2.2', 'C1', 'C2'] as const;
export type LevelId = (typeof LEVELS)[number] | 'B1' | 'B2';

export const LEVEL_TITLES: Record<LevelId, string> = {
  A1: 'A1 · Выживание',
  A2: 'A2 · Быт',
  B1: 'B1 · Порог',
  'B1.1': 'B1.1 · Порог',
  'B1.2': 'B1.2 · Порог+',
  B2: 'B2 · Свободно',
  'B2.1': 'B2.1 · Свободно',
  'B2.2': 'B2.2 · Свободно+',
  C1: 'C1 · Продвинутый',
  C2: 'C2 · Мастерство',
};

/** Базовый уровень CEFR без половин (для грамматики, фразовых глаголов, словообразования). */
export function baseLevel(level: LevelId): 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2' {
  if (level.startsWith('B1')) return 'B1';
  if (level.startsWith('B2')) return 'B2';
  return level as 'A1' | 'A2' | 'C1' | 'C2';
}

export type Example = { en: string; ru?: string };

export type ItemKind = 'word' | 'phrasal' | 'formation' | 'grammar' | 'verb';

/** Одна карточка на дорожке набора: слово, фразовый глагол, правило, пункт грамматики или глагол (12 времён). */
export type PathItem = {
  /** Стабильный ключ прогресса: w:<id|slug>, p:<entry>, f:<entry>, g:<lesson>:<n>. */
  key: string;
  kind: ItemKind;
  /** id слова в общем словаре сервера (vocab_words), если известен. */
  wordId?: number;
  slug?: string;
  label: string;
  ipa?: string;
  translation?: string;
  pos?: string;
  rank?: number;
  /** Тег частотности: top-1000 … top-20000. */
  freqTag?: string;
  topic?: string;
  level?: string;
  detail?: string;
  examples: Example[];
  /** Отметка сервера «знаю» (из CEFR/наборов). */
  serverKnown?: boolean;
  /** id источника: entry_id фразового/словообразования или id урока грамматики. */
  sourceId?: string;
  grammarSource?: 'murphy' | 'advanced';
  // --- Глаголы (kind === 'verb') ---
  /** Инфинитив (V1). */
  lemma?: string;
  /** V2 / V3 как отдаёт сервер (может быть «was/were»). */
  v2?: string;
  v3?: string;
  /** Форма 3 л. ед. ч. и -ing. */
  s?: string;
  ing?: string;
  /** Настоящий неправильный глагол (серверный флаг irregular всегда true, поэтому считаем по формам). */
  irregular?: boolean;
  cefr?: string;
  /** Отметка сервера по глаголу: «known» / «unknown». */
  verbMark?: '' | 'known' | 'unknown';
};

export type BlockKind = 'words' | 'frequency' | 'grammar' | 'phrasal' | 'formation' | 'verbs';

/** Набор урока (то же, что BlockKind). */
export type SetKind = BlockKind;

export const BLOCK_TITLES: Record<BlockKind, string> = {
  words: 'Слова темы',
  frequency: 'Частотные слова',
  grammar: 'Грамматика',
  phrasal: 'Фразовые глаголы',
  formation: 'Словообразование',
  verbs: 'Глаголы (12 времён)',
};

export const BLOCK_ICONS: Record<BlockKind, string> = {
  words: '📘',
  frequency: '🔢',
  grammar: '📐',
  phrasal: '🔗',
  formation: '🧩',
  verbs: '🔀',
};

export type LessonBlock = {
  id: string;
  kind: BlockKind;
  title: string;
  items: PathItem[];
};

export type Lesson = {
  id: string;
  level: LevelId;
  index: number;
  title: string;
  subtitle?: string;
  blocks: LessonBlock[];
};

export type LevelCurriculum = {
  level: LevelId;
  title: string;
  lessons: Lesson[];
  unlocked: boolean;
  hint?: string;
};

export type FreqSetId = 'top-1000' | 'top-3000' | 'top-10000' | 'top-20000' | 'dev-interview';

export const FREQ_SETS: Array<{ id: FreqSetId; title: string }> = [
  { id: 'top-1000', title: '1000 слов' },
  { id: 'top-3000', title: '3000 слов' },
  { id: 'top-10000', title: '10 000 слов' },
  { id: 'top-20000', title: '20 000 слов' },
  { id: 'dev-interview', title: 'IT Interview' },
];

export function freqTagForRank(rank?: number): string | undefined {
  if (!rank || rank <= 0) return undefined;
  if (rank <= 1000) return 'top-1000';
  if (rank <= 3000) return 'top-3000';
  if (rank <= 10000) return 'top-10000';
  if (rank <= 20000) return 'top-20000';
  return undefined;
}

export type NodeStatus = 'not_started' | 'in_progress' | 'mastered' | 'needs_review';

export const STATUS_LABELS: Record<NodeStatus, string> = {
  not_started: 'Не начато',
  in_progress: 'В процессе',
  mastered: 'Изучено',
  needs_review: 'Повторить',
};

/** Цвета статусов дорожки (одинаковые во всех скинах — это смысловые цвета). */
export const STATUS_COLORS: Record<NodeStatus, string> = {
  not_started: '#8A94A6',
  in_progress: '#2F80ED',
  mastered: '#27AE60',
  needs_review: '#F2A516',
};

/** Склонение: plural(2, 'карточка', 'карточки', 'карточек') → «2 карточки». */
export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  const word = m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
  return `${n} ${word}`;
}
