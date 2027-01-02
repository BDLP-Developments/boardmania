// A finger that scrolls isn't pressing anything any more, but Safari keeps `:active` on what it started on until it lifts.
// So the page has the class `scrolling` from then until the next touch or key, and nothing in `styles.css` looks pressed meanwhile.

const { classList } = document.documentElement;
window.addEventListener('pointercancel', () => classList.add('scrolling'), true);
window.addEventListener('pointerdown', ({ isPrimary }) => { if (isPrimary) classList.remove('scrolling'); }, true);
window.addEventListener('keydown', () => classList.remove('scrolling'), true);
