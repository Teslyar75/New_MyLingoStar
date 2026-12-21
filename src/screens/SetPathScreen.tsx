/** Уровень 3 дорожки: внутри набора — карточки, разбитые на мини-блоки по 6, с фильтром по статусу. */
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../i18n/T';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { LearningPath } from '../components/LearningPath';
import type { PathNode } from '../components/LearningPath';
import { PathScaffold } from '../components/PathScaffold';
import { getLevelCurriculum } from '../curriculum/lessonBuilder';
import { aggregate, itemStatus, useProgressVersion } from '../curriculum/progress';
import { registerItems } from '../curriculum/registry';
import type { Lesson, LessonBlock, NodeStatus, PathItem } from '../curriculum/types';
import { STATUS_LABELS, plural } from '../curriculum/types';
import type { PathStackParams } from '../navigation/types';
import { colors, useSkinStyles } from '../theme';
import { Chip, Loading, Notice } from '../ui/kit';

type Props = NativeStackScreenProps<PathStackParams, 'SetPath'>;

export const MINI_BLOCK = 6;

type Row =
  | { type: 'group'; id: string; title: string; items: PathItem[] }
  | { type: 'item'; id: string; item: PathItem; n: number };

function subtitleFor(item: PathItem): string {
  if (item.kind === 'word') {
    return [item.translation, item.ipa, item.freqTag].filter(Boolean).join(' · ');
  }
  if (item.kind === 'verb') {
    const forms = [item.lemma ?? item.label, item.v2 || '—', item.v3 || '—'].join(' – ');
    return [item.translation, `${item.irregular ? 'Неправильный' : 'Правильный'}: ${forms}`, item.cefr].filter(Boolean).join(' · ');
  }
  if (item.kind === 'phrasal') return [item.translation, item.level ? `уровень ${item.level}` : ''].filter(Boolean).join(' · ');
  if (item.kind === 'formation') return [item.translation, item.detail].filter(Boolean).join(' · ');
  return [item.detail, item.level ? `уровень ${item.level}` : ''].filter(Boolean).join(' · ');
}

export function SetPathScreen({ navigation, route }: Props) {
  const { level, lessonId, blockId } = route.params;
  const s = useSkinStyles(makeStyles);
  useProgressVersion();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [block, setBlock] = useState<LessonBlock | null>(null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<NodeStatus | 'all'>('all');

  useEffect(() => {
    let alive = true;
    void getLevelCurriculum(level).then((d) => {
      if (!alive) return;
      const l = d.curriculum.lessons.find((x) => x.id === lessonId) ?? null;
      const b = l?.blocks.find((x) => x.id === blockId) ?? null;
      if (b) registerItems(b.items, { block: b.kind, level, lessonId });
      setLesson(l);
      setBlock(b);
      setOffline(d.offline);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [level, lessonId, blockId]);

  const items = block?.items ?? [];
  const visible = items.filter((it) => filter === 'all' || itemStatus(it).status === filter);

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    for (let i = 0; i < visible.length; i += MINI_BLOCK) {
      const part = visible.slice(i, i + MINI_BLOCK);
      out.push({ type: 'group', id: `g${i}`, title: `Блок ${Math.floor(i / MINI_BLOCK) + 1}`, items: part });
      part.forEach((item, k) => out.push({ type: 'item', id: item.key, item, n: i + k + 1 }));
    }
    return out;
  }, [visible]);

  const openItem = (item: PathItem) =>
    navigation.navigate('WordCardPath', { level, lessonId, blockId, itemKey: item.key });

  const nextItem =
    items.find((it) => itemStatus(it).status === 'needs_review') ??
    items.find((it) => itemStatus(it).status === 'in_progress') ??
    items.find((it) => itemStatus(it).status === 'not_started');

  const nodes: PathNode[] = rows.map((r) => {
    if (r.type === 'group') {
      const info = aggregate(r.items.map(itemStatus));
      return {
        id: r.id,
        marker: '▸',
        title: `${r.title} · ${plural(r.items.length, 'карточка', 'карточки', 'карточек')}`,
        subtitle: `${r.items[0]?.label ?? ''} … ${r.items[r.items.length - 1]?.label ?? ''}`,
        info,
      };
    }
    return {
      id: r.id,
      marker: String(r.n),
      title: r.item.label,
      subtitle: subtitleFor(r.item),
      info: itemStatus(r.item),
      badges:
        r.item.kind === 'verb' ? (
          <View style={[s.badge, r.item.irregular ? s.badgeIrr : null]}>
            <Text style={[s.badgeText, r.item.irregular ? s.badgeIrrText : null]}>
              {r.item.irregular ? 'Неправильный' : 'Правильный'} · 12 времён
            </Text>
          </View>
        ) : undefined,
      highlight: nextItem?.key === r.item.key,
      onPress: () => openItem(r.item),
    };
  });

  const counts = (st: NodeStatus) => items.filter((it) => itemStatus(it).status === st).length;

  return (
    <PathScaffold
      title={block?.title ?? 'Набор'}
      crumbs={[
        { label: 'Путь', onPress: () => navigation.navigate('LevelPath') },
        { label: level, onPress: () => navigation.navigate('LevelPath') },
        {
          label: lesson ? `Урок ${lesson.index}` : 'Урок',
          onPress: () => navigation.navigate('LessonPath', { level, lessonId }),
        },
        { label: block?.title ?? 'Набор' },
      ]}
      onBack={() => navigation.goBack()}
      offline={offline}
      continueLabel={nextItem ? `▶ Продолжить путь · ${nextItem.label}` : '✓ Набор пройден'}
      onContinue={nextItem ? () => openItem(nextItem) : undefined}
      headerExtra={
        <View style={s.filters}>
          <Chip label={`Все · ${items.length}`} active={filter === 'all'} onPress={() => setFilter('all')} />
          {(['not_started', 'in_progress', 'needs_review', 'mastered'] as NodeStatus[]).map((st) => (
            <Chip key={st} label={`${STATUS_LABELS[st]} · ${counts(st)}`} active={filter === st} onPress={() => setFilter(st)} />
          ))}
        </View>
      }
    >
      {loading ? <Loading /> : null}
      {!loading && !block ? <Notice text="Набор не найден." /> : null}
      {!loading && block && visible.length === 0 ? <Text style={s.muted}>Нет карточек с таким статусом.</Text> : null}
      <LearningPath nodes={nodes} />
    </PathScaffold>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    muted: { color: colors.muted, marginBottom: 8 },
    badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: colors.cardAlt },
    badgeText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
    badgeIrr: { backgroundColor: '#FDECC8' },
    badgeIrrText: { color: '#9A5B00' },
  });
