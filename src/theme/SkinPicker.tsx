/** Выбор скина — все скины Star Typing Mobile (как в ряду скинов на десктопе и в вебе).
 *
 * Каждая плитка — мини-превью скина: его фон, карточка, полоски текста и кнопка
 * акцентного цвета, значок и русское название. Тап сразу перекрашивает всё
 * приложение (через SkinContext), выбор сохраняется на устройстве (ключ `st_skin`). */
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../i18n/T';

import { colors, useSkin, useSkinStyles } from '../theme';
import { SKINS } from './skins';

export function SkinPicker() {
  const s = useSkinStyles(makeStyles);
  const { skin, setSkinId } = useSkin();
  return (
    <View style={s.grid} accessibilityRole="radiogroup">
      {SKINS.map((item) => {
        const active = item.id === skin.id;
        const c = item.colors;
        return (
          <Pressable
            key={item.id}
            onPress={() => setSkinId(item.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected: active, checked: active }}
            accessibilityLabel={`Скин ${item.name}`}
            style={({ pressed }) => [
              s.tile,
              {
                backgroundColor: c.bg,
                borderColor: active ? c.accent : c.line,
                borderWidth: active ? 3 : Math.max(1, item.borderWidth),
                borderRadius: Math.max(8, item.radius.card),
              },
              active && { boxShadow: `0 0 0 3px ${c.accent}66` },
              pressed && { opacity: 0.8 },
            ]}
          >
            <View style={s.previewRow}>
              <Text style={s.glyph}>{item.glyph}</Text>
              <View
                style={[
                  s.miniCard,
                  {
                    backgroundColor: c.card,
                    borderColor: c.line,
                    borderRadius: Math.max(2, Math.min(8, item.radius.card)),
                  },
                ]}
              >
                <View style={[s.miniLine, { backgroundColor: c.text, width: '80%' }]} />
                <View style={[s.miniLine, { backgroundColor: c.muted, width: '55%' }]} />
                <View
                  style={[
                    s.miniButton,
                    { backgroundColor: c.accent, borderRadius: Math.max(2, Math.min(6, item.radius.button)) },
                  ]}
                />
              </View>
            </View>
            <View style={s.swatches}>
              {[c.bg, c.card, c.accent, c.text, c.ok, c.danger].map((col, i) => (
                <View key={i} style={[s.swatch, { backgroundColor: col, borderColor: c.line }]} />
              ))}
            </View>
            <View style={s.nameRow}>
              <Text numberOfLines={1} style={[s.name, { color: active ? c.text : c.muted }]}>
                {item.name}
              </Text>
              {active ? (
                <View style={[s.check, { backgroundColor: c.accent }]}>
                  <Text style={[s.checkText, { color: c.onAccent }]}>✓</Text>
                </View>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SkinSection({ hint }: { hint?: string }) {
  const s = useSkinStyles(makeStyles);
  const { skin } = useSkin();
  return (
    <View style={s.section}>
      <Text style={s.label}>🎨 Оформление</Text>
      <Text style={s.current}>
        Сейчас: {skin.glyph} {skin.name}
      </Text>
      <SkinPicker />
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    section: { gap: 8 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    tile: {
      flexGrow: 1,
      flexBasis: '30%',
      minWidth: 104,
      maxWidth: 240,
      minHeight: 96,
      padding: 8,
      gap: 6,
    },
    previewRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    glyph: { fontSize: 22, lineHeight: 28 },
    miniCard: {
      flex: 1,
      borderWidth: 1,
      padding: 5,
      gap: 3,
    },
    miniLine: { height: 4, borderRadius: 2 },
    miniButton: { height: 8, width: '45%', marginTop: 1 },
    swatches: { flexDirection: 'row', gap: 3 },
    swatch: { width: 12, height: 12, borderRadius: 6, borderWidth: 1 },
    nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
    name: { fontSize: 13, fontWeight: '700', flexShrink: 1 },
    check: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
    checkText: { fontSize: 12, fontWeight: '900', lineHeight: 14 },
    label: { color: colors.text, fontSize: 18, fontWeight: '700' },
    current: { color: colors.muted, fontSize: 14 },
    hint: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  });
