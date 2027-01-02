const { test } = require('node:test');
const assert = require('node:assert/strict');
const { news, seenCount } = require('../src/news.ts');

test('the newest is first, and every entry has a real date and says something', () => {
  for (const [at, { date, title, text }] of news.entries()) {
    assert.match(date, /^\d{4}-\d\d-\d\d$/, title);
    const day = new Date(`${date}T00:00:00Z`);
    assert.ok(!Number.isNaN(day.getTime()) && day.toISOString().startsWith(date), `${title}: ${date} isn’t a day`);
    assert.ok(title.trim() && text.trim(), `the entry of ${date} needs a title and a text`);
    if (at) assert.ok(date <= news[at - 1].date, `${title} is above something newer`);
  }
});

test('remembers how many someone has seen, also if a newer page showed them more', () => {
  assert.deepEqual(['0', '7', '10', '12'].map(saved => seenCount(saved, '1.46', 10)), [0, 7, 10, 12]);
});

test('starts at the whole list on a first visit, or if what was saved makes no sense', () => {
  for (const saved of [null, '', 'lots', 'NaN', '-3', '2.5']) assert.equal(seenCount(saved, null, 70), 70, String(saved));
  for (const old of ['', 'lots', '99.0', '1.46.1']) assert.equal(seenCount(null, old, 70), 70, old);
});

test('a phone that saved a version has seen everything up to that one', () => {
  assert.deepEqual(['1.46', '1.50', '1.51'].map(old => seenCount(null, old, 70)), [60, 64, 65]);
});

test('whoever had read everything before the game log moved into Recap hears about it', () => {
  const unseen = news.slice(0, news.length - seenCount('75', '1.51')); // There were 75 by then.
  assert.ok(unseen.some(({ title }) => title === 'Your game log is in Recap'));
});

test('an entry that no longer holds keeps its place, so the count of who saw what stays right', () => {
  assert.equal(news.at(-seenCount(null, '1.46')).title, 'What’s new'); // The newest in version 1.46.
  assert.deepEqual(news.filter(({ gone }) => gone).map(({ title }) => title), ['Share the recap as a picture']);
});
