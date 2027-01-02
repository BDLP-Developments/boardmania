import type { KeyboardEvent } from 'react';
import { gameCalled } from '../draft.ts';
import { currentFilters, filters } from '../filters.ts';
import { renameGameAtTable } from '../gameTimer.ts';
import { catchUp, isOpen, onGroupChange, page, playerCalled, regulars, saveToGroup, theGroup, theGroupId, useGroup, watching, whoAmI } from '../group.ts';
import { addTyped, MOST_TAGS, onSubmit, OptionPicker, optionsFrom, OWNER_LENGTH, OwnerPicker, Problem, ScoringPicker, TAG_LENGTH, tagOptions, TaskButton, type Options } from '../parts/form.tsx';
import { Die, Piece, Star } from '../parts/pieces.tsx';
import { InfoButton, InfoNote, useInfo } from '../parts/Info.tsx';
import { Popup } from '../parts/Popup.tsx';
import { busy, closePopup, dialogOf, drawNow, focusOn, isOnScreen, markSaved, problemIn, release, setProblem, showScreen, type Screen } from '../popups.ts';
import { averageStars, championsOf, gamesOf, inventoryGames, localDate, lowestWins, ownersOf, ratingsOf, same, standings, tagsInUse, tagsOf, timedGames, type GameEntry } from '../stats.ts';
import { createStore } from '../store.ts';
import { toast } from '../toast.ts';
import { count, dayName, list, onDay, ownedBy } from '../words.ts';
import { askWhoIAm } from './Me.tsx';
import { renameOnTable } from './table.ts';
import { showTurnTimes } from './TurnTimes.tsx';

/** What's filled in so far on the form for a game, a new one or one they're editing. */
interface Form {
  /** Tells this form from the next one. */
  id: object;
  /** The game they're editing, or '' for a new one. */
  game: string;
  before: { tags: string[]; owners: string[]; lowest: boolean };
  name: string;
  tags: Options;
  owners: Options;
  lowest: boolean;
  /** The group's own spelling of a new game, once it was filled in for them. */
  offered: string;
  /** What was sent already. If a reply gets lost, the next try has to say it all again, or take it back. */
  sent: { tags: boolean; lowest: boolean; owners: string[] };
}

interface Games {
  /** The game whose page is open, as it was last on the list. */
  game: GameEntry;
  /** Whether a rating is on its way. */
  savingStars: boolean;
  form: Form;
}

const games = createStore<Games>({ game: { name: '', plays: 0, last: '' }, savingStars: false, form: emptyForm() });

function emptyForm(): Form {
  const none = optionsFrom([], []);
  return { id: {}, game: '', before: { tags: [], owners: [], lowest: false }, name: '', tags: none, owners: none, lowest: false, offered: '', sent: { tags: false, lowest: false, owners: [] } };
}

const findGame = (name: string) => gamesOf(theGroup()).find(game => same(game.name) === same(name));

onGroupChange(() => {
  const game = findGame(games.get().game.name);
  if (game) games.set({ game: { ...game, name: games.get().game.name } });
});

const show = (screen: string, title: string, again: () => void, more?: Partial<Screen>) => showScreen({ popup: 'games', screen, title, show: again, ...more });

export function Games() {
  return (
    <Popup id="games" labelledBy={{ all: 'games-title', page: 'game-title', form: 'game-form-title' }}>
      {screen => (screen === 'all' ? <AllGames /> : screen === 'page' ? <GamePage /> : <GameForm />)}
    </Popup>
  );
}

// ---------- The list ----------

export const showGames = () => show('all', 'games-title', showGames, { first: true });

function AllGames() {
  const group = useGroup();
  const spelled = new Map(standings(group.plays).map(({ name }) => [same(name), name]));
  const all = inventoryGames(group);
  const year = localDate().slice(0, 4);
  const thisYear = new Map<string, number>();
  for (const play of group.plays) {
    if (!play.date.startsWith(year)) continue;
    const key = same(play.game);
    thisYear.set(key, (thisYear.get(key) ?? 0) + 1);
  }
  return (
    <div id="games-all">
      <h2 id="games-title" tabIndex={-1}>Inventory</h2>
      <p id="no-games" hidden={all.length > 0}>No games here yet.</p>
      <ul id="game-list" className="player-list game-list">
        {all.map(({ name, plays }) => {
          const stars = plays ? averageStars(ratingsOf(group, name)) : null;
          const more = [...(stars ? [`★ ${stars.toFixed(1)}`] : []), ...tagsOf(group, name)];
          const owners = ownersOf(group, name);
          const champions = championsOf(group.plays, name).map(champion => spelled.get(same(champion.name))!);
          const label = champions.length ? `Champion: ${list(champions)}.` : undefined;
          return (
            <li key={same(name)}>
              <button type="button" onClick={() => showGame(name)}>
                {champions.length === 1 ? <Piece name={champions[0]} crown="on" label={label} /> : <Die crowned={champions.length > 1} label={label} />}
                <strong>
                  {name}
                  {more.length > 0 && <small>{more.join(', ')}</small>}
                  {owners.length > 0 && <small>{ownedBy(owners)}</small>}
                </strong>
                <span className="year-plays">{count(thisYear.get(same(name)) ?? 0, 'play')}<small> this year</small></span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="save-bar edits">
        <button id="add-game" className="button" type="button" onClick={newGame}>Add a game</button>
      </div>
    </div>
  );
}

// ---------- A game's page ----------

export function showGame(name: string) {
  const game = findGame(name);
  if (!game) return showGames(); // A friend removed it, or the last time it was played.
  games.set({ game });
  setProblem('game-error');
  release('games/remove');
  show('page', 'game-title', () => showGame(games.get().game.name));
}

/** Only for a game nobody has played: the others are on the list because of their plays. */
async function removeGame() {
  const id = theGroupId();
  const { name } = games.get().game;
  await saveToGroup('POST remove-game', { game: name });
  if (!isOpen(id) || !page.get().group) return;
  const played = theGroup().plays.some(play => same(play.game) === same(name)); // A friend was quicker.
  if (isOnScreen('games', 'page') && games.get().game.name === name) showGame(name);
  toast(played ? `${name} was just played, so it stays.` : `${name} is off the list.`);
}

function GamePage() {
  const group = useGroup();
  const { game: { name, plays, last } } = games.use();
  const owners = ownersOf(group, name);
  return (
    <div id="game-page">
      <h2 id="game-title" tabIndex={-1}>{name}</h2>
      <p id="game-plays">{(plays ? `${count(plays, 'play')}. Last played: ${dayName(last)}.` : 'Not played yet.') + (lowestWins(group, name) ? ' The fewest points win.' : '')}</p>
      <p id="game-owners">{owners.length ? `${ownedBy(owners)}.` : ''}</p>
      <p id="game-tags" className="tags">{tagsOf(group, name).map(tag => <span key={tag}>{tag}</span>)}</p>
      <TheChampion game={name} />
      {/* You can't like it before you've tried it. */}
      {plays > 0 && <Stars game={name} />}
      <Problem id="game-error" />
      <div className="actions">
        {timedGames(group.plays).some(game => same(game) === same(name)) && <button id="game-turns" className="button second" type="button" onClick={() => { closePopup('games'); showTurnTimes(name); }}>See the turn times</button>}
        <button id="game-edit" className="link edits" type="button" onClick={editGame}>Edit</button>
        {plays === 0 && <TaskButton id="game-remove" task="games/remove" className="link edits" onClick={() => busy('games/remove', removeGame, problemIn('game-error'))}>Take it off the list</TaskButton>}
      </div>
    </div>
  );
}

function TheChampion({ game }: { game: string }) {
  const info = useInfo('champion-rule');
  const champions = championsOf(useGroup().plays, game).map(champion => ({ ...champion, name: playerCalled(champion.name) }));
  if (!champions.length) return null;
  const names = champions.map(({ name }) => name);
  const [{ since, defended }] = champions;
  const often = ['', ', defended once', ', defended twice'][defended] ?? `, defended ${defended} times`;
  const words = names.length === 1 ? `Since ${onDay(since)}${often}.`
    : champions.every(champion => champion.since === since) ? `Since ${onDay(since)}.`
      : `${champions.map(champion => `${champion.name} since ${onDay(champion.since)}`).join('; ')}.`;
  return (
    <>
      <div id="game-champion" className="champion">
        <span id="champion-pieces">{names.slice(0, 3).map(name => <Piece key={name} name={name} crown="on" />)}</span>
        <div>
          <div className="info-head">
            <h3 id="champion-title">{names.length > 1 ? `${list(names)} share the title` : `${names[0]} is the champion`}</h3>
            <InfoButton info={info} label="About the champion" />
          </div>
          <p id="champion-words">{words}</p>
        </div>
      </div>
      <InfoNote info={info}>The last to win holds the title, and a tie shares it. Solo and team games don’t count.</InfoNote>
    </>
  );
}

const FIVE = [1, 2, 3, 4, 5];

function Stars({ game }: { game: string }) {
  const group = useGroup();
  const { savingStars } = games.use();
  const me = whoAmI();
  const ratings = ratingsOf(group, game);
  const mine = ratings.find(({ name }) => name === me)?.stars || 0;
  const average = averageStars(ratings);
  const rate = (stars: number) => {
    const save = (name: string | null) => { if (name) saveStars(game, name, stars === mine && name === me ? 0 : stars); };
    if (me) save(me);
    else askWhoIAm(save);
  };
  return (
    <div id="game-stars">
      <h3 id="stars-title">{average ? `${average.toFixed(1)} stars from ${count(ratings.length, 'player')}` : watching(group) ? 'Nobody has rated it yet' : 'Did you like it?'}</h3>
      <div id="my-stars" className="my-stars edits" role="group" aria-labelledby="stars-title">
        {FIVE.map(stars => <button key={stars} type="button" disabled={savingStars} aria-label={count(stars, 'star')} aria-pressed={stars === mine} onClick={() => rate(stars)}><Star filled={stars <= mine} /></button>)}
      </div>
      <p id="stars-as" className="stars-as edits">
        <span>{!me ? 'Tap a star to add your rating.' : mine ? `Your rating, ${me}. Tap it again to take it back.` : `Tap to rate it as ${me}.`}</span>{' '}
        <button id="stars-other" type="button" hidden={!me} onClick={() => askWhoIAm(() => {})}>Not you?</button>
      </p>
      <ul id="all-stars" className="all-stars">
        {ratings.map(({ name, stars }) => (
          <li key={same(name)}>
            <Piece name={name} /><strong>{name}</strong>
            <span className="stars" role="img" aria-label={count(stars, 'star')}>{FIVE.map(star => <Star key={star} filled={star <= stars} />)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One at a time, so that two quick taps can't overtake each other. */
async function saveStars(game: string, name: string, stars: number) {
  if (games.get().savingStars) return;
  const id = theGroupId();
  let problem = '';
  setProblem('game-error');
  games.set({ savingStars: true });
  try {
    await saveToGroup('PUT rating', { game, name, stars });
  } catch (error) {
    problem = (error as Error).message;
    await catchUp(); // A friend may have changed their name.
  }
  drawNow(() => games.set({ savingStars: false }));
  if (!page.get().group || !isOpen(id) || games.get().game.name !== game || !isOnScreen('games', 'page')) return; // They went on to something else.
  setProblem('game-error', problem);
  // Saving takes the focus off the stars, so give it back unless it moved on.
  const { activeElement: focused } = document;
  const row = document.getElementById('my-stars');
  if (row && (focused === document.body || focused === dialogOf('games') || row.contains(focused))) (row.children[(stars || 1) - 1] as HTMLElement).focus();
}

// ---------- The form ----------

/** Fills in the form for a game in the group, or an empty one to add a game. `owners` are picked already. */
function fillForm(game = '', owners = ownersOf(theGroup(), game)) {
  const group = theGroup();
  const before = { tags: tagsOf(group, game), owners: ownersOf(group, game), lowest: lowestWins(group, game) };
  // Anyone in the group can own a game, and so can someone who hasn't played yet.
  const names = new Map<string, string>();
  for (const name of [...owners, ...regulars()]) if (!names.has(same(name))) names.set(same(name), name);
  games.set({
    form: {
      ...emptyForm(),
      game,
      before,
      name: game,
      tags: tagOptions(tagsInUse(group, gamesOf(group)), before.tags),
      owners: optionsFrom([...names.values()], owners),
      lowest: before.lowest,
    },
  });
  setProblem('game-form-error');
}

const setForm = (change: Partial<Form>) => games.set({ form: { ...games.get().form, ...change } });

function editGame() {
  release('games/save');
  fillForm(games.get().game.name);
  show('form', 'game-form-title', editGame);
}

function newGame() {
  release('games/save');
  fillForm();
  show('form', 'game-form-title', newGame);
  focusOn('game-name');
}

const isFilling = (form: Form) => games.get().form.id === form.id && isOnScreen('games', 'form');

/** What they filled in, with a type or owner that's still in its box. Throws if something is off. */
function readForm(): Form {
  const { form } = games.get();
  setForm({ tags: addTyped(form.tags, TAG_LENGTH), owners: addTyped(form.owners, OWNER_LENGTH) });
  setProblem('game-form-error');
  if (!form.name.trim()) {
    focusOn('game-name');
    throw new Error('Enter the name of a game.');
  }
  if (games.get().form.tags.chosen.length > MOST_TAGS) throw new Error('A game can have up to 8 types.');
  return games.get().form;
}

/** `another` empties the form for the next one, because a whole shelf may follow. */
async function addGame(another: boolean) {
  const id = theGroupId();
  const form = readForm();
  const name = form.name.trim();
  if (!form.owners.chosen.length) {
    focusOn('owner-name');
    throw new Error('Choose or add at least one owner.');
  }
  const known = gameCalled(theGroup(), name);
  if (known && ownersOf(theGroup(), known).length) throw new Error(`You already have ${known}.`);
  // Under another spelling it would be a second game, without the times they played it. They can still say it is one.
  if (known && same(known) !== same(name) && form.offered !== known) {
    setForm({ name: known, offered: known });
    throw new Error(`Your group calls this ${known}, so that’s the name now. Tap again to add it, or change the name back.`);
  }
  if (another) focusOn('game-name'); // iPhones only keep the keyboard open during the tap.
  try {
    await saveToGroup('POST add-game', { game: name, tags: form.tags.chosen, owners: form.owners.chosen, lowestWins: form.lowest });
  } catch (error) {
    await catchUp(); // The reply may be all that got lost.
    if (!isOpen(id) || !page.get().group) return;
    if (!ownersOf(theGroup(), name).length) throw error;
  }
  if (!isOpen(id) || !page.get().group) return;
  if (isFilling(form)) {
    if (another) {
      const { name: typed, owners } = games.get().form;
      drawNow(() => fillForm('', owners.chosen)); // One shelf often has one owner.
      markSaved('games');
      if (typed.trim() !== name) setForm({ name: typed }); // They may be typing the next one already.
    } else showGames();
  }
  toast(`${name} is on the list.`);
}

async function saveGame() {
  const id = theGroupId();
  const form = readForm();
  const to = form.name.trim();
  const { game: from, before, tags: { chosen: tags }, owners: { chosen: owners }, lowest } = form;
  const taken = same(to) !== same(from) && findGame(to);
  if (taken) throw new Error(`You already have ${taken.name}. Pick another name.`);
  // Only what they changed, so what a friend changed meanwhile stays.
  const add = owners.filter(name => !before.owners.includes(name) || form.sent.owners.includes(name));
  const remove = [...new Set([...before.owners, ...form.sent.owners])].filter(name => !owners.includes(name));
  const sent = {
    tags: form.sent.tags || JSON.stringify(tags) !== JSON.stringify(before.tags),
    lowest: form.sent.lowest || lowest !== before.lowest,
    owners: [...add, ...remove],
  };
  setForm({ sent });
  if (to === from && !sent.tags && !sent.lowest && !sent.owners.length) return showGame(from);
  const known = (name: string) => gamesOf(theGroup()).some(game => game.name === name);
  const filtered = same(filters.get().game) === same(from);
  try {
    await saveToGroup('POST edit-game', { from, to, add, remove, ...(sent.tags ? { tags } : {}), ...(sent.lowest ? { lowestWins: lowest } : {}) });
  } catch (error) {
    // The reply may be all that got lost, or a friend was quicker, so look before saying anything.
    const current = await catchUp();
    if (!isOpen(id) || !page.get().group) return;
    if (!current || known(from) || !known(to)) {
      if (isFilling(form)) throw error;
      toast(`Your changes to ${from} may not have been saved.`);
      return;
    }
  }
  if (!isOpen(id) || !page.get().group) return;
  if (to !== from) {
    // What they had picked by its old name is still picked.
    if (filtered && !filters.get().game) filters.set(currentFilters(theGroup(), { ...filters.get(), game: to }));
    renameOnTable(from, to);
    renameGameAtTable(from, to);
  }
  if (isFilling(form)) showGame(to);
  toast(to === from ? `${to} is up to date.` : `${from} is now ${to}.`);
}

/** On a phone, Done only puts the keyboard away, because there's more to fill in under it. */
function hideKeyboard(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key !== 'Enter' || !matchMedia('(hover: none)').matches) return;
  event.preventDefault();
  event.currentTarget.blur();
}

function GameForm() {
  const { form: { game, name, tags, owners, lowest } } = games.use();
  const save = () => busy('games/save', () => (game ? saveGame() : addGame(false)), problemIn('game-form-error'));
  return (
    <form id="game-form" noValidate onSubmit={onSubmit(save)}>
      <h2 id="game-form-title" tabIndex={-1}>{game ? `Edit ${game}` : 'Add a game'}</h2>
      <label htmlFor="game-name">Name</label>
      <input id="game-name" maxLength={80} autoComplete="off" enterKeyHint="done" aria-describedby="game-form-error" value={name} onChange={event => setForm({ name: event.target.value })} onKeyDown={hideKeyboard} />
      <p id="game-name-hint" className="field-hint" hidden={!game}>A new name changes it everywhere, past games too.</p>
      <OptionPicker id="game-tag-picker" legend="What type of game is it?" box={{ id: 'game-tag', label: 'Another type', max: TAG_LENGTH }} options={tags} onChange={next => setForm({ tags: next })} />
      <fieldset className="tag-picker">
        <legend>Who wins?</legend>
        <ScoringPicker id="game-scoring" lowest={lowest} onPick={next => setForm({ lowest: next })} />
      </fieldset>
      <OwnerPicker id="owner-picker" inputId="owner-name" options={owners} onChange={next => setForm({ owners: next })} />
      <div className="save-bar">
        <Problem id="game-form-error" />
        <div>
          <TaskButton id="game-save" task="games/save">{game ? 'Save' : 'Add game'}</TaskButton>
          <button id="game-another" className="button quiet" type="button" hidden={Boolean(game)} onClick={() => busy('games/save', () => addGame(true), problemIn('game-form-error'))}>Add another</button>
        </div>
      </div>
    </form>
  );
}
