export const useSyncExternalStore = (_sub, get) => get();
const outside = () => { throw new Error('хуки в этих тестах не вызываются'); };
export const useState = outside;
export const useEffect = outside;
export const useCallback = outside;
