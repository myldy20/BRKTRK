const assert = require("node:assert/strict");
const { changeRows, codes } = require("./phrase-tools.js");
const { ProjectStore } = require("./stores.js");
const fields = require("./field-schema.js");
const prepared = require("./prepared-entry-transaction.js");
const steps = require("./project-phrase-step.js");
const structure = require("./project-structure.js");

assert.equal(new Set(codes).size, 13);
const step = () => ({
  note: -1, instrument: -1, velocity: 78, condition: { probability: 57, every: 4, offset: 1 },
  fx: [{ command: 200, value: 23 }, { command: 0, value: 0 }, { command: 0, value: 0 }],
  parameterEvents: [],
});
const rows = Array.from({ length: 16 }, step);
rows[0].note = 60;
rows[0].parameterEvents.push({ instrumentId: 1, parameterId: 15, value: 48 });
rows[1].note = -2;
rows[2].instrument = 0;
rows[2].note = 127;
const snapshot = structuredClone(rows);
const rotated = changeRows(rows, "left");
assert.deepEqual(rotated.at(-1), rows[0]);
assert.deepEqual(changeRows(rotated, "right"), rows);
assert.throws(() => changeRows(rows, "up"), /LIMIT/);
assert.equal(changeRows(rows, "down")[1].note, -2);
const assigned = changeRows(rows, "assign", 0, 255);
assert.deepEqual(assigned.map(row => row.instrument).slice(0, 3), [255, -1, 0]);
assert.equal(changeRows(assigned, "clear")[0].instrument, 255);
const retrig = changeRows(rows, "repeat", 0);
assert.deepEqual(retrig[0].fx[1], { command: 5, value: 48 });
assert.deepEqual(changeRows(retrig, "repeat", 0), rows);
const full = changeRows(retrig, "cut", 0);
assert.deepEqual(full[0].fx[2], { command: 1, value: 3 });
full[0].fx[2].value = 10;
assert.throws(() => changeRows(full, "cut", 0), /ALL FX/);
assert.throws(() => changeRows(rows, "cut", 1), /SELECT/);
assert.deepEqual(rows, snapshot);

const model = {
  song: [Array(8).fill(-1)], chains: {}, phrases: { 0: rows },
  instrumentPool: { 255: { name: "TEST", engineRef: { engineId: "test", moduleId: "test.module", requestedVersion: "1.0.0" }, parameterSnapshot: {}, patchState: { schemaVersion: 1, encoding: "base64", data: null } } },
};
const reserved = fields.inboundReferenceIds({ model }, "instrument");
assert.equal(fields.firstMissingReference(model.instrumentPool, reserved), 2);
assert.equal(fields.entryInstrument(rows[0], 255, model.instrumentPool), -1);
assert.equal(fields.entryInstrument(rows[2], 255, model.instrumentPool), 0);
assert.equal(fields.entryInstrument(rows[3], 42, model.instrumentPool), -1);
assert.equal(prepared.create({ instrument: 255 }).after.instrument, 255);
const projectStore = new ProjectStore(model);
const domain = steps.install(projectStore);
const graph = structure.install(projectStore);
const edits = [];
projectStore.subscribe("project", change => edits.push(change));
const env = {
  projectStore, model, phrase: id => model.phrases[id],
  navigationEntry: { getPreparedEntry: () => ({ octave: 4 }), setPreparedValue() {} },
  state: { phrase: 0, instrument: 255, focus: { pane: "phrase", row: 3, col: 0 } },
};
const insert = fields.insert(env, fields.resolve("phrase", 0));
assert.equal(insert.after, 60);
assert.equal(insert.preview, true);
assert.equal(edits.length, 1);
assert.deepEqual(domain.read(0, 3), { ...step(), note: 60, instrument: 255 });
domain.setField(0, 3, "instrument", 0x92);
domain.writeStep(0, 3, { note: 61 });
assert.equal(domain.read(0, 3).instrument, 0x92);

model.song[0][0] = 0; // Dangling chain. Its ID cannot be reused.
model.chains[2] = [{ phrase: 1, transpose: 0 }]; // Dangling phrase.
const before = edits.length;
const link = graph.createTrackPhrase(0, 1);
assert.equal(edits.length, before + 1);
assert.equal(link.chainId, 1);
assert.equal(link.phraseId, 2);
assert.equal(model.chains[1][0].phrase, 2);
assert.equal(model.phrases[2].length, 16);
assert.equal(graph.createTrackPhrase(0, 1).mutated, false);
for (let id = 0; id < 256; id++) model.phrases[id] ??= [step()];
const saved = structuredClone(model);
assert.equal(graph.createTrackPhrase(0, 3).reason, "pool-full");
assert.deepEqual(model, saved);
console.log("Phrase tools, sparse note entry, field preservation and atomic track creation passed");

const { euclid, keyOffset, scales, chords } = require("./phrase-tools.js");
const editsOn = r => r.mask.map((mark, i) => mark === "hit" ? i : -1).filter(i => i >= 0);
const pattern = { period: 16, hits: 4, rotate: 0 };
const blank = Array.from({length: 16}, step);
assert.deepEqual(editsOn(euclid(blank, 42, 0, pattern)), [0,4,8,12]);
for (let period = 1; period <= 16; period++) {
  for (let hits = 1; hits <= period; hits++) {
    for (let rotate = 0; rotate < period; rotate++) {
      const marks = euclid(blank, 60, 0, { hits, period, rotate }).mask;
      const positions = marks.slice(0,period).flatMap((v,i) => v === "hit" ? [i] : []);
      assert.equal(positions.length, hits);
      assert.equal(marks[rotate], "hit");
      const gaps = positions.map((v,i) => (positions[i+1] ?? positions[0] + period) - v);
      assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 1);
      assert.ok(marks.every((m,i) => m === marks[i % period]));
    }
  }
}
const explicit = structuredClone(snapshot);
explicit[0].instrument = 0;
explicit[0].condition = { probability: 100, every: 1, offset: 0 };
explicit[1].instrument = 0;
const layered = euclid(explicit, 56, 255, { ...pattern, hits: 16 });
assert.deepEqual(layered.next.slice(0,3), explicit.slice(0,3));
assert.deepEqual(layered.next[3], { ...snapshot[3], note: 56, instrument: 255 });
assert.deepEqual(layered.mask.slice(0,3), ["skip","skip","skip"]);
const rewrite = euclid([explicit[0], ...snapshot.slice(1)], 60, 255, { ...pattern, replace: true, chord: "MIN7", order: "DOWN" });
assert.deepEqual(rewrite.next[0], explicit[0]); // automation
assert.deepEqual(rewrite.next[2], snapshot[2]); // foreign slot
assert.deepEqual(rewrite.next[1], { ...snapshot[1], note: -1 }); // explicitly cleared OFF
assert.deepEqual([4,8,12].map(i => rewrite.next[i].note), [70,67,63]);
assert.equal(snapshot[1].note, -2);
assert.throws(() => euclid(blank, 117, 0, { ...pattern, chord: "MIN9" }), /TOO HIGH/);
assert.throws(() => euclid(blank, 42, 0, { ...pattern, period: 0 }), /INVALID/);
assert.throws(() => euclid(blank, 42, -1, pattern), /INVALID/);
assert.equal(Object.keys(chords).length, 17);
const arp = euclid(blank, 48, 0, { ...pattern, chord: "MIN", order: "BOUNCE", hits: 8 });
assert.deepEqual(arp.next.filter(r => r.note >= 0).map(r => r.note), [48,51,55,51,48,51,55,51]);
assert.equal(Object.keys(scales).length, 16);
assert.equal(keyOffset(1, scales.MINOR, 0), null);
assert.equal(keyOffset(1, scales.CHROMATIC, 7), 1);
assert.deepEqual([0,2,4,5,7,9,11,12].map(i => keyOffset(i, scales.PHRYGIAN, 2)), [2,3,5,7,9,10,12,14]);
for (const scale of Object.values(scales)) {
  const keys = codes.map((_,i) => keyOffset(i, scale, 5)).filter(i => i !== null);
  assert.equal(keys.length, scale ? 8 : 13);
  assert.ok(keys.every((k,i) => !i || keys[i-1] < k));
}
console.log("Euclidean spacing, overlays, arpeggios and scale keyboard passed");

// Use the actual playback resolver, including conditional instrument changes.
// Inserting slot 0 before an inherited slot 1 must not change the old note.
const compiler = require("./event-plan-compiler.js");
const sounding = (rows, pass) => compiler.compileContexts({
  model: { phrases: { 0: rows } }, contexts: compiler.phraseContexts({ phraseId: 0 }),
  occurrenceIndex: pass, conditionSeed: 319,
});
const oneHit = { period: 16, hits: 1, rotate: 4 };
const inherited = Array.from({ length: 16 }, () => ({ ...step(), condition: undefined }));
inherited[0].instrument = 1;
inherited[5].note = 62;
inherited[6].note = -2;
const result = euclid(inherited, 55, 0, oneHit);
assert.equal(result.next[4].instrument, 0);
assert.equal(result.next[5].instrument, 1);
assert.equal(inherited[5].instrument, -1);
assert.equal(sounding(result.next, 1)[5].instrumentId, sounding(inherited, 1)[5].instrumentId);
assert.equal(sounding(result.next, 1)[6].instrumentId, 1);
assert.deepEqual(euclid(inherited, 55, 1, oneHit).next[5], inherited[5]);
assert.deepEqual(euclid(inherited, 55, 0, { ...oneHit, rotate: 8 }).next[5], inherited[5]);

const crossing = structuredClone(inherited);
crossing[0].instrument = -1;
crossing[10].instrument = 2;
const loop = euclid(crossing, 55, 0, { ...oneHit, rotate: 14 });
assert.equal(loop.mask[14], "skip");
assert.deepEqual(loop.next, crossing);
assert.equal(sounding(loop.next, 1)[5].instrumentId, 2);
const silent = structuredClone(crossing);
silent[10].instrument = -1;
assert.deepEqual(euclid(silent, 55, 0, oneHit).next, silent);

const conditional = structuredClone(inherited);
conditional[3].instrument = 2;
conditional[3].condition = { every: 2, offset: 1 };
const guarded = euclid(conditional, 55, 0, { ...oneHit, hits: 16, chord: "MIN" });
assert.equal(guarded.mask[4], "skip");
assert.equal(guarded.next[7].note, 55);
for (const pass of [1,2,3,4]) {
  assert.deepEqual(sounding(guarded.next, pass).slice(5,7), sounding(conditional, pass).slice(5,7));
}
assert.deepEqual(euclid(snapshot, 55, 0, oneHit).next, snapshot);
console.log("EUC preserves inherited notes and OFF through slot changes, conditions and loop wrap");
