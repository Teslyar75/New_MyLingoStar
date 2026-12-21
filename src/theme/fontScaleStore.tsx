/** Масштаб шрифта: два независимых значения, сохраняются на устройстве.
 *
 * - uiScale   — интерфейс (шапки, кнопки, вкладки, подписи, поля ввода): 0.85–1.50;
 * - textScale — учебные тексты (абзацы книг, слова/переводы/примеры карточек,
 *   грамматика, абзацы ДЗ по чтению, проверяемые фразы): 0.85–1.80.
 *
 * На вебе значения лежат в localStorage (st_ui_font_scale, st_text_font_scale) и
 * читаются сразу при запуске; на телефоне — через общее хранилище kv (SQLite). */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Platform } from 'react-native';

import { kvGet, kvSet } from '../storage/kv';

export const UI_SCALE_KEY = 'st_ui_font_scale';
export const TEXT_SCALE_KEY = 'st_text_font_scale';
export const FONT_SCALE_STEP = 0.05;
export const UI_SCALE_MIN = 0.85;
export const UI_SCALE_MAX = 1.5;
export const TEXT_SCALE_MIN = 0.85;
export const TEXT_SCALE_MAX = 1.8;
export const UI_SCALE_PRESETS = [1, 1.2, 1.4];
export const TEXT_SCALE_PRESETS = [1, 1.25, 1.5, 1.75];

export type ScaleKind = 'ui' | 'text';

type FontScaleValue = {
  uiScale: number;
  textScale: number;
  setUiScale: (value: number) => void;
  setTextScale: (value: number) => void;
  stepUiScale: (delta: number) => void;
  stepTextScale: (delta: number) => void;
  resetFontScales: () => void;
};

const FontScaleContext = createContext<FontScaleValue | null>(null);

const memory = new Map<string, string>();

function clamp(value: number, kind: ScaleKind): number {
  const min = kind === 'ui' ? UI_SCALE_MIN : TEXT_SCALE_MIN;
  const max = kind === 'ui' ? UI_SCALE_MAX : TEXT_SCALE_MAX;
  if (!Number.isFinite(value)) return 1;
  return Math.round(Math.min(max, Math.max(min, value)) * 100) / 100;
}

function parse(raw: string | null | undefined, kind: ScaleKind): number | null {
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? clamp(n, kind) : null;
}

function readSync(key: string): string | null {
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage;
    if (ls) return ls.getItem(key);
  } catch {
    /* хранилище недоступно */
  }
  return memory.get(key) ?? null;
}

function write(key: string, value: string) {
  memory.set(key, value);
  if (Platform.OS === 'web') {
    try {
      (globalThis as { localStorage?: Storage }).localStorage?.setItem(key, value);
      return;
    } catch {
      /* дальше через kv */
    }
  }
  void kvSet(key, value);
}

export function FontScaleProvider({ children }: { children: ReactNode }) {
  const [uiScale, setUi] = useState(() => parse(readSync(UI_SCALE_KEY), 'ui') ?? 1);
  const [textScale, setText] = useState(() => parse(readSync(TEXT_SCALE_KEY), 'text') ?? 1);

  // Телефон: localStorage нет — читаем сохранённое из kv после запуска.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let alive = true;
    void kvGet(UI_SCALE_KEY).then((v) => {
      const n = parse(v, 'ui');
      if (alive && n != null) setUi(n);
    });
    void kvGet(TEXT_SCALE_KEY).then((v) => {
      const n = parse(v, 'text');
      if (alive && n != null) setText(n);
    });
    return () => {
      alive = false;
    };
  }, []);

  const setUiScale = useCallback((value: number) => {
    const next = clamp(value, 'ui');
    setUi(next);
    write(UI_SCALE_KEY, String(next));
  }, []);
  const setTextScale = useCallback((value: number) => {
    const next = clamp(value, 'text');
    setText(next);
    write(TEXT_SCALE_KEY, String(next));
  }, []);
  const stepUiScale = useCallback(
    (delta: number) => {
      setUi((cur) => {
        const next = clamp(cur + delta * FONT_SCALE_STEP, 'ui');
        write(UI_SCALE_KEY, String(next));
        return next;
      });
    },
    [],
  );
  const stepTextScale = useCallback(
    (delta: number) => {
      setText((cur) => {
        const next = clamp(cur + delta * FONT_SCALE_STEP, 'text');
        write(TEXT_SCALE_KEY, String(next));
        return next;
      });
    },
    [],
  );
  const resetFontScales = useCallback(() => {
    setUiScale(1);
    setTextScale(1);
  }, [setUiScale, setTextScale]);

  const value = useMemo(
    () => ({ uiScale, textScale, setUiScale, setTextScale, stepUiScale, stepTextScale, resetFontScales }),
    [uiScale, textScale, setUiScale, setTextScale, stepUiScale, stepTextScale, resetFontScales],
  );
  return <FontScaleContext.Provider value={value}>{children}</FontScaleContext.Provider>;
}

const FALLBACK: FontScaleValue = {
  uiScale: 1,
  textScale: 1,
  setUiScale: () => undefined,
  setTextScale: () => undefined,
  stepUiScale: () => undefined,
  stepTextScale: () => undefined,
  resetFontScales: () => undefined,
};

/** Вне провайдера (например, в тестах) возвращает масштаб 1 без ошибок. */
export function useFontScale(): FontScaleValue {
  return useContext(FontScaleContext) ?? FALLBACK;
}

/** Процент для подписи: 1.3 → «130%». */
export function scalePercent(scale: number): string {
  return Math.round(scale * 100) + '%';
}
