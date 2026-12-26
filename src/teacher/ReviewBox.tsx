/** Решение учителя по сданной работе: принять или вернуть с пояснением. */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { teacherReview } from '../api/client';
import { Text } from '../i18n/T';
import { colors, useSkinStyles } from '../theme';
import { Button, Notice } from '../ui/kit';
import { TextInput } from '../ui/TextInput';
import { parseDay, reasonOf } from './report';
import type { WorkKind } from './report';

export function ReviewBox({ taskId, kind, onDone }: { taskId: number; kind: WorkKind; onDone: () => void }) {
  const s = useSkinStyles(makeStyles);
  const [back, setBack] = useState(false);
  const [note, setNote] = useState('');
  const [deadline, setDeadline] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const decide = async (action: 'accept' | 'return') => {
    const day = action === 'return' ? parseDay(deadline) : '';
    if (day === null) {
      setError('Срок не понят. Напишите дату так: 31.12.2026.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await teacherReview(taskId, { action, note: action === 'return' ? note.trim() : '', deadline: day });
      onDone();
    } catch (e) {
      setError(reasonOf(e));
      setBusy(false);
    }
  };

  return (
    <View style={s.box}>
      {back ? (
        <>
          <Text style={s.text}>Что исправить</Text>
          <TextInput style={[s.input, s.note]} value={note} onChangeText={setNote} multiline maxLength={400} accessibilityLabel="Что исправить" />
          <Text style={s.text}>Новый срок (по желанию)</Text>
          <TextInput style={s.input} value={deadline} onChangeText={setDeadline} maxLength={10} placeholder="ДД.ММ.ГГГГ" accessibilityLabel="Новый срок" placeholderTextColor={colors.muted} />
          <Text style={s.muted}>{kind === 'check' ? 'Ученик напишет срез заново. Прежние ответы сотрутся.' : 'Зачёты снимутся, ученик сделает работу заново.'}</Text>
          <View style={s.row}>
            <Button small title="↩ Вернуть" disabled={busy || !note.trim()} onPress={() => void decide('return')} />
            <Button small kind="secondary" title="Отмена" onPress={() => { setBack(false); setError(null); }} />
          </View>
        </>
      ) : (
        <View style={s.row}>
          <Button small title="✓ Принять" disabled={busy} onPress={() => void decide('accept')} />
          <Button small kind="secondary" title="↩ Вернуть с пояснением" disabled={busy} onPress={() => setBack(true)} />
        </View>
      )}
      {error ? <Notice tone="warn" text={error} /> : null}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    box: { gap: 6, marginTop: 10 },
    text: { color: colors.text, fontSize: 15 },
    muted: { color: colors.muted, fontSize: 13 },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    input: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 10, color: colors.text, backgroundColor: colors.cardAlt, fontSize: 16 },
    note: { minHeight: 70, textAlignVertical: 'top' },
  });
