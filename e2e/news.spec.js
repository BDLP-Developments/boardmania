const { test, expect, GAMES, open, popup, gear, openNews } = require('./app');
const { news } = require('../src/news.ts');

const row = page => popup(page, 'Settings').getByRole('button', { name: /^What’s new/ });
const unseen = 'Settings, with something you haven’t seen';
const badges = page => popup(page, 'What’s new').getByText('New', { exact: true });
const saved = (page, name) => page.evaluate(key => localStorage.getItem(key), `boardmania.news.${name}`);
const total = String(news.length); // Also the ones that no longer hold, which aren't in the list.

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
  const list = popup(page, 'What’s new');
  await expect(list.getByRole('heading', { name: 'What’s new', exact: true })).toBeFocused();
  await expect(list.getByRole('listitem').last()).toContainText('The very first version');
  await expect(badges(page)).toHaveCount(0);
  expect(await saved(page, 'count')).toBe(total);
  await list.getByRole('button', { name: 'Back' }).click();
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

  await comeBack(page, { count: '75' }); // They had read everything when the game log moved into Recap.
  await expect(gear(page)).toHaveAccessibleName(unseen);
  await openNews(page);
  await expect(popup(page, 'What’s new').getByRole('listitem').filter({ hasText: 'Your game log is in Recap' })).toContainText('New');
  await expect(popup(page, 'What’s new')).not.toContainText('Share the recap');
  await page.reload(); // Once is enough.
  await expect(gear(page)).toHaveAccessibleName('Settings');

  await comeBack(page, { seen: '1.46' }); // A phone from before they were counted. That was the 60th entry.
  await expect(gear(page)).toHaveAccessibleName(unseen);
  await openNews(page);
  await expect(badges(page)).toHaveCount(news.slice(0, -60).filter(({ gone }) => !gone).length);
  expect(await saved(page, 'count')).toBe(total);
  expect(await saved(page, 'seen')).toBe('1.46'); // For a page that's still open from back then.

  await comeBack(page, { count: '9999' }); // A newer page showed them more, and this one doesn't forget that.
  await expect(gear(page)).toHaveAccessibleName('Settings');
  await openNews(page);
  await expect(popup(page, 'What’s new')).toBeVisible();
  expect(await saved(page, 'count')).toBe('9999');
});
