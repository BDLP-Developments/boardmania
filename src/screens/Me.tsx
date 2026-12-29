import { useState } from 'react';
import { onEnter, regulars, rememberMe, signature } from '../group.ts';
import { Chip, onSubmit } from '../parts/form.tsx';
import { Popup } from '../parts/Popup.tsx';
import { closePopup, markSaved, openPopup } from '../popups.ts';
import { same } from '../stats.ts';

/** Who they are, '' if they'd rather not say, or null if they went back. */
type Answer = string | null;

interface Question {
  names: string[];
  guests: boolean;
  then: (answer: Answer) => void;
}

let question: Question = { names: [], guests: false, then: () => {} };
let answer: Answer = null;

/**
 * Asks who they are, on top of what they were doing, and then carries on with the answer.
 * `names` are the players to pick from. `guests` lets them type a name that isn't there.
 */
export function askWhoIAm(then: Question['then'], names = regulars(), guests = false) {
  question = { names, guests, then };
  answer = null;
  openPopup('me');
  markSaved('me');
}

let wontSay = false; // they closed the question

/** Asks once who is logging. If they'd rather not say, it isn't asked again until they open the group again. */
export async function sign(names: string[]): Promise<Answer> {
  if (signature() || wontSay) return signature();
  const name = await new Promise<Answer>(resolve => { askWhoIAm(resolve, names, true); });
  wontSay = name === '';
  return name;
}

onEnter(() => { wontSay = false; });

export function Me() {
  return <Popup id="me" labelledBy="me-title" corner="none" onClosed={() => question.then(answer)}>{() => <WhoAreYou {...question} />}</Popup>;
}

function WhoAreYou({ names, guests }: Question) {
  const [typed, setTyped] = useState('');
  const say = (name: string, guest = false) => {
    answer = name;
    if (name) rememberMe(name, guest);
    closePopup('me');
  };
  const submit = () => {
    const name = typed.trim();
    const known = names.find(other => same(other) === same(name));
    if (name) say(known || name, !known);
  };
  return (
    <>
      <h2 id="me-title" tabIndex={-1}>Who are you?</h2>
      <p>This device will remember.</p>
      <div id="me-chips" className="chips" role="group" aria-labelledby="me-title">
        {names.map(name => <Chip key={name} name={name} pressed={same(name) === same(signature())} onClick={() => say(name)} />)}
      </div>
      <form id="me-form" noValidate hidden={!guests} onSubmit={onSubmit(submit)}>
        <label htmlFor="me-name">Someone else</label>
        <div className="add-row">
          <input id="me-name" maxLength={40} autoComplete="off" enterKeyHint="done" placeholder="Your name" value={typed} onChange={event => setTyped(event.target.value)} />
          <button className="button quiet" type="submit">That’s me</button>
        </div>
      </form>
      <div className="actions"><button id="me-close" className="link" type="button" onClick={() => say('')}>Not now</button></div>
    </>
  );
}
