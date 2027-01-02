const { test: base, expect } = require('@playwright/test');

// A Tuesday evening in the last season of a year that's over, so it never falls on the day the server is having.
// Seasons, "tonight" and "this month" depend on the day.
const NOW = '2025-12-30T20:00:00+01:00';

// Makes a page behave like a phone at game night, and notes everything that goes wrong in it.
async function prepare(page, problems, ignore) {
  page.on('console', message => {
    if (message.type() === 'error' && !ignore.some(words => message.text().match(words))) problems.push(message.text());
  });
  page.on('pageerror', error => problems.push(String(error)));
  await page.clock.setFixedTime(new Date(NOW));
  // A page that's being reloaded may still start a request, such as its regular look for news. WebKit refuses that with an error,
  // which nobody sees. So when a test reloads, the old page starts no more. What it asked before goes on, and can still go wrong.
  const reload = page.reload.bind(page);
  page.reload = async options => {
    await page.evaluate(() => { window.fetch = () => new Promise(() => {}); });
    return reload(options);
  };
}

const test = base.extend({
  // Errors a test causes on purpose, such as a lost connection: `ignore.push(/Failed to load/)`.
  ignore: async ({}, use) => { await use([]); },
  problems: async ({}, use) => {
    const problems = [];
    await use(problems);
    expect(problems, 'errors in the browser’s console').toEqual([]);
  },
  page: async ({ page, problems, ignore }, use) => {
    await prepare(page, problems, ignore);
    await use(page);
  },
  // Another phone, which knows nothing the first one does: `const kim = await phone();`
  phone: async ({ browser, contextOptions, problems, ignore }, use) => {
    const contexts = [];
    await use(async () => {
      const context = await browser.newContext(contextOptions);
      contexts.push(context);
      const page = await context.newPage();
      await prepare(page, problems, ignore);
      return page;
    });
    for (const context of contexts) await context.close();
  },
  // A group of its own for each test, with a few things in it if it asks: `const group = await newGroup({ plays: GAMES });`
  newGroup: async ({ request }, use) => {
    await use(async ({ name = 'The Table', plays = [], games = [], players = [], seasons } = {}) => {
      const { id, viewKey } = await (await request.post('/api/groups', { data: { name } })).json();
      const send = async (method, path, data) => {
        const response = await request.fetch(`/api/groups/${id}/${path}`, { method, data });
        expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true);
        return response.json();
      };
      for (let at = 0; at < players.length; at += 20) await send('POST', 'add-players', { names: players.slice(at, at + 20) }); // As many as the server takes at once.
      for (const game of games) await send('POST', 'add-game', game);
      for (const play of plays) await send('POST', 'plays', play);
      if (seasons) await send('PUT', 'seasons', { months: seasons });
      return { id, viewKey, send, read: async () => (await request.get(`/api/groups/${id}`)).json() };
    });
  },
});

// Sam leads with 3 wins, then Kim with 2 and Alex with 1. Two games have the same three players and scores.
const GAMES = [
  { game: 'Azul', date: '2025-11-07', players: ['Alex', 'Sam', 'Kim'], winners: ['Sam'], scores: [50, 71, 60], tags: ['Strategy'], by: 'Sam' },
  { game: 'Azul', date: '2025-11-21', players: ['Alex', 'Sam', 'Kim'], winners: ['Kim'], scores: [48, 52, 66], by: 'Kim' },
  { game: 'Uno', date: '2025-12-05', players: ['Alex', 'Sam'], winners: ['Sam'], tags: ['Cards', 'Party'], by: 'Sam' },
  { game: 'Pandemic', date: '2025-12-12', players: ['Sam', 'Kim'], team: 'won', tags: ['Co-op'], note: 'One cube away from losing.', by: 'Kim' },
  { game: 'Uno', date: '2025-08-15', players: ['Alex', 'Sam', 'Kim'], winners: ['Alex'], by: 'Alex' },
];

async function open(page, group, heading = 'The Table') {
  await page.goto(`/?group=${group.id ?? group}`);
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
}

// A friend's change arrives halfway through the next thing someone types: it's in the box, but the page hasn't heard yet.
// Safari does that by itself now and then. Holding the answer back until then makes it happen every time.
// `ask` is what makes the page ask for the group again.
async function friendChangesHalfway(page, group, name, ask = () => page.evaluate(() => window.dispatchEvent(new Event('online')))) {
  await group.send('POST', 'rename', { name });
  await page.evaluate(() => {
    const { fetch } = window;
    const typed = new Promise(done => { window.addEventListener('input', done, { capture: true, once: true }); });
    window.answerIsHere = new Promise(arrived => {
      window.fetch = async (...asked) => {
        const reply = await fetch(...asked);
        const data = await reply.json();
        window.fetch = fetch;
        arrived();
        await typed;
        return { ok: reply.ok, status: reply.status, json: async () => data };
      };
    });
  });
  await ask();
  await page.evaluate(() => window.answerIsHere);
}

const popup = (page, name) => page.getByRole('dialog', { name });
const said = (page, words) => expect(page.getByRole('status')).toHaveText(words);

// Boxes to tick are drawn as tiles, with the real one lying over the whole tile, out of sight.
const tapTile = (place, name) => place.getByRole('checkbox', { name, exact: true }).or(place.getByRole('radio', { name, exact: true })).click();

/** Whether a button's words stay inside it. Its own box doesn't show that: it stays the same when they stick out. */
const wordsFit = button => button.evaluate(element => {
  const range = document.createRange();
  range.selectNodeContents(element);
  const box = element.getBoundingClientRect();
  return [...range.getClientRects()].every(({ left, right, top, bottom }) => left >= box.left && right <= box.right && top >= box.top && bottom <= box.bottom);
});

// The gear at the top. It says so when there's something under What's new they haven't seen.
const gear = page => page.getByRole('button', { name: /^Settings/ });
async function openNews(page) {
  await gear(page).click();
  await popup(page, 'Settings').getByRole('button', { name: /^What’s new/ }).click();
}

module.exports = { test, expect, GAMES, open, friendChangesHalfway, popup, said, tapTile, wordsFit, gear, openNews };
