/** Ученик: свои группы и вступление по коду. Сначала показываем, чья группа, вступает он сам. */
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { joinGroup, leaveGroup, myGroups } from '../api/client';
import type { MyGroup } from '../api/client';
import { Text } from '../i18n/T';
import { colors, useSkinStyles } from '../theme';
import { Button, Card, Notice } from '../ui/kit';
import { TextInput } from '../ui/TextInput';
import { reasonOf } from './report';

export function JoinGroupCard({ onJoined }: { onJoined: () => void }) {
  const s = useSkinStyles(makeStyles);
  const [groups, setGroups] = useState<MyGroup[]>([]);
  const [code, setCode] = useState('');
  const [found, setFound] = useState<MyGroup | null>(null);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => void myGroups().then((r) => setGroups(r.groups)).catch(() => undefined), []);
  useEffect(load, [load]);

  const run = async (work: () => Promise<void>) => {
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(reasonOf(e));
    }
  };
  const look = () => run(async () => setFound(await joinGroup(code.trim(), false)));
  const join = () => run(async () => {
    await joinGroup(code.trim(), true);
    setFound(null);
    setCode('');
    load();
    onJoined();
  });
  const leave = (id: number) => run(async () => {
    await leaveGroup(id);
    setLeaving(null);
    load();
  });

  return (
    <Card>
      <Text style={s.h}>👥 Мои группы</Text>
      {groups.map((g) => (
        <View key={g.id} style={s.row}>
          <Text style={[s.text, s.grow]}>{g.name}{g.teacher ? ' · ' + g.teacher : ''}</Text>
          {leaving === g.id ? (
            <>
              <Button small kind="danger" title="Да, выйти" onPress={() => void leave(g.id)} />
              <Button small kind="secondary" title="Отмена" onPress={() => setLeaving(null)} />
            </>
          ) : (
            <Button small kind="secondary" title="Выйти из группы" onPress={() => setLeaving(g.id)} />
          )}
        </View>
      ))}
      {found ? (
        <>
          <Text style={s.text}>{'Группа: '}{found.name}</Text>
          <Text style={s.text}>{'Учитель: '}{found.teacher}</Text>
          <Text style={s.muted}>Учитель увидит, как вы выполняете его задания.</Text>
          <View style={s.row}>
            {found.joined ? <Text style={s.muted}>Вы уже в этой группе.</Text> : <Button small title="Вступить" onPress={() => void join()} />}
            <Button small kind="secondary" title="Отмена" onPress={() => setFound(null)} />
          </View>
        </>
      ) : (
        <View style={s.row}>
          <TextInput style={[s.input, s.grow]} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={32} placeholder="Код группы" accessibilityLabel="Код группы" placeholderTextColor={colors.muted} onSubmitEditing={() => void look()} />
          <Button small title="Найти" disabled={code.trim().length < 4} onPress={() => void look()} />
        </View>
      )}
      {error ? <Notice tone="warn" text={error} /> : null}
    </Card>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    h: { color: colors.text, fontSize: 17, fontWeight: '700' },
    text: { color: colors.text, fontSize: 15 },
    muted: { color: colors.muted, fontSize: 13 },
    row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 6 },
    grow: { flex: 1, minWidth: 120 },
    input: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 9, color: colors.text, backgroundColor: colors.cardAlt, fontSize: 16 },
  });
