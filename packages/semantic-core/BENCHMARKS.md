# How good is the Contexto advice?

Measured with `npx tsx bin/evaluate.ts` (about two minutes) on recorded data in `dict/recorded`: for 40 puzzles of
контекстно.рф the 300 nearest words, and five games with all numbers. The real game uses another language model than ours
(the numbers of the two correlate with ρ ≈ 0.65), and that limits everything below.

## Where is the answer in our list?

The player knows some words out of the 300 nearest ones:

| known words | median place | in the top 10 | in the top 50 |
|---|---|---|---|
| 1 | 5 | 62% | 80% |
| 2 | 2 | 82% | 92% |
| 4 | 1 | 93% | 98% |
| 8 | 1 | 96% | 96% |

All 40 answers are common words. For a rare answer expect less.

`src/quality.test.ts` checks a similar number in every test run: with eight known words, the answer has to be in the top
ten for at least 36 of the 40 puzzles (now 39).

## Whole games

Always playing the first suggestion, from the first word on. Numbers beyond 300 are simulated: those of our model plus an
error, drawn from the errors in the five recorded games.

| | solved within 20 words |
|---|---|
| as measured (seeds 1, 2, 3) | 32, 31 and 29 of 40; all 40 within 40 words |
| errors twice as large (seeds 1, 2) | 18 and 16 of 40 |
| only probe words until a guess is near (older version, seeds 1 to 3) | 17 to 20 of 40 |

Ten games against the real site on 2026-07-23 (`dict/recorded/ten-games.txt`, older version, always the first suggestion):
five solved within 42 words. In two of the other five, a closer look at the advice would have found the answer.

## The constants

- **`priorLambda` 0.06** (`profile.ts`), the bonus for frequent words. In the top 10 with 1 / 2 / 4 / 8 known words:
  none 4 / 19 / 44 / 63%, 0.02: 48 / 64 / 78 / 89%, **0.06: 62 / 82 / 93 / 96%**, 0.2: 45 / 64 / 76 / 84%. It was 0.1 before;
  0.06 is better for rare answers in real games (абордаж).
- The bonus is added after the fit was divided by its mean. With a fixed size it decided alone when all known words were
  far: in the recorded game чайник the answer was at place 1,327 instead of 1.
- **`rankUniverse` 21,000**: the largest number seen in the real game is 20,891.
- **`exploreThreshold` 500**: up to this number a word says more about the answer than any probe word.
- **Ten probe words first** (`suggest.ts`): the fit from the start is no better, and much worse if the real numbers differ
  more from our model than measured.

## What did not help

- Other weights for near and far words, no bonus, or taking the neighbours of the best word: none finds the answers that
  the model puts far away (зонтик, маяк). Only a model closer to the game's could.
- Averaging two language models, or sorting the best candidates again with a second one: worse (66% → 44% in the top 10).
- Probe words that are as far apart as possible: worse than random words. The shipped ones were chosen to come near as many
  answers as possible (`bin/build-probes.ts`).
- A smaller data file: 160 instead of 300 dimensions saves 12 of 27.5 MB, and the answer is in the top ten 1 to 2 points
  less often. 64 dimensions: 90% instead of 97% with eight known words.
