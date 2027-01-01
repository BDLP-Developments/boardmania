import type { ReactNode } from 'react';
import { page } from '../group.ts';
import { focusOn, popups, type Task } from '../popups.ts';
import { same, tileClass, nameWords } from '../stats.ts';
import { widthOf } from '../words.ts';

/** Says what went wrong. `setProblem` and `problemIn` fill it in, by its id. Until they do, it says what's in it, if anything. */
export function Problem({ id, children }: { id: string; children?: ReactNode }) {
  return <p id={id} className="error" role="alert">{popups.use().problems[id] || children}</p>;
}

interface TaskButtonProps {
  id: string;
  task: Task;
  className?: string;
  /** Without it, the button sends its form. */
  onClick?: () => void;
  children: ReactNode;
}

/** A button that can't be tapped again until what it started is done. `busy` starts it, with the same task. */
export function TaskButton({ id, task, className = 'button', onClick, children }: TaskButtonProps) {
  const { running } = popups.use();
  return <button id={id} className={className} type={onClick ? 'button' : 'submit'} disabled={running.has(task)} onClick={onClick}>{children}</button>;
}

/** For a form's onSubmit. */
export const onSubmit = (action: (form: HTMLFormElement) => void) => (event: { preventDefault: () => void; currentTarget: HTMLFormElement }) => {
  event.preventDefault();
  action(event.currentTarget);
};

// ---------- Tiles ----------

/** How wide a name's longest unbreakable piece is at 14px. */
export const widestWord = (name: string) => Math.max(0, ...nameWords(name).map(widthOf));

interface TileProps {
  name: string;
  /** A piece to show above the name. */
  children?: ReactNode;
  checked: boolean;
  /** With one, only one of the tiles in that group can be picked. */
  radio?: string;
  onChange: (checked: boolean) => void;
}

/** Something to pick, as big as a thumb. */
export function Tile({ name, children, checked, radio, onChange }: TileProps) {
  page.use(); // The font may only have loaded since it was first measured.
  return (
    <label className={tileClass(widestWord(name))}>
      <input type={radio ? 'radio' : 'checkbox'} name={radio} checked={checked} onChange={event => onChange(event.target.checked)} />
      {children}
      {name}
    </label>
  );
}

// ---------- Options to tap, with a box to add another ----------

export interface Options {
  shown: string[];
  chosen: string[];
  /** What's in the box, not added yet. */
  typed: string;
}

export const optionsFrom = (shown: string[], chosen: string[]): Options => ({ shown, chosen, typed: '' });

const toggle = (options: Options, option: string): Options => (
  { ...options, chosen: options.chosen.includes(option) ? options.chosen.filter(other => other !== option) : [...options.chosen, option] }
);

/** Adds what they typed, of up to `max` letters each. Do this before saving too, for one they typed but didn't add. */
export function addTyped({ shown, chosen, typed }: Options, max: number): Options {
  const options = { shown: [...shown], chosen: [...chosen], typed: '' };
  for (const name of typed.split(',').map(entry => entry.trim().slice(0, max).trim()).filter(Boolean)) {
    const option = options.shown.find(other => same(other) === same(name)) || name;
    if (!options.shown.includes(option)) options.shown.push(option);
    if (!options.chosen.includes(option)) options.chosen.push(option);
  }
  return options;
}

export const OWNER_LENGTH = 40;

export function OwnerPicker({ id, inputId, options, onChange }: Pick<OptionPickerProps, 'id' | 'options' | 'onChange'> & { inputId: string }) {
  return <OptionPicker id={id} legend="Who has a copy?" box={{ id: inputId, label: 'Someone else', max: OWNER_LENGTH, placeholder: 'Their name' }} options={options} onChange={onChange} />;
}

interface OptionPickerProps {
  id: string;
  legend: string;
  /** The box to add another: its id, label, and how long it can be. */
  box: { id: string; label: string; max: number; placeholder?: string };
  hidden?: boolean;
  options: Options;
  onChange: (options: Options) => void;
}

export function OptionPicker({ id, legend, box, hidden, options, onChange }: OptionPickerProps) {
  const add = () => onChange(addTyped(options, box.max));
  return (
    <fieldset id={id} className="tag-picker" hidden={hidden}>
      <legend>{legend}</legend>
      <div className="chips">
        {options.shown.map(option => <Chip key={option} name={option} pressed={options.chosen.includes(option)} onClick={() => onChange(toggle(options, option))} />)}
      </div>
      <label htmlFor={box.id}>{box.label}</label>
      <div className="add-row">
        <input
          id={box.id}
          maxLength={box.max}
          autoComplete="off"
          enterKeyHint="done"
          placeholder={box.placeholder}
          value={options.typed}
          onChange={event => onChange({ ...options, typed: event.target.value })}
          onKeyDown={event => {
            if (event.key !== 'Enter' || !options.typed.split(',').some(name => name.trim())) return; // On an empty box it goes on.
            event.preventDefault();
            add();
          }}
        />
        <button className="button quiet" type="button" onClick={() => { add(); focusOn(box.id); }}>Add</button>
      </div>
    </fieldset>
  );
}

export function Chip({ name, pressed, onClick }: { name: string; pressed?: boolean; onClick: () => void }) {
  return <button type="button" aria-pressed={pressed} onClick={onClick}>{name}</button>;
}

/** Asks whether the most or the fewest points win. One of the two is always picked. */
export function ScoringPicker({ id, lowest, onPick, labelledBy }: { id: string; lowest: boolean; onPick: (lowest: boolean) => void; labelledBy?: string }) {
  return (
    <div id={id} className="chips" role={labelledBy && 'group'} aria-labelledby={labelledBy}>
      <Chip name="Most points" pressed={!lowest} onClick={() => onPick(false)} />
      <Chip name="Fewest points" pressed={lowest} onClick={() => onPick(true)} />
    </div>
  );
}

// ---------- What type of game it is ----------

const STARTER_TAGS = ['Strategy', 'Engine building', 'Party', 'Co-op', 'Cards', 'Dice'];
export const MOST_TAGS = 8;
export const TAG_LENGTH = 24;

/** The types to pick from: the group's own, and a few ideas until it has some. */
export function tagOptions(ours: string[], chosen: string[]): Options {
  const tags = new Map<string, string>();
  for (const tag of [...chosen, ...ours, ...STARTER_TAGS]) if (!tags.has(same(tag))) tags.set(same(tag), tag);
  const known = Math.max(chosen.length + ours.length, STARTER_TAGS.length);
  return optionsFrom([...tags.values()].slice(0, known), chosen);
}
