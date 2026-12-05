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
the generated `signature.json` uses the requested key id. Only the key marked
`active` in the launcher ring may sign; a `legacy` or `retired` key is
verification-only.

## Current keys

| Key id                             | Status   | Notes                                                        |
| ---------------------------------- | -------- | ------------------------------------------------------------ |
| `gg.gamesnotfound.extensions`      | `legacy` | Original publisher key, retained for old packages            |
| `gg.gamesnotfound.extensions.2026` | `active` | Beta.7 rotation key; signs new packages and provider updates |

Do not rename or delete the original key file: existing signed packages must
keep verifying. The rotation key's SPKI SHA-256 fingerprint is
`c956bd04702b70dbcc5b46f028b26ab2c22563c5e1d969085b6c4f7c251c202c`.

## Registering a rotation key

1. Generate an Ed25519 key pair offline. Keep the private key in owner custody.
2. Copy only the public PEM here using the new key id as the filename.
3. Configure `GNF_PLUGIN_PRIVATE_KEY` in `kidseib/gnf-launcher` Actions secrets.
4. Add the same public key to the launcher ring before publishing packages
   signed by it.
5. Keep the previous public key and its key id in the launcher ring.

Full owner instructions live in the launcher repository at
`docs/development/BETA7_PUBLISHER_SIGNING.md`.
