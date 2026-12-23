/**
 * Прогресс «Пути» и отметки «Знаю / Не знаю» — общие для веб-версии и десктопа.
 *
 * Локальное хранилище остаётся главным для экранов; здесь только обмен с
 * POST /api/integration/path. Сервер сливает, а не заменяет: по каждой карточке
 * побеждает более новая запись, лучшие оценки не уменьшаются.
 * Работает только во встроенном модуле.
 */
import { apiPost } from '../api/client';
import {
  exportProgress,
  mergeProgress,
  progressScope,
  subscribeProgress,
} from '../curriculum/progress';
import type { ItemProgress } from '../curriculum/progress';
import { exportSortStates, mergeSortStates, sortScope, subscribeSortMarks } from '../curriculum/sortMarks';
import type { SetState } from '../curriculum/sortMarks';
import { kvGet, kvSet } from '../storage/kv';
import { postToHost } from './hostBridge';

type Progress = Record<string, ItemProgress>;
type Marks = Record<string, SetState>;
type Reply = { progress?: Progress; marks?: Marks };

function changedProgress(now: Progress, sent: Map<string, string>): Progress {
  const out: Progress = {};
  for (const [key, value] of Object.entries(now)) {
    if (sent.get(key) !== JSON.stringify(value)) out[key] = value;
  }
  return out;
}

function changedMarks(now: Marks, base: Marks): Marks {
  const out: Marks = {};
  for (const [setId, state] of Object.entries(now)) {
    const old = base[setId];
    const marks: SetState['marks'] = {};
    for (const [key, mark] of Object.entries(state.marks)) {
      if (old?.marks[key] !== mark) marks[key] = mark;
    }
    const moved = JSON.stringify(old?.returned ?? []) !== JSON.stringify(state.returned);
    if (Object.keys(marks).length || moved) out[setId] = { marks, returned: state.returned };
  }
  return out;
}

/** Запустить обмен для пилота; возвращает { refresh, stop }. */
export function startPathSync(pilotId: number | string) {
  const id = String(pilotId);
  const baseKey = `mylingo.pathsync.${id}`;
  let stopped = false;
  let busy = false;
  let again = false;
  let wantFull = true;
  let base: Marks | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const sent = new Map<string, string>();

  const mine = () => progressScope() === id && sortScope() === id;

  const run = async () => {
    if (stopped) return;
    // Экраны ещё читают хранилище этого пилота — ждём, чтобы не отправить чужой прогресс.
    if (!mine()) {
      schedule(200);
      return;
    }
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    const full = wantFull;
    try {
      if (!base) {
        const raw = await kvGet(baseKey);
        base = raw ? (JSON.parse(raw) as Marks) : {};
      }
      if (stopped || !mine()) return;
      const progress = changedProgress(exportProgress(), sent);
      const snapshot = JSON.parse(JSON.stringify(exportSortStates())) as Marks;
      const marks = changedMarks(snapshot, base);
      if (!full && !Object.keys(progress).length && !Object.keys(marks).length) return;
      const fingerprints = Object.entries(progress).map(([k, v]) => [k, JSON.stringify(v)] as const);
      const reply = await apiPost<Reply>('/api/integration/path', { progress, marks, full });
      if (stopped || !mine()) return;
      wantFull = wantFull && !full;
      for (const [k, v] of fingerprints) sent.set(k, v);
      base = snapshot;
      if (full) {
        // Сначала запоминаем ответ сервера, потом подмешиваем: иначе он ушёл бы обратно.
        for (const [k, v] of Object.entries(mergeProgress(reply.progress ?? {}))) sent.set(k, JSON.stringify(v));
        mergeSortStates(reply.marks ?? {}, snapshot);
        base = { ...snapshot, ...(reply.marks ?? {}) };
      }
      await kvSet(baseKey, JSON.stringify(base));
      if (fingerprints.length) postToHost('path');
    } catch {
      // Нет сети или сервер старой версии: локальный прогресс цел, повторим при следующем изменении.
    } finally {
      busy = false;
      if (again) {
        again = false;
        schedule(300);
      }
    }
  };

  const schedule = (ms: number) => {
    if (stopped) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void run();
    }, ms);
  };

  const offProgress = subscribeProgress(() => schedule(1500));
  const offMarks = subscribeSortMarks(() => schedule(1500));
  schedule(0);

  return {
    refresh: () => {
      wantFull = true;
      schedule(0);
    },
    stop: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      offProgress();
      offMarks();
    },
  };
}
