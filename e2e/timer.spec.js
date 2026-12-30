const { test, expect, GAMES, open, popup, said, tapTile } = require('./app');

const NOW = Date.parse('2025-12-30T20:00:00+01:00'); // As in app.js.
const at = (page, seconds) => page.clock.setFixedTime(NOW + seconds * 1000);

const opener = page => page.getByRole('button', { name: /^Timer/ });
const timer = page => popup(page, 'Timer');
const button = (page, name) => timer(page).getByRole('button', { name, exact: true });
const length = (page, name) => timer(page).getByRole('radio', { name, exact: true });
const choose = (page, name) => length(page, name).locator('..').click();
const left = (page, time) => expect(timer(page).getByRole('timer')).toHaveText(time);
const heard = (page, words) => expect(timer(page).getByRole('status')).toHaveText(words);
const close = page => button(page, 'Close').click();

/** Notes sounds and the screen staying on, which a test can't hear or see. */
async function notice(page) {
  await page.addInitScript(() => {
    window.noticed = { notes: 0, awake: 0 };
    const node = { connect: next => next };
    window.AudioContext = class { state = 'running'; currentTime = 0; destination = node; resume = async () => {}; };
    window.GainNode = class { gain = { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }; connect = node.connect; };
    window.OscillatorNode = class { connect = node.connect; start() { window.noticed.notes++; } stop() {} };
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => {
      window.noticed.awake++;
      return { released: false, async release() { if (!this.released) window.noticed.awake--; this.released = true; } };
    } } });
  });
}
const notes = page => page.evaluate(() => window.noticed.notes);
const awake = (page, times) => expect.poll(() => page.evaluate(() => window.noticed.awake)).toBe(times);

test('starts, pauses, goes on and turns over for the next turn', async ({ page, newGroup }) => {
  await notice(page);
  await open(page, await newGroup({ plays: GAMES }));
  await opener(page).click();
  await expect(timer(page).getByRole('heading', { name: 'Timer' })).toBeFocused();
  await expect(length(page, '1 minute')).toBeChecked();
  await left(page, '1:00');
  await awake(page, 0);

  await button(page, 'Start').click();
  await heard(page, 'Started, 1 minute');
  await awake(page, 1);
  await at(page, 20);
  await left(page, '0:40');
  await expect(timer(page).getByRole('timer')).toHaveAccessibleName('40 seconds left');
  await heard(page, 'Started, 1 minute'); // Not every second.

  await button(page, 'Pause').click();
  await awake(page, 0);
  await at(page, 500);
  await button(page, 'Start').click();
  await left(page, '0:40');
  await heard(page, 'Started, 40 seconds');
  await at(page, 510);
  await left(page, '0:30');

  await button(page, 'Next turn').click();
  await left(page, '1:00');
  await at(page, 515);
  await left(page, '0:55');
  await button(page, 'Turn the hourglass over').click();
  await left(page, '1:00');
  await expect(button(page, 'Pause')).toBeVisible();
  await awake(page, 1);
});

test('the sand runs from the top to the bottom', async ({ page, newGroup }) => {
  await open(page, await newGroup());
  await opener(page).click();
  const sand = () => timer(page).locator('.sand').evaluateAll(parts => parts.map(part => Number(part.style.transform.match(/[\d.]+/)[0])));
  const [fullTop, emptyBottom] = await sand();
  await button(page, 'Start').click();
  await at(page, 30);
  await left(page, '0:30');
  const [halfTop, halfBottom] = await sand();
  expect(halfTop).toBeGreaterThan(fullTop); // Lower on the screen.
  expect(halfBottom).toBeLessThan(emptyBottom);
  await at(page, 61);
  await left(page, 'Time’s up!');
  const [emptyTop, fullBottom] = await sand();
  expect(emptyTop).toBeGreaterThan(halfTop);
  expect(fullBottom).toBeLessThan(halfBottom);
});

test('when the time is up it says so and makes one sound', async ({ page, newGroup }) => {
  await notice(page);
  await open(page, await newGroup({ plays: GAMES }));
  await opener(page).click();
  await button(page, 'Start').click();
  await at(page, 60);
  await left(page, 'Time’s up!');
  await heard(page, 'Time’s up!');
  await awake(page, 0);
  expect(await notes(page)).toBe(3); // The notes of one sound.

  await button(page, 'Next turn').click();
  await left(page, '1:00');
  await at(page, 120);
  await left(page, 'Time’s up!');
  expect(await notes(page)).toBe(6);
  await close(page);
  await expect(opener(page)).toHaveAccessibleName('Timer'); // They've seen it.
  await opener(page).click();
  await left(page, '1:00');
});

test('the sound can be off, and that and the length are remembered', async ({ page, newGroup }) => {
  await notice(page);
  const group = await newGroup();
  await open(page, group);
  await opener(page).click();
  const sound = timer(page).getByRole('switch', { name: 'Sound' });
  await expect(sound).toBeChecked();
  await sound.click();
  await expect(sound).not.toBeChecked();
  await choose(page, '30 seconds');
  await left(page, '0:30');
  await page.reload();
  await opener(page).click();
  await expect(sound).not.toBeChecked();
  await expect(length(page, '30 seconds')).toBeChecked();
  await button(page, 'Start').click();
  await at(page, 30);
  await left(page, 'Time’s up!');
  expect(await notes(page)).toBe(0);
});

test('another length starts from the beginning, and keeps running if it was', async ({ page, newGroup }) => {
  await open(page, await newGroup());
  await opener(page).click();
  for (const [name, time] of [['30 seconds', '0:30'], ['1 minute', '1:00'], ['2 minutes', '2:00'], ['3 minutes', '3:00'], ['5 minutes', '5:00']]) {
    await choose(page, name);
    await left(page, time);
    await expect(button(page, 'Start')).toBeVisible();
  }
  await button(page, 'Start').click();
  await at(page, 10);
  await left(page, '4:50');
  await choose(page, '2 minutes');
  await left(page, '2:00');
  await heard(page, 'Started, 2 minutes');
  await at(page, 11);
  await left(page, '1:59');
});

test('keeps going when it’s closed, while they log a game', async ({ page, newGroup }) => {
  await notice(page);
  const group = await newGroup({ players: ['Sam', 'Kim'], games: [{ game: 'Azul' }] });
  await open(page, group);
  await opener(page).press('Enter'); // Safari only gives a button the focus with the keyboard.
  await button(page, 'Start').click();
  await awake(page, 1);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(opener(page)).toBeFocused();
  await awake(page, 0);
  await at(page, 15);
  await expect(opener(page)).toHaveText('0:45');
  await expect(opener(page)).toHaveAccessibleName('Timer, running'); // Without the time, or it would be read out every second.

  await page.getByRole('button', { name: 'Log a game' }).click();
  const log = page.locator('#log');
  await log.getByRole('button', { name: 'Azul' }).click();
  await at(page, 61);
  await said(page, 'Time’s up!');
  expect(await notes(page)).toBe(3);
  await tapTile(log, 'Sam');
  await tapTile(log, 'Kim');
  await log.getByRole('button', { name: 'Next' }).click();
  await tapTile(log, 'Sam');
  await log.getByRole('button', { name: 'Save' }).click();
  await popup(page, 'Who are you?').getByRole('button', { name: 'Sam' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await group.read()).plays).toHaveLength(1);

  await expect(opener(page)).toHaveAccessibleName('Timer, time’s up');
  await opener(page).click();
  await left(page, 'Time’s up!');
});

test('a message with something to tap stays until it’s gone', async ({ page, newGroup }) => {
  const group = await newGroup({ players: ['Sam', 'Kim'], games: [{ game: 'Azul' }] });
  await open(page, group);
  await opener(page).click();
  await button(page, 'Start').click();
  await close(page);
  await page.getByRole('button', { name: 'Log a game' }).click();
  const log = page.locator('#log');
  await log.getByRole('button', { name: 'Azul' }).click();
  await tapTile(log, 'Sam');
  await tapTile(log, 'Kim');
  await log.getByRole('button', { name: 'Next' }).click();
  await tapTile(log, 'Sam');
  await log.getByRole('button', { name: 'Save' }).click();
  await popup(page, 'Who are you?').getByRole('button', { name: 'Sam' }).click();
  const again = page.getByRole('button', { name: 'Play again' });
  await expect(again).toBeVisible();
  await at(page, 61);
  await expect(opener(page)).toHaveAccessibleName('Timer, time’s up');
  await expect(again).toBeVisible();
  await again.click();
  await said(page, 'Time’s up!');
});

test('stays right after reloading, running, paused and run out', async ({ page, newGroup }) => {
  await notice(page);
  await open(page, await newGroup({ plays: GAMES }));
  await opener(page).click();
  await button(page, 'Start').click();
  await at(page, 10);
  await page.reload();
  await expect(opener(page)).toHaveText('0:50');
  await opener(page).click();
  await left(page, '0:50');
  await button(page, 'Pause').click();
  await at(page, 300);
  await page.reload();
  await expect(opener(page)).toHaveAccessibleName('Timer, paused');
  await expect(opener(page)).toHaveText(/^0:50/);
  await opener(page).click();
  await button(page, 'Start').click();

  await at(page, 400);
  await page.reload();
  await expect(opener(page)).toHaveAccessibleName('Timer, time’s up');
  await said(page, 'Time’s up!');
  expect(await notes(page)).toBe(0); // Too long ago for a sound.
  await opener(page).click();
  await left(page, 'Time’s up!');
});

test('still works if the browser won’t keep anything', async ({ page, newGroup }) => {
  await page.addInitScript(() => {
    for (const name of ['getItem', 'setItem', 'removeItem']) Storage.prototype[name] = () => { throw new Error('No storage here'); };
  });
  await open(page, await newGroup());
  await opener(page).click();
  await choose(page, '2 minutes');
  await button(page, 'Start').click();
  await at(page, 30);
  await close(page);
  await expect(opener(page)).toHaveText('1:30');
});

test('another open tab follows along', async ({ page, context, newGroup }) => {
  const group = await newGroup();
  await open(page, group);
  const other = await context.newPage();
  await other.clock.setFixedTime(NOW);
  await open(other, group);
  await opener(page).click();
  await button(page, 'Start').click();
  await expect(opener(other)).toHaveText('1:00');
  await button(page, 'Pause').click();
  await expect(opener(other)).toHaveAccessibleName('Timer, paused');
  await other.close();
});

test('a link that can only watch has it too, and nothing is sent', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  const changes = [];
  page.on('request', request => { if (request.method() !== 'GET') changes.push(request.url()); });
  await open(page, group.viewKey);
  await expect(page.getByRole('button', { name: 'Log a game' })).toHaveCount(0);
  await opener(page).click();
  await button(page, 'Start').click();
  await at(page, 5);
  await left(page, '0:55');
  await close(page);
  await expect(opener(page)).toHaveText('0:55');
  expect(changes).toEqual([]);
});

test('works with the keyboard', async ({ page, newGroup }) => {
  await open(page, await newGroup());
  await opener(page).focus();
  await page.keyboard.press('Enter');
  await length(page, '1 minute').focus();
  await page.keyboard.press('ArrowRight');
  await expect(length(page, '2 minutes')).toBeChecked();
  await button(page, 'Start').focus();
  await page.keyboard.press('Space');
  await expect(button(page, 'Pause')).toBeFocused();
  await at(page, 30);
  await left(page, '1:30');
  await button(page, 'Turn the hourglass over').focus();
  await page.keyboard.press('Enter');
  await left(page, '2:00');
  await expect(button(page, 'Turn the hourglass over')).toBeFocused();
});

for (const [reducedMotion, moves] of [['no-preference', true], ['reduce', false]]) {
  test(`${moves ? 'spins and pours' : 'only the sand’s level and the number change'} with motion set to ${reducedMotion}`, async ({ page, newGroup }) => {
    await page.emulateMedia({ reducedMotion });
    await open(page, await newGroup());
    await opener(page).click();
    await button(page, 'Next turn').click();
    const moving = await timer(page).locator('.turn').evaluate(part => part.getAnimations({ subtree: true }).map(({ animationName }) => animationName));
    expect(moving.includes('turn-over')).toBe(moves);
    expect(moving.includes('pour')).toBe(moves);
    await expect(timer(page).locator('.stream')).toBeVisible({ visible: moves });
    await at(page, 30);
    await left(page, '0:30');
  });
}

for (const width of [320, 390]) {
  test(`fits next to Log a game and in its pop-up at ${width} pixels`, async ({ page, newGroup }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    await open(page, await newGroup({ plays: GAMES }));
    const log = page.getByRole('button', { name: 'Log a game' });
    const fits = async () => {
      const [main, small] = [await log.boundingBox(), await opener(page).boundingBox()];
      expect(main.width).toBeGreaterThan(small.width * 1.8);
      expect(main.x + main.width).toBeLessThan(small.x);
      expect(small.x + small.width).toBeLessThanOrEqual(width);
      expect(Math.abs(main.height - small.height)).toBeLessThan(2);
      for (const part of [log, opener(page)]) expect(await part.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
      expect(await log.evaluate(node => { const words = document.createRange(); words.selectNodeContents(node); return words.getClientRects().length; })).toBe(1);
    };
    await fits();
    await opener(page).click();
    await choose(page, '5 minutes');
    await button(page, 'Start').click();
    const box = page.locator('#turn-timer');
    expect(await box.evaluate(node => [node.scrollWidth - node.clientWidth, node.scrollHeight - node.clientHeight])).toEqual([0, 0]);
    await close(page);
    await expect(opener(page)).toHaveText('5:00');
    await fits();
    await at(page, 301);
    await expect(opener(page)).toHaveText('0:00');
    await fits();
  });
}
