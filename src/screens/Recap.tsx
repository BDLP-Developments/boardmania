import { useEffect } from 'react';
import { createStore } from '../store.ts';
import { filterInWords, filters, periodsOf, playsInView, tonightsPlays, viewInWords, type Filters } from '../filters.ts';
import { theGroup, useGroup } from '../group.ts';
import { PeriodOptions } from '../parts/PeriodOptions.tsx';
import { Die, lookOf, Piece } from '../parts/pieces.tsx';
import { Popup } from '../parts/Popup.tsx';
import { showScreen } from '../popups.ts';
import { recapPicture, type RecapCard } from '../recapPicture.ts';
import { eveningAt, nightAwards, recapAwards } from '../stats.ts';
import { toast } from '../toast.ts';
import type { Group } from '../types.ts';
import { count, isBest, summary } from '../words.ts';

/** Tonight, or else the same period as the race's, so changing one of those changes the other. */
const recap = createStore({ tonight: false });

/** Opens on tonight if they've played, unless it's about something else. */
export function openRecap(tonight = tonightsPlays(theGroup()).length > 0) {
  recap.set({ tonight });
  showScreen({ popup: 'recap', title: 'recap-title', show: () => openRecap() });
}

function contents(group: Group, chosen: Filters, tonight: boolean) {
  const plays = tonight ? tonightsPlays(group) : playsInView(group, chosen);
  const nights = new Set(plays.map(({ date }) => date)).size;
  const games = count(plays.length, 'game');
  return {
    plays,
    count: tonight ? (plays.length ? `${games} played` : 'No games tonight yet.') : plays.length ? `${games} over ${count(nights, 'game night')}` : 'No games in this stretch.',
    // With one game picked, it's no news which one was played most.
    awards: tonight ? nightAwards(group, plays, summary) : recapAwards(group, plays).filter(({ title }) => title !== 'Most played' || !chosen.game),
  };
}

/** Leaves out the group's link, because that would let whoever reads the recap change the games. */
function recapInWords(): string {
  const group = theGroup();
  const { tonight } = recap.get();
  const { count: howMany, awards } = contents(group, filters.get(), tonight);
  return [`${group.name}: ${tonight ? 'Tonight' : viewInWords(group, filters.get())}`, howMany, '', ...awards.map(({ emoji, title, headline, words }) => `${emoji} ${title}: ${headline}. ${words}`)].join('\n');
}

/** What the picture shows. A picture is kept, so the date it's about is written out rather than "Tonight". */
function cardOf(group: Group, chosen: Filters, tonight: boolean): RecapCard {
  const { count: howMany, awards } = contents(group, chosen, tonight);
  const evening = new Date(`${eveningAt()}T12:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  return {
    name: group.name,
    when: tonight ? `Game night, ${evening}` : viewInWords(group, chosen),
    count: howMany,
    awards: awards.map(award => ({
      ...award,
      best: isBest(award),
      pieces: award.who.map(name => ({ look: lookOf(group, name), initial: ([...name][0] || '').toUpperCase() })),
    })),
  };
}

/** The latest recap as a picture, made ahead, because a browser only shares right after the tap. */
let picture: File | null = null;

async function shareRecap() {
  const text = recapInWords();
  // Only the picture: some apps drop the text when there's both.
  const files = picture ? [picture] : [];
  if (files.length && navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files });
      return;
    } catch (error) {
      if ((error as Error).name === 'AbortError') return; // They closed the share sheet.
    }
  }
  if ('share' in navigator) {
    try {
      await navigator.share({ text });
      return;
    } catch (error) {
      if ((error as Error).name === 'AbortError') return; // They closed the share sheet.
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    toast('Recap copied. Paste it to your friends!');
  } catch {
    toast('Couldn’t copy it. Try a screenshot instead.');
  }
}

export function Recap() {
  return <Popup id="recap" className="card recap" labelledBy="recap-title"><RecapPage /></Popup>;
}

function RecapPage() {
  const group = useGroup();
  const chosen = filters.use();
  const { tonight } = recap.use();
  const { plays, count: howMany, awards } = contents(group, chosen, tonight);
  const card = JSON.stringify(cardOf(group, chosen, tonight));
  useEffect(() => {
    let current = true;
    picture = null;
    if (plays.length) {
      recapPicture(JSON.parse(card)).then(
        file => { if (current) picture = file; },
        () => {}, // Then it shares the text.
      );
    }
    return () => { current = false; };
  }, [card]); // What's in it says whether there are games, too.
  const pick = (value: string) => {
    recap.set({ tonight: value === 'tonight' }); // The race doesn't go by the evening.
    if (value !== 'tonight') filters.set({ period: value });
  };
  return (
    <>
      <h2 id="recap-title" tabIndex={-1}>{`${group.name} recap`}</h2>
      <select id="recap-period" aria-label="Recap of" value={tonight ? 'tonight' : chosen.period} onChange={event => pick(event.target.value)}>
        <option value="tonight">tonight</option>
        <PeriodOptions {...periodsOf(group)} />
      </select>
      <div id="recap-dates" className="custom-period" hidden={tonight || chosen.period !== 'custom'}>
        <label>From <input id="recap-from" type="date" value={chosen.from} onChange={event => filters.set({ from: event.target.value })} /></label>
        <label>To <input id="recap-to" type="date" value={chosen.to} onChange={event => filters.set({ to: event.target.value })} /></label>
      </div>
      <p id="recap-count" aria-live="polite">{howMany + (filterInWords(chosen) && !tonight ? ` (${filterInWords(chosen)} only)` : '')}</p>
      <ul id="recap-awards" className="awards">
        {awards.map(award => (
          <li key={award.title} className={isBest(award) ? 'top' : undefined}>
            <span className="award-pieces">{award.who.length ? award.who.map(name => <Piece key={name} name={name} crown={isBest(award) ? 'on' : ''} />) : <Die />}</span>
            <div><small>{award.title}</small><strong>{award.headline}</strong><p>{award.words}</p></div>
          </li>
        ))}
      </ul>
      <div className="actions" hidden={!plays.length}><button id="recap-share" className="button" type="button" onClick={shareRecap}>{'share' in navigator ? 'Share it' : 'Copy it'}</button></div>
    </>
  );
}
