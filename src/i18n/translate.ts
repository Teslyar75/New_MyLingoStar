/** Перевод подписи серверным словарём.
 *
 * Составные строки приходят одним ребёнком Text («Готово: 100% · попыток 2»),
 * поэтому переводим известные куски. Ищем только на границах слов: жадный поиск
 * по символу находил внутри слов короткие ключи настольного словаря
 * («с» → «сек», «да» → «так») и портил подписи.
 */
export function sortedKeys(dictionary: Record<string, string>): string[] {
  return Object.keys(dictionary).sort((a, b) => b.length - a.length);
}

export function translatePhrase(
  phrase: string,
  dictionary: Record<string, string>,
  keys: string[],
): string {
  if (dictionary[phrase]) return dictionary[phrase];
  if (!phrase) return phrase;
  let rest = phrase;
  let out = '';
  while (rest) {
    // Ключ может начинаться/заканчиваться пробелом (« слов», «Сегодня: »),
    // но не имеет права обрывать слово посредине.
    const offset = phrase.length - rest.length;
    const before = offset > 0 ? phrase[offset - 1] : '';
    const key = keys.find((item) => {
      if (!rest.startsWith(item)) return false;
      const after = rest[item.length] ?? '';
      const startOk = offset === 0 || before === ' ' || item[0] === ' ';
      const endOk = !after || after === ' ' || item[item.length - 1] === ' ';
      return startOk && endOk;
    });
    if (key) {
      out += dictionary[key];
      rest = rest.slice(key.length);
    } else {
      out += rest[0];
      rest = rest.slice(1);
    }
  }
  return out;
}
