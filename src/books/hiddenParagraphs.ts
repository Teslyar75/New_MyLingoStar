/** Убранные из книги абзацы: хранятся на устройстве у каждого пилота, сама книга не меняется. */
import { useCallback, useEffect, useState } from 'react';

import { kvGet, kvSet } from '../storage/kv';

const key = (scope: string, bookId: number) => 'mylingo.bookhidden.' + scope + '.' + bookId;

export async function loadHidden(scope: string, bookId: number): Promise<Set<number>> {
  try {
    const raw = JSON.parse((await kvGet(key(scope, bookId))) ?? '[]') as unknown;
    return new Set(Array.isArray(raw) ? raw.filter((n): n is number => Number.isInteger(n) && n > 0) : []);
  } catch {
    return new Set();
  }
}

export function saveHidden(scope: string, bookId: number, hidden: ReadonlySet<number>): Promise<void> {
  return kvSet(key(scope, bookId), JSON.stringify([...hidden].sort((a, b) => a - b)));
}

/** `hidden` — null, пока читается: до этого страницы не раскладываем, чтобы они не прыгали. */
export function useHiddenParagraphs(scope: string, bookId: number) {
  const [hidden, setHidden] = useState<Set<number> | null>(null);
  useEffect(() => {
    let alive = true;
    setHidden(null);
    void loadHidden(scope, bookId).then((h) => {
      if (alive) setHidden(h);
    });
    return () => {
      alive = false;
    };
  }, [scope, bookId]);

  const change = useCallback(
    (numbers: number[], hide: boolean) => {
      setHidden((old) => {
        const next = new Set(old ?? []);
        numbers.forEach((n) => (hide ? next.add(n) : next.delete(n)));
        void saveHidden(scope, bookId, next);
        return next;
      });
    },
    [scope, bookId],
  );
  return { hidden, change };
}
