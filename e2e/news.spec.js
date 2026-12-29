const { test, expect, GAMES, open, popup } = require('./app');

const link = page => page.getByRole('button', { name: /^What’s new/ });
const unseen = 'What’s new, with something you haven’t seen';
const lastSaw = (page, version) => page.evaluate(seen => localStorage.setItem('boardmania.news.seen', seen), version);

test('a first visit has no dot, and the list goes back to the first version', async ({ page }) => {
  await page.goto('/');
  await expect(link(page)).toHaveAccessibleName('What’s new');
  await link(page).click();
  const news = popup(page, 'What’s new');
  await expect(news.getByRole('heading', { name: 'What’s new', exact: true })).toBeFocused();
  await expect(news.getByRole('listitem').last()).toContainText('1.0The very first version');
  await expect(news.getByText('New', { exact: true })).toHaveCount(0);
  await news.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a dot until they’ve looked, also with a link that can only watch', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group.viewKey);
  await expect(link(page)).toHaveAccessibleName('What’s new');
  await lastSaw(page, '1.45');
  await page.reload();
  await expect(link(page)).toHaveAccessibleName(unseen);
  await link(page).click();
  await expect(popup(page, 'What’s new').getByText('New', { exact: true }).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(link(page)).toHaveAccessibleName('What’s new');
  await page.reload();
  await expect(link(page)).toHaveAccessibleName('What’s new');
});

test('an older page doesn’t forget what a newer one showed', async ({ page }) => {
  await page.goto('/');
  await lastSaw(page, '99.0');
  await page.reload();
  await expect(link(page)).toHaveAccessibleName('What’s new');
  await link(page).click();
  await expect(popup(page, 'What’s new')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('boardmania.news.seen'))).toBe('99.0');
});
