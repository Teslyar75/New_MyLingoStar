/** Управление размером шрифта.
 *
 * - FontScaleSection — раздел «Размер шрифта» в «Профиле»: «Шрифт интерфейса» и
 *   «Шрифт текстов», у каждого кнопки A− / A+, процент и быстрые пресеты;
 * - TextScaleStepper — компактные A− / процент / A+ для панели читалки книги. */
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '../i18n/T';
import { useLanguage } from '../i18n/LanguageContext';
import { colors, useSkinStyles } from '../theme';
import { Button, Card } from '../ui/kit';
import {
  TEXT_SCALE_MAX,
  TEXT_SCALE_MIN,
  TEXT_SCALE_PRESETS,
  UI_SCALE_MAX,
  UI_SCALE_MIN,
  UI_SCALE_PRESETS,
  scalePercent,
  useFontScale,
} from './fontScaleStore';
import type { ScaleKind } from './fontScaleStore';

const same = (a: number, b: number) => Math.abs(a - b) < 0.001;

function StepButton({
  label,
  accessibilityLabel,
  disabled,
  onPress,
  compact,
}: {
  label: string;
  accessibilityLabel: string;
  disabled?: boolean;
  onPress: () => void;
  compact?: boolean;
}) {
  const s = useSkinStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={4}
      style={({ pressed }) => [
        s.step,
        compact && s.stepCompact,
        disabled && { opacity: 0.4 },
        pressed && !disabled && { opacity: 0.7 },
      ]}
    >
      <Text noScale style={[s.stepText, compact && s.stepTextCompact]}>
        {label}
      </Text>
    </Pressable>
  );
}

function ScaleRow({ kind, title }: { kind: ScaleKind; title: string }) {
  const s = useSkinStyles(makeStyles);
  const { t } = useLanguage();
  const fs = useFontScale();
  const ui = kind === 'ui';
  const value = ui ? fs.uiScale : fs.textScale;
  const min = ui ? UI_SCALE_MIN : TEXT_SCALE_MIN;
  const max = ui ? UI_SCALE_MAX : TEXT_SCALE_MAX;
  const presets = ui ? UI_SCALE_PRESETS : TEXT_SCALE_PRESETS;
  const step = ui ? fs.stepUiScale : fs.stepTextScale;
  const set = ui ? fs.setUiScale : fs.setTextScale;
  return (
    <View style={s.block}>
      <Text style={s.rowTitle}>{title}</Text>
      <View style={s.row}>
        <StepButton
          label="A−"
          accessibilityLabel={t('Уменьшить') + ': ' + t(title)}
          disabled={value <= min + 0.001}
          onPress={() => step(-1)}
        />
        <View style={s.badge} accessibilityLabel={t(title) + ' ' + scalePercent(value)}>
          <Text noScale style={s.badgeText}>
            {scalePercent(value)}
          </Text>
        </View>
        <StepButton
          label="A+"
          accessibilityLabel={t('Увеличить') + ': ' + t(title)}
          disabled={value >= max - 0.001}
          onPress={() => step(1)}
        />
        <View style={s.presets}>
          {presets.map((p) => {
            const active = same(p, value);
            return (
              <Pressable
                key={p}
                onPress={() => set(p)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={t(title) + ' ' + scalePercent(p)}
                style={({ pressed }) => [s.preset, active && s.presetActive, pressed && { opacity: 0.75 }]}
              >
                <Text noScale style={[s.presetText, active && s.presetTextActive]}>
                  {scalePercent(p)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

export function FontScaleSection() {
  const s = useSkinStyles(makeStyles);
  const { uiScale, textScale, resetFontScales } = useFontScale();
  const changed = !same(uiScale, 1) || !same(textScale, 1);
  return (
    <Card>
      <Text style={s.h}>Размер шрифта</Text>
      <ScaleRow kind="ui" title="Шрифт интерфейса" />
      <ScaleRow kind="text" title="Шрифт текстов" />
      <Text style={s.hint}>
        «Шрифт интерфейса» меняет кнопки, шапки и подписи. «Шрифт текстов» меняет абзацы книг, слова, переводы и примеры.
      </Text>
      {changed ? (
        <View style={s.reset}>
          <Button small kind="secondary" title="Сбросить" onPress={resetFontScales} />
        </View>
      ) : null}
    </Card>
  );
}

/** Компактный переключатель размера текста книги для панели читалки. */
export function TextScaleStepper() {
  const s = useSkinStyles(makeStyles);
  const { t } = useLanguage();
  const { textScale, stepTextScale } = useFontScale();
  return (
    <View style={s.stepper} accessibilityLabel={t('Шрифт текстов')}>
      <Text style={s.stepperLabel}>Шрифт текстов</Text>
      <StepButton
        label="A−"
        compact
        accessibilityLabel={t('Уменьшить') + ': ' + t('Шрифт текстов')}
        disabled={textScale <= TEXT_SCALE_MIN + 0.001}
        onPress={() => stepTextScale(-1)}
      />
      <Text noScale style={s.stepperValue}>
        {scalePercent(textScale)}
      </Text>
      <StepButton
        label="A+"
        compact
        accessibilityLabel={t('Увеличить') + ': ' + t('Шрифт текстов')}
        disabled={textScale >= TEXT_SCALE_MAX - 0.001}
        onPress={() => stepTextScale(1)}
      />
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    h: { color: colors.text, fontSize: 18, fontWeight: '700' },
    block: { gap: 6, marginTop: 6 },
    rowTitle: { color: colors.muted, fontSize: 14, fontWeight: '700' },
    row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
    step: {
      minWidth: 46,
      minHeight: 40,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.accent,
      backgroundColor: colors.cardAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepCompact: { minWidth: 38, minHeight: 32, paddingHorizontal: 8, paddingVertical: 3 },
    stepText: { color: colors.accent, fontSize: 18, fontWeight: '800' },
    stepTextCompact: { fontSize: 15 },
    badge: {
      minWidth: 58,
      minHeight: 40,
      paddingHorizontal: 8,
      borderRadius: 10,
      backgroundColor: colors.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badgeText: { color: colors.text, fontSize: 16, fontWeight: '800' },
    presets: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
    preset: {
      minHeight: 34,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.cardAlt,
      justifyContent: 'center',
    },
    presetActive: { backgroundColor: colors.accent, borderColor: colors.accent },
    presetText: { color: colors.text, fontSize: 13, fontWeight: '700' },
    presetTextActive: { color: colors.onAccent },
    hint: { color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 6 },
    reset: { flexDirection: 'row', marginTop: 8 },
    stepper: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.cardAlt,
    },
    stepperLabel: { color: colors.muted, fontSize: 13, fontWeight: '700' },
    stepperValue: { color: colors.text, fontSize: 13, fontWeight: '800', minWidth: 40, textAlign: 'center' },
  });
