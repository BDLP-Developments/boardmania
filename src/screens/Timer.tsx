import { useEffect, useState } from 'react';
import { clock, inWords, LENGTHS } from '../countdown.ts';
import { useGameOn } from '../gameTimer.ts';
import { Hourglass } from '../parts/Hourglass.tsx';
import { Icon, Popup } from '../parts/Popup.tsx';
import { closePopup, showScreen } from '../popups.ts';
import { chooseLength, chooseSound, nextTurn, pauseTimer, startTimer, useTimer, watchTimer } from '../timer.ts';
import { openTable } from './RoundTable.tsx';

const openTimer = () => showScreen({ popup: 'turn-timer', title: 'timer-title', show: openTimer, first: true });

/** The small hourglass next to Log a game. Its name leaves out the time, or a screen reader would say it every second. */
export function TimerButton() {
  const { state, left, part } = useTimer();
  const names = { ready: 'Timer', running: 'Timer, running', paused: 'Timer, paused', up: 'Timer, time’s up' };
  return (
    <button id="open-timer" className={`button second ${state}`} type="button" aria-label={names[state]} onClick={openTimer}>
      <Hourglass part={state === 'ready' ? .6 : part} />
      {state !== 'ready' && <span>{clock(left)}{state === 'paused' && <small>Paused</small>}</span>}
    </button>
  );
}

export function Timer() {
  return <Popup id="turn-timer" labelledBy="timer-title">{() => <TurnTimer />}</Popup>;
}

function TurnTimer() {
  const { on, state, length, left, part, turns } = useTimer();
  const [turnsDone, setTurnsDone] = useState(turns); // Or it would spin again after every other animation.
  const [said, say] = useState({ times: 0, words: '' });
  useEffect(watchTimer, []);
  const gameOn = useGameOn();
  useEffect(() => { if (!on || gameOn) closePopup('turn-timer'); }, [on, gameOn]); // In another tab.

  const sayStarted = (time: number) => say({ times: said.times + 1, words: `Started, ${inWords(time)}` });
  const turnOver = () => { nextTurn(); sayStarted(length * 1000); };
  const start = () => { startTimer(); sayStarted(state === 'up' ? length * 1000 : left); };

  return (
    <>
      <div className="timer-head">
        <h2 id="timer-title" tabIndex={-1}>Timer</h2>
        <SoundSwitch id="timer-sound" />
      </div>
      <div className={`turn ${state}`}>
        <button id="timer-turn" type="button" aria-label="Turn the hourglass over" onClick={turnOver}>
          <Hourglass key={turns} part={part} running={state === 'running'} turned={turns > turnsDone} onTurned={() => setTurnsDone(turns)} />
        </button>
        <p id="timer-left" role="timer" aria-label={state === 'up' ? undefined : `${inWords(left)} left`}>
          {state === 'up' ? 'Time’s up!' : [...clock(left)].map((sign, at) => <span key={at} className={sign === ':' ? 'colon' : undefined}>{sign}</span>)}
        </p>
      </div>
      <SandLengths length={length} onChoose={seconds => { if (state === 'running') sayStarted(seconds * 1000); }} />
      <div className="timer-buttons">
        <button id="timer-start" className="button" type="button" onClick={state === 'running' ? pauseTimer : start}>{state === 'running' ? 'Pause' : 'Start'}</button>
        <button id="timer-next" className="button second" type="button" onClick={turnOver}>Next turn</button>
      </div>
      <button id="time-game" className="link edits" type="button" onClick={() => { closePopup('turn-timer'); openTable(); }}>Time a whole game</button>
      {/* With another key it's new to a screen reader, also when the words are the same as last time. */}
      <p className="only-heard" role="status"><span key={state === 'up' ? 'up' : said.times}>{state === 'up' ? 'Time’s up!' : said.words}</span></p>
    </>
  );
}

/** A timed game has both of these too. */
export function SoundSwitch({ id, text }: { id: string; text?: boolean }) {
  const { sound } = useTimer();
  return (
    <button id={id} className={text ? 'button second' : 'icon-button'} type="button" role="switch" aria-checked={sound} aria-label="Sound" title={sound ? 'Sound is on' : 'Sound is off'} onClick={() => chooseSound(!sound)}>
      <Icon path={`M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z${sound ? 'M15.5 9.5q2 2.5 0 5M18.5 6.5q4.5 5.5 0 11' : 'M16 9.5l5 5M21 9.5l-5 5'}`} />
      {text && (sound ? 'On' : 'Off')}
    </button>
  );
}

export function SandLengths({ length, onChoose }: { length: number; onChoose?: (seconds: number) => void }) {
  return (
    <div className="kinds lengths" role="radiogroup" aria-label="How long a turn is">
      {LENGTHS.map(seconds => (
        <label key={seconds}>
          <input type="radio" name="timer-length" aria-label={inWords(seconds * 1000)} checked={seconds === length} onChange={() => { chooseLength(seconds); onChoose?.(seconds); }} />
          <span aria-hidden="true"><b>{seconds < 60 ? seconds : seconds / 60}</b>{seconds < 60 ? 'sec' : 'min'}</span>
        </label>
      ))}
    </div>
  );
}
