# Publisher public keys

This directory holds public verification material only. Private keys never
belong in this repository or in any agent workspace.

Each official publisher key is a PEM-encoded Ed25519 public key named exactly
after its key id:

```text
keys/<key-id>.pem
```

The signing workflow takes `publisher_key_id`, looks for
`keys/<publisher-key-id>.pem`, and refuses to sign if the file is absent or if
the GitHub Actions private-key secret does not match it. It also verifies that
the generated `signature.json` uses the requested key id.

## Current keys

| Key id                        | Status   | Notes                                              |
| ----------------------------- | -------- | -------------------------------------------------- |
| `gg.gamesnotfound.extensions` | `legacy` | Original publisher key, retained for old packages  |

During the Beta.7 rotation, add the new public key as
`keys/gg.gamesnotfound.extensions.2026.pem` and mark it `active` in the launcher
key ring. Do not rename or delete the original key file: existing signed
packages must keep verifying.

## Registering a rotation key

1. Generate an Ed25519 key pair offline. Keep the private key in owner custody.
2. Copy only the public PEM here using the new key id as the filename.
3. Configure `GNF_PLUGIN_PRIVATE_KEY` in `kidseib/gnf-launcher` Actions secrets.
4. Add the same public key to the launcher ring before publishing packages
   signed by it.
5. Keep the previous public key and its key id in the launcher ring.

Full owner instructions live in the launcher repository at
`docs/development/BETA7_PUBLISHER_SIGNING.md`.
