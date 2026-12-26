/** Группы учителя: список, одна группа с её работами и учениками, отчёт по работе. */
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { teacherBatchReport, teacherCreateGroup, teacherGroups, teacherGroupTable, teacherNewCode, teacherTask } from '../api/client';
import type { GroupTable, TeacherGroup } from '../api/client';
import { PathScaffold } from '../components/PathScaffold';
import { Text } from '../i18n/T';
import type { BasketStackParams } from '../navigation/types';
import { cleanNote, isFinished, itemsByDifficulty, KIND_LABELS, reasonOf, reportOfTask, STATE_LABELS, studentsByNeed } from '../teacher/report';
import type { ReportCell, WorkReport, WorkState } from '../teacher/report';
import { ReviewBox } from '../teacher/ReviewBox';
import { colors, useSkinStyles } from '../theme';
import { Button, Card, Chip, Loading, Notice, ProgressBar } from '../ui/kit';
import { TextInput } from '../ui/TextInput';

/** Перечитываем при каждом возврате: пока учитель смотрел другое, ученики могли сдать. */
function useLoaded<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try {
      setData(await load());
      setError(null);
    } catch (e) {
      setError(reasonOf(e));
    }
  }, [load]);
  useFocusEffect(useCallback(() => void refresh(), [refresh]));
  return { data, error, setError, refresh };
}

const stateColor = (state: WorkState) =>
  state === 'overdue' || state === 'returned' ? colors.danger : isFinished(state) ? colors.accent : colors.muted;

export function TeacherGroupsScreen({ navigation }: NativeStackScreenProps<BasketStackParams, 'TeacherGroups'>) {
  const s = useSkinStyles(makeStyles);
  const load = useCallback(async () => (await teacherGroups()).groups, []);
  const { data, error, setError, refresh } = useLoaded<TeacherGroup[]>(load);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const g = await teacherCreateGroup(name.trim());
      await teacherNewCode(g.id);
      setName('');
      await refresh();
    } catch (e) {
      setError(reasonOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PathScaffold title="Мои группы" onBack={() => navigation.goBack()} crumbs={[{ label: 'Корзина ДЗ', onPress: () => navigation.navigate('BasketHome') }, { label: 'Мои группы' }]}>
      <View style={s.stack}>
        {error ? <Notice tone="warn" text={error} /> : null}
        {!data && !error ? <Loading /> : null}
        {data?.length === 0 ? <Notice text="Групп пока нет. Создайте первую и дайте ученикам её код." /> : null}
        {data?.map((g) => (
          <Pressable key={g.id} accessibilityRole="button" onPress={() => navigation.navigate('TeacherGroup', { id: g.id })}>
            <Card>
              <Text style={s.h}>{'👥 '}{g.name}</Text>
              <Text style={s.muted}>{'Учеников: '}{String(g.student_count)}</Text>
            </Card>
          </Pressable>
        ))}
        <Card>
          <Text style={s.h}>Новая группа</Text>
          <TextInput style={s.input} value={name} onChangeText={setName} maxLength={128} placeholder="Название группы" placeholderTextColor={colors.muted} onSubmitEditing={() => void create()} />
          <Button title="Создать группу" disabled={busy || !name.trim()} onPress={() => void create()} />
        </Card>
      </View>
    </PathScaffold>
  );
}

export function TeacherGroupScreen({ navigation, route }: NativeStackScreenProps<BasketStackParams, 'TeacherGroup'>) {
  const s = useSkinStyles(makeStyles);
  const { id } = route.params;
  const load = useCallback(() => teacherGroupTable(id), [id]);
  const { data, error, setError, refresh } = useLoaded<GroupTable>(load);

  const newCode = () => void teacherNewCode(id).then(refresh).catch((e: unknown) => setError(reasonOf(e)));

  return (
    <PathScaffold title={data?.name ?? 'Группа'} onBack={() => navigation.goBack()} crumbs={[{ label: 'Мои группы', onPress: () => navigation.navigate('TeacherGroups') }, { label: data?.name ?? '…' }]}>
      <View style={s.stack}>
        {error ? <Notice tone="warn" text={error} /> : null}
        {!data && !error ? <Loading /> : null}
        {data ? (
          <>
            <Card>
              <Text style={s.muted}>Код группы: ученик вводит его в своих заданиях.</Text>
              {data.join_code ? <Text style={s.code} selectable>{data.join_code}</Text> : null}
              <Button small kind="secondary" title={data.join_code ? 'Сменить код' : 'Создать код'} onPress={newCode} />
            </Card>

            <Text style={s.section}>Работы группы</Text>
            {data.columns.length === 0 ? <Notice text="Работ пока нет. Соберите корзину из урока и выберите эту группу." /> : null}
            {data.columns.map((c) => {
              const cells = data.students.map((x) => x.cells[c.batch]).filter((x) => !!x);
              const ready = cells.filter((x) => isFinished(x.state)).length;
              return (
                <Pressable key={c.batch} accessibilityRole="button" onPress={() => navigation.navigate('TeacherReport', { batch: c.batch })}>
                  <Card>
                    <Text style={s.h}>{c.title}</Text>
                    <Text style={s.muted}>{KIND_LABELS[c.kind ?? 'homework']}{c.deadline ? ' · срок ' : ''}{c.deadline || ''}</Text>
                    <Text style={s.text}>{'Сдали: '}{ready + ' / ' + cells.length}</Text>
                    <ProgressBar pct={cells.length ? (100 * cells.reduce((n, x) => n + x.pct, 0)) / (100 * cells.length) : 0} />
                  </Card>
                </Pressable>
              );
            })}

            <Text style={s.section}>Ученики</Text>
            {data.students.length === 0 ? <Notice text="В группе пока нет учеников." /> : null}
            {data.students.map((x) => {
              const all = [...Object.values(x.cells), ...x.personal];
              const done = all.reduce((n, c) => n + c.done_items, 0);
              const total = all.reduce((n, c) => n + c.total_items, 0);
              return (
                <Card key={x.id}>
                  <Text style={s.h}>{x.name}</Text>
                  <Text style={s.muted}>{'Сделано пунктов: '}{done + ' / ' + total}</Text>
                  <ProgressBar pct={total ? (100 * done) / total : 0} />
                  {x.personal.map((p) => (
                    <Pressable key={p.task_id} accessibilityRole="button" onPress={() => navigation.navigate('TeacherReport', { taskId: p.task_id })}>
                      <Text style={s.link}>{'Личное задание: '}{p.title}{' · ' + p.done_items + ' / ' + p.total_items + ' ›'}</Text>
                    </Pressable>
                  ))}
                </Card>
              );
            })}
          </>
        ) : null}
      </View>
    </PathScaffold>
  );
}

/** Одна строка «пункт — что вышло». */
function CellLine({ label, cell, report }: { label: string; cell: ReportCell | undefined; report: WorkReport }) {
  const s = useSkinStyles(makeStyles);
  const tried = !!cell?.attempts;
  const mark = !tried ? '–' : cell!.passed ? '✓' : report.kind === 'check' ? '✗' : '…';
  return (
    <View style={s.line}>
      <Text style={[s.mark, { color: !tried ? colors.muted : cell!.passed ? colors.accent : colors.danger }]}>{mark}</Text>
      <Text style={[s.text, s.grow]}>{label}</Text>
      {!tried ? (
        <Text style={s.muted}>не отвечал</Text>
      ) : report.kind === 'check' ? (
        <Text style={s.muted}>{cell!.last_score + ' %'}</Text>
      ) : (
        <Text style={s.muted}>{Math.min(cell!.good, report.goal) + ' / ' + report.goal}{' · попыток '}{String(cell!.attempts)}</Text>
      )}
    </View>
  );
}

export function TeacherReportScreen({ navigation, route }: NativeStackScreenProps<BasketStackParams, 'TeacherReport'>) {
  const s = useSkinStyles(makeStyles);
  const { batch, taskId } = route.params;
  const load = useCallback(async () => (batch ? teacherBatchReport(batch) : reportOfTask(await teacherTask(taskId ?? 0))), [batch, taskId]);
  const { data, error, refresh } = useLoaded<WorkReport>(load);
  const [byItems, setByItems] = useState(false);
  const [open, setOpen] = useState<string | null>(taskId ? 'only' : null);
  const toggle = (key: string) => setOpen(open === key ? null : key);
  const ready = data?.students.filter((x) => isFinished(x.state)).length ?? 0;
  const note = cleanNote(data?.note ?? '');

  return (
    <PathScaffold title={data?.title ?? 'Отчёт'} onBack={() => navigation.goBack()} crumbs={[{ label: 'Мои группы', onPress: () => navigation.navigate('TeacherGroups') }, { label: 'Отчёт' }]}>
      <View style={s.stack}>
        {error ? <Notice tone="warn" text={error} /> : null}
        {!data && !error ? <Loading /> : null}
        {data ? (
          <>
            <Card>
              <Text style={s.muted}>{KIND_LABELS[data.kind]}{data.deadline ? ' · срок ' : ''}{data.deadline || ''}</Text>
              <Text style={s.h}>{'Сдали: '}{ready + ' / ' + data.students.length}</Text>
              {data.kind === 'check' && data.average !== null ? <Text style={s.h}>{'Средний результат: '}{data.average + ' %'}</Text> : null}
              {note ? <Text style={s.muted}>{note}</Text> : null}
            </Card>
            {batch ? (
              <View style={s.row}>
                <Chip label="По ученикам" active={!byItems} onPress={() => { setByItems(false); setOpen(null); }} />
                <Chip label="По пунктам" active={byItems} onPress={() => { setByItems(true); setOpen(null); }} />
              </View>
            ) : null}

            {!byItems ? studentsByNeed(data.students).map((x) => {
              const shown = open === 'only' || open === String(x.id);
              return (
                <Pressable key={x.id} accessibilityRole="button" onPress={() => toggle(String(x.id))}>
                  <Card>
                    <View style={s.line}>
                      <Text style={[s.h, s.grow]}>{x.name}</Text>
                      {data.kind === 'check' && x.attempts ? <Text style={s.score}>{x.result + ' %'}</Text> : null}
                    </View>
                    <View style={s.row}>
                      <Text style={[s.state, { color: stateColor(x.state) }]}>{STATE_LABELS[x.state]}</Text>
                      {x.late ? <Text style={[s.state, { color: colors.danger }]}>позже срока</Text> : null}
                      <Text style={s.muted}>{'Сделано пунктов: '}{x.done_items + ' / ' + x.total_items}</Text>
                    </View>
                    <ProgressBar pct={x.pct} />
                    {shown ? data.items.map((i) => <CellLine key={i.key} label={i.label} cell={x.items[i.key]} report={data} />) : <Text style={s.link}>По пунктам ›</Text>}
                    {x.state === 'done' ? <ReviewBox key={x.task_id + x.state} taskId={x.task_id} kind={data.kind} onDone={() => void refresh()} /> : null}
                  </Card>
                </Pressable>
              );
            }) : itemsByDifficulty(data.items).map((i) => (
              <Pressable key={i.key} accessibilityRole="button" onPress={() => toggle(i.key)}>
                <Card>
                  <Text style={s.h}>{i.label}</Text>
                  {i.detail ? <Text style={s.muted}>{i.detail}</Text> : null}
                  <Text style={s.text}>{'Справились: '}{i.passed + ' / ' + data.students.length}{i.misses ? ' · ошибок ' : ''}{i.misses ? String(i.misses) : ''}</Text>
                  <ProgressBar pct={data.students.length ? (100 * i.passed) / data.students.length : 0} />
                  {open === i.key ? data.students.map((x) => <CellLine key={x.id} label={x.name} cell={x.items[i.key]} report={data} />) : null}
                </Card>
              </Pressable>
            ))}
          </>
        ) : null}
      </View>
    </PathScaffold>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    stack: { gap: 10 },
    section: { color: colors.text, fontSize: 18, fontWeight: '800', marginTop: 8 },
    h: { color: colors.text, fontSize: 17, fontWeight: '700' },
    text: { color: colors.text, fontSize: 15 },
    muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
    link: { color: colors.accent, fontSize: 14, fontWeight: '700', paddingVertical: 6 },
    code: { color: colors.accent, fontSize: 26, fontWeight: '800', letterSpacing: 3, marginVertical: 6 },
    score: { color: colors.accent, fontSize: 20, fontWeight: '800' },
    state: { fontSize: 14, fontWeight: '700' },
    row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginVertical: 4 },
    line: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
    mark: { width: 18, textAlign: 'center', fontSize: 16, fontWeight: '800' },
    grow: { flex: 1 },
    input: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 10, color: colors.text, backgroundColor: colors.cardAlt, fontSize: 16, marginVertical: 8 },
  });
