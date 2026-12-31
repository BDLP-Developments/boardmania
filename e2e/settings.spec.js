const { test, expect, GAMES, open, popup, gear } = require('./app');
const hourglass = require('./timer');

const LIGHT = { theme: 'light', table: 'rgb(255, 208, 46)', scheme: 'light', bars: ['#ffd02e'], chevron: true };
const DARK = { theme: 'dark', table: 'rgb(27, 16, 41)', scheme: 'dark', bars: ['#1b1029'], chevron: false };

const choice = (page, name) => popup(page, 'Settings').getByRole('radio', { name, exact: true });
const tap = (page, name) => choice(page, name).click();
const saved = page => page.evaluate(() => localStorage.getItem('boardmania.theme.choice'));

/** The page's colors, and those of the browser's own parts: the bar around the page, its menus and scroll bars. */
const looks = (page, expected) => expect.poll(() => page.evaluate(() => {
  const root = getComputedStyle(document.documentElement);
  return {
    theme: document.documentElement.dataset.theme,
    table: root.backgroundColor,
    scheme: root.colorScheme.replace('only', '').trim(),
    bars: [...document.querySelectorAll('meta[name="theme-color"]')].filter(bar => matchMedia(bar.media).matches).map(bar => bar.content),
    chevron: root.getPropertyValue('--chevron').includes('chevron.svg'),
  };
})).toEqual(expected);

test('each choice on a light and on a dark device, remembered for every group', async ({ page, newGroup }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await looks(page, LIGHT);
  await gear(page).click();
  await expect(choice(page, 'Same as device')).toBeChecked();
  await tap(page, 'Dark');
  await expect(choice(page, 'Dark')).toBeChecked();
  await looks(page, DARK);

  await open(page, await newGroup({ plays: GAMES }));
  await looks(page, DARK);
  await gear(page).click();
  await expect(choice(page, 'Dark')).toBeChecked();
  await tap(page, 'Light');
  await looks(page, LIGHT);
  await page.emulateMedia({ colorScheme: 'dark' });
  await looks(page, LIGHT); // A choice stays, whatever the device does.
  await page.reload();
  await looks(page, LIGHT);
  await gear(page).click();
  await tap(page, 'Same as device');
  await looks(page, DARK);
  await page.emulateMedia({ colorScheme: 'light' });
  await looks(page, LIGHT); // It follows the device right away, both ways.
  await page.emulateMedia({ colorScheme: 'dark' });
  await looks(page, DARK);
  await page.reload();
  await looks(page, DARK);

  await gear(page).click();
  await tap(page, 'Dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await looks(page, DARK);
  await tap(page, 'Same as device');
  await looks(page, LIGHT);
  await page.reload();
  await looks(page, LIGHT);
});

test('the colors are there before the page is drawn', { tag: '@both' }, async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('boardmania.theme.choice', 'dark'));
  // Without the page's own script, only the small file in the head can have done it.
  await page.route('**/assets/*.js', route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.reload();
  await expect(page.getByText('Setting up the table…')).toBeVisible();
  await looks(page, DARK);
  expect(await page.evaluate(() => {
    const [script, styles] = ['script[src="/theme.js"]', 'link[rel=stylesheet]'].map(part => document.querySelector(part));
    return !script.async && !script.defer && script.type === '' && Boolean(script.compareDocumentPosition(styles) & Node.DOCUMENT_POSITION_FOLLOWING);
  })).toBe(true);
});

test('follows the device if what’s saved makes no sense', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('boardmania.theme.choice', 'purple'));
  await page.reload();
  await looks(page, DARK);
  await gear(page).click();
  await expect(choice(page, 'Same as device')).toBeChecked();
});

test('a choice counts until the page is closed if the browser won’t keep anything', async ({ page, newGroup }) => {
  await page.addInitScript(() => {
    for (const name of ['getItem', 'setItem', 'removeItem']) Storage.prototype[name] = () => { throw new Error('No storage here'); };
  });
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page, await newGroup());
  await looks(page, LIGHT);
  await gear(page).click();
  await tap(page, 'Dark');
  await looks(page, DARK);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // They looked at something else for a moment.
  await looks(page, DARK);
  await expect(choice(page, 'Dark')).toBeChecked();

  await hourglass.choice(page).click();
  await hourglass.closeSettings(page);
  await hourglass.opener(page).click();
  await hourglass.choose(page, '2 minutes');
  await hourglass.button(page, 'Start').click();
  await hourglass.later(page, 30);
  await hourglass.close(page);
  await expect(hourglass.opener(page)).toHaveText('1:30');
});

test('another open tab changes along', async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await gear(page).click();
  const other = await context.newPage();
  await other.emulateMedia({ colorScheme: 'light' });
  await other.goto('/');
  await gear(other).click();
  await tap(other, 'Dark');
  await looks(page, DARK);
  await expect(choice(page, 'Dark')).toBeChecked();
  await tap(page, 'Same as device');
  await looks(other, LIGHT);
  await expect(choice(other, 'Same as device')).toBeChecked();
  await other.close();
});

test('works with the keyboard, and the X closes it', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await gear(page).focus();
  await page.keyboard.press('Enter');
  const settings = popup(page, 'Settings');
  await expect(settings.getByRole('heading', { name: 'Settings' })).toBeFocused();
  await expect(settings.getByRole('radiogroup', { name: 'Light or dark' }).getByRole('radio')).toHaveCount(3);
  await choice(page, 'Same as device').focus();
  await page.keyboard.press('ArrowRight');
  await expect(choice(page, 'Light')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(choice(page, 'Dark')).toBeChecked();
  await looks(page, DARK);
  await settings.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(gear(page)).toBeFocused();
});

test('a link that can only watch has it too, and changes nothing for the group', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  const before = await group.read();
  const changes = [];
  page.on('request', request => { if (request.method() !== 'GET') changes.push(request.url()); });
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page, group.viewKey);
  await gear(page).click();
  await tap(page, 'Dark');
  await looks(page, DARK);
  expect(await saved(page)).toBe('dark');
  expect(changes).toEqual([]);
  expect(await group.read()).toEqual(before);
});

test('the top of the page fits on the smallest phone', async ({ page, newGroup }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page, await newGroup({ plays: GAMES }));
  const boxes = await page.locator('.race-side header').evaluate(header => [...header.children].map(part => {
    const { left, right, top, bottom } = part.getBoundingClientRect();
    return { left, right, middle: (top + bottom) / 2 };
  }));
  expect(boxes).toHaveLength(3);
  for (const [at, box] of boxes.entries()) {
    expect(box.right).toBeLessThanOrEqual(320);
    expect(box.left).toBeGreaterThanOrEqual(at ? boxes[at - 1].right : 0);
    expect(Math.abs(box.middle - boxes[0].middle)).toBeLessThan(3);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
