import { Popup } from '../parts/Popup.tsx';
import { closePopup, leaveAnyway } from '../popups.ts';

/** Asks before something gets lost. `leave` in popups.ts opens it. */
export function Leave() {
  return (
    <Popup id="leave" labelledBy="leave-title" corner="none">
      <h2 id="leave-title" tabIndex={-1}>Leave without saving?</h2>
      <p>You’ll lose what you just filled in.</p>
      <div className="actions">
        <button id="leave-no" className="button" type="button" onClick={() => closePopup('leave')}>Keep going</button>
        <button id="leave-yes" className="link" type="button" onClick={leaveAnyway}>Leave</button>
      </div>
    </Popup>
  );
}
