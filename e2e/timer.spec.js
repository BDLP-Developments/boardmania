const { test, expect, GAMES, open, popup, said, tapTile } = require('./app');
const { at, later, opener, timer, button, length, choose, left, close, notice, noticed, notes, awake, alreadyOn } = require('./timer');

alreadyOn();

const heard = (page, words) => expect(timer(page).getByRole('status')).toHaveText(words);

test('starts, pauses, goes on, turns over for the next turn, and takes another length', { tag: '@both' }, async ({ page, newGroup }) => {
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
  await later(page, 500);
  await button(page, 'Start').click();
  await left(page, '0:40');
  await heard(page, 'Started, 40 seconds');
  await later(page, 510);
  await left(page, '0:30');

  await button(page, 'Next turn').click();
  await left(page, '1:00');
  await later(page, 515);
  await left(page, '0:55');
  await button(page, 'Turn the hourglass over').click();
  await left(page, '1:00');
  await expect(button(page, 'Pause')).toBeVisible();
  await awake(page, 1);

  await choose(page, '2 minutes'); // From the beginning, and it keeps running.
  await left(page, '2:00');
  await heard(page, 'Started, 2 minutes');
  await later(page, 516);
  await left(page, '1:59');
});

test('it spins, pours and runs from the top to the bottom, and with less motion only the sand’s level changes', async ({ page, newGroup }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page, await newGroup());
  await opener(page).click();
  const sand = () => timer(page).locator('.sand').evaluateAll(parts => parts.map(part => Number(part.style.transform.match(/[\d.]+/)[0])));
  const moving = () => timer(page).locator('.turn').evaluate(part => part.getAnimations({ subtree: true }).map(({ animationName }) => animationName));
  const stream = timer(page).locator('.stream');
  const [fullTop, emptyBottom] = await sand();
  await button(page, 'Next turn').click();
  expect(await moving()).toEqual(expect.arrayContaining(['turn-over', 'pour']));
  await expect(stream).toHaveCSS('display', 'inline'); // A line has no width, so it never counts as visible.
  await later(page, 30);
  await left(page, '0:30');
  const [halfTop, halfBottom] = await sand();
  expect(halfTop).toBeGreaterThan(fullTop); // Lower on the screen.
  expect(halfBottom).toBeLessThan(emptyBottom);
  await later(page, 61);
  await left(page, 'Time’s up!');
  const [emptyTop, fullBottom] = await sand();
  expect(emptyTop).toBeGreaterThan(halfTop);
  expect(fullBottom).toBeLessThan(halfBottom);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await button(page, 'Next turn').click();
  await left(page, '1:00');
  const names = await moving();
  expect(names).not.toContain('turn-over');
  expect(names).not.toContain('pour');
  await expect(stream).toHaveCSS('display', 'none');
  await later(page, 91);
  await left(page, '0:30');
  expect(await sand()).toEqual([halfTop, halfBottom]);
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
  await later(page, 120);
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
  await later(page, 30);
  await left(page, 'Time’s up!');
  expect(await notes(page)).toBe(0);
});

test('keeps going when it’s closed, while they log a game', async ({ page, newGroup }) => {
  await notice(page);
  const group = await newGroup({ players: ['Sam', 'Kim'], games: [{ game: 'Azul', owners: ['Kim'] }] });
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
  await later(page, 61);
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

test('a message with something to tap stays until it’s gone, and what waited isn’t said if they can see it', async ({ page, newGroup }) => {
  await notice(page);
  await open(page, await newGroup({ players: ['Sam', 'Kim'], games: [{ game: 'Azul', owners: ['Kim'] }] }));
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
  await later(page, 61);
  await expect(opener(page)).toHaveAccessibleName('Timer, time’s up');
  await expect(again).toBeVisible();
  await again.click();
  await said(page, 'Time’s up!');

  await tapTile(log, 'Sam');
  await log.getByRole('button', { name: 'Save' }).click();
  await expect(again).toBeVisible();
  await opener(page).click();
  await button(page, 'Next turn').click();
  await close(page);
  await later(page, 122);
  await expect(opener(page)).toHaveAccessibleName('Timer, time’s up');
  await opener(page).click();
  await left(page, 'Time’s up!');
  await expect(again).toBeVisible();
  const { toasts } = await noticed(page);
  await page.locator('#toast').dispatchEvent('keydown', { key: 'Escape' }); // The first message goes away.
  await page.waitForTimeout(600);
  expect((await noticed(page)).toasts).toBe(toasts);
});

test('stays right after reloading, running, paused, run out and with the clock put back', async ({ page, newGroup }) => {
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

  await button(page, 'Next turn').click();
  await later(page, 340);
  await left(page, '1:00');
  await later(page, 350);
  await left(page, '0:50'); // It goes on from the whole time.
  await page.reload();
  await expect(opener(page)).toHaveText('0:50'); // Also when it was saved before the clock changed.
  await at(page, -7200);
  await page.reload();
  await expect(opener(page)).toHaveText('1:00');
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
  await later(page, 30);
  await left(page, '1:30');
  await button(page, 'Turn the hourglass over').focus();
  await page.keyboard.press('Enter');
  await left(page, '2:00');
  await expect(button(page, 'Turn the hourglass over')).toBeFocused();
});

test('fits next to Log a game and in its pop-up at 320 and 390 pixels', async ({ page, newGroup }) => {
  await open(page, await newGroup({ plays: GAMES }));
  const log = page.getByRole('button', { name: 'Log a game' });
  for (const [width, height, start] of [[320, 568, 0], [390, 844, 400]]) {
    await page.setViewportSize({ width, height });
    await later(page, start);
    const fits = async () => {
      const [main, small] = [await log.boundingBox(), await opener(page).boundingBox()];
      expect(main.width).toBeGreaterThan(small.width * 1.8);
      expect(main.x + main.width).toBeLessThan(small.x);
      expect(small.x + small.width).toBeLessThanOrEqual(width);
      expect(Math.abs(main.height - small.height)).toBeLessThan(2);
      for (const part of [log, opener(page)]) expect(await part.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
      expect(await log.evaluate(node => { const words = document.createRange(); words.selectNodeContents(node); return words.getClientRects().length; })).toBe(1);
    };
    await expect(opener(page)).toHaveAccessibleName('Timer');
    await fits();
    await opener(page).click();
    await choose(page, '5 minutes');
    await button(page, 'Start').click();
    const box = page.locator('#turn-timer');
    expect(await box.evaluate(node => [node.scrollWidth - node.clientWidth, node.scrollHeight - node.clientHeight])).toEqual([0, 0]);
    await close(page);
    await expect(opener(page)).toHaveText('5:00');
    await fits();
    await later(page, start + 301);
    await expect(opener(page)).toHaveText('0:00');
    await fits();
    await opener(page).click(); // They've seen it, so it's ready for a new turn.
    await close(page);
  }
});

test('the number is in the middle at 320 and 390 pixels, and nothing moves within a minute', async ({ page, newGroup }) => {
  await open(page, await newGroup());
  await opener(page).click();
  await page.evaluate(() => document.fonts.ready);
  // Where the first and last number are drawn, which a pen can tell better than their boxes.
  const drawn = () => timer(page).getByRole('timer').evaluate(line => {
    const pen = document.createElement('canvas').getContext('2d');
    const style = getComputedStyle(line);
    pen.font = `${style.fontSize} ${style.fontFamily}`;
    const edges = [...line.children].map(sign => {
      const box = sign.getBoundingClientRect();
      const { width: wide, actualBoundingBoxLeft, actualBoundingBoxRight } = pen.measureText(sign.textContent);
      const from = box.left + (box.width - wide) / 2;
      return { left: from - actualBoundingBoxLeft, right: from + actualBoundingBoxRight, box: box.left };
    });
    const card = line.parentElement.getBoundingClientRect();
    return { off: (edges[0].left + edges.at(-1).right) / 2 - (card.left + card.width / 2), places: edges.map(({ box }) => box) };
  });
  for (const [width, start] of [[320, 0], [390, 100]]) {
    await page.setViewportSize({ width, height: 844 });
    await later(page, start);
    for (const [length, time] of [['30 seconds', '0:30'], ['1 minute', '1:00'], ['2 minutes', '2:00'], ['3 minutes', '3:00'], ['5 minutes', '5:00']]) {
      await choose(page, length);
      await left(page, time);
      await expect(button(page, 'Start')).toBeVisible();
      expect(Math.abs((await drawn()).off), `${length} at ${width} pixels`).toBeLessThan(4);
    }
    await choose(page, '2 minutes');
    await button(page, 'Start').click();
    await later(page, start + 1);
    await left(page, '1:59');
    const { places } = await drawn();
    for (const [second, time] of [[9, '1:51'], [20, '1:40'], [49, '1:11']]) {
      await later(page, start + second);
      await left(page, time);
      expect((await drawn()).places).toEqual(places);
    }
    await button(page, 'Pause').click();
  }
});
