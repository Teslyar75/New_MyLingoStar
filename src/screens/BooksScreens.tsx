/**
 * Раздел «Книги» (вкладка «Наборы» и «Корзина ДЗ»):
 *  - полка книг и загрузка файла (.txt/.md/.html/.epub/.fb2/.pdf) — тот же серверный API,
 *    что и в Star Typing Mobile (/api/texts/upload, /api/library);
 *  - читалка постранично с нумерованными абзацами ¶1, ¶2…, озвучкой, переводом слова
 *    по долгому удержанию и свайпом «Знаю / Не знаю» (слово остаётся в тексте);
 *  - преподаватель: «Задать абзацы как ДЗ» (выбор абзацев, число качественных прочтений,
 *    время на прочтение, ученики);
 *  - ученик: экран ДЗ по чтению — абзацы, таймер, микрофон, счётчик качественных прочтений.
 */
import { useFocusEffect } from '@react-navigation/native';
import * as DocumentPicker from 'expo-document-picker';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import {
  bookContent,
  libraryBooks,
  pilotRoster,
  practiceAttempt,
  practiceTask,
  saveBookPosition,
  teacherStudents,
  uploadBook,
} from '../api/client';
import type { BookFile, LibraryBook, PracticeTask } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { BookParagraphText } from '../components/BookParagraphText';
import { BookWordSheet } from '../components/BookWordSheet';
import { PathScaffold } from '../components/PathScaffold';
import { PronunciationCheck } from '../components/PronunciationCheck';
import {
  READ_PASS_SCORE,
  assignBookHomework,
  decodeBookHomeworkItem,
  deleteLibraryBook,
  ensureBookCefr,
  loadBookCefr,
  loadBookMarks,
  rateBookText,
  useBookCefrVersion,
  loadBookStats,
  loadLastPage,
  loadReadingProgress,
  saveBookStats,
  saveLastPage,
  saveReadingProgress,
} from '../books/bookStore';
import type { BookHomework, ReadingProgress } from '../books/bookStore';
import { CEFR_COLORS, CEFR_LEVELS } from '../books/cefrEstimator';
import type { BookCefrEstimate, CefrLevel } from '../books/cefrEstimator';
import { TTS_RATES, useBookTts } from '../books/bookTts';
import {
  formatClock,
  formatParagraphRanges,
  paginate,
  splitParagraphs,
  splitSentences,
} from '../books/bookText';
import type { BookParagraph } from '../books/bookText';
import { plural } from '../curriculum/types';
import type { BasketStackParams, FrequencyStackParams } from '../navigation/types';
import { colors, useSkinStyles } from '../theme';
import { Button, Card, Chip, Loading, Notice, ProgressBar } from '../ui/kit';

type AnyNav = {
  navigate: (screen: string, params?: object) => void;
  goBack: () => void;
  canGoBack: () => boolean;
  addListener: (event: 'focus', cb: () => void) => () => void;
};

/** Цветной бейдж автооценки CEFR книги, например «B1 · 84% слов A1–B1». */
export function CefrBadge({
  est,
  pending,
  style,
}: {
  est?: BookCefrEstimate | null;
  pending?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  if (!est) {
    if (!pending) return null;
    return (
      <View style={[{ alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: colors.line }, style]}>
        <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '700' }}>⏳ Определяем уровень CEFR…</Text>
      </View>
    );
  }
  return (
    <View style={[{ alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: CEFR_COLORS[est.level] }, style]}>
      <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '800' } as TextStyle}>{est.summary}</Text>
    </View>
  );
}

function useBookScope() {
  const { pilot } = useAuth();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void loadBookMarks(pilot?.id ?? null).then(() => {
      if (alive) setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [pilot?.id]);
  return ready;
}

// ================================================================ полка ====

export function BooksScreen({
  navigation,
  route,
}: NativeStackScreenProps<FrequencyStackParams, 'Books'> | NativeStackScreenProps<BasketStackParams, 'Books'>) {
  const s = useSkinStyles(makeStyles);
  const { pilot } = useAuth();
  const nav = navigation as unknown as AnyNav;
  const fromBasket = !!(route.params as { fromBasket?: boolean } | undefined)?.fromBasket;
  const isTeacher = !!(pilot?.is_teacher || pilot?.is_developer);
  useBookScope();
  const [books, setBooks] = useState<LibraryBook[]>([]);
  const [stats, setStats] = useState<Record<number, { paragraphs: number; pages: number }>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const webInput = useRef<HTMLInputElement | null>(null);
  const [cefr, setCefr] = useState<Record<number, BookCefrEstimate | null>>({});
  /** Книги, для которых оценку посчитать не удалось (нет текста / ошибка). */
  const [cefrFailed, setCefrFailed] = useState<Record<number, boolean>>({});
  const [levelFilter, setLevelFilter] = useState<CefrLevel | ''>('');
  const cefrVersion = useBookCefrVersion();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await libraryBooks();
      setBooks(rows);
      setError(null);
      const entries = await Promise.all(rows.map(async (b) => [b.text_id, await loadBookStats(b.text_id)] as const));
      const next: Record<number, { paragraphs: number; pages: number }> = {};
      entries.forEach(([id, st]) => {
        if (st) next[id] = st;
      });
      setStats(next);
      // Сохранённые оценки CEFR; для книг без оценки считаем её лениво (по очереди).
      const saved = await Promise.all(rows.map(async (b) => [b.text_id, await loadBookCefr(b.text_id)] as const));
      const known: Record<number, BookCefrEstimate | null> = {};
      saved.forEach(([id, e]) => {
        known[id] = e;
      });
      setCefr(known);
      void (async () => {
        for (const [id, e] of saved) {
          if (e) continue;
          const est = await ensureBookCefr(id);
          setCefr((cur) => ({ ...cur, [id]: est }));
          if (!est) setCefrFailed((cur) => ({ ...cur, [id]: true }));
        }
      })();
    } catch (e) {
      setError(pilot ? 'Не удалось загрузить полку книг: ' + (e instanceof Error ? e.message : 'сервер недоступен') : 'Войдите в аккаунт, чтобы видеть свои книги.');
    } finally {
      setLoading(false);
    }
  }, [pilot]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Оценка могла быть посчитана в читалке — подхватываем сохранённые значения.
  useEffect(() => {
    if (!books.length) return;
    let alive = true;
    void Promise.all(books.map(async (b) => [b.text_id, await loadBookCefr(b.text_id)] as const)).then((pairs) => {
      if (!alive) return;
      setCefr((cur) => {
        const next = { ...cur };
        pairs.forEach(([id, e]) => {
          if (e) next[id] = e;
        });
        return next;
      });
    });
    return () => {
      alive = false;
    };
  }, [cefrVersion, books]);

  const shownBooks = levelFilter ? books.filter((b) => cefr[b.text_id]?.level === levelFilter) : books;

  const upload = async (file: BookFile, name: string) => {
    setBusy(true);
    setError(null);
    setStatus('Загружаем ' + name + '…');
    try {
      const doc = await uploadBook(file, { title: name.replace(/\.[^.]+$/, ''), lang: 'en' });
      setStatus('«' + doc.title + '» на полке — можно читать. Определяем уровень CEFR…');
      void ensureBookCefr(doc.id, true).then((est) => {
        if (est) {
          setCefr((cur) => ({ ...cur, [doc.id]: est }));
          setStatus('«' + doc.title + '» на полке — уровень ' + est.summary + '.');
        }
      });
      await load();
    } catch (e) {
      setError('Не удалось загрузить книгу: ' + (e instanceof Error ? e.message : String(e)));
      setStatus('');
    } finally {
      setBusy(false);
    }
  };

  const pick = async () => {
    setError(null);
    setStatus('');
    if (Platform.OS === 'web') {
      // Веб: обычный <input type="file"> — надёжно работает в браузере и в DevTools.
      let input = webInput.current;
      if (!input) {
        input = document.createElement('input');
        input.type = 'file';
        input.accept = '.txt,.md,.html,.htm,.epub,.fb2,.pdf,text/plain,application/pdf,application/epub+zip';
        input.style.display = 'none';
        document.body.appendChild(input);
        webInput.current = input;
      }
      input.onchange = () => {
        const f = input!.files?.[0];
        input!.value = '';
        if (f) void upload(f as unknown as BookFile, f.name);
      };
      input.click();
      return;
    }
    const picked = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: false, copyToCacheDirectory: true });
    if (picked.canceled || !picked.assets?.length) return;
    const asset = picked.assets[0];
    const file = (asset.file ?? {
      uri: asset.uri,
      name: asset.name,
      type: asset.mimeType || 'application/octet-stream',
    }) as BookFile;
    await upload(file, asset.name);
  };

  useEffect(
    () => () => {
      if (webInput.current) {
        webInput.current.remove();
        webInput.current = null;
      }
    },
    [],
  );

  const remove = async (id: number) => {
    try {
      await deleteLibraryBook(id);
      setConfirmDelete(null);
      await load();
    } catch (e) {
      setError('Не удалось удалить книгу: ' + (e instanceof Error ? e.message : String(e)));
    }
  };

  const rootLabel = fromBasket ? (isTeacher ? 'Корзина ДЗ' : 'Задания') : 'Наборы';

  return (
    <PathScaffold
      title="Книги"
      crumbs={[{ label: rootLabel, onPress: () => nav.goBack() }, { label: 'Книги' }]}
      onBack={() => nav.goBack()}
    >
      <Text style={s.lead}>
        Загрузите книгу на английском и читайте её постранично. Долгое удержание слова (или правый клик) покажет перевод,
        а свайпом слово можно отправить в «Знаю» / «Не знаю» — из текста оно не пропадёт.
      </Text>
      <Pressable style={[s.upload, busy && { opacity: 0.6 }]} disabled={busy} onPress={() => void pick()}>
        {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={s.uploadText}>＋ ЗАГРУЗИТЬ КНИГУ</Text>}
      </Pressable>
      <Text style={s.hint}>TXT, MD, HTML, EPUB, FB2, PDF · до 20 МБ</Text>
      <Pressable style={s.catalog} onPress={() => nav.navigate('FreeBooks', { fromBasket })}>
        <Text style={s.catalogText}>🌍 КАТАЛОГ КНИГ A1–C2 →</Text>
      </Pressable>
      <Text style={s.hint}>
        Единый поиск по Project Gutenberg (книгу можно сразу открыть в читалке), Standard Ebooks, Free Graded Readers, Yak Yacker,
        StoryWeaver, Readers.lv, oqou и издательским сериям Oxford, Penguin, Cambridge — с указанием источника.
      </Text>
      {status ? <Text style={s.status}>{status}</Text> : null}
      {error ? <Notice tone="warn" text={error} /> : null}

      {isTeacher ? (
        <Notice text="Преподаватель: откройте книгу и нажмите «Задать абзацы как ДЗ», чтобы выбрать пронумерованные абзацы для чтения." />
      ) : null}

      <Text style={s.section}>Полка · {levelFilter ? shownBooks.length + ' из ' + books.length : books.length}</Text>
      {books.length ? (
        <View style={[s.row, { marginBottom: 10 }]}>
          <Chip label="Все" active={!levelFilter} onPress={() => setLevelFilter('')} />
          {CEFR_LEVELS.map((lv) => {
            const n = books.filter((b) => cefr[b.text_id]?.level === lv).length;
            return (
              <Chip
                key={lv}
                label={lv + (n ? ' · ' + n : '')}
                active={levelFilter === lv}
                color={CEFR_COLORS[lv]}
                onPress={() => setLevelFilter(lv)}
              />
            );
          })}
        </View>
      ) : null}
      {loading ? <Loading text="Загружаем полку…" /> : null}
      {!loading && !error && books.length === 0 ? <Text style={s.hint}>Пока пусто. Загрузите первую книгу — она появится здесь.</Text> : null}
      {!loading && levelFilter && books.length > 0 && shownBooks.length === 0 ? (
        <Text style={s.hint}>На уровне {levelFilter} пока нет книг.</Text>
      ) : null}
      {shownBooks.map((b) => {
        const st = stats[b.text_id];
        const pct = Math.round(b.progress_pct ?? 0);
        return (
          <View key={b.text_id} style={{ marginBottom: 10 }}>
            <Card>
              <Text style={s.cardTitle}>📖 {b.title}</Text>
              <CefrBadge est={cefr[b.text_id]} pending={!cefr[b.text_id] && !cefrFailed[b.text_id]} />
              <Text style={s.muted}>
                {(b.lang || 'en').toUpperCase()} · {b.words} {plural(b.words, 'слово', 'слова', 'слов')}
                {st ? ' · ' + plural(st.paragraphs, 'абзац', 'абзаца', 'абзацев') + ' · ' + plural(st.pages, 'страница', 'страницы', 'страниц') : ' · ' + b.segments + ' фрагм.'}
              </Text>
              <ProgressBar pct={pct} />
              <Text style={s.muted}>Прочитано {pct}%</Text>
              <View style={s.row}>
                <Button
                  small
                  title="📖 Читать"
                  onPress={() => nav.navigate('BookReader', { id: b.text_id, title: b.title, position: b.sentence_id, fromBasket })}
                />
                {isTeacher ? (
                  <Button
                    small
                    kind="secondary"
                    title="📝 Задать абзацы как ДЗ"
                    onPress={() => nav.navigate('BookReader', { id: b.text_id, title: b.title, position: b.sentence_id, assign: true, fromBasket })}
                  />
                ) : null}
                {confirmDelete === b.text_id ? (
                  <>
                    <Button small kind="danger" title="Точно удалить" onPress={() => void remove(b.text_id)} />
                    <Button small kind="secondary" title="Отмена" onPress={() => setConfirmDelete(null)} />
                  </>
                ) : (
                  <Button small kind="secondary" title="🗑 Удалить" onPress={() => setConfirmDelete(b.text_id)} />
                )}
              </View>
            </Card>
          </View>
        );
      })}
    </PathScaffold>
  );
}

// =============================================================== читалка ====

type ReaderParams = { id: number; title?: string; position?: number; assign?: boolean; fromBasket?: boolean };

export function BookReaderScreen({
  navigation,
  route,
}:
  | NativeStackScreenProps<FrequencyStackParams, 'BookReader'>
  | NativeStackScreenProps<BasketStackParams, 'BookReader'>) {
  const s = useSkinStyles(makeStyles);
  const { pilot } = useAuth();
  const nav = navigation as unknown as AnyNav;
  const { id, title, position = 0, assign = false, fromBasket = false } = route.params as ReaderParams;
  const isTeacher = !!(pilot?.is_teacher || pilot?.is_developer);
  useBookScope();

  const [body, setBody] = useState('');
  const [lang, setLang] = useState('en');
  const [bookTitle, setBookTitle] = useState(title ?? 'Книга');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [pageReady, setPageReady] = useState(false);
  const [jump, setJump] = useState('');
  const [word, setWord] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(true);
  const tts = useBookTts(lang);
  const [cefrEst, setCefrEst] = useState<BookCefrEstimate | null>(null);
  const [cefrPending, setCefrPending] = useState(false);

  // Непрерывное чтение с абзаца ¶N (необязательная граница ¶M).
  const [listenFrom, setListenFrom] = useState<number | null>(null);
  const [listenTo, setListenTo] = useState<number | null>(null);
  const listenFromRef = useRef<number | null>(null);
  const listenToRef = useRef<number | null>(null);
  const continuousRef = useRef(false);
  const speakingRef = useRef(false);
  speakingRef.current = tts.speaking;

  // Режим преподавателя
  const [assignMode, setAssignMode] = useState(assign && isTeacher);
  const [selected, setSelected] = useState<number[]>([]);
  const [rangeFrom, setRangeFrom] = useState('');
  const [rangeTo, setRangeTo] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void bookContent(id)
      .then((doc) => {
        if (!alive) return;
        setBody(doc.body || '');
        setLang(doc.lang && doc.lang !== 'und' ? doc.lang : 'en');
        if (doc.title) setBookTitle(doc.title);
      })
      .catch((e: unknown) => {
        if (alive) setError('Книга не загрузилась: ' + (e instanceof Error ? e.message : String(e)));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [id]);

  const paragraphs = useMemo(() => splitParagraphs(body), [body]);
  const pages = useMemo(() => paginate(paragraphs), [paragraphs]);

  // Автооценка CEFR: сохранённая или посчитанная при первом открытии.
  useEffect(() => {
    if (loading || !body) return;
    let alive = true;
    setCefrPending(true);
    void rateBookText(id, body)
      .then((est) => {
        if (alive) setCefrEst(est);
      })
      .finally(() => {
        if (alive) setCefrPending(false);
      });
    return () => {
      alive = false;
    };
  }, [id, body, loading]);
  const total = pages.length;

  useEffect(() => {
    if (!paragraphs.length) return;
    saveBookStats(id, { paragraphs: paragraphs.length, pages: pages.length });
  }, [id, paragraphs.length, pages.length]);

  useEffect(() => {
    if (loading || pageReady) return;
    let alive = true;
    void loadLastPage(id).then((saved) => {
      if (!alive) return;
      const start = saved ?? Math.max(0, position || 0);
      setPage(Math.max(0, Math.min(Math.max(0, total - 1), start)));
      setPageReady(true);
    });
    return () => {
      alive = false;
    };
  }, [loading, pageReady, id, position, total]);

  const safePage = total ? Math.min(page, total - 1) : 0;
  const current = pages[safePage];

  const clearListen = () => {
    continuousRef.current = false;
    listenFromRef.current = null;
    listenToRef.current = null;
    setListenFrom(null);
    setListenTo(null);
  };

  const stopAll = () => {
    clearListen();
    tts.stop();
  };

  /** Начать непрерывное чтение с абзаца n и до конца книги (границу можно задать позже). */
  const startContinuous = (n: number) => {
    const list = paragraphs.filter((x) => x.n >= n);
    if (!list.length) return;
    continuousRef.current = true;
    listenFromRef.current = n;
    listenToRef.current = null;
    setListenFrom(n);
    setListenTo(null);
    void tts.play(list, { getEnd: () => listenToRef.current });
  };

  const setBoundary = (m: number | null) => {
    listenToRef.current = m;
    setListenTo(m);
  };

  /** Нажатие на номер ¶N вне режима ДЗ. */
  const onParaNumber = (n: number) => {
    const from = listenFromRef.current;
    if (!continuousRef.current || !speakingRef.current || from == null) {
      startContinuous(n);
      return;
    }
    if (n < from) {
      startContinuous(n);
      return;
    }
    if (n === from) {
      // Повторное нажатие на стартовый абзац снимает границу, если она совпадала со стартом.
      if (listenToRef.current === n) setBoundary(null);
      return;
    }
    if (listenToRef.current === n) {
      setBoundary(null); // повторное нажатие на ¶M — снять границу
      return;
    }
    setBoundary(n);
    // Если чтение уже ушло дальше новой границы — останавливаемся сразу.
    if (tts.active != null && tts.active > n) stopAll();
  };

  /** Нажатие на 🔈 у абзаца вне режима ДЗ — непрерывное чтение с этого абзаца. */
  const onParaSpeaker = (n: number) => {
    if (continuousRef.current && speakingRef.current && tts.active === n && listenFromRef.current === n) {
      stopAll();
      return;
    }
    startContinuous(n);
  };

  // Озвучка всегда останавливается при уходе с экрана книги (уход назад, смена вкладки, размонтирование).
  useFocusEffect(
    useCallback(() => {
      return () => {
        continuousRef.current = false;
        tts.stop();
      };
    }, [tts.stop]),
  );
  useEffect(() => {
    const unsub = navigation.addListener('beforeRemove', () => {
      continuousRef.current = false;
      tts.stop();
    });
    return () => {
      unsub();
      tts.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, tts.stop]);

  const goPage = (next: number) => {
    if (!total) return;
    const p = Math.max(0, Math.min(total - 1, next));
    clearListen();
    tts.stop();
    setPage(p);
    saveLastPage(id, p);
    void saveBookPosition(id, p, 'reader').catch(() => undefined);
  };

  // Автоперелистывание: показываем страницу, на которой сейчас звучит абзац.
  useEffect(() => {
    if (!continuousRef.current || !tts.speaking || tts.active == null || !pageReady) return;
    const idx = pages.findIndex((pg) => pg.paragraphs.some((x) => x.n === tts.active));
    if (idx >= 0 && idx !== safePage) {
      setPage(idx);
      saveLastPage(id, idx);
      void saveBookPosition(id, idx, 'reader').catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tts.active, tts.speaking, pages, pageReady]);

  const togglePara = (n: number) =>
    setSelected((cur) => (cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n].sort((a, b) => a - b)));

  const addRange = () => {
    const a = Number(rangeFrom);
    const b = Number(rangeTo || rangeFrom);
    if (!a || !b) return;
    const lo = Math.max(1, Math.min(a, b));
    const hi = Math.min(paragraphs.length, Math.max(a, b));
    setSelected((cur) => {
      const set = new Set(cur);
      for (let i = lo; i <= hi; i += 1) set.add(i);
      return [...set].sort((x, y) => x - y);
    });
  };

  const rootLabel = fromBasket ? (isTeacher ? 'Корзина ДЗ' : 'Задания') : 'Наборы';
  const listenActive = listenFrom != null && tts.speaking;
  const continuousShown = listenActive;
  const firstN = current?.paragraphs[0]?.n;
  const lastN = current?.paragraphs[current.paragraphs.length - 1]?.n;

  return (
    <PathScaffold
      title={bookTitle}
      crumbs={[
        { label: rootLabel, onPress: () => nav.goBack() },
        { label: 'Книги', onPress: () => nav.goBack() },
        { label: bookTitle },
      ]}
      onBack={() => nav.goBack()}
      headerExtra={
        <View style={{ gap: 4 }}>
          <Text style={s.muted}>
            {total ? 'Стр. ' + (safePage + 1) + ' из ' + total : 'Стр. 0 из 0'}
            {firstN ? ' · абзацы ¶' + firstN + (lastN !== firstN ? '–¶' + lastN : '') : ''}
            {' · всего ' + paragraphs.length + ' абз.'}
          </Text>
          {body ? <CefrBadge est={cefrEst} pending={cefrPending} /> : null}
        </View>
      }
    >
      {loading ? <Loading text="Открываем книгу…" /> : null}
      {error ? <Notice tone="warn" text={error} /> : null}

      {/* Озвучка */}
      <Card>
        <View style={s.row}>
          {!tts.speaking ? (
            <Button small title="🔊 Слушать страницу" disabled={!current} onPress={() => {
                if (!current) return;
                clearListen();
                void tts.play(current.paragraphs);
              }} />
          ) : (
            <>
              {tts.paused ? (
                <Button small title="▶ Продолжить" onPress={tts.resume} />
              ) : (
                <Button small kind="secondary" title="⏸ Пауза" onPress={tts.pause} />
              )}
              <Button small kind="secondary" title="⏹ Стоп" onPress={stopAll} />
            </>
          )}
          <Chip label={highlight ? '👁 Подсветка отметок: вкл' : '👁 Подсветка отметок: выкл'} active={highlight} onPress={() => setHighlight((v) => !v)} />
        </View>
        <View style={s.row}>
          <Text style={s.muted}>Скорость:</Text>
          {TTS_RATES.map((r) => (
            <Chip key={r} label={r.toFixed(2).replace(/0$/, '') + '×'} active={tts.rate === r} onPress={() => tts.setRate(r)} />
          ))}
        </View>
        {listenActive && listenFrom != null ? (
          <View style={s.listenPill}>
            <Text style={s.listenPillText}>
              {listenTo != null ? '🔊 Диапазон: ¶' + listenFrom + ' → ¶' + listenTo : '🔊 Читаю с ¶' + listenFrom + ' до конца книги'}
              {tts.active != null ? ' · сейчас ¶' + tts.active : ''}
            </Text>
            {listenTo != null ? <Button small kind="secondary" title="Сбросить границу" onPress={() => setBoundary(null)} /> : null}
            <Button small kind="secondary" title="⏹ Стоп" onPress={stopAll} />
          </View>
        ) : null}
        <Text style={s.hint}>
          {assignMode
            ? 'В режиме ДЗ номер ¶ выбирает абзац для задания. Долгое удержание слова (или правый клик) — перевод.'
            : 'Нажмите номер ¶ или 🔈 у абзаца — книга начнёт читаться с него и дальше, страницы будут листаться сами. Пока идёт чтение, нажмите номер другого абзаца ниже — это граница, после которой чтение остановится (повторное нажатие на неё снимает границу). Долгое удержание слова (или правый клик) — перевод.'}
        </Text>
      </Card>

      {isTeacher ? (
        <View style={{ marginTop: 10 }}>
          <Button
            title={assignMode ? '✖ Выйти из режима ДЗ' : '📝 Задать абзацы как ДЗ'}
            kind={assignMode ? 'secondary' : 'primary'}
            onPress={() => setAssignMode((v) => !v)}
          />
        </View>
      ) : null}

      {assignMode ? (
        <View style={{ marginTop: 10 }}>
          <Card>
            <Text style={s.h}>Выбор абзацев для ДЗ</Text>
            <Text style={s.hint}>Нажимайте на номер ¶ или на сам абзац, чтобы выбрать его. Можно листать страницы — выбор сохраняется.</Text>
            <View style={s.row}>
              <Text style={s.muted}>Диапазон ¶</Text>
              <TextInput style={[s.input, s.numInput]} keyboardType="numeric" value={rangeFrom} onChangeText={setRangeFrom} placeholder="от" placeholderTextColor={colors.muted} />
              <Text style={s.muted}>–</Text>
              <TextInput style={[s.input, s.numInput]} keyboardType="numeric" value={rangeTo} onChangeText={setRangeTo} placeholder="до" placeholderTextColor={colors.muted} />
              <Button small kind="secondary" title="Выбрать" onPress={addRange} />
              <Button small kind="secondary" title="Вся страница" onPress={() => setSelected((cur) => [...new Set([...cur, ...(current?.paragraphs.map((p) => p.n) ?? [])])].sort((a, b) => a - b))} />
              {selected.length ? <Button small kind="secondary" title="Сбросить" onPress={() => setSelected([])} /> : null}
            </View>
            <Text style={s.selectedText}>
              Выбрано: {selected.length ? formatParagraphRanges(selected) : '—'}
            </Text>
          </Card>
        </View>
      ) : null}

      <View style={{ height: 12 }} />
      {!loading && total === 0 && !error ? <Notice text="В книге нет текста." /> : null}
      {current?.paragraphs.map((p) => {
        const isSel = selected.includes(p.n);
        const reading = tts.active === p.n;
        const isStart = listenActive && listenFrom === p.n;
        const isEnd = listenActive && listenTo === p.n;
        const inRange =
          listenActive && listenFrom != null && listenTo != null && p.n > listenFrom && p.n < listenTo;
        return (
          <View key={p.n} style={[s.para, inRange && s.paraInRange, reading && s.paraReading, assignMode && isSel && s.paraSelected]}>
            <View style={s.paraHead}>
              <Pressable
                onPress={() => (assignMode ? togglePara(p.n) : onParaNumber(p.n))}
                hitSlop={6}
                accessibilityLabel={assignMode ? 'Выбрать абзац ' + p.n : 'Слушать с абзаца ' + p.n}
                style={[
                  s.paraNum,
                  assignMode && isSel && s.paraNumSel,
                  !assignMode && (isStart || isEnd) && s.paraNumSel,
                  !assignMode && isEnd && !isStart && s.paraNumEnd,
                ]}
              >
                <Text style={[s.paraNumText, assignMode && isSel && s.paraNumTextSel, !assignMode && (isStart || isEnd) && s.paraNumTextSel]}>
                  {assignMode ? (isSel ? '☑ ' : '☐ ') : isStart ? '▶ ' : ''}¶{p.n}{!assignMode && isEnd ? ' ⏹' : ''}
                </Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  assignMode
                    ? tts.active === p.n && tts.speaking
                      ? tts.stop()
                      : void tts.play([p])
                    : onParaSpeaker(p.n)
                }
                hitSlop={8}
                style={s.paraSpeak}
              >
                <Text style={s.paraSpeakText}>
                  {tts.active === p.n && tts.speaking && (assignMode || (continuousShown && listenFrom === p.n)) ? '⏹' : '🔈'}
                </Text>
              </Pressable>
              {reading ? <Text style={s.readingLabel}>🔊 читается…</Text> : null}
            </View>
            {assignMode ? (
              <Pressable onPress={() => togglePara(p.n)}>
                <BookParagraphText text={p.text} onWord={setWord} highlight={highlight} />
              </Pressable>
            ) : (
              <BookParagraphText text={p.text} onWord={setWord} highlight={highlight} />
            )}
          </View>
        );
      })}

      {/* Листание */}
      {total > 0 ? (
        <Card>
          <View style={s.rowBetween}>
            <Button small kind="secondary" title="← Назад" disabled={safePage === 0} onPress={() => goPage(safePage - 1)} />
            <Text style={s.pageCounter}>Стр. {safePage + 1} из {total}</Text>
            <Button small kind="secondary" title="Дальше →" disabled={safePage >= total - 1} onPress={() => goPage(safePage + 1)} />
          </View>
          <ProgressBar pct={Math.round(((safePage + 1) / total) * 100)} />
          <View style={s.row}>
            <Button small kind="secondary" title="⏮ В начало" disabled={safePage === 0} onPress={() => goPage(0)} />
            <Text style={s.muted}>Перейти на стр.</Text>
            <TextInput
              style={[s.input, s.numInput]}
              keyboardType="numeric"
              value={jump}
              onChangeText={setJump}
              placeholder={String(safePage + 1)}
              placeholderTextColor={colors.muted}
              onSubmitEditing={() => {
                const n = Number(jump);
                if (n) goPage(n - 1);
                setJump('');
              }}
            />
            <Button
              small
              kind="secondary"
              title="Перейти"
              onPress={() => {
                const n = Number(jump);
                if (n) goPage(n - 1);
                setJump('');
              }}
            />
            <Button small kind="secondary" title="В конец ⏭" disabled={safePage >= total - 1} onPress={() => goPage(total - 1)} />
          </View>
          {total > 1 && total <= 60 ? (
            <View style={s.row}>
              {pages.map((pg) => (
                <Pressable key={pg.index} onPress={() => goPage(pg.index)} style={[s.pageDot, pg.index === safePage && s.pageDotActive]}>
                  <Text style={[s.pageDotText, pg.index === safePage && s.pageDotTextActive]}>{pg.index + 1}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </Card>
      ) : null}

      {assignMode && isTeacher ? (
        <View style={{ marginTop: 12 }}>
          <AssignPanel
            bookId={id}
            bookTitle={bookTitle}
            paragraphs={paragraphs.filter((p) => selected.includes(p.n))}
          />
        </View>
      ) : null}

      <BookWordSheet word={word} lang={lang} onClose={() => setWord(null)} />
    </PathScaffold>
  );
}

// ================================================ панель выдачи ДЗ (учитель) ====

function AssignPanel({ bookId, bookTitle, paragraphs }: { bookId: number; bookTitle: string; paragraphs: BookParagraph[] }) {
  const s = useSkinStyles(makeStyles);
  const [required, setRequired] = useState(3);
  const [minutes, setMinutes] = useState('2');
  const [seconds, setSeconds] = useState('0');
  const [students, setStudents] = useState<Array<{ id: number; name: string }>>([]);
  const [studentsError, setStudentsError] = useState<string | null>(null);
  const [studentIds, setStudentIds] = useState<number[]>([]);
  const ranges = formatParagraphRanges(paragraphs.map((p) => p.n));
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const t = await teacherStudents();
        setStudents((t.students ?? []).map((x) => ({ id: x.id, name: x.display_name || x.callsign })));
      } catch {
        try {
          const r = await pilotRoster();
          setStudents(r.map((x) => ({ id: x.id, name: x.display_name || x.callsign })));
        } catch {
          setStudentsError('Список учеников недоступен. Можно выдать задание себе.');
        }
      }
    })();
  }, []);

  const limitSec = Math.max(0, (Number(minutes) || 0) * 60 + (Number(seconds) || 0));
  const words = paragraphs.reduce((a, p) => a + p.text.split(/\s+/).filter(Boolean).length, 0);

  const submit = async () => {
    if (!paragraphs.length) {
      setResult('Сначала выберите хотя бы один абзац.');
      return;
    }
    if (limitSec < 10) {
      setResult('Укажите время на прочтение (не меньше 10 секунд).');
      return;
    }
    setBusy(true);
    const r = await assignBookHomework({
      hw: { bookId, title: bookTitle, paragraphs, limitSec, required },
      ranges,
      title: title.trim() || 'Чтение: ' + bookTitle + ' · ' + ranges,
      note,
      studentIds,
    });
    setBusy(false);
    setResult(r.created ? 'Выдано заданий: ' + r.created + '.' + (r.errors.length ? ' Ошибки: ' + r.errors.join('; ') : '') : 'Не удалось выдать: ' + r.errors.join('; '));
  };

  return (
    <Card>
      <Text style={s.h}>📝 Домашнее задание: чтение абзацев</Text>
      <Text style={s.muted}>
        Абзацы: {paragraphs.length ? ranges : 'не выбраны'}
        {paragraphs.length ? ' · ' + words + ' ' + plural(words, 'слово', 'слова', 'слов') : ''}
      </Text>

      <Text style={s.label}>Количество качественных прочтений</Text>
      <View style={s.row}>
        <Button small kind="secondary" title="−" onPress={() => setRequired((v) => Math.max(1, v - 1))} />
        <Text style={s.stepValue}>{required}</Text>
        <Button small kind="secondary" title="＋" onPress={() => setRequired((v) => Math.min(10, v + 1))} />
        <Text style={s.muted}>(1–10, качественно = точность ≥ {READ_PASS_SCORE}% и в пределах времени)</Text>
      </View>

      <Text style={s.label}>Время на прочтение этих абзацев</Text>
      <View style={s.row}>
        {[60, 120, 180, 300].map((sec) => (
          <Chip
            key={sec}
            label={sec / 60 + ' мин'}
            active={limitSec === sec}
            onPress={() => {
              setMinutes(String(sec / 60));
              setSeconds('0');
            }}
          />
        ))}
      </View>
      <View style={s.row}>
        <TextInput style={[s.input, s.numInput]} keyboardType="numeric" value={minutes} onChangeText={(v) => setMinutes(v.replace(/\D/g, ''))} placeholderTextColor={colors.muted} />
        <Text style={s.muted}>мин</Text>
        <TextInput style={[s.input, s.numInput]} keyboardType="numeric" value={seconds} onChangeText={(v) => setSeconds(v.replace(/\D/g, ''))} placeholderTextColor={colors.muted} />
        <Text style={s.muted}>сек · итого {formatClock(limitSec)}</Text>
      </View>

      <Text style={s.label}>Кому выдать</Text>
      <View style={s.row}>
        <Chip label="Себе" active={studentIds.length === 0} onPress={() => setStudentIds([])} />
        {students.map((st) => (
          <Chip
            key={st.id}
            label={st.name}
            active={studentIds.includes(st.id)}
            onPress={() => setStudentIds((cur) => (cur.includes(st.id) ? cur.filter((x) => x !== st.id) : [...cur, st.id]))}
          />
        ))}
      </View>
      {studentsError ? <Text style={s.muted}>{studentsError}</Text> : null}

      <Text style={s.label}>Название (необязательно)</Text>
      <TextInput
        style={s.input}
        value={title}
        onChangeText={setTitle}
        placeholder={'Чтение: ' + bookTitle + (ranges ? ' · ' + ranges : '')}
        placeholderTextColor={colors.muted}
      />
      <Text style={s.label}>Примечание ученику (необязательно)</Text>
      <TextInput style={[s.input, { minHeight: 56 }]} multiline value={note} onChangeText={setNote} placeholderTextColor={colors.muted} />

      <Button title={busy ? 'Отправляем…' : '📤 Выдать ДЗ по чтению'} disabled={busy || !paragraphs.length} onPress={() => void submit()} />
      {result ? <Notice text={result} /> : null}
    </Card>
  );
}

// ==================================================== ДЗ ученика: чтение ====

export function BookHomeworkScreen({
  navigation,
  route,
}: NativeStackScreenProps<BasketStackParams, 'BookHomework'>) {
  const s = useSkinStyles(makeStyles);
  const nav = navigation as unknown as AnyNav;
  const { taskId, itemKey } = route.params;
  useBookScope();
  const [task, setTask] = useState<PracticeTask | null>(null);
  const [hw, setHw] = useState<BookHomework | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [word, setWord] = useState<string | null>(null);
  const [progress, setProgress] = useState<ReadingProgress>({ good: 0, attempts: 0, bestScore: 0, history: [] });
  const tts = useBookTts('en');

  // Таймер
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const startedAt = useRef<number | null>(null);
  const baseElapsed = useRef(0);

  // Попытка чтения по предложениям
  const [attemptScores, setAttemptScores] = useState<number[]>([]);
  const [sentenceIdx, setSentenceIdx] = useState(0);
  const [attemptMsg, setAttemptMsg] = useState<string | null>(null);
  const [serverGood, setServerGood] = useState(0);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const t = await practiceTask(taskId);
        if (!alive) return;
        setTask(t);
        const it = (t.items ?? []).find((x) => x.key === itemKey) ?? (t.items ?? []).find((x) => decodeBookHomeworkItem(x));
        const decoded = it ? decodeBookHomeworkItem(it) : null;
        if (!decoded) setError('В этом задании нет абзацев книги.');
        setHw(decoded);
        setServerGood(it?.good ?? 0);
        setProgress(await loadReadingProgress(taskId, it?.key ?? itemKey));
      } catch {
        if (alive) setError('Не удалось загрузить задание.');
      }
    })();
    return () => {
      alive = false;
    };
  }, [taskId, itemKey]);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      if (startedAt.current != null) setElapsed(baseElapsed.current + (Date.now() - startedAt.current) / 1000);
    }, 250);
    return () => clearInterval(t);
  }, [running]);

  const startTimer = () => {
    startedAt.current = Date.now();
    setRunning(true);
  };
  const pauseTimer = () => {
    if (startedAt.current != null) baseElapsed.current += (Date.now() - startedAt.current) / 1000;
    startedAt.current = null;
    setRunning(false);
    setElapsed(baseElapsed.current);
  };
  const resetTimer = () => {
    startedAt.current = null;
    baseElapsed.current = 0;
    setRunning(false);
    setElapsed(0);
  };

  const sentences = useMemo(() => {
    const out: Array<{ para: number; text: string }> = [];
    (hw?.paragraphs ?? []).forEach((p) => splitSentences(p.text).forEach((t) => out.push({ para: p.n, text: t })));
    return out;
  }, [hw]);

  const item = (task?.items ?? []).find((x) => x.key === itemKey) ?? (task?.items ?? [])[0];
  const required = hw?.required ?? task?.goal ?? 3;
  const limit = hw?.limitSec ?? 120;
  const good = Math.max(progress.good, serverGood);
  const overTime = elapsed > limit;
  const done = good >= required;

  const finishAttempt = async (scores: number[]) => {
    const avg = Math.round(scores.reduce((a, b) => a + b, 0) / Math.max(1, scores.length));
    const sec = Math.round(startedAt.current != null ? baseElapsed.current + (Date.now() - startedAt.current) / 1000 : baseElapsed.current);
    const inTime = sec <= limit;
    const ok = avg >= READ_PASS_SCORE && inTime;
    const next: ReadingProgress = {
      good: progress.good + (ok ? 1 : 0),
      attempts: progress.attempts + 1,
      bestScore: Math.max(progress.bestScore, avg),
      history: [...progress.history, { score: avg, sec, ok, at: new Date().toISOString() }].slice(-20),
    };
    setProgress(next);
    saveReadingProgress(taskId, item?.key ?? itemKey, next);
    setAttemptMsg(
      ok
        ? '✅ Качественное прочтение зачтено: точность ' + avg + '%, время ' + formatClock(sec) + ' из ' + formatClock(limit) + '.'
        : !inTime
          ? '⏱ Не зачтено: время вышло (' + formatClock(sec) + ' из ' + formatClock(limit) + '), точность ' + avg + '%.'
          : '✗ Не зачтено: точность ' + avg + '%, нужно ≥ ' + READ_PASS_SCORE + '%. Попробуйте ещё раз.',
    );
    pauseTimer();
    // Синхронизация с заданием: качественная попытка — оценка ≥ 80, иначе фактическая точность ниже порога.
    if (item) {
      try {
        const r = await practiceAttempt(taskId, null, ok ? Math.max(avg, READ_PASS_SCORE) : Math.min(avg, READ_PASS_SCORE - 1), { itemKey: item.key });
        setServerGood(r.good);
      } catch {
        /* локальный счётчик уже сохранён */
      }
    }
    setAttemptScores([]);
    setSentenceIdx(0);
  };

  const onSentenceResult = (score: number) => {
    if (!running && elapsed === 0) startTimer();
    const next = [...attemptScores, Math.round(score)];
    setAttemptScores(next);
    if (next.length >= sentences.length) {
      void finishAttempt(next);
    } else {
      setSentenceIdx(next.length);
    }
  };

  const resetAttempt = () => {
    setAttemptScores([]);
    setSentenceIdx(0);
    setAttemptMsg(null);
    resetTimer();
  };

  const ranges = hw ? formatParagraphRanges(hw.paragraphs.map((p) => p.n)) : '';
  const currentSentence = sentences[Math.min(sentenceIdx, Math.max(0, sentences.length - 1))];

  return (
    <PathScaffold
      title="ДЗ: чтение книги"
      crumbs={[
        { label: 'Задания', onPress: () => nav.navigate('BasketHome') },
        { label: task?.title ?? '…', onPress: () => nav.goBack() },
        { label: 'Чтение' },
      ]}
      onBack={() => nav.goBack()}
    >
      {!task && !error ? <Loading /> : null}
      {error ? <Notice tone="warn" text={error} /> : null}
      {hw ? (
        <>
          <Card>
            <Text style={s.cardTitle}>📖 {hw.title}</Text>
            <Text style={s.muted}>
              Абзацы: {ranges} · время на прочтение {formatClock(limit)}
            </Text>
            <Text style={[s.counter, done && { color: colors.accent }]}>
              Качественных прочтений: {Math.min(good, required)} / {required}
              {done ? ' · ✅ выполнено' : ''}
            </Text>
            <ProgressBar pct={Math.round((Math.min(good, required) / required) * 100)} />
            <Text style={s.hint}>
              Качественное прочтение: прочитать все заданные абзацы вслух с точностью ≥ {READ_PASS_SCORE}% и уложиться в {formatClock(limit)}.
              Попыток всего: {progress.attempts}
              {progress.bestScore ? ' · лучшая точность ' + progress.bestScore + '%' : ''}
            </Text>
          </Card>
          {task?.note ? <View style={{ marginTop: 8 }}><Notice text={task.note} /></View> : null}

          {/* Таймер */}
          <View style={{ marginTop: 10 }}>
            <Card>
              <Text style={[s.timer, overTime && { color: colors.danger }]}>
                ⏱ {formatClock(elapsed)} / {formatClock(limit)}
              </Text>
              {overTime ? <Text style={[s.muted, { color: colors.danger }]}>Время вышло — эта попытка не будет засчитана как качественная.</Text> : null}
              {!overTime && running && limit - elapsed <= 15 ? <Text style={[s.muted, { color: colors.warning }]}>Осталось меньше 15 секунд!</Text> : null}
              <ProgressBar pct={Math.min(100, Math.round((elapsed / limit) * 100))} color={overTime ? colors.danger : undefined} />
              <View style={s.row}>
                {running ? (
                  <Button small kind="secondary" title="⏸ Пауза" onPress={pauseTimer} />
                ) : (
                  <Button small title={elapsed > 0 ? "▶ Продолжить" : "▶ Старт"} onPress={startTimer} />
                )}
                <Button small kind="secondary" title="↺ Сброс" onPress={resetAttempt} />
              </View>
              <Text style={s.hint}>Таймер запускается кнопкой «Старт» или автоматически при первой записи с микрофона.</Text>
            </Card>
          </View>

          {/* Абзацы */}
          <View style={[s.row, { marginTop: 12 }]}>
            <Text style={s.h}>Заданные абзацы</Text>
            {!tts.speaking ? (
              <Button small kind="secondary" title="🔊 Послушать" onPress={() => void tts.play(hw.paragraphs)} />
            ) : (
              <>
                {tts.paused ? <Button small title="▶" onPress={tts.resume} /> : <Button small kind="secondary" title="⏸" onPress={tts.pause} />}
                <Button small kind="secondary" title="⏹" onPress={tts.stop} />
              </>
            )}
            {TTS_RATES.map((r) => (
              <Chip key={r} label={r.toFixed(2).replace(/0$/, '') + '×'} active={tts.rate === r} onPress={() => tts.setRate(r)} />
            ))}
          </View>
          {hw.paragraphs.map((p) => (
            <View key={p.n} style={[s.para, tts.active === p.n && s.paraReading]}>
              <View style={s.paraHead}>
                <View style={s.paraNum}>
                  <Text style={s.paraNumText}>¶{p.n}</Text>
                </View>
                <Pressable onPress={() => (tts.active === p.n && tts.speaking ? tts.stop() : void tts.play([p]))} hitSlop={8} style={s.paraSpeak}>
                  <Text style={s.paraSpeakText}>{tts.active === p.n && tts.speaking ? '⏹' : '🔈'}</Text>
                </Pressable>
              </View>
              {p.text ? (
                <BookParagraphText text={p.text} onWord={setWord} />
              ) : (
                <Text style={s.hint}>Текст абзаца не сохранён в задании (слишком длинный фрагмент). Откройте книгу в разделе «Книги».</Text>
              )}
            </View>
          ))}

          {/* Микрофон */}
          <Text style={s.h}>🎤 Проверка чтения</Text>
          <Text style={s.hint}>
            Нажмите «Старт» на таймере и читайте предложения по очереди в микрофон. Попытка засчитывается после последнего предложения.
          </Text>
          {sentences.length ? (
            <Card>
              <Text style={s.muted}>
                Предложение {Math.min(sentenceIdx + 1, sentences.length)} из {sentences.length} · абзац ¶{currentSentence?.para}
                {attemptScores.length ? ' · оценки: ' + attemptScores.map((x) => x + '%').join(', ') : ''}
              </Text>
              <PronunciationCheck
                key={'sent-' + sentenceIdx + '-' + progress.attempts}
                word={currentSentence?.text ?? ''}
                wordId={0}
                sentences={currentSentence ? [{ en: currentSentence.text }] : []}
                initialMode="reading"
                reportQuality={false}
                onResult={onSentenceResult}
              />
            </Card>
          ) : (
            <Notice tone="warn" text="В заданных абзацах нет текста для проверки." />
          )}
          {attemptMsg ? <View style={{ marginTop: 8 }}><Notice text={attemptMsg} tone={attemptMsg.startsWith('✅') ? 'info' : 'warn'} /></View> : null}
          {progress.history.length ? (
            <View style={{ marginTop: 10 }}>
              <Text style={s.muted}>
                История попыток:{' '}
                {progress.history
                  .slice()
                  .reverse()
                  .slice(0, 6)
                  .map((h) => (h.ok ? '✅ ' : '✗ ') + h.score + '% · ' + formatClock(h.sec))
                  .join('  |  ')}
              </Text>
            </View>
          ) : null}
        </>
      ) : null}
      <BookWordSheet word={word} lang="en" onClose={() => setWord(null)} />
    </PathScaffold>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    lead: { color: colors.muted, fontSize: 15, lineHeight: 21, marginBottom: 10 },
    upload: { backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 15, alignItems: 'center', marginTop: 4 },
    uploadText: { color: colors.onAccent, fontSize: 16, fontWeight: '800' },
    catalog: {
      backgroundColor: colors.cardAlt,
      borderColor: colors.accent,
      borderWidth: 1,
      borderRadius: 12,
      marginTop: 12,
      paddingVertical: 14,
      alignItems: 'center',
    },
    catalogText: { color: colors.accent, fontSize: 16, fontWeight: '800' },
    hint: { color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 4 },
    status: { color: colors.accent, fontSize: 14, marginTop: 6 },
    section: { color: colors.text, fontSize: 18, fontWeight: '800', marginTop: 16, marginBottom: 8 },
    cardTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
    muted: { color: colors.muted, fontSize: 13, lineHeight: 18 },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 4 },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    h: { color: colors.text, fontSize: 17, fontWeight: '800' },
    label: { color: colors.muted, fontSize: 13, fontWeight: '700', marginTop: 6 },
    input: {
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 10,
      paddingHorizontal: 10,
      paddingVertical: 8,
      color: colors.text,
      backgroundColor: colors.cardAlt,
    },
    numInput: { minWidth: 64, textAlign: 'center' },
    selectedText: { color: colors.accent, fontSize: 15, fontWeight: '700' },
    stepValue: { color: colors.text, fontSize: 22, fontWeight: '800', minWidth: 36, textAlign: 'center' },
    para: {
      backgroundColor: colors.card,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: 12,
      padding: 12,
      marginBottom: 10,
    },
    paraReading: { borderColor: colors.accent, borderWidth: 2, backgroundColor: colors.accentSoft },
    paraInRange: { borderColor: colors.accent },
    paraNumEnd: { borderStyle: 'dashed' },
    listenPill: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 8,
      marginTop: 8,
      paddingVertical: 6,
      paddingHorizontal: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.accent,
      backgroundColor: colors.accentSoft,
    },
    listenPillText: { color: colors.accent, fontWeight: '800', fontSize: 14 },
    paraSelected: { borderColor: colors.accent, borderWidth: 2 },
    paraHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
    paraNum: {
      backgroundColor: colors.cardAlt,
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderWidth: 1,
      borderColor: colors.line,
    },
    paraNumSel: { backgroundColor: colors.accent, borderColor: colors.accent },
    paraNumText: { color: colors.accent, fontWeight: '800', fontSize: 14 },
    paraNumTextSel: { color: colors.onAccent },
    paraSpeak: { minWidth: 36, minHeight: 32, alignItems: 'center', justifyContent: 'center' },
    paraSpeakText: { fontSize: 18 },
    readingLabel: { color: colors.accent, fontSize: 12, fontWeight: '700' },
    pageCounter: { color: colors.text, fontSize: 16, fontWeight: '800' },
    pageDot: {
      minWidth: 34,
      height: 34,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.line,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.cardAlt,
    },
    pageDotActive: { backgroundColor: colors.accent, borderColor: colors.accent },
    pageDotText: { color: colors.text, fontWeight: '700' },
    pageDotTextActive: { color: colors.onAccent },
    counter: { color: colors.text, fontSize: 20, fontWeight: '800' },
    timer: { color: colors.text, fontSize: 30, fontWeight: '800', fontVariant: ['tabular-nums'] },
  });
