/** Выполнение задания пункт за пунктом. Письменный ответ проверяет сервер; в срезе ответ один и подсказок нет. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { practiceAttempt } from '../api/client';
import type { PracticeExercise, PracticeTask } from '../api/client';
import { isBookHomeworkItem } from '../books/bookStore';
import { practiceAnswer, practiceExercise, practiceTask, waitingFor } from '../offline/tasks';
import type { Kept } from '../offline/tasks';
import { useWaiting } from '../offline/useWaiting';
import { PathScaffold } from '../components/PathScaffold';
import { PronunciationCheck } from '../components/PronunciationCheck';
import { languageByCode } from '../curriculum/languageStore';
import { Text } from '../i18n/T';
import type { BasketStackParams } from '../navigation/types';
import { KIND_LABELS, nextOpen, reasonOf } from '../teacher/report';
import { colors, useSkinStyles } from '../theme';
import { Button, Card, Chip, Loading, Notice, ProgressBar } from '../ui/kit';
import { TextInput } from '../ui/TextInput';

const TASKS: Record<PracticeExercise['kind'], string> = {
  word: 'Напишите слово',
  sentence: 'Напишите предложение',
  verb: 'Напишите вторую и третью формы',
  lesson: 'Ответьте на вопросы урока',
  say: 'Произнесите вслух',
};

export function TaskRunScreen({ navigation, route }: NativeStackScreenProps<BasketStackParams, 'TaskRun'>) {
  const s = useSkinStyles(makeStyles);
  const { id, itemKey } = route.params;
  const [task, setTask] = useState<PracticeTask | null>(null);
  const [at, setAt] = useState(-1);
  const [ex, setEx] = useState<PracticeExercise | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [result, setResult] = useState<Kept | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);
  const alive = useRef(true);
  const exam = task?.kind === 'check';
  const item = task && at >= 0 ? task.items[at] : null;

  const open = (t: PracticeTask, from: number) => nextOpen(t.items.map((i) => ({ done: i.done, skip: isBookHomeworkItem(i) })), from);

  useEffect(() => {
    alive.current = true;
    void practiceTask(id).then((t) => {
      if (!alive.current) return;
      const asked = itemKey ? t.items.findIndex((i) => i.key === itemKey && (t.kind !== 'check' || !i.done)) : -1;
      setTask(t);
      setAt(asked >= 0 ? asked : open(t, -1));
    }).catch((e: unknown) => alive.current && setError(reasonOf(e)));
    return () => {
      alive.current = false;
    };
  }, [id, itemKey]);

  // Накопленное ушло на сервер — показать настоящий итог вместо «ответы уйдут».
  const waiting = useWaiting();
  useEffect(() => {
    if (waiting) return;
    void practiceTask(id).then((t) => alive.current && setTask((cur) => (cur ? t : cur))).catch(() => undefined);
  }, [waiting, id]);

  const key = item?.key;
  const loadExercise = useCallback(async () => {
    if (!key) return;
    setEx(null);
    setValues({});
    setResult(null);
    setError(null);
    try {
      const next = await practiceExercise(id, key);
      if (alive.current) setEx(next);
    } catch (e) {
      if (alive.current) setError(reasonOf(e));
    }
  }, [id, key]);
  useEffect(() => void loadExercise(), [loadExercise, round]);

  const fields = !ex ? [] : ex.kind === 'lesson' ? (ex.drills ?? []).map((d) => d.id) : ex.kind === 'verb' ? ['v2', 'v3'] : ex.kind === 'say' ? [] : ['text'];
  const filled = fields.length > 0 && fields.every((f) => (values[f] ?? '').trim());

  const send = async (work: () => Promise<Kept>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await work();
      const fresh = await practiceTask(id).catch(() => null);
      if (!alive.current) return;
      setTask((cur) => fresh ?? (cur && { ...cur, items: cur.items.map((i) => (i.key === r.item_key ? { ...i, good: r.good, done: r.done, attempts: r.attempts } : i)) }));
      setResult(r);
    } catch (e) {
      if (alive.current) setError(reasonOf(e));
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const go = () => {
    if (!task) return;
    setAt(open(task, at));
    setRound((n) => n + 1);
  };

  const part = (name: string) => (exam ? undefined : result?.parts?.find((p) => p.id === name));
  const field = (name: string, label: string) => {
    const p = part(name);
    return (
      <View key={name} style={s.field}>
        <Text style={s.text}>{label}</Text>
        <TextInput
          style={s.input}
          value={values[name] ?? ''}
          editable={!result && !busy}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={label}
          onChangeText={(v) => setValues((old) => ({ ...old, [name]: v }))}
          onSubmitEditing={() => { if (filled && !result) void send(() => practiceAnswer(task!, ex!, values)); }}
        />
        {p ? <Text style={{ color: p.ok ? colors.accent : colors.danger }}>{p.ok ? 'Верно' : 'Неверно. Правильный ответ: '}{p.ok ? '' : p.answer}</Text> : null}
      </View>
    );
  };

  const done = task?.items.filter((i) => i.done).length ?? 0;
  const lang = languageByCode(task?.lang);

  return (
    <PathScaffold
      title={task?.title ?? 'Задание'}
      onBack={() => navigation.goBack()}
      crumbs={[{ label: 'Задание', onPress: () => navigation.goBack() }, { label: 'Выполнение' }]}
      headerExtra={task ? (
        <View style={{ gap: 4 }}>
          <Text style={s.muted}>{KIND_LABELS[task.kind ?? 'homework']}{' · ' + done + ' / ' + task.items.length}</Text>
          <ProgressBar pct={task.items.length ? (100 * done) / task.items.length : 0} />
        </View>
      ) : null}
    >
      <View style={s.stack}>
        {error ? <Notice tone="warn" text={error} action={!ex && item ? <Button small title="↻ Повторить" onPress={() => void loadExercise()} /> : undefined} /> : null}
        {!task && !error ? <Loading /> : null}
        {exam && at >= 0 && done === 0 && !result ? <Notice text="Это срез: на каждый пункт один ответ, без подсказок. Результат увидите в конце." /> : null}

        {task && at < 0 ? (
          <Card>
            <Text style={s.h}>{exam ? 'Срез сдан' : 'Задание выполнено'}</Text>
            {waitingFor(id) ? <Text style={s.muted}>Ответы уйдут, когда появится связь.</Text> : exam ? <Text style={s.score}>{(task.result ?? 0) + ' %'}</Text> : null}
            {task.role === 'assigned' ? <Text style={s.muted}>Учитель увидит результат в своём отчёте.</Text> : null}
            <Button title="К заданию" onPress={() => navigation.goBack()} />
          </Card>
        ) : null}

        {item && !ex && !error ? <Loading /> : null}
        {item && ex ? (
          <Card>
            <Text style={s.muted}>{TASKS[ex.kind]}</Text>
            <Text style={s.prompt}>{ex.kind === 'word' || ex.kind === 'sentence' ? ex.translation || ex.label : ex.label}</Text>
            {ex.kind === 'verb' && ex.translation ? <Text style={s.muted}>{ex.translation}</Text> : null}

            {ex.kind === 'lesson' ? ex.drills?.map((d, n) => d.options.length ? (
              <View key={d.id} style={s.field}>
                <Text style={s.text}>{n + 1 + '. ' + d.q}</Text>
                <View style={s.row}>
                  {d.options.map((o) => (
                    <Chip key={o} label={o} active={values[d.id] === o} onPress={() => { if (!result && !busy) setValues((old) => ({ ...old, [d.id]: o })); }} />
                  ))}
                </View>
                {part(d.id) ? <Text style={{ color: part(d.id)!.ok ? colors.accent : colors.danger }}>{part(d.id)!.ok ? 'Верно' : 'Неверно. Правильный ответ: '}{part(d.id)!.ok ? '' : part(d.id)!.answer}</Text> : null}
              </View>
            ) : field(d.id, n + 1 + '. ' + d.q)) : null}
            {ex.kind === 'verb' ? <>{field('v2', 'Вторая форма')}{field('v3', 'Третья форма')}</> : null}
            {ex.kind === 'word' || ex.kind === 'sentence' ? field('text', 'Ваш ответ') : null}
            {ex.kind === 'say' && !result ? (
              <PronunciationCheck
                key={ex.key + round}
                word={ex.label.replace(/^[^:]{3,30}:\s*/, '').split('→').pop()!.trim()}
                wordId={0}
                translation={ex.translation}
                sentences={[]}
                initialMode="word"
                language={lang.ttsLocale}
                studyLang={lang.code}
                reportQuality={false}
                exam={exam}
                onResult={(score) => void send(() => practiceAttempt(id, null, Math.round(score), { itemKey: ex.key }))}
              />
            ) : null}

            {result?.kept ? <Text style={s.text}>Ответ записан и уйдёт, когда появится связь.</Text> : null}
            {result && !exam && !(result.kept && !result.parts?.length) ? (
              <Text style={[s.h, { color: result.counted ? colors.accent : colors.danger }]}>{result.kept ? '' : result.score + ' % · '}{'зачтено '}{Math.min(result.good, result.goal) + ' / ' + result.goal}</Text>
            ) : null}
            {result && exam ? <Text style={s.h}>Ответ принят</Text> : null}
            {result ? (
              <Button title="Дальше" onPress={go} />
            ) : ex.kind === 'say' ? null : (
              <Button title={busy ? 'Проверяем…' : 'Ответить'} disabled={busy || !filled} onPress={() => void send(() => practiceAnswer(task!, ex, values))} />
            )}
          </Card>
        ) : null}
      </View>
    </PathScaffold>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    stack: { gap: 10 },
    h: { color: colors.text, fontSize: 17, fontWeight: '700', marginVertical: 6 },
    prompt: { color: colors.text, fontSize: 22, fontWeight: '800', marginVertical: 8 },
    score: { color: colors.accent, fontSize: 34, fontWeight: '900', marginBottom: 6 },
    text: { color: colors.text, fontSize: 15 },
    muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
    field: { gap: 4, marginBottom: 12 },
    input: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 10, color: colors.text, backgroundColor: colors.cardAlt, fontSize: 17 },
  });
