const { test, expect, GAMES, open } = require('./app');

test('the five menu buttons stay centered on one line', { tag: '@both' }, async ({ page, newGroup }) => {
  await open(page, await newGroup({ plays: GAMES }));
  const menu = page.getByRole('navigation', { name: 'More about this group' });
  const buttons = menu.getByRole('button');
  await expect(buttons).toHaveCount(5);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 360, 361, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const tops = await buttons.evaluateAll(items => items.map(item => item.getBoundingClientRect().top));
    expect(new Set(tops).size).toBe(1);
    const box = await menu.boundingBox();
    expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});
