/**
 * Озвучка книги: серверный естественный голос (/api/tts + expo-audio), при ошибке —
 * системный синтез (expo-speech / speechSynthesis). Чтение идёт по абзацам,
 * чтобы подсвечивать абзац, который сейчас звучит. Есть пауза/продолжить/стоп и скорость.
 */
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';

import { API_URL } from '../api/client';
import { splitForSpeech } from './bookText';

export type TtsParagraph = { n: number; text: string };

const NATURAL_VOICE: Record<string, string> = {
  en: 'en-US-AriaNeural',
  de: 'de-DE-KatjaNeural',
  es: 'es-ES-ElviraNeural',
  fr: 'fr-FR-DeniseNeural',
  it: 'it-IT-ElsaNeural',
  ru: 'ru-RU-SvetlanaNeural',
};

export const localeOf = (lang: string) =>
  ({ en: 'en-US', de: 'de-DE', fr: 'fr-FR', es: 'es-ES', it: 'it-IT', ru: 'ru-RU' }[lang.toLowerCase()] ?? 'en-US');

export type PlayOptions = {
  /**
   * Динамическая граница: включительный номер последнего абзаца (или null — без границы).
   * Проверяется перед каждым куском, поэтому границу можно менять прямо во время чтения.
   */
  getEnd?: () => number | null;
};

export const TTS_RATES = [0.75, 1.0, 1.25] as const;

export function useBookTts(lang: string) {
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const [rate, setRateState] = useState<number>(1.0);
  const run = useRef(0);
  const player = useRef<AudioPlayer | null>(null);
  const resumeWaiters = useRef<Array<() => void>>([]);
  const pausedRef = useRef(false);
  const rateRef = useRef(1.0);
  const naturalBroken = useRef(false);

  const dropPlayer = useCallback(() => {
    if (player.current) {
      try {
        player.current.pause();
        player.current.remove();
      } catch {
        /* ignore */
      }
      player.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    run.current += 1;
    dropPlayer();
    void Speech.stop();
    pausedRef.current = false;
    resumeWaiters.current.splice(0).forEach((r) => r());
    setPaused(false);
    setSpeaking(false);
    setActive(null);
  }, [dropPlayer]);

  useEffect(() => () => stop(), [stop]);

  const waitIfPaused = () =>
    new Promise<void>((resolve) => {
      if (!pausedRef.current) resolve();
      else resumeWaiters.current.push(resolve);
    });

  const pause = useCallback(() => {
    if (pausedRef.current) return;
    pausedRef.current = true;
    setPaused(true);
    try {
      player.current?.pause();
    } catch {
      /* ignore */
    }
    void Speech.pause().catch(() => undefined);
  }, []);

  const resume = useCallback(() => {
    if (!pausedRef.current) return;
    pausedRef.current = false;
    setPaused(false);
    try {
      player.current?.play();
    } catch {
      /* ignore */
    }
    void Speech.resume().catch(() => undefined);
    resumeWaiters.current.splice(0).forEach((r) => r());
  }, []);

  const speakNatural = (chunk: string, myRun: number) =>
    new Promise<void>((resolve, reject) => {
      const voice = NATURAL_VOICE[lang.toLowerCase()] ?? NATURAL_VOICE.en;
      const url =
        API_URL + '/api/tts?text=' + encodeURIComponent(chunk.slice(0, 1000)) +
        '&voice=' + encodeURIComponent(voice) + '&rate=' + encodeURIComponent(rateRef.current.toFixed(2));
      fetch(url)
        .then((resp) => {
          if (!resp.ok) throw new Error('TTS ' + resp.status);
          if (run.current !== myRun) return resolve();
          const p = createAudioPlayer({ uri: url });
          player.current = p;
          const sub = p.addListener('playbackStatusUpdate', (st) => {
            if (run.current !== myRun) {
              sub.remove();
              if (player.current === p) player.current = null;
              try { p.remove(); } catch { /* ignore */ }
              resolve();
            } else if (st.didJustFinish) {
              sub.remove();
              if (player.current === p) player.current = null;
              try { p.remove(); } catch { /* ignore */ }
              resolve();
            }
          });
          if (!pausedRef.current) p.play();
        })
        .catch(reject);
    });

  const speakFallback = (chunk: string, myRun: number) =>
    new Promise<void>((resolve) => {
      Speech.speak(chunk, {
        language: localeOf(lang),
        rate: rateRef.current,
        onDone: () => resolve(),
        onStopped: () => resolve(),
        onError: () => resolve(),
      });
      void myRun;
    });

  /** Прочитать список абзацев по очереди. */
  const play = useCallback(
    async (paragraphs: TtsParagraph[], opts?: PlayOptions) => {
      if (!paragraphs.length) return;
      stop();
      const myRun = run.current;
      setSpeaking(true);
      try {
        await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true, shouldPlayInBackground: false });
      } catch {
        /* ignore */
      }
      const pastEnd = (para: TtsParagraph) => {
        const end = opts?.getEnd?.();
        return end != null && para.n > end;
      };
      for (const para of paragraphs) {
        if (run.current !== myRun) return;
        await waitIfPaused();
        if (run.current !== myRun) return;
        if (pastEnd(para)) break;
        setActive(para.n);
        for (const chunk of splitForSpeech(para.text)) {
          if (run.current !== myRun) return;
          if (pastEnd(para)) break;
          await waitIfPaused();
          if (run.current !== myRun) return;
          if (!naturalBroken.current) {
            try {
              await speakNatural(chunk, myRun);
              continue;
            } catch {
              naturalBroken.current = true;
              dropPlayer();
            }
          }
          await speakFallback(chunk, myRun);
        }
      }
      if (run.current === myRun) {
        setSpeaking(false);
        setActive(null);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang, stop, dropPlayer],
  );

  const setRate = useCallback((r: number) => {
    rateRef.current = r;
    setRateState(r);
  }, []);

  return { speaking, paused, active, rate, setRate, play, pause, resume, stop };
}

/** Озвучить одно слово (карточка перевода). */
export function speakWord(word: string, lang = 'en') {
  void Speech.stop();
  Speech.speak(word, { language: localeOf(lang), rate: 0.9 });
}
