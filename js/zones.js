// Heart rate zones, as shares of maximum heart rate. The maximum is saved on this phone only.
export const ZONES = [
  { name: 'Recovery', from: 0 },
  { name: 'Endurance', from: 0.6 },
  { name: 'Tempo', from: 0.7 },
  { name: 'Threshold', from: 0.8 },
  { name: 'Max', from: 0.9 },
];
export const MAX_LIMITS = [120, 220];
const KEY = 'maxHeart';

export const getMax = () => Number(localStorage.getItem(KEY)) || null;
export const setMax = (bpm) => localStorage.setItem(KEY, bpm);
export const estimateMax = (age) => 220 - age;

// 1 to 5, or null without a reading or a maximum.
export const zoneOf = (bpm, max) => (bpm && max ? ZONES.findLastIndex((z) => bpm >= Math.round(z.from * max)) + 1 : null);

// Seconds spent in each zone, lowest first.
export function zoneSeconds(samples, max) {
  const seconds = ZONES.map(() => 0);
  for (const s of samples) {
    const zone = zoneOf(s[4], max);
    if (zone) seconds[zone - 1] += 1;
  }
  return seconds;
}

// "107–124" for zone 2 with a maximum of 178.
export function zoneRange(zone, max) {
  const low = Math.round(ZONES[zone - 1].from * max);
  const above = ZONES[zone] && Math.round(ZONES[zone].from * max);
  return !low ? `under ${above}` : above ? `${low}–${above - 1}` : `${low} and up`;
}
