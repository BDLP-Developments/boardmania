const { test, expect, GAMES, open, popup, gear, openNews } = require('./app');

// WCAG 2.1 contrast ratio between two computed rgb(r, g, b) strings.
function contrastRatio(fg, bg) {
  const lum = rgb => {
    const [r, g, b] = rgb.match(/\d+/g).map(n => {
      const c = Number(n) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const l1 = lum(fg);
  const l2 = lum(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/** What the browser draws its own parts in, and the bar around the page. */
const browserParts = page => page.evaluate(() => ({
  scheme: getComputedStyle(document.documentElement).colorScheme,
  bars: [...document.querySelectorAll('meta[name="theme-color"]')].filter(bar => matchMedia(bar.media).matches).map(bar => bar.content),
}));

test('start page, error screen, and browser meta tags follow dark mode', async ({ page, ignore }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Boardmania' })).toBeVisible();

  expect(await browserParts(page)).toEqual({ scheme: 'dark', bars: ['#1b1029'] });

  const home = await page.evaluate(() => {
    const html = getComputedStyle(document.documentElement);
    const art = getComputedStyle(document.querySelector('.home-art'));
    const input = getComputedStyle(document.getElementById('group-name'));
    const hint = getComputedStyle(document.querySelector('.hint'));
    return {
      colorScheme: html.colorScheme,
      bg: html.backgroundColor,
      color: html.color,
      artBg: art.backgroundColor,
      inputBg: input.backgroundColor,
      hintColor: hint.color,
    };
  });
  expect(home.colorScheme).toBe('dark');
  expect(home.bg).toBe('rgb(27, 16, 41)');
  expect(home.color).toBe('rgb(246, 240, 255)');
  expect(home.artBg).toBe('rgb(46, 25, 82)');
  expect(home.inputBg).toBe('rgb(41, 26, 61)');
  expect(home.hintColor).toBe('rgb(187, 173, 208)');
  expect(contrastRatio(home.color, home.bg)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(home.hintColor, home.bg)).toBeGreaterThanOrEqual(4.5);

  // Trigger a validation error and verify error text contrast on dark table.
  await page.getByRole('button', { name: 'Start a group' }).click();
  await expect(page.getByRole('alert')).toHaveText('Give your group a name first.');
  const errorColor = await page.getByRole('alert').evaluate(el => getComputedStyle(el).color);
  expect(errorColor).toBe('rgb(255, 154, 170)');
  expect(contrastRatio(errorColor, home.bg)).toBeGreaterThanOrEqual(4.5);

  // Error screen is dark too.
  ignore.push(/Failed to load resource/);
  await page.goto(`/?group=${'0'.repeat(48)}`);
  await expect(page.getByRole('heading', { name: 'We can’t find that group' })).toBeVisible();
  const oops = await page.evaluate(() => {
    const html = getComputedStyle(document.documentElement);
    return { bg: html.backgroundColor, color: html.color };
  });
  expect(oops.bg).toBe('rgb(27, 16, 41)');
  expect(oops.color).toBe('rgb(246, 240, 255)');
});

test('race, game nights, pop-ups, logging, and charcoal piece work in dark mode', async ({ page, newGroup }) => {
  const players = ['Alex', 'Sam', 'Kim', 'Bo', 'Jo', 'Mo', 'Pat', 'Zed'];
  const group = await newGroup({
    plays: [
      ...GAMES,
      { game: 'Azul', date: '2025-12-19', players, winners: ['Zed'], by: 'Zed' },
    ],
    seasons: 3,
  });

  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page, group);

  // Race, game nights, dark chevron icon, gold cup on dark table, and lightened charcoal piece .c7.
  const race = await page.evaluate(() => {
    const html = getComputedStyle(document.documentElement);
    const nights = getComputedStyle(document.querySelector('.nights-side'));
    const track = getComputedStyle(document.querySelector('.track'));
    const select = getComputedStyle(document.querySelector('.race-head select'));
    const raceSide = getComputedStyle(document.querySelector('.race-side'));
    const c7 = document.querySelector('.c7');
    const c7Style = c7 ? getComputedStyle(c7) : null;
    return {
      bg: html.backgroundColor,
      color: html.color,
      nightsBg: nights.backgroundColor,
      trackBg: track.backgroundColor,
      selectBg: select.backgroundColor,
      selectImage: select.backgroundImage,
      cup: raceSide.getPropertyValue('--cup').trim(),
      c7Face: c7Style ? c7Style.getPropertyValue('--p').trim() : null,
      c7Side: c7Style ? c7Style.getPropertyValue('--s').trim() : null,
    };
  });
  expect(race.bg).toBe('rgb(27, 16, 41)');
  expect(race.color).toBe('rgb(246, 240, 255)');
  expect(race.nightsBg).toBe('rgb(41, 26, 61)');
  expect(race.trackBg).toBe('rgb(41, 26, 61)');
  expect(race.selectBg).toBe('rgb(41, 26, 61)');
  expect(race.selectImage).toContain('/chevron-dark.svg');
  expect(race.selectImage).not.toContain('data:');
  expect(race.cup).toBe('#ffc61a');
  expect(race.c7Face).toBe('#7a6d96');
  expect(race.c7Side).toBe('#51466b');
  expect(contrastRatio(race.color, race.nightsBg)).toBeGreaterThanOrEqual(4.5);

  // Rivals pop-up: dark card, yellow highlight for .ahead with dark text.
  await page.getByRole('button', { name: 'Rivals' }).click();
  const rivals = popup(page, 'Rivals');
  await expect(rivals).toBeVisible();
  const rivalColors = await rivals.evaluate(el => {
    const card = getComputedStyle(el);
    const ahead = getComputedStyle(el.querySelector('.rival-grid .ahead'));
    return { cardBg: card.backgroundColor, aheadBg: ahead.backgroundColor, aheadColor: ahead.color };
  });
  expect(rivalColors.cardBg).toBe('rgb(41, 26, 61)');
  expect(rivalColors.aheadBg).toBe('rgb(255, 208, 46)');
  expect(rivalColors.aheadColor).toBe('rgb(43, 23, 64)');
  expect(contrastRatio(rivalColors.aheadColor, rivalColors.aheadBg)).toBeGreaterThanOrEqual(4.5);
  await rivals.getByRole('button', { name: 'Close' }).click();

  // Recap pop-up: dark card, pale awards, yellow .top award with dark text.
  await page.getByRole('button', { name: 'Recap' }).click();
  const recap = popup(page, 'Recap');
  await expect(recap).toBeVisible();
  const recapColors = await recap.evaluate(el => {
    const card = getComputedStyle(el);
    const top = getComputedStyle(el.querySelector('.awards .top'));
    return { cardBg: card.backgroundColor, topBg: top.backgroundColor, topColor: top.color };
  });
  expect(recapColors.cardBg).toBe('rgb(41, 26, 61)');
  expect(recapColors.topBg).toBe('rgb(255, 208, 46)');
  expect(recapColors.topColor).toBe('rgb(43, 23, 64)');
  expect(contrastRatio(recapColors.topColor, recapColors.topBg)).toBeGreaterThanOrEqual(4.5);
  await recap.getByRole('button', { name: 'Close' }).click();

  // Logging a game: dark modal, dark unselected chips/tiles, yellow selected tile and footer button with dark text.
  await page.getByRole('button', { name: 'Log a game' }).click();
  const log = page.locator('#log');
  await expect(log).toBeVisible();
  const chipColors = await log.evaluate(el => {
    const dialog = getComputedStyle(el);
    const chip = getComputedStyle(el.querySelector('.chips button'));
    return { dialogBg: dialog.backgroundColor, chipBg: chip.backgroundColor, chipColor: chip.color };
  });
  expect(chipColors.dialogBg).toBe('rgb(27, 16, 41)');
  expect(chipColors.chipBg).toBe('rgb(41, 26, 61)');
  expect(chipColors.chipColor).toBe('rgb(246, 240, 255)');
  expect(contrastRatio(chipColors.chipColor, chipColors.chipBg)).toBeGreaterThanOrEqual(4.5);

  await log.getByRole('button', { name: 'Azul' }).click();
  await expect(log.getByRole('heading', { name: 'Who played Azul?' })).toBeVisible();
  await log.getByRole('checkbox', { name: 'Sam', exact: true }).locator('..').click();
  const tileColors = await log.evaluate(el => {
    const picked = getComputedStyle(el.querySelector('.tile:has(:checked)'));
    const unpicked = getComputedStyle(el.querySelector('.tile:not(:has(:checked))'));
    const footerBtn = getComputedStyle(el.querySelector('footer .button'));
    return {
      pickedBg: picked.backgroundColor,
      pickedColor: picked.color,
      unpickedBg: unpicked.backgroundColor,
      unpickedColor: unpicked.color,
      footerBg: footerBtn.backgroundColor,
      footerColor: footerBtn.color,
    };
  });
  expect(tileColors.pickedBg).toBe('rgb(255, 208, 46)');
  expect(tileColors.pickedColor).toBe('rgb(43, 23, 64)');
  expect(tileColors.unpickedBg).toBe('rgb(41, 26, 61)');
  expect(tileColors.unpickedColor).toBe('rgb(246, 240, 255)');
  expect(tileColors.footerBg).toBe('rgb(255, 208, 46)');
  expect(tileColors.footerColor).toBe('rgb(43, 23, 64)');
  expect(contrastRatio(tileColors.pickedColor, tileColors.pickedBg)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(tileColors.unpickedColor, tileColors.unpickedBg)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(tileColors.footerColor, tileColors.footerBg)).toBeGreaterThanOrEqual(4.5);
});

test('switching between light and dark updates live without reloading, and light mode is unchanged', async ({ page, newGroup }) => {
  const players = ['Alex', 'Sam', 'Kim', 'Bo', 'Jo', 'Mo', 'Pat', 'Zed'];
  const group = await newGroup({
    plays: [
      ...GAMES,
      { game: 'Azul', date: '2025-12-19', players, winners: ['Zed'], by: 'Zed' },
    ],
  });

  await page.emulateMedia({ colorScheme: 'light' });
  await open(page, group);

  const readColors = () => page.evaluate(() => {
    const html = getComputedStyle(document.documentElement);
    const nights = getComputedStyle(document.querySelector('.nights-side'));
    const select = getComputedStyle(document.querySelector('.race-head select'));
    const raceSide = getComputedStyle(document.querySelector('.race-side'));
    const c7 = getComputedStyle(document.querySelector('.c7'));
    return {
      bg: html.backgroundColor,
      color: html.color,
      nightsBg: nights.backgroundColor,
      selectBg: select.backgroundColor,
      selectImage: select.backgroundImage,
      cup: raceSide.getPropertyValue('--cup').trim(),
      c7Face: c7.getPropertyValue('--p').trim(),
    };
  });

  // Light mode matches original colors.
  const light = await readColors();
  expect(light.bg).toBe('rgb(255, 208, 46)');
  expect(light.color).toBe('rgb(43, 23, 64)');
  expect(light.nightsBg).toBe('rgb(255, 255, 255)');
  expect(light.selectBg).toBe('rgb(255, 229, 138)');
  expect(light.selectImage).toContain('/chevron.svg');
  expect(light.cup).toBe('#fff');
  expect(light.c7Face).toBe('#4b4260');

  // Switch to dark without reloading.
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const dark = await readColors();
  expect(dark.bg).toBe('rgb(27, 16, 41)');
  expect(dark.color).toBe('rgb(246, 240, 255)');
  expect(dark.nightsBg).toBe('rgb(41, 26, 61)');
  expect(dark.selectBg).toBe('rgb(41, 26, 61)');
  expect(dark.selectImage).toContain('/chevron-dark.svg');
  expect(dark.cup).toBe('#ffc61a');
  expect(dark.c7Face).toBe('#7a6d96');

  // Switch back to light without reloading.
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await readColors()).toEqual(light);
});

test('just-watch links get dark mode too', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(`/?group=${group.viewKey}`);
  await expect(page.getByRole('heading', { level: 1, name: 'The Table' })).toBeVisible();
  await expect(page.locator('body')).toHaveClass(/watching-only/);

  const colors = await page.evaluate(() => {
    const html = getComputedStyle(document.documentElement);
    const nights = getComputedStyle(document.querySelector('.nights-side'));
    return { bg: html.backgroundColor, color: html.color, nightsBg: nights.backgroundColor };
  });
  expect(colors.bg).toBe('rgb(27, 16, 41)');
  expect(colors.color).toBe('rgb(246, 240, 255)');
  expect(colors.nightsBg).toBe('rgb(41, 26, 61)');
});

test('What’s new keeps its highlight and stays readable in dark mode', async ({ page, newGroup }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page, await newGroup({ plays: GAMES }));
  await page.evaluate(() => localStorage.setItem('boardmania.news.count', '1'));
  await page.reload();
  const colors = selector => page.locator(selector).first().evaluate(el => {
    const { color, backgroundColor } = getComputedStyle(el);
    return { color, backgroundColor };
  });
  const button = await colors('#open-settings');
  expect(contrastRatio((await colors('#open-settings .dot')).backgroundColor, button.backgroundColor)).toBeGreaterThanOrEqual(3);
  await gear(page).click();
  expect(contrastRatio((await colors('#open-news .dot')).backgroundColor, (await colors('#settings')).backgroundColor)).toBeGreaterThanOrEqual(3);
  await page.keyboard.press('Escape');
  await openNews(page);
  await expect(popup(page, 'What’s new')).toBeVisible();
  const card = (await colors('#news')).backgroundColor;
  const badge = await colors('.news b');
  expect(contrastRatio(badge.backgroundColor, card)).toBeGreaterThanOrEqual(3);
  expect(contrastRatio(badge.color, badge.backgroundColor)).toBeGreaterThanOrEqual(4.5);
  for (const selector of ['.news strong', '.news p']) expect(contrastRatio((await colors(selector)).color, card), selector).toBeGreaterThanOrEqual(4.5);
});
