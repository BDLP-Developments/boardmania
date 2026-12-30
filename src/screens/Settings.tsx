import { DrawnPiece } from '../parts/pieces.tsx';
import { Icon, Popup } from '../parts/Popup.tsx';
import { showScreen } from '../popups.ts';
import { chooseTheme, theme, type Choice } from '../theme.ts';
import { chooseTimer, useTimerOn } from '../timer.ts';
import { NewsLink, useUnseen } from './News.tsx';

const openSettings = () => showScreen({ popup: 'settings', title: 'settings-title', show: openSettings, first: true });

/** The gear, with a dot if there's something under What's new they haven't seen. */
export function SettingsButton() {
  const unseen = useUnseen();
  return (
    <button id="open-settings" className="button quiet" type="button" aria-label={unseen ? 'Settings, with something you haven’t seen' : 'Settings'} onClick={openSettings}>
      <Icon path="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" />
      {unseen && <i className="dot" />}
    </button>
  );
}

/** What to call each choice, and the tables in its picture. */
const CHOICES: { choice: Choice; words: string; tables: string[] }[] = [
  { choice: 'device', words: 'Same as device', tables: ['light', 'dark'] },
  { choice: 'light', words: 'Light', tables: ['light'] },
  { choice: 'dark', words: 'Dark', tables: ['dark'] },
];

export function Settings() {
  const { choice: chosen } = theme.use();
  return (
    <Popup id="settings" labelledBy="settings-title">
      <h2 id="settings-title" tabIndex={-1}>Settings</h2>
      <h3 id="themes-title">Light or dark</h3>
      <div className="themes" role="radiogroup" aria-labelledby="themes-title">
        {CHOICES.map(({ choice, words, tables }) => (
          <label key={choice} className="piece-choice">
            <input type="radio" name="theme" checked={choice === chosen} onChange={() => chooseTheme(choice)} />
            <span className="theme-picture" aria-hidden="true">
              {tables.map(table => <i key={table} data-theme={table} />)}
              <DrawnPiece look={{ color: 0, shape: 0 }} />
            </span>
            {words}
          </label>
        ))}
      </div>
      <HourglassSwitch />
      <NewsLink />
    </Popup>
  );
}

function HourglassSwitch() {
  const on = useTimerOn();
  return (
    <button id="timer-on" type="button" role="switch" aria-checked={on} aria-labelledby="timer-on-name" aria-describedby="timer-on-hint" onClick={() => chooseTimer(!on)}>
      <span>
        <strong id="timer-on-name">Hourglass</strong>
        <small id="timer-on-hint">Time each turn, from the bottom of your group’s page. Only on this device.</small>
      </span>
      <i />
    </button>
  );
}
