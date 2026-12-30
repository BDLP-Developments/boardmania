// The timer on this phone: running it, remembering it, its sound, and keeping the screen on. It's never sent anywhere.
// What it looks like and where it opens are up to `screens/Timer.tsx`.

import { leftOf, paused, readCountdown, started, stateOf, turnedOver, withLength, type Countdown } from './countdown.ts';
import { keep, read } from './phone.ts';
import { getSoundReady, ring, wakeSound } from './sound.ts';
import { createStore } from './store.ts';
import { toastAfter } from './toast.ts';

const LATE = 2000; // After this many milliseconds, the sound would no longer say anything.

const remembered = () => readCountdown(read('timer', 'countdown'), Date.now());
const soundOn = () => read('timer', 'sound') !== 'off';

const store = createStore({
  countdown: remembered(),
  /** When this page last looked at the clock. */
  now: Date.now(),
  sound: soundOn(),
  /** How often it was turned over since the page opened. */
  turns: 0,
});

let watching = 0; // how many places have the timer itself on screen
let next: number | undefined;
let toldOf = store.get().countdown.told ? store.get().countdown.endsAt : undefined; // the end this page has told them about

/** Looks at the clock again, and does so once more when the next second starts. */
function look() {
  clearTimeout(next);
  const now = Date.now();
  let { countdown } = store.get();
  const state = stateOf(countdown, now);
  if (state === 'up' && toldOf !== countdown.endsAt) {
    toldOf = countdown.endsAt;
    countdown = { ...countdown, told: true };
    remember(countdown);
    if (store.get().sound && now - countdown.endsAt! < LATE) void ring();
    if (!watching) toastAfter('Time’s up!', () => stateOf(store.get().countdown, Date.now()) === 'up');
  }
  store.set({ countdown, now });
  if (state === 'running') next = window.setTimeout(look, leftOf(countdown, now) % 1000 || 1000);
  void keepScreenOn(watching > 0 && state === 'running');
}

const remember = (countdown: Countdown) => keep('timer', 'countdown', JSON.stringify(countdown));

function change(countdown: Countdown) {
  remember(countdown);
  store.set({ countdown });
  look();
}

// ---------- What someone can do ----------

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

export function chooseSound(sound: boolean) {
  keep('timer', 'sound', sound ? 'on' : 'off');
  store.set({ sound });
  if (sound) getSoundReady();
}

/** For a part that shows the timer itself: the screen stays on meanwhile. Gives back what to do when it's gone. */
export function watchTimer() {
  watching++;
  look();
  return () => {
    watching--;
    const { countdown } = store.get();
    if (!watching && stateOf(countdown, Date.now()) === 'up') change({ length: countdown.length }); // They've seen it.
    else look();
  };
}

/** The timer, for a part that draws it. `left` is in milliseconds, and `part` is how much that is of the whole, from 1 to 0. */
export function useTimer() {
  const { countdown, now, sound, turns } = store.use();
  const left = leftOf(countdown, now);
  return { state: stateOf(countdown, now), length: countdown.length, left, part: left / (countdown.length * 1000), sound, turns };
}

// ---------- Keeping the screen on ----------

let wanted = false;
let asking = false;
let lock: WakeLockSentinel | null = null;

/** Not every browser can, and a phone that's low on power may refuse. */
async function keepScreenOn(on: boolean) {
  wanted = on;
  if (!on) {
    void lock?.release();
    lock = null;
  } else if (!asking && (!lock || lock.released) && document.visibilityState === 'visible') {
    asking = true;
    try {
      lock = await navigator.wakeLock.request('screen');
      if (!wanted) void keepScreenOn(false); // It stopped meanwhile.
    } catch { /* Then it turns off like it always does. */ }
    asking = false;
  }
}

// ---------- Coming back ----------

function comeBack() {
  if (document.visibilityState !== 'visible') return;
  if (store.get().sound) wakeSound();
  look();
}

document.addEventListener('visibilitychange', comeBack);
window.addEventListener('pageshow', comeBack);

// After reloading, any tap gets the sound ready for a timer that's still running.
document.addEventListener('click', () => {
  const { countdown, sound } = store.get();
  if (sound && stateOf(countdown, Date.now()) === 'running') getSoundReady();
}, true);

// Another tab changed it.
window.addEventListener('storage', ({ key }) => {
  if (key !== null && !key.startsWith('boardmania.timer.')) return;
  store.set({ countdown: remembered(), sound: soundOn() });
  look();
});

look();
