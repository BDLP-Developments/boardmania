const { test, expect, open, said } = require('./app');
const { NOW, at, later, opener, timer, button, left, close, notice, noticed, alreadyOn } = require('./timer');

alreadyOn();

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

test('a sound that has to wait stays quiet if the browser still refuses, the next turn starts, or the sound is turned off', async ({ page, newGroup }) => {
  await notice(page);
  await open(page, await newGroup());
  await opener(page).click();
  let time = 0;
  for (const [name, then] of [
    ['still refuses', async () => {}],
    ['next turn', () => button(page, 'Next turn').click()],
    ['sound off', () => timer(page).getByRole('switch', { name: 'Sound' }).click()],
  ]) {
    await page.evaluate(() => { window.audio = { state: 'running', resume: async () => {} }; });
    await button(page, 'Next turn').click();
    await later(page, time + 59.95); // Before the sound has to wait, as looking at once would wake it.
    await page.evaluate(() => {
      window.resumed = [];
      window.audio.state = 'suspended';
      window.audio.resume = () => new Promise(resolve => { window.resumed.push(resolve); });
    });
    await at(page, time += 60);
    await left(page, 'Time’s up!');
    expect(await page.evaluate(() => window.resumed.length), name).toBe(1); // It waits.
    await then();
    await page.evaluate(refuses => {
      if (!refuses) window.audio.state = 'running';
      for (const resolve of window.resumed) resolve();
    }, name === 'still refuses');
    await page.waitForTimeout(200);
    expect((await noticed(page)).notes, name).toBe(0);
  }
});

test('a phone that won’t keep the screen on isn’t asked every second', async ({ page, newGroup }) => {
  await notice(page, { refuse: true });
  await open(page, await newGroup());
  await opener(page).click();
  await button(page, 'Start').click();
  for (const second of [2, 3, 4]) {
    await at(page, second - .05); // Just before the next second starts, so it looks again soon.
    await left(page, `0:${61 - second}`);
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
  await later(page, 61);
  await left(page, 'Time’s up!');
  await timer(page).getByRole('radio', { name: '2 minutes' }).locator('..').click();
  await left(page, '2:00');
  await page.waitForTimeout(200);
  expect(await spins()).toBe(1);
});
