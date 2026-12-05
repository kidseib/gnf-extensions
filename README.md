# GNF Extensions

The preconfigured plugin repository for **GNF Launcher** (GamesNotFound).

GNF Launcher adds this repository on first start. Open **Settings → Plugins**
to install, configure, update, disable, roll back or remove a package. Plugins
are installed at runtime; the launcher is never rebuilt.

Index URL:

```text
https://raw.githubusercontent.com/kidseib/gnf-extensions/main/index.json
```

## Packages

The stable `index.json` keeps the beta.1-safe example. Signed provider packages
for GNF Launcher `1.0.0-beta.2` and later are listed in
[`index-beta.2.json`](index-beta.2.json); add it under
**Settings → Plugins → Trusted repositories** on the current beta line.

### Published packages

| Package                                                  | Version | SDK | Permissions                                                                                                                         | Minimum launcher |
| -------------------------------------------------------- | ------- | --- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `gg.gamesnotfound.example-catalogue` — Example catalogue | 1.0.0   | 2   | `library:import:custom`, `ui:settings-panel`                                                                                        | 1.0.0-beta.1     |
| `org.hydra.itch` — itch.io library                       | 1.0.1   | 2   | `library:import:itch`, `provider:launch:itch`, `provider:install:itch`, `background:refresh`, `credentials:own`, `integration:itch` | 1.0.0-beta.2     |
| `gg.gamesnotfound.recomplauncher` — RecompLauncher       | 1.0.1   | 2   | `library:import:custom`, `integration:recomplauncher`                                                                               | 1.0.0-beta.2     |
| `gg.gamesnotfound.gog` — GOG                             | 0.1.0   | 3   | `credentials:own`, `library:import:custom`, `network:https:galaxy-library.gog.com`, `network:https:api.gog.com`                     | 1.0.0-beta.2     |

The signed example imports one demo game into a custom catalogue. The signed
itch.io package is the only published provider with install and launch actions;
it imports your owned games and detects Butler installs. The signed
RecompLauncher package imports installed recompilations, and the signed GOG
package browses the owned catalogue from a saved GOG session and imports it.
GOG/RecompLauncher provider-owned launches and GOG installation jobs are not in
these signed versions; the staged sources add detection, launch and, for
RecompLauncher, real install and update jobs for the next signing run.

### Staged provider sources (not published)

These manifests and sources are newer than the signed packages. They are kept
for the next signing run; they are **not installable from either index** yet.

| Source                           | Manifest version | Intended additions                                                                                    |
| -------------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------- |
| `source/recomplauncher-provider` | 1.0.3            | Public catalogue browse, provider launch/install/update through host-managed GitHub release downloads |
| `source/gog-provider`            | 0.2.0            | Installed-copy detection, `library:read`, provider launch                                             |
| `source/sync-provider`           | 1.0.0            | SDK 4 GNF Sync save provider: `saves:manage`, `saves:hooks`, per-game settings                        |

Publishing a staged source requires the publisher private key, a fresh
`.gnfplugin` archive, signature and matching `sha256`/version in the beta.2
index. Do not point an index at an unsigned or mismatched package.

The launcher repository owns the manual, artifact-only signing workflow
`.github/workflows/package-provider.yml`. It takes a `publisher_key_id`, reads
`GNF_PLUGIN_PRIVATE_KEY` from repository secrets, verifies it against
`keys/<publisher-key-id>.pem`, writes it to an ephemeral `0600` file, and removes
it when the job ends. It fails closed when the secret or public key is missing;
no unsigned package is presented as a release. It never publishes an index or a
release.

Beta.7 introduces an official publisher key ring. The original
`gg.gamesnotfound.extensions` key remains as a legacy verification key. The new
active key is registered here as `keys/gg.gamesnotfound.extensions.2026.pem`
and in the launcher's embedded ring. Owner setup instructions are in the
launcher repository at `docs/development/BETA7_PUBLISHER_SIGNING.md`. New
packages must set `publisherKeyId` in their index entries.

`source/sync-provider` targets launchers with plugin SDK 4 (Beta.7) and must
not be published before that launcher ships. It is not part of the beta.2
index, and installing it does not enable synchronization; the user opts in
from the plugin settings panel.

Every published archive's SHA-256 above is recorded in its index entry and was
checked against the file. Published packages use the original publisher key in
`keys/gg.gamesnotfound.extensions.pem` with key id
`gg.gamesnotfound.extensions`; new packages use the rotation key in
`keys/gg.gamesnotfound.extensions.2026.pem`. The itch.io package still carries
the old `hydra-more-integrations` homepage inside its immutable signed manifest,
which redirects to `gnf-launcher`.
