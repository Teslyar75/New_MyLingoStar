/** Уровень 2 дорожки: внутри урока — дорожка наборов (блоков). */
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../i18n/T';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { useAuth } from '../auth/AuthContext';
import { LearningPath } from '../components/LearningPath';
import type { PathNode } from '../components/LearningPath';
import { PathScaffold } from '../components/PathScaffold';
import { useAppState } from '../context/AppStateContext';
import { useBasket } from '../context/LessonBasketContext';
import { getStudyLangCode } from '../curriculum/languageStore';
import { keepLesson } from '../offline/download';
import { getLevelCurriculum } from '../curriculum/lessonBuilder';
import { blockStatus, lessonStatus, useProgressVersion } from '../curriculum/progress';
import { BLOCK_ICONS, plural } from '../curriculum/types';
import type { Lesson, LessonBlock } from '../curriculum/types';
import type { PathStackParams } from '../navigation/types';
import { colors, useSkinStyles } from '../theme';
import { Button, Loading, Notice, ProgressBar } from '../ui/kit';

type Props = NativeStackScreenProps<PathStackParams, 'LessonPath'>;

export function LessonPathScreen({ navigation, route }: Props) {
  const { level, lessonId } = route.params;
  const s = useSkinStyles(makeStyles);
  const { pilot } = useAuth();
  const { demo } = useAppState();
  const basket = useBasket();
  useProgressVersion();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    void getLevelCurriculum(level).then((d) => {
      if (!alive) return;
      const found = d.curriculum.lessons.find((l) => l.id === lessonId) ?? null;
      setLesson(found);
      if (found && !d.offline) void keepLesson(found, getStudyLangCode());
      setOffline(d.offline);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [level, lessonId]);

  const isTeacher = !!(pilot?.is_teacher || pilot?.is_developer) || demo;
  const blocks = (lesson?.blocks ?? []).filter((b) => b.items.length > 0);
  const next: LessonBlock | undefined =
    blocks.find((b) => blockStatus(b).status === 'needs_review') ??
    blocks.find((b) => blockStatus(b).status === 'in_progress') ??
    blocks.find((b) => blockStatus(b).status !== 'mastered');

  const openBlock = useCallback(
    (b: LessonBlock) => navigation.navigate('SetPath', { level, lessonId, blockId: b.id }),
    [navigation, level, lessonId],
  );

  const giveHomework = () => {
    if (!lesson) return;
    basket.startFromLesson(lesson);
    navigation.navigate('TeacherLessonBasket');
  };

  const hasDraft = basket.draft?.lessonId === lessonId;
  const info = lesson ? lessonStatus(lesson) : null;

  const nodes: PathNode[] = blocks.map((b, i) => ({
    id: b.id,
    marker: BLOCK_ICONS[b.kind],
    title: `${i + 1}. ${b.title}`,
    subtitle: b.kind === 'grammar' ? `${plural(b.items.length, 'пункт', 'пункта', 'пунктов')} грамматики` : b.kind === 'verbs'
        ? `${plural(b.items.length, 'глагол', 'глагола', 'глаголов')} · спряжение по 12 временам`
        : plural(b.items.length, 'карточка', 'карточки', 'карточек') + (b.kind === 'frequency' ? ' · по рангу частотности' : ''),
    info: blockStatus(b),
    highlight: next?.id === b.id,
    onPress: () => openBlock(b),
  }));

  return (
    <PathScaffold
      title={lesson ? `Урок ${lesson.index} · ${lesson.title}` : 'Урок'}
      crumbs={[
        { label: 'Путь', onPress: () => navigation.navigate('LevelPath') },
        { label: level, onPress: () => navigation.navigate('LevelPath') },
        { label: lesson ? `Урок ${lesson.index}` : '…' },
      ]}
      onBack={() => navigation.goBack()}
      offline={offline}
      continueLabel={next ? `▶ Продолжить путь · ${next.title}` : '✓ Урок пройден'}
      onContinue={next ? () => openBlock(next) : undefined}
      headerExtra={
        info ? (
          <View style={{ gap: 4 }}>
            <Text style={s.muted}>
              Прогресс урока: {info.pct}% · блоков изучено {info.done}/{info.total}
              {basket.lessonHasHomework(lessonId) ? ' · есть ДЗ' : ''}
            </Text>
            <ProgressBar pct={info.pct} />
          </View>
        ) : null
      }
    >
      {loading ? <Loading /> : null}
      {!loading && !lesson ? <Notice text="Урок не найден." /> : null}
      {isTeacher && lesson ? (
        <View style={s.teacher}>
          <Button
            title={hasDraft ? '🧺 Редактировать корзину урока' : '🧺 Выдать урок как ДЗ'}
            onPress={hasDraft ? () => navigation.navigate('TeacherLessonBasket') : giveHomework}
          />
          {hasDraft ? <Button title="Собрать корзину заново из урока" kind="secondary" small onPress={giveHomework} /> : null}
        </View>
      ) : null}
      <LearningPath nodes={nodes} />
    </PathScaffold>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    muted: { color: colors.muted, fontSize: 13 },
    teacher: { gap: 8, marginBottom: 14 },
  });
