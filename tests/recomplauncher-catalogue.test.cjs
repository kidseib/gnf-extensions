"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const manifest = require("../source/recomplauncher-catalogue/manifest.json");
const source = fs.readFileSync(
  path.join(__dirname, "../source/recomplauncher-catalogue/index.js"),
  "utf8",
);

function load({ catalog, request, library = [] }) {
  let provider;
  const progress = [];
  vm.runInNewContext(source, {
    URL,
    hydra: {
      registerProvider: (registered) => {
        provider = registered;
      },
      http: {
        fetch: async (url, options) => {
          const { status, payload } = await request(new URL(url), options);
          return { status, body: JSON.stringify(payload) };
        },
      },
      provider: {
        reportProgress: async (event) => progress.push({ ...event }),
      },
      library: { list: async () => library },
    },
  });
  assert.equal(provider.id, manifest.providers[0].id);
  return { provider, catalog, progress };
}

test("maps the RecompLauncher catalogue without inventing installed games", async () => {
  const { provider, progress } = load({
    library: [
      {
        shop: "custom",
        objectId: "recomplauncher-zelda64recomp",
        executablePath: "/games/z64/zelda64recomp",
        installFolderPath: "/games/z64",
      },
    ],
    async request(url) {
      assert.equal(url.hostname, "recomplauncher.com");
      assert.equal(url.pathname, "/pc-catalog-web.json");
      return {
        status: 200,
        payload: {
          catalogVersion: 1,
          apps: [
            {
              id: "zelda64recomp",
              name: "Zelda 64: Recompiled",
              game: "The Legend of Zelda: Majora's Mask",
              blurb: "Majora's Mask as a native PC game.",
              author: "Zelda64Recomp",
              icon: "/media/pc-zelda64recomp-icon.png",
              cover: "https://recomplauncher.com/media/pc-zelda64recomp-cover.jpg",
              tags: ["High FPS", 7],
            },
            {
              id: "bad id",
              game: "Not installable",
            },
          ],
        },
      };
    },
  });

  const { games, skipped } = await provider.enumerate();
  assert.equal(skipped, 1);
  assert.equal(games.length, 1);
  assert.equal(games[0].objectId, "recomplauncher-zelda64recomp");
  assert.equal(games[0].title, "The Legend of Zelda: Majora's Mask");
  assert.equal(games[0].installed, true);
  assert.equal(games[0].executablePath, "/games/z64/zelda64recomp");
  assert.equal(games[0].installFolder, "/games/z64");
  assert.equal(
    games[0].coverImageUrl,
    "https://recomplauncher.com/media/pc-zelda64recomp-cover.jpg",
  );
  assert.equal(
    games[0].iconUrl,
    "https://recomplauncher.com/media/pc-zelda64recomp-icon.png",
  );
  assert.equal(games[0].developers.length, 1);
  assert.equal(games[0].developers[0], "Zelda64Recomp");
  assert.equal(games[0].tags.length, 1);
  assert.equal(games[0].tags[0], "High FPS");
  assert.deepEqual(progress.at(-1), {
    phase: "metadata",
    processed: 2,
    total: 2,
  });
});

test("does not link artwork from unrelated hosts", async () => {
  const { provider } = load({
    library: [],
    async request() {
      return {
        status: 200,
        payload: {
          apps: [
            {
              id: "one",
              game: "One",
              icon: "https://unrelated.example/icon.png",
              cover: "//unrelated.example/cover.png",
            },
          ],
        },
      };
    },
  });
  const { games } = await provider.enumerate();
  assert.equal(games[0].installed, undefined);
  assert.equal(games[0].iconUrl, null);
  assert.equal(games[0].coverImageUrl, null);
});

test("rejects an unavailable or malformed catalogue", async () => {
  const unavailable = load({
    library: [],
    async request() {
      return { status: 503, payload: {} };
    },
  });
  await assert.rejects(
    unavailable.provider.enumerate(),
    /catalogue-unavailable-503/,
  );

  const malformed = load({
    library: [],
    async request() {
      return { status: 200, payload: { apps: "not-an-array" } };
    },
  });
  await assert.rejects(
    malformed.provider.enumerate(),
    /invalid-catalogue/,
  );
});
