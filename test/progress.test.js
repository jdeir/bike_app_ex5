import test from 'node:test';
import assert from 'node:assert/strict';
import { completed, monthDays, records, ridesIn } from '../js/progress.js';
import { zoneOf, zoneRange, zoneSeconds } from '../js/zones.js';

const ride = (id, day, seconds, watts, kcal = 100, bestStreak = 60) => ({
  id,
  startedAt: new Date(2027, 0, day, 18).getTime(),
  bestStreak,
  workout: { blocks: [{ seconds: 1800 }] },
  stats: { seconds, watts, kcal },
});

test('zones change exactly at their lower edge', () => {
  assert.deepEqual([119, 120, 139, 140, 160, 180, 230].map((b) => zoneOf(b, 200)), [1, 2, 2, 3, 4, 5, 5]);
  assert.equal(zoneOf(null, 200), null);
  assert.equal(zoneOf(120, null), null);
  assert.deepEqual([1, 2, 5].map((z) => zoneRange(z, 200)), ['under 120', '120–139', '180 and up']);
});

test('the printed range and the live zone agree for every maximum', () => {
  for (let max = 120; max <= 220; max++) {
    for (let zone = 2; zone <= 5; zone++) {
      const low = parseInt(zoneRange(zone, max), 10);
      assert.equal(zoneOf(low, max), zone);
      assert.equal(zoneOf(low - 1, max), zone - 1);
    }
  }
});

test('time in zone skips seconds without a reading', () => {
  const samples = [100, 130, 131, null, 190].map((bpm) => [0, 0, 80, 10, bpm, 50]);
  assert.deepEqual(zoneSeconds(samples, 200), [1, 2, 0, 0, 1]);
});

test('records go to the ride that broke them, in date order', () => {
  const list = [ride('c', 9, 1500, 120), ride('a', 1, 1200, 100), ride('b', 5, 1200, 110), ride('short', 10, 200, 300)];
  const { current, set } = records(list);
  assert.equal(current.watts.ride.id, 'c');
  assert.equal(current.seconds.value, 1500);
  assert.equal(set.has('a'), false, 'the first ride breaks nothing');
  assert.deepEqual(set.get('b'), ['Best average watts']);
  assert.deepEqual(set.get('c'), ['Longest ride', 'Best average watts']);
  assert.equal(set.has('short'), false);
});

test('months line up with weekdays', () => {
  const january = monthDays(2027, 0, 0); // starts on a Friday
  assert.equal(january.indexOf(1), 5);
  assert.equal(january.length, 36);
  assert.equal(monthDays(2027, 0, 1).indexOf(1), 4);
  assert.equal(monthDays(2028, 1, 0).at(-1), 29);
  assert.equal(ridesIn([ride('a', 31, 1, 1)], 2027, 0).length, 1);
  assert.equal(ridesIn([ride('a', 31, 1, 1)], 2027, 1).length, 0);
});

test('a ride counts as completed only at full length', () => {
  assert.equal(completed(ride('a', 1, 1800, 1)), true);
  assert.equal(completed(ride('a', 1, 1799, 1)), false);
});
