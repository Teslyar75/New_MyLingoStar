/** Реестр карточек текущей сессии: экраны передают друг другу только ключ. */
import type { BlockKind, LevelId, PathItem } from './types';

export type ItemContext = {
  item: PathItem;
  block?: BlockKind;
  level?: LevelId;
  lessonId?: string;
  siblings?: PathItem[];
};

const items = new Map<string, ItemContext>();

export function registerItems(list: PathItem[], ctx: Omit<ItemContext, 'item' | 'siblings'> = {}) {
  for (const item of list) items.set(item.key, { item, siblings: list, ...ctx });
}

export function registerItem(item: PathItem, ctx: Omit<ItemContext, 'item'> = {}) {
  items.set(item.key, { item, ...ctx });
}

export function getItem(key: string): ItemContext | undefined {
  return items.get(key);
}

export function updateItem(key: string, patch: Partial<PathItem>) {
  const cur = items.get(key);
  if (cur) {
    const next = { ...cur.item, ...patch };
    items.set(key, { ...cur, item: next });
    if (cur.siblings) {
      const sib = cur.siblings.map((x) => (x.key === key ? next : x));
      for (const x of sib) {
        const c = items.get(x.key);
        if (c) items.set(x.key, { ...c, siblings: sib });
      }
    }
  }
}
