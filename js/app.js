import * as bike from './echelon.js';
import { parseHeartRate } from './heartrate.js';
import { Link } from './link.js';

const $ = (id) => document.getElementById(id);
const POLL_MS = 2000;
const STALE_MS = 6000;
const CONFIRM_MS = 5000;

// ---- Log -------------------------------------------------------------
const started = Date.now();
const lines = [];
function log(text) {
  lines.push(`${((Date.now() - started) / 1000).toFixed(1).padStart(7)}  ${text}`);
  if (lines.length > 3000) lines.splice(200, 1); // keep the connection steps at the top
  if ($('logBox').open) showLog();
}
function showLog() {
  $('log').textContent = lines.slice(-80).join('\n');
  $('log').scrollTop = $('log').scrollHeight;
}

// ---- Test checklist --------------------------------------------------
const done = new Set();
function tick(id) {
  if (done.has(id)) return;
  done.add(id);
  const row = $(`check-${id}`);
  row.classList.add('done');
  row.querySelector('.state').textContent = 'Done';
  const total = document.querySelectorAll('#checks li').length;
  $('checkCount').textContent = done.size === total ? 'Everything works' : `${done.size} of ${total} done`;
  log(`CHECK passed: ${id}`);
}

// ---- Bike ------------------------------------------------------------
let writeChar = null;
let queue = Promise.resolve();
let pollTimer;
let pollCounter = 1;
let resistance = null; // last level the bike reported
let wanted = null; // level we asked for and the bike has not reported yet
let confirmTimer;
let lastCadenceAt = 0;

// Bluetooth allows one operation at a time, so every write waits its turn.
function send(bytes, label) {
  const target = writeChar;
  const job = queue.then(async () => {
    if (!target || target !== writeChar) throw new Error('Bike is not connected');
    if (label) log(`>> ${bike.hex(bytes)}  ${label}`);
    if (target.properties.write) await target.writeValueWithResponse(bytes);
    else await target.writeValueWithoutResponse(bytes);
  });
  queue = job.catch(() => {});
  return job;
}

function onBikeData(event) {
  const v = event.target.value;
  const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  log(`<< ${bike.hex(bytes)}`);
  const msg = bike.parse(bytes);
  if (msg.type === 'cadence') {
    lastCadenceAt = Date.now();
    $('cadence').textContent = msg.rpm;
    if (msg.rpm > 0) tick('cadence');
  } else if (msg.type === 'resistance') {
    resistance = msg.level;
    tick('resistance');
    if (wanted === msg.level) {
      tick('set');
      settle(`Bike confirmed level ${msg.level}.`);
    }
    drawResistance();
  } else if (msg.type === 'locked') {
    $('locked').hidden = false;
  }
}

function settle(message) {
  clearTimeout(confirmTimer);
  wanted = null;
  $('resistanceNote').textContent = message;
}

function drawResistance() {
  const connected = Boolean(writeChar);
  const base = wanted ?? resistance;
  $('resistance').textContent = resistance ?? '–';
  $('down').disabled = !connected || base === null || base <= bike.MIN_RESISTANCE;
  $('up').disabled = !connected || base === null || base >= bike.MAX_RESISTANCE;
  for (const b of document.querySelectorAll('[data-level]')) b.disabled = !connected;
}

async function setResistance(level) {
  level = bike.clampResistance(level);
  if (level === resistance && wanted === null) {
    $('resistanceNote').textContent = `Already at level ${level}.`;
    return;
  }
  wanted = level;
  clearTimeout(confirmTimer);
  $('resistanceNote').textContent = `Asking for level ${level}…`;
  drawResistance();
  try {
    await send(bike.resistanceFrame(level), `set resistance ${level}`);
    if (wanted !== level) return; // a newer tap took over
    clearTimeout(confirmTimer);
    confirmTimer = setTimeout(() => {
      log(`No confirmation for resistance ${level}`);
      settle(`Sent level ${level}, but the bike didn't report a change. Did the pedals feel different?`);
      drawResistance();
    }, CONFIRM_MS);
  } catch (e) {
    if (wanted !== level) return;
    log(`Resistance write failed: ${e.message}`);
    settle(`Couldn't send level ${level}. Try again.`);
    drawResistance();
  }
}

function clearBike() {
  clearInterval(pollTimer);
  writeChar = null;
  resistance = null;
  settle('');
  $('cadence').textContent = '–';
  drawResistance();
}

const bikeLink = new Link({
  log: (t) => log(`Bike: ${t}`),
  async setup(server, isCurrent) {
    $('locked').hidden = true;
    const service = await server.getPrimaryService(bike.SERVICE);
    const target = await service.getCharacteristic(bike.WRITE_CHAR);
    for (const id of bike.NOTIFY_CHARS) {
      const c = await service.getCharacteristic(id);
      c.addEventListener('characteristicvaluechanged', onBikeData);
      await c.startNotifications();
    }
    if (!isCurrent()) return;
    queue = Promise.resolve();
    writeChar = target;
    for (const f of bike.INIT_FRAMES) await send(f, 'start-up');
    if (!isCurrent()) return;
    lastCadenceAt = Date.now();
    pollCounter = 1;
    clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      send(bike.pollFrame(pollCounter)).catch((e) => log(`Poll failed: ${e.message}`));
      pollCounter = pollCounter === 255 ? 1 : pollCounter + 1;
    }, POLL_MS);
  },
  onState(state, detail) {
    if (state !== 'connected') clearBike();
    else {
      tick('bike');
      $('resistanceNote').textContent = 'Turn the knob a click, or pick a level.';
      drawResistance();
    }
    drawLink('bike', state, detail, bikeLink);
  },
});

// ---- Heart rate ------------------------------------------------------
let lastHeartAt = 0;
function onHeartData(event) {
  const v = event.target.value;
  const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  log(`HR ${bike.hex(bytes)}`);
  lastHeartAt = Date.now();
  const bpm = parseHeartRate(bytes);
  $('heart').textContent = bpm ?? '–';
  if (bpm) tick('heart');
}

const watchLink = new Link({
  log: (t) => log(`Watch: ${t}`),
  async setup(server) {
    const service = await server.getPrimaryService('heart_rate');
    const c = await service.getCharacteristic('heart_rate_measurement');
    c.addEventListener('characteristicvaluechanged', onHeartData);
    await c.startNotifications();
  },
  onState(state, detail) {
    if (state !== 'connected') $('heart').textContent = '–';
    drawLink('watch', state, detail, watchLink);
  },
});

// ---- Connection rows -------------------------------------------------
const requests = {
  bike: {
    filters: [{ namePrefix: 'ECH' }, { services: [bike.ADVERTISED_SERVICE] }],
    optionalServices: [bike.SERVICE],
  },
  watch: { filters: [{ services: ['heart_rate'] }] },
};
const links = { bike: bikeLink, watch: watchLink };
const states = { bike: 'idle', watch: 'idle' };

function drawLink(name, state, detail, link) {
  states[name] = state;
  const text = {
    idle: 'Not connected',
    connecting: 'Connecting…',
    connected: `Connected to ${link.device?.name || 'device'}`,
    reconnecting: 'Connection lost. Reconnecting…',
    failed: `Couldn't connect. ${detail}`,
  }[state];
  $(`${name}Status`).textContent = text;
  $(`${name}Row`).dataset.state = state;
  $(`${name}Button`).textContent = { idle: 'Connect', failed: 'Try again' }[state] || 'Disconnect';
  $(`${name}All`).hidden = state !== 'idle' && state !== 'failed';
  log(`${name}: ${text}`);
  updateWakeLock();
}

async function pick(name, options) {
  try {
    await links[name].pick(options);
  } catch (e) {
    // NotFoundError is what Chrome reports when the list is closed without a choice.
    log(`${name}: picker closed (${e.name}: ${e.message})`);
    if (e.name !== 'NotFoundError') $(`${name}Status`).textContent = `Chrome said: ${e.message}`;
  }
}

for (const name of ['bike', 'watch']) {
  $(`${name}Button`).addEventListener('click', () => {
    if (states[name] === 'idle') pick(name, requests[name]);
    else if (states[name] === 'failed') links[name].retry();
    else links[name].disconnect();
  });
  $(`${name}All`).addEventListener('click', () =>
    pick(name, {
      acceptAllDevices: true,
      optionalServices: name === 'bike' ? [bike.SERVICE] : ['heart_rate'],
    }),
  );
}

$('down').addEventListener('click', () => setResistance((wanted ?? resistance) - 1));
$('up').addEventListener('click', () => setResistance((wanted ?? resistance) + 1));
for (const b of document.querySelectorAll('[data-level]')) {
  b.addEventListener('click', () => setResistance(Number(b.dataset.level)));
}

// Never leave an old number on screen if a device goes quiet.
setInterval(() => {
  const now = Date.now();
  if (states.bike === 'connected' && now - lastCadenceAt > STALE_MS) $('cadence').textContent = '–';
  if (states.watch === 'connected' && now - lastHeartAt > STALE_MS) $('heart').textContent = '–';
}, 1000);

// ---- Keep the screen on while something is connected --------------------
let wakeLock = null;
async function updateWakeLock() {
  const need = Object.values(states).some((s) => s !== 'idle' && s !== 'failed');
  if (!need) {
    wakeLock?.release();
    wakeLock = null;
  } else if ((!wakeLock || wakeLock.released) && document.visibilityState === 'visible') {
    try {
      wakeLock = await navigator.wakeLock.request('screen');
    } catch {
      // The phone can refuse, for example in battery saver. The page still works.
    }
  }
}
document.addEventListener('visibilitychange', updateWakeLock);

// ---- Report ----------------------------------------------------------
$('logBox').addEventListener('toggle', showLog);
$('copy').addEventListener('click', async () => {
  const checks = [...document.querySelectorAll('#checks li')].map(
    (li) => `${li.classList.contains('done') ? '[x]' : '[ ]'} ${li.querySelector('.name').textContent}`,
  );
  const report = ['Echelon connection test', navigator.userAgent, ...checks, '', ...lines].join('\n');
  try {
    await navigator.clipboard.writeText(report);
    $('copy').textContent = 'Copied';
  } catch {
    $('copy').textContent = "Couldn't copy";
  }
  setTimeout(() => ($('copy').textContent = 'Copy test report'), 2000);
});

// ---- Start -----------------------------------------------------------
drawResistance();
if (!navigator.bluetooth) {
  $('unsupported').hidden = false;
  for (const id of ['bikeButton', 'watchButton', 'bikeAll', 'watchAll']) $(id).disabled = true;
} else {
  navigator.bluetooth.getAvailability?.().then((on) => ($('btOff').hidden = on));
}
