/**
 * Распознавание речи внутри браузера — для сервера без своей модели (версии на Go).
 * Та же модель Vosk, что у сайта: /models/vosk-model-small-en-us.tar.gz. Оценку ставит сервер.
 */
import type { Model } from 'vosk-browser';

const RATE = 16000;
const MODEL_PATH = '/models/vosk-model-small-en-us.tar.gz';
const LOAD_MS = 60_000;
const FINAL_MS = 30_000;

let model: Promise<Model> | null = null;

function within<T>(work: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** Модель пока одна — английская. Страница сайта вместо файла моделью не считается. */
export async function browserAsrReady(lang: string): Promise<boolean> {
  if (lang !== 'en' || typeof Worker === 'undefined') return false;
  try {
    const r = await fetch(MODEL_PATH, { method: 'HEAD' });
    return r.ok && !/text\/html/i.test(r.headers.get('content-type') ?? '');
  } catch {
    return false;
  }
}

function getModel(): Promise<Model> {
  model ??= within(
    import('vosk-browser').then((vosk) => vosk.createModel(new URL(MODEL_PATH, window.location.origin).href)),
    LOAD_MS,
    'модель речи не загрузилась',
  ).catch((e: unknown) => {
    model = null;
    throw e;
  });
  return model;
}

/** Запись → моно 16 кГц, как ждёт Vosk. */
async function toSamples(file: Blob): Promise<Float32Array> {
  const probe = new OfflineAudioContext(1, 1, RATE);
  const audio = await probe.decodeAudioData(await file.arrayBuffer());
  const ctx = new OfflineAudioContext(1, Math.max(1, Math.ceil(audio.duration * RATE)), RATE);
  const source = ctx.createBufferSource();
  source.buffer = audio;
  source.connect(ctx.destination);
  source.start();
  return (await ctx.startRendering()).getChannelData(0);
}

export async function recognizeInBrowser(file: Blob): Promise<string[]> {
  const [samples, m] = await Promise.all([toSamples(file), getModel()]);
  const recognizer = new m.KaldiRecognizer(RATE);
  try {
    const parts: string[] = [];
    // Фраза с паузами приходит кусками; последний кусок — ответ на retrieveFinalResult.
    const pieces = Math.ceil(samples.length / RATE);
    const done = new Promise<void>((resolve) => {
      let asked = false;
      recognizer.on('result', (message) => {
        const text = 'result' in message && typeof message.result === 'object' && 'text' in message.result ? message.result.text.trim() : '';
        if (text) parts.push(text);
        if (asked) resolve();
      });
      let answered = 0;
      const next = () => {
        answered += 1;
        if (answered < pieces) return;
        asked = true;
        recognizer.retrieveFinalResult();
      };
      recognizer.on('partialresult', next);
      recognizer.on('result', () => { if (!asked) next(); });
    });
    for (let i = 0; i < pieces; i++) {
      recognizer.acceptWaveformFloat(samples.slice(i * RATE, (i + 1) * RATE), RATE);
    }
    await within(done, FINAL_MS, 'речь не распознана вовремя');
    const text = parts.join(' ').trim();
    return text ? [text] : [];
  } finally {
    recognizer.remove();
  }
}
