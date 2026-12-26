import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import * as Speech from 'expo-speech';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../i18n/T';

import {
  asrCheck,
  asrStatus,
  practiceAttempt,
  warehouseQuality,
  type AsrResult,
  type AsrStatus,
  type AsrUpload,
} from '../api/client';
import { isNetworkError } from '../offline/cache';
import { setOnline, useOffline } from '../offline/net';
import { colors, shape, gap, type as font, useSkinStyles } from '../theme';
import { kvGet, kvSet } from '../storage/kv';

export type PracticeSentence = { en: string; ru?: string };

type Mode = 'word' | 'reading' | 'translation' | 'audio';
type Phase = 'idle' | 'recording' | 'checking';

type Props = {
  word: string;
  wordId: number;
  translation?: string;
  sentences: PracticeSentence[];
  /** Задание из «Плана»: сюда пишутся качественные повторения. */
  taskId?: number | null;
  /** Слово задания, если в сканере открыта другая карточка. */
  practiceWordId?: number | null;
  /** Ключ пункта задания: слово или глагол/урок без словарного id. */
  practiceItemKey?: string | null;
  /** Ключи примеров задания по порядку — чтобы качество шло в нужный слот. */
  practiceSentenceKeys?: string[];
  /** Склад начинает сразу с русского предложения и перевода по памяти. */
  initialMode?: Mode;
  /** Язык образца: книга может быть не только английской. */
  language?: string;
  /** Код изучаемого языка ('en', 'de', 'es', 'fr', 'it') для проверки поддержки Vosk ASR. */
  studyLang?: string;
  /** Чтение книги проверяем, но в слоты склада и задания ничего не пишем. */
  reportQuality?: boolean;
  /** Колбэк для экранов с собственным счётчиком качественных повторений. */
  onResult?: (score: number) => void;
  /** Срез: ни образца, ни перевода, ни других режимов. */
  exam?: boolean;
  /** Микрофон включён, ученик начинает говорить: с этого мига идёт время чтения. */
  onRecord?: () => void;
};

const NO_NET = 'Без сети произношение не проверить. Слушайте образец и повторяйте.';

const MODES: Array<{ id: Mode; label: string }> = [
  { id: 'word', label: 'Слово' },
  { id: 'reading', label: 'Чтение' },
  { id: 'translation', label: 'Перевод' },
  { id: 'audio', label: 'Аудио' },
];

/** Качественное произношение: порог слота качества на складе. */
const QUALITY_SCORE = 85;
/** Пауза, чтобы увидеть оценку перед следующим предложением. */
const NEXT_DELAY_MS = 1200;

/** «Скрыть оригинал (по переводу)» — общее для всех карточек, хранится в localStorage / kv. */
const REVERSE_KEY = 'st_pron_reverse_mode';
let reverseModeValue = (() => {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage?.getItem(REVERSE_KEY) === '1';
  } catch {
    return false;
  }
})();
let reverseLoaded = Platform.OS === 'web';
const reverseListeners = new Set<(v: boolean) => void>();
function publishReverse(v: boolean) {
  reverseModeValue = v;
  reverseListeners.forEach((fn) => fn(v));
}
function setReverseMode(v: boolean) {
  publishReverse(v);
  if (Platform.OS === 'web') {
    try {
      (globalThis as { localStorage?: Storage }).localStorage?.setItem(REVERSE_KEY, v ? '1' : '0');
      return;
    } catch {
      /* kv */
    }
  }
  void kvSet(REVERSE_KEY, v ? '1' : '0');
}
function useReverseMode(): boolean {
  const [v, setV] = useState(reverseModeValue);
  useEffect(() => {
    reverseListeners.add(setV);
    setV(reverseModeValue);
    if (!reverseLoaded) {
      reverseLoaded = true;
      void kvGet(REVERSE_KEY).then((raw) => {
        if (raw != null) publishReverse(raw === '1');
      });
    }
    return () => {
      reverseListeners.delete(setV);
    };
  }, []);
  return v;
}

/** Речевая проверка в одну карточку: слово, чтение, перевод с русского или повтор за образцом. */
export function PronunciationCheck({
  word,
  wordId,
  translation = '',
  sentences,
  taskId,
  practiceWordId,
  practiceItemKey = null,
  practiceSentenceKeys = [],
  initialMode = 'word',
  language = 'en-US',
  studyLang = 'en',
  exam = false,
  reportQuality = true,
  onResult,
  onRecord,
}: Props) {
  const styles = useSkinStyles(makeStyles);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [sentenceIndex, setSentenceIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>('idle');
  const [level, setLevel] = useState(0);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [asr, setAsr] = useState<AsrStatus | null>(null);
  const noNet = useOffline();
  const [result, setResult] = useState<AsrResult | null>(null);
  const [hint, setHint] = useState(false);
  const slotHeightRef = useRef<number | null>(null);
  const reverseMode = useReverseMode();
  const hintReleaseRef = useRef<(() => void) | null>(null);
  /** Показать перевод, пока кнопка удерживается. На вебе держим до настоящего отпускания
   * (window pointerup/mouseup/touchend/pointercancel/blur): onPressOut на react-native-web
   * срабатывает и при уходе указателя, и при сдвиге кнопки. */
  const startHint = () => {
    setHint(true);
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    // onPointerDown и onPressIn приходят оба: повторный вызов во время удержания ничего не делает.
    if (hintReleaseRef.current) return;
    const events = ['pointerup', 'mouseup', 'touchend', 'pointercancel', 'touchcancel'];
    const release = () => {
      for (const ev of events) window.removeEventListener(ev, release, true);
      hintReleaseRef.current = null;
      setHint(false);
    };
    hintReleaseRef.current = release;
    // Слушатели вешаем после текущего события нажатия, чтобы оно само не закрыло подсказку.
    setTimeout(() => {
      if (hintReleaseRef.current !== release) return;
      for (const ev of events) window.addEventListener(ev, release, true);
    }, 0);
  };
  useEffect(() => () => hintReleaseRef.current?.(), []);
  const [taskProgress, setTaskProgress] = useState<string | null>(null);
  const [quality, setQuality] = useState<string | null>(null);

  const recorder = useAudioRecorder({
    ...RecordingPresets.LOW_QUALITY,
    extension: '.m4a',
    sampleRate: 16000,
    numberOfChannels: 1,
    bitRate: 64000,
    isMeteringEnabled: true,
  });
  const recorderState = useAudioRecorderState(recorder, 200);

  const webStop = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const frame = useRef<number | null>(null);
  const mounted = useRef(true);

  const clearAdvance = () => {
    if (advanceTimer.current) {
      clearTimeout(advanceTimer.current);
      advanceTimer.current = null;
    }
  };

  const readings = useMemo(
    () => sentences.filter((s) => s.en).slice(0, 5),
    [sentences],
  );
  const pairs = useMemo(
    () => sentences.filter((s) => s.en && s.ru).slice(0, 5),
    [sentences],
  );
  const current = useMemo<PracticeSentence>(() => {
    const fallback = { en: word, ru: translation };
    if (mode === 'word' || mode === 'audio') return fallback;
    if (mode === 'translation') {
      return pairs.length ? pairs[sentenceIndex % pairs.length] : fallback;
    }
    return readings.length ? readings[sentenceIndex % readings.length] : fallback;
  }, [mode, word, translation, pairs, readings, sentenceIndex]);

  const asrMode = mode === 'word' || mode === 'audio' ? 'word' : 'sentence';
  const expected = current.en || word;
  const canSwitchSentence =
    (mode === 'reading' && readings.length > 1) ||
    (mode === 'translation' && pairs.length > 1);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      webStop.current?.();
      if (timer.current) clearTimeout(timer.current);
      clearAdvance();
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    setAsr(null);
    void asrStatus(studyLang)
      .then((data) => { if (alive) setAsr(data); })
      .catch(() => { if (alive) setAsr({ ok: false, reason: 'сервер недоступен' }); });
    return () => {
      alive = false;
    };
  }, [studyLang, noNet]);

  useEffect(() => {
    clearAdvance();
    setResult(null);
    setError(null);
    setStatus('');
    setHint(false);
    setLevel(0);
  }, [mode, sentenceIndex]);

  /** В аудио-режиме образец звучит сразу — как на складе в десктопе. */
  useEffect(() => {
    if (mode === 'audio' && expected) {
      void Speech.speak(expected, { language, rate: 0.85 });
    }
  }, [mode, expected, language]);

  const say = () => {
    if (expected) void Speech.speak(expected, { language, rate: 0.85 });
  };

  /** Группа слота качества: A слово, B чтение, C перевод, D аудио. */
  const recordAttempt = async (score: number, si: number) => {
    if (!reportQuality) return;
    const target = practiceWordId ?? wordId;
    const group = mode === 'word' ? 'A' : mode === 'reading' ? 'B' : mode === 'translation' ? 'C' : 'D';

    if (taskId) {
      const pool = mode === 'translation' ? pairs.length : readings.length;
      const keyIndex = asrMode === 'sentence' && pool > 0 ? si % pool : -1;
      const itemKey = keyIndex >= 0 ? practiceSentenceKeys[keyIndex] : practiceItemKey;
      try {
        const r = await practiceAttempt(taskId, target, score, {
          itemKey,
          wordId: target,
          sentenceIndex: keyIndex >= 0 ? keyIndex : undefined,
        });
        setTaskProgress(
          `${r.task.done_items}/${r.task.total_items} пунктов${r.counted ? ' · зачтено' : ` · нужно ${r.need}%`}`,
        );
      } catch {
        setTaskProgress('не удалось обновить задание');
      }
    }
    if (studyLang !== 'en') return; // склад качества — только английский словарь
    try {
      const q = await warehouseQuality({ wordId: target, group, score, si });
      setQuality(`${q.filled}/${q.goal}${q.complete ? ' · отработано' : ''}`);
    } catch {
      // У слова может не быть карточки на складе — задание при этом уже учтено.
      setQuality(null);
    }
  };

  const finish = async (file: AsrUpload) => {
    setPhase('checking');
    setStatus('Распознаю речь…');
    try {
      const data = await asrCheck({
        file,
        mode: asrMode,
        expected,
        targetWord: asrMode === 'sentence' && reportQuality ? word : undefined,
        wordId: studyLang === 'en' ? wordId : 0,
        lang: studyLang,
      });
      if (!mounted.current) return;
      setResult(data);
      setStatus('');
      setError(data.error ? 'Слова не распознаны — попробуйте ещё раз чуть громче.' : null);
      if (!data.error && typeof data.score === 'number') onResult?.(data.score);
      if (!data.error && data.score > 0) void recordAttempt(data.score, sentenceIndex);
      if (!data.error && data.score >= QUALITY_SCORE && canSwitchSentence) {
        setStatus('Качественно — следующее предложение…');
        clearAdvance();
        advanceTimer.current = setTimeout(() => {
          if (!mounted.current) return;
          advanceTimer.current = null;
          setSentenceIndex((i) => i + 1);
        }, NEXT_DELAY_MS);
      }
    } catch (e) {
      if (!mounted.current) return;
      const detail = e instanceof Error ? e.message : String(e);
      if (isNetworkError(e)) setOnline(false);
      setError(
        isNetworkError(e) ? NO_NET : detail.includes('ffmpeg')
          ? 'Не удалось подготовить запись. Попробуйте ещё раз.'
          : `Проверка не удалась: ${detail.slice(0, 120)}`,
      );
      setStatus('');
    } finally {
      if (mounted.current) setPhase('idle');
    }
  };

  /** Web: MediaRecorder + живой уровень + стоп по паузе, как в веб-клиенте. */
  const recordWeb = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    const Ctx = window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    const mute = ctx.createGain();
    mute.gain.value = 0;
    source.connect(analyser);
    analyser.connect(mute);
    mute.connect(ctx.destination);

    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : '';
    const media = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    media.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };

    let done: () => void = () => undefined;
    const finished = new Promise<void>((resolve) => { done = resolve; });
    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      try { media.stop(); } catch { /* already stopped */ }
    };
    media.onstop = () => done();
    webStop.current = stop;

    const startedAt = performance.now();
    let speaking = false;
    let lastLoud = 0;
    const samples = new Uint8Array(analyser.fftSize);
    const tick = () => {
      if (stopped) return;
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (let i = 0; i < samples.length; i++) {
        const v = (samples[i] ?? 128) / 128 - 1;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / samples.length);
      setLevel(Math.min(1, Math.max(0, (Math.log10(Math.max(rms, 0.00001)) + 2.7) / 2.2)));
      const now = performance.now();
      if (rms >= 0.01) { speaking = true; lastLoud = now; }
      if (
        now - startedAt >= 15000 ||
        (speaking && now - startedAt >= 2000 && now - lastLoud >= 1200)
      ) stop();
      frame.current = requestAnimationFrame(tick);
    };

    media.start();
    frame.current = requestAnimationFrame(tick);
    await finished;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    webStop.current = null;
    stream.getTracks().forEach((track) => track.stop());
    await ctx.close().catch(() => undefined);
    return new Blob(chunks, { type: mimeType || 'audio/webm' });
  };

  const stopNative = async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (recorder.isRecording) await recorder.stop();
    const uri = recorder.uri;
    if (!uri) {
      setPhase('idle');
      setError('Запись не сохранилась. Попробуйте ещё раз.');
      return;
    }
    await finish({ uri, name: 'utterance.m4a', type: 'audio/mp4' });
  };

  const stop = () => {
    if (Platform.OS === 'web') webStop.current?.();
    else void stopNative();
  };

  const start = async () => {
    clearAdvance();
    setError(null);
    setResult(null);
    setLevel(0);
    if (studyLang !== 'en' && asr && !asr.ok && asr.reason !== 'сервер недоступен') {
      setError('На сервере пока нет модели речи для этого языка. Можно слушать озвучку и повторять фразу самостоятельно.');
      return;
    }
    if (noNet || asr?.reason === 'сервер недоступен') {
      setError(NO_NET);
      return;
    }
    if (!asr?.ok) {
      setError('Распознавание недоступно: ' + (asr?.reason ?? 'проверьте сервер') + '.');
      return;
    }
    setPhase('recording');
    onRecord?.();
    setStatus('Говорите — запись остановится сама после паузы.');
    try {
      if (Platform.OS === 'web') {
        const blob = await recordWeb();
        await finish(blob);
      } else {
        const permission = await requestRecordingPermissionsAsync();
        if (!permission.granted) throw new Error('Разрешение на микрофон не дано');
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        recorder.record();
        timer.current = setTimeout(() => void stopNative(), 15000);
      }
    } catch (e) {
      setPhase('idle');
      setStatus('');
      setError(e instanceof Error ? e.message : 'Не удалось включить микрофон.');
    }
  };

  const missed = (result?.marks ?? []).filter((mark) => !mark.ok).map((mark) => mark.word);
  const onPress = () => {
    if (phase === 'checking') return;
    if (phase === 'recording') stop();
    else void start();
  };
  const buttonText = phase === 'recording' ? '■ СТОП' : phase === 'checking' ? '◌ ПРОВЕРЯЮ' : '🎤 ПРОИЗНЕСИ';
  const dbLevel = recorderState.metering ?? -120;
  const fill = Platform.OS === 'web' ? level : Math.min(1, Math.max(0, (dbLevel + 60) / 45));

  /** Видимое задание: в переводе — русское, произносить нужно по памяти по-английски. */
  const prompt = mode === 'translation'
    ? (current.ru || 'У этого предложения нет перевода')
    : mode === 'reading'
      ? current.en
      : mode === 'audio'
        ? '👂 Прослушайте и повторите'
        : word;
  const reveal = mode === 'translation'
    ? current.en
    : mode === 'reading'
      ? (current.ru || translation || 'перевода нет')
      : mode === 'audio'
        ? `${word}${translation ? ` — ${translation}` : ''}`
        : (translation || 'перевода нет');
  // Что показывать в слоте: обычно оригинал, в режиме «Скрыть оригинал» — перевод; удержание меняет местами.
  const originalText = mode === 'audio' ? word : prompt;
  const translationText = reveal;
  const hasTranslation = mode === 'reading' || mode === 'translation' ? !!(current.ru || translation) : !!translation;
  const reverse = reverseMode && hasTranslation && !exam;
  const idleText = reverse ? (mode === 'audio' ? translation : translationText) : prompt;
  const heldText = reverse ? originalText : reveal;
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Проверка произношения</Text>
      {exam ? null : <View style={styles.modes}>
        {MODES.map((item) => (
          <Pressable
            key={item.id}
            style={[styles.mode, mode === item.id && styles.modeActive]}
            onPress={() => setMode(item.id)}
          >
            <Text style={[styles.modeText, mode === item.id && styles.modeTextActive]}>
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>}

      {/* Фраза — на всю ширину карточки; кнопки-действия отдельной строкой ниже. */}
      <View style={styles.promptBlock}>
        <View style={styles.promptText}>
          <Text style={styles.promptLabel}>
            {mode === 'translation' ? (studyLang === 'en' ? 'ПЕРЕВЕДИТЕ НА АНГЛИЙСКИЙ' : 'ПЕРЕВЕДИТЕ НА ИЗУЧАЕМЫЙ ЯЗЫК') : 'ПРОИЗНЕСИТЕ'}
          </Text>
          {/* Оба текста лежат в одной ячейке: высота слота = большему из них, поэтому при
              удержании «💡 ПЕРЕВОД» / «💡 ОРИГИНАЛ» ничего не сдвигается и текст не обрезается.
              Невидимый текст скрыт через opacity. */}
          <View style={styles.promptSlot}>
            <Text
              scaleKind="text"
              style={[styles.expected, styles.slotCell, hint && styles.slotHidden]}
              accessibilityElementsHidden={hint}
            >
              {idleText}
            </Text>
            <Text
              scaleKind="text"
              style={[styles.expected, styles.revealInline, styles.slotCell, !hint && styles.slotHidden, Platform.OS !== 'web' && !hint ? styles.slotAbs : null]}
              accessibilityElementsHidden={!hint}
            >
              {heldText}
            </Text>
          </View>
        </View>
        {exam ? null : <View style={styles.promptActions}>
          <Pressable
            style={[styles.revealButton, hint && styles.revealButtonActive]}
            onPressIn={startHint}
            onPressOut={Platform.OS === 'web' ? undefined : () => setHint(false)}
            onTouchCancel={Platform.OS === 'web' ? undefined : () => setHint(false)}
            {...(Platform.OS === 'web' ? ({ onPointerDown: startHint } as object) : null)}
          >
            <Text style={[styles.revealButtonText, hint && styles.revealButtonTextActive]}>
              {reverse ? '💡 ОРИГИНАЛ' : '💡 ПЕРЕВОД'}
            </Text>
          </Pressable>
          {mode !== 'translation' ? (
            <Pressable style={styles.sampleButton} onPress={say}>
              <Text style={styles.link}>{mode === 'audio' ? '🔊 Ещё раз' : '🔊 Образец'}</Text>
            </Pressable>
          ) : null}
        </View>}
        {hasTranslation && !exam ? (
          <Pressable
            style={styles.reverseRow}
            onPress={() => setReverseMode(!reverseMode)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: reverseMode }}
          >
            <View style={[styles.checkbox, reverseMode && styles.checkboxOn]}>
              {reverseMode ? <Text style={styles.checkboxMark}>✓</Text> : null}
            </View>
            <Text style={styles.reverseLabel}>Скрыть оригинал (по переводу)</Text>
          </Pressable>
        ) : null}
      </View>

      {canSwitchSentence ? (
      <>
      <View style={styles.links}>
        {canSwitchSentence ? (
          <Pressable onPress={() => setSentenceIndex((i) => i + 1)}>
            <Text style={styles.link}>Другое →</Text>
          </Pressable>
        ) : null}
      </View>
      </>
      ) : null}

      <Pressable style={[styles.mic, phase === 'recording' && styles.micActive]} onPress={onPress}>
        <Text style={styles.micText}>{buttonText}</Text>
      </Pressable>
      <View style={styles.levelTrack}>
        <View style={[styles.levelFill, { width: `${Math.round(fill * 100)}%` }]} />
      </View>
      {status ? <Text style={styles.muted}>{status}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {taskProgress ? <Text style={styles.muted}>Задание: {taskProgress}</Text> : null}
      {quality ? <Text style={styles.muted}>Склад: {quality}</Text> : null}

      {result ? (
        <View style={styles.result}>
          <View style={styles.resultHead}>
            <Text style={[styles.score, result.passed ? styles.scoreOk : styles.scoreBad]}>
              {result.score}%
            </Text>
            <Text style={styles.verdict}>
              {result.verdict ?? (result.passed ? 'ЗАЧТЕНО' : 'ЕЩЁ РАЗ')}
            </Text>
          </View>
          <Text style={styles.muted}>Распознано: «{result.transcript || '—'}»</Text>
          {missed.length ? <Text style={styles.muted}>Не расслышано: {missed.join(', ')}</Text> : null}
          {result.xp ? <Text style={styles.xp}>+{result.xp} XP</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderRadius: shape.card,
    marginBottom: gap.medium,
    padding: gap.medium,
  },
  title: { color: colors.text, fontSize: font.heading, fontWeight: '700' },
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: gap.small, marginTop: gap.medium },
  mode: {
    backgroundColor: colors.cardAlt,
    borderRadius: shape.card,
    minWidth: 72,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  modeActive: { backgroundColor: colors.accent },
  modeText: { color: colors.muted, fontSize: font.caption, fontWeight: '700' },
  modeTextActive: { color: colors.onAccent },
  promptBlock: { width: '100%', marginTop: gap.medium, gap: gap.small },
  promptActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: gap.small },
  sampleButton: { paddingHorizontal: 10, paddingVertical: 10, borderRadius: shape.button },
  revealButton: {
    backgroundColor: colors.cardAlt,
    borderColor: colors.line,
    borderRadius: shape.button,
    borderWidth: shape.border,
    minWidth: 96,
    paddingHorizontal: 10,
    paddingVertical: 10,
    alignItems: 'center',
    ...(Platform.OS === 'web' ? ({ userSelect: 'none', cursor: 'pointer' } as object) : null),
  },
  revealButtonActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  revealButtonText: { color: colors.muted, fontSize: font.caption, fontWeight: '700' },
  revealButtonTextActive: { color: colors.onAccent },
  promptText: { width: '100%' },
  promptLabel: { color: colors.muted, fontSize: font.caption, fontWeight: '700', letterSpacing: 1 },
  expected: { color: colors.text, fontSize: font.heading, lineHeight: 30, marginTop: 4 },
  promptSlot: { width: '100%', ...(Platform.OS === 'web' ? ({ display: 'grid' } as object) : null) },
  slotCell: Platform.OS === 'web' ? ({ gridArea: '1 / 1' } as object) : {},
  slotHidden: { opacity: 0 },
  slotAbs: { position: 'absolute', left: 0, right: 0, top: 0 },
  reverseRow: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingVertical: 4 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: colors.accent },
  checkboxMark: { color: colors.onAccent, fontSize: 14, fontWeight: '900', lineHeight: 16 },
  reverseLabel: { color: colors.text, fontSize: font.caption, flexShrink: 1 },
  revealInline: { color: colors.accent },
  revealText: { color: colors.accent, fontSize: font.body, lineHeight: 24, marginTop: 4 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: gap.medium, marginTop: gap.small },
  link: { color: colors.accent, fontSize: font.caption },
  mic: {
    backgroundColor: colors.accent,
    borderRadius: shape.card,
    marginTop: gap.medium,
    paddingVertical: 15,
    alignItems: 'center',
  },
  micActive: { backgroundColor: colors.danger },
  micText: { color: colors.onAccent, fontSize: font.body, fontWeight: '700' },
  levelTrack: {
    backgroundColor: colors.bg,
    borderRadius: shape.button,
    height: 8,
    marginTop: gap.medium,
    overflow: 'hidden',
  },
  levelFill: { backgroundColor: colors.accent, height: 8, borderRadius: shape.button },
  muted: { color: colors.muted, fontSize: font.caption, lineHeight: 20, marginTop: gap.small },
  error: { color: colors.danger, fontSize: font.caption, lineHeight: 20, marginTop: gap.small },
  result: {
    backgroundColor: colors.cardAlt,
    borderRadius: shape.card,
    marginTop: gap.medium,
    padding: gap.medium,
  },
  resultHead: { flexDirection: 'row', alignItems: 'center', gap: gap.medium },
  score: { fontSize: 34, fontWeight: '700' },
  scoreOk: { color: colors.accent },
  scoreBad: { color: colors.warning },
  verdict: { color: colors.text, fontSize: font.body, fontWeight: '700' },
  xp: { color: colors.warning, fontSize: font.caption, fontWeight: '700', marginTop: gap.small },
});
