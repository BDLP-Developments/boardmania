// Voting on what to play tonight. It's part of the pop-up in Picker.tsx.

import { addressOf, catchUp, onGroupChange, page, playerCalled, regulars, request, saveToGroup, signature, theGroup, theGroupId, useGroup, watching } from '../group.ts';
import { onSubmit, Problem, TaskButton } from '../parts/form.tsx';
import { busy, closePopup, drawNow, focusOn, isOnScreen, isRunning, problemIn, release, setProblem, showScreen } from '../popups.ts';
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

interface Ballot {
  /** Which vote it's for. */
  vote: string;
  /** One for each game. */
  marks: Mark[];
  /** Whether they're changing a vote they sent. */
  again: boolean;
  /** Whether it asks if they really want to call the vote off. */
  callingOff: boolean;
}

const ballot = createStore<Ballot>({ vote: '', marks: [], again: false, callingOff: false });

/** The vote that's on, or how it ended, until they've played the game that won. An older server doesn't send any. */
export function tonightsVote({ vote, changes = [], plays }: Group): Vote | null {
  if (!vote || vote.winner === null) return vote || null;
  const won = same(vote.games[vote.winner]);
  const played = changes.some(({ play, kind, at }) => kind === 'logged' && at > vote.at && plays.some(({ id, game }) => id === play && same(game) === won));
  return played ? null : vote;
}

export const myBallot = (vote: Vote) => vote.mine.find(({ name }) => same(name) === same(signature()));

type VoteScreen = 'vote-form' | 'vote-wait' | 'vote-result';

/** Which screen shows the vote now. */
function voteScreen(vote: Vote): VoteScreen {
  if (vote.winner !== null) return 'vote-result';
  return watching() || (myBallot(vote) && !ballot.get().again) ? 'vote-wait' : 'vote-form';
}

let instead = () => {};
/** What to show if there's no vote. */
export const onNoVote = (then: () => void) => { instead = then; };

export function showVote() {
  const vote = tonightsVote(theGroup());
  if (!vote) return instead();
  if (ballot.get().vote !== vote.id) ballot.set({ vote: vote.id, marks: vote.games.map(() => 'ok'), again: false });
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
      if (screen === 'vote-wait') ballot.set({ again: false });
      showVote();
    },
    // Nothing comes before a vote, except on the way to changing your own.
    first: screen !== 'vote-form' || !ballot.get().again,
  });
}

const voteShowing = () => (['vote-form', 'vote-wait', 'vote-result'] as const).some(screen => isOnScreen('picker', screen));

/** Goes to another screen when the vote needs one. What friends did meanwhile shows by itself, without touching what they're filling in. */
function refreshVote() {
  if (!page.get().group || !voteShowing()) return;
  const vote = tonightsVote(theGroup());
  if (!vote) {
    closePopup('picker');
    toast('That vote is over.');
  } else if (vote.id !== ballot.get().vote || !isOnScreen('picker', voteScreen(vote))) showVote();
}
onGroupChange(refreshVote);

const voteAsSomeoneElse = () => askWhoIAm(refreshVote, regulars(), true);

// ---------- Voting ----------

const clearMarks = () => ballot.set({ marks: ballot.get().marks.map(() => 'ok') });

async function sendVote() {
  const { vote, marks, again } = ballot.get();
  if (!signature()) await new Promise(resolve => { askWhoIAm(resolve, regulars(), true); });
  if (!page.get().group) return;
  const name = signature();
  if (!name || theGroup().vote?.id !== vote || !isOnScreen('picker')) return; // A vote needs a name, so nobody votes twice.
  ballot.set({ again: false }); // So the reply shows how it's going.
  try {
    await saveToGroup('PUT ballot', { vote, name, marks });
    // Someone else may vote on this phone next. But friends' news can come before this answer, so they may be changing theirs already.
    if (ballot.get().marks === marks) clearMarks();
  } catch (error) {
    ballot.set({ again: again || ballot.get().again });
    await catchUp(); // It may be over.
    refreshVote(); // News may have shown how it's going meanwhile. What they filled in is still there to send again.
    throw error;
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
  const me = signature();
  const voted = myBallot(vote);
  const elsewhere = me && !voted && vote.voters.some(name => same(name) === same(me));
  const mark = (index: number, value: Mark) => ballot.set({
    marks: ballot.get().marks.map((old, at) => (at === index ? value : old)),
    again: ballot.get().again || isRunning('picker/send'), // What they change while it's being sent isn't in there, so they stay here to send that too.
  });
  return (
    <form id="vote-form" noValidate onSubmit={onSubmit(() => busy('picker/send', sendVote, problemIn('vote-error')))}>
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
  ballot.set({ marks: [...myBallot(theGroup().vote!)!.marks], again: true });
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
          <button id="wait-other" className="link" type="button" onClick={() => { clearMarks(); voteAsSomeoneElse(); }}>Someone else votes on this device</button>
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
