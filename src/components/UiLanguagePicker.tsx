/**
 * Переключатель ЯЗЫКА ИНТЕРФЕЙСА (ru / uk / en / de / es / fr / it) — компактные флаги.
 * - UiLanguagePill — пилюля «🌐 флаг ▾» для шапок «Путь», «Наборы» и экрана входа;
 * - UiLanguageSelectorCard — строка флагов в «Профиле» рядом с «Изучаемый язык».
 */
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { useLanguage } from '../i18n/LanguageContext';
import { Text } from '../i18n/T';
import type { UiLangCode } from '../i18n/uiLanguageStore';
import { colors, useSkinStyles } from '../theme';
import { Card } from '../ui/kit';
import { FlagIcon } from './FlagIcon';
import { hoverTitle } from './LanguagePicker';

function FlagChoices({ size, onPick }: { size: number; onPick?: (code: UiLangCode) => void }) {
  const s = useSkinStyles(makeStyles);
  const { uiOptions, interfaceLanguage, setInterfaceLanguage } = useLanguage();
  return (
    <View style={s.flagRow}>
      {uiOptions.map((item) => {
        const active = item.code === interfaceLanguage;
        return (
          <Pressable
            key={item.code}
            onPress={() => {
              setInterfaceLanguage(item.code);
              onPick?.(item.code);
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={item.nativeName}
            {...hoverTitle(item.nativeName)}
            style={({ pressed }) => [s.flagBtn, active && s.flagBtnActive, pressed && { opacity: 0.8 }]}
          >
            <FlagIcon code={item.code} size={size} />
          </Pressable>
        );
      })}
    </View>
  );
}

export function UiLanguagePill() {
  const s = useSkinStyles(makeStyles);
  const { t, uiOptions, interfaceLanguage } = useLanguage();
  const [open, setOpen] = useState(false);
  const current = uiOptions.find((o) => o.code === interfaceLanguage);
  const label = t('Язык интерфейса') + ': ' + (current?.nativeName ?? interfaceLanguage);

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [s.pill, pressed && { opacity: 0.78 }]}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={label}
        {...hoverTitle(label)}
      >
        <Text style={s.globe}>🌐</Text>
        <FlagIcon code={interfaceLanguage} size={18} />
        <Text style={s.pillCaret}>▾</Text>
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={s.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={s.sheet} onPress={() => undefined}>
            <View style={s.sheetHead}>
              <Text style={s.sheetTitle}>Язык интерфейса</Text>
              <Pressable onPress={() => setOpen(false)} hitSlop={8} accessibilityLabel={t('Закрыть')}>
                <Text style={s.close}>✕</Text>
              </Pressable>
            </View>
            <FlagChoices size={30} onPick={() => setOpen(false)} />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

export function UiLanguageSelectorCard() {
  const s = useSkinStyles(makeStyles);
  return (
    <Card>
      <View style={s.cardRow}>
        <Text style={s.cardTitle}>Язык интерфейса</Text>
        <FlagChoices size={22} />
      </View>
    </Card>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.cardAlt,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: 999,
      paddingHorizontal: 7,
      paddingVertical: 5,
    },
    globe: { fontSize: 13, lineHeight: 18 },
    pillCaret: { color: colors.muted, fontSize: 11, fontWeight: '700' },
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.55)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
    },
    sheet: {
      width: '100%',
      maxWidth: 420,
      backgroundColor: colors.card,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.line,
      padding: 16,
      gap: 12,
    },
    sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    sheetTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
    close: { color: colors.muted, fontSize: 18, fontWeight: '700', paddingHorizontal: 4 },
    flagRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, maxWidth: '100%', flexShrink: 1 },
    flagBtn: {
      padding: 5,
      borderRadius: 9,
      borderWidth: 2,
      borderColor: 'transparent',
      backgroundColor: colors.cardAlt,
    },
    flagBtnActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
    cardRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    cardTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  });
