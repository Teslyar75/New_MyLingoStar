/** Вкладка «Частота»: частотный тренажёр 1000–20 000 слов напрямую. */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../i18n/T';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { LearningPath } from '../components/LearningPath';
import type { PathNode } from '../components/LearningPath';
import { PathScaffold } from '../components/PathScaffold';
import { loadFrequencySet } from '../curriculum/contentApi';
import { aggregate, itemStatus, useProgressVersion } from '../curriculum/progress';
import { registerItems } from '../curriculum/registry';
import { FREQ_SETS } from '../curriculum/types';
import type { NodeStatus, PathItem } from '../curriculum/types';
import { STATUS_LABELS } from '../curriculum/types';
import type { FrequencyStackParams } from '../navigation/types';
import { colors, useSkinStyles } from '../theme';
import { Chip, Loading } from '../ui/kit';

const PAGE = 60;

export function FrequencyHomeScreen({ navigation }: NativeStackScreenProps<FrequencyStackParams, 'FrequencyHome'>) {
  useProgressVersion();
  const nodes: PathNode[] = FREQ_SETS.map((f, i) => ({
    id: f.id,
    marker: String(i + 1),
    title: f.title,
    subtitle: f.id === 'dev-interview' ? 'IT-термины для собеседований' : `Набор ${f.id}`,
    info: { status: 'not_started', pct: 0, done: 0, total: 0 },
    onPress: () => navigation.navigate('FrequencySet', { setId: f.id, title: f.title }),
  }));
  return (
    <PathScaffold title="Частотный тренажёр" crumbs={[{ label: 'Частота' }, { label: '1000–20 000 слов' }]}>
      <LearningPath nodes={nodes} />
    </PathScaffold>
  );
}

export function FrequencySetScreen({ navigation, route }: NativeStackScreenProps<FrequencyStackParams, 'FrequencySet'>) {
  const { setId, title } = route.params;
  const s = useSkinStyles(makeStyles);
  useProgressVersion();
  const [items, setItems] = useState<PathItem[]>([]);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [shown, setShown] = useState(PAGE);
  const [filter, setFilter] = useState<NodeStatus | 'all'>('all');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void loadFrequencySet(setId as (typeof FREQ_SETS)[number]['id']).then((r) => {
      if (!alive) return;
      registerItems(r.items, { block: 'frequency' });
      setItems(r.items);
      setOffline(r.offline);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [setId]);

  const visible = items.filter((it) => filter === 'all' || itemStatus(it).status === filter);
  const slice = visible.slice(0, shown);
  const open = (item: PathItem) => navigation.navigate('WordCardPath', { itemKey: item.key });
  const next = items.find((it) => itemStatus(it).status !== 'mastered');
  const info = aggregate(items.map(itemStatus));

  const nodes: PathNode[] = [];
  for (let i = 0; i < slice.length; i += 6) {
    const part = slice.slice(i, i + 6);
    nodes.push({
      id: `g${i}`,
      marker: '▸',
      title: `Блок ${Math.floor(i / 6) + 1}`,
      subtitle: `ранги ${part[0]?.rank ?? ''}–${part[part.length - 1]?.rank ?? ''}`,
      info: aggregate(part.map(itemStatus)),
    });
    part.forEach((item, k) =>
      nodes.push({
        id: item.key,
        marker: String(i + k + 1),
        title: item.label,
        subtitle: [item.translation, item.ipa, item.rank ? `ранг ${item.rank}` : ''].filter(Boolean).join(' · '),
        info: itemStatus(item),
        highlight: next?.key === item.key,
        onPress: () => open(item),
      }),
    );
  }

  return (
    <PathScaffold
      title={title}
      crumbs={[{ label: 'Частота', onPress: () => navigation.navigate('FrequencyHome') }, { label: title }]}
      onBack={() => navigation.goBack()}
      offline={offline}
      continueLabel={next ? `▶ Продолжить · ${next.label}` : '✓ Набор пройден'}
      onContinue={next ? () => open(next) : undefined}
      headerExtra={
        <View style={{ gap: 6 }}>
          <Text style={s.muted}>
            Слов: {items.length} · изучено {info.done} · {info.pct}%
          </Text>
          <View style={s.filters}>
            <Chip label="Все" active={filter === 'all'} onPress={() => setFilter('all')} />
            {(['not_started', 'in_progress', 'needs_review', 'mastered'] as NodeStatus[]).map((st) => (
              <Chip key={st} label={STATUS_LABELS[st]} active={filter === st} onPress={() => setFilter(st)} />
            ))}
          </View>
        </View>
      }
    >
      {loading ? <Loading text="Загружаем частотный набор…" /> : null}
      <LearningPath nodes={nodes} />
      {shown < visible.length ? (
        <Text style={s.more} onPress={() => setShown(shown + PAGE)}>
          Показать ещё {Math.min(PAGE, visible.length - shown)} из {visible.length - shown}
        </Text>
      ) : null}
    </PathScaffold>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    muted: { color: colors.muted, fontSize: 13 },
    filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    more: { color: colors.accent, textAlign: 'center', padding: 14, fontWeight: '700' },
  });
