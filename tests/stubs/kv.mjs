export const disk = new Map();
export const kvGet = async (key) => disk.get(key) ?? null;
export const kvSet = async (key, value) => void disk.set(key, value);
