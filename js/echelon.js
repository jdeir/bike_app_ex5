// Echelon bike protocol: pure functions, no Bluetooth calls.
// Frame layout: F0, command, payload length, payload..., checksum (sum of all earlier bytes, low 8 bits).
// Checked against qdomyos-zwift (echelonconnectsport.cpp) and snowzach/echbt.

export const ADVERTISED_SERVICE = '0bf669f0-45f2-11e7-9598-0800200c9a66';
export const SERVICE = '0bf669f1-45f2-11e7-9598-0800200c9a66';
export const WRITE_CHAR = '0bf669f2-45f2-11e7-9598-0800200c9a66';
export const NOTIFY_CHARS = [
  '0bf669f3-45f2-11e7-9598-0800200c9a66',
  '0bf669f4-45f2-11e7-9598-0800200c9a66',
];
export const MIN_RESISTANCE = 1;
export const MAX_RESISTANCE = 32;

export function frame(command, ...payload) {
  const bytes = [0xf0, command, payload.length, ...payload];
  bytes.push(bytes.reduce((sum, b) => sum + b, 0) & 0xff);
  return Uint8Array.from(bytes);
}

const hello = frame(0xa1);
// Same order QZ uses. The last frame turns on the cadence and resistance messages.
export const INIT_FRAMES = [hello, hello, hello, hello, frame(0xa3), hello, frame(0xb0, 1)];

export const pollFrame = (counter) => frame(0xa0, counter);

export function clampResistance(level) {
  return Math.min(MAX_RESISTANCE, Math.max(MIN_RESISTANCE, Math.round(level)));
}

export const resistanceFrame = (level) => frame(0xb1, clampResistance(level));

export function parse(b) {
  if (b[0] !== 0xf0) return { type: 'other' };
  if (b[1] === 0xd1 && b.length === 13) return { type: 'cadence', rpm: (b[9] << 8) | b[10] };
  if (b[1] === 0xd2 && b.length === 5) return { type: 'resistance', level: b[3] };
  // Bikes on the locked firmware answer with this challenge instead of ride data.
  if (b[1] === 0xe0 && b.length === 8) return { type: 'locked' };
  return { type: 'other' };
}

export const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(' ');
