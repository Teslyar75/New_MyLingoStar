/** «Занятия без сети»: скачать уровень целиком, сколько занято, сколько ответов ждёт связи. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { usesHostSession } from '../api/client';
import { useAppState } from '../context/AppStateContext';
import { useStudyLanguage } from '../curriculum/languageStore';
import { Text } from '../i18n/T';
import { colors, useSkinStyles } from '../theme';
import { Button, Card, Chip, ProgressBar } from '../ui/kit';
import { copySize } from './cache';
import { forgetDownloads, keepLevel } from './download';
import { useOffline } from './net';
import { useWaiting } from './useWaiting';

export function OfflineCard() {
  const s = useSkinStyles(makeStyles);
  const { level } = useAppState();
  const { lang } = useStudyLanguage();
  const offline = useOffline();
  const waiting = useWaiting();
  const [chosen, setChosen] = useState(level);
  const [size, setSize] = useState(0);
  const [step, setStep] = useState<{ done: number; total: number } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const stopped = useRef(false);

  const measure = useCallback(() => void copySize().then(setSize), []);
  useEffect(() => {
    measure();
    return () => {
      stopped.current = true;
    };
  }, [measure]);
  useEffect(() => setChosen(lang.cefrLevels.includes(level) ? level : lang.cefrLevels[0]), [lang, level]);

  const download = async () => {
    stopped.current = false;
    setNote(null);
    setStep({ done: 0, total: 0 });
    const ok = await keepLevel(chosen, lang.code, (done, total) => setStep({ done, total }), () => stopped.current).catch(() => false);
    setStep(null);
    setNote(ok ? 'Уровень скачан: им можно заниматься без сети.' : stopped.current ? 'Остановлено. Скачанное сохранилось.' : 'Скачалось не всё: проверьте связь и нажмите ещё раз.');
    measure();
  };

  if (usesHostSession()) return null;                  // внутри программы и сайта сервер и так рядом
  return (
    <Card>
      <Text style={s.h}>📴 Занятия без сети</Text>
      <Text style={s.muted}>Открытые уроки и задания сохраняются сами. Перед дорогой можно скачать весь уровень. Проверка произношения и книги без связи не работают.</Text>
      {step ? (
        <>
          <Text style={s.text}>{'Скачано карточек: '}{step.done + ' / ' + (step.total || '…')}</Text>
          <ProgressBar pct={step.total ? (100 * step.done) / step.total : 0} />
          <Button small kind="secondary" title="Остановить" onPress={() => { stopped.current = true; }} />
        </>
      ) : (
        <>
          <View style={s.row}>
            {lang.cefrLevels.map((l) => (
              <Chip key={l} label={l} active={chosen === l} onPress={() => setChosen(l)} />
            ))}
          </View>
          <Button title={'⬇ Скачать уровень ' + chosen} disabled={offline} onPress={() => void download()} />
        </>
      )}
      {note ? <Text style={s.text}>{note}</Text> : null}
      {waiting ? <Text style={s.text}>{'Ответов ждут связи: '}{String(waiting)}</Text> : null}
      <View style={s.row}>
        <Text style={s.muted}>{'Занято: '}{(size / 1_000_000).toFixed(1) + ' MB'}</Text>
        {ask ? (
          <>
            <Button small kind="danger" title="Да, удалить" onPress={() => void forgetDownloads().then(() => { setAsk(false); setNote(null); measure(); })} />
            <Button small kind="secondary" title="Отмена" onPress={() => setAsk(false)} />
          </>
        ) : size > 0 && !step ? (
          <Button small kind="secondary" title="Удалить скачанное" onPress={() => setAsk(true)} />
        ) : null}
      </View>
    </Card>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    h: { color: colors.text, fontSize: 18, fontWeight: '700' },
    text: { color: colors.text, fontSize: 15, marginVertical: 4 },
    muted: { color: colors.muted, fontSize: 14 },
    row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginVertical: 8 },
  });
