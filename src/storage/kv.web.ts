/** Веб-версия хранилища: localStorage (expo-sqlite на вебе требует wasm и здесь не используется). */
const memory = new Map<string, string>();

function ls(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export async function kvGet(key: string): Promise<string | null> {
  const s = ls();
  if (!s) return memory.get(key) ?? null;
  try {
    return s.getItem(key);
  } catch {
    return memory.get(key) ?? null;
  }
}

export async function kvSet(key: string, value: string): Promise<void> {
  memory.set(key, value);
  try {
    ls()?.setItem(key, value);
  } catch {
    /* quota */
  }
}

export async function kvDelete(key: string): Promise<void> {
  memory.delete(key);
  try {
    ls()?.removeItem(key);
  } catch {
    /* ignore */
  }
}
