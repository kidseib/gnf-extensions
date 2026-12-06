# GNF Extensions

The signed plugin repository for **GNF Launcher** (GamesNotFound).

GNF Launcher adds the default repository on first start. Open **Settings →
Extensions** to install, configure, update, disable, roll back or remove a
package. Plugins are installed at runtime; the launcher is never rebuilt.

Default index URL:

```text
https://raw.githubusercontent.com/kidseib/gnf-extensions/main/index.json
```

## Beta.7 staged catalogue (not published)

The provider packages signed by the official
`gg.gamesnotfound.extensions.2026` key are staged here for review:

- [`index-beta.7.json`](index-beta.7.json) — package metadata, signatures and
  hashes for the **two installable updates**: GNF Sync 1.0.0 and
  RecompLauncher 1.0.3.
- [`staging-beta7/`](staging-beta7) — the immutable signed `.gnfplugin` files
  and their verification records.

**GOG 0.2.0 is archived but intentionally not indexed.** The Beta.7 launcher
seeds bundled GOG 0.3.0, so offering 0.2.0 as an update would be rejected as a
downgrade. Its signed archive stays in `staging-beta7/` for provenance and
signature verification; do not publish it as a marketplace update.

**This index is deliberately not the default.** `index.json` is unchanged, so
testers on the current release cannot accidentally receive SDK 4 or provider
packages that require the Beta.7 launcher. After the Beta.7 launcher is
approved, review the entries, promote the packages into `plugins/`, update the
default index, and keep the old entries available for rollback. Do not replace
or rewrite an already-published package.

| Package                                              | Version | SDK | SHA-256                                                            | Publisher key                      |
| ---------------------------------------------------- | ------- | --- | ------------------------------------------------------------------ | ---------------------------------- |
| `gg.gamesnotfound.sync` — GNF Sync                   | 1.0.0   | 4   | `2d05eb3ba6414e0181f6d97512eb7126ad738790c6606c8a238ffd0e76643880` | `gg.gamesnotfound.extensions.2026` |
| `gg.gamesnotfound.recomplauncher` — RecompLauncher   | 1.0.3   | 3   | `461c13f1aa7c0efa5d8d40375617fc7e8eac82b9dedb08660fbf58867136f3f0` | `gg.gamesnotfound.extensions.2026` |
| `gg.gamesnotfound.gog` — GOG (archived, not indexed) | 0.2.0   | 3   | `efc750f62d4d23fc9c88adc4ed9cc5b46ac05ea0839e466a9587f28920d013eb` | `gg.gamesnotfound.extensions.2026` |

Every staged archive was verified against its source manifest and signature.
The `.verification.txt` files in `staging-beta7/` are the review records.

### What each staged package does

- **GNF Sync 1.0.0** is an SDK 4 save provider. Installing it does **not**
  enable synchronization. It exposes folder-backed snapshots, per-game opt-in,
  a pre-launch pull and a post-exit backup. A game already using the legacy
  manager keeps its choice; a disabled or removed provider does not silently
  resume Hydra Cloud.
- **RecompLauncher 1.0.3** adds public catalogue browsing, provider launch, and
  host-managed install/update jobs with declared size and SHA-256 checks.
- **GOG 0.2.0** adds installed-copy detection, `library:read` and a provider
  launch action. It is superseded by the bundled 0.3.0 and is retained only as
  a signed archive, not offered as an update. Interactive GOG sign-in, refresh,
  native download/install and real-account enumeration remain future work.

## Current default packages

The default index ships the current signed providers; a fresh profile does not
need a manual repository URL.

| Package                                            | Version | SDK | Permissions                                                                                                                         | Minimum launcher |
| -------------------------------------------------- | ------- | --- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `org.hydra.itch` — itch.io library                 | 1.0.1   | 2   | `library:import:itch`, `provider:launch:itch`, `provider:install:itch`, `background:refresh`, `credentials:own`, `integration:itch` | 1.0.0-beta.2     |
| `gg.gamesnotfound.recomplauncher` — RecompLauncher | 1.0.1   | 2   | `library:import:custom`, `integration:recomplauncher`                                                                               | 1.0.0-beta.2     |
| `gg.gamesnotfound.gog` — GOG                       | 0.1.0   | 3   | `credentials:own`, `library:import:custom`, `network:https:galaxy-library.gog.com`, `network:https:api.gog.com`                     | 1.0.0-beta.2     |

The signed itch.io package imports owned games, detects Butler installs and
exposes install/launch actions. The signed RecompLauncher package imports
installed recompilations. The signed GOG 0.1.0 package browses the owned
catalogue from a saved GOG session and imports it; the Beta.7 launcher's bundled
0.3.0 provider adds installed-copy detection and a launch action. The signed
0.2.0 package is an archived predecessor, not a marketplace update.

## Publisher keys and signing

Beta.7 introduces an official publisher key ring. The original
`gg.gamesnotfound.extensions` key remains available as a `legacy` verification
key, so existing signed packages and approved rollbacks keep working. New
packages use the active rotation key:

- Key id: `gg.gamesnotfound.extensions.2026`
- Public PEM: [`keys/gg.gamesnotfound.extensions.2026.pem`](keys/gg.gamesnotfound.extensions.2026.pem)
- SPKI SHA-256: `c956bd04702b70dbcc5b46f028b26ab2c22563c5e1d969085b6c4f7c251c202c`

The private key is never stored in this repository. The launcher owns the
artifact-only workflow `.github/workflows/package-provider.yml`; it reads
`GNF_PLUGIN_PRIVATE_KEY` from the branch-restricted `publisher-signing`
environment, verifies it against the registered public key, signs, checks the
artifact and uploads only the signed package and `.sha256`. It never publishes
an index or a release. New index entries **must** set `publisherKeyId`;
unsigned packages and repositories are rejected by the launcher.

The active key must be present in the launcher's embedded ring before any
package signed by it is published. The old key must not be removed. Never reuse
a key id for a new key.

## Verification

From the launcher repository, verify a staged artifact against its source and
the public key:

```bash
node scripts/verify-provider-artifact.mjs \
  ../gnf-extensions/staging-beta7/gnf-sync-provider-1.0.0.gnfplugin \
  ../gnf-extensions/source/sync-provider \
  ../gnf-extensions/keys/gg.gamesnotfound.extensions.2026.pem \
  gg.gamesnotfound.extensions.2026 sync-provider
```

Expected line: `SIGNATURE_OK yes`. The command also requires the archive to
match the staged source and its `.sha256` file. Run the extension tests with:

```bash
node --test gnf-extensions/tests/*.test.cjs
```

## Repository scope

This repository contains sources, public keys, indexes and signed package
assets. It does not contain launcher source, private keys or credentials.
GNF Launcher is a fork of [Hydra](https://github.com/hydralauncher/hydra) under
the MIT licence; the launcher retains upstream attribution and the original
Hydra contracts.
