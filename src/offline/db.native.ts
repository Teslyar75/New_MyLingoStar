/** Сохранённые ответы сервера на телефоне: отдельный файл, чтобы мегабайты уроков не мешали прогрессу. */
type SqlDb = {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...params: (string | number | null)[]): Promise<unknown>;
  getFirstAsync<T>(sql: string, ...params: (string | number | null)[]): Promise<T | null>;
};

let opened: Promise<SqlDb | null> | null = null;

function db(): Promise<SqlDb | null> {
  opened ??= (async () => {
    try {
      const SQLite = await import('expo-sqlite');
      const d = (await SQLite.openDatabaseAsync('mylingostar-offline.db')) as unknown as SqlDb;
      await d.execAsync('CREATE TABLE IF NOT EXISTS copies (k TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL, at INTEGER NOT NULL);');
      return d;
    } catch {
      return null;
    }
  })();
  return opened;
}

export async function copyGet(key: string): Promise<string | null> {
  try {
    return (await (await db())?.getFirstAsync<{ v: string }>('SELECT v FROM copies WHERE k = ?', key))?.v ?? null;
  } catch {
    return null;
  }
}

export async function copySet(key: string, value: string): Promise<void> {
  try {
    await (await db())?.runAsync('INSERT OR REPLACE INTO copies (k, v, at) VALUES (?, ?, ?)', key, value, Date.now());
  } catch {
    /* места нет — просто не сохранили */
  }
}

/** Стереть всё или только сохранённое раньше `before`. */
export async function copyClear(before = Number.MAX_SAFE_INTEGER): Promise<void> {
  try {
    await (await db())?.runAsync('DELETE FROM copies WHERE at < ?', before);
  } catch {
    /* ignore */
  }
}

export async function copySize(): Promise<number> {
  try {
    return (await (await db())?.getFirstAsync<{ n: number }>('SELECT COALESCE(SUM(LENGTH(v)), 0) AS n FROM copies'))?.n ?? 0;
  } catch {
    return 0;
  }
}
