/** Уровень 1 дорожки: выбор уровня A1–C2, прогресс уровня, магистраль уроков. */
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../i18n/T';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { LearningPath } from '../components/LearningPath';
import type { PathNode } from '../components/LearningPath';
import { LanguagePill } from '../components/LanguagePicker';
import { UiLanguagePill } from '../components/UiLanguagePicker';
import { PathScaffold } from '../components/PathScaffold';
import { useBasket } from '../context/LessonBasketContext';
import { useAppState } from '../context/AppStateContext';
import { useStudyLanguage } from '../curriculum/languageStore';
import { getLevelCurriculum, resetCurriculum } from '../curriculum/lessonBuilder';
import { clearContentCache } from '../curriculum/contentApi';
import { lessonStatus, levelStatus, useProgressVersion } from '../curriculum/progress';
import { LEVELS, LEVEL_TITLES, STATUS_COLORS } from '../curriculum/types';
import type { Lesson, LevelCurriculum } from '../curriculum/types';
import type { PathStackParams } from '../navigation/types';
import { colors, useSkinStyles } from '../theme';
import { Chip, Loading, Notice, ProgressBar } from '../ui/kit';

type Props = NativeStackScreenProps<PathStackParams, 'LevelPath'>;

export function LevelPathScreen({ navigation }: Props) {
  const s = useSkinStyles(makeStyles);
  const { level, setLevel, checkConnection } = useAppState();
  const { lang } = useStudyLanguage();
  const basket = useBasket();
  const availLevels = lang.cefrLevels;
  const activeLevel = availLevels.includes(level) ? level : availLevels[0];
  useProgressVersion();
  const [data, setData] = useState<{ curriculum: LevelCurriculum; offline: boolean } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!availLevels.includes(level)) setLevel(availLevels[0]);
  }, [availLevels, level, setLevel]);

  const load = useCallback(
    async (force = false) => {
      setLoading(true);
      const d = await getLevelCurriculum(activeLevel, force, lang.code);
      setData(d);
      setLoading(false);
    },
    [activeLevel, lang.code],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const reconnect = async () => {
    clearContentCache();
    resetCurriculum();
    await checkConnection();
    await load(true);
    void basket.refreshAssigned();
  };

  const lessons = data?.curriculum.lessons ?? [];
  const lvl = data ? levelStatus(data.curriculum) : null;
  const nextLesson: Lesson | undefined =
    lessons.find((l) => lessonStatus(l).status === 'needs_review') ??
    lessons.find((l) => lessonStatus(l).status === 'in_progress') ??
    lessons.find((l) => lessonStatus(l).status !== 'mastered');

  const open = (l: Lesson) => navigation.navigate('LessonPath', { level: activeLevel, lessonId: l.id });

  const nodes: PathNode[] = lessons.map((l) => {
    const info = lessonStatus(l);
    const blocks = l.blocks.filter((b) => b.items.length).map((b) => `${b.title.split(' ')[0]} ${b.items.length}`);
    return {
      id: l.id,
      marker: String(l.index),
      title: `Урок ${l.index} · ${l.title}`,
      subtitle: blocks.join(' · '),
      info,
      highlight: nextLesson?.id === l.id,
      badges: basket.lessonHasHomework(l.id) ? (
        <View style={s.hw}>
          <Text style={s.hwText}>ДЗ</Text>
        </View>
      ) : null,
      onPress: () => open(l),
    };
  });

  return (
    <PathScaffold
      title={lang.code === 'en' ? 'Путь изучения английского' : 'Путь · ' + lang.name}
      headerRight={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <LanguagePill />
          <UiLanguagePill />
        </View>
      }
      crumbs={[{ label: 'Путь' }, { label: LEVEL_TITLES[activeLevel] }]}
      offline={data?.offline}
      onReconnect={reconnect}
      continueLabel={nextLesson ? `▶ Продолжить путь · Урок ${nextLesson.index}` : '✓ Уровень пройден'}
      onContinue={nextLesson ? () => open(nextLesson) : undefined}
      headerExtra={
        <View style={{ gap: 8 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.levels}>
            {availLevels.map((lv) => (
              <Chip key={lv} label={lv} active={lv === activeLevel} onPress={() => setLevel(lv)} />
            ))}
          </ScrollView>
          {lvl ? (
            <View style={{ gap: 4 }}>
              <View style={s.progressRow}>
                <Text style={s.progressText}>
                  Прогресс уровня: {lvl.pct}% · уроков изучено {lvl.done}/{lvl.total}
                </Text>
              </View>
              <ProgressBar pct={lvl.pct} color={STATUS_COLORS[lvl.status]} />
            </View>
          ) : null}
        </View>
      }
    >
      {loading ? <Loading text="Собираем уроки уровня…" /> : null}
      {!loading && data && !data.curriculum.unlocked ? (
        <Notice tone="warn" text={data.curriculum.hint || 'Уровень пока закрыт на сервере.'} />
      ) : null}
      {!loading && lessons.length === 0 ? <Notice text="На этом уровне пока нет уроков." /> : null}
      {!loading ? (
        <LearningPath
          nodes={nodes}
          header={
            <Text style={s.legend}>
              <Text style={{ color: STATUS_COLORS.not_started }}>● не начато </Text>
              <Text style={{ color: STATUS_COLORS.in_progress }}>● в процессе </Text>
              <Text style={{ color: STATUS_COLORS.mastered }}>● изучено </Text>
              <Text style={{ color: STATUS_COLORS.needs_review }}>● повторить</Text>
            </Text>
          }
        />
      ) : null}
    </PathScaffold>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    levels: { gap: 8, paddingVertical: 2 },
    progressRow: { flexDirection: 'row', justifyContent: 'space-between' },
    progressText: { color: colors.muted, fontSize: 13 },
    legend: { fontSize: 12, marginBottom: 10, marginLeft: 4 },
    hw: { backgroundColor: '#F2A516', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 },
    hwText: { color: '#1A1A1A', fontWeight: '800', fontSize: 11 },
  });
