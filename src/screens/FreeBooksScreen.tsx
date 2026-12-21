/**
 * «Свободные книги из интернета» — перенесено из Star Typing Mobile (FreeBooksScreen):
 * каталог Project Gutenberg через общий сервер (/api/catalog/gutenberg/*): популярные,
 * поиск по названию/автору, подборки по уровню A1…C2. «Скачать на полку» — сервер сам
 * скачивает книгу и кладёт её на полку пилота, после чего открывается читалка.
 *
 * Сейчас внешний каталог Gutendex отвечает с перебоями на запросы с фильтром языка
 * (languages=…) и на подборки по уровню. Поэтому при ошибке «catalog unreachable»:
 *  - поиск/популярные повторяются без фильтра языка, а язык отфильтровывается на клиенте;
 *  - подборка по уровню собирается поиском тех же книг кураторской полки CEFR сервера.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { catalogCefr, catalogPopular, catalogSearch, importCatalogBook } from '../api/client';
import type { CatalogBook, CatalogPage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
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
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/**
 * Кураторская PD-полка CEFR сервера (api_catalog.CEFR_IDS_EN) с названиями — запасной список,
 * когда подборка по уровню на сервере недоступна (Gutendex сейчас отвечает с перебоями).
 * Скачивание идёт по id через тот же импорт, каталог для этого не нужен.
 */
const CEFR_FALLBACK: Record<string, Array<{ id: number; title: string; authors: string }>> = {
  A1: [
    { id: 21, title: 'Three Men in a Boat (To Say Nothing of the Dog)', authors: 'Jerome, Jerome K.' },
    { id: 113, title: 'The Secret Garden', authors: 'Burnett, Frances Hodgson' },
    { id: 2591, title: "Grimms' Fairy Tales", authors: 'Grimm, Jacob; Grimm, Wilhelm' },
    { id: 55, title: 'The Wonderful Wizard of Oz', authors: 'Baum, L. Frank' },
    { id: 301, title: 'The Secret Adversary', authors: 'Christie, Agatha' },
  ],
  A2: [
    { id: 16, title: 'Peter Pan', authors: 'Barrie, J. M.' },
    { id: 11, title: "Alice's Adventures in Wonderland", authors: 'Carroll, Lewis' },
    { id: 12, title: 'Through the Looking-Glass', authors: 'Carroll, Lewis' },
    { id: 74, title: 'The Adventures of Tom Sawyer', authors: 'Twain, Mark' },
    { id: 35, title: 'The Time Machine', authors: 'Wells, H. G.' },
  ],
  B1: [
    { id: 120, title: 'Treasure Island', authors: 'Stevenson, Robert Louis' },
    { id: 215, title: 'The Call of the Wild', authors: 'London, Jack' },
    { id: 76, title: 'Adventures of Huckleberry Finn', authors: 'Twain, Mark' },
    { id: 244, title: 'A Study in Scarlet', authors: 'Doyle, Arthur Conan' },
    { id: 42, title: 'The Strange Case of Dr. Jekyll and Mr. Hyde', authors: 'Stevenson, Robert Louis' },
  ],
  B2: [
    { id: 84, title: 'Frankenstein; or, The Modern Prometheus', authors: 'Shelley, Mary Wollstonecraft' },
    { id: 1342, title: 'Pride and Prejudice', authors: 'Austen, Jane' },
    { id: 1260, title: 'Jane Eyre: An Autobiography', authors: 'Brontë, Charlotte' },
    { id: 174, title: 'The Picture of Dorian Gray', authors: 'Wilde, Oscar' },
    { id: 98, title: 'A Tale of Two Cities', authors: 'Dickens, Charles' },
  ],
  C1: [
    { id: 2701, title: 'Moby Dick; Or, The Whale', authors: 'Melville, Herman' },
    { id: 36, title: 'The War of the Worlds', authors: 'Wells, H. G.' },
    { id: 766, title: 'David Copperfield', authors: 'Dickens, Charles' },
    { id: 730, title: 'Oliver Twist', authors: 'Dickens, Charles' },
    { id: 996, title: 'Don Quixote', authors: 'Cervantes Saavedra, Miguel de' },
  ],
  C2: [
    { id: 4300, title: 'Ulysses', authors: 'Joyce, James' },
    { id: 1727, title: 'The Odyssey', authors: 'Homer' },
    { id: 1497, title: 'The Republic', authors: 'Plato' },
    { id: 1232, title: 'The Prince', authors: 'Machiavelli, Niccolò' },
    { id: 2600, title: 'War and Peace', authors: 'Tolstoy, Leo' },
  ],
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Каталог сейчас отвечает с перебоями — повторяем запрос до 3 раз. */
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
    // Сервер при недоступном Gutendex отвечает около 50 с — не держим пользователя, через 12 с показываем запасную полку.
    return await withTimeout(catalogCefr(level, page, lang), 12000);
  } catch (e) {
    const list = CEFR_FALLBACK[level] ?? [];
    if (page > 1 || !list.length || (lang && lang !== 'en')) throw e;
    const results: CatalogBook[] = list.map((c) => ({
      id: c.id,
      title: c.title,
      authors: c.authors,
      languages: ['en'],
      cefr: level,
    }));
    return { results, count: results.length, query: level, next: false };
  }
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

  const [mode, setMode] = useState<Mode>('popular');
  const [lang, setLang] = useState('en');
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState('A1');
  const [page, setPage] = useState(1);
  const [books, setBooks] = useState<CatalogBook[]>([]);
  const [count, setCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const seq = useRef(0);

  const load = useCallback(
    async (nextMode: Mode, nextPage: number, append: boolean, opts: { lang?: string; level?: string; query?: string } = {}) => {
      const my = ++seq.current;
      const useLang = opts.lang ?? lang;
      const useLevel = opts.level ?? level;
      const useQuery = (opts.query ?? query).trim();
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
            msg.includes('unreachable') || msg.includes('503')
              ? 'Каталог книг в интернете сейчас не отвечает. Попробуйте ещё раз чуть позже или загрузите файл книги с устройства.'
              : 'Каталог недоступен: ' + msg,
          );
        }
      } finally {
        if (my === seq.current) setLoading(false);
      }
    },
    [lang, level, query],
  );

  const booted = useRef(false);
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    void load('popular', 1, false);
  }, [load]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setStatus('');
    if (next === 'popular') void load('popular', 1, false);
    else if (next === 'cefr') void load('cefr', 1, false);
    else setError(null);
  };

  const importBook = async (book: CatalogBook) => {
    setError(null);
    setStatus('');
    setBusyId(book.id);
    try {
      const imported = await importCatalogBook(book.id, { title: book.title, lang: lang || book.languages?.[0] || 'en' });
      setStatus('«' + imported.title + '» на полке — открываем чтение.');
      nav.navigate('BookReader', { id: imported.text_id, title: imported.title, position: 0, fromBasket });
    } catch (e) {
      setError('Не удалось скачать книгу: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusyId(null);
    }
  };

  const rootLabel = fromBasket ? (isTeacher ? 'Корзина ДЗ' : 'Задания') : 'Наборы';

  return (
    <PathScaffold
      title="Свободные книги"
      crumbs={[
        { label: rootLabel, onPress: () => nav.goBack() },
        { label: 'Книги', onPress: () => nav.goBack() },
        { label: 'Из интернета' },
      ]}
      onBack={() => nav.goBack()}
    >
      <Text style={s.lead}>
        Каталог Project Gutenberg. Выберите книгу — сервер скачает её и положит на вашу полку, здесь же можно будет читать.
      </Text>

      <Text style={s.label}>Язык</Text>
      <View style={s.chips}>
        {LANGS.map((item) => (
          <Chip
            key={item.id || 'any'}
            label={item.label}
            active={lang === item.id}
            onPress={() => {
              setLang(item.id);
              if (mode !== 'search' || query.trim()) void load(mode, 1, false, { lang: item.id });
            }}
          />
        ))}
      </View>

      <View style={s.chips}>
        <Chip label="Популярные" active={mode === 'popular'} onPress={() => switchMode('popular')} />
        <Chip label="🔎 Поиск" active={mode === 'search'} onPress={() => switchMode('search')} />
        <Chip label="По уровню" active={mode === 'cefr'} onPress={() => switchMode('cefr')} />
      </View>

      {mode === 'search' ? (
        <View style={s.search}>
          <TextInput
            style={s.input}
            placeholder="Название или автор"
            placeholderTextColor={colors.muted}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => query.trim() && void load('search', 1, false)}
            returnKeyType="search"
          />
          <Button title="Найти" disabled={!query.trim() || loading} onPress={() => void load('search', 1, false)} />
        </View>
      ) : null}

      {mode === 'cefr' ? (
        <View style={s.chips}>
          {LEVELS.map((item) => (
            <Chip
              key={item}
              label={item}
              active={level === item}
              onPress={() => {
                setLevel(item);
                void load('cefr', 1, false, { level: item });
              }}
            />
          ))}
        </View>
      ) : null}

      {status ? <Text style={s.status}>{status}</Text> : null}
      {error ? (
        <View style={{ marginTop: 8 }}>
          <Notice tone="warn" text={error} />
          <Button small kind="secondary" title="↻ Повторить" onPress={() => void load(mode, 1, false)} />
        </View>
      ) : null}

      <Text style={s.section}>
        {mode === 'cefr' ? 'Подборка ' + level : mode === 'search' ? 'Результаты' : 'Популярные'}
        {count ? ' · ' + count : ''}
      </Text>
      {loading && books.length === 0 ? <ActivityIndicator color={colors.accent} /> : null}
      {!loading && books.length === 0 && !error && (mode !== 'search' || query.trim()) ? (
        <Text style={s.hint}>Ничего не нашлось — попробуйте другой запрос или язык.</Text>
      ) : null}
      {mode === 'search' && !query.trim() && books.length === 0 ? (
        <Text style={s.hint}>Введите название или автора и нажмите «Найти».</Text>
      ) : null}

      {books.map((book) => (
        <View key={book.id + '-' + (book.cefr ?? '')} style={s.card}>
          <Text style={s.cardTitle}>{book.title}</Text>
          <Text style={s.muted}>
            {book.authors || 'Автор не указан'}
            {book.languages?.length ? ' · ' + book.languages.join(', ').toUpperCase() : ''}
            {book.download_count ? ' · ↓' + book.download_count : ''}
          </Text>
          {book.cefr ? <Text style={s.badge}>{book.cefr}</Text> : null}
          <Pressable style={[s.download, busyId !== null && { opacity: 0.6 }]} disabled={busyId !== null} onPress={() => void importBook(book)}>
            {busyId === book.id ? <ActivityIndicator color={colors.onAccent} /> : <Text style={s.downloadText}>⇩ СКАЧАТЬ НА ПОЛКУ</Text>}
          </Pressable>
        </View>
      ))}

      {hasMore ? (
        <View style={{ marginTop: 10 }}>
          <Button kind="secondary" small title={loading ? 'Загружаем…' : 'Ещё →'} disabled={loading} onPress={() => void load(mode, page + 1, true)} />
        </View>
      ) : null}

      <Text style={s.hint}>Книги общественного достояния · скачивание и очистку текста делает сервер, как в веб-версии.</Text>
    </PathScaffold>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    lead: { color: colors.muted, fontSize: 15, lineHeight: 21, marginBottom: 8 },
    label: { color: colors.muted, fontSize: 13, fontWeight: '700', marginTop: 6 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6, marginBottom: 4 },
    search: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 8 },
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
    card: {
      backgroundColor: colors.card,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: 12,
      padding: 12,
      marginTop: 10,
    },
    cardTitle: { color: colors.text, fontSize: 16, fontWeight: '700', lineHeight: 22 },
    muted: { color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 4 },
    badge: {
      alignSelf: 'flex-start',
      color: colors.accent,
      backgroundColor: colors.accentSoft,
      borderRadius: 8,
      fontWeight: '700',
      marginTop: 6,
      paddingHorizontal: 8,
      paddingVertical: 3,
      overflow: 'hidden',
    },
    download: { backgroundColor: colors.accent, borderRadius: 10, marginTop: 8, paddingVertical: 12, alignItems: 'center' },
    downloadText: { color: colors.onAccent, fontSize: 14, fontWeight: '800' },
  });
