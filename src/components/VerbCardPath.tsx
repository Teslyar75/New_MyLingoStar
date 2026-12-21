/**
 * Уровень 4 дорожки для глагола: шапка (V1 / V2 / V3, перевод, озвучка) и
 * вертикальная дорожка 12 времён. У каждого времени — формы (утверждение,
 * отрицание, вопрос), пример с озвучкой, PronunciationCheck и кнопки «Знаю» / «Повторить».
 * Статусы времён агрегируются снизу вверх: время → глагол → набор «Глаголы» → урок → уровень.
 */
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../i18n/T';
import * as Speech from 'expo-speech';

import { LearningPath } from './LearningPath';
import type { PathNode } from './LearningPath';
import { PronunciationCheck } from './PronunciationCheck';
import {
  PASS_SCORE,
  exampleStatus,
  getItemProgress,
  itemStatus,
  recordExampleScore,
  recordWordScore,
  setExampleManual,
  setItemKnown,
  useProgressVersion,
} from '../curriculum/progress';
import { loadVerbDetail, markVerb, reportVerbScore, verbFormsLabel } from '../curriculum/verbsApi';
import type { VerbDetail, VerbTenseDetail } from '../curriculum/verbsApi';
import type { PathItem } from '../curriculum/types';
import { colors, useSkinStyles } from '../theme';
import { Button, Loading, Notice, StatusBadge } from '../ui/kit';

function speak(text: string) {
  try {
    Speech.speak(text, { language: 'en-US', rate: 0.9 });
  } catch {
    /* no speech */
  }
}

function FormsTable({ tense, persons }: { tense: VerbTenseDetail; persons: Array<{ key: string; label: string }> }) {
  const s = useSkinStyles(makeStyles);
  const rows: Array<{ title: string; data: Record<string, string> }> = [
    { title: 'Утверждение', data: tense.affirmative },
    { title: 'Отрицание', data: tense.negative },
    { title: 'Вопрос', data: tense.question },
  ].filter((r) => Object.keys(r.data).length > 0);
  if (!rows.length) return null;
  return (
    <View style={s.table}>
      {rows.map((r) => (
        <View key={r.title} style={s.tableRow}>
          <Text style={s.tableHead}>{r.title}</Text>
          <View style={s.tableCells}>
            {persons.map((p) =>
              r.data[p.key] ? (
                <Pressable key={p.key} onPress={() => speak(r.data[p.key])} style={s.cell}>
                  <Text scaleKind="text" style={s.cellText}>{r.data[p.key]}</Text>
                </Pressable>
              ) : null,
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

export function VerbCardPath({
  item,
  taskId,
  onTenses,
}: {
  item: PathItem;
  taskId?: number;
  /** Сообщает экрану список времён (для кнопки «Продолжить»). */
  onTenses?: (count: number) => void;
}) {
  const s = useSkinStyles(makeStyles);
  useProgressVersion();
  const lemma = item.lemma ?? item.label;
  const [detail, setDetail] = useState<VerbDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<number | null>(null);
  const [verbMark, setVerbMark] = useState(item.verbMark ?? '');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void loadVerbDetail(lemma, {
      lemma,
      ru: item.translation,
      v2: item.v2,
      v3: item.v3,
      s: item.s,
      ing: item.ing,
      ipa: item.ipa,
      cefr: item.cefr,
    }).then((d) => {
      if (!alive) return;
      setDetail(d);
      setLoading(false);
      onTenses?.(d.tenses.length);
      const first = d.tenses.findIndex((_, i) => exampleStatus(item.key, i).status !== 'mastered');
      setOpen(first >= 0 ? first : null);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.key, lemma]);

  const tenses = detail?.tenses ?? [];
  const status = itemStatus(item);
  const irregular = detail?.irregular ?? !!item.irregular;
  const forms = detail?.forms;

  const nodes: PathNode[] = useMemo(
    () =>
      tenses.map((t, i) => {
        const info = exampleStatus(item.key, i);
        const target = t.example?.en || t.form;
        const isOpen = open === i;
        return {
          id: `${item.key}#${t.key}`,
          marker: String(i + 1),
          title: `${t.tenseRu} · ${t.tense}`,
          subtitle: [t.form, t.hint].filter(Boolean).join(' · '),
          info,
          highlight: isOpen,
          onPress: () => setOpen(isOpen ? null : i),
          expanded: isOpen ? (
            <View style={s.check}>
              <View style={s.formRow}>
                <Text scaleKind="text" style={s.formText}>{t.form}</Text>
                <Pressable onPress={() => speak(t.form)} hitSlop={8}>
                  <Text style={s.speak}>🔊</Text>
                </Pressable>
              </View>
              {detail ? <FormsTable tense={t} persons={detail.persons} /> : null}
              {t.example?.en ? (
                <View style={s.example}>
                  <View style={s.formRow}>
                    <Text scaleKind="text" style={s.exampleEn}>{t.example.en}</Text>
                    <Pressable onPress={() => speak(t.example!.en)} hitSlop={8}>
                      <Text style={s.speakSmall}>🔊</Text>
                    </Pressable>
                  </View>
                  {t.example.ru ? <Text scaleKind="text" style={s.exampleRu}>{t.example.ru}</Text> : null}
                </View>
              ) : null}
              <PronunciationCheck
                word={lemma}
                wordId={0}
                translation={t.example?.ru ?? item.translation}
                sentences={[{ en: target, ru: t.example?.ru }]}
                initialMode="reading"
                reportQuality={false}
                taskId={taskId ?? null}
                onResult={(score) => {
                  recordExampleScore(item.key, i, score);
                  setExampleManual(item.key, i, undefined);
                  void reportVerbScore(lemma, t.key, score);
                  if (score >= PASS_SCORE) {
                    const nextIdx = tenses.findIndex((_, k) => k !== i && exampleStatus(item.key, k).status !== 'mastered');
                    if (nextIdx >= 0) setTimeout(() => setOpen(nextIdx), 1400);
                  }
                }}
              />
              <Text style={s.hint}>Нажмите 🎤 и прочитайте {t.example?.en ? 'пример' : 'форму'}. Зачёт — от {PASS_SCORE}%.</Text>
              <View style={s.actions}>
                <Button
                  small
                  kind={info.status === 'mastered' ? 'primary' : 'secondary'}
                  title={info.status === 'mastered' ? '✓ Знаю' : 'Знаю'}
                  onPress={() => {
                    setExampleManual(item.key, i, 'known');
                    const nextIdx = tenses.findIndex((_, k) => k !== i && exampleStatus(item.key, k).status !== 'mastered');
                    if (nextIdx >= 0) setOpen(nextIdx);
                  }}
                />
                <Button
                  small
                  kind="secondary"
                  title={info.status === 'needs_review' ? '↻ Повторить' : 'Повторить'}
                  onPress={() => setExampleManual(item.key, i, 'review')}
                />
              </View>
            </View>
          ) : (
            <View style={s.quick}>
              <Pressable onPress={() => speak(t.example?.en || t.form)} hitSlop={6}>
                <Text style={s.speakSmall}>🔊</Text>
              </Pressable>
              {t.example?.en ? (
                <Text scaleKind="text" style={s.quickExample} numberOfLines={2}>
                  {t.example.en}
                </Text>
              ) : null}
            </View>
          ),
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tenses, open, item.key, detail, taskId],
  );

  const masteredCount = tenses.filter((_, i) => exampleStatus(item.key, i).status === 'mastered').length;
  const knownLocal = !!getItemProgress(item.key)?.known;

  const setWholeVerb = (mark: 'known' | 'unknown' | '') => {
    setVerbMark(mark);
    setItemKnown(item.key, mark === 'known');
    if (mark === 'unknown') tenses.forEach((_, i) => setExampleManual(item.key, i, 'review'));
    void markVerb(lemma, mark);
  };

  return (
    <View>
      <View style={s.card}>
        <Text style={s.kind}>Глагол · спряжение по 12 временам</Text>
        <View style={s.wordRow}>
          <Text scaleKind="text" style={s.word}>{lemma}</Text>
          <Pressable onPress={() => speak(lemma)} hitSlop={8}>
            <Text style={s.speak}>🔊</Text>
          </Pressable>
        </View>
        {item.ipa || detail?.verb.ipa ? <Text scaleKind="text" style={s.ipa}>{detail?.verb.ipa || item.ipa}</Text> : null}
        {item.translation || detail?.verb.ru ? <Text scaleKind="text" style={s.translation}>{detail?.verb.ru || item.translation}</Text> : null}
        <View style={s.forms}>
          {([
            ['V1', forms?.v1 || lemma],
            ['V2', forms?.v2 || item.v2 || '—'],
            ['V3', forms?.v3 || item.v3 || '—'],
          ] as Array<[string, string]>).map(([k, v]) => (
            <Pressable key={k} style={s.formBox} onPress={() => speak(v.split('/')[0])} accessibilityLabel={`${k}: ${v}`}>
              <Text style={s.formKey}>{k}</Text>
              <Text scaleKind="text" style={s.formVal}>{v}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={s.detail}>
          {verbFormsLabel({ lemma, v2: forms?.v2 || item.v2, v3: forms?.v3 || item.v3 })}
          {forms?.s ? ` · he/she ${forms.s}` : ''}
          {forms?.ing ? ` · ${forms.ing}` : ''}
        </Text>
        <View style={s.tags}>
          <View style={[s.tag, irregular ? s.tagIrr : null]}>
            <Text style={[s.tagText, irregular ? s.tagIrrText : null]}>{irregular ? 'Неправильный' : 'Правильный'}</Text>
          </View>
          {item.cefr || detail?.verb.cefr ? (
            <View style={s.tag}>
              <Text style={s.tagText}>{detail?.verb.cefr || item.cefr}</Text>
            </View>
          ) : null}
          {item.rank ? (
            <View style={s.tag}>
              <Text style={s.tagText}>ранг {item.rank}</Text>
            </View>
          ) : null}
          <StatusBadge status={status.status} pct={status.pct} />
        </View>
        <View style={s.wordCheck}>
          <Text style={s.sectionTitle}>Произношение глагола</Text>
          <PronunciationCheck
            word={lemma}
            wordId={0}
            translation={item.translation}
            sentences={[]}
            initialMode="word"
            reportQuality={false}
            onResult={(score) => recordWordScore(item.key, score)}
          />
        </View>
        <View style={s.actions}>
          <Button
            small
            kind={verbMark === 'known' || knownLocal ? 'primary' : 'secondary'}
            title={verbMark === 'known' || knownLocal ? '✓ Весь глагол: знаю' : 'Весь глагол: знаю'}
            onPress={() => setWholeVerb(verbMark === 'known' || knownLocal ? '' : 'known')}
          />
          <Button
            small
            kind="secondary"
            title={verbMark === 'unknown' ? '↻ Весь глагол: повторить' : 'Весь глагол: повторить'}
            onPress={() => setWholeVerb(verbMark === 'unknown' ? '' : 'unknown')}
          />
        </View>
      </View>

      <View style={{ marginTop: 16 }}>
        <Text style={s.sectionTitle}>
          Дорожка времён · изучено {masteredCount} из {tenses.length || 12}
        </Text>
        {loading ? <Loading text="Загружаем спряжение…" /> : null}
        {detail?.offline ? <Notice tone="warn" text="Нет связи с сервером: показаны сохранённые или базовые формы глагола." /> : null}
        {!loading && tenses.length ? <LearningPath nodes={nodes} studyText /> : null}
      </View>
    </View>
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
    speakSmall: { fontSize: 18 },
    ipa: { color: colors.accent, fontSize: 18 },
    translation: { color: colors.text, fontSize: 19 },
    detail: { color: colors.muted, fontSize: 14 },
    forms: { flexDirection: 'row', gap: 8, marginTop: 6 },
    formBox: {
      flex: 1,
      backgroundColor: colors.cardAlt,
      borderRadius: 12,
      paddingVertical: 8,
      paddingHorizontal: 8,
      alignItems: 'center',
    },
    formKey: { color: colors.muted, fontSize: 11, fontWeight: '800' },
    formVal: { color: colors.text, fontSize: 16, fontWeight: '700' },
    tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4, alignItems: 'center' },
    tag: { backgroundColor: colors.cardAlt, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
    tagText: { color: colors.text, fontSize: 12 },
    tagIrr: { backgroundColor: '#FDECC8' },
    tagIrrText: { color: '#9A5B00', fontWeight: '700' },
    wordCheck: { marginTop: 10 },
    sectionTitle: { color: colors.text, fontSize: 17, fontWeight: '700', marginBottom: 8 },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
    check: { gap: 8 },
    hint: { color: colors.muted, fontSize: 12 },
    formRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    formText: { color: colors.text, fontSize: 19, fontWeight: '800' },
    table: { gap: 6 },
    tableRow: { gap: 4 },
    tableHead: { color: colors.muted, fontSize: 12, fontWeight: '700' },
    tableCells: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    cell: { backgroundColor: colors.cardAlt, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
    cellText: { color: colors.text, fontSize: 14 },
    example: { borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: 8, gap: 2 },
    exampleEn: { color: colors.text, fontSize: 15, flexShrink: 1 },
    exampleRu: { color: colors.muted, fontSize: 14 },
    quick: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    quickExample: { color: colors.muted, fontSize: 13, flex: 1 },
  });
