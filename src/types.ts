// What the server sends and takes, as `readGroup` and the rest of server.js have it.
// Fields with a question mark are missing from older servers or older games.

/** A day, such as "2026-12-28". */
export type Day = string;

/** How a game that wasn't everyone for themselves ended: all of them beat it or lost to it, or one side won. */
export type Team = '' | 'won' | 'lost' | 'side';

/** All of someone's turns in one game together. */
export interface TurnTime {
  /** In milliseconds. */
  ms: number;
  /** At least 1. */
  turns: number;
}

export interface Play {
  id: string;
  game: string;
  date: Day;
  players: string[];
  /** Everyone who won, spelled as in `players`. Empty if nobody did. */
  winners: string[];
  team: Team;
  /** One for each player, in the same order, or null for someone without one. Empty if nobody has any. */
  scores: (number | null)[];
  /** Where each player finished, in the same order. Empty if nobody can tell. */
  places?: (number | null)[];
  /** How long each player's turns took, in the same order, or null for someone without any. Empty if nobody was timed. */
  times?: (TurnTime | null)[];
  note?: string;
  /** Which version of a timed game this is, for the phone that timed it. */
  version?: number;
}

/** What belongs to a game, whoever played it. */
export interface Game {
  /** In lower case. */
  name: string;
  tags: string[];
  /** How it's written, if someone added it to the list. */
  listed?: string;
  lowestWins?: boolean;
}

export interface Look {
  color: number;
  shape: number;
}

export interface ChosenPiece extends Look {
  /** In lower case. */
  name: string;
}

export interface Rating {
  /** In lower case, like the player. */
  game: string;
  player: string;
  stars: number;
}

export interface Change {
  play: string;
  kind: 'logged' | 'changed';
  /** Who did it, or '' if they'd rather not say. */
  name: string;
  at: string;
}

export interface Owner {
  /** In lower case. */
  game: string;
  name: string;
}

export interface Photo {
  id: string;
  play: string;
}

export type Mark = 'want' | 'ok' | 'pass';
export type Tally = Record<Mark, number>;

export interface Vote {
  id: string;
  games: string[];
  at: string;
  /** Which of the games won, or null until the votes are counted. */
  winner: number | null;
  rolled: boolean;
  voters: string[];
  /** The votes that came from this phone. */
  mine: { name: string; marks: Mark[] }[];
  /** Only once this phone has voted, or the votes are counted. */
  tally?: Tally[];
}

export interface Group {
  name: string;
  canEdit?: boolean;
  /** Only with a link that can edit. */
  viewKey?: string;
  /** 0 for no seasons. */
  seasonMonths?: number;
  plays: Play[];
  games: Game[];
  pieces?: ChosenPiece[];
  ratings?: Rating[];
  changes?: Change[];
  owners?: Owner[];
  /** Only the ones someone added. The others are in the plays, or own a game. */
  players?: { name: string }[];
  photos?: Photo[];
  vote?: Vote | null;
}

/** The reply to starting a group. */
export type NewGroup = Group & { id: string };

/** The reply to logging or changing a game. */
/** `already`: this version was logged before, so nothing changed. */
export type SavedPlay = Play & { changes?: Change[]; already?: boolean };

export interface PlayDetails {
  game: string;
  date: Day;
  players: string[];
  winners: string[];
  team: Team;
  scores: (number | null)[];
  /** Leave it out to keep the times a game has. An empty list takes them off. */
  times?: (TurnTime | null)[];
  note: string;
}

interface PlayExtras {
  tags?: string[];
  lowestWins?: boolean;
  /** Who to add as owners of the game, which puts it in Inventory. */
  owners?: string[];
  by: string;
}

/** What each request that changes a group sends, by the last part of its address. */
export interface GroupRequests {
  'POST rename': { name: string };
  'PUT seasons': { months: number };
  'POST rename-player': { from: string; to: string; merge: boolean };
  'PUT piece': ChosenPiece;
  'PUT rating': { game: string; name: string; stars: number };
  'POST new-link': { key: string };
  'POST add-game': { game: string; tags: string[]; owners: string[]; lowestWins: boolean };
  'POST remove-game': { game: string };
  'POST edit-game': { from: string; to: string; add: string[]; remove: string[]; tags?: string[]; lowestWins?: boolean };
  'POST add-players': { names: string[] };
  'POST remove-player': { name: string };
  'POST start-vote': { games: string[]; ends: string };
  'PUT ballot': { vote: string; name: string; marks: Mark[] };
  'POST count-votes': { vote: string };
  'POST end-vote': { vote: string };
}

export type NewPlayRequest = PlayDetails & PlayExtras & { id: string };
export type ChangePlayRequest = PlayDetails & PlayExtras & { misspelled?: boolean; photosChanged?: boolean };
export type NoteRequest = { note: string; by: string | null };
