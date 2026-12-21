/**
 * Вертикальная дорожка прогресса: линия сверху вниз, узлы, подписи справа.
 * Цвет каждого узла и отрезка линии зависит от изученности:
 *   not_started — серый пунктир, in_progress — синий, mastered — зелёный, needs_review — янтарный.
 * Отрезок ПОД узлом окрашен статусом этого узла.
 */
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../i18n/T';

import { colors, useSkinStyles } from '../theme';
import { useFontScale } from '../theme/fontScaleStore';
import { STATUS_COLORS } from '../curriculum/types';
import type { NodeStatus } from '../curriculum/types';
import type { StatusInfo } from '../curriculum/progress';

export type PathNode = {
  id: string;
  /** Текст внутри кружка: номер или значок. */
  marker: string;
  title: string;
  subtitle?: string;
  info: StatusInfo;
  badges?: ReactNode;
  onPress?: () => void;
  /** Раскрытое содержимое под подписью (например, PronunciationCheck). */
  expanded?: ReactNode;
  highlight?: boolean;
};

const RAIL = 64;
const NODE = 46;

function Segment({ status }: { status: NodeStatus }) {
  const color = STATUS_COLORS[status];
  if (status === 'not_started') {
    return (
      <View style={seg.dashed}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[seg.dash, { backgroundColor: color }]} />
        ))}
      </View>
    );
  }
  return <View style={[seg.solid, { backgroundColor: color }]} />;
}

const seg = StyleSheet.create({
  dashed: { flex: 1, alignItems: 'center', justifyContent: 'space-evenly', paddingVertical: 2 },
  dash: { width: 5, height: 8, borderRadius: 2 },
  solid: { flex: 1, width: 6, borderRadius: 3, alignSelf: 'center' },
});

export function LearningPath({
  nodes,
  header,
  footer,
  studyText,
}: {
  nodes: PathNode[];
  header?: ReactNode;
  footer?: ReactNode;
  /** Заголовки узлов — учебный текст (примеры, формы глаголов): масштаб «Шрифт текстов». */
  studyText?: boolean;
}) {
  const s = useSkinStyles(makeStyles);
  const { uiScale } = useFontScale();
  const kind = studyText ? 'text' : 'ui';
  // Кружок узла растёт вместе со шрифтом интерфейса, чтобы номер не обрезался.
  const nodeSize = Math.round(NODE * Math.max(1, uiScale));
  const railWidth = Math.round(RAIL * Math.max(1, uiScale));
  return (
    <View>
      {header}
      {nodes.map((n, i) => {
        const color = STATUS_COLORS[n.info.status];
        const last = i === nodes.length - 1;
        const started = n.info.status !== 'not_started';
        return (
          <View key={n.id} style={s.row}>
            <View style={[s.rail, { width: railWidth }]}>
              <View
                style={[
                  s.node,
                  { width: nodeSize, height: nodeSize, borderRadius: nodeSize / 2 },
                  { borderColor: color },
                  started ? { backgroundColor: color } : { backgroundColor: colors.card },
                  n.highlight && s.nodeHighlight,
                ]}
              >
                <Text style={[s.marker, { color: started ? '#FFFFFF' : color }]} numberOfLines={1}>
                  {n.info.status === 'mastered' ? '✓' : n.marker}
                </Text>
              </View>
              {!last ? <Segment status={n.info.status} /> : <View style={{ height: 8 }} />}
            </View>
            <View style={s.body}>
              <Pressable
                onPress={n.onPress}
                disabled={!n.onPress}
                style={({ pressed }) => [s.card, { borderLeftColor: color }, n.highlight && s.cardHighlight, pressed && { opacity: 0.7 }]}
              >
                <Text scaleKind={kind} style={s.title}>{n.title}</Text>
                {n.subtitle ? <Text scaleKind={kind} style={s.subtitle}>{n.subtitle}</Text> : null}
                <View style={s.meta}>
                  <View style={[s.pill, { borderColor: color }]}>
                    <Text style={[s.pillText, { color }]}>
                      {n.info.status === 'not_started'
                        ? 'Не начато'
                        : n.info.status === 'mastered'
                          ? 'Изучено'
                          : n.info.status === 'needs_review'
                            ? `Повторить · ${n.info.pct}%`
                            : `В процессе · ${n.info.pct}%`}
                    </Text>
                  </View>
                  {n.info.total > 1 ? (
                    <Text style={s.count}>
                      {n.info.done}/{n.info.total}
                    </Text>
                  ) : null}
                  {n.badges}
                </View>
              </Pressable>
              {n.expanded ? <View style={s.expanded}>{n.expanded}</View> : null}
            </View>
          </View>
        );
      })}
      {footer}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'stretch' },
    rail: { width: RAIL, alignItems: 'center' },
    node: {
      width: NODE,
      height: NODE,
      borderRadius: NODE / 2,
      borderWidth: 3,
      alignItems: 'center',
      justifyContent: 'center',
    },
    nodeHighlight: {
      shadowColor: '#2F80ED',
      shadowOpacity: 0.6,
      shadowRadius: 8,
      elevation: 6,
      borderWidth: 4,
    },
    marker: { fontWeight: '800', fontSize: 15 },
    body: { flex: 1, paddingBottom: 18, paddingRight: 4 },
    card: {
      backgroundColor: colors.card,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.line,
      borderLeftWidth: 5,
      padding: 12,
      gap: 4,
      minHeight: NODE,
    },
    cardHighlight: { borderColor: colors.accent },
    title: { color: colors.text, fontSize: 17, fontWeight: '700' },
    subtitle: { color: colors.muted, fontSize: 14 },
    meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 4 },
    pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
    pillText: { fontSize: 12, fontWeight: '700' },
    count: { color: colors.muted, fontSize: 12 },
    expanded: { marginTop: 8 },
  });
