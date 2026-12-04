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

| Package                                                  | Version | SDK | Permissions                                  |
| -------------------------------------------------------- | ------- | --- | -------------------------------------------- |
| `gg.gamesnotfound.example-catalogue` — Example catalogue | 1.0.0   | 2   | `library:import:custom`, `ui:settings-panel` |

The example provider imports one demo game into a custom catalogue. It is a
small, complete reference for packaging and signing a GNF provider.

## Trust

- Packages use the `.gnfplugin` extension and are Ed25519-signed by the
  publisher key `gg.gamesnotfound.extensions`.
- The public key is [`keys/gg.gamesnotfound.extensions.pem`](keys/gg.gamesnotfound.extensions.pem)
  and is embedded in GNF Launcher, so no first-use download is needed.
- The launcher also verifies the archive SHA-256 from `index.json` before it
  verifies the package signature.
- The private signing key is never stored in this repository and never ships
  inside a package.

## Publishing a plugin

1. Create a package directory with `manifest.json` (`sdkVersion: 2`) and an
   entry file. Use a stable, reverse-DNS id.
2. Sign it with the publisher key:

   ```bash
   GNF_PLUGIN_PRIVATE_KEY=/secure/key.pem \
     node scripts/sign-plugin.mjs path/to/plugin gg.gamesnotfound.extensions
   ```

3. Zip only the package files (no parent folder) as
   `plugins/<name>-<version>.gnfplugin`.
4. Publish an immutable copy under `plugins/` and add an entry to `index.json`
   with the exact `sha256` of the archive, the permissions from the manifest and
   the download URL.
5. Open a pull request. Never commit a private key, a credential or a package
   that was signed by an unknown key.

GNF uses its own semantic version line. Compatibility bounds in `index.json`
are GNF versions (`1.0.0-beta.1` or later); do not copy Hydra `4.x` bounds into
this repository.

## Managed provider sources

[`source/itch-provider`](source/itch-provider) and
[`source/recomplauncher-provider`](source/recomplauncher-provider) build
independently. They use the same package IDs as the launcher's upgrade seeds.
A signed update replaces the seed in place, preserving the enabled state and
library identities. RecompLauncher uses the launcher’s narrow
`integration:recomplauncher` bridge for the user-selected data folder. itch.io
uses `integration:itch` for the official Butler connection.

Build each archive with the official private key and a launcher checkout that
includes the corresponding bridge. The output directory must exist.

```bash
export GNF_PLUGIN_PRIVATE_KEY=/secure/key.pem
./scripts/package-provider.sh itch-provider /path/to/launcher /path/to/output
./scripts/package-provider.sh recomplauncher-provider /path/to/launcher /path/to/output
```

Before adding a RecompLauncher entry to the live index, verify that released
clients can parse its permission or publish a separate compatible index.
Older launcher versions can reject an index containing an unknown permission.
Use the first compatible launcher release as the minimum version for each
package. The two packages are staged as source here pending publisher signing
and launcher compatibility checks.

## GOG account catalogue preview

`source/gog-provider` is an independent SDK 3 package. It reads the signed-in
account's paginated Galaxy library, keeps GOG releases, and fetches product
metadata from GOG. Browse the results in Integrations or import owned titles
into the GNF library even when the title has no local installation.

For private QA, use a current GOG session from a client you have already
authorized. Enter minimal JSON containing the active `access_token` and
`user_id` into the GOG integration. Keep the session local. An expired session
must be renewed in that client. This preview does not implement device login
or automatic token renewal.

The package contains no downloader or installer. A user who already has local
game files can assign the executable using the launcher's game options after
import. Live account verification and the gogdl installation path are separate
acceptance gates. See [Heroic's GOG store manager](https://github.com/Heroic-Games-Launcher/HeroicGamesLauncher/tree/main/src/backend/storeManagers/gog)
and [heroic-gogdl](https://github.com/Heroic-Games-Launcher/heroic-gogdl) for the
reference behavior. The plugin implementation is independent.

```bash
node --test tests/gog-provider.test.cjs
GNF_PLUGIN_PRIVATE_KEY=/secure/key.pem ./scripts/package-provider.sh gog-provider /path/to/launcher /path/to/output
```

Stage the signed GOG archive in an SDK 3 index after live testing. Legacy clients
can reject a whole index when it contains an unsupported SDK version.
