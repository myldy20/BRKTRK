// SPDX-License-Identifier: GPL-3.0-only
// Floating-point adaptation of SLOOP / Felucca eng_phase.c (CrispyZebra).
// Copyright (C) 2026 Leo Kuroshita (@kurogedelic), Hügelton Instruments.
function bent(shape, phase, amount) {
  let position;
  if (shape >= 5) {
    const triangle = 1 - Math.abs(phase * 2 - 1);
    const window = shape === 5 ? 1 - phase : shape === 6 ? triangle : Math.min(1, 2 * triangle);
    return -Math.cos(TAU * phase * (1 + amount * 7 * 44000 / 65536)) * window;
  }
  if (shape === 1) {
    const half = phase < .5 ? 0 : .5;
    position = half + Math.min(.5, .5 * (phase - half) / (.5 - amount * .475));
  } else if (shape === 2) {
    position = Math.min(1, phase / (1 - .96875 * amount));
  } else if (shape === 3) {
    const split = 1 - .75 * amount;
    position = phase < split ? phase / split : (phase - split) / (1 - split);
  } else {
    const end = shape === 4 ? 1 - .5 * amount : 1;
    const peak = end * (.5 + (shape === 4 ? .45 : .5) * amount);
    position = phase < peak ? .5 * phase / peak :
      phase >= end ? 1 : .5 + .5 * (phase - peak) / (end - peak);
  }
  return -Math.cos(TAU * position);
}
class Tone {
  constructor(rate) { this.rate = rate; }
  trigger() { this.a = this.b = this.sub = 0; this.flipA = this.flipB = false; }
  update(hz, p, env) {
    this.inc = hz / this.rate;
    this.inc2 = this.inc * ratio(60 * p.detune);
    this.shape = enumAt(p.shape, 8);
    this.alt = enumAt(p.alt, 9) - 1;
    this.bend = clip(p.bend + env * (p.contour * 2 - 1)) * (56000 / 65536);
    this.ring = p.ring;
    this.sublevel = p.sub;
    this.line = p.line;
  }
  sample() {
    const first = bent(this.flipA && this.alt >= 0 ? this.alt : this.shape, this.a, this.bend);
    const second = bent(this.flipB && this.alt >= 0 ? this.alt : this.shape, this.b, this.bend);
    this.a += this.inc;
    this.b += this.inc2;
    if (this.a >= 1) { this.a--; this.flipA = !this.flipA; }
    if (this.b >= 1) { this.b--; this.flipB = !this.flipB; }
    this.sub = wrap(this.sub + .5 * this.inc);
    const mix = first + (second - first) * .5 * this.line;
    return (1 - this.ring) * mix + this.ring * first * second * 1.4
      + this.sublevel * Math.sin(TAU * this.sub);
  }
}
