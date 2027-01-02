// Turns a saved ride into files other apps can read.
import { kcal, speed } from './power.js';
import { rideStats } from './stats.js';

const iso = (ride, t) => new Date(ride.startedAt + t * 1000).toISOString();
const csvCell = (v) => (/[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
const xml = (v) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function toCsv(ride, samples) {
  const rows = ['time,seconds,block,cadence_rpm,resistance,heart_rate_bpm,estimated_watts,target_resistance,target_cadence_low,target_cadence_high'];
  for (const [t, i, rpm, level, bpm, w] of samples) {
    const b = ride.workout.blocks[i];
    rows.push([iso(ride, t), t, csvCell(b.name), rpm, level, bpm, w, b.level, b.low, b.high].map((v) => v ?? '').join(','));
  }
  return `${rows.join('\n')}\n`;
}

// Garmin's TCX format, one lap per block. Strava and Garmin Connect both import it.
export function toTcx(ride, samples) {
  let distance = 0;
  const laps = [];
  ride.workout.blocks.forEach((block, index) => {
    const part = samples.filter((s) => s[1] === index);
    if (!part.length) return;
    const stats = rideStats(ride.workout, part);
    const lapStart = distance;
    const points = part.map(([t, , rpm, , bpm, w]) => {
      distance += speed(w);
      return `<Trackpoint><Time>${iso(ride, t)}</Time><DistanceMeters>${distance.toFixed(1)}</DistanceMeters>` +
        (bpm ? `<HeartRateBpm><Value>${bpm}</Value></HeartRateBpm>` : '') +
        (rpm === null ? '' : `<Cadence>${Math.min(rpm, 254)}</Cadence>`) +
        (w === null ? '' : `<Extensions><TPX xmlns="http://www.garmin.com/xmlschemas/ActivityExtension/v2"><Watts>${w}</Watts></TPX></Extensions>`) +
        '</Trackpoint>';
    });
    const joules = part.reduce((sum, s) => sum + (s[5] ?? 0), 0);
    laps.push(
      `<Lap StartTime="${iso(ride, part[0][0] - 1)}"><TotalTimeSeconds>${part.length}</TotalTimeSeconds>` +
        `<DistanceMeters>${(distance - lapStart).toFixed(1)}</DistanceMeters><Calories>${Math.round(kcal(joules))}</Calories>` +
        (stats.bpm ? `<AverageHeartRateBpm><Value>${stats.bpm}</Value></AverageHeartRateBpm><MaximumHeartRateBpm><Value>${stats.maxBpm}</Value></MaximumHeartRateBpm>` : '') +
        '<Intensity>Active</Intensity>' +
        (stats.rpm === null ? '' : `<Cadence>${Math.min(stats.rpm, 254)}</Cadence>`) +
        `<TriggerMethod>Manual</TriggerMethod><Track>${points.join('\n')}</Track></Lap>`,
    );
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities><Activity Sport="Biking"><Id>${iso(ride, 0)}</Id>
${laps.join('\n')}
<Notes>${xml(ride.workout.name)}</Notes></Activity></Activities></TrainingCenterDatabase>
`;
}

export function fileName(ride, extension) {
  const d = new Date(ride.startedAt);
  const two = (n) => String(n).padStart(2, '0');
  const slug = ride.workout.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ride';
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${slug}.${extension}`;
}
