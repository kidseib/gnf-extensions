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

| Package | Version | SDK | Permissions |
| --- | --- | --- | --- |
| `gg.gamesnotfound.example-catalogue` — Example catalogue | 1.0.0 | 2 | `library:import:custom`, `ui:settings-panel` |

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
