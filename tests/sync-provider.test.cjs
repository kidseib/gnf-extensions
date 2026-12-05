"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const manifest = require("../source/sync-provider/manifest.json");
const source = fs.readFileSync(
  path.join(__dirname, "../source/sync-provider/index.js"),
  "utf8",
);

const GAME = { shop: "custom", objectId: "game-1" };

function load({
  settings = {},
  gameSettings = {},
  overview = {},
  backups = [],
  createBackupError = null,
}) {
  let provider;
  const calls = [];
  const storedBackups = [...backups];
  let backupSequence = 0;

  vm.runInNewContext(source, {
    hydra: {
      registerSaveProvider: (registered) => {
        provider = registered;
      },
      settings: {
        get: async () => settings,
      },
      warn: () => {},
      saves: {
        overview: async (game) => {
          calls.push({ method: "overview", game: { ...game } });
          return { folderConfigured: true, gameRunning: false, ...overview };
        },
        createBackup: async (game, label, options) => {
          calls.push({
            method: "createBackup",
            game: { ...game },
            label,
            options: { ...options },
          });
          if (createBackupError) throw createBackupError;
          const backup = {
            id: `backup-${++backupSequence}`,
            createdAt: new Date(2026, 0, backupSequence).toISOString(),
          };
          storedBackups.push(backup);
          return backup;
        },
        restoreBackup: async (game, backupId) => {
          calls.push({ method: "restoreBackup", game: { ...game }, backupId });
          return { restored: true };
        },
        listBackups: async (game) => {
          calls.push({ method: "listBackups", game: { ...game } });
          return { backups: storedBackups.map((backup) => ({ ...backup })) };
        },
        deleteBackup: async (game, backupId) => {
          calls.push({ method: "deleteBackup", game: { ...game }, backupId });
          const index = storedBackups.findIndex(
            (backup) => backup.id === backupId,
          );
          if (index >= 0) storedBackups.splice(index, 1);
        },
        gameSettings: {
          get: async (game) => {
            calls.push({ method: "gameSettings.get", game: { ...game } });
            return gameSettings;
          },
        },
      },
    },
  });

  assert.ok(provider, "the plugin must register a save provider");
  return { provider, calls, storedBackups };
}

test("declares the SDK 4 save-provider contract", () => {
  assert.equal(manifest.sdkVersion, 4);
  assert.equal(manifest.id, "gg.gamesnotfound.sync");
  assert.deepEqual(manifest.permissions, [
    "saves:manage",
    "saves:hooks",
    "ui:settings-panel",
  ]);
  assert.deepEqual(manifest.saveProvider.hooks, [
    "pre-launch-pull",
    "post-exit-backup",
  ]);
  assert.ok(manifest.saveProvider.perGameSettings.length > 0);
});

test("stays disabled until the user enables it", async () => {
  const { provider, calls } = load({});
  const result = await provider.hooks["pre-launch-pull"](GAME);
  assert.equal(result.action, "disabled");
  assert.equal(
    calls.filter((call) => call.method === "restoreBackup").length,
    0,
  );
});

test("does not pull when pre-launch pull is off", async () => {
  const { provider, calls } = load({
    settings: { enabled: true },
    gameSettings: { enabled: true },
  });
  const result = await provider.hooks["pre-launch-pull"](GAME);
  assert.equal(result.action, "pull-disabled");
  assert.equal(
    calls.filter((call) => call.method === "restoreBackup").length,
    0,
  );
});

test("keeps local saves and reports a conflict under the ask policy", async () => {
  const { provider, calls } = load({
    settings: { enabled: true, pullBeforeLaunch: true },
    gameSettings: { enabled: true },
    overview: { newerBackup: { id: "remote-1" } },
  });
  const result = await provider.hooks["pre-launch-pull"](GAME);
  assert.equal(result.action, "conflict");
  assert.equal(result.backupId, "remote-1");
  assert.equal(
    calls.filter((call) => call.method === "restoreBackup").length,
    0,
  );
});

test("never pulls over local progress that is not in a snapshot", async () => {
  const { provider, calls } = load({
    settings: { enabled: true, pullBeforeLaunch: true, conflictPolicy: "pull" },
    gameSettings: { enabled: true },
    overview: { newerBackup: { id: "remote-1" }, localChangedSinceBackup: true },
  });
  const result = await provider.hooks["pre-launch-pull"](GAME);
  assert.equal(result.action, "local-changed");
  assert.equal(
    calls.filter((call) => call.method === "restoreBackup").length,
    0,
  );
});

test("backs up local saves before pulling a newer snapshot", async () => {
  const { provider, calls } = load({
    settings: { enabled: true, pullBeforeLaunch: true, conflictPolicy: "pull" },
    gameSettings: { enabled: true },
    overview: { newerBackup: { id: "remote-1" } },
  });
  const result = await provider.hooks["pre-launch-pull"](GAME);
  assert.equal(result.action, "pulled");
  const methods = calls.map((call) => call.method);
  assert.ok(methods.indexOf("createBackup") < methods.indexOf("restoreBackup"));
  const safety = calls.find((call) => call.method === "createBackup");
  assert.equal(safety.options.safety, true);
  const restore = calls.find((call) => call.method === "restoreBackup");
  assert.equal(restore.backupId, "remote-1");
});

test("pulls onto a machine that has no local saves yet", async () => {
  const { provider, calls } = load({
    settings: { enabled: true, pullBeforeLaunch: true, conflictPolicy: "pull" },
    gameSettings: { enabled: true },
    overview: { newerBackup: { id: "remote-1" } },
    createBackupError: new Error("save-sync/no-saves"),
  });
  const result = await provider.hooks["pre-launch-pull"](GAME);
  assert.equal(result.action, "pulled");
  const restore = calls.find((call) => call.method === "restoreBackup");
  assert.equal(restore.backupId, "remote-1");
});

test("backs up after exit and prunes old snapshots", async () => {
  const backups = [1, 2, 3, 4, 5].map((day) => ({
    id: `old-${day}`,
    createdAt: new Date(2025, 0, day).toISOString(),
    ...(day === 1 ? { safety: true } : {}),
  }));
  const { provider, calls } = load({
    settings: { enabled: true, snapshotsToKeep: "3" },
    gameSettings: { enabled: true },
    backups,
  });
  const result = await provider.hooks["post-exit-backup"](GAME);
  assert.equal(result.action, "backed-up");
  const backupsCreated = calls.filter(
    (call) => call.method === "createBackup",
  );
  assert.equal(backupsCreated.length, 1);
  assert.equal(backupsCreated[0].options.allowWhileRunning, true);
  const deleted = calls.filter((call) => call.method === "deleteBackup");
  assert.equal(deleted.length, 2);
  assert.ok(!deleted.some((call) => call.backupId === "old-1"));
});

test("skips the backup when automatic backup is off", async () => {
  const { provider, calls } = load({
    settings: { enabled: true, autoBackup: false },
    gameSettings: { enabled: true },
  });
  const result = await provider.hooks["post-exit-backup"](GAME);
  assert.equal(result.action, "backup-disabled");
  assert.equal(
    calls.filter((call) => call.method === "createBackup").length,
    0,
  );
});

test("a game stays opt-in until it is enabled per game", async () => {
  const { provider, calls } = load({ settings: { enabled: true } });
  const result = await provider.hooks["post-exit-backup"]({
    shop: "steam",
    objectId: "1",
  });
  assert.equal(result.action, "disabled");
  assert.equal(
    calls.filter((call) => call.method === "createBackup").length,
    0
  );
});

test("rejects an invalid game context", async () => {
  const { provider } = load({ settings: { enabled: true } });
  const result = await provider.hooks["post-exit-backup"]({ shop: "custom" });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "invalid-game");
});
