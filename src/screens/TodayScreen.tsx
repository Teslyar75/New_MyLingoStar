/** Вкладка «Сегодня»: серия дней, цель, что повторить и куда идти дальше. */
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { LanguagePill } from '../components/LanguagePicker';
import { UiLanguagePill } from '../components/UiLanguagePicker';
import { PathScaffold } from '../components/PathScaffold';
import { useAuth } from '../auth/AuthContext';
import { useAppState } from '../context/AppStateContext';
import { useBasket } from '../context/LessonBasketContext';
import { setGoal, useActivity } from '../curriculum/activity';
import { useStudyLanguage } from '../curriculum/languageStore';
import { getLevelCurriculum } from '../curriculum/lessonBuilder';
import { exportProgress, progressScope, useProgressVersion } from '../curriculum/progress';
import { getItem, registerItems } from '../curriculum/registry';
import { dayOf, dueKeys, GOALS, lastWeek, streak } from '../curriculum/today';
import type { PathItem } from '../curriculum/types';
import { Text } from '../i18n/T';
import type { TodayStackParams } from '../navigation/types';
import { colors, useSkinStyles } from '../theme';
import { Button, Card, Chip, ProgressBar } from '../ui/kit';

/** За один заход — посильная порция; остальное дождётся следующего. */
const PORTION = 20;
const WEEKDAYS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

export function TodayScreen({ navigation }: NativeStackScreenProps<TodayStackParams, 'Today'>) {
  const s = useSkinStyles(makeStyles);
  const { pilot } = useAuth();
  const { level } = useAppState();
  const { lang } = useStudyLanguage();
  const { assigned, refreshAssigned } = useBasket();
  const version = useProgressVersion();
  const [review, setReview] = useState<PathItem[] | null>(null);
  const [visit, setVisit] = useState(0);
  const { days, goal } = useActivity(!!pilot && !pilot.is_guest, visit);

  useFocusEffect(
    useCallback(() => {
      setVisit((v) => v + 1);                    // вернулись с карточки или настал новый день
      void refreshAssigned();
    }, [refreshAssigned]),
  );

  // Карточки «Пути» знают только свои ключи: слова и примеры берём из уроков, начиная с текущего уровня.
  useEffect(() => {
    if (progressScope() === null) return;        // прогресс ещё читается: рано говорить «всё повторено»
    let alive = true;
    void (async () => {
      const keys = dueKeys(exportProgress(), lang.code);
      const missing = () => keys.some((k) => !getItem(k));
      for (const lv of [level, ...lang.cefrLevels.filter((l) => l !== level)]) {
        if (!alive || !missing()) break;
        try {
          const { curriculum } = await getLevelCurriculum(lv, false, lang.code);
          for (const lesson of curriculum.lessons) for (const b of lesson.blocks) registerItems(b.items, { block: b.kind, level: lv, lessonId: lesson.id });
        } catch {
          /* уровень недоступен без сети — покажем, что нашлось */
        }
      }
      if (alive) setReview(keys.map((k) => getItem(k)?.item).filter((x): x is PathItem => !!x));
    })();
    return () => {
      alive = false;
    };
  }, [lang, level, version, visit]);

  const today = dayOf(Date.now());
  const done = days[today] ?? 0;
  const series = streak(days, today);
  const tasks = assigned.length;
  const tabs = navigation.getParent() as unknown as { navigate: (name: string) => void } | undefined;

  const startReview = () => {
    if (!review?.length) return;
    const portion = review.slice(0, PORTION);
    registerItems(portion);
    navigation.navigate('WordCardPath', { itemKey: portion[0].key, origin: 'review' });
  };

  return (
    <PathScaffold
      title="Сегодня"
      headerRight={
        <View style={s.pills}>
          <LanguagePill />
          <UiLanguagePill />
        </View>
      }
      crumbs={[{ label: 'Сегодня' }, { label: lang.name }]}
    >
      <View style={s.cards}>
      <Pressable onPress={() => navigation.navigate('Activity')} accessibilityRole="button" accessibilityLabel="Календарь активности">
      <Card>
        <Text style={s.big}>{'🔥 Дней подряд: ' + series}</Text>
        <View style={s.week}>
          {lastWeek(days, today).map((d) => (
            <View key={d.day} style={s.dayBox}>
              <View style={[s.dot, d.count > 0 && s.dotOn, d.day === today && s.dotToday]}>
                <Text style={[s.dotText, d.count > 0 && s.dotTextOn]}>{d.count > 0 ? '✓' : ''}</Text>
              </View>
              <Text style={s.muted}>{WEEKDAYS[new Date(d.day + 'T12:00:00').getDay()]}</Text>
            </View>
          ))}
        </View>
        <Text style={s.link}>📅 Календарь активности ›</Text>
      </Card>
      </Pressable>

      <Card>
        <Text style={s.h}>{done >= goal ? '🎯 Цель на сегодня выполнена' : '🎯 Цель на сегодня'}</Text>
        <Text style={s.muted}>{'Заданий: ' + done + ' / ' + goal}</Text>
        <ProgressBar pct={Math.min(100, Math.round((done / goal) * 100))} />
        <View style={s.row}>
          {GOALS.map((g) => (
            <Chip key={g} label={String(g)} active={g === goal} onPress={() => setGoal(g)} />
          ))}
        </View>
      </Card>

      <Card>
        <Text style={s.h}>🔁 Повторить сегодня</Text>
        {review === null ? (
          <Text style={s.muted}>Собираем карточки…</Text>
        ) : review.length ? (
          <>
            <Text style={s.muted}>{'Карточек: ' + review.length + ' · ' + review.slice(0, 5).map((x) => x.label).join(', ') + (review.length > 5 ? '…' : '')}</Text>
            <View style={s.row}>
              <Button title={'▶ Повторить: ' + Math.min(PORTION, review.length)} onPress={startReview} />
            </View>
          </>
        ) : (
          <Text style={s.muted}>Всё повторено. Новые карточки вернутся сюда через 1, 3, 7, 21 и 60 дней.</Text>
        )}
      </Card>

      <View style={s.next}>
        <Button title="🛤️ Продолжить путь" kind={review?.length ? 'secondary' : 'primary'} onPress={() => tabs?.navigate('PathTab')} />
        {tasks ? <Button title={'🧺 Задания: ' + tasks} kind="secondary" onPress={() => tabs?.navigate('BasketTab')} /> : null}
      </View>
      </View>
    </PathScaffold>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    pills: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    big: { color: colors.text, fontSize: 22, fontWeight: '800' },
    h: { color: colors.text, fontSize: 17, fontWeight: '800', marginBottom: 4 },
    muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
    week: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 },
    dayBox: { alignItems: 'center', gap: 4 },
    dot: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
    dotOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    dotToday: { borderColor: colors.accent },
    dotText: { color: colors.muted, fontWeight: '800' },
    dotTextOn: { color: colors.onAccent },
    link: { color: colors.accent, fontSize: 14, fontWeight: '700', marginTop: 12 },
    cards: { gap: 12 },
    next: { gap: 10 },
  });
