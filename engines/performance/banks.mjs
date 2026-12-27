// SPDX-License-Identifier: GPL-3.0-only
// New BRKTRK patches. Values use 0..1 except named selectors.
// A fresh instrument starts with its own init patch, distinct from the bank.
const control = (id, label, value, extra = {}) => ({ id, label, value, ...extra });
const menu = (id, label, value, values) => control(id, label, value, { values });
const time = (id, value) => control(id, id.toUpperCase(), value, {
  unit: "ms", plainRange: [1, 4000], plainCurve: "exponential",
  plainScales: [{ atLeast: 1000, divide: 1000, decimals: 2, unit: "s" }, { decimals: 1, unit: "ms" }],
});
const tone = control("tone", "CUTOFF", .57, { unit: "Hz", plainRange: [55, 15400], plainCurve: "exponential" });
const shapes = ["SIN", "TRI", "SAW", "PULSE"];
const pd = ["SAW", "SQUARE", "PULSE", "DUAL", "SAW-P", "RES-S", "RES-T", "RES-Z"];
const octave = ["-2", "-1", "0", "+1", "+2"];
const groups = { OSC: "Voice", ENV: "Envelope", OUT: "Output" };

function bank(id, title, controls, env, patches) {
  const [a, d, s, r, oct, gain] = env;
  const sources = {
    OSC: controls,
    ENV: [time("attack", a), time("decay", d), control("sustain", "SUSTAIN", s), time("release", r)],
    OUT: [menu("octave", "OCTAVE", oct, octave), control("level", "LEVEL", gain),
      control("pan", "PAN", .5, { unit: "%", plainRange: [-100, 100] })],
  };
  const parameters = [];
  const normalize = (p, v) => {
    if (p.values) v = p.values.indexOf(v) / (p.values.length - 1);
    if (!Number.isFinite(v) || v < 0 || v > 1) throw Error(id + " invalid value for " + p.id);
    return v;
  };
  for (const [group, list] of Object.entries(sources)) {
    for (const { value, ...p } of list) {
      if (parameters.some(x => x.id === p.id)) throw Error("Duplicate ID " + p.id);
      parameters.push({ group, ...(!p.values && !p.plainRange
          ? { unit: "%", plainRange: [0,100], plainScales: [{ decimals: 0, unit: "%" }] }
          : { unit: "curve" }), ...p,
        abiId: parameters.length + 1, defaultNormalized: normalize(p, value) });
    }
  }
  const presets = patches.map(([name, overrides = {}]) => {
    for (const key of Object.keys(overrides)) {
      if (!parameters.some(x => x.id === key)) throw Error("Unknown override " + key);
    }
    const parameterSnapshot = Object.fromEntries(parameters.map(p =>
      [p.id, Object.hasOwn(overrides, p.id) ? normalize(p, overrides[p.id]) : p.defaultNormalized]));
    return { name, id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), parameterSnapshot };
  });
  const pages = Object.entries(sources).map(([key, params]) => ({
    id: key.toLowerCase(), label: key, controls: params.map(p => p.id),
  }));
  pages.push({ id: "all", label: "ALL", mode: "all" });
  return { id, title, parameters, presets, pages, groups };
}

export const banks = [
  bank("bass", "808", [
    menu("shape", "BODY", "SIN", shapes), control("sub", "SUB", .34),
    control("drive", "DRIVE", .41), control("punch", "PUNCH", .37), tone,
    menu("subwave", "SUB WAVE", "TRI", shapes), control("glide", "GLIDE", .17),
    control("drop", "DROP TIME", .31), control("res", "RESONANCE", .1),
  ], [.02,.79,.3,.48,"-1",.72], [
    ["Underpass", { punch: .67, sub: .7, drive: .65, tone: .42, decay: .88 }],
    ["Dry Sub", { sub: .12, drive: .02, punch: .02, tone: .31, sustain: .81 }],
    ["Rusted Cone", { shape: "TRI", subwave: "PULSE", sub: .65, drive: .87, tone: .63, glide: .32 }],
    ["Short Knock", { punch: .92, drop: .6, decay: .64, sustain: 0, drive: .7, sub: .08, release: .27 }],
    ["Loose Cable", { shape: "SAW", tone: .29, res: .7, subwave: "SIN", punch: .1, glide: .62 }],
    ["Folded Square", { shape: "PULSE", sub: .82, tone: .43, res: .42, drive: .27, decay: .51, sustain: .11 }],
    ["Floor Slide", { glide: .58, punch: .06, sub: .44, drive: .26, release: .68, sustain: .78 }],
    ["Deep Impact", { octave: "-2", punch: 1, sub: .18, drop: .79, drive: .62, sustain: 0, decay: .91 }],
  ]),
  bank("swarm", "SWARM", [
    control("detune", "SPREAD", .57), control("mix", "UNISON", .73),
    { ...tone, value: .34 }, control("sub", "SUB", .48), control("drive", "DRIVE", .51),
    menu("stack", "VOICES", "5", ["3","5","7"]), menu("shape", "WAVE", "SAW", ["SAW","PULSE"]),
    control("width", "WIDTH", .69), control("drift", "DRIFT", .24),
    menu("filter", "FILTER", "LP", ["LP","BP","HP"]), control("res", "RESONANCE", .27),
    control("contour", "ENV → FREQ", .45),
  ], [.09,.67,.76,.51,"-1",.68], [
    ["Night Freight", { stack: "7", width: .96, tone: .28, contour: .79, sub: .53 }],
    ["Reese", { stack: "3", detune: .46, mix: .98, drive: .83, tone: .29, sub: .66, width: .29, contour: .08, sustain: .95 }],
    ["Cold Front", { stack: "7", detune: .81, width: .99, octave: "0", sub: .08, tone: .59, attack: .73, release: .86, drive: .06 }],
    ["Bent Lead", { shape: "PULSE", stack: "3", detune: .29, octave: "0", tone: .58, res: .48, sub: .2 }],
    ["High Voltage", { filter: "HP", tone: .26, detune: .73, stack: "7", drive: .4, octave: "0", sustain: .63, level: .61 }],
    ["Tunnel", { filter: "BP", res: .72, tone: .31, contour: .91, stack: "3", decay: .74, sustain: .03, drive: .17 }],
    ["Siren Stack", { detune: .92, drift: .76, shape: "PULSE", stack: "7", width: .89, sub: .12, octave: "+1", drive: .1 }],
    ["Blunt Saw", { stack: "3", mix: .37, sub: .76, tone: .23, decay: .63, sustain: 0, contour: .85, release: .33 }],
  ]),
  bank("phase", "PHASE", [
    menu("shape", "WAVE", "SAW", pd), control("bend", "BEND", .46),
    control("contour", "ENV → BEND", .74, { unit: "%", plainRange: [-100,100] }),
    control("detune", "DETUNE", .21, { unit: "ct", plainRange: [0,60] }), control("ring", "RING", .08),
    menu("alt", "ALT WAVE", "OFF", ["OFF",...pd]), control("line", "2ND LINE", .82), control("sub", "SUB", .26),
  ], [.07,.67,.39,.51,"0",.79], [
    ["Switchblade", { alt: "PULSE", bend: .64, contour: .49, ring: .31 }],
    ["Chrome Bell", { shape: "RES-T", alt: "SQUARE", ring: .7, bend: .58, line: .94, sub: .09, sustain: 0, decay: .86, release: .8 }],
    ["Oil Drum", { shape: "RES-Z", alt: "DUAL", ring: .53, detune: .67, contour: .9, bend: .1, release: .34, sustain: .08 }],
    ["Wire Teeth", { shape: "SAW-P", ring: .18, bend: .95, contour: .3, sub: .65, octave: "-1", sustain: .84 }],
    ["Blue Static", { shape: "RES-S", detune: .63, bend: .34, ring: .25, attack: .61, sustain: .8, release: .81 }],
    ["Sideband", { shape: "DUAL", alt: "RES-T", ring: .88, bend: .82, detune: .55, sub: .07, line: .51 }],
    ["Carbon", { shape: "SQUARE", alt: "PULSE", line: .15, bend: .23, contour: .98, octave: "-1", decay: .53, sustain: .1 }],
    ["Pins", { shape: "PULSE", detune: .13, sub: .04, bend: .6, decay: .61, sustain: .02, release: .43, octave: "+1" }],
  ]),

  bank("vox", "VOX", [
    control("vowel", "A E I O U", .04), control("target", "END VOWEL", .77),
    control("talk", "MORPH TIME", .53), control("buzz", "BUZZ", .57),
    control("breath", "BREATH", .18), control("focus", "FOCUS", .51),
    control("shift", "FORMANTS", .5, { unit: "st", plainRange: [-10,10] }), control("vibrato", "VIBRATO", .25),
  ], [.24,.63,.72,.61,"-1",.68], [
    ["Radio Mouth", { target: .42, talk: .4, shift: .6, buzz: .78, focus: .63 }],
    ["Throat", { vowel: .85, talk: 0, shift: .25, buzz: .95, breath: .09, vibrato: .03, sustain: .98 }],
    ["Clear A", { vowel: 0, talk: 0, breath: .02, octave: "0", shift: .58, focus: .72 }],
    ["Rust Choir", { vowel: .99, target: .24, talk: .94, buzz: .34, breath: .36, attack: .66, release: .83, vibrato: .61 }],
    ["Glass I", { vowel: .5, target: .37, buzz: .2, shift: .67, attack: .53, octave: "0", vibrato: .35 }],
    ["Whisper", { vowel: .2, target: .88, breath: .97, shift: .69, focus: .28, talk: .74, level: .56 }],
    ["Bark", { target: .99, talk: .18, buzz: .99, decay: .63, attack: .09, sustain: .05, shift: .38 }],
    ["Answer", { vowel: .75, target: .01, talk: .57, breath: .06, shift: .57, buzz: .73, octave: "0" }],
  ]),
  bank("chip", "CHIP", [
    menu("wave", "WAVE", "PULSE", ["PULSE","STEP","SAW","NOISE","TABLE"]),
    menu("bits", "DEPTH", "8 BIT", ["1 BIT","4 BIT","8 BIT","16 BIT"]),
    control("duty", "DUTY / PM", .25), control("hold", "HOLD", .15),
    control("tone", "CUTOFF", .79, { unit: "Hz", plainRange: [260,18200], plainCurve: "exponential" }),
    control("grit", "GRIT", .17), control("sweep", "DIVE", 0), control("vibrato", "VIBRATO", .16),
  ], [.02,.61,.65,.31,"0",.61], [
    ["Pocket Lead", { duty: .11, hold: .26, tone: .58, vibrato: .29 }],
    ["Arcade Sub", { wave: "STEP", octave: "-1", bits: "4 BIT", hold: .08, tone: .45, grit: .31, vibrato: 0, sustain: .91 }],
    ["Laser", { sweep: .94, duty: .09, bits: "1 BIT", octave: "+1", decay: .69, sustain: 0, vibrato: 0 }],
    ["Torn Tape", { wave: "SAW", hold: .81, bits: "4 BIT", grit: .63, vibrato: .55, tone: .67 }],
    ["Scrap Hat", { wave: "NOISE", bits: "1 BIT", hold: .03, tone: .99, sweep: .23, octave: "+2", decay: .52, sustain: 0, level: .46 }],
    ["Glass Cursor", { wave: "TABLE", duty: .48, bits: "16 BIT", hold: .03, vibrato: .03, sustain: .2, decay: .81, release: .69 }],
    ["Heat Sink", { wave: "TABLE", duty: .91, bits: "4 BIT", octave: "-1", grit: .84, tone: .57, hold: .67 }],
    ["One Bit", { wave: "STEP", bits: "1 BIT", hold: .41, vibrato: .24, tone: .63, attack: .32, release: .51 }],
  ]),
  bank("wire", "WIRE", [
    control("ring", "RING", .76), control("tone", "BRIGHT", .66), control("drive", "DRIVE", .31),
    control("pick", "PLUCK AT", .49), control("pickup", "PICKUP", .73), control("hard", "HARDNESS", .61),
    control("bend", "BEND", .21),
  ], [.01,.84,.89,.66,"0",.77], [
    ["Steel String", { ring: .9, drive: .19, tone: .92, pick: .38, bend: .07 }],
    ["Palm Mute", { ring: .41, drive: .62, tone: .41, hard: .73, octave: "-1", release: .33, bend: .55 }],
    ["Bridge Pickup", { ring: .94, pick: .17, pickup: .12, drive: .53, tone: .92, hard: .88 }],
    ["Loose Bass", { octave: "-2", pick: .71, hard: .27, pickup: .51, tone: .26, drive: .45, bend: .85, ring: .92 }],
    ["Music Box", { ring: .99, octave: "+1", pick: .91, pickup: .81, drive: .14, tone: .94, release: .87, bend: .02 }],
    ["Nylon", { ring: .82, pick: .68, pickup: .67, drive: .18, hard: .26, tone: .28, bend: 0 }],
    ["Feedback", { drive: .94, hard: .84, pick: .33, ring: 1, tone: .63, octave: "-1", level: .49, release: .82 }],
    ["Wood Hit", { ring: .22, hard: .92, drive: .64, tone: .3, pick: .82, bend: 1, decay: .58, sustain: 0 }],
  ]),
];

// Also used to describe Studio-only polyphonic instruments. They do not
// enter the fixed-size Classic ABI or the published Classic package list.
export {bank, control, menu, time, tone};
