// The keyboard on a phone covers the bottom of the screen without telling the page, so pop-ups move up out of its way.
// This reads and moves what's on screen directly, because only the browser knows where things ended up.

const viewport = window.visualViewport!;
const keyboardUp = () => Math.abs(viewport.scale - 1) < .01 && document.documentElement.clientHeight - viewport.height > 120;

function fitKeyboard() {
  const box = document.activeElement;
  const dialog = keyboardUp() && box?.matches('input, textarea') ? box.closest<HTMLDialogElement>('dialog[open]') : null;
  for (const other of document.querySelectorAll('dialog.typing')) if (other !== dialog) other.classList.remove('typing');
  if (!dialog) return;
  dialog.style.setProperty('--seen-top', `${viewport.offsetTop}px`);
  dialog.style.setProperty('--seen-height', `${viewport.height}px`);
  if (dialog.matches('.typing')) return;
  dialog.classList.add('typing');
  showTyping();
}

/** Scrolls to the box they're typing in. */
function showTyping() {
  const at = document.activeElement;
  const dialog = at?.closest('dialog.typing');
  if (!at || !dialog) return;
  if (at.closest('.save-bar')) return; // Always in sight, so the list above it can stay where it is.
  const box = at.getBoundingClientRect();
  const page = dialog.querySelector('#log-page');
  if (page) { // Mid-screen, so the boxes before and after it show too.
    const seen = page.getBoundingClientRect();
    page.scrollTop += box.top + box.height / 2 - seen.top - seen.height / 2;
    return;
  }
  // Down to the button that saves it, as long as the box and its label stay clear of the X.
  const seen = dialog.getBoundingClientRect();
  const bar = at.closest('form')?.querySelector<HTMLElement>('.save-bar'); // Always in sight, so only the box has to clear it.
  const end = bar ? box.bottom + bar.offsetHeight + 16 : (at.closest('form') || at).getBoundingClientRect().bottom + 16;
  dialog.scrollTop += Math.min(Math.max(end - seen.bottom, 0), box.top - seen.top - 98);
}

// iPhones scroll the page behind a dialog to make room for the keyboard. This puts it back afterwards.
let pageTop = 0;

export function toTop() {
  pageTop = 0;
  scrollTo(0, 0);
}

const anyOpen = () => document.querySelector('dialog[open]') !== null;

function putPageBack() {
  if (anyOpen() || !matchMedia('(hover: none)').matches) return;
  const top = pageTop;
  scrollTo(0, top);
  if (keyboardUp()) viewport.addEventListener('resize', () => scrollTo(0, top), { once: true });
}

viewport.addEventListener('resize', fitKeyboard);
viewport.addEventListener('scroll', fitKeyboard);
document.addEventListener('focusin', () => requestAnimationFrame(() => { fitKeyboard(); showTyping(); }));
document.addEventListener('focusout', () => requestAnimationFrame(fitKeyboard));
document.addEventListener('scroll', () => { if (!anyOpen()) pageTop = scrollY; });
document.addEventListener('close', putPageBack, true);
