# Contexto data

## araneum_upos_skipgram_300_2_2018 (RusVectōrēs)

- Authors: Andrey Kutuzov and Elizaveta Kuzmenko, <https://rusvectores.org>. Corpus: Araneum Russicum Maximum by
  Vladimír Benko.
- Licence: Creative Commons Attribution 4.0 (CC BY 4.0), <https://creativecommons.org/licenses/by/4.0/>
- Changes: only the nouns were kept (86,858 words), and the numbers were rounded to one byte (`ru.vec.bin`). The order of
  the words is their frequency in the corpus.
- Downloaded from <https://rusvectores.org/static/models/rusvectores4/araneum/araneum_upos_skipgram_300_2_2018.vec.gz>
  (192 MB, only needed to build the file)

## Russian-Nouns

- Author: Anton Sergienko (Harrix), <https://github.com/Harrix/Russian-Nouns>. Licence: MIT
- Used to choose the words that may be suggested.

## Our own files

- `refused.txt`: words that the game refused.
- `recorded/`: numbers that контекстно.рф gave, for tests and measurements. `neighbours.json` has the 300 nearest words of 40
  puzzles, `games/` five whole games in the format of `bin/solve-semantic.ts`, `ten-games.txt` the notes of ten more.
