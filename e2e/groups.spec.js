const { test, expect, GAMES, open, popup, said } = require('./app');

test('starting a group, and opening it again from the start page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start a group' }).click();
  await expect(page.getByRole('alert')).toHaveText('Give your group a name first.');
  await page.getByLabel('Name your group').fill('Thursday crew');
  await page.getByRole('button', { name: 'Start a group' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Thursday crew' })).toBeVisible();
  await expect(page.getByText('Nobody’s on the board yet. Log your first game and the race is on.')).toBeVisible();
  await expect(page).toHaveTitle('Thursday crew · Boardmania');

  await page.getByRole('link', { name: 'Boardmania, your groups' }).click();
  await expect(page.getByRole('heading', { name: 'Your groups' })).toBeVisible();
  await expect(page).toHaveTitle('Boardmania');
  await expect(page.getByLabel('Or start another')).toHaveValue('');
  await page.getByRole('link', { name: 'Thursday crew' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Thursday crew' })).toBeVisible();

  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Your groups' })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('heading', { level: 1, name: 'Thursday crew' })).toBeVisible();
});

test('a link that isn’t right says so, and a lost connection can be tried again', async ({ page, newGroup, ignore }) => {
  ignore.push(/Failed to load resource/);
  await page.goto(`/?group=${'0'.repeat(48)}`);
  await expect(page.getByRole('heading', { name: 'We can’t find that group' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to the start' }).click();
  await expect(page.getByLabel('Name your group')).toBeVisible();

  const group = await newGroup();
  await page.route('**/api/groups/*', route => route.abort());
  await page.goto(`/?group=${group.id}`);
  await expect(page.getByRole('heading', { name: 'We lost the connection' })).toBeVisible();
  await page.unroute('**/api/groups/*');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The Table' })).toBeVisible();
});

test('changing the group’s name', async ({ page, phone, newGroup }) => {
  const group = await newGroup();
  await open(page, group);
  await page.getByRole('button', { name: 'Change the group’s name' }).click();
  const rename = popup(page, 'Change the group’s name');
  await expect(rename.getByRole('heading')).toBeFocused();
  await rename.getByLabel('Name').fill('');
  await rename.getByRole('button', { name: 'Save name' }).click();
  await expect(rename.getByRole('alert')).toHaveText('Enter a group name.');
  await rename.getByLabel('Name').fill('Night owls');
  await rename.getByLabel('Name').press('Enter');
  await expect(rename).toBeHidden();
  await said(page, 'Your group is now Night owls.');
  await expect(page.getByRole('heading', { level: 1, name: 'Night owls' })).toBeVisible();
  await open(await phone(), group, 'Night owls');
});

test('a name saved while the reply gets lost still counts', async ({ page, newGroup, ignore }) => {
  ignore.push(/Failed to load resource/);
  await open(page, await newGroup());
  await page.route('**/rename', async route => { await route.fetch(); await route.abort(); });
  await page.getByRole('button', { name: 'Change the group’s name' }).click();
  await popup(page, 'Change the group’s name').getByLabel('Name').fill('Night owls');
  await page.getByRole('button', { name: 'Save name' }).click();
  await said(page, 'Your group is now Night owls.');
});

test('inviting friends, and replacing a leaked link', async ({ page, phone, newGroup, ignore }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group);
  await page.getByRole('button', { name: 'Invite friends' }).click();
  const invite = popup(page, 'Invite friends');
  await expect(invite.getByLabel('Group link')).toHaveValue(new RegExp(`/\\?group=${group.id}$`));
  await expect(invite).toContainText('Anyone with this link can see, add, change and remove games.');
  await invite.getByText('Just watch').click();
  await expect(invite.getByLabel('Group link')).toHaveValue(new RegExp(`/\\?group=${group.viewKey}$`));
  await expect(invite).toContainText('Anyone with this link can look around, but not change anything.');
  await expect(invite.getByRole('button', { name: 'Replace a leaked link' })).toBeHidden();
  await invite.getByText('Play along').click();
  await invite.getByRole('button', { name: 'Replace a leaked link' }).click();

  const replace = popup(page, 'Make a new link?');
  await replace.getByRole('button', { name: 'Keep this one' }).click();
  await expect(popup(page, 'Invite friends')).toBeVisible();
  await invite.getByRole('button', { name: 'Replace a leaked link' }).click();
  await replace.getByRole('button', { name: 'Back' }).click();
  await invite.getByRole('button', { name: 'Replace a leaked link' }).click();
  await replace.getByRole('button', { name: 'Yes, make a new link' }).click();
  await said(page, 'Here’s the new link. The old one is gone.');
  const link = await invite.getByLabel('Group link').inputValue();
  expect(link).not.toContain(group.id);
  await expect(page).toHaveURL(link);

  // The old one still leads this phone to the new one, and nobody else.
  await page.goto(`/?group=${group.id}`);
  ignore.push(/Failed to load resource/);
  await expect(page.getByRole('heading', { level: 1, name: 'The Table' })).toBeVisible();
  await expect(page).toHaveURL(link);
  const stranger = await phone();
  await stranger.goto(`/?group=${group.id}`);
  await expect(stranger.getByRole('heading', { name: 'We can’t find that group' })).toBeVisible();
});

test('replacing a link when the connection drops halfway', async ({ page, newGroup, ignore }) => {
  ignore.push(/Failed to load resource/);
  const group = await newGroup();
  await open(page, group);
  await page.route('**/new-link', async route => { await route.fetch(); await route.abort(); });
  await page.getByRole('button', { name: 'Invite friends' }).click();
  await page.getByRole('button', { name: 'Replace a leaked link' }).click();
  await page.getByRole('button', { name: 'Yes, make a new link' }).click();
  await said(page, 'Here’s the new link. The old one is gone.');
  await expect(page).not.toHaveURL(new RegExp(group.id));
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'The Table' })).toBeVisible();
});

test('a just-watch link shows everything and offers no way to change it', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group.viewKey);
  await expect(page.getByText('You’re watching. This link can’t change anything.')).toBeVisible();
  for (const name of ['Log a game', 'Change the group’s name']) await expect(page.getByRole('button', { name })).toBeHidden();
  await expect(page.getByLabel('Count wins from').locator('option', { hasText: 'seasons…' })).toHaveCount(0);

  await page.getByRole('button', { name: /^Pandemic/ }).click();
  const play = popup(page, 'Pandemic');
  await expect(play).toContainText('One cube away from losing.');
  for (const name of ['Edit what happened', 'Change this game', 'Remove this game']) await expect(play.getByRole('button', { name })).toBeHidden();
  await play.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('button', { name: 'Players', exact: true }).click();
  await expect(page.getByLabel('Someone new?')).toBeHidden();
  await popup(page, 'Players').getByRole('button', { name: /^Sam/ }).click();
  await expect(popup(page, 'Sam')).toContainText('3 wins in 5 games, all time');
  await expect(popup(page, 'Sam').getByRole('button', { name: 'Edit', exact: true })).toBeHidden();
  await expect(popup(page, 'Sam').getByRole('button', { name: 'Edit this player' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Add a game' })).toBeHidden();
  await popup(page, 'Games').getByRole('button', { name: /Azul/ }).click();
  await expect(popup(page, 'Azul')).toContainText('Kim is the champion');
  await expect(popup(page, 'Azul')).toContainText('Nobody has rated it yet');
  await expect(popup(page, 'Azul').getByRole('button', { name: '3 stars' })).toBeHidden();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Invite friends' }).click();
  await expect(page.getByLabel('Group link')).toHaveValue(new RegExp(group.viewKey));
  await expect(page.getByText('Play along')).toBeHidden();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('link', { name: 'Boardmania, your groups' }).click();
  await expect(page.getByRole('link', { name: 'The Table' })).toContainText('Just watching');
});

test('catches up with friends when someone comes back to the page', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group);
  await group.send('POST', 'plays', { game: 'Chess', date: '2025-12-30', players: ['Kim', 'Alex'], winners: ['Kim'], by: 'Kim' });
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByRole('button', { name: /^Chess/ })).toContainText('Kim beat Alex');
  await expect(page.getByRole('button', { name: /^Alex/ })).toContainText('1 win in 5 games');
});
