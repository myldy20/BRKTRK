// Public tests used to replace web/engines and remove every locked release
// from a developer's working tree. Build dev fixtures in a private temp root.
const { execFileSync } = require("node:child_process");
const { cpSync, mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

module.exports = function fixtureEngineStore() {
  const root = mkdtempSync(join(tmpdir(), "brktrk-dev-store-"));
  process.once("exit", () => rmSync(root, { recursive: true, force: true }));
  for (const name of ["engines/brk-dev-poly", "engines/brk-dev-fm", "LICENSE", "NOTICE.md"]) {
    cpSync(join(__dirname, "..", name), join(root, name), { recursive: true });
  }
  execFileSync(process.execPath, [join(__dirname, "build-dev-engine-store.mjs")], { cwd: root, stdio: "pipe" });
  return join(root, "web/engines");
};
