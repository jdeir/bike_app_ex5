import * as store from '../store.js';
import { fileName, toCsv, toTcx } from '../export.js';
import { completed, records } from '../progress.js';
import { getMax, setMax, zoneRange, zoneSeconds, ZONES } from '../zones.js';
import { ask, clock, day, esc, show } from '../ui.js';

const W = 600;
const H = 200;

export default async function summary(root, id, isCurrent) {
  const [ride, samples, rides] = await Promise.all([store.getRide(id), store.getSamples(id), store.listRides()]);
  if (!isCurrent()) return;
  if (!ride) {
    root.innerHTML = '<h1>Ride not found</h1><a class="button" href="#history">All rides</a>';
    return;
  }
  const s = ride.stats;
  const tile = (label, value, colour = '') => `<div class="${colour}"><h2>${label}</h2><b>${value}</b></div>`;
  const percent = (v) => (v === null ? '–' : `${v}%`);
  const ridden = s.blocks.filter((b) => b.seconds);
  root.innerHTML = `
    <div><p>${day(ride.startedAt)}</p><h1>${esc(ride.workout.name)}</h1>
      ${badges(ride, records(rides).set)}</div>
    <section class="tiles">
      ${tile('Time', clock(s.seconds))}
      ${tile('Avg cadence', show(s.rpm), 'cadence')}
      ${tile('On target', percent(s.onTarget), 'resistance')}
      ${tile('Avg watts', show(s.watts))}
      ${tile('Avg heart', show(s.bpm), 'heart')}
      ${tile('Best streak', clock(ride.bestStreak), 'resistance')}
      ${tile('Max watts', show(s.maxWatts))}
      ${tile('Max heart', show(s.maxBpm), 'heart')}
      ${tile('Calories', s.kcal)}
    </section>
    <p>Watts and calories are estimates from cadence and resistance.</p>
    <section class="panel"><h2>Cadence, heart rate and resistance</h2>
      ${chart(samples)}
      <p class="legend"><i class="cadence">Cadence</i><i class="heart">Heart rate</i><i class="resistance">Resistance</i></p></section>
    <div id="zones"></div>
    <section class="panel"><h2>Time on target, by block</h2>
      <ul class="hits">${ridden.map((b) => `<li><span>${esc(b.name)}</span>
        <span class="bar"><i style="width:${b.onTarget ?? 0}%"></i></span><span>${percent(b.onTarget)}</span></li>`).join('')}</ul></section>
    <section class="panel"><h2>Export</h2>
      <div class="split"><button id="tcx">TCX for Strava or Garmin</button><button id="csv">CSV spreadsheet</button></div></section>
    <button id="delete">Delete ride</button>`;

  const drawZones = () => {
    const max = getMax();
    const el = root.querySelector('#zones');
    if (!s.maxBpm) return;
    if (!max) {
      el.innerHTML = '<section class="panel"><h2>Heart rate zones</h2><a class="button" href="#home">Set your maximum heart rate</a></section>';
      return;
    }
    const seconds = zoneSeconds(samples, max);
    const most = Math.max(...seconds);
    el.innerHTML = `<section class="panel"><h2>Time in heart rate zones</h2>
      <ul class="hits zones">${ZONES.map((z, i) => `<li class="z${i + 1}"><span>${i + 1} ${z.name}<small>${zoneRange(i + 1, max)} bpm</small></span>
        <span class="bar"><i style="width:${(seconds[i] / most) * 100}%"></i></span><span>${clock(seconds[i])}</span></li>`).join('')}</ul>
      ${s.maxBpm > max ? `<p>You reached ${s.maxBpm} bpm, above your saved maximum of ${max}.</p><button>Use ${s.maxBpm} as my maximum</button>` : ''}</section>`;
    el.querySelector('button')?.addEventListener('click', () => {
      setMax(s.maxBpm);
      drawZones();
    });
  };
  drawZones();

  const download = (extension, make) => {
    const url = URL.createObjectURL(new Blob([make(ride, samples)], { type: 'application/octet-stream' }));
    Object.assign(document.createElement('a'), { href: url, download: fileName(ride, extension) }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  root.querySelector('#tcx').onclick = () => download('tcx', toTcx);
  root.querySelector('#csv').onclick = () => download('csv', toCsv);
  root.querySelector('#delete').onclick = async () => {
    const answer = await ask('Delete this ride?', "It can't be brought back.", [['', 'Keep it'], ['yes', 'Delete', 'danger']]);
    if (answer !== 'yes') return;
    await store.deleteRide(id);
    location.hash = '#history';
  };
}

// What the ride achieved, as short labels. Also used by the history list.
export function badges(ride, broken) {
  const list = [...(completed(ride) ? ['Workout completed'] : []), ...(broken.get(ride.id) ?? []).map((l) => `★ ${l}`)];
  return list.length ? `<p class="badges">${list.map((l) => `<span>${esc(l)}</span>`).join('')}</p>` : '';
}

// One shared scale would flatten resistance, so it gets its own: full height is 32.
function chart(samples) {
  const step = Math.max(1, Math.floor(samples.length / W));
  const points = samples.filter((_, i) => i % step === 0);
  const x = (i) => ((i / Math.max(1, points.length - 1)) * W).toFixed(1);
  const highest = Math.max(120, ...points.map((s) => Math.max(s[2] ?? 0, s[4] ?? 0)));
  const line = (column, scale) => {
    let pen = 'M';
    return points.map((s, i) => {
      if (s[column] === null) {
        pen = 'M';
        return '';
      }
      const part = `${pen}${x(i)} ${(H - (s[column] / scale) * H).toFixed(1)}`;
      pen = 'L';
      return part;
    }).join('');
  };
  const area = `M0 ${H}${points.map((s, i) => `L${x(i)} ${(H - ((s[3] ?? 0) / 32) * H).toFixed(1)}`).join('')}L${W} ${H}Z`;
  return `<div class="chart"><span>${highest}</span>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Cadence and heart rate lines over the resistance steps">
      <path class="area" d="${area}"></path><path class="cadence" d="${line(2, highest)}"></path><path class="heart" d="${line(4, highest)}"></path></svg>
    <p class="between"><span>0:00</span><span>${clock(samples.length)}</span></p></div>`;
}
