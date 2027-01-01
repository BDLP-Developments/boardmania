import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { BankTable, BankLimits, TimerMode, minutesFor } from './BankTable.tsx';
import { gameCalled } from '../draft.ts';
import { createDrag, isCalm } from '../drag.ts';
import { clearTable, getReady, play, seatsLastTime, startGame, theTable, useTable, useTurn, watchTable } from '../gameTimer.ts';
import { page, playerCalled, regulars, theGroup, useGroup, watching } from '../group.ts';
import { Chip, onSubmit, Problem } from '../parts/form.tsx';
import { LayeredHourglass } from '../parts/Hourglass.tsx';
import { followMoreBelow } from '../parts/fade.ts';
import { Die, lookOf, Piece } from '../parts/pieces.tsx';
import { CloseButton, Icon, Popup } from '../parts/Popup.tsx';
import { closePopup, dialogOf, drawNow, focusOn, isOnScreen, markSaved, nameX, openPopup, setProblem, setRules, showScreen } from '../popups.ts';
import { MOST_PLAYERS, moved, perTurn, sandLeft, seatedFrom, seatsFor, type Point, type Setup, type TableTop } from '../roundTable.ts';
import { inventoryGames, recentGames, matchingGames, nameWords, same } from '../stats.ts';
import { answered, doubtsOf, ended, givenTo, nextOf, passed, paused, questionsOf, reopened, reordered, resumed, skipped, takenOut, totalsFor, undone, type Question } from '../timedGame.ts';
import { theme } from '../theme.ts';
import { turnOnTimer, useTimer, useTimerOn } from '../timer.ts';
import { toast } from '../toast.ts';
import { count, namesIn } from '../words.ts';
import { logTimedGame, tonight } from './Log.tsx';
import { SandLengths, SoundSwitch } from './Timer.tsx';


/** They ended the game on this screen just now, so the X goes back to it. Coming in later, it closes the screen. */
let justEnded = false;

export const openTable = () => {
  justEnded = false;
  showScreen({ popup: 'round-table', title: 'round-table-title', show: openTable, first: true });
};

setRules('round-table', { back: () => justEnded && keepPlaying() });

function keepPlaying(): boolean {
  justEnded = false;
  if (!play(reopened)) return false;
  nameX('round-table', false);
  focusOn('round-table-middle');
  return true;
}

export function RoundTable() {
  return <>
    <Popup id="round-table" className="round-table" labelledBy="round-table-title" corner="none">{() => <TableContents />}</Popup>
    <BankLimits />
  </>;
}

function TableContents() {
  const { game } = useTable();
  useEffect(watchTable, []);
  if (game?.banks && !game.ended) return <div className="table-view bank-view">
    <Background color="plain" />
    <BankTable game={game} banks={game.banks} onEnd={endGame} />
  </div>;
  return <WholeTable />;
}

function endGame() {
  play(ended);
  justEnded = true;
  nameX('round-table', true);
  focusOn('round-table-title');
}

/** The way back, on the group's page. Its name leaves out the time, or a screen reader would say it every second. */
export function TableButton() {
  const { game } = useTable();
  const { spent, length } = useTurn();
  if (!game) return null;
  if (game.banks && !game.ended) return <button id="open-table" className="button second" type="button" aria-label={`Back to ${game.game}, Bank mode`} onClick={openTable}>Clocks</button>;
  const { who, since } = game;
  const isPaused = since === undefined && !game.ended;
  return (
    <button id="open-table" className={`button second${since !== undefined && spent >= length * 1000 ? ' up' : ''}`} type="button" aria-label={game.ended ? `Back to ${game.game}, which has ended` : `Back to ${game.game}, ${who}’s turn${isPaused ? ', paused' : ''}`} onClick={openTable}>
      <Piece name={who} />
      <span>{game.ended ? 'Over' : sandLeft(spent, length)}{isPaused && <small>Paused</small>}</span>
    </button>
  );
}

// ---------- The whole screen ----------

/** Who sits where, before the first turn and after it. */
const orderNow = () => theTable().game?.order ?? theTable().setup.order;

/** Whoever they chose or rolled, or else the one at the top. */
const starterOf = ({ order, first }: { order: string[]; first: string }) => (order.includes(first) ? first : order[0] ?? '');

function changeOrder(order: string[]) {
  if (theTable().game) play(game => reordered(game, order));
  else getReady({ order });
}

/** Such as "Mira now goes after Otis". */
const newPlace = (order: string[], name: string) => `${name} now goes after ${order.at(order.indexOf(name) - 1)}`;

/** On a small phone, everything on the table has to be smaller to stay clear of the pieces. */
const isShort = ({ around, height }: TableTop & { around: boolean }) => height < (around ? 300 : 130);

/** With more than 8 people on a short screen, there's only room for two lines on the table. */
const isFlat = ({ around, height }: TableTop & { around: boolean }) => !around && height < 100;

/** Words for a screen reader. With another key they're new to it, also when they're the same as last time. */
function useSaid() {
  const [said, setSaid] = useState({ times: 0, words: '' });
  const say = (words: string) => setSaid(({ times }) => ({ times: times + 1, words }));
  return { say, said: <p className="only-heard" role="status"><span key={said.times}>{said.words}</span></p> };
}

function WholeTable() {
  const { game, setup, turns } = useTable();
  page.use(); // Pieces, and the font may only have loaded since.
  const { say, said } = useSaid();
  const [, redraw] = useState(0);
  const [top, setTop] = useState<TableTop & { around: boolean }>();
  const [listed, setListed] = useState<string[]>([]);
  const view = useRef<HTMLDivElement>(null);
  const middle = useRef<HTMLButtonElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const spot = useRef<HTMLDivElement>(null);
  const drag = useRef<ReturnType<typeof createDrag>>(null);
  const cameFrom = useRef<{ name: string } & Point>(undefined);
  const lastTop = useRef<TableTop>(undefined);

  const mode = !game ? 'set' : game.ended ? 'end' : 'play';
  const order = game?.order ?? setup.order;
  const enough = order.length > 1;
  const bank = mode === 'set' && !!setup.limits;
  const minutes = bank ? minutesFor(setup) : [];
  const now = mode === 'play' ? game!.who : mode === 'set' && !bank && enough ? starterOf(setup) : '';
  // Someone who moves gets their new place in the page once nothing moves any more, for Tab and screen readers.
  const shown = [...listed.filter(name => order.includes(name)), ...order.filter(name => !listed.includes(name))];
  const totals = mode === 'end' ? totalsFor(game!, order) : [];

  const lastMode = useRef(mode);
  useEffect(() => { // It was logged after all, or another tab did something with it.
    if (lastMode.current === 'end' && mode === 'set' && isOnScreen('round-table')) closePopup('round-table');
    lastMode.current = mode;
  }, [mode]);

  useLayoutEffect(() => {
    drag.current ??= createDrag(box.current!, spot.current!, {
      canMove: () => !theTable().game?.ended,
      onTap: tapPiece,
      onOrder: (next, name) => {
        changeOrder(next);
        say(newPlace(next, name));
        redraw(times => times + 1); // Also if it wasn't allowed, so the piece goes back.
      },
      onStill: () => setListed(before => (before.join('\n') === orderNow().join('\n') ? before : [...orderNow()])),
    });
    const { clientWidth, clientHeight } = view.current!;
    if (!clientWidth) return;
    const { offsetLeft, offsetTop } = dock.current!;
    const isBeside = offsetLeft > clientWidth / 2; // On a phone that's held sideways.
    const width = isBeside ? offsetLeft : clientWidth;
    const seats = seatsFor(order.length, width, mode === 'set' ? 122 : 66, isBeside ? clientHeight - 10 : offsetTop - 6, mode === 'set' ? 44 : 60);
    drag.current.follow(order, seats, { now, from: cameFrom.current });
    cameFrom.current = undefined;
    // Words on the table stay clear of the names next to it.
    const room = seats.around && order.length > 2 ? Math.min(seats.top.room, width - 2 * (drag.current.widest() + 12)) : seats.top.room;
    const next = { ...seats.top, room, around: seats.around };
    if (JSON.stringify(next) !== JSON.stringify(top)) setTop(next);
  });

  useEffect(() => {
    const watcher = new ResizeObserver(() => redraw(times => times + 1));
    watcher.observe(view.current!);
    return () => {
      watcher.disconnect();
      drag.current?.stop();
      drag.current = null;
    };
  }, []);

  // The table grows and shrinks with the room there is.
  useLayoutEffect(() => {
    const was = lastTop.current;
    lastTop.current = top;
    if (!top || !was || was.round !== top.round || isCalm()) return;
    const [x, y] = [was.x + was.width / 2 - top.x - top.width / 2, was.y + was.height / 2 - top.y - top.height / 2];
    middle.current!.animate([{ transform: `translate(${x}px,${y}px) scale(${was.width / top.width},${was.height / top.height})` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.9,.3,1)' });
  }, [top?.x, top?.y, top?.width, top?.height]);

  // ---------- What a tap does ----------

  const sayTurn = () => say(`${theTable().game!.who}’s turn`);

  function tapPiece(name: string) {
    const table = theTable();
    if (!table.game) return standUp(name);
    const wasOut = table.game.out.includes(name);
    if (!play((game, time) => givenTo(game, name, time))) return;
    sayTurn();
    if (wasOut) toast(`${name} is back in.`);
  }

  function tapMiddle() {
    if (bank) {
      openPopup('bank-limits');
      return focusOn('bank-limits-title');
    }
    const { game: playing, setup: ready } = theTable();
    if (!playing) {
      const others = ready.order.filter(name => name !== starterOf(ready)); // Rolling again always gives someone else.
      const first = others[Math.floor(Math.random() * others.length)];
      getReady({ first });
      say(`${first} starts`);
    } else if (playing.since === undefined) pauseOrGoOn();
    else if (play(passed)) sayTurn();
  }

  function pauseOrGoOn() {
    const stops = theTable().game!.since !== undefined;
    play(stops ? paused : resumed);
    say(stops ? 'Paused' : 'Going on');
  }

  function skip() {
    const { who } = theTable().game!;
    if (nextOf(theTable().game!) === who) return toast(`${who} is the only one left.`);
    play(skipped);
    sayTurn();
    toast(`${who} was skipped.`, { label: 'They’re out', onClick: () => {
      if (play((game, time) => takenOut(game, who, time))) toast(`${who} is out. Tap their piece to bring them back.`);
    } });
  }

  function undo() {
    if (!play(undone)) return;
    const { who, past } = theTable().game!;
    if (!past.length) focusOn('round-table-middle'); // Undo can't be tapped now.
    sayTurn();
    toast(`Back to ${who}. Their time ran on.`);
  }

  function sitDown(name: string, button: HTMLElement) {
    const { left, top: high, width } = button.getBoundingClientRect();
    const place = view.current!.getBoundingClientRect();
    if (theTable().setup.order.length >= MOST_PLAYERS) return toast('That’s a big table! A game can have up to 20 players.');
    cameFrom.current = { name, x: left - place.left + width / 2, y: high - place.top + 34 };
    const at = [...button.parentElement!.children].indexOf(button);
    const hadFocus = document.activeElement === button;
    drawNow(() => getReady({ order: [...theTable().setup.order, name] }));
    if (hadFocus) (dock.current!.querySelectorAll<HTMLElement>('.tray button')[at])?.focus();
    say(`${name} sits down`);
  }

  function standUp(name: string) {
    const { order: before } = theTable().setup;
    const hadFocus = box.current!.contains(document.activeElement);
    drawNow(() => getReady({ order: before.filter(other => other !== name) }));
    if (hadFocus) focusOn('round-table-title');
    say(`${name} left the table`);
  }

  function start() {
    const { game: name, order: seated } = theTable().setup;
    if (!name) return toast('Tap the game you’re playing.');
    if (seated.length < 2) return toast('Tap at least two people.');
    if (bank) {
      startGame(seated[0], minutesFor(theTable().setup));
      return focusOn('round-table-middle');
    }
    startGame(starterOf(theTable().setup));
    focusOn('round-table-middle');
    sayTurn();
  }

  function logIt() {
    closePopup('round-table');
    logTimedGame();
  }

  function throwAway() {
    const putBack = clearTable();
    closePopup('round-table');
    toast('Gone. Nothing was logged.', { label: 'Bring it back', onClick: putBack });
  }

  // ---------- What it looks like ----------

  const labels = { set: (name: string) => `${name}, tap to take them off`, play: (name: string) => (name === now ? `${name}, it’s their turn` : `${name}, give them the turn`), end: (name: string) => `${name}, ${totalOf(name) ? `${perTurn(totalOf(name)!, true)} a turn` : 'no turns'}` };
  const totalOf = (name: string) => totals[order.indexOf(name)];
  const middleLabel = mode === 'play' ? (game!.since === undefined ? 'Go on' : `End ${now}’s turn. Then ${nextOf(game!)}`) : mode === 'set' && enough ? `${now} starts. Roll for who starts` : undefined;

  return (
    <div ref={view} className="table-view" data-mode={mode}>
      <Background color={game ? `c${lookOf(theGroup(), game.who).color}` : 'plain'} />
      <div className="table-head">
        <h2 id="round-table-title" tabIndex={-1}>{mode === 'set' ? 'Set the table' : mode === 'end' ? 'That’s the game!' : game!.game}</h2>
        <CloseButton popup="round-table" />
      </div>
      {mode === 'set' && <GameChips />}
      <button
        ref={middle}
        id="round-table-middle"
        className={`tabletop${top && !top.around ? ' wide' : ''}${top && isShort(top) ? ' short' : ''}${top && isFlat(top) ? ' flat' : ''}`}
        type="button"
        disabled={mode === 'end' || (mode === 'set' && !enough)}
        aria-label={bank && enough ? 'Adjust time per player' : middleLabel}
        onClick={tapMiddle}
        style={top && { left: top.x, top: top.y, width: top.width, height: top.height, borderRadius: top.round, '--room': `${top.room}px` } as CSSProperties}
      >
        {top && (mode === 'play' ? <Turn top={top} turns={turns} /> : bank && enough ? <>
          <strong className="bank-minutes">{minutes.every(n => n === minutes[0]) ? `${minutes[0]} min each` : 'Custom times'}</strong>
          <small>Tap to adjust</small>
        </> : mode === 'set' ? <Starter name={enough ? now : ''} die={top.height > (top.around ? 200 : 110)} hint={top.height > 70} /> : <Slowest order={order} totals={totals} />)}
      </button>
      <div ref={spot} className="spot" aria-hidden="true" />
      <div ref={dock} className="dock">
        {mode === 'set' && <><Tray onSit={sitDown} /><TimerMode bank={bank} /><button id="table-start" className="button big" type="button" onClick={start}>Start playing</button></>}
        {mode === 'play' && (
          <div className="trio">
            <button id="table-undo" className="button second" type="button" disabled={!game!.past.length} aria-label="Undo the last turn" onClick={undo}>Undo</button>
            <button id="table-pause" className="button second" type="button" onClick={pauseOrGoOn}>{game!.since === undefined ? 'Go on' : 'Pause'}</button>
            <button id="table-skip" className="button second" type="button" aria-label={`Skip ${now}`} onClick={skip}>Skip</button>
          </div>
        )}
        {mode === 'end' && <><WhatCounts /><button id="table-log" className="button big" type="button" onClick={logIt}>Log this game</button></>}
        <div className="dock-links">
          {mode === 'set' && enough && <SameAsLastTime onSeated={() => say('Everyone sits as last time')} />}
          {mode !== 'end' && <button id="open-order" className="link" type="button" disabled={!enough} onClick={openOrder}>Change the order</button>}
          {mode === 'play' && <button id="table-end" className="link" type="button" onClick={endGame}>End the game</button>}
          {mode === 'end' && <button id="table-go-on" className="link" type="button" onClick={keepPlaying}>Keep playing</button>}
          {mode === 'end' && <button id="table-drop" className="link" type="button" onClick={throwAway}>Don’t keep it</button>}
        </div>
      </div>
      <div ref={box} className={`tokens${top?.around ? '' : ' in-rows'}`} role="group" aria-label={mode === 'end' ? 'Time per turn' : 'Who sits where. Use the arrow keys on a piece to move it.'}>
        {shown.map(name => (
          <button key={name} className={`token${name === now ? ' now' : ''}${game?.out.includes(name) ? ' out' : ''}`} type="button" data-name={name} aria-label={`${labels[mode](name)}${game?.out.includes(name) ? ', out' : ''}`}>
            <span className="lift" /><span className="disc"><Piece name={name} /></span><span className="ring" />
            <em>{mode === 'end' ? totalOf(name) ? perTurn(totalOf(name)!) : 'no turns' : name}</em>
          </button>
        ))}
      </div>
      {said}
    </div>
  );
}

/** The color of whoever's turn it is. A new one fades in on top of the last, so only its opacity changes. */
function Background({ color }: { color: string }) {
  const [sheets, setSheets] = useState([{ color, id: 0 }]);
  const last = sheets.at(-1)!;
  if (last.color !== color) setSheets([...sheets.slice(-3), { color, id: last.id + 1 }]);
  const box = useRef<HTMLDivElement>(null);
  theme.use();
  // Safari shows the color of the screen itself, and of the page behind it, next to its own bars.
  useEffect(() => {
    const now = getComputedStyle(box.current!.lastElementChild!).backgroundColor;
    for (const node of [document.documentElement, dialogOf('round-table')]) node.style.backgroundColor = now;
  });
  useEffect(() => () => { document.documentElement.style.backgroundColor = ''; }, []);
  return (
    <div ref={box} className="sheets" aria-hidden="true">
      {sheets.map(sheet => <i key={sheet.id} className={`${sheet.color}${sheet.id ? ' fresh' : ''}`} onAnimationEnd={() => setSheets(all => all.filter(({ id }) => id >= sheet.id))} />)}
    </div>
  );
}

// ---------- In the middle of the table ----------

function Turn({ top, turns }: { top: TableTop & { around: boolean }; turns: number }) {
  const { game } = useTable();
  const { spent, length } = useTurn();
  const glass = useRef<HTMLSpanElement>(null);
  const seen = useRef(turns);
  useEffect(() => {
    if (seen.current !== turns && !isCalm()) glass.current?.firstElementChild?.animate([{ transform: 'rotate(-180deg)' }, { transform: 'none' }], { duration: 600, easing: 'cubic-bezier(.4,0,.3,1.2)' });
    seen.current = turns;
  }, [turns]);
  const { who, since } = game!;
  const isPaused = since === undefined;
  const isUp = spent >= length * 1000;
  const longest = Math.max(...nameWords(who).map(word => [...word].length));
  return (
    <span className={`sand-side${isPaused ? ' paused' : isUp ? ' up' : ''}`}>
      {!(top.around && top.height < 240) && !isFlat(top) && <span ref={glass}><LayeredHourglass part={Math.max(0, 1 - spent / (length * 1000))} running={!isPaused && !isUp} height={isShort(top) ? 46 : Math.max(56, Math.min(98, top.height - (top.around ? 190 : 40)))} /></span>}
      <span className="turn-words">
        <span id="turn-left" className="turn-left">{sandLeft(spent, length)}</span>
        <strong style={{ fontSize: Math.min(isShort(top) ? 19 : 23, Math.floor(top.room / longest / .62)) }}>{who}</strong>
        <small>{isPaused ? 'Paused. Tap to go on' : top.room < 150 || isShort(top) ? `Then ${nextOf(game!)}` : `Tap when done. Then ${nextOf(game!)}`}</small>
      </span>
    </span>
  );
}

function Starter({ name, die, hint }: { name: string; die: boolean; hint: boolean }) {
  if (!name) return <><strong>Who’s playing?</strong><small>Tap everyone below, clockwise</small></>;
  return <>{die && <Die />}<strong>{`${name} starts`}</strong>{hint && <small>Tap to roll for it</small>}</>;
}

function Slowest({ order, totals }: { order: string[]; totals: ReturnType<typeof totalsFor> }) {
  const timed = order.flatMap((name, at) => (totals[at] ? [{ name, total: totals[at], average: totals[at].ms / totals[at].turns }] : [])).sort((a, b) => b.average - a.average);
  if (timed.length < 2) return <strong>Not much to compare yet</strong>;
  return <><small>Longest turns</small><strong className="slowest">{timed[0].name}</strong><small>{`${perTurn(timed[0].total, true)} on average`}</small></>;
}

// ---------- At the end ----------

const WHY = { forgotten: 'turn', last: 'last turn', skipped: 'skipped turn' };

/** Turns that may not have been real ones. Nobody has to answer, because each starts with what's most likely. */
function WhatCounts() {
  const { game } = useTable();
  const [open, setOpen] = useState(false);
  const doubts = doubtsOf(game!);
  const skips = questionsOf(game!).filter(({ why }) => why === 'skipped');
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => (box.current ? followMoreBelow(box.current, [list.current!], setMore) : undefined), []);
  useEffect(() => { // On a small screen they would open out of sight.
    if (open) box.current!.scrollTop = (list.current!.children[doubts.length] as HTMLElement).offsetTop - list.current!.offsetTop;
  }, [open]);
  const row = ({ at, who, ms, why, counts }: Question) => (
    <label key={at}>
      <input type="checkbox" checked={counts} onChange={event => play(now => answered(now, at, event.target.checked))} />
      <span>{`${who}’s ${WHY[why]}, ${perTurn({ ms, turns: 1 }, true)}`}{why === 'forgotten' && <small>Did they forget the phone?</small>}</span>
    </label>
  );
  if (!doubts.length && !skips.length) return null;
  return (
    <div className="what-counts" role="group" aria-labelledby="what-counts-title">
      <header>
        <h3 id="what-counts-title">Which turns count?</h3>
        {skips.length > 0 && <button className="link" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{count(skips.length, 'skipped turn')}</button>}
      </header>
      <div ref={box} className={more ? 'has-more' : undefined}><div ref={list}>{doubts.map(row)}{open && skips.map(row)}</div></div>
    </div>
  );
}

// ---------- Starting from Pick a game ----------

/** What to put on the table once they've said what happens to the game that's there. */
let toTime: Pick<Setup, 'game' | 'order' | 'first'> = { game: '', order: [], first: '' };

/** `people` are in lower case, and `first` is whoever the die chose to start, if anyone. */
export function TimeThisGame({ game, people, first }: { game: string; people: string[]; first: string }) {
  const on = useTimerOn();
  const time = () => {
    if (watching()) return;
    const everyone = (people.length ? people : tonight()).map(playerCalled).filter(Boolean); // Just as when they log it.
    toTime = { game, ...seatedFrom(everyone, first) };
    if (!theTable().game) return setTheTable();
    openPopup('table-taken');
    focusOn('table-taken-title');
  };
  return (
    <button className="button second time-this edits" type="button" onClick={time}>
      <span>Time this game{!on && <small>Turns on this phone’s hourglass</small>}</span>
    </button>
  );
}

function setTheTable() {
  turnOnTimer();
  getReady(toTime);
  closePopup('picker');
  openTable();
}

/** Asks before a game that's still on this phone makes way for another one. */
export function TableTaken() {
  return <Popup id="table-taken" labelledBy="table-taken-title">{() => <Taken />}</Popup>;
}

function Taken() {
  const { game } = useTable();
  useEffect(() => { if (!game) closePopup('table-taken'); }, [game]); // Another tab logged it.
  if (!game) return null;
  const goBack = () => {
    closePopup('table-taken');
    closePopup('picker');
    openTable();
  };
  const replace = () => {
    const putBack = clearTable();
    closePopup('table-taken');
    setTheTable();
    toast('Gone. Nothing was logged.', { label: 'Bring it back', onClick: putBack });
  };
  return (
    <>
      <h2 id="table-taken-title" tabIndex={-1}>{game.ended ? `${game.game} isn’t logged yet` : `You’re still timing ${game.game}`}</h2>
      <p>{`To time ${toTime.game} now, the turns so far have to go.`}</p>
      <div className="actions">
        <button className="button" type="button" onClick={goBack}>Back to the game</button>
        <button className="link" type="button" onClick={replace}>Throw them away</button>
      </div>
    </>
  );
}

// ---------- Getting ready ----------

/** Only there if exactly these people were timed on this phone before, and sit in another order now. */
function SameAsLastTime({ onSeated }: { onSeated: () => void }) {
  useGroup();
  useTable();
  const order = seatsLastTime();
  if (!order) return null;
  const sit = () => {
    getReady({ order });
    focusOn('round-table-title');
    onSeated();
  };
  return <button id="same-seats" className="link" type="button" onClick={sit}>Same as last time</button>;
}

function GameChips() {
  const group = useGroup();
  const { setup } = useTable();
  const recent = recentGames(group);
  const games = !setup.game || recent.some(name => same(name) === same(setup.game)) ? recent : [setup.game, ...recent];
  return (
    <div className="game-chips" role="group" aria-label="Game">
      {games.map(name => <Chip key={same(name)} name={name} pressed={same(name) === same(setup.game)} onClick={() => getReady({ game: name })} />)}
      <button id="other-game" type="button" onClick={openOtherGame}>{games.length ? 'Another game' : 'Which game?'}</button>
    </div>
  );
}

function Tray({ onSit }: { onSit: (name: string, button: HTMLElement) => void }) {
  useGroup();
  const { setup } = useTable();
  const known = regulars();
  const everyone = [...known, ...setup.guests.filter(name => !known.some(other => same(other) === same(name)))];
  const free = everyone.filter(name => !setup.order.some(other => same(other) === same(name)));
  return (
    <div className="tray" role="group" aria-label="Who’s playing">
      {free.map(name => <button key={name} type="button" aria-label={`${name} is playing`} onClick={event => onSit(name, event.currentTarget)}><Piece name={name} /><span>{name}</span></button>)}
      <button id="new-at-table" className="someone-new" type="button" onClick={openNewPlayer}><Icon path="M12 5v14M5 12h14" /><span>Someone new</span></button>
    </div>
  );
}

function openOtherGame() {
  setProblem('table-game-error');
  openPopup('table-game');
  focusOn('table-game-title');
  markSaved('table-game');
}

/** Every other game of the group, and a box for a new one. */
export function TableGame() {
  return <Popup id="table-game" labelledBy="table-game-title">{() => <OtherGame />}</Popup>;
}

function OtherGame() {
  const group = useGroup();
  const [typed, setTyped] = useState('');
  const recent = recentGames(group);
  const games = typed.trim() ? matchingGames(group, typed) : inventoryGames(group).map(({ name }) => name).filter(name => !recent.includes(name));
  const choose = (name: string) => {
    getReady({ game: name });
    closePopup('table-game');
  };
  const add = () => {
    const name = typed.trim();
    if (!name) return setProblem('table-game-error', 'Pick a game or type its name.');
    choose(gameCalled(group, name) || name);
  };
  return (
    <form noValidate onSubmit={onSubmit(add)}>
      <h2 id="table-game-title" tabIndex={-1}>Which game?</h2>
      <div id="table-game-chips" className="chips">{games.map(name => <Chip key={same(name)} name={name} onClick={() => choose(name)} />)}</div>
      <label htmlFor="table-game-name">Name of the game</label>
      <input id="table-game-name" maxLength={80} autoComplete="off" enterKeyHint="done" aria-describedby="table-game-error" value={typed} onChange={event => setTyped(event.target.value)} />
      <Problem id="table-game-error" />
      <div className="actions"><button className="button" type="submit">Play this one</button></div>
    </form>
  );
}

function openNewPlayer() {
  setProblem('table-player-error');
  openPopup('table-player');
  focusOn('table-player-name');
  markSaved('table-player');
}

export function TablePlayer() {
  return <Popup id="table-player" labelledBy="table-player-title">{() => <NewPlayer />}</Popup>;
}

function NewPlayer() {
  const [typed, setTyped] = useState('');
  const add = () => {
    const { order, guests } = theTable().setup;
    const names = namesIn(typed);
    if (!names.length) return setProblem('table-player-error', 'Enter a name.');
    const known = [...regulars(), ...guests];
    const all = new Map(order.map(name => [same(name), name]));
    for (const name of names) if (!all.has(same(name))) all.set(same(name), known.find(other => same(other) === same(name)) ?? name);
    if (all.size > MOST_PLAYERS) return setProblem('table-player-error', 'That’s a big table! A game can have up to 20 players.');
    const next = [...all.values()];
    getReady({ order: next, guests: [...guests, ...next.filter(name => !known.includes(name) && !order.includes(name))] });
    closePopup('table-player');
  };
  return (
    <form noValidate onSubmit={onSubmit(add)}>
      <h2 id="table-player-title" tabIndex={-1}>Someone new</h2>
      <label htmlFor="table-player-name">Name</label>
      <input id="table-player-name" maxLength={400} autoComplete="off" autoCapitalize="words" enterKeyHint="done" aria-describedby="table-player-error" value={typed} onChange={event => setTyped(event.target.value)} />
      <Problem id="table-player-error" />
      <div className="actions"><button className="button" type="submit">Sit down</button></div>
    </form>
  );
}

// ---------- The order, without dragging ----------

function openOrder() {
  openPopup('table-order');
  focusOn('table-order-title');
  markSaved('table-order');
}

export function TableOrder() {
  return <Popup id="table-order" labelledBy="table-order-title">{() => <Order />}</Popup>;
}

function Order() {
  const { game, setup } = useTable();
  const { length } = useTimer();
  const { say, said } = useSaid();
  const order = game?.order ?? setup.order;
  const isOver = !order.length || Boolean(game?.ended || game?.banks);
  const bank = !game && !!setup.limits;
  useEffect(() => { if (isOver && isOnScreen('table-order')) closePopup('table-order'); }, [isOver]); // In another tab.
  const move = (name: string, by: number) => {
    const at = order.indexOf(name);
    if (!order[at + by]) return;
    const next = moved(order, at, at + by, false);
    changeOrder(next);
    say(newPlace(next, name));
  };
  const arrow = (name: string, by: number, can: boolean) => (
    <button className="icon-button" type="button" aria-label={`Move ${name} ${by < 0 ? 'up' : 'down'}`} aria-disabled={!can} onClick={() => move(name, by)}><Icon path={by < 0 ? 'M5 15l7-7 7 7' : 'M5 9l7 7 7-7'} /></button>
  );
  return (
    <>
      <h2 id="table-order-title" tabIndex={-1}>{bank ? 'Where does everyone sit?' : 'Who goes after who?'}</h2>
      <p>{bank ? 'Arrange the clocks around the table.' : game ? 'It stays the same person’s turn.' : 'The turn goes down the list, and then back to the top.'}</p>
      <ol className="seat-list">
        {order.map((name, at) => <li key={name}><b>{at + 1}</b><Piece name={name} /><strong>{name}</strong>{arrow(name, -1, at > 0)}{arrow(name, 1, at < order.length - 1)}</li>)}
      </ol>
      {!bank && <>
        <div className="sand-head"><h3>Sand for each turn</h3><SoundSwitch id="table-sound" /></div>
        <SandLengths length={length} />
      </>}
      {said}
    </>
  );
}
