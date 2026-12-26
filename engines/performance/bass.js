// SPDX-License-Identifier: GPL-3.0-only
// Adapted from ChooChooTracker bass808_voice.cpp (MIT, see ChooChoo-MIT.txt).
// Retain its sub octave, exponential cents glide and tanh compensation.
// Add a falling attack pitch, edge correction and a resonant low pass.
class Tone {
  constructor(rate) { this.rate = rate; this.filter = new Filter(rate); }
  trigger(hz, p, active) {
    if (!active || !p.glide) this.logHz = Math.log2(hz);
    this.phase = this.sub = 0;
    this.filter.reset();
  }
  update(hz, p, env, time) {
    const alpha = p.glide > 0 ? 1 - Math.exp(-1 / (this.rate * .005 * 210 ** p.glide)) : 1;
    this.logHz += (Math.log2(hz) - this.logHz) * (1 - (1 - alpha) ** 16);
    const sweep = 2 ** (3 * p.punch * Math.exp(-time / (.004 * 27 ** p.drop)));
    this.inc = Math.min(.44, 2 ** this.logHz * sweep / this.rate);
    this.shape = enumAt(p.shape, 4);
    this.subwave = enumAt(p.subwave, 4);
    this.sublevel = p.sub;
    this.drive = 1 + 5.5 * p.drive;
    this.norm = .95 / Math.tanh(this.drive);
    this.filter.tune(55 * 280 ** p.tone, p.res);
  }
  sample() {
    this.phase = wrap(this.phase + this.inc);
    this.sub = wrap(this.sub + this.inc * .5);
    const signal = wave(this.shape, this.phase, this.inc)
      + this.sublevel * wave(this.subwave, this.sub, this.inc * .5);
    return this.filter.pass(Math.tanh(signal * this.drive) * this.norm);
  }
}
