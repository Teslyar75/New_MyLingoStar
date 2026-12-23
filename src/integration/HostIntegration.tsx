/**
 * Невидимый узел: держит вход, тему, язык интерфейса и прогресс модуля в согласии
 * с программой, в которую он встроен. Вне Star Typing ничего не делает.
 */
import { useEffect, useRef } from 'react';

import { useAuth } from '../auth/AuthContext';
import { clearContentCache } from '../curriculum/contentApi';
import { isStudyLangCode, setStudyLanguage } from '../curriculum/languageStore';
import { resetCurriculum } from '../curriculum/lessonBuilder';
import { clearSetsCache } from '../curriculum/setsCatalog';
import { useLanguage } from '../i18n/LanguageContext';
import { isUiLangCode, setUiLanguage } from '../i18n/uiLanguageStore';
import { useSkin } from '../theme';
import { SKINS } from '../theme/skins';
import { isEmbedded, onHostMessage, postToHost } from './hostBridge';
import { startPathSync } from './pathSync';

function Integration() {
  const { pilot, ready, reloadPilot, enterByTicket } = useAuth();
  const { skin, setSkinId, ready: skinReady } = useSkin();
  const { interfaceLanguage, ready: langReady } = useLanguage();
  /** Последние значения, о которых программа знает: отправляем только отличия — без эха. */
  const known = useRef<{ skin?: string; uiLang?: string; pilot?: number | null }>({});
  const sync = useRef<ReturnType<typeof startPathSync> | null>(null);
  const actions = useRef({ reloadPilot, enterByTicket, setSkinId });
  actions.current = { reloadPilot, enterByTicket, setSkinId };

  useEffect(
    () =>
      onHostMessage((m) => {
        const act = actions.current;
        if (m.type === 'context') {
          if (typeof m.skin === 'string' && SKINS.some((s) => s.id === m.skin)) {
            known.current.skin = m.skin;
            act.setSkinId(m.skin);
          }
          if (isUiLangCode(m.uiLang)) {
            known.current.uiLang = m.uiLang;
            setUiLanguage(m.uiLang);
          }
          if (isStudyLangCode(m.studyLang)) setStudyLanguage(m.studyLang);
        } else if (m.type === 'pilot') {
          void act.reloadPilot();
        } else if (m.type === 'ticket') {
          if (typeof m.callsign === 'string' && typeof m.ticket === 'string') {
            void act.enterByTicket(m.callsign, m.ticket);
          }
        } else if (m.type === 'refresh') {
          clearContentCache();
          resetCurriculum();
          clearSetsCache();
          sync.current?.refresh();
        }
      }),
    [],
  );

  const allReady = ready && skinReady && langReady;
  useEffect(() => {
    if (allReady) postToHost('ready');
  }, [allReady]);

  useEffect(() => {
    if (known.current.skin === undefined || known.current.skin === skin.id) return;
    known.current.skin = skin.id;
    postToHost('skin', { skin: skin.id });
  }, [skin.id]);

  useEffect(() => {
    if (known.current.uiLang === undefined || known.current.uiLang === interfaceLanguage) return;
    known.current.uiLang = interfaceLanguage;
    postToHost('ui-lang', { uiLang: interfaceLanguage });
  }, [interfaceLanguage]);

  const pilotId = pilot?.id ?? null;
  const callsign = pilot?.callsign ?? '';
  useEffect(() => {
    if (!ready || known.current.pilot === pilotId) return;
    known.current.pilot = pilotId;
    postToHost('pilot', { pilotId, callsign });
  }, [ready, pilotId, callsign]);

  useEffect(() => {
    if (pilotId === null) return;
    const s = startPathSync(pilotId);
    sync.current = s;
    return () => {
      s.stop();
      sync.current = null;
    };
  }, [pilotId]);

  return null;
}

export function HostIntegration() {
  return isEmbedded() ? <Integration /> : null;
}
