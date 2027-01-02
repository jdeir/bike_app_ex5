import { kcal } from './power.js';
import { isOnTarget, SETTLE_SECONDS } from './ride.js';

const mean = (list) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null);
const max = (list) => (list.length ? list.reduce((a, b) => Math.max(a, b)) : null);
const percent = (part, whole) => (whole ? Math.round((part / whole) * 100) : null);
const present = (samples, column) => samples.map((s) => s[column]).filter((v) => v !== null);

export function rideStats(workout, samples) {
  const blocks = workout.blocks.map((b) => ({ seconds: 0, scored: 0, hits: 0, name: b.name }));
  for (const [, index, rpm] of samples) {
    const b = blocks[index];
    b.seconds += 1;
    if (b.seconds <= SETTLE_SECONDS) continue;
    b.scored += 1;
    if (isOnTarget(rpm, workout.blocks[index])) b.hits += 1;
  }
  const power = present(samples, 5);
  const total = (key) => blocks.reduce((sum, b) => sum + b[key], 0);
  return {
    seconds: samples.length,
    rpm: mean(present(samples, 2)),
    watts: mean(power),
    maxWatts: max(power),
    bpm: mean(present(samples, 4)),
    maxBpm: max(present(samples, 4)),
    kcal: Math.round(kcal(power.reduce((a, b) => a + b, 0))),
    onTarget: percent(total('hits'), total('scored')),
    blocks: blocks.map((b) => ({ name: b.name, seconds: b.seconds, onTarget: percent(b.hits, b.scored) })),
  };
}
