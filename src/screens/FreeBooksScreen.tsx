/**
 * «Каталог книг A1–C2» — единый поиск по открытым источникам и издательским сериям
 * адаптированных книг (graded readers).
 *
 *  - живой поиск Project Gutenberg через общий сервер (/api/catalog/gutenberg/*):
 *    популярные, поиск, подборки по уровню; «Открыть в читалке» — сервер сам скачивает
 *    книгу на полку пилота и открывается читалка;
 *  - встроенный каталог src/books/multiSourceCatalog.ts: Standard Ebooks, Free Graded Readers,
 *    Yak Yacker, StoryWeaver, Readers.lv, oqou (бесплатные) и Oxford Bookworms,
 *    Penguin Readers, Cambridge English Readers (платные, ссылка «Купить у издателя»);
 *  - у каждой карточки — кликабельный бейдж источника (ссылка на сайт платформы).
 *
 * Внешний каталог Gutendex иногда отвечает с перебоями, поэтому при ошибке запросы
 * повторяются, поиск повторяется без фильтра языка, а подборка по уровню берётся
 * из кураторской полки каталога.
 */
import { translateUi } from '../i18n/LanguageContext';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';
import { TextInput } from '../ui/TextInput';
import { Text } from '../i18n/T';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { catalogCefr, catalogPopular, catalogSearch, importCatalogBook } from '../api/client';
import type { CatalogBook, CatalogPage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useStudyLanguage } from '../curriculum/languageStore';
import { ensureBookCefr } from '../books/bookStore';
import { CEFR_COLORS } from '../books/cefrEstimator';
import type { CefrLevel } from '../books/cefrEstimator';
import { CATALOG_SOURCES, SOURCE_BY_ID, searchMultiSourceCatalog } from '../books/multiSourceCatalog';
import type { CatalogEntry, CatalogLevel } from '../books/multiSourceCatalog';
import { PathScaffold } from '../components/PathScaffold';
import type { BasketStackParams, FrequencyStackParams } from '../navigation/types';
import { colors, useSkinStyles } from '../theme';
import { Button, Chip, Notice } from '../ui/kit';

type Mode = 'popular' | 'search' | 'cefr';

const LANGS = [
  { id: '', label: 'Любой' },
  { id: 'en', label: 'English' },
  { id: 'de', label: 'Deutsch' },
  { id: 'fr', label: 'Français' },
  { id: 'es', label: 'Español' },
  { id: 'it', label: 'Italiano' },
];
const LEVELS: CatalogLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function retry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i += 1) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      if (i < tries - 1) await sleep(700);
    }
  }
  throw last;
}

const byLang = (rows: CatalogBook[], lang: string) =>
  lang ? rows.filter((b) => !b.languages?.length || b.languages.includes(lang)) : rows;

async function popularSafe(page: number, lang: string): Promise<CatalogPage> {
  try {
    return await retry(() => catalogPopular(page, lang));
  } catch (e) {
    if (!lang) throw e;
    const d = await retry(() => catalogPopular(page, ''));
    return { ...d, results: byLang(d.results, lang) };
  }
}

async function searchSafe(q: string, page: number, lang: string): Promise<CatalogPage> {
  try {
    return await retry(() => catalogSearch(q, page, lang));
  } catch (e) {
    if (!lang) throw e;
    const d = await retry(() => catalogSearch(q, page, ''));
    return { ...d, results: byLang(d.results, lang) };
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('catalog timeout')), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

async function cefrSafe(level: string, page: number, lang: string): Promise<CatalogPage> {
  try {
    return await withTimeout(catalogCefr(level, page, lang), 12000);
  } catch (e) {
    const list = searchMultiSourceCatalog('', { level: level as CatalogLevel }).filter((x) => x.gutenbergId);
    if (page > 1 || !list.length || (lang && lang !== 'en')) throw e;
    const results: CatalogBook[] = list.map((c) => ({
      id: c.gutenbergId as number,
      title: c.title,
      authors: c.author,
      languages: ['en'],
      cefr: level,
    }));
    return { results, count: results.length, query: level, next: false };
  }
}

const openUrl = (url: string) => {
  void Linking.openURL(url).catch(() => undefined);
};

function LevelBadge({ level, styles }: { level: string; styles: { levelBadge: object; levelBadgeText: object } }) {
  const color = CEFR_COLORS[level as CefrLevel] ?? colors.accent;
  return (
    <View style={[styles.levelBadge, { backgroundColor: color }]}>
      <Text style={styles.levelBadgeText}>{level}</Text>
    </View>
  );
}

export function FreeBooksScreen({
  navigation,
  route,
}:
  | NativeStackScreenProps<FrequencyStackParams, 'FreeBooks'>
  | NativeStackScreenProps<BasketStackParams, 'FreeBooks'>) {
  const s = useSkinStyles(makeStyles);
  const { pilot } = useAuth();
  const params = (route.params ?? {}) as { fromBasket?: boolean };
  const fromBasket = !!params.fromBasket;
  const isTeacher = !!(pilot?.is_teacher || pilot?.is_developer);
  const nav = navigation as unknown as { navigate: (screen: string, p?: object) => void; goBack: () => void };

  const { lang: studyLang } = useStudyLanguage();
  const [mode, setMode] = useState<Mode>('popular');
  const [lang, setLang] = useState<string>(studyLang.gutenbergLang);
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [levelFilter, setLevelFilter] = useState<CatalogLevel | ''>('');
  const [showPaid, setShowPaid] = useState(false);
  const [page, setPage] = useState(1);
  const [books, setBooks] = useState<CatalogBook[]>([]);
  const [count, setCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const seq = useRef(0);

  const load = useCallback(
    async (nextMode: Mode, nextPage: number, append: boolean, opts: { lang?: string; level?: string; query?: string } = {}) => {
      const my = ++seq.current;
      const useLang = opts.lang ?? lang;
      const useLevel = opts.level ?? levelFilter;
      const useQuery = (opts.query ?? submitted).trim();
      setError(null);
      setLoading(true);
      if (!append) {
        setBooks([]);
        setCount(0);
        setHasMore(false);
      }
      try {
        const data =
          nextMode === 'search'
            ? await searchSafe(useQuery, nextPage, useLang)
            : nextMode === 'cefr'
              ? await cefrSafe(useLevel, nextPage, useLang)
              : await popularSafe(nextPage, useLang);
        if (my !== seq.current) return;
        setBooks((prev) => (append ? [...prev, ...data.results] : data.results));
        setCount(data.count);
        setHasMore(!!data.next);
        setPage(nextPage);
      } catch (e) {
        if (my === seq.current) {
          const msg = e instanceof Error ? e.message : String(e);
          setError(
            msg.includes('unreachable') || msg.includes('503') || msg.includes('timeout')
              ? 'Живой каталог Project Gutenberg сейчас не отвечает. Ниже — книги Gutenberg из нашего каталога и другие источники.'
              : 'Каталог Project Gutenberg недоступен: ' + msg,
          );
        }
      } finally {
        if (my === seq.current) setLoading(false);
      }
    },
    [lang, levelFilter, submitted],
  );

  const booted = useRef(false);
  const lastStudyLang = useRef(studyLang.gutenbergLang);
  useEffect(() => {
    if (!booted.current) {
      booted.current = true;
      lastStudyLang.current = studyLang.gutenbergLang;
      void load('popular', 1, false, { lang: studyLang.gutenbergLang });
      return;
    }
    if (lastStudyLang.current !== studyLang.gutenbergLang) {
      lastStudyLang.current = studyLang.gutenbergLang;
      setLang(studyLang.gutenbergLang);
      void load('popular', 1, false, { lang: studyLang.gutenbergLang });
    }
  }, [load, studyLang.gutenbergLang]);

  /** Пересчитать режим живого Gutenberg по текущим фильтрам. */
  const refreshLive = (q: string, lv: CatalogLevel | '', nextLang = lang) => {
    if (q.trim()) {
      setMode('search');
      void load('search', 1, false, { query: q, lang: nextLang });
    } else if (lv) {
      setMode('cefr');
      void load('cefr', 1, false, { level: lv, lang: nextLang });
    } else {
      setMode('popular');
      void load('popular', 1, false, { lang: nextLang });
    }
  };

  const submitSearch = () => {
    const q = query.trim();
    setSubmitted(q);
    setStatus('');
    refreshLive(q, levelFilter);
  };

  const clearSearch = () => {
    setQuery('');
    setSubmitted('');
    refreshLive('', levelFilter);
  };

  const pickLevel = (lv: CatalogLevel | '') => {
    setLevelFilter(lv);
    refreshLive(submitted, lv);
  };

  const importBook = async (id: number, title: string, bookLang?: string) => {
    setError(null);
    setStatus('');
    setBusyId(id);
    try {
      const imported = await importCatalogBook(id, { title, lang: lang || bookLang || 'en' });
      setStatus('«' + imported.title + '» на полке — определяем уровень CEFR и открываем чтение.');
      void ensureBookCefr(imported.text_id);
      nav.navigate('BookReader', { id: imported.text_id, title: imported.title, position: 0, fromBasket });
    } catch (e) {
      setError('Не удалось скачать книгу: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusyId(null);
    }
  };

  const local = useMemo(
    () => searchMultiSourceCatalog(submitted, { level: levelFilter, access: 'free' }),
    [submitted, levelFilter],
  );
  // Платные издательские серии спрятаны под кнопкой «Платные книги»; учитывают поиск и уровень.
  const paidEntries = useMemo(
    () => searchMultiSourceCatalog(submitted, { level: levelFilter, access: 'paid' }),
    [submitted, levelFilter],
  );
  const liveIds = useMemo(() => new Set(books.map((b) => b.id)), [books]);
  // Из встроенного каталога показываем Gutenberg-книги только если их нет в живой выдаче.
  const localShown = local.filter((e) => !(e.gutenbergId && liveIds.has(e.gutenbergId)));
  const gutLevel = (id: number): CatalogLevel | undefined =>
    searchMultiSourceCatalog('').find((e) => e.gutenbergId === id)?.level;

  const rootLabel = fromBasket ? (isTeacher ? 'Корзина ДЗ' : 'Задания') : 'Наборы';
  const gut = SOURCE_BY_ID.gutenberg;

  const renderEntry = (e: CatalogEntry) => {
    const src = SOURCE_BY_ID[e.source];
    const paid = src.access === 'paid';
    return (
      <View key={e.id} style={s.card}>
        <View style={s.cardHead}>
          <Text style={[s.cardTitle, { flex: 1 }]}>{e.title}</Text>
          <LevelBadge level={e.level} styles={s} />
        </View>
        <Text style={s.muted}>{e.author}</Text>
        <Text style={s.muted}>{e.note}</Text>
        <View style={s.badges}>
          <Pressable style={[s.srcBadge, paid && s.srcBadgePaid]} onPress={() => openUrl(src.url)} accessibilityRole="link">
            <Text style={s.srcBadgeText}>{src.badge} ↗</Text>
          </Pressable>
          <Text style={s.accessText}>{paid ? '💳 платная серия' : '🆓 бесплатно'}</Text>
        </View>
        {e.gutenbergId ? (
          <Pressable
            style={[s.download, busyId !== null && { opacity: 0.6 }]}
            disabled={busyId !== null}
            onPress={() => void importBook(e.gutenbergId as number, e.title, 'en')}
          >
            {busyId === e.gutenbergId ? <ActivityIndicator color={colors.onAccent} /> : <Text style={s.downloadText}>📖 ОТКРЫТЬ В ЧИТАЛКЕ</Text>}
          </Pressable>
        ) : paid ? (
          <Pressable style={s.buy} onPress={() => openUrl(e.url)}>
            <Text style={s.buyText}>🛒 Купить у издателя</Text>
          </Pressable>
        ) : (
          <>
            <Pressable style={s.site} onPress={() => openUrl(e.url)}>
              <Text style={s.siteText}>🌐 Открыть на сайте</Text>
            </Pressable>
            <Text style={s.hintSmall}>Скачанный на сайте файл TXT / EPUB / PDF можно загрузить в «Мои книги» кнопкой «Загрузить книгу».</Text>
          </>
        )}
      </View>
    );
  };

  return (
    <PathScaffold
      title="Каталог книг A1–C2"
      crumbs={[
        { label: rootLabel, onPress: () => nav.goBack() },
        { label: 'Книги', onPress: () => nav.goBack() },
        { label: 'Каталог A1–C2' },
      ]}
      onBack={() => nav.goBack()}
    >
      {/* Источники книг */}
      <View style={s.sourcesToggleRow}>
        <Pressable
          style={[s.sourcesToggle, sourcesOpen && s.sourcesToggleOpen]}
          onPress={() => setSourcesOpen((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded: sourcesOpen }}
        >
          <Text style={s.sourcesToggleText}>🌐 Источники книг · {CATALOG_SOURCES.length} {sourcesOpen ? '▴' : '▾'}</Text>
        </Pressable>
      </View>
      {sourcesOpen ? (
        <View style={s.sourcesBox}>
          {CATALOG_SOURCES.map((src) => (
            <Pressable key={src.id} style={s.sourceRow} onPress={() => openUrl(src.url)} accessibilityRole="link">
              <Text style={s.srcBadgeText}>{src.badge} ↗</Text>
              <Text style={s.hintSmall}>
                {src.access === 'paid' ? '💳 ' : '🆓 '}
                {src.levels} · {src.note}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {/* Единый поиск */}
      <View style={s.search}>
        <TextInput
          style={s.input}
          placeholder={translateUi("Название, автор или источник")}
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={submitSearch}
          returnKeyType="search"
        />
        <Button title="Найти" disabled={loading && !query.trim()} onPress={submitSearch} />
      </View>
      {submitted ? (
        <View style={s.chips}>
          <Text style={s.muted}>Поиск: «{submitted}»</Text>
          <Chip label="✖ Сбросить" onPress={clearSearch} />
        </View>
      ) : null}

      <Text style={s.label}>Уровень</Text>
      <View style={s.chips}>
        <Chip label="Все" active={!levelFilter} onPress={() => pickLevel('')} />
        {LEVELS.map((lv) => (
          <Chip key={lv} label={lv} active={levelFilter === lv} color={CEFR_COLORS[lv]} onPress={() => pickLevel(lv)} />
        ))}
      </View>

      <Text style={s.label}>Язык живого поиска Gutenberg</Text>
          <View style={s.chips}>
            {LANGS.map((item) => (
              <Chip
                key={item.id || 'any'}
                label={item.label}
                active={lang === item.id}
                onPress={() => {
                  setLang(item.id);
                  if (mode !== 'search' || submitted) refreshLive(submitted, levelFilter, item.id);
                }}
              />
            ))}
      </View>

      {status ? <Text style={s.status}>{status}</Text> : null}
      {error ? (
        <View style={{ marginTop: 8 }}>
          <Notice tone="warn" text={error} />
          <Button small kind="secondary" title="↻ Повторить" onPress={() => refreshLive(submitted, levelFilter)} />
        </View>
      ) : null}

      {/* Живой Project Gutenberg */}
      <>
        <Text style={s.section}>
          🌐 Project Gutenberg · {mode === 'cefr' ? 'подборка ' + levelFilter : mode === 'search' ? 'результаты поиска' : 'популярные'}
            {count ? ' · ' + count : ''}
          </Text>
          {loading && books.length === 0 ? <ActivityIndicator color={colors.accent} /> : null}
          {!loading && books.length === 0 && !error ? <Text style={s.hint}>В живом каталоге ничего не нашлось.</Text> : null}
          {books
            .filter((b) => !levelFilter || !b.cefr || b.cefr.toUpperCase().startsWith(levelFilter) || mode === 'cefr')
            .map((book) => {
              const lv = book.cefr ? book.cefr.toUpperCase().slice(0, 2) : mode === 'cefr' ? levelFilter : gutLevel(book.id);
              return (
                <View key={'live-' + book.id} style={s.card}>
                  <View style={s.cardHead}>
                    <Text style={[s.cardTitle, { flex: 1 }]}>{book.title}</Text>
                    {lv ? <LevelBadge level={lv} styles={s} /> : null}
                  </View>
                  <Text style={s.muted}>
                    {book.authors || 'Автор не указан'}
                    {book.languages?.length ? ' · ' + book.languages.join(', ').toUpperCase() : ''}
                    {book.download_count ? ' · ↓' + book.download_count : ''}
                  </Text>
                  <View style={s.badges}>
                    <Pressable style={s.srcBadge} onPress={() => openUrl(gut.url)} accessibilityRole="link">
                      <Text style={s.srcBadgeText}>{gut.badge} ↗</Text>
                    </Pressable>
                    <Pressable onPress={() => openUrl('https://www.gutenberg.org/ebooks/' + book.id)}>
                      <Text style={s.linkText}>страница книги ↗</Text>
                    </Pressable>
                  </View>
                  <Pressable
                    style={[s.download, busyId !== null && { opacity: 0.6 }]}
                    disabled={busyId !== null}
                    onPress={() => void importBook(book.id, book.title, book.languages?.[0])}
                  >
                    {busyId === book.id ? <ActivityIndicator color={colors.onAccent} /> : <Text style={s.downloadText}>📖 ОТКРЫТЬ В ЧИТАЛКЕ</Text>}
                  </Pressable>
                </View>
              );
            })}
          {hasMore ? (
            <View style={{ marginTop: 10 }}>
              <Button kind="secondary" small title={loading ? 'Загружаем…' : 'Ещё из Gutenberg →'} disabled={loading} onPress={() => void load(mode, page + 1, true)} />
            </View>
          ) : null}
      </>

      {/* Встроенный каталог источников */}
      <Text style={s.section}>
        📚 Каталог источников · {localShown.length}
      </Text>
      {localShown.length === 0 ? <Text style={s.hint}>По этим фильтрам во встроенном каталоге ничего нет.</Text> : null}
      {localShown.map(renderEntry)}

      {/* Платные книги: спрятаны под кнопкой, по умолчанию не показываются */}
      <View style={s.paidToggleRow}>
        <Pressable
          style={[s.paidToggle, showPaid && s.paidToggleOpen]}
          onPress={() => setShowPaid((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded: showPaid }}
        >
          <Text style={s.paidToggleText}>🛒 Платные книги · {paidEntries.length} {showPaid ? '▴' : '▾'}</Text>
        </Pressable>
      </View>
      {showPaid ? (
        <>
          <Text style={s.section}>🏛 Издательские серии (платные) · {paidEntries.length}</Text>
          {paidEntries.length === 0 ? <Text style={s.hint}>По этим фильтрам платных книг нет.</Text> : null}
          {paidEntries.map(renderEntry)}
          <Text style={s.hint}>
            Платные серии адаптированных книг продают издательства — кнопка «Купить у издателя» открывает их официальный каталог.
          </Text>
        </>
      ) : null}

      <Text style={s.hint}>
        Бесплатные книги можно читать на сайте источника, а скачанный файл — загрузить в «Мои книги».
      </Text>
    </PathScaffold>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    lead: { color: colors.muted, fontSize: 15, lineHeight: 21, marginBottom: 8 },
    label: { color: colors.muted, fontSize: 13, fontWeight: '700', marginTop: 8 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6, marginBottom: 4, alignItems: 'center' },
    search: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 10 },
    input: {
      flex: 1,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      color: colors.text,
      backgroundColor: colors.card,
      fontSize: 16,
    },
    status: { color: colors.accent, fontSize: 14, marginTop: 6 },
    section: { color: colors.text, fontSize: 18, fontWeight: '800', marginTop: 16, marginBottom: 4 },
    hint: { color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 6 },
    hintSmall: { color: colors.muted, fontSize: 12, lineHeight: 16, marginTop: 4 },
    card: {
      backgroundColor: colors.card,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: 12,
      padding: 12,
      marginTop: 10,
    },
    cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
    cardTitle: { color: colors.text, fontSize: 16, fontWeight: '700', lineHeight: 22 },
    muted: { color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 4 },
    badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 8 },
    levelBadge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
    levelBadgeText: { color: '#ffffff', fontWeight: '800', fontSize: 13 },
    srcBadge: {
      borderWidth: 1,
      borderColor: colors.accent,
      backgroundColor: colors.accentSoft,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    srcBadgePaid: { borderColor: '#d9822b' },
    srcBadgeText: { color: colors.accent, fontWeight: '700', fontSize: 13 },
    accessText: { color: colors.muted, fontSize: 12 },
    linkText: { color: colors.accent, fontSize: 12, textDecorationLine: 'underline' },
    download: { backgroundColor: colors.accent, borderRadius: 10, marginTop: 8, paddingVertical: 12, alignItems: 'center' },
    downloadText: { color: colors.onAccent, fontSize: 14, fontWeight: '800' },
    site: {
      borderWidth: 1,
      borderColor: colors.accent,
      backgroundColor: colors.cardAlt,
      borderRadius: 10,
      marginTop: 8,
      paddingVertical: 11,
      alignItems: 'center',
    },
    siteText: { color: colors.accent, fontSize: 14, fontWeight: '800' },
    buy: { backgroundColor: '#d9822b', borderRadius: 10, marginTop: 8, paddingVertical: 12, alignItems: 'center' },
    buyText: { color: '#ffffff', fontSize: 15, fontWeight: '800' },
    sourcesToggleRow: { flexDirection: 'row', marginTop: 4, marginBottom: 4 },
    sourcesToggle: {
      borderWidth: 1,
      borderColor: colors.accent,
      backgroundColor: colors.accentSoft,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    sourcesToggleOpen: { backgroundColor: colors.cardAlt },
    sourcesToggleText: { color: colors.accent, fontWeight: '800', fontSize: 14 },
    paidToggleRow: { flexDirection: 'row', marginTop: 16, marginBottom: 4 },
    paidToggle: {
      borderWidth: 1,
      borderColor: '#d9822b',
      backgroundColor: colors.card,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    paidToggleOpen: { backgroundColor: colors.cardAlt },
    paidToggleText: { color: '#d9822b', fontWeight: '800', fontSize: 14 },
    sourcesBox: { gap: 6, marginTop: 6 },
    sourceRow: {
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 10,
      padding: 8,
      backgroundColor: colors.card,
    },
  });
