/** Подсчёт слов и рекомендованное время чтения вслух по уровням CEFR (для ДЗ преподавателя). */
import type { BookParagraph } from './bookText';
import { tokenize } from './bookText';
import type { CefrLevel } from './cefrEstimator';

/** Рекомендуемая скорость чтения вслух, слов в минуту. */
export const READING_WPM: Record<CefrLevel, number> = { A1: 55, A2: 75, B1: 95, B2: 115, C1: 135, C2: 150 };

export const TIME_STEP_SEC = 5;
export const MIN_LIMIT_SEC = 15;
export const MAX_LIMIT_SEC = 1800;

/** Число слов в тексте (слова с апострофом/дефисом считаются одним словом). */
export function countWords(text: string): number {
  return tokenize(text).filter((t) => t.word).length;
}

export function countParagraphWords(paragraphs: BookParagraph[]): number {
  return paragraphs.reduce((a, p) => a + countWords(p.text), 0);
}

/** Рекомендуемое время: ceil(слов / сл.мин * 60 / 5) * 5, не меньше 15 сек. */
export function recommendedSeconds(words: number, wpm: number): number {
  if (words <= 0 || wpm <= 0) return MIN_LIMIT_SEC;
  return Math.max(MIN_LIMIT_SEC, Math.ceil(((words / wpm) * 60) / TIME_STEP_SEC) * TIME_STEP_SEC);
}

/**
 * Верхняя граница ползунка: max(5 мин, ~2× времени для A1), кратно 30 сек, не больше 30 мин.
 * Если выбранное время больше — граница поднимается до него.
 */
export function sliderMaxSeconds(words: number, current = 0): number {
  const a1 = recommendedSeconds(words, READING_WPM.A1);
  let dyn = Math.max(300, Math.ceil((a1 * 2) / 30) * 30);
  dyn = Math.min(MAX_LIMIT_SEC, dyn);
  if (current > dyn) dyn = Math.ceil(current / 30) * 30;
  return dyn;
}

/** «1 мин 35 сек», «45 сек», «2 мин», «без лимита». */
export function formatDurationRu(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  if (s === 0) return 'без лимита';
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m && r) return m + ' мин ' + r + ' сек';
  if (m) return m + ' мин';
  return r + ' сек';
}

/** Фактический темп при выбранном лимите, слов/мин (округлённо). */
export function impliedWpm(words: number, sec: number): number | null {
  if (words <= 0 || sec <= 0) return null;
  return Math.round((words * 60) / sec);
}
