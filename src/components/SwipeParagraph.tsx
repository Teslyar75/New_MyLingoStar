/**
 * Абзац книги со свайпом: влево — убрать из книги, вправо — добавить в задание.
 * Те же действия — кнопками, для мыши, клавиатуры и программ чтения с экрана.
 */
import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '../i18n/T';
import { useLanguage } from '../i18n/LanguageContext';
import { useSkinStyles } from '../theme';
import { colors } from '../theme';
import { useSwipe } from './useSwipe';

type Props = {
  n: number;
  /** Абзац убран и показан только потому, что пользователь открыл убранные. */
  hidden: boolean;
  /** Уже в задании. */
  picked: boolean;
  onHide: () => void;
  onRestore: () => void;
  /** Нет — у ученика: ему заданий не выдавать. */
  onPick?: () => void;
  children: ReactNode;
};

export function SwipeParagraph({ n, hidden, picked, onHide, onRestore, onPick, children }: Props) {
  const s = useSkinStyles(makeStyles);
  const { t } = useLanguage();
  const tx = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    tx.setValue(0);
  }, [n, hidden, tx]);

  const right = hidden ? onRestore : onPick;
  const { bind, transform } = useSwipe({ tx, onSwipeLeft: hidden ? undefined : onHide, onSwipeRight: right, rightStays: true });
  const rightLabel = hidden ? 'ВЕРНУТЬ' : picked ? 'ИЗ ЗАДАНИЯ' : 'В ЗАДАНИЕ';

  const button = (mark: string, label: string, onPress: () => void, tone: object, text: object) => (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={t(label) + ' ¶' + n}
      style={({ pressed }) => [s.btn, tone, pressed && { opacity: 0.7 }]}
    >
      <Text style={[s.btnText, text]}>{mark}</Text>
    </Pressable>
  );

  return (
    <View style={s.wrap}>
      {right ? (
        <Animated.View style={[s.action, s.right, { opacity: tx.interpolate({ inputRange: [0, 12], outputRange: [0, 1], extrapolate: 'clamp' }) }]}>
          <Text style={s.rightText}>{rightLabel}</Text>
        </Animated.View>
      ) : null}
      {hidden ? null : (
        <Animated.View style={[s.action, s.left, { opacity: tx.interpolate({ inputRange: [-12, 0], outputRange: [1, 0], extrapolate: 'clamp' }) }]}>
          <Text style={s.leftText}>УБРАТЬ</Text>
        </Animated.View>
      )}
      <Animated.View style={[transform, hidden && s.dim]} {...bind}>
        {children}
        <View style={s.buttons}>
          {hidden ? button('↩', 'Вернуть абзац', onRestore, s.btnRight, s.rightText) : null}
          {!hidden && onPick
            ? button(picked ? '✓' : '＋', picked ? 'Убрать из задания' : 'Добавить в задание', onPick, s.btnRight, s.rightText)
            : null}
          {hidden ? null : button('✕', 'Убрать абзац', onHide, s.btnLeft, s.leftText)}
        </View>
      </Animated.View>
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    wrap: { marginBottom: 10, borderRadius: 12, overflow: 'hidden' },
    action: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'center', paddingHorizontal: 16 },
    right: { backgroundColor: '#D8F3E1', alignItems: 'flex-start' },
    left: { backgroundColor: '#FBE3C4', alignItems: 'flex-end' },
    rightText: { color: '#1E7A45', fontSize: 13, fontWeight: '800', letterSpacing: 1 },
    leftText: { color: '#9A5B00', fontSize: 13, fontWeight: '800', letterSpacing: 1 },
    dim: { opacity: 0.55, borderColor: colors.line },
    buttons: { position: 'absolute', top: 10, right: 10, flexDirection: 'row', gap: 6 },
    btn: { minWidth: 34, minHeight: 32, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
    btnRight: { borderColor: '#1E7A45', backgroundColor: '#D8F3E1' },
    btnLeft: { borderColor: '#9A5B00', backgroundColor: '#FBE3C4' },
    btnText: { fontSize: 15, letterSpacing: 0 },
  });
