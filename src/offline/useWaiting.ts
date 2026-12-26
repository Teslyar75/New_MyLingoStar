import { useSyncExternalStore } from 'react';

import { subscribeWaiting, waitingCount } from './tasks';

/** Сколько ответов ждёт связи. */
export const useWaiting = () => useSyncExternalStore(subscribeWaiting, waitingCount, waitingCount);
