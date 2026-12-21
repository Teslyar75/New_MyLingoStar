/** Общая оболочка экранов дорожки: закреплённая шапка, хлебные крошки, «Продолжить путь». */
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, useSkinStyles } from '../theme';
import { Notice } from '../ui/kit';

export type Crumb = { label: string; onPress?: () => void };

export function PathScaffold({
  title,
  crumbs,
  onBack,
  headerExtra,
  offline,
  onReconnect,
  continueLabel,
  onContinue,
  children,
}: {
  title: string;
  crumbs: Crumb[];
  onBack?: () => void;
  headerExtra?: ReactNode;
  offline?: boolean;
  onReconnect?: () => void;
  continueLabel?: string;
  onContinue?: () => void;
  children: ReactNode;
}) {
  const s = useSkinStyles(makeStyles);
  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.header}>
        <View style={s.titleRow}>
          {onBack ? (
            <Pressable onPress={onBack} style={s.back} hitSlop={8}>
              <Text style={s.backText}>‹</Text>
            </Pressable>
          ) : null}
          <Text style={s.title} numberOfLines={1}>
            {title}
          </Text>
        </View>
        <View style={s.crumbs}>
          {crumbs.map((c, i) => (
            <View key={`${c.label}-${i}`} style={s.crumbItem}>
              {i > 0 ? <Text style={s.crumbSep}>›</Text> : null}
              <Pressable onPress={c.onPress} disabled={!c.onPress}>
                <Text style={[s.crumb, c.onPress ? s.crumbLink : null]} numberOfLines={1}>
                  {c.label}
                </Text>
              </Pressable>
            </View>
          ))}
        </View>
        {headerExtra}
      </View>
      <ScrollView contentContainerStyle={s.content}>
        {offline ? (
          <View style={{ marginBottom: 12 }}>
            <Notice
              tone="warn"
              text="Офлайн-демо: сервер недоступен, показан встроенный стартовый контент. Прогресс сохраняется на устройстве."
              action={
                onReconnect ? (
                  <Pressable onPress={onReconnect}>
                    <Text style={s.reconnect}>↻ Переподключиться</Text>
                  </Pressable>
                ) : undefined
              }
            />
          </View>
        ) : null}
        {children}
      </ScrollView>
      {onContinue ? (
        <View style={s.footer}>
          <Pressable onPress={onContinue} style={({ pressed }) => [s.continue, pressed && { opacity: 0.8 }]}>
            <Text style={s.continueText}>{continueLabel ?? '▶ Продолжить путь'}</Text>
          </Pressable>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    header: {
      backgroundColor: colors.card,
      paddingHorizontal: 14,
      paddingTop: 8,
      paddingBottom: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
      gap: 6,
    },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    back: { paddingHorizontal: 6 },
    backText: { color: colors.accent, fontSize: 30, lineHeight: 32 },
    title: { color: colors.text, fontSize: 21, fontWeight: '800', flex: 1 },
    crumbs: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
    crumbItem: { flexDirection: 'row', alignItems: 'center' },
    crumbSep: { color: colors.muted, marginHorizontal: 6 },
    crumb: { color: colors.muted, fontSize: 13 },
    crumbLink: { color: colors.accent, fontWeight: '600' },
    content: { padding: 12, paddingBottom: 24, width: '100%', maxWidth: 760, alignSelf: 'center' },
    reconnect: { color: colors.accent, fontWeight: '700' },
    footer: {
      padding: 10,
      backgroundColor: colors.card,
      borderTopWidth: 1,
      borderTopColor: colors.line,
    },
    continue: {
      backgroundColor: colors.accent,
      borderRadius: 14,
      paddingVertical: 14,
      alignItems: 'center',
      width: '100%',
      maxWidth: 760,
      alignSelf: 'center',
    },
    continueText: { color: colors.onAccent, fontWeight: '800', fontSize: 17 },
  });
