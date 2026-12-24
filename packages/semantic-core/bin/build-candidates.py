#!/usr/bin/env python3
"""Builds dict/assets/ru.suggestable.bin: a per-word "may we suggest this?" bitmap.

The word pool holds everything that the corpus tagger called a noun: also fragments (етербург), abbreviations (км) and
names (саша). The game refuses them, so suggesting one wastes a guess. The solver still SCORES such a word if the user
types it.

A word is suggestable if the game is known to accept it (the recorded neighbour lists), or if it is not known to refuse it
(dict/refused.txt) and
  - it is in the Harrix list of common nouns, or
  - pymorphy3 knows it as a noun in its dictionary form that is no name, place, brand or abbreviation.

Measured on 7,727 words that the game accepted: without the recorded lists, the rule would hide 126 of them (1.6 %).
It hides 48,000 of the 86,900 words in the pool.

Run from packages/semantic-core:  python3 bin/build-candidates.py
Requires (best in a virtual environment): pip install pymorphy3 pymorphy3-dicts-ru
Needed only after a change of the words; the app itself is pure TypeScript.
"""
import json
import os
import re
import sys

try:
    import pymorphy3
except ImportError:
    sys.exit("pymorphy3 not installed — run: pip install pymorphy3 pymorphy3-dicts-ru")

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(HERE, "dict", "assets")
HARRIX = os.path.join(HERE, "..", "solver-core", "dict", "raw", "russian_nouns.txt")
GOLD = os.path.join(HERE, "..", "..", "docs", "superpowers", "specs", "assets",
                    "contextno-gold-40x300.json")

REFUSED = os.path.join(HERE, "dict", "refused.txt")
# names, places, organisations, brands, abbreviations
PROPER = {"Name", "Surn", "Patr", "Geox", "Orgn", "Trad", "Abbr"}


def norm(w: str) -> str:
    return w.strip().lower().replace("ё", "е")  # ё -> е


def read_pool(path: str):
    raw = open(path, "rb").read()
    nl = raw.index(b"\n")
    hdr = raw[:nl].split()
    if hdr[0] != b"semvec":
        sys.exit("not a semvec asset")
    count, dicthash = int(hdr[2]), hdr[4].decode()
    pos, words = nl + 1, []
    for _ in range(count):
        e = raw.index(b"\n", pos)
        words.append(raw[pos:e].decode())
        pos = e + 1
    return words, dicthash


def main() -> None:
    words, dicthash = read_pool(os.path.join(ASSETS, "ru.vec.bin"))
    harrix = {norm(w) for w in open(HARRIX, encoding="utf8") if w.strip()}
    gold = json.load(open(GOLD, encoding="utf8"))
    goldset = {norm(x) for lst in gold.values() for x in lst} | {norm(k) for k in gold}
    refused = {norm(w) for w in open(REFUSED, encoding="utf8") if not w.startswith("#")}
    morph = pymorphy3.MorphAnalyzer()

    def noun(w: str) -> bool:
        if len(w) < 3 or not re.search("[аеиоуыэюя]", w) or not morph.word_is_known(w):
            return False
        return any(p.tag.POS == "NOUN" and p.normal_form == w and not PROPER & {str(g) for g in p.tag.grammemes}
                   for p in morph.parse(w))

    count = len(words)
    bits = bytearray((count + 7) // 8)
    kept = 0
    for i, w in enumerate(words):
        if w in goldset or (w not in refused and (w in harrix or noun(w))):
            bits[i >> 3] |= 1 << (i & 7)
            kept += 1

    header = f"semsg 1 {count} {dicthash}\n".encode()
    out = os.path.join(ASSETS, "ru.suggestable.bin")
    open(out, "wb").write(header + bytes(bits))
    print(f"ru.suggestable.bin: {kept}/{count} suggestable "
          f"({100 * (count - kept) / count:.1f}% suppressed), {len(header) + len(bits)} bytes")


if __name__ == "__main__":
    main()
