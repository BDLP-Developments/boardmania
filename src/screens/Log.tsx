import { useEffect, useRef } from 'react';
import {
  chosenPlayers, dateProblem, detailsOf, draftLowest, draftTimes, extrasOf, jointWin, resultOf, runnersUp, scoreProblem, settled, spelling, suggestions, withName,
  type Draft, type Ending, type Joint,
} from '../draft.ts';
import { logAs, tableIsLogged, theTable, useTable } from '../gameTimer.ts';
import { addressOf, catchUp, isOpen, openGroup, page, regulars, request, RequestError, setNewNames, setPlays, signature, theGroup, theGroupId, useGroup, watching } from '../group.ts';
import { toTop } from '../keyboard.ts';
import { addTyped, Chip, MOST_TAGS, onSubmit, optionsFrom, OptionPicker, OWNER_LENGTH, OwnerPicker, Problem, ScoringPicker, TAG_LENGTH, tagOptions, TaskButton, Tile, type Options } from '../parts/form.tsx';
import { followMoreBelow } from '../parts/fade.ts';
import { dealToNewNames, Piece } from '../parts/pieces.tsx';
import { CloseButton, Icon, Popup } from '../parts/Popup.tsx';
import { MOST_PHOTOS, photosOf, photoUrl, savePhoto, shrinkPhoto } from '../photos.ts';
import { busy, closePopup, drawNow, focusOn, isOnScreen, isRunning, isSaving, lastScreen, markSaved, nameX, openPopup, release, setProblem, setRules } from '../popups.ts';
import { averageTurn, closeFinish, eveningAt, eveningOf, gamesOf, localDate, lowestWins, matchingGames, ownersOf, recentGames, same, tagsInUse, tagsOf, whatChanged } from '../stats.ts';
import { isLogged } from '../roundTable.ts';
import { createStore } from '../store.ts';
import { totalsFor } from '../timedGame.ts';
import { toast } from '../toast.ts';
import type { Day, Group, Play, SavedPlay } from '../types.ts';
import { list, namesIn, randomId } from '../words.ts';
import { askWhoIAm, sign } from './Me.tsx';

type Step = 1 | 2 | 3;

interface DraftPhoto {
  id: string;
  url: string;
  /** What to send. One that was saved before has none. */
  small?: Blob;
  saved: boolean;
}

/** What's filled in so far. */
interface LogDraft extends Draft {
  /** Chosen here, so trying again after a lost reply updates this game instead of adding it twice. */
  id: string;
  /** Tells this form from the next one, also for the same game. */
  form: object;
  step: Step;
  /** The games they can pick with one tap. */
  recent: string[];
  typedGame: string;
  /** The types picked for a game that has none yet. */
  tags: Options;
  owners: Options;
  /** The types it had, for if they correct its name. */
  carried: string[];
  /** Until they choose the players. */
  fresh: boolean;
  typedPlayer: string;
  scoresShown: boolean;
  noteShown: boolean;
  photos: DraftPhoto[];
  /** Which version of the timed game on this phone it is, or 0 if it's another game. That stays there until this is saved. */
  fromTable: number;
  /** The ids of saved photos they took off. */
  removed: string[];
  /** Photos are being made ready, which keeps the button busy too, but nothing is on its way yet. */
  shrinking: boolean;
  /** A save seemed to fail, so the game may be there or not. */
  unsure: boolean;
  /** The game is saved, though not all of its photos. */
  noted: boolean;
  /** What the button says while it's sending photos. */
  sending: string;
}

const log = createStore<{ draft: LogDraft | null }>({ draft: null });
const theDraft = () => log.get().draft!;
const useDraft = () => log.use().draft!;

/** Changes the draft, or the one of an earlier form if that's still open. */
function change(some: Partial<LogDraft>, form = theDraft().form) {
  if (theDraft().form !== form) return;
  if (some.names) dealToNewNames(some.names);
  log.set({ draft: { ...theDraft(), ...some } });
}

const logError = (message = '') => setProblem('log-error', message);
/** Drawn straight away, because it leaves less room for what comes into sight next. */
const complain = (message: string) => drawNow(() => logError(message));

setNewNames(() => (isOnScreen('log') ? theDraft().names : []));

setRules('log', {
  // Back to the game they were changing, or the table with the one they timed.
  before: saving => ((theDraft().editing || (theDraft().fromTable && theTable().game)) && !saving ? lastScreen() : null),
  notSaving: () => theDraft().shrinking,
  filledIn: () => {
    const { game, typedGame, tags, owners, fresh, playing, winners, ending, joint, scores, scoring, typedPlayer, note, date, photos, untimed } = theDraft();
    return JSON.stringify([typedGame.trim() || game, tags.chosen, owners.chosen, owners.typed, fresh ? [] : [...playing].sort(), [...winners].sort(), ending, joint, scoring,
      [...scores].filter(([, score]) => score).sort(), tags.typed, typedPlayer, note, date, photos.map(({ id }) => id), Boolean(untimed)]);
  },
});

// ---------- Opening it ----------

/** Who's probably there: the same people as in the last game, if it's still the same evening. In lower case. */
export function tonight(): string[] {
  const last = theGroup().plays.at(-1);
  return last && eveningOf(theGroup(), last) === eveningAt() ? last.players.map(same) : [];
}

const noTags = (chosen: string[] = []) => tagOptions(tagsInUse(theGroup(), gamesOf(theGroup())), chosen);

function open(some: Partial<LogDraft>) {
  const draft: LogDraft = {
    id: randomId(12), form: {}, editing: false, was: '', step: 1, recent: recentGames(theGroup()), game: '', typedGame: '', tags: noTags(), owners: optionsFrom(regulars(), []), carried: [], fresh: true,
    names: regulars(), playing: new Set(), typedPlayer: '', winners: new Set(), ending: '', joint: '', scores: new Map(), scoresShown: false, scoring: null,
    note: '', noteShown: false, date: localDate(), photos: [], fromTable: 0, removed: [], shrinking: false, unsure: false, noted: false, sending: '',
    ...some,
  };
  dealToNewNames(draft.names);
  log.set({ draft });
  release('log/next');
  openPopup('log');
  nameX('log', draft.fromTable > 0);
  goToStep(1);
}

/** Starts with the players if they already know the game, with `people` ticked if they said who's here, and at "Who won?" when playing again. */
export function startLog(game = '', people: string[] = [], atWinner = false) {
  begin(game, atWinner, () => ({ names: regulars(), playing: new Set(people.length ? people : tonight()) }));
}

/** Starts with everything the timed game on this phone knows. Its people may be new to the group, and so may the game. */
export function logTimedGame() {
  const { id, version } = logAs();
  begin(theTable().game!.game, true, () => {
    const { game, log } = theTable();
    if (!game || log?.id !== id || log.version !== version) return null;
    const known = regulars();
    const { order } = game;
    const added = order.filter(name => !known.some(other => same(other) === same(name)));
    return { id, fromTable: version, names: [...known, ...added], playing: new Set(order.map(same)), timed: { players: order, times: totalsFor(game, order) } };
  });
}

/** Whether another tab logged this game, or went on with it, since they opened this. Then what's on this screen is old. */
function hasLeftTable({ fromTable, noted, id }: LogDraft): boolean {
  const { log } = theTable();
  return fromTable > 0 && !noted && (log?.id !== id || log.version !== fromTable);
}

function stopLogging({ id, fromTable, game, typedGame }: LogDraft) {
  if (isOnScreen('leave')) closePopup('leave');
  closePopup('log');
  const what = typedGame.trim() || game;
  void catchUp().then(() => { // A tab in the background can't look, so it only says what it knows.
    if (isLogged({ log: { id, version: fromTable } }, page.get().group?.plays ?? [])) toast(`${what} is in the books.`);
    else toast(theTable().game ? `${what} changed in another tab.` : `${what} isn’t on the table any more.`);
  });
}

/** `people` says who's there as the group is now, or null if there's nothing to log any more. */
function begin(game: string, atWinner: boolean, people: () => Partial<LogDraft> | null) {
  const start = people()!;
  open(start);
  if (gamesOf(theGroup()).some(({ name }) => same(name) === same(game))) {
    change({ game });
    goToStep(atWinner && chosenPlayers(theDraft()).length ? 3 : 2);
    change({ fresh: true }); // They haven't touched the players yet.
  } else if (game) change({ typedGame: game });
  markSaved('log');
  // A friend may have renamed someone since this page loaded, so use the latest names if they arrive in time.
  const { form } = theDraft();
  const known = theGroup();
  catchUp().then(() => {
    const { group } = page.get();
    if (theDraft().form !== form || !group || group === known) return;
    const now = people();
    if (!now) return;
    const { fresh, winners, scores, game: picked } = theDraft();
    if (fresh) {
      // What they tapped meanwhile stays with the same people, also if a friend gave someone another name.
      const names = new Map(start.timed?.players.map((name, index) => [same(name), same(now.timed!.players[index])]));
      const called = (name: string) => names.get(name) ?? name;
      change({ ...now, winners: new Set([...winners].map(called)), scores: new Map([...scores].map(([name, score]) => [called(name), score])) });
    }
    if (now.fromTable && picked === game) change({ game: theTable().game!.game });
  });
}

/** Opens the same three questions, already answered. */
export function startEdit(play: Play) {
  const group = theGroup();
  const played = new Set(play.players.map(same));
  const onlyTime = group.plays.filter(({ game }) => same(game) === same(play.game)).length === 1;
  const carried = onlyTime ? tagsOf(group, play.game) : []; // A corrected name keeps its types.
  const { team, winners, scores, note = '' } = play;
  open({
    editing: true,
    was: play.game,
    id: play.id,
    game: play.game,
    tags: noTags(carried),
    carried,
    fresh: false,
    names: [...play.players, ...regulars().filter(name => !played.has(same(name)))],
    playing: played,
    winners: new Set(team === 'won' ? [] : winners.map(same)),
    ending: team === 'side' ? '' : team || (winners.length ? '' : 'nobody'),
    joint: team === 'side' ? 'side' : winners.length > 1 && !team ? 'tie' : '',
    scores: new Map(scores.flatMap((score, index) => (score === null ? [] : [[same(play.players[index]), String(score)] as const]))),
    scoresShown: scores.some(score => score !== null),
    note,
    noteShown: note !== '',
    date: play.date,
    dateBefore: play.date,
    photos: photosOf(group, play).map(({ id }) => ({ id, url: photoUrl(id), saved: true })),
    timed: play.times?.some(Boolean) ? { players: play.players, times: play.times } : null,
    resultBefore: resultOf(play),
  });
  markSaved('log');
}

// ---------- The three steps ----------

const STEPS = { 1: 'Game', 2: 'Players', 3: 'Winner' };

function goToStep(step: Step) {
  logError();
  drawNow(() => {
    const { game, recent } = theDraft();
    if (step === 1) change({ step, typedGame: game ? (recent.includes(game) ? '' : game) : theDraft().typedGame }); // It's either one of the buttons or in the box, so they can always see it.
    if (step === 2) change({ step, fresh: false });
    if (step === 3) change({ ...settled(theDraft()), step, fresh: false });
  });
  document.getElementById('log-page')!.scrollTop = 0;
  if (step === 1 && !theDraft().recent.length) focusOn('game');
  else if (step === 2 && !theDraft().names.length) focusOn('new-player');
  else focusOn('log-title');
}

const needsOwner = (group: Group, draft: LogDraft, name: string) =>
  !!name && !(draft.editing && same(name) === same(draft.was)) && !ownersOf(group, name).length;

/** Only asks for a type if the game has none yet. */
const asksForTags = (group: Group, draft: LogDraft, typed = draft.typedGame.trim()) => typed !== '' && !tagsOf(group, spelling(group, draft, typed)).length;

/** Adds a type they typed, and says whether there aren't too many now. */
function finishTags(): boolean {
  change({ tags: addTyped(theDraft().tags, TAG_LENGTH) });
  if (theDraft().tags.chosen.length <= MOST_TAGS) return true;
  logError('A game can have up to 8 types.');
  return false;
}

function pickGame(game: string) {
  const group = theGroup();
  const draft = theDraft();
  // Types they just picked still count if they were asked about this game, and still can see the question.
  const typed = draft.typedGame.trim();
  const meant = [spelling(group, draft, typed), ...matchingGames(group, typed)].some(name => same(name) === same(game));
  const asked = same(game) === same(draft.game) || (meant && asksForTags(group, draft));
  if (!asked || tagsOf(group, game).length) change({ tags: noTags() });
  else if (!finishTags()) return;
  change({ typedGame: '', game });
  goToStep(2);
}

function addPlayers(): boolean {
  const { typedPlayer, names, playing } = theDraft();
  const typed = namesIn(typedPlayer);
  if (!typed.length) {
    change({ typedPlayer: '' });
    return false;
  }
  const everyone = [...names];
  for (const name of typed) if (!everyone.some(known => same(known) === same(name))) everyone.push(name);
  change({ typedPlayer: '', names: everyone, playing: new Set([...playing, ...typed.map(same)]), fresh: false });
  logError();
  return true;
}

async function nextStep(form: HTMLFormElement) {
  const { step } = theDraft();
  if (step === 1) {
    const typed = theDraft().typedGame.trim();
    const asked = asksForTags(theGroup(), theDraft());
    if (typed) change({ game: spelling(theGroup(), theDraft(), typed) });
    if (!theDraft().game) {
      complain('Pick a game or type its name.');
      return focusOn('game');
    }
    if (asked && !finishTags()) return;
    if (needsOwner(theGroup(), theDraft(), theDraft().game)) {
      const owners = addTyped(theDraft().owners, OWNER_LENGTH);
      change({ owners });
      if (!owners.chosen.length) {
        complain('Choose or add at least one owner.');
        return focusOn('log-owner-name');
      }
    }
    goToStep(2);
  } else if (step === 2) {
    addPlayers();
    const players = chosenPlayers(theDraft());
    if (!players.length) return complain('Tap everyone who played, or add a name.');
    if (players.length > 20) return complain('That’s a big table! A game can have up to 20 players.');
    goToStep(3);
  } else {
    const draft = theDraft();
    if (!draft.winners.size && !draft.ending) return complain('Tap who won, or how it ended.');
    if (draft.winners.size > 1 && !jointWin(theGroup(), draft)) {
      complain('Did they tie, or win as a team? Tap one.');
      document.getElementById('joint-tiles')!.scrollIntoView({ block: 'center' }); // With many players it's further down.
      return;
    }
    const badScore = [...form.querySelectorAll<HTMLInputElement>('#score-rows input')].find(input => !input.validity.valid);
    if (badScore) {
      complain('Scores need to be numbers.');
      return badScore.focus();
    }
    const problem = scoreProblem(theGroup(), draft);
    if (problem) return complain(problem);
    const wrongDay = dateProblem(draft, localDate());
    if (wrongDay) {
      complain(wrongDay);
      return focusOn('date');
    }
    await saveLog();
  }
}

// ---------- Saving ----------

const MISSED = 'The game is saved, but not all of its photos. Change the game to add them again.';

/** This game's players first, because one of them is probably holding the phone. */
export const peopleHere = (players: string[]) => [...players, ...regulars().filter(name => !players.some(player => same(player) === same(name)))];

async function saveLog() {
  const id = theGroupId();
  const { form } = theDraft();
  const stillOpen = () => theDraft().form === form && isOnScreen('log'); // They may have closed it, or started another game.
  const by = await sign(peopleHere(chosenPlayers(theDraft())));
  if (by === null || !stillOpen()) return; // They went back, or left while it was asking.
  const draft = theDraft();
  const { editing, game } = draft;
  const details = detailsOf(theGroup(), draft);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const extras = extrasOf(theGroup(), draft, draft.tags.chosen);
  // Together with the game, so it can't end up in Inventory without the time they played it.
  const owners = needsOwner(theGroup(), draft, game) ? draft.owners.chosen : [];
  const newPhotos = draft.photos.some(photo => !photo.saved) || draft.removed.length > 0;
  const photosChanged = newPhotos && !draft.noted ? { photosChanged: true } : {}; // Trying again isn't another change.
  const plays = `${addressOf(id)}/plays`;
  if (hasLeftTable(draft)) return stopLogging(draft); // Before it could replace what's logged or newer.
  const version = draft.fromTable ? { version: draft.fromTable } : {};
  let reply: SavedPlay;
  try {
    reply = editing ? await request(`${plays}/${draft.id}`, 'PUT', { ...details, timeZone, ...extras, owners, ...photosChanged, by }) : await request(plays, 'POST', { id: draft.id, ...version, ...details, timeZone, ...extras, owners, by });
  } catch (error) {
    if (editing && error instanceof RequestError && error.status === 404 && !error.noGroup) {
      if (stillOpen()) closePopup('log');
      await catchUp();
      toast(`${game} was removed by a friend, so it can’t be changed.`);
      return;
    }
    if (stillOpen()) {
      change({ unsure: true });
      throw error;
    }
    // The reply may be all that got lost, so look before saying anything.
    const current = await catchUp();
    const entry = isOpen(id) ? page.get().group?.plays.find(play => isLogged({ log: { id: draft.id, version: draft.fromTable } }, [play])) : undefined;
    if (editing) {
      const changed = entry && (Object.keys(details) as (keyof typeof details)[]).every(key => JSON.stringify(entry[key]) === JSON.stringify(details[key]));
      toast(changed ? `${game} is updated.` : `${game} may not have been updated. Open it again to check.`);
    } else if (entry) toast(`${game} is in the books.`);
    else if (current && isOpen(id)) toast(`${game} wasn’t saved. Please log it again.`);
    else toast(`${game} may not have been saved. Reload the page before logging it again.`);
    return;
  }
  const { changes, already, ...play } = reply;
  if (draft.fromTable) tableIsLogged(draft.id, draft.fromTable);
  change({ noted: true }, form);
  let missed = false; // The game is saved by now, whatever happens to its photos.
  if (newPhotos) {
    try {
      await sendPhotos(id, draft);
    } catch (error) {
      if (stillOpen()) {
        change({ unsure: true });
        throw new Error(`The game is saved, but not all of its photos. ${(error as Error).message}`);
      }
      missed = true;
    } finally {
      change({ sending: '' }, form);
    }
  }
  if (stillOpen()) closePopup('log');
  if (!isOpen(id)) return;
  if (!page.get().group) return openGroup(id); // They left and came back; what's loading may not have this game yet.
  const { misspelled: _, ...said } = extras;
  if (!already && (Object.keys(said).length || owners.length)) {
    const group = theGroup();
    const key = same(play.game);
    const known = group.games.find(({ name }) => name === key);
    const listed = owners.length ? { listed: known?.listed ?? play.game } : {};
    const others = (group.owners ?? []).filter(owner => owner.game !== key || !owners.some(name => same(name) === same(owner.name)));
    page.set({ group: {
      ...group,
      games: [...group.games.filter(other => other !== known), { tags: [], ...known, name: key, ...said, ...listed }],
      owners: [...others, ...owners.map(name => ({ game: key, name }))],
    } });
  }
  if (editing) {
    const renamed = theGroup().plays.some(entry => entry.id === play.id && same(entry.game) !== same(play.game));
    setPlays(theGroup().plays.map(entry => (entry.id === play.id ? play : entry)), changes);
    toast(missed ? MISSED : `${play.game} is updated.`);
    if (renamed) await catchUp(); // Its ratings moved along, and its place on the list if it was misspelled.
    return;
  }
  setPlays([...theGroup().plays.filter(entry => entry.id !== play.id), play], changes);
  if (already) void catchUp(); // What was saved about the game itself may not be what's on this screen.
  toTop();
  if (!missed && already) return toast(`${play.game} was in the books already. Tap it to change anything.`);
  if (!missed && changes?.some(({ kind }) => kind === 'changed')) return toast(`${play.game} is updated. This took the place of what was logged before.`);
  toast(missed ? MISSED : cheer(play), missed ? undefined : {
    label: 'Play again',
    onClick: () => { if (isOpen(id) && page.get().group && !watching()) startLog(play.game, play.players.map(same), true); },
  });
}

/**
 * Sends the photos of a game that's just been saved, one at a time, and removes the ones they took off.
 * Remembers what got through, so trying again only does the rest.
 */
async function sendPhotos(group: string, { form, id, photos, removed }: LogDraft) {
  for (const [index, photo] of removed.entries()) {
    await savePhoto(group, id, photo);
    change({ removed: removed.slice(index + 1) }, form);
  }
  const waiting = photos.filter(photo => !photo.saved);
  for (const [index, photo] of waiting.entries()) {
    change({ sending: waiting.length > 1 ? `Sending photo ${index + 1} of ${waiting.length}…` : 'Sending the photo…' }, form);
    await savePhoto(group, id, photo.id, photo.small);
    if (theDraft().form === form) change({ photos: theDraft().photos.map(other => (other.id === photo.id ? { ...other, saved: true } : other)) });
  }
}

/** What to say after a game: who won, and the biggest thing that changed. If nothing did, how close it was. */
function cheer(play: Play): string {
  const words = result(play);
  const group = theGroup();
  const more = play.winners.length > 3 ? '' : whatChanged(group.plays, play) || closeFinish(play, lowestWins(group, play.game));
  return more ? `${words.slice(0, -1)} ${more}!` : words;
}

function result({ game, players, winners, team }: Play): string {
  if (team === 'lost') return `${game} won this time. Rematch?`;
  if (team === 'won' && players.length > 1) return `You beat ${game} together!`;
  if (team === 'side') return winners.length > 3 ? `A team of ${winners.length} wins ${game}!` : `${list(winners)} win ${game} as a team!`;
  if (winners.length > 3) return `A ${winners.length}-way tie at ${game}!`;
  if (winners.length > 1) return `${list(winners)} tie at ${game}!`;
  return winners.length ? `${winners[0]} wins ${game}!` : `${game} is in the books.`;
}

// ---------- Drawing it ----------

export function Log() {
  return <Popup id="log" className="log" labelledBy="log-title" corner="none" onClosed={afterwards}>{() => <LogForm />}</Popup>;
}

/** After a save that seemed to fail, shows whether the game made it before they log it again. */
function afterwards() {
  const { unsure, photos } = theDraft();
  dealToNewNames([]);
  if (unsure) catchUp();
  for (const photo of photos) if (photo.small) URL.revokeObjectURL(photo.url);
}

function LogForm() {
  const draft = useDraft();
  const { step, game, editing, sending } = draft;
  const pageBox = useFade();
  const table = useTable();
  useEffect(() => { if (isOnScreen('log') && !isSaving('log') && hasLeftTable(draft)) stopLogging(draft); }, [draft, table]);
  const called = game.length <= 24 ? ` ${game}` : '';
  const title = { 1: 'What did you play?', 2: `Who played${called}?`, 3: `Who won${called}?` }[step];
  return (
    <form id="log-form" noValidate data-at={step} onSubmit={onSubmit(form => busy('log/next', () => nextStep(form), error => logError(error.message)))}>
      <div id="log-page" ref={pageBox}>
        <header>
          <nav id="log-steps" className="log-steps" aria-label="Steps">
            {([1, 2, 3] as const).map(number => {
              if (number < step) return <button key={number} type="button" onClick={() => goToStep(number)}>{STEPS[number]}</button>;
              return number === step ? <strong key={number}>{STEPS[number]}</strong> : <span key={number}>{STEPS[number]}</span>;
            })}
          </nav>
          <CloseButton popup="log" />
        </header>
        <h2 id="log-title" tabIndex={-1}>{title}</h2>
        <div key={step} className="step" data-step={step}>{step === 1 ? <TheGame /> : step === 2 ? <ThePlayers /> : <TheWinner />}</div>
      </div>
      <footer>
        <Problem id="log-error" />
        <TaskButton id="log-next" task="log/next" className="button big">{sending || (step < 3 ? 'Next' : editing ? 'Save changes' : 'Save game')}</TaskButton>
      </footer>
    </form>
  );
}

/** Shows a soft fade at the bottom while there is more below. */
function useFade() {
  const box = useRef<HTMLDivElement>(null);
  const { step } = useDraft();
  useEffect(() => {
    const scrolling = box.current!;
    const dialog = scrolling.closest('dialog')!;
    const stop = followMoreBelow(scrolling, [scrolling.querySelector('.step')!], more => dialog.classList.toggle('has-more', more));
    return () => {
      stop();
      dialog.classList.remove('has-more');
    };
  }, [step]);
  return box;
}

function TheGame() {
  const group = useGroup();
  const draft = useDraft();
  const { recent, game, typedGame, tags } = draft;
  const title = spelling(group, draft, typedGame.trim()) || game; // As Next has it, so the answers are about the same game.
  const matches = suggestions(group, draft, typedGame.trim());
  const exact = matches.length === 1 && matches[0] === typedGame.trim();
  return (
    <>
      <div id="game-chips" className="chips">{recent.map(name => <Chip key={name} name={name} pressed={name === game} onClick={() => pickGame(name)} />)}</div>
      <label htmlFor="game" id="game-label">{recent.length ? 'Something else' : 'Name of the game'}</label>
      {/* Typing replaces an earlier choice. */}
      <input id="game" maxLength={80} autoComplete="off" enterKeyHint="next" aria-describedby="log-error" value={typedGame} onChange={event => change({ typedGame: event.target.value, game: '' })} />
      <div id="game-matches" className="game-matches" aria-live="polite" hidden={!matches.length || exact}>
        <p>Is it one of these?</p>
        <div className="chips">{matches.map(name => <Chip key={name} name={name} onClick={() => pickGame(name)} />)}</div>
      </div>
      <OptionPicker id="log-tags" legend="What type of game is it?" box={{ id: 'log-tag', label: 'Another type', max: TAG_LENGTH }} hidden={!asksForTags(group, draft)} options={tags} onChange={next => change({ tags: next })} />
      {needsOwner(group, draft, title) && <>
        <fieldset className="tag-picker">
          <legend>Who wins?</legend>
          <ScoringPicker id="log-game-scoring" lowest={draftLowest(group, { ...draft, game: title })}
            onPick={lowest => change({ scoring: { game: title, lowest } })} />
        </fieldset>
        <OwnerPicker id="log-owners" inputId="log-owner-name"
          options={draft.owners} onChange={owners => { logError(); change({ owners }); }} />
      </>}
    </>
  );
}

function ThePlayers() {
  const { names, playing, typedPlayer } = useDraft();
  const pick = (name: string, checked: boolean) => {
    logError();
    change({ fresh: false, playing: withName(theDraft().playing, name, checked) });
  };
  return (
    <>
      <div id="player-tiles" className="tiles" role="group" aria-labelledby="log-title">
        {names.map(name => <Tile key={same(name)} name={name} checked={playing.has(same(name))} onChange={checked => pick(name, checked)}><Piece name={name} /></Tile>)}
      </div>
      <label htmlFor="new-player">Add someone</label>
      <div className="add-row">
        <input
          id="new-player"
          maxLength={200}
          autoComplete="off"
          enterKeyHint="done"
          placeholder="Their name"
          aria-describedby="log-error"
          value={typedPlayer}
          onChange={event => change({ typedPlayer: event.target.value })}
          onKeyDown={event => { if (event.key === 'Enter' && addPlayers()) event.preventDefault(); }} // Enter adds the name; on an empty box it goes on.
        />
        <button id="add-player" className="button quiet" type="button" onClick={() => { addPlayers(); focusOn('new-player'); }}>Add</button>
      </div>
    </>
  );
}

const JOINT: [Joint, string][] = [['tie', 'They tied'], ['side', 'They won as a team']];

function TheWinner() {
  const group = useGroup();
  page.use(); // Who they are can change underneath.
  const draft = useDraft();
  const { winners, ending, editing, dateBefore } = draft;
  const players = chosenPlayers(draft);
  const alone = players.length === 1;
  const several = winners.size > 1;
  const joint = jointWin(group, draft);
  const endings: [Ending, string][] = alone ? [['lost', 'The game won'], ['nobody', 'Just for fun']] : [['won', 'We all won'], ['lost', 'We all lost'], ['nobody', 'Nobody won']];
  const pick = (some: Partial<LogDraft>) => {
    logError();
    change(some);
  };
  const me = signature();
  return (
    <>
      <div id="winner-tiles" className="tiles" role="group" aria-labelledby="log-title" aria-describedby="tie-hint">
        {players.map(name => (
          <Tile key={same(name)} name={name} checked={winners.has(same(name))} onChange={checked => pick({ winners: withName(theDraft().winners, name, checked), ending: '' })}><Piece name={name} crown="crown-spot" /></Tile>
        ))}
      </div>
      {/* With several winners, it asks how they won. That takes the place of the other endings. */}
      <p id="tie-hint" className="tie-hint" hidden={alone}>{several ? 'Did they tie, or win as a team?' : 'More than one winner? Tap them all.'}</p>
      {several
        ? <div id="joint-tiles" className="endings" role="radiogroup" aria-labelledby="tie-hint">{JOINT.map(([value, words]) => <Tile key={value} name={words} radio="joint" checked={joint === value} onChange={() => pick({ joint: value })} />)}</div>
        : <div id="ending-tiles" className="endings" role="group" aria-label="Or it ended another way">{endings.map(([value, words]) => <Tile key={value} name={words} checked={ending === value} onChange={checked => pick({ winners: new Set(), ending: checked ? value : '' })} />)}</div>}
      <Extras />
      <Times />
      {draft.fromTable > 0 && group.plays.some(({ id }) => id === draft.id) && <p className="log-again">It’s logged already. Saving puts this one in its place.</p>}
      <label htmlFor="date">Played on</label>
      <input id="date" type="date" max={dateBefore && dateBefore > localDate() ? dateBefore : localDate()} aria-describedby="log-error" value={draft.date} onChange={event => pick({ date: event.target.value as Day })} />
      <p id="log-as" className="log-as" hidden={!me}><span>{`${editing ? 'Changing this' : 'Logging this'} as ${me}.`}</span> <button id="log-as-other" type="button" onClick={() => askWhoIAm(() => {}, peopleHere(players), true)}>Not you?</button></p>
    </>
  );
}

// ---------- Turn times ----------

/** Only there if it was timed. They can be taken off, but not typed in. */
function Times() {
  const draft = useDraft();
  const times = draftTimes(draft);
  if (!times.some(Boolean)) return null;
  return (
    <section id="log-times" className="log-times">
      <h3>Turn times</h3>
      {draft.untimed
        ? <p>{draft.editing ? 'They’ll be gone once you save.' : 'They won’t be saved with the game.'}</p>
        : <ul>{chosenPlayers(draft).map((name, index) => <li key={same(name)}><strong>{name}</strong><span>{times[index] ? averageTurn(times[index]) : 'no turns'}</span></li>)}</ul>}
      <button id="log-times-off" className="link" type="button" onClick={() => { if (!isRunning('log/next')) change({ untimed: !draft.untimed }); }}>{draft.untimed ? 'Put the times back' : 'Take off the times'}</button>
    </section>
  );
}

// ---------- Scores, a note and photos ----------

async function addPhotos(files: File[]) {
  const { form } = theDraft();
  logError();
  change({ shrinking: true });
  let problem = '';
  try {
    for (const file of files) {
      if (theDraft().photos.length >= MOST_PHOTOS) {
        problem = `A game can have up to ${MOST_PHOTOS} photos.`;
        break;
      }
      const small = await shrinkPhoto(file);
      if (theDraft().form !== form || !isOnScreen('log')) return; // They closed it, or started another game.
      if (small) change({ photos: [...theDraft().photos, { id: randomId(12), small, url: URL.createObjectURL(small), saved: false }] });
      else problem = 'We couldn’t open one of those photos. Try another one.';
    }
  } finally {
    change({ shrinking: false }, form);
  }
  if (problem) logError(problem);
}

function takeOff(photo: DraftPhoto, index: number) {
  if (isRunning('log/next')) return; // It's being saved.
  const photos = theDraft().photos.filter(other => other !== photo);
  drawNow(() => change({ photos, removed: photo.saved ? [...theDraft().removed, photo.id] : theDraft().removed }));
  if (photo.small) URL.revokeObjectURL(photo.url);
  const buttons = document.querySelectorAll<HTMLElement>('#draft-photos button');
  (buttons[Math.min(index, photos.length - 1)] ?? document.getElementById('add-photos')!).focus();
}

function Extras() {
  const group = useGroup();
  const draft = useDraft();
  const { photos, scores, scoresShown, noteShown, note } = draft;
  const files = useRef<HTMLInputElement>(null);
  const players = chosenPlayers(draft);
  const show = (some: Partial<LogDraft>, focus: () => HTMLElement | null) => {
    drawNow(() => change(some));
    focus()?.focus();
  };
  return (
    <>
      <div className="extras">
        <button id="open-scores" className="link" type="button" hidden={scoresShown} onClick={() => show({ scoresShown: true }, () => document.querySelector('#score-rows input'))}>Add scores</button>
        <button id="open-note" className="link" type="button" hidden={noteShown} onClick={() => show({ noteShown: true }, () => document.getElementById('note'))}>Add a note</button>
        <button id="add-photos" className="link" type="button" hidden={photos.length >= MOST_PHOTOS} onClick={() => files.current!.click()}>Add photos</button>
      </div>
      <input
        ref={files}
        id="photo-files"
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={event => {
          const picked = [...event.target.files!];
          event.target.value = ''; // So the same photo can be picked again.
          busy('log/next', () => addPhotos(picked), error => logError(error.message));
        }}
      />
      <ul id="draft-photos" className="photos" aria-label="Photos">
        {photos.map((photo, index) => (
          <li key={photo.id}>
            <img src={photo.url} alt={`Photo ${index + 1}`} />
            <button className="icon-button" type="button" aria-label={`Take off photo ${index + 1}`} onClick={() => takeOff(photo, index)}><Icon path="M5 5l14 14M19 5L5 19" /></button>
          </li>
        ))}
      </ul>
      <fieldset id="scores" className="scores" hidden={!scoresShown}>
        <legend>Scores</legend>
        {/* What the scores are good for, when there is a 2nd and 3rd to work out. */}
        <p id="places-hint" hidden={runnersUp(draft).length < 2 || jointWin(group, draft) === 'side'}>Fill in everyone’s to see who came 2nd and 3rd.</p>
        <div id="score-rows">
          {players.map(name => (
            <label key={same(name)}>
              {name}
              <input
                type="number"
                step="any"
                min={-1e9}
                max={1e9}
                autoComplete="off"
                value={scores.get(same(name)) ?? ''}
                onChange={event => { logError(); change({ scores: new Map(theDraft().scores).set(same(name), event.target.value) }); }}
              />
            </label>
          ))}
        </div>
        <p id="log-scoring-title" className="scoring-title">Who wins?</p>
        <ScoringPicker id="log-scoring" labelledBy="log-scoring-title" lowest={draftLowest(group, draft)} onPick={lowest => { logError(); change({ scoring: { game: theDraft().game, lowest } }); }} />
      </fieldset>
      <div id="note-box" className="note-box" hidden={!noteShown}>
        <label htmlFor="note">What happened?</label>
        <textarea id="note" maxLength={500} rows={3} placeholder="Everyone ganged up on Sam" value={note} onChange={event => change({ note: event.target.value })} />
      </div>
    </>
  );
}
