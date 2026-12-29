const { test, expect, GAMES, open, popup, gear, openNews } = require('./app');

const row = page => popup(page, 'Settings').getByRole('button', { name: /^What’s new/ });
const unseen = 'Settings, with something you haven’t seen';
const badges = page => popup(page, 'What’s new').getByText('New', { exact: true });
const saved = (page, name) => page.evaluate(key => localStorage.getItem(key), `boardmania.news.${name}`);
const total = page => popup(page, 'What’s new').getByRole('listitem').count();

/** Opens the page again as a phone that remembers only this about What's new. */
async function comeBack(page, remembered) {
  await page.evaluate(entries => {
    for (const name of ['count', 'seen']) localStorage.removeItem(`boardmania.news.${name}`);
    for (const [name, value] of Object.entries(entries)) localStorage.setItem(`boardmania.news.${name}`, value);
  }, remembered);
  await page.reload();
}

test('a first visit has no dot, and the list goes back to the beginning', async ({ page }) => {
  await page.goto('/');
  await expect(gear(page)).toHaveAccessibleName('Settings');
  await openNews(page);
  const news = popup(page, 'What’s new');
  await expect(news.getByRole('heading', { name: 'What’s new', exact: true })).toBeFocused();
  await expect(news.getByRole('listitem').last()).toContainText('The very first version');
  await expect(badges(page)).toHaveCount(0);
  expect(await saved(page, 'count')).toBe(String(await total(page)));
  await news.getByRole('button', { name: 'Back' }).click();
  await expect(popup(page, 'Settings').getByRole('heading', { name: 'Settings' })).toBeFocused();
  await popup(page, 'Settings').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a dot until they’ve looked, also with a link that can only watch', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group.viewKey);
  await expect(gear(page)).toHaveAccessibleName('Settings');
  await comeBack(page, { count: String(Number(await saved(page, 'count')) - 2) });
  await expect(gear(page)).toHaveAccessibleName(unseen);
  await expect(gear(page).locator('.dot')).toBeVisible();
  await gear(page).click();
  await expect(row(page)).toHaveAccessibleName('What’s new, with something you haven’t seen');
  await expect(row(page).locator('.dot')).toBeVisible();
  await row(page).click();
  await expect(badges(page)).toHaveCount(2);
  await expect(popup(page, 'What’s new').getByRole('listitem').first()).toContainText('New');
  await page.keyboard.press('Escape');
  await expect(row(page)).toHaveAccessibleName('What’s new');
  await expect(row(page).locator('.dot')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(gear(page).locator('.dot')).toHaveCount(0);
  await expect(gear(page)).toHaveAccessibleName('Settings');
  await page.reload();
  await expect(gear(page)).toHaveAccessibleName('Settings');
});

test('a phone that remembers a version keeps its dot, and that version', async ({ page }) => {
  await page.goto('/');
  await comeBack(page, { seen: '1.46' }); // The 60th entry.
  await expect(gear(page)).toHaveAccessibleName(unseen);
  await openNews(page);
  await expect(badges(page)).toHaveCount(await total(page) - 60);
  expect(await saved(page, 'count')).toBe(String(await total(page)));
  expect(await saved(page, 'seen')).toBe('1.46');
});

test('an older page doesn’t forget what a newer one showed', async ({ page }) => {
  await page.goto('/');
  await comeBack(page, { count: '9999' });
  await expect(gear(page)).toHaveAccessibleName('Settings');
  await openNews(page);
  await expect(popup(page, 'What’s new')).toBeVisible();
  expect(await saved(page, 'count')).toBe('9999');
});

test('starts afresh if what’s saved isn’t a number', async ({ page }) => {
  await page.goto('/');
  await comeBack(page, { count: 'lots' });
  await expect(gear(page)).toHaveAccessibleName('Settings');
  await openNews(page);
  expect(await saved(page, 'count')).toBe(String(await total(page)));
});
