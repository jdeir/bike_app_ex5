// The bike and the watch: live readings, connection state, and resistance control.
import * as echelon from './echelon.js';
import { parseHeartRate } from './heartrate.js';
import { Link } from './link.js';
import { log } from './log.js';

const POLL_MS = 2000;
const STALE_MS = 6000;
const CONFIRM_MS = 4000;

const bytesOf = (event) => {
  const v = event.target.value;
  return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
};

class Device {
  constructor(label, filters, service, setup) {
    this.label = label;
    this.request = { filters, optionalServices: [service] };
    this.service = service;
    this.state = 'idle'; // idle, connecting, connected, reconnecting, failed
    this.detail = '';
    this.reading = null; // { value, at }
    this.onState = () => {};
    this.onReading = () => {};
    this.link = new Link({
      setup,
      log: (t) => log(`${label}: ${t}`),
      onState: (state, detail = '') => {
        this.state = state;
        this.detail = detail;
        log(`${label}: ${state} ${detail}`);
        if (state !== 'connected') this.lost();
        this.onState();
      },
    });
  }

  get connected() { return this.state === 'connected'; }
  // The latest reading, or null once the device has gone quiet.
  get live() { return this.reading && Date.now() - this.reading.at <= STALE_MS ? this.reading.value : null; }

  lost() { this.reading = null; }
  read(value) {
    this.reading = { value, at: Date.now() };
    this.onReading(value, this.reading.at);
  }

  async pick(everything = false) {
    try {
      await this.link.pick(everything
        ? { acceptAllDevices: true, optionalServices: [this.service] }
        : this.request);
    } catch (e) {
      log(`${this.label}: picker closed (${e.name}: ${e.message})`);
      if (e.name === 'NotFoundError') return; // the list was closed without a choice
      this.state = 'failed';
      this.detail = e.message;
      this.onState();
    }
  }
  retry() { return this.link.device ? this.link.retry() : this.pick(); }
  disconnect() { this.link.disconnect(); }
}

export class Watch extends Device {
  constructor() {
    super('Watch', [{ services: ['heart_rate'] }], 'heart_rate', async (server) => {
      const service = await server.getPrimaryService('heart_rate');
      const c = await service.getCharacteristic('heart_rate_measurement');
      c.addEventListener('characteristicvaluechanged', (event) => {
        const bytes = bytesOf(event);
        log(`HR ${echelon.hex(bytes)}`);
        this.read(parseHeartRate(bytes));
      });
      await c.startNotifications();
    });
  }
}

export class Bike extends Device {
  constructor() {
    super(
      'Bike',
      [{ namePrefix: 'ECH' }, { services: [echelon.ADVERTISED_SERVICE] }],
      echelon.SERVICE,
      (server, isCurrent) => this.setup(server, isCurrent),
    );
    this.level = null; // the bike reports resistance only when it changes
    this.wanted = null; // level we asked for that the bike has not reported yet
    this.locked = false;
    this.note = '';
    this.onLevel = () => {};
    this.onKnob = () => {}; // the rider turned the knob
    this.queue = Promise.resolve();
    this.onMessage = (event) => this.receive(bytesOf(event));
  }

  lost() {
    super.lost();
    clearInterval(this.pollTimer);
    clearTimeout(this.confirmTimer);
    this.writeChar = null;
    this.level = null;
    this.wanted = null;
    this.note = '';
  }

  async setup(server, isCurrent) {
    this.locked = false;
    const service = await server.getPrimaryService(echelon.SERVICE);
    const target = await service.getCharacteristic(echelon.WRITE_CHAR);
    for (const id of echelon.NOTIFY_CHARS) {
      const c = await service.getCharacteristic(id);
      c.addEventListener('characteristicvaluechanged', this.onMessage);
      await c.startNotifications();
    }
    if (!isCurrent()) return;
    this.queue = Promise.resolve();
    this.writeChar = target;
    for (const f of echelon.INIT_FRAMES) await this.send(f, 'start-up');
    if (!isCurrent()) return;
    let counter = 1;
    clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => {
      this.send(echelon.pollFrame(counter)).catch((e) => log(`Poll failed: ${e.message}`));
      counter = counter === 255 ? 1 : counter + 1;
    }, POLL_MS);
  }

  // Bluetooth allows one operation at a time, so every write waits its turn.
  send(bytes, label) {
    const target = this.writeChar;
    const job = this.queue.then(async () => {
      if (!target || target !== this.writeChar) throw new Error('Bike is not connected');
      if (label) log(`>> ${echelon.hex(bytes)}  ${label}`);
      if (target.properties.write) await target.writeValueWithResponse(bytes);
      else await target.writeValueWithoutResponse(bytes);
    });
    this.queue = job.catch(() => {});
    return job;
  }

  receive(bytes) {
    log(`<< ${echelon.hex(bytes)}`);
    const msg = echelon.parse(bytes);
    if (msg.type === 'cadence') this.read(msg.rpm);
    else if (msg.type === 'locked') {
      this.locked = true;
      this.onState();
    } else if (msg.type === 'resistance') {
      // During a run of quick changes the bike also reports levels on the way to the last one.
      const turned = this.wanted === null && this.level !== null && msg.level !== this.level;
      if (msg.level === this.wanted) this.settle('');
      this.setKnown(msg.level);
      if (turned) this.onKnob(msg.level);
    }
  }

  setKnown(level) {
    this.level = level;
    this.onLevel(level, Date.now());
  }
  settle(note) {
    clearTimeout(this.confirmTimer);
    this.wanted = null;
    this.note = note;
  }

  setLevel(level) {
    if (!this.writeChar) return;
    level = echelon.clampResistance(level);
    if (level === (this.wanted ?? this.level)) return;
    this.wanted = level;
    this.push(true);
  }

  async push(mayRetry) {
    const level = this.wanted;
    clearTimeout(this.confirmTimer);
    this.note = '';
    try {
      await this.send(echelon.resistanceFrame(level), `set resistance ${level}`);
    } catch (e) {
      log(`Resistance write failed: ${e.message}`);
      if (this.wanted !== level) return;
      if (!mayRetry) return this.settle(`Couldn't set level ${level}. Try again.`);
    }
    if (this.wanted !== level) return; // confirmed already, or a newer level took over
    clearTimeout(this.confirmTimer);
    this.confirmTimer = setTimeout(() => {
      if (mayRetry) return this.push(false);
      // The bike says nothing when it was already at this level.
      log(`No confirmation for resistance ${level}`);
      this.settle(`The bike didn't confirm level ${level}.`);
      this.setKnown(level);
    }, CONFIRM_MS);
  }
}
