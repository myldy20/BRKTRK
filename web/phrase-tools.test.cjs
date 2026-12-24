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
