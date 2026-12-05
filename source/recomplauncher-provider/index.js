"use strict";

const CATALOG_ORIGIN = "https://recomplauncher.com";
const CATALOG_URL = `${CATALOG_ORIGIN}/pc-catalog-web.json`;
const INSTALLED_PREFIX = "recomplauncher-";
const MAX_APPS = 10_000;
const INSTALLS_KEY = "recomp-installs";
const MAX_RELEASE_ASSETS = 100;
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
    if (url.protocol !== "https:" || !artworkHosts.has(url.hostname))
      return null;
    return url.toString();
  } catch {
    return null;
  }
}

function installationFields(game) {
  if (!game) return {};
  return {
    installed: true,
    legacyObjectId: game.objectId,
    executablePath: text(game.executablePath, 4096),
    installFolder: text(game.installFolder, 4096),
    installedSizeInBytes:
      typeof game.installedSizeInBytes === "number" &&
      Number.isFinite(game.installedSizeInBytes) &&
      game.installedSizeInBytes >= 0
        ? game.installedSizeInBytes
        : null,
  };
}

async function readInstalls() {
  const value = await hydra.storage.get(INSTALLS_KEY).catch(() => null);
  return value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
}

async function writeInstalls(installs) {
  await hydra.storage.set(INSTALLS_KEY, installs);
}

function platformMatches(name) {
  if (hydra.platform === "win32") return /windows|win32|win64/i.test(name);
  if (hydra.platform === "darwin") return /macos|mac os|osx|darwin/i.test(name);
  if (hydra.platform === "linux") return /linux/i.test(name);
  return false;
}

function assetScore(asset) {
  const name = asset.name;
  let score = 0;
  if (/\.zip$/i.test(name)) score += 20;
  if (/x64|x86_64|amd64/i.test(name)) score += hydra.arch === "arm64" ? -5 : 10;
  if (/arm64|aarch64/i.test(name)) score += hydra.arch === "arm64" ? 10 : -5;
  if (/flatpak/i.test(name) && hydra.platform === "linux") score -= 15;
  if (/installer|setup|portable/i.test(name)) score -= 5;
  return score;
}

function pickAsset(assets) {
  const matches = assets.filter(
    (asset) =>
      asset &&
      typeof asset.name === "string" &&
      typeof asset.browser_download_url === "string" &&
      platformMatches(asset.name)
  );
  if (matches.length === 0) {
    throw new Error(
      `recomplauncher/no-${hydra.platform}-${hydra.arch}-release`
    );
  }
  return matches.sort((left, right) => assetScore(right) - assetScore(left))[0];
}

async function latestRelease(repo) {
  if (typeof repo !== "string" || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    throw new Error("recomplauncher/invalid-repository");
  }
  const response = await hydra.http.fetch(
    `https://api.github.com/repos/${repo}/releases/latest`,
    {
      headers: {
        accept: "application/vnd.github+json",
        "user-agent": "GNF-Launcher",
      },
    }
  );
  if (response.status !== 200 || typeof response.body !== "string") {
    throw new Error(`recomplauncher/release-unavailable-${response.status}`);
  }
  let release;
  try {
    release = JSON.parse(response.body);
  } catch {
    throw new Error("recomplauncher/invalid-release");
  }
  if (!Array.isArray(release?.assets)) {
    throw new Error("recomplauncher/invalid-release");
  }
  if (release.assets.length > MAX_RELEASE_ASSETS) {
    throw new Error("recomplauncher/release-too-large");
  }
  return release;
}

function digestOf(asset) {
  return typeof asset.digest === "string" &&
    /^sha256:[a-f0-9]{64}$/i.test(asset.digest)
    ? asset.digest.slice(7)
    : undefined;
}

function chooseExecutable(candidates) {
  const preferred = candidates
    .filter(
      (path) =>
        !/unins|setup|install|crash|updater|7z|ffmpeg|readme|license/i.test(
          path
        )
    )
    .sort((left, right) => {
      const depth = left.split("/").length - right.split("/").length;
      return depth !== 0 ? depth : left.localeCompare(right);
    });
  return preferred[0] ?? candidates[0] ?? null;
}

async function installFromRelease(context) {
  const job = context?.job;
  if (!job || typeof job.jobId !== "string" || typeof job.destination !== "string") {
    return { kind: "failed", message: "RecompLauncher could not start the install job." };
  }
  const app = (await readCatalog()).find((entry) => entry?.id === context.objectId);
  if (!app?.repo) {
    return { kind: "failed", message: "This catalogue entry has no supported release repository." };
  }

  const release = await latestRelease(app.repo);
  const asset = pickAsset(release.assets);
  const archivePath = "package.zip";
  await hydra.provider.jobs.download(job.jobId, {
    url: asset.browser_download_url,
    path: archivePath,
    sha256: digestOf(asset),
    sizeBytes: asset.size,
  });
  const extracted = await hydra.provider.jobs.extract(job.jobId, {
    archivePath,
    outputPath: ".",
  });
  const executable = chooseExecutable(extracted.executableCandidates);
  if (!executable) {
    return { kind: "failed", message: "The downloaded release has no launch executable." };
  }

  const sep = hydra.platform === "win32" ? "\\" : "/";
  const absoluteExecutable =
    job.destination.replace(/[\\/]+$/, "") +
    sep +
    executable.split("/").join(sep);
  const installs = await readInstalls();
  installs[context.objectId] = {
    version: text(app.version, 100) ?? release.tag_name ?? null,
    executablePath: absoluteExecutable,
    installedAt: new Date().toISOString(),
  };
  await writeInstalls(installs);

  return {
    kind: "installed",
    manifest: {
      files: extracted.files
        .filter((file) => file.path !== archivePath)
        .map((file) => ({ path: file.path, sizeBytes: file.sizeBytes })),
      executablePath: absoluteExecutable,
      installFolder: job.destination,
      installedSizeInBytes: extracted.totalBytes,
      version: text(app.version, 100) ?? release.tag_name ?? null,
    },
  };
}

async function installedGames() {
  const library = await hydra.integrations.recomplauncher.library();
  const entries = library?.games;
  if (!Array.isArray(entries)) {
    throw new Error("recomplauncher/invalid-library");
  }
  const games = [];
  let skipped =
    Number.isSafeInteger(library.skipped) && library.skipped > 0
      ? library.skipped
      : 0;
  for (const game of entries) {
    if (typeof game?.objectId !== "string" || !text(game.title, 200)) {
      skipped += 1;
      continue;
    }
    games.push({
      objectId: game.objectId,
      legacyObjectId: game.objectId,
      title: text(game.title, 200),
      executablePath: text(game.executablePath, 4096),
      installFolder: text(game.installFolder, 4096),
      installed: true,
    });
  }
  return { games, skipped };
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
  if (!Array.isArray(catalog?.apps)) {
    throw new Error("recomplauncher/invalid-catalogue");
  }
  if (catalog.apps.length > MAX_APPS) {
    throw new Error("recomplauncher/catalogue-too-large");
  }
  return catalog.apps;
}

async function catalogueGames(installed, skippedInstalled) {
  const apps = await readCatalog();
  const installs = await readInstalls().catch(() => ({}));
  const games = [];
  let skipped = skippedInstalled;
  const installedById = new Map(installed.map((game) => [game.objectId, game]));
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
      ...installationFields(installedById.get(objectId)),
      updateAvailable:
        Boolean(installs[id]) &&
        text(installs[id].version, 100) !== text(app.version, 100),
    });
  }
  await hydra.provider.reportProgress({
    phase: "metadata",
    processed: apps.length,
    total: apps.length,
  });
  return { games, skipped };
}

async function enumerate(context) {
  if (context?.mode !== "catalogue") {
    return installedGames();
  }
  const installed = await installedGames().catch(() => ({
    games: [],
    skipped: 0,
  }));
  return catalogueGames(installed.games, installed.skipped);
}

async function launch(context) {
  const executablePath = context?.executablePath;
  if (typeof executablePath !== "string" || executablePath.length === 0) {
    return {
      kind: "message",
      message:
        "This RecompLauncher game is installed but has no launch executable. Link one from the game options.",
    };
  }
  return { kind: "launch", executablePath };
}

hydra.registerProvider({
  id: "gg.gamesnotfound.recomplauncher.library",
  enumerate,
  launch,
  install: installFromRelease,
  update: installFromRelease,
});
