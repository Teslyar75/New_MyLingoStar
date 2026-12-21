/**
 * Книги: разбор текста на нумерованные абзацы (¶1, ¶2…), страницы из целых абзацев,
 * предложения для озвучки и проверки чтения, нормализация слов для поиска в базе.
 */

export type BookParagraph = { n: number; text: string };
export type BookPage = { index: number; paragraphs: BookParagraph[] };

export const PAGE_CHARS = 1400;
export const PAGE_MAX_PARAS = 10;

const cleanPara = (p: string) => p.replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, ' ').trim();

export function splitSentences(text: string): string[] {
  return (text.match(/[^.!?…]+[.!?…]+["'»)]*|[^.!?…]+$/g) ?? [text]).map((s) => s.trim()).filter(Boolean);
}

/** Абзацы: по пустой строке; если пустых строк нет — по одиночным переводам строки. */
export function splitParagraphs(body: string): BookParagraph[] {
  const text = (body || '').replace(/\r\n?/g, '\n');
  let parts = text.split(/\n\s*\n+/).map(cleanPara).filter(Boolean);
  if (parts.length <= 1) {
    const lines = text.split('\n').map(cleanPara).filter(Boolean);
    if (lines.length > 1) parts = lines;
  }
  const out: string[] = [];
  for (const p of parts) {
    if (p.length <= PAGE_CHARS * 2) {
      out.push(p);
      continue;
    }
    // Очень длинный абзац режем по предложениям, чтобы страница не была бесконечной.
    let buf = '';
    for (const s of splitSentences(p)) {
      if (buf && (buf + ' ' + s).length > PAGE_CHARS) {
        out.push(buf);
        buf = s;
      } else buf = buf ? buf + ' ' + s : s;
    }
    if (buf) out.push(buf);
  }
  return out.map((t, i) => ({ n: i + 1, text: t }));
}

/** Страницы: целые абзацы, до ~PAGE_CHARS символов и до PAGE_MAX_PARAS абзацев. */
export function paginate(paragraphs: BookParagraph[]): BookPage[] {
  const pages: BookPage[] = [];
  let cur: BookParagraph[] = [];
  let chars = 0;
  for (const p of paragraphs) {
    if (cur.length && (chars + p.text.length > PAGE_CHARS || cur.length >= PAGE_MAX_PARAS)) {
      pages.push({ index: pages.length, paragraphs: cur });
      cur = [];
      chars = 0;
    }
    cur.push(p);
    chars += p.text.length;
  }
  if (cur.length) pages.push({ index: pages.length, paragraphs: cur });
  return pages;
}

/** Куски для серверной озвучки /api/tts (ограничение длины запроса). */
export function splitForSpeech(text: string, maxChars = 600): string[] {
  const out: string[] = [];
  let buf = '';
  for (const s of splitSentences(text)) {
    if (buf && (buf + ' ' + s).length > maxChars) {
      out.push(buf);
      buf = s;
    } else buf = buf ? buf + ' ' + s : s;
  }
  if (buf) out.push(buf);
  return out;
}

export type TextToken = { text: string; word: boolean };

/** Разбить текст на слова и разделители. Апостроф и дефис внутри слова сохраняются. */
export function tokenize(text: string): TextToken[] {
  const re = /[A-Za-z\u00C0-\u024F]+(?:['’\-][A-Za-z\u00C0-\u024F]+)*/g;
  const out: TextToken[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), word: false });
    out.push({ text: m[0], word: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), word: false });
  return out;
}

export function normalizeWord(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/^['\-]+|['\-]+$/g, '')
    .replace(/'s$/, '');
}

const IRREGULAR: Record<string, string> = {
  went: 'go', gone: 'go', was: 'be', were: 'be', been: 'be', had: 'have', has: 'have', did: 'do',
  does: 'do', done: 'do', said: 'say', made: 'make', came: 'come', took: 'take', taken: 'take',
  saw: 'see', seen: 'see', knew: 'know', known: 'know', got: 'get', gotten: 'get', gave: 'give',
  given: 'give', found: 'find', thought: 'think', told: 'tell', became: 'become', left: 'leave',
  felt: 'feel', brought: 'bring', began: 'begin', begun: 'begin', kept: 'keep', held: 'hold',
  wrote: 'write', written: 'write', stood: 'stand', heard: 'hear', meant: 'mean', met: 'meet',
  ran: 'run', paid: 'pay', sat: 'sit', spoke: 'speak', spoken: 'speak', led: 'lead', grew: 'grow',
  grown: 'grow', lost: 'lose', fell: 'fall', fallen: 'fall', sent: 'send', built: 'build',
  understood: 'understand', drew: 'draw', drawn: 'draw', broke: 'break', broken: 'break',
  spent: 'spend', rose: 'rise', risen: 'rise', drove: 'drive', driven: 'drive', bought: 'buy',
  wore: 'wear', worn: 'wear', chose: 'choose', chosen: 'choose', children: 'child', men: 'man',
  women: 'woman', feet: 'foot', teeth: 'tooth', mice: 'mouse', better: 'good', best: 'good',
  worse: 'bad', worst: 'bad', ate: 'eat', eaten: 'eat', forgot: 'forget', forgotten: 'forget',
  hid: 'hide', hidden: 'hide', threw: 'throw', thrown: 'throw', caught: 'catch', taught: 'teach',
  fought: 'fight', sold: 'sell', slept: 'sleep', sang: 'sing', sung: 'sing', swam: 'swim',
  flew: 'fly', flown: 'fly', drank: 'drink', won: 'win', woke: 'wake', woken: 'wake',
};

/** Кандидаты для поиска в базе: само слово, затем возможные начальные формы. */
export function lemmaCandidates(raw: string): string[] {
  const w = normalizeWord(raw);
  const out: string[] = [];
  const add = (x: string) => {
    if (x && !out.includes(x)) out.push(x);
  };
  add(w);
  if (IRREGULAR[w]) add(IRREGULAR[w]);
  const contr = w.match(/^(.+)'(ll|re|ve|d|m|t)$/);
  if (contr) {
    add(contr[1]);
    if (contr[2] === 't' && contr[1].endsWith('n')) add(contr[1].slice(0, -1));
  }
  if (w.length > 4 && w.endsWith('ies')) add(w.slice(0, -3) + 'y');
  if (w.length > 3 && w.endsWith('es')) {
    add(w.slice(0, -2));
    add(w.slice(0, -1));
  }
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) add(w.slice(0, -1));
  if (w.length > 4 && w.endsWith('ied')) add(w.slice(0, -3) + 'y');
  if (w.length > 3 && w.endsWith('ed')) {
    const base = w.slice(0, -2);
    add(base);
    add(base + 'e');
    if (base.length > 2 && base[base.length - 1] === base[base.length - 2]) add(base.slice(0, -1));
  }
  if (w.length > 4 && w.endsWith('ing')) {
    const base = w.slice(0, -3);
    add(base);
    add(base + 'e');
    if (base.length > 2 && base[base.length - 1] === base[base.length - 2]) add(base.slice(0, -1));
  }
  if (w.length > 4 && w.endsWith('ily')) add(w.slice(0, -3) + 'y');
  if (w.length > 4 && w.endsWith('ly')) add(w.slice(0, -2));
  if (w.length > 4 && w.endsWith('er')) {
    add(w.slice(0, -2));
    add(w.slice(0, -1));
  }
  if (w.length > 5 && w.endsWith('est')) {
    add(w.slice(0, -3));
    add(w.slice(0, -2));
  }
  return out;
}

/** «¶1–¶3, ¶5» из списка номеров. */
export function formatParagraphRanges(nums: number[]): string {
  const sorted = [...new Set(nums)].sort((a, b) => a - b);
  const parts: string[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
    parts.push(j > i ? '¶' + sorted[i] + '–¶' + sorted[j] : '¶' + sorted[i]);
    i = j + 1;
  }
  return parts.join(', ');
}

export function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
}
