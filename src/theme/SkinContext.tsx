/** Скин — выбор пилота, сохраняется на телефоне между запусками.
 *
 * На десктопе и в вебе тот же выбор хранится у пилота; здесь пока локально,
 * ключ тот же (`st_skin`), что и в вебе. */
import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

import { applySkin, SkinContext } from '../theme';
import { DEFAULT_SKIN_ID, skinById } from '../theme/skins';

const KEY = 'st_skin';
const webStorage = Platform.OS === 'web' ? globalThis.localStorage : undefined;

async function readSkinId(): Promise<string | null> {
  try {
    if (webStorage) return webStorage.getItem(KEY);
    return await SecureStore.getItemAsync(KEY);
  } catch {
    return null;
  }
}

async function writeSkinId(id: string): Promise<void> {
  try {
    if (webStorage) webStorage.setItem(KEY, id);
    else await SecureStore.setItemAsync(KEY, id);
  } catch {
    // Хранилище недоступно — скин живёт до конца запуска.
  }
}

export function SkinProvider({ children }: { children: ReactNode }) {
  const [skinId, setSkinIdState] = useState(DEFAULT_SKIN_ID);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    void readSkinId()
      .then((stored) => {
        if (!alive || !stored) return;
        applySkin(skinById(stored));
        setSkinIdState(skinById(stored).id);
      })
      .finally(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const setSkinId = useCallback((id: string) => {
    const skin = skinById(id);
    applySkin(skin);
    setSkinIdState(skin.id);
    void writeSkinId(skin.id);
  }, []);

  const value = useMemo(
    () => ({ skin: skinById(skinId), ready, setSkinId }),
    [skinId, ready, setSkinId],
  );

  return <SkinContext.Provider value={value}>{children}</SkinContext.Provider>;
}
