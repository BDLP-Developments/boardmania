const { test, expect, GAMES, open, popup } = require('./app');

// What something looks like: itself and what's in it.
const look = control => control.evaluate(element => [element, ...element.querySelectorAll('*')].map(part => {
  const { transform, backgroundColor } = getComputedStyle(part); // Not the glow around it, which alone is hard to see.
  return [transform, backgroundColor].join();
}).join('\n'));

/** The lowest contrast between the words in it and what's behind them. Nothing it's used on is see-through. */
const contrast = control => control.evaluate(element => {
  const numbers = color => color.match(/[\d.]+/g).map(Number);
  const light = color => numbers(color).slice(0, 3).map(part => (part / 255 <= .04 ? part / 255 / 12.92 : ((part / 255 + .055) / 1.055) ** 2.4)).reduce((sum, part, at) => sum + part * [.2126, .7152, .0722][at], 0);
  const behind = part => { const { backgroundColor } = getComputedStyle(part); return numbers(backgroundColor)[3] === 0 ? behind(part.parentElement) : backgroundColor; };
  return Math.min(...[element, ...element.querySelectorAll('*')].filter(part => [...part.childNodes].some(node => node.nodeType === Node.TEXT_NODE)).map(part => {
    const [more, less] = [light(getComputedStyle(part).color), light(behind(part))].sort((a, b) => b - a);
    return (more + .05) / (less + .05);
  }));
});

/** Holds a finger on it, and then moves it away so nothing opens. */
async function press(page, control, { shows = true } = {}) {
  await control.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await control.boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  const before = await look(control);
  const same = () => expect.poll(() => look(control), String(control)).toBe(before);
  await page.mouse.down();
  if (shows) {
    await expect.poll(() => look(control), String(control)).not.toBe(before);
    expect(await contrast(control), `${control} is easy to read`).toBeGreaterThan(4.5);
  }
  else await same();
  await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointercancel'))); // The browser says this when a finger starts to scroll.
  await same();
  await page.mouse.move(1, 1);
  await page.mouse.up();
}

test('every kind of control shows a finger on it until it scrolls, and without the browser’s grey box @both', async ({ page, newGroup }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // Nothing fades, so every look is there at once.
  await open(page, await newGroup({ plays: GAMES, games: [{ game: 'Azul', owners: ['Kim'] }] }));
  const grey = await page.evaluate(() => [...document.querySelectorAll('body, button, a, select')].map(part => getComputedStyle(part).webkitTapHighlightColor).filter(Boolean));
  expect(grey.filter(color => color !== 'rgba(0, 0, 0, 0)')).toEqual([]); // Only browsers for phones know it.

  await press(page, page.getByRole('button', { name: 'Players' }));
  await press(page, page.getByRole('button', { name: 'Log a game' }));
  await press(page, page.getByRole('button', { name: 'Change the group’s name' }));
  await press(page, page.getByLabel('Count wins from'));
  await press(page, page.locator('.lane').getByRole('button').first());

  await page.getByRole('button', { name: 'Players' }).click();
  await press(page, popup(page, 'Players').getByRole('button', { name: 'Close' }));
  await press(page, popup(page, 'Players').getByRole('button', { name: /^Sam/ }));
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /^Settings/ }).click();
  await press(page, popup(page, 'Settings').getByRole('switch', { name: 'Hourglass' }));
  await press(page, popup(page, 'Settings').locator('label', { hasText: 'Dark' }));
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Inventory' }).click();
  await popup(page, 'Inventory').getByRole('button', { name: /Azul/ }).click();
  const stars = page.getByRole('button', { name: '3 stars' });
  await press(page, stars);
  await stars.evaluate(button => { button.disabled = true; });
  await press(page, stars, { shows: false });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Log a game' }).click();
  await press(page, page.locator('#log .chips button').first());
  await press(page, page.locator('#log-close'));
  await page.locator('#log .chips button').first().click();
  await page.getByRole('button', { name: 'Next' }).click();
  const tile = page.locator('#log .tile').first();
  for (const colorScheme of ['light', 'dark']) { // Once picked and once not.
    await page.emulateMedia({ colorScheme });
    await press(page, tile);
    await tile.click();
  }
  await page.keyboard.press('Escape');
});

test('words stay easy to read under a finger, picked or not, in light and dark', async ({ page, newGroup }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, await newGroup({ plays: GAMES, games: ['Azul', 'Uno'].map(game => ({ game, owners: ['Kim'] })) }));
  await page.getByRole('button', { name: 'Pick a game' }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  const games = page.locator('#picker-chips button');
  await games.first().click();
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    await press(page, games.first());
    await press(page, games.last());
  }
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByLabel('Type of game').selectOption('Cards');
  await press(page, page.getByRole('button', { name: /only\. Show all$/ })); // Still in the dark.
});
