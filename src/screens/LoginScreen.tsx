/** Вход и регистрация в аккаунте Star Typing: тот же ник и пароль, что на сайте и на компьютере. Есть вход в офлайн-демо. */
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { TextInput } from '../ui/TextInput';
import { Text } from '../i18n/T';
import { useLanguage } from '../i18n/LanguageContext';
import { SafeAreaView } from 'react-native-safe-area-context';

import { API_URL, serverUnset, setServer } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useAppState } from '../context/AppStateContext';
import { StarSheets, starLook, type StarSheet } from '../components/StarSheets';
import { colors, gap, shape, type as font, useSkinStyles } from '../theme';
import { Button, Card } from '../ui/kit';
import { AccountForm } from '../star/parts';
import { cleanCity } from '../courses/maps';
import { UiLanguagePill } from '../components/UiLanguagePicker';

export function LoginScreen() {
  const s = useSkinStyles(makeStyles);
  const { signIn, signUp } = useAuth();
  const { setDemo, checkConnection } = useAppState();
  const { interfaceLanguage } = useLanguage();
  const [server, showServer] = useState(serverUnset() ? '' : API_URL);
  const [city, setCity] = useState('');
  const [sheet, setSheet] = useState<StarSheet>(null);

  return (
    <SafeAreaView style={s.safe}>
      <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
        <View style={s.topRow}>
          <Text style={[s.brand, { flexShrink: 1 }]}>MyLingoStar</Text>
          <UiLanguagePill />
        </View>
        <Text style={s.lead}>Входите тем же аккаунтом, что и на десктопе и в вебе Star Typing. Прогресс и словарь общие.</Text>
        <Card>
          <AccountForm
            app="languages"
            name="MyLingoStar"
            lang={interfaceLanguage}
            look={starLook()}
            server={server}
            setServer={API_URL === '' ? undefined : async (raw) => {
              if (!(await setServer(raw))) return false;
              showServer(API_URL);
              void checkConnection();
              return true;
            }}
            enter={async (mode, form) => {
              if (mode === 'reg') await signUp(form, cleanCity(city));
              else await signIn(form);
              setDemo(false);
            }}
            onApps={() => setSheet('apps')}
            extra={
              <View style={{ gap: 5 }}>
                <Text style={s.label}>Город (по желанию)</Text>
                <TextInput style={s.input} value={city} onChangeText={setCity} maxLength={80} placeholderTextColor={colors.muted} />
                <Text style={s.label}>Нужен, чтобы искать языковые курсы рядом. Город видите только вы.</Text>
              </View>
            }
          />
        </Card>
        <Button title="Открыть офлайн-демо без входа" kind="secondary" onPress={() => setDemo(true)} />
      </ScrollView>
      <StarSheets sheet={sheet} onClose={() => setSheet(null)} />
    </SafeAreaView>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    wrap: { padding: gap.large, gap: gap.small, width: '100%', maxWidth: 520, alignSelf: 'center' },
    brand: { color: colors.accent, fontSize: 34, fontWeight: '900' },
    topRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 30 },
    lead: { color: colors.muted, fontSize: font.body },
    label: { color: colors.muted, fontSize: font.caption },
    input: {
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: shape.button,
      padding: 10,
      color: colors.text,
      backgroundColor: colors.cardAlt,
      fontSize: font.body,
    },
  });
