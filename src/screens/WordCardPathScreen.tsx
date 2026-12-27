/**
 * Уровень 4 дорожки: карточка слова / фразового глагола / правила / пункта грамматики.
 * Внутри — вертикальная дорожка примеров; у каждого примера встроен PronunciationCheck.
 * score ≥ 80 → пункт и отрезок дорожки становятся зелёными.
 */
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../i18n/T';
import * as Speech from 'expo-speech';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { contentGrammarLesson } from '../api/client';
import { VerbCardPath } from '../components/VerbCardPath';
import { PronunciationCheck } from '../components/PronunciationCheck';
import { LearningPath } from '../components/LearningPath';
import type { PathNode } from '../components/LearningPath';
import { PathScaffold } from '../components/PathScaffold';
import { loadWordDetail } from '../curriculum/contentApi';
import { localizeItem } from '../i18n/lazyTr';
import { useStudyLanguage } from '../curriculum/languageStore';
import {
  PASS_SCORE,
  exampleStatus,
  getItemProgress,
  itemStatus,
  recordExampleScore,
  recordWordScore,
  setItemKnown,
  useProgressVersion,
} from '../curriculum/progress';
import { getItem, registerItem, updateItem } from '../curriculum/registry';
import { dueAt, reviewExample } from '../curriculum/today';
import type { Example, PathItem } from '../curriculum/types';
import type { PathStackParams } from '../navigation/types';
import { colors, useSkinStyles } from '../theme';
import { Button, Loading, Notice, StatusBadge } from '../ui/kit';

type Props = NativeStackScreenProps<PathStackParams, 'WordCardPath'>;

const KIND_RU: Record<PathItem['kind'], string> = {
  word: 'Слово',
  phrasal: 'Фразовый глагол',
  formation: 'Словообразование',
  grammar: 'Грамматика',
  verb: 'Глагол',
};

export function WordCardPathScreen({ navigation, route }: Props) {
  const { itemKey, level, lessonId, taskId } = route.params;
  const review = route.params.origin === 'review';
  const s = useSkinStyles(makeStyles);
  useProgressVersion();
  const ctx = getItem(itemKey);
  const [item, setItem] = useState<PathItem | null>(ctx?.item ?? null);
  const [loading, setLoading] = useState(true);
  const { lang } = useStudyLanguage();
  const [open, setOpen] = useState<number | null>(null);
  const [grammarInfo, setGrammarInfo] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const base = getItem(itemKey)?.item;
      if (!base) {
        setLoading(false);
        return;
      }
      let next = base;
      if (base.kind === 'word') {
        next = await loadWordDetail(base, lang.code);
      } else if (base.kind === 'grammar' && base.sourceId) {
        try {
          const g = await contentGrammarLesson(lang.code === 'en' ? null : lang.code, base.sourceId, base.grammarSource);
          const ex: Example[] = (g.examples ?? []).map((e) => ({ en: e.en, ru: e.ru }));
          next = { ...base, examples: ex.length ? ex : base.examples, translation: g.summary || base.translation };
          setGrammarInfo((g.theory ?? []).map((t) => [t.h, t.p, t.formula].filter(Boolean).join(' — ')).filter(Boolean));
        } catch {
          /* offline demo keeps its own examples */
        }
      }
      if (!alive) return;
      updateItem(itemKey, next);
      
      setItem(next);
      setLoading(false);
      const firstOpen = next.examples.findIndex((_, i) => exampleStatus(itemKey, i).status !== 'mastered');
      setOpen(review ? reviewExample(getItemProgress(itemKey)) : firstOpen >= 0 ? firstOpen : null);
      const local = await localizeItem(next);
      if (!alive || local === next) return;
      updateItem(itemKey, local);
      setItem(local);
    })();
    return () => {
      alive = false;
    };
  }, [itemKey]);

  const fromSets = route.params.origin === 'sets';
  const setsCrumbs = (last: string) => review ? [
    { label: 'Сегодня', onPress: () => (navigation as unknown as { popToTop: () => void }).popToTop() },
    { label: 'Повторение' },
    { label: last },
  ] : [
    {
      label: 'Наборы',
      onPress: () => (navigation as unknown as { navigate: (name: string) => void }).navigate('FrequencyHome'),
    },
    ...(route.params.setGroup
      ? [
          {
            label: route.params.setGroup,
            onPress: () =>
              (navigation as unknown as { navigate: (name: string) => void }).navigate(
                route.params.setGroup === 'Частотные наборы' ? 'SetsFrequency' : 'SetsLevels',
              ),
          },
        ]
      : []),
    { label: route.params.setTitle ?? 'Набор', onPress: () => navigation.goBack() },
    { label: last },
  ];

  const examples = item?.examples ?? [];
  const siblings = ctx?.siblings ?? [];
  const idx = siblings.findIndex((x) => x.key === itemKey);
  // на повторении карточки уже изучены: идём по порядку, а не к первой неизученной
  const nextSibling = review ? siblings[idx + 1] : idx >= 0 ? siblings.slice(idx + 1).find((x) => itemStatus(x).status !== 'mastered') ?? siblings[idx + 1] : undefined;

  const nodes: PathNode[] = useMemo(
    () =>
      examples.map((ex, i) => {
        const info = exampleStatus(itemKey, i);
        return {
          id: `${itemKey}#${i}`,
          marker: String(i + 1),
          title: ex.en,
          subtitle: ex.ru,
          info,
          highlight: open === i,
          onPress: () => setOpen(open === i ? null : i),
          expanded:
            open === i && item ? (
              <View style={s.check}>
                <PronunciationCheck
                  word={item.label}
                  wordId={item.wordId ?? 0}
                  translation={ex.ru ?? item.translation}
                  sentences={[{ en: ex.en, ru: ex.ru }]}
                  initialMode="reading"
                  language={lang.ttsLocale}
                  studyLang={lang.code}
                  reportQuality={!!item.wordId && item.kind === 'word'}
                  taskId={taskId ?? null}
                  onResult={(score) => {
                    recordExampleScore(itemKey, i, score);
                    if (score >= PASS_SCORE && !review) {
                      const nextIdx = examples.findIndex((_, k) => k !== i && exampleStatus(itemKey, k).status !== 'mastered');
                      if (nextIdx >= 0) setTimeout(() => setOpen(nextIdx), 1400);
                    }
                  }}
                />
                <Text style={s.hint}>Нажмите 🎤 и произнесите предложение. Зачёт — от {PASS_SCORE}%.</Text>
              </View>
            ) : null,
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [examples, open, itemKey, item, taskId],
  );

  const speak = (text: string) => {
    try {
      Speech.speak(text, { language: lang.ttsLocale, rate: 0.9 });
    } catch {
      /* no speech */
    }
  };

  if (item?.kind === 'verb') {
    return (
      <PathScaffold
        title={item.label}
        crumbs={fromSets || review ? setsCrumbs(item.label) : [
          { label: 'Путь', onPress: () => navigation.navigate('LevelPath') },
          ...(level ? [{ label: level, onPress: () => navigation.navigate('LevelPath') }] : []),
          ...(level && lessonId
            ? [{ label: `Урок ${lessonId.split('-L')[1] ?? ''}`, onPress: () => navigation.navigate('LessonPath', { level, lessonId }) }]
            : []),
          ...(level && lessonId && route.params.blockId
            ? [
                {
                  label: 'Глаголы (12 времён)',
                  onPress: () => navigation.navigate('SetPath', { level, lessonId, blockId: route.params.blockId ?? '' }),
                },
              ]
            : []),
          { label: item.label },
        ]}
        onBack={() => navigation.goBack()}
        keepContinue
        continueLabel={nextSibling ? `▶ Следующий глагол · ${nextSibling.label}` : '✓ К списку глаголов'}
        onContinue={
          nextSibling
            ? () => {
                registerItem(nextSibling, { siblings: ctx?.siblings, block: ctx?.block, level: ctx?.level, lessonId: ctx?.lessonId });
                navigation.replace('WordCardPath', { level, lessonId, blockId: route.params.blockId, itemKey: nextSibling.key, taskId, origin: route.params.origin, setTitle: route.params.setTitle, setGroup: route.params.setGroup });
              }
            : () => navigation.goBack()
        }
      >
        <VerbCardPath item={item} taskId={taskId} />
      </PathScaffold>
    );
  }

  // на повторении хватает одного удачного ответа: дальше — следующая карточка
  const progress = getItemProgress(itemKey);
  const due = review && progress ? dueAt(progress) : null;
  const nextExample = review
    ? due !== null && due <= Date.now() && examples.length ? reviewExample(progress) : -1
    : examples.findIndex((_, i) => exampleStatus(itemKey, i).status !== 'mastered');
  const status = item ? itemStatus(item) : null;

  const goNextSibling = () => {
    if (!nextSibling) return;
    registerItem(nextSibling, { siblings: ctx?.siblings, block: ctx?.block, level: ctx?.level, lessonId: ctx?.lessonId });
    navigation.replace('WordCardPath', { level, lessonId, blockId: route.params.blockId, itemKey: nextSibling.key, taskId, origin: route.params.origin, setTitle: route.params.setTitle, setGroup: route.params.setGroup });
  };

  return (
    <PathScaffold
      title={item ? item.label : 'Карточка'}
      crumbs={fromSets || review ? setsCrumbs(item ? item.label : '…') : [
        { label: 'Путь', onPress: () => navigation.navigate('LevelPath') },
        ...(level ? [{ label: level, onPress: () => navigation.navigate('LevelPath') }] : []),
        ...(level && lessonId
          ? [{ label: `Урок ${lessonId.split('-L')[1] ?? ''}`, onPress: () => navigation.navigate('LessonPath', { level, lessonId }) }]
          : []),
        { label: item ? item.label : '…' },
      ]}
      onBack={() => navigation.goBack()}
      keepContinue
      continueLabel={
        nextExample >= 0
          ? `${review ? '▶ Повторить: пример' : '▶ Продолжить путь · пример'} ${nextExample + 1}`
          : nextSibling
            ? `▶ Следующая карточка · ${nextSibling.label}`
            : '✓ Готово'
      }
      onContinue={
        nextExample >= 0 ? () => setOpen(nextExample) : nextSibling ? goNextSibling : () => navigation.goBack()
      }
    >
      {loading ? <Loading text="Загружаем карточку…" /> : null}
      {!loading && !item ? <Notice text="Карточка не найдена. Вернитесь к набору и откройте её снова." /> : null}
      {item ? (
        <View style={s.card}>
          <Text style={s.kind}>{KIND_RU[item.kind]}</Text>
          <View style={s.wordRow}>
            <Text scaleKind="text" style={s.word}>{item.label}</Text>
            <Pressable onPress={() => speak(item.kind === 'formation' ? item.label.split('→').pop()!.trim() : item.label)} hitSlop={8}>
              <Text style={s.speak}>🔊</Text>
            </Pressable>
          </View>
          {item.ipa ? <Text scaleKind="text" style={s.ipa}>{item.ipa}</Text> : null}
          {item.translation ? <Text scaleKind="text" style={s.translation}>{item.translation}</Text> : null}
          {item.detail && item.kind !== 'word' ? <Text scaleKind="text" style={s.detail}>{item.detail}</Text> : null}
          <View style={s.tags}>
            {item.freqTag ? (
              <View style={s.tag}>
                <Text style={s.tagText}>частотность: {item.freqTag}</Text>
              </View>
            ) : null}
            {item.rank && item.kind === 'word' ? (
              <View style={s.tag}>
                <Text style={s.tagText}>ранг {item.rank}</Text>
              </View>
            ) : null}
            {item.level ? (
              <View style={s.tag}>
                <Text style={s.tagText}>{item.level}</Text>
              </View>
            ) : null}
            {status ? <StatusBadge status={status.status} pct={status.pct} /> : null}
          </View>
          {grammarInfo.length ? (
            <View style={s.theory}>
              {grammarInfo.slice(0, 4).map((t, i) => (
                <Text key={i} scaleKind="text" style={s.theoryText}>
                  • {t}
                </Text>
              ))}
            </View>
          ) : null}
          {item.kind !== 'grammar' ? (
            <View style={s.wordCheck}>
              <Text style={s.sectionTitle}>Произношение {item.kind === 'word' ? 'слова' : 'фразы'}</Text>
              <PronunciationCheck
                word={item.label}
                wordId={item.wordId ?? 0}
                translation={item.translation}
                sentences={[]}
                initialMode="word"
                language={lang.ttsLocale}
                studyLang={lang.code}
                reportQuality={false}
                onResult={(score) => recordWordScore(itemKey, score)}
              />
            </View>
          ) : null}
          <View style={s.actions}>
            <Button
              small
              kind="secondary"
              title={status?.status === 'mastered' ? '✓ Отмечено: знаю' : 'Отметить «Знаю»'}
              onPress={() => setItemKnown(itemKey, true)}
            />
          </View>
        </View>
      ) : null}

      {item && !loading ? (
        <View style={{ marginTop: 16 }}>
          <Text style={s.sectionTitle}>Примеры использования · {examples.length}</Text>
          {examples.length === 0 ? (
            <Notice text="Для этой карточки нет примеров предложений. Проверьте произношение самой карточки выше." />
          ) : (
            <LearningPath nodes={nodes} studyText />
          )}
        </View>
      ) : null}
    </PathScaffold>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.line,
      padding: 16,
      gap: 6,
    },
    kind: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
    wordRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    word: { color: colors.text, fontSize: 30, fontWeight: '800', flexShrink: 1 },
    speak: { fontSize: 26 },
    ipa: { color: colors.accent, fontSize: 18 },
    translation: { color: colors.text, fontSize: 19 },
    detail: { color: colors.muted, fontSize: 15 },
    tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4, alignItems: 'center' },
    tag: { backgroundColor: colors.cardAlt, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
    tagText: { color: colors.text, fontSize: 12 },
    theory: { marginTop: 6, gap: 4 },
    theoryText: { color: colors.text, fontSize: 14 },
    wordCheck: { marginTop: 10 },
    sectionTitle: { color: colors.text, fontSize: 17, fontWeight: '700', marginBottom: 8 },
    actions: { flexDirection: 'row', gap: 8, marginTop: 6 },
    check: { gap: 6 },
    hint: { color: colors.muted, fontSize: 12 },
  });
