/** Занятия по дням: свой счёт на устройстве плюс журнал сервера (программа, сайт, телефон вместе). */
import { useEffect, useState, useSyncExternalStore } from 'react';

import { apiGet } from '../api/client';
import { kvGet, kvSet } from '../storage/kv';
import { dayOf, GOALS, mergeDays } from './today';
import type { Days } from './today';

const KEEP = 400;
let scope = 'guest';
let loaded: string | null = null;
let own: Days = {};
let goal = GOALS[0];
let version = 0;
const listeners = new Set<() => void>();
const emit = () => {
  version += 1;
  listeners.forEach((l) => l());
};
const key = () => 'mylingo.days.' + scope;
const goalKey = () => 'mylingo.goal.' + scope;

export async function loadActivity(pilotId: number | string | null | undefined) {
  scope = pilotId ? String(pilotId) : 'guest';
  const wanted = scope;
  loaded = null;
  let days: Days = {};
  let g = GOALS[0];
  try {
    days = JSON.parse((await kvGet(key())) ?? '{}') as Days;
    g = Number(await kvGet(goalKey())) || GOALS[0];
  } catch {
    days = {};
  }
  if (scope !== wanted) return;
  own = days;
  goal = g;
  loaded = wanted;
  emit();
}

/** Ученик выполнил ещё одно задание (оценка речи). */
export function noteStudy() {
  if (loaded !== scope) return;                 // ещё читаем прошлые дни: не затереть их
  const today = dayOf(Date.now());
  const days = { ...own, [today]: (own[today] ?? 0) + 1 };
  own = Object.fromEntries(Object.entries(days).sort().slice(-KEEP));
  void kvSet(key(), JSON.stringify(own));
  emit();
}

export function setGoal(n: number) {
  goal = n;
  void kvSet(goalKey(), String(n));
  emit();
}

/** Дни занятий и цель. Без сети и у гостя — только свой счёт. Новый `visit` перечитывает журнал сервера. */
export function useActivity(signedIn: boolean, visit = 0): { days: Days; goal: number } {
  useSyncExternalStore((cb) => (listeners.add(cb), () => void listeners.delete(cb)), () => version, () => version);
  const [server, setServer] = useState<{ scope: string; days: Days }>({ scope: '', days: {} });
  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    const asked = scope;
    void apiGet<{ days: Array<{ day: string; items: number }> }>('/api/journal/days?days=366')
      .then((r) => {
        if (alive) setServer({ scope: asked, days: Object.fromEntries(r.days.map((d) => [d.day, d.items])) });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [signedIn, visit]);
  return { days: server.scope === scope ? mergeDays(own, server.days) : own, goal };
}
