// SPDX-License-Identifier: GPL-3.0-only
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { banks } from "../engines/performance/banks.mjs";
import { buildTar } from "./performance-tar.mjs";

const read = path => readFileSync(new URL("../engines/performance/" + path, import.meta.url));
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const json = data => Buffer.from(JSON.stringify(data, null, 2) + "\n");
const stateBytes = 256;
const version = "1.0.0";

function buildPack(bank) {
  const { parameters, presets, pages, groups } = bank;
  const engineId = "brk-" + bank.id;
  const moduleId = "design.myldy." + engineId;
  const displayName = "BRK " + bank.title;
  const spec = { moduleId, engineId, displayName, parameters };
  const identity = {
    moduleId, engineId, version, displayName,
    abiVersion: 0x00010000, stateSchemaVersion: 1, parameterSchemaVersion: 1,
    hostContract: { id: "brktrk-synth-gateway-v1", minVersion: 1, maxVersion: 1 },
  };
  const runtime = {
    directJs: "runtime/" + engineId + ".js", directWasm: "runtime/" + engineId + ".wasm",
    maxModuleInstances: 16, wasmInitialMemoryBytes: 4194304, memoryGrowth: false,
  };
  const descriptors = {
    parameters: "descriptors/parameters.json", ui: "descriptors/ui.json", presets: "presets/index.json",
  };
  const source = [
    '(() => { "use strict";', "const spec = " + JSON.stringify(spec) + ";",
    read("voice.js"), read(bank.id + ".js"), read("abi.js"), "})();\n",
  ].join("\n");
  const files = [
    [runtime.directJs, Buffer.from(source)],
    [runtime.directWasm, Buffer.from([0,97,115,109,1,0,0,0])],
    ["provenance/LICENSE.txt", read("../../LICENSE")],
    ...["ORIGINS.md", "ChooChoo-MIT.txt", "Strings-MIT.txt"].map(path => ["provenance/" + path, read(path)]),
    [descriptors.parameters, json({
      schema: "brk-engine-parameters-v1", engineId, parameterSchemaVersion: 1, parameters,
    })],
    [descriptors.ui, json({
      schema: "brk-engine-ui-v1", engineId, title: displayName, pages, groupLabels: groups,
    })],
    [descriptors.presets, json({
      schema: "brk-preset-index-v1", moduleId, engineId, stateSchemaVersion: 1, stateBytes,
      presetCount: presets.length, presets: presets.map(p => ({
        ...p, bank: "Factory", origin: "engine", readOnly: true, stateFile: p.id + ".state",
      })),
    })],
    ...presets.map(p => {
      const bytes = Buffer.alloc(stateBytes);
      parameters.forEach(({ abiId, id }, i) => {
        bytes.writeUInt16LE(abiId, i * 6);
        bytes.writeFloatLE(p.parameterSnapshot[id], i * 6 + 2);
      });
      return ["presets/" + p.id + ".state", bytes];
    }),
  ];
  const artifacts = files.map(([path, bytes]) => ({ path, size: bytes.length, sha256: sha(bytes) }));
  const contentSha256 = sha(artifacts.slice().sort((a,b) => a.path < b.path ? -1 : 1)
    .map(a => [a.path,a.size,a.sha256].join("\0") + "\n").join(""));
  const manifest = {
    schema: "brk-engine-package-v1", ...identity, contentSha256, stateBytes,
    runtime, descriptors, artifacts, parameters,
  };
  const tar = buildTar([["brk-package.json", json(manifest)], ...files]
    .map(([path, bytes]) => [engineId + "-" + version + "/" + path, bytes]));
  const bytes = gzipSync(tar, { level: 9, mtime: 0 });
  const path = "packages/" + moduleId + "/" + engineId + "/" + version + ".tar.gz";
  const entry = {
    ...identity, channel: "stable", status: "active", contentSha256,
    packageUrl: "./" + path, packageBytes: bytes.length, packageSha256: sha(bytes),
  };
  return { entry, bytes, path };
}

export function buildPerformancePacks() {
  return banks.map(buildPack);
}
