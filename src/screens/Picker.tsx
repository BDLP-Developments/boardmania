import { catchUp, isOpen, onGroupChange, page, playerCalled, regulars, saveToGroup, theGroup, theGroupId, useGroup } from '../group.ts';
import { Chip, onSubmit, Problem, TaskButton, Tile } from '../parts/form.tsx';
import { Die, Piece } from '../parts/pieces.tsx';
import { Popup } from '../parts/Popup.tsx';
import { busy, closePopup, focusOn, isOnScreen, problemIn, release, setProblem, showScreen, type Screen } from '../popups.ts';
import { eveningEnd, gamesOf, ownedGames, same } from '../stats.ts';
import type { Group } from '../types.ts';
import { startLog, tonight } from './Log.tsx';
import { followNames, lastPlay, rememberTable, savedTable, table } from './table.ts';
import { onNoVote, pollVote, showVote, tonightsVote, VoteForm, VoteResult, VoteWait } from './Vote.tsx';

const show = (screen: string, title: string, again: () => void, more?: Partial<Screen>) => showScreen({ popup: 'picker', screen, title, show: again, ...more });

const TITLES = { here: 'here-title', games: 'picker-title', 'vote-form': 'vote-form-title', 'vote-wait': 'vote-wait-title', 'vote-result': 'vote-result-title', picked: 'picked-game' };

export function Picker() {
  return (
    <Popup id="picker" labelledBy={TITLES}>
      {screen => {
        switch (screen) {
          case 'here': return <WhosHere />;
          case 'games': return <GamesToPick />;
          case 'vote-form': return <VoteForm />;
          case 'vote-wait': return <VoteWait />;
          case 'vote-result': return <VoteResult onAgain={startPicking} />;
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

function rollForGame() {
  addToTable();
  const { games, picked } = table.get();
  if (games.length < 2) return setProblem('picker-error', 'Pick at least two games to choose from.');
  const choices = games.filter(game => game !== picked); // Rolling again always gives another game.
  table.set({ picked: choices[Math.floor(Math.random() * choices.length)] });
  show('picked', 'picked-game', rollForGame);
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
    : here.length ? 'Nobody here has a game to their name yet, so tap the ones you have with you.'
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
      </div>
    </form>
  );
}

function Picked() {
  const { picked, here } = table.use();
  return (
    <div id="picked" className="picked">
      <div id="picked-die"><Die rolling /></div>
      <p>You’re playing</p>
      <h2 id="picked-game" tabIndex={-1} aria-live="polite">{picked}</h2>
      <div className="actions">
        <button id="picked-play" className="button edits" type="button" onClick={() => { closePopup('picker'); startLog(picked, here); }}>Log this game</button>
        <button id="picked-again" className="link" type="button" onClick={rollForGame}>Roll again</button>
      </div>
    </div>
  );
}
