/** Обычный React Native Text, но строковые дети проходят через словарь интерфейса.
 *
 * Неизвестные фразы остаются исходными — переводы живут на сервере и
 * подключаются постепенно, без второй копии в мобильном репозитории.
 *
 * Размер шрифта: fontSize и lineHeight умножаются на масштаб интерфейса
 * (uiScale) или, при scaleKind="text", на масштаб текстов (textScale).
 * noScale отключает масштабирование. Вложенный <Text> без своего fontSize
 * наследует уже масштабированный размер родителя.
 */
import { Children, createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, Text as NativeText } from 'react-native';
import type { TextProps as NativeTextProps, TextStyle } from 'react-native';

import { useLanguage } from './LanguageContext';
import { font } from '../theme';
import { useFontScale } from '../theme/fontScaleStore';
import type { ScaleKind } from '../theme/fontScaleStore';

export type TextProps = NativeTextProps & {
  /** Какой масштаб применять: 'ui' (по умолчанию) или 'text' для учебных текстов. */
  scaleKind?: ScaleKind;
  /** Не масштабировать этот текст. */
  noScale?: boolean;
};

/** Размер шрифта по умолчанию в React Native. */
const DEFAULT_FONT_SIZE = 14;

const InsideText = createContext(false);

const round1 = (n: number) => Math.round(n * 10) / 10;

export function scaleFontStyle(style: NativeTextProps['style'], factor: number, nested: boolean): TextStyle | null {
  if (factor === 1) return null;
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const out: { fontSize?: number; lineHeight?: number } = {};
  if (typeof flat.fontSize === 'number') {
    out.fontSize = round1(flat.fontSize * factor);
  } else if (!nested) {
    out.fontSize = round1(DEFAULT_FONT_SIZE * factor);
  }
  if (typeof flat.lineHeight === 'number') out.lineHeight = round1(flat.lineHeight * factor);
  return out.fontSize !== undefined || out.lineHeight !== undefined ? out : null;
}

export function Text({ children, scaleKind = 'ui', noScale, ...props }: TextProps) {
  const { t } = useLanguage();
  const { uiScale, textScale } = useFontScale();
  const nested = useContext(InsideText);
  const skinFont = font.ui ? { fontFamily: font.ui } : null;
  const factor = noScale ? 1 : scaleKind === 'text' ? textScale : uiScale;
  const scaled = scaleFontStyle(props.style, factor, nested);
  return (
    <NativeText {...props} style={[skinFont, props.style, scaled]}>
      <InsideText.Provider value={true}>
        {Children.map(children, (child: ReactNode) =>
          typeof child === 'string' ? t(child) : child,
        )}
      </InsideText.Provider>
    </NativeText>
  );
}
