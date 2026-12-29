import { useState } from 'react';
import { champions, filters, seasonInView, seasonKey, seasonMonths } from '../filters.ts';
import { catchUp, isOpen, onEnter, page, saveToGroup, theGroup, theGroupId } from '../group.ts';
import { onSubmit, Problem, TaskButton } from '../parts/form.tsx';
import { Piece } from '../parts/pieces.tsx';
import { InfoButton, InfoNote, useInfo } from '../parts/Info.tsx';
import { Popup } from '../parts/Popup.tsx';
import { keep, read } from '../phone.ts';
import { busy, closePopup, focusOn, onceClosed, problemIn, release, setProblem, showScreen } from '../popups.ts';
import { localDate, seasonOf, TROPHY_GAMES, type WonSeason } from '../stats.ts';
import { toast } from '../toast.ts';
import { count, list } from '../words.ts';
import { openRecap } from './Recap.tsx';

export function editSeasons() {
  release('seasons/save');
  setProblem('seasons-error');
  showScreen({ popup: 'seasons', title: 'seasons-title', show: editSeasons });
}

async function saveSeasons(months: number) {
  const id = theGroupId();
  setProblem('seasons-error');
  if (months === seasonMonths(theGroup())) return closePopup('seasons');
  try {
    await saveToGroup('PUT seasons', { months });
  } catch (error) {
    // The reply may be all that got lost, so look before saying anything.
    await catchUp();
    if (!isOpen(id) || !page.get().group) return;
    if (seasonMonths(theGroup()) !== months) throw error;
  }
  if (!isOpen(id) || !page.get().group) return;
  const on = seasonMonths(theGroup()) > 0;
  filters.set({ period: on ? 'season' : 'all' });
  closePopup('seasons');
  toast(on ? `The race is on for ${seasonInView(theGroup(), filters.get())!.name}.` : 'No more seasons. Every game counts.');
}

const LENGTHS = [[3, '3 months'], [6, '6 months'], [12, '1 year'], [0, 'No seasons']] as const;

export function Seasons() {
  return <Popup id="seasons" labelledBy="seasons-title" onClosed={() => focusOn('race-title', { preventScroll: true })}>{() => <SeasonsForm />}</Popup>;
}

function SeasonsForm() {
  const info = useInfo('seasons-rule');
  const [months, setMonths] = useState(() => seasonMonths(theGroup()));
  return (
    <form id="seasons-form" noValidate onSubmit={onSubmit(() => busy('seasons/save', () => saveSeasons(months), problemIn('seasons-error')))}>
      <div className="info-head card-head">
        <h2 id="seasons-title" tabIndex={-1}>Race in seasons</h2>
        <InfoButton info={info} label="About racing in seasons" />
      </div>
      <InfoNote info={info}>{`A trophy takes a season of at least ${TROPHY_GAMES} games.`}</InfoNote>
      <p>Everyone starts from zero each season, and the most wins takes a trophy. Past games count too, and none are lost.</p>
      <div id="season-lengths" className="kinds" role="radiogroup" aria-label="How long a season lasts">
        {LENGTHS.map(([length, words]) => (
          <label key={length}><input type="radio" name="season" value={length} checked={months === length} onChange={() => setMonths(length)} /><span>{words}</span></label>
        ))}
      </div>
      <p id="season-now" aria-live="polite">{months ? `This season would be ${seasonOf(localDate(), months).name}.` : 'The race can count every game you’ve played.'}</p>
      <p id="trophy-rule" className="champion-rule">If you change the length, trophies are worked out again.</p>
      <Problem id="seasons-error" />
      <div className="actions"><TaskButton id="seasons-save" task="seasons/save">Save</TaskButton></div>
    </form>
  );
}

// ---------- Who won the last one ----------

let over: WonSeason | null = null;

const showSeasonOver = () => showScreen({ popup: 'season-over', title: 'season-over-title', show: showSeasonOver });

/** Shows who won the last season, once on each phone, and never over another pop-up. */
export function announceSeason() {
  const [season] = champions(theGroup());
  if (!season || document.querySelector('dialog[open]')) return;
  if ((read('season', theGroupId()) ?? '') >= season.end) return;
  if (!keep('season', theGroupId(), season.end)) return; // The browser won't remember, and it would show this every time.
  over = season;
  showSeasonOver();
}
onEnter(announceSeason);

function showItsRecap(season: WonSeason) {
  const key = seasonKey(theGroup(), season);
  closePopup('season-over');
  filters.set({ period: key });
  openRecap(false);
  // Back to the race that's on now, unless they picked other dates.
  onceClosed('recap', () => { if (filters.get().period === key) filters.set({ period: 'season' }); });
}

export function SeasonOver() {
  return <Popup id="season-over" labelledBy="season-over-title">{() => <Winner season={over!} />}</Popup>;
}

function Winner({ season }: { season: WonSeason }) {
  const { champions: names, name, wins, games } = season;
  return (
    <div id="season-over-part" className="season-over">
      <svg className="big-trophy" viewBox="0 0 24 24" aria-hidden="true"><use href="#trophy" /></svg>
      <div id="season-over-pieces" className="award-pieces">{names.map(winner => <Piece key={winner} name={winner} crown="on" />)}</div>
      <h2 id="season-over-title" tabIndex={-1}>{`${list(names)} won ${name}!`}</h2>
      <p id="season-over-words">{`${count(wins, 'win')}${names.length > 1 ? ' each' : ''} in a season of ${count(games, 'game')}. A new race is on.`}</p>
      <div className="actions">
        <button id="season-over-next" className="button" type="button" onClick={() => closePopup('season-over')}>On to the next one</button>
        <button id="season-over-recap" className="link" type="button" onClick={() => showItsRecap(season)}>See the recap</button>
      </div>
    </div>
  );
}
