/**
 * Переключатель ИЗУЧАЕМОГО языка (en / de / es / fr / it) — компактные флаги-картинки.
 * - LanguagePill — пилюля «флаг ▾» для шапки «Путь» и «Наборы»;
 * - LanguageSelectorCard — строка флагов в «Профиле».
 * Название языка доступно как подсказка (accessibilityLabel / title при наведении).
 */
import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';

import { useLanguage } from '../i18n/LanguageContext';
import { Text } from '../i18n/T';
import { useStudyLanguage } from '../curriculum/languageStore';
import type { StudyLangCode } from '../curriculum/languageStore';
import { colors, useSkinStyles } from '../theme';
import { Card } from '../ui/kit';
import { FlagIcon } from './FlagIcon';

/** title-подсказка при наведении — только на вебе. */
export function hoverTitle(title: string): object {
  return Platform.OS === 'web' ? ({ title } as object) : {};
}

export function LanguagePill() {
  const s = useSkinStyles(makeStyles);
  const { t } = useLanguage();
  const { lang, languages, setLang } = useStudyLanguage();
  const [open, setOpen] = useState(false);

  const pick = (code: StudyLangCode) => {
    setLang(code);
    setOpen(false);
  };
  const label = t('Изучаемый язык') + ': ' + t(lang.name);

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
        <FlagIcon code={lang.code} size={18} />
        <Text style={s.pillCaret}>▾</Text>
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={s.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={s.sheet} onPress={() => undefined}>
            <View style={s.sheetHead}>
              <Text style={s.sheetTitle}>Изучаемый язык</Text>
              <Pressable onPress={() => setOpen(false)} hitSlop={8} accessibilityLabel={t('Закрыть')}>
                <Text style={s.close}>✕</Text>
              </Pressable>
            </View>
            <View style={s.flagRow}>
              {languages.map((item) => {
                const active = item.code === lang.code;
                const name = t(item.name);
                return (
                  <Pressable
                    key={item.code}
                    onPress={() => pick(item.code)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={name}
                    {...hoverTitle(name + ' · ' + item.nativeName)}
                    style={({ pressed }) => [s.flagBtn, active && s.flagBtnActive, pressed && { opacity: 0.8 }]}
                  >
                    <FlagIcon code={item.code} size={30} />
                  </Pressable>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

export function LanguageSelectorCard() {
  const s = useSkinStyles(makeStyles);
  const { t } = useLanguage();
  const { lang, languages, setLang } = useStudyLanguage();

  return (
    <Card>
      <View style={s.cardRow}>
        <Text style={s.cardTitle}>Изучаемый язык</Text>
        <View style={s.flagRow}>
          {languages.map((item) => {
            const active = item.code === lang.code;
            const name = t(item.name);
            return (
              <Pressable
                key={item.code}
                onPress={() => setLang(item.code)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={name}
                {...hoverTitle(name + ' · ' + item.nativeName)}
                style={({ pressed }) => [s.flagBtn, active && s.flagBtnActive, pressed && { opacity: 0.8 }]}
              >
                <FlagIcon code={item.code} size={22} />
              </Pressable>
            );
          })}
        </View>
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
    sheetHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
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
    flagBtnActive: {
      borderColor: colors.accent,
      backgroundColor: colors.accentSoft,
    },
    cardRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    cardTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  });
