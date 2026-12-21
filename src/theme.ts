/** Цвета, форма и шрифт текущего скина. Крупный текст и высокий контраст —
 * телефон читается на бегу.
 *
 * `colors`, `shape` и `font` — живые объекты: SkinContext переписывает их при смене
 * скина. Экраны собирают стили через `useSkinStyles`, поэтому после смены
 * перекрашивается всё приложение. */
import { createContext, useContext, useMemo } from 'react';
import type { StyleSheet } from 'react-native';
import { Platform } from 'react-native';

import { SKINS } from './theme/skins';
import type { Skin } from './theme/skins';

export type Palette = Skin['colors'];

const base = SKINS[0];

/** На телефонах нет Bahnschrift, Playfair Display и других шрифтов скинов;
 * берём ближайший системный: с засечками (Georgia / Noto Serif) или моноширинный. */
function fontFamilyFor(skin: Skin): string | undefined {
  if (skin.font === 'monospace') return 'monospace';
  if (skin.font === 'serif') return Platform.OS === 'android' ? 'serif' : 'Georgia';
  return undefined;
}

export const colors: Palette = { ...base.colors };

export const shape = {
  card: base.radius.card,
  button: base.radius.button,
  border: base.borderWidth,
};

export const font = { ui: fontFamilyFor(base) };

export const type = {
  title: 30,
  heading: 22,
  body: 17,
  caption: 14,
};

export const gap = {
  small: 8,
  medium: 16,
  large: 24,
};

/** Переписывает живые токены под скин. Вызывает только SkinContext. */
export function applySkin(skin: Skin) {
  Object.assign(colors, skin.colors);
  shape.card = skin.radius.card;
  shape.button = skin.radius.button;
  shape.border = skin.borderWidth;
  font.ui = fontFamilyFor(skin);
}

type SkinValue = {
  skin: Skin;
  /** true, когда сохранённый скин ещё не прочитан из хранилища. */
  ready: boolean;
  setSkinId: (id: string) => void;
};

export const SkinContext = createContext<SkinValue | null>(null);

export function useSkin(): SkinValue {
  const value = useContext(SkinContext);
  if (!value) throw new Error('useSkin must be used inside SkinProvider');
  return value;
}

/** Стили экрана пересобираются при смене скина и кэшируются, пока скин не менялся. */
export function useSkinStyles<T>(make: () => T): T {
  const { skin } = useSkin();
  return useMemo(() => make(), [skin.id, make]);
}
