/** Профиль: аккаунт, оформление (скины Star Typing), статус связи с сервером и Vosk ASR, легенда цветов дорожки. */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../i18n/T';

import { API_URL } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { LanguageSelectorCard } from '../components/LanguagePicker';
import { UiLanguageSelectorCard } from '../components/UiLanguagePicker';
import { StarSheets, type StarSheet } from '../components/StarSheets';
import { isEmbedded } from '../integration/hostBridge';
import { text as starText } from '../star/texts';
import { useLanguage } from '../i18n/LanguageContext';
import { OfflineCard } from '../offline/OfflineCard';
import { CoursesCard } from '../courses/CoursesCard';
import { PathScaffold } from '../components/PathScaffold';
import { useAppState } from '../context/AppStateContext';
import { STATUS_COLORS, STATUS_LABELS } from '../curriculum/types';
import type { NodeStatus } from '../curriculum/types';
import { colors, useSkinStyles } from '../theme';
import { SkinSection } from '../theme/SkinPicker';
import { FontScaleSection } from '../theme/FontScaleControls';
import { Button, Card } from '../ui/kit';

export function ProfileScreen() {
  const s = useSkinStyles(makeStyles);
  const { pilot, signOut } = useAuth();
  const { server, asr, checkConnection, demo, setDemo } = useAppState();
  const { interfaceLanguage: lang } = useLanguage();
  const [sheet, setSheet] = useState<StarSheet>(null);
  return (
    <PathScaffold title="Профиль" crumbs={[{ label: 'Профиль' }]}>
      <Card>
        <Text style={s.h}>{pilot ? pilot.display_name || pilot.callsign : 'Офлайн-демо'}</Text>
        {pilot ? (
          <Text style={s.muted}>
            Позывной: {pilot.callsign} · XP {pilot.xp}
            {pilot.is_teacher || pilot.is_developer ? ' · преподаватель' : ''}
          </Text>
        ) : (
          <Text style={s.muted}>Вы не вошли. Прогресс демо хранится только на этом устройстве.</Text>
        )}
      </Card>

      {/* Внутри Star Typing остальное и так рядом, а «На телефон» есть у программы. */}
      {isEmbedded() ? null : (
        <Card>
          <Button title={starText(lang, 'apps')} onPress={() => setSheet('apps')} />
          <Button title={starText(lang, 'share_title')} kind="secondary" onPress={() => setSheet('share')} />
          <StarSheets sheet={sheet} onClose={() => setSheet(null)} />
        </Card>
      )}

      <OfflineCard />

      <CoursesCard />

      <LanguageSelectorCard />
      <UiLanguageSelectorCard />

      <FontScaleSection />

      <Card>
        <SkinSection hint="Цвета и форма приложения — те же скины, что в Star Typing. Нажмите на плитку, чтобы сразу перекрасить приложение. Выбор сохраняется на этом устройстве." />
      </Card>

      <Card>
        <Text style={s.h}>Связь</Text>
        <Text style={s.text}>
          Сервер {API_URL}:{' '}
          <Text style={{ color: server === 'online' ? STATUS_COLORS.mastered : STATUS_COLORS.needs_review }}>
            {server === 'checking' ? 'проверяем…' : server === 'online' ? 'на связи' : 'недоступен'}
          </Text>
        </Text>
        <Text style={s.text}>
          Распознавание речи Vosk:{' '}
          <Text style={{ color: asr?.ok ? STATUS_COLORS.mastered : STATUS_COLORS.needs_review }}>
            {asr ? (asr.ok ? 'готово' : `недоступно${asr.reason ? ` (${asr.reason})` : ''}`) : '—'}
          </Text>
        </Text>
        <Button small kind="secondary" title="↻ Проверить связь" onPress={() => void checkConnection()} />
      </Card>

      <Card>
        <Text style={s.h}>Цвета дорожки</Text>
        {(['not_started', 'in_progress', 'mastered', 'needs_review'] as NodeStatus[]).map((st) => (
          <View key={st} style={s.legend}>
            <View style={[s.dot, { backgroundColor: STATUS_COLORS[st] }]} />
            <Text style={s.text}>
              {STATUS_LABELS[st]}
              {st === 'mastered' ? ' — всё изучено и произношение ≥ 80' : ''}
              {st === 'needs_review' ? ' — произношение < 80 или пора повторить' : ''}
            </Text>
          </View>
        ))}
      </Card>

      {pilot ? (
        <Button title="Выйти" kind="secondary" onPress={() => void signOut()} />
      ) : demo ? (
        <Button title="Выйти из демо и войти" kind="secondary" onPress={() => setDemo(false)} />
      ) : null}
    </PathScaffold>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    h: { color: colors.text, fontSize: 18, fontWeight: '700' },
    text: { color: colors.text, fontSize: 15 },
    muted: { color: colors.muted, fontSize: 14 },
    legend: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    dot: { width: 14, height: 14, borderRadius: 7 },
  });
