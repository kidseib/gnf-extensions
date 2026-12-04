"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const manifest = require("../source/gog-provider/manifest.json");
const source = fs.readFileSync(
  path.join(__dirname, "../source/gog-provider/index.js"),
  "utf8",
);

function load({
  credential = JSON.stringify({
    user_id: "101",
    access_token: "fixture-token-for-account",
  }),
  request,
  library = [],
}) {
  let provider;
  const progress = [];
  vm.runInNewContext(source, {
    hydra: {
      registerProvider: (registered) => {
        provider = registered;
      },
      credentials: { get: async () => credential },
      http: {
        fetch: async (url, options) => {
          const { status, payload } = await request(
            new URL(url),
            options.headers,
          );
          return { status, body: JSON.stringify(payload) };
        },
      },
      provider: {
        reportProgress: async (event) =>
          progress.push(JSON.parse(JSON.stringify(event))),
      },
      library: {
        list: async () => library,
      },
    },
  });
  assert.equal(provider.id, manifest.providers[0].id);
  return { provider, progress };
}

test("lists multiple pages of unique GOG games, without importing linked stores", async () => {
  const { provider, progress } = load({
    async request(url, headers) {
      if (url.hostname === "galaxy-library.gog.com") {
        assert.equal(url.pathname, "/users/101/releases");
        assert.equal(headers.authorization, "Bearer fixture-token-for-account");
        return url.searchParams.has("page_token")
          ? {
              status: 200,
              payload: { items: [{ platform_id: "gog", external_id: 12 }] },
            }
          : {
              status: 200,
              payload: {
                items: [
                  { platform_id: "gog", external_id: "11" },
                  { platform_id: "gog", external_id: 11 },
                  { platform_id: "steam", external_id: "13" },
                ],
                next_page_token: "second-page",
              },
            };
      }
      assert.equal(url.hostname, "api.gog.com");
      assert.equal(headers.authorization, undefined);
      const match = /^\/products\/(11|12)$/.exec(url.pathname);
      assert.ok(match);
      return {
        status: 200,
        payload: {
          id: Number(match[1]),
          title: `Game ${match[1]}`,
          images: { background: "//images-3.gog-statics.com/example.jpg" },
        },
      };
    },
  });

  const { games, skipped } = await provider.enumerate();
  assert.deepEqual(
    Array.from(games, (game) => game.objectId),
    ["gog-11", "gog-12"],
  );
  assert.equal(
    games[0].coverImageUrl,
    "https://images-3.gog-statics.com/example.jpg",
  );
  assert.equal(games[0].installed, undefined);
  assert.equal(skipped, 0);
  assert.deepEqual(progress.at(-1), {
    phase: "metadata",
    processed: 2,
    total: 2,
  });
});

test("marks and launches an installed game through the provider action", async () => {
  const prefix = "gg.gamesnotfound.gog_gg.gamesnotfound.gog.library_";
  const { provider } = load({
    library: [
      {
        shop: "custom",
        objectId: `${prefix}gog-11`,
        executablePath: "/games/gog-11/game.exe",
        installFolderPath: "/games/gog-11",
        installedSizeInBytes: 42,
      },
      { shop: "steam", objectId: "11", executablePath: "/steam/11" },
    ],
    async request(url) {
      if (url.hostname === "galaxy-library.gog.com") {
        return {
          status: 200,
          payload: { items: [{ platform_id: "gog", external_id: "11" }] },
        };
      }
      return {
        status: 200,
        payload: { id: 11, title: "Installed One" },
      };
    },
  });

  const { games } = await provider.enumerate();
  assert.equal(games[0].objectId, "gog-11");
  assert.equal(games[0].title, "Installed One");
  assert.equal(games[0].installed, true);
  assert.equal(games[0].executablePath, "/games/gog-11/game.exe");
  assert.equal(games[0].installFolder, "/games/gog-11");
  assert.equal(games[0].installedSizeInBytes, 42);

  const launchResult = await provider.launch({
    objectId: "gog-11",
    executablePath: "/games/gog-11/game.exe",
  });
  assert.equal(launchResult.kind, "launch");
  assert.equal(launchResult.executablePath, "/games/gog-11/game.exe");
  const missing = await provider.launch({ objectId: "gog-12" });
  assert.equal(missing.kind, "message");
});

test("rejects expired credentials before making any product requests", async () => {
  const { provider } = load({
    async request(url) {
      assert.equal(url.hostname, "galaxy-library.gog.com");
      return { status: 401, payload: {} };
    },
  });
  await assert.rejects(provider.enumerate(), /GOG refused/);
});

test("reports a missing product honestly and refuses unrelated artwork", async () => {
  const { provider } = load({
    async request(url) {
      if (url.hostname === "galaxy-library.gog.com") {
        return {
          status: 200,
          payload: {
            items: [
              { platform_id: "gog", external_id: "11" },
              { platform_id: "gog", external_id: "12" },
            ],
          },
        };
      }
      return url.pathname.endsWith("/11")
        ? {
            status: 200,
            payload: {
              id: 11,
              title: "One",
              images: { background: "https://unrelated.example/mock.jpg" },
            },
          }
        : { status: 404, payload: {} };
    },
  });
  const result = await provider.enumerate();
  assert.equal(result.games[0].coverImageUrl, null);
  assert.equal(result.skipped, 1);
});

test("rejects a repeating cursor instead of silently returning a partial library", async () => {
  const { provider } = load({
    async request() {
      return { status: 200, payload: { items: [], next_page_token: "repeat" } };
    },
  });
  await assert.rejects(provider.enumerate(), /invalid catalogue cursor/);
});
