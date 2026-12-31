import test from 'node:test';
import assert from 'node:assert/strict';
import { Ride } from '../js/ride.js';
import { rideStats } from '../js/stats.js';
import { toCsv, toTcx } from '../js/export.js';
import { watts, speed } from '../js/power.js';
import { editBlock } from '../js/workouts.js';

const T0 = 1_800_000_000_000;
const block = (name, seconds, level = 10, low = 70, high = 90) => ({ name, seconds, level, low, high });
const plan = (...blocks) => ({ id: 'w', name: 'Test <1>', blocks });

// Runs the ride from one second to the next with steady readings and a tick four times a second.
function pedal(ride, from, to, { rpm = 80, level = 10, bpm = 120 } = {}) {
  for (let s = from; s < to; s++) {
    if (rpm !== null) ride.onCadence(rpm, T0 + s * 1000);
    if (level !== null) ride.onLevel(level, T0 + s * 1000);
    if (bpm !== null) ride.onHeart(bpm, T0 + s * 1000);
    for (let q = 0; q < 4; q++) ride.tick(T0 + s * 1000 + q * 250);
  }
}

test('the clock waits for the first pedal stroke', () => {
  const ride = new Ride(plan(block('A', 60)), T0);
  pedal(ride, 0, 5, { rpm: 0 });
  assert.equal(ride.state, 'waiting');
  pedal(ride, 5, 11);
  assert.equal(ride.state, 'riding');
  assert.equal(ride.samples.length, 5);
  assert.deepEqual(ride.samples[0], [1, 0, 80, 10, 120, watts(80, 10)]);
});

test('blocks change on time and the ride ends after the last one', () => {
  const ride = new Ride(plan(block('A', 20), block('B', 15, 12)), T0);
  pedal(ride, 0, 21);
  assert.equal(ride.index, 1);
  ride.override = true;
  pedal(ride, 21, 40);
  assert.equal(ride.state, 'done');
  assert.equal(ride.samples.length, 35);
});

test('changing resistance turns Auto off until the next block only', () => {
  const ride = new Ride(plan(block('A', 20), block('B', 15), block('C', 15)), T0);
  ride.override = true;
  assert.equal(ride.auto, false);
  ride.skip();
  assert.equal(ride.auto, true);
  ride.setAuto(false);
  ride.skip();
  assert.equal(ride.auto, false);
});

test('paused time is not recorded, but timestamps keep real time', () => {
  const ride = new Ride(plan(block('A', 60)), T0);
  pedal(ride, 0, 6);
  ride.pause();
  pedal(ride, 6, 100);
  ride.resume(T0 + 100_000);
  pedal(ride, 100, 104);
  assert.equal(ride.samples.length, 8);
  assert.equal(ride.samples.at(-1)[0], 103);
});

// From the test ride on 2026-12-31: no readings for 83 seconds, then these 43 at once.
const HELD_BACK = [
  0x5c, 0x5b, 0x57, 0x57, 0x59, 0x5e, 0x5e, 0x5e, 0x5f, 0x5f, 0x5b, 0x58, 0x56, 0x5b, 0x5a, 0x59, 0x58, 0x5b, 0x58, 0x56, 0x5b, 0x5b,
  0x62, 0x61, 0x60, 0x5a, 0x5a, 0x59, 0x5c, 0x5a, 0x5c, 0x5b, 0x5c, 0x5b, 0x5c, 0x58, 0x59, 0x5c, 0x5a, 0x5a, 0x5c, 0x5a, 0x58,
];

for (const order of ['before', 'after']) {
  test(`a frozen page fills in the ride once Chrome delivers held readings ${order} the first tick`, () => {
    const ride = new Ride(plan(block('A', 60), block('B', 300, 14)), T0);
    pedal(ride, 0, 10);
    const thaw = T0 + 93_000;
    const deliver = (at) => {
      HELD_BACK.forEach((bpm) => ride.onHeart(bpm, at));
      for (let i = 0; i < 83; i++) ride.onCadence(75, at);
    };
    if (order === 'before') deliver(thaw - 5);
    ride.tick(thaw);
    if (order === 'after') deliver(thaw + 40);
    ride.tick(thaw + 250);
    assert.equal(ride.samples.length, 9, 'waits for late readings');
    pedal(ride, 94, 97);
    assert.equal(ride.samples.length, 96);
    assert.equal(ride.index, 1);
    assert.ok(ride.samples.every((s) => s[2] !== null && s[4] !== null), 'no holes');
    const filled = ride.samples.slice(12, 88).map((s) => s[4]);
    assert.ok(new Set(filled).size >= 10, 'heart rate varies through the gap');
  });
}

test('a frozen page with nobody pedalling pauses the ride', () => {
  const ride = new Ride(plan(block('A', 600)), T0);
  pedal(ride, 0, 10);
  ride.tick(T0 + 3_600_000);
  ride.tick(T0 + 3_602_000);
  assert.equal(ride.state, 'paused');
  assert.equal(ride.samples.length, 9);
});

test('slowed-down timers lose nothing', () => {
  const ride = new Ride(plan(block('A', 600)), T0);
  pedal(ride, 0, 10);
  for (let s = 10; s < 70; s++) ride.onCadence(s, T0 + s * 1000);
  ride.tick(T0 + 69_500);
  ride.tick(T0 + 71_000);
  assert.equal(ride.samples[49][2], 50);
});

test('missing readings are recorded as missing', () => {
  const ride = new Ride(plan(block('A', 60)), T0);
  pedal(ride, 0, 5);
  pedal(ride, 5, 20, { rpm: null, bpm: null });
  assert.deepEqual(ride.samples.at(-1), [19, 0, null, 10, null, null]);
});

test('a ride can be stored and carried on', () => {
  const ride = new Ride(plan(block('A', 60)), T0);
  pedal(ride, 0, 21);
  const copy = Ride.restore(JSON.parse(JSON.stringify(ride)), T0 + 500_000);
  assert.equal(copy.state, 'paused');
  copy.resume(T0 + 500_000);
  pedal(copy, 500, 506);
  assert.equal(copy.samples.length, 25);
  assert.equal(copy.left, 35);
});

test('scoring leaves out the first ten seconds of each block', () => {
  const ride = new Ride(plan(block('A', 30)), T0);
  pedal(ride, 0, 10, { rpm: 40 });
  pedal(ride, 10, 21);
  pedal(ride, 21, 31, { rpm: 100 });
  const stats = rideStats(ride.workout, ride.samples);
  assert.equal(stats.seconds, 30);
  assert.equal(stats.onTarget, 50);
  assert.equal(ride.bestStreak, 10);
  assert.equal(stats.maxBpm, 120);
});

test('power estimate follows the table QZ uses', () => {
  for (const [rpm, level, expected] of [[80, 10, 56], [80, 20, 136], [100, 16, 137], [70, 25, 185]]) {
    assert.ok(Math.abs(watts(rpm, level) / expected - 1) < 0.1, `${rpm} rpm at ${level}`);
  }
  assert.equal(watts(0, 10), 0);
  assert.equal(watts(80, null), null);
  assert.ok(Math.abs(speed(150) * 3.6 - 30) < 3);
});

test('exports carry every second and escape names', () => {
  const ride = new Ride(plan(block('A, "x"', 15), block('B', 15)), T0);
  pedal(ride, 0, 31);
  const csv = toCsv(ride, ride.samples).trim().split('\n');
  assert.equal(csv.length, 31);
  assert.ok(csv[1].includes('"A, ""x""",80,10,120'));
  const tcx = toTcx(ride, ride.samples);
  assert.equal(tcx.match(/<Trackpoint>/g).length, 30);
  assert.equal(tcx.match(/<Lap /g).length, 2);
  assert.ok(tcx.includes('<Notes>Test &#60;1&#62;</Notes>'));
});

test('block edits stay inside their limits', () => {
  const b = block('A', 60, 10, 80, 90);
  assert.equal(editBlock(b, 'level', 40).level, 32);
  assert.deepEqual([editBlock(b, 'low', 90).low, editBlock(b, 'low', 90).high], [90, 95]);
  assert.equal(editBlock(b, 'high', 80).low, 75);
  assert.equal(editBlock(b, 'name', '  ').name, 'Block');
});
