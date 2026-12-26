// SPDX-License-Identifier: GPL-3.0-only
// FM-1 PHYS string concept and comb excitation adapted from phys_dsp.c.
// Copyright (c) 2020 Electrosmith, Corp, Emilie Gillet. Felucca port 2026
// Leo Kuroshita (@kurogedelic), Hügelton Instruments. See Strings-MIT.txt.
// Fractional delay, bridge loss and pickup path are BRKTRK-specific.
class Tone {
  constructor(rate) {
    this.rate = rate;
    this.loop = new Float32Array(Math.ceil(rate / 8) + 4);
  }
  trigger(hz, p) {
    const length = Math.round(this.rate / hz);
    this.seed = 0x68357;
    this.position = this.bright = this.cab = this.age = this.prev = 0;
    this.period = length;
    this.pick = Math.max(1, Math.round(.49 * length * p.pick));
    this.seedB = this.seed;
    this.loop.fill(0);
  }
  update(hz, p, env, time) {
    // The one-zero damping filter contributes a fraction of one delay sample.
    this.loss = .48 - .45 * p.tone;
    const period = this.rate / hz;
    this.delay = Math.max(2, period / (1 + p.bend * .038 * Math.exp(-40 * time)) - this.loss);
    this.feedback = Math.exp(-6.91 / (hz * (.075 * 120 ** p.ring)));
    this.pickup = Math.max(1, period * (.04 + p.pickup * .43));
    this.hard = .08 + .91 * p.hard;
    this.drive = 1 + 15 * p.drive ** 2;
    this.cabK = 1 - Math.exp(-TAU * (950 + p.tone * 8900) / this.rate);
  }
  read(delay) {
    let index = this.position - delay;
    if (index < 0) index += this.loop.length;
    const i = Math.floor(index);
    return this.loop[i] + (this.loop[(i + 1) % this.loop.length] - this.loop[i]) * (index - i);
  }
  sample() {
    let pulse = 0;
    if (this.age < this.period) {
      this.seed = (Math.imul(1664525, this.seed) + 1013904223) | 0;
      pulse = this.seed / 2147483648;
    }
    if (this.age >= this.pick && this.age < this.pick + this.period) {
      this.seedB = (Math.imul(1664525, this.seedB) + 1013904223) | 0;
      pulse -= .78 * this.seedB / 2147483648;
    }
    this.age++;
    this.bright += (pulse - this.bright) * this.hard;
    const tap = this.read(this.delay);
    const bridge = tap + this.loss * (this.prev - tap);
    this.prev = tap;
    const next = this.bright + this.feedback * bridge;
    const output = next - .48 * this.read(this.pickup);
    this.loop[this.position] = next;
    if (++this.position === this.loop.length) this.position = 0;
    this.cab += (Math.tanh(output * this.drive) - this.cab) * this.cabK;
    return this.cab * 1.45;
  }
}
