import * as store from '../store.js';
import { clock, day, esc, show } from '../ui.js';

export default async function history(root, _, isCurrent) {
  const rides = await store.listRides();
  if (!isCurrent()) return;
  root.innerHTML = `<h1>History</h1>${rides.length
    ? `<ul class="rides">${rides.map((r) => `<li><a class="panel" href="#ride/${esc(r.id)}">
        <span class="between"><strong>${esc(r.workout.name)}</strong><b>${clock(r.stats.seconds)}</b></span>
        <span>${day(r.startedAt)}</span>
        <span>${show(r.stats.watts)} W · ${show(r.stats.rpm)} rpm · ${show(r.stats.bpm)} bpm · ${r.stats.onTarget === null ? '–' : `${r.stats.onTarget}%`} on target</span></a></li>`).join('')}</ul>`
    : '<p>Your rides show up here once you finish one.</p>'}`;
}
