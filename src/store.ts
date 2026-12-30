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
    /** Reads one thing from it, and the part is only drawn again when that changes. */
    useOnly: <Key extends keyof State>(key: Key) => useSyncExternalStore(subscribe, () => state[key]),
  };
}

/**
 * Wait for this after an answer from the browser, before changing anything. Safari sometimes handles one halfway through
 * someone's typing: the text is in the box, but the page hasn't heard yet. Drawing the page then puts the old text back.
 * What a timer starts always comes before or after, never in between. Nobody types in a page that's out of sight, and some
 * browsers slow its timers down, so there it goes straight on.
 */
export const ownTurn = async () => { if (!document.hidden) await new Promise(done => { setTimeout(done); }); };
