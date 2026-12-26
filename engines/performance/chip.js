// SPDX-License-Identifier: GPL-3.0-only
// SLOOP / Felucca eng_lofi.c: held converter, stepped triangle, pulse
// compensation, pitched LFSR and quantisation. No wave ROM or MIDI data.
// Copyright (C) 2026 Leo Kuroshita (@kurogedelic), Hügelton Instruments.
const levels = [1, 7, 127, 32767];
class Tone {
  constructor(rate) { this.rate = rate; }
  trigger() {
    this.phase = this.count = this.held = this.lp = this.noiseClock = 0;
    this.noise = 0x5721;
  }
  update(hz, p, env, time) {
    const vibrato = 65 * p.vibrato * Math.sin(TAU * 6.1 * time);
    this.inc = Math.min(.46, hz / this.rate * ratio(vibrato - 2400 * p.sweep * Math.min(1, time * 3)));
    this.wave = enumAt(p.wave, 5);
    this.duty = .08 + .84 * p.duty;
    this.bits = levels[enumAt(p.bits, 4)];
    this.hold = 1 + Math.round(24 * p.hold * this.rate / 48000);
    this.k = 1 - Math.exp(-TAU * 260 * 70 ** p.tone / this.rate);
    this.grit = 1 + p.grit * 4;
  }
  sample() {
    const x = this.phase;
    this.phase = wrap(x + this.inc);
    this.noiseClock += this.inc * 16;
    while (this.noiseClock >= 1) {
      this.noiseClock--;
      this.noise = (this.noise >> 1) | (((this.noise ^ (this.noise >> 1)) & 1) << 14);
    }
    if (--this.count <= 0) {
      this.count = this.hold;
      let raw;
      switch (this.wave) {
        case 0: raw = (x < this.duty ? 2 : 0) - 2 * this.duty; break;
        case 1: {
          const n = Math.floor(x * 32);
          raw = (n < 16 ? 15 - n : n - 16) / 7.5 - 1;
          break;
        }
        case 2: raw = x * 2 - 1; break;
        case 3: raw = this.noise & 1 ? 1 : -1; break;
        default: {
          const q = Math.floor(x * 32) / 32;
          raw = Math.sin(TAU * q + this.duty * 3.5 * Math.sin(TAU * q * 3));
        }
      }
      this.held = this.bits === 1 ? (raw >= 0 ? 1 : -1) : Math.round(raw * this.bits) / this.bits;
    }
    this.lp += (this.held - this.lp) * this.k;
    return .88 * Math.tanh(this.grit * this.lp);
  }
}
