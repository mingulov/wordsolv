# @wordsolv/solver-core

The engine behind the app: for any game of the Wordle family (one board or many at once, English or Russian, 4 to 11
letters) it says which word to play next. Pure TypeScript without DOM or Node APIs in `src/`, so it runs in Node, a browser
or a Web Worker. The package has no build step; everything public is exported from `src/index.ts`.

```ts
import { newGame, parseDictAsset, scoreGuess, suggest } from '@wordsolv/solver-core'

const dict = parseDictAsset(text)      // dict/assets/ru-5.txt
const game = newGame('ru', 5, 4)       // language, letters, boards; 9 guesses
game.guesses.push('терка')             // then one Pattern per board:
game.boards.forEach((b, i) => b.feedback.push(scoreGuess('терка', answers[i])))
suggest(game, dict).suggestions[0]     // { word, score, source, isCandidateFor }
```

## Main functions

- **`suggest(state, dict, opts?, book?) → SolveResult`** — ranked `suggestions`, each with its `source` (`opener`,
  `own`, `endgame` or `entropy`) and the boards where it can still be the answer, and for every board the words that are still
  possible. `book` (see below) only makes the first move fast.
- **`newGame(language, wordLength, boardCount, maxGuesses?)`**, **`serializeGameState`**, **`parseGameState`** — a game and
  its saved form. The parser throws on anything inconsistent. Every board has exactly one colour pattern per guess.
- **`openPart(state)`** — for games whose boards open one after another (`state.open`): the part that advice can be about.
  Give this to `suggest`.
- **`withOwnWords(dict, refused, answers)`** — the same dictionary for one user: without words that their game refuses, and
  with answers that we don't have.
- **`scoreGuess(guess, answer) → Pattern`** — the colours of a guess as one number: base 3, digit `i` is position `i`
  (0 gray, 1 yellow, 2 green). `patternToString` and `stringToPattern` convert it.
- **`rateGuessRow(state, row, dict, opts?, book?)`** — how good a played word was, compared with the best word at that time.
- **`suggestRepairs(...)`** — when no word fits a board: which single wrong tile would explain it.
- **`parseGameFile`**, **`serializeGameFile`** — the text format described below.
- **`simulateGames(dict, boards, games, seed, suggester)`** — plays whole games; the same seed gives the same games.

## How it chooses

1. **Opener.** The first word is fixed for the four most common games (`src/openers.json`), chosen by simulation. It
   changes only if another word is clearly better. `opts.firstWord` puts a word of the user in its place.
2. **Endgame.** When at most `endgameJointLimit` (100) combinations of answers are left on all open boards,
   `endgameSearch` looks at all of them: first the highest chance to win, then the fewest guesses. If there are more open
   boards than guesses, it solves as many boards as possible. It gives up after `endgameNodeBudget` steps or
   `timeBudgetMs`, and then rule 3 applies.
3. **Entropy.** Otherwise every word of the dictionary is scored by the information its colours give on average (Shannon
   entropy, frequent words count more), summed over the open boards. Boards with many possible words and few guesses left
   count more, and words that can be the answer get a small bonus. On the last guess, only the chance to be an answer counts.

The calibration of the two endgame limits and all measurements are in [BENCHMARKS.md](BENCHMARKS.md).

## Dictionaries

One text file per language and length in `dict/assets`: a header line, then the likely answers with the most frequent
first (`t1Count` words, "T1"), then the other words in alphabetical order ("T2"). Only T1 is considered until no word of T1
fits a board; then that board uses the whole list. Sources and licences: [dict/SOURCES.md](dict/SOURCES.md).

The scores of all words for an empty board take seconds to calculate, so they are stored in `dict/assets/*.m0.bin`
(`parseMove0`, `OpeningBook`). A book that was made for another dictionary is ignored.

After a change of the word lists or the scoring, run these in this order:

```bash
npx tsx dict/build.ts                                   # word lists -> dict/assets/*.txt
npx tsx bin/build-openers.ts --config all --games 200   # first words -> src/openers.json (about an hour)
npx tsx bin/build-book.ts --config all                  # dict/assets/*.m0.bin
npx vitest run -u                                       # accepts the new course of the 19 pinned games: read the diff
```

Do not skip a step: an old opener or book silently replaces what the new scoring would say.

## Measuring

```bash
npm run bench -- --lang ru --len 5 --boards 4 --games 1000 --seed 7      # from the main folder
```

prints the share of won games, the average number of guesses and the lost games. The same seed gives the same games, except
that a very slow computer can hit the time limit of the endgame search.

## Advice in a terminal

```bash
npm run solve -- game.txt --init ru-5x4    # write a new, empty game file
npm run solve -- game.txt                  # print the advice for the game in this file; "-" reads standard input
npm run solve -- game.txt --watch          # print it again after every save (--delay 2: once it is quiet for 2 seconds)
npm run solve -- game.txt --write          # also put the advice at the end of the file
```

With `--write --watch` an editor is enough: write a guess, save, and the advice appears in the file, in lines that begin with
`#>`. The next advice replaces them; everything else in the file stays as it is. `--colorblind` shows orange and blue instead
of green and yellow. `--ascii` avoids special signs, which old Windows terminals can't show; there it is the default.

All tools explain themselves with `--help` and refuse unknown options and impossible values before they do anything. They
end with exit code 1 after an error, also when the colours contradict each other.

### The format of a game file

The app writes the same format ("Save as text") and reads it back ("Load a saved game").

```
format 1
lang ru
len 5
boards 4

терка +*--- ----- +--*- -----    # a note
копал ----- *--+- . *----
```

- First the headers: `lang` (`ru` or `en`), `len` (4 to 11), `boards` (1 to 32), and optionally `max` (attempts),
  `hard yes` (one board: every word has to use all hints), `open` (boards that open one after another: how many are open;
  the lines below have colours for these only) and `format`. A file without `format` has format 1; a higher number is refused, because a newer version wrote the file.
- Then one line per guess: the word and the colours for every board, in the order of the boards.
- `+` right place, `*` other place, `-` not in the word. Also accepted: `G`/`Y`/`X`, `2`/`1`/`0`, `🟩`/`🟨`/`⬜`/`⬛`.
- A single `.` instead of the colours: this board was solved before.
- Everything after `#` is a note. The file has to be UTF-8.
- For the terminal tool, a file can hold several games with a line of `===` between them. Each one has its own headers. The app
  loads one game at a time.

`parseGameFile` throws a `GameFileError` with a `code`, a line number and values, from which the app makes a sentence in the
user's language. New codes need a text `import.<code>` in both files of `apps/web/src/i18n`.
