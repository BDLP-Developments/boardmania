import { useRef, type ReactNode, type SyntheticEvent } from 'react';
import { closed, isSaving, isUnsaved, leave, popups, type PopupId } from '../popups.ts';

interface PopupProps {
  id: PopupId;
  className?: string;
  /** The id of its title, or of each screen's title. */
  labelledBy?: string | Record<string, string>;
  label?: string;
  /** Leaves out the X, or the bar it sits in. */
  corner?: 'bar' | 'none';
  onClosed?: () => void;
  /** What's in it. One with several screens gets the name of the one to show. */
  children: ReactNode | ((screen: string) => ReactNode);
}

/** The X that goes back, or closes the pop-up if there's nothing to go back to. */
export function CloseButton({ popup }: { popup: PopupId }) {
  const { inside } = popups.use();
  return (
    <button id={`${popup}-close`} className="icon-button close" type="button" aria-label={inside[popup] ? 'Back' : 'Close'} onClick={() => leave(popup)}>
      <Icon path="M5 5l14 14M19 5L5 19" />
    </button>
  );
}

export const Icon = ({ path }: { path: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg>;

/**
 * A pop-up. It uses the browser's own dialog, which keeps the focus inside and knows about Escape. The dialog is always
 * on the page, and what's in it only while it's open.
 */
export function Popup({ id, className = 'card', labelledBy, label, corner = 'bar', onClosed, children }: PopupProps) {
  const { open, shown } = popups.use();
  const outside = useRef(false);
  const screen = open[id];

  const close = (event: SyntheticEvent<HTMLDialogElement>) => {
    const dialog = event.currentTarget;
    if (event.target !== dialog || dialog.open) return; // It may be open again by now.
    closed(id);
    onClosed?.();
  };

  return (
    <dialog
      id={id}
      className={className}
      aria-label={label}
      aria-labelledby={typeof labelledBy === 'object' ? screen && labelledBy[screen] : labelledBy}
      onClose={close}
      onCancel={event => {
        if (event.target !== event.currentTarget) return; // Choosing a photo can be cancelled too.
        event.preventDefault();
        leave(id);
      }}
      // Both ends of the tap have to be outside, so selecting text past the edge doesn't count.
      onPointerDown={({ target, currentTarget, clientX, clientY }) => {
        const box = currentTarget.getBoundingClientRect();
        outside.current = target === currentTarget && (clientX < box.left || clientX > box.right || clientY < box.top || clientY > box.bottom);
      }}
      onClick={({ target, currentTarget }) => {
        // While something is being saved, only the X leaves it.
        if (outside.current && target === currentTarget && !(isSaving(id) && isUnsaved(id))) leave(id);
        outside.current = false;
      }}
    >
      {screen !== undefined && (
        <>
          {corner === 'bar' && <div className="corner"><CloseButton popup={id} /></div>}
          <Shown key={typeof children === 'function' ? shown[id] : 'all'}>{typeof children === 'function' ? children(screen) : children}</Shown>
        </>
      )}
    </dialog>
  );
}

/** Starts afresh with another key, so a form doesn't open with what was typed in it last time. */
const Shown = ({ children }: { children: ReactNode }) => children;

// Once a dialog's title has scrolled away, its X gets a strip behind it.
document.addEventListener('scroll', ({ target }) => {
  if (target instanceof HTMLDialogElement) target.classList.toggle('scrolled', target.scrollTop > 42);
}, true);
document.addEventListener('close', ({ target }) => (target as Element).classList.remove('scrolled'), true);
