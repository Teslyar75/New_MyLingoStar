/**
 * Переключатель изучаемого языка:
 * - LanguagePill — компактная пилюля «🇬🇧 Английский ▾» для шапки «Путь» и «Наборы»;
 * - LanguageSelectorCard — встроенный выбор языка для экрана «Профиль».
 */
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useStudyLanguage } from '../curriculum/languageStore';
import type { StudyLangCode } from '../curriculum/languageStore';
import { colors, useSkinStyles } from '../theme';
import { Card } from '../ui/kit';

export function LanguagePill() {
  const s = useSkinStyles(makeStyles);
  const { lang, languages, setLang } = useStudyLanguage();
  const [open, setOpen] = useState(false);

  const pick = (code: StudyLangCode) => {
    setLang(code);
    setOpen(false);
  };

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [s.pill, pressed && { opacity: 0.78 }]}
        hitSlop={6}
      >
        <Text style={s.pillFlag}>{lang.flag}</Text>
        <Text style={s.pillText} numberOfLines={1}>
          {lang.name}
        </Text>
        <Text style={s.pillCaret}>▾</Text>
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={s.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={s.sheet} onPress={() => undefined}>
            <View style={s.sheetHead}>
              <Text style={s.sheetTitle}>Изучаемый язык</Text>
              <Pressable onPress={() => setOpen(false)} hitSlop={8}>
                <Text style={s.close}>✕</Text>
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 8 }}>
              {languages.map((item) => {
                const active = item.code === lang.code;
                return (
                  <Pressable
                    key={item.code}
                    onPress={() => pick(item.code)}
                    style={({ pressed }) => [
                      s.option,
                      active && s.optionActive,
                      pressed && { opacity: 0.85 },
                    ]}
                  >
                    <Text style={s.optionFlag}>{item.flag}</Text>
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={s.optionNameRow}>
                        <Text style={[s.optionName, active && s.optionNameActive]}>{item.name}</Text>
                        <Text style={s.optionNative}>{item.nativeName}</Text>
                      </View>
                      <Text style={s.optionSummary} numberOfLines={2}>
                        {item.summary}
                      </Text>
                    </View>
                    {active ? <Text style={s.check}>✓</Text> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

export function LanguageSelectorCard() {
  const s = useSkinStyles(makeStyles);
  const { lang, languages, setLang } = useStudyLanguage();

  return (
    <Card>
      <Text style={s.cardTitle}>Изучаемый язык</Text>
      <Text style={s.cardHint}>
        Переключает уровни CEFR, наборы, грамматику, озвучку и каталог книг. Прогресс по каждому языку хранится отдельно.
      </Text>
      <View style={s.chips}>
        {languages.map((item) => {
          const active = item.code === lang.code;
          return (
            <Pressable
              key={item.code}
              onPress={() => setLang(item.code)}
              style={({ pressed }) => [
                s.langChip,
                active && s.langChipActive,
                pressed && { opacity: 0.8 },
              ]}
            >
              <Text style={s.langChipFlag}>{item.flag}</Text>
              <Text style={[s.langChipText, active && s.langChipTextActive]}>
                {item.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={s.activeSummary}>
        {lang.flag} {lang.name} ({lang.nativeName}) — {lang.summary}
      </Text>
    </Card>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.cardAlt,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: 999,
      paddingHorizontal: 11,
      paddingVertical: 6,
      maxWidth: 170,
    },
    pillFlag: { fontSize: 15 },
    pillText: { color: colors.text, fontSize: 13, fontWeight: '700', flexShrink: 1 },
    pillCaret: { color: colors.muted, fontSize: 12, fontWeight: '700' },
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
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: colors.cardAlt,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.line,
      padding: 12,
    },
    optionActive: {
      borderColor: colors.accent,
      backgroundColor: colors.bg,
    },
    optionFlag: { fontSize: 24 },
    optionNameRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
    optionName: { color: colors.text, fontSize: 15, fontWeight: '800' },
    optionNameActive: { color: colors.accent },
    optionNative: { color: colors.muted, fontSize: 12, fontWeight: '600' },
    optionSummary: { color: colors.muted, fontSize: 12, lineHeight: 16 },
    check: { color: colors.accent, fontSize: 18, fontWeight: '800' },
    cardTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
    cardHint: { color: colors.muted, fontSize: 13, lineHeight: 18 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
    langChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.cardAlt,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.line,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    langChipActive: {
      borderColor: colors.accent,
      backgroundColor: colors.accent,
    },
    langChipFlag: { fontSize: 16 },
    langChipText: { color: colors.text, fontSize: 14, fontWeight: '700' },
    langChipTextActive: { color: colors.onAccent },
    activeSummary: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 2 },
  });
