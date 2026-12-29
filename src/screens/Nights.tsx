import { useState } from 'react';
import { ALL, filterInWords, filters, inFilter } from '../filters.ts';
import { useGroup } from '../group.ts';
import { Die, Piece } from '../parts/pieces.tsx';
import { photosOf } from '../photos.ts';
import { drawNow } from '../popups.ts';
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

/** Everything that was played. The menus over the race pick from these too, apart from the dates. */
export function Nights() {
  const group = useGroup();
  const chosen = filters.use();
  const [shown, setShown] = useState(NIGHTS_AT_A_TIME);
  const nights = nightsOf(group.plays.filter(inFilter(group, chosen)));
  const showAll = () => {
    const top = scrollY;
    drawNow(() => filters.set(ALL));
    scrollTo(0, top); // The browser would follow one of the games instead, to wherever it is now.
    document.querySelector<HTMLElement>('#nights button')?.focus({ preventScroll: true });
  };
  return (
    <section id="nights-side" className="nights-side" aria-labelledby="nights-title">
      <h2 id="nights-title">Game nights</h2>
      <button id="nights-filter" className="showing" type="button" hidden={!filterInWords(chosen)} onClick={showAll}>{`${filterInWords(chosen)} only. Show all`}</button>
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
    </button>
  );
}
