import test from 'node:test';
import assert from 'node:assert/strict';
import * as bike from '../js/echelon.js';
import { parseHeartRate } from '../js/heartrate.js';

test('start-up frames match the bytes QZ sends', () => {
  assert.deepEqual(bike.INIT_FRAMES.map(bike.hex), [
    'f0 a1 00 91', 'f0 a1 00 91', 'f0 a1 00 91', 'f0 a1 00 91',
    'f0 a3 00 93', 'f0 a1 00 91', 'f0 b0 01 01 a2',
  ]);
});

test('resistance frames carry a checksum and stay within 1 to 32', () => {
  assert.equal(bike.hex(bike.resistanceFrame(10)), 'f0 b1 01 0a ac');
  assert.equal(bike.resistanceFrame(0)[3], 1);
  assert.equal(bike.resistanceFrame(99)[3], 32);
});

test('reads cadence, resistance and lock messages', () => {
  assert.deepEqual(bike.parse([0xf0, 0xd1, 9, 0, 5, 0, 0, 0, 9, 0, 72, 0, 0]), { type: 'cadence', rpm: 72 });
  assert.deepEqual(bike.parse([0xf0, 0xd2, 1, 14, 0xd1]), { type: 'resistance', level: 14 });
  assert.equal(bike.parse([0xf0, 0xe0, 4, 1, 2, 3, 4, 0]).type, 'locked');
  assert.equal(bike.parse([0xf0, 0xd1, 1]).type, 'other');
  assert.equal(bike.parse([]).type, 'other');
});

test('reads 8-bit and 16-bit heart rate', () => {
  assert.equal(parseHeartRate([0x00, 88]), 88);
  assert.equal(parseHeartRate([0x01, 0x2c, 0x01]), 300);
  assert.equal(parseHeartRate([0x00, 0]), null);
  assert.equal(parseHeartRate([0x01, 88]), null);
});
