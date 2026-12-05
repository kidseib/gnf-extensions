#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 3 || ( $1 != itch-provider && $1 != recomplauncher-provider && $1 != gog-provider && $1 != sync-provider ) ]]; then
  echo 'Usage: package-provider.sh {itch-provider|recomplauncher-provider|gog-provider|sync-provider} /path/to/launcher /path/to/output-directory' >&2
  exit 2
fi

: "${GNF_PLUGIN_PRIVATE_KEY:?Set GNF_PLUGIN_PRIVATE_KEY to the publisher key file}"
root=$(cd "$(dirname "$0")/.." && pwd)
launcher=$(cd "$2" && pwd)
output=$(cd "$3" && pwd)
key_id='gg.gamesnotfound.extensions'
source_dir="$root/source/$1"
version=$(node -p 'require(require("path").resolve(process.argv[1])).version' "$source_dir/manifest.json")
archive="$output/gnf-$1-$version.gnfplugin"

if [[ -e "$archive" ]]; then
  echo "Package already exists at $archive" >&2
  exit 1
fi

node --input-type=module - "$root/keys/$key_id.pem" <<'JS'
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { readFileSync } from 'node:fs';

const exportPublicKey = (key) => createPublicKey(key).export({ type: 'spki', format: 'der' });
const trusted = exportPublicKey(readFileSync(process.argv[2]));
const signing = exportPublicKey(createPrivateKey(readFileSync(process.env.GNF_PLUGIN_PRIVATE_KEY)));
if (!trusted.equals(signing)) throw new Error('The signing key does not match the official GNF Extensions publisher key');
JS

staging=$(mktemp -d)
trap 'rm -rf -- "$staging"' EXIT
cp "$source_dir/manifest.json" "$source_dir/index.js" "$staging/"
node "$launcher/scripts/sign-plugin.mjs" "$staging" "$key_id"
zip -q -j -X "$staging/package.gnfplugin" "$staging/manifest.json" "$staging/index.js" "$staging/signature.json"
mv -- "$staging/package.gnfplugin" "$archive"
sha256sum "$archive"
