/** «Курсы рядом»: город ученика, партнёры приложения (первыми) и поиск в Google Картах. */
import { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { coursePartners, updateCity } from '../api/client';
import type { CoursePartner } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useStudyLanguage } from '../curriculum/languageStore';
import { useLanguage } from '../i18n/LanguageContext';
import { Text } from '../i18n/T';
import { kvGet, kvSet } from '../storage/kv';
import { colors, shape, useSkinStyles } from '../theme';
import { Button, Card } from '../ui/kit';
import { TextInput } from '../ui/TextInput';
import { cleanCity, coursesUrl, safeUrl } from './maps';

const open = (url: string) => void Linking.openURL(url).catch(() => undefined);

export function CoursesCard() {
  const s = useSkinStyles(makeStyles);
  const { pilot, updatePilot } = useAuth();
  const { lang } = useStudyLanguage();
  const { interfaceLanguage } = useLanguage();
  const account = pilot && !pilot.is_guest ? pilot : null;
  const localKey = 'mylingo.city.' + (pilot?.id ?? 'guest');
  const [city, setCity] = useState(account?.city ?? '');
  const [saved, setSaved] = useState(account?.city ?? '');
  const [note, setNote] = useState<string | null>(null);
  const [partners, setPartners] = useState<CoursePartner[]>([]);

  // Гость и старый сервер города не хранят: помним его на устройстве.
  useEffect(() => {
    let alive = true;
    if (account?.city) {
      setCity(account.city);
      setSaved(account.city);
      return;
    }
    void kvGet(localKey).then((v) => {
      if (!alive || !v) return;
      setCity(v);
      setSaved(v);
    });
    return () => {
      alive = false;
    };
  }, [account?.city, localKey]);

  // Партнёров пока может не быть вовсе — тогда блока нет.
  useEffect(() => {
    let alive = true;
    setPartners([]);
    void coursePartners(saved, lang.code)
      .then((r) => {
        if (alive) setPartners(r.partners);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [saved, lang.code]);

  const save = async () => {
    const next = cleanCity(city);
    setCity(next);
    if (next === saved) return;
    setSaved(next);
    await kvSet(localKey, next);
    if (!account) return;
    try {
      await updateCity(next);
      updatePilot({ city: next });
      // Город теперь в аккаунте: старая запись не должна вернуться, если его сотрут на другом устройстве.
      await kvSet(localKey, '');
      setNote(null);
    } catch {
      setNote('Город сохранён только на этом устройстве.');
    }
  };

  const search = () => {
    void save();
    open(coursesUrl(lang.code, interfaceLanguage, city));
  };

  return (
    <Card>
      <Text style={s.h}>🎓 Курсы рядом</Text>
      <Text style={s.muted}>Город видите только вы.</Text>
      <TextInput
        style={s.input}
        value={city}
        onChangeText={setCity}
        onBlur={() => void save()}
        onSubmitEditing={() => void save()}
        maxLength={80}
        placeholder="Город"
        accessibilityLabel="Город"
        placeholderTextColor={colors.muted}
      />
      {note ? <Text style={s.muted}>{note}</Text> : null}
      {partners.map((p) => (
        <View key={p.id} style={s.partner}>
          <View style={s.row}>
            <Text style={s.badge}>Партнёр</Text>
            {p.online ? <Text style={s.muted}>онлайн</Text> : null}
          </View>
          <Text style={s.name}>{p.name}</Text>
          {p.about ? <Text style={s.text}>{p.about}</Text> : null}
          {p.address ? <Text style={s.muted}>{p.address}</Text> : null}
          <View style={s.row}>
            {safeUrl(p.url) ? <Button small title="🌐 Сайт" onPress={() => open(safeUrl(p.url))} /> : null}
            {p.phone ? <Button small kind="secondary" title={'📞 ' + p.phone} onPress={() => open('tel:' + p.phone.replace(/[^\d+]/g, ''))} /> : null}
          </View>
        </View>
      ))}
      {partners.length ? <Text style={s.muted}>Партнёры — группы, которые занимаются в этом приложении. Мы рекомендуем их первыми.</Text> : null}
      <Button title="🔎 Найти в Google Картах" kind={partners.length ? 'secondary' : 'primary'} onPress={search} />
      <Text style={s.muted}>Google получит только язык и город.</Text>
    </Card>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    h: { color: colors.text, fontSize: 18, fontWeight: '700' },
    text: { color: colors.text, fontSize: 15 },
    name: { color: colors.text, fontSize: 16, fontWeight: '700' },
    muted: { color: colors.muted, fontSize: 14 },
    row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
    badge: { color: colors.onAccent, backgroundColor: colors.accent, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2, fontSize: 12, fontWeight: '800', overflow: 'hidden' },
    partner: { borderWidth: 1, borderColor: colors.accent, borderRadius: shape.card, padding: 12, gap: 6, marginVertical: 4 },
    input: { borderWidth: 1, borderColor: colors.line, borderRadius: shape.button, padding: 10, color: colors.text, backgroundColor: colors.cardAlt, fontSize: 16, marginVertical: 8 },
  });
