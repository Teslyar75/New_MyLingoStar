/** Общая оболочка экранов дорожки: закреплённая шапка, хлебные крошки, «Продолжить путь». */
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../i18n/T';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useOffline } from '../offline/net';
import { useWaiting } from '../offline/useWaiting';
import { colors, useSkinStyles } from '../theme';
import { Notice } from '../ui/kit';

export type Crumb = { label: string; onPress?: () => void };

export function PathScaffold({
  title,
  crumbs,
  onBack,
  headerRight,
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
  headerRight?: ReactNode;
  headerExtra?: ReactNode;
  offline?: boolean;
  onReconnect?: () => void;
  continueLabel?: string;
  onContinue?: () => void;
  children: ReactNode;
}) {
  const s = useSkinStyles(makeStyles);
  const noNet = useOffline();
  const waiting = useWaiting();
  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.header}>
        <View style={s.titleRow}>
          {onBack ? (
            <Pressable onPress={onBack} style={({ pressed }) => [s.back, pressed && { opacity: 0.7 }]} hitSlop={8}>
              <Text style={s.backText}>‹</Text>
            </Pressable>
          ) : null}
          <Text style={[s.title, { flex: 1 }]} numberOfLines={2}>
            {title}
          </Text>
          {headerRight}
        </View>
        <View style={s.crumbs}>
          {crumbs.map((c, i) => (
            <View key={`${c.label}-${i}`} style={s.crumbItem}>
              {i > 0 ? <Text style={s.crumbSep}>›</Text> : null}
              <Pressable
                onPress={c.onPress}
                disabled={!c.onPress}
                hitSlop={6}
                style={({ pressed }) => [
                  s.crumbPill,
                  c.onPress ? s.crumbPillLink : s.crumbPillCurrent,
                  pressed && c.onPress ? { opacity: 0.75 } : null,
                ]}
              >
                <Text style={[s.crumb, c.onPress ? s.crumbLink : s.crumbCurrent]} numberOfLines={1}>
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
        ) : noNet ? (
          <View style={{ marginBottom: 12 }}>
            <Notice text={'📴 Без сети: показываем сохранённое на устройстве.' + (waiting ? ' Ответов ждут связи: ' + waiting : '')} />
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
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
      gap: 8,
    },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    back: { minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
    backText: { color: colors.accent, fontSize: 32, lineHeight: 34 },
    title: { color: colors.text, fontSize: 21, fontWeight: '800', flex: 1 },
    crumbs: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: 8 },
    crumbItem: { flexDirection: 'row', alignItems: 'center' },
    crumbSep: { color: colors.muted, fontSize: 18, fontWeight: '700', marginHorizontal: 6 },
    crumbPill: {
      minHeight: 36,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 10,
      justifyContent: 'center',
      borderWidth: 1,
    },
    crumbPillLink: {
      backgroundColor: colors.bg,
      borderColor: colors.accent,
    },
    crumbPillCurrent: {
      backgroundColor: 'transparent',
      borderColor: colors.line,
    },
    crumb: { fontSize: 15, lineHeight: 20 },
    crumbLink: { color: colors.accent, fontWeight: '700' },
    crumbCurrent: { color: colors.text, fontWeight: '600' },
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