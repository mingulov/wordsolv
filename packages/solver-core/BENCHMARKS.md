# Benchmarks

What the solver can do, how that was measured, and why a few constants have their values. Older measurements are in the git
history of this file.

## Playing strength (2026-12-24)

The solver plays both sides: random answers from the likely answers of the dictionary, always its own first suggestion.

| game | games | won | average guesses (won games) | spread |
|---|---|---|---|---|
| ru, 5 letters, 4 boards, 9 guesses («Квордли») | 1000 | 999 | 7.203 | 6: 140, 7: 556, 8: 263, 9: 40 |
| ru, 5 letters, 1 board, 6 guesses | 1000 | 1000 | 3.534 | 1: 1, 2: 32, 3: 478, 4: 421, 5: 57, 6: 11 |
| en, 5 letters, 4 boards, 9 guesses | 500 | 500 | 7.260 | 6: 58, 7: 278, 8: 140, 9: 24 |
| en, 5 letters, 1 board, 6 guesses | 1000 | 1000 | 3.578 | 2: 32, 3: 449, 4: 437, 5: 73, 6: 9 |

The lost game (answers жинка, курка, силка, виток) had seven words of the form «..нка / ..шка / ..зка» left on one board; the
solver played the best possible line and was unlucky. On other samples «терка» won 1100 of 1100 games.

Rarer kinds of game, one seed each (`--seed 7`):

| game | games | won | average guesses |
|---|---|---|---|
| en, 5 letters, 1 board, hard mode (`--hard`) | 1000 | 995 | 3.702 |
| ru, 5 letters, 1 board, hard mode | 1000 | 989 | 3.689 |
| ru, 5 letters, 4 boards that open one after another, 10 guesses (`--one-by-one --max 10`) | 150 | 149 | 7.617 |
| the same with 9 guesses | 150 | 144 | 7.514 |
| ru, 9 letters, 4 boards | 100 | 100 | 5.620 |
| en, 11 letters, 4 boards | 50 | 50 | 5.040 |
| ru, 5 letters, 16 and 32 boards | 4 each | 3 each | 20 and 36 |

In hard mode the lost games are those with too many words that differ in one letter. With 32 boards one move takes about a
second.

To repeat it, run several seeds at the same time; one process needs about 0.4 s per game:

```bash
npm run bench -- --lang ru --len 5 --boards 4 --games 125 --seed 1    # seeds 1 to 8
npm run bench -- --lang ru --len 5 --boards 1 --games 250 --seed 1    # seeds 1 to 4, also for en; en with 4 boards: 125 games
```

The average of 200 games varies by about 0.05 between seeds, so smaller differences mean nothing.

## First words

`bin/build-openers.ts` compares up to 12 openings over 200 games. Fixing two words is usually worse than one (about 0.2
guesses). Several first words are equally good: over 1100 games, «парок» needed 7.210 guesses and won 1099, «терка» needed
7.205 and won all. So the word in use changes only if another one is better by more than 0.05.

## Time per move

Slowest of 12 games on a desktop computer, in milliseconds, with the book for the empty board:

| game | move 1 | move 2 | move 3 | move 4 | later |
|---|---|---|---|---|---|
| ru, 5 letters, 4 boards | 40 | 113 | 1514 | 314 | under 170 |
| ru, 8 letters, 4 boards | 55 | 724 | 175 | 91 | under 20 |
| en, 8 letters, 4 boards | 147 | 1701 | 121 | 111 | under 60 |
| ru, 5 letters, 1 board | 28 | 1361 | 130 | 6 | under 5 |

Values around 1500 are searches for the best endgame that ran into their time limit; that is rare. Without the book, the
first move takes seconds.

The second move has no book: for 7 to 11 letters it takes 10 to 500 ms, and the few slower ones are endgame searches, which a
book would not replace.

## Regression check

`src/games.test.ts` pins 19 whole games and runs with the fast tests: every change in playing behaviour shows up there within
seconds.

## Endgame calibration

`suggest` looks for the exact best move when at most `endgameJointLimit` combinations of answers are left. A search that does
not finish is wasted time, so the limit has to be where searches still finish. `bin/calibrate-endgame.ts` measures that
(2026-07-22, limit 1500 ms per search):

| combinations | random words, ru 4 boards: finished of 25 | real positions, ru 4 boards: finished |
|---|---|---|
| up to 100 | 25 (95 % within 177 ms) | 138 of 138 (half within 6 ms) |
| up to 300 | 25 (95 % within 715 ms) | 3 of 11 |
| up to 1000 | 0 | 0 of 3 |
| more | 0 | 0 of 13 |

- `endgameJointLimit` = **100**: every search with four boards finishes. With one board, 110 of 129 real positions did.
- `endgameNodeBudget` = **1,200,000** steps: the largest search that finished needed 1,006,247. It ends the hopeless ones after
  about a second, at the same point on every computer.
- `timeBudgetMs` = **1500** is the last safety net for slow devices.

Two more settings were tried on 2026-12-24, with 300 games each (ru 5 letters, 4 boards, seeds 11 and 12). All games were won:

| words tried as the first move of the search | time limit | guesses on average |
|---|---|---|
| **20** (in use) | **1500 ms** | **7.203** |
| 40 | 1500 ms | 7.213 |
| 60 | 1500 ms | 7.227 |
| 20 | 500 ms | 7.247 |

None of them was better, so nothing changed.

With one board, the second word was also compared with the best of our ten suggestions, found by playing on to the end for
every possible answer. The best ones would save 0.006 guesses per game after `терка` and 0.012 after `tears`.

With these limits a move in the middle of the game takes 53 ms instead of 1549, and the strength is the same.

## Removed because they brought nothing

- **"Deep" mode** (looking two moves ahead for the 16 best words): 7.228 guesses against 7.198 without it over 1000 games, and
  a start-up time of 3.5 to 26 seconds.
- **Books for the second move** (10 MB): faster scoring made them unnecessary.
