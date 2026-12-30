// Keeps one Bluetooth device connected. Reconnects by itself after a dropout.
const CONNECT_TIMEOUT = 20000;
const RETRY_DELAYS = [1000, 3000, 6000, 10000, 15000];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Link {
  // setup(server, isCurrent) subscribes to the device. onState(state, detail) reports
  // 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'failed'.
  constructor({ setup, onState, log }) {
    Object.assign(this, { setup, onState, log });
    this.device = null;
    this.attempt = 0; // changes whenever an older attempt must stop
    this.onDrop = () => this.dropped();
  }

  async pick(options) {
    const device = await navigator.bluetooth.requestDevice(options);
    this.disconnect();
    this.device = device;
    device.addEventListener('gattserverdisconnected', this.onDrop);
    this.log(`Picked ${device.name || 'unnamed device'}`);
    await this.run('connecting', [0]);
  }

  async run(state, delays) {
    const id = ++this.attempt;
    const isCurrent = () => id === this.attempt;
    let error;
    for (const delay of delays) {
      this.onState(state);
      await sleep(delay);
      if (!isCurrent()) return;
      try {
        await this.open(isCurrent);
        if (!isCurrent()) return;
        this.live = true;
        this.onState('connected');
        return;
      } catch (e) {
        if (!isCurrent()) return;
        error = e;
        this.log(`Connect failed: ${e.message}`);
        this.device.gatt.disconnect();
      }
    }
    this.onState('failed', error.message);
  }

  async open(isCurrent) {
    const { gatt } = this.device;
    let timer;
    let expired = false;
    const work = (async () => {
      const server = await gatt.connect();
      // Chrome can finish a connect after we gave up on it. Let go so the bike is free again.
      if (expired) return gatt.disconnect();
      if (isCurrent()) await this.setup(server, () => isCurrent() && !expired);
    })();
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        expired = true;
        reject(new Error('No answer after 20 seconds'));
      }, CONNECT_TIMEOUT);
    });
    try {
      await Promise.race([work, timeout]);
    } finally {
      clearTimeout(timer);
      work.catch(() => {});
    }
  }

  dropped() {
    if (!this.live) return; // a failure while connecting is handled by run()
    this.live = false;
    this.log('Connection lost');
    this.run('reconnecting', RETRY_DELAYS);
  }

  retry() {
    return this.run('connecting', [0]);
  }

  disconnect() {
    this.attempt++;
    this.live = false;
    if (!this.device) return;
    this.device.removeEventListener('gattserverdisconnected', this.onDrop);
    this.device.gatt.disconnect();
    this.device = null;
    this.onState('idle');
  }
}
