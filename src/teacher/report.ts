/** Отчёт учителя: расчёты и подписи без экрана и сети. */
export type WorkKind = 'homework' | 'check';
export type WorkState = 'new' | 'progress' | 'overdue' | 'returned' | 'done' | 'accepted';

export type ReportCell = { done: boolean; passed: boolean; good: number; attempts: number; misses: number; last_score: number; checked: number };
export type ReportItem = { key: string; type: string; label: string; detail: string; tried: number; passed: number; misses: number };
export type ReportStudent = {
  id: number;
  name: string;
  task_id: number;
  state: WorkState;
  late: boolean;
  pct: number;
  done_items: number;
  total_items: number;
  attempts: number;
  result: number | null;
  items: Record<string, ReportCell>;
};
export type WorkReport = {
  title: string;
  note: string;
  kind: WorkKind;
  goal: number;
  deadline: string;
  items: ReportItem[];
  students: ReportStudent[];
  /** Средний итог среза среди тех, кто начал писать. */
  average: number | null;
};

export const STATE_LABELS: Record<WorkState, string> = {
  new: 'Не начато',
  progress: 'В процессе',
  overdue: 'Просрочено',
  returned: 'Возвращено',
  done: 'Сдано',
  accepted: 'Принято',
};
export const KIND_LABELS: Record<WorkKind, string> = { homework: 'Домашнее задание', check: 'Срез' };

export const isFinished = (state: WorkState) => state === 'done' || state === 'accepted';

/** Задания приложения несут в примечании служебную метку урока: учителю и ученику она не нужна. */
export const cleanNote = (note: string) => note.replace(/\[MLS:[^\]]+\]/g, '').trim();

/** Кому нужна помощь — выше: сначала не сдавшие, среди них те, кто сделал меньше. */
export function studentsByNeed(rows: ReportStudent[]): ReportStudent[] {
  return [...rows].sort((a, b) =>
    Number(isFinished(a.state)) - Number(isFinished(b.state)) || (a.result ?? a.pct) - (b.result ?? b.pct) || a.name.localeCompare(b.name));
}

/** Самые трудные пункты — выше: меньше справившихся, затем больше ошибок. */
export function itemsByDifficulty(items: ReportItem[]): ReportItem[] {
  return [...items].sort((a, b) => a.passed - b.passed || b.misses - a.misses);
}

type TaskLike = {
  id: number; title: string; note: string; kind?: WorkKind; goal: number; deadline: string; state: WorkState; late: boolean; pct: number;
  done_items: number; total_items: number; result?: number | null; student: { id: number; name: string };
  items: Array<{ key: string; type: string; label: string; detail?: string; good: number; attempts: number; done: boolean; passed?: boolean; misses?: number; last_score?: number; checked?: number }>;
};

/** Личное задание одного ученика — тем же отчётом, что и работа группы. */
export function reportOfTask(t: TaskLike): WorkReport {
  const cells = Object.fromEntries(t.items.map((i) => [i.key, {
    done: i.done, passed: i.passed ?? i.done, good: i.good, attempts: i.attempts, misses: i.misses ?? 0,
    last_score: i.last_score ?? 0, checked: i.checked ?? 0,
  }]));
  return {
    title: t.title, note: t.note, kind: t.kind ?? 'homework', goal: t.goal, deadline: t.deadline, average: t.result ?? null,
    items: t.items.map((i) => ({
      key: i.key, type: i.type, label: i.label, detail: i.detail ?? '', tried: i.attempts > 0 ? 1 : 0,
      passed: cells[i.key].passed ? 1 : 0, misses: cells[i.key].misses,
    })),
    students: [{
      id: t.student.id, name: t.student.name, task_id: t.id, state: t.state, late: t.late, pct: t.pct, done_items: t.done_items,
      total_items: t.total_items, attempts: t.items.reduce((n, i) => n + i.attempts, 0), result: t.result ?? null, items: cells,
    }],
  };
}

/** Следующий несделанный пункт после `at` по кругу; -1 — всё сделано. */
export function nextOpen(items: Array<{ done: boolean; skip?: boolean }>, at: number): number {
  for (let n = 1; n <= items.length; n++) {
    const i = (at + n + items.length) % items.length;
    if (!items[i].done && !items[i].skip) return i;
  }
  return -1;
}

const REASONS: Record<string, string> = {
  bad_code: 'Группы с таким кодом нет. Проверьте код.',
  own_group: 'Это ваша группа.',
  guest: 'Гостю нельзя вступить в группу: сначала создайте аккаунт.',
  no_students: 'В группе пока нет учеников.',
  no_items: 'В корзине нет выбранных пунктов',
  note_required: 'Напишите, что исправить.',
  not_done: 'Работа ещё не сдана: возвращать нечего.',
};
/** Понятная причина вместо кода сервера. */
export function reasonOf(e: unknown): string {
  const code = (e as { code?: string } | null)?.code;
  if (code && REASONS[code]) return REASONS[code];
  if ((e as { status?: number } | null)?.status) return 'Сервер не принял запрос. Попробуйте ещё раз.';
  return 'Нет связи с сервером. Попробуйте ещё раз.';
}

/** «31.12.2026», «31.12» или «2026-12-31» → ISO; пусто — «»; не дата — null. «31.12» без года — ближайшее будущее. */
export function parseDay(text: string, now = new Date()): string | null {
  const value = text.trim().replace(/\.$/, '');
  if (!value) return '';
  const iso = /^(\d{4})-(\d\d?)-(\d\d?)$/.exec(value);
  const own = /^(\d\d?)\.(\d\d?)(?:\.(\d{4}|\d\d))?$/.exec(value);
  if (!iso && !own) return null;
  const [d, m] = iso ? [Number(iso[3]), Number(iso[2])] : [Number(own![1]), Number(own![2])];
  const given = iso ? iso[1] : own![3];
  let y = given ? Number(given) + (given.length === 2 ? 2000 : 0) : now.getFullYear();
  const at = () => new Date(y, m - 1, d, 12);
  if (!given && at() < new Date(now.getFullYear(), now.getMonth(), now.getDate())) y += 1;
  const date = at();
  if (date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return [y, String(m).padStart(2, '0'), String(d).padStart(2, '0')].join('-');
}
