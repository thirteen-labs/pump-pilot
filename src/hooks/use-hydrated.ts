import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

/** True on native immediately, and on web only after browser hydration. */
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  );
}
