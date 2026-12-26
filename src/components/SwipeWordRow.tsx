/**
 * Строка набора с быстрой сортировкой свайпом (перенесено из Star Typing Mobile).
 * Вправо → «Знаю», влево → «Не знаю»; в списках «Знаю» / «Не знаю» свайп возвращает
 * карточку в основной список. Работает пальцем и мышью (PanResponder на вебе).
 * Для мыши и клавиатуры есть запасные кнопки ✓ / ✗ / ↩.
 */
import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../i18n/T';

import { STATUS_COLORS } from '../curriculum/types';
import { colors, useSkinStyles } from '../theme';
import { useLazyTr } from '../i18n/lazyTr';
import { useSwipe } from './useSwipe';

export type SwipeWordRowProps = {
  word: string;
  translation?: string;
  ipa?: string;
  note?: string;
  /** Цветная полоска статуса дорожки слева. */
  accent?: string;
  /** Номер в списке. */
  index?: number;
  badges?: ReactNode;
  onPress?: () => void;
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  leftLabel?: string;
  rightLabel?: string;
  /** Запасные кнопки: действие вправо / влево (если не задано — без кнопок). */
  fallbackRightLabel?: string;
  fallbackLeftLabel?: string;
};

export function SwipeWordRow({
  word,
  translation: rawTranslation,
  ipa,
  note,
  accent,
  index,
  badges,
  onPress,
  onSwipeLeft,
  onSwipeRight,
  leftLabel = 'НЕ ЗНАЮ',
  rightLabel = 'ЗНАЮ',
  fallbackRightLabel,
  fallbackLeftLabel,
}: SwipeWordRowProps) {
  const s = useSkinStyles(makeStyles);
  const translation = useLazyTr(rawTranslation);
  const tx = useRef(new Animated.Value(0)).current;

  // После свайпа строка уходит из списка; если список её оставил — вернуть на место.
  useEffect(() => {
    tx.setValue(0);
  }, [word, rightLabel, leftLabel, tx]);

  const { bind, transform } = useSwipe({ tx, onSwipeLeft, onSwipeRight });

  const showFallback = !!(onSwipeLeft || onSwipeRight) && !!(fallbackLeftLabel || fallbackRightLabel);

  return (
    <View style={s.wrap}>
      <View style={[s.action, s.actionRight]}>
        <Text style={s.actionTextRight}>{rightLabel}</Text>
      </View>
      <View style={[s.action, s.actionLeft]}>
        <Text style={s.actionTextLeft}>{leftLabel}</Text>
      </View>
      <Animated.View
        style={[s.row, transform]}
        {...bind}
      >
        {accent ? <View style={[s.stripe, { backgroundColor: accent }]} /> : null}
        <Pressable style={s.rowInner} onPress={onPress}>
          {index != null ? <Text style={s.index}>{index}</Text> : null}
          <View style={s.rowText}>
            <Text scaleKind="text" style={s.word}>{word}</Text>
            {ipa ? <Text scaleKind="text" style={s.muted}>{ipa}</Text> : null}
            {note ? <Text scaleKind="text" style={s.note}>{note}</Text> : null}
            {badges}
          </View>
          <Text scaleKind="text" style={s.translation} numberOfLines={3}>
            {translation || '→'}
          </Text>
        </Pressable>
        {showFallback ? (
          <View style={s.fallback}>
            {onSwipeRight && fallbackRightLabel ? (
              <Pressable
                onPress={onSwipeRight}
                hitSlop={6}
                accessibilityLabel={rightLabel}
                style={({ pressed }) => [s.fbBtn, s.fbRight, pressed && { opacity: 0.7 }]}
              >
                <Text style={s.fbRightText}>{fallbackRightLabel}</Text>
              </Pressable>
            ) : null}
            {onSwipeLeft && fallbackLeftLabel ? (
              <Pressable
                onPress={onSwipeLeft}
                hitSlop={6}
                accessibilityLabel={leftLabel}
                style={({ pressed }) => [s.fbBtn, s.fbLeft, pressed && { opacity: 0.7 }]}
              >
                <Text style={s.fbLeftText}>{fallbackLeftLabel}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </Animated.View>
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    wrap: {
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: 12,
      overflow: 'hidden',
      marginBottom: 8,
      backgroundColor: colors.cardAlt,
    },
    action: {
      alignItems: 'center',
      bottom: 0,
      justifyContent: 'center',
      paddingHorizontal: 16,
      position: 'absolute',
      top: 0,
    },
    actionLeft: { backgroundColor: '#FBE3C4', right: 0, left: 0, alignItems: 'flex-end' },
    actionRight: { backgroundColor: '#D8F3E1', left: 0, right: 0, alignItems: 'flex-start' },
    actionTextRight: { color: '#1E7A45', fontSize: 13, fontWeight: '800', letterSpacing: 1 },
    actionTextLeft: { color: '#9A5B00', fontSize: 13, fontWeight: '800', letterSpacing: 1 },
    row: { backgroundColor: colors.card, flexDirection: 'row', alignItems: 'stretch' },
    stripe: { width: 6 },
    rowInner: {
      flex: 1,
      alignItems: 'center',
      flexDirection: 'row',
      gap: 10,
      paddingVertical: 12,
      paddingHorizontal: 12,
      minHeight: 56,
    },
    index: { color: colors.muted, fontSize: 12, minWidth: 26, fontWeight: '700' },
    rowText: { flex: 1, flexShrink: 1 },
    word: { color: colors.text, fontSize: 17, fontWeight: '700' },
    translation: { color: colors.accent, fontSize: 14, flexShrink: 1, maxWidth: '42%', textAlign: 'right' },
    muted: { color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 2 },
    note: { color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 2 },
    fallback: { justifyContent: 'center', gap: 6, paddingRight: 8, paddingVertical: 6 },
    fbBtn: {
      minWidth: 36,
      minHeight: 30,
      borderRadius: 8,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
    },
    fbRight: { borderColor: STATUS_COLORS.mastered, backgroundColor: '#D8F3E1' },
    fbLeft: { borderColor: STATUS_COLORS.needs_review, backgroundColor: '#FBE3C4' },
    fbRightText: { color: '#1E7A45', fontWeight: '800', fontSize: 14 },
    fbLeftText: { color: '#9A5B00', fontWeight: '800', fontSize: 14 },
  });
