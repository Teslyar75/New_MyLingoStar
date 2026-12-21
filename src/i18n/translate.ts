/** Перевод подписи словарём интерфейса (ключ — русская фраза).
 *
 * Составные строки приходят одним ребёнком Text («Готово: 100% · попыток 2»),
 * поэтому переводим известные куски. Ищем только на границах слов: жадный поиск
 * по символу находил внутри слов короткие ключи и портил подписи.
 *
 * MyLingoStar: кусочный перевод применяется, только если ВСЕ кириллические
 * слова строки покрыты словарём. Иначе строка остаётся исходной — так перевод
 * слова/предложения из учебного контента не превращается в смесь языков.
 */
export function sortedKeys(dictionary: Record<string, string>): string[] {
  return Object.keys(dictionary).sort((a, b) => b.length - a.length);
}

const CYRILLIC = /[А-Яа-яЁёІіЇїЄєҐґ]/;

export function translatePhrase(
  phrase: string,
  dictionary: Record<string, string>,
  keys: string[],
): string {
  if (!phrase || !CYRILLIC.test(phrase)) return phrase;
  const exact = dictionary[phrase];
  if (exact) return exact;
  const lead = phrase.match(/^\s*/)?.[0] ?? '';
  const trail = phrase.match(/\s*$/)?.[0] ?? '';
  const core = phrase.trim();
  if (core !== phrase && dictionary[core]) return lead + dictionary[core].trim() + trail;
  if (!keys.length) return phrase;

  let rest = phrase;
  let out = '';
  let matched = false;
  let uncoveredCyrillic = false;
  while (rest) {
    const offset = phrase.length - rest.length;
    const before = offset > 0 ? phrase[offset - 1] : '';
    const key = keys.find((item) => {
      if (!rest.startsWith(item)) return false;
      const after = rest[item.length] ?? '';
      const startOk = offset === 0 || !CYRILLIC.test(before) || !CYRILLIC.test(item[0] ?? '');
      const endOk = !after || !CYRILLIC.test(after) || !CYRILLIC.test(item[item.length - 1] ?? '');
      return startOk && endOk;
    });
    if (key) {
      out += dictionary[key];
      rest = rest.slice(key.length);
      matched = true;
    } else {
      if (CYRILLIC.test(rest[0])) uncoveredCyrillic = true;
      out += rest[0];
      rest = rest.slice(1);
    }
  }
  return matched && !uncoveredCyrillic ? out : phrase;
}
