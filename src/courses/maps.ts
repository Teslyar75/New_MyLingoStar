/** Поиск языковых курсов рядом: ссылка на Google Карты. Ключ не нужен, уходят только язык и город. */
import type { StudyLangCode } from '../curriculum/languageStore';
import type { UiLangCode } from '../i18n/uiDictionaries';

const NAMES: Record<UiLangCode, Record<StudyLangCode, string>> = {
  ru: { en: 'курсы английского языка', de: 'курсы немецкого языка', es: 'курсы испанского языка', fr: 'курсы французского языка', it: 'курсы итальянского языка' },
  uk: { en: 'курси англійської мови', de: 'курси німецької мови', es: 'курси іспанської мови', fr: 'курси французької мови', it: 'курси італійської мови' },
  en: { en: 'English language courses', de: 'German language courses', es: 'Spanish language courses', fr: 'French language courses', it: 'Italian language courses' },
  de: { en: 'Englischkurse', de: 'Deutschkurse', es: 'Spanischkurse', fr: 'Französischkurse', it: 'Italienischkurse' },
  es: { en: 'cursos de inglés', de: 'cursos de alemán', es: 'cursos de español', fr: 'cursos de francés', it: 'cursos de italiano' },
  fr: { en: 'cours d’anglais', de: 'cours d’allemand', es: 'cours d’espagnol', fr: 'cours de français', it: 'cours d’italien' },
  it: { en: 'corsi di inglese', de: 'corsi di tedesco', es: 'corsi di spagnolo', fr: 'corsi di francese', it: 'corsi di italiano' },
};

/** Город, как его ввели, без лишних пробелов. */
export const cleanCity = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 80);

/** Без города Карты ищут там, где находится телефон, — если он им это разрешил. */
export function coursesUrl(study: StudyLangCode, ui: UiLangCode, city: string): string {
  const query = [NAMES[ui][study], cleanCity(city)].filter(Boolean).join(' ');
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query);
}

/** Партнёр присылает адрес сайта с сервера: открываем только обычные ссылки. */
export const safeUrl = (url: string) => (/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url) ? url : '');
