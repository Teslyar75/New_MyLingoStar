/**
 * Корзина урока (ДЗ) для преподавателя и отметки «ДЗ» у ученика.
 *
 * Черновик корзины хранится локально. При выдаче состав упаковывается в формат
 * существующего /api/english/practice/tasks:
 * - слова → type 'word' (word_id) или 'cefr' (source_id = уровень), если id нет;
 * - грамматика → type 'grammar' (source_id = id урока);
 * - фразовые глаголы и словообразование → type 'grammar' с ПУСТЫМ source_id
 *   (сервер проверяет source_id только когда он не пуст) и meta.mls_kind,
 *   meta.mls_id. Ключ пункта на сервере = grammar::<label>, поэтому подписи уникальны.
 * - глаголы (12 времён) → type 'verb', source_id = инфинитив (сервер проверяет, что такой глагол есть).
 * Плюс метка урока [MLS:<lessonId>] в начале примечания (note ≤ 400 символов).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { practiceTasks } from '../offline/tasks';
import { createPracticeTask, teacherAssign, teacherTasks } from '../api/client';
import type { PracticeItemInput, PracticeTask } from '../api/client';
import { getStudyLangCode } from '../curriculum/languageStore';
import { reasonOf } from '../teacher/report';
import type { WorkKind } from '../teacher/report';
import { useAuth } from '../auth/AuthContext';
import type { BlockKind, Lesson, LevelId, PathItem } from '../curriculum/types';
import { kvGet, kvSet } from '../storage/kv';

export type BasketEntry = {
  item: PathItem;
  block: BlockKind;
  included: boolean;
  /** Добавлено вручную из другого набора. */
  extra?: boolean;
};

export type BasketDraft = {
  lessonId: string;
  level: LevelId;
  lessonIndex: number;
  title: string;
  note: string;
  goal: number;
  deadline: string;
  studentIds: number[];
  /** Группа-получатель: тогда studentIds — только выбранные из неё, пусто — вся группа. */
  groupId?: number | null;
  kind?: WorkKind;
  /** Язык урока; у старых черновиков его нет — они английские. */
  lang?: string;
  blocks: Record<BlockKind, boolean>;
  entries: BasketEntry[];
  updatedAt: number;
};

export type AssignedLesson = { taskId: number; lessonId: string; title: string; role: string; pct: number };

type Ctx = {
  draft: BasketDraft | null;
  startFromLesson: (lesson: Lesson) => void;
  update: (patch: Partial<BasketDraft>) => void;
  toggleBlock: (kind: BlockKind) => void;
  toggleEntry: (key: string) => void;
  removeEntry: (key: string) => void;
  addExtra: (item: PathItem, block: BlockKind) => void;
  clear: () => void;
  includedEntries: BasketEntry[];
  assign: () => Promise<{ created: number; errors: string[] }>;
  assigned: AssignedLesson[];
  refreshAssigned: () => Promise<void>;
  lessonHasHomework: (lessonId: string) => boolean;
};

const OLD_SERVER = 'Сервер ещё не умеет срезы: выдано как домашнее задание.';

const BasketContext = createContext<Ctx | null>(null);

const ALL_BLOCKS: Record<BlockKind, boolean> = {
  words: true,
  frequency: false,
  grammar: true,
  phrasal: true,
  formation: true,
  verbs: true,
};

export const LESSON_MARK = /\[MLS:([^\]]+)\]/;

export function lessonMark(lessonId: string) {
  return `[MLS:${lessonId}]`;
}

export function packBasket(draft: BasketDraft): { items: PracticeItemInput[]; skipped: number; overflow: number } {
  const items: PracticeItemInput[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  const chosen = draft.entries.filter((e) => e.included && draft.blocks[e.block]);
  for (const e of chosen) {
    const it = e.item;
    let out: PracticeItemInput | null = null;
    const lang = draft.lang ?? 'en';
    if (it.kind === 'word' && lang !== 'en') {
      // Другие языки сервер ищет по написанию, номера у него — английские.
      if (it.slug) out = { type: 'word', source_id: it.slug, label: it.label, detail: it.translation ?? '' };
    } else if (it.kind === 'word') {
      if (it.wordId) out = { type: 'word', word_id: it.wordId, label: it.label, detail: it.translation ?? '' };
      else out = { type: 'cefr', source_id: draft.level, label: it.label, detail: it.translation ?? '' };
    } else if (it.kind === 'grammar') {
      out = { type: 'grammar', source_id: it.sourceId ?? '', label: it.label, detail: it.detail ?? '' };
    } else if (it.kind === 'phrasal') {
      out = {
        type: 'grammar',
        source_id: '',
        label: `Фразовый глагол: ${it.label}`,
        detail: it.translation ?? '',
        meta: { mls_kind: 'phrasal', mls_id: it.sourceId ?? it.key },
      };
    } else if (it.kind === 'verb') {
      const lemma = (it.lemma ?? it.label).trim().toLowerCase();
      out = {
        type: 'verb',
        source_id: lemma,
        label: lemma,
        detail: [it.translation, it.detail].filter(Boolean).join(' · '),
        meta: { mls_kind: 'verb', v2: it.v2 ?? '', v3: it.v3 ?? '' },
      };
    } else if (it.kind === 'formation') {
      out = {
        type: 'grammar',
        source_id: '',
        label: `Словообразование: ${it.label}`,
        detail: [it.translation, it.detail].filter(Boolean).join(' · '),
        meta: { mls_kind: 'formation', mls_id: it.sourceId ?? it.key },
      };
    }
    if (!out) {
      skipped += 1;
      continue;
    }
    const dedupe = `${out.type}|${out.word_id ?? ''}|${out.source_id ?? ''}|${out.label}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    items.push(out);
  }
  const overflow = Math.max(0, items.length - 100);
  return { items: items.slice(0, 100), skipped, overflow };
}

export function LessonBasketProvider({ children }: { children: ReactNode }) {
  const { pilot } = useAuth();
  const scope = pilot?.id ? String(pilot.id) : 'guest';
  const draftKey = `mylingo.basket.${scope}`;
  const [draft, setDraft] = useState<BasketDraft | null>(null);
  const [assigned, setAssigned] = useState<AssignedLesson[]>([]);

  useEffect(() => {
    let alive = true;
    void kvGet(draftKey).then((raw) => {
      if (!alive) return;
      try {
        if (!raw) setDraft(null);
        else {
          const parsed = JSON.parse(raw) as BasketDraft;
          // Черновики, сохранённые до появления блока глаголов.
          setDraft({ ...parsed, blocks: { ...ALL_BLOCKS, ...(parsed.blocks ?? {}) } });
        }
      } catch {
        setDraft(null);
      }
    });
    return () => {
      alive = false;
    };
  }, [draftKey]);

  const save = useCallback(
    (next: BasketDraft | null) => {
      setDraft(next);
      void kvSet(draftKey, next ? JSON.stringify(next) : '');
    },
    [draftKey],
  );

  const startFromLesson = useCallback(
    (lesson: Lesson) => {
      const entries: BasketEntry[] = [];
      const seen = new Set<string>();
      for (const b of lesson.blocks) {
        if (b.kind === 'frequency') continue; // частотные слова урока — те же слова темы
        for (const item of b.items) {
          if (seen.has(item.key)) continue;
          seen.add(item.key);
          entries.push({ item, block: b.kind, included: true });
        }
      }
      save({
        lessonId: lesson.id,
        level: lesson.level,
        lessonIndex: lesson.index,
        title: `Урок ${lesson.index} · ${lesson.level}: ${lesson.title}`,
        note: '',
        goal: 2,
        deadline: '',
        studentIds: [],
        groupId: null,
        kind: 'homework',
        lang: getStudyLangCode(),
        blocks: { ...ALL_BLOCKS },
        entries,
        updatedAt: Date.now(),
      });
    },
    [save],
  );

  const mutate = useCallback(
    (fn: (d: BasketDraft) => BasketDraft) => {
      setDraft((cur) => {
        if (!cur) return cur;
        const next = { ...fn(cur), updatedAt: Date.now() };
        void kvSet(draftKey, JSON.stringify(next));
        return next;
      });
    },
    [draftKey],
  );

  const refreshAssigned = useCallback(async () => {
    if (!pilot) {
      setAssigned([]);
      return;
    }
    const out: AssignedLesson[] = [];
    const collect = (tasks: PracticeTask[]) => {
      for (const t of tasks) {
        const m = LESSON_MARK.exec(t.note ?? '');
        if (m) out.push({ taskId: t.id, lessonId: m[1], title: t.title, role: t.role, pct: t.pct ?? 0 });
      }
    };
    try {
      collect((await practiceTasks()).tasks ?? []);
    } catch {
      /* offline */
    }
    if (pilot.is_teacher || pilot.is_developer) {
      try {
        collect((await teacherTasks()).tasks ?? []);
      } catch {
        /* not a teacher on server */
      }
    }
    const uniq = new Map<number, AssignedLesson>();
    out.forEach((a) => uniq.set(a.taskId, a));
    setAssigned([...uniq.values()]);
  }, [pilot]);

  useEffect(() => {
    void refreshAssigned();
  }, [refreshAssigned]);

  const assign = useCallback(async () => {
    if (!draft) return { created: 0, errors: ['Корзина пуста'] };
    const { items, overflow } = packBasket(draft);
    if (!items.length) return { created: 0, errors: ['В корзине нет выбранных пунктов'] };
    const prefix = `${lessonMark(draft.lessonId)} `;
    const note = (prefix + (draft.note || '') + (overflow ? ` (+${overflow} пунктов не поместилось: лимит 100)` : '')).slice(0, 400);
    const common = {
      title: draft.title.slice(0, 120),
      note,
      set_id: `lesson:${draft.lessonId}`.slice(0, 48),
      items,
      goal: Math.min(20, Math.max(1, draft.goal || 2)),
      deadline: draft.deadline || '',
      lang: draft.lang ?? 'en',
      kind: draft.kind ?? 'homework',
    };
    if (draft.groupId) {
      try {
        const r = await teacherAssign(draft.groupId, { ...common, student_ids: draft.studentIds });
        await refreshAssigned();
        return { created: r.tasks, errors: common.kind === 'check' && r.kind !== 'check' ? [OLD_SERVER] : [] };
      } catch (e) {
        return { created: 0, errors: [reasonOf(e)] };
      }
    }
    const targets: Array<number | undefined> = draft.studentIds.length ? draft.studentIds : [undefined];
    let created = 0;
    const errors: string[] = [];
    for (const pid of targets) {
      try {
        const made = await createPracticeTask({
          ...common,
          pilot_id: pid,
        });
        created += 1;
        if (common.kind === 'check' && made.kind !== 'check' && !errors.includes(OLD_SERVER)) errors.push(OLD_SERVER);
      } catch (e) {
        errors.push(e instanceof Error ? e.message : String(e));
      }
    }
    if (created) await refreshAssigned();
    return { created, errors };
  }, [draft, refreshAssigned]);

  const value = useMemo<Ctx>(() => {
    const includedEntries = draft ? draft.entries.filter((e) => e.included && draft.blocks[e.block]) : [];
    return {
      draft,
      startFromLesson,
      update: (patch) => mutate((d) => ({ ...d, ...patch })),
      toggleBlock: (kind) => mutate((d) => ({ ...d, blocks: { ...d.blocks, [kind]: !d.blocks[kind] } })),
      toggleEntry: (key) =>
        mutate((d) => ({ ...d, entries: d.entries.map((e) => (e.item.key === key ? { ...e, included: !e.included } : e)) })),
      removeEntry: (key) => mutate((d) => ({ ...d, entries: d.entries.filter((e) => e.item.key !== key) })),
      addExtra: (item, block) =>
        mutate((d) =>
          d.entries.some((e) => e.item.key === item.key)
            ? { ...d, entries: d.entries.map((e) => (e.item.key === item.key ? { ...e, included: true } : e)) }
            : { ...d, entries: [...d.entries, { item, block, included: true, extra: true }] },
        ),
      clear: () => save(null),
      includedEntries,
      assign,
      assigned,
      refreshAssigned,
      lessonHasHomework: (lessonId) => assigned.some((a) => a.lessonId === lessonId),
    };
  }, [draft, startFromLesson, mutate, save, assign, assigned, refreshAssigned]);

  return <BasketContext.Provider value={value}>{children}</BasketContext.Provider>;
}

export function useBasket(): Ctx {
  const v = useContext(BasketContext);
  if (!v) throw new Error('useBasket must be used inside LessonBasketProvider');
  return v;
}
