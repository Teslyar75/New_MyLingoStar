/** Есть ли связь с сервером. Узнаём по самим запросам: отдельный датчик сети телефона о сервере ничего не знает. */
import { useSyncExternalStore } from 'react';

/** Столько после сбоя не дёргаем сервер, если есть сохранённый ответ. */
export const RECHECK_MS = 20_000;

let failedAt = 0;
let offline = false;
const listeners = new Set<() => void>();

export const isOffline = () => offline;
/** Сбой был только что: ждать ещё одного ни к чему. */
export const justFailed = () => offline && Date.now() - failedAt < RECHECK_MS;

export function setOnline(ok: boolean) {
  if (!ok) failedAt = Date.now();
  if (offline === !ok) return;
  offline = !ok;
  listeners.forEach((l) => l());
}

export function subscribeNet(cb: () => void): () => void {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

export const useOffline = () => useSyncExternalStore(subscribeNet, isOffline, isOffline);
