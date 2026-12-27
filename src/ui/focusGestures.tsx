/** Жесты режима «только главное»: свайп по шапке, потягивание списка вниз, касание содержимого. */
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Animated, Easing, PanResponder, Platform, Pressable, StyleSheet, View } from 'react-native';

import { useLanguage } from '../i18n/LanguageContext';
import { colors, useSkinStyles } from '../theme';
import { setFocusMode, useFocusMode, verticalSwipe } from './focusMode';

const WEB = Platform.OS === 'web';
/** В поле ввода мышью выделяют текст — это не свайп и не касание содержимого. */
const FIELDS = 'input,textarea,select,[contenteditable="true"]';

/** Свайп вверх или вниз пальцем и мышью. Свойства отдаются обычному View. */
export function useVerticalSwipe(direction: 'up' | 'down', onSwipe: () => void) {
  const latest = useRef(onSwipe);
  latest.current = onSwipe;

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_e, g) => verticalSwipe(g.dx, g.dy, 12) === direction,
      onPanResponderRelease: (_e, g) => {
        if (verticalSwipe(g.dx, g.dy) === direction) latest.current();
      },
    }),
  ).current;

  const [node, setNode] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!WEB || !node) return;
    let id: number | null = null;
    let x = 0;
    let y = 0;
    let swiped = false;
    const down = (e: PointerEvent) => {
      swiped = false;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if ((e.target as HTMLElement).closest(FIELDS)) return;
      id = e.pointerId;
      x = e.clientX;
      y = e.clientY;
    };
    // Слушаем окно: мышь успевает выйти за низкую полоску раньше, чем наберётся длина свайпа.
    const move = (e: PointerEvent) => {
      if (id !== e.pointerId || verticalSwipe(e.clientX - x, e.clientY - y) !== direction) return;
      id = null;
      swiped = true;
      latest.current();
    };
    const end = () => {
      id = null;
    };
    // Свайп начался на кнопке шапки: сама кнопка сработать не должна.
    const click = (e: MouseEvent) => {
      if (!swiped) return;
      swiped = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const noDrag = (e: Event) => e.preventDefault();
    node.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    node.addEventListener('click', click, true);
    node.addEventListener('dragstart', noDrag);
    node.style.touchAction = 'pan-x';
    node.style.userSelect = 'none';
    return () => {
      node.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      node.removeEventListener('click', click, true);
      node.removeEventListener('dragstart', noDrag);
    };
  }, [node, direction]);

  return WEB ? { ref: setNode as never } : pan.panHandlers;
}

/**
 * Список уже в самом начале, а палец тянет дальше вниз — возвращаем шапку.
 * Телефон: оттягивание списка (iOS). Android список не оттягивает, там работает полоска сверху.
 */
export function usePullToShow() {
  const hidden = useFocusMode();
  const [node, setNode] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!WEB || !node || !hidden) return;
    let start: Touch | null = null;
    const down = (e: TouchEvent) => {
      const box = node.querySelector<HTMLElement>('[data-testid="focus-scroll"]');
      start = e.touches.length === 1 && (box?.scrollTop ?? 1) <= 0 ? e.touches[0] : null;
    };
    const move = (e: TouchEvent) => {
      const now = e.touches[0];
      if (!start || !now || verticalSwipe(now.clientX - start.clientX, now.clientY - start.clientY, 56) !== 'down') return;
      start = null;
      setFocusMode(false);
    };
    node.addEventListener('touchstart', down, { passive: true });
    node.addEventListener('touchmove', move, { passive: true });
    return () => {
      node.removeEventListener('touchstart', down);
      node.removeEventListener('touchmove', move);
    };
  }, [node, hidden]);
  return {
    wrap: WEB ? { ref: setNode as never } : {},
    scroll: {
      testID: 'focus-scroll',
      onScrollEndDrag: (e: { nativeEvent: { contentOffset: { y: number } } }) => {
        if (e.nativeEvent.contentOffset.y < -40) setFocusMode(false);
      },
    },
  };
}

/** Содержимое экрана: касание свободного места убирает шапку и меню. Кнопки и карточки забирают касание себе. */
export function TapToFocus({ children }: { children: ReactNode }) {
  if (!WEB) {
    return (
      <Pressable accessible={false} style={styles.grow} onPress={() => setFocusMode(true)}>
        {children}
      </Pressable>
    );
  }
  const web = {
    onClick: (e: { target: EventTarget }) => {
      const busy = (e.target as HTMLElement).closest(FIELDS + ',button,a,[role="button"],[aria-disabled="true"]');
      if (busy || window.getSelection()?.toString()) return;
      setFocusMode(true);
    },
  };
  return (
    <View style={styles.grow} {...(web as object)}>
      {children}
    </View>
  );
}

/** Плавно сворачивает шапку или нижнее меню. Скрытое не получает ни касаний, ни фокуса клавиатуры. */
export function Collapsible({ hidden, children }: { hidden: boolean; children: ReactNode }) {
  const shown = useRef(new Animated.Value(hidden ? 0 : 1)).current;
  const [height, setHeight] = useState(0);
  const [moving, setMoving] = useState(false);
  const last = useRef(hidden);
  useEffect(() => {
    if (last.current === hidden) return;
    last.current = hidden;
    setMoving(true);
    Animated.timing(shown, {
      toValue: hidden ? 0 : 1,
      duration: 160,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished) setMoving(false);
    });
  }, [hidden, shown]);
  // До эффекта анимации один кадр: hidden уже новый, а moving ещё нет.
  const settled = !moving && last.current === hidden;
  return (
    <Animated.View
      style={
        settled
          ? hidden
            ? styles.gone
            : null
          : height
            ? { overflow: 'hidden', height: shown.interpolate({ inputRange: [0, 1], outputRange: [0, height] }) }
            : null
      }
    >
      <View
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (h > 0) setHeight(h);
        }}
      >
        {children}
      </View>
    </Animated.View>
  );
}

/** Полоска-ручка: под шапкой убирает её, вверху экрана возвращает. Работает и касанием, и с клавиатуры. */
export function FocusHandle({ hidden }: { hidden: boolean }) {
  const s = useSkinStyles(makeStyles);
  const { t } = useLanguage();
  return (
    <Pressable
      testID={hidden ? 'focus-show' : 'focus-hide'}
      accessibilityRole="button"
      accessibilityLabel={t(hidden ? 'Показать шапку и меню' : 'Скрыть шапку и меню')}
      hitSlop={hidden ? { bottom: 10 } : { top: 4, bottom: 8 }}
      onPress={() => setFocusMode(!hidden)}
      style={hidden ? s.top : s.under}
    >
      <View style={s.bar} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flexGrow: 1 },
  gone: { display: 'none' },
});

const makeStyles = () =>
  StyleSheet.create({
    top: {
      height: 24,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.card,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    under: { height: 12, marginBottom: -8, alignItems: 'center', justifyContent: 'center' },
    bar: { width: 44, height: 4, borderRadius: 2, backgroundColor: colors.muted },
  });
