import { bike, watch, resumeDraft, startRide } from '../session.js';
import { report } from '../log.js';
import * as store from '../store.js';
import { totalSeconds } from '../workouts.js';
import { estimateMax, getMax, MAX_LIMITS, setMax, zoneOf, zoneRange, ZONES } from '../zones.js';
import { ask, clock, day, esc, profile, show } from '../ui.js';

const CHOSEN = 'chosenWorkout';

export default async function home(root, _, isCurrent) {
  const [workouts, draft] = await Promise.all([store.listWorkouts(), store.getDraft()]);
  if (!isCurrent()) return;
  const workout = workouts.find((w) => w.id === localStorage.getItem(CHOSEN)) ?? workouts[0];

  const row = (id, title, colour) => `
    <section class="row ${colour}" id="${id}">
      <div><h2>${title}</h2><p class="status" role="status"></p></div>
      <button class="main"></button>
      <p class="live" hidden></p>
      <button class="link">Not in the list? Show all devices</button>
    </section>`;
  root.innerHTML = `
    <h1>Ready to ride</h1>
    <p class="alert" id="blocked" hidden></p>
    ${draft ? `<section class="panel" id="draft"><h2>Unfinished ride</h2>
      <p>${esc(draft.workout.name)}, ${day(draft.startedAt)}, ${clock(draft.samples.length)} recorded.</p>
      <div class="split"><button id="keep">Continue</button><button id="drop">Delete</button></div></section>` : ''}
    ${row('bike', 'Echelon EX-5', 'cadence')}
    ${row('watch', 'Pixel Watch', 'heart')}
    ${workout ? `<section class="panel upnext">
      <div class="between"><h2>${esc(workout.name)}</h2><b>${clock(totalSeconds(workout))}</b></div>
      ${profile(workout)}
      <button class="go" id="go">Start ride</button>
      <p id="hint"></p></section>` : ''}
    <a class="button" href="#workouts">${workout ? 'Choose another workout' : 'Create a workout'}</a>
    <details class="panel" id="zones" ${getMax() ? '' : 'open'}>
      <summary>Heart rate zones</summary>
      <p>Zones are shares of your maximum heart rate. If you don't know yours, enter your age for an estimate.</p>
      <div class="split">
        <label class="field">Age<input id="age" type="number" inputmode="numeric" min="10" max="100"></label>
        <label class="field">Maximum bpm<input id="max" type="number" inputmode="numeric" min="${MAX_LIMITS[0]}" max="${MAX_LIMITS[1]}" value="${getMax() ?? ''}"></label>
      </div>
      <p id="maxNote" role="status"></p>
      <ol class="zonelist"></ol>
    </details>
    <details class="panel">
      <summary>If something won't connect</summary>
      <ul>
        <li><b>Bike:</b> pedal to wake it. Close QZ and Echelon's app on every device, because the bike takes one connection at a time.</li>
        <li><b>Watch:</b> swipe down from the clock face, tap Connected Fitness, then Connect. Accept the request on the watch.</li>
      </ul>
      <button id="copy">Copy report for Claude</button>
    </details>`;
  const $ = (s) => root.querySelector(s);

  function draw() {
    for (const [id, device] of [['#bike', bike], ['#watch', watch]]) {
      const el = $(id);
      el.dataset.state = device.state;
      const off = device.state === 'idle' || device.state === 'failed';
      set(el.querySelector('.status'), {
        idle: 'Not connected',
        connecting: 'Connecting…',
        connected: 'Connected',
        reconnecting: 'Connection lost. Reconnecting…',
        failed: `Couldn't connect. ${device.detail}`,
      }[device.state]);
      set(el.querySelector('.main'), { idle: 'Connect', failed: 'Try again' }[device.state] ?? 'Disconnect');
      el.querySelector('.link').hidden = !off;
      const live = el.querySelector('.live');
      live.hidden = !device.connected;
      set(live, id === '#bike'
        ? `${show(bike.live)} rpm · resistance ${show(bike.level)}`
        : `${show(watch.live)} bpm${zoneOf(watch.live, getMax()) ? ` · zone ${zoneOf(watch.live, getMax())}` : ''}`);
    }
    if (bike.locked) block('The bike sent a lock message instead of ride data. That is the newer Echelon firmware. Copy the report below and send it to Claude.');
    if ($('#go')) {
      $('#go').disabled = !bike.connected;
      set($('#hint'), !bike.connected ? 'Connect the bike first.'
        : watch.connected ? 'The clock starts when you pedal.'
          : 'The clock starts when you pedal. No heart rate until the watch is connected.');
    }
    if ($('#keep')) $('#keep').disabled = !bike.connected;
  }
  function block(text) {
    $('#blocked').textContent = text;
    $('#blocked').hidden = false;
  }

  for (const [id, device] of [['#bike', bike], ['#watch', watch]]) {
    $(`${id} .main`).onclick = () => {
      if (device.state === 'idle') device.pick();
      else if (device.state === 'failed') device.retry();
      else device.disconnect();
      draw();
    };
    $(`${id} .link`).onclick = () => device.pick(true);
  }
  if (workout) {
    $('#go').onclick = async () => {
      if (draft && !(await dropDraft('Delete the unfinished ride and start a new one?'))) return;
      startRide(workout);
      location.hash = '#riding';
    };
  }
  function drawZones() {
    const max = getMax();
    $('.zonelist').innerHTML = max ? ZONES.map((z, i) =>
      `<li class="z${i + 1}"><i>${i + 1}</i><span>${z.name}</span><span>${zoneRange(i + 1, max)} bpm</span></li>`).join('') : '';
  }
  function saveMax(value, note) {
    const [low, high] = MAX_LIMITS;
    if (!(value >= low && value <= high)) {
      $('#maxNote').textContent = `Enter a maximum between ${low} and ${high} bpm.`;
      return;
    }
    setMax(Math.round(value));
    $('#max').value = getMax();
    $('#maxNote').textContent = note;
    drawZones();
  }
  $('#age').onchange = (event) => {
    if (event.target.checkValidity() && event.target.value) {
      saveMax(estimateMax(Number(event.target.value)), 'Saved as 220 minus your age. People vary by 10 bpm or more either way, so change it if you learn your real maximum.');
    } else $('#maxNote').textContent = 'Enter an age between 10 and 100.';
  };
  $('#max').onchange = (event) => saveMax(Number(event.target.value), 'Saved on this phone.');
  drawZones();

  async function dropDraft(question) {
    if ((await ask(question, 'Its recording will be lost.', [['', 'Keep it'], ['yes', 'Delete', 'danger']])) !== 'yes') return false;
    await store.clearDraft();
    return true;
  }
  if (draft) {
    $('#keep').onclick = () => {
      resumeDraft(draft);
      location.hash = '#riding';
    };
    $('#drop').onclick = async () => {
      if (await dropDraft('Delete the unfinished ride?')) home(root, _, isCurrent);
    };
  }
  $('#copy').onclick = async () => {
    const done = await navigator.clipboard.writeText(report()).then(() => true, () => false);
    if (isCurrent()) $('#copy').textContent = done ? 'Copied' : "Couldn't copy";
  };

  if (!navigator.bluetooth) {
    block("This browser can't use Bluetooth. Open this page in Chrome on your Android phone or tablet.");
    for (const b of root.querySelectorAll('.row button')) b.disabled = true;
  } else {
    navigator.bluetooth.getAvailability?.().then((on) => {
      if (!on && isCurrent()) block('Bluetooth looks turned off. Turn it on, then connect.');
    });
  }
  draw();
  clearInterval(root.timer);
  root.timer = setInterval(draw, 300);
  return () => clearInterval(root.timer);
}

export const choose = (id) => localStorage.setItem(CHOSEN, id);

// Skips unchanged text, so screen readers are not told about it again.
function set(el, text) {
  if (el.textContent !== text) el.textContent = text;
}
