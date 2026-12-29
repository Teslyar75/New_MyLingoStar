/** Адрес сервера, введённый руками: «192.168.0.104:8000», «star.example.com». Не адрес — null. */
export function cleanServer(raw: string): string | null {
  const text = raw.trim();
  if (!text || /\s/.test(text)) return null;
  if (/:\/\//.test(text) && !/^https?:\/\//i.test(text)) return null;
  const local = /^(localhost|\d+\.\d+\.\d+\.\d+|\[)/i.test(text);
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : (local ? 'http://' : 'https://') + text);
    return /^https?:$/.test(url.protocol) && url.hostname ? url.protocol + '//' + url.host : null;
  } catch {
    return null;
  }
}
