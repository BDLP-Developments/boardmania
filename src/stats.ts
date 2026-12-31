import type { ChosenPiece, Day, Group, Look, Play, TurnTime } from './types.ts';

// Works things out from the logged games. Nothing here touches the page, so the tests can run it too.

export type Score = number | null;
export type Compare = 'wins' | 'place';
export type Pair = [number, number];
/** A game on the list and the id of one time it was played, or ''. */
export type KnownGame = [name: string, play: string];
export interface Player { name: string; plays: number; wins: number }
export interface Season { start: Day; end: Day; name: string }
export interface WonSeason extends Season { games: number; wins: number; champions: string[] }
export interface GameEntry { name: string; plays: number; last: Day }
export interface TagRecord { tag: string; plays: number; wins: number }
export interface Result { date: Day; place: number | null; score: Score; players: number }
export interface Rivalry { names: [string, string]; wins: Pair; together: number; heat: number }
export interface Nemesis { name: string; wins: Pair }
export interface Stars { name: string; stars: number }
export interface Champion { name: string; since: Day; defended: number }
/** All of someone's timed turns in one game. `seconds` is their average, and `toGo` how many more turns they need for a rank. */
export interface TurnAverage { name: string; turns: number; seconds: number; toGo: number }
/** `place` is null until they have enough turns. */
export interface TurnRank extends TurnAverage { place: number | null }
export interface Award { emoji: string; title: string; who: string[]; headline: string; words: string }

// Names match in any case.
export function same(name: string): string {
  return name.toLowerCase();
}

// The pieces of a name that can't break on their own; spaces and hyphens are fine break points.
export function nameWords(name: string): string[] {
  return name.match(/[^\s-]+-?/g) ?? [];
}

// Picks the tile sizing classes for a name's widest unbreakable word (measured at 14px).
export function tileClass(wordWidth: number): string {
  if (wordWidth <= 58) return 'tile';
  if (wordWidth <= 78) return 'tile long';
  if (wordWidth <= 130) return 'tile wide';
  if (wordWidth <= 176) return 'tile long wide';
  return 'tile tight';
}

// Picks font-size class and minimum max-width for a player on a past game's page (from 14px word width).
export function playNameFit(wordWidth: number): { kind: string; width: number } {
  const px17 = Math.ceil(wordWidth * 17 / 14) + 2;
  if (px17 <= 170) return { kind: '', width: 0 };
  if (px17 <= 234) return { kind: '', width: px17 };
  const px14 = Math.ceil(wordWidth) + 2;
  if (px14 <= 234) return { kind: 'long', width: px14 };
  return { kind: 'tight', width: Math.ceil(wordWidth * 12 / 14) + 2 };
}

export function localDate(date = new Date()): Day {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export const EVENING_ENDS = 5; // Until 5 in the morning it's still the evening before.

// The day an evening started on.
export function eveningAt(time = new Date()): Day {
  const start = new Date(time);
  start.setHours(start.getHours() - EVENING_ENDS);
  return localDate(start);
}

// When this evening is over.
export function eveningEnd(time = new Date()): Date {
  const end = new Date(time);
  if (end.getHours() >= EVENING_ENDS) end.setDate(end.getDate() + 1);
  end.setHours(EVENING_ENDS, 0, 0, 0);
  return end;
}

// Which evening a game belongs to. One that was logged as today's just after midnight is still part of the evening before.
export function eveningOf(group: Pick<Group, 'changes'>, play: Pick<Play, 'id' | 'date'>): Day {
  const logged = (group.changes ?? []).find(change => change.play === play.id && change.kind === 'logged');
  const at = logged && new Date(logged.at);
  return at && localDate(at) === play.date ? eveningAt(at) : play.date;
}

export function wonBy(play: Play, name: string): boolean {
  return play.winners.some(winner => same(winner) === same(name));
}

export function standings(plays: Play[]): Player[] {
  const players = new Map();
  for (const play of plays) {
    for (const name of play.players) {
      const player = players.get(same(name)) || { name, plays: 0, wins: 0 };
      player.plays++;
      if (wonBy(play, name)) player.wins++;
      players.set(same(name), player);
    }
  }
  return [...players.values()].sort((a, b) => b.wins - a.wins || b.plays - a.plays || a.name.localeCompare(b.name));
}

// Everyone who played, and then the people who haven't yet but were added or own a game. An older server doesn't send any.
export function playersOf(group: Group): Player[] {
  const players = new Map(standings(group.plays).map(player => [same(player.name), player]));
  for (const { name } of [...(group.players ?? []), ...(group.owners ?? [])]) {
    if (!players.has(same(name))) players.set(same(name), { name, plays: 0, wins: 0 });
  }
  return [...players.values()];
}

// The season a day falls in, when each lasts this many months. The first one of a year starts on January 1.
export function seasonOf(day: Day, months: number): Season {
  const [year, month] = day.split('-').map(Number);
  const first = Math.floor((month - 1) / months) * months; // January is 0.
  const date = (index: number, number: number) => `${day.slice(0, 4)}-${String(index + 1).padStart(2, '0')}-${String(number).padStart(2, '0')}`;
  const last = first + months - 1;
  const called = (index: number) => new Date(2000, index, 1).toLocaleDateString('en', { month: 'short' });
  return {
    start: date(first, 1),
    end: date(last, new Date(Date.UTC(year, last + 1, 0)).getUTCDate()),
    name: months === 12 ? String(year) : `${called(first)}–${called(last)} ${year}`,
  };
}

// The seasons before this one that have games in them, latest first.
export function pastSeasons(plays: Play[], months: number, today: Day): Season[] {
  const seasons = new Map(plays.map(({ date }) => seasonOf(date, months)).map(season => [season.start, season]));
  return [...seasons.values()].filter(({ end }) => end < today).sort((a, b) => b.start.localeCompare(a.start));
}

// Fewer games than this in a season is too few for a trophy.
export const TROPHY_GAMES = 5;

// Who won each season that's over, latest first: whoever had the most wins, and everyone who tied for that.
// It's worked out from the games every time, so a trophy moves along when one of them changes.
export function seasonChampions(plays: Play[], months: number, today: Day): WonSeason[] {
  return pastSeasons(plays, months, today).flatMap(season => {
    const games = plays.filter(({ date }) => date >= season.start && date <= season.end);
    const ranked = standings(games);
    const most = ranked[0].wins;
    if (games.length < TROPHY_GAMES || !most) return [];
    return [{ ...season, games: games.length, wins: most, champions: ranked.filter(({ wins }) => wins === most).map(({ name }) => name) }];
  });
}

// Every game that was played, most played first.
export function gamesPlayed(plays: Play[]): GameEntry[] {
  const games = new Map();
  for (const { game, date } of plays) {
    const entry = games.get(same(game)) || { name: game, plays: 0, last: date };
    entry.plays++;
    if (date > entry.last) entry.last = date;
    games.set(same(game), entry);
  }
  return [...games.values()].sort((a, b) => b.plays - a.plays || a.name.localeCompare(b.name));
}

// Those, and then the games someone added that nobody has played yet. An older server doesn't send any.
export function gamesOf(group: Group): GameEntry[] {
  const played = gamesPlayed(group.plays);
  const known = new Set(played.map(({ name }) => same(name)));
  const unplayed = group.games.filter(({ name, listed }) => listed && !known.has(name)).map(({ listed }) => ({ name: listed!, plays: 0, last: '' }));
  return [...played, ...unplayed.sort((a, b) => a.name.localeCompare(b.name))];
}

// Each game on the list, with one time it was played, so it can be found again after someone renames it.
export function gamesOnList(group: Group): KnownGame[] {
  return gamesOf(group).map(({ name }) => [name, group.plays.find(({ game }) => same(game) === same(name))?.id ?? '']);
}

// What these games are called now. `known` is the list as it was when they were picked.
// One that was on it and can't be found is left out. One they typed themselves stays.
export function currentNames(group: Group, games: string[], known?: KnownGame[] | null): string[] {
  const listed = new Map(gamesOf(group).map(({ name }) => [same(name), name]));
  const names = games.map(game => {
    if (listed.has(same(game))) return listed.get(same(game));
    const entry = known?.find(([name]) => same(name) === same(game));
    return entry ? group.plays.find(({ id }) => id === entry[1])?.game : game;
  }).filter((name): name is string => Boolean(name));
  return [...new Map(names.map(name => [same(name), name])).values()];
}

// A game's tags belong to the game, not to one time it was played.
export function tagsOf(group: Group, game: string): string[] {
  return group.games.find(entry => entry.name === same(game))?.tags || [];
}

// Whether the lowest score wins, as in golf. An older server doesn't say.
export function lowestWins(group: Group, game: string): boolean {
  return group.games.find(entry => entry.name === same(game))?.lowestWins === true;
}

export function isTagged(group: Group, game: string, tag: string): boolean {
  return tagsOf(group, game).some(other => same(other) === same(tag));
}

// Who owns a game, under the names people use now. An older server doesn't send any.
export function ownersOf(group: Group, game: string): string[] {
  const players = new Map(playersOf(group).map(({ name }) => [same(name), name]));
  return (group.owners ?? []).filter(entry => entry.game === same(game)).map(({ name }) => players.get(same(name))!).sort((a, b) => a.localeCompare(b));
}

// The tags on these games, most used first. Without `games`, that's every game that was played.
export function tagsInUse(group: Group, games = gamesPlayed(group.plays)): string[] {
  const tags = new Map();
  for (const { name } of games) {
    for (const tag of tagsOf(group, name)) {
      const entry = tags.get(same(tag)) || { tag, games: 0 };
      entry.games++;
      tags.set(same(tag), entry);
    }
  }
  return [...tags.values()].sort((a, b) => b.games - a.games || a.tag.localeCompare(b.tag)).map(({ tag }) => tag);
}

// A name without capitals, accents, spaces or punctuation (but with symbols, as in "Uno+"), so "Ticket-to-Ride" and "ticket to ride" are alike.
export function plain(name: string): string {
  // Only Latin, Greek and Cyrillic accents go. In Japanese or Hindi, say, the marks make it another word.
  return name.normalize('NFD').toLowerCase().replace(/[\u0300-\u036f\ufe0e\ufe0f]|[^\p{L}\p{M}\p{N}\p{S}]/gu, '');
}

// How many letters you'd have to add, drop, change or swap with a neighbour to get from one word to the other.
export function typos(a: string, b: string): number {
  const rows = [Array.from({ length: b.length + 1 }, (_, index) => index)];
  for (let i = 1; i <= a.length; i++) {
    rows.push([i]);
    for (let j = 1; j <= b.length; j++) {
      const swapped = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? rows[i - 2][j - 2] + 1 : Infinity;
      rows[i].push(Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), swapped));
    }
  }
  return rows[a.length][b.length];
}

// How many typos to forgive in a name of this length.
export const typosAllowed = (length: number) => (length < 4 ? 0 : length < 8 ? 1 : 2);

// Whether two names are the same but for a typo or two.
export function alike(a: string, b: string): boolean {
  return typos(plain(a), plain(b)) <= typosAllowed(Math.min(plain(a).length, plain(b).length));
}

// Inventory only shows games that someone owns.
export function inventoryGames(group: Group): GameEntry[] {
  const owned = new Set((group.owners ?? []).map(({ game }) => same(game)));
  return gamesOf(group).filter(({ name }) => owned.has(same(name)));
}

// Show recently played inventory games first, then fill spare slots with unplayed ones.
export function recentGames(group: Group): string[] {
  const inventory = inventoryGames(group);
  const owned = new Set(inventory.map(({ name }) => same(name)));
  const recent = new Map<string, string>();
  for (const { game } of [...group.plays].reverse()) {
    const key = same(game);
    if (owned.has(key) && !recent.has(key)) recent.set(key, game);
    if (recent.size === 6) break;
  }
  const unplayed = inventory.filter(({ plays }) => !plays).map(({ name }) => name);
  return [...recent.values(), ...unplayed].slice(0, 6);
}

// The group's inventory games that could be what they're typing, best first. Forgives a typo or two in longer names.
export function matchingGames(group: Group, typed: string): string[] {
  const wanted = plain(typed);
  if (!wanted) return [];
  const allowed = typosAllowed(wanted.length);
  return inventoryGames(group).flatMap(({ name }) => {
    const known = plain(name);
    if (known.startsWith(wanted)) return [{ name, rank: 0 }];
    if (wanted.length > 1 && known.includes(wanted)) return [{ name, rank: 1 }];
    const off = Math.min(typos(wanted, known), typos(wanted, known.slice(0, wanted.length)));
    return off <= allowed ? [{ name, rank: 1 + off }] : [];
  }).sort((a, b) => a.rank - b.rank).slice(0, 5).map(({ name }) => name);
}

// Oldest first. Games on the same day stay in the order they were logged.
export function inOrder(plays: Play[]): Play[] {
  return plays.map((play, index) => ({ play, index }))
    .sort((a, b) => a.play.date.localeCompare(b.play.date) || a.index - b.index)
    .map(({ play }) => play);
}

// Wins in a row, over the games someone played. A tie or a team win keeps a streak going, because it counts as a win.
export function streaksOf(plays: Play[], name: string): { current: number; best: number } {
  let current = 0;
  let best = 0;
  for (const play of inOrder(plays)) {
    if (!play.players.some(player => same(player) === same(name))) continue;
    current = wonBy(play, name) ? current + 1 : 0;
    best = Math.max(best, current);
  }
  return { current, best };
}

// How often a player wins each type of game. A game with two types counts for both.
export function winsByTag(group: Group, name: string): TagRecord[] {
  const tags = new Map();
  for (const play of group.plays) {
    if (!play.players.some(player => same(player) === same(name))) continue;
    for (const tag of tagsOf(group, play.game)) {
      const entry = tags.get(same(tag)) || { tag, plays: 0, wins: 0 };
      entry.plays++;
      if (wonBy(play, name)) entry.wins++;
      tags.set(same(tag), entry);
    }
  }
  return [...tags.values()].sort((a, b) => b.plays - a.plays || a.tag.localeCompare(b.tag));
}

// 1st, 2nd, 3rd and so on.
export function ordinal(place: number): string {
  const teen = place % 100 > 10 && place % 100 < 14;
  return `${place}${(!teen && ['th', 'st', 'nd', 'rd'][place % 10]) || 'th'}`;
}

// Who has the best score, if that's better than one of the winners has. The best is the highest, or the lowest if `lowest`. Winners without a score aren't checked, and
// someone can share the best score without winning, because of tiebreakers.
export function outscored(players: string[], winners: string[], scores: Score[], lowest = false): string[] {
  const won = new Set(winners.map(same));
  const top = Math[lowest ? 'min' : 'max'](...scores.filter(score => score !== null));
  const beaten = players.some((name, index) => won.has(same(name)) && (scores[index] ?? null) !== null && scores[index] !== top);
  return beaten ? players.filter((_, index) => scores[index] === top) : [];
}

// Where someone finished, or null if nobody can tell. The server works places out from the scores.
export function placeOf(play: Play, name: string): number | null {
  return play.places?.[play.players.findIndex(player => same(player) === same(name))] ?? null;
}

export function averagePlace(plays: Play[], name: string): { plays: number; average: number } {
  const places = plays.map(play => placeOf(play, name)).filter(place => place !== null);
  return { plays: places.length, average: places.reduce((sum, place) => sum + place, 0) / (places.length || 1) };
}

// How someone did each time they played a game, oldest first, leaving out plays with neither a place nor a score.
export function resultsIn(plays: Play[], name: string, game: string): Result[] {
  return inOrder(plays).filter(play => same(play.game) === same(game)).flatMap(play => {
    const index = play.players.findIndex(player => same(player) === same(name));
    const place = play.places?.[index] ?? null;
    const score = play.scores[index] ?? null;
    return place === null && score === null ? [] : [{ date: play.date, place, score, players: play.players.length }];
  });
}

// Fewer timed turns than this in a game say too little for a rank.
export const RANK_TURNS = 10;

// How long everyone takes per turn in one game: all of their time divided by all of their turns, so a short game doesn't
// weigh as much as a long one. Whoever was never timed is left out. An older server doesn't send any times.
function turnAverages(plays: Play[], game: string): TurnAverage[] {
  const totals = new Map<string, { name: string; ms: number; turns: number }>();
  for (const play of plays) {
    if (same(play.game) !== same(game)) continue;
    play.players.forEach((name, index) => {
      const time = play.times?.[index];
      if (!time) return;
      const total = totals.get(same(name)) ?? { name, ms: 0, turns: 0 };
      totals.set(same(name), { ...total, ms: total.ms + time.ms, turns: total.turns + time.turns });
    });
  }
  return [...totals.values()].map(({ name, ms, turns }) => ({ name, turns, seconds: Math.round(ms / turns / 1000), toGo: Math.max(0, RANK_TURNS - turns) }));
}

// One player's average in a game, or null if they were never timed in it.
export function turnAverageOf(plays: Play[], name: string, game: string): TurnAverage | null {
  return turnAverages(plays, game).find(entry => same(entry.name) === same(name)) ?? null;
}

// Who is quickest in a game, and then everyone who needs more turns for a rank, closest to it first. The same average in
// whole seconds is a tie, because that's what people see. After two people in 1st, the next one is 3rd.
export function turnRanking(plays: Play[], game: string): TurnRank[] {
  const averages = turnAverages(plays, game);
  const ranked = averages.filter(({ toGo }) => !toGo);
  return averages.map(entry => ({ ...entry, place: entry.toGo ? null : 1 + ranked.filter(({ seconds }) => seconds < entry.seconds).length }))
    .sort((a, b) => a.toGo - b.toGo || (a.place ?? 0) - (b.place ?? 0) || a.name.localeCompare(b.name));
}

// The games someone was timed in, most played first.
export function timedGames(plays: Play[]): string[] {
  const timed = new Set(plays.filter(play => play.times?.some(Boolean)).map(play => same(play.game)));
  return gamesPlayed(plays).map(({ name }) => name).filter(name => timed.has(same(name)));
}

// An average turn, such as "35 seconds a turn".
export function perTurn(seconds: number): string {
  const [minutes, rest] = [Math.floor(seconds / 60), seconds % 60];
  if (!seconds) return 'less than a second a turn';
  return `${[minutes && times(minutes, 'minute'), rest && times(rest, 'second')].filter(Boolean).join(' ')} a turn`;
}

// The same for someone's turns in one game.
export const averageTurn = ({ ms, turns }: TurnTime) => perTurn(Math.round(ms / turns / 1000));

// Where someone is in the ranking of a game, or how many turns they still need for that.
export function rankInWords(ranking: TurnRank[], { place, toGo }: TurnRank): string {
  if (!place) return `${times(toGo, 'more turn')} for a rank`;
  const ranked = ranking.filter(other => other.place);
  if (ranked.length === 1) return 'The first with a rank';
  const tied = ranked.filter(other => other.place === place).length > 1;
  return `${tied ? 'Tied for ' : ''}${ordinal(place)} of ${ranked.length}`;
}

// How long someone takes per turn in each game they were timed in.
export function turnsOf(plays: Play[], name: string): (TurnAverage & { game: string; rank: string })[] {
  return timedGames(plays).flatMap(game => {
    const ranking = turnRanking(plays, game);
    const entry = ranking.find(other => same(other.name) === same(name));
    return entry ? [{ ...entry, game, rank: rankInWords(ranking, entry) }] : [];
  });
}

// Did the first player do better than the second in this game? By place needs a finishing order, or one of them winning.
export function beat(play: Play, a: string, b: string, by: Compare): boolean {
  const [placeA, placeB] = [placeOf(play, a), placeOf(play, b)];
  if (by === 'place' && placeA !== null && placeB !== null) return placeA < placeB;
  return wonBy(play, a) && !wonBy(play, b);
}

// What happened in the games two people both played. `wins` has how often each beat the other.
export function headToHead(plays: Play[], a: string, b: string, by: Compare = 'wins'): { together: number; wins: Pair; last: Play | null } {
  const names = [same(a), same(b)];
  const both = plays.filter(({ players }) => {
    const there = players.map(same);
    return names.every(name => there.includes(name));
  });
  return { together: both.length, wins: [both.filter(play => beat(play, a, b, by)).length, both.filter(play => beat(play, b, a, by)).length], last: inOrder(both).at(-1) || null };
}

// The two who have beaten each other the most, back and forth. Null if nobody has met.
export function biggestRivalry(plays: Play[]): Rivalry | null {
  const names = standings(plays).map(({ name }) => name);
  let best: Rivalry | null = null;
  for (const [index, a] of names.entries()) {
    for (const b of names.slice(index + 1)) {
      const { together, wins } = headToHead(plays, a, b);
      const heat = Math.min(...wins);
      if (together && (!best || heat > best.heat || (heat === best.heat && together > best.together))) best = { names: [a, b], wins, together, heat };
    }
  }
  return best;
}

// Fewer losses than this to the same person is too few for a nemesis, and more people than this are too many to name.
export const NEMESIS_LOSSES = 3;
export const MOST_NEMESES = 3;

// Who beats someone the most: at least three times, and more often than the other way around. `wins` has theirs first.
// If they lost to several people equally often, it's whoever they beat least, and everyone who's still equal then.
export function nemesesOf(plays: Play[], name: string): Nemesis[] {
  const ahead = standings(plays).filter(other => same(other.name) !== same(name))
    .map(other => ({ name: other.name, wins: headToHead(plays, other.name, name).wins }))
    .filter(({ wins: [lost, won] }) => lost >= NEMESIS_LOSSES && lost > won)
    .sort((a, b) => b.wins[0] - a.wins[0] || a.wins[1] - b.wins[1]);
  const worst = ahead.filter(({ wins }) => wins.join() === ahead[0].wins.join());
  return worst.length > MOST_NEMESES ? [] : worst;
}

export const COLORS = 8;
export const AUTOMATIC_SHAPES = 4; // The other shapes are only for people who choose them.

// Gives everyone a piece: the one they chose, or the next in line. `names` are in lower case, in the order they first played.
export function dealPieces(names: string[], chosen: ChosenPiece[]): Map<string, Look> {
  const look = ({ color, shape }: Look) => `${color}/${shape}`;
  const inLine = (index: number): Look => ({ color: index % COLORS, shape: (index + Math.floor(index / COLORS)) % AUTOMATIC_SHAPES });
  const dealt = new Map(chosen.map(({ name, color, shape }) => [name, { color, shape }]));
  const taken = new Set([...dealt.values()].map(look));
  const theirs = new Set(names.flatMap((name, index) => (dealt.has(name) ? look(inLine(index)) : []))); // Free, since they chose another.
  const waiting: [string, number][] = [];
  names.forEach((name, index) => {
    if (dealt.has(name)) return;
    const next = inLine(index);
    if (taken.has(look(next)) && index < COLORS * AUTOMATIC_SHAPES) {
      waiting.push([name, index]);
      return;
    }
    dealt.set(name, next);
    taken.add(look(next));
  });
  // Someone whose piece was chosen by a friend gets a spare one. Everyone starts looking at a different spot from the
  // far end, so that one person's choice doesn't change another's piece.
  for (const [name, index] of waiting) {
    const spares = Array.from({ length: COLORS * AUTOMATIC_SHAPES }, (_, step) => inLine((2 * COLORS * AUTOMATIC_SHAPES - 1 - (index % COLORS) - step) % (COLORS * AUTOMATIC_SHAPES))).filter(piece => !taken.has(look(piece)));
    const spare = spares.find(piece => !theirs.has(look(piece))) || spares[0] || inLine(index);
    dealt.set(name, spare);
    taken.add(look(spare));
  }
  return new Map(names.map(name => [name, dealt.get(name)!]));
}

// What each player gave a game, best first, with the names as they're written now.
export function ratingsOf(group: Group, game: string): Stars[] {
  const names = new Map(playersOf(group).map(({ name }) => [same(name), name]));
  return (group.ratings ?? []).filter(rating => rating.game === same(game) && names.has(rating.player))
    .map(({ player, stars }) => ({ name: names.get(player)!, stars }))
    .sort((a, b) => b.stars - a.stars || a.name.localeCompare(b.name));
}

// The games someone owns, under the names people use now.
export function ownedGames(group: Group, name: string): string[] {
  return gamesOf(group).map(({ name: game }) => game).filter(game => ownersOf(group, game).some(owner => same(owner) === same(name)));
}

// Null if nobody has rated it.
export function averageStars(ratings: { stars: number }[]): number | null {
  return ratings.length ? ratings.reduce((sum, { stars }) => sum + stars, 0) / ratings.length : null;
}

// Who holds the title in a game: whoever won it last, and everyone who tied for that win. Solo games, team games and
// games nobody won don't count. `since` is when they took it, and `defended` how often they've won it in a row since.
export function championsOf(plays: Play[], game: string): Champion[] {
  const matches = inOrder(plays).filter(play => same(play.game) === same(game) && !play.team && play.winners.length && play.players.length > 1).reverse();
  return (matches[0]?.winners || []).map(name => {
    const lost = matches.findIndex(play => !wonBy(play, name));
    const reign = matches.slice(0, lost < 0 ? matches.length : lost);
    return { name, since: reign.at(-1)!.date, defended: reign.length - 1 };
  });
}

export function titlesOf(plays: Play[], name: string): string[] {
  return gamesPlayed(plays).map(({ name: game }) => game).filter(game => championsOf(plays, game).some(champion => same(champion.name) === same(name)));
}

export const listNames = (names: string[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(names);
export const times = (number: number, one: string, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;

// Everyone who shares the highest number, unless it's too low or shared by too many.
export function topOf<T extends { number: number }>(entries: T[], least: number, crowd = Infinity): T[] {
  const most = Math.max(...entries.map(({ number }) => number));
  const best = entries.filter(({ number }) => number === most);
  return most >= least && best.length <= crowd ? best : [];
}

// Who won the most of these games, if anyone won.
export function mostWins(plays: Play[], title: string): Award[] {
  const winners = topOf(standings(plays).map(({ name, wins }) => ({ name, number: wins })), 1);
  if (!winners.length) return [];
  const names = winners.map(({ name }) => name);
  const crowd = names.length > 3;
  return [{ emoji: '👑', title, who: crowd ? [] : names, headline: crowd ? `${names.length} players tied` : listNames(names), words: `${times(winners[0].number, 'win')}${names.length > 1 ? ' each' : ''}` }];
}

// The longest note, because that's probably the best story.
export function bestStory(plays: Play[]): Award[] {
  const [story] = plays.flatMap(({ game, note }) => (note ? [{ game, note }] : [])).sort((a, b) => b.note.length - a.note.length);
  return story ? [{ emoji: '📖', title: 'One for the books', who: [], headline: story.game, words: `“${[...story.note].length > 160 ? `${[...story.note].slice(0, 157).join('').trim()}…` : story.note}”` }] : [];
}

// Titles that someone else holds since these games. A game's first champion took it from nobody, so that isn't one.
export function titleChanges(group: Group, plays: Play[]): Award[] {
  const tonight = new Set(plays);
  const earlier = group.plays.filter(play => !tonight.has(play));
  const spelled = new Map(standings(group.plays).map(({ name }) => [same(name), name]));
  return gamesPlayed(plays).flatMap(({ name: game }) => {
    const [before, after] = [earlier, group.plays].map(some => championsOf(some, game).map(({ name }) => same(name)));
    const names = (keys: string[]) => keys.map(key => spelled.get(key)!);
    const won = after.filter(key => !before.includes(key));
    const lost = before.filter(key => !after.includes(key));
    const kept = after.filter(key => before.includes(key));
    if (!before.length || (!won.length && !lost.length)) return [];
    const words = !won.length ? `Doesn’t share the title with ${listNames(names(lost))} any more`
      : lost.length ? `Took the title from ${listNames(names(lost))}` : `Now ${won.length > 1 ? 'share' : 'shares'} the title with ${listNames(names(kept))}`;
    const who = names(won.length ? won : kept);
    return [{ emoji: '🏆', title: `${game} champion${who.length > 1 ? 's' : ''}`, who, headline: listNames(who), words }];
  });
}

// The recap of one evening. The other awards need more games than that. `tell` says in words how a game went.
export function nightAwards(group: Group, plays: Play[], tell: (play: Play) => string): Award[] {
  if (!plays.length) return [];
  const games = gamesPlayed(plays);
  const played = { emoji: '🎲', title: 'What we played', who: [], headline: listNames(games.map(({ name }) => name)), words: plays.map(play => `${games.length > 1 ? `${play.game}: ` : ''}${tell(play)}.`).join(' ') };
  return [...mostWins(plays, 'Winner of the night'), played, ...titleChanges(group, plays), ...bestStory(plays)];
}

// The biggest thing a win changed, to follow "Sam wins Azul", or '' if nothing did. `plays` include the new one.
// Rarest first: a long streak ends, someone pulls ahead of a rival, a title changes hands. Everything is worked out from
// all the games, so one that's logged late only claims what's still true.
export function whatChanged(plays: Play[], play: Play): string {
  const { game, players, winners, team } = play;
  const before = plays.filter(({ id }) => id !== play.id);
  const isIn = (names: string[], name: string) => names.some(other => same(other) === same(name));
  const losers = players.filter(name => !isIn(winners, name));
  if (!winners.length) return '';
  const verb = (one: string, many: string) => (winners.length === 1 ? one : many);

  const [ended] = losers.map(name => ({ name, streak: streaksOf(before, name).current, now: streaksOf(plays, name).current }))
    .filter(({ streak, now }) => streak >= 3 && !now).sort((a, b) => b.streak - a.streak);
  if (ended) return `and ${verb('ends', 'end')} ${ended.name}’s streak of ${ended.streak}`;

  // Only when they were level before. The first few wins between two people say little.
  const [passed] = winners.length > 1 ? [] : losers.map(name => ({ name, wins: headToHead(plays, winners[0], name).wins }))
    .filter(({ wins: [ours, theirs] }) => theirs >= 2 && ours === theirs + 1).sort((a, b) => b.wins[0] - a.wins[0]);
  if (passed) return `and now leads ${passed.name} ${passed.wins.join('–')}`;

  const holders = championsOf(before, game).map(({ name }) => name);
  const champions = championsOf(plays, game).map(({ name }) => name);
  const isNew = champions.some(name => !isIn(holders, name)) || champions.length < holders.length;
  // The last game played decides the title, which may not be this one.
  if (team || !holders.length || !isNew || champions.length !== winners.length || !champions.every(name => isIn(winners, name))) return '';
  if (!holders.some(name => isIn(winners, name))) return `and ${verb('takes', 'take')} the title from ${holders.length > 3 ? `${holders.length} players` : listNames(holders)}`;
  return verb('and has the title alone now', 'and now share the title');
}

// How close a win was, to follow "Sam wins Azul" or "Won", or '' if it wasn't. Only for one winner, with everyone's points.
// `lowest` is whether the lowest score wins. An older game's winner may not have the best score, and that says nothing.
export function closeFinish({ players, winners, team, scores }: Play, lowest = false): string {
  if (team || winners.length !== 1 || players.length < 2 || players.some((_, index) => (scores[index] ?? null) === null)) return '';
  const points = scores as number[];
  const winner = players.findIndex(name => same(name) === same(winners[0]));
  const lead = Math.min(...points.filter((_, index) => index !== winner).map(other => (lowest ? other - points[winner] : points[winner] - other)));
  if (lead === 0) return 'on a tiebreaker';
  return Number(lead.toFixed(6)) === 1 ? 'by a single point' : ''; // Computers make 2.3 - 1.3 a hair less than 1.
}

// The awards for a stretch of games, leaving out any that nobody earned. `who` are the players each one is about.
export function recapAwards(group: Group, plays: Play[]): Award[] {
  const awards: Award[] = [];
  const ranked = standings(plays);
  const add = (emoji: string, title: string, who: string[], headline: string, words: string) => awards.push({ emoji, title, who, headline, words });
  awards.push(...mostWins(plays, 'Top of the table'));

  // The biggest jump from the first half of someone's games to the second.
  const improved = ranked.flatMap(({ name }) => {
    const own = inOrder(plays).filter(play => play.players.some(player => same(player) === same(name)));
    if (own.length < 4) return [];
    const half = Math.floor(own.length / 2);
    const won = (some: Play[]) => some.filter(play => wonBy(play, name)).length;
    const [early, late] = [won(own.slice(0, half)), won(own.slice(half))];
    return [{ name, number: late / (own.length - half) - early / half, words: `Won ${early} of the first ${half}, then ${late} of the last ${own.length - half}` }];
  });
  const [riser] = topOf(improved, 0.2, 1);
  if (riser) add('📈', 'Most improved', [riser.name], riser.name, riser.words);

  const rivalry = biggestRivalry(plays);
  if (rivalry?.heat) add('⚔️', 'Biggest rivalry', rivalry.names, rivalry.names.join(' vs. '), `${rivalry.wins.join(' – ')} in ${times(rivalry.together, 'game')} together`);

  const seconds = topOf(ranked.map(({ name }) => ({ name, number: plays.filter(play => placeOf(play, name) === 2).length })), 2, 1);
  if (seconds.length) add('🥈', 'So close', [seconds[0].name], seconds[0].name, `Came 2nd ${seconds[0].number} times`);

  const [regular] = topOf(ranked.map(({ name, plays: number }) => ({ name, number })), 3, 1);
  if (regular && regular.number * 2 >= plays.length) add('🪑', 'Always at the table', [regular.name], regular.name, `Played ${regular.number} of ${times(plays.length, 'game')}`);

  const favourites = topOf(gamesPlayed(plays).map(({ name, plays: number }) => ({ name, number })), 2, 3);
  if (favourites.length) add('🎲', 'Most played', [], listNames(favourites.map(({ name }) => name)), `${favourites[0].number} times${favourites.length > 1 ? ' each' : ''}`);

  const [loved] = gamesPlayed(plays).map(({ name }) => ({ name, ratings: ratingsOf(group, name) }))
    .map(({ name, ratings }) => ({ name, number: ratings.length, average: averageStars(ratings) ?? 0 }))
    .filter(({ number, average }) => number > 1 && average >= 3.5)
    .sort((a, b) => b.average - a.average || b.number - a.number);
  if (loved) add('⭐', 'Best loved', [], loved.name, `${loved.average.toFixed(1)} stars from ${loved.number} players`);

  awards.push(...bestStory(plays));
  return awards;
}
