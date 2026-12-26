/** Состояние связи с сервером/Vosk, офлайн-демо и выбранный уровень. */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { NO_MODEL } from '../api/asrLang';
import { asrStatus } from '../api/client';
import { useStudyLanguage } from '../curriculum/languageStore';
import { useAuth } from '../auth/AuthContext';
import { loadActivity } from '../curriculum/activity';
import { pingServer } from '../curriculum/contentApi';
import { dropOldCopies } from '../offline/cache';
import { setOnline, useOffline } from '../offline/net';
import { loadProgress } from '../curriculum/progress';
import { loadSortMarks } from '../curriculum/sortMarks';
import type { LevelId } from '../curriculum/types';

type ServerState = 'checking' | 'online' | 'offline';

type Ctx = {
  server: ServerState;
  asr: { ok: boolean; reason?: string | null } | null;
  demo: boolean;
  setDemo: (v: boolean) => void;
  checkConnection: () => Promise<void>;
  level: LevelId;
  setLevel: (l: LevelId) => void;
};

const AppStateContext = createContext<Ctx | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const { pilot } = useAuth();
  const studyCode = useStudyLanguage().lang.code;
  const [server, setServer] = useState<ServerState>('checking');
  const [asr, setAsr] = useState<{ ok: boolean; reason?: string | null } | null>(null);
  const [demo, setDemo] = useState(false);
  const [level, setLevel] = useState<LevelId>('A1');

  const checkConnection = useCallback(async () => {
    setServer('checking');
    const ok = await pingServer();
    setServer(ok ? 'online' : 'offline');
    setOnline(ok);
    if (ok) {
      try {
        const a = await asrStatus(studyCode);
        setAsr({ ok: !!a.ok, reason: a.reason === NO_MODEL ? 'нет модели' : a.reason });
      } catch {
        setAsr({ ok: false, reason: 'нет ответа' });
      }
    } else {
      setAsr({ ok: false, reason: 'сервер недоступен' });
    }
  }, [studyCode]);

  const offline = useOffline();
  useEffect(() => {
    void checkConnection();
  }, [checkConnection, offline]);
  useEffect(() => void dropOldCopies(), []);

  useEffect(() => {
    void loadProgress(pilot?.id ?? (demo ? 'demo' : null));
    void loadSortMarks(pilot?.id ?? (demo ? 'demo' : null));
    void loadActivity(pilot?.id ?? (demo ? 'demo' : null));
  }, [pilot?.id, demo]);

  const value = useMemo(
    () => ({ server, asr, demo, setDemo, checkConnection, level, setLevel }),
    [server, asr, demo, checkConnection, level],
  );
  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): Ctx {
  const v = useContext(AppStateContext);
  if (!v) throw new Error('useAppState must be used inside AppStateProvider');
  return v;
}
