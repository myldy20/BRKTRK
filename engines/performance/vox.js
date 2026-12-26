// SPDX-License-Identifier: GPL-3.0-only
// SLOOP / Felucca eng_formant.c, floating-point four-pole-pair cascade.
// Copyright (C) 2026 Leo Kuroshita (@kurogedelic), Hügelton Instruments.
// Frequencies and bandwidths in Hz (Hillenbrand et al., 1995 and Klatt, 1980).
const formants = [[768,1333,2522],[580,1799,2605],[342,2322,3000],[497,910,2459],[378,997,2343]];
const widths = [[90,100,160],[70,100,170],[50,120,200],[70,80,150],[60,80,150]];
class Resonator {
  constructor() { this.clear(); }
  clear() { this.y1 = this.y2 = 0; }
  tune(f, bw, rate) {
    const radius = Math.exp(-Math.PI * clip(bw, 22, 1800) / rate);
    this.b = 2 * radius * Math.cos(TAU * Math.min(.43, f / rate));
    this.c = -radius * radius;
    this.a = 1 - this.b - this.c;
  }
  run(x) {
    const y = this.a * x + this.b * this.y1 + this.c * this.y2;
    this.y2 = this.y1;
    this.y1 = clip(y, -128, 128);
    return this.y1;
  }
}
class Tone {
  constructor(rate) {
    this.rate = rate;
    this.bank = Array.from({length: 4}, () => new Resonator());
  }
  trigger() {
    this.phase = this.lp = 0;
    this.seed = 0x2545f491;
    for (const filter of this.bank) filter.clear();
  }
  update(hz, p, env, time) {
    this.inc = hz * ratio(30 * p.vibrato * Math.sin(TAU * 5.3 * time)) / this.rate;
    const t = p.talk > 0 ? Math.min(1, time / (.022 * 80 ** p.talk)) : 0;
    const vowel = 4 * (p.vowel + (p.target - p.vowel) * t * (2 - t));
    const i = Math.min(3, Math.floor(vowel)), frac = vowel - i;
    const shift = ratio(2000 * (p.shift - .5)) * (hz / 261.63) ** (30 / 127);
    const band = shift * 2 ** (1 - p.focus * 2);
    for (let j = 0; j < 3; j++) {
      let f = (formants[i][j] * (1 - frac) + formants[i+1][j] * frac) * shift;
      let bw = (widths[i][j] * (1 - frac) + widths[i+1][j] * frac) * band;
      if (j === 0 && f < hz * 1.06) { bw *= hz * 1.06 / f; f = hz * 1.06; }
      this.bank[j].tune(f, bw, this.rate);
    }
    this.bank[3].tune(3300 * shift, 250 * band, this.rate);
    this.open = .90 - .55 * p.buzz;
    this.peak = .65 * this.open;
    this.tilt = .15 + .84 * p.buzz;
    this.breath = p.breath;
    this.gain = (.62 - .28 * p.focus) * (261.63 / hz) ** .2;
    this.edge = 1 + 4 * p.buzz;
  }
  sample() {
    const ph = this.phase;
    this.phase = wrap(ph + this.inc);
    let e = ph < this.peak ? .53846 * Math.sin(Math.PI * ph / this.peak)
      : ph < this.open ? -Math.sin(Math.PI * .5 * (ph - this.peak) / (this.open - this.peak)) : 0;
    e += edge(wrap(ph - this.open), this.inc) * .5;
    this.lp += (e - this.lp) * this.tilt;
    this.seed ^= this.seed << 13;
    this.seed ^= this.seed >>> 17;
    this.seed ^= this.seed << 5;
    let x = this.lp * (1 - this.breath ** 2)
      + this.seed / 2147483648 * this.breath * (ph < this.open ? 1 : .5);
    const last = this.bank[3].y1;
    for (let j = 0; j < 4; j++) x = this.bank[j].run(x);
    return (x + this.edge * (x - last)) * this.gain;
  }
}
