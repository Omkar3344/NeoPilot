/*
 * Sound for NeoPilot, synthesized with the Web Audio API so there are no
 * audio files to ship.
 *
 * - A motor hum (four detuned "props" through a low-pass filter plus a bit of
 *   air noise) that spools up on take-off and rises in pitch with speed.
 * - One-shot effects: take-off, land, ring chime, crash, win and game over.
 *
 * Browsers only allow audio after the user interacts with the page, so the
 * engine starts on the first click or key press.
 */

const MUTE_KEY = 'neopilot.muted';

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.motor = null;
    this.muted = (() => {
      try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; }
    })();
    this.listeners = new Set();
    this.flight = { flying: false, speed: 0, climb: 0 };
  }

  /** Create the audio graph. Safe to call many times. */
  start() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.7;
      this.master.connect(this.ctx.destination);
      this.buildMotor();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  buildMotor() {
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    filter.Q.value = 0.7;
    filter.connect(out);
    out.connect(this.master);

    // Four props, slightly detuned against each other for a natural beat
    const oscs = [0, 7, -5, 12].map((detune) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 110;
      o.detune.value = detune;
      const g = ctx.createGain();
      g.gain.value = 0.11;
      o.connect(g).connect(filter);
      o.start();
      return o;
    });

    // Air / prop-wash noise
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer(2);
    noise.loop = true;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 1200;
    noiseFilter.Q.value = 0.6;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.18;
    noise.connect(noiseFilter).connect(noiseGain).connect(out);
    noise.start();

    this.motor = { out, filter, oscs, noiseFilter };
    this.updateMotor();
  }

  noiseBuffer(seconds) {
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  /** Feed the latest flight state; the hum follows it smoothly. */
  setFlight(flying, speed, climb) {
    this.flight = { flying, speed, climb };
    this.updateMotor();
  }

  updateMotor() {
    if (!this.ctx || !this.motor) return;
    const { flying, speed, climb } = this.flight;
    const t = this.ctx.currentTime;
    const load = Math.min(1, speed / 10 + Math.max(0, climb) / 6);
    const pitch = flying ? 105 + load * 95 : 60;
    const level = flying ? 0.22 + load * 0.12 : 0;
    // Spool up quickly, wind down slowly like real rotors
    const ramp = flying ? 0.35 : 1.2;
    this.motor.oscs.forEach((o) => o.frequency.setTargetAtTime(pitch, t, ramp));
    this.motor.filter.frequency.setTargetAtTime(700 + load * 1300, t, ramp);
    this.motor.noiseFilter.frequency.setTargetAtTime(900 + load * 1600, t, ramp);
    this.motor.out.gain.setTargetAtTime(level, t, ramp);
  }

  /** A short tone with an attack/decay envelope. */
  tone(freq, { type = 'sine', start = 0, duration = 0.25, volume = 0.3, slideTo = null } = {}) {
    const ctx = this.ctx;
    const t = ctx.currentTime + start;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + duration + 0.05);
  }

  /** A burst of filtered noise (impacts, whooshes). */
  burst({ start = 0, duration = 0.4, volume = 0.5, from = 2000, to = 200, type = 'lowpass' } = {}) {
    const ctx = this.ctx;
    const t = ctx.currentTime + start;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(duration + 0.1);
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
  }

  play(name) {
    if (!this.ctx || this.muted) return;
    switch (name) {
      case 'takeoff':
        this.burst({ duration: 0.9, volume: 0.25, from: 300, to: 2500, type: 'bandpass' });
        break;
      case 'land':
        this.burst({ duration: 0.8, volume: 0.22, from: 2200, to: 250, type: 'bandpass' });
        this.tone(90, { type: 'sine', start: 0.6, duration: 0.25, volume: 0.35 });
        break;
      case 'ring':
        this.tone(880, { type: 'triangle', duration: 0.18, volume: 0.22 });
        this.tone(1320, { type: 'triangle', start: 0.09, duration: 0.3, volume: 0.2 });
        break;
      case 'crash':
        this.burst({ duration: 0.5, volume: 0.7, from: 1800, to: 120 });
        this.tone(70, { type: 'sine', duration: 0.45, volume: 0.6, slideTo: 35 });
        break;
      case 'win':
        [523, 659, 784, 1047].forEach((f, i) =>
          this.tone(f, { type: 'triangle', start: i * 0.13, duration: 0.35, volume: 0.22 }));
        break;
      case 'over':
        [392, 330, 262].forEach((f, i) =>
          this.tone(f, { type: 'sawtooth', start: i * 0.22, duration: 0.4, volume: 0.12 }));
        break;
      case 'countdown':
        this.tone(660, { type: 'square', duration: 0.12, volume: 0.12 });
        break;
      case 'go':
        this.tone(990, { type: 'square', duration: 0.3, volume: 0.14 });
        break;
      default:
        break;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* storage unavailable */ }
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.7, this.ctx.currentTime, 0.05);
    }
    this.listeners.forEach((fn) => fn(muted));
  }

  onMuteChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

export const sound = new SoundEngine();

// Start audio on the first interaction (browser autoplay rules)
if (typeof window !== 'undefined') {
  const unlock = () => {
    sound.start();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
}
