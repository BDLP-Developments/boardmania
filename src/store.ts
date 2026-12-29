import { useSyncExternalStore } from 'react';

/**
 * Something several parts of the page share. `get` reads it anywhere, `set` changes some of it, and `use` reads it in a
 * React part, which is drawn again after every change.
 */
export function createStore<State extends object>(initial: State) {
  let state = initial;
  const listeners = new Set<() => void>();
  const get = () => state;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  return {
    get,
    set(change: Partial<State>) {
      state = { ...state, ...change };
      for (const listener of [...listeners]) listener();
    },
    use: () => useSyncExternalStore(subscribe, get),
  };
}
