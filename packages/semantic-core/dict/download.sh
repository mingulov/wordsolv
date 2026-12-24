#!/usr/bin/env bash
# Downloads the build-time embedding. Not shipped; only its extracted vectors are.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p raw
URL="https://rusvectores.org/static/models/rusvectores4/araneum/araneum_upos_skipgram_300_2_2018.vec.gz"
echo "downloading araneum (192 MB) ..."
curl -fSL -o raw/araneum.vec.gz "$URL"
# The version that dict/assets/ru.vec.bin was made from. If this fails, the source has changed: see ../README.md, "Build order".
echo "031594faf848446f352fbd4db12a453c822c9294199eea770c785c06be5fd979  raw/araneum.vec.gz" | sha256sum -c
