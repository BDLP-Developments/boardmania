// The timer on this phone: running it, remembering it, its sound, and keeping the screen on. It's never sent anywhere.
// What it looks like and where it opens are up to `screens/Timer.tsx`.

import { askAgain, keepScreenOn } from './awake.ts';
import { leftOf, paused, readCountdown, sensible, started, stateOf, turnedOver, withLength, type Countdown } from './countdown.ts';
import { keep, read } from './phone.ts';
import { getSoundReady, hasSound, ring, wakeSound } from './sound.ts';
import { createStore } from './store.ts';
import { toastAfter } from './toast.ts';

const LATE = 2000; // After this many milliseconds, the sound would no longer say anything.

const turnedOn = () => read('timer', 'on') === 'yes';
const remembered = () => readCountdown(read('timer', 'countdown'), Date.now());
const soundOn = () => read('timer', 'sound') !== 'off';
const isSeen = () => document.visibilityState === 'visible';

const store = createStore({
  /** Whether they want it, from Settings. */
  on: turnedOn(),
  countdown: remembered(),
  /** When this page last looked at the clock. */
  now: Date.now(),
  sound: soundOn(),
  /** How often it was turned over since the page opened. */
  turns: 0,
});

let watching = 0; // how many places have the timer itself on screen
let next: number | undefined;

let quiet = () => false;
/** While a timed game runs in this page, that one makes the sound and keeps the screen on. */
export const quietWhile = (isBusy: () => boolean) => { quiet = isBusy; };

const isUp = () => store.get().on && stateOf(store.get().countdown, Date.now()) === 'up';

/** Looks at the clock again, and does so once more when the next second starts, or at the end if nobody sees it. */
function look() {
  clearTimeout(next);
  const now = Date.now();
  const before = store.get().countdown;
  const countdown = sensible(before, now);
  store.set({ countdown, now });
  if (countdown !== before) remember(countdown);
  const { on } = store.get();
  const state = on ? stateOf(countdown, now) : 'ready';
  if (state === 'up') sayItsUp(now);
  if (state === 'running') {
    const left = leftOf(countdown, now);
    // A tab in the background comes a little later, so that the one they're looking at goes first.
    next = window.setTimeout(look, isSeen() ? left % 1000 || 1000 : left + 300);
  }
  void keepScreenOn('timer', watching > 0 && !quiet() && state === 'running' && isSeen());
}

/** The sound can be heard from the background, but a message would be gone before they're back. Other tabs may have done either. */
function sayItsUp(now: number) {
  if (quiet()) return;
  const { countdown, sound } = store.get();
  const saved = remembered();
  const { told, rung } = saved.endsAt === countdown.endsAt ? saved : countdown;
  const rings = !rung && sound && hasSound() && now - countdown.endsAt! < LATE;
  const tells = !told && isSeen();
  if (!rings && !tells) return;
  const done = { ...countdown, ...((told || tells) && { told: true }), ...((rung || rings) && { rung: true }) };
  remember(done);
  store.set({ countdown: done });
  if (rings) void ring(() => store.get().sound && isUp());
  if (tells && !watching) toastAfter('Time’s up!', () => !watching && isUp());
}

const remember = (countdown: Countdown) => keep('timer', 'countdown', JSON.stringify(countdown));

function change(countdown: Countdown) {
  askAgain();
  remember(countdown);
  store.set({ countdown });
  look();
}

// ---------- What someone can do ----------

/** Shows or hides it on this phone. Turning it off also stops and forgets what was running. */
export function chooseTimer(on: boolean) {
  keep('timer', 'on', on ? 'yes' : 'no');
  store.set({ on });
  change({ length: store.get().countdown.length });
}

/** Starting a timed game somewhere else shows it from then on. */
export function turnOnTimer() {
  if (!store.get().on) chooseTimer(true);
}

export function startTimer() {
  if (store.get().sound) getSoundReady();
  change(started(store.get().countdown, Date.now()));
}

export const pauseTimer = () => change(paused(store.get().countdown, Date.now()));

/** Turns it over for the next turn. */
export function nextTurn() {
  if (store.get().sound) getSoundReady();
  store.set({ turns: store.get().turns + 1 });
  change(turnedOver(store.get().countdown, Date.now()));
}

export const chooseLength = (length: number) => change(withLength(store.get().countdown, length, Date.now()));

/** For when a timed game takes over. */
export function stopTimer() {
  const { countdown } = store.get();
  if (stateOf(countdown, Date.now()) !== 'ready') change({ length: countdown.length });
}

export const soundIsOn = () => store.get().sound;
/** How long the sand runs, in seconds. A timed game uses the same. */
export const sandLength = () => store.get().countdown.length;

export function chooseSound(sound: boolean) {
  keep('timer', 'sound', sound ? 'on' : 'off');
  store.set({ sound });
  if (sound) getSoundReady();
}

/** For a part that shows the timer itself: the screen stays on meanwhile. Gives back what to do when it's gone. */
export function watchTimer() {
  watching++;
  askAgain();
  look();
  return () => {
    watching--;
    const { countdown } = store.get();
    if (!watching && stateOf(countdown, Date.now()) === 'up') change({ length: countdown.length }); // They've seen it.
    else look();
  };
}

/** Whether they want it. A part that needs nothing else isn't drawn again every second. */
export const useTimerOn = () => store.useOnly('on');

/** The timer, for a part that draws it. `left` is in milliseconds, and `part` is how much that is of the whole, from 1 to 0. */
export function useTimer() {
  const { on, countdown, now, sound, turns } = store.use();
  const left = leftOf(countdown, now);
  return { on, state: stateOf(countdown, now), length: countdown.length, left, part: left / (countdown.length * 1000), sound, turns };
}

// ---------- Coming back ----------

/** Also when they leave: then the screen may turn off, and nothing has to be drawn. */
function comeBack() {
  if (isSeen() && store.get().sound) wakeSound();
  askAgain();
  look();
}

document.addEventListener('visibilitychange', comeBack);
window.addEventListener('pageshow', comeBack);

// After reloading, any tap gets the sound ready for a timer that's still running.
document.addEventListener('click', () => {
  const { on, countdown, sound } = store.get();
  if (on && sound && stateOf(countdown, Date.now()) === 'running') getSoundReady();
}, true);

// Another tab changed it.
window.addEventListener('storage', ({ key }) => {
  if (key !== null && !key.startsWith('boardmania.timer.')) return;
  store.set({ on: turnedOn(), countdown: remembered(), sound: soundOn() });
  look();
});

look();
