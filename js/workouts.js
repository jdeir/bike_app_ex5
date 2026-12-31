// A workout is { id, name, blocks: [{ name, seconds, level, low, high }] }.
// level is the resistance, low and high are the cadence target in rpm.
import { MIN_RESISTANCE, MAX_RESISTANCE } from './echelon.js';

export const LIMITS = {
  seconds: [10, 7200],
  level: [MIN_RESISTANCE, MAX_RESISTANCE],
  low: [30, 145],
  high: [35, 150],
};
export const MIN_SPREAD = 5; // smallest cadence range, in rpm

const block = (name, seconds, level, low, high) => ({ name, seconds, level, low, high });

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const newBlock = () => block('Block', 180, 10, 80, 90);

export const starters = () => [
  {
    id: 'first-ride',
    name: 'First ride check',
    blocks: [
      block('Easy', 60, 6, 70, 90),
      block('Step up', 60, 12, 70, 85),
      block('Hard', 30, 16, 60, 80),
      block('Easy again', 60, 6, 70, 90),
    ],
  },
  {
    id: 'pyramid-30',
    name: 'Pyramid 30',
    blocks: [
      block('Warm-up', 300, 8, 80, 90),
      block('Build', 180, 12, 85, 95),
      block('Climb', 180, 16, 75, 85),
      block('Peak', 180, 20, 70, 80),
      block('Climb', 180, 16, 75, 85),
      block('Build', 180, 12, 85, 95),
      block('Sprint', 60, 14, 100, 110),
      block('Recover', 240, 8, 75, 85),
      block('Cool-down', 300, 6, 70, 80),
    ],
  },
];

export const totalSeconds = (workout) => workout.blocks.reduce((sum, b) => sum + b.seconds, 0);

// Returns a copy of the block with one value changed, kept inside its limits.
export function editBlock(b, key, value) {
  const next = { ...b };
  if (key === 'name') {
    next.name = String(value).trim().slice(0, 24) || 'Block';
    return next;
  }
  const [min, max] = LIMITS[key];
  next[key] = Math.min(max, Math.max(min, Math.round(value)));
  if (key === 'low') next.high = Math.max(next.high, next.low + MIN_SPREAD);
  if (key === 'high') next.low = Math.min(next.low, next.high - MIN_SPREAD);
  return next;
}
