// The games on the table tonight, to choose from. Who's here and what's on the table is remembered on this phone until morning.

import { theGroup, theGroupId } from '../group.ts';
import { keep, read } from '../phone.ts';
import { currentNames, eveningAt, gamesOnList, same, type KnownGame } from '../stats.ts';
import { createStore } from '../store.ts';

interface Table {
  /** Who's at the table tonight, in lower case. */
  here: string[];
  games: string[];
  /** Whose games were ticked for them so far. */
  broughtBy: string[];
  /** The games on the list when that was saved, each with one time it was played. */
  known: KnownGame[] | null;
  /** The one the die chose. */
  picked: string;
  /** Who goes first, as their name is written, and the game they rolled for, if there was one. */
  first: string;
  firstIn: string;
  typed: string;
}

export const table = createStore<Table>({ here: [], games: [], broughtBy: [], known: null, picked: '', first: '', firstIn: '', typed: '' });

/** Who goes first was between the people who were here then, so with others it no longer counts. */
export const setHere = (here: string[]) => table.set({ here, first: '' });

/** Ticks someone who's here, or takes them off. */
export const tickHere = (name: string, checked: boolean) => {
  const others = table.get().here.filter(other => other !== same(name));
  setHere(checked ? [...others, same(name)] : others);
};

export const lastPlay = () => theGroup().plays.at(-1)?.id ?? '';

interface Saved {
  games: string[];
  here: string[];
  /** The last game that was logged by then. */
  last?: string;
  known: KnownGame[] | null;
}

export function savedTable(): Saved {
  const names = (value: unknown): string[] => (Array.isArray(value) ? value.filter(name => typeof name === 'string') : []);
  let saved = null;
  try { saved = JSON.parse(read('table', theGroupId()) ?? 'null'); } catch { /* Then it starts empty. */ }
  if (saved?.day !== eveningAt()) saved = null;
  return { games: names(saved?.games), here: names(saved?.here), last: saved?.last, known: Array.isArray(saved?.known) ? saved.known : null };
}

const save = (saved: Saved) => keep('table', theGroupId(), JSON.stringify({ day: eveningAt(), ...saved }));

export function rememberTable() {
  const known = gamesOnList(theGroup());
  table.set({ known });
  const { games, broughtBy: here } = table.get();
  save({ games, here, last: lastPlay(), known });
}

/** The rest stays as it was saved, so who was here isn't mistaken for who's here now. */
export function renameOnTable(from: string, to: string) {
  const swap = (games: string[]) => games.map(game => (same(game) === same(from) ? to : game));
  table.set({ games: swap(table.get().games) });
  const saved = savedTable();
  if (!saved.games.length) return;
  save({ ...saved, games: swap(saved.games), known: saved.known && saved.known.map(([name, play]) => [swap([name])[0], play]) });
}

/** Puts these games on the table under the names they have now. Games that were added since stay out of `known`. */
export function followNames(games: string[], known: KnownGame[] | null) {
  const group = theGroup();
  const names = known && currentNames(group, known.map(([name]) => name), known);
  table.set({ games: currentNames(group, games, known), known: names && gamesOnList(group).filter(([name]) => names.includes(name)) });
}
