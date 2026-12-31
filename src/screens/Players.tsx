import { Fragment, useState } from 'react';
import { filters, trophiesWon } from '../filters.ts';
import { renameAtTable } from '../gameTimer.ts';
import { addressOf, catchUp, isOpen, onGroupChange, openGroup, page, playerCalled, rememberMe, request, saveToGroup, showGroup, signature, theGroup, theGroupId, useGroup, watching } from '../group.ts';
import { Progress, Web, type ProgressKind } from '../parts/charts.tsx';
import { Chip, onSubmit, Problem, TaskButton } from '../parts/form.tsx';
import { at, COLOR_NAMES, DrawnPiece, lookOf, Piece, SHAPE_NAMES, Track } from '../parts/pieces.tsx';
import { InfoButton, InfoNote, useInfo } from '../parts/Info.tsx';
import { Popup } from '../parts/Popup.tsx';
import { busy, closePopup, dialogOf, drawNow, focusOn, isOnScreen, problemIn, release, setProblem, setRules, showScreen, type Screen } from '../popups.ts';
import { averagePlace, gamesPlayed, lowestWins, nemesesOf, ownedGames, perTurn, playersOf, resultsIn, same, titlesOf, turnsOf, winsByTag, type Player } from '../stats.ts';
import { createStore } from '../store.ts';
import { toast } from '../toast.ts';
import type { Group, Look } from '../types.ts';
import { count, list, namesIn } from '../words.ts';
import { showDuel } from './Rivals.tsx';
import { showTurnTimes } from './TurnTimes.tsx';

interface Players {
  /** Who they want to add. */
  adding: string;
  /** The player whose page is open, as they were when it opened. */
  player: Player;
  /** The group as it was when that player was last in it. A friend may give them another name meanwhile. */
  seen: Group | null;
  /** The new name in the form to edit them. It waits there while they choose a piece. */
  name: string;
  /** The color and shape they're choosing. */
  look: Look;
  /** The name they may be the same person as. */
  twin: string;
}

const players = createStore<Players>({ adding: '', player: { name: '', plays: 0, wins: 0 }, seen: null, name: '', look: { color: 0, shape: 0 }, twin: '' });

const findPlayer = (group: Group, name: string) => playersOf(group).find(player => same(player.name) === same(name));

onGroupChange(() => { if (findPlayer(theGroup(), players.get().player.name)) players.set({ seen: theGroup() }); });

setRules('players', {
  unsaved: () => isOnScreen('players', 'piece') && players.get().name !== players.get().player.name, // It waits behind the piece.
});

const show = (screen: string, title: string, again: () => void, more?: Partial<Screen>) => showScreen({ popup: 'players', screen, title, show: again, ...more });

export function Players() {
  return (
    <Popup id="players" labelledBy={{ all: 'players-title', page: 'player-name-title', piece: 'piece-title', edit: 'player-title', merge: 'merge-title' }} onClosed={focusOnRace}>
      {screen => {
        switch (screen) {
          case 'all': return <AllPlayers />;
          case 'page': return <PlayerPage />;
          case 'piece': return <ChoosePiece />;
          case 'edit': return <EditPlayer />;
          default: return <Merge />;
        }
      }}
    </Popup>
  );
}

/** A new name redraws the race, so the button that opened this may be gone. Then go to the new one. */
function focusOnRace() {
  const { activeElement: focused } = document;
  if (!page.get().group || (focused !== document.body && !dialogOf('players').contains(focused))) return;
  const lane = [...document.querySelectorAll<HTMLElement>('#race .lane button')].find(button => button.querySelector('strong')!.textContent === players.get().player.name);
  (lane || document.getElementById('open-players')!).focus({ preventScroll: true });
}

// ---------- The list ----------

export function showPlayers() {
  players.set({ adding: '' });
  setProblem('players-error');
  release('players/add');
  show('all', 'players-title', showPlayers, { first: true });
}

/** Puts people on the list before they've played, so they're ready to pick when they do. */
async function addPeople() {
  const id = theGroupId();
  const { adding } = players.get();
  const typed = namesIn(adding);
  if (!typed.length) return focusOn('add-person-name');
  setProblem('players-error');
  const names = [...new Map(typed.map(name => [same(name), name])).values()].filter(name => !playerCalled(name));
  if (!names.length) {
    const known = [...new Set(typed.map(playerCalled))];
    if (known.length === 1) showPlayer(known[0]);
    else players.set({ adding: '' });
    return toast(`You already have ${list(known)}.`);
  }
  // Ready for the next one straight away. iPhones only keep the keyboard open during the tap.
  drawNow(() => players.set({ adding: '' }));
  focusOn('add-person-name');
  try {
    await saveToGroup('POST add-players', { names });
  } catch (error) {
    if (!players.get().adding) players.set({ adding });
    throw error;
  }
  if (!isOpen(id) || !page.get().group) return;
  toast(`${list(names)} ${names.length === 1 ? 'is' : 'are'} on the list.`);
}

function AllPlayers() {
  const group = useGroup();
  const { adding } = players.use();
  const everyone = playersOf(group).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div id="players-all">
      <h2 id="players-title" tabIndex={-1}>Players</h2>
      <p id="players-hint">{everyone.length ? 'Tap someone to see how they do.' : 'Nobody here yet.'}</p>
      <ul id="player-list" className="player-list">
        {everyone.map(({ name, plays }) => (
          <li key={same(name)}>
            <button type="button" onClick={() => showPlayer(name)}><Piece name={name} /><strong>{name}</strong><span>{plays ? count(plays, 'game') : 'No games yet'}</span></button>
          </li>
        ))}
      </ul>
      <form id="add-person-form" className="save-bar edits" noValidate onSubmit={onSubmit(() => busy('players/add', addPeople, problemIn('players-error')))}>
        <label htmlFor="add-person-name">Someone new?</label>
        <div className="add-row">
          <input id="add-person-name" maxLength={200} autoComplete="off" enterKeyHint="done" placeholder="Their name" aria-describedby="players-error" value={adding} onChange={event => players.set({ adding: event.target.value })} />
          <TaskButton id="add-person" task="players/add" className="button quiet">Add</TaskButton>
        </div>
        <Problem id="players-error" />
      </form>
    </div>
  );
}

// ---------- A player's page ----------

export function showPlayer(name: string) {
  const player = findPlayer(theGroup(), name);
  if (!player) return showPlayers(); // A friend gave them another name, or took them off.
  players.set({ player, seen: theGroup() });
  setProblem('player-page-error');
  release('players/remove');
  show('page', 'player-name-title', () => showPlayer(players.get().player.name));
}

/** Only for someone who hasn't played: the others are on the list because of their games. */
async function removePerson() {
  const id = theGroupId();
  const { name } = players.get().player;
  await saveToGroup('POST remove-player', { name });
  if (!isOpen(id) || !page.get().group) return;
  const stays = playerCalled(name); // A friend was quicker.
  if (isOnScreen('players', 'page') && players.get().player.name === name) showPlayer(name);
  toast(stays ? `${name} just played, so they stay.` : `${name} is off the list.`);
}

const some = (games: string[]) => list(games.length > 4 ? [...games.slice(0, 3), `${games.length - 3} more`] : games);

function PlayerPage() {
  const { player: opened, seen } = players.use();
  const { tag, game } = filters.use();
  const group = seen!;
  const { name, plays, wins } = findPlayer(group, opened.name) ?? opened;
  const seasons = trophiesWon(group).get(same(name)) || [];
  const titles = titlesOf(group.plays, name);
  // Taking them off the list clears this too, so say it where they can.
  const owned = plays ? [] : ownedGames(group, name);
  const { plays: placed, average } = averagePlace(group.plays, name);
  return (
    <div id="player-page">
      <div className="player-head">
        <button id="player-piece" type="button" aria-label="Edit this player" disabled={watching(group)} onClick={editPlayer}><Piece name={name} /></button>
        <div>
          <h2 id="player-name-title" tabIndex={-1}>{name}</h2>
          {/* The race may be showing less, such as one month or one type of game. */}
          <p id="player-wins">{plays ? `${count(wins, 'win')} in ${count(plays, 'game')}, all time${game ? ' and every game' : tag ? ' and every type' : ''}` : 'No games yet.'}</p>
          <p id="player-average" hidden={!placed}>{`Average place ${average.toFixed(1)}, from ${count(placed, 'game')}`}</p>
        </div>
      </div>
      <p id="player-seasons" className="player-titles" hidden={!seasons.length}>{`Won the season: ${list(seasons)}`}</p>
      <p id="player-titles" className="player-titles" hidden={!titles.length}>{`Champion of ${some(titles)}`}</p>
      <NemesisLine group={group} name={name} />
      <p id="player-owns" hidden={!owned.length}>{`Owns ${some(owned)}.${watching(group) ? '' : ' Taking them off the list clears that too.'}`}</p>
      {plays > 0 && <WinsByType group={group} name={name} />}
      {plays > 0 && <GettingBetter group={group} name={name} />}
      <AverageTurns group={group} name={name} />
      <Problem id="player-page-error" />
      <div className="actions">
        <button id="player-edit" className="link edits" type="button" onClick={editPlayer}>Edit</button>
        {plays === 0 && <TaskButton id="player-remove" task="players/remove" className="link edits" onClick={() => busy('players/remove', removePerson, problemIn('player-page-error'))}>Take them off the list</TaskButton>}
      </div>
    </div>
  );
}

/** Who beats them the most. Tapping a name compares the two in Rivals. */
function NemesisLine({ group, name }: { group: Group; name: string }) {
  const nemeses = nemesesOf(group.plays, name);
  if (!nemeses.length) return null;
  const several = nemeses.length > 1;
  const last = nemeses.length - 1;
  const compare = (nemesis: string) => {
    closePopup('players');
    showDuel(nemesis, name);
  };
  return (
    <p id="player-nemesis" className={`player-titles nemesis${several ? ' several' : ''}`}>
      <span>{several ? 'Nemeses: ' : 'Nemesis: '}</span>
      {nemeses.map((nemesis, index) => (
        <Fragment key={same(nemesis.name)}>
          {/* The comma is in the button, so it stays with a name that takes a whole line. */}
          <button type="button" onClick={() => compare(nemesis.name)}><span className="nemesis-name">{nemesis.name}</span>{(last !== 1 || index === last) && <span aria-hidden="true">,</span>}</button>
          <span>{index === last ? several ? ' who each ' : ' who ' : index === last - 1 ? ' and ' : ' '}</span>
        </Fragment>
      ))}
      <span className="nemesis-score">{`${several ? 'lead' : 'leads'} ${nemeses[0].wins.join('–')}`}</span>
    </p>
  );
}

const WEB_SPOKES = 8;

function WinsByType({ group, name }: { group: Group; name: string }) {
  const info = useInfo('web-rule');
  const all = winsByTag(group, name);
  const types = all.slice(0, WEB_SPOKES).sort((a, b) => a.tag.localeCompare(b.tag));
  if (!types.length) {
    return <div id="web"><p className="web-hint">{watching(group) ? 'Nobody has said what type each game is, so there’s nothing to compare yet.' : `Say what type each game is, under Game Inventory, to see what ${name} is good at.`}</p></div>;
  }
  const more = all.length > WEB_SPOKES;
  return (
    <>
      <div className="info-head web-head">
        <h3 id="web-title">Wins by type of game</h3>
        {more && <InfoButton info={info} label="About wins by type of game" />}
      </div>
      {more && <InfoNote info={info}>{`These are the ${WEB_SPOKES} types ${name} plays most.`}</InfoNote>}
      <div id="web">
        {/* Two are too few for a web, so then each type gets a strip of the board. */}
        {types.length < 3 ? types.map(({ tag, plays, wins }) => (
          <div key={tag} className="type-row">
            <span className="lane-label"><strong>{tag}</strong><span>{`won ${wins} of ${plays}`}</span></span>
            <Track dots={4}><Piece name={name} style={at(wins / plays)} /></Track>
          </div>
        )) : <Web types={types} color={lookOf(group, name).color} />}
      </div>
    </>
  );
}

const PROGRESS_PLAYS = 12;
const progress = createStore<{ by: ProgressKind }>({ by: 'place' }); // Stays the same for the next player.

function GettingBetter({ group, name }: { group: Group; name: string }) {
  const games = gamesPlayed(group.plays.filter(play => play.players.some(other => same(other) === same(name)))).map(({ name: game }) => game);
  const first = () => games.find(game => resultsIn(group.plays, name, game).length) || games[0]; // Opens on a game with a line to show.
  const [chosen, choose] = useState(first);
  const game = games.includes(chosen) ? chosen : first(); // A friend may have removed or renamed it.
  const { by } = progress.use();
  const results = resultsIn(group.plays, name, game);
  const kinds = (['place', 'score'] as const).filter(kind => results.some(result => result[kind] !== null));
  const kind = kinds.includes(by) ? by : kinds[0];
  const shown = results.filter(result => result[kind] !== null).slice(-PROGRESS_PLAYS);
  return (
    <section id="progress">
      <h3>Getting better?</h3>
      <div className="progress-choices">
        <select id="progress-game" aria-label="Game" value={game} onChange={event => choose(event.target.value)}>
          {games.map(other => <option key={other} value={other}>{other}</option>)}
        </select>
        <select id="progress-by" aria-label="Show" hidden={kinds.length < 2} value={kind ?? by} onChange={event => progress.set({ by: event.target.value as ProgressKind })}>
          <option value="place">by place</option>
          <option value="score">by points</option>
        </select>
      </div>
      {shown.length ? (
        // Starts on the latest result again when there's another line to draw.
        <Progress key={JSON.stringify([kind, shown])} results={shown} kind={kind} lowest={kind === 'place' || lowestWins(group, game)} color={lookOf(group, name).color} />
      ) : (
        <p id="progress-note" className="progress-note">{`Nothing to draw for ${game} yet. Add everyone’s scores when you log it.`}</p>
      )}
    </section>
  );
}

/** How long they take per turn in each game. Only there once they've been timed. */
function AverageTurns({ group, name }: { group: Group; name: string }) {
  const games = turnsOf(group.plays, name);
  if (!games.length) return null;
  const compare = (game: string) => {
    closePopup('players');
    showTurnTimes(game);
  };
  return (
    <section id="player-turns">
      <h3 id="player-turns-title">Average turn</h3>
      <ul className="average-turns" aria-labelledby="player-turns-title">
        {games.map(({ game, seconds, turns, rank }) => (
          <li key={same(game)}>
            <button type="button" onClick={() => compare(game)}>
              <strong>{game}</strong>
              <span>{perTurn(seconds)}</span>
              <small>{`${rank}. ${count(turns, 'turn')} timed.`}</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------- Choosing a piece ----------

// A step inside Edit.
function choosePiece() {
  players.set({ look: { ...lookOf(theGroup(), players.get().player.name) } });
  release('players/piece');
  setProblem('piece-error');
  show('piece', 'piece-title', choosePiece);
}

async function savePiece() {
  const { player: { name }, look } = players.get();
  const choosing = () => isOnScreen('players', 'piece');
  try {
    await saveToGroup('PUT piece', { name, ...look });
  } catch (error) {
    await catchUp(); // Show what a friend just changed.
    if (choosing()) focusOn('piece-title');
    throw error;
  }
  if (players.get().player.name === name && choosing()) backToEdit();
}

function ChoosePiece() {
  const group = useGroup();
  const { player: { name }, look } = players.use();
  // Pieces have to stay easy to tell apart, so nobody can take one that's in use.
  const owner = playersOf(group).find(other => {
    const theirs = lookOf(group, other.name);
    return same(other.name) !== same(name) && theirs.color === look.color && theirs.shape === look.shape;
  });
  const pick = (change: Partial<Look>) => {
    players.set({ look: { ...look, ...change } });
    setProblem('piece-error');
  };
  const submit = () => {
    if (!owner) busy('players/piece', savePiece, problemIn('piece-error')); // Enter still submits when the button is gone.
  };
  return (
    <form id="piece-form" noValidate onSubmit={onSubmit(submit)}>
      <h2 id="piece-title" tabIndex={-1}>{`${name}’s piece`}</h2>
      <div id="piece-preview" className="piece-preview" aria-hidden="true"><DrawnPiece look={look} initial={[...name][0].toUpperCase()} /></div>
      <div id="piece-shapes" className={`piece-choices c${look.color}`} role="radiogroup" aria-label="Shape">
        {SHAPE_NAMES.map((words, shape) => (
          <label key={words} className="piece-choice">
            <input type="radio" name="shape" checked={look.shape === shape} aria-label={words} onChange={() => pick({ shape })} />
            <DrawnPiece look={{ color: 0, shape }} />
          </label>
        ))}
      </div>
      <div id="piece-colors" className="piece-choices" role="radiogroup" aria-label="Color">
        {COLOR_NAMES.map((words, color) => (
          <label key={words} className="piece-choice">
            <input type="radio" name="color" checked={look.color === color} aria-label={words} onChange={() => pick({ color })} />
            <span className={`swatch c${color}`} />
          </label>
        ))}
      </div>
      <Problem id="piece-error">{owner && `${owner.name} has that one. Try another color or shape.`}</Problem>
      <div className="actions">{!owner && <TaskButton id="piece-save" task="players/piece">Use this piece</TaskButton>}</div>
    </form>
  );
}

// ---------- Changing a name ----------

function editPlayer() {
  release('players/save');
  setProblem('player-error');
  players.set({ name: players.get().player.name });
  show('edit', 'player-title', backToEdit);
}

/** From a step inside it, keeping a name they typed but haven't saved. */
function backToEdit() {
  const player = findPlayer(theGroup(), players.get().player.name);
  if (!player) return showPlayers(); // A friend gave them another name, or took them off.
  const { name } = players.get();
  players.set({ player });
  editPlayer();
  drawNow(() => players.set({ name })); // Only now, so it still counts as unsaved.
}

function askToMerge(twin: string) {
  players.set({ twin });
  release('players/merge');
  setProblem('merge-error');
  show('merge', 'merge-title', () => askToMerge(twin));
}

async function savePlayer() {
  const { name: typed, player: { name } } = players.get();
  const to = typed.trim();
  if (!to) throw new Error('Enter a name.');
  if (to === name) return showPlayer(name);
  const taken = same(to) !== same(name) && findPlayer(theGroup(), to);
  if (taken) return askToMerge(taken.name);
  await renamePlayer(name, to, false);
}

async function renamePlayer(from: string, to: string, merge: boolean) {
  const id = theGroupId();
  const before = page.get().group;
  const { player } = players.get();
  const wasMe = same(signature()) === same(from);
  const stillOpen = () => players.get().player === player && isOnScreen('players');
  const known = (name: string) => theGroup().plays.some(play => play.players.includes(name)) || playersOf(theGroup()).some(other => other.name === name);
  let data: Group | undefined;
  try {
    data = await request<Group>(`${addressOf(id)}/rename-player`, 'POST', { from, to, merge });
  } catch (error) {
    // The reply may be all that got lost, or a friend was quicker, so look before saying anything.
    const current = await catchUp();
    if (!isOpen(id) || !page.get().group) return;
    if (!current || known(from) || !known(to)) {
      if (stillOpen()) throw error;
      toast(`${from} may not have been changed to ${to}.`);
      return;
    }
  }
  if (!isOpen(id)) return;
  if (wasMe) rememberMe(to);
  renameAtTable(from, to);
  if (!page.get().group) return openGroup(id);
  if (data && page.get().group === before) showGroup(data);
  else if (data) await catchUp(); // Something else changed meanwhile, so this answer may be too old.
  if (stillOpen()) showPlayer(to);
  toast(merge ? `${from} is now part of ${to}.` : `${from} is now ${to}.`);
}

function EditPlayer() {
  const group = useGroup();
  const { player, name } = players.use();
  // Two people in the same game can't be one person, so only offer the others.
  const met = new Set([same(player.name), ...group.plays.filter(play => play.players.some(other => same(other) === same(player.name))).flatMap(play => play.players.map(same))]);
  const others = playersOf(group).filter(other => !met.has(same(other.name))).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <form id="player-form" noValidate onSubmit={onSubmit(() => busy('players/save', savePlayer, problemIn('player-error')))}>
      <h2 id="player-title" tabIndex={-1}>{`Edit ${player.name}`}</h2>
      <button id="player-repiece" className="repiece" type="button" onClick={choosePiece}><span id="player-repiece-now"><Piece name={player.name} /></span><strong>Change piece</strong></button>
      <label htmlFor="player-name">Name</label>
      <input id="player-name" maxLength={40} autoComplete="off" enterKeyHint="done" aria-describedby="player-error" value={name} onChange={event => players.set({ name: event.target.value })} />
      <Problem id="player-error" />
      <div className="actions"><TaskButton id="player-save" task="players/save">Save name</TaskButton></div>
      <div id="twins" className="twins" hidden={!others.length}>
        <h3 id="twins-title">{`Is ${player.name} the same person as…`}</h3>
        <div id="twin-chips" className="chips" role="group" aria-labelledby="twins-title">{others.map(other => <Chip key={other.name} name={other.name} onClick={() => askToMerge(other.name)} />)}</div>
      </div>
    </form>
  );
}

function Merge() {
  const { player: { name, plays }, twin } = players.use();
  return (
    <div id="merge">
      <h2 id="merge-title" tabIndex={-1}>{`Is ${name} really ${twin}?`}</h2>
      <p id="merge-text">{`${plays ? `${name}’s ${count(plays, 'game')}` : `Everything about ${name}`} will move to ${twin}. This can’t be undone.`}</p>
      <Problem id="merge-error" />
      <div className="actions">
        <TaskButton id="merge-yes" task="players/merge" onClick={() => busy('players/merge', () => renamePlayer(name, twin, true), problemIn('merge-error'))}>Yes, same person</TaskButton>
        <button id="merge-no" className="link" type="button" onClick={backToEdit}>No, keep them apart</button>
      </div>
    </div>
  );
}
