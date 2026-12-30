// What the timer's tests share.
const { test, expect, popup } = require('./app');

const NOW = Date.parse('2025-12-30T20:00:00+01:00'); // As in app.js.
/** The page finds out by itself, up to a second later. */
const at = (page, seconds) => page.clock.setFixedTime(NOW + seconds * 1000);
/** The same, but it looks at once, as when they come back to it. That's quicker if it's not about the clock itself. */
const later = async (page, seconds) => { await at(page, seconds); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); };

const opener = page => page.getByRole('button', { name: /^Timer/ });
const timer = page => popup(page, 'Timer');
const button = (page, name) => timer(page).getByRole('button', { name, exact: true });
const length = (page, name) => timer(page).getByRole('radio', { name, exact: true });
const choose = (page, name) => length(page, name).locator('..').click();
const left = (page, time) => expect(timer(page).getByRole('timer')).toHaveText(time);
const close = page => button(page, 'Close').click();
const choice = page => popup(page, 'Settings').getByRole('switch', { name: 'Hourglass' });
const closeSettings = page => popup(page, 'Settings').getByRole('button', { name: 'Close' }).click();

/** For a phone where it was turned on before. A new page is blank at first, and can't remember anything then. */
const alreadyOn = () => test.beforeEach(({ context }) => context.addInitScript(() => {
  if (location.protocol !== 'about:') localStorage.setItem('boardmania.timer.on', 'yes');
}));

/** Notes sounds, messages and the screen staying on, which a test can't hear or would miss, and can hide the page. */
async function notice(page, { refuse = false } = {}) {
  await page.addInitScript(refuse => {
    window.noticed = { notes: 0, awake: 0, asked: 0, toasts: 0 };
    window.audio = { state: 'running', resume: async () => {} };
    const node = { connect: next => next };
    window.AudioContext = class { get state() { return window.audio.state; } currentTime = 0; destination = node; resume = () => window.audio.resume(); };
    window.GainNode = class { gain = { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }; connect = node.connect; };
    window.OscillatorNode = class { connect = node.connect; start() { window.noticed.notes++; } stop() {} };
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => {
      window.noticed.asked++;
      if (refuse) throw new DOMException('Low power', 'NotAllowedError');
      window.noticed.awake++;
      return { released: false, async release() { if (!this.released) window.noticed.awake--; this.released = true; } };
    } } });
    let seen; // Until a test says otherwise, it's what the browser says.
    const real = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState').get;
    Object.defineProperty(document, 'visibilityState', { get: () => seen ?? real.call(document) });
    window.look = state => { seen = state; document.dispatchEvent(new Event('visibilitychange')); };
    addEventListener('DOMContentLoaded', () => new MutationObserver(() => {
      const on = document.getElementById('toast')?.classList.contains('on') ?? false;
      if (on && !window.toasting) window.noticed.toasts++;
      window.toasting = on;
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] }));
  }, refuse);
}
const noticed = page => page.evaluate(() => window.noticed);
const notes = async page => (await noticed(page)).notes;
const awake = (page, times) => expect.poll(async () => (await noticed(page)).awake).toBe(times);

module.exports = { NOW, at, later, opener, timer, button, length, choose, left, close, choice, closeSettings, alreadyOn, notice, noticed, notes, awake };
