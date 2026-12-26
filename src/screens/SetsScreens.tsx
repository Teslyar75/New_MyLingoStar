/**
 * Вкладка «Наборы»: плашки наборов как во вкладке «Учить» Star Typing Mobile
 * (уровни CEFR A1–C2, частотные наборы, глаголы 12 времён, грамматика,
 * фразовые глаголы, словообразование) и экраны наборов с быстрой сортировкой
 * свайпом «Знаю / Не знаю».
 */
import { translateUi } from '../i18n/LanguageContext';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { TextInput } from '../ui/TextInput';
import { Text } from '../i18n/T';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { LanguagePill } from '../components/LanguagePicker';
import { UiLanguagePill } from '../components/UiLanguagePicker';
import { PathScaffold } from '../components/PathScaffold';
import { useStudyLanguage } from '../curriculum/languageStore';
import { SwipeGrammarLesson } from '../components/SwipeGrammarLesson';
import { SwipeWordRow } from '../components/SwipeWordRow';
import {
  clearSetsCache,
  loadCefrSet,
  loadFormationSet,
  loadFreqSet,
  loadGrammarSet,
  loadPhrasalSet,
  loadSetsHub,
  loadVerbsSet,
} from '../curriculum/setsCatalog';
import type { HubData } from '../curriculum/setsCatalog';
import type { EnglishSet } from '../api/client';
import { aggregate, itemStatus, useProgressVersion } from '../curriculum/progress';
import type { StatusInfo } from '../curriculum/progress';
import { registerItems } from '../curriculum/registry';
import {
  SORT_VIEW_LABELS,
  applySortMark,
  countSortMarks,
  getSortMark,
  itemsForView,
  swipeTarget,
  useSortMarksVersion,
} from '../curriculum/sortMarks';
import type { SortView } from '../curriculum/sortMarks';
import { FREQ_SETS, LEVELS, LEVEL_TITLES, STATUS_COLORS, STATUS_LABELS, plural } from '../curriculum/types';
import type { BlockKind, LevelId, NodeStatus, PathItem } from '../curriculum/types';
import type { FrequencyStackParams } from '../navigation/types';
import { colors, useSkinStyles } from '../theme';
import { Chip, Loading, Notice, ProgressBar } from '../ui/kit';

const PAGE = 40;

type Kind = 'cefr' | 'frequency' | 'verbs' | 'grammar' | 'phrasal' | 'formation';

const FREQ_TITLES: Record<string, string> = {
  'top-1000': 'Топ-1000 · Essential 1000',
  'top-3000': '3000 слов · Core 3000',
  'top-10000': '10 000 слов · Advanced 10 000',
  'top-20000': '20 000 слов · Master 20 000',
  'dev-interview': 'IT Interview · IT-термины',
};

const FREQ_SHORT: Record<string, string> = {
  'top-1000': 'Топ-1000',
  'top-3000': '3000 слов',
  'top-10000': '10 000 слов',
  'top-20000': '20 000 слов',
  'dev-interview': 'IT Interview',
};

const FREQ_SUBS: Record<string, string> = {
  'top-1000': 'Фундамент · 1000 самых нужных слов',
  'top-3000': 'Разговорный · слова 1–3000',
  'top-10000': 'Свободный · слова 1–10 000',
  'top-20000': 'Как носитель · слова 1–20 000',
  'dev-interview': 'Собеседование · IT-термины для разработчиков',
};

// ---------------------------------------------------------------- плашки ----

function SetTile({
  icon,
  title,
  subtitle,
  info,
  countText,
  locked,
  lockHint,
  onPress,
  compact,
}: {
  icon: string;
  title: string;
  subtitle?: string;
  info?: StatusInfo | null;
  countText?: string;
  locked?: boolean;
  lockHint?: string;
  onPress: () => void;
  compact?: boolean;
}) {
  const s = useSkinStyles(makeStyles);
  const pct = info?.pct ?? 0;
  const color = info ? STATUS_COLORS[info.status] : colors.accent;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [s.tile, compact && s.tileCompact, pressed && { opacity: 0.8 }]}
    >
      <View style={s.tileTop}>
        <Text style={s.tileIcon}>{icon}</Text>
        <View style={{ flex: 1 }}>
          <Text style={s.tileTitle}>
            {locked ? '🔒 ' : ''}
            {title}
          </Text>
          {subtitle ? <Text style={s.tileSub}>{subtitle}</Text> : null}
        </View>
        <Text style={s.tileArrow}>›</Text>
      </View>
      <View style={s.tileMetaRow}>
        <Text style={s.tileMeta}>{countText ?? ''}</Text>
        {info && info.total > 0 ? (
          <Text style={[s.tileMeta, { color, fontWeight: '700' }]}>
            {STATUS_LABELS[info.status]} · {info.pct}%
          </Text>
        ) : null}
      </View>
      <ProgressBar pct={pct} color={color} />
      {locked && lockHint ? <Text style={s.lockHint}>{lockHint}</Text> : null}
    </Pressable>
  );
}

function serverInfo(known: number, total: number, pct?: number): StatusInfo {
  const p = Math.min(100, Math.round(pct ?? (total ? (100 * known) / total : 0)));
  return {
    status: total > 0 && known >= total ? 'mastered' : known > 0 || p > 0 ? 'in_progress' : 'not_started',
    pct: p,
    done: known,
    total,
  };
}

export function SetsHomeScreen({ navigation }: NativeStackScreenProps<FrequencyStackParams, 'FrequencyHome'>) {
  const s = useSkinStyles(makeStyles);
  const { lang } = useStudyLanguage();
  useProgressVersion();
  useSortMarksVersion();
  const [hub, setHub] = useState<HubData | null>(null);
  const [counts, setCounts] = useState<Partial<Record<'verbs' | 'grammar' | 'phrasal' | 'formation' | 'grammarMurphy' | 'grammarAdvanced', number>>>({});
  const [local, setLocal] = useState<Partial<Record<'verbs' | 'grammar' | 'phrasal' | 'formation', StatusInfo>>>({});

  const load = useCallback(async () => {
    setHub(null);
    setCounts({});
    setLocal({});
    const h = await loadSetsHub(lang.code);
    setHub(h);
    if (lang.hasVerbs) {
      void loadVerbsSet().then((r) => {
        setCounts((c) => ({ ...c, verbs: r.items.length }));
        setLocal((c) => ({ ...c, verbs: aggregate(r.items.map(itemStatus)) }));
      });
    }
    if (lang.hasGrammar) {
      void loadGrammarSet(false, lang.code).then((r) => {
        setCounts((c) => ({
          ...c,
          grammar: r.items.length,
          grammarMurphy: r.items.filter((x) => x.grammarSource !== 'advanced').length,
          grammarAdvanced: r.items.filter((x) => x.grammarSource === 'advanced').length,
        }));
        setLocal((c) => ({ ...c, grammar: aggregate(r.items.map(itemStatus)) }));
      });
    }
    if (lang.hasPhrasal) {
      void loadPhrasalSet().then((r) => {
        setCounts((c) => ({ ...c, phrasal: r.items.length }));
        setLocal((c) => ({ ...c, phrasal: aggregate(r.items.map(itemStatus)) }));
      });
    }
    if (lang.hasWordFormation) {
      void loadFormationSet().then((r) => {
        setCounts((c) => ({ ...c, formation: r.items.length }));
        setLocal((c) => ({ ...c, formation: aggregate(r.items.map(itemStatus)) }));
      });
    }
  }, [lang.code, lang.hasVerbs, lang.hasGrammar, lang.hasPhrasal, lang.hasWordFormation]);

  useEffect(() => {
    void load();
  }, [load]);

  const cefrRows = lang.cefrLevels.map((lv) => {
    const row = hub?.cefr.find((r) => r.id === lv);
    return { level: lv, row };
  });
  const freqRows: EnglishSet[] = hub?.sets?.length
    ? hub.sets
    : lang.code === 'en'
      ? FREQ_SETS.map((f) => ({ id: f.id, title: f.title, total: 0, known: 0, unlocked: true }))
      : [];

  const cefrTotal = hub?.cefr.reduce((a, r) => a + (r.total ?? 0), 0) ?? 0;
  const cefrKnown = hub?.cefr.reduce((a, r) => a + (r.known ?? 0), 0) ?? 0;
  const freqBiggest = freqRows.reduce<EnglishSet | null>((best, r) => (!best || (r.total ?? 0) > (best.total ?? 0) ? r : best), null);
  const freqTotal = freqBiggest?.total ?? 0;
  const freqKnown = freqBiggest?.known ?? 0;

  return (
    <PathScaffold
      title="Наборы"
      headerRight={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <LanguagePill />
          <UiLanguagePill />
        </View>
      }
      crumbs={[{ label: 'Наборы' }]}
      offline={hub?.offline}
      onReconnect={() => {
        clearSetsCache();
        void load();
      }}
    >
      {!hub ? <Loading text="Загружаем наборы…" /> : null}

      <SetTile
        icon="🎓"
        title="Уровни A1–C2"
        subtitle={
          (lang.cefrLevels.length === 8 ? 'Восемь уровней CEFR' : 'Шесть уровней CEFR') +
          (cefrTotal ? ' · ' + cefrTotal + ' слов' : '') +
          '. Словарь по уровням от A1 до C2.'
        }
        info={serverInfo(cefrKnown, cefrTotal)}
        countText={hub ? plural(cefrRows.length, 'уровень', 'уровня', 'уровней') + ' · знаю ' + cefrKnown + ' из ' + cefrTotal : ''}
        onPress={() => navigation.navigate('SetsLevels')}
      />
      {lang.hasFrequency && freqRows.length > 0 ? (
        <SetTile
          icon="🔤"
          title={lang.setsTitle}
          subtitle={lang.setsSubtitle}
          info={serverInfo(freqKnown, freqTotal)}
          countText={hub ? plural(freqRows.length, 'набор', 'набора', 'наборов') : ''}
          onPress={() => navigation.navigate('SetsFrequency')}
        />
      ) : null}

      <Text style={s.section}>📚 ДРУГИЕ НАБОРЫ</Text>
      <Text style={s.sectionHint}>
        {lang.code === 'en'
          ? 'Как во вкладке «Учить»: глаголы, грамматика, фразовые глаголы, словообразование.'
          : 'Доступные разделы для языка «' + lang.name + '»: грамматика и книги.'}
      </Text>
      {lang.hasVerbs ? (
        <SetTile
          icon="🔀"
          title="Глаголы (12 времён)"
          subtitle="Склонение глаголов: 12 времён с примерами и проверкой произношения каждой формы."
          info={local.verbs}
          countText={counts.verbs ? plural(counts.verbs, 'глагол', 'глагола', 'глаголов') : ''}
          onPress={() => navigation.navigate('SetsVerbs')}
        />
      ) : null}
      {lang.hasGrammar ? (
        <SetTile
          icon="✍️"
          title="Грамматика"
          subtitle={
            lang.code === 'en'
              ? 'Грамматика Мёрфи и Advanced Grammar in Use: уроки с теорией, таблицами и примерами.'
              : 'Уроки грамматики (' + lang.name + ') от A1 до C2: теория, таблицы и упражнения.'
          }
          info={local.grammar}
          countText={
            counts.grammar
              ? lang.code === 'en'
                ? plural(counts.grammar, 'урок', 'урока', 'уроков') + ' · Мёрфи ' + (counts.grammarMurphy ?? 0) + ' · Advanced ' + (counts.grammarAdvanced ?? 0)
                : plural(counts.grammar, 'урок', 'урока', 'уроков') + ' · A1–C2'
              : ''
          }
          onPress={() => navigation.navigate('SetsGrammar')}
        />
      ) : null}
      {lang.hasPhrasal ? (
        <SetTile
          icon="🔗"
          title="Фразовые глаголы"
          subtitle="Базовые глаголы и связки с уровнем CEFR, примерами и озвучкой."
          info={local.phrasal}
          countText={counts.phrasal ? plural(counts.phrasal, 'связка', 'связки', 'связок') : ''}
          onPress={() => navigation.navigate('SetsPhrasal')}
        />
      ) : null}
      {lang.hasWordFormation ? (
        <SetTile
          icon="🧩"
          title="Словообразование"
          subtitle="Префиксы, суффиксы, конверсия, сложные слова и семейства слов."
          info={local.formation}
          countText={counts.formation ? plural(counts.formation, 'карточка', 'карточки', 'карточек') : ''}
          onPress={() => navigation.navigate('SetsFormation')}
        />
      ) : null}
      <SetTile
        icon="📖"
        title="Книги"
        subtitle="Загрузите свою книгу, читайте постранично, слушайте текст, узнавайте перевод слова долгим удержанием."
        countText="Свои книги · чтение"
        onPress={() => navigation.navigate('Books')}
      />
    </PathScaffold>
  );
}

// ------------------------------------------------------- экран набора ----

type DetailProps = {
  navigation: NativeStackScreenProps<FrequencyStackParams, 'FrequencyHome'>['navigation'];
  kind: Kind;
  setKey: string;
  title: string;
  level?: LevelId;
  /** Промежуточная крошка: «Уровни A1–C2» или «Частотные наборы». */
  group?: { label: string; screen: 'SetsLevels' | 'SetsFrequency' };
  crumbLabel?: string;
};

function subtitleFor(item: PathItem): string {
  if (item.kind === 'word') return [item.translation, item.ipa].filter(Boolean).join(' · ');
  if (item.kind === 'verb') {
    const forms = [item.lemma ?? item.label, item.v2 || '—', item.v3 || '—'].join(' – ');
    return [item.translation, forms].filter(Boolean).join(' · ');
  }
  if (item.kind === 'phrasal') return item.translation ?? '';
  if (item.kind === 'formation') return item.translation ?? '';
  return item.level ? `уровень ${item.level}` : '';
}

function noteFor(item: PathItem): string | undefined {
  if (item.kind === 'word') {
    return [item.topic, item.rank ? `ранг ${item.rank}` : '', item.freqTag && item.freqTag !== 'dev-interview' ? item.freqTag : '']
      .filter(Boolean)
      .join(' · ') || undefined;
  }
  if (item.kind === 'verb') return `${item.irregular ? 'Неправильный' : 'Правильный'} · 12 времён${item.cefr ? ` · ${item.cefr}` : ''}`;
  if (item.kind === 'grammar') return [item.grammarSource === 'advanced' ? 'Advanced' : 'Мёрфи', item.topic, item.detail].filter(Boolean).join(' · ');
  return item.detail;
}

function SetDetail({ navigation, kind, setKey, title, level, group, crumbLabel }: DetailProps) {
  const s = useSkinStyles(makeStyles);
  const { lang } = useStudyLanguage();
  useProgressVersion();
  const marksVersion = useSortMarksVersion();
  const [items, setItems] = useState<PathItem[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; title: string; icon?: string }>>([]);
  const [offline, setOffline] = useState(false);
  const [lockHint, setLockHint] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [shown, setShown] = useState(PAGE);
  const [view, setView] = useState<SortView>('main');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<NodeStatus | 'all'>('all');
  const [verbKind, setVerbKind] = useState<'all' | 'irregular' | 'regular'>('all');
  const [grammarSource, setGrammarSource] = useState<'all' | 'murphy' | 'advanced'>('all');
  const [category, setCategory] = useState<string>('all');
  const [levelFilter, setLevelFilter] = useState<string>('all');

  const block: BlockKind =
    kind === 'cefr' ? 'words' : kind === 'frequency' ? 'frequency' : kind === 'verbs' ? 'verbs' : kind;

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const done = (list: PathItem[], off: boolean) => {
      if (!alive) return;
      registerItems(list, { block, level });
      setItems(list);
      setOffline(off);
      setLoading(false);
    };
    if (kind === 'cefr' && level) {
      void loadCefrSet(level, false, lang.code).then((r) => {
        done(r.items, r.offline);
        if (alive) setLockHint(!r.unlocked ? r.hint || 'Уровень ещё закрыт на сервере.' : null);
      });
    } else if (kind === 'frequency') {
      void loadFreqSet(setKey.replace(/^freq:/, ''), lang.code).then((r) => done(r.items, r.offline));
    } else if (kind === 'verbs') {
      void loadVerbsSet().then((r) => done(r.items, r.offline));
    } else if (kind === 'grammar') {
      void loadGrammarSet(false, lang.code).then((r) => done(r.items, r.offline));
    } else if (kind === 'phrasal') {
      void loadPhrasalSet().then((r) => done(r.items, r.offline));
    } else {
      void loadFormationSet().then((r) => {
        done(r.items, r.offline);
        if (alive) setCategories(r.categories);
      });
    }
    return () => {
      alive = false;
    };
  }, [kind, setKey, level, block, lang.code]);

  const counts = countSortMarks(setKey, items);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = itemsForView(setKey, items, view);
    if (q) {
      list = list.filter((it) =>
        [it.label, it.translation, it.detail, it.lemma, it.v2, it.v3, it.topic]
          .filter(Boolean)
          .some((x) => String(x).toLowerCase().includes(q)),
      );
    }
    if (status !== 'all') list = list.filter((it) => itemStatus(it).status === status);
    if (kind === 'verbs' && verbKind !== 'all') {
      list = list.filter((it) => (verbKind === 'irregular' ? !!it.irregular : !it.irregular));
    }
    if (kind === 'grammar' && grammarSource !== 'all') {
      list = list.filter((it) => (it.grammarSource ?? 'murphy') === grammarSource);
    }
    if (kind === 'formation' && category !== 'all') list = list.filter((it) => it.topic === category);
    if ((kind === 'grammar' || kind === 'phrasal' || kind === 'formation' || kind === 'verbs') && levelFilter !== 'all') {
      list = list.filter((it) => (it.level || it.cefr || '').toUpperCase().startsWith(levelFilter));
    }
    return list;
    // marksVersion: свайпнутая карточка сразу уходит из своего списка
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, view, query, status, verbKind, grammarSource, category, levelFilter, kind, setKey, marksVersion]);

  useEffect(() => {
    setShown(PAGE);
  }, [view, query, status, verbKind, grammarSource, category, levelFilter]);

  const slice = filtered.slice(0, shown);
  const info = aggregate(items.map(itemStatus));

  const open = (item: PathItem) => {
    registerItems(filtered, { block, level });
    navigation.navigate('WordCardPath', {
      itemKey: item.key,
      level: kind === 'cefr' ? level : undefined,
      origin: 'sets',
      setTitle: crumbLabel ?? title,
      setGroup: group?.label,
    });
  };

  const swipe = (item: PathItem, dir: 'left' | 'right') => applySortMark(setKey, item, swipeTarget(view, dir), view);

  const rightLabel = view === 'main' ? 'ЗНАЮ' : 'В ОСНОВНОЙ';
  const leftLabel = view === 'main' ? 'НЕ ЗНАЮ' : 'В ОСНОВНОЙ';
  const fbRight = view === 'main' ? '✓' : '↩';
  const fbLeft = view === 'main' ? '✗' : '↩';

  const levels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

  return (
    <PathScaffold
      title={title}
      crumbs={[
        { label: 'Наборы', onPress: () => navigation.navigate('FrequencyHome') },
        ...(group ? [{ label: group.label, onPress: () => navigation.navigate(group.screen) }] : []),
        { label: crumbLabel ?? title },
      ]}
      onBack={() => navigation.goBack()}
      offline={offline}
    >
      {lockHint ? <Notice tone="warn" text={`${lockHint} Набор можно открыть для просмотра.`} /> : null}

      <View style={s.plates}>
        {(['main', 'known', 'unknown'] as SortView[]).map((v) => {
          const active = view === v;
          return (
            <Pressable
              key={v}
              onPress={() => setView(v)}
              style={[s.plate, active && (v === 'unknown' ? s.plateUnknown : v === 'known' ? s.plateKnown : s.plateActive)]}
            >
              <Text style={[s.plateLabel, active && s.plateLabelActive]}>{SORT_VIEW_LABELS[v]}</Text>
              <Text style={[s.plateCount, active && s.plateLabelActive]}>{counts[v]}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={s.swipeHint}>
        {view === 'main'
          ? 'Свайп вправо — «Знаю», влево — «Не знаю». Нажмите на карточку, чтобы открыть дорожку.'
          : 'Свайп в любую сторону — вернуть в основной список (в конец списка).'}
      </Text>

      <TextInput
        style={s.search}
        value={query}
        onChangeText={setQuery}
        placeholder={translateUi("🔍 Поиск по слову или переводу")}
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
      />

      {kind === 'verbs' ? (
        <View style={s.filters}>
          <Chip label="Все глаголы" active={verbKind === 'all'} onPress={() => setVerbKind('all')} />
          <Chip
            label={`Неправильные · ${items.filter((x) => x.irregular).length}`}
            active={verbKind === 'irregular'}
            onPress={() => setVerbKind('irregular')}
          />
          <Chip
            label={`Правильные · ${items.filter((x) => !x.irregular).length}`}
            active={verbKind === 'regular'}
            onPress={() => setVerbKind('regular')}
          />
        </View>
      ) : null}
      {kind === 'grammar' && lang.code === 'en' ? (
        <View style={s.filters}>
          <Chip label="Все" active={grammarSource === 'all'} onPress={() => setGrammarSource('all')} />
          <Chip
            label={`Грамматика Мёрфи · ${items.filter((x) => x.grammarSource !== 'advanced').length}`}
            active={grammarSource === 'murphy'}
            onPress={() => setGrammarSource('murphy')}
          />
          <Chip
            label={`Advanced · ${items.filter((x) => x.grammarSource === 'advanced').length}`}
            active={grammarSource === 'advanced'}
            onPress={() => setGrammarSource('advanced')}
          />
        </View>
      ) : null}
      {kind === 'formation' && categories.length ? (
        <View style={s.filters}>
          <Chip label="Все категории" active={category === 'all'} onPress={() => setCategory('all')} />
          {categories.map((c) => (
            <Chip
              key={c.id}
              label={`${c.icon ? `${c.icon} ` : ''}${c.title}`}
              active={category === c.id}
              onPress={() => setCategory(c.id)}
            />
          ))}
        </View>
      ) : null}
      {kind === 'grammar' || kind === 'phrasal' || kind === 'formation' ? (
        <View style={s.filters}>
          <Chip label="Все уровни" active={levelFilter === 'all'} onPress={() => setLevelFilter('all')} />
          {levels.map((lv) => (
            <Chip key={lv} label={lv} active={levelFilter === lv} onPress={() => setLevelFilter(lv)} />
          ))}
        </View>
      ) : null}

      <View style={s.filters}>
        <Chip label="Любой статус" active={status === 'all'} onPress={() => setStatus('all')} />
        {(['not_started', 'in_progress', 'needs_review', 'mastered'] as NodeStatus[]).map((st) => (
          <Chip key={st} label={STATUS_LABELS[st]} active={status === st} onPress={() => setStatus(st)} color={STATUS_COLORS[st]} />
        ))}
      </View>

      <View style={s.summary}>
        <Text style={s.muted}>
          Всего: {items.length} · показано {Math.min(shown, filtered.length)} из {filtered.length} · изучено {info.done} ·{' '}
          {info.pct}%
        </Text>
        <ProgressBar pct={info.pct} color={STATUS_COLORS[info.status]} />
      </View>

      {loading ? <Loading text="Загружаем набор…" /> : null}
      {!loading && filtered.length === 0 ? (
        <Text style={s.muted}>
          {view === 'main'
            ? 'Здесь пока пусто.'
            : 'Здесь пока пусто — верните карточки свайпом в основной список.'}
        </Text>
      ) : null}

      {slice.map((item, i) => {
        const st = itemStatus(item);
        const mark = getSortMark(setKey, item);
        const common = {
          index: i + 1,
          accent: STATUS_COLORS[st.status],
          onPress: () => open(item),
          onSwipeRight: () => swipe(item, 'right'),
          onSwipeLeft: () => swipe(item, 'left'),
          rightLabel,
          leftLabel,
          fallbackRightLabel: fbRight,
          fallbackLeftLabel: fbLeft,
        };
        if (item.kind === 'grammar') {
          return (
            <SwipeGrammarLesson
              key={`${view}:${item.key}:${mark}`}
              lesson={{
                id: item.sourceId ?? item.key,
                title: item.label,
                level: item.level,
                module: lang.code === 'en' ? (item.grammarSource === 'advanced' ? 'Advanced' : 'Мёрфи') : (item.topic || lang.name),
                summary: item.detail,
              }}
              {...common}
            />
          );
        }
        return (
          <SwipeWordRow
            key={`${view}:${item.key}:${mark}`}
            word={item.label}
            translation={subtitleFor(item)}
            note={noteFor(item)}
            {...common}
          />
        );
      })}

      {shown < filtered.length ? (
        <Pressable onPress={() => setShown(shown + PAGE)} style={s.more}>
          <Text style={s.moreText}>Показать ещё {Math.min(PAGE, filtered.length - shown)} из {filtered.length - shown}</Text>
        </Pressable>
      ) : null}
    </PathScaffold>
  );
}

type Nav = NativeStackScreenProps<FrequencyStackParams, 'FrequencyHome'>['navigation'];

/** Подэкран «Наборы › Уровни A1–C2»: плашки восьми уровней. */
export function SetsLevelsScreen({ navigation }: NativeStackScreenProps<FrequencyStackParams, 'SetsLevels'>) {
  const s = useSkinStyles(makeStyles);
  const { lang } = useStudyLanguage();
  const [hub, setHub] = useState<HubData | null>(null);
  useEffect(() => {
    let alive = true;
    void loadSetsHub(lang.code).then((h) => {
      if (alive) setHub(h);
    });
    return () => {
      alive = false;
    };
  }, [lang.code]);
  return (
    <PathScaffold
      title={'Уровни A1–C2 · ' + lang.flag}
      crumbs={[{ label: 'Наборы', onPress: () => navigation.navigate('FrequencyHome') }, { label: 'Уровни A1–C2' }]}
      onBack={() => navigation.goBack()}
      offline={hub?.offline}
    >
      <Text style={s.sectionHint}>
        {lang.cefrLevels.length === 8
          ? 'Восемь уровней. Нажмите уровень, чтобы открыть его слова.'
          : 'Шесть уровней CEFR (' + lang.name + '). Нажмите уровень, чтобы открыть его слова.'}
      </Text>
      {!hub ? <Loading text="Загружаем уровни…" /> : null}
      <View style={s.grid}>
        {lang.cefrLevels.map((level) => {
          const row = hub?.cefr.find((r) => r.id === level);
          return (
            <View key={level} style={s.gridItem}>
              <SetTile
                compact
                icon="🎓"
                title={LEVEL_TITLES[level]}
                subtitle={row ? plural(row.total ?? 0, 'слово', 'слова', 'слов') : '…'}
                info={row ? serverInfo(row.known ?? 0, row.total ?? 0, row.pct) : null}
                countText={row ? `знаю ${row.known ?? 0} из ${row.total ?? 0}` : ''}
                locked={row ? row.unlocked === false : false}
                lockHint={row?.hint}
                onPress={() => navigation.navigate('SetsCefr', { level })}
              />
            </View>
          );
        })}
      </View>
    </PathScaffold>
  );
}

/** Подэкран «Наборы › Частотные наборы»: плашки частотных наборов. */
export function SetsFrequencyListScreen({ navigation }: NativeStackScreenProps<FrequencyStackParams, 'SetsFrequency'>) {
  const s = useSkinStyles(makeStyles);
  const { lang } = useStudyLanguage();
  const [hub, setHub] = useState<HubData | null>(null);
  useEffect(() => {
    let alive = true;
    void loadSetsHub(lang.code).then((h) => {
      if (alive) setHub(h);
    });
    return () => {
      alive = false;
    };
  }, [lang.code]);
  const freqRows: EnglishSet[] = hub?.sets?.length
    ? hub.sets
    : lang.code === 'en'
      ? FREQ_SETS.map((f) => ({ id: f.id, title: f.title, total: 0, known: 0, unlocked: true }))
      : [];
  return (
    <PathScaffold
      title={lang.setsTitle}
      crumbs={[{ label: 'Наборы', onPress: () => navigation.navigate('FrequencyHome') }, { label: lang.setsTitle }]}
      onBack={() => navigation.goBack()}
      offline={hub?.offline}
    >
      <Text style={s.sectionHint}>{lang.setsSubtitle}</Text>
      {!hub ? <Loading text="Загружаем наборы…" /> : null}
      {freqRows.map((set) => (
        <SetTile
          key={set.id}
          icon={set.id === 'dev-interview' ? '💻' : '🔤'}
          title={FREQ_TITLES[set.id] ?? set.title ?? set.name ?? set.id}
          subtitle={FREQ_SUBS[set.id] ?? `Набор ${set.id}`}
          info={serverInfo(set.known ?? 0, set.total ?? 0, set.pct)}
          countText={set.total ? `${plural(set.total, 'слово', 'слова', 'слов')} · знаю ${set.known ?? 0}` : ''}
          locked={set.unlocked === false}
          lockHint={set.hint}
          onPress={() =>
            navigation.navigate('FrequencySet', {
              setId: set.id,
              title: FREQ_TITLES[set.id] ?? set.title ?? set.name ?? set.id,
            })
          }
        />
      ))}
    </PathScaffold>
  );
}

export function SetsCefrScreen({ navigation, route }: NativeStackScreenProps<FrequencyStackParams, 'SetsCefr'>) {
  const { level } = route.params;
  return (
    <SetDetail
      navigation={navigation as unknown as Nav}
      kind="cefr"
      level={level}
      setKey={`cefr:${level}`}
      title={`${LEVEL_TITLES[level]} · слова уровня`}
      crumbLabel={level}
      group={{ label: 'Уровни A1–C2', screen: 'SetsLevels' }}
    />
  );
}

export function SetsFrequencyScreen({ navigation, route }: NativeStackScreenProps<FrequencyStackParams, 'FrequencySet'>) {
  const { setId, title } = route.params;
  return (
    <SetDetail
      navigation={navigation as unknown as Nav}
      kind="frequency"
      setKey={`freq:${setId}`}
      title={title}
      crumbLabel={FREQ_SHORT[setId] ?? title}
      group={{ label: 'Частотные наборы', screen: 'SetsFrequency' }}
    />
  );
}

export function SetsVerbsScreen({ navigation }: NativeStackScreenProps<FrequencyStackParams, 'SetsVerbs'>) {
  return <SetDetail navigation={navigation as unknown as Nav} kind="verbs" setKey="verbs" title="Глаголы (12 времён)" />;
}

export function SetsGrammarScreen({ navigation }: NativeStackScreenProps<FrequencyStackParams, 'SetsGrammar'>) {
  return <SetDetail navigation={navigation as unknown as Nav} kind="grammar" setKey="grammar" title="Грамматика" />;
}

export function SetsPhrasalScreen({ navigation }: NativeStackScreenProps<FrequencyStackParams, 'SetsPhrasal'>) {
  return <SetDetail navigation={navigation as unknown as Nav} kind="phrasal" setKey="phrasal" title="Фразовые глаголы" />;
}

export function SetsFormationScreen({ navigation }: NativeStackScreenProps<FrequencyStackParams, 'SetsFormation'>) {
  return <SetDetail navigation={navigation as unknown as Nav} kind="formation" setKey="formation" title="Словообразование" />;
}

const makeStyles = () =>
  StyleSheet.create({
    section: { color: colors.muted, fontSize: 13, fontWeight: '800', letterSpacing: 1, marginTop: 14, marginBottom: 4 },
    sectionHint: { color: colors.muted, fontSize: 13, lineHeight: 18, marginBottom: 10 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
    gridItem: { width: '50%', paddingHorizontal: 4 },
    tile: {
      backgroundColor: colors.card,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: 14,
      padding: 12,
      marginBottom: 10,
      gap: 8,
    },
    tileCompact: { minHeight: 128 },
    tileTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    tileIcon: { fontSize: 26 },
    tileTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
    tileSub: { color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 2 },
    tileArrow: { color: colors.accent, fontSize: 26, fontWeight: '700' },
    tileMetaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
    tileMeta: { color: colors.muted, fontSize: 12 },
    lockHint: { color: STATUS_COLORS.needs_review, fontSize: 12, lineHeight: 16 },
    plates: { flexDirection: 'row', gap: 8, marginBottom: 8 },
    plate: {
      flex: 1,
      alignItems: 'center',
      backgroundColor: colors.card,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: 12,
      paddingVertical: 10,
      paddingHorizontal: 4,
      minHeight: 64,
      justifyContent: 'center',
    },
    plateActive: { backgroundColor: colors.accent, borderColor: colors.accent },
    plateKnown: { backgroundColor: STATUS_COLORS.mastered, borderColor: STATUS_COLORS.mastered },
    plateUnknown: { backgroundColor: STATUS_COLORS.needs_review, borderColor: STATUS_COLORS.needs_review },
    plateLabel: { color: colors.muted, fontSize: 13, fontWeight: '700', textAlign: 'center' },
    plateLabelActive: { color: '#FFFFFF' },
    plateCount: { color: colors.text, fontSize: 22, fontWeight: '800', marginTop: 2 },
    swipeHint: { color: colors.muted, fontSize: 13, lineHeight: 18, marginBottom: 8 },
    search: {
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      color: colors.text,
      backgroundColor: colors.card,
      fontSize: 16,
      marginBottom: 8,
    },
    filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
    summary: { gap: 4, marginBottom: 10 },
    muted: { color: colors.muted, fontSize: 13, marginBottom: 6 },
    more: { padding: 14, alignItems: 'center' },
    moreText: { color: colors.accent, fontWeight: '700' },
  });
