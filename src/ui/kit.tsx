/** Мелкие общие элементы интерфейса MyLingoStar. */
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../i18n/T';

import { colors, gap, shape, type as font, useSkinStyles } from '../theme';
import { STATUS_COLORS, STATUS_LABELS } from '../curriculum/types';
import type { NodeStatus } from '../curriculum/types';

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  small,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  small?: boolean;
}) {
  const s = useSkinStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        s.btn,
        kind === 'secondary' && s.btnSecondary,
        kind === 'danger' && s.btnDanger,
        small && s.btnSmall,
        (pressed || disabled) && { opacity: 0.6 },
      ]}
    >
      <Text style={[s.btnText, kind === 'secondary' && s.btnTextSecondary, small && { fontSize: font.caption }]}>{title}</Text>
    </Pressable>
  );
}

export function Chip({
  label,
  active,
  onPress,
  color,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  color?: string;
}) {
  const s = useSkinStyles(makeStyles);
  return (
    <Pressable onPress={onPress} style={[s.chip, active && s.chipActive, active && color ? { backgroundColor: color, borderColor: color } : null]}>
      <Text style={[s.chipText, active && s.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

export function StatusBadge({ status, pct }: { status: NodeStatus; pct?: number }) {
  const s = useSkinStyles(makeStyles);
  const c = STATUS_COLORS[status];
  const text =
    status === 'in_progress' && pct !== undefined ? `${STATUS_LABELS[status]} · ${pct}%` : STATUS_LABELS[status];
  return (
    <View style={[s.badge, { borderColor: c }]}>
      <View style={[s.dot, { backgroundColor: c }]} />
      <Text style={[s.badgeText, { color: c }]}>{text}</Text>
    </View>
  );
}

export function ProgressBar({ pct, color }: { pct: number; color?: string }) {
  const s = useSkinStyles(makeStyles);
  const w = `${Math.max(0, Math.min(100, pct))}%` as `${number}%`;
  return (
    <View style={s.track}>
      <View style={[s.fill, { width: w, backgroundColor: color ?? colors.accent }]} />
    </View>
  );
}

export function Notice({ text, tone = 'info', action }: { text: string; tone?: 'info' | 'warn'; action?: ReactNode }) {
  const s = useSkinStyles(makeStyles);
  return (
    <View style={[s.notice, tone === 'warn' && s.noticeWarn]}>
      <Text style={s.noticeText}>{text}</Text>
      {action}
    </View>
  );
}

export function Loading({ text }: { text?: string }) {
  const s = useSkinStyles(makeStyles);
  return (
    <View style={s.loading}>
      <ActivityIndicator size="large" color={colors.accent} />
      {text ? <Text style={s.muted}>{text}</Text> : null}
    </View>
  );
}

export function Card({ children }: { children: ReactNode }) {
  const s = useSkinStyles(makeStyles);
  return <View style={s.card}>{children}</View>;
}

const makeStyles = () =>
  StyleSheet.create({
    btn: {
      backgroundColor: colors.accent,
      borderRadius: shape.button,
      paddingVertical: 12,
      paddingHorizontal: 16,
      alignItems: 'center',
      justifyContent: 'center',
    },
    btnSecondary: { backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: colors.line },
    btnDanger: { backgroundColor: colors.danger },
    btnSmall: { paddingVertical: 7, paddingHorizontal: 10 },
    btnText: { color: colors.onAccent, fontWeight: '700', fontSize: font.body },
    btnTextSecondary: { color: colors.text },
    chip: {
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 999,
      paddingVertical: 6,
      paddingHorizontal: 12,
      backgroundColor: colors.card,
    },
    chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
    chipText: { color: colors.text, fontSize: font.caption, fontWeight: '600' },
    chipTextActive: { color: colors.onAccent },
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      borderWidth: 1,
      borderRadius: 999,
      paddingVertical: 2,
      paddingHorizontal: 8,
      alignSelf: 'flex-start',
    },
    dot: { width: 8, height: 8, borderRadius: 4 },
    badgeText: { fontSize: 12, fontWeight: '700' },
    track: { height: 8, borderRadius: 4, backgroundColor: colors.cardAlt, overflow: 'hidden' },
    fill: { height: 8, borderRadius: 4 },
    notice: {
      backgroundColor: colors.accentSoft,
      borderRadius: shape.card,
      padding: gap.small + 2,
      gap: 6,
      borderWidth: 1,
      borderColor: colors.line,
    },
    noticeWarn: { borderColor: STATUS_COLORS.needs_review },
    noticeText: { color: colors.text, fontSize: font.caption },
    loading: { padding: 40, alignItems: 'center', gap: 12 },
    muted: { color: colors.muted },
    card: {
      backgroundColor: colors.card,
      borderRadius: shape.card,
      borderWidth: shape.border,
      borderColor: colors.line,
      padding: gap.medium,
      gap: gap.small,
    },
  });
