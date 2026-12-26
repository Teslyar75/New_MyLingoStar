/** Сохранённые ответы сервера в браузере: IndexedDB, потому что localStorage вмещает лишь несколько мегабайт. */
type Row = { k: string; v: string; at: number };

let opened: Promise<IDBDatabase | null> | null = null;

function db(): Promise<IDBDatabase | null> {
  opened ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open('mylingo-offline', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('copies', { keyPath: 'k' }).createIndex('at', 'at');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opened;
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore, done: (value: T) => void) => void, fallback: T): Promise<T> {
  const d = await db();
  if (!d) return fallback;
  return new Promise((resolve) => {
    try {
      const tx = d.transaction('copies', mode);
      let result = fallback;
      tx.oncomplete = () => resolve(result);
      tx.onerror = tx.onabort = () => resolve(fallback);
      work(tx.objectStore('copies'), (value) => {
        result = value;
      });
    } catch {
      resolve(fallback);
    }
  });
}

export const copyGet = (key: string): Promise<string | null> =>
  run<string | null>('readonly', (store, done) => {
    const r = store.get(key);
    r.onsuccess = () => done((r.result as Row | undefined)?.v ?? null);
  }, null);

export const copySet = (key: string, value: string): Promise<void> =>
  run<void>('readwrite', (store) => void store.put({ k: key, v: value, at: Date.now() } satisfies Row), undefined);

/** Стереть всё или только сохранённое раньше `before`. */
export const copyClear = (before = Number.MAX_SAFE_INTEGER): Promise<void> =>
  run<void>('readwrite', (store) => {
    const r = store.index('at').openCursor(IDBKeyRange.upperBound(before, true));
    r.onsuccess = () => {
      r.result?.delete();
      r.result?.continue();
    };
  }, undefined);

export const copySize = (): Promise<number> =>
  run<number>('readonly', (store, done) => {
    let total = 0;
    const r = store.openCursor();
    r.onsuccess = () => {
      if (!r.result) return done(total);
      total += (r.result.value as Row).v.length;
      r.result.continue();
    };
  }, 0);
