import { useState } from 'react';
import { localDate } from '../stats.ts';
import { useGroup } from '../group.ts';
import { Die, Piece } from '../parts/pieces.tsx';
import { photosOf } from '../photos.ts';
import type { Day, Group, Play } from '../types.ts';
import { count, dayName, summary } from '../words.ts';
import { showPlay } from './Play.tsx';

const NIGHTS_AT_A_TIME = 6;

/** The games by day, latest first. */
function nightsOf(plays: Play[]): [Day, Play[]][] {
  const nights = new Map<Day, Play[]>();
  for (const play of [...plays].reverse().sort((a, b) => b.date.localeCompare(a.date))) nights.set(play.date, [...(nights.get(play.date) || []), play]);
  return [...nights];
}

// Clamp to the last day of the shorter month, e.g. March 31 goes back to February 28.
function monthsAgo(today: Date, months: number) {
  const last = new Date(today.getFullYear(), today.getMonth() - months + 1, 0);
  last.setDate(Math.min(today.getDate(), last.getDate()));
  return localDate(last);
}

/** The log has its own date range, independent of the awards and the race. */
export function Nights() {
  const group = useGroup();
  const [months, setMonths] = useState(0);
  const [shown, setShown] = useState(NIGHTS_AT_A_TIME);
  const now = new Date();
  const from = monthsAgo(now, months);
  const today = localDate(now);
  const nights = nightsOf(group.plays.filter(play => !months || (play.date >= from && play.date <= today)));
  const choose = (range: number) => {
    setMonths(range);
    setShown(NIGHTS_AT_A_TIME);
  };
  return (
    <section id="nights-side" aria-labelledby="nights-title">
      <h2 id="nights-title">Game log</h2>
      <div className="log-period" role="group" aria-label="Game log dates">
        {[0, 6, 1].map(range => (
          <button key={range} type="button" aria-pressed={months === range} onClick={() => choose(range)}>
            {range ? count(range, 'month') : 'All time'}
          </button>
        ))}
      </div>
      {!nights.length && <p>No games in this period.</p>}
      <div id="nights">
        {nights.slice(0, shown).map(([day, plays]) => (
          <section key={day} className="night">
            <h3>{dayName(day)}</h3>
            {plays.map(play => <OnePlay key={play.id} group={group} play={play} />)}
          </section>
        ))}
      </div>
      <button id="nights-more" className="link" type="button" hidden={nights.length <= shown} onClick={() => setShown(shown + NIGHTS_AT_A_TIME * 2)}>Show older games</button>
    </section>
  );
}

function OnePlay({ group, play }: { group: Group; play: Play }) {
  const { game, winners, note } = play;
  const photos = photosOf(group, play).length;
  return (
    <button className="play" type="button" onClick={() => showPlay(play)}>
      {winners.length === 1 ? <Piece name={winners[0]} crown="on" /> : <Die crowned={winners.length > 1} />}
      <span>
        <strong>{game}</strong>
        <small>{summary(play)}</small>
        {note && <small className="note">{`“${note}”`}</small>}
        {photos > 0 && <small>{count(photos, 'photo')}</small>}
      </span>
      <span aria-hidden="true" className="play-arrow">›</span>
    </button>
  );
}
