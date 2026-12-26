/** Один аккаунт Star Typing на десктопе, в вебе и в телефоне. */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import {
  ApiError,
  clearToken,
  currentPilot,
  getToken,
  login as apiLogin,
  loginByTicket,
  logout as apiLogout,
  register as apiRegister,
  setToken,
  usesHostSession,
} from '../api/client';
import type { AuthResponse, Pilot } from '../api/client';
import { isNetworkError, setCacheOwner } from '../offline/cache';
import { forgetDownloads } from '../offline/download';
import { setOnline } from '../offline/net';
import { kvDelete, kvGet, kvSet } from '../storage/kv';

/** Кто вошёл — чтобы приложение открывалось без сети. Токен лежит отдельно, здесь его нет. */
const PILOT_KEY = 'mylingo.pilot';

type AuthValue = {
  pilot: Pilot | null;
  ready: boolean;
  signIn: (callsign: string, pin: string) => Promise<void>;
  signUp: (callsign: string, pin: string, city?: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Сервер уже сохранил выбор: обновляем локального пилота без повторного логина. */
  updatePilot: (patch: Partial<Pilot>) => void;
  /** Встроенный модуль: в программе сменили пилота — перечитать, кто вошёл. */
  reloadPilot: () => Promise<void>;
  /** Встроенный модуль на десктопе: войти тем же пилотом без повторного PIN. */
  enterByTicket: (callsign: string, ticket: string) => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [pilot, show] = useState<Pilot | null>(null);
  // Владельца копий меняем до первого запроса новых экранов.
  const setPilot = useCallback((next: Pilot | null | ((cur: Pilot | null) => Pilot | null)) => {
    if (typeof next !== 'function') setCacheOwner(next?.id);
    show(next);
  }, []);
  const [ready, setReady] = useState(false);

  /** Вход больше не действует: забываем и пилота, и его копии. */
  const forget = useCallback(async () => {
    await clearToken();
    await kvDelete(PILOT_KEY);
    await forgetDownloads();
    setPilot(null);
  }, [setPilot]);

  useEffect(() => {
    if (!pilot || usesHostSession()) return;
    const { token: _token, ...safe } = pilot as Pilot & { token?: string };
    void kvSet(PILOT_KEY, JSON.stringify(safe));
  }, [pilot]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        // Встроенный модуль входит по cookie сайта — своего токена у него нет.
        if (!usesHostSession() && !(await getToken())) return;
        if (!usesHostSession()) {
          const kept = await kvGet(PILOT_KEY).then((raw) => (raw ? (JSON.parse(raw) as Pilot) : null)).catch(() => null);
          if (!alive) return;
          if (kept) {
            setPilot(kept);
            setReady(true);                      // сервер спросим следом: ждать его, чтобы открыться, незачем
          }
        }
        const me = await currentPilot();
        if (!alive) return;
        if (me) setPilot(me);
        else await forget();
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) await forget();
        else if (isNetworkError(error)) setOnline(false);
      } finally {
        if (alive) setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [forget, setPilot]);

  const updatePilot = useCallback((patch: Partial<Pilot>) => {
    setPilot((current) => (current ? { ...current, ...patch } : current));
  }, [setPilot]);

  const reloadPilot = useCallback(async () => {
    try {
      setPilot(await currentPilot());
    } catch {
      // Сервер временно недоступен — остаёмся с прежним пилотом.
    }
  }, [setPilot]);

  const enterByTicket = useCallback(async (callsign: string, ticket: string) => {
    try {
      const auth = await loginByTicket(callsign, ticket);
      await setToken(auth.token);
      setPilot(auth);
    } catch {
      // Билет не принят — остаётся обычный экран входа.
    }
  }, [setPilot]);

  const value = useMemo<AuthValue>(
    () => ({
      pilot,
      ready,
      updatePilot,
      reloadPilot,
      enterByTicket,
      signIn: async (callsign, pin) => {
        const auth: AuthResponse = await apiLogin(callsign, pin);
        await setToken(auth.token);
        setPilot(auth);
      },
      signUp: async (callsign, pin, city) => {
        const auth: AuthResponse = await apiRegister(callsign, pin, city);
        await setToken(auth.token);
        setPilot(auth);
      },
      signOut: async () => {
        if (usesHostSession()) await apiLogout().catch(() => undefined);
        await forget();
      },
    }),
    [pilot, ready, updatePilot, reloadPilot, enterByTicket, setPilot, forget],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
