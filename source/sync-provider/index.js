"use strict";

/**
 * GNF Sync save provider.
 *
 * The main process owns the snapshot engine; this plugin only owns policy.
 * Every filesystem operation goes through the capability-scoped hydra.saves
 * bridge, so the plugin never receives a path or a filesystem handle.
 */

const PROVIDER_ID = "gg.gamesnotfound.sync.provider";
const SAFETY_LABEL = "Before GNF Sync pull";
const AFTER_PLAY_LABEL = "After playing";

const DEFAULTS = {
  enabled: false,
  autoBackup: true,
  pullBeforeLaunch: false,
  conflictPolicy: "ask",
  snapshotsToKeep: "20",
};

const CONFLICT_POLICIES = new Set(["ask", "pull", "keep-local"]);

const gameContext = (context) => {
  if (!context || typeof context !== "object") return null;
  const { shop, objectId } = context;
  if (typeof shop !== "string" || typeof objectId !== "string") return null;
  if (objectId.length === 0 || objectId.length > 512) return null;
  return { shop, objectId };
};

const booleanValue = (value, fallback) =>
  typeof value === "boolean" ? value : fallback;

const policyValue = (value, fallback) =>
  CONFLICT_POLICIES.has(value) ? value : fallback;

const readGlobalSettings = async () => {
  try {
    const stored = await hydra.settings.get();
    return stored && typeof stored === "object" ? stored : {};
  } catch (error) {
    hydra.warn(`gnf-sync: settings read failed: ${String(error)}`);
    return {};
  }
};

const readGameSettings = async (game) => {
  try {
    const stored = await hydra.saves.gameSettings.get(game);
    return stored && typeof stored === "object" ? stored : {};
  } catch (error) {
    hydra.warn(`gnf-sync: game settings read failed: ${String(error)}`);
    return {};
  }
};

const resolvePolicy = (global, perGame) => ({
  enabled:
    booleanValue(global.enabled, DEFAULTS.enabled) &&
    booleanValue(perGame.enabled, false),
  autoBackup: booleanValue(global.autoBackup, DEFAULTS.autoBackup),
  pullBeforeLaunch:
    booleanValue(perGame.pullBeforeLaunch, false) ||
    booleanValue(global.pullBeforeLaunch, DEFAULTS.pullBeforeLaunch),
  conflictPolicy: policyValue(
    perGame.conflictPolicy,
    policyValue(global.conflictPolicy, DEFAULTS.conflictPolicy)
  ),
  snapshotsToKeep: Number.parseInt(
    String(global.snapshotsToKeep ?? DEFAULTS.snapshotsToKeep),
    10
  ),
});

const backupTimestamp = (backup) => {
  const value = backup && (backup.createdAt ?? backup.timestamp ?? backup.date);
  const parsed = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : 0;
};

/**
 * Keeps the newest snapshots and never deletes the one referenced as the
 * current safety copy. Deleting is best effort: a failure must not turn a
 * successful backup into an error.
 */
const pruneSnapshots = async (game, keep) => {
  if (!Number.isFinite(keep) || keep < 1) return 0;
  const listed = await hydra.saves.listBackups(game);
  const backups = Array.isArray(listed?.backups) ? listed.backups : [];
  if (backups.length <= keep) return 0;
  const newestFirst = [...backups].sort(
    (left, right) => backupTimestamp(right) - backupTimestamp(left)
  );
  // Safety copies made before a restore are the recovery path; never prune
  // them automatically.
  const prunable = newestFirst.filter((backup) => backup?.safety !== true);
  let deleted = 0;
  for (const backup of prunable.slice(keep)) {
    const id = backup && (backup.id ?? backup.backupId);
    if (typeof id !== "string" || id.length === 0) continue;
    try {
      await hydra.saves.deleteBackup(game, id);
      deleted += 1;
    } catch (error) {
      hydra.warn(`gnf-sync: could not prune ${id}: ${String(error)}`);
    }
  }
  return deleted;
};

const createSafetySnapshot = async (game) => {
  try {
    await hydra.saves.createBackup(game, SAFETY_LABEL, { safety: true });
  } catch (error) {
    // A fresh machine has nothing to preserve; the restore creates the saves.
    if (!String(error).includes("save-sync/no-saves")) throw error;
  }
};

const preLaunchPull = async (context) => {
  const game = gameContext(context);
  if (!game) return { ok: false, reason: "invalid-game" };

  const global = await readGlobalSettings();
  const perGame = await readGameSettings(game);
  const policy = resolvePolicy(global, perGame);

  if (!policy.enabled) return { ok: true, action: "disabled" };
  if (!policy.pullBeforeLaunch) return { ok: true, action: "pull-disabled" };

  const overview = await hydra.saves.overview(game);
  if (overview?.gameRunning) return { ok: true, action: "game-running" };
  if (!overview?.folderConfigured) {
    return { ok: true, action: "no-folder" };
  }

  const newer = overview.newerBackup;
  if (!newer || typeof newer.id !== "string") {
    return { ok: true, action: "up-to-date" };
  }

  if (overview.localChangedSinceBackup === true) {
    // Local progress is newer than the last snapshot. Never replace it
    // automatically, even when the policy says pull.
    if (policy.conflictPolicy === "keep-local") {
      await createSafetySnapshot(game);
    }
    return { ok: true, action: "local-changed", backupId: newer.id };
  }

  if (policy.conflictPolicy === "ask") {
    return { ok: true, action: "conflict", backupId: newer.id };
  }
  if (policy.conflictPolicy === "keep-local") {
    // Preserve the local state first, then let the game keep its saves. The
    // conflict stays visible in the save panel for a manual decision.
    await createSafetySnapshot(game);
    return { ok: true, action: "kept-local", backupId: newer.id };
  }

  await createSafetySnapshot(game);
  await hydra.saves.restoreBackup(game, newer.id);
  return { ok: true, action: "pulled", backupId: newer.id };
};

const postExitBackup = async (context) => {
  const game = gameContext(context);
  if (!game) return { ok: false, reason: "invalid-game" };

  const global = await readGlobalSettings();
  const perGame = await readGameSettings(game);
  const policy = resolvePolicy(global, perGame);

  if (!policy.enabled) return { ok: true, action: "disabled" };
  if (!policy.autoBackup) return { ok: true, action: "backup-disabled" };

  const overview = await hydra.saves.overview(game);
  if (!overview?.folderConfigured) {
    return { ok: true, action: "no-folder" };
  }

  const backup = await hydra.saves.createBackup(game, AFTER_PLAY_LABEL, {
    allowWhileRunning: true,
  });
  const pruned = await pruneSnapshots(game, policy.snapshotsToKeep).catch(
    () => 0
  );
  return {
    ok: true,
    action: "backed-up",
    backupId: backup?.id ?? null,
    pruned,
  };
};

hydra.registerSaveProvider({
  id: PROVIDER_ID,
  hooks: {
    "pre-launch-pull": preLaunchPull,
    "post-exit-backup": postExitBackup,
  },
});
