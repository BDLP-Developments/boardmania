import type { CSSProperties, ReactNode } from 'react';
import { page } from '../group.ts';
import { dealPieces, playersOf, same } from '../stats.ts';
import type { Group, Look } from '../types.ts';

export const COLOR_NAMES = ['Red', 'Blue', 'Green', 'Orange', 'Purple', 'Pink', 'Teal', 'Charcoal'];
export const SHAPE_NAMES = ['Pawn', 'Tower', 'House', 'Hourglass', 'Meeple', 'Cat'];

let dealt: { group: Group; extra: string; pieces: Map<string, Look> } | null = null;
const newNames: Record<'table' | 'log', string[]> = { table: [], log: [] };

/** Names just added to a game that's still being timed or logged keep a piece each, too. */
export const dealToNewNames = (names: string[], where: keyof typeof newNames = 'log') => { newNames[where] = names; };

function piecesOf(group: Group) {
  const extra = JSON.stringify(newNames);
  if (dealt?.group !== group || dealt.extra !== extra) {
    const names = [...group.plays.flatMap(play => play.players), ...playersOf(group).filter(({ plays }) => !plays).map(({ name }) => name), ...newNames.table, ...newNames.log];
    dealt = { group, extra, pieces: dealPieces([...new Set(names.map(same))], group.pieces ?? []) }; // An older server doesn't send any.
  }
  return dealt.pieces;
}

/** The color and shape someone plays as. */
export const lookOf = (group: Group, name: string): Look => piecesOf(group).get(same(name)) || { color: 0, shape: 0 };

interface DrawnPieceProps {
  look: Look;
  initial?: string;
  /** 'on' for a crown, or 'crown-spot' for one that shows once they're picked. */
  crown?: string;
  /** What to call it, if it says something on its own. */
  label?: string;
  style?: CSSProperties;
}

export function DrawnPiece({ look: { color, shape }, initial = '', crown = '', label, style }: DrawnPieceProps) {
  return (
    <svg className={`piece c${color}`} viewBox="0 -16 40 70" style={style} {...named(label)}>
      <use href={`#shape-${shape}`} y={-16} width={40} height={70} />
      <text x={20} y={43}>{initial}</text>
      {crown && <use href="#crown" className={crown} y={-16} width={40} height={70} />}
    </svg>
  );
}

const named = (label?: string) => (label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true });

/** A player's own piece, with the first letter of their name. */
export function Piece({ name, ...more }: { name: string } & Pick<DrawnPieceProps, 'crown' | 'label' | 'style'>) {
  const { group } = page.use();
  return <DrawnPiece look={group ? lookOf(group, name) : { color: 0, shape: 0 }} initial={([...name][0] || '').toUpperCase()} {...more} />;
}

const PIPS = [[14, 14], [34, 14], [24, 24], [14, 34], [34, 34]];

/** The crowned one stands for several winners. */
export function Die({ crowned = false, rolling = false, label }: { crowned?: boolean; rolling?: boolean; label?: string }) {
  return (
    <svg className={`die${crowned ? ' crowned' : ''}${rolling ? ' rolling' : ''}`} viewBox={crowned ? '0 -30 48 85' : '0 0 48 52'} {...named(label)}>
      <rect className="die-side" y={4} width={48} height={48} rx={12} />
      <rect className="die-face tinted" width={48} height={48} rx={12} />
      <g className="die-pips">{PIPS.map(([cx, cy]) => <circle key={`${cx} ${cy}`} cx={cx} cy={cy} r={4.5} />)}</g>
      {crowned && <use href="#crown" x={-4} y={-26} width={56} height={98} />}
    </svg>
  );
}

export function Star({ filled }: { filled: boolean }) {
  return <svg className={filled ? 'star filled' : 'star'} viewBox="0 0 24 24" aria-hidden="true"><use href="#star" /></svg>;
}

/** How far along the track something is, from 0 to 1. */
export const at = (place: number) => ({ '--at': place }) as CSSProperties;

/** A strip of the board with a piece on it. */
export function Track({ dots, children }: { dots: number; children: ReactNode }) {
  return (
    <span className="track" aria-hidden="true">
      {Array.from({ length: dots + 1 }, (_, dot) => <i key={dot} style={at(dot / dots)} />)}
      {children}
    </span>
  );
}
