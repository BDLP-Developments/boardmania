import { useId, useState, type ReactNode } from 'react';

export interface InfoState {
  id: string;
  open: boolean;
  toggle: () => void;
}

/** Keeps whether an explanation is unfolded, so background syncs don't open or close it. */
export function useInfo(fixedId?: string): InfoState {
  const [open, setOpen] = useState(false);
  const generatedId = useId();
  return { id: fixedId ?? generatedId, open, toggle: () => setOpen(was => !was) };
}

/** Round "i" button beside a heading that unfolds its explanation. */
export function InfoButton({ info, label }: { info: InfoState; label: string }) {
  return (
    <button
      className="info-button"
      type="button"
      aria-label={label}
      aria-expanded={info.open}
      aria-controls={info.id}
      onClick={info.toggle}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle className="info-circle" cx="12" cy="12" r="10" />
        <circle className="info-dot" cx="12" cy="7.5" r="1.4" />
        <path className="info-mark" d="M12 11v5.5" />
      </svg>
    </button>
  );
}

/** Explanation text unfolded under a heading by its InfoButton. */
export function InfoNote({ info, live, children }: { info: InfoState; live?: boolean; children: ReactNode }) {
  return (
    <p id={info.id} className="info-note" hidden={!info.open} aria-live={live ? 'polite' : undefined}>
      {children}
    </p>
  );
}
