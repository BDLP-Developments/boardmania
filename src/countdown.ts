// The rules of the timer: how much time is left, what a phone remembers of it, and how to say it. `timer.ts` runs it,
// and nothing here knows how it's drawn.

/** In seconds. */
export const LENGTHS = [30, 60, 120, 180, 300];

/**
 * Only the moment it ends counts, never ticks: phones slow a page down, or stop it, while nobody looks at it.
 * With `endsAt` it runs, with `left` it's paused, and with neither it hasn't started.
 */
export interface Countdown {
  /** In seconds. */
  length: number;
  /** When the time is up, in milliseconds since 1970. */
  endsAt?: number;
  /** The milliseconds left when it was paused. */
  left?: number;
  /** Whether this phone has said that the time is up. */
  told?: boolean;
  /** Whether it has made its sound. */
  rung?: boolean;
}

export type State = 'ready' | 'running' | 'paused' | 'up';

/** In milliseconds. Never more than the whole length, even if the phone's clock was put back. */
export function leftOf({ length, endsAt, left }: Countdown, now: number): number {
  const whole = length * 1000;
  return Math.min(Math.max(endsAt === undefined ? left ?? whole : endsAt - now, 0), whole);
}

export function stateOf(countdown: Countdown, now: number): State {
  if (countdown.endsAt !== undefined) return leftOf(countdown, now) ? 'running' : 'up';
  return countdown.left === undefined ? 'ready' : 'paused';
}

/** Goes on from where it was paused, or from the beginning. */
export function started(countdown: Countdown, now: number): Countdown {
  const state = stateOf(countdown, now);
  if (state === 'running') return countdown;
  return state === 'up' ? turnedOver(countdown, now) : { length: countdown.length, endsAt: now + leftOf(countdown, now) };
}

export const paused = (countdown: Countdown, now: number): Countdown => (
  stateOf(countdown, now) === 'running' ? { length: countdown.length, left: leftOf(countdown, now) } : countdown
);

/** The next turn: the whole time again, running straight away. */
export const turnedOver = ({ length }: Countdown, now: number): Countdown => ({ length, endsAt: now + length * 1000 });

/** Another length starts from the beginning, and keeps running if it was. */
export const withLength = (countdown: Countdown, length: number, now: number): Countdown => (
  stateOf(countdown, now) === 'running' ? turnedOver({ length }, now) : { length }
);

const FORGET = 12 * 60 * 60 * 1000; // Nobody needs to hear in the morning that last night's turn is over.

/** The same, unless it ended too long ago to matter, or the clock was put back and it would run for longer than the whole time. */
export function sensible(countdown: Countdown, now: number): Countdown {
  const { length, endsAt } = countdown;
  if (endsAt === undefined) return countdown;
  if (endsAt <= now - FORGET) return { length };
  return endsAt > now + length * 1000 ? { ...countdown, endsAt: now + length * 1000 } : countdown;
}

/** What a phone saved. Anything that makes no sense is left out. */
export function readCountdown(saved: string | null, now: number): Countdown {
  let entry: Partial<Record<keyof Countdown, unknown>> | null = null;
  try { entry = JSON.parse(saved ?? 'null'); } catch { /* Then it starts afresh. */ }
  const length = LENGTHS.find(known => known === entry?.length) ?? 60;
  const fresh = { length };
  if (length !== entry?.length) return fresh;
  const { endsAt, left, told, rung } = entry;
  if (typeof endsAt === 'number') return sensible({ length, endsAt, ...(told === true && { told }), ...(rung === true && { rung }) }, now);
  return typeof left === 'number' && left > 0 && left <= length * 1000 ? { length, left } : fresh;
}

/** Such as 1:05. It only says 0:00 once the time is really up. */
export function clock(left: number): string {
  const seconds = Math.ceil(left / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Such as "1 minute and 5 seconds". */
export function inWords(left: number): string {
  const seconds = Math.ceil(left / 1000);
  const parts = ([[Math.floor(seconds / 60), 'minute'], [seconds % 60, 'second']] as const).filter(([number]) => number);
  return parts.map(([number, unit]) => `${number} ${unit}${number === 1 ? '' : 's'}`).join(' and ') || '0 seconds';
}

// ---------- The sand ----------

const FULL = .86; // How high the sand comes when all of it is on one side, or it would look stuck.
const WIDER = 1.6; // The glass gets wider away from the middle, so the same sand fills less height there.

/**
 * How far from the middle the top of the sand is in each half, from 0 in the middle to 1 at the end. `part` is how much
 * of the time is left, from 1 to 0.
 */
export function sandAt(part: number): { above: number; below: number } {
  return {
    above: FULL * part ** (1 / WIDER),
    below: (1 - (1 - part) * FULL ** WIDER) ** (1 / WIDER),
  };
}
