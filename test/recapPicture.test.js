const { test } = require('node:test');
const assert = require('node:assert/strict');
const picture = require('../src/recapPicture.ts');

// Every letter is as wide as the font is big, halved.
const measure = (text, font) => [...text].length * Number(font.match(/(\d+)px/)[1]) / 2;

const award = (more = {}) => ({ title: 'Top of the table', headline: 'Sam', words: '3 wins', best: false, pieces: [{ look: { color: 0, shape: 0 }, initial: 'S' }], ...more });
const card = (more = {}) => ({ name: 'The Table', when: 'All time', count: '5 games over 5 game nights', awards: [award()], ...more });

test('lines break between words, and only a word longer than a line is split', () => {
  assert.deepEqual(picture.wrap('one two three', 10 * 5, '10px x', measure), { lines: ['one two', 'three'], split: false });
  assert.deepEqual(picture.wrap('abcdefghijkl', 5 * 5, '10px x', measure), { lines: ['abcde', 'fghij', 'kl'], split: true });
});

test('too many lines end in an ellipsis after a whole word', () => {
  const { lines } = picture.wrap('aaa bbb ccc ddd eee fff', 7 * 5, '10px x', measure, 2);
  assert.deepEqual(lines, ['aaa bbb', 'ccc…']);
});

test('a long group name gets smaller to stay on two lines, without splitting a word', () => {
  const laid = picture.layOut(card({ name: 'The Extremely Long Named Thursday Evening Board Game Society' }), measure);
  assert.ok(laid.name.length <= 2);
  assert.ok(laid.nameSize < 88);
  assert.equal(laid.name.join(' '), 'The Extremely Long Named Thursday Evening Board Game Society');
});

test('the picture is as tall as the awards need, up to a limit, keeping the first ones', () => {
  const one = picture.layOut(card(), measure);
  assert.equal(one.cards.length, 1);
  assert.ok(one.height < picture.MOST_HEIGHT);
  const long = 'A very long note that goes on and on about the evening and everyone in it. '.repeat(6);
  const many = picture.layOut(card({ awards: Array.from({ length: 9 }, (_, at) => award({ title: `Award ${at}`, words: long })) }), measure);
  assert.ok(many.height <= picture.MOST_HEIGHT);
  assert.ok(many.cards.length >= 2 && many.cards.length < 9);
  assert.equal(many.cards[0].title[0], 'Award 0');
  assert.ok(many.cards.every(({ words }) => words.length <= 4 && words.at(-1).endsWith('…')));
});
