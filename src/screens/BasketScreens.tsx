/** Вкладка «Корзина ДЗ»: черновик учителя, выданные/полученные задания, выполнение задания. */
import { translateUi } from '../i18n/LanguageContext';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../i18n/T';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { practiceAttempt } from '../api/client';
import { keepTasks, practiceTask } from '../offline/tasks';
import type { PracticeItem, PracticeTask } from '../api/client';
import { languageByCode } from '../curriculum/languageStore';
import { JoinGroupCard } from '../teacher/JoinGroupCard';
import { useAuth } from '../auth/AuthContext';
import { LearningPath } from '../components/LearningPath';
import type { PathNode } from '../components/LearningPath';
import { PronunciationCheck } from '../components/PronunciationCheck';
import { PathScaffold } from '../components/PathScaffold';
import { useAppState } from '../context/AppStateContext';
import { LESSON_MARK, useBasket } from '../context/LessonBasketContext';
import { registerItem } from '../curriculum/registry';
import { plural } from '../curriculum/types';
import type { PathItem } from '../curriculum/types';
import type { BasketStackParams } from '../navigation/types';
import { colors, useSkinStyles } from '../theme';
import { Button, Card, Loading, Notice, ProgressBar } from '../ui/kit';
import { decodeBookHomeworkItem, isBookHomeworkItem, loadReadingProgress } from '../books/bookStore';
import {
  canDeleteTask,
  clearBasketTasks,
  loadBasketTasks,
  loadHiddenTasks,
  pruneOrphanBookHomework,
  removeBasketTask,
} from '../books/basketCleanup';
import { formatParagraphRanges } from '../books/bookText';
import { countParagraphWords, formatDurationRu } from '../books/readingTime';

export function BasketHomeScreen({ navigation }: NativeStackScreenProps<BasketStackParams, 'BasketHome'>) {
  const s = useSkinStyles(makeStyles);
  const { pilot } = useAuth();
  const { demo } = useAppState();
  const basket = useBasket();
  const [tasks, setTasks] = useState<PracticeTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isTeacher = !!(pilot?.is_teacher || pilot?.is_developer);
  const scope = pilot?.id ? String(pilot.id) : 'guest';
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmTask, setConfirmTask] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Автоочистка: ДЗ по книгам, которых больше нет на полке (или если книг нет вовсе),
      // удаляются из корзины. Назначенные ученику задания не трогаются.
      const pruned = pilot ? await pruneOrphanBookHomework(isTeacher) : 0;
      const hidden = await loadHiddenTasks(scope);
      const list = (await loadBasketTasks(isTeacher)).filter((x) => !hidden.has(x.id));
      setTasks(list);
      if (pruned) setInfo('Удалены ДЗ по книгам, которых больше нет в «Книгах»: ' + pruned + '.');
    } catch {
      setError(pilot ? 'Не удалось загрузить задания: сервер недоступен.' : 'Войдите в аккаунт или откройте офлайн-демо в профиле.');
    } finally {
      setLoading(false);
    }
    void basket.refreshAssigned();
    void keepTasks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTeacher, pilot, scope]);

  useEffect(() => {
    const unsub = navigation.addListener('focus', () => void load());
    return unsub;
  }, [navigation, load]);

  const d = basket.draft;
  const hasAnything = !!d || tasks.length > 0;

  const clearAll = async () => {
    setBusy(true);
    setInfo(null);
    try {
      basket.clear();
      const r = await clearBasketTasks(scope, tasks);
      setConfirmClear(false);
      setInfo(r.errors.length ? 'Не удалось удалить часть заданий: ' + r.errors.join('; ') : 'Корзина ДЗ очищена.');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const removeOne = async (t: PracticeTask) => {
    setBusy(true);
    try {
      await removeBasketTask(scope, t);
      setConfirmTask(null);
      setTasks((prev) => prev.filter((x) => x.id !== t.id));
      await load();
    } catch (e) {
      setError('Не удалось удалить задание: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  };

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
      {hasAnything ? (
        <View style={s.actions}>
          {confirmClear ? (
            <>
              <Text style={s.text}>Точно очистить всё?</Text>
              <Button small kind="danger" title="Да, очистить" disabled={busy} onPress={() => void clearAll()} />
              <Button small kind="secondary" title="Отмена" onPress={() => setConfirmClear(false)} />
            </>
          ) : (
            <Button small kind="danger" title="🗑 Очистить корзину" disabled={busy || loading} onPress={() => setConfirmClear(true)} />
          )}
        </View>
      ) : null}
      {info ? <Notice text={info} /> : null}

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

      {isTeacher ? (
        <Card>
          <Text style={s.h}>👥 Группы и отчёты</Text>
          <Text style={s.muted}>Кто сколько сделал: по ученикам и по каждому пункту домашнего задания или среза.</Text>
          <Button title="📊 Открыть группы и отчёты" onPress={() => navigation.navigate('TeacherGroups')} />
        </Card>
      ) : pilot && !pilot.is_guest ? (
        <JoinGroupCard onJoined={() => void load()} />
      ) : null}

      {isTeacher ? (
        <Card>
          <Text style={s.h}>📖 Книги</Text>
          <Text style={s.muted}>Загрузите книгу, откройте её и выберите пронумерованные абзацы (¶1, ¶2…) для домашнего задания по чтению.</Text>
          <Button title="📖 Книги: задать абзацы как ДЗ" kind="secondary" onPress={() => navigation.navigate('Books', { fromBasket: true })} />
        </Card>
      ) : (
        <Button title="📖 Мои книги" kind="secondary" small onPress={() => navigation.navigate('Books', { fromBasket: true })} />
      )}

      <Text style={[s.h, { marginTop: 14 }]}>Задания</Text>
      {loading ? <Loading /> : null}
      {error ? <Notice tone="warn" text={error} /> : null}
      {!loading && !error && tasks.length === 0 ? <Notice text="Заданий пока нет." /> : null}
      {tasks.map((t) => {
        const m = LESSON_MARK.exec(t.note ?? '');
        const isBook = (t.items ?? []).some((it) => isBookHomeworkItem(it));
        return (
          <View key={t.id} style={{ marginBottom: 8 }}>
            <Card>
              <Text style={s.text}>
                {m ? '📘 ' : ''}
                {t.title}
                {t.kind === 'check' ? '  ·  срез' : m ? '  ·  урок-ДЗ' : ''}
                {isBook ? '  ·  📖 чтение книги' : ''}
              </Text>
              <Text style={s.muted}>
                {t.role === 'assigned' ? 'Назначено мне' : t.role === 'created' ? 'Создано мной' : 'Своё'} · пунктов {t.done_items}/
                {t.total_items}
                {t.deadline ? ` · срок ${t.deadline}` : ''}
              </Text>
              {t.role === 'assigned' && t.state === 'returned' ? <Text style={s.returned}>↩ Вернули: посмотрите, что исправить</Text> : null}
              <ProgressBar pct={t.pct ?? 0} />
              <View style={s.actions}>
                <Button small kind="secondary" title="Открыть задание" onPress={() => navigation.navigate('TaskDetail', { id: t.id })} />
                {confirmTask === t.id ? (
                  <>
                    <Text style={s.muted}>Удалить из корзины?</Text>
                    <Button small kind="danger" title="Да, удалить" disabled={busy} onPress={() => void removeOne(t)} />
                    <Button small kind="secondary" title="Отмена" onPress={() => setConfirmTask(null)} />
                  </>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={translateUi("Удалить задание из корзины")}
                    hitSlop={8}
                    disabled={busy}
                    onPress={() => setConfirmTask(t.id)}
                    style={s.del}
                  >
                    <Text style={s.delText}>✕ Удалить</Text>
                  </Pressable>
                )}
              </View>
              {!canDeleteTask(t) && confirmTask === t.id ? (
                <Text style={s.muted}>Задание от преподавателя будет убрано только из вашей корзины.</Text>
              ) : null}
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
  const [bookGood, setBookGood] = useState<Record<string, number>>({});

  const load = useCallback(async () => {
    try {
      const t = await practiceTask(id);
      setTask(t);
      const local: Record<string, number> = {};
      for (const it of t.items ?? []) {
        if (isBookHomeworkItem(it)) local[it.key] = (await loadReadingProgress(id, it.key)).good;
      }
      setBookGood(local);
    } catch {
      setError('Не удалось загрузить задание.');
    }
  }, [id]);

  useEffect(() => {
    const unsub = navigation.addListener('focus', () => void load());
    return unsub;
  }, [navigation, load]);

  const items = task?.items ?? [];
  const exam = task?.kind === 'check';
  const lang = languageByCode(task?.lang);
  const mine = !!task && task.role !== 'created';
  /** Урок грамматики и глагол проверяются письменно: чтение названия вслух — не ответ. */
  const written = (it: PracticeItem) => exam || it.type === 'verb' || (it.type === 'grammar' && !!it.source_id);
  const canRun = mine && items.some((it) => !it.done && !isBookHomeworkItem(it));
  const nodes: PathNode[] = items.map((it, i) => {
    const status = it.done ? 'mastered' : it.attempts > 0 ? 'in_progress' : 'not_started';
    const p = practiceItemToPath(it);
    if (isBookHomeworkItem(it)) {
      const hw = decodeBookHomeworkItem(it);
      const ranges = hw ? formatParagraphRanges(hw.paragraphs.map((x) => x.n)) : '';
      const need = hw?.required ?? task?.goal ?? 1;
      const good = Math.max(it.good, bookGood[it.key] ?? 0);
      return {
        id: it.key,
        marker: '📖',
        title: 'Чтение книги: ' + (hw?.title ?? it.label),
        subtitle: ['абзацы ' + ranges, 'качественных прочтений ' + Math.min(good, need) + ' / ' + need, hw && countParagraphWords(hw.paragraphs) ? plural(countParagraphWords(hw.paragraphs), 'слово', 'слова', 'слов') : '',
          hw ? 'время ' + formatDurationRu(hw.timeLimitSec ?? hw.limitSec) : '']
          .filter(Boolean)
          .join(' · '),
        info: { status: good >= need ? 'mastered' : it.attempts > 0 || good > 0 ? 'in_progress' : 'not_started', pct: Math.min(100, Math.round((good / need) * 100)), done: good >= need ? 1 : 0, total: 1 },
        onPress: () => navigation.navigate('BookHomework', { taskId: id, itemKey: it.key }),
      };
    }
    return {
      id: it.key,
      marker: String(i + 1),
      title: p.label,
      subtitle: exam ? (it.attempts ? (it.last_score ?? 0) + ' %' : undefined) : [p.translation, `зачтено ${it.good}`].filter(Boolean).join(' · '),
      info: { status: exam && it.done ? (it.passed ? 'mastered' : 'needs_review') : status, pct: it.done ? 100 : Math.min(99, it.good * 20), done: it.done ? 1 : 0, total: 1 },
      onPress: () => setOpenKey(openKey === it.key ? null : it.key),
      expanded:
        openKey === it.key && !(exam && (it.done || !mine)) ? (
          <View style={{ gap: 8 }}>
            {written(it) && mine ? (
              <Button small title="✍️ Выполнить" onPress={() => navigation.navigate('TaskRun', { id, itemKey: it.key })} />
            ) : null}
            {!exam && (task?.lang ?? 'en') === 'en' && (p.kind === 'word' || p.kind === 'grammar' || p.kind === 'verb') ? (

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
            {written(it) ? null : <PronunciationCheck
              language={lang.ttsLocale}
              studyLang={lang.code}
              word={p.kind === 'formation' ? p.label.split('→').pop()!.trim() : p.label}
              wordId={it.word_id ?? 0}
              sentences={[]}
              initialMode="word"
              taskId={task?.id}
              practiceItemKey={it.key}
              practiceWordId={it.word_id ?? 0}
              reportQuality={!!it.word_id}
              onResult={(score) => {
                // У фразовых глаголов, словообразования и слов других языков номера нет: зачёт отправляем сами.
                void (it.word_id || !mine ? Promise.resolve() : practiceAttempt(id, null, Math.round(score), { itemKey: it.key }))
                  .catch(() => undefined)
                  .then(() => load());
              }}
            />}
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
      {task?.role === 'assigned' && task.state === 'returned' ? <Notice tone="warn" text={'↩ Учитель вернул работу: ' + (task.review_note ?? '')} /> : null}
      {task?.role === 'assigned' && task.state === 'accepted' ? <Notice text="✓ Учитель принял работу." /> : null}
      {exam && task?.complete ? <Notice text={'Результат: ' + (task.result ?? 0) + ' %'} /> : null}
      {canRun ? <Button title={exam ? '▶ Писать срез' : '✍️ Выполнять по порядку'} onPress={() => navigation.navigate('TaskRun', { id })} /> : null}
      <View style={{ height: 10 }} />
      <LearningPath nodes={nodes} />
    </PathScaffold>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    muted: { color: colors.muted, fontSize: 13 },
    text: { color: colors.text, fontSize: 16, fontWeight: '600' },
    returned: { color: colors.danger, fontSize: 14, fontWeight: '700' },
    h: { color: colors.text, fontSize: 17, fontWeight: '700' },
    actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 6, marginBottom: 6 },
    del: {
      paddingVertical: 6,
      paddingHorizontal: 10,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.danger,
    },
    delText: { color: colors.danger, fontSize: 13, fontWeight: '700' },
  });
