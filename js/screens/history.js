import * as store from '../store.js';
import { monthDays, records, RECORDS, ridesIn, sum } from '../progress.js';
import { clock, count, day, esc, show } from '../ui.js';
import { badges } from './summary.js';

const firstDay = () => {
  const locale = new Intl.Locale(navigator.language);
  return (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay % 7 || 0;
};
const dateOf = (ride) => new Date(ride.startedAt).getDate();

export default async function history(root, _, isCurrent) {
  const rides = await store.listRides();
  if (!isCurrent()) return;
  const { current, set } = records(rides);
  const today = new Date();
  const first = new Date(rides.at(-1)?.startedAt ?? today);
  let [year, month] = [today.getFullYear(), today.getMonth()];
  let chosen = null; // a day of the month, or null for the whole month

  const start = firstDay();
  const weekdays = Array.from({ length: 7 }, (_, i) => // 2023-01-01 was a Sunday
    new Date(2023, 0, 1 + start + i).toLocaleDateString([], { weekday: 'short' }));
  root.innerHTML = `<h1>History</h1><section class="panel" id="month"></section><div id="list"></div>
    ${Object.keys(current).length ? `<section class="panel"><h2>Your records</h2><ul class="records">${RECORDS.filter((r) => current[r.key])
      .map(({ key, label }) => `<li><a href="#ride/${esc(current[key].ride.id)}"><span>${label}<small>${day(current[key].ride.startedAt)}</small></span>
        <b>${key === 'seconds' || key === 'streak' ? clock(current[key].value) : current[key].value}</b></a></li>`).join('')}</ul>
      <p>Rides of 5 minutes or more count.</p></section>` : ''}`;
  const $ = (s) => root.querySelector(s);

  function draw() {
    const inMonth = ridesIn(rides, year, month);
    const title = new Date(year, month).toLocaleDateString([], { month: 'long', year: 'numeric' });
    const isToday = (d) => d === today.getDate() && month === today.getMonth() && year === today.getFullYear();
    const cell = (d) => {
      if (!d) return '<span></span>';
      const on = inMonth.filter((r) => dateOf(r) === d);
      const mark = isToday(d) ? ' today' : '';
      if (!on.length) return `<span class="day${mark}">${d}</span>`;
      const minutes = Math.round(sum(on, 'seconds') / 60);
      const star = on.some((r) => set.has(r.id));
      const label = `${new Date(year, month, d).toLocaleDateString([], { month: 'long', day: 'numeric' })}: ${count(on.length, 'ride')}, ${count(minutes, 'minute')}${star ? ', new record' : ''}`;
      return `<button class="day rode${mark}" data-day="${d}" aria-pressed="${d === chosen}" aria-label="${label}">${d}<small>${star ? '★' : ''}${minutes}m</small></button>`;
    };
    $('#month').innerHTML = `
      <div class="between"><button data-move="-1" aria-label="Previous month" ${year === first.getFullYear() && month === first.getMonth() ? 'disabled' : ''}>‹</button>
        <h2 aria-live="polite">${title}</h2>
        <button data-move="1" aria-label="Next month" ${year === today.getFullYear() && month === today.getMonth() ? 'disabled' : ''}>›</button></div>
      <div class="calendar">${weekdays.map((w) => `<span class="weekday">${w}</span>`).join('')}${monthDays(year, month, start).map(cell).join('')}</div>
      <p class="totals"><span><b>${inMonth.length}</b> ${inMonth.length === 1 ? 'ride' : 'rides'}</span><span><b>${clock(sum(inMonth, 'seconds'))}</b> ridden</span><span><b>${sum(inMonth, 'kcal')}</b> calories</span></p>`;

    const shown = chosen ? inMonth.filter((r) => dateOf(r) === chosen) : inMonth;
    $('#list').innerHTML = shown.length
      ? `<ul class="rides">${shown.map((r) => `<li><a class="panel" href="#ride/${esc(r.id)}">
        <span class="between"><strong>${esc(r.workout.name)}</strong><b>${clock(r.stats.seconds)}</b></span>
        <span>${day(r.startedAt)}</span>
        <span>${show(r.stats.watts)} W · ${show(r.stats.rpm)} rpm · ${show(r.stats.bpm)} bpm · ${r.stats.kcal} cal · ${r.stats.onTarget === null ? '–' : `${r.stats.onTarget}%`} on target</span>
        ${badges(r, set)}</a></li>`).join('')}</ul>`
      : `<p>${rides.length ? 'No rides this month.' : 'Your rides show up here once you finish one.'}</p>`;
  }

  $('#month').addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const { move, day: picked } = button.dataset;
    if (move) {
      chosen = null;
      const to = new Date(year, month + Number(move));
      [year, month] = [to.getFullYear(), to.getMonth()];
    } else chosen = Number(picked) === chosen ? null : Number(picked);
    draw();
    // The grid was redrawn, so put the focus back.
    ($(move ? `[data-move="${move}"]:not(:disabled)` : `[data-day="${picked}"]`) ?? $('#month button:not(:disabled)'))?.focus();
  });
  draw();
}
