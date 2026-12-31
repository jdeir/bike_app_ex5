// The bike reports only cadence and resistance, so power, energy and distance are estimates.

// A smooth curve fitted to the resistance and cadence table that qdomyos-zwift uses for Echelon
// bikes. It stays within about 5% of that table on average between 30 and 100 rpm.
export function watts(rpm, level) {
  if (rpm === null || level === null) return null;
  if (rpm <= 0) return 0;
  const r = level;
  const c = Math.log(rpm);
  return Math.round(
    Math.exp(-3.757526 + 0.122588 * r - 0.00135970 * r ** 2 + 0.0000388104 * r ** 3 + 1.588364 * c - 0.005664995 * r * c),
  );
}

// People turn roughly a quarter of the energy they burn into pedalling, and a kcal is 4.18 kJ,
// so the two factors nearly cancel: kcal burned is about kJ pedalled.
export const kcal = (joules) => joules / 1000;

// Flat-road speed in m/s for this power: 80 kg rider and bike, typical road drag. Solved by bisection.
export function speed(w) {
  if (!w) return 0;
  let low = 0;
  let high = 30;
  for (let i = 0; i < 30; i++) {
    const v = (low + high) / 2;
    if (0.2 * v ** 3 + 0.004 * 80 * 9.81 * v < w) low = v;
    else high = v;
  }
  return low;
}
