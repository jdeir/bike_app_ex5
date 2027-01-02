import { bike, watch, session, discard, finish, nudge, pauseOrResume, setAuto, skipBlock } from '../session.js';
import { isOnTarget } from '../ride.js';
import { totalSeconds } from '../workouts.js';
import { watts } from '../power.js';
import { getMax, zoneOf, ZONES } from '../zones.js';
import { ask, clock, count, esc, show } from '../ui.js';

const WARN_SECONDS = 10; // the "next block" strip lights up this long before the change
const TRAIL_SECONDS = 60;

export default function ride(root) {
  const { workout } = session.ride;
  const total = totalSeconds(workout);
  const max = getMax();
  const top = Math.max(...workout.blocks.map((b) => b.level));
  root.innerHTML = `
    <header class="between"><span>${esc(workout.name)}</span>
      <span class="dots"><i class="cadence" id="bikeDot">Bike</i><i class="heart" id="watchDot">Watch</i></span>
      <b><span id="position"></span> <small>/ ${clock(total)}</small></b></header>
    <h1><span id="block"></span> <span id="left"></span></h1>
    <p id="next"></p>
    <section class="panel cadence" id="cadencePanel">
      <div class="between"><h2>Cadence</h2><span id="target"></span></div>
      <div class="between"><p><b id="cadence"></b> rpm</p><strong id="advice"></strong></div>
      <svg viewBox="0 0 300 60" preserveAspectRatio="none" role="img" aria-label="Cadence over the last minute against the target range">
        <rect x="0" width="300" id="band"></rect><path id="trail"></path></svg>
    </section>
    <section class="panel resistance" id="levelPanel">
      <div class="between"><h2>Resistance</h2><label>Auto <input type="checkbox" id="auto"></label></div>
      <div class="level"><button id="down" aria-label="Resistance down one">−</button><b id="level"></b>
        <button id="up" aria-label="Resistance up one">+</button></div>
      <p id="levelNote" role="status"></p>
    </section>
    <section class="tiles">
      <div><h2>Watts</h2><b id="watts"></b></div>
      <div id="heartTile"><h2 id="zone"></h2><b id="heart"></b><p class="strip" aria-hidden="true">${ZONES.map((_, i) => `<i>${i + 1}</i>`).join('')}</p></div>
      <div class="resistance"><h2>Streak</h2><b id="streak"></b></div>
    </section>
    <div class="profile timeline" aria-hidden="true">${workout.blocks
      .map((b) => `<i style="flex-grow:${b.seconds};height:${Math.round((b.level / top) * 100)}%"></i>`).join('')}<u id="marker"></u></div>
    <p class="alert" id="problem" role="alert" hidden><span></span> <button></button></p>
    <footer><button id="end">End</button><button id="pause" class="go"></button><button id="skip">Skip</button></footer>`;
  const $ = (id) => root.querySelector(`#${id}`);
  const text = (id, value) => {
    const el = $(id);
    if (el.textContent !== String(value)) el.textContent = value;
  };
  let fix = () => {};

  function draw() {
    const r = session.ride;
    if (!r) return;
    const { block, next, left } = r;
    const rpm = bike.live;
    const waiting = r.state === 'waiting';
    const paused = r.state === 'paused';

    text('position', clock(r.position));
    text('block', block.name);
    text('left', clock(left));
    const soon = r.state === 'riding' && left <= WARN_SECONDS;
    text('next', waiting ? 'Start pedaling to begin'
      : paused ? 'Paused'
        : next ? `Next: ${next.name} · R${next.level} · ${next.low}–${next.high} rpm${soon ? ` in ${left}` : ''}`
          : soon ? `Finished in ${left}` : `Last of ${count(workout.blocks.length, 'block')}`);
    $('next').classList.toggle('soon', soon || waiting || paused);

    text('cadence', show(rpm));
    text('target', `Target ${block.low}–${block.high}`);
    $('cadencePanel').classList.toggle('off', r.state === 'riding' && rpm !== null && !isOnTarget(rpm, block));
    text('advice', r.state !== 'riding' || rpm === null ? ''
      : isOnTarget(rpm, block) ? 'On target' : rpm < block.low ? 'Speed up' : 'Ease off');
    drawTrail(r);

    const level = bike.wanted ?? bike.level;
    text('level', show(level));
    $('down').disabled = level === null || level <= 1;
    $('up').disabled = level === null || level >= 32;
    $('auto').checked = r.auto;
    text('levelNote', bike.note || (r.auto ? `Set to ${block.level} for this block`
      : r.autoOn ? (next ? 'Auto comes back at the next block' : 'You changed it for this block')
        : `Auto is off. This block asks for ${block.level}.`));

    text('watts', show(watts(rpm, bike.level)));
    text('heart', show(watch.live));
    const zone = zoneOf(watch.live, max);
    text('zone', zone ? `Heart zone ${zone}` : 'Heart');
    $('heartTile').className = zone ? `z${zone}` : '';
    [...root.querySelectorAll('.strip i')].forEach((chip, i) => chip.classList.toggle('on', i + 1 === zone));
    text('streak', clock(r.streak));
    $('bikeDot').classList.toggle('on', bike.connected);
    $('watchDot').classList.toggle('on', watch.connected);

    [...root.querySelectorAll('.timeline i')].forEach((bar, i) => {
      bar.className = i === r.index ? 'on' : i < r.index ? 'past' : '';
    });
    $('marker').style.left = `${(r.position / total) * 100}%`;
    text('pause', paused ? 'Resume' : 'Pause');
    $('pause').disabled = waiting;
    drawProblem();
  }

  function drawTrail(r) {
    const { low, high } = r.block;
    const bottom = low - 25;
    const y = (rpm) => 60 - (Math.min(high + 25, Math.max(bottom, rpm)) - bottom) / (high + 25 - bottom) * 60;
    $('band').setAttribute('y', y(high));
    $('band').setAttribute('height', y(low) - y(high));
    const recent = r.samples.slice(-TRAIL_SECONDS);
    const start = TRAIL_SECONDS - recent.length;
    let pen = 'M';
    const d = recent.map((s, i) => {
      if (s[2] === null) {
        pen = 'M';
        return '';
      }
      const point = `${pen}${((start + i) / (TRAIL_SECONDS - 1)) * 300} ${y(s[2]).toFixed(1)}`;
      pen = 'L';
      return point;
    }).join('');
    $('trail').setAttribute('d', d);
  }

  // One problem at a time, the most important first.
  function drawProblem() {
    const lost = (device, name) => device.state === 'reconnecting' || device.state === 'connecting'
      ? [`${name} connection lost. Reconnecting…`]
      : [`${name} is not connected.`, 'Connect', () => (device.state === 'failed' ? device.retry() : device.pick())];
    const problem = session.saveError ? [session.saveError, 'Try again', finish]
      : !bike.connected ? lost(bike, 'Bike')
        : watch.link.device && !watch.connected ? lost(watch, 'Watch')
          : null;
    const box = $('problem');
    box.hidden = !problem;
    if (!problem) return;
    const [message, label, action] = problem;
    const [span, button] = box.children;
    if (span.textContent !== message) span.textContent = message;
    button.hidden = !label;
    if (label && button.textContent !== label) button.textContent = label;
    fix = action ?? (() => {});
  }

  $('problem').querySelector('button').onclick = () => fix();
  $('down').onclick = () => { nudge(-1); draw(); };
  $('up').onclick = () => { nudge(1); draw(); };
  $('auto').onchange = (event) => { setAuto(event.target.checked); draw(); };
  $('pause').onclick = () => { pauseOrResume(); draw(); };
  $('skip').onclick = () => { skipBlock(); draw(); };
  $('end').onclick = async () => {
    const seconds = session.ride.samples.length;
    const answer = await ask('End this ride?', seconds ? `${clock(seconds)} recorded.` : 'Nothing is recorded yet.', [
      ['', 'Keep riding', 'go'],
      ...(seconds ? [['save', 'End and save']] : []),
      ['discard', seconds ? 'End without saving' : 'End', 'danger'],
    ]);
    if (!session.ride) return; // the workout finished while the question was open
    if (answer === 'save') finish();
    if (answer === 'discard') discard();
  };
  draw();
  const timer = setInterval(draw, 250);
  return () => {
    clearInterval(timer);
    document.querySelector('dialog')?.close();
  };
}
