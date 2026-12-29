/** Вход тем же позывным и PIN, что на десктопе и в вебе. Есть вход в офлайн-демо. */
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { TextInput } from '../ui/TextInput';
import { Text } from '../i18n/T';
import { SafeAreaView } from 'react-native-safe-area-context';

import { API_URL, ApiError, serverUnset, setServer } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useAppState } from '../context/AppStateContext';
import { colors, gap, shape, type as font, useSkinStyles } from '../theme';
import { Button } from '../ui/kit';
import { cleanCity } from '../courses/maps';
import { UiLanguagePill } from '../components/UiLanguagePicker';

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'bad_pin') return 'Позывной или PIN не подошли.';
    if (error.code === 'pin_locked') return 'Слишком много попыток. Подождите немного.';
    if (error.status === 401) return 'Не удалось войти. Проверьте позывной и PIN.';
    return error.message;
  }
  return `Не удалось связаться с сервером ${API_URL}. Можно открыть офлайн-демо.`;
}

export function LoginScreen() {
  const s = useSkinStyles(makeStyles);
  const { signIn, signUp } = useAuth();
  const { setDemo, server, checkConnection } = useAppState();
  const [callsign, setCallsign] = useState('');
  const [pin, setPin] = useState('');
  const [city, setCity] = useState('');
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [address, setAddress] = useState<string | null>(serverUnset() ? '' : null);   // null — поле скрыто

  const saveAddress = async () => {
    if (!(await setServer(address ?? ''))) {
      setError('Адрес не распознан. Пример: 192.168.0.104:8000');
      return;
    }
    setError(null);
    setAddress(null);
    await checkConnection();
  };

  /** Новый аккаунт — со своими данными, а не с подставленными для входа. */
  const switchMode = () => {
    if (mode === 'login') {
      setCallsign('');
      setPin('');
    }
    setError(null);
    setMode(mode === 'login' ? 'register' : 'login');
  };

  const submit = async () => {
    if (!callsign.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') await signIn(callsign.trim(), pin);
      else await signUp(callsign.trim(), pin, cleanCity(city));
      setDemo(false);
    } catch (e) {
      setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={s.safe}>
      <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
        <View style={s.topRow}>
          <Text style={[s.brand, { flexShrink: 1 }]}>MyLingoStar</Text>
          <UiLanguagePill />
        </View>
        <Text style={s.title}>Английский · путь уроков</Text>
        <Text style={s.lead}>Входите тем же аккаунтом, что и на десктопе и в вебе Star Typing. Прогресс и словарь общие.</Text>
        {address === null ? (
          <>
            <Text style={s.status}>
              Сервер {API_URL}: {server === 'checking' ? 'проверяем…' : server === 'online' ? 'на связи' : 'недоступен'}
            </Text>
            {API_URL ? <Button small kind="secondary" title="Изменить адрес сервера" onPress={() => setAddress(API_URL)} /> : null}
          </>
        ) : (
          <View style={s.form}>
            <Text style={s.label}>Адрес сервера Star Typing</Text>
            <TextInput
              style={s.input}
              value={address}
              onChangeText={setAddress}
              placeholder="192.168.0.104:8000"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            <Text style={s.label}>Нужен, чтобы войти в свой аккаунт. Без сервера можно открыть офлайн-демо.</Text>
            <Button small title="Сохранить адрес" onPress={() => void saveAddress()} />
          </View>
        )}

        <View style={s.form}>
          <Text style={s.label}>Позывной</Text>
          <TextInput style={s.input} value={callsign} onChangeText={setCallsign} autoCapitalize="none" autoCorrect={false} placeholderTextColor={colors.muted} />
          <Text style={s.label}>PIN</Text>
          <TextInput style={s.input} value={pin} onChangeText={setPin} secureTextEntry keyboardType="numeric" placeholderTextColor={colors.muted} />
          {mode === 'register' ? (
            <>
              <Text style={s.label}>Город (по желанию)</Text>
              <TextInput style={s.input} value={city} onChangeText={setCity} maxLength={80} placeholderTextColor={colors.muted} />
              <Text style={s.label}>Нужен, чтобы искать языковые курсы рядом. Город видите только вы.</Text>
            </>
          ) : null}
          {error ? <Text style={s.error}>{error}</Text> : null}
          <Button title={busy ? 'Подождите…' : mode === 'login' ? 'Войти' : 'Создать аккаунт'} onPress={submit} disabled={busy} />
          <Pressable onPress={switchMode}>
            <Text style={s.switch}>{mode === 'login' ? 'Нет аккаунта? Зарегистрироваться' : 'Уже есть аккаунт? Войти'}</Text>
          </Pressable>
        </View>
        <Button title="Открыть офлайн-демо без входа" kind="secondary" onPress={() => setDemo(true)} />
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    wrap: { padding: gap.large, gap: gap.small, width: '100%', maxWidth: 520, alignSelf: 'center' },
    brand: { color: colors.accent, fontSize: 34, fontWeight: '900' },
    topRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 30 },
    title: { color: colors.text, fontSize: font.heading, fontWeight: '700' },
    lead: { color: colors.muted, fontSize: font.body },
    status: { color: colors.muted, fontSize: font.caption },
    form: {
      backgroundColor: colors.card,
      borderRadius: shape.card,
      borderWidth: 1,
      borderColor: colors.line,
      padding: gap.medium,
      gap: gap.small,
      marginVertical: gap.medium,
    },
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
    error: { color: colors.danger },
    switch: { color: colors.accent, textAlign: 'center', paddingVertical: 6 },
  });
