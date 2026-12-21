/**
 * Язык интерфейса MyLingoStar: ru, uk, en, de, es, fr, it — те же 7 языков,
 * что и в Star Typing (stamina/i18n LANGS, /api/ui-languages).
 *
 * Хранится локально под ключом st_ui_lang (как ui_lang в Star Typing Desktop).
 * Если выбора ещё нет, берём язык интерфейса веб-версии Star Typing (st_lang),
 * чтобы встроенный «Мобильный модуль» открывался на том же языке; иначе — русский.
 * Отдельно от изучаемого языка (languageStore.tsx).
 */
import { kvGet, kvSet } from '../storage/kv';
import type { UiLangCode } from './uiDictionaries';

export type { UiLangCode } from './uiDictionaries';

export type UiLanguageOption = { code: UiLangCode; name: string; nativeName: string };

export const UI_LANGUAGES: UiLanguageOption[] = [
  { code: 'ru', name: 'Русский', nativeName: 'Русский' },
  { code: 'uk', name: 'Украинский', nativeName: 'Українська' },
  { code: 'en', name: 'Английский', nativeName: 'English' },
  { code: 'de', name: 'Немецкий', nativeName: 'Deutsch' },
  { code: 'es', name: 'Испанский', nativeName: 'Español' },
  { code: 'fr', name: 'Французский', nativeName: 'Français' },
  { code: 'it', name: 'Итальянский', nativeName: 'Italiano' },
];

export const UI_LANG_STORAGE_KEY = 'st_ui_lang';
const WEB_UI_LANG_KEY = 'st_lang';
const DEFAULT_UI_LANG: UiLangCode = 'ru';

export function isUiLangCode(value: unknown): value is UiLangCode {
  return typeof value === 'string' && UI_LANGUAGES.some((l) => l.code === value);
}

let current: UiLangCode = DEFAULT_UI_LANG;
let hydrated = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((cb) => cb());
}

export function getUiLanguage(): UiLangCode {
  return current;
}

export function subscribeUiLanguage(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function isUiLanguageHydrated(): boolean {
  return hydrated;
}

export async function loadSavedUiLanguage(): Promise<UiLangCode> {
  try {
    const saved = await kvGet(UI_LANG_STORAGE_KEY);
    if (isUiLangCode(saved)) {
      current = saved;
    } else {
      let web: string | null = null;
      try {
        web = globalThis.localStorage?.getItem(WEB_UI_LANG_KEY) ?? null;
      } catch {
        web = null;
      }
      current = isUiLangCode(web) ? web : DEFAULT_UI_LANG;
    }
  } catch {
    current = DEFAULT_UI_LANG;
  }
  hydrated = true;
  emit();
  return current;
}

export function setUiLanguage(code: UiLangCode): void {
  if (!isUiLangCode(code) || code === current) {
    if (isUiLangCode(code)) void kvSet(UI_LANG_STORAGE_KEY, code).catch(() => undefined);
    return;
  }
  current = code;
  void kvSet(UI_LANG_STORAGE_KEY, code).catch(() => undefined);
  emit();
}
