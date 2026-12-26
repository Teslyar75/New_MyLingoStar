/** Память вместо SQLite и IndexedDB. */
export const copies = new Map();
export const copyGet = async (key) => copies.get(key) ?? null;
export const copySet = async (key, value) => void copies.set(key, value);
export const copyClear = async () => copies.clear();
export const copySize = async () => [...copies.values()].join('').length;
