/** Вкладка «Корзина ДЗ»: черновик учителя, выданные/полученные задания, выполнение задания. */
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { practiceTask, practiceTasks, teacherTasks } from '../api/client';
import type { PracticeItem, PracticeTask } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { LearningPath } from '../components/LearningPath';
import type { PathNode } from '../components/LearningPath';
import { PronunciationCheck } from '../components/PronunciationCheck';
import { PathScaffold } from '../components/PathScaffold';
import { useAppState } from '../context/AppStateContext';
import { LESSON_MARK, useBasket } from '../context/LessonBasketContext';
import { registerItem } from '../curriculum/registry';
import type { PathItem } from '../curriculum/types';
import type { BasketStackParams } from '../navigation/types';
import { colors, useSkinStyles } from '../theme';
import { Button, Card, Loading, Notice, ProgressBar } from '../ui/kit';

export function BasketHomeScreen({ navigation }: NativeStackScreenProps<BasketStackParams, 'BasketHome'>) {
  const s = useSkinStyles(makeStyles);
  const { pilot } = useAuth();
  const { demo } = useAppState();
  const basket = useBasket();
  const [tasks, setTasks] = useState<PracticeTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isTeacher = !!(pilot?.is_teacher || pilot?.is_developer);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = (await practiceTasks()).tasks ?? [];
      if (isTeacher) {
        try {
          const t = (await teacherTasks()).tasks ?? [];
          const ids = new Set(list.map((x) => x.id));
          t.forEach((x) => {
            if (!ids.has(x.id)) list.push(x);
          });
        } catch {
          /* ignore */
        }
      }
      setTasks(list);
    } catch {
      setError(pilot ? 'Не удалось загрузить задания: сервер недоступен.' : 'Войдите в аккаунт или откройте офлайн-демо в профиле.');
    } finally {
      setLoading(false);
    }
    void basket.refreshAssigned();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTeacher, pilot]);

  useEffect(() => {
    const unsub = navigation.addListener('focus', () => void load());
    return unsub;
  }, [navigation, load]);

  const d = basket.draft;

  return (
    <PathScaffold
      title={isTeacher ? 'Корзина ДЗ' : 'Мои задания'}
      crumbs={[{ label: isTeacher ? 'Корзина ДЗ' : 'Задания' }]}
      headerExtra={
        <Text style={s.muted}>
          {isTeacher
            ? 'Соберите урок целиком: откройте урок на вкладке «Путь» → «Выдать урок как ДЗ». Здесь можно отредактировать черновик.'
            : 'Задания от преподавателя и свои задания. Отметка [MLS:…] означает домашнее задание-урок.'}
          {demo && !pilot ? ' Офлайн-демо: задания сервера недоступны.' : ''}
        </Text>
      }
    >
      {d ? (
        <Card>
          <Text style={s.h}>Черновик корзины</Text>
          <Text style={s.text}>{d.title}</Text>
          <Text style={s.muted}>
            Выбрано пунктов: {basket.includedEntries.length} · получателей: {d.studentIds.length || 'себе'}
          </Text>
          <Button title="🧺 Редактировать корзину" onPress={() => navigation.navigate('TeacherLessonBasket')} />
        </Card>
      ) : null}

      <Text style={[s.h, { marginTop: 14 }]}>Задания</Text>
      {loading ? <Loading /> : null}
      {error ? <Notice tone="warn" text={error} /> : null}
      {!loading && !error && tasks.length === 0 ? <Notice text="Заданий пока нет." /> : null}
      {tasks.map((t) => {
        const m = LESSON_MARK.exec(t.note ?? '');
        return (
          <View key={t.id} style={{ marginBottom: 8 }}>
            <Card>
              <Text style={s.text}>
                {m ? '📘 ' : ''}
                {t.title}
                {m ? '  ·  урок-ДЗ' : ''}
              </Text>
              <Text style={s.muted}>
                {t.role === 'assigned' ? 'Назначено мне' : t.role === 'created' ? 'Создано мной' : 'Своё'} · пунктов {t.done_items}/
                {t.total_items}
                {t.deadline ? ` · срок ${t.deadline}` : ''}
              </Text>
              <ProgressBar pct={t.pct ?? 0} />
              <Button small kind="secondary" title="Открыть задание" onPress={() => navigation.navigate('TaskDetail', { id: t.id })} />
            </Card>
          </View>
        );
      })}
      <Button kind="secondary" small title="↻ Обновить" onPress={() => void load()} />
    </PathScaffold>
  );
}

function practiceItemToPath(it: PracticeItem): PathItem {
  const label = it.label || '';
  if (it.type === 'grammar') {
    const meta = it.meta ?? {};
    if (meta.mls_kind === 'phrasal' || label.startsWith('Фразовый глагол:')) {
      return { key: `hw:${it.key}`, kind: 'phrasal', label: label.replace(/^Фразовый глагол:\s*/, ''), translation: it.detail, examples: [] };
    }
    if (meta.mls_kind === 'formation' || label.startsWith('Словообразование:')) {
      return { key: `hw:${it.key}`, kind: 'formation', label: label.replace(/^Словообразование:\s*/, ''), translation: it.detail, examples: [] };
    }
    return {
      key: `hw:${it.key}`,
      kind: 'grammar',
      label,
      detail: it.detail,
      sourceId: it.source_id || undefined,
      grammarSource: /^adv/i.test(it.source_id ?? '') ? 'advanced' : 'murphy',
      examples: [],
    };
  }
  if (it.type === 'verb') {
    const lemma = (it.source_id || it.label || '').trim().toLowerCase();
    const meta = it.meta ?? {};
    const parts = (it.detail ?? '').split(' · ');
    return {
      key: `v:${lemma}`,
      kind: 'verb',
      lemma,
      sourceId: lemma,
      label: lemma,
      translation: parts[0] || undefined,
      v2: typeof meta.v2 === 'string' && meta.v2 ? meta.v2 : undefined,
      v3: typeof meta.v3 === 'string' && meta.v3 ? meta.v3 : undefined,
      examples: [],
    };
  }
  return {
    key: it.word_id ? `w:${it.word_id}` : `hw:${it.key}`,
    kind: 'word',
    wordId: it.word_id ?? undefined,
    label,
    translation: it.detail,
    examples: [],
  };
}

export function TaskDetailScreen({ navigation, route }: NativeStackScreenProps<BasketStackParams, 'TaskDetail'>) {
  const { id } = route.params;
  const s = useSkinStyles(makeStyles);
  const [task, setTask] = useState<PracticeTask | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setTask(await practiceTask(id));
    } catch {
      setError('Не удалось загрузить задание.');
    }
  }, [id]);

  useEffect(() => {
    const unsub = navigation.addListener('focus', () => void load());
    return unsub;
  }, [navigation, load]);

  const items = task?.items ?? [];
  const nodes: PathNode[] = items.map((it, i) => {
    const status = it.done ? 'mastered' : it.attempts > 0 ? 'in_progress' : 'not_started';
    const p = practiceItemToPath(it);
    return {
      id: it.key,
      marker: String(i + 1),
      title: p.label,
      subtitle: [p.translation, `зачтено ${it.good}`].filter(Boolean).join(' · '),
      info: { status, pct: it.done ? 100 : Math.min(99, it.good * 20), done: it.done ? 1 : 0, total: 1 },
      onPress: () => setOpenKey(openKey === it.key ? null : it.key),
      expanded:
        openKey === it.key ? (
          <View style={{ gap: 8 }}>
            {p.kind === 'word' || p.kind === 'grammar' || p.kind === 'verb' ? (

              <Button
                small
                kind="secondary"
                title={p.kind === 'verb' ? 'Открыть глагол: 12 времён' : 'Открыть карточку с примерами'}
                onPress={() => {
                  registerItem(p);
                  navigation.navigate('WordCardPath', { itemKey: p.key, taskId: task?.id });
                }}
              />
            ) : null}
            <PronunciationCheck
              word={p.kind === 'formation' ? p.label.split('→').pop()!.trim() : p.label}
              wordId={it.word_id ?? 0}
              sentences={[]}
              initialMode="word"
              taskId={task?.id}
              practiceItemKey={it.key}
              practiceWordId={it.word_id ?? 0}
              reportQuality={!!it.word_id}
              onResult={() => void load()}
            />
          </View>
        ) : null,
    };
  });

  const note = (task?.note ?? '').replace(LESSON_MARK, '').trim();

  return (
    <PathScaffold
      title={task?.title ?? 'Задание'}
      crumbs={[{ label: 'Корзина ДЗ', onPress: () => navigation.navigate('BasketHome') }, { label: task?.title ?? '…' }]}
      onBack={() => navigation.goBack()}
      headerExtra={
        task ? (
          <View style={{ gap: 4 }}>
            <Text style={s.muted}>
              Выполнено {task.done_items}/{task.total_items} · {task.pct}%{task.deadline ? ` · срок ${task.deadline}` : ''}
            </Text>
            <ProgressBar pct={task.pct ?? 0} />
          </View>
        ) : null
      }
    >
      {!task && !error ? <Loading /> : null}
      {error ? <Notice tone="warn" text={error} /> : null}
      {note ? <Notice text={note} /> : null}
      <View style={{ height: 10 }} />
      <LearningPath nodes={nodes} />
    </PathScaffold>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    muted: { color: colors.muted, fontSize: 13 },
    text: { color: colors.text, fontSize: 16, fontWeight: '600' },
    h: { color: colors.text, fontSize: 17, fontWeight: '700' },
  });
