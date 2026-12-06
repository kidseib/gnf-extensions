"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const index = require("../index-beta.7.json");

const sha256 = (file) =>
  crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

test("GNF Sync is active in the default index from the signed archive", () => {
  const defaultIndex = require("../index.json");
  const active = defaultIndex.plugins.find(
    (plugin) => plugin.id === "gg.gamesnotfound.sync",
  );
  assert.ok(active, "GNF Sync is missing from index.json");
  assert.equal(active.version, "1.0.0");
  assert.equal(active.sdkVersion, 4);
  assert.equal(active.publisherKeyId, "gg.gamesnotfound.extensions.2026");
  assert.equal(sha256(path.join(__dirname, "..", "plugins", path.basename(active.downloadUrl))), active.sha256);
});

test("every staged entry has the official key, a unique id and a matching hash", () => {
  const ids = new Set();
  for (const plugin of index.plugins) {
    assert.equal(plugin.publisherKeyId, "gg.gamesnotfound.extensions.2026");
    assert.equal(plugin.minHydraVersion, "1.0.0-beta.7");
    assert.equal(ids.has(plugin.id), false, `duplicate ${plugin.id}`);
    ids.add(plugin.id);

    const filename = plugin.downloadUrl.split("/").pop();
    const packagePath = path.join(__dirname, "..", "staging-beta7", filename);
    assert.equal(sha256(packagePath), plugin.sha256, plugin.id);

    const archive = fs.readFileSync(packagePath);
    assert.ok(
      archive.length > 0 && archive.subarray(0, 2).toString() === "PK",
      `${plugin.id} is not a zip-compatible .gnfplugin archive`,
    );
  }
});

test("the sync provider is the only SDK 4 staged package", () => {
  const sdk4 = index.plugins.filter((plugin) => plugin.sdkVersion === 4);
  assert.deepEqual(
    sdk4.map((plugin) => plugin.id),
    ["gg.gamesnotfound.sync"],
  );
  assert.ok(
    sdk4[0].permissions.includes("saves:manage") &&
      sdk4[0].permissions.includes("saves:hooks"),
  );
});

test("the superseded GOG package remains archived but is not indexed", () => {
  assert.equal(
    index.plugins.some((plugin) => plugin.id === "gg.gamesnotfound.gog"),
    false,
  );
  const archive = path.join(
    __dirname,
    "..",
    "staging-beta7",
    "gnf-gog-provider-0.2.0.gnfplugin",
  );
  assert.equal(
    sha256(archive),
    "efc750f62d4d23fc9c88adc4ed9cc5b46ac05ea0839e466a9587f28920d013eb",
  );
});
