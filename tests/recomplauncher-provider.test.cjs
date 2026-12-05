"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const manifest = require("../source/recomplauncher-provider/manifest.json");
const source = fs.readFileSync(
  path.join(__dirname, "../source/recomplauncher-provider/index.js"),
  "utf8",
);

function load({
  library = [],
  request,
  storage = {},
  platform = "linux",
  arch = "x64",
  jobs = {},
}) {
  let provider;
  const progress = [];
  const fetches = [];
  const calls = [];
  const storageData = { ...storage };
  vm.runInNewContext(source, {
    URL,
    hydra: {
      registerProvider: (registered) => {
        provider = registered;
      },
      platform,
      arch,
      http: {
        fetch: async (url, options) => {
          fetches.push(url);
          const { status, payload } = await request(new URL(url), options);
          return { status, body: JSON.stringify(payload) };
        },
      },
      storage: {
        get: async (key) => storageData[key],
        set: async (key, value) => {
          storageData[key] = value;
        },
      },
      provider: {
        reportProgress: async (event) => progress.push({ ...event }),
        jobs: {
          download: async (jobId, request) => {
            calls.push({ method: "download", jobId, request });
            return jobs.download
              ? jobs.download(jobId, request)
              : { path: request.path, bytes: request.sizeBytes ?? 0 };
          },
          extract: async (jobId, request) => {
            calls.push({ method: "extract", jobId, request });
            return jobs.extract
              ? jobs.extract(jobId, request)
              : { files: [], executableCandidates: [], totalBytes: 0 };
          },
        },
      },
      integrations: {
        recomplauncher: {
          library: async () => ({ games: library }),
        },
      },
    },
  });
  assert.equal(provider.id, manifest.providers[0].id);
  return { provider, fetches, progress, calls, storageData };
}

test("imports installed games in library mode without fetching the catalogue", async () => {
  const { provider, fetches } = load({
    library: [
      {
        objectId: "recomplauncher-zelda64recomp",
        title: "Zelda 64: Recompiled",
        executablePath: "/games/z64/zelda64recomp",
        installFolder: "/games/z64",
      },
    ],
    async request() {
      throw new Error("must not fetch the public catalogue");
    },
  });

  const { games } = await provider.enumerate({ mode: "library" });
  assert.equal(games.length, 1);
  assert.equal(games[0].objectId, "recomplauncher-zelda64recomp");
  assert.equal(games[0].installed, true);
  assert.equal(games[0].legacyObjectId, "recomplauncher-zelda64recomp");
  assert.equal(games[0].executablePath, "/games/z64/zelda64recomp");
  assert.equal(fetches.length, 0);
});

test("marks catalogue projects installed without inventing entries", async () => {
  const { provider, progress } = load({
    library: [
      {
        objectId: "recomplauncher-zelda64recomp",
        title: "Zelda 64: Recompiled",
        executablePath: "/games/z64/zelda64recomp",
      },
    ],
    async request(url) {
      assert.equal(url.hostname, "recomplauncher.com");
      assert.equal(url.pathname, "/pc-catalog-web.json");
      return {
        status: 200,
        payload: {
          apps: [
            {
              id: "zelda64recomp",
              game: "The Legend of Zelda: Majora's Mask",
              author: "Zelda64Recomp",
              icon: "/media/pc-zelda64recomp-icon.png",
              cover: "https://recomplauncher.com/media/cover.jpg",
              tags: ["High FPS", 7],
            },
            {
              id: "dusklight",
              game: "The Legend of Zelda: Twilight Princess",
              cover: "https://unrelated.example/cover.jpg",
            },
            { id: "bad id", game: "Not installable" },
          ],
        },
      };
    },
  });

  const { games, skipped } = await provider.enumerate({
    mode: "catalogue",
  });
  assert.equal(skipped, 1);
  assert.equal(games.length, 2);
  assert.equal(games[0].objectId, "recomplauncher-zelda64recomp");
  assert.equal(games[0].installed, true);
  assert.equal(games[0].legacyObjectId, "recomplauncher-zelda64recomp");
  assert.equal(games[0].executablePath, "/games/z64/zelda64recomp");
  assert.equal(
    games[0].iconUrl,
    "https://recomplauncher.com/media/pc-zelda64recomp-icon.png",
  );
  assert.equal(games[0].developers[0], "Zelda64Recomp");
  assert.equal(games[0].tags[0], "High FPS");
  assert.equal(games[1].installed, undefined);
  assert.equal(games[1].coverImageUrl, null);
  assert.deepEqual(progress.at(-1), {
    phase: "metadata",
    processed: 3,
    total: 3,
  });
});

test("launches only an executable linked through the same provider", async () => {
  const { provider } = load({ library: [], async request() {} });
  const result = await provider.launch({
    objectId: "recomplauncher-zelda64recomp",
    executablePath: "/games/z64/zelda64recomp",
  });
  assert.equal(result.kind, "launch");
  assert.equal(result.executablePath, "/games/z64/zelda64recomp");

  const missing = await provider.launch({
    objectId: "recomplauncher-zelda64recomp",
  });
  assert.equal(missing.kind, "message");
});

test("surfaces a broken installed library instead of claiming it is empty", async () => {
  let provider;
  vm.runInNewContext(source, {
    URL,
    hydra: {
      registerProvider: (registered) => {
        provider = registered;
      },
      integrations: {
        recomplauncher: {
          library: async () => ({ games: "not-an-array" }),
        },
      },
    },
  });
  await assert.rejects(
    provider.enumerate({ mode: "library" }),
    /invalid-library/,
  );
});

test("rejects an unavailable or malformed public catalogue", async () => {
  const unavailable = load({
    library: [],
    async request() {
      return { status: 503, payload: {} };
    },
  });
  await assert.rejects(
    unavailable.provider.enumerate({ mode: "catalogue" }),
    /catalogue-unavailable-503/,
  );

  const malformed = load({
    library: [],
    async request() {
      return { status: 200, payload: { apps: "not-an-array" } };
    },
  });
  await assert.rejects(
    malformed.provider.enumerate({ mode: "catalogue" }),
    /invalid-catalogue/,
  );
});

test("declares one catalogue-capable provider that can install, update and launch", () => {
  assert.equal(manifest.sdkVersion, 3);
  assert.equal(manifest.providers.length, 1);
  assert.equal(manifest.providers[0].catalogue, true);
  assert.deepEqual(manifest.providers[0].actions, [
    "launch",
    "install",
    "update",
  ]);
  assert.deepEqual(manifest.providers[0].jobs, ["install", "update"]);
  assert.equal(manifest.providers[0].legacyObjectIdPrefix, "recomplauncher-");
});

test("reports an available update from the provider's installed version", async () => {
  const { provider } = load({
    library: [],
    storage: { "recomp-installs": { zelda64recomp: { version: "1.0.0" } } },
    async request() {
      return {
        status: 200,
        payload: {
          apps: [{ id: "zelda64recomp", game: "Majora's Mask", version: "1.2.2" }],
        },
      };
    },
  });
  const { games } = await provider.enumerate({ mode: "catalogue" });
  assert.equal(games[0].updateAvailable, true);
});

test("installs the platform release asset through host-managed jobs", async () => {
  const { provider, calls, storageData } = load({
    library: [],
    async request(url) {
      if (url.hostname === "recomplauncher.com") {
        return {
          status: 200,
          payload: {
            apps: [
              {
                id: "zelda64recomp",
                game: "Majora's Mask",
                repo: "Zelda64Recomp/Zelda64Recomp",
                version: "1.2.2",
              },
            ],
          },
        };
      }
      assert.equal(url.hostname, "api.github.com");
      assert.equal(url.pathname, "/repos/Zelda64Recomp/Zelda64Recomp/releases/latest");
      return {
        status: 200,
        payload: {
          tag_name: "v1.2.2",
          assets: [
            {
              name: "Zelda64Recompiled-v1.2.2-Windows.zip",
              size: 10,
              browser_download_url: "https://github.com/x/windows.zip",
            },
            {
              name: "Zelda64Recompiled-v1.2.2-Linux-X64.zip",
              size: 20,
              browser_download_url: "https://github.com/x/linux-x64.zip",
              digest: `sha256:${"a".repeat(64)}`,
            },
            {
              name: "Zelda64Recompiled-v1.2.2-Linux-ARM64.zip",
              size: 30,
              browser_download_url: "https://github.com/x/linux-arm64.zip",
            },
            {
              name: "Zelda64Recompiled-v1.2.2-Linux-Flatpak-X64.zip",
              size: 40,
              browser_download_url: "https://github.com/x/flatpak.zip",
            },
          ],
        },
      };
    },
    jobs: {
      download: async (jobId, request) => ({
        path: request.path,
        bytes: request.sizeBytes,
      }),
      extract: async () => ({
        files: [
          { path: "package.zip", sizeBytes: 20 },
          { path: "Zelda64Recompiled", sizeBytes: 100 },
          { path: "assets/data.bin", sizeBytes: 5 },
        ],
        executableCandidates: ["Zelda64Recompiled"],
        totalBytes: 125,
      }),
    },
  });

  const result = await provider.install({
    objectId: "zelda64recomp",
    job: {
      jobId: "job-1",
      destination: "/games/zelda",
      action: "install",
      canPause: true,
    },
  });

  assert.equal(result.kind, "installed");
  assert.equal(result.manifest.version, "1.2.2");
  assert.equal(result.manifest.executablePath, "/games/zelda/Zelda64Recompiled");
  assert.equal(result.manifest.installedSizeInBytes, 125);
  assert.deepEqual(
    result.manifest.files.map((file) => file.path),
    ["Zelda64Recompiled", "assets/data.bin"],
  );
  assert.equal(calls[0].method, "download");
  assert.equal(calls[0].request.url, "https://github.com/x/linux-x64.zip");
  assert.equal(calls[0].request.sha256, "a".repeat(64));
  assert.equal(storageData["recomp-installs"].zelda64recomp.version, "1.2.2");
});
