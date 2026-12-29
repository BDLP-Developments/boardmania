const { test } = require('node:test');
const assert = require('node:assert/strict');
const { newsSince, versions, versionsOf } = require('../src/news.ts');
const { unreleased } = require('../scripts/release.js');

const numbers = (...sizes) => versionsOf(sizes.map(size => ({ size })).toReversed()).map(({ version }) => version).toReversed();

test('something new, a fix and a big moment each count in their own place', () => {
  assert.deepEqual(numbers(undefined, undefined, 'fix', 'fix', undefined, 'big', 'fix', undefined), ['1.0', '1.1', '1.1.1', '1.1.2', '1.2', '2.0', '2.0.1', '2.1']);
});

test('the versions people have seen keep their numbers', () => {
  assert.equal(versions.at(-1).version, '1.0');
  assert.equal(versions.find(({ title }) => title === 'What’s new').version, '1.46');
  assert.equal(versions.find(({ title }) => title === 'Help when you want it').version, '1.50');
  assert.equal(versions.find(({ title }) => title === 'Dark mode').version, '1.51');
  assert.equal(new Set(versions.map(({ version }) => version)).size, versions.length);
});

test('the newest is first, and every entry says something', () => {
  for (const [at, { date, title, text }] of versions.entries()) {
    assert.ok(!Number.isNaN(Date.parse(date)) && title && text, title);
    if (at) assert.ok(date <= versions[at - 1].date, `${title} is above something newer`);
  }
});

test('counts what someone hasn’t seen', () => {
  const all = versionsOf([{}, { size: 'fix' }, {}]); // 1.1, 1.0.1, 1.0
  assert.deepEqual(['1.1', '1.0.1', '1.0', '1.2'].map(seen => newsSince(seen, all)), [0, 1, 2, 0]);
});

test('releases what went live without one, oldest first, and nothing from before there were tags', () => {
  const all = ['1.48', '1.47', '1.46.1', '1.46', '1.45'].map(version => ({ version }));
  const left = tags => unreleased(all, tags).map(({ version }) => version);
  assert.deepEqual(left([]), ['1.46', '1.46.1', '1.47', '1.48']);
  assert.deepEqual(left(['v1.46', 'v1.46.1']), ['1.47', '1.48']);
  assert.deepEqual(left(['v1.46', 'v1.46.1', 'v1.47', 'v1.48']), []);
  assert.equal(unreleased(versions, []).at(0).version, '1.46');
});
