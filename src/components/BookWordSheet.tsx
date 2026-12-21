/**
 * Карточка слова из книги: поиск в нашей базе (/api/english/lookup), перевод, транскрипция,
 * озвучка и свайп-сортировка «Знаю / Не знаю» (вправо → Знаю, влево → Не знаю).
 * После сортировки слово остаётся в тексте книги.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../i18n/T';

import { contentLookup } from '../api/client';
import type { WordDetail } from '../api/client';
import { getBookMark, setBookMark, useBookMarksVersion } from '../books/bookStore';
import { useStudyLanguage } from '../curriculum/languageStore';
import { speakWord } from '../books/bookTts';
import { lemmaCandidates, normalizeWord } from '../books/bookText';
import { SwipeWordRow } from './SwipeWordRow';
import { colors, useSkinStyles } from '../theme';
import { Button } from '../ui/kit';

type Found = { detail: WordDetail; lemma: string; viaLemma: boolean };

const same = (a: string, b: string) => a.trim().toLowerCase().replace(/’/g, "'") === b.trim().toLowerCase();

export async function lookupBookWord(raw: string, lang = 'en'): Promise<Found | null> {
  const cleanLang = (lang || 'en').toLowerCase();
  const cands = cleanLang === 'en' ? lemmaCandidates(raw) : [normalizeWord(raw), raw.trim()].filter(Boolean);
  for (let i = 0; i < cands.length; i += 1) {
    const c = cands[i];
    try {
      const d = await contentLookup(cleanLang === 'en' ? null : cleanLang, c);
      if (d && (same(d.word, c) || same(d.slug ?? '', c) || cleanLang !== 'en')) {
        return { detail: d, lemma: d.word || c, viaLemma: i > 0 };
      }
    } catch {
      /* 404 — пробуем следующую форму */
    }
  }
  return null;
}

export function BookWordSheet({
  word,
  lang,
  onClose,
}: {
  word: string | null;
  lang?: string;
  onClose: () => void;
}) {
  const s = useSkinStyles(makeStyles);
  const { code: studyCode } = useStudyLanguage();
  const activeLang = (lang || studyCode || 'en').toLowerCase();
  useBookMarksVersion();
  const [loading, setLoading] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const [sorted, setSorted] = useState<string | null>(null);
  const [swipeKey, setSwipeKey] = useState(0);

  useEffect(() => {
    if (!word) return;
    let alive = true;
    setLoading(true);
    setFound(null);
    setSorted(null);
    setSwipeKey((k) => k + 1);
    void lookupBookWord(word, activeLang).then((r) => {
      if (!alive) return;
      setFound(r);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [word, activeLang]);

  if (!word) return null;
  const norm = normalizeWord(word);
  const lemma = found?.lemma ?? norm;
  const rawKeys = [norm, lemma];
  const keys = activeLang === 'en' ? rawKeys : rawKeys.map((k) => activeLang + ':' + k);
  const mark = getBookMark(keys);

  const sort = (m: '' | 'known' | 'unknown') => {
    setBookMark(keys, m, found?.detail.id ?? null, activeLang);
    setSorted(m === 'known' ? 'Отмечено: Знаю' : m === 'unknown' ? 'Отмечено: Не знаю' : 'Отметка снята');
    setSwipeKey((k) => k + 1);
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <View style={s.sheet}>
        <View style={s.handle} />
        <View style={s.head}>
          <View style={{ flex: 1 }}>
            <Text scaleKind="text" style={s.word}>{word}</Text>
            {found?.viaLemma && found.detail.word.toLowerCase() !== norm ? (
              <Text style={s.muted}>начальная форма: {found.detail.word}</Text>
            ) : null}
          </View>
          <Pressable onPress={() => speakWord(word, activeLang)} style={s.speak} hitSlop={8}>
            <Text style={s.speakText}>🔊</Text>
          </Pressable>
          <Pressable onPress={onClose} style={s.speak} hitSlop={8}>
            <Text style={s.speakText}>✕</Text>
          </Pressable>
        </View>

        {loading ? <ActivityIndicator color={colors.accent} /> : null}
        {!loading && found ? (
          <View style={{ gap: 4 }}>
            {found.detail.ipa ? <Text scaleKind="text" style={s.ipa}>{found.detail.ipa}</Text> : null}
            <Text scaleKind="text" style={s.translation}>{found.detail.translation || '—'}</Text>
            {found.detail.example ? (
              <Text scaleKind="text" style={s.example}>
                {found.detail.example}
                {found.detail.example_ru ? '\n' + found.detail.example_ru : ''}
              </Text>
            ) : null}
          </View>
        ) : null}
        {!loading && !found ? (
          <Text style={s.notFound}>Слово не найдено в базе ({norm}). Отметить его всё равно можно.</Text>
        ) : null}

        <Text style={s.hint}>
          Свайп вправо → «Знаю», влево → «Не знаю». Слово останется в тексте книги и будет мягко подсвечено.
        </Text>
        <SwipeWordRow
          key={swipeKey}
          word={found?.detail.word ?? word}
          translation={found?.detail.translation}
          note={mark === 'known' ? 'Сейчас: Знаю' : mark === 'unknown' ? 'Сейчас: Не знаю' : 'Сейчас: без отметки'}
          onSwipeRight={() => sort('known')}
          onSwipeLeft={() => sort('unknown')}
          fallbackRightLabel="✓"
          fallbackLeftLabel="✗"
        />
        <View style={s.buttons}>
          <Button small title="✓ Знаю" onPress={() => sort('known')} />
          <Button small kind="secondary" title="✗ Не знаю" onPress={() => sort('unknown')} />
          {mark ? <Button small kind="secondary" title="↩ Снять отметку" onPress={() => sort('')} /> : null}
        </View>
        {sorted ? <Text style={s.sorted}>{sorted} · слово осталось в тексте</Text> : null}
      </View>
    </Modal>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
    sheet: {
      backgroundColor: colors.card,
      borderTopLeftRadius: 18,
      borderTopRightRadius: 18,
      padding: 16,
      paddingBottom: 28,
      gap: 10,
      borderTopWidth: 1,
      borderColor: colors.line,
    },
    handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line },
    head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    word: { color: colors.text, fontSize: 26, fontWeight: '800' },
    speak: { minWidth: 40, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
    speakText: { fontSize: 22, color: colors.accent },
    ipa: { color: colors.muted, fontSize: 15 },
    translation: { color: colors.accent, fontSize: 19, fontWeight: '700' },
    example: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 4 },
    notFound: { color: colors.warning, fontSize: 15, fontWeight: '600' },
    hint: { color: colors.muted, fontSize: 13, lineHeight: 18 },
    muted: { color: colors.muted, fontSize: 13 },
    buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    sorted: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  });
