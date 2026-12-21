/**
 * Точный ползунок времени (шаг 5 секунд) для лимита чтения.
 * Веб: нативный <input type="range"> — плавно тянется мышью и пальцем, работает с клавиатуры.
 * Телефон (iOS/Android): дорожка на PanResponder — касание и перетаскивание.
 * Без сторонних нативных пакетов, чтобы не ломать Expo Web.
 */
import { createElement, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../i18n/T';

import { colors, useSkinStyles } from '../theme';

export type TimeSliderProps = {
  /** Текущее значение, секунд. */
  value: number;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
  accessibilityLabel?: string;
};

const THUMB = 28;

function clampStep(v: number, min: number, max: number, step: number): number {
  const snapped = min + Math.round((v - min) / step) * step;
  return Math.max(min, Math.min(max, snapped));
}

function ensureWebStyles() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const id = 'mls-time-slider-style';
  let el = document.getElementById(id) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = id;
    document.head.appendChild(el);
  }
  el.textContent =
    'input.mls-time-slider{-webkit-appearance:none;appearance:none;width:100%;height:36px;margin:0;background:transparent;cursor:pointer;touch-action:none;}' +
    'input.mls-time-slider:disabled{cursor:default;opacity:.5;}' +
    'input.mls-time-slider:focus{outline:none;}' +
    'input.mls-time-slider::-webkit-slider-runnable-track{height:10px;border-radius:5px;background:linear-gradient(to right,' +
    colors.accent + ' 0%, ' + colors.accent + ' var(--mls-fill,0%), ' +
    colors.line + ' var(--mls-fill,0%), ' + colors.line + ' 100%);}' +
    'input.mls-time-slider::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:' + THUMB + 'px;height:' + THUMB +
    'px;border-radius:50%;margin-top:-9px;background:' + colors.accent + ';border:3px solid ' + colors.card +
    ';box-shadow:0 1px 4px rgba(0,0,0,.35);}' +
    'input.mls-time-slider::-moz-range-track{height:10px;border-radius:5px;background:' + colors.line + ';}' +
    'input.mls-time-slider::-moz-range-progress{height:10px;border-radius:5px;background:' + colors.accent + ';}' +
    'input.mls-time-slider::-moz-range-thumb{width:' + (THUMB - 6) + 'px;height:' + (THUMB - 6) + 'px;border-radius:50%;background:' +
    colors.accent + ';border:3px solid ' + colors.card + ';}' +
    'input.mls-time-slider:focus-visible::-webkit-slider-thumb{box-shadow:0 0 0 4px ' + colors.accentSoft + ';}';
}

export function TimeSlider({ value, min, max, step = 5, disabled, onChange, accessibilityLabel }: TimeSliderProps) {
  const s = useSkinStyles(makeStyles);
  const safeMax = Math.max(max, min + step);
  const shown = Math.max(min, Math.min(safeMax, value));
  const pct = ((shown - min) / (safeMax - min)) * 100;

  if (Platform.OS === 'web') {
    return (
      <WebSlider value={shown} min={min} max={safeMax} step={step} disabled={disabled} onChange={onChange} pct={pct} label={accessibilityLabel} />
    );
  }
  return (
    <NativeSlider value={shown} min={min} max={safeMax} step={step} disabled={disabled} onChange={onChange} pct={pct} label={accessibilityLabel} styles={s} />
  );
}

function WebSlider({
  value,
  min,
  max,
  step,
  disabled,
  onChange,
  pct,
  label,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (v: number) => void;
  pct: number;
  label?: string;
}) {
  const ref = useRef<HTMLInputElement | null>(null);
  const { skinTick } = useSkinTick();
  useEffect(() => {
    ensureWebStyles();
  }, [skinTick]);
  useEffect(() => {
    const el = ref.current;
    if (el) el.style.setProperty('--mls-fill', pct.toFixed(2) + '%');
  }, [pct, skinTick]);
  const emit = (raw: string) => {
    const v = clampStep(Number(raw), min, max, step);
    if (v !== value) onChange(v);
  };
  return (
    <View style={{ flex: 1, minWidth: 120, justifyContent: 'center' }}>
      {createElement('input', {
        ref,
        className: 'mls-time-slider',
        type: 'range',
        min,
        max,
        step,
        value,
        disabled: !!disabled,
        'aria-label': label ?? 'Время',
        onChange: (e: { currentTarget: { value: string } }) => emit(e.currentTarget.value),
        onInput: (e: { currentTarget: { value: string } }) => emit(e.currentTarget.value),
      })}
    </View>
  );
}

/** Перерисовка стилей ползунка при смене скина. */
function useSkinTick() {
  const s = useSkinStyles(() => ({ skinTick: colors.accent + colors.line }));
  return s;
}

function NativeSlider({
  value,
  min,
  max,
  step,
  disabled,
  onChange,
  pct,
  label,
  styles: s,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (v: number) => void;
  pct: number;
  label?: string;
  styles: ReturnType<typeof makeStyles>;
}) {
  const width = useRef(1);
  const [, setLayoutTick] = useState(0);
  const left = useRef(0);
  const viewRef = useRef<{ measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void } | null>(null);
  const state = useRef({ min, max, step, value, disabled, onChange });
  state.current = { min, max, step, value, disabled, onChange };

  const applyPageX = (pageX: number) => {
    const st = state.current;
    if (st.disabled) return;
    const usable = Math.max(1, width.current - THUMB);
    const x = pageX - left.current - THUMB / 2;
    const ratio = Math.max(0, Math.min(1, x / usable));
    const v = clampStep(st.min + ratio * (st.max - st.min), st.min, st.max, st.step);
    if (v !== st.value) {
      st.value = v;
      st.onChange(v);
    }
  };

  const measure = () => {
    viewRef.current?.measureInWindow((x) => {
      left.current = x;
    });
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !state.current.disabled,
        onMoveShouldSetPanResponder: () => !state.current.disabled,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          measure();
          applyPageX(e.nativeEvent.pageX);
        },
        onPanResponderMove: (_e, g) => applyPageX(g.moveX),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const nudge = (dir: 1 | -1) => {
    if (disabled) return;
    onChange(clampStep(value + dir * step, min, max, step));
  };

  return (
    <View
      ref={viewRef as never}
      onLayout={(e) => {
        width.current = e.nativeEvent.layout.width;
        setLayoutTick((x) => x + 1);
        measure();
      }}
      style={[s.nativeTrackArea, disabled && { opacity: 0.5 }]}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label ?? 'Время'}
      accessibilityValue={{ min, max, now: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => nudge(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      {...responder.panHandlers}
    >
      <View style={s.track} pointerEvents="none">
        <View style={[s.fill, { width: ((pct) + '%') as unknown as number }]} />
      </View>
      <View
        pointerEvents="none"
        style={[s.thumb, { left: ((pct / 100) * Math.max(0, width.current - THUMB)) as unknown as number }]}
      />
    </View>
  );
}

/** Кнопка точной подстройки рядом с ползунком (−5с / +5с). */
export function TimeStepButton({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) {
  const s = useSkinStyles(makeStyles);
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={4} style={({ pressed }) => [s.stepBtn, (pressed || disabled) && { opacity: 0.5 }]}>
      <Text style={s.stepBtnText}>{title}</Text>
    </Pressable>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    nativeTrackArea: { flex: 1, minWidth: 120, height: 44, justifyContent: 'center' },
    track: { height: 10, borderRadius: 5, backgroundColor: colors.line, marginHorizontal: THUMB / 2, overflow: 'hidden' },
    fill: { height: 10, backgroundColor: colors.accent },
    thumb: {
      position: 'absolute',
      top: (44 - THUMB) / 2,
      width: THUMB,
      height: THUMB,
      borderRadius: THUMB / 2,
      backgroundColor: colors.accent,
      borderWidth: 3,
      borderColor: colors.card,
    },
    stepBtn: {
      minWidth: 52,
      minHeight: 40,
      paddingHorizontal: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.cardAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepBtnText: { color: colors.accent, fontWeight: '800', fontSize: 15 },
  });
