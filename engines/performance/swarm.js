// SPDX-License-Identifier: GPL-3.0-only
// Superwave spacing and sub from Jangada eng_analog.c, adapted to JS.
// Copyright (C) 2026 Leo Kuroshita (@kurogedelic), Hügelton Instruments.
// The side channel is the difference of symmetric pairs. Mono retains the core.
class Tone {
  constructor(rate) {
    this.rate = rate;
    this.mid = new Filter(rate);
    this.stereo = new Filter(rate);
    this.phase = new Float64Array(7);
    this.step = new Float64Array(7);
  }
  trigger() {
    for (let i = 0; i < 7; i++) this.phase[i] = wrap(i * 0.618034);
    this.sub = this.side = 0;
    this.mid.reset();
    this.stereo.reset();
  }
  update(hz, p, env, time) {
    const freq = hz / this.rate;
    this.pairs = 1 + enumAt(p.stack, 3);
    this.step[0] = freq;
    const spread = (p.detune * p.detune * 50 + .15) / this.pairs;
    for (let i = 1; i <= this.pairs; i++) {
      const offset = spread * i + p.drift * 5 * Math.sin(TAU * (.13 + i * .11) * time + i);
      this.step[2*i - 1] = freq * ratio(offset);
      this.step[2*i] = freq * ratio(-offset);
    }
    this.shape = 2 + enumAt(p.shape, 2);
    this.mix = p.mix;
    this.width = p.width;
    this.norm = 1 / Math.sqrt(1 + 2 * this.pairs * p.mix ** 2);
    this.sublevel = p.sub;
    this.gain = 1 + p.drive * 4;
    const cutoff = 55 * 280 ** p.tone * 2 ** (p.contour * env * 3);
    const mode = enumAt(p.filter, 3);
    this.mid.tune(cutoff, p.res, mode);
    this.stereo.tune(cutoff, p.res, mode);
  }
  sample() {
    let mid = 0, side = 0;
    for (let i = 0; i <= 2 * this.pairs; i++) {
      const s = wave(this.shape, this.phase[i], this.step[i]);
      this.phase[i] = wrap(this.phase[i] + this.step[i]);
      mid += i ? s * this.mix : s;
      if (i) side += i % 2 ? s : -s;
    }
    this.sub = wrap(this.sub + this.step[0] * .5);
    this.side = this.stereo.pass(side * this.mix * this.norm) * this.width * .64;
    return Math.tanh(this.mid.pass(mid * this.norm + wave(3, this.sub, this.step[0] * .5)
      * this.sublevel) * this.gain);
  }
}
