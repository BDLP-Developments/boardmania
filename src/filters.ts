// Which games count towards the race: a period, a type of game and one game. Rivals and Recap follow them too, unless
// Rivals was opened from a player's page.

import { createStore } from './store.ts';
import { eveningAt, eveningOf, gamesPlayed, isTagged, localDate, pastSeasons, same, seasonChampions, seasonOf, tagsInUse, type Season } from './stats.ts';
import type { Day, Group, Play } from './types.ts';
import { dayName } from './words.ts';

export interface Filters {
  /** One of the values in `periodsOf`. */
  period: string;
  /** For dates they pick. Either can be ''. */
  from: Day;
  to: Day;
  /** '' for every type, and for every game. */
  tag: string;
  game: string;
}

export const ALL = { tag: '', game: '' };
/** Every game there is, whatever the race is showing. */
export const EVERYTHING: Filters = { period: 'all', from: '', to: '', ...ALL };
export const filters = createStore<Filters>(EVERYTHING);

/** How long this group's seasons are, or 0 if it has none. An older server doesn't say. */
export const seasonMonths = (group: Group) => group.seasonMonths ?? 0;

/** A season's value in the menu of dates. One of another length can start on the same day. */
export const seasonKey = (group: Group, { start }: Season) => `${seasonMonths(group)}/${start}`;

/** What a group opens on. */
export const filtersOf = (group: Group) => ({ period: seasonMonths(group) ? 'season' : 'all' });

type Entry = [value: string, name: string];

/** The menu of dates. With seasons on, this one comes first and earlier ones last. */
export function periodsOf(group: Group): { entries: Entry[]; past: Entry[] } {
  const months = seasonMonths(group);
  return {
    entries: [
      ...(months ? [['season', 'this season'] as Entry] : []),
      ['all', 'all time'],
      ...(months === 12 ? [] : [['year', 'this year'], ['lastyear', 'last year']] as Entry[]), // Those are seasons already.
      ['month', 'this month'],
      ['custom', 'pick dates'],
    ],
    past: months ? pastSeasons(group.plays, months, localDate()).map(season => [seasonKey(group, season), season.name]) : [],
  };
}

/** The games to pick from: only those of the type they picked, and none if there's just one. */
export function gamesToFilter(group: Group, tag: string): string[] {
  const games = gamesPlayed(group.plays).map(({ name }) => name);
  return games.length > 1 ? games.filter(game => !tag || isTagged(group, game, tag)) : [];
}

/** Keeps what was picked, if it's still there. */
export function currentFilters(group: Group, chosen = filters.get()): Filters {
  const { entries, past } = periodsOf(group);
  const find = (names: string[], picked: string) => names.find(name => same(name) === same(picked)) || '';
  const tag = find(tagsInUse(group), chosen.tag);
  return {
    ...chosen,
    period: [...entries, ...past].some(([value]) => value === chosen.period) ? chosen.period : entries[0][0],
    tag,
    game: find(gamesToFilter(group, tag), chosen.game),
  };
}

/** Is this what they're looking at? Everything is, until they pick a type or a game. */
export const inFilter = (group: Group, { tag, game }: Filters) => (play: Play) => (!tag || isTagged(group, play.game, tag)) && (!game || same(play.game) === same(game));

/** Says what they picked, or nothing. A game says more than its type. */
export const filterInWords = ({ tag, game }: Filters) => game || tag;

/** The season that's picked in the menu of dates, or null if it's something else. */
export function seasonInView(group: Group, { period }: Filters): Season | null {
  const months = seasonMonths(group);
  if (!months) return null;
  if (period === 'season') return seasonOf(localDate(), months);
  return pastSeasons(group.plays, months, localDate()).find(season => seasonKey(group, season) === period) || null;
}

/** The games that count towards the race. */
export function playsInView(group: Group, chosen: Filters): Play[] {
  const { period, from, to } = chosen;
  const today = localDate();
  const season = seasonInView(group, chosen);
  return group.plays.filter(inFilter(group, chosen)).filter(({ date }) => {
    if (season) return date <= today && date >= season.start && date <= season.end;
    if (period === 'all') return true;
    if (period === 'custom') return (!from || date >= from) && (!to || date <= to);
    if (period === 'lastyear') return date.startsWith(String(Number(today.slice(0, 4)) - 1));
    return date <= today && date.startsWith(today.slice(0, period === 'year' ? 4 : 7));
  });
}

/** Says which games count, such as "This year, Party games" or "This year, Catan". */
export function viewInWords(group: Group, chosen: Filters): string {
  const { period, from, to, tag, game } = chosen;
  const dates = [from && `from ${dayName(from)}`, to && `up to ${dayName(to)}`].filter(Boolean).join(' ');
  const when = period === 'custom' ? dates || 'all time' : seasonInView(group, chosen)?.name || periodsOf(group).entries.find(([value]) => value === period)![1];
  const what = game || (tag && `${tag} games`);
  return `${when[0].toUpperCase()}${when.slice(1)}${what ? `, ${what}` : ''}`;
}

/** The seasons that are over and gave a trophy, latest first. */
export const champions = (group: Group) => (seasonMonths(group) ? seasonChampions(group.plays, seasonMonths(group), localDate()) : []);

/** Who has trophies: lower-case name -> the seasons they won. The filters don't change it. */
export function trophiesWon(group: Group): Map<string, string[]> {
  const won = new Map<string, string[]>();
  for (const season of champions(group)) for (const name of season.champions) won.set(same(name), [...(won.get(same(name)) || []), season.name]);
  return won;
}

/** The games of this evening, whatever type or game the race is showing. */
export const tonightsPlays = (group: Group) => group.plays.filter(play => eveningOf(group, play) === eveningAt());
