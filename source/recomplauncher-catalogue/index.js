"use strict";

const CATALOG_ORIGIN = "https://recomplauncher.com";
const CATALOG_URL = `${CATALOG_ORIGIN}/pc-catalog-web.json`;
const INSTALLED_PREFIX = "recomplauncher-";
const MAX_APPS = 10_000;
const MAX_ID_LENGTH = 120;
const artworkHosts = new Set(["recomplauncher.com", "www.recomplauncher.com"]);

function text(value, maxLength = 500) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= maxLength ? trimmed : null;
}

function catalogueId(value) {
  return typeof value === "string" &&
    /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(value)
    ? value
    : null;
}

function artwork(value) {
  if (typeof value !== "string" || value.length === 0) return null;
  try {
    const url = new URL(value, CATALOG_ORIGIN);
    if (url.protocol !== "https:" || !artworkHosts.has(url.hostname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

async function installedGames() {
  let library;
  try {
    library = await hydra.library.list();
  } catch {
    return new Map();
  }
  if (!Array.isArray(library)) return new Map();
  const installed = new Map();
  for (const game of library) {
    if (game?.shop !== "custom" || typeof game.objectId !== "string") {
      continue;
    }
    if (!game.objectId.startsWith(INSTALLED_PREFIX)) continue;
    installed.set(game.objectId, game);
  }
  return installed;
}

function installationFields(installed) {
  if (!installed) return {};
  return {
    installed: true,
    executablePath: text(installed.executablePath, 4096),
    installFolder: text(installed.installFolderPath, 4096),
    installedSizeInBytes:
      typeof installed.installedSizeInBytes === "number" &&
      Number.isFinite(installed.installedSizeInBytes) &&
      installed.installedSizeInBytes >= 0
        ? installed.installedSizeInBytes
        : null,
  };
}

async function readCatalog() {
  const response = await hydra.http.fetch(CATALOG_URL, {
    headers: { accept: "application/json" },
  });
  if (response.status !== 200 || typeof response.body !== "string") {
    throw new Error(`recomplauncher/catalogue-unavailable-${response.status}`);
  }
  let catalog;
  try {
    catalog = JSON.parse(response.body);
  } catch {
    throw new Error("recomplauncher/invalid-catalogue");
  }
  const apps = catalog?.apps;
  if (!Array.isArray(apps)) {
    throw new Error("recomplauncher/invalid-catalogue");
  }
  if (apps.length > MAX_APPS) {
    throw new Error("recomplauncher/catalogue-too-large");
  }
  return apps;
}

async function enumerate() {
  const apps = await readCatalog();
  const installed = await installedGames();
  const games = [];
  let skipped = 0;
  await hydra.provider.reportProgress({
    phase: "metadata",
    processed: 0,
    total: apps.length,
  });
  for (const app of apps) {
    const id = catalogueId(app?.id);
    const title = text(app?.game) ?? text(app?.name, 200);
    if (!id || !title) {
      skipped += 1;
      continue;
    }
    const objectId = `${INSTALLED_PREFIX}${id}`;
    games.push({
      objectId,
      title,
      iconUrl: artwork(app.icon),
      coverImageUrl: artwork(app.cover),
      description: text(app.blurb, 2000),
      developers: text(app.author, 200) ? [text(app.author, 200)] : [],
      tags: Array.isArray(app.tags)
        ? app.tags.filter((tag) => text(tag, 48)).slice(0, 20)
        : [],
      ...installationFields(installed.get(objectId)),
    });
  }
  await hydra.provider.reportProgress({
    phase: "metadata",
    processed: apps.length,
    total: apps.length,
  });
  return { games, skipped };
}

hydra.registerProvider({
  id: "gg.gamesnotfound.recomplauncher.catalogue",
  enumerate,
});
