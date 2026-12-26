/** «Календарь активности»: год занятий, недели столбцами. Открывается на сегодняшнем дне. */
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { useAuth } from '../auth/AuthContext';
import { PathScaffold } from '../components/PathScaffold';
import { useActivity } from '../curriculum/activity';
import { dayLevel, dayOf, streak, yearGrid } from '../curriculum/today';
import { useLanguage } from '../i18n/LanguageContext';
import { Text } from '../i18n/T';
import type { TodayStackParams } from '../navigation/types';
import { colors, useSkinStyles } from '../theme';
import { Card } from '../ui/kit';

const CELL = 16;
const STEP = CELL + 3;
const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
/** Прозрачность акцентного цвета по яркости: так клетки следуют за темой. */
const SHADE = [0, 0.3, 0.5, 0.75, 1];

export function ActivityScreen({ navigation }: NativeStackScreenProps<TodayStackParams, 'Activity'>) {
  const s = useSkinStyles(makeStyles);
  const { pilot } = useAuth();
  const { interfaceLanguage } = useLanguage();
  const { days } = useActivity(!!pilot && !pilot.is_guest);
  const today = dayOf(Date.now());
  const [picked, setPicked] = useState(today);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  /** Сегодня — у правого края: и при открытии, и когда экран повернули или сузили окно модуля. */
  const toToday = () => scroll.current?.scrollToEnd({ animated: false });

  const weeks = useMemo(() => yearGrid(days, today), [days, today]);
  const studied = useMemo(() => weeks.flat().filter((d) => d && d.count > 0) as Array<{ day: string; count: number }>, [weeks]);
  const date = (day: string, options: Intl.DateTimeFormatOptions) =>
    new Date(day + 'T12:00:00').toLocaleDateString(interfaceLanguage, options);
  // Месяц подписан над неделей, в которой он начался; первую неполную неделю не подписываем.
  const months = weeks.map((w, i) => {
    const start = w.find((d) => d?.day.endsWith('-01'));
    return start && i < weeks.length - 1 ? date(start.day, { month: 'short' }) : '';
  });

  const shade = (count: number) => <View style={[s.shade, { opacity: SHADE[dayLevel(count)] }]} />;

  return (
    <PathScaffold
      title="Календарь активности"
      onBack={() => navigation.goBack()}
      crumbs={[{ label: 'Сегодня', onPress: () => navigation.navigate('Today') }, { label: 'Календарь активности' }]}
    >
      <View style={s.cards}>
        <View style={s.stats}>
          {[
            [streak(days, today), 'Дней подряд'],
            [studied.length, 'Активных дней'],
            [studied.reduce((n, d) => n + d.count, 0), 'Заданий за год'],
          ].map(([value, label]) => (
            <View key={label} style={s.stat}>
              <Text style={s.value}>{String(value)}</Text>
              <Text style={s.muted}>{String(label)}</Text>
            </View>
          ))}
        </View>

        <Card>
          <View style={s.calendar}>
            <View style={s.weekdays}>
              {WEEKDAYS.map((d) => (
                <Text key={d} style={s.weekday}>{d}</Text>
              ))}
            </View>
            <ScrollView ref={scroll} horizontal contentContainerStyle={s.weeks} onContentSizeChange={toToday} onLayout={toToday}>
              {weeks.map((week, i) => (
                <View key={i} style={s.week}>
                  <View style={s.monthBox}>{months[i] ? <Text style={s.month}>{months[i]}</Text> : null}</View>
                  {week.map((d, k) =>
                    d ? (
                      <Pressable
                        key={d.day}
                        accessibilityRole="button"
                        accessibilityLabel={date(d.day, { day: 'numeric', month: 'long' }) + ': ' + d.count}
                        onPress={() => setPicked(d.day)}
                        style={[s.cell, d.day === picked && s.picked]}
                      >
                        {shade(d.count)}
                      </Pressable>
                    ) : (
                      <View key={k} style={s.empty} />
                    ),
                  )}
                </View>
              ))}
            </ScrollView>
          </View>
          <View style={s.legend}>
            <Text style={s.muted}>Меньше</Text>
            {[0, 1, 3, 6, 11].map((n) => (
              <View key={n} style={s.cell}>{shade(n)}</View>
            ))}
            <Text style={s.muted}>Больше</Text>
          </View>
        </Card>

        <Card>
          <Text style={s.h}>{date(picked, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</Text>
          <Text style={s.muted}>{days[picked] ? 'Заданий: ' + days[picked] : 'В этот день занятий не было.'}</Text>
        </Card>
        <Text style={s.muted}>Считаются занятия в приложении, в программе и на сайте. Нажмите на день, чтобы увидеть число заданий.</Text>
      </View>
    </PathScaffold>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    cards: { gap: 12 },
    stats: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 10 },
    value: { color: colors.accent, fontSize: 22, fontWeight: '800' },
    h: { color: colors.text, fontSize: 17, fontWeight: '800', marginBottom: 4 },
    muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
    calendar: { flexDirection: 'row' },
    weekdays: { paddingTop: STEP, marginRight: 6 },
    weekday: { color: colors.muted, fontSize: 11, height: STEP, lineHeight: CELL },
    weeks: { paddingBottom: 10 },
    week: { width: STEP },
    monthBox: { height: STEP, width: STEP, overflow: 'visible' },
    month: { color: colors.muted, fontSize: 11, position: 'absolute', left: 0, top: 0, width: STEP * 4 },
    cell: { width: CELL, height: CELL, marginBottom: STEP - CELL, borderRadius: 4, backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
    empty: { width: CELL, height: STEP },
    shade: { flex: 1, backgroundColor: colors.accent },
    picked: { borderColor: colors.text, borderWidth: 2 },
    legend: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 10 },
  });
