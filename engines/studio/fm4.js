// SPDX-License-Identifier: GPL-3.0-only
// Four sine operators. Routing goes from higher to lower operator numbers.
// Phase modulation runs at twice the host rate. Only operator 4 feeds back.
const multiples = spec.parameters.find(p => p.id === 'ratio1').values.map(Number);
class Operator {
  constructor(n, rate) {
    this.rate = rate;
    this.ratio = 'ratio' + n;
    this.fine = 'fine' + n;
    this.amp = 'amp' + n;
    this.fall = 'fall' + n;
    this.hold = 'hold' + n;
    this.reset();
  }
  reset() { this.phase = 0; this.transient = 1; }
  tune(hz, p) {
    const mult = multiples[enumAt(p[this.ratio], multiples.length)];
    const f = hz * mult * ratio((p[this.fine] - .5) * 100);
    this.inc = Math.min(.245, f / (this.rate * 2));
    // Taper operators near Nyquist instead of folding the partial back.
    this.level = p[this.amp] * clip((.49 - f / this.rate) / .12);
    this.steady = p[this.hold];
    this.loss = Math.exp(-500 / (ms(p[this.fall]) * this.rate));
  }
  read(pm) {
    const value = Math.sin(TAU * this.phase + pm);
    this.phase = wrap(this.phase + this.inc);
    this.transient *= this.loss;
    return value * this.level * (this.steady + (1 - this.steady) * this.transient);
  }
}
class Tone {
  constructor(rate) {
    this.rate = rate;
    this.ops = [1,2,3,4].map(n => new Operator(n, rate));
    this.filter = new Filter(rate);
    this.velocity = 1;
  }
  trigger() {
    for (const op of this.ops) op.reset();
    this.z = this.sub = this.last = 0;
    this.filter.reset();
  }
  update(hz, p) {
    for (let n=0; n<4; n++) this.ops[n].tune(hz, p);
    this.algo = enumAt(p.algo, 4);
    this.depth = (1.8 + 6 * p.index) * p.index * (1 - p.velocity * (1 - this.velocity))
      * Math.min(1, this.rate * .034 / hz);
    this.fb = p.feedback * 2.8;
    this.subInc = hz * .5 / this.rate;
    this.subLevel = p.sub;
    this.filter.tune(55 * 280 ** p.tone, .18);
  }
  network() {
    const op = this.ops, k = this.depth;
    const d = op[3].read(this.z * this.fb);
    this.z += .5 * (d - this.z);
    switch (this.algo) {
      case 0: return op[0].read(k * op[1].read(k * op[2].read(k * d)));
      case 1: return .76 * (op[0].read(k * op[1].read(0)) + op[2].read(k * d));
      case 2: return op[0].read(k * (op[1].read(0) + op[2].read(0) + d));
      default: return op[0].read(k * (op[1].read(k * d) + op[2].read(k * d)));
    }
  }
  sample() {
    const a = this.network(), b = this.network();
    const signal = .25 * (this.last + 2 * a + b);
    this.last = b;
    this.sub = wrap(this.sub + this.subInc);
    return this.filter.pass(signal + Math.sin(TAU * this.sub) * this.subLevel);
  }
}
