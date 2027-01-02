import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ALL, currentFilters, filterInWords, filters, gamesToFilter, inFilter, periodsOf, playsInView, seasonInView, trophiesWon, type Filters } from '../filters.ts';
import { useGroup, watching } from '../group.ts';
import { PeriodOptions } from '../parts/PeriodOptions.tsx';
import { at, Piece, Track } from '../parts/pieces.tsx';
import { gamesPlayed, same, standings, streaksOf, tagsInUse } from '../stats.ts';
import type { Group, Play } from '../types.ts';
import { count, shortDay } from '../words.ts';
import { showPlayer } from './Players.tsx';
import { editSeasons } from './Seasons.tsx';

const RACE_SHORT = 5;
const MOST_DOTS = 12;

/** Who's winning, and the menus that say which games count. */
export function Race() {
  const group = useGroup();
  const chosen = filters.use();
  const plays = useMemo(() => playsInView(group, chosen), [group, chosen]);
  return (
    <>
      <RaceHead group={group} chosen={chosen} />
      {filterInWords(chosen) && <button className="showing" type="button" onClick={() => filters.set(ALL)}>{`${filterInWords(chosen)} only. Show all`}</button>}
      <Lanes group={group} chosen={chosen} plays={plays} />
      <svg className="empty-art" viewBox="0 0 400 150" aria-hidden="true">
        <g className="shadows"><ellipse cx="54" cy="133" rx="42" ry="7"/><ellipse cx="142" cy="133" rx="42" ry="7"/><ellipse cx="230" cy="133" rx="42" ry="7"/><ellipse cx="322" cy="133" rx="46" ry="7"/></g>
        <use href="#shape-0" className="c0" x="14" y="2" width="76" height="133"/>
        <use href="#shape-1" className="c1" x="102" y="2" width="76" height="133"/>
        <use href="#shape-2" className="c2" x="190" y="2" width="76" height="133"/>
        <g transform="rotate(9 322 100)"><rect className="die-side" x="288" y="70" width="64" height="64" rx="15"/><rect className="die-face" x="288" y="63" width="64" height="64" rx="15"/><g className="die-pips"><circle cx="320" cy="95" r="7.5"/></g></g>
      </svg>
      <p id="tally" className="tally">{tallyInWords(group, chosen, plays)}</p>
    </>
  );
}

// ---------- Which games count ----------

const SETTINGS = 'settings'; // Opens a pop-up, so it never stays picked.

/** Changing the type can take the game off the menu, so this looks at them all again. */
const choose = (change: Partial<Filters>, group: Group) => filters.set(currentFilters(group, { ...filters.get(), ...change }));

function RaceHead({ group, chosen }: { group: Group; chosen: Filters }) {
  const { period, from, to, tag, game } = chosen;
  const tags = tagsInUse(group);
  const games = gamesToFilter(group, tag);
  const several = gamesPlayed(group.plays).length > 1;
  return (
    <>
      <div id="race-head" className="race-head">
        <h2 id="race-title" tabIndex={-1}>Who’s winning</h2>
        <select
          id="period"
          aria-label="Count wins from"
          value={period}
          onChange={({ target }) => {
            if (target.value !== SETTINGS) return choose({ period: target.value }, group);
            target.blur(); // When the pop-up closes, the focus goes back here, and iPhones would open the menu again.
            editSeasons();
          }}
        >
          <PeriodOptions {...periodsOf(group)} />
          {!watching(group) && group.seasonMonths !== undefined && <option value={SETTINGS}>seasons…</option>}
        </select>
        <div className="filters">
          <select id="tag" aria-label="Type of game" hidden={!tags.length} value={tag} onChange={event => choose({ tag: event.target.value }, group)}><Names all="every type" names={tags} /></select>
          <select id="game-filter" aria-label="Game" hidden={!several} value={game} onChange={event => choose({ game: event.target.value }, group)}><Names all="every game" names={games} /></select>
        </div>
      </div>
      <div id="custom-period" className="custom-period" hidden={period !== 'custom'}>
        <label>From <input id="period-from" type="date" value={from} onChange={event => choose({ from: event.target.value }, group)} /></label>
        <label>To <input id="period-to" type="date" value={to} onChange={event => choose({ to: event.target.value }, group)} /></label>
      </div>
    </>
  );
}

const Names = ({ all, names }: { all: string; names: string[] }) => ['', ...names].map(name => <option key={name} value={name}>{name || all}</option>);

// ---------- The board ----------

/** Their run of wins in the games that are showing, or null if they never won twice in a row. */
function streakInWords(group: Group, chosen: Filters, plays: Play[], name: string) {
  const { current, best } = streaksOf(plays, name);
  if (best < 2) return null;
  if (current < 2) return { on: false, words: `Best streak ${best}` };
  const run = `${current} wins in a row`;
  if (current < best) return { on: true, words: `${run}, best ${best}` };
  // The best one this month may not be their best ever.
  return { on: true, words: best === streaksOf(group.plays.filter(inFilter(group, chosen)), name).best ? `${run}, a personal best` : run };
}

function Trophies({ number }: { number: number }) {
  return (
    <span className="trophies" role="img" aria-label={count(number, 'season trophy', 'season trophies')}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><use href="#trophy" /></svg>{number > 1 && number}
    </span>
  );
}

function Lanes({ group, chosen, plays }: { group: Group; chosen: Filters; plays: Play[] }) {
  const [whole, setWhole] = useState(false);
  const ranked = useMemo(() => standings(plays), [plays]);
  const trophies = useMemo(() => trophiesWon(group), [group]);
  const most = ranked[0]?.wins || 0;
  const spaces = Math.max(5, most);
  const short = ranked.length > RACE_SHORT + 1; // Don't hide a single player behind a button.
  const visible = whole || !short ? ranked : ranked.slice(0, RACE_SHORT);
  const race = useMoves(new Map(ranked.map(({ name, wins }) => [same(name), wins / spaces])), [ranked, whole]);
  return (
    <>
      <ol ref={race} id="race" className="race">
        {visible.map(({ name, wins, plays: played }) => {
          const trophyCount = trophies.get(same(name))?.length;
          const streak = streakInWords(group, chosen, plays, name);
          return (
            <li key={same(name)} className="lane" data-name={same(name)}>
              <button type="button" onClick={() => showPlayer(name)}>
                <span className="lane-label">
                  <span className="lane-name"><strong>{name}</strong>{trophyCount && <Trophies key={trophyCount} number={trophyCount} />}</span>
                  <span>{`${count(wins, 'win')} in ${count(played, 'game')}`}</span>
                </span>
                {streak && <span className={streak.on ? 'streak on' : 'streak'}>{streak.words}</span>}
                <Track dots={Math.min(spaces, MOST_DOTS)}><Piece name={name} crown={wins && wins === most ? 'on' : ''} style={at(wins / spaces)} /></Track>
              </button>
            </li>
          );
        })}
      </ol>
      <button id="race-more" className="link" type="button" hidden={!short} aria-expanded={whole} onClick={() => setWhole(!whole)}>{whole ? 'Show the top five' : `Show all ${ranked.length} players`}</button>
    </>
  );
}

/** Moves each piece from where it was to its new place, and lets those that got further hop. */
function useMoves(places: Map<string, number>, changes: unknown[]) {
  const race = useRef<HTMLOListElement>(null);
  const last = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const lanes = [...race.current!.children].map(lane => {
      const place = places.get((lane as HTMLElement).dataset.name!)!;
      return { lane, piece: lane.querySelector<SVGElement>('.piece')!, place, before: last.current.get((lane as HTMLElement).dataset.name!) ?? place };
    });
    for (const { lane, piece, before } of lanes) {
      lane.classList.remove('moved');
      piece.style.transition = 'none';
      piece.style.setProperty('--at', String(before));
    }
    race.current!.getBoundingClientRect(); // Draw the old places first, then move.
    for (const { lane, piece, place, before } of lanes) {
      piece.style.transition = '';
      piece.style.setProperty('--at', String(place));
      if (place > before) lane.classList.add('moved');
    }
    last.current = places;
  }, changes);
  return race;
}

// ---------- What's played ----------

function tallyInWords(group: Group, chosen: Filters, plays: Play[]): string {
  const season = chosen.period === 'season' && seasonInView(group, chosen);
  return whatsPlayed(group, chosen, plays) + (season ? ` This season ends ${shortDay(season.end, 'long')}.` : '');
}

function whatsPlayed(group: Group, chosen: Filters, plays: Play[]): string {
  if (!group.plays.length) return watching(group) ? 'Nobody’s on the board yet.' : 'Nobody’s on the board yet. Log your first game and the race is on.';
  if (!plays.length) return chosen.period === 'season' && !filterInWords(chosen) ? 'No games this season yet. The next win takes the lead.' : 'No games in this stretch.';
  const [top] = gamesPlayed(plays);
  if (top.plays === 1 || chosen.game) return `${count(plays.length, 'game')} played so far.`;
  return `${count(plays.length, 'game')} played. ${top.name} hits the table most, ${count(top.plays, 'time')} so far.`;
}
