/**
 * Настоящая картинка флага (PNG data-URI), а не эмодзи: в Chrome/Edge на Windows
 * эмодзи-флаги 🇬🇧 🇩🇪 🇺🇦 отображаются буквами «GB», «DE», «UA».
 * code — код языка: en → флаг Великобритании, uk → Украины, остальные совпадают.
 */
import { Image, StyleSheet, View } from 'react-native';

import { FLAG_PNG } from './flagPng';

export function FlagIcon({ code, size = 22 }: { code: string; size?: number }) {
  const uri = FLAG_PNG[code] ?? FLAG_PNG[code.toLowerCase()];
  const width = Math.round(size * 1.5);
  if (!uri) {
    return <View style={[styles.frame, { width, height: size, backgroundColor: '#ccc' }]} />;
  }
  return (
    <View style={[styles.frame, { width, height: size }]}>
      <Image
        source={{ uri }}
        style={{ width, height: size }}
        resizeMode="cover"
        accessibilityIgnoresInvertColors
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderRadius: 3,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.25)',
  },
});
