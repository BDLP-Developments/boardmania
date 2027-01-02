import { useState, type CSSProperties } from 'react';
import { addressOf, catchUp, isOpen, openGroup, page, request, RequestError, setPlays, theGroup, theGroupId, useGroup } from '../group.ts';
import { onSubmit, Problem, TaskButton, widestWord } from '../parts/form.tsx';
import { Piece } from '../parts/pieces.tsx';
import { Popup } from '../parts/Popup.tsx';
import { photosOf } from '../photos.ts';
import { busy, closeAll, closePopup, drawNow, focusOn, isOnScreen, nameX, problemIn, release, setProblem, setRules, showScreen } from '../popups.ts';
import { averageTurn, closeFinish, eveningAt, eveningOf, localDate, lowestWins, ordinal, placeOf, playNameFit, same, wonBy } from '../stats.ts';
import { createStore } from '../store.ts';
import { toast } from '../toast.ts';
import type { Change, Play, SavedPlay } from '../types.ts';
import { dayName, onDay } from '../words.ts';
import { showGame } from './Games.tsx';
import { peopleHere, startEdit, startLog } from './Log.tsx';
import { sign } from './Me.tsx';
import { PlayPhoto, showPhotos } from './Photos.tsx';
import { showPlayer } from './Players.tsx';

interface OnePlay {
  play: Play | null;
  /** Whether they're writing about it, and what. */
  writing: boolean;
  text: string;
}

const one = createStore<OnePlay>({ play: null, writing: false, text: '' });
const thePlay = () => one.get().play!;

/** What they were writing about a game when they closed it, by its id, and the note it started from. */
const unsavedNotes = new Map<string, { from: string; text: string }>();

setRules('play', {
  back(saving) { // What they wrote is kept.
    if (!one.get().writing || saving) return false;
    stopWriting();
    return true;
  },
});

export function showPlay(play: Play) {
  one.set({ play, writing: false });
  setProblem('play-error');
  release('play/remove', 'play/edit', 'play/note');
  showScreen({
    popup: 'play',
    title: 'play-heading',
    show() { // Something may have changed since.
      const now = page.get().group?.plays.find(({ id }) => id === thePlay().id);
      if (now) showPlay(now); // Unless a friend removed it.
    },
  });
}

export function OneGame() {
  return <Popup id="play" labelledBy="play-title">{() => <ThePlay />}</Popup>;
}

function ThePlay() {
  const group = useGroup();
  const { play: shown, writing } = one.use();
  const [asking, setAsking] = useState(false);
  const play = shown!;
  const { note } = play;
  const photos = photosOf(group, play);
  const won = play.team === 'side' ? 'as a team' : closeFinish(play, lowestWins(group, play.game));
  const ask = (now: boolean, focus: string) => {
    drawNow(() => setAsking(now));
    focusOn(focus);
  };
  return (
    <>
      <h2 id="play-heading" tabIndex={-1}><button id="play-title" className="title-link" type="button" onClick={() => { closePopup('play'); showGame(play.game); }}>{play.game}</button></h2>
      <p id="play-date">{dayName(play.date) + (won && ` · Won ${won}`)}</p>
      <ul id="play-players" className="play-players"><Finish play={play} /></ul>
      <p id="play-note" className="play-note" hidden={!note || writing}>{note}</p>
      <button id="play-note-edit" className="link edits" type="button" hidden={writing} onClick={writeNote}>{unsavedNote(play) !== undefined ? 'Finish what you were writing' : note ? 'Edit what happened' : 'Add what happened'}</button>
      {writing && <NoteForm />}
      <ul id="play-photos" className="photos" aria-label="Photos">
        {photos.map(({ id }, index) => (
          <li key={id}><button className="play-photos-open" type="button" onClick={() => showPhotos(play.game, photos, index)}><PlayPhoto game={play.game} id={id} index={index} total={photos.length} /></button></li>
        ))}
      </ul>
      <ul id="play-history" className="play-history" hidden={writing}>{(group.changes ?? []).filter(change => change.play === play.id).map(change => <li key={change.kind + change.at}>{changeInWords(change)}</li>)}</ul>
      <Problem id="play-error" />
      <div id="play-actions" className="actions edits" hidden={writing || asking}>
        {eveningOf(group, play) === eveningAt() && (
          <button id="play-again" className="button edits" type="button" onClick={() => { closeAll(); startLog(play.game, play.players.map(same), true); }}>Play again</button>
        )}
        <TaskButton id="play-edit" task="play/edit" className="link edits" onClick={() => busy('play/edit', editPlay, error => setProblem('play-error', error.message))}>Change this game</TaskButton>
        <button id="play-remove" className="link edits" type="button" onClick={() => ask(true, 'play-remove-no')}>Remove this game</button>
      </div>
      <div id="play-confirm" className="actions" hidden={!asking}>
        <p>Remove it for everyone? This can’t be undone.</p>
        <TaskButton id="play-remove-yes" task="play/remove" className="button danger" onClick={() => busy('play/remove', removePlay, error => setProblem('play-error', error.message))}>Yes, remove it</TaskButton>
        <button id="play-remove-no" className="link" type="button" onClick={() => ask(false, 'play-remove')}>Keep it</button>
      </div>
    </>
  );
}

function changeInWords({ kind, name, at }: Change): string {
  const when = new Date(at);
  return `${kind === 'logged' ? 'Logged' : 'Changed'} ${name ? `by ${name}, ` : ''}${onDay(localDate(when))} at ${when.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })}`;
}

/** Everyone in the order they came in. Without an order they stay as logged. */
function Finish({ play }: { play: Play }) {
  const finish = play.players.map((name, index) => ({ name, place: placeOf(play, name), score: play.scores[index] ?? null, time: play.times?.[index] })).sort((a, b) => Number(a.place) - Number(b.place));
  return finish.map(({ name, place, score, time }) => {
    const won = wonBy(play, name);
    const { kind, width } = playNameFit(widestWord(name));
    return (
      <li key={same(name)}>
        <button className={kind} type="button" style={width ? { '--word': `${width}px` } as CSSProperties : undefined} onClick={() => { closePopup('play'); showPlayer(name); }}>
          <Piece name={name} crown={won ? 'on' : ''} />
          <span>{won ? `${name} won` : name}</span>
          {Number(place) > 1 && <em>{ordinal(place!)}</em>}
          {score !== null && <small>{score.toLocaleString('en')}</small>}
          {time && <i>{averageTurn(time)}</i>}
        </button>
      </li>
    );
  });
}

// ---------- What happened ----------

/** What they were writing, unless a friend has changed the note since. */
function unsavedNote({ id, note = '' }: Play): string | undefined {
  const unsaved = unsavedNotes.get(id);
  return unsaved?.from === note ? unsaved.text : undefined;
}

const noteText = (play: Play) => unsavedNote(play) ?? play.note ?? '';

function writeNote() {
  const shown = thePlay();
  setProblem('play-note-error');
  drawNow(() => one.set({ writing: true, text: noteText(shown) }));
  nameX('play', true);
  const box = document.getElementById('play-note-text') as HTMLTextAreaElement;
  box.focus(); // Straight away, because iPhones only open the keyboard during the tap.
  box.setSelectionRange(box.value.length, box.value.length);
  // A friend may have changed it since this page loaded, so start from the latest if it arrives before they type.
  catchUp().then(() => {
    const latest = page.get().group?.plays.find(({ id }) => id === shown.id);
    if (thePlay() !== shown || !latest || !one.get().writing || unsavedNotes.has(shown.id) || latest.note === shown.note) return;
    one.set({ play: latest, text: noteText(latest) });
  });
}

function stopWriting() {
  drawNow(() => one.set({ writing: false }));
  nameX('play');
  focusOn('play-note-edit');
}

/** Remembers it as they type, for if they close this. */
function typeNote(text: string) {
  setProblem('play-note-error');
  const { id, note: from = '' } = thePlay();
  if (text === from) unsavedNotes.delete(id);
  else unsavedNotes.set(id, { from, text });
  one.set({ text });
}

async function saveNote() {
  const id = theGroupId();
  const play = thePlay();
  const note = one.get().text.trim().slice(0, 500).trim();
  const stillOpen = () => thePlay() === play && isOnScreen('play') && one.get().writing;
  if (note === (play.note ?? '')) {
    unsavedNotes.delete(play.id);
    return stopWriting();
  }
  const by = await sign(peopleHere(play.players));
  if (!stillOpen() || !isOpen(id)) return; // They left while it was asking.
  try {
    const { changes, ...saved } = await request<SavedPlay>(`${addressOf(theGroupId())}/plays/${play.id}`, 'PATCH', { note, by });
    if (!isOpen(id) || !page.get().group) return;
    setPlays(theGroup().plays.map(entry => (entry.id === play.id ? saved : entry)), changes);
  } catch (error) {
    // The reply may be all that got lost, or a friend removed the game, so look before saying anything.
    const current = await catchUp();
    if (!isOpen(id) || !page.get().group) return;
    const entry = theGroup().plays.find(other => other.id === play.id);
    if (current && !entry) {
      if (stillOpen()) closePopup('play');
      return toast(`${play.game} was removed by a friend, so it can’t be changed.`);
    }
    if (!current || entry!.note !== note) throw error;
  }
  unsavedNotes.delete(play.id);
  if (stillOpen()) showPlay(theGroup().plays.find(entry => entry.id === play.id)!);
  toast(note ? 'Your note is saved.' : 'The note is gone.');
}

function NoteForm() {
  const { text } = one.use();
  const cancel = () => {
    unsavedNotes.delete(thePlay().id);
    release('play/note');
    stopWriting();
  };
  return (
    <form id="play-note-form" className="play-note-form" data-kept noValidate onSubmit={onSubmit(() => busy('play/note', saveNote, problemIn('play-note-error')))}>
      <label htmlFor="play-note-text">What happened?</label>
      <textarea id="play-note-text" maxLength={500} rows={5} aria-describedby="play-note-error" value={text} onChange={event => typeNote(event.target.value)} />
      <Problem id="play-note-error" />
      <div className="actions"><TaskButton id="play-note-save" task="play/note">Save</TaskButton><button id="play-note-cancel" className="link" type="button" onClick={cancel}>Cancel</button></div>
    </form>
  );
}

// ---------- Changing and removing it ----------

async function editPlay() {
  const shown = thePlay();
  // Start from the latest version, because a friend may have changed it. Don't wait long for a bad connection.
  await Promise.race([catchUp(), new Promise(done => { setTimeout(done, 3000); })]);
  if (thePlay() !== shown || !isOnScreen('play')) return;
  closePopup('play');
  const play = theGroup().plays.find(entry => entry.id === shown.id);
  if (play) startEdit(play);
  else toast(`${shown.game} was removed by a friend.`);
}

async function removePlay() {
  const id = theGroupId();
  const play = thePlay();
  const stillShown = () => thePlay().id === play.id && isOnScreen('play');
  try {
    await request(`${addressOf(id)}/plays/${play.id}`, 'DELETE');
  } catch (error) {
    if (!(error instanceof RequestError) || error.status !== 404 || error.noGroup) { // A 404 means a friend already removed it, unless the link was replaced.
      if (stillShown()) throw error;
      const current = await catchUp();
      const gone = isOpen(id) && page.get().group && !theGroup().plays.some(entry => entry.id === play.id);
      if (gone) toast(`${play.game} is off the board.`);
      else if (current && isOpen(id)) toast(`${play.game} wasn’t removed. Please try again.`);
      else toast(`${play.game} may not have been removed. Reload the page to check.`);
      return;
    }
  }
  if (stillShown()) closePopup('play');
  if (!isOpen(id)) return;
  if (!page.get().group) return openGroup(id);
  setPlays(theGroup().plays.filter(entry => entry.id !== play.id));
  toast(`${play.game} is off the board.`);
}
