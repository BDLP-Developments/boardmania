// How the page says things.

import { localDate, wonBy, type Award } from './stats.ts';
import type { Day, Play } from './types.ts';

export const count = (number: number, one: string, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;
export const list = (names: string[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(names);
export const ownedBy = (owners: string[]) => `Owned by ${list(owners)}`;

const midnight = (day: Day) => new Date(`${day}T00:00:00`);

export function dayName(day: Day): string {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (day === localDate()) return 'Today';
  if (day === localDate(yesterday)) return 'Yesterday';
  const year = day.slice(0, 4) === localDate().slice(0, 4) ? {} : { year: 'numeric' as const };
  return midnight(day).toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric', ...year });
}

/** The same, for the middle of a sentence. */
export const onDay = (day: Day) => dayName(day).replace(/^(Today|Yesterday)$/, word => word.toLowerCase());

/** Without the year, such as "Dec 31" or "December 31". */
export const shortDay = (day: Day, month: 'short' | 'long' = 'short') => midnight(day).toLocaleDateString('en', { month, day: 'numeric' });

/** How a game went. */
export function summary(play: Play): string {
  const { players, winners, team } = play;
  if (team === 'lost') return `${list(players)} lost to the game`;
  if (!winners.length) return `${list(players)}, no winner`;
  if (players.length === 1) return `${players[0]} won solo`;
  if (team === 'won') return `${list(players)} won together`;
  const others = players.filter(name => !wonBy(play, name));
  if (winners.length === 1) return `${winners[0]} beat ${list(others)}`;
  if (team === 'side') return `${list(winners)} won as a team, ahead of ${list(others)}`;
  return others.length ? `${list(winners)} tied, ahead of ${list(others)}` : `${list(winners)} tied`;
}

/** The awards that get a crown. */
export const isBest = ({ title }: Award) => ['Top of the table', 'Winner of the night'].includes(title);

/** Names someone typed with commas between them. Cutting a long one can leave half an emoji at the end, which wouldn't be stored as it is. */
export const namesIn = (typed: string) => typed.split(',').map(name => name.trim().slice(0, 40).replace(/[\uD800-\uDBFF]$/, '').trim()).filter(Boolean);

export const randomId = (bytes: number) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), byte => byte.toString(16).padStart(2, '0')).join('');

const ruler = document.createElement('canvas').getContext('2d')!;

/** How wide a chart label is, or a name in the Rivals table. */
export function widthOf(words: string): number {
  ruler.font = '800 14px Nunito, system-ui, sans-serif'; // As in .web text and .rival-grid.
  return ruler.measureText(words).width;
}
