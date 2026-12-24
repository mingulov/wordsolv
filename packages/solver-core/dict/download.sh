#!/usr/bin/env bash
# Downloads the word lists of other projects into raw/ and compares them with raw/checksums.txt. Nothing is replaced if a
# list has changed. To accept a new version: ./download.sh --accept, then rebuild (see ../README.md).
set -euo pipefail
cd "$(dirname "$0")/raw"
mkdir -p new
cd new
frequency="https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018"
curl -fsSL -o enable1.txt "https://raw.githubusercontent.com/dolph/dictionary/master/enable1.txt"
curl -fsSL -o en_50k.txt "$frequency/en/en_50k.txt"
curl -fsSL -o russian_nouns.txt "https://raw.githubusercontent.com/Harrix/Russian-Nouns/main/dist/russian_nouns.txt"
# Only the lines of words that we use: the full file has 1.4 million lines (29 MB). "ё" counts as "е".
curl -fsSL "$frequency/ru/ru_full.txt" |
  awk 'FILENAME != "-" { sub(/\r$/, ""); w = $1; gsub(/ё/, "е", w); if (length(w)) used[w] = 1; next }
       { w = $1; gsub(/ё/, "е", w); if (w in used) print }' russian_nouns.txt ../ru_extra.txt - > ru_nouns_freq.txt

if [ "${1:-}" = --accept ]; then
  sha256sum en_50k.txt enable1.txt ru_nouns_freq.txt russian_nouns.txt > ../checksums.txt
else
  sha256sum -c ../checksums.txt
fi
mv en_50k.txt enable1.txt ru_nouns_freq.txt russian_nouns.txt ..
cd ..
rmdir new
