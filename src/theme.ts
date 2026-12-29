// Light or dark, as someone chose it in Settings. `public/theme.js` puts the colors on the page, before this has loaded.

import { keep } from './phone.ts';
import { createStore } from './store.ts';

export type Choice = 'device' | 'light' | 'dark';

declare global {
  interface Window {
    /** From `public/theme.js`. Not there if that file didn't load. */
    theme?: { chosen: () => Choice; choose: (choice: Choice) => void };
  }
}

const chosen = () => window.theme?.chosen() ?? 'device';

export const theme = createStore({ choice: chosen() });
window.addEventListener('themechosen', () => theme.set({ choice: chosen() })); // Here, or in another tab.

export function chooseTheme(choice: Choice) {
  keep('theme', 'choice', choice);
  window.theme?.choose(choice);
}
