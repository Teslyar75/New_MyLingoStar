/** Язык интерфейса: подписи приложения на выбранном языке.
 *
 * Список языков и словари — те же, что в Star Typing Mobile (/api/ui-languages,
 * /api/i18n/{code}); словари MyLingoStar дополнительно встроены в приложение
 * (uiDictionaries.ts), поэтому перевод работает и без сервера, и во встроенном
 * «Мобильном модуле». Выбор хранится локально (st_ui_lang) и, если выполнен вход,
 * сохраняется в профиле (interface_language), как в Star Typing Mobile.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';

import { setPilotLanguages } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { getStudyLangCode } from '../curriculum/languageStore';
import { sortedKeys, translatePhrase } from './translate';
import { UI_DICTIONARIES } from './uiDictionaries';
import type { UiLangCode } from './uiDictionaries';
import {
  getUiLanguage,
  isUiLanguageHydrated,
  loadSavedUiLanguage,
  setUiLanguage,
  subscribeUiLanguage,
  UI_LANGUAGES,
} from './uiLanguageStore';
import type { UiLanguageOption } from './uiLanguageStore';

type LanguageValue = {
  ready: boolean;
  /** Активный язык интерфейса. */
  interfaceLanguage: UiLangCode;
  uiOptions: UiLanguageOption[];
  /** Перевод готовой фразы интерфейса; неизвестные строки остаются как есть. */
  t: (phrase: string) => string;
  /** Сменить язык интерфейса (сразу, с сохранением). */
  setInterfaceLanguage: (code: UiLangCode) => void;
};

const LanguageContext = createContext<LanguageValue | null>(null);

const prepared = new Map<string, { dict: Record<string, string>; keys: string[] }>();
function dictFor(lang: UiLangCode) {
  if (lang === 'ru') return null;
  let p = prepared.get(lang);
  if (!p) {
    const dict = UI_DICTIONARIES[lang] ?? {};
    p = { dict, keys: sortedKeys(dict) };
    prepared.set(lang, p);
  }
  return p;
}

/** Перевод вне React (для мест без хука). */
export function translateUi(phrase: string, lang: UiLangCode = getUiLanguage()): string {
  const p = dictFor(lang);
  if (!p) return phrase;
  return translatePhrase(phrase, p.dict, p.keys);
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const { pilot, updatePilot } = useAuth();
  const interfaceLanguage = useSyncExternalStore(subscribeUiLanguage, getUiLanguage, getUiLanguage);
  const [ready, setReady] = useState(isUiLanguageHydrated());

  useEffect(() => {
    if (isUiLanguageHydrated()) {
      setReady(true);
      return;
    }
    void loadSavedUiLanguage().finally(() => setReady(true));
  }, []);

  const setInterfaceLanguage = useCallback(
    (code: UiLangCode) => {
      setUiLanguage(code);
      if (pilot) {
        void setPilotLanguages({
          learning_language: getStudyLangCode(),
          interface_language: code,
        })
          .then(() => updatePilot({ interface_language: code }))
          .catch(() => undefined);
      }
    },
    [pilot, updatePilot],
  );

  const t = useCallback((phrase: string) => translateUi(phrase, interfaceLanguage), [interfaceLanguage]);

  const value = useMemo<LanguageValue>(
    () => ({
      ready,
      interfaceLanguage,
      uiOptions: UI_LANGUAGES,
      t,
      setInterfaceLanguage,
    }),
    [ready, interfaceLanguage, t, setInterfaceLanguage],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageValue {
  const value = useContext(LanguageContext);
  // Вне провайдера (например, в тестах) — безопасный запасной вариант.
  const fallbackLang = useSyncExternalStore(subscribeUiLanguage, getUiLanguage, getUiLanguage);
  const fallback = useMemo<LanguageValue>(
    () => ({
      ready: true,
      interfaceLanguage: fallbackLang,
      uiOptions: UI_LANGUAGES,
      t: (phrase: string) => translateUi(phrase, fallbackLang),
      setInterfaceLanguage: setUiLanguage,
    }),
    [fallbackLang],
  );
  return value ?? fallback;
}
