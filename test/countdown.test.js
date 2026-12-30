const { test } = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../src/countdown.ts');

const NOW = Date.parse('2026-02-28T20:00:00Z');
const minute = { length: 60 };
const running = { length: 60, endsAt: NOW + 60000 };

test('a timer starts, pauses, goes on where it was, and runs out', () => {
  assert.equal(rules.stateOf(minute, NOW), 'ready');
  assert.equal(rules.leftOf(minute, NOW), 60000);
  assert.deepEqual(rules.started(minute, NOW), running);
  assert.equal(rules.started(running, NOW + 5000), running); // A second tap changes nothing.
  assert.equal(rules.leftOf(running, NOW + 20500), 39500);

  const paused = rules.paused(running, NOW + 20500);
  assert.deepEqual(paused, { length: 60, left: 39500 });
  assert.equal(rules.stateOf(paused, NOW + 900000), 'paused');
  assert.deepEqual(rules.started(paused, NOW + 900000), { length: 60, endsAt: NOW + 939500 });

  assert.equal(rules.stateOf(running, NOW + 59999), 'running');
  assert.equal(rules.stateOf(running, NOW + 60000), 'up');
  assert.equal(rules.leftOf(running, NOW + 99999), 0);
  const over = { ...running, told: true };
  assert.equal(rules.paused(over, NOW + 60000), over);
  assert.deepEqual(rules.started(over, NOW + 70000), { length: 60, endsAt: NOW + 130000 }); // Also tells them again.
});

test('turning it over starts the whole time again, whatever it was doing', () => {
  for (const countdown of [minute, running, { length: 60, left: 1200 }, { ...running, endsAt: NOW - 5, told: true }]) {
    assert.deepEqual(rules.turnedOver(countdown, NOW), running);
  }
});

test('another length starts from the beginning, and only runs if it already was', () => {
  assert.deepEqual(rules.withLength(running, 120, NOW + 30000), { length: 120, endsAt: NOW + 150000 });
  assert.deepEqual(rules.withLength({ length: 60, left: 1200 }, 30, NOW), { length: 30 });
  assert.deepEqual(rules.withLength(running, 300, NOW + 60000), { length: 300 });
});

test('there’s never more left than the whole time, even if the clock was put back', () => {
  assert.equal(rules.leftOf(running, NOW - 3600000), 60000);
});

test('a clock that was put back, or a turn from last night, doesn’t confuse it', () => {
  assert.equal(rules.sensible(running, NOW), running);
  assert.equal(rules.sensible(minute, NOW), minute);
  assert.deepEqual(rules.sensible(running, NOW - 3600000), { length: 60, endsAt: NOW - 3540000 });
  assert.deepEqual(rules.readCountdown(JSON.stringify(running), NOW - 3600000), { length: 60, endsAt: NOW - 3540000 });
  const over = { ...running, told: true, rung: true };
  assert.equal(rules.sensible(over, NOW + 11 * 3600000), over);
  assert.deepEqual(rules.sensible(over, NOW + 13 * 3600000), minute);
});

test('a phone gets back what it saved, and starts afresh if that makes no sense', () => {
  for (const saved of [minute, running, { length: 300, left: 1200 }, { length: 30, endsAt: NOW - 60000, told: true, rung: true }]) {
    assert.deepEqual(rules.readCountdown(JSON.stringify(saved), NOW), saved);
  }
  for (const saved of [null, '', 'lots', 'null', '[]', '7', '{"length":61}', '{"length":"60"}', '{"length":45,"left":1000}']) {
    assert.deepEqual(rules.readCountdown(saved, NOW), minute, saved);
  }
  for (const more of [{ left: 0 }, { left: 120001 }, { left: '9' }, { endsAt: 'soon' }, { endsAt: NOW - 13 * 3600000 }]) {
    assert.deepEqual(rules.readCountdown(JSON.stringify({ length: 120, ...more }), NOW), { length: 120 }, JSON.stringify(more));
  }
});

test('says the time in numbers and in words, and 0:00 only when it’s up', () => {
  assert.deepEqual([300000, 60000, 59001, 59000, 9000, 1, 0].map(rules.clock), ['5:00', '1:00', '1:00', '0:59', '0:09', '0:01', '0:00']);
  assert.deepEqual([300000, 65000, 61000, 60000, 30000, 1, 0].map(rules.inWords), ['5 minutes', '1 minute and 5 seconds', '1 minute and 1 second', '1 minute', '30 seconds', '1 second', '0 seconds']);
});

test('the sand goes from the top to the bottom in step with the time', () => {
  const steps = Array.from({ length: 11 }, (_, step) => rules.sandAt(1 - step / 10));
  assert.equal(steps[0].below, 1); // Nothing at the bottom yet.
  assert.ok(steps[10].above < 1e-9); // Nothing left at the top.
  for (const [step, { above, below }] of steps.entries()) {
    if (!step) continue;
    assert.ok(above < steps[step - 1].above && below < steps[step - 1].below, `step ${step}`);
  }
  assert.ok(steps[10].below > .2); // The heap doesn't reach the middle.
});
