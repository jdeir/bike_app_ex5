// What the app is doing right now: the two devices and the ride in progress.
import { Bike, Watch } from './devices.js';
import { log } from './log.js';
import { Ride } from './ride.js';
import { rideStats } from './stats.js';
import * as store from './store.js';

const TICK_MS = 250;
const DRAFT_EVERY = 10; // seconds of riding between safety copies

export const bike = new Bike();
export const watch = new Watch();
export const session = {
  ride: null,
  saveError: '',
  onEnd: () => {}, // called with the saved ride's id, or null if nothing was recorded
};

let timer;
let drafted = 0;
let beeped = 0;

bike.onReading = (rpm, at) => session.ride?.onCadence(rpm, at);
watch.onReading = (bpm, at) => session.ride?.onHeart(bpm, at);
bike.onLevel = (level, at) => session.ride?.onLevel(level, at);
bike.onKnob = () => { if (session.ride) session.ride.override = true; };
bike.onState = () => {
  if (bike.connected) applyTarget(); // also after a dropout, when the level is unknown again
  updateWakeLock();
};
watch.onState = updateWakeLock;

function applyTarget() {
  const { ride } = session;
  if (ride?.auto && ride.state !== 'done') bike.setLevel(ride.block.level);
}

export function startRide(workout) {
  begin(new Ride(structuredClone(workout), Date.now()));
  log(`Ride: ${workout.name}`);
  navigator.storage?.persist?.().catch(() => {});
}

export function resumeDraft(saved) {
  begin(Ride.restore(saved, Date.now()));
}

function begin(ride) {
  session.ride = ride;
  session.saveError = '';
  drafted = ride.samples.length;
  if (bike.level !== null) ride.onLevel(bike.level, Date.now());
  if (bike.reading) ride.onCadence(bike.reading.value, bike.reading.at);
  if (watch.reading) ride.onHeart(watch.reading.value, watch.reading.at);
  openSound();
  applyTarget();
  clearInterval(timer);
  timer = setInterval(tick, TICK_MS);
  updateWakeLock();
}

function tick() {
  const { ride } = session;
  const { index } = ride;
  ride.tick(Date.now());
  if (ride.index !== index) blockChanged();
  else if (ride.state === 'riding' && ride.left <= 3 && ride.left !== beeped) beep(660, 0.12);
  beeped = ride.state === 'riding' ? ride.left : 0;
  if (ride.state === 'done') finish();
  else if (ride.samples.length - drafted >= DRAFT_EVERY) saveDraft();
}

function blockChanged() {
  log(`Ride: block ${session.ride.index + 1}`);
  beep(990, 0.35);
  applyTarget();
}

function saveDraft() {
  drafted = session.ride.samples.length;
  store.saveDraft(session.ride).catch((e) => log(`Safety copy failed: ${e.message}`));
}

export function pauseOrResume() {
  const { ride } = session;
  if (ride.state === 'paused') ride.resume(Date.now());
  else {
    ride.pause();
    saveDraft();
  }
}

export function skipBlock() {
  session.ride.skip();
  if (session.ride.state === 'done') finish();
  else blockChanged();
}

export function nudge(change) {
  const level = bike.wanted ?? bike.level;
  if (level === null) return;
  session.ride.override = true;
  bike.setLevel(level + change);
}

export function setAuto(on) {
  session.ride.setAuto(on);
  applyTarget();
}

export async function finish() {
  clearInterval(timer);
  const { ride } = session;
  ride.end();
  if (!ride.samples.length) return discard();
  const { id, workout, startedAt, bestStreak, samples } = ride;
  session.saveError = '';
  try {
    await store.saveRide({ id, workout, startedAt, bestStreak, stats: rideStats(workout, samples) }, samples);
  } catch (e) {
    log(`Saving the ride failed: ${e.message}`);
    session.saveError = `Couldn't save this ride. ${e.message}`;
    return;
  }
  close(id);
}

export async function discard() {
  clearInterval(timer);
  await store.clearDraft().catch((e) => log(`Clearing the safety copy failed: ${e.message}`));
  close(null);
}

function close(id) {
  session.ride = null;
  updateWakeLock();
  session.onEnd(id);
}

// ---- Beeps for the last three seconds of a block ------------------------
let audio;
function openSound() {
  // Browsers only allow sound after a tap, and starting a ride is one.
  audio ??= window.AudioContext && new AudioContext();
  audio?.resume().catch(() => {});
}
function beep(pitch, length) {
  if (audio?.state !== 'running') return;
  const tone = audio.createOscillator();
  const volume = audio.createGain();
  tone.frequency.value = pitch;
  volume.gain.setValueAtTime(0.4, audio.currentTime);
  volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + length);
  tone.connect(volume).connect(audio.destination);
  tone.start();
  tone.stop(audio.currentTime + length);
}

// ---- Keep the screen on while riding or connected -----------------------
let wakeLock = null;
async function updateWakeLock() {
  const needed = session.ride || [bike, watch].some((d) => d.state !== 'idle' && d.state !== 'failed');
  if (!needed) {
    wakeLock?.release();
    wakeLock = null;
  } else if ((!wakeLock || wakeLock.released) && document.visibilityState === 'visible') {
    try {
      wakeLock = await navigator.wakeLock.request('screen');
    } catch {
      // The phone can refuse, for example in battery saver. The app still works.
    }
  }
}
document.addEventListener('visibilitychange', () => {
  updateWakeLock();
  if (document.visibilityState === 'hidden' && session.ride?.samples.length && session.ride.state !== 'done') saveDraft();
});
