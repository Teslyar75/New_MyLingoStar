/**
 * Свайп строки влево / вправо пальцем и мышью: общий жест для слов (SwipeWordRow)
 * и абзацев книги (SwipeParagraph). Прокрутка по вертикали не перехватывается.
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, Platform } from 'react-native';

export const SWIPE_THRESHOLD = 72;

type Options = {
  tx: Animated.Value;
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  /** После свайпа вправо строка остаётся в списке: вернуть её на место. */
  rightStays?: boolean;
};

export function useSwipe({ tx, onSwipeLeft, onSwipeRight, rightStays = false }: Options) {
  const handlers = useRef({ onSwipeLeft, onSwipeRight, rightStays });
  handlers.current = { onSwipeLeft, onSwipeRight, rightStays };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy),
      onMoveShouldSetPanResponderCapture: (_e, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => {
        tx.setValue(g.dx);
      },
      onPanResponderRelease: (_e, g) => {
        const { onSwipeLeft: left, onSwipeRight: right, rightStays } = handlers.current;
        if (g.dx > SWIPE_THRESHOLD && right && rightStays) right();
        else if (g.dx > SWIPE_THRESHOLD && right) {
          Animated.timing(tx, { toValue: 520, duration: 160, useNativeDriver: Platform.OS !== 'web' }).start(() =>
            right(),
          );
          return;
        }
        if (g.dx < -SWIPE_THRESHOLD && left) {
          Animated.timing(tx, { toValue: -520, duration: 160, useNativeDriver: Platform.OS !== 'web' }).start(() =>
            left(),
          );
          return;
        }
        Animated.spring(tx, { toValue: 0, bounciness: 6, useNativeDriver: Platform.OS !== 'web' }).start();
      },
      onPanResponderTerminate: () => {
        Animated.spring(tx, { toValue: 0, useNativeDriver: Platform.OS !== 'web' }).start();
      },
    }),
  ).current;

  // Веб: мышь в браузере (в т.ч. DevTools). PanResponder на react-native-web не всегда
  // забирает жест у прокрутки, поэтому тянем строку через pointer-события.
  const [node, setNode] = useState<HTMLElement | null>(null);
  const dragged = useRef(false);
  useEffect(() => {
    if (Platform.OS !== 'web' || !node) return;
    let startX = 0;
    let startY = 0;
    let active = false;
    let horizontal = false;
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      startX = e.clientX;
      startY = e.clientY;
      active = true;
      horizontal = false;
      dragged.current = false;
    };
    const move = (e: PointerEvent) => {
      if (!active) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!horizontal) {
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
          horizontal = true;
          dragged.current = true;
          try {
            node.setPointerCapture(e.pointerId);
          } catch {
            /* ignore */
          }
        } else if (Math.abs(dy) > 10) {
          active = false;
          return;
        }
      }
      if (horizontal) {
        e.preventDefault();
        tx.setValue(dx);
      }
    };
    const finish = (e: PointerEvent, cancelled: boolean) => {
      if (!active) return;
      active = false;
      if (!horizontal) return;
      const dx = cancelled ? 0 : e.clientX - startX;
      const { onSwipeLeft: left, onSwipeRight: right, rightStays } = handlers.current;
      if (dx > SWIPE_THRESHOLD && right && rightStays) {
        right();
        Animated.spring(tx, { toValue: 0, bounciness: 6, useNativeDriver: false }).start();
      } else if (dx > SWIPE_THRESHOLD && right) {
        Animated.timing(tx, { toValue: 520, duration: 160, useNativeDriver: false }).start(() => right());
      } else if (dx < -SWIPE_THRESHOLD && left) {
        Animated.timing(tx, { toValue: -520, duration: 160, useNativeDriver: false }).start(() => left());
      } else {
        Animated.spring(tx, { toValue: 0, bounciness: 6, useNativeDriver: false }).start();
      }
      setTimeout(() => {
        dragged.current = false;
      }, 350);
    };
    const up = (e: PointerEvent) => finish(e, false);
    const cancel = (e: PointerEvent) => finish(e, true);
    const click = (e: MouseEvent) => {
      if (dragged.current) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    node.addEventListener('pointerdown', down);
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', up);
    node.addEventListener('pointercancel', cancel);
    node.addEventListener('click', click, true);
    node.style.touchAction = 'pan-y';
    node.style.cursor = 'grab';
    return () => {
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', cancel);
      node.removeEventListener('click', click, true);
    };
  }, [node, tx]);

  return {
    /** Свойства для Animated.View, который двигается. */
    bind:
      Platform.OS === 'web'
        ? { ref: setNode as never }
        : pan.panHandlers,
    transform: [
      { transform: [{ translateX: tx }] },
      Platform.OS === 'web' ? ({ userSelect: 'none' } as object) : null,
    ],
  };
}
