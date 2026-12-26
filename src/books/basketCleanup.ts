/**
 * Очистка «Корзины ДЗ» и автоматическое удаление «осиротевших» ДЗ по книгам.
 *
 * Задания корзины — это practice tasks на сервере. Удалить задание может только его
 * автор (role 'own' / 'created'). Задание, назначенное ученику другим человеком
 * (role 'assigned'), с сервера удалить нельзя, поэтому такие задания при удалении
 * из корзины ученика просто скрываются локально (список скрытых id в kv).
 *
 * ДЗ по книге хранит тексты абзацев внутри самого задания, поэтому ученику на другом
 * устройстве книга преподавателя не нужна — назначенные задания ('assigned')
 * автоматическая очистка никогда не трогает.
 */
import {
  deletePracticeTask,
  libraryBooks,
  teacherTasks,
  updatePracticeTask,
} from '../api/client';
import type { PracticeItem, PracticeItemInput, PracticeTask } from '../api/client';
import { practiceTasks } from '../offline/tasks';
import { kvGet, kvSet } from '../storage/kv';
import { decodeBookHomeworkItem, isBookHomeworkItem } from './bookStore';

const hiddenKey = (scope: string) => 'mylingo.basket.hidden.' + scope;

export async function loadHiddenTasks(scope: string): Promise<Set<number>> {
  try {
    const raw = await kvGet(hiddenKey(scope));
    const arr = raw ? (JSON.parse(raw) as number[]) : [];
    return new Set(Array.isArray(arr) ? arr.map(Number) : []);
  } catch {
    return new Set();
  }
}

export async function hideTasks(scope: string, ids: number[]): Promise<void> {
  const cur = await loadHiddenTasks(scope);
  ids.forEach((id) => cur.add(id));
  await kvSet(hiddenKey(scope), JSON.stringify([...cur]));
}

/** Можно ли удалить задание с сервера: только автор. */
export const canDeleteTask = (t: PracticeTask) => t.role !== 'assigned';

/** Все задания корзины: свои/полученные + (для учителя) выданные ученикам. */
export async function loadBasketTasks(isTeacher: boolean): Promise<PracticeTask[]> {
  const list = (await practiceTasks()).tasks ?? [];
  if (isTeacher) {
    try {
      const t = (await teacherTasks()).tasks ?? [];
      const ids = new Set(list.map((x) => x.id));
      t.forEach((x) => {
        if (!ids.has(x.id)) list.push(x);
      });
    } catch {
      /* ignore */
    }
  }
  return list;
}

function itemToInput(it: PracticeItem): PracticeItemInput {
  return {
    type: it.type,
    word_id: it.word_id ?? null,
    sentence_index: it.sentence_index ?? null,
    source_id: it.source_id ?? '',
    label: it.label,
    detail: it.detail ?? '',
    meta: it.meta,
  };
}

/** Удалить одно задание из корзины. Возвращает 'deleted' (с сервера) или 'hidden' (скрыто локально). */
export async function removeBasketTask(scope: string, t: PracticeTask): Promise<'deleted' | 'hidden'> {
  if (canDeleteTask(t)) {
    await deletePracticeTask(t.id);
    return 'deleted';
  }
  await hideTasks(scope, [t.id]);
  return 'hidden';
}

/** Очистить корзину целиком: свои задания удаляются с сервера, чужие назначенные — скрываются. */
export async function clearBasketTasks(
  scope: string,
  tasks: PracticeTask[],
): Promise<{ removed: number; errors: string[] }> {
  let removed = 0;
  const errors: string[] = [];
  const hide: number[] = [];
  for (const t of tasks) {
    if (!canDeleteTask(t)) {
      hide.push(t.id);
      removed += 1;
      continue;
    }
    try {
      await deletePracticeTask(t.id);
      removed += 1;
    } catch (e) {
      errors.push((t.title || '#' + t.id) + ': ' + (e instanceof Error ? e.message : String(e)));
    }
  }
  if (hide.length) await hideTasks(scope, hide);
  return { removed, errors };
}

/**
 * Удалить из корзины ДЗ по книгам, которых больше нет на полке пользователя
 * (или все ДЗ по книгам, если полка пуста). Трогает только задания, созданные
 * самим пользователем. Если список книг или заданий загрузить не удалось —
 * ничего не удаляет.
 */
export async function pruneOrphanBookHomework(isTeacher: boolean): Promise<number> {
  let bookIds: Set<number>;
  let tasks: PracticeTask[];
  try {
    const books = await libraryBooks();
    bookIds = new Set((books ?? []).map((b) => b.text_id));
    tasks = await loadBasketTasks(isTeacher);
  } catch {
    return 0;
  }
  let changed = 0;
  for (const t of tasks) {
    if (!canDeleteTask(t)) continue;
    const items = t.items ?? [];
    const bookItems = items.filter((it) => isBookHomeworkItem(it));
    if (!bookItems.length) continue;
    const orphan = (it: PracticeItem) => {
      const hw = decodeBookHomeworkItem(it);
      const id = hw?.bookId ?? 0;
      return bookIds.size === 0 || !id || !bookIds.has(id);
    };
    const orphans = bookItems.filter(orphan);
    if (!orphans.length) continue;
    const keep = items.filter((it) => !orphans.includes(it));
    try {
      if (!keep.length && !(t.words ?? []).length) {
        await deletePracticeTask(t.id);
      } else {
        await updatePracticeTask(t.id, {
          title: t.title,
          note: t.note ?? '',
          set_id: t.set_id,
          items: keep.map(itemToInput),
          word_ids: (t.words ?? []).map((w) => w.word_id),
          goal: t.goal,
          deadline: t.deadline ?? '',
        });
      }
      changed += 1;
    } catch {
      /* ignore — попробуем при следующем открытии */
    }
  }
  return changed;
}
