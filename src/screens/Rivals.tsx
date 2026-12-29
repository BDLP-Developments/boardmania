import type { CSSProperties } from 'react';
import { EVERYTHING, filters, playsInView, viewInWords } from '../filters.ts';
import { theGroup, useGroup } from '../group.ts';
import { widestWord } from '../parts/form.tsx';
import { Piece } from '../parts/pieces.tsx';
import { InfoButton, InfoNote, useInfo } from '../parts/Info.tsx';
import { Popup } from '../parts/Popup.tsx';
import { dialogOf, focusOn, onceClosed, showScreen } from '../popups.ts';
import { biggestRivalry, headToHead, same, standings, type Compare, type Pair } from '../stats.ts';
import { createStore } from '../store.ts';
import type { Play } from '../types.ts';
import { count, onDay, summary } from '../words.ts';

interface Rivals {
  duel: string[];
  by: Compare;
  /** Counts every game instead of the ones the race is showing. */
  everything: boolean;
}

const rivals = createStore<Rivals>({ duel: [], by: 'wins', everything: false });

const namesIn = (plays: Play[]) => standings(plays).map(({ name }) => name);

/** The two who have the most between them. */
const pairFor = (plays: Play[]) => biggestRivalry(plays)?.names || namesIn(plays);

export function showRivals() {
  rivals.set({ duel: pairFor(playsInView(theGroup(), filters.get())), everything: false });
  showScreen({ popup: 'rivals', title: 'rivals-title', show: showRivals });
}

/** Opens on these two, over every game and by wins, like a player's page counts. The race keeps its own dates and filters. */
export function showDuel(a: string, b: string) {
  const { by } = rivals.get();
  rivals.set({ duel: [a, b], by: 'wins', everything: true });
  showScreen({ popup: 'rivals', title: 'rivals-title', show: () => showDuel(a, b) });
  onceClosed('rivals', () => rivals.set({ by })); // Back to how they like to compare.
}

export function Rivals() {
  return <Popup id="rivals" labelledBy="rivals-title"><RivalsPage /></Popup>;
}

function RivalsPage() {
  const group = useGroup();
  const picked = filters.use();
  const { duel, by, everything } = rivals.use();
  const chosen = everything ? EVERYTHING : picked;
  const plays = playsInView(group, chosen);
  const names = namesIn(plays);
  const enough = names.length > 1;
  // Stays with the two they were looking at, unless a friend's change took one of them away.
  const kept = duel.map(name => names.find(other => same(other) === same(name))).filter(name => name !== undefined);
  const pair = kept.length > 1 && kept.length === duel.length ? kept : pairFor(plays);
  return (
    <>
      <h2 id="rivals-title" tabIndex={-1}>Rivals</h2>
      <p id="rivals-period">{viewInWords(group, chosen) + (enough ? '' : ': not enough games to compare anyone.')}</p>
      {enough && <Duel plays={plays} names={names} pair={[pair[0], pair[1]]} by={by} />}
      {enough && <Grid plays={plays} names={names} pair={[pair[0], pair[1]]} by={by} />}
    </>
  );
}

interface PairProps {
  plays: Play[];
  names: string[];
  pair: [string, string];
  by: Compare;
}

function Duel({ plays, names, pair, by }: PairProps) {
  const [a, b] = pair;
  const { together, wins, last } = headToHead(plays, a, b, by);
  // Picking the same person on both sides swaps them.
  const pick = (side: 0 | 1, name: string) => {
    const other = pair[1 - side];
    const next = other === name ? pair[side] : other;
    rivals.set({ duel: side === 0 ? [name, next] : [next, name] });
  };
  return (
    <>
      <div className="duel">
        <div className="duel-score">
          <span id="duel-piece-0"><Piece name={a} crown={wins[0] > wins[1] ? 'on' : ''} /></span>
          <strong id="duel-score" aria-live="polite">{wins.join(' – ')}</strong>
          <span id="duel-piece-1"><Piece name={b} crown={wins[1] > wins[0] ? 'on' : ''} /></span>
        </div>
        <div className="duel-names">
          {([0, 1] as const).map(side => (
            <select key={side} id={`duel-${side}`} aria-label={side ? 'Second player' : 'First player'} value={pair[side]} onChange={event => pick(side, event.target.value)}>
              {names.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
          ))}
        </div>
      </div>
      <p id="duel-words" className="duel-words" aria-live="polite">
        {last ? `${count(together, 'game')} together. Last time was ${last.game}, ${onDay(last.date)}: ${summary(last)}.` : `${a} and ${b} haven’t played together.`}
      </p>
    </>
  );
}

function Grid({ plays, names, pair: [a, b], by }: PairProps) {
  const info = useInfo('grid-hint');
  const met = new Map<string, Map<string, Pair>>(names.map(name => [name, new Map()])); // Each pair is worked out once and read both ways.
  names.forEach((row, index) => names.slice(index + 1).forEach(column => {
    const { together, wins: [won, lost] } = headToHead(plays, row, column, by);
    if (!together) return;
    met.get(row)!.set(column, [won, lost]);
    met.get(column)!.set(row, [lost, won]);
  }));
  const pick = (row: string, column: string) => {
    rivals.set({ duel: [row, column] });
    dialogOf('rivals').scrollTop = 0;
    focusOn('rivals-title'); // Not a picker: iPhones open one that gets the focus.
  };
  const sizes = {
    '--people': names.length,
    // The text shrinks to fit the number of people and the longest result, such as 10–12.
    '--longest': Math.max(3, ...[...met.values()].flatMap(results => [...results.values()].map(result => result.join('–').length))),
    // Room for the longest word, so a name only breaks at a space or a hyphen.
    '--word': `${Math.ceil(Math.max(0, ...names.map(widestWord))) + 1}px`,
  } as CSSProperties;
  return (
    <>
      <div className="grid-head">
        <div className="info-head">
          <h3 id="grid-title">Who beats who</h3>
          <InfoButton info={info} label="About who beats who" />
        </div>
        <select id="rivals-by" aria-label="Compare" value={by} onChange={event => rivals.set({ by: event.target.value as Compare })}>
          <option value="wins">by wins</option>
          <option value="place">by place</option>
        </select>
      </div>
      <InfoNote info={info} live>
        {by === 'place' ? 'Read across. It counts who finished higher by points, or who won if some points are missing.' : 'Read across. It counts games one of them won and the other didn’t.'}
      </InfoNote>
      <div className="grid-scroll">
        {/* The roles are spelled out because Safari can forget them when a table is laid out as a grid. */}
        <table id="rival-grid" className="rival-grid" role="table" aria-labelledby="grid-title" style={sizes}>
          <tbody>
            <tr role="row">
              <td role="cell" />
              {names.map(name => <th key={name} role="columnheader" scope="col" aria-label={name}><Piece name={name} /></th>)}
            </tr>
            {names.map(row => (
              <tr key={row} role="row">
                <th role="rowheader" scope="row">{row}</th>
                {names.map(column => {
                  const result = met.get(row)!.get(column);
                  if (!result) return <td key={column} role="cell" />;
                  const [won, lost] = result;
                  return (
                    <td key={column} role="cell">
                      <button type="button" className={won > lost ? 'ahead' : undefined} aria-label={`${row} ${won}, ${column} ${lost}`} aria-pressed={row === a && column === b} onClick={() => pick(row, column)}>{`${won}–${lost}`}</button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
