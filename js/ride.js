// One ride: the clock, the current block, and one recorded sample per second.
// No Bluetooth and no page code here. Callers pass in the time, in milliseconds.
import { watts } from './power.js';

const FRESH_MS = 6000; // older readings are not recorded
const GAP_MS = 3000; // a longer pause between ticks means Chrome froze the page
const CATCH_UP_MS = 1200; // how long to wait for the readings Chrome held back
export const SETTLE_SECONDS = 10; // start of each block, not scored: the rider is changing pace

export const isOnTarget = (rpm, block) => rpm !== null && rpm >= block.low && rpm <= block.high;

export class Ride {
  constructor(workout, now) {
    this.id = `ride-${now}`;
    this.workout = workout;
    this.startedAt = now;
    this.state = 'waiting'; // waiting for the first pedal stroke, then riding, paused, done
    this.index = 0; // current block
    this.inBlock = 0; // seconds ridden in the current block
    this.samples = []; // [seconds since start, block, rpm, level, bpm, watts]; null = no reading
    this.streak = 0;
    this.bestStreak = 0;
    this.autoOn = true; // the Auto switch
    this.override = false; // the rider changed resistance during this block
    this.cadence = [];
    this.heart = [];
    this.levels = [];
    this.gapEnd = null;
    this.cursor = now; // everything before this moment is recorded
    this.lastTick = now;
  }

  get block() { return this.workout.blocks[this.index]; }
  get next() { return this.workout.blocks[this.index + 1] ?? null; }
  get left() { return this.block.seconds - this.inBlock; }
  get auto() { return this.autoOn && !this.override; }
  // Place in the workout, which differs from time ridden once a block is skipped.
  get position() {
    return this.workout.blocks.slice(0, this.index).reduce((s, b) => s + b.seconds, 0) + this.inBlock;
  }

  onCadence(value, at) { this.keep(this.cadence, value, at); }
  onHeart(value, at) { this.keep(this.heart, value, at); }
  onLevel(value, at) { this.levels.push({ value, at }); }
  keep(list, value, at) {
    // While paused nothing reads the lists, so do not let them grow.
    if (this.state !== 'riding' && list.length > 20) list.splice(0, 10);
    list.push({ value, at });
  }

  tick(now) {
    if (this.state === 'waiting' && valueAt(this.cadence, now, FRESH_MS) > 0) {
      this.state = 'riding';
      this.startedAt = this.cursor = this.lastTick = now;
    }
    const since = now - this.lastTick;
    this.lastTick = now;
    if (this.state !== 'riding') return;
    if (since > GAP_MS) this.gapEnd = now;
    if (this.gapEnd !== null) {
      if (now - this.gapEnd < CATCH_UP_MS) return;
      this.closeGap();
      if (this.state !== 'riding') return;
    }
    while (this.state === 'riding' && this.cursor + 1000 <= now) {
      this.cursor += 1000;
      this.record(this.cursor);
    }
    for (const list of [this.cadence, this.heart]) dropBefore(list, this.cursor - FRESH_MS);
    dropBefore(this.levels, this.cursor);
  }

  // Chrome can freeze the page when it is off screen, then deliver every held reading at once.
  closeGap() {
    const end = this.gapEnd;
    this.gapEnd = null;
    spreadLate(this.cadence, end);
    spreadLate(this.heart, end);
    const pedalled = this.cadence.some((r) => r.value > 0 && r.at > this.cursor && r.at <= end - 1000);
    if (pedalled) return; // the ride went on without the page, so record that time
    this.cursor = end;
    this.state = 'paused';
  }

  record(at) {
    const { block } = this;
    const rpm = valueAt(this.cadence, at, FRESH_MS);
    const level = valueAt(this.levels, at, Infinity);
    const bpm = valueAt(this.heart, at, FRESH_MS);
    const t = Math.round((at - this.startedAt) / 1000);
    this.samples.push([t, this.index, rpm, level, bpm, watts(rpm, level)]);
    this.inBlock += 1;
    if (this.inBlock > SETTLE_SECONDS) {
      this.streak = isOnTarget(rpm, block) ? this.streak + 1 : 0;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
    }
    if (this.inBlock >= block.seconds) this.advance();
  }

  advance() {
    if (!this.next) {
      this.state = 'done';
      return;
    }
    this.index += 1;
    this.inBlock = 0;
    this.override = false;
  }

  skip() { if (this.state !== 'done') this.advance(); }
  pause() { if (this.state === 'riding') this.state = 'paused'; }
  resume(now) {
    if (this.state !== 'paused') return;
    this.state = 'riding';
    this.gapEnd = null;
    this.cursor = this.lastTick = now;
  }
  end() { this.state = 'done'; }

  setAuto(on) {
    this.autoOn = on;
    this.override = false;
  }

  // Enough to carry on after Chrome closes the page mid-ride.
  toJSON() {
    const { id, workout, startedAt, index, inBlock, samples, streak, bestStreak, autoOn } = this;
    return { id, workout, startedAt, index, inBlock, samples, streak, bestStreak, autoOn };
  }
  static restore(saved, now) {
    const ride = Object.assign(new Ride(saved.workout, now), saved);
    ride.state = 'paused';
    return ride;
  }
}

function valueAt(list, at, maxAge) {
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].at <= at) return at - list[i].at <= maxAge ? list[i].value : null;
  }
  return null;
}

// Keeps the newest reading older than `at`, since it is still the current one.
function dropBefore(list, at) {
  let keep = 0;
  while (keep + 1 < list.length && list[keep + 1].at <= at) keep++;
  list.splice(0, keep);
}

// Readings that arrived together at the end of a gap were taken during it. Their real times are
// lost, so space them evenly.
export function spreadLate(list, end) {
  const first = list.findIndex((r) => r.at >= end - 1000);
  if (first < 0) return;
  const late = list.slice(first);
  if (late.length <= 4) return; // a normal second or two of readings
  const from = first > 0 ? list[first - 1].at : end - late.length * 1000;
  late.forEach((r, i) => { r.at = from + ((end - from) * (i + 1)) / late.length; });
}
