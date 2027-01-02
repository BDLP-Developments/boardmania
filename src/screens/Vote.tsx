// Voting on what to play tonight. It's part of the pop-up in Picker.tsx.

import { addressOf, catchUp, onGroupChange, page, playerCalled, regulars, request, saveToGroup, signature, theGroup, theGroupId, useGroup, watching } from '../group.ts';
import { onSubmit, Problem, TaskButton } from '../parts/form.tsx';
import { busy, closePopup, drawNow, focusOn, isOnScreen, problemIn, release, setProblem, setRules, showScreen } from '../popups.ts';
import { ownersOf, same } from '../stats.ts';
import { createStore } from '../store.ts';
import { toast } from '../toast.ts';
import type { Group, Mark, Vote } from '../types.ts';
import { list, ownedBy } from '../words.ts';
import { startLog } from './Log.tsx';
import { askWhoIAm } from './Me.tsx';
import { TimeThisGame } from './RoundTable.tsx';
import { table } from './table.ts';

const MARKS: [Mark, string][] = [['want', 'Want'], ['ok', 'OK'], ['pass', 'Pass']];

/**
 * What someone is choosing. It belongs to one person and one vote, and lasts until they leave it. So it starts afresh for
 * someone else, for another vote, and when they open the vote again. As long as it's open, it stays with the person the
 * page names, also if another tab says that this phone is someone else's now.
 */
interface Ballot {
  vote: string;
  /** Who it belongs to, or '' if they haven't said. */
  name: string;
  /** One for each game. */
  marks: Mark[];
  /** Whether they're filling it in or changing it, so they stay on the form. Sending it or going back ends that. */
  choosing: boolean;
  /** Whether it asks if they really want to call the vote off. */
  callingOff: boolean;
}

const ballot = createStore<Ballot>({ vote: '', name: '', marks: [], choosing: false, callingOff: false });

/** The vote that's on, or how it ended, until they've played the game that won. An older server doesn't send any. */
export function tonightsVote({ vote, changes = [], plays }: Group): Vote | null {
  if (!vote || vote.winner === null) return vote || null;
  const won = same(vote.games[vote.winner]);
  const played = changes.some(({ play, kind, at }) => kind === 'logged' && at > vote.at && plays.some(({ id, game }) => id === play && same(game) === won));
  return played ? null : vote;
}

const ballotOf = (vote: Vote | null | undefined, who: string) => vote?.mine.find(({ name }) => same(name) === same(who));
export const myBallot = (vote: Vote) => ballotOf(vote, signature());

/** Who is voting, or '' if they haven't said. */
const voter = () => ballot.get().name;

/**
 * Whether what's filled in is for another vote, or from someone else. As long as it's open, it only goes to whoever holds
 * the phone now if there's no player with that name any more: they may have a new name.
 */
function isNotTheirs(vote: Vote) {
  const { vote: id, name } = ballot.get();
  return id !== vote.id || Boolean(name && same(name) !== same(signature()) && !(voteShowing() && playerCalled(name)));
}

const voterBallot = (vote: Vote) => ballotOf(vote, voter());

/** What they sent, or OK everywhere if they haven't voted. */
const sentMarks = (vote: Vote, who = voter()): Mark[] => [...(ballotOf(vote, who)?.marks ?? vote.games.map(() => 'ok' as const))];

/** Someone who takes over while another was choosing stays on the form. */
const startAfresh = (vote: Vote, name = signature(), choosing = false) => ballot.set({ vote: vote.id, name, marks: sentMarks(vote, name), choosing });

const isSame = (some: Mark[], others?: Mark[]) => some.join() === others?.join();
/** Whether there's something in it that they'd lose. */
const isChanged = (vote: Vote) => ballot.get().choosing && !isSame(ballot.get().marks, sentMarks(vote));

let onItsWay: Mark[] | null = null; // what's being sent

/** For when the pop-up closes. What's still being sent stays, in case it doesn't get through. */
export const leaveBallot = () => { if (ballot.get().marks !== onItsWay) ballot.set({ vote: '' }); };

type VoteScreen = 'vote-form' | 'vote-wait' | 'vote-result';

/** Which screen shows the vote now. */
function voteScreen(vote: Vote): VoteScreen {
  if (vote.winner !== null) return 'vote-result';
  return watching() || (voterBallot(vote) && !ballot.get().choosing) ? 'vote-wait' : 'vote-form';
}

let instead = () => {};
/** What to show if there's no vote. */
export const onNoVote = (then: () => void) => { instead = then; };

export function showVote() {
  const vote = tonightsVote(theGroup());
  if (!vote) return instead();
  if (isNotTheirs(vote)) startAfresh(vote);
  ballot.set({ callingOff: false });
  const screen = voteScreen(vote);
  release('picker/send', 'picker/count', 'picker/call-off');
  setProblem('vote-error');
  setProblem('wait-error');
  showScreen({
    popup: 'picker',
    screen,
    title: `${screen}-title`,
    show() {
      if (screen === 'vote-wait') ballot.set({ choosing: false });
      showVote();
    },
    // Nothing comes before a vote, except on the way to changing your own.
    first: screen !== 'vote-form' || !voterBallot(vote),
  });
}

// This instead of what the form had in it when it opened: after a failed try, that's what they still have to send.
setRules('picker', { unsaved: () => isOnScreen('picker', 'vote-form') && isChanged(theGroup().vote!) });

const voteShowing = () => (['vote-form', 'vote-wait', 'vote-result'] as const).some(screen => isOnScreen('picker', screen));

/** Someone else votes here, or the same person under another name. */
function voteAs(vote: Vote, name: string) {
  // Whoever filled in a first vote may only see now that it has the wrong name on it. They keep their choices.
  if (isChanged(vote) && !voterBallot(vote)) ballot.set({ name });
  else if (same(name) !== same(voter())) startAfresh(vote, name, ballot.get().choosing);
}

/** Goes to another screen when the vote needs one. What friends did meanwhile shows by itself, without touching what they're filling in. */
function refreshVote() {
  if (!page.get().group || !voteShowing()) return;
  const vote = tonightsVote(theGroup());
  if (!vote) {
    closePopup('picker');
    toast('That vote is over.');
    return;
  }
  if (vote.id === ballot.get().vote && isNotTheirs(vote)) voteAs(vote, signature());
  if (vote.id !== ballot.get().vote || !isOnScreen('picker', voteScreen(vote))) showVote();
}
onGroupChange(refreshVote);

const voteAsSomeoneElse = () => askWhoIAm(name => {
  const vote = page.get().group && tonightsVote(theGroup());
  if (!name || !vote || !voteShowing()) return;
  voteAs(vote, name);
  refreshVote();
}, regulars(), true);

// ---------- Voting ----------

async function sendVote() {
  const { vote, marks } = ballot.get();
  const name = voter() || await new Promise<string | null>(resolve => { askWhoIAm(resolve, regulars(), true); });
  if (!page.get().group) return;
  if (!name || theGroup().vote?.id !== vote || !isOnScreen('picker')) return; // A vote needs a name, so nobody votes twice.
  ballot.set({ name, choosing: false }); // So the reply shows how it's going.
  onItsWay = marks;
  try {
    await saveToGroup('PUT ballot', { vote, name, marks });
  } catch (error) {
    // Only the answer may have got lost. Otherwise they get their choices back to send again, unless they've moved on.
    const arrived = () => isSame(marks, ballotOf(page.get().group?.vote, name)?.marks);
    const giveBack = () => { if (ballot.get().marks === marks) ballot.set({ choosing: !arrived() }); };
    giveBack();
    await catchUp(); // It may be over.
    giveBack();
    refreshVote();
    if (!arrived()) throw error;
  } finally {
    if (onItsWay === marks) onItsWay = null;
  }
}

/** Shows only while there's a vote, apart from the moment that it closes. */
function useVote() {
  const vote = tonightsVote(useGroup());
  const { marks, vote: current, callingOff } = ballot.use();
  return { vote: vote?.id === current ? vote : null, marks, callingOff };
}

const votedInWords = ({ voters }: Vote) => (voters.length ? `${list(voters)} voted.` : 'Nobody has voted yet.');

export function VoteForm() {
  const { vote, marks } = useVote();
  if (!vote) return null;
  const me = voter();
  const voted = voterBallot(vote);
  const elsewhere = me && !voted && vote.voters.some(name => same(name) === same(me));
  const mark = (index: number, value: Mark) => ballot.set({ marks: ballot.get().marks.map((old, at) => (at === index ? value : old)), choosing: true });
  return (
    <form id="vote-form" data-kept noValidate onSubmit={onSubmit(() => busy('picker/send', sendVote, problemIn('vote-error')))}>
      <h2 id="vote-form-title" tabIndex={-1}>What do you want to play?</h2>
      {!voted && <p>You’ll see how it’s going once you’ve voted.</p>}
      <div id="ballot" className="ballot">
        {vote.games.map((game, index) => (
          <fieldset key={game}>
            <legend>{game}</legend>
            <div className="kinds">
              {MARKS.map(([value, words]) => <label key={value}><input type="radio" name={`mark-${index}`} checked={marks[index] === value} onChange={() => mark(index, value)} /><span>{words}</span></label>)}
            </div>
          </fieldset>
        ))}
      </div>
      <p id="vote-as" className="stars-as" hidden={!me}><span>{elsewhere ? `${me} already voted on another device. This replaces it.` : `Voting as ${me}.`}</span> <button id="vote-other" type="button" onClick={voteAsSomeoneElse}>Not you?</button></p>
      <Problem id="vote-error" />
      <div className="actions"><TaskButton id="vote-send" task="picker/send">Send my vote</TaskButton></div>
      <p id="vote-voted" className="voted" aria-live="polite">{votedInWords(vote)}</p>
    </form>
  );
}

// ---------- Waiting for the others ----------

const countVotes = () => saveToGroup('POST count-votes', { vote: theGroup().vote!.id });

function changeVote() {
  ballot.set({ marks: sentMarks(theGroup().vote!), choosing: true });
  showVote();
}

async function callOffVote() {
  const { id } = theGroup().vote!;
  closePopup('picker');
  await saveToGroup('POST end-vote', { vote: id });
  toast('The vote is off.');
}

export function VoteWait() {
  const { vote, callingOff } = useVote();
  if (!vote) return null;
  const ask = (now: boolean, focus: string) => {
    drawNow(() => ballot.set({ callingOff: now }));
    focusOn(focus);
  };
  return (
    <div id="vote-wait">
      <h2 id="vote-wait-title" tabIndex={-1}>The vote is on</h2>
      <p id="wait-voted" aria-live="polite">{votedInWords(vote)}</p>
      <p id="wait-hint" className="voted" hidden={!watching()}>You’ll see what won here once the votes are counted.</p>
      <ul id="wait-tally" className="tally-list"><Tally vote={vote} /></ul>
      <Problem id="wait-error" />
      <div className="edits">
        <div id="wait-actions" className="actions" hidden={callingOff}>
          {vote.voters.length > 0 && <TaskButton id="vote-count" task="picker/count" onClick={() => busy('picker/count', countVotes, problemIn('wait-error'))}>Count the votes</TaskButton>}
          <button id="vote-change" className="link" type="button" onClick={changeVote}>Change my vote</button>
          <button id="wait-other" className="link" type="button" onClick={voteAsSomeoneElse}>Someone else votes on this device</button>
          <button id="vote-off-ask" className="link" type="button" onClick={() => ask(true, 'vote-off-no')}>Call it off</button>
        </div>
        <div id="vote-off" className="actions" hidden={!callingOff}>
          <p>Call it off for everyone? The votes will be gone.</p>
          <TaskButton id="vote-off-yes" task="picker/call-off" className="button danger" onClick={() => busy('picker/call-off', callOffVote, problemIn('wait-error'))}>Yes, call it off</TaskButton>
          <button id="vote-off-no" className="link" type="button" onClick={() => ask(false, 'vote-off-ask')}>Keep it</button>
        </div>
      </div>
    </div>
  );
}

/** Best first. */
function Tally({ vote: { games, tally } }: { vote: Vote }) {
  if (!tally) return null;
  return games.map((game, index) => ({ game, marks: tally[index] })).sort((a, b) => b.marks.want - a.marks.want || a.marks.pass - b.marks.pass).map(({ game, marks }) => (
    <li key={game}><strong>{game}</strong><span>{MARKS.filter(([mark]) => marks[mark]).map(([mark, name]) => `${marks[mark]} ${name}`).join(', ')}</span></li>
  ));
}

// ---------- What won ----------

const hereOrVoted = () => (table.get().here.length ? table.get().here : theGroup().vote!.voters.filter(playerCalled).map(same));

function logVoted() {
  const { games, winner } = theGroup().vote!;
  closePopup('picker');
  startLog(games[winner!], hereOrVoted());
}

export function VoteResult({ onAgain, onFirst }: { onAgain: () => void; onFirst: (game: string) => void }) {
  const group = useGroup();
  const { vote } = useVote();
  if (!vote || vote.winner === null) return null;
  const game = vote.games[vote.winner];
  const { first } = table.get();
  const { want, pass } = vote.tally![vote.winner];
  const owners = ownersOf(group, game);
  return (
    <div id="vote-result" className="picked">
      <p>You’re playing</p>
      <h2 id="vote-result-title" tabIndex={-1}>{game}</h2>
      <p id="result-words">{vote.rolled ? 'It was a tie, so the die decided.' : want ? `${want} wanted it${pass ? `, ${pass} passed` : ''}.` : 'Nobody had a favorite, and this one got the fewest passes.'}</p>
      <p id="result-owners" hidden={!owners.length}>{ownedBy(owners)}.</p>
      <div className="actions">
        <button id="result-log" className="button edits" type="button" onClick={logVoted}>Log this game</button>
        <TimeThisGame game={game} people={hereOrVoted()} first={first} />
        {regulars().length >= 2 && <button id="result-first" className="link" type="button" onClick={() => onFirst(game)}>Who goes first?</button>}
        <button id="result-again" className="link" type="button" onClick={onAgain}>Pick another game</button>
      </div>
      <ul id="result-tally" className="tally-list"><Tally vote={vote} /></ul>
    </div>
  );
}

// ---------- News of the vote ----------

const VOTE_SECONDS = 4;
let quietTicks = 0;
let asking = false;

/** Asks for news of the vote: often while they're looking at one, and now and then otherwise, because a friend may start one. */
export async function pollVote() {
  const { groupId: id, group: before } = page.get();
  if (document.hidden || !before || asking) return;
  if (isOnScreen('picker') && !voteShowing()) { // They're choosing from the games, so those have to be right too.
    asking = true;
    await catchUp();
    asking = false;
    return;
  }
  if (!voteShowing() && ++quietTicks < 4) return;
  quietTicks = 0;
  asking = true;
  try {
    const { vote } = await request<{ vote: Vote | null }>(`${addressOf(theGroupId())}/vote`);
    // If something else changed meanwhile, this answer may be too old.
    if (page.get().groupId === id && page.get().group === before && JSON.stringify(vote) !== JSON.stringify(before.vote)) {
      page.set({ group: { ...before, vote } });
      refreshVote();
    }
  } catch { /* The next one may get through. */ }
  asking = false;
}

export const followVotes = () => { setInterval(pollVote, VOTE_SECONDS * 1000); };
