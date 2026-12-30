import { useId } from 'react';
import { sandAt } from '../countdown.ts';

const MIDDLE = 75;
const HALF = 53;

/** An hourglass. `part` is how much of the time is left, from 1 with all the sand on top to 0. */
export function Hourglass({ part, running = false, turned = false, onTurned }: { part: number; running?: boolean; turned?: boolean; onTurned?: () => void }) {
  const id = useId();
  const { above, below } = sandAt(part);
  return (
    <svg className={`hourglass${turned ? ' turned' : ''}`} viewBox="8 2 104 149" aria-hidden="true" onAnimationEnd={({ animationName }) => { if (animationName === 'turn-over') onTurned?.(); }}>
      <clipPath id={`${id}above`}><path d="M27 20C27 52 55 59 55 75H65C65 59 93 52 93 20z" /></clipPath>
      <clipPath id={`${id}below`}><path d="M27 130C27 98 55 91 55 75H65C65 91 93 98 93 130z" /></clipPath>
      <path className="glass" d="M23 18C23 53 51 60 51 75S23 97 23 132H97C97 97 69 90 69 75S97 53 97 18z" />
      <g clipPath={`url(#${id}above)`}>
        <path className="sand" d="M0 0Q60 9 120 0V150H0z" style={{ transform: `translateY(${MIDDLE - above * HALF}px)` }} />
      </g>
      <g clipPath={`url(#${id}below)`}>
        {running && <path className="stream" d="M60 70V130" />}
        {/* The heap is round, so with nothing in it yet it's a little lower. */}
        <path className="sand" d="M0 0Q60 -16 120 0V150H0z" style={{ transform: `translateY(${MIDDLE + below * HALF + part * 10}px)` }} />
      </g>
      <path className="shine" d="M34 27C35 42 41 49 47 56" />
      <rect className="cap-side" x="12" y="9" width="96" height="16" rx="8" />
      <rect className="cap" x="12" y="5" width="96" height="16" rx="8" />
      <rect className="cap-side" x="12" y="132" width="96" height="16" rx="8" />
      <rect className="cap" x="12" y="128" width="96" height="16" rx="8" />
    </svg>
  );
}
