// SPDX-License-Identifier: GPL-3.0-only
// Shared voice services. The Worklet contains only the selected engine.
const TAU = Math.PI * 2;
const clip = (value, lo = 0, hi = 1) => value < lo ? lo : value > hi ? hi : value;
const wrap = phase => phase - Math.floor(phase);
const ratio = cents => Math.pow(2, cents / 1200);
const ms = normalized => Math.pow(4000, normalized);
const enumAt = (value, count) => Math.round(value * (count - 1));

// Polynomial correction at the two edges of a discontinuous oscillator.
function edge(x, dx) {
  if (x < dx) return -((1 - x / dx) ** 2);
  if (x > 1 - dx) return ((x - 1) / dx + 1) ** 2;
  return 0;
}
function wave(shape, x, dx, duty = 0.5) {
  switch (shape) {
    case 0: return Math.sin(TAU * x);
    case 1: return 1 - 4 * Math.abs(x - 0.5);
    case 2: return 2 * x - 1 - edge(x, dx);
    default: return (x < duty ? 2 : 0) - 2 * duty + edge(x, dx) - edge(wrap(x - duty), dx);
  }
}

// Trapezoidal state variable filter. Limit the pole before Nyquist.
class Filter {
  constructor(rate) { this.rate = rate; this.reset(); }
  reset() { this.i1 = this.i2 = 0; }
  tune(hz, resonance, mode = 0) {
    const g = Math.tan(Math.PI * clip(hz / this.rate, 0.0001, 0.44));
    this.k = 2 - 1.89 * resonance;
    this.a = 1 / (1 + g * (g + this.k));
    this.b = g * this.a;
    this.c = g * this.b;
    this.mode = mode;
  }
  pass(input) {
    const v = input - this.i2;
    const bp = this.a * this.i1 + this.b * v;
    const lp = this.i2 + this.b * this.i1 + this.c * v;
    this.i1 = 2 * bp - this.i1;
    this.i2 = 2 * lp - this.i2;
    return this.mode === 0 ? lp : this.mode === 1 ? bp : input - this.k * bp - lp;
  }
}

class Voice {
  constructor(rate) {
    this.rate = rate;
    this.tone = new Tone(rate);
    this.length = spec.parameters.length;
    this.p = Object.create(null);
    this.targets = new Float64Array(this.length);
    this.left = new Uint32Array(this.length);
    this.mixLength = Math.max(1, Math.round(rate * 0.003));
    this.dcPole = Math.exp(-TAU * 9 / rate);
    for (let i = 0; i < this.length; i++) this.targets[i] = spec.parameters[i].defaultNormalized;
    this.reset();
  }

  // A transport reset releases notes and finishes pending ramps. Keep the
  // last patch, since the host can reuse a performer without a new snapshot.
  reset() {
    this.choke();
    this.moving = 0;
    for (let i = 0; i < this.length; i++) {
      const param = spec.parameters[i];
      this.p[param.id] = this.targets[i];
      this.left[i] = 0;
    }
  }

  setParam(id, value) {
    const index = id - 1;
    if (index < 0 || index >= this.length || !Number.isFinite(value)) return;
    const param = spec.parameters[index];
    const next = clip(value);
    if (this.stage && !param.values && this.p[param.id] !== next) {
      this.startRamp(id, this.p[param.id], next, this.mixLength);
      return;
    }
    if (this.stage && param.values && this.p[param.id] !== next) {
      this.fromL = this.lastL;
      this.fromR = this.lastR;
      this.blend = this.mixLength;
    }
    if (this.left[index]) this.moving--;
    this.left[index] = 0;
    this.targets[index] = this.p[param.id] = next;
    this.control = 0;
  }

  startRamp(id, start, end, frames) {
    const index = id - 1;
    if (index < 0 || index >= this.length || !Number.isFinite(start) || !Number.isFinite(end)) return;
    if (spec.parameters[index].values) return this.setParam(id, end);
    this.p[spec.parameters[index].id] = clip(start);
    if (!this.left[index]) this.moving++;
    this.targets[index] = clip(end);
    this.left[index] = Math.max(1, frames);
    this.control = 0;
  }

  advance() {
    for (let i = 0; i < this.length; i++) {
      if (!this.left[i]) continue;
      const key = spec.parameters[i].id;
      this.p[key] += (this.targets[i] - this.p[key]) / this.left[i];
      if (!--this.left[i]) {
        this.moving--;
        this.p[key] = this.targets[i];
        this.control = 0;
      }
    }
  }

  pitch() {
    const key = this.note + (enumAt(this.p.octave, 5) - 2) * 12;
    return clip(440 * Math.pow(2, (key - 69) / 12), 8.18, this.rate * 0.405);
  }

  noteOn(noteId, pitch, velocity, retrigger) {
    this.note = clip(pitch, 0, 127);
    this.velocity = clip(velocity);
    this.fromL = this.lastL;
    this.fromR = this.lastR;
    this.blend = this.stage ? this.mixLength : 0;
    this.age = this.control = this.dc = this.env = 0;
    this.tone.trigger(this.pitch(), this.p, !!this.stage, retrigger);
    this.stage = 1;
  }
  noteOff() {
    if (this.stage && this.stage !== 4) {
      this.releaseLevel = this.env;
      this.stage = 4;
      this.control = 0;
    }
  }
  choke() {
    this.lastL = this.lastR = this.stage = this.env = this.control = this.blend = 0;
  }
  refresh() {
    const p = this.p;
    this.attack = 1000 / (ms(p.attack) * this.rate);
    this.decay = 1000 / (ms(p.decay) * this.rate);
    this.release = 1000 / (ms(p.release) * this.rate);
    this.gainL = Math.cos(p.pan * Math.PI * .5);
    this.gainR = Math.sin(p.pan * Math.PI * .5);
    this.tone.update(this.pitch(), p, this.env, this.age / this.rate);
    this.control = 16;
  }
  render(frames, left, right, li, ri) {
    const p = this.p;
    for (let i = 0; i < frames; i++) {
      if (this.moving) this.advance();
      if (!this.stage) { left[li + i] = right[ri + i] = 0; continue; }
      if (!this.control) this.refresh();
      this.control--;
      if (this.stage === 1) {
        this.env += this.attack;
        if (this.env >= 1) { this.env = 1; this.stage = 2; }
      } else if (this.stage === 2) {
        this.env -= (1 - p.sustain) * this.decay;
        if (this.env <= p.sustain) { this.env = p.sustain; this.stage = 3; }
      } else if (this.stage === 3) {
        this.env = p.sustain;
      } else {
        this.env -= this.releaseLevel * this.release;
        if (this.env <= 0) { this.env = 0; this.stage = 0; }
      }
      const sample = this.tone.sample();
      this.dc += (1 - this.dcPole) * (sample - this.dc);
      const gain = this.velocity * p.level * this.env * 0.83;
      const side = this.tone.side || 0;
      let l = Math.tanh(sample - this.dc + side) * gain * this.gainL;
      let r = Math.tanh(sample - this.dc - side) * gain * this.gainR;
      if (this.blend) {
        const w = this.blend-- / this.mixLength;
        l += (this.fromL - l) * w;
        r += (this.fromR - r) * w;
      }
      left[li + i] = this.lastL = l;
      right[ri + i] = this.lastR = r;
      this.age++;
    }
  }
}
