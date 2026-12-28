/** На каких языках сервер умеет слушать. Чистые правила, без сети. */
export type AsrStatus = {
  ok: boolean;
  /** За какой язык ответил сервер. Старый сервер знает только английский и поля не присылает. */
  lang?: string;
  reason?: string | null;
  model?: string | null;
  /** Своей модели у сервера нет, но он оценит текст, распознанный в браузере. */
  client?: boolean;
};

const ASR_LANGS = ['en', 'de', 'es', 'fr', 'it'];
export const NO_MODEL = 'no-model';

/** Книга бывает и на другом языке — спрашивать сервер тогда незачем. */
export const canRecognize = (lang: string) => ASR_LANGS.includes(lang);

/** Старый сервер ответил бы «готово» про английскую модель и слушал бы немецкий ею. */
export const statusFor = (lang: string, status: AsrStatus): AsrStatus =>
  lang === 'en' || status.lang === lang ? status : { ok: false, lang, reason: NO_MODEL };
