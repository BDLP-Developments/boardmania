// The timed game on this phone, and getting ready for one: remembering it, its sound, and keeping the screen on. Only
// `screens/Log.tsx` sends it anywhere. What it looks like is up to `screens/RoundTable.tsx`, and the rules are in `timedGame.ts`.

import { newBank, type Bank } from './bank.ts';
import { askAgain, keepScreenOn } from './awake.ts';
import { isOpen, onEnter, onGroupChange, page, theGroupId, watching } from './group.ts';
import { dealToNewNames } from './parts/pieces.tsx';
import { drop, keep, myGroups, newestLink, read } from './phone.ts';
import { isLogged, lastSeats, NOTHING, readSeated, readTable, renamed, savedTable, seatedAs, seatedNow, withNewNames, withSeated, type Seated, type OnTable, type Setup } from './roundTable.ts';
import { getSoundReady, hasSound, ring } from './sound.ts';
import { eveningAt, playersOf, same } from './stats.ts';
import { createStore } from './store.ts';
import { begun, sensible, spentOn, type TimedGame } from './timedGame.ts';
import { quietWhile, sandLength, soundIsOn, stopTimer, useTimer } from './timer.ts';
import { toast } from './toast.ts';
import { randomId } from './words.ts';

const LATE = 2000; // After this many milliseconds, the sound would no longer say anything.
const FORGOTTEN = 30 * 60 * 1000; // The screen may turn off once a turn has taken this long.

const EMPTY: OnTable = { setup: NOTHING, game: null, seen: [], seenGame: '', rung: 0, log: null };

const store = createStore<OnTable & { turns: number }>({ ...EMPTY, /** How often the turn changed since the page opened. */ turns: 0 });
/** Apart from the rest, because it changes every second. */
const clock = createStore({ now: Date.now() });

let group = ''; // the link of the group this is the table of
let atTable = 0; // how many places have the table on screen
let next: number | undefined;

const isSeen = () => document.visibilityState === 'visible';
const isHere = () => group !== '' && isOpen(group);
const isRunning = () => {
  const game = store.get().game;
  return isHere() && (game?.since !== undefined || !!game?.banks?.some(b => b.since !== undefined && b.since + b.left > Date.now()));
};

// ---------- Remembering it ----------

/** The link it's kept under. Another tab may have replaced this one's link and moved everything already. */
function place(): string {
  const newest = newestLink(theGroupId());
  const hasMoved = read('game', newest) !== null || myGroups().some(({ id }) => id === newest);
  return hasMoved ? newest : theGroupId();
}

function remember() {
  const table = store.get();
  if (table.game || table.setup.game || table.setup.order.length || table.setup.guests.length) keep('game', place(), savedTable(table, eveningAt()));
  else drop('game', place());
}

/** Shows what's saved. The names in it are at least as new as the ones in this tab, which may have been open for a while. */
function load() {
  if (!page.get().group) return;
  group = theGroupId();
  show(watching() ? EMPTY : readTable(read('game', place()), eveningAt(), Date.now()));
}

function show(table: Partial<OnTable>) {
  store.set(table);
  const { game, setup } = store.get();
  dealToNewNames([...game?.order ?? setup.order, ...setup.guests], 'table');
  look();
}

function followGroup() {
  if (!page.get().group || !isHere()) return;
  const table = store.get();
  const before = seated();
  keepSeats(before, seatedNow(before, page.get().group!, playersOf(page.get().group!).map(({ name }) => name)));
  if (isLogged(table, page.get().group!.plays)) { // It got through after all, or another tab logged it.
    toast(`${table.game!.game} is in the books.`);
    return change(EMPTY);
  }
  const now = withNewNames(table, page.get().group!, playersOf(page.get().group!).map(({ name }) => name));
  if (now === table) return;
  show(now);
  if (now.game || now.setup.order.length) remember();
}

/** They gave someone another name on this phone, also someone who hasn't played yet. */
export function renameAtTable(from: string, to: string) {
  keepSeats(seated(), seatedAs(seated(), from, to));
  const { game, setup } = store.get();
  const everyone = [...game?.order ?? setup.order, ...setup.guests];
  const was = everyone.find(name => same(name) === same(from));
  if (!was || everyone.some(name => same(name) === same(to) && name !== was)) return;
  show(renamed(store.get(), new Map([[was, to]])));
  remember();
}

export function renameGameAtTable(from: string, to: string) {
  const { game, setup } = store.get();
  if (same(game?.game ?? setup.game) !== same(from)) return;
  show(renamed(store.get(), new Map(), to));
  remember();
}

// ---------- The clock ----------

/** Looks at the clock again, and once more when the next second starts, or when the sand runs out if nobody sees it. */
function look() {
  clearTimeout(next);
  const banks = store.get().game?.banks;
  if (banks && isHere()) return lookAtBanks(banks);
  if (!isRunning()) return void keepScreenOn('game', false);
  const now = Date.now();
  const before = store.get().game!;
  const game = sensible(before, now);
  if (game !== before) {
    store.set({ game });
    remember();
  }
  clock.set({ now });
  const spent = spentOn(game, now);
  const left = sandLength() * 1000 - spent;
  if (left <= 0 && game.spent < sandLength() * 1000) ringOnce(now, now + left); // It ran out just now, not before a pause.
  // A tab in the background comes a little later, so that the one they're looking at goes first.
  if (isSeen()) next = window.setTimeout(look, 1000 - spent % 1000);
  else if (left > 0) next = window.setTimeout(look, left + 300);
  void keepScreenOn('game', atTable > 0 && isSeen() && spent < FORGOTTEN);
}

// Wake at the next displayed second or deadline. A sleeping phone catches up from timestamps.
function lookAtBanks(banks: Bank[]) {
  const now = Date.now();
  clock.set({ now });
  let delay = Infinity;
  let latest = 0;
  for (const bank of banks) {
    if (bank.since === undefined) continue;
    const deadline = bank.since + bank.left;
    const left = deadline - now;
    if (left <= 0) latest = Math.max(latest, deadline);
    else delay = Math.min(delay, isSeen() ? left % 1000 || 1000 : left + 300);
  }
  if (latest && latest > store.get().rung) ringOnce(now, latest, true);
  if (isFinite(delay)) next = window.setTimeout(look, delay);
  void keepScreenOn('game', isFinite(delay) && atTable > 0 && isSeen());
}

/** Every time the sand runs out, once in all the tabs together. */
function ringOnce(now: number, ranOut: number, bank = false) {
  if (now - ranOut >= LATE || !soundIsOn() || !hasSound()) return;
  const { rung } = readTable(read('game', place()), eveningAt(), now);
  if (bank ? rung >= ranOut : Math.abs(Math.max(rung, store.get().rung) - ranOut) < 1000) return;
  store.set({ rung: ranOut });
  remember();
  void ring(() => soundIsOn() && (bank ? isHere() && store.get().rung === ranOut : isRunning()));
}

quietWhile(isRunning);

// ---------- What someone can do ----------

function change(some: Partial<OnTable>) {
  askAgain();
  if (soundIsOn()) getSoundReady(); // Browsers only allow it during a tap.
  show(some);
  remember();
}

export const getReady = (some: Partial<Setup>) => change({ setup: { ...store.get().setup, ...some } });

export function startGame(who: string, minutes?: number[]) {
  const { setup } = store.get();
  stopTimer();
  store.set({ turns: store.get().turns + 1 });
  const game = begun(setup.game, setup.order, who, Date.now());
  if (minutes) {
    delete game.since;
    game.banks = minutes.map(newBank);
  }
  change({ game, rung: 0, log: null });
  followGroup(); // So they can be found again, if someone gets another name.
  rememberSeats();
}

// ---------- Same as last time ----------

const seated = () => readSeated(read('seats', place()));

function rememberSeats() {
  const { game, seen } = store.get();
  if (game) keepSeats(seated(), withSeated(seated(), { order: game.order, seen }));
}

function keepSeats(before: Seated[], now: Seated[]) {
  if (!watching() && JSON.stringify(before) !== JSON.stringify(now)) keep('seats', place(), JSON.stringify(now));
}

/** How the people who sit down now sat last time, or null if there's nothing to change. */
export const seatsLastTime = () => lastSeats(seated(), store.get().setup.order);

/** Follows one of the rules, such as `play(passed)`. Says whether anything changed. */
export function play(rule: (game: TimedGame, now: number) => TimedGame): boolean {
  const { game, turns, log } = store.get();
  const after = game && rule(game, Date.now());
  if (!after || after === game) return false;
  if (after.past.length !== game.past.length) store.set({ turns: turns + 1 });
  change({ game: after, log: log && { ...log, version: log.version + 1 } });
  if (after.order !== game.order) rememberSeats();
  return true;
}

/** Takes the game off the table. Gives back what to do if that was a mistake. */
export function clearTable() {
  const { setup, game, seen, seenGame, rung, log } = store.get();
  const where = group;
  change(EMPTY);
  return () => { if (isOpen(where) && !store.get().game) change({ setup, game, seen, seenGame, rung, log }); };
}

// ---------- Logging it ----------
// It stays on the phone until the group has it, so nothing is lost when that goes wrong.

/** What to log it under. */
export function logAs() {
  const log = store.get().log ?? { id: randomId(12), version: 1 };
  change({ log });
  return log;
}

/** This version is logged. If they went on playing meanwhile, it stays. */
export function tableIsLogged(id: string, version: number) {
  if (isLogged(store.get(), [{ id, version }])) change(EMPTY);
}

/** For a part that shows the table: the screen stays on meanwhile. Gives back what to do when it's gone. */
export function watchTable() {
  atTable++;
  askAgain();
  look();
  return () => {
    atTable--;
    look();
  };
}

export const useClock = clock.use;
export const useTable = store.use;
export const theTable = store.get;
export const useGameOn = () => store.useOnly('game') !== null;

/** How long this turn has taken, in milliseconds, and how long the sand runs, in seconds. It changes every second. */
export function useTurn() {
  const { game } = store.use();
  const { now } = clock.use();
  return { spent: game ? spentOn(game, now) : 0, length: useTimer().length };
}

// ---------- Coming back ----------

onEnter(() => { load(); followGroup(); });
onGroupChange(followGroup);
document.addEventListener('visibilitychange', () => { if (isSeen()) load(); else look(); });
window.addEventListener('pageshow', load);
window.addEventListener('storage', ({ key }) => { if (key === null || key.startsWith('boardmania.game.')) load(); }); // Another tab changed it.

// After reloading, any tap gets the sound ready for a game that's still going on.
document.addEventListener('click', () => { if (isRunning() && soundIsOn()) getSoundReady(); }, true);
