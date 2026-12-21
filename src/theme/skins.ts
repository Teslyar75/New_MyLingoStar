/** Скины Star Typing — те же семь, что на десктопе и в вебе.
 *
 * Палитры взяты из packages/themes/<id>.json веб-проекта (Wed_Star_Typing_Version).
 * Здесь только то, что нужно телефону: цвета, характер шрифта и форма карточек.
 * Фоны-анимации, звуки и ранги остаются на десктопе и в вебе.
 */
export type Skin = {
  id: string;
  /** Короткое имя для плитки выбора. */
  name: string;
  /** Значок на плитке — как в ряду скинов десктопа. */
  glyph: string;
  /** light — светлый фон, системной строке нужен тёмный текст. */
  tone: 'dark' | 'light';
  colors: {
    bg: string;
    card: string;
    cardAlt: string;
    text: string;
    muted: string;
    /** Главное действие: кнопки, активная вкладка, выделение. */
    accent: string;
    /** Текст или индикатор на фоне accent. */
    onAccent: string;
    /** Приглушённый фон для акцентной карточки. */
    accentSoft: string;
    warning: string;
    danger: string;
    ok: string;
    line: string;
  };
  /** Системный характер шрифта; undefined — обычный шрифт телефона. */
  font?: 'serif' | 'monospace';
  radius: { card: number; button: number };
  borderWidth: number;
};

const darkInk = '#1D1D1B';

export const SKINS: Skin[] = [
  {
    id: 'spaceship',
    name: 'Звездолёт',
    glyph: '🚀',
    tone: 'dark',
    colors: {
      bg: '#03060C',
      card: '#081221',
      cardAlt: '#0D1C33',
      text: '#D6F4FF',
      muted: '#6F90AB',
      accent: '#FFB000',
      onAccent: darkInk,
      accentSoft: '#1C1608',
      warning: '#FFB000',
      danger: '#FF3B5C',
      ok: '#3DFF8A',
      line: '#15314D',
    },
    radius: { card: 6, button: 4 },
    borderWidth: 1,
  },
  {
    id: 'bathyscaphe',
    name: 'Батискаф',
    glyph: '🌊',
    tone: 'dark',
    colors: {
      bg: '#021219',
      card: '#06303A',
      cardAlt: '#0A4550',
      text: '#BFF7EE',
      muted: '#8AB0B0',
      accent: '#FFCF4A',
      onAccent: darkInk,
      accentSoft: '#123028',
      warning: '#FFCF4A',
      danger: '#FF5A4E',
      ok: '#5DFFB0',
      line: '#2EE6C5',
    },
    radius: { card: 20, button: 10 },
    borderWidth: 1,
  },
  {
    id: 'steampunk',
    name: 'Стимпанк',
    glyph: '⚙️',
    tone: 'dark',
    colors: {
      bg: '#1B120B',
      card: '#3A2616',
      cardAlt: '#4A3220',
      text: '#F3E2C3',
      muted: '#B59C83',
      accent: '#E0A83B',
      onAccent: darkInk,
      accentSoft: '#3A2810',
      warning: '#E0A83B',
      danger: '#C36559',
      ok: '#7FB069',
      line: '#C8963E',
    },
    font: 'serif',
    radius: { card: 6, button: 4 },
    borderWidth: 2,
  },
  {
    id: 'scriptorium',
    name: 'Скрипторий',
    glyph: '📜',
    tone: 'light',
    colors: {
      bg: '#D8C49C',
      card: '#EFE0BD',
      cardAlt: '#F5EBD0',
      text: '#2B1A0E',
      muted: '#674D3D',
      accent: '#9C1F1F',
      onAccent: '#FFFFFF',
      accentSoft: '#E2CFAF',
      warning: '#7A5230',
      danger: '#8B1A1A',
      ok: '#3F6B2A',
      line: '#7A5230',
    },
    font: 'serif',
    radius: { card: 4, button: 3 },
    borderWidth: 1,
  },
  {
    id: 'neon_city',
    name: 'Неон-Сити',
    glyph: '🌃',
    tone: 'dark',
    colors: {
      bg: '#0A0612',
      card: '#170C26',
      cardAlt: '#241438',
      text: '#E6E0FF',
      muted: '#8C7DA2',
      accent: '#FAFF00',
      onAccent: darkInk,
      accentSoft: '#1C1A06',
      warning: '#FAFF00',
      danger: '#FF3355',
      ok: '#39FF88',
      line: '#FF2BD6',
    },
    radius: { card: 2, button: 2 },
    borderWidth: 1,
  },
  {
    id: 'zen_garden',
    name: 'Сад дзен',
    glyph: '🪨',
    tone: 'light',
    colors: {
      bg: '#F4EFE6',
      card: '#FFFFFF',
      cardAlt: '#F8F5F0',
      text: '#2B2B2B',
      muted: '#666666',
      accent: '#C0392B',
      onAccent: '#FFFFFF',
      accentSoft: '#E9E2D6',
      warning: '#B8860B',
      danger: '#C0392B',
      ok: '#5B7F4A',
      line: '#3B3B3B',
    },
    font: 'serif',
    radius: { card: 16, button: 10 },
    borderWidth: 1,
  },
  {
    id: 'old_england',
    name: 'Старая Англия',
    glyph: '🎩',
    tone: 'dark',
    colors: {
      bg: '#14181C',
      card: '#232B31',
      cardAlt: '#2E3840',
      text: '#ECE4D0',
      muted: '#A79E8B',
      accent: '#D4AF37',
      onAccent: darkInk,
      accentSoft: '#2A2410',
      warning: '#E8C766',
      danger: '#E0495E',
      ok: '#5FA872',
      line: '#C8102E',
    },
    font: 'serif',
    radius: { card: 14, button: 3 },
    borderWidth: 3,
  },
];

export const DEFAULT_SKIN_ID = 'spaceship';

export function skinById(id: string | null | undefined): Skin {
  return SKINS.find((skin) => skin.id === id) ?? SKINS[0];
}
