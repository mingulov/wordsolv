# @wordsolv/semantic-core

Advice for games like Contexto: you type a word, and the game answers with its place in a list, sorted by how near the word
is to the secret one. This package gets your words with their numbers and suggests the next ones. It never talks to the game.
Now for контекстно.рф (Russian).

Pure TypeScript without dependencies. `src/` uses no DOM and nothing of Node, because it runs in a Web Worker.

## How it works

The game's language model is secret, so we use a public one (`dict/SOURCES.md`). A candidate for the answer is good if the
numbers of your words would be about the same with it (`fit.ts`): near words count much more than far ones, and frequent words
get a small bonus.

While none of your words is near, the first ten suggestions are led by fixed **probe words**, which were chosen to come near
as many answers as possible. After that, or as soon as one number is 500 or less, the best-fitting words lead (`suggest.ts`).

It is a help and no oracle: with four near words the answer is nearly always in the top ten, without a near word the advice
is much weaker. All numbers are in [BENCHMARKS.md](BENCHMARKS.md).

## Advice in a terminal

```bash
npm run solve-semantic -- game.txt [--top 10]      # "-" reads standard input
```

Prints the best number so far and the next words to try, chosen exactly like in the app. Lines that make no sense are
listed on standard error.

### Game-file format

One observation per line, `слово ранг`, or `ранг слово` — both orders are
accepted and whitespace/colons between the two are tolerant of however you
pasted the site's own output. A rejected word (the provider doesn't know it)
is marked with `не найдено` (also accepts `unknown`, `not found`, `-`, `—`,
`?`) in place of a rank:

```
вода 299
снег 206
смартфон не найдено
```

Blank lines and everything after a `#` are ignored. A file that starts with `{` is read as JSON, the form in which
the app stores a game.

A **whole page copied on a phone** works too. There the word and its number are on two lines, between all the other text of
the page. Labels (`Попыток:`) are skipped together with the value below them, spaces in numbers (`1 234`) are fine, and
the same word with the same number twice is no problem. Whatever makes no sense is left out and listed in `ignored`
("12: Основные правила"); only broken JSON, or JSON of another provider, is an error.

A word that the game knows but our model doesn't is listed as such and has no influence on the advice.

`suggest({ refused })` leaves out words that the game refused in earlier games. For a finished game with at least 20 words,
the result has `agreement`: how well the game's numbers fit our model, from -1 to 1. The five recorded games have 0.63 to 0.96,
and the same numbers dealt to other words stay below 0.35. If real games stay that low, the site has changed its model, and
`ru.vec.bin` has to be built from another one.

## The code

| File | |
|---|---|
| `suggest.ts` | `suggest()`, the entry point |
| `fit.ts` | how well every word fits as the answer |
| `ranks.ts` | the numbers that our model gives; `RankCache` keeps them, because a new word costs about 80 ms |
| `profile.ts` | what is special about a game site |
| `gamefile.ts` | reads and writes games as text |
| `types.ts` | the saved game (`SemanticState`) and its check |
| `vectors.ts`, `suggestable.ts`, `probe.ts` | read the data files |

`parseVectors` returns a view into the bytes that you pass, and `RankCache.get` its own array: never change either.

Like in solver-core, nothing in `src/` may use `Math.random()` or the clock.

## The data files

They are committed, because the source has 192 MB. All of them belong to one list of words, and the app refuses to mix them
(`dictHash`). To build them again, in this order:

```bash
packages/semantic-core/dict/download.sh                        # stops if the source has changed
npm run semantic:vectors                                       # ru.vec.bin, the language model (27.5 MB)
cd packages/semantic-core && python3 bin/build-candidates.py   # ru.suggestable.bin: which words may be suggested
npm run semantic:probes                                        # ru.probes.json, the probe words
```

Don't rebuild the probe words without a reason: the game is known to accept all 39 of the committed list, and a new run chooses
others. Then run `npx tsx bin/evaluate.ts` and compare with BENCHMARKS.md. Every new version of `ru.vec.bin` adds 23 MB to the git
history for ever, and every user downloads it again.

If the game refuses a word that we suggested, add it to `dict/refused.txt` and run `build-candidates.py`.
