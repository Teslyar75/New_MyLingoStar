/** Общий API-клиент мобильного клиента Star Typing.
 *
 * Адрес сервера берётся из EXPO_PUBLIC_API_URL. Значение по умолчанию — адрес
 * FastAPI из Android-эмулятора; на реальном телефоне нужно задать IP компьютера
 * с запущенным бэкендом.
 *
 * Токен живёт в expo-secure-store и уходит заголовком Authorization: Bearer —
 * точно так же, как веб-клиент передаёт его после cookie st_token.
 */
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { getUiLanguage } from '../i18n/uiLanguageStore';
import { isEmbedded, notifyProgress } from '../integration/hostBridge';
import { canRecognize, NO_MODEL, statusFor, type AsrStatus } from './asrLang';
import { browserAsrReady, recognizeInBrowser } from './browserAsr';
import { cacheable, cachedGet } from '../offline/cache';
import { cleanServer } from './server';
import { kvGet, kvSet } from '../storage/kv';
import type { WorkKind, WorkReport, WorkState } from '../teacher/report';
import { grammarCheckPayload, type GrammarSource, type GrammarModule } from '../grammarCatalog';

const TOKEN_KEY = 'st_token';
const RAW_API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:8000';
export let API_URL = RAW_API_URL.replace(/\/$/, '');

const SERVER_KEY = 'mylingo.server';
/** Адрес из сборки годится только эмулятору: на телефоне его задают на экране входа. */
export const serverUnset = (): boolean => API_URL === 'http://10.0.2.2:8000';

/** До первого запроса: адрес, который ввели на этом устройстве. Встроенному модулю не нужен. */
export async function loadServer(): Promise<void> {
  if (API_URL === '') return;
  const saved = cleanServer((await kvGet(SERVER_KEY).catch(() => null)) ?? '');
  if (saved) API_URL = saved;
}

export async function setServer(raw: string): Promise<boolean> {
  const url = cleanServer(raw);
  if (!url) return false;
  API_URL = url;
  await kvSet(SERVER_KEY, url);
  return true;
}

/** Модуль встроен в Star Typing и открыт с того же адреса: вход общий, по cookie сайта. */
export const usesHostSession = (): boolean => API_URL === '' && isEmbedded();

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export type Pilot = {
  id: number;
  callsign: string;
  display_name: string;
  skin: string;
  xp: number;
  accent?: string;
  avatar_data?: string;
  is_guest?: boolean;
  /** Решение сервера: разработчику открыты все разделы сразу. */
  is_developer?: boolean;
  /** Роль преподавателя проверяется сервером, не локальным переключателем. */
  is_teacher?: boolean;
  /** Активный язык обучения и язык интерфейса — решение сервера, не локальный флаг. */
  learning_language?: string | null;
  interface_language?: string | null;
  /** По желанию; видит только сам пилот. Старый сервер поля не присылает. */
  city?: string;
};

export type AuthResponse = Pilot & { token: string };

/** Язык обучения (из реестра плагинов) и язык интерфейса (из i18n сервиса). */
export type LanguageOption = {
  code: string;
  name: string;
  native_name: string;
  /** Флаг страны — выбор языка одним нажатием. */
  flag?: string;
  available_sections?: string[];
};

export type LanguagesResponse = { languages: LanguageOption[] };

export type UiDictionaryResponse = { code: string; strings: Record<string, string> };

export type PilotLanguages = {
  learning_language: string;
  interface_language: string;
};

export type WordOfDay = {
  id: number;
  word: string;
  translation: string;
  example: string;
  rank?: number;
  pos?: string;
};

/** Поля повторяют ответ GET /api/english/progress. */
export type EnglishProgress = {
  xp: number;
  rank: string;
  favorite: number;
  learned: number;
  inbox: number;
  due: number;
  streak_days?: number;
  best_streak?: number;
  daily_goal?: number;
  xp_today?: number;
  new_available?: number;
  level?: number;
  vocab_total?: number;
};

export type EnglishSet = {
  id: string;
  title?: string;
  name?: string;
  total: number;
  known: number;
  /** Процент выученного и цепочка наборов: сервер считает 80% предыдущего. */
  pct?: number;
  prev?: string | null;
  /** Замок и подсказку присылает сервер: разработчику всё открыто. */
  unlocked?: boolean;
  hint?: string;
};

export type ReviewRow = {
  id: number;
  word_id: number;
  word: string;
  grade: number;
  at: string | null;
};

/** Полная карточка слова из GET /api/english/lookup — основа мобильного сканера. */
export type WordDetail = {
  id: number;
  word: string;
  slug: string;
  translation: string;
  my_tr?: string;
  definition?: string;
  example?: string;
  example_ru?: string;
  ipa?: string;
  respelling?: string;
  pos?: string;
  difficulty?: string;
  rank?: number;
  notes?: string[];
  guide?: string;
  known?: boolean;
  worked?: boolean;
  wh_state?: string;
  /** Быстрая сортировка: known | unknown | "" (основной список). */
  mark?: string;
  sentences: Array<{ en: string; ru?: string; context?: string; context_ru?: string }>;
};

export type CefrLevelRow = {
  id: string;
  title?: string;
  total: number;
  known: number;
  pct?: number;
  prev?: string | null;
  unlocked: boolean;
  hint?: string;
};

export type CefrLevelDetail = {
  level: string;
  title: string;
  unlocked: boolean;
  developer?: boolean;
  hint?: string;
  total: number;
  known: number;
  page: number;
  pages: number;
  offset?: number | null;
  limit?: number | null;
  mark?: string;
  /** Сколько слов в каждом списке быстрой сортировки. */
  marks?: { main: number; known: number; unknown: number };
  words: Array<{
    id: number;
    word: string;
    slug: string;
    translation?: string;
    ru?: string;
    ipa?: string;
    pos?: string;
    known?: boolean;
    mark?: string;
  }>;
};

export type GrammarLessonRow = {
  id: string;
  /** Мёрфи отдаёт число, Advanced — строку `advNNN`. */
  n: number | string;
  /** Порядковый номер внутри уровня Advanced (1–50); у Мёрфи поля нет. */
  number?: number;
  level: string;
  module: string;
  title: string;
  en: string;
  summary?: string;
  theory_count: number;
  exercise_count: number;
  worked?: boolean;
  source?: GrammarSource;
};

export type GrammarIndex = {
  total: number;
  levels: Array<string | { code: string }>;
  sources?: Array<{ id: string; total: number; levels: string[] }>;
  modules?: GrammarModule[];
  lessons: GrammarLessonRow[];
};

export type GrammarLesson = {
  id: string;
  n: number | string;
  level: string;
  module: string;
  title: string;
  en?: string;
  summary?: string;
  attribution?: string;
  worked?: boolean;
  source?: GrammarSource;
  can_do?: string[];
  theory?: Array<{ h?: string; p?: string; formula?: string; table?: { head?: string[]; rows?: string[][] } }>;
  examples?: Array<{ en: string; ru?: string }>;
  traps?: Array<{ bad: string; good: string; why?: string }>;
  exercises?: Array<{ id?: string; type: string; q: string; options?: string[]; a: number | string[]; why?: string; worked?: boolean }>;
  vocabulary?: Array<{ id?: number; word?: string; slug?: string; ru?: string; translation?: string }>;
};

export type VerbSummary = {
  lemma: string;
  ru?: string;
  v2?: string;
  v3?: string;
  s?: string;
  ing?: string;
  ipa?: string;
  cefr?: string;
  rank?: number;
  irregular?: boolean;
  worked?: boolean;
  mark?: WordMark;
};

export type VerbTense = {
  key: string;
  tense: string;
  tense_ru: string;
  hint?: string;
  en: string;
  ru?: string;
  example?: { en: string; ru?: string };
};

// Expo SecureStore не имеет веб-реализации: для просмотра прототипа в браузере
// используем localStorage. На устройстве токен по-прежнему идёт в keychain/Keystore.
const webStorage = Platform.OS === 'web' ? globalThis.localStorage : undefined;

export async function getToken(): Promise<string | null> {
  if (usesHostSession()) return null;
  if (webStorage) return webStorage.getItem(TOKEN_KEY);
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setToken(token: string): Promise<void> {
  if (usesHostSession()) return; // cookie уже поставил сервер
  if (webStorage) {
    webStorage.setItem(TOKEN_KEY, token);
    return;
  }
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function clearToken(): Promise<void> {
  if (webStorage) {
    webStorage.removeItem(TOKEN_KEY);
    return;
  }
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

type ApiOptions = Omit<RequestInit, 'body'> & { body?: unknown };

function errorFromDetail(detail: unknown, status: number): ApiError {
  if (typeof detail === 'string') return new ApiError(status, detail);
  if (detail && typeof detail === 'object') {
    const outer = detail as Record<string, unknown>;
    const inner = outer.detail;
    if (typeof inner === 'string') return new ApiError(status, inner);
    if (inner && typeof inner === 'object') {
      const body = inner as Record<string, unknown>;
      return new ApiError(
        status,
        typeof body.message === 'string' ? body.message : `HTTP ${status}`,
        typeof body.code === 'string' ? body.code : undefined,
      );
    }
  }
  return new ApiError(status, `HTTP ${status}`);
}

export async function apiRequest<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = { ...(options.headers as Record<string, string> | undefined) };
  if (token) headers.Authorization = `Bearer ${token}`;
  // переводы слов и предложений сервер отдаёт на языке интерфейса
  headers['X-UI-Lang'] = getUiLanguage();

  let body: BodyInit | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    body,
  });

  if (!response.ok) {
    const text = await response.text();
    let detail: unknown = text;
    try {
      detail = JSON.parse(text);
    } catch {
      // сервер вернул не JSON — оставляем сырой текст
    }
    throw errorFromDetail(detail, response.status);
  }

  const method = (options.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && !/^\/api\/(pilots|integration)\//.test(path)) notifyProgress();

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** Уроки и свои задания остаются на устройстве; внутри программы и сайта копии не нужны — сервер рядом. */
export const apiGet = <T>(path: string): Promise<T> =>
  cacheable(path) && !usesHostSession() ? cachedGet(path, getUiLanguage(), () => apiRequest<T>(path)) : apiRequest<T>(path);
export const apiPost = <T>(path: string, body?: unknown) =>
  apiRequest<T>(path, { method: 'POST', body });

export const login = (callsign: string, pin: string) =>
  apiPost<AuthResponse>('/api/pilots/login', { callsign, pin });

export const register = (callsign: string, pin: string, city = '') =>
  apiPost<AuthResponse>('/api/pilots/register', { callsign, pin, city });

export const updateCity = (city: string) => apiRequest<Pilot>('/api/pilots/me', { method: 'PATCH', body: { city } });

/** Группа, которая занимается в приложении и разрешила себя показывать. */
export type CoursePartner = {
  id: number;
  name: string;
  langs: string[];
  online: boolean;
  url: string;
  phone: string;
  address: string;
  about: string;
};

export const coursePartners = (city: string, lang: string) =>
  apiGet<{ partners: CoursePartner[] }>(`/api/courses/partners?city=${encodeURIComponent(city)}&lang=${lang}`);

/** Вход по одноразовому билету десктопа: PIN второй раз не спрашиваем. */
export const loginByTicket = (callsign: string, ticket: string) =>
  apiPost<AuthResponse>('/api/integration/desktop-ticket', { callsign, ticket });

export const logout = () => apiPost<{ ok: boolean }>('/api/pilots/logout');

export const currentPilot = () => apiGet<Pilot | null>('/api/pilots/me');

/** Списки и словарь интерфейса приходят с сервера — в телефоне нет своей копии. */
export const learnLanguages = () => apiGet<LanguagesResponse>('/api/languages');
export const uiLanguages = () => apiGet<LanguagesResponse>('/api/ui-languages');
export const uiDictionary = (code: string) =>
  apiGet<UiDictionaryResponse>(`/api/i18n/${encodeURIComponent(code)}`);
/** Оба выбора хранятся в профиле: выход из приложения их не сбрасывает. */
export const setPilotLanguages = (body: PilotLanguages) =>
  apiRequest<Pilot>('/api/pilots/me', { method: 'PATCH', body });
export const wordOfDay = () => apiGet<WordOfDay>('/api/english/word-of-day');
export const englishProgress = () => apiGet<EnglishProgress>('/api/english/progress');
export const englishSets = () => apiGet<EnglishSet[]>('/api/english/sets');
export const englishLog = (limit = 5) => apiGet<ReviewRow[]>(`/api/english/log?limit=${limit}`);

/** Портал: наши тесты + синхронизированный Monkeytype, один аккаунт на всех устройствах. */
export type PortalStatBlock = {
  name?: string;
  tests: number;
  started?: number;
  seconds: number;
  hours: number;
  streak: number;
  max_streak?: number;
  tests_count?: number;
  level?: number;
  level_have?: number;
  level_need?: number;
  xp?: number;
  recent?: number[];
  avg_acc?: number | null;
  pbs: Array<{ mode: string; mode2: string; wpm: number | null; acc: number | null; language?: string; src?: string }>;
  activity: Array<[string, number]>;
};

export type PortalStats = {
  mt_username: string;
  fetched_at?: number | null;
  ours: PortalStatBlock;
  mt: PortalStatBlock | null;
  merged: PortalStatBlock & { both?: Record<string, [number, number]> };
  average_pace: number | null;
  sync?: Record<string, unknown>;
};

export const portalStats = () => apiGet<PortalStats>('/api/portal/stats');

/** Сканер: одно слово на экран, те же данные, что десктоп берёт из vocab. */
export const lookupWord = (q: string) =>
  apiGet<WordDetail>(`/api/english/lookup?q=${encodeURIComponent(q.trim())}`);
export const markWordKnown = (wordId: number, known: boolean, myTr = '') =>
  apiPost<{ ok: boolean; known: boolean; wh_state: string }>('/api/english/known', {
    word_id: wordId,
    known,
    my_tr: myTr,
  });
export const sendWordToReview = (wordId: number) =>
  apiPost<{ ok: boolean; state: string }>('/api/english/warehouse/move', {
    word_id: wordId,
    state: 'away',
  });

/** Наборы A1–C2 и уроки Мёрфи — из общего бэкенда, без локальных копий. */
export const englishCefrLevels = () =>
  apiGet<{ total: number; known: number; levels: CefrLevelRow[]; ready?: boolean; developer?: boolean }>(
    '/api/english/cefr/levels',
  );
export const englishCefrLevel = (
  level: string,
  opts: { offset?: number; limit?: number; mark?: string } = {},
) => {
  const offset = opts.offset ?? 0;
  const limit = opts.limit ?? 24;
  const mark = opts.mark ?? 'all';
  return apiGet<CefrLevelDetail>(
    `/api/english/cefr/${encodeURIComponent(level)}?offset=${offset}&limit=${limit}&mark=${encodeURIComponent(mark)}`,
  );
};
export const grammarIndex = (source?: GrammarSource) =>
  apiGet<GrammarIndex>(
    `/api/english/grammar/index${source ? `?source=${encodeURIComponent(source)}` : ''}`,
  );
export const grammarLesson = (id: string, source?: GrammarSource) =>
  apiGet<GrammarLesson>(
    `/api/english/grammar/lessons/${encodeURIComponent(id)}${source ? `?source=${encodeURIComponent(source)}` : ''}`,
  );
export const englishVerbs = (q = '', limit = 80) =>
  apiGet<{ total: number; items: VerbSummary[]; marks?: Record<string, WordMark> }>(
    `/api/english/verbs?q=${encodeURIComponent(q)}&limit=${limit}`,
  );
export const getVerbMarks = () =>
  apiGet<{ marks: Record<string, WordMark> }>('/api/english/verbs/marks');
export const setVerbMark = (lemma: string, mark: WordMark) =>
  apiPost<{ lemma: string; mark: WordMark; marks: Record<string, WordMark> }>(
    '/api/english/verbs/mark',
    { lemma, mark },
  );
export type VerbConjugationMode = 'affirmative' | 'negative' | 'question';

/** GET /api/english/verbs/{lemma}/conjugation — 12 времён × 5 лиц × 3 формы. */
export type VerbConjugation = {
  verb: VerbSummary;
  forms: { v1: string; s: string; v2: string; v3: string; ing: string };
  irregular?: string[];
  tenses: Array<{ key: string; en: string; ru: string }>;
  persons: Array<{ key: string; pronoun: string; label: string }>;
  tables: Record<VerbConjugationMode, Record<string, Record<string, string>>>;
};

export const englishVerbConjugation = (lemma: string) =>
  apiGet<VerbConjugation>(`/api/english/verbs/${encodeURIComponent(lemma)}/conjugation`);
export const getVerbScores = () => apiGet<{ scores: Record<string, number> }>('/api/english/verbs/scores');
export const saveVerbScore = (lemma: string, tense: string, score: number) =>
  apiPost<{ score_key: string; best_score: number; passed: boolean }>('/api/english/verbs/score', { lemma, tense, score });

export const englishVerb = (lemma: string) =>
  apiGet<{ verb: VerbSummary; tenses: VerbTense[] }>(
    `/api/english/verbs/${encodeURIComponent(lemma)}`,
  );
export const wordById = (id: number) =>
  apiGet<WordDetail>(`/api/english/words/${id}`);

/** Контент активного языка: en — родной сервис, остальные — плагины сервера. */
export type LanguageProfile = {
  code: string;
  name: string;
  native_name: string;
  flag: string;
  sections: string[];
  counts: Record<string, number>;
  glosses: Record<string, number>;
};

const pluginLanguage = (code?: string | null): code is string => !!code && code !== 'en';
const languageBase = (code: string) => `/api/languages/${encodeURIComponent(code)}`;

export const languageProfile = (code: string) =>
  apiGet<LanguageProfile>(languageBase(code));

export const contentSets = (code?: string | null) =>
  pluginLanguage(code) ? apiGet<EnglishSet[]>(`${languageBase(code)}/sets`) : englishSets();

export const contentCefrLevels = (code?: string | null) =>
  pluginLanguage(code)
    ? apiGet<{ total: number; known?: number; levels: CefrLevelRow[] }>(`${languageBase(code)}/cefr/levels`)
    : englishCefrLevels();

export const contentCefrLevel = (
  code: string | null,
  level: string,
  opts: { offset?: number; limit?: number; mark?: string } = {},
) => {
  if (!pluginLanguage(code)) return englishCefrLevel(level, opts);
  const offset = opts.offset ?? 0;
  const limit = opts.limit ?? 24;
  const page = Math.floor(offset / Math.max(1, limit));
  return apiGet<CefrLevelDetail>(
    `${languageBase(code)}/cefr/${encodeURIComponent(level)}?page=${page}&page_size=${limit}`,
  );
};

export const contentSetWords = (
  code: string | null,
  setId: string,
  opts: { q?: string; offset?: number; limit?: number; mark?: string } = {},
) => {
  if (!pluginLanguage(code)) return setWords(setId, opts);
  const q = encodeURIComponent(opts.q ?? '');
  const offset = opts.offset ?? 0;
  const limit = opts.limit ?? 24;
  return apiGet<{
    set_id: string;
    total: number;
    offset: number;
    items: SetWordRow[];
    marks?: { main: number; known: number; unknown: number };
    unlocked?: boolean;
    hint?: string;
  }>(`${languageBase(code)}/sets/${encodeURIComponent(setId)}?q=${q}&offset=${offset}&limit=${limit}`);
};

export const contentLookup = (code: string | null, q: string) =>
  pluginLanguage(code)
    ? apiGet<WordDetail>(`${languageBase(code)}/lookup?q=${encodeURIComponent(q.trim())}`)
    : lookupWord(q);

export const contentMarkKnown = (code: string | null, word: WordDetail) =>
  pluginLanguage(code)
    ? apiRequest<{ ok: boolean; known: boolean; wh_state: string }>(
        `${languageBase(code)}/known`,
        { method: 'POST', body: { slug: word.slug || word.word, known: !word.known } },
      )
    : markWordKnown(word.id, !word.known, word.my_tr ?? '');

/** Быстрая сортировка: known → «Знаю», unknown → «Не знаю», '' → вернуть в основной список. */
export type WordMark = '' | 'known' | 'unknown';

export const contentMark = (
  code: string | null,
  word: { id: number; slug?: string },
  mark: WordMark,
) => {
  if (pluginLanguage(code)) {
    // Встроенный модуль: у сервера Star Typing есть все три раздела и для этих языков.
    if (usesHostSession()) {
      return apiPost<{ ok: boolean; known: boolean; wh_state?: string }>(
        `${languageBase(code)}/mark`,
        { slug: word.slug || String(word.id), mark },
      );
    }
    // У плагинных языков пока только галочка «знаю»; списки появятся вместе с их API.
    return apiRequest<{ ok: boolean; known: boolean; wh_state?: string }>(
      `${languageBase(code)}/known`,
      { method: 'POST', body: { slug: word.slug || String(word.id), known: mark === 'known' } },
    );
  }
  return apiPost<{ ok: boolean; word_id: number; mark: string; known: boolean }>(
    '/api/english/mark',
    { word_id: word.id, mark },
  );
};

export const contentGrammarIndex = (code?: string | null, source?: GrammarSource) =>
  pluginLanguage(code)
    ? apiGet<GrammarIndex>(`${languageBase(code)}/grammar/lessons`)
    : grammarIndex(source);

export const contentGrammarLesson = (code: string | null, id: string, source?: GrammarSource) =>
  pluginLanguage(code)
    ? apiGet<GrammarLesson>(`${languageBase(code)}/grammar/lessons/${encodeURIComponent(id)}`)
    : grammarLesson(id, source);

export type GrammarVerdict = {
  correct: boolean;
  score: number;
  feedback: string;
  correct_answer: string | null;
  answers: string[];
};

/** Проверку и отметку «проработано» всегда делает сервер, включая английский. */
export const grammarCheck = (
  code: string,
  lessonId: string,
  drillId: string,
  answer: string,
  source?: GrammarSource,
) =>
  apiRequest<GrammarVerdict>(
    pluginLanguage(code) ? `${languageBase(code)}/grammar/check` : '/api/english/grammar/check',
    {
      method: 'POST',
      body: grammarCheckPayload(lessonId, drillId, answer, source),
    },
  );

/** Серверное распознавание речи: тот же Vosk и та же оценка, что в десктопе. */
export type { AsrStatus } from './asrLang';

export type AsrResult = {
  ok?: boolean;
  engine?: string;
  mode?: 'word' | 'sentence';
  passed?: boolean;
  need?: number;
  transcript: string;
  alternatives: string[];
  score: number;
  marks: Array<{ word: string; ok: boolean }>;
  error?: string | null;
  verdict?: string;
  color?: string;
  xp?: number;
};

/** Языки, речь на которых распознаёт браузер, а сервер только ставит оценку. */
const inBrowser = new Set<string>();

export async function asrStatus(lang = 'en'): Promise<AsrStatus> {
  if (!canRecognize(lang)) return { ok: false, lang, reason: NO_MODEL };
  const status = statusFor(lang, await apiGet<AsrStatus>('/api/english/asr/status' + (lang === 'en' ? '' : `?lang=${lang}`)));
  if (!status.ok && status.client && (await browserAsrReady(lang))) inBrowser.add(lang);
  else inBrowser.delete(lang);
  return inBrowser.has(lang) ? { ...status, ok: true, reason: null } : status;
}

export type AsrUpload = Blob | { uri: string; name: string; type: string };

export async function asrCheck(opts: {
  file: AsrUpload;
  mode: 'word' | 'sentence';
  expected: string;
  targetWord?: string;
  wordId?: number;
  soundsLike?: string[];
  lang?: string;
}): Promise<AsrResult> {
  const token = await getToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const form = new FormData();
  // На телефоне React Native ждёт объект {uri, name, type}; в браузере — Blob.
  if (inBrowser.has(opts.lang ?? 'en') && typeof Blob !== 'undefined' && opts.file instanceof Blob) {
    form.append('alternatives', JSON.stringify(await recognizeInBrowser(opts.file)));
  } else if (typeof Blob !== 'undefined' && opts.file instanceof Blob) {
    form.append('audio', opts.file, 'utterance.webm');
  } else {
    form.append('audio', opts.file as Blob);
  }
  form.append('expected', opts.expected);
  form.append('target_word', opts.targetWord ?? '');
  form.append('mode', opts.mode);
  form.append('word_id', String(opts.wordId ?? 0));
  form.append('sounds_like', (opts.soundsLike ?? []).join(','));
  form.append('lang', opts.lang ?? 'en');

  const response = await fetch(`${API_URL}/api/english/asr`, {
    method: 'POST',
    headers,
    body: form,
  });
  if (!response.ok) {
    const text = await response.text();
    let detail: unknown = text;
    try { detail = JSON.parse(text); } catch { /* raw text */ }
    throw errorFromDetail(detail, response.status);
  }
  notifyProgress();
  return (await response.json()) as AsrResult;
}

/** Экипаж — чтобы преподаватель мог выбрать ученика для задания. */
export type RosterRow = {
  id: number;
  callsign: string;
  display_name: string;
  xp?: number;
  rank?: string;
};

export const pilotRoster = () => apiGet<RosterRow[]>('/api/pilots/roster');

/** Цитата дня: бесплатные Wikiquote/ZenQuotes через общий сервер, без ключа в телефоне. */
export type DailyQuote = {
  id: string;
  text: string;
  author: string;
  lang: string;
  requested_lang: string;
  source: string;
  source_url: string;
  license: string;
  date: string;
  note?: string;
};

export const dailyQuote = (lang = 'en', refresh = false) =>
  apiGet<DailyQuote>(
    `/api/quotes/daily?lang=${encodeURIComponent(lang)}${refresh ? '&refresh=true' : ''}`,
  );

/** Онлай́н-перевод отдельной цитаты через общий серверный кэш и UPLINK. */
export const translateQuote = (text: string, src: string, dst: string) =>
  apiGet<{ tr: string; approximate: boolean }>(
    `/api/quotes/translate?text=${encodeURIComponent(text)}&src=${encodeURIComponent(src)}&dst=${encodeURIComponent(dst)}`,
  );

/** Книги: тот же серверный API, что полка веб-клиента и «Свой текст» десктопа. */
export type BookFile = { uri: string; name: string; type?: string };
export type BookDoc = { id: number; title: string; lang: string; source: string };
export type LibraryBook = {
  text_id: number;
  title: string;
  author?: string;
  lang: string;
  source: string;
  sentence_id: number;
  mode: string;
  segments: number;
  progress_pct: number;
  chars: number;
  words: number;
  bilingual?: boolean;
};
export type BookContent = {
  id: number;
  title: string;
  lang: string;
  kind: string;
  body: string;
  chars: number;
};

/** Загрузка файла (.txt/.md/.html/.epub/.fb2/.pdf) на общую полку пилота. */
export async function uploadBook(
  file: BookFile,
  opts: { title?: string; lang?: string } = {},
): Promise<BookDoc> {
  const token = await getToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const form = new FormData();
  if (typeof Blob !== 'undefined' && file instanceof Blob) {
    form.append('file', file, file.name || 'book.txt');
  } else {
    form.append('file', file as unknown as Blob);
  }
  form.append('title', opts.title ?? file.name ?? '');
  form.append('lang', opts.lang ?? 'en');
  const response = await fetch(`${API_URL}/api/texts/upload`, {
    method: 'POST',
    headers,
    body: form,
  });
  if (!response.ok) {
    const text = await response.text();
    let detail: unknown = text;
    try { detail = JSON.parse(text); } catch { /* raw text */ }
    throw errorFromDetail(detail, response.status);
  }
  return (await response.json()) as BookDoc;
}

/** Свободные книги из интернета: каталог Project Gutenberg через общий сервер. */
export type CatalogBook = {
  id: number;
  title: string;
  authors: string;
  languages: string[];
  text_url?: string | null;
  cover_url?: string | null;
  has_cover?: boolean;
  download_count?: number;
  cefr?: string | null;
};
export type CatalogPage = {
  results: CatalogBook[];
  count: number;
  query: string;
  next: boolean;
};
export type ImportedBook = { text_id: number; title: string; chars: number };

const catalogPath = (path: string, page: number, lang: string) =>
  `/api/catalog/gutenberg/${path}?page=${page}&languages=${encodeURIComponent(lang)}`;

export const catalogPopular = (page = 1, lang = 'en') =>
  apiGet<CatalogPage>(catalogPath('popular', page, lang));

export const catalogSearch = (q: string, page = 1, lang = 'en') =>
  apiGet<CatalogPage>(`${catalogPath('search', page, lang)}&q=${encodeURIComponent(q)}`);

export const catalogCefr = (level: string, page = 1, lang = 'en') =>
  apiGet<CatalogPage>(`${catalogPath('cefr', page, lang)}&level=${encodeURIComponent(level)}`);

/** Сервер сам скачивает книгу и кладёт на общую полку — телефон только выбирает. */
export const importCatalogBook = (
  gutenbergId: number,
  opts: { title?: string; lang?: string } = {},
) => apiPost<ImportedBook>('/api/catalog/gutenberg/import', {
  gutenberg_id: gutenbergId,
  title: opts.title ?? '',
  lang: opts.lang ?? 'en',
});

export const libraryBooks = () => apiGet<LibraryBook[]>('/api/library');
export const bookContent = (id: number) => apiGet<BookContent>(`/api/texts/${id}/content`);
export const saveBookPosition = (id: number, sentenceId: number, mode = 'reader') =>
  apiRequest<LibraryBook>(`/api/library/${id}/position`, {
    method: 'PUT',
    body: { sentence_id: sentenceId, mode },
  });

/** Слова набора — конструктор заданий берёт их из общего словаря, без копий. */
export type SetWordRow = {
  id: number;
  word: string;
  slug?: string;
  translation?: string;
  ru?: string;
  ipa?: string;
  rank?: number;
  known?: boolean;
  /** known | unknown | "" — список быстрой сортировки. */
  mark?: string;
  worked?: boolean;
};

export const setWords = (
  setId: string,
  opts: { q?: string; offset?: number; limit?: number; mark?: string } = {},
) => {
  const q = encodeURIComponent(opts.q ?? '');
  const offset = opts.offset ?? 0;
  const limit = opts.limit ?? 24;
  const mark = opts.mark ?? 'all';
  return apiGet<{
    set_id: string;
    total: number;
    offset: number;
    items: SetWordRow[];
    cefr?: string;
    mark?: string;
    /** Сколько слов в каждом списке быстрой сортировки. */
    marks?: { main: number; known: number; unknown: number };
    unlocked?: boolean;
    hint?: string;
  }>(
    `/api/english/set/${encodeURIComponent(setId)}?q=${q}&offset=${offset}&limit=${limit}&mark=${encodeURIComponent(mark)}`,
  );
};

/** Склад: те же отсеки и качество, что в десктопе, но одним списком. */
export type WarehouseCard = {
  id: number;
  word: string;
  translation?: string;
  wh_state?: string;
  wh_stars?: number;
  wh_avg?: number;
  q_filled?: number;
  q_goal?: number;
  q_hint?: string;
  left_today?: number;
  n_sents?: number;
  difficulty_n?: number;
  sentences?: Array<{ en: string; ru?: string }>;
};

export type WarehouseBundle = {
  cards: WarehouseCard[];
  counts: { shelf: number; away: number; done: number; today: number };
  cap: number;
};

export const warehouseCards = (state: 'shelf' | 'away' | 'done' | 'today') =>
  apiGet<WarehouseBundle>(`/api/english/warehouse/cards?state=${state}`);

export const setWarehouseQualityGoal = (wordId: number, goal: number) =>
  apiPost<{ ok: boolean; goal: number; filled: number; hint: string; complete: boolean }>(
    '/api/english/warehouse/quality/goal',
    { word_id: wordId, goal },
  );

/** Слот качества: A слово, B чтение, C перевод, D аудио (как на десктопе). */
export const warehouseQuality = (opts: {
  wordId: number;
  group: 'A' | 'B' | 'C' | 'D';
  score: number;
  si?: number;
}) =>
  apiPost<{
    ok: boolean;
    result: string;
    key?: string | null;
    need?: number | null;
    filled: number;
    goal: number;
    hint: string;
    complete: boolean;
    stars: number;
    avg: number;
    state: string;
  }>('/api/english/warehouse/quality', {
    word_id: opts.wordId,
    group: opts.group,
    score: opts.score,
    si: opts.si ?? 0,
  });

/** Одна корзина заданий: себе и ученикам — одни и те же поля. */
export type PracticeWord = {
  word_id: number;
  word: string;
  good: number;
  attempts: number;
  done: boolean;
};

export type PracticeItemType = 'word' | 'sentence' | 'cefr' | 'grammar' | 'warehouse' | 'verb';

export type PracticeItem = {
  key: string;
  type: PracticeItemType;
  word_id?: number | null;
  sentence_index?: number | null;
  source_id?: string;
  label: string;
  detail?: string;
  meta?: Record<string, string | number | boolean | null>;
  good: number;
  attempts: number;
  done: boolean;
  /** Только в срезе: `done` там — «ответил», `passed` — «справился». */
  passed?: boolean;
  misses?: number;
  last_score?: number;
  checked?: number;
};

export type PracticeTask = {
  id: number;
  /** Вид работы и итог среза в процентах. Старый сервер полей не присылает — тогда это домашнее задание. */
  kind?: WorkKind;
  result?: number | null;
  lang?: string;
  state?: WorkState;
  late?: boolean;
  /** Что написал учитель, когда принял или вернул. */
  review_note?: string;
  title: string;
  note: string;
  set_id: string;
  goal: number;
  deadline: string;
  role: 'own' | 'created' | 'assigned';
  pilot_id: number;
  creator_id: number;
  created_at?: string;
  words: PracticeWord[];
  items: PracticeItem[];
  total_words: number;
  done_words: number;
  total_items: number;
  done_items: number;
  good_total: number;
  need_total: number;
  complete: boolean;
  pct: number;
};

export type PracticeTaskInput = {
  title: string;
  note?: string;
  pilot_id?: number;
  set_id?: string;
  word_ids?: number[];
  items: PracticeItemInput[];
  goal: number;
  deadline?: string;
  lang?: string;
  kind?: WorkKind;
};

export type PracticeItemInput = {
  type: PracticeItemType;
  word_id?: number | null;
  sentence_index?: number | null;
  source_id?: string;
  label: string;
  detail?: string;
  meta?: Record<string, string | number | boolean | null>;
};

export type PracticeAttemptOptions = {
  itemKey?: string | null;
  wordId?: number | null;
  sentenceIndex?: number | null;
};

export const practiceTasks = () =>
  apiGet<{ tasks: PracticeTask[] }>('/api/english/practice/tasks');
export const practiceTask = (id: number) =>
  apiGet<PracticeTask>(`/api/english/practice/tasks/${id}`);
export const createPracticeTask = (body: PracticeTaskInput) =>
  apiPost<PracticeTask>('/api/english/practice/tasks', body);
export const updatePracticeTask = (id: number, body: PracticeTaskInput) =>
  apiRequest<PracticeTask>(`/api/english/practice/tasks/${id}`, { method: 'PUT', body });
export const deletePracticeTask = (id: number) =>
  apiRequest<{ ok: boolean }>(`/api/english/practice/tasks/${id}`, { method: 'DELETE' });
export const practiceAttempt = (
  taskId: number,
  wordId: number | null,
  score: number,
  opts: PracticeAttemptOptions = {},
) =>
  apiPost<PracticeAnswer & {
    ok: boolean;
    counted: boolean;
    need: number;
    goal: number;
    item_key: string;
    word_id?: number | null;
    good: number;
    attempts: number;
    done: boolean;
    complete: boolean;
    task: {
      id: number;
      done_items: number;
      total_items: number;
      done_words: number;
      total_words: number;
      pct: number;
    };
  }>(`/api/english/practice/tasks/${taskId}/attempt`, {
    word_id: opts.wordId === undefined ? wordId : opts.wordId,
    item_key: opts.itemKey ?? undefined,
    sentence_index: opts.sentenceIndex ?? undefined,
    score,
  });

export type PracticeAnswer = {
  counted: boolean;
  score: number;
  good: number;
  goal: number;
  attempts: number;
  done: boolean;
  item_key: string;
  /** Разбор по частям: в срезе приложение его не показывает. */
  parts?: Array<{ id: string; ok: boolean; answer: string; why: string }>;
};

export type PracticeExercise = {
  key: string;
  kind: 'word' | 'sentence' | 'verb' | 'lesson' | 'say';
  label: string;
  translation: string;
  drills?: Array<{ id: string; type: string; q: string; options: string[] }>;
};

export const practiceExercise = (taskId: number, key: string) =>
  apiGet<PracticeExercise>(`/api/english/practice/tasks/${taskId}/exercise?key=${encodeURIComponent(key)}`);

/** Письменный ответ: верно или нет, решает сервер. */
export const practiceAnswer = (
  taskId: number,
  itemKey: string,
  answers: Record<string, string>,
  /** Номер ответа — чтобы повторная отправка не засчиталась дважды; время и день — если отвечали без сети. */
  sent: { event_id?: string; done_at?: string; day?: string } = {},
) => apiPost<PracticeAnswer>(`/api/english/practice/tasks/${taskId}/attempt`, { item_key: itemKey, answers, ...sent });

/** Мои незакрытые задания вместе с упражнениями — для занятий без сети. */
export const practicePack = () => apiGet<{ tasks: PracticeTask[] }>('/api/english/practice/pack');

/** Режим преподавателя: группы, ученики и тот же банк заданий PracticeTask. */
export type TeacherGroup = {
  id: number;
  name: string;
  student_count: number;
  task_count: number;
};

export type TeacherStudent = {
  id: number;
  callsign: string;
  display_name: string;
  xp?: number;
};

export type TeacherTaskStudent = Pick<TeacherStudent, 'id' | 'callsign' | 'display_name'>;

/** Обычная карточка задания плюс ученик и список его групп. */
export type TeacherTask = PracticeTask & {
  student: TeacherTaskStudent;
  group_ids: number[];
};

export type TeacherOverviewStudent = {
  id: number;
  callsign: string;
  display_name: string;
  tasks: number;
  complete: number;
  pct: number;
  attempts: number;
  good_total: number;
  need_total: number;
};

export type TeacherOverview = {
  students: number;
  tasks: number;
  complete: number;
  avg_pct: number;
  attempts: number;
  good_total: number;
  need_total: number;
  by_student: TeacherOverviewStudent[];
};

export const teacherGroups = () =>
  apiGet<{ groups: TeacherGroup[] }>('/api/teacher/groups');

export const teacherCreateGroup = (name: string) =>
  apiPost<TeacherGroup>('/api/teacher/groups', { name });

export const teacherRenameGroup = (id: number, name: string) =>
  apiRequest<TeacherGroup>(`/api/teacher/groups/${id}`, { method: 'PATCH', body: { name } });

export const teacherDeleteGroup = (id: number) =>
  apiRequest<{ ok: boolean }>(`/api/teacher/groups/${id}`, { method: 'DELETE' });

export const teacherStudents = () =>
  apiGet<{ students: TeacherStudent[] }>('/api/teacher/students');

export const teacherGroupStudents = (groupId: number) =>
  apiGet<{ students: TeacherStudent[] }>(`/api/teacher/groups/${groupId}/students`);

export const teacherAddStudent = (groupId: number, pilotId: number) =>
  apiPost<{ ok: boolean; students: TeacherStudent[] }>(
    `/api/teacher/groups/${groupId}/members`,
    { pilot_id: pilotId },
  );

export const teacherRemoveStudent = (groupId: number, pilotId: number) =>
  apiRequest<{ ok: boolean }>(
    `/api/teacher/groups/${groupId}/members/${pilotId}`,
    { method: 'DELETE' },
  );

type GroupCell = { task_id: number; title: string; state: WorkState; pct: number; done_items: number; total_items: number };
export type GroupTable = {
  id: number;
  name: string;
  join_code: string;
  columns: Array<{ batch: string; title: string; deadline: string; kind?: WorkKind }>;
  students: Array<{ id: number; name: string; cells: Record<string, GroupCell>; personal: GroupCell[] }>;
};

export const teacherGroupTable = (groupId: number) => apiGet<GroupTable>(`/api/teacher/groups/${groupId}/table`);
export const teacherNewCode = (groupId: number) => apiPost<{ join_code: string }>(`/api/teacher/groups/${groupId}/code`);
export const teacherBatchReport = (batch: string) => apiGet<WorkReport>(`/api/teacher/batches/${encodeURIComponent(batch)}/report`);
export const teacherTask = (taskId: number) =>
  apiGet<PracticeTask & { state: WorkState; late: boolean; student: { id: number; name: string } }>(`/api/teacher/tasks/${taskId}`);
/** Принять сданную работу или вернуть с пояснением; пустой срок — прежний. */
export const teacherReview = (taskId: number, body: { action: 'accept' | 'return'; note: string; deadline: string }) =>
  apiPost<PracticeTask>(`/api/teacher/tasks/${taskId}/review`, body);
/** Одна работа — каждому в группе; `student_ids` пуст — всей группе. */
export const teacherAssign = (groupId: number, body: PracticeTaskInput & { student_ids: number[] }) =>
  apiPost<{ batch: string; tasks: number; kind?: WorkKind }>(`/api/teacher/groups/${groupId}/assign`, body);

/** Группа глазами ученика. */
export type MyGroup = { id: number; name: string; teacher: string; joined?: boolean };
export const myGroups = () => apiGet<{ groups: MyGroup[] }>('/api/teacher/mine');
export const joinGroup = (code: string, agree: boolean) => apiPost<MyGroup>('/api/teacher/join', { code, agree });
export const leaveGroup = (groupId: number) => apiPost<{ ok: boolean }>(`/api/teacher/groups/${groupId}/leave`);

const teacherScope = (groupId?: number) =>
  groupId === undefined ? '' : `?group_id=${groupId}`;

export const teacherTasks = (groupId?: number) =>
  apiGet<{ tasks: TeacherTask[] }>(`/api/teacher/tasks${teacherScope(groupId)}`);

export const teacherOverview = (groupId?: number) =>
  apiGet<TeacherOverview>(`/api/teacher/overview${teacherScope(groupId)}`);

export type CoverageKind = {
  total: number;
  assigned: number;
  worked: number;
  assign_pct: number;
  work_pct: number;
};

export type CourseCoverage = {
  system: 'cefr' | 'frequency';
  ref: string;
  language: string;
  student: { id: number; callsign: string };
  by_kind: Record<'word' | 'verb' | 'lesson' | 'exercise', CoverageKind>;
  missing_assigned: string[];
  missing_worked: string[];
  events: Array<{ task_id: number; kind: string; detail: string; created_at: string }>;
  error?: string;
};

export const teacherCoverage = (params: {
  system: 'cefr' | 'frequency';
  ref: string;
  language: string;
  groupId?: number | null;
  studentId?: number | null;
}) => {
  const qs = new URLSearchParams({ system: params.system, ref: params.ref, language: params.language });
  if (params.groupId) qs.set('group_id', String(params.groupId));
  if (params.studentId) qs.set('student_id', String(params.studentId));
  return apiGet<CourseCoverage>(`/api/teacher/coverage?${qs.toString()}`);
};

export const practiceTaskEvents = (taskId: number) =>
  apiGet<{
    task_id: number;
    events: Array<{ kind: string; actor_id: number | null; detail: string; created_at: string }>;
  }>(`/api/english/practice/tasks/${taskId}/events`);

// --- Фразовые глаголы (общая база, GET /api/english/phrasal-verbs) ---
export type PhrasalExample = { en: string; ru: string };

export type PhrasalEntry = {
  id: string;
  phrase: string;
  particles: string[];
  meaning_ru: string;
  level: string;
  examples: PhrasalExample[];
  source?: string;
};

export type PhrasalVerb = {
  verb: string;
  ru: string;
  entries: PhrasalEntry[];
};

export type PhrasalVerbsResponse = {
  version: number;
  verbs: PhrasalVerb[];
  known_ids?: string[];
  reps?: Record<string, number>;
  rep_target?: number;
};

export const getPhrasalVerbs = (verb?: string) =>
  apiGet<PhrasalVerbsResponse>(
    `/api/english/phrasal-verbs${verb ? `?verb=${encodeURIComponent(verb)}` : ''}`
  );

export const setPhrasalKnown = (entry_id: string, known: boolean) =>
  apiPost<{ entry_id: string; known: boolean; known_ids: string[] }>(
    '/api/english/phrasal-verbs/known',
    { entry_id, known },
  );

export const recordPhrasalRep = (entry_id: string, score: number) =>
  apiPost<{
    entry_id: string;
    count: number;
    incremented: boolean;
    target: number;
    completed: boolean;
  }>('/api/english/phrasal-verbs/reps', { entry_id, score });

export const setPhrasalRepTarget = (target: number) =>
  apiPost<{ target: number }>('/api/english/phrasal-verbs/rep-target', { target });

// --- Словообразование (общая база, GET /api/english/word-formation) ---
export type WordFormationEntry = {
  id: string;
  category: string;
  subkind?: string;
  base?: string;
  derived?: string;
  affix?: string;
  rule?: string;
  pos_base?: string;
  pos_derived?: string;
  base_ru?: string;
  meaning_ru?: string;
  level?: string;
  ipa?: string;
  example_en?: string;
  example_ru?: string;
  family?: string[];
  reps?: number;
  rep_target?: number;
  known?: boolean;
};

export type WordFormationCategory = { id: string; title: string; icon?: string; desc?: string };

export type WordFormationResponse = {
  version: number;
  title?: string;
  lang?: string;
  categories: WordFormationCategory[];
  entries: WordFormationEntry[];
  rep_target?: number;
};

export const getWordFormation = () => apiGet<WordFormationResponse>('/api/english/word-formation');

export const setWordFormationKnown = (entry_id: string, known: boolean) =>
  apiPost<{ ok: boolean; entry_id: string; known: boolean }>('/api/english/word-formation/known', { entry_id, known });

export const recordWordFormationRep = (entry_id: string, score: number) =>
  apiPost<{ ok: boolean; entry_id: string; counted: boolean; reps: number; target: number }>(
    '/api/english/word-formation/rep',
    { entry_id, score },
  );

export const setWordFormationRepTarget = (target: number) =>
  apiPost<{ ok: boolean; target: number }>('/api/english/word-formation/target', { target });
