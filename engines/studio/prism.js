// SPDX-License-Identifier: GPL-3.0-only
// Four original harmonic families. Each has five aligned frames and seven
// octave bands. Tables are shared by all notes in this audio context.
const size = 1024;
function partial(family, frame, n) {
  if (n === 1) return 1;
  const peak = (at, width) => Math.exp(-(((n - at) / width) ** 2));
  switch (family) {
    case 0: return Math.exp(-(n-1) / (.4 + 2 * frame ** 2)) / n ** .8;
    case 1: return n % 2 ? Math.sin(n * (.25 + frame * .28)) / n ** .62 : 0;
    case 2: return .67 * peak(2 + frame * 2, 1.1) + .39 * peak(6 + frame * 4, 1.7);
    default: return Math.sin(Math.PI * n / (frame + 1.5)) * Math.cos(n * 1.9) / n ** .45;
  }
}
function buildTables() {
  const sine = Float32Array.from({length:size}, (_, i) => Math.sin(TAU * i / size));
  return Array.from({length:4}, (_, family) => Array.from({length:5}, (_, frame) => {
    const temp = new Float32Array(size + 1), levels = [];
    let power = 0;
    for (let n=1; n<=64; n++) {
      const amp = partial(family, frame, n);
      power += amp * amp;
      for (let j=0; j<size; j++) temp[j] += amp * sine[(n * j) & (size - 1)];
      if ((n & (n-1)) === 0) {
        const scale = 1 / Math.sqrt(power);
        levels.push(temp.map(v => v * scale));
      }
    }
    return levels;
  }));
}
const tables = buildTables();
function read(table, i, f) { return table[i] + f * (table[i+1] - table[i]); }
class Tone {
  constructor(rate) {
    this.rate = rate;
    this.l = new Filter(rate); this.r = new Filter(rate);
    this.bpm = 120;
    this.smooth = 1 - Math.exp(-1 / (.001 * rate));
  }
  trigger() {
    this.a = this.b = this.sub = this.lfo = this.since = 0;
    this.l.reset(); this.r.reset();
  }
  update(hz, p, env, time) {
    this.lfo = wrap(this.lfo + (time - this.since) * this.bpm / 60 * 4 / 2 ** enumAt(p.speed, 7));
    this.since = time;
    const target = clip(p.position + (p.contour * 2 - 1) * env + p.sweep * .5 * Math.sin(TAU * this.lfo));
    if (!time) this.pos = target;
    this.target = target;
    this.table = tables[enumAt(p.table, 4)];
    const spread = ratio(18 * p.detune);
    this.inc = hz / this.rate;
    this.incA = this.inc / spread;
    this.incB = this.inc * spread;
    // Fade in the next richer band only if its highest harmonic fits.
    const band = clip(Math.log2(.47 / this.incB) - 1, 0, 6);
    this.lo = Math.floor(band); this.hi = Math.min(6, this.lo + 1);
    this.mix = band - this.lo;
    this.subLevel = p.sub;
    this.width = p.width;
    this.gain = 1 + 6 * p.drive ** 2;
    this.norm = .97 / Math.tanh(this.gain);
    const cutoff = 55 * 280 ** p.tone;
    this.l.tune(cutoff, p.res); this.r.tune(cutoff, p.res);
  }
  scan(phase, a, b, f) {
    const x = phase * size, i = Math.floor(x), frac = x - i;
    const p = read(a[this.lo], i, frac), q = read(b[this.lo], i, frac);
    const low = p + f * (q - p);
    if (!this.mix) return low;
    const r = read(a[this.hi], i, frac), s = read(b[this.hi], i, frac);
    return low + this.mix * (r + f * (s - r) - low);
  }
  sample() {
    this.pos += (this.target - this.pos) * this.smooth;
    const x = this.pos * 4, i = Math.min(Math.floor(x), 3);
    const a = this.table[i], b = this.table[i+1];
    const left = this.scan(this.a, a, b, x-i), right = this.scan(this.b, a, b, x-i);
    this.a = wrap(this.a + this.incA); this.b = wrap(this.b + this.incB);
    this.sub = wrap(this.sub + this.inc * .5);
    const bass = this.subLevel * Math.sin(TAU * this.sub);
    const l = this.l.pass(Math.tanh(left * this.gain) * this.norm);
    const r = this.r.pass(Math.tanh(right * this.gain) * this.norm);
    this.side = (l - r) * this.width * .5;
    return .5 * (l + r) + bass;
  }
}
