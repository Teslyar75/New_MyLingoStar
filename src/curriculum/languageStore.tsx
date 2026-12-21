/**
 * Реестр изучаемых языков (синхронизирован с D:\Star Typing Mobile и /api/languages)
 * и глобальное состояние выбранного изучаемого языка.
 *
 * По умолчанию выбран английский ('en'), чтобы 100% существующих данных,
 * ключей прогресса и отметок сортировки сохранились без потерь.
 */
import { createContext, useContext, useEffect, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';

import { setPilotLanguages } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { getUiLanguage } from '../i18n/uiLanguageStore';
import { kvGet, kvSet } from '../storage/kv';
import type { LevelId } from './types';

export type StudyLangCode = 'en' | 'de' | 'es' | 'fr' | 'it';

export type StudyLanguage = {
  code: StudyLangCode;
  name: string;
  nativeName: string;
  flag: string;
  ttsLocale: string;
  /** Код модели Vosk ASR, если поддерживается бэкендом; иначе null. */
  asrCode: string | null;
  gutenbergLang: string;
  /** Доступные уровни CEFR для этого языка. */
  cefrLevels: LevelId[];
  /** Подпись для плашки наборов (частотных / экзаменационных). */
  setsTitle: string;
  setsSubtitle: string;
  hasCefr: boolean;
  hasFrequency: boolean;
  hasVerbs: boolean;
  hasGrammar: boolean;
  hasPhrasal: boolean;
  hasWordFormation: boolean;
  hasTables: boolean;
  hasBooks: boolean;
  /** Краткое описание модулей для модалки выбора языка. */
  summary: string;
};

export const STUDY_LANGUAGES: StudyLanguage[] = [
  {
    code: 'en',
    name: 'Английский',
    nativeName: 'English',
    flag: '🇬🇧',
    ttsLocale: 'en-US',
    asrCode: 'en',
    gutenbergLang: 'en',
    cefrLevels: ['A1', 'A2', 'B1.1', 'B1.2', 'B2.1', 'B2.2', 'C1', 'C2'],
    setsTitle: 'Частотные наборы',
    setsSubtitle: 'От тысячи самых нужных слов до IT Interview: 1000 → 3000 → 10 000 → 20 000 → IT.',
    hasCefr: true,
    hasFrequency: true,
    hasVerbs: true,
    hasGrammar: true,
    hasPhrasal: true,
    hasWordFormation: true,
    hasTables: false,
    hasBooks: true,
    summary: 'CEFR A1–C2 · Частотные · Глаголы · Грамматика · Фразовые · Книги',
  },
  {
    code: 'de',
    name: 'Немецкий',
    nativeName: 'Deutsch',
    flag: '🇩🇪',
    ttsLocale: 'de-DE',
    asrCode: null,
    gutenbergLang: 'de',
    cefrLevels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
    setsTitle: 'Наборы Goethe A1–C2',
    setsSubtitle: 'Экзаменационные и базовые списки слов Goethe-Zertifikat от A1 до C2.',
    hasCefr: true,
    hasFrequency: true,
    hasVerbs: false,
    hasGrammar: true,
    hasPhrasal: false,
    hasWordFormation: false,
    hasTables: true,
    hasBooks: true,
    summary: 'CEFR A1–C2 · Goethe · 68 уроков грамматики · Книги',
  },
  {
    code: 'es',
    name: 'Испанский',
    nativeName: 'Español',
    flag: '🇪🇸',
    ttsLocale: 'es-ES',
    asrCode: null,
    gutenbergLang: 'es',
    cefrLevels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
    setsTitle: 'Наборы Cervantes A1–C2',
    setsSubtitle: 'Списки слов Института Сервантеса и DELE от A1 до C2.',
    hasCefr: true,
    hasFrequency: true,
    hasVerbs: false,
    hasGrammar: true,
    hasPhrasal: false,
    hasWordFormation: false,
    hasTables: true,
    hasBooks: true,
    summary: 'CEFR A1–C2 · Cervantes · 39 уроков грамматики · Книги',
  },
  {
    code: 'fr',
    name: 'Французский',
    nativeName: 'Français',
    flag: '🇫🇷',
    ttsLocale: 'fr-FR',
    asrCode: null,
    gutenbergLang: 'fr',
    cefrLevels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
    setsTitle: 'Наборы DELF / DALF A1–C2',
    setsSubtitle: 'Списки слов DELF и DALF от A1 до C2.',
    hasCefr: true,
    hasFrequency: true,
    hasVerbs: false,
    hasGrammar: true,
    hasPhrasal: false,
    hasWordFormation: false,
    hasTables: true,
    hasBooks: true,
    summary: 'CEFR A1–C2 · DELF/DALF · 54 урока грамматики · Книги',
  },
  {
    code: 'it',
    name: 'Итальянский',
    nativeName: 'Italiano',
    flag: '🇮🇹',
    ttsLocale: 'it-IT',
    asrCode: null,
    gutenbergLang: 'it',
    cefrLevels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
    setsTitle: 'Наборы CELI A1–C2',
    setsSubtitle: 'Списки слов CELI от A1 до C2.',
    hasCefr: true,
    hasFrequency: true,
    hasVerbs: false,
    hasGrammar: true,
    hasPhrasal: false,
    hasWordFormation: false,
    hasTables: true,
    hasBooks: true,
    summary: 'CEFR A1–C2 · CELI · 36 уроков грамматики · Книги',
  },
];

const BY_CODE = new Map<StudyLangCode, StudyLanguage>(STUDY_LANGUAGES.map((l) => [l.code, l]));
const STORAGE_KEY = 'mylingo.study_lang.v1';

export function isStudyLangCode(v: unknown): v is StudyLangCode {
  return typeof v === 'string' && BY_CODE.has(v as StudyLangCode);
}

export function languageByCode(code?: string | null): StudyLanguage {
  if (code && isStudyLangCode(code.toLowerCase())) {
    return BY_CODE.get(code.toLowerCase() as StudyLangCode)!;
  }
  return STUDY_LANGUAGES[0];
}

let currentCode: StudyLangCode = 'en';
let hydrated = false;
const listeners = new Set<() => void>();
const onChangeHooks = new Set<(code: StudyLangCode) => void>();

function emit() {
  listeners.forEach((l) => l());
}

/** Подписка для не-React модулей (например, сброс кешей при смене языка). */
export function onStudyLanguageChange(cb: (code: StudyLangCode) => void): () => void {
  onChangeHooks.add(cb);
  return () => {
    onChangeHooks.delete(cb);
  };
}

export function getStudyLangCode(): StudyLangCode {
  return currentCode;
}

export function getStudyLanguage(): StudyLanguage {
  return BY_CODE.get(currentCode) ?? STUDY_LANGUAGES[0];
}

export async function loadSavedStudyLanguage(pilotLang?: string | null): Promise<StudyLangCode> {
  try {
    const saved = await kvGet(STORAGE_KEY);
    if (saved && isStudyLangCode(saved)) {
      currentCode = saved;
    } else if (pilotLang && isStudyLangCode(pilotLang)) {
      currentCode = pilotLang;
    }
  } catch {
    // ignore storage errors
  }
  hydrated = true;
  emit();
  return currentCode;
}

export function setStudyLanguage(code: StudyLangCode, opts?: { syncServer?: boolean; interfaceLanguage?: string }) {
  if (!isStudyLangCode(code)) return;
  const changed = currentCode !== code;
  currentCode = code;
  void kvSet(STORAGE_KEY, code).catch(() => undefined);
  if (opts?.syncServer) {
    void setPilotLanguages({
      learning_language: code,
      interface_language: opts.interfaceLanguage || getUiLanguage(),
    }).catch(() => undefined);
  }
  if (changed) {
    onChangeHooks.forEach((cb) => {
      try {
        cb(code);
      } catch {
        /* ignore */
      }
    });
    emit();
  }
}

export type StudyLanguageCtx = {
  lang: StudyLanguage;
  code: StudyLangCode;
  languages: StudyLanguage[];
  setLang: (code: StudyLangCode) => void;
};

const Ctx = createContext<StudyLanguageCtx | null>(null);

export function StudyLanguageProvider({ children }: { children: ReactNode }) {
  const { pilot } = useAuth();
  const code = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => currentCode,
    () => currentCode,
  );

  useEffect(() => {
    if (!hydrated) {
      void loadSavedStudyLanguage(pilot?.learning_language);
    }
  }, [pilot?.learning_language]);

  const setLang = (next: StudyLangCode) => {
    setStudyLanguage(next, {
      syncServer: Boolean(pilot),
      interfaceLanguage: getUiLanguage(),
    });
  };

  return (
    <Ctx.Provider
      value={{
        lang: languageByCode(code),
        code,
        languages: STUDY_LANGUAGES,
        setLang,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useStudyLanguage(): StudyLanguageCtx {
  const ctx = useContext(Ctx);
  const code = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => currentCode,
    () => currentCode,
  );
  if (ctx) return ctx;
  return {
    lang: languageByCode(code),
    code,
    languages: STUDY_LANGUAGES,
    setLang: (next) => setStudyLanguage(next),
  };
}
