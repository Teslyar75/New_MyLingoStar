/** Редактируемая корзина урока: блоки, отдельные карточки, добавление из других наборов, выдача ДЗ. */
import { translateUi } from '../i18n/LanguageContext';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { TextInput } from '../ui/TextInput';
import { Text } from '../i18n/T';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { pilotRoster, teacherGroups, teacherGroupStudents, teacherStudents } from '../api/client';
import type { TeacherGroup } from '../api/client';
import { KIND_LABELS } from '../teacher/report';
import { PathScaffold } from '../components/PathScaffold';
import { packBasket, useBasket } from '../context/LessonBasketContext';
import type { BasketEntry } from '../context/LessonBasketContext';
import { getLevelCurriculum } from '../curriculum/lessonBuilder';
import { loadFrequencySet } from '../curriculum/contentApi';
import { BLOCK_TITLES, FREQ_SETS, LEVELS } from '../curriculum/types';
import type { BlockKind, LevelId, PathItem } from '../curriculum/types';
import type { PathStackParams } from '../navigation/types';
import { colors, useSkinStyles } from '../theme';
import { Button, Card, Chip, Notice } from '../ui/kit';

type Props = NativeStackScreenProps<PathStackParams, 'TeacherLessonBasket'>;

const BLOCK_ORDER: BlockKind[] = ['words', 'frequency', 'grammar', 'verbs', 'phrasal', 'formation'];

export function TeacherLessonBasketScreen({ navigation }: Props) {
  const s = useSkinStyles(makeStyles);
  const basket = useBasket();
  const d = basket.draft;
  const [students, setStudents] = useState<Array<{ id: number; name: string }>>([]);
  const [groups, setGroups] = useState<TeacherGroup[]>([]);
  const [studentsError, setStudentsError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Добавление из других наборов
  const [addLevel, setAddLevel] = useState<LevelId>('A1');
  const [addSource, setAddSource] = useState<string>('level');
  const [pool, setPool] = useState<Array<{ item: PathItem; block: BlockKind }>>([]);
  const [query, setQuery] = useState('');
  const [poolLoading, setPoolLoading] = useState(false);

  useEffect(() => {
    void teacherGroups().then((r) => setGroups(r.groups)).catch(() => undefined);
  }, []);

  const groupId = d?.groupId ?? null;
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const t = groupId ? await teacherGroupStudents(groupId) : await teacherStudents();
        if (!alive) return;
        setStudents((t.students ?? []).map((x) => ({ id: x.id, name: x.display_name || x.callsign })));
      } catch {
        try {
          const r = await pilotRoster();
          if (!alive) return;
          setStudents(r.map((x) => ({ id: x.id, name: x.display_name || x.callsign })));
        } catch {
          if (alive) setStudentsError('Список учеников недоступен (нет связи или прав преподавателя). Можно выдать задание себе.');
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [groupId]);

  useEffect(() => {
    let alive = true;
    setPoolLoading(true);
    void (async () => {
      try {
        if (addSource === 'level') {
          const { curriculum } = await getLevelCurriculum(addLevel);
          const out: Array<{ item: PathItem; block: BlockKind }> = [];
          for (const l of curriculum.lessons)
            for (const b of l.blocks) if (b.kind !== 'frequency') for (const item of b.items) out.push({ item, block: b.kind });
          if (alive) setPool(out);
        } else {
          const r = await loadFrequencySet(addSource as (typeof FREQ_SETS)[number]['id'], 3000);
          if (alive) setPool(r.items.map((item) => ({ item, block: 'words' as BlockKind })));
        }
      } finally {
        if (alive) setPoolLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [addLevel, addSource]);

  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const inDraft = new Set((d?.entries ?? []).map((e) => e.item.key));
    return pool.filter((p) => !inDraft.has(p.item.key) && (p.item.label.toLowerCase().includes(q) || (p.item.translation ?? '').toLowerCase().includes(q))).slice(0, 20);
  }, [pool, query, d]);

  if (!d) {
    return (
      <PathScaffold title="Корзина урока" crumbs={[{ label: 'Корзина ДЗ' }]} onBack={() => navigation.goBack()}>
        <Notice text="Корзина пуста. Откройте урок на вкладке «Путь» и нажмите «Выдать урок как ДЗ»." />
      </PathScaffold>
    );
  }

  const packed = packBasket(d);
  const kind = d.kind ?? 'homework';
  const blocks = BLOCK_ORDER.map((kind) => ({ kind, entries: d.entries.filter((e) => e.block === kind) })).filter((g) => g.entries.length);

  const submit = async () => {
    setBusy(true);
    const r = await basket.assign();
    setBusy(false);
    setResult(
      r.created
        ? `Выдано заданий: ${r.created}.${r.errors.length ? ` Ошибки: ${r.errors.join('; ')}` : ''}`
        : `Не удалось выдать: ${r.errors.join('; ')}`,
    );
  };

  const toggleStudent = (id: number) =>
    basket.update({ studentIds: d.studentIds.includes(id) ? d.studentIds.filter((x) => x !== id) : [...d.studentIds, id] });

  return (
    <PathScaffold
      title="Корзина урока"
      crumbs={[
        { label: 'Путь', onPress: () => navigation.navigate('LevelPath') },
        { label: d.level },
        { label: `Урок ${d.lessonIndex}` },
        { label: 'Корзина' },
      ]}
      onBack={() => navigation.goBack()}
    >
      <Card>
        <Text style={s.label}>Вид работы</Text>
        <View style={s.chips}>
          {(['homework', 'check'] as const).map((k) => (
            <Chip key={k} label={KIND_LABELS[k]} active={kind === k} onPress={() => basket.update({ kind: k })} />
          ))}
        </View>
        <Text style={[s.muted, { marginBottom: 8 }]}>
          {kind === 'check' ? 'На каждый пункт один ответ, без подсказок. Итог в процентах увидите в отчёте.' : 'Ученик повторяет каждый пункт, пока не наберёт нужное число зачётов.'}
        </Text>
        <Text style={s.label}>Название задания</Text>
        <TextInput style={s.input} value={d.title} onChangeText={(title) => basket.update({ title })} placeholderTextColor={colors.muted} />
        <Text style={s.label}>Примечание ученику</Text>
        <TextInput
          style={[s.input, { minHeight: 60 }]}
          multiline
          value={d.note}
          onChangeText={(note) => basket.update({ note })}
          placeholderTextColor={colors.muted}
        />
        <View style={s.row}>
          {kind === 'check' ? null : <View style={{ flex: 1 }}>
            <Text style={s.label}>Повторений (цель 1–20)</Text>
            <TextInput
              style={s.input}
              keyboardType="numeric"
              value={String(d.goal)}
              onChangeText={(v) => basket.update({ goal: Number(v.replace(/\D/g, '')) || 1 })}
            />
          </View>}
          <View style={{ flex: 1 }}>
            <Text style={s.label}>Срок (ГГГГ-ММ-ДД)</Text>
            <TextInput style={s.input} value={d.deadline} onChangeText={(deadline) => basket.update({ deadline })} placeholder={translateUi("необязательно")} placeholderTextColor={colors.muted} />
          </View>
        </View>
      </Card>

      <Text style={s.h}>Кому выдать</Text>
      <View style={s.chips}>
        <Chip label="Себе" active={!groupId && d.studentIds.length === 0} onPress={() => basket.update({ studentIds: [], groupId: null })} />
        {groups.map((g) => (
          <Chip key={'g' + g.id} label={'👥 ' + g.name} active={groupId === g.id} onPress={() => basket.update({ studentIds: [], groupId: groupId === g.id ? null : g.id })} />
        ))}
      </View>
      {groupId ? <Text style={[s.muted, { marginBottom: 6 }]}>{d.studentIds.length ? 'Получат только выбранные ученики группы.' : 'Получит вся группа, а кто вступит позже — до срока.'}</Text> : null}
      <View style={s.chips}>
        {students.map((st) => (
          <Chip key={st.id} label={st.name} active={d.studentIds.includes(st.id)} onPress={() => toggleStudent(st.id)} />
        ))}
      </View>
      {studentsError ? <Text style={s.muted}>{studentsError}</Text> : null}

      <Text style={s.h}>
        Состав урока · будет отправлено пунктов: {packed.items.length}
        {packed.overflow ? ` (ещё ${packed.overflow} не поместятся: лимит сервера 100)` : ''}
      </Text>
      {blocks.map((g) => {
        const on = d.blocks[g.kind];
        const count = g.entries.filter((e) => e.included).length;
        return (
          <View key={g.kind} style={s.group}>
            <Pressable style={s.groupHead} onPress={() => basket.toggleBlock(g.kind)}>
              <Text style={s.check}>{on ? '☑' : '☐'}</Text>
              <Text style={[s.groupTitle, !on && s.off]}>
                {BLOCK_TITLES[g.kind]} · {count}/{g.entries.length}
              </Text>
            </Pressable>
            {g.kind === 'frequency' && !on ? <Text style={s.muted}>По умолчанию выключено: это те же слова темы с тегом частотности.</Text> : null}
            {g.entries.map((e: BasketEntry) => (
              <View key={e.item.key} style={s.entry}>
                <Pressable style={s.entryMain} onPress={() => basket.toggleEntry(e.item.key)} disabled={!on}>
                  <Text style={s.check}>{e.included && on ? '☑' : '☐'}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[s.entryLabel, (!e.included || !on) && s.off]}>{e.item.label}</Text>
                    {e.item.translation ? <Text style={s.muted}>{e.item.translation}</Text> : null}
                    {e.item.kind === 'verb' ? (
                      <Text style={s.muted}>
                        {e.item.irregular ? 'Неправильный' : 'Правильный'} · {[e.item.lemma ?? e.item.label, e.item.v2 || '—', e.item.v3 || '—'].join(' – ')}
                      </Text>
                    ) : null}
                  </View>
                  {e.extra ? <Text style={s.extra}>добавлено</Text> : null}
                </Pressable>
                <Pressable onPress={() => basket.removeEntry(e.item.key)} hitSlop={8}>
                  <Text style={s.remove}>✕</Text>
                </Pressable>
              </View>
            ))}
          </View>
        );
      })}

      <Text style={s.h}>Добавить карточки из других наборов</Text>
      <View style={s.chips}>
        <Chip label="Уровни A1–C2" active={addSource === 'level'} onPress={() => setAddSource('level')} />
        {FREQ_SETS.filter((f) => f.id !== 'top-10000' && f.id !== 'top-20000').map((f) => (
          <Chip key={f.id} label={f.title} active={addSource === f.id} onPress={() => setAddSource(f.id)} />
        ))}
      </View>
      {addSource === 'level' ? (
        <View style={s.chips}>
          {LEVELS.map((lv) => (
            <Chip key={lv} label={lv} active={addLevel === lv} onPress={() => setAddLevel(lv)} />
          ))}
        </View>
      ) : null}
      <TextInput
        style={s.input}
        value={query}
        onChangeText={setQuery}
        placeholder={translateUi(poolLoading ? 'Загружаем набор…' : 'Поиск слова, глагола, фразового глагола, правила…')}
        placeholderTextColor={colors.muted}
      />
      {found.map((p) => (
        <View key={p.item.key} style={s.entry}>
          <View style={{ flex: 1 }}>
            <Text style={s.entryLabel}>{p.item.label}</Text>
            <Text style={s.muted}>
              {BLOCK_TITLES[p.block]}
              {p.item.translation ? ` · ${p.item.translation}` : ''}
            </Text>
          </View>
          <Button small title="＋ Добавить" onPress={() => basket.addExtra(p.item, p.block)} />
        </View>
      ))}

      <View style={{ gap: 8, marginTop: 16 }}>
        <Button title={busy ? 'Отправляем…' : (kind === 'check' ? '📤 Выдать срез (' : '📤 Выдать ДЗ (') + packed.items.length + ')'} onPress={submit} disabled={busy} />
        <Button title="Очистить корзину" kind="secondary" onPress={() => basket.clear()} />
        {result ? <Notice text={result} /> : null}
        <Text style={s.muted}>
          Фразовые глаголы и словообразование сохраняются в общем формате заданий как пункты с пометкой в названии, поэтому веб и
          десктоп показывают их без ошибок. Черновик хранится на этом устройстве.
        </Text>
      </View>
    </PathScaffold>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    label: { color: colors.muted, fontSize: 13 },
    input: {
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 10,
      paddingHorizontal: 10,
      paddingVertical: 8,
      color: colors.text,
      backgroundColor: colors.cardAlt,
      marginBottom: 6,
    },
    row: { flexDirection: 'row', gap: 10 },
    h: { color: colors.text, fontSize: 17, fontWeight: '700', marginTop: 16, marginBottom: 8 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
    muted: { color: colors.muted, fontSize: 13 },
    group: {
      backgroundColor: colors.card,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.line,
      padding: 10,
      marginBottom: 10,
    },
    groupHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 6 },
    groupTitle: { color: colors.text, fontWeight: '700', fontSize: 16 },
    check: { color: colors.accent, fontSize: 20 },
    off: { opacity: 0.45 },
    entry: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 6,
      borderTopWidth: 1,
      borderTopColor: colors.line,
    },
    entryMain: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
    entryLabel: { color: colors.text, fontSize: 15 },
    extra: { color: colors.accent, fontSize: 11 },
    remove: { color: colors.danger, fontSize: 18, paddingHorizontal: 6 },
  });
