import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { newBank, remaining, tapBank, toggleAll, type Bank } from '../bank.ts';
import { clock } from '../countdown.ts';
import { getReady, play, useClock, useTable } from '../gameTimer.ts';
import { useGroup } from '../group.ts';
import { Hourglass } from '../parts/Hourglass.tsx';
import { lookOf, Piece } from '../parts/pieces.tsx';
import { CloseButton, Popup } from '../parts/Popup.tsx';
import { closePopup, isOnScreen } from '../popups.ts';
import { edgeOf, MOST_AROUND, turnToSeat, type Setup } from '../roundTable.ts';
import type { TimedGame } from '../timedGame.ts';
import { SoundSwitch } from './Timer.tsx';

export function minutesFor({ limits, order }: Setup) {
  const byName = new Map(limits);
  return order.map(name => byName.get(name) ?? 10);
}

export function TimerMode({ bank }: { bank: boolean }) {
  return <div className="timer-modes" role="group" aria-label="Timer mode" aria-describedby="mode-hint">
    <div>
      <button type="button" aria-pressed={!bank} onClick={() => bank && getReady({ limits: undefined })}>Classic mode</button>
      <button type="button" aria-pressed={bank} onClick={() => !bank && getReady({ limits: [] })}>Bank mode</button>
    </div>
    <small id="mode-hint" aria-live="polite">{bank ? 'Each player gets a bank of time to use however they choose.' : 'The timer resets each turn.'}</small>
  </div>;
}

export function BankLimits() {
  const { setup, game } = useTable();
  useEffect(() => {
    if ((game || !setup.limits) && isOnScreen('bank-limits')) closePopup('bank-limits');
  }, [game, setup.limits]);
  const minutes = minutesFor(setup);
  return <Popup id="bank-limits" labelledBy="bank-limits-title">{() =>
    <form onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      getReady({ limits: setup.order.map((name, i) => [name, Number(data.get(String(i)))]) });
      closePopup('bank-limits');
    }}>
      <h2 id="bank-limits-title" tabIndex={-1}>Bank mode</h2>
      <p>Give each player a bank of time to use however they choose throughout the game. Unused time carries over between turns.</p>
      {setup.order.map((name, i) => <label key={name}>
        <span>{name}</span>
        <input type="number" inputMode="numeric" name={String(i)} min={1} max={99} required defaultValue={minutes[i]} />
      </label>)}
      <div className="save-bar"><button type="submit" className="button big">Save times</button></div>
    </form>
  }</Popup>;
}

const LABEL = 18; // Room for Running or Paused outside a clock, whichever way it's turned.

// Try smaller clocks before giving up the oval. Include the status badges and the center controls.
function positions(count: number, width: number, height: number) {
  if (count > MOST_AROUND || !width || !height) return null;
  const middle = { x: width / 2, y: height / 2 - 4 };
  const controls = height >= 610 ? 148 : height <= 480 ? 78 : 110;
  const largest = Math.min(154, Math.floor((width - 150) / 2));
  for (let size = largest; size >= 68; size -= 2) {
    const wide = (width - size) / 2 - LABEL;
    const high = (height - size) / 2 - LABEL;
    const along = edgeOf(middle, wide, high, Math.min(high, wide));
    const points = Array.from({ length: count }, (_, i) => along(i / count));
    const fits = points.every((p, i) => {
      const q = points[(i + 1) % count];
      if (count > 1 && Math.hypot(p.x - q.x, p.y - q.y) < size + 20) return false;
      return Math.abs(p.x - middle.x) > size / 2 + 65 || Math.abs(p.y - middle.y) > size / 2 + controls;
    });
    if (fits) return { size, points: points.map(p => ({ ...p, angle: turnToSeat(middle, p) })) };
  }
  return null;
}

function changeBanks(rule: (banks: Bank[], now: number) => Bank[]) {
  play((game, now) => {
    if (!game.banks || game.ended) return game;
    const banks = rule(game.banks, now);
    return banks === game.banks ? game : { ...game, banks };
  });
}

interface Props {
  game: TimedGame;
  banks: Bank[];
  onEnd: () => void;
}

export function BankTable({ game, banks, onEnd }: Props) {
  const group = useGroup();
  const { now } = useClock();
  const [flip, setFlip] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const field = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<ReturnType<typeof positions>>(null);
  useLayoutEffect(() => {
    const node = field.current!;
    const fit = () => setLayout(positions(banks.length, node.clientWidth, node.clientHeight));
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    fit();
    return () => observer.disconnect();
  }, [banks.length]);

  const left = banks.map(b => remaining(b, now));
  const running = banks.map((b, i) => b.since !== undefined && left[i] > 0);
  const count = running.filter(Boolean).length;
  const held = banks.some(b => b.held);
  const ready = !banks.some(b => b.turns);
  const over = !left.some(Boolean);
  const alarms = game.order.filter((_, i) => !left[i] && !banks[i].dismissed);
  const alert = alarms.length > 0;
  const status = alert ? (alarms.length === 1 ? `${alarms[0]}’s time is up!` : 'Time’s up!')
    : over ? 'Time’s up!' : ready ? 'Bank mode' : held ? 'Paused' : count ? `${count} running` : 'All paused';
  const master = () => {
    if (alert) changeBanks((all, at) => all.map(b => remaining(b, at) ? b : { ...b, dismissed: true }));
    else if (over) setConfirm(true);
    else changeBanks(toggleAll);
  };

  return <>
    <div className="table-head">
      <h2 id="round-table-title" tabIndex={-1}>{game.game}</h2>
      <CloseButton popup="round-table" />
    </div>
    <div ref={field} data-oval={banks.length <= MOST_AROUND} className={layout ? 'bank-field' : 'bank-field rows'} style={{ '--diameter': `${layout?.size ?? 86}px` } as CSSProperties}>
      <div className="tabletop">
        <Hourglass part={Math.max(...banks.map((b, i) => left[i] / b.limit))} running={count > 0} />
        <strong role="status">{status}</strong>
        <button id="round-table-middle" type="button" className={alert ? 'button danger' : 'button'} onClick={master}>
          {alert ? 'Got it' : over ? 'Reset' : held ? 'Resume' : count ? 'Pause all' : 'Start all'}
        </button>
        <small>{alert ? 'Tap the icon to dismiss.' : over ? 'No time left.' : 'Tap your icon to pause or resume your time.'}</small>
      </div>
      <div className="bank-seats">
        {game.order.map((name, i) => {
          const point = layout?.points[i];
          const up = !left[i];
          const flashing = up && !banks[i].dismissed;
          const angle = flip && point ? point.angle : 0;
          return <button key={name} type="button" className={`bank-seat c${lookOf(group, name).color}${flashing ? ' flashing' : ''}`}
            style={point && { left: point.x, top: point.y, transform: `translate(-50%, -50%) rotate(${angle}deg)` }}
            disabled={!flashing && (ready || held || up)}
            onClick={() => changeBanks((all, at) => flashing ? all.map((b, j) => i === j ? { ...b, dismissed: true } : b) : tapBank(all, i, at))}>
            <Piece name={name} />
            <b>{name}</b>
            <span>{clock(left[i])}</span>
            {!ready && <small className={up ? 'expired' : running[i] ? 'running' : ''}>{up ? 'Time’s up' : running[i] ? 'Running' : 'Paused'}</small>}
          </button>;
        })}
      </div>
    </div>
    <div className="dock">
      {confirm ? <div className="reset-bank">
        <strong>Reset everyone’s time?</strong>
        <button className="link" type="button" onClick={() => setConfirm(false)}>Cancel</button>
        <button className="button danger" type="button" onClick={() => {
          changeBanks(all => all.map(b => newBank(b.limit / 60000)));
          setConfirm(false);
        }}>Reset</button>
      </div> : <>
        <div className="trio">
          <SoundSwitch id="bank-sound" text />
          <button className="button second" type="button" disabled={!layout} onClick={() => setFlip(!flip)}>{flip ? 'Face me' : 'Turn icons'}</button>
          <button className="button second" type="button" disabled={ready} onClick={() => setConfirm(true)}>Reset</button>
        </div>
        <div className="dock-links"><button id="table-end" className="link" type="button" onClick={onEnd}>End the game</button></div>
      </>}
    </div>
  </>;
}
