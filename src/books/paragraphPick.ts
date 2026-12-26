/**
 * Отбор абзацев книги: убранные (предисловие, оглавление, реклама) и выбранные в задание.
 * Номера ¶ не пересчитываются — на них ссылаются уже выданные задания.
 */
import type { BookPage, BookParagraph } from './bookText';

export function visibleParagraphs(all: BookParagraph[], hidden: ReadonlySet<number>): BookParagraph[] {
  return hidden.size ? all.filter((p) => !hidden.has(p.n)) : all;
}

/** Страница, где стоит абзац n; если он убран — та, где теперь следующий за ним. */
export function pageOf(pages: BookPage[], n: number): number {
  const i = pages.findIndex((p) => p.paragraphs[p.paragraphs.length - 1].n >= n);
  return i >= 0 ? i : Math.max(0, pages.length - 1);
}

export function between(numbers: number[], a: number, b: number): number[] {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return numbers.filter((n) => n >= lo && n <= hi);
}

/** Свайп или «＋»: добавить абзац в задание, повторно — убрать из него. */
export function toggle(selected: number[], n: number): number[] {
  return selected.includes(n) ? selected.filter((x) => x !== n) : [...selected, n].sort((a, b) => a - b);
}

export type Pick = { selected: number[]; anchor: number | null };

/**
 * Нажатие на абзац в режиме ДЗ. `numbers` — номера, которые сейчас видны.
 *  - ничего не выбрано → начало; следующее нажатие задаёт конец, выбирается весь диапазон;
 *  - диапазон выбран → раньше начала или позже конца — раздвинуть, внутри — новый конец;
 *  - абзацы выбраны вразброс (свайпом) → нажатие добавляет или снимает один абзац.
 */
export function tap({ selected, anchor }: Pick, n: number, numbers: number[]): Pick {
  if (!selected.length) return { selected: [n], anchor: n };
  const lo = selected[0];
  const hi = selected[selected.length - 1];
  if (anchor != null) {
    if (n === anchor) return { selected, anchor: null };
    return { selected: between(numbers, anchor, n), anchor: null };
  }
  if (between(numbers, lo, hi).length !== selected.length) return { selected: toggle(selected, n), anchor: null };
  if (lo === hi && n === lo) return { selected: [], anchor: null };
  if (n < lo) return { selected: between(numbers, n, hi), anchor: null };
  if (n === lo) return { selected: [lo], anchor: lo };
  return { selected: between(numbers, lo, n), anchor: null };
}
