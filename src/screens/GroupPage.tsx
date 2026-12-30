import { page, useGroup, watching } from '../group.ts';
import { Icon } from '../parts/Popup.tsx';
import { Link } from '../parts/Link.tsx';
import { standings, timedGames } from '../stats.ts';
import { useGameOn } from '../gameTimer.ts';
import { useTimerOn } from '../timer.ts';
import { count } from '../words.ts';
import { showGames } from './Games.tsx';
import { openInvite } from './Invite.tsx';
import { startLog } from './Log.tsx';
import { Nights } from './Nights.tsx';
import { openPicker } from './Picker.tsx';
import { showPlayers } from './Players.tsx';
import { Race } from './Race.tsx';
import { openRecap } from './Recap.tsx';
import { editGroupName } from './RenameGroup.tsx';
import { showRivals } from './Rivals.tsx';
import { TableButton } from './RoundTable.tsx';
import { SettingsButton } from './Settings.tsx';
import { TimerButton } from './Timer.tsx';
import { showTurnTimes } from './TurnTimes.tsx';
import { myBallot, tonightsVote } from './Vote.tsx';

export function GroupPage() {
  const group = useGroup();
  return (
    <main id="group" className={group.plays.length ? 'group' : 'group empty'}>
      <section className="race-side" aria-labelledby="group-title">
        <header>
          <Link className="logo" label="Boardmania, your groups"><img src="/icon.svg" alt="" width="36" height="36" /></Link>
          <button id="open-invite" className="button quiet" type="button" onClick={openInvite}>Invite friends</button>
          <SettingsButton />
        </header>
        <div className="group-name">
          <h1 id="group-title">{group.name}</h1>
          <button id="open-rename" className="icon-button edits" type="button" aria-label="Change the group’s name" onClick={editGroupName}><Icon path="M4 20l1-5L16 4l4 4L9 19z" /></button>
        </div>
        <p className="watching">You’re watching. This link can’t change anything.</p>
        <VoteBanner />
        <nav className="more" aria-label="More about this group">
          <button id="open-players" className="link" type="button" onClick={showPlayers}>Players</button>
          <button id="open-games" className="link" type="button" onClick={showGames}>Games</button>
          <button id="open-rivals" className="link" type="button" hidden={standings(group.plays).length < 2} onClick={() => showRivals()}>Rivals</button>
          <button id="open-picker" className="link" type="button" onClick={openPicker}>Pick a game</button>
          <button id="open-recap" className="link" type="button" onClick={() => openRecap()}>Recap</button>
          {timedGames(group.plays).length > 0 && <button id="open-turn-times" className="link" type="button" onClick={() => showTurnTimes()}>Turn times</button>}
        </nav>
        <Race />
        <LogBar />
      </section>
      <Nights />
    </main>
  );
}

/** Log a game, and the hourglass for those who want it. While a game is timed, the way back to it takes that place. */
function LogBar() {
  const timing = useGameOn();
  const on = useTimerOn() || timing;
  return (
    <div className={on ? 'log-bar' : 'log-bar edits'}>
      <button id="open-log" className="button big edits" type="button" onClick={() => startLog()}>Log a game</button>
      {timing ? <TableButton /> : on && <TimerButton />}
    </div>
  );
}

/** Says that there's a vote, and who won it. */
function VoteBanner() {
  const { group } = page.use();
  const vote = tonightsVote(group!);
  if (!vote) return null;
  const done = vote.winner !== null;
  const waiting = !done && !watching() && !myBallot(vote);
  return (
    <button id="vote-banner" className="vote-banner" type="button" onClick={openPicker}>
      <span>
        <strong>{done ? `Tonight it’s ${vote.games[vote.winner!]}` : waiting ? 'Vote on tonight’s game' : 'The vote is on'}</strong>
        <small>{done ? 'It won the vote.' : vote.voters.length ? `${count(vote.voters.length, 'vote')} so far.` : 'Nobody has voted yet.'}</small>
      </span>
    </button>
  );
}
