// Opening pop-ups, going back, and not losing what someone filled in. `parts/Popup.tsx` draws them.

import { flushSync } from 'react-dom';
import { createStore } from './store.ts';
import { toast } from './toast.ts';

export type PopupId = 'log' | 'play' | 'photo' | 'players' | 'games' | 'rivals' | 'picker' | 'me' | 'recap' | 'seasons' | 'season-over' | 'rename-group' | 'invite' | 'settings' | 'news' | 'turn-timer' | 'turn-times' | 'round-table' | 'table-game' | 'table-player' | 'table-order' | 'table-taken' | 'bank-limits' | 'leave';

/** A button that's waiting for something, such as "log/next". It starts with where the button is. */
export type Task = `${PopupId | 'home'}/${string}`;

interface Popups {
  /** Which are open, and the screen each one shows. */
  open: Partial<Record<PopupId, string>>;
  /** How often each one has shown a screen, so that every time starts afresh. */
  shown: Partial<Record<PopupId, number>>;
  /** Which ones go back to another screen first. Their X says so. */
  inside: Partial<Record<PopupId, boolean>>;
  running: ReadonlyMap<Task, object>;
  /** What went wrong, by the id of the place that says it. */
  problems: Partial<Record<string, string>>;
}

export const popups = createStore<Popups>({ open: {}, shown: {}, inside: {}, running: new Map(), problems: {} });

export const dialogOf = (id: PopupId) => document.getElementById(id) as HTMLDialogElement;
export const isOnScreen = (id: PopupId, screen?: string) => (screen ? popups.get().open[id] === screen : id in popups.get().open);
const anyOpen = () => document.querySelector('dialog[open]') !== null;

/** Changes what's on screen straight away, so it can get the focus. iPhones only open the keyboard during the tap. */
export const drawNow = (change: () => void) => flushSync(change);

/** Puts the focus somewhere. It draws every change first, because the browser scrolls to it as the page is then. */
export function focusOn(id: string, options?: FocusOptions) {
  drawNow(() => {});
  document.getElementById(id)?.focus(options);
}

// ---------- Opening and closing ----------

/** Opens a pop-up without a place on the way back. Most use `showScreen`. */
export function openPopup(id: PopupId, screen = 'main') {
  const { open, shown } = popups.get();
  drawNow(() => popups.set({ open: { ...open, [id]: screen }, shown: { ...shown, [id]: (shown[id] ?? 0) + 1 } }));
  const dialog = dialogOf(id);
  if (!dialog.open) dialog.showModal();
}

export function closePopup(id: PopupId) {
  dialogOf(id).close();
  closed(id);
  // The browser's own close event can come after the next pop-up opened. Waits for code that opens one straight away.
  queueMicrotask(forgetPath);
}

/** Also for when the browser closed it. */
export function closed(id: PopupId) {
  if (!isOnScreen(id)) return;
  const { [id]: _, ...open } = popups.get().open;
  popups.set({ open });
}

export function closeAll() {
  for (const id of Object.keys(popups.get().open) as PopupId[]) closePopup(id);
}

/** Does something once a pop-up has closed. */
export const onceClosed = (id: PopupId, then: () => void) => dialogOf(id).addEventListener('close', then, { once: true });

export interface Screen {
  popup: PopupId;
  /** Which one, in a pop-up with several. */
  screen?: string;
  /** The id of its title, which gets the focus. */
  title: string;
  /** Shows it again on the way back. */
  show: () => void;
  /** Nothing comes before it, such as a list. */
  first?: boolean;
}

/** Shows a screen, and opens its pop-up if it isn't yet. */
export function showScreen(screen: Screen) {
  arrive(screen);
  openPopup(screen.popup, screen.screen);
  const dialog = dialogOf(screen.popup);
  dialog.scrollTop = 0;
  focusOn(screen.title);
  markSaved(screen.popup);
}

// ---------- Going back ----------

let path: Screen[] = []; // the screens they came through, the one they're on last

function arrive(screen: Screen) {
  const at = path.findIndex(before => before.popup === screen.popup && before.screen === screen.screen);
  if (at >= 0) path.length = at; // Back on a screen they came through.
  if (screen.first) path = [];
  path.push(screen);
  nameX(screen.popup);
}

export const nameX = (id: PopupId, inside = path.length > 1) => popups.set({ inside: { ...popups.get().inside, [id]: inside } });

/** With nothing open any more, there's nothing to go back to. */
function forgetPath() {
  if (!anyOpen()) path = [];
}
document.addEventListener('close', forgetPath, true);

/** What a pop-up does its own way. */
interface Rules {
  /** Goes back one step inside a screen, and says whether it did. */
  back?: (saving: boolean) => boolean;
  /** Whether there's something to go back to. The others look at the path. */
  before?: (saving: boolean) => Screen | null | undefined;
  /** What someone filled in so far. */
  filledIn?: () => string;
  /** Whether they'd lose something that isn't in the form on screen. */
  unsaved?: () => boolean;
  /** Whether a busy button doesn't mean that something is being saved. */
  notSaving?: () => boolean;
}

const rules: Partial<Record<PopupId, Rules>> = {};
export const setRules = (id: PopupId, own: Rules) => { rules[id] = own; };

/** The screen they're on, or came from if that isn't on the path. */
export const lastScreen = () => path.at(-1);

/** These only open on top of something else, which is still there when they close. */
const onTop: PopupId[] = ['me', 'leave', 'photo', 'table-game', 'table-player', 'table-order', 'table-taken', 'bank-limits'];

/** Back to the screen underneath: the step before in this pop-up, the pop-up it came from, or the page. */
function goBack(id: PopupId) {
  const saving = isSaving(id);
  const own = rules[id];
  if (own?.back?.(saving)) return;
  // Something on top of this one may have closed without going back, such as a game that was removed. Then it's still on the path.
  const at = path.findLastIndex(({ popup }) => popup === id);
  const before = own?.before ? own.before(saving) : onTop.includes(id) ? null : path[at - 1];
  if (before?.popup !== id) closePopup(id);
  // A play opens on top of Recap. Keep the log's position, date range and focused entry on return.
  if (before?.popup === 'recap' && isOnScreen('recap')) arrive(before);
  else before?.show();
}

/** The X, a tap outside and Escape all go back, but ask first if that would lose something. */
export function leave(id: PopupId) {
  if (isSaving(id) || !isUnsaved(id)) return goBack(id);
  leaving = id;
  openPopup('leave');
  focusOn('leave-title');
}

let leaving: PopupId | null = null;

export function leaveAnyway() {
  closePopup('leave');
  if (leaving) goBack(leaving);
}

// ---------- What someone filled in ----------

const asSaved = new Map<PopupId, string>(); // what was in its form when it opened

/** From here on, only what they change after this counts as unsaved. */
export const markSaved = (id: PopupId) => { asSaved.set(id, filledIn(id)); };

/** Everything in the form on screen that only counts once it's saved, to tell whether they changed anything. */
function filledIn(id: PopupId): string {
  const own = rules[id]?.filledIn;
  if (own) return own();
  const boxes = [...dialogOf(id).querySelectorAll<HTMLElement>('form :is(input, textarea, [aria-pressed]):not([data-kept] *)')].filter(node => node.offsetParent);
  return JSON.stringify(boxes.map(node => {
    if (node.matches('[aria-pressed]')) return node.textContent + node.getAttribute('aria-pressed')!;
    const box = node as HTMLInputElement;
    return box.matches('[type=radio], [type=checkbox]') ? box.checked : box.value;
  }));
}

export const isUnsaved = (id: PopupId) => Boolean(rules[id]?.unsaved?.()) || filledIn(id) !== (asSaved.get(id) ?? '[]');

// ---------- Saving ----------

export const isSaving = (id: PopupId) => !rules[id]?.notSaving?.() && [...popups.get().running.keys()].some(task => task.startsWith(`${id}/`));
export const isRunning = (task: Task) => popups.get().running.has(task);

/** Runs an action once at a time, so a double tap can't log a game twice. */
export async function busy(task: Task, action: () => unknown, onError: (error: Error) => void) {
  if (isRunning(task)) return;
  const run = {};
  popups.set({ running: new Map(popups.get().running).set(task, run) });
  try {
    await action();
  } catch (error) {
    onError(error as Error);
  } finally {
    if (popups.get().running.get(task) === run) release(task);
  }
}

/** Frees a button for a new pop-up while an earlier action is still finishing. */
export function release(...tasks: Task[]) {
  const running = new Map(popups.get().running);
  for (const task of tasks) running.delete(task);
  popups.set({ running });
}

export const setProblem = (place: string, message = '') => popups.set({ problems: { ...popups.get().problems, [place]: message } });

/** Shows what went wrong next to the button, or over the page if they've closed the pop-up since. */
export const problemIn = (place: string) => (error: Error) => {
  drawNow(() => setProblem(place, error.message));
  if (!document.getElementById(place)?.offsetParent) toast(error.message);
};
