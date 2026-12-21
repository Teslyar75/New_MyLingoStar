/**
 * Урок грамматики с быстрой сортировкой свайпом (по мотивам Star Typing Mobile).
 * Вправо → «Знаю», влево → «Не знаю»; в боковых списках свайп возвращает урок
 * в основной список. Реализация — общая SwipeWordRow.
 */
import { SwipeWordRow } from './SwipeWordRow';
import type { SwipeWordRowProps } from './SwipeWordRow';

export function SwipeGrammarLesson({
  lesson,
  ...rest
}: {
  lesson: { id: string; title: string; level?: string; module?: string; summary?: string };
} & Pick<
  SwipeWordRowProps,
  | 'accent'
  | 'index'
  | 'onPress'
  | 'onSwipeLeft'
  | 'onSwipeRight'
  | 'leftLabel'
  | 'rightLabel'
  | 'fallbackLeftLabel'
  | 'fallbackRightLabel'
  | 'badges'
>) {
  return (
    <SwipeWordRow
      word={lesson.title}
      translation={lesson.level ? `уровень ${lesson.level}` : '→'}
      note={[lesson.module, lesson.summary].filter(Boolean).join(' · ') || undefined}
      {...rest}
    />
  );
}
