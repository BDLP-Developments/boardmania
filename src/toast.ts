// The short messages over the page. The box is outside React, because it moves into the open pop-up to be seen, and React
// would take it away together with what was in there.

const box = document.createElement('div');
box.id = 'toast';
box.className = 'toast';
box.setAttribute('role', 'status');
document.body.append(box);

let timer: number | undefined;

export function toast(message: string) {
  // An open dialog covers everything outside it, so the message has to go inside.
  const place = document.querySelector('dialog[open]') || document.body;
  if (box.parentNode !== place) {
    box.classList.remove('on');
    place.append(box);
    box.getBoundingClientRect(); // Draw it hidden first, so it still slides in.
  }
  box.textContent = message;
  box.classList.add('on');
  clearTimeout(timer);
  // Long enough to read out loud.
  timer = window.setTimeout(() => box.classList.remove('on'), Math.max(3500, 2000 + message.length * 80));
}
