import type { CSSProperties } from 'react';
import { page, playerCalled, useGroup } from '../group.ts';
import { Chip, widestWord } from '../parts/form.tsx';
import { Piece } from '../parts/pieces.tsx';
import { CloseButton, Popup } from '../parts/Popup.tsx';
import { closePopup, dialogOf, drawNow, showScreen } from '../popups.ts';
import { ordinal, perTurn, RANK_TURNS, rankInWords, same, timedGames, turnRanking, type TurnRank } from '../stats.ts';
import { createStore } from '../store.ts';
import { showPlayer } from './Players.tsx';

const turnTimes = createStore({ game: '' });

/** Opens on this game, or else on the one they looked at last. */
export function showTurnTimes(game = turnTimes.get().game) {
  turnTimes.set({ game });
  showScreen({ popup: 'turn-times', title: 'turn-times-title', show: () => showTurnTimes() });
  showPicked();
}

/** With many games, the one that's picked may be out of sight. The browser can only scroll to it once the pop-up is open. */
const showPicked = () => dialogOf('turn-times').querySelector('.chips [aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });

function pick(game: string) {
  drawNow(() => turnTimes.set({ game }));
  showPicked();
}

export function TurnTimes() {
  return <Popup id="turn-times" className="log turn-times" labelledBy="turn-times-title" corner="none"><Ranking /></Popup>;
}

function Ranking() {
  const { plays } = useGroup();
  const chosen = turnTimes.use().game;
  const games = timedGames(plays);
  const game = games.find(name => same(name) === same(chosen)) ?? games[0]; // A friend may have removed or renamed it.
  return (
    <>
      <header>
        <h2 id="turn-times-title" tabIndex={-1}>Turn times</h2>
        <CloseButton popup="turn-times" />
      </header>
      {game ? <OneGame games={games} game={game} ranking={turnRanking(plays, game)} /> : <p>No timed turns any more.</p>}
    </>
  );
}

function OneGame({ games, game, ranking }: { games: string[]; game: string; ranking: TurnRank[] }) {
  const ranked = ranking.filter(({ place }) => place);
  const waiting = ranking.filter(({ place }) => !place);
  return (
    <>
      <div className="chips" role="group" aria-label="Game">
        {games.map(name => <Chip key={same(name)} name={name} pressed={name === game} onClick={() => pick(name)} />)}
      </div>
      <p>{ranked.length ? `How long everyone takes for a turn in ${game}, on average. The higher the heap, the longer the turns.` : `Nobody has a rank in ${game} yet. That takes ${RANK_TURNS} timed turns.`}</p>
      {ranked.length > 0 && <Heaps ranking={ranked} />}
      {waiting.length > 0 && (
        <>
          <h3 id="waiting-title">Not enough turns for a rank yet</h3>
          <ul className="waiting" aria-labelledby="waiting-title">
            {waiting.map(entry => (
              <li key={same(entry.name)}>
                <button type="button" onClick={() => showOne(entry.name)}>
                  <Piece name={entry.name} />
                  <span><strong>{playerCalled(entry.name)}</strong>{perTurn(entry.seconds)}<small>{rankInWords(ranking, entry)}</small></span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function showOne(name: string) {
  closePopup('turn-times');
  showPlayer(name);
}

/** What fits on top of a heap, such as "35s" or "1:05". */
const short = (seconds: number) => (seconds < 60 ? `${seconds || '<1'}s` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);

/** A long name takes the room of two heaps, or a row, so it stays in one piece. */
const roomFor = (name: string) => { const width = widestWord(name); return width <= 58 ? undefined : width <= 120 ? 'wide' : 'row'; };

function Heaps({ ranking }: { ranking: TurnRank[] }) {
  page.use(); // The font may only have loaded since the names were first measured.
  const most = Math.max(1, ...ranking.map(({ seconds }) => seconds));
  return (
    <ol className={ranking.length > 5 ? 'heaps many' : 'heaps'} aria-label="From quickest to slowest">
      {ranking.map(({ name: written, seconds, place }) => {
        const name = playerCalled(written);
        return (
          <li key={same(name)} className={roomFor(name)}>
            <button type="button" aria-label={`${name}, ${ordinal(place!)}, ${perTurn(seconds)}`} onClick={() => showOne(name)}>
              <span className="heap">
                <b>{short(seconds)}</b>
                <Piece name={name} crown={place === 1 ? 'on' : ''} />
                <i style={{ '--part': seconds / most } as CSSProperties} />
              </span>
              <span className="heap-name">{name}<small>{ordinal(place!)}</small></span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
