// The rules for logging a game: who won, whether the scores fit that, and what to send. Nothing here touches the page,
// so the tests can run it too.

import { alike, gamesOf, lowestWins, matchingGames, outscored, plain, listNames, same, tagsOf } from './stats.ts';
import type { ChangePlayRequest, Day, Group, Play, PlayDetails, Team, TurnTime } from './types.ts';

/** How it ended, when it didn't come down to who won. */
export type Ending = '' | 'won' | 'lost' | 'nobody';
/** How several people won: they tied, or were on one side. */
export type Joint = '' | 'tie' | 'side';

export interface Draft {
  editing: boolean;
  /** The game's name before they changed it. */
  was: string;
  game: string;
  /** Everyone to pick from. */
  names: string[];
  /** In lower case, like the winners. */
  playing: ReadonlySet<string>;
  winners: ReadonlySet<string>;
  ending: Ending;
  /** '' until they say. */
  joint: Joint;
  /** Lower-case name -> what they typed. */
  scores: ReadonlyMap<string, string>;
  /** Once they say whether the most or the fewest points win. */
  scoring: { game: string; lowest: boolean } | null;
  date: Day;
  note: string;
  /** How long everyone's turns took, if they were timed, in the order of these players. */
  timed?: { players: string[]; times: (TurnTime | null)[] } | null;
  /** They took the times off. */
  untimed?: boolean;
  /** The result as it was saved, to tell whether an edit changes it. */
  resultBefore?: string;
  /** The day it was saved with, which can be later than today here if a friend in a time zone ahead logged it. */
  dateBefore?: Day;
}

export const chosenPlayers = ({ names, playing }: Draft) => names.filter(name => playing.has(same(name)));
const winnersOf = (draft: Draft) => chosenPlayers(draft).filter(name => draft.winners.has(same(name)));

/** Takes off whoever isn't playing from the winners, and an ending that takes more people than there are. */
export function settled<D extends Draft>(draft: D): D {
  const players = chosenPlayers(draft);
  const winners = new Set(players.map(same).filter(name => draft.winners.has(name)));
  return { ...draft, winners, ending: players.length === 1 && draft.ending === 'won' ? '' : draft.ending };
}

/** Changes whether someone is among these names. */
export function withName(names: ReadonlySet<string>, name: string, isIn: boolean): Set<string> {
  const next = new Set(names);
  if (isIn) next.add(same(name));
  else next.delete(same(name));
  return next;
}

/** The group's own name for a game, or '' if it doesn't have it. */
export function gameCalled(group: Group, typed: string, games = gamesOf(group)): string {
  const names = games.map(({ name }) => name);
  // The closest match wins, so "Uno!" stays "Uno!" in a group that plays both that and "Uno".
  return names.find(name => same(name) === same(typed)) || names.find(name => plain(name) && plain(name) === plain(typed)) || '';
}

/** Uses the spelling the group already has. When fixing a game, what they type is what they get. */
export const spelling = (group: Group, { editing }: Pick<Draft, 'editing'>, typed: string) => (!editing && gameCalled(group, typed)) || typed;

/** The group's games that look like what's typed. While correcting a game, its own old name isn't a suggestion. */
export function suggestions(group: Group, { editing, was, id }: Pick<Draft, 'editing' | 'was'> & { id: string }, typed: string): string[] {
  const others = editing ? { ...group, plays: group.plays.filter(play => play.id !== id), games: group.games.filter(({ name }) => name !== same(was)) } : group;
  return matchingGames(others, typed);
}

/**
 * How several people won, or '' if they haven't said. If they won this game as a team last time, they probably did again.
 */
export function jointWin(group: Group, { winners, joint, game }: Draft): Joint {
  if (winners.size < 2) return '';
  const last = group.plays.findLast(play => same(play.game) === same(game) && play.winners.length > 1 && play.team !== 'won');
  return joint || (last?.team === 'side' ? 'side' : '');
}

/** Everyone who didn't win, when somebody did. */
export const runnersUp = (draft: Draft) => (draft.winners.size ? chosenPlayers(draft).filter(name => !draft.winners.has(same(name))) : []);

/**
 * Whether the fewest points win this game: what they just said, or else what the group said before.
 * While its name is being corrected, that's what goes for the old name.
 */
export function draftLowest(group: Group, { scoring, game, editing, was }: Draft): boolean {
  if (scoring && same(scoring.game) === same(game)) return scoring.lowest;
  return lowestWins(group, editing && !gameCalled(group, game) ? was : game);
}

/** One score per player, or null for those without one. */
const draftScores = (draft: Draft) => chosenPlayers(draft).map(name => (draft.scores.get(same(name)) ? Number(draft.scores.get(same(name))) : null));

/** Who won and with what scores, to tell whether an edit changed either. */
export const resultOf = ({ players, winners, scores, team }: Pick<Play, 'players' | 'winners' | 'scores' | 'team'>) => (
  JSON.stringify([team, ...players.map((name, index) => [same(name), winners.includes(name), scores[index] ?? null]).sort()])
);

/**
 * What's wrong if someone has a better score than a winner, or ''. A game saved like that can still get a new note or date.
 * A team wins with its points together, so nobody on it needs the best.
 */
export function scoreProblem(group: Group, draft: Draft): string {
  if (jointWin(group, draft) === 'side') return '';
  const [players, winners, scores, lowest] = [chosenPlayers(draft), winnersOf(draft), draftScores(draft), draftLowest(group, draft)];
  const best = outscored(players, winners, scores, lowest);
  if (!best.length || (!draft.scoring && resultOf({ players, winners, scores, team: '' }) === draft.resultBefore)) return '';
  const [most, other] = lowest ? ['fewest', 'Most'] : ['most', 'Fewest'];
  // Maybe it's only the other way round.
  const fix = outscored(players, winners, scores, !lowest).length ? 'Change who won, or fix the scores.' : `Change who won, fix the scores, or tap “${other} points”.`;
  return `${listNames(best)} ${best.length === 1 ? 'has' : 'have'} the ${most} points. ${fix}`;
}

/** What's wrong with the day they picked, or ''. The day a game was saved with can always stay. */
export function dateProblem({ date, dateBefore }: Draft, today: Day): string {
  if (!date) return 'Pick the day you played.';
  return date > today && date !== dateBefore ? 'Please enter a date no later than today.' : '';
}

/** How the server keeps an ending. A winning team with everyone in it beat the game. */
function teamResult(group: Group, draft: Draft): Team {
  if (jointWin(group, draft) === 'side') return draft.winners.size === chosenPlayers(draft).length ? 'won' : 'side';
  return draft.ending === 'nobody' ? '' : draft.ending;
}

/**
 * Everyone's turn times, in the order of who's playing now. If one name made way for one other, that's the same person
 * under the right name, as the server has it.
 */
export function draftTimes(draft: Draft): (TurnTime | null)[] {
  const { players: before, times } = draft.timed ?? { players: [], times: [] };
  const players = chosenPlayers(draft);
  const isIn = (names: string[], name: string) => names.some(other => same(other) === same(name));
  const gone = before.filter(name => !isIn(players, name));
  const added = players.filter(name => !isIn(before, name));
  const was = (name: string) => (gone.length === 1 && added.length === 1 && name === added[0] ? gone[0] : name);
  return players.map(name => times[before.findIndex(other => same(other) === same(was(name)))] ?? null);
}

/** What to say about the times. A game that's being changed keeps what it has, unless they took them off. */
function timesToSend(draft: Draft): Pick<PlayDetails, 'times'> {
  if (!draft.timed) return {};
  if (draft.editing) return draft.untimed ? { times: [] } : {};
  const times = draft.untimed ? [] : draftTimes(draft);
  return times.some(Boolean) ? { times } : {};
}

/** The game as it will be saved. */
export function detailsOf(group: Group, draft: Draft): PlayDetails {
  const scores = draftScores(draft);
  return {
    game: draft.game,
    date: draft.date,
    players: chosenPlayers(draft),
    winners: winnersOf(draft),
    team: teamResult(group, draft),
    scores: scores.every(score => score === null) ? [] : scores, // How the server keeps a game without scores.
    ...timesToSend(draft),
    note: draft.note.trim().slice(0, 500),
  };
}

/** What else to send about the game itself. It leaves out what didn't change, so older games keep what they have. */
export function extrasOf(group: Group, draft: Draft & { carried: string[] }, tags: string[]): Pick<ChangePlayRequest, 'tags' | 'lowestWins' | 'misspelled'> {
  const { game, was, editing, carried } = draft;
  // Types that only came along with a corrected name are for a new name, not for a game the group already has.
  const leftAlone = editing && carried.join() === tags.join() && gamesOf(group).some(({ name }) => same(name) === same(game));
  const lowest = draftLowest(group, draft);
  return {
    ...(tags.length && !leftAlone && !tagsOf(group, game).length ? { tags } : {}),
    ...(lowest === lowestWins(group, game) ? {} : { lowestWins: lowest }),
    // A game that was only misspelled moves to its right name on the list. Picking another game leaves the first one there.
    ...(editing && same(game) !== same(was) && alike(was, game) ? { misspelled: true } : {}),
  };
}
