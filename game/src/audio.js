// Skyward Lanterns — all sound is synthesised live with WebAudio:
// a puttering radial engine, wind over the wings, lantern chimes and
// a soft string pad for the menus. No audio files, no network.

export class FlightAudio {
  constructor() {
    this.ctx = null; this.engine = null; this.wind = null; this.muted = false;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = 0.8;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a low-pass, amplitude-chopped by a
    // low oscillator so it putters like a small radial at idle.
    const engGain = ctx.createGain(); engGain.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    this.oscA = ctx.createOscillator(); this.oscA.type = 'sawtooth'; this.oscA.frequency.value = 55;
    this.oscB = ctx.createOscillator(); this.oscB.type = 'square'; this.oscB.frequency.value = 27.5;
    const chop = ctx.createOscillator(); chop.frequency.value = 13;
    const chopGain = ctx.createGain(); chopGain.gain.value = 0.35;
    const chopMix = ctx.createGain(); chopMix.gain.value = 0.65;
    chop.connect(chopGain); chopGain.connect(chopMix.gain);
    this.oscA.connect(lp); this.oscB.connect(lp); lp.connect(chopMix);
    chopMix.connect(engGain); engGain.connect(this.master);
    this.oscA.start(); this.oscB.start(); chop.start();
    this.engine = engGain; this.chop = chop; this.lp = lp;

    // Wind: filtered noise whose gain follows airspeed.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; data[i] = last * 3.2; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
    this.wind = ctx.createGain(); this.wind.gain.value = 0;
    src.connect(bp); bp.connect(this.wind); this.wind.connect(this.master);
    src.start(); this.windFilter = bp;
  }

  setFlight(throttle, speed, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 0.25 + throttle * 0.75 : 0;
    this.engine.gain.setTargetAtTime(this.muted ? 0 : rpm * 0.16, t, 0.12);
    this.oscA.frequency.setTargetAtTime(48 + rpm * 95, t, 0.15);
    this.oscB.frequency.setTargetAtTime(24 + rpm * 47, t, 0.15);
    this.chop.frequency.setTargetAtTime(9 + rpm * 26, t, 0.15);
    this.lp.frequency.setTargetAtTime(320 + rpm * 900, t, 0.2);
    this.wind.gain.setTargetAtTime(this.muted ? 0 : Math.min(0.22, speed / 900), t, 0.25);
    this.windFilter.frequency.setTargetAtTime(480 + speed * 4.2, t, 0.3);
  }

  tone(freq, dur, type = 'sine', vol = 0.18, delay = 0, slide = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + dur + 0.05);
  }

  ringChime(combo = 1) {
    const base = 660 * Math.pow(1.059, Math.min(combo, 8));
    this.tone(base, 0.5, 'sine', 0.22);
    this.tone(base * 1.5, 0.65, 'sine', 0.16, 0.07);
    this.tone(base * 2, 0.8, 'triangle', 0.1, 0.14);
  }

  nearMiss() { this.tone(1180, 0.22, 'triangle', 0.12, 0, -500); }
  stallWarn() { this.tone(880, 0.16, 'square', 0.05); this.tone(880, 0.16, 'square', 0.05, 0.2); }
  thud() { this.tone(72, 0.5, 'sine', 0.4, 0, -38); this.tone(140, 0.3, 'triangle', 0.2, 0, -70); }
  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.7, 'triangle', 0.2, i * 0.13));
    this.tone(1319, 1.1, 'sine', 0.16, 0.55);
  }
  click() { this.tone(740, 0.08, 'triangle', 0.1); }
}
