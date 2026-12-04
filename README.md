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
**Settings → Plugins → Trusted repositories** while beta.2 rolls out.

| Package                                                  | Version | SDK | Permissions                                                                                                                                               | Minimum launcher    |
| -------------------------------------------------------- | ------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| `gg.gamesnotfound.example-catalogue` — Example catalogue | 1.0.0   | 2   | `library:import:custom`, `ui:settings-panel`                                                                                                              | 1.0.0-beta.1        |
| `org.hydra.itch` — itch.io library                       | 1.0.1   | 2   | `library:import:itch`, `provider:launch:itch`, `provider:install:itch`, `background:refresh`, `credentials:own`, `integration:itch`                       | 1.0.0-beta.2        |
| `gg.gamesnotfound.recomplauncher` — RecompLauncher       | 1.0.2   | 3   | `library:import:custom`, `provider:launch:custom`, `integration:recomplauncher`, `network:https:recomplauncher.com`                                       | 1.0.0-beta.3 staged |
| `gg.gamesnotfound.gog` — GOG                             | 0.2.0   | 3   | `credentials:own`, `library:import:custom`, `library:read`, `provider:launch:custom`, `network:https:galaxy-library.gog.com`, `network:https:api.gog.com` | 1.0.0-beta.3 staged |

The example provider imports one demo game into a custom catalogue. The itch.io
provider imports your owned games and detects Butler installs. RecompLauncher
imports installed recompilations in library mode, reads the public project
catalogue in browse mode and launches linked executables under one provider
The GOG package browses your owned catalogue from a saved GOG session, marks
installed copies from the Hydra library and launches their executables;
installation jobs are still not part of this package.
