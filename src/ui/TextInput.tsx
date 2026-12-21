/** TextInput, размер шрифта которого следует за масштабом интерфейса. */
import { StyleSheet, TextInput as NativeTextInput } from 'react-native';
import type { TextInputProps, TextStyle } from 'react-native';

import { useFontScale } from '../theme/fontScaleStore';

const DEFAULT_FONT_SIZE = 14;

export function TextInput(props: TextInputProps) {
  const { uiScale } = useFontScale();
  let scaled: TextStyle | null = null;
  if (uiScale !== 1) {
    const flat = (StyleSheet.flatten(props.style) ?? {}) as TextStyle;
    const base = typeof flat.fontSize === 'number' ? flat.fontSize : DEFAULT_FONT_SIZE;
    scaled = { fontSize: Math.round(base * uiScale * 10) / 10 };
  }
  return <NativeTextInput {...props} style={[props.style, scaled]} />;
}
