// Moving the pieces around the table with a finger or a mouse. Only `transform` and `opacity` change while something moves.
// Every piece has a place along the edge and how far it is from there, each with a spring, so it can be picked up or sent
// somewhere else at any moment without a jump. `screens/RoundTable.tsx` draws them, and this only puts them in place.

import { moved, type Point, type Seats } from './roundTable.ts';

interface Spring { stiff: number; damp: number }
const SLIDE = { stiff: 260, damp: 27 }; // Making room: quick, and hardly past the seat.
const SNAP = { stiff: 480, damp: 25 }; // Letting go: a short bounce.
const GROW = { stiff: 420, damp: 24 };

const CATCH_UP = .03; // In seconds. The finger had moved a little before this was a drag.
const FASTEST = 1400; // In pixels a second, for a piece that's thrown.

const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** Whether they'd rather have nothing slide or spin. */
export const isCalm = () => calm.matches;

interface Piece {
  name: string;
  node: HTMLElement;
  seat: number;
  /** Where it is along the edge, where it goes, and how fast. */
  along: number;
  goal: number;
  alongSpeed: number;
  /** How far it is from there. */
  x: number;
  y: number;
  xSpeed: number;
  ySpeed: number;
  scale: number;
  rest: number;
  scaleGoal: number;
  scaleSpeed: number;
  /** Where it was drawn last. */
  drawn: Point;
  label: HTMLElement;
  labelWidth: number;
  shift: number;
  /** It was let go, or just came to the table, and isn't in its seat yet. */
  landing: boolean;
  clicked: boolean;
  changed: boolean;
}

interface Held {
  piece: Piece;
  pointer: number;
  start: Point;
  corner: Point;
  /** Where on the piece the finger is. */
  grip: Point;
  /** How far the piece is still behind it. */
  behind: Point;
  finger: Point;
  slack: number;
  dragging: boolean;
  from: number;
  /** The seat under it, or -1 if it's too far from any. */
  seat: number;
  order: string[];
  trail: (Point & { time: number })[];
}

interface Actions {
  onTap: (name: string) => void;
  onOrder: (order: string[], name: string) => void;
  /** Nothing moves any more. */
  onStill: () => void;
  /** Whether the pieces can move now. */
  canMove: () => boolean;
}

export interface Look {
  /** Whose turn it is. Their piece is larger. */
  now: string;
  /** Someone who just sat down comes from here. */
  from?: { name: string } & Point;
}

export function createDrag(box: HTMLElement, spot: HTMLElement, actions: Actions) {
  const pieces = new Map<string, Piece>();
  const stop = new AbortController();
  let seats: Seats | null = null;
  let order: string[] = [];
  let held: Held | null = null;
  let frame = 0;
  let last = 0;
  let droppedAt = -Infinity;
  let dragger: number | null = null; // The finger of the last drag, until it's lifted. That's never a tap, also if the drag was broken off.

  // ---------- The springs ----------

  function whereIs(piece: Piece): Point {
    const seat = seats!.around ? seats!.along(piece.along) : seats!.seat(piece.seat);
    return { x: seat.x + piece.x, y: seat.y + piece.y };
  }
  const underFinger = ({ finger, grip, behind }: Held): Point => ({ x: finger.x - grip.x - behind.x, y: finger.y - grip.y - behind.y });

  /** Puts it in a seat, but leaves it where it is on the screen, to go there from here. */
  function reseat(piece: Piece, seat: number, from: Point) {
    const to = seats!.seat(seat);
    Object.assign(piece, { seat, along: seat / seats!.count, goal: seat / seats!.count, alongSpeed: 0, x: from.x - to.x, y: from.y - to.y });
  }

  /** Sends it to another seat. Around the table it follows the edge, the short way. */
  function send(piece: Piece, seat: number) {
    if (!seats!.around) return reseat(piece, seat, whereIs(piece));
    const want = seat / seats!.count;
    piece.goal = want + Math.round(piece.along - want);
    piece.seat = seat;
  }

  const isStill = (piece: Piece) => piece.x === 0 && piece.y === 0 && piece.along === piece.goal && piece.scale === piece.scaleGoal;

  function pull(value: number, speed: number, goal: number, { stiff, damp }: Spring, time: number): [number, number] {
    const faster = speed + ((goal - value) * stiff - speed * damp) * time;
    return [value + faster * time, faster];
  }

  function step(piece: Piece, time: number) {
    if (calm.matches) return void Object.assign(piece, { x: 0, y: 0, xSpeed: 0, ySpeed: 0, along: piece.goal, alongSpeed: 0, scale: piece.scaleGoal, scaleSpeed: 0 });
    for (let rest = time; rest > 0; rest -= .004) { // In small steps, or a slow phone would make it bounce more.
      const some = Math.min(rest, .004);
      const spring = piece.landing ? SNAP : SLIDE;
      [piece.along, piece.alongSpeed] = pull(piece.along, piece.alongSpeed, piece.goal, SLIDE, some);
      [piece.x, piece.xSpeed] = pull(piece.x, piece.xSpeed, 0, spring, some);
      [piece.y, piece.ySpeed] = pull(piece.y, piece.ySpeed, 0, spring, some);
      [piece.scale, piece.scaleSpeed] = pull(piece.scale, piece.scaleSpeed, piece.scaleGoal, GROW, some);
    }
    if (Math.abs(piece.x) + Math.abs(piece.y) < .15 && Math.abs(piece.xSpeed) + Math.abs(piece.ySpeed) < 4) piece.x = piece.y = piece.xSpeed = piece.ySpeed = 0;
    if (Math.abs(piece.along - piece.goal) < .0002 && Math.abs(piece.alongSpeed) < .004) [piece.along, piece.alongSpeed] = [piece.goal, 0];
    if (Math.abs(piece.scale - piece.scaleGoal) < .002 && Math.abs(piece.scaleSpeed) < .02) [piece.scale, piece.scaleSpeed] = [piece.scaleGoal, 0];
  }

  function draw(piece: Piece) {
    const { x, y } = held?.piece === piece && held.dragging ? underFinger(held) : whereIs(piece);
    const { size, width } = seats!;
    piece.drawn = { x, y };
    piece.node.style.transform = `translate3d(${(x - size / 2).toFixed(2)}px,${(y - size / 2).toFixed(2)}px,0) scale(${piece.scale.toFixed(4)})`;
    const half = piece.labelWidth / 2 + 3;
    const shift = Math.max(half - x, 0) - Math.max(x + half - width, 0); // The whole name stays on the screen.
    if (Math.abs(shift - piece.shift) <= .4) return;
    piece.shift = shift;
    piece.label.style.transform = `translate3d(${(shift - piece.labelWidth / 2).toFixed(1)}px,0,0)`;
  }

  function loop(now: number) {
    const time = Math.min((now - last) / 1000, .05);
    last = now;
    if (held?.dragging) {
      const less = calm.matches ? 0 : Math.exp(-time / CATCH_UP);
      held.behind = { x: held.behind.x * less, y: held.behind.y * less };
      aim(held);
    }
    let busy = Boolean(held?.dragging);
    for (const piece of pieces.values()) {
      if (held?.piece === piece && held.dragging) {
        [piece.scale, piece.scaleSpeed] = calm.matches ? [piece.scaleGoal, 0] : pull(piece.scale, piece.scaleSpeed, piece.scaleGoal, GROW, Math.min(time, .016));
      } else if (isStill(piece)) {
        if (piece.landing) land(piece, false);
        if (!piece.changed) continue;
      } else {
        const before = Math.hypot(piece.x, piece.y);
        step(piece, time);
        if (piece.landing && !piece.clicked && before > 5 && Math.hypot(piece.x, piece.y) <= 5) click(piece);
        busy = true;
      }
      piece.changed = false;
      draw(piece);
    }
    frame = busy ? requestAnimationFrame(loop) : 0;
    if (!busy && !held) actions.onStill();
  }

  function wake() {
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(loop);
  }

  function land(piece: Piece, landing: boolean) {
    piece.landing = landing;
    piece.clicked = false;
    piece.node.toggleAttribute('data-landing', landing);
  }

  /** A ring that opens as it clicks into its seat. */
  function click(piece: Piece) {
    piece.clicked = true;
    if (!calm.matches) piece.node.querySelector('.ring')!.animate([{ opacity: .9, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.55)' }], { duration: 380, easing: 'cubic-bezier(.2,.7,.3,1)' });
  }

  // ---------- Dragging ----------

  function showSpot(seat: number) {
    const at = seats!.seat(seat);
    spot.style.transform = `translate3d(${at.x - seats!.size / 2}px,${at.y - seats!.size / 2}px,0)`;
  }

  /** Finds the seat under the piece, and lets the others make room. Too far from any seat, everyone goes back. */
  function aim(hold: Held) {
    const { x, y } = underFinger(hold);
    let best = -1;
    let near = Infinity;
    for (let seat = 0; seat < seats!.count; seat++) {
      const at = seats!.seat(seat);
      const far = Math.hypot(at.x - x, at.y - y) - (seat === hold.seat ? 10 : 0); // So it doesn't flicker halfway between two.
      if (far < near) [best, near] = [seat, far];
    }
    const seat = near < seats!.near ? best : -1;
    if (seat === hold.seat) return;
    hold.seat = seat;
    const to = seat < 0 ? hold.from : seat;
    hold.order = moved(order, hold.from, to, seats!.around); // Always from how they sat, so everyone goes back by themselves.
    makeRoom(hold.order, hold.piece);
    showSpot(to);
  }

  function makeRoom(next: string[], but: Piece) {
    next.forEach((name, seat) => {
      const piece = pieces.get(name)!;
      if (piece !== but && piece.seat !== seat) send(piece, seat);
    });
  }

  const nodeOf = (event: Event) => (event.target as Element).closest<HTMLElement>('.token');

  function down(event: PointerEvent) {
    const node = nodeOf(event);
    const piece = node && pieces.get(node.dataset.name!);
    if (event.isPrimary && !held) dragger = null; // No other finger is down, so that one was lifted somewhere else.
    if (!piece || held || event.button || !seats || !actions.canMove()) return;
    const { left, top } = box.getBoundingClientRect();
    const finger = { x: event.clientX - left, y: event.clientY - top };
    held = {
      piece, pointer: event.pointerId, start: finger, corner: { x: left, y: top }, finger, dragging: false, trail: [], order, from: 0, seat: 0,
      grip: { x: finger.x - piece.drawn.x, y: finger.y - piece.drawn.y }, behind: { x: 0, y: 0 },
      slack: event.pointerType === 'mouse' ? 4 : 8,
    };
    try { node.setPointerCapture(event.pointerId); } catch { /* It was let go already. */ }
    piece.scaleGoal = piece.rest * 1.06;
    wake();
  }

  function move(event: PointerEvent) {
    if (!held || event.pointerId !== held.pointer) return;
    const { piece, corner, start, grip } = held;
    const finger = { x: event.clientX - corner.x, y: event.clientY - corner.y };
    held.finger = finger;
    if (!held.dragging) {
      if (Math.hypot(finger.x - start.x, finger.y - start.y) < held.slack) return;
      // It starts from where it is right now, also when that's halfway between two seats.
      held.behind = { x: finger.x - grip.x - piece.drawn.x, y: finger.y - grip.y - piece.drawn.y };
      const from = order.indexOf(piece.name);
      Object.assign(held, { dragging: true, from, seat: from, order });
      dragger = held.pointer;
      piece.scaleGoal = Math.max(piece.rest, 1) * 1.16;
      land(piece, false);
      piece.node.toggleAttribute('data-held', true);
      showSpot(held.from);
      spot.toggleAttribute('data-on', true);
      wake();
    }
    held.trail.push({ ...finger, time: event.timeStamp });
    if (held.trail.length > 6) held.trail.shift();
  }

  function up(event: PointerEvent) {
    if (event.pointerId === dragger) [dragger, droppedAt] = [null, performance.now()];
    if (!held || event.pointerId !== held.pointer) return;
    if (!held.dragging) return letGo();
    aim(held);
    const { piece, seat, trail } = held;
    const from = underFinger(held);
    const next = seat < 0 || event.type === 'pointercancel' ? order : held.order;
    const [first, final] = [trail[0], trail.at(-1)!];
    const passed = event.timeStamp - first.time;
    const pace = passed > 0 && event.timeStamp - final.time < 60 ? 1000 / passed : 0;
    const thrown = (far: number) => Math.max(-FASTEST, Math.min(FASTEST, far * pace * .6)); // It keeps some of the finger's speed.
    letGo();
    reseat(piece, next.indexOf(piece.name), from);
    Object.assign(piece, { xSpeed: thrown(final.x - first.x), ySpeed: thrown(final.y - first.y) });
    land(piece, true);
    makeRoom(next, piece);
    const changed = next.some((name, at) => name !== order[at]);
    order = [...next];
    if (changed) actions.onOrder(order, piece.name);
  }

  function letGo() {
    if (!held) return;
    const { piece } = held;
    held = null;
    piece.scaleGoal = piece.rest;
    piece.node.toggleAttribute('data-held', false);
    spot.toggleAttribute('data-on', false);
    wake();
  }

  const listen = <Name extends keyof HTMLElementEventMap>(name: Name, then: (event: HTMLElementEventMap[Name]) => void, options?: AddEventListenerOptions) => (
    box.addEventListener(name, then, { ...options, signal: stop.signal })
  );
  listen('pointerdown', down);
  listen('pointermove', move);
  listen('pointerup', up);
  listen('pointercancel', up);
  listen('touchmove', event => { if (event.cancelable) event.preventDefault(); }, { passive: false }); // The page stays where it is.
  listen('contextmenu', event => event.preventDefault());
  listen('dragstart', event => event.preventDefault());
  listen('click', event => {
    const node = nodeOf(event);
    if (!node || (event.detail && (dragger !== null || performance.now() - droppedAt < 120))) return; // It was the end of a drag, or another finger during one.
    actions.onTap(node.dataset.name!);
  });
  listen('keydown', event => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    const node = nodeOf(event);
    if (!by || !node || held || !seats || !actions.canMove()) return;
    event.preventDefault();
    const { count, around } = seats;
    if (count < 2) return;
    const from = order.indexOf(node.dataset.name!);
    const to = (from + by + count) % count;
    if (around || to === from + by) actions.onOrder(moved(order, from, to, around), node.dataset.name!);
  });

  return {
    /** Follows what's drawn now: who sits where, and where the seats are. */
    follow(names: string[], place: Seats, { now, from }: Look) {
      const moves = held?.dragging && actions.canMove() && held.piece.node.isConnected && [...names].sort().join('\n') === [...order].sort().join('\n');
      const brokenOff = held?.dragging && !moves ? held.piece : null; // Someone left, has another name, or ended the game.
      if (brokenOff || (held && !held.piece.node.isConnected)) letGo();
      const before = seats;
      const isSame = before && before.count === place.count && before.width === place.width && before.top.height === place.top.height && before.top.y === place.top.y;
      if (!isSame) seats = place;
      for (const [name, piece] of pieces) if (!names.includes(name) || !piece.node.isConnected) pieces.delete(name);
      box.style.setProperty('--size', `${place.size}px`);
      box.style.setProperty('--name', `${place.name}px`);
      spot.style.setProperty('--size', `${place.size}px`);
      const nodes = new Map([...box.querySelectorAll<HTMLElement>('.token')].map(node => [node.dataset.name, node]));
      for (const [seat, name] of names.entries()) {
        const node = nodes.get(name)!;
        let piece = pieces.get(name);
        const rest = name === now ? (place.around ? 1.16 : 1.08) : 1;
        if (!piece || piece.node !== node) {
          const along = seat / place.count;
          piece = {
            name, node, seat, along, goal: along, alongSpeed: 0, x: 0, y: 0, xSpeed: 0, ySpeed: 0, scale: rest, rest, scaleGoal: rest, scaleSpeed: 0,
            drawn: place.seat(seat), label: node.querySelector('em')!, labelWidth: 0, shift: Infinity, landing: false, clicked: false, changed: true,
          };
          pieces.set(name, piece);
          if (from?.name === name) {
            reseat(piece, seat, from);
            piece.scale = .8;
            land(piece, true);
          }
        } else if (held?.piece === piece && held.dragging) {
          // It's on the finger.
        } else if (!isSame || piece === brokenOff) reseat(piece, seat, piece.drawn);
        else if (!moves && piece.seat !== seat) send(piece, seat);
        piece.rest = rest;
        if (held?.piece !== piece) piece.scaleGoal = rest;
        piece.changed = true;
      }
      if (held && moves && !isSame) Object.assign(held, { seat: -1, order }); // The screen turned, so it looks for a seat again.
      for (const piece of pieces.values()) {
        piece.labelWidth = piece.label.offsetWidth;
        piece.shift = Infinity;
      }
      if (!moves) order = [...names];
      if (!before || calm.matches) for (const piece of pieces.values()) { step(piece, 0); draw(piece); }
      else for (const piece of pieces.values()) if (!piece.node.style.transform) draw(piece); // Or it would start in the corner.
      wake();
    },
    /** How wide the widest name is. */
    widest: () => Math.max(0, ...[...pieces.values()].map(({ labelWidth }) => labelWidth)),
    stop() {
      stop.abort();
      cancelAnimationFrame(frame);
    },
  };
}
