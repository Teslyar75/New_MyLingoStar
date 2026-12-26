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
  const [pilot, setPilot] = useState<Pilot | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        // Встроенный модуль входит по cookie сайта — своего токена у него нет.
        if (!usesHostSession() && !(await getToken())) return;
        const me = await currentPilot();
        if (!alive) return;
        if (me) setPilot(me);
        else await clearToken();
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) await clearToken();
      } finally {
        if (alive) setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const updatePilot = useCallback((patch: Partial<Pilot>) => {
    setPilot((current) => (current ? { ...current, ...patch } : current));
  }, []);

  const reloadPilot = useCallback(async () => {
    try {
      setPilot(await currentPilot());
    } catch {
      // Сервер временно недоступен — остаёмся с прежним пилотом.
    }
  }, []);

  const enterByTicket = useCallback(async (callsign: string, ticket: string) => {
    try {
      const auth = await loginByTicket(callsign, ticket);
      await setToken(auth.token);
      setPilot(auth);
    } catch {
      // Билет не принят — остаётся обычный экран входа.
    }
  }, []);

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
        await clearToken();
        setPilot(null);
      },
    }),
    [pilot, ready, updatePilot, reloadPilot, enterByTicket],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
