// What past rides add up to: months, records, and which rides set one.
import { totalSeconds } from './workouts.js';

export const RECORD_MIN_SECONDS = 300; // shorter rides do not count for records

export const RECORDS = [
  { key: 'seconds', label: 'Longest ride', value: (r) => r.stats.seconds },
  { key: 'kcal', label: 'Most calories', value: (r) => r.stats.kcal },
  { key: 'watts', label: 'Best average watts', value: (r) => r.stats.watts },
  { key: 'streak', label: 'Longest on-target streak', value: (r) => r.bestStreak },
];

export const completed = (ride) => ride.stats.seconds >= totalSeconds(ride.workout);

// current: { key: { value, ride } }. set: ride id -> labels of the records it broke that day.
// The first ride sets the bar, so it breaks nothing.
export function records(rides) {
  const current = {};
  const set = new Map();
  const counted = rides.filter((r) => r.stats.seconds >= RECORD_MIN_SECONDS);
  for (const ride of counted.sort((a, b) => a.startedAt - b.startedAt)) {
    for (const { key, label, value } of RECORDS) {
      const v = value(ride);
      if (!v || v <= (current[key]?.value ?? 0)) continue;
      if (current[key]) set.set(ride.id, [...(set.get(ride.id) ?? []), label]);
      current[key] = { value: v, ride };
    }
  }
  return { current, set };
}

export const ridesIn = (rides, year, month) =>
  rides.filter((r) => {
    const d = new Date(r.startedAt);
    return d.getFullYear() === year && d.getMonth() === month;
  });

// Day numbers for a month grid, with null for the empty cells before the 1st. firstDay: 0 is Sunday.
export function monthDays(year, month, firstDay) {
  const blanks = (new Date(year, month, 1).getDay() - firstDay + 7) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  return [...Array(blanks).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
}

export const sum = (rides, key) => rides.reduce((total, r) => total + r.stats[key], 0);
