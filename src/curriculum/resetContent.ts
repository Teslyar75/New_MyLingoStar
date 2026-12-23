/** Сбросить загруженные карточки: при следующем показе они придут с сервера заново. */
import { subscribeUiLanguage, getUiLanguage } from '../i18n/uiLanguageStore';
import { clearContentCache } from './contentApi';
import { resetCurriculum } from './lessonBuilder';
import { clearSetsCache } from './setsCatalog';
import { clearVerbsCache } from './verbsApi';

export function resetContent() {
  clearContentCache();
  resetCurriculum();
  clearSetsCache();
  clearVerbsCache();
}

// Переводы приходят на языке интерфейса: сменился язык — карточки перечитываем.
let lang = getUiLanguage();
subscribeUiLanguage(() => {
  if (getUiLanguage() === lang) return;
  lang = getUiLanguage();
  resetContent();
});
