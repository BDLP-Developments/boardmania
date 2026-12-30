import { catchUp, isOpen, onGroupChange, page, playerCalled, regulars, saveToGroup, theGroup, theGroupId, useGroup } from '../group.ts';
import { Chip, onSubmit, Problem, TaskButton, Tile } from '../parts/form.tsx';
import { Die, Piece } from '../parts/pieces.tsx';
import { Popup } from '../parts/Popup.tsx';
import { busy, closePopup, focusOn, isOnScreen, problemIn, release, setProblem, showScreen, type Screen } from '../popups.ts';
import { eveningEnd, gamesOf, ownedGames, same } from '../stats.ts';
import type { Group } from '../types.ts';
import { startLog, tonight } from './Log.tsx';
import { followNames, lastPlay, rememberTable, savedTable, table } from './table.ts';
import { TimeThisGame } from './RoundTable.tsx';
import { onNoVote, pollVote, showVote, tonightsVote, VoteForm, VoteResult, VoteWait } from './Vote.tsx';

const show = (screen: string, title: string, again: () => void, more?: Partial<Screen>) => showScreen({ popup: 'picker', screen, title, show: again, ...more });

const TITLES = { here: 'here-title', games: 'picker-title', 'vote-form': 'vote-form-title', 'vote-wait': 'vote-wait-title', 'vote-result': 'vote-result-title', picked: 'picked-game', 'first-here': 'first-here-title', first: 'first-player' };

export function Picker() {
  return (
    <Popup id="picker" labelledBy={TITLES}>
      {screen => {
        switch (screen) {
          case 'here': return <WhosHere />;
          case 'games': return <GamesToPick />;
          case 'vote-form': return <VoteForm />;
          case 'vote-wait': return <VoteWait />;
          case 'vote-result': return <VoteResult onAgain={startPicking} onFirst={rollForPlayer} />;
          case 'first-here': return <FirstWhosHere />;
          case 'first': return <FirstPlayer />;
          default: return <Picked />;
        }
      }}
    </Popup>
  );
}

export function openPicker() {
  const saved = savedTable();
  followNames(saved.games, saved.known);
  table.set({
    broughtBy: saved.here,
    // What they said last counts until another game is logged. Then its players are the ones who are here.
    here: (saved.here.length && saved.last === lastPlay() ? saved.here : tonight()).filter(playerCalled),
    picked: '',
    first: '',
    firstIn: '',
    typed: '',
  });
  setProblem('picker-error');
  if (!tonightsVote(theGroup())) {
    startPicking();
    catchUp(); // A friend may have changed the games, or started a vote.
    return;
  }
  showVote();
  pollVote(); // What's here may be a few seconds old.
}

function startPicking() {
  if (regulars().length) askWhosHere();
  else showGamesToPick(); // There's nobody to tick yet.
}
onNoVote(startPicking);

// A friend may have renamed a game or taken it off the list while they were choosing.
onGroupChange(() => {
  const { games, known } = table.get();
  if (isOnScreen('picker')) followNames(games, known);
});

// ---------- Who's here ----------

const askWhosHere = () => show('here', 'here-title', askWhosHere);

/** Ticks the games of whoever came and unticks those of whoever left. The rest stays as they had it. */
function bringGames() {
  const { here, broughtBy, games, known } = table.get();
  const gamesFrom = (people: string[]) => [...new Set(people.flatMap(name => ownedGames(theGroup(), name)))];
  const has = (some: string[], game: string) => some.some(other => same(other) === same(game));
  // A game that was added since is new, whoever owns it.
  const before = gamesFrom(broughtBy).filter(game => !known || known.some(([name]) => name === game));
  const now = gamesFrom(here);
  const kept = games.filter(game => !has(before, game) || has(now, game));
  table.set({ games: [...kept, ...now.filter(game => !has(before, game) && !has(kept, game))], broughtBy: here });
  rememberTable();
  showGamesToPick();
}

function WhosHere() {
  page.use();
  const { here } = table.use();
  const tick = (name: string, checked: boolean) => {
    const others = table.get().here.filter(other => other !== same(name));
    table.set({ here: checked ? [...others, same(name)] : others });
  };
  const skip = () => {
    table.set({ here: [] });
    showGamesToPick();
  };
  return (
    <form id="here-form" noValidate onSubmit={onSubmit(bringGames)}>
      <h2 id="here-title" tabIndex={-1}>Who’s here?</h2>
      <p>We’ll get their games on the table.</p>
      <div id="here-tiles" className="tiles" data-kept role="group" aria-labelledby="here-title">
        {regulars().map(name => <Tile key={same(name)} name={name} checked={here.includes(same(name))} onChange={checked => tick(name, checked)}><Piece name={name} /></Tile>)}
      </div>
      <div className="actions"><button className="button" type="submit">See the games</button><button id="here-skip" className="link" type="button" onClick={skip}>Skip</button></div>
    </form>
  );
}

// ---------- The games ----------

function showGamesToPick() {
  release('picker/vote');
  show('games', 'picker-title', showGamesToPick);
}

/** Every game on the list, and then the ones they typed. */
function gamesToPick(group: Group, onTable: string[]): string[] {
  const games = new Map<string, string>();
  for (const game of [...gamesOf(group).map(({ name }) => name), ...onTable]) if (!games.has(same(game))) games.set(same(game), game);
  return [...games.values()];
}

const isOnTable = (game: string) => table.get().games.some(other => same(other) === same(game));

function addToTable(): boolean {
  const { typed: box, games } = table.get();
  const typed = box.trim();
  table.set({ typed: '' });
  if (!typed) return false;
  const known = gamesOf(theGroup()).find(({ name }) => same(name) === same(typed))?.name || typed;
  if (!isOnTable(known)) table.set({ games: [...games, known] });
  rememberTable();
  setProblem('picker-error');
  return true;
}

const showPicked = () => show('picked', 'picked-game', showPicked);

function rollForGame() {
  addToTable();
  const { games, picked } = table.get();
  if (games.length < 2) return setProblem('picker-error', 'Pick at least two games to choose from.');
  const choices = games.filter(game => game !== picked); // Rolling again always gives another game.
  table.set({ picked: choices[Math.floor(Math.random() * choices.length)] });
  showPicked();
}

async function startVote() {
  const id = theGroupId();
  addToTable();
  const { games } = table.get();
  if (games.length < 2) throw new Error('Pick at least two games to vote on.');
  try {
    await saveToGroup('POST start-vote', { games, ends: eveningEnd().toISOString() });
  } catch (error) {
    await catchUp(); // A friend may have been quicker, or only the reply got lost.
    const vote = isOpen(id) && page.get().group?.vote;
    if (!vote || vote.winner !== null) throw error;
  }
  if (isOpen(id) && page.get().group && isOnScreen('picker', 'games')) showVote();
}

function GamesToPick() {
  const group = useGroup();
  const { here, games, typed } = table.use();
  const tick = (game: string) => {
    const on = table.get().games;
    table.set({ games: isOnTable(game) ? on.filter(other => same(other) !== same(game)) : [...on, game] });
    rememberTable();
    setProblem('picker-error');
  };
  const words = here.some(name => ownedGames(group, name).length) ? 'These are the games you own between you. Tap to add or take off any.'
    : here.length ? 'We don’t know who owns which games yet. Tap the ones you have with you.'
      : 'Tap the games you have with you and let the die choose.';
  return (
    <form id="picker-form" noValidate onSubmit={onSubmit(rollForGame)}>
      <h2 id="picker-title" tabIndex={-1}>Can’t decide?</h2>
      <p id="picker-words">{words}</p>
      <div id="picker-chips" className="chips" data-kept role="group" aria-labelledby="picker-title">
        {gamesToPick(group, games).map(game => <Chip key={same(game)} name={game} pressed={isOnTable(game)} onClick={() => tick(game)} />)}
      </div>
      <label htmlFor="picker-game">Another game</label>
      <div className="add-row">
        <input
          id="picker-game"
          maxLength={80}
          autoComplete="off"
          enterKeyHint="done"
          aria-describedby="picker-error"
          value={typed}
          onChange={event => table.set({ typed: event.target.value })}
          onKeyDown={event => { if (event.key === 'Enter' && addToTable()) event.preventDefault(); }}
        />
        <button id="picker-add" className="button quiet" type="button" onClick={() => { addToTable(); focusOn('picker-game'); }}>Add</button>
      </div>
      <Problem id="picker-error" />
      <div className="actions">
        <button className="button" type="submit">Roll the die</button>
        <TaskButton id="picker-vote" task="picker/vote" className="button second edits" onClick={() => busy('picker/vote', startVote, problemIn('picker-error'))}>Let everyone vote</TaskButton>
        {regulars().length >= 2 && <button id="picker-first" className="link" type="button" onClick={() => rollForPlayer()}>Who goes first?</button>}
      </div>
    </form>
  );
}

function Picked() {
  useGroup();
  const { picked, here, first } = table.use();
  return (
    <div id="picked" className="picked">
      <div id="picked-die"><Die rolling /></div>
      <p>You’re playing</p>
      <h2 id="picked-game" tabIndex={-1} aria-live="polite">{picked}</h2>
      <div className="actions">
        <button id="picked-play" className="button edits" type="button" onClick={() => { closePopup('picker'); startLog(picked, here); }}>Log this game</button>
        <TimeThisGame game={picked} people={here} first={first} />
        {regulars().length >= 2 && <button id="picked-first" className="link" type="button" onClick={() => rollForPlayer(picked)}>Who goes first?</button>}
        <button id="picked-again" className="link" type="button" onClick={rollForGame}>Roll again</button>
      </div>
    </div>
  );
}

// ---------- Who goes first ----------

const peopleHere = () => table.get().here.map(playerCalled).filter(Boolean);
const showFirst = () => show('first', 'first-player', showFirst);

function askWhoPlaysFirst() {
  setProblem('first-here-error');
  show('first-here', 'first-here-title', askWhoPlaysFirst);
}

/** `game` is the one they're about to play, if they know it already. */
function rollForPlayer(game = '') {
  table.set({ firstIn: game });
  const people = peopleHere();
  if (people.length < 2) {
    if (regulars().length < 2) return;
    return askWhoPlaysFirst();
  }
  table.set({ first: people[Math.floor(Math.random() * people.length)] });
  showFirst();
}

function confirmFirstPlayers() {
  if (peopleHere().length < 2) return setProblem('first-here-error', 'Pick at least two people to roll for.');
  rollForPlayer(table.get().firstIn);
}

function FirstWhosHere() {
  page.use();
  const { here } = table.use();
  const tick = (name: string, checked: boolean) => {
    const others = table.get().here.filter(other => other !== same(name));
    table.set({ here: checked ? [...others, same(name)] : others });
    setProblem('first-here-error');
  };
  return (
    <form id="first-here-form" noValidate onSubmit={onSubmit(confirmFirstPlayers)}>
      <h2 id="first-here-title" tabIndex={-1}>Who’s here?</h2>
      <p>Pick who’s playing and the die will choose who goes first.</p>
      <div id="first-here-tiles" className="tiles" data-kept role="group" aria-labelledby="first-here-title">
        {regulars().map(name => <Tile key={same(name)} name={name} checked={here.includes(same(name))} onChange={checked => tick(name, checked)}><Piece name={name} /></Tile>)}
      </div>
      <Problem id="first-here-error" />
      <div className="actions"><button className="button" type="submit">Roll the die</button></div>
    </form>
  );
}

function FirstPlayer() {
  const { first, firstIn, here } = table.use();
  return (
    <div id="first" className="picked">
      <div id="first-die"><Die rolling /></div>
      <p>Goes first</p>
      <div className="picked-piece"><Piece name={first} /></div>
      <h2 id="first-player" tabIndex={-1} aria-live="polite">{first}</h2>
      <div className="actions">
        <button id="first-again" className="button" type="button" onClick={() => rollForPlayer(firstIn)}>Roll again</button>
        {firstIn && <TimeThisGame game={firstIn} people={here} first={first} />}
      </div>
    </div>
  );
}
