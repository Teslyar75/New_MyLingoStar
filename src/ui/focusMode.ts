/**
 * «Только главное»: шапка экрана и нижнее меню убраны, на экране одно содержимое.
 * Режим общий для всех экранов: при переходе с дорожки в урок шапка не возвращается сама.
 * На диск не пишется — новый запуск всегда начинается с шапкой и меню.
 */
import { useSyncExternalStore } from 'react';

/** Короче — это касание или дрожание руки, а не свайп. */
export const VERTICAL_SWIPE = 36;

let hidden = false;
const listeners = new Set<() => void>();

export function isFocusMode(): boolean {
  return hidden;
}

export function setFocusMode(next: boolean) {
  if (hidden === next) return;
  hidden = next;
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useFocusMode(): boolean {
  return useSyncExternalStore(subscribe, isFocusMode, isFocusMode);
}

/** Вертикальный свайп или null: наклонное движение оставляем горизонтальным жестам. */
export function verticalSwipe(dx: number, dy: number, min = VERTICAL_SWIPE): 'up' | 'down' | null {
  if (Math.abs(dy) < min || Math.abs(dy) < Math.abs(dx) * 1.3) return null;
  return dy < 0 ? 'up' : 'down';
}
