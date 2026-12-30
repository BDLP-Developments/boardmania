// The short messages over the page. The box is outside React, because it moves into the open pop-up to be seen, and React
// would take it away together with what was in there.

export interface ToastAction {
  label: string;
  onClick: () => void;
}

const box = document.createElement('div');
box.id = 'toast';
box.className = 'toast';

const text = document.createElement('span');
text.setAttribute('role', 'status');
text.setAttribute('aria-live', 'polite');

const button = document.createElement('button');
button.id = 'toast-action';
button.className = 'toast-action';
button.type = 'button';
button.hidden = true;
button.tabIndex = -1;

box.append(text, button);
document.body.prepend(box);

let timer: number | undefined;
let onAction: (() => void) | null = null;
let waiting: (() => void) | null = null; // a message for after this one

function hideToast() {
  clearTimeout(timer);
  timer = undefined;
  onAction = null;
  button.tabIndex = -1;
  button.setAttribute('aria-hidden', 'true');
  box.classList.remove('on', 'has-action');
  if (waiting) setTimeout(waiting, 300); // Once this one has slid away, and what its button opens is there.
  waiting = null;
}

function dismissAfter(ms: number) {
  clearTimeout(timer);
  timer = window.setTimeout(hideToast, ms);
}

button.addEventListener('click', () => {
  const run = onAction;
  hideToast();
  run?.();
});

box.addEventListener('transitionend', event => {
  if (event.target === box && !box.classList.contains('on')) button.hidden = true;
});

box.addEventListener('keydown', event => {
  if (event.key === 'Escape' && box.classList.contains('on')) hideToast();
});

const pause = () => {
  if (!box.classList.contains('has-action')) return;
  clearTimeout(timer);
  timer = undefined;
};

const resume = () => {
  if (!box.classList.contains('on') || !box.classList.contains('has-action')) return;
  if (box.matches(':hover') || box.contains(document.activeElement)) return;
  dismissAfter(3000);
};

box.addEventListener('mouseenter', pause);
box.addEventListener('mouseleave', resume);
box.addEventListener('focusin', pause);
box.addEventListener('focusout', resume);

export function toast(message: string, action?: ToastAction) {
  // An open dialog covers everything outside it, so the message has to go inside.
  const place = document.querySelector('dialog[open]') || document.body;
  if (box.parentNode !== place) {
    box.classList.remove('on');
    if (place === document.body) place.prepend(box);
    else place.append(box);
    box.getBoundingClientRect(); // Draw it hidden first, so it still slides in.
  }
  text.textContent = message;
  if (action) {
    onAction = action.onClick;
    button.textContent = action.label;
    button.hidden = false;
    button.tabIndex = 0;
    button.removeAttribute('aria-hidden');
    box.classList.add('has-action');
  } else {
    onAction = null;
    button.hidden = true;
    button.tabIndex = -1;
    button.setAttribute('aria-hidden', 'true');
    box.classList.remove('has-action');
  }
  box.classList.add('on');
  // Long enough to read out loud, and longer when there's a button to reach.
  const duration = action ? Math.max(8000, 4000 + message.length * 80) : Math.max(3500, 2000 + message.length * 80);
  dismissAfter(duration);
}

/** The same, but one with a button to tap gets to stay first. `still` says whether the message is true by then. */
export function toastAfter(message: string, still: () => boolean) {
  if (box.matches('.on.has-action')) waiting = () => { if (still()) toast(message); };
  else toast(message);
}
