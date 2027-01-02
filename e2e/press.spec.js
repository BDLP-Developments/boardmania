const { test, expect, GAMES, open, popup } = require('./app');

// What something looks like: itself and what's in it.
const look = control => control.evaluate(element => [element, ...element.querySelectorAll('*')].map(part => {
  const { transform, filter, boxShadow, backgroundColor } = getComputedStyle(part);
  return [transform, filter, boxShadow, backgroundColor].join();
}).join('\n'));

/** Holds a finger on it, and then moves it away so nothing opens. */
async function press(page, control, { shows = true } = {}) {
  await control.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await control.boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  const before = await look(control);
  const same = () => expect.poll(() => look(control), String(control)).toBe(before);
  await page.mouse.down();
  if (shows) await expect.poll(() => look(control), String(control)).not.toBe(before);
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
  await page.locator('#log .chips button').first().click();
  await page.getByRole('button', { name: 'Next' }).click();
  await press(page, page.locator('#log .tile').first());
});
