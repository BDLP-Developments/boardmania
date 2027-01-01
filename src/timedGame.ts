// The rules of a timed game: whose turn it is, how long each one took, and what to save with the game. Nothing here
// knows how it's drawn, and nothing is sent anywhere.

import { readBanks, stop, toggleAll, type Bank } from './bank.ts';
import { same } from './stats.ts';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const MOST_TURNS = 1000; // The server takes no more for one player, and no more than a day together.
const MOST_PLAYERS = 20;
const LONG = 5 * MINUTE; // A shorter turn is never seen as forgotten.
const MUCH_LONGER = 4; // times the middle turn
const SLIP = 3000; // A last turn under this many milliseconds was only the tap before they ended the game.

/** A turn that's over. */
export interface Turn {
  who: string;
  /** In milliseconds, without the pauses. */
  ms: number;
  skipped?: true;
  /** Whether the next one was out, and came back in by getting the turn. */
  broughtBack?: true;
  /** What they said about it at the end, if they did. */
  counts?: boolean;
}

/**
 * Like the timer, it saves when a turn began and never ticks: phones slow a page down, or stop it, while nobody looks
 * at it. Turns belong to a name and not to a seat, so the order can change halfway.
 */
export interface TimedGame {
  banks?: Bank[];
  game: string;
  /** Everyone, in the order they sit. */
  order: string[];
  /** Who has stopped playing. Their turns still count. */
  out: string[];
  /** Whose turn it is. */
  who: string;
  /** The turns before this one. */
  past: Turn[];
  /** How long this turn took until `since`, in milliseconds. */
  spent: number;
  /** When it went on, in milliseconds since 1970. Without it, the game is paused or has ended. */
  since?: number;
  /** Once they say the game is over: what it was doing until then, in case they go back. */
  ended?: 'running' | 'paused';
  /** What they said about the last turn, if they did. */
  counts?: boolean;
}

/** How long this turn has taken, in milliseconds. */
export function spentOn({ spent, since }: TimedGame, now: number): number {
  return Math.min(spent + (since === undefined ? 0 : Math.max(now - since, 0)), DAY);
}

/** Who gets the turn after this one. It's the same player if everyone else is out. */
export function nextOf({ order, out, who }: TimedGame): string {
  const at = order.indexOf(who);
  return [...order.slice(at + 1), ...order.slice(0, at)].find(name => !out.includes(name)) ?? who;
}

// ---------- While playing ----------
// Once the game has ended, none of these change anything until they go back to it.

export const begun = (game: string, order: string[], who: string, now: number): TimedGame => (
  { game, order, out: [], who, past: [], spent: 0, since: now }
);

/** Ends this turn. If the game was paused, it stays paused. */
function moveOn(game: TimedGame, who: string, now: number, more: Partial<Turn> = {}): TimedGame {
  const past = [...game.past, { who: game.who, ms: spentOn(game, now), ...more }];
  return { ...game, who, past, spent: 0, ...(game.since !== undefined && { since: now }) };
}

/** The turn goes to the next player. */
export const passed = (game: TimedGame, now: number): TimedGame => (
  game.ended ? game : moveOn(game, nextOf(game), now)
);

/** The turn goes to the next player, and this one doesn't count. */
export const skipped = (game: TimedGame, now: number): TimedGame => (
  game.ended ? game : moveOn(game, nextOf(game), now, { skipped: true })
);

/** The turn goes to someone else, wherever they sit. Someone who was out is back in. */
export function givenTo(game: TimedGame, name: string, now: number): TimedGame {
  if (game.ended || name === game.who || !game.order.includes(name)) return game;
  if (!game.out.includes(name)) return moveOn(game, name, now);
  return moveOn(broughtBack(game, name), name, now, { broughtBack: true });
}

/** Someone stops playing. If it was their turn, that was their last one, and it counts. The last one left can't stop. */
export function takenOut(game: TimedGame, name: string, now: number): TimedGame {
  if (game.ended || game.out.includes(name) || !game.order.includes(name)) return game;
  const next = nextOf(game);
  if (name === game.who && next === name) return game;
  return { ...(name === game.who ? moveOn(game, next, now) : game), out: [...game.out, name] };
}

export const broughtBack = (game: TimedGame, name: string): TimedGame => (
  game.ended || !game.out.includes(name) ? game : { ...game, out: game.out.filter(other => other !== name) }
);

/** Everyone in another order. The turn and its time stay with whoever has them. */
export const reordered = (game: TimedGame, order: string[]): TimedGame => (
  game.ended || game.banks || order.length !== game.order.length || !game.order.every(name => order.includes(name)) ? game : { ...game, order }
);

/** Gives the turn back to whoever had it before, with the time since then, because they were still playing. */
export function undone(game: TimedGame, now: number): TimedGame {
  const last = game.past.at(-1);
  if (game.ended || !last) return game;
  const out = last.broughtBack ? [...game.out, game.who] : game.out;
  return {
    ...game,
    out: out.filter(name => name !== last.who),
    who: last.who,
    past: game.past.slice(0, -1),
    spent: Math.min(last.ms + spentOn(game, now), DAY),
    ...(game.since !== undefined && { since: now }),
  };
}

export function paused(game: TimedGame, now: number): TimedGame {
  if (game.since === undefined) return game;
  const { since, ...rest } = game;
  return { ...rest, spent: spentOn(game, now) };
}

export const resumed = (game: TimedGame, now: number): TimedGame => (
  game.ended || game.since !== undefined ? game : { ...game, since: now }
);

// ---------- At the end ----------

export function ended(game: TimedGame, now: number): TimedGame {
  if (game.ended) return game;
  if (game.banks) {
    const banks = game.banks.map(b => stop(b, now, true));
    return { ...game, banks, ended: game.banks.some(b => b.since !== undefined) ? 'running' : 'paused' };
  }
  return { ...paused(game, now), ended: game.since === undefined ? 'paused' : 'running' };
}

/** Back to the game after all. The last turn goes on, without the time in between. */
export function reopened(game: TimedGame, now: number): TimedGame {
  if (!game.ended) return game;
  const { ended, counts, ...rest } = game;
  if (rest.banks) return ended === 'running' && rest.banks.some(b => b.held) ? { ...rest, banks: toggleAll(rest.banks, now) } : rest;
  return ended === 'running' ? resumed(rest, now) : rest;
}

/** A turn to ask about before saving. */
export interface Question {
  /** Which turn it is, counting from 0. */
  at: number;
  who: string;
  ms: number;
  /** It was skipped, it looks like they forgot the phone, or it's the last one, which may not have been a real turn. */
  why: 'skipped' | 'forgotten' | 'last';
  /** Whether it counts, unless they say something else. */
  counts: boolean;
}

const turnsOf = ({ past, who, spent, counts }: TimedGame): Turn[] => [...past, { who, ms: spent, counts }];

/** The turns of a game that has ended which may not count. All others do. */
export function questionsOf(game: TimedGame): Question[] {
  if (game.banks) return [];
  const turns = turnsOf(game);
  const isTap = (ms: number, at: number) => at === game.past.length && ms < SLIP;
  const lengths = turns.filter(({ skipped, ms }, at) => !skipped && !isTap(ms, at)).map(({ ms }) => ms).sort((a, b) => a - b);
  const middle = lengths[Math.floor((lengths.length - 1) / 2)];
  // With only one or two turns there's nothing to compare with.
  const isForgotten = (ms: number) => ms > LONG && (lengths.length < 3 || ms > MUCH_LONGER * middle);
  return turns.flatMap(({ who, ms, skipped, counts }, at) => {
    const why = skipped ? 'skipped' : isForgotten(ms) ? 'forgotten' : at === game.past.length ? 'last' : null;
    return why ? [{ at, who, ms, why, counts: counts ?? (why === 'last' && !isTap(ms, at)) }] : [];
  });
}

/** The ones to ask about once the game is over. A last tap and the turns they skipped themselves aren't worth a question. */
export const doubtsOf = (game: TimedGame): Question[] => (
  questionsOf(game).filter(({ why, ms }) => why === 'forgotten' || (why === 'last' && ms >= SLIP))
);

/** They say whether a turn counts, by its place in the game. */
export function answered(game: TimedGame, at: number, counts: boolean): TimedGame {
  if (!game.ended) return game;
  if (at === game.past.length) return { ...game, counts };
  return { ...game, past: game.past.map((turn, place) => (place === at ? { ...turn, counts } : turn)) };
}

/**
 * What to save with a game that has ended: each player's turns together, in the order of these players, or null for
 * someone without any. Past a day or 1,000 turns the rest is left out with its time, so the average stays right.
 */
export function totalsFor(game: TimedGame, players: string[]): ({ ms: number; turns: number } | null)[] {
  if (game.banks) {
    const banks = game.banks;
    return players.map(player => {
      const bank = banks[game.order.findIndex(name => same(name) === same(player))];
      return bank?.turns ? { ms: bank.limit - bank.left, turns: bank.turns } : null;
    });
  }
  const leftOut = new Set(questionsOf(game).filter(({ counts }) => !counts).map(({ at }) => at));
  const turns = turnsOf(game).filter((_, at) => !leftOut.has(at));
  return players.map(player => {
    const total = { ms: 0, turns: 0 };
    for (const { ms } of turns.filter(({ who }) => same(who) === same(player))) {
      if (total.turns === MOST_TURNS || total.ms + ms > DAY) break;
      total.ms += ms;
      total.turns++;
    }
    return total.turns ? total : null;
  });
}

// ---------- What a phone remembers ----------

/** The same, unless the clock was put back. Then this turn goes on from now, or it would stand still until the clock catches up. */
export const sensible = (game: TimedGame, now: number): TimedGame => (
  game.since !== undefined && game.since > now ? { ...game, since: now } : game
);

const isName = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
const isTime = (value: unknown, most: number): value is number => Number.isInteger(value) && Number(value) >= 0 && Number(value) <= most;
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** What a phone saved, or null if there's no game in it. A part that makes no sense is left out, and the rest stays. */
export function readTimedGame(saved: string | null, now: number): TimedGame | null {
  let entry: Partial<Record<keyof TimedGame, unknown>> | null = null;
  try { entry = JSON.parse(saved ?? 'null'); } catch { /* Then there's no game. */ }
  if (!entry || !isName(entry.game)) return null;
  const order = listOf(entry.order);
  if (!order.every(isName) || order.length > MOST_PLAYERS || new Set(order.map(same)).size !== order.length) return null;
  const who = order.find(name => name === entry.who);
  if (who === undefined) return null;

  const past = listOf(entry.past).flatMap((value): Turn[] => {
    const turn = value as Partial<Record<keyof Turn, unknown>> | null;
    const player = order.find(name => name === turn?.who);
    if (!turn || player === undefined || !isTime(turn.ms, DAY)) return [];
    return [{
      who: player,
      ms: turn.ms,
      ...(turn.skipped === true && { skipped: true }),
      ...(turn.broughtBack === true && { broughtBack: true }),
      ...(typeof turn.counts === 'boolean' && { counts: turn.counts }),
    }];
  });
  const out = order.filter(name => name !== who && listOf(entry.out).includes(name));
  const game: TimedGame = { game: entry.game, order, out, who, past, spent: isTime(entry.spent, DAY) ? entry.spent : 0 };
  if (entry.banks !== undefined) {
    const ended = entry.ended === 'running' || entry.ended === 'paused' ? entry.ended : undefined;
    const banks = readBanks(entry.banks, order.length, now, !!ended);
    return banks ? { ...game, banks, ended } : null;
  }
  if (entry.ended === 'running' || entry.ended === 'paused') {
    return { ...game, ended: entry.ended, ...(typeof entry.counts === 'boolean' && { counts: entry.counts }) };
  }
  return isTime(entry.since, Infinity) ? sensible({ ...game, since: entry.since }, now) : game;
}
