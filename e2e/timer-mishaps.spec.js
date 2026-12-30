const { test, expect, open, popup, said, tapTile } = require('./app');
const { NOW, at, opener, timer, button, left, close, notice, noticed, notes, awake, alreadyOn } = require('./timer');

alreadyOn();

const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('boardmania.timer.countdown')));
const hide = page => page.evaluate(() => window.look('hidden'));
const show = page => page.evaluate(() => window.look('visible'));

test('two tabs ring once, and say it once', async ({ page, context, newGroup }) => {
  const group = await newGroup();
  const other = await context.newPage();
  await other.clock.setFixedTime(NOW);
  for (const tab of [page, other]) { await notice(tab); await open(tab, group); }
  await opener(other).click(); // A tap, so sound is allowed there too.
  await button(other, 'Start').click();
  await close(other);
  await opener(page).click();
  await button(page, 'Next turn').click();
  await hide(other);
  await at(page, 61);
  await left(page, 'Time’s up!');
  await at(other, 61);
  await show(other);
  await expect(opener(other)).toHaveAccessibleName('Timer, time’s up');
  await other.waitForTimeout(1200);
  expect((await noticed(page)).notes + (await noticed(other)).notes).toBe(3);
  expect((await noticed(other)).toasts).toBe(0);
  await other.close();
});

test('while nobody looks, the screen may turn off, and it says that the time is up once they’re back', async ({ page, newGroup }) => {
  await notice(page);
  await open(page, await newGroup());
  await opener(page).click();
  await button(page, 'Start').click();
  await expect.poll(async () => (await noticed(page)).awake).toBe(1);
  await hide(page);
  await expect.poll(async () => (await noticed(page)).awake).toBe(0);
  await at(page, 20);
  await page.waitForTimeout(1200);
  await left(page, '1:00'); // Nobody sees it, so it isn't drawn.
  await show(page);
  await left(page, '0:40');
  await close(page);
  await hide(page);
  await at(page, 100);
  await page.waitForTimeout(500);
  expect((await noticed(page)).toasts).toBe(0);
  await show(page);
  await said(page, 'Time’s up!');
  expect(await noticed(page)).toMatchObject({ toasts: 1, notes: 0 });
});

test('goes on from the whole time if the clock is put back, also after reloading', async ({ page, newGroup }) => {
  await notice(page);
  await open(page, await newGroup());
  await opener(page).click();
  await button(page, 'Start').click();
  await at(page, -3600);
  await expect.poll(async () => (await saved(page)).endsAt).toBe(NOW - 3540000);
  await at(page, -3590);
  await left(page, '0:50');
  await at(page, -7200);
  await page.reload();
  await expect(opener(page)).toHaveText('1:00');
});

test('last night’s turn is forgotten in a page that stayed open', async ({ page, newGroup }) => {
  await notice(page);
  await open(page, await newGroup());
  await opener(page).click();
  await button(page, 'Start').click();
  await close(page);
  await hide(page);
  await at(page, 13 * 3600);
  await show(page);
  await expect(opener(page)).toHaveAccessibleName('Timer');
  expect(await noticed(page)).toMatchObject({ toasts: 0, notes: 0 });
});

test('a message that waited its turn doesn’t cover the timer that says the same', async ({ page, newGroup }) => {
  await notice(page);
  await open(page, await newGroup({ players: ['Sam', 'Kim'], games: [{ game: 'Azul' }] }));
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
  await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible();
  await at(page, 61);
  await expect(opener(page)).toHaveAccessibleName('Timer, time’s up');
  await opener(page).click();
  await left(page, 'Time’s up!');
  await page.locator('#toast').dispatchEvent('keydown', { key: 'Escape' }); // The first message goes away.
  await page.waitForTimeout(600);
  expect((await noticed(page)).toasts).toBe(1);
});

for (const [name, then] of [
  ['the sound is turned off', async page => timer(page).getByRole('switch', { name: 'Sound' }).click()],
  ['the next turn starts', async page => button(page, 'Next turn').click()],
  ['the browser still refuses', async () => {}],
]) {
  test(`a sound that has to wait stays quiet if meanwhile ${name}`, async ({ page, newGroup }) => {
    await notice(page);
    await open(page, await newGroup());
    await opener(page).click();
    await button(page, 'Start').click();
    await page.evaluate(() => {
      window.audio.state = 'suspended';
      window.audio.resume = () => new Promise(resolve => { (window.resumed ??= []).push(resolve); });
    });
    await at(page, 60);
    await left(page, 'Time’s up!');
    await then(page);
    await page.evaluate(refuses => {
      if (!refuses) window.audio.state = 'running';
      for (const resolve of window.resumed) resolve();
    }, name.includes('refuses'));
    await page.waitForTimeout(200);
    expect((await noticed(page)).notes).toBe(0);
  });
}

test('a phone that won’t keep the screen on isn’t asked every second', async ({ page, newGroup }) => {
  await notice(page, { refuse: true });
  await open(page, await newGroup());
  await opener(page).click();
  await button(page, 'Start').click();
  for (const second of [1, 2, 3]) {
    await at(page, second);
    await left(page, `0:${60 - second}`);
  }
  expect((await noticed(page)).asked).toBe(1);
  await hide(page);
  await show(page);
  await expect.poll(async () => (await noticed(page)).asked).toBe(2);
});

test('only spins when it’s turned over', async ({ page, newGroup }) => {
  await notice(page);
  await open(page, await newGroup());
  await opener(page).click();
  await page.evaluate(() => {
    window.spins = 0;
    document.addEventListener('animationstart', ({ animationName }) => { if (animationName === 'turn-over') window.spins++; });
  });
  const spins = () => page.evaluate(() => window.spins);
  await button(page, 'Next turn').click();
  await expect.poll(spins).toBe(1);
  await page.waitForTimeout(800);
  await button(page, 'Pause').click();
  await button(page, 'Start').click();
  await at(page, 61);
  await left(page, 'Time’s up!');
  await timer(page).getByRole('radio', { name: '2 minutes' }).locator('..').click();
  await left(page, '2:00');
  await page.waitForTimeout(200);
  expect(await spins()).toBe(1);
});
