/**
 * Абзац книги из интерактивных слов. Долгое удержание (~400 мс) пальцем или мышью,
 * либо правый клик на вебе — открывает перевод слова. Отмеченные слова остаются
 * в тексте и лишь мягко подсвечиваются: зелёным «Знаю», янтарным «Не знаю».
 */
import { useEffect, useRef } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { useFontScale } from '../theme/fontScaleStore';

import { getBookMark, useBookMarksVersion } from '../books/bookStore';
import { normalizeWord, tokenize } from '../books/bookText';
import { colors, useSkinStyles } from '../theme';

export type WordPress = (word: string) => void;

function WordSpan({
  text,
  onWord,
  highlight,
}: {
  text: string;
  onWord: WordPress;
  highlight: boolean;
}) {
  const s = useSkinStyles(makeStyles);
  useBookMarksVersion();
  const key = normalizeWord(text);
  const mark = highlight ? getBookMark([key]) : '';
  const node = useRef<unknown>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);

  // Веб: правое нажатие мыши = перевод; удержание мышью/пальцем обрабатывает onLongPress.
  useEffect(() => {
    if (Platform.OS !== 'web' || !node.current) return;
    const el = node.current as unknown as HTMLElement;
    const ctx = (e: MouseEvent) => {
      e.preventDefault();
      onWord(text);
    };
    el.addEventListener('contextmenu', ctx);
    // Удержание ~420 мс мышью или пальцем (pointer-события надёжнее onLongPress на react-native-web).
    let hold: ReturnType<typeof setTimeout> | null = null;
    let sx = 0;
    let sy = 0;
    const stop = () => {
      if (hold) clearTimeout(hold);
      hold = null;
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      sx = e.clientX;
      sy = e.clientY;
      stop();
      hold = setTimeout(() => {
        hold = null;
        onWord(text);
      }, 420);
    };
    const move = (e: PointerEvent) => {
      if (hold && (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10)) stop();
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', stop);
    el.addEventListener('pointercancel', stop);
    el.addEventListener('pointerleave', stop);
    return () => {
      stop();
      el.removeEventListener('contextmenu', ctx);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', stop);
      el.removeEventListener('pointercancel', stop);
      el.removeEventListener('pointerleave', stop);
    };
  }, [text, onWord]);

  const setNode = (r: unknown) => {
    node.current = r;
  };

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  return (
    <Text
      ref={setNode}
      onLongPress={() => {
        fired.current = true;
        onWord(text);
      }}
      onPressIn={(e) => {
        // Запасной таймер удержания (на случай, если onLongPress не сработает при перетаскивании).
        fired.current = false;
        start.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
        clear();
        timer.current = setTimeout(() => {
          if (!fired.current) {
            fired.current = true;
            onWord(text);
          }
        }, 450);
      }}
      onPressOut={clear}
      suppressHighlighting
      style={[
        s.word,
        mark === 'known' && s.known,
        mark === 'unknown' && s.unknown,
        Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
      ]}
    >
      {text}
    </Text>
  );
}

export function BookParagraphText({
  text,
  onWord,
  highlight = true,
  fontSize = 18,
}: {
  text: string;
  onWord: WordPress;
  highlight?: boolean;
  fontSize?: number;
}) {
  const s = useSkinStyles(makeStyles);
  const { textScale } = useFontScale();
  const size = Math.round(fontSize * textScale * 10) / 10;
  const tokens = tokenize(text);
  return (
    <View>
      <Text style={[s.para, { fontSize: size, lineHeight: Math.round(size * 1.6) }]}>
        {tokens.map((t, i) =>
          t.word ? (
            <WordSpan key={i} text={t.text} onWord={onWord} highlight={highlight} />
          ) : (
            <Text key={i}>{t.text}</Text>
          ),
        )}
      </Text>
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    para: { color: colors.text },
    word: { color: colors.text },
    known: {
      backgroundColor: 'rgba(46, 160, 90, 0.20)',
      textDecorationLine: 'underline',
      textDecorationColor: 'rgba(46, 160, 90, 0.7)',
    },
    unknown: {
      backgroundColor: 'rgba(230, 160, 40, 0.24)',
      textDecorationLine: 'underline',
      textDecorationColor: 'rgba(200, 130, 20, 0.8)',
    },
  });
