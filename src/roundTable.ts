// Working things out for the table with everyone's pieces: where the seats are, who makes room for whom, what a phone
// remembers of it, and how to say a time. Nothing here touches the page.

import { currentNames, same } from './stats.ts';
import { readTimedGame, type TimedGame } from './timedGame.ts';
import type { Group, Play } from './types.ts';

// ---------- The seats ----------

export const MOST_AROUND = 8; // With more people than this, the pieces stand in rows under the table.
const COLUMNS = [5, 6, 7]; // More of them only if the pieces would get too small.
const SMALL = 28;
const SMALLEST = 24;

export interface Point { x: number; y: number }

/** Where the table itself goes, and how much room there is for words on it. */
export interface TableTop { x: number; y: number; width: number; height: number; room: number; round: string }

export interface Seats {
  /** Whether they sit around the table, or stand in rows. */
  around: boolean;
  count: number;
  /** How wide the whole screen is, and a piece's circle, and a name at most. */
  width: number;
  size: number;
  name: number;
  /** How far from every seat a piece can be let go before it goes back. */
  near: number;
  top: TableTop;
  /** The middle of a seat's circle. */
  seat: (at: number) => Point;
  /** Any place along the edge of the table: 0 is the top, and 1 is all the way round. */
  along: (part: number) => Point;
}

/** Even steps along the edge of a table with straight sides and round ends. `bend` is how high each end is. */
export function edgeOf(middle: Point, wide: number, high: number, bend: number): Seats['along'] {
  const points: (Point & { far: number })[] = [];
  const steps = 60;
  let far = 0;
  for (let quarter = 0; quarter < 4; quarter++) {
    const straight = quarter === 1 || quarter === 2 ? high - bend : bend - high;
    for (let step = 0; step <= steps; step++) {
      const turn = (quarter + step / steps) * Math.PI / 2;
      const x = wide * Math.sin(turn);
      const y = straight - bend * Math.cos(turn);
      const last = points.at(-1);
      if (last) far += Math.hypot(x - last.x, y - last.y);
      points.push({ x, y, far });
    }
  }
  return part => {
    const want = (part - Math.floor(part)) * far;
    let low = 0;
    let high = points.length - 1;
    while (high - low > 1) {
      const between = (low + high) >> 1;
      if (points[between].far <= want) low = between;
      else high = between;
    }
    const [a, b] = [points[low], points[high]];
    const on = (want - a.far) / (b.far - a.far || 1);
    return { x: middle.x + a.x + (b.x - a.x) * on, y: middle.y + a.y + (b.y - a.y) * on };
  };
}

/** How far to turn something so its top points to the middle, and whoever sits there can read it. Never more than half a turn. */
export const turnToSeat = (middle: Point, { x, y }: Point) => Math.atan2(middle.x - x, y - middle.y) * 180 / Math.PI;

/** Where this many people sit on a screen this wide, between two heights. `least` is how high a table above rows has to be. */
export function seatsFor(count: number, width: number, top: number, bottom: number, least = 44): Seats {
  const height = bottom - top;
  if (count <= MOST_AROUND) {
    const size = count > 6 || width < 340 ? 56 : 62;
    const high = Math.max((height - size - 34) / 2, size);
    const wide = Math.min(width / 2 - size / 2 - 10, width < 640 ? 178 : Math.max(178, high * 1.5));
    const bend = Math.min(high, wide * .92);
    const middle = { x: width / 2, y: top + 5 + size / 2 + high };
    const along = edgeOf(middle, wide, high, bend);
    return {
      around: true, count, width, size, near: Math.max(92, size * 1.5), along, seat: at => along(at / count),
      name: count > 6 ? Math.min(100, width * (width < 340 ? .21 : .225)) : Math.min(116, width * .33),
      top: { x: middle.x - wide + 2, y: middle.y - high + 2, width: 2 * wide - 4, height: 2 * high - 4, room: 2 * wide - size - 26, round: `${wide - 2}px / ${bend - 2}px` },
    };
  }
  const all = Math.min(width, 620);
  const left = (width - all) / 2;
  const ways = COLUMNS.map(columns => {
    const cell = (all - 20) / columns;
    const rows = Math.ceil(count / columns);
    // The table gets enough room for the hourglass, unless the rows would run into each other.
    const line = Math.max(Math.min(78, (height - 140) / rows), Math.min(60, (height - 20 - least) / rows));
    return { columns, cell, rows, line, size: Math.min(44, line - 27, cell - 6) }; // Leaves room for a name below it.
  });
  const best = ways.find(({ size }) => size >= SMALL) ?? ways.reduce((one, other) => (other.size > one.size ? other : one));
  const { columns, cell, rows, line } = best;
  const size = Math.max(SMALLEST, best.size);
  const from = bottom - rows * line;
  const seat = (at: number) => ({ x: left + 10 + cell * (at % columns + .5), y: from + line * Math.floor(at / columns) + size / 2 + 6 });
  return {
    around: false, count, width, size, near: 80, name: cell - 4, seat, along: part => seat(Math.round(part * count) % count),
    top: { x: left + 14, y: top + 4, width: all - 28, height: from - top - 20, room: all - 170, round: '28px' },
  };
}

/** Moves someone to another seat, and everyone in between makes room. Around a table they go the short way. */
export function moved(order: string[], from: number, to: number, around: boolean): string[] {
  const next = [...order];
  const count = order.length;
  const forward = (to - from + count) % count;
  const step = around ? (forward <= count / 2 ? 1 : -1) : Math.sign(to - from);
  for (let at = from; at !== to; at = (at + step + count) % count) next[at] = order[(at + step + count) % count];
  next[to] = order[from];
  return next;
}

// ---------- What a phone remembers ----------

/** What they've chosen before the first turn. */
export interface Setup {
  /** Minutes by name for Bank mode. Absent in Classic mode. */
  limits?: [string, number][];
  game: string;
  order: string[];
  /** Who starts, or '' for whoever sits at the top. */
  first: string;
  /** People they added here, who aren't in the group yet. */
  guests: string[];
}

export const MOST_PLAYERS = 20;
export const NOTHING: Setup = { game: '', order: [], first: '', guests: [] };

/** Seats these people, as many as fit. `first` won the roll, so they start and always get a seat, but only if they're still here. */
export function seatedFrom(people: string[], first: string): Pick<Setup, 'order' | 'first'> {
  const order = people.slice(0, MOST_PLAYERS);
  if (!people.includes(first)) return { order, first: '' };
  if (!order.includes(first)) order[MOST_PLAYERS - 1] = first;
  return { order, first };
}

/** Where someone was in a logged game, so they can be found again under a new name. */
export type SeenAs = [name: string, play: string, at: number];

/** Either they're still getting ready, or a game is going on. */
export interface OnTable {
  setup: Setup;
  game: TimedGame | null;
  seen: SeenAs[];
  /** One time the game itself was logged, for the same reason. */
  seenGame: string;
  /** The moment the sand ran out that made a sound last. */
  rung: number;
  /** The id the game gets once it's logged, so that trying again doesn't log it twice, and which version it is: one more every time they play on or change what counts. */
  log: { id: string; version: number } | null;
}

/** What to save. Getting ready only lasts for one evening. */
export const savedTable = ({ setup, game, seen, seenGame, rung, log }: OnTable, evening: string) => JSON.stringify(game ? { game, seen, seenGame, rung, log } : { setup, seen, seenGame, evening });

const readSeen = (value: unknown): SeenAs[] => (Array.isArray(value) ? value : []).filter((one): one is SeenAs => Array.isArray(one) && typeof one[0] === 'string' && typeof one[1] === 'string' && Number.isInteger(one[2]));

function readNames(value: unknown): string[] {
  const known = (Array.isArray(value) ? value : []).filter((name): name is string => typeof name === 'string' && name.trim() !== '');
  return [...new Map(known.map(name => [same(name), name])).values()];
}

export function readTable(saved: string | null, evening: string, now: number): OnTable {
  let entry: Record<string, unknown> | null = null;
  try { entry = JSON.parse(saved ?? 'null'); } catch { /* Then it's empty. */ }
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  const seen = readSeen(entry?.seen);
  const game = entry?.game ? readTimedGame(JSON.stringify(entry.game), now) : null;
  const old = entry?.evening === evening ? entry.setup as Partial<Record<keyof Setup, unknown>> | null : null;
  const setup: Setup = game || !old ? NOTHING : { game: text(old.game), order: readNames(old.order).slice(0, MOST_PLAYERS), first: text(old.first), guests: readNames(old.guests) };
  if (!game && Array.isArray(old?.limits)) {
    setup.limits = old.limits.filter(pair => Array.isArray(pair) && typeof pair[0] === 'string' &&
      Number.isInteger(pair[1]) && pair[1] >= 1 && pair[1] <= 99).slice(0, MOST_PLAYERS);
  }
  const { id, version } = (entry?.log ?? {}) as { id?: unknown; version?: unknown };
  const log = game && typeof id === 'string' && /^[a-f0-9]{24}$/.test(id) ? { id, version: Number.isInteger(version) ? version as number : 1 } : null;
  return { setup, game, seen, seenGame: text(entry?.seenGame), rung: typeof entry?.rung === 'number' ? entry.rung : 0, log };
}

/**
 * Whether the group has this version of the game, or a newer one. A friend may have changed anything about it since, except
 * the version. A server from before versions existed doesn't send one, so that only counts as the first.
 */
export const isLogged = ({ log }: Pick<OnTable, 'log'>, plays: Pick<Play, 'id' | 'version'>[]) => Boolean(log && plays.some(({ id, version = 1 }) => id === log.id && version >= log.version));

/**
 * The same table with the names people and the game have in the group now. Someone who was in a logged game is found there
 * again. The others keep their name, also when they're no longer in the group: they're still at the table.
 */
export function withNewNames(table: OnTable, group: Group, players: string[]): OnTable {
  const everyone = [...orderOf(table), ...table.setup.guests];
  const called = (name: string) => players.find(player => same(player) === same(name));
  const taken = new Set(everyone.map(same));
  const names = new Map<string, string>();
  for (const name of everyone) {
    const [, play, at] = table.seen.find(([seen]) => seen === name) ?? [];
    const then = called(name) ?? group.plays.find(({ id }) => id === play)?.players[at!];
    if (!then || then === name || (same(then) !== same(name) && taken.has(same(then)))) continue;
    names.set(name, then);
    taken.add(same(then));
  }
  const was = table.game?.game ?? table.setup.game;
  const [game = was] = was ? currentNames(group, [was], [[was, table.seenGame]]) : [];
  const next = names.size || game !== was ? renamed(table, names, game) : table;
  const seen = orderOf(next).flatMap((name): SeenAs[] => {
    const play = group.plays.findLast(({ players: were }) => were.includes(name));
    const before = next.seen.find(([known]) => known === name);
    return play ? [[name, play.id, play.players.indexOf(name)]] : before ? [before] : [];
  });
  const seenGame = group.plays.find(play => play.game === game)?.id ?? next.seenGame;
  return next === table && seenGame === table.seenGame && JSON.stringify(seen) === JSON.stringify(table.seen) ? table : { ...next, seen, seenGame };
}

const orderOf = ({ game, setup }: OnTable) => game?.order ?? setup.order;

/** Gives people another name everywhere at once, or the game. Everyone keeps their turns and their seat. */
export function renamed(table: OnTable, names: ReadonlyMap<string, string>, called = table.game?.game ?? table.setup.game): OnTable {
  const now = (name: string) => names.get(name) ?? name;
  const { setup, game, seen } = table;
  return {
    ...table,
    setup: { ...(setup.limits && { limits: setup.limits.map(([name, n]): [string, number] => [now(name), n]) }), game: called, order: setup.order.map(now), first: now(setup.first), guests: setup.guests.map(now) },
    game: game && { ...game, game: called, order: game.order.map(now), out: game.out.map(now), who: now(game.who), past: game.past.map(turn => ({ ...turn, who: now(turn.who) })) },
    seen: seen.map(([name, ...rest]) => [now(name), ...rest]),
  };
}

// ---------- Saying a time ----------

const minutes = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** What's left of the sand, such as 0:42, or how long ago it ran out, such as +0:05. `length` is in seconds. */
export function sandLeft(spent: number, length: number): string {
  const left = length * 1000 - spent;
  return left > 0 ? minutes(Math.ceil(left / 1000)) : `+${minutes(Math.floor(-left / 1000))}`;
}

/** How long a turn took on average: "9.4s", "32s" or "1:05" next to a piece, and "32 sec" or "1:05 min" in a sentence. */
export function perTurn({ ms, turns }: { ms: number; turns: number }, inSentence = false): string {
  const seconds = ms / turns / 1000;
  const number = seconds < 9.95 ? seconds.toFixed(1) : seconds < 59.5 ? String(Math.round(seconds)) : minutes(Math.round(seconds));
  return seconds < 59.5 ? `${number}${inSentence ? ' sec' : 's'}` : `${number}${inSentence ? ' min' : ''}`;
}

// ---------- Same as last time ----------

/** How people sat in a timed game, and where to find them if they get another name. */
export type Seated = Pick<OnTable, 'seen'> & { order: string[] };

const MOST_SEATED = 10;
const together = (names: string[]) => JSON.stringify(names.map(same).sort());

/** Adds how they sit now. It takes the place of the last time with the same people. */
export const withSeated = (before: Seated[], { order, seen }: Seated): Seated[] => [{ order, seen }, ...before.filter(other => together(other.order) !== together(order))].slice(0, MOST_SEATED);

export function readSeated(saved: string | null): Seated[] {
  let entries: unknown;
  try { entries = JSON.parse(saved ?? '[]'); } catch { return []; }
  return (Array.isArray(entries) ? entries : []).map(entry => ({ order: readNames(entry?.order), seen: readSeen(entry?.seen) })).filter(({ order }) => order.length > 1);
}

/** Gives people the name they have in the group now, just as at the table. */
export const seatedNow = (seated: Seated[], group: Group, players: string[]): Seated[] => seated.map(one => {
  const { setup, seen } = withNewNames(asTable(one), group, players);
  return { order: setup.order, seen };
});

/** They gave someone another name on this phone. */
export const seatedAs = (seated: Seated[], from: string, to: string): Seated[] => seated.map(one => {
  const was = one.order.find(name => same(name) === same(from));
  if (!was || one.order.some(name => name !== was && same(name) === same(to))) return one;
  const { setup, seen } = renamed(asTable(one), new Map([[was, to]]));
  return { order: setup.order, seen };
});

const asTable = ({ order, seen }: Seated): OnTable => ({ setup: { ...NOTHING, order }, game: null, seen, seenGame: '', rung: 0, log: null });

/** The order exactly these people sat in last time, or null if there's none or they already sit that way. The first one stays put, so nobody else starts. */
export function lastSeats(seated: Seated[], order: string[]): string[] | null {
  const before = seated.find(({ order: names }) => together(names) === together(order))?.order;
  if (!before) return null;
  const from = before.findIndex(name => same(name) === same(order[0]));
  const after = [...before.slice(from), ...before.slice(0, from)].map(name => order.find(other => same(other) === same(name))!);
  return after.every((name, at) => name === order[at]) ? null : after;
}
