/**
 * Локальное хранилище «ключ → строка»: localStorage в браузере, expo-sqlite на телефоне.
 * Если хранилище недоступно, данные живут в памяти до перезапуска.
 */
import { Platform } from 'react-native';

const memory = new Map<string, string>();

type SqlDb = {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...params: (string | number | null)[]): Promise<unknown>;
  getFirstAsync<T>(sql: string, ...params: (string | number | null)[]): Promise<T | null>;
};

let dbPromise: Promise<SqlDb | null> | null = null;

async function db(): Promise<SqlDb | null> {
  if (Platform.OS === 'web') return null;
  if (!dbPromise) {
    dbPromise = (async () => {
      try {
        const SQLite = await import('expo-sqlite');
        const d = (await SQLite.openDatabaseAsync('mylingostar.db')) as unknown as SqlDb;
        await d.execAsync('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL);');
        return d;
      } catch {
        return null;
      }
    })();
  }
  return dbPromise;
}

function webStorage(): Storage | undefined {
  try {
    return Platform.OS === 'web' ? globalThis.localStorage : undefined;
  } catch {
    return undefined;
  }
}

export async function kvGet(key: string): Promise<string | null> {
  const ls = webStorage();
  if (ls) {
    try {
      return ls.getItem(key);
    } catch {
      return memory.get(key) ?? null;
    }
  }
  const d = await db();
  if (d) {
    try {
      const row = await d.getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', key);
      return row?.v ?? null;
    } catch {
      /* fallback */
    }
  }
  return memory.get(key) ?? null;
}

export async function kvSet(key: string, value: string): Promise<void> {
  memory.set(key, value);
  const ls = webStorage();
  if (ls) {
    try {
      ls.setItem(key, value);
    } catch {
      /* quota */
    }
    return;
  }
  const d = await db();
  if (d) {
    try {
      await d.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', key, value);
    } catch {
      /* memory only */
    }
  }
}

export async function kvDelete(key: string): Promise<void> {
  memory.delete(key);
  const ls = webStorage();
  if (ls) {
    try {
      ls.removeItem(key);
    } catch {
      /* ignore */
    }
    return;
  }
  const d = await db();
  if (d) {
    try {
      await d.runAsync('DELETE FROM kv WHERE k = ?', key);
    } catch {
      /* ignore */
    }
  }
}
