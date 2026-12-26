// End-to-end Offline ABI check using the same package, state and event path
// as the Worklet. No generated store or development fixture is required.
const assert = require("node:assert/strict");
const { gunzipSync } = require("node:zlib");
const { createHash } = require("node:crypto");
const pins = require("../engines/performance/pins.json");
require("./engine-package-domain.js");
require("./engine-package-loader.js");
require("./engine-package-tar-domain.js");
require("./engine-preset-domain.js");
require("./brk-synth-abi-v1-worklet.js");
require("./brk-synth-runtime-lifetime-extension.js");

async function check() {
  const { buildPerformancePacks } = await import("../scripts/build-performance-engines.mjs");
  const packs = buildPerformancePacks();
  assert.deepEqual(packs.map(x => x.entry.engineId), ["bass","swarm","phase","vox","chip","wire"].map(x => "brk-" + x));
  const abi = globalThis.BRKTRKBrkSynthAbiV1Runtime;
  const hashes = new Set();
  for (const { entry, bytes } of packs) {
    assert.equal(pins[`${entry.moduleId}/${entry.engineId}@${entry.version}:${entry.channel}`], entry.packageSha256);
    const { manifest, files } = BRKTRKEnginePackageTarDomain.parseTar(gunzipSync(bytes));
    const loaded = await BRKTRKEnginePackageLoader.createPackageLoader({
      readPackage: async () => ({ packageBytes: bytes, manifest, files }),
    }).load(entry);
    const library = BRKTRKEnginePresetDomain.createLibrary(loaded);
    assert.equal(library.presetCount, 8);
    assert.ok(library.presets.every(p => p.applicable));
    for (const notice of ["LICENSE.txt","ChooChoo-MIT.txt","Strings-MIT.txt","ORIGINS.md"]) {
      assert.ok(files["provenance/" + notice]?.length);
    }
    const decode = path => new TextDecoder().decode(files[path]);
    const pages = JSON.parse(decode(manifest.descriptors.ui)).pages;
    assert.deepEqual(pages.flatMap(p => p.controls || []), manifest.parameters.map(p => p.id));
    new Function(decode(manifest.runtime.directJs))();
    const module = await globalThis.Module({ wasmBinary: files[manifest.runtime.directWasm] });
    abi.registerModuleRuntime({ entry: loaded.entry, manifest: loaded.manifest, module });
    const factory = abi.createPerformerFactory(abi.recordFor(loaded.entry));
    for (let i = 0; i < 200; i++) {
      const scratch = factory({ track: 1, instrumentId: 1, sampleRate: 48000 });
      scratch.destroy();
    }
    const presets = JSON.parse(decode(manifest.descriptors.presets)).presets;
    for (const sampleRate of [44100,48000,96000]) {
      const performer = factory({ track: 0, instrumentId: 0, sampleRate });
      const left = new Float32Array(256), right = new Float32Array(256);
      const block = () => {
        performer.process({ frameCount: left.length, left, right, accumulate: false });
        let peak = 0;
        for (let i = 0; i < left.length; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
        assert.ok(peak <= 1, entry.engineId + " non-finite / unbounded sample " + peak);
        return peak;
      };
      const event = (type, options = {}) => performer.handleEvent({ type, sampleOffset: 0, ...options });
      assert.equal(block(), 0);
      for (const p of presets) {
        const raw = Buffer.from(files["presets/" + p.stateFile]);
        assert.equal(raw.length, manifest.stateBytes);
        for (const [i, param] of manifest.parameters.entries()) {
          assert.equal(raw.readUInt16LE(i*6), param.abiId);
          assert.equal(raw.readFloatLE(i*6+2), Math.fround(p.parameterSnapshot[param.id]));
        }
        performer.reset();
        performer.applyState({ patchState: { schemaVersion: 1, encoding: "base64", data: raw.toString("base64") } });
        event("note-on", { pitch: 55, velocity: 113, sampleOffset: 13 });
        let peak = block();
        assert.ok(left.subarray(0,13).every(x => x === 0));
        const trace = createHash("sha256");
        let stereo = false;
        for (let n = 0; n < Math.ceil(sampleRate * .2 / left.length); n++) {
          peak = Math.max(peak, block());
          trace.update(left).update(right);
          if (!stereo && left.some((x,i) => x !== right[i])) stereo = true;
        }
        assert.ok(peak > .003, p.name + " too quiet " + peak);
        if (entry.engineId === "brk-swarm") assert.ok(stereo);
        const hash = trace.digest("hex");
        assert.ok(!hashes.has(hash), p.name + " duplicates another patch");
        hashes.add(hash);
        event("note-off");
        for (let n = 0; n < 2 + Math.ceil(.001 * 4000 ** p.parameterSnapshot.release * sampleRate / left.length); n++) block();
        assert.equal(block(), 0, p.name + " still playing after release");
      }
      performer.reset();
      event("parameter", { parameterId: "level", value: .72 });
      event("note-on", { pitch: 52, velocity: 127 });
      assert.ok(block() > 0);
      event("parameter", { parameterId: "level", value: 0, rampFrames: 384 });
      assert.ok(block() > 0);
      block();
      assert.equal(block(), 0);
      performer.reset();
      event("note-on", { pitch: 52, velocity: 127 });
      assert.equal(block(), 0, "a transport reset must retain the last level");
      for (const pitch of [0, 127, 60]) {
        for (const param of manifest.parameters) {
          event("parameter", { parameterId: param.id, value: pitch === 0 ? 0 : 1 });
        }
        event("note-on", { pitch, velocity: 127 });
        for (let n = 0; n < 22; n++) block();
      }
      performer.destroy();
    }
    console.log(entry.engineId + " loaded and rendered at 44.1, 48 and 96 kHz");
  }
  assert.equal(hashes.size, 144);
}
check().catch(error => { console.error(error); process.exitCode = 1; });
