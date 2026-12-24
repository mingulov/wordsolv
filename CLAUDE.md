## What this is

A solver *assistant* for Wordle-family games (the user plays elsewhere and types guesses + colors in here). npm-workspaces monorepo: `packages/solver-core` (pure TS engine), `packages/semantic-core` (Contexto), `packages/screen-reader` (reads screenshots) and `apps/web` (React/Vite PWA). Primary target config is **RU 5-letter × 4 boards (Quordle)**; see `packages/solver-core/BENCHMARKS.md`.

## Commands

```bash
npm install                                  # root; workspaces are linked, no build step needed

# Fast dev loop
cd packages/solver-core && npx vitest run    # solver tests
npx vitest run src/entropy.test.ts           # one file
npx vitest run -t 'endgame'                  # one test by name
npm test -w @wordsolv/web                  # web unit tests (jsdom)
npm run typecheck --workspaces               # tsc --noEmit everywhere

npm run dev                                  # web dev server :5173
npm run build                                # tsc --noEmit && vite build -> apps/web/dist
npm run e2e -w @wordsolv/web               # Playwright; builds + previews on :4173 itself

# Solver CLIs (from root)
npm run solve -- game.txt [--init ru-5x4] [--watch]
npm run bench -- --lang ru --len 5 --boards 4 --games 1000 --seed 7 --mode deep
```

`npm test` at the root runs all fast suites (about a minute). `games.test.ts` in solver-core pins 19 whole games: any change to a dictionary, a scoring constant or the endgame search changes some guess there. If the change is intended, run `npx vitest run -u` and read the diff. Win rates are measured by hand with `npm run bench`.

CI (`.github/workflows/deploy-pages.yml`) runs two jobs on every pull request and every push to `main`: `check` (types, unit tests, Contexto quality gate) and `app` (build, then Playwright on exactly the files that get deployed). Only `main` deploys to Pages.

`apps/web/public/dict/` is **generated and gitignored** — `scripts/copy-assets.mjs` copies it from solver-core via `predev`/`prebuild`/`pretest` hooks. If dictionaries look stale or missing in the app, run that script.

## Architecture

### solver-core (`packages/solver-core`)

Consumed as raw TypeScript (`"main": "src/index.ts"`) — there is no compile step; Vite/tsx transpile it in place. Everything is re-exported from `src/index.ts`; keep that barrel in sync when adding public API. No DOM, no Node-only APIs in `src/` (it runs in a Web Worker).

Core data model:
- **Pattern** (`pattern.ts`) — one guess's colors packed base-3 into a number, digit `i` = position `i`, `GRAY=0 YELLOW=1 GREEN=2`. `allGreen(len) = 3**len - 1` is how "solved" is detected everywhere.
- **Dictionary** (`dictionary.ts`) — one flat `words` array with **T1** (frequency-ranked answer-priority words) first and **T2** (the rest, alphabetical) after; `t1Count` is the boundary. `boardView` filters T1 only and *transparently widens* to T1+T2 when T1 has no survivors. `answerWeight(index, t1Count)` is the frequency prior driving entropy weighting (T2 gets a flat 0.05 discount). Asset format is a one-line header + one word per line (`parseDictAsset`/`serializeDict`).
- **GameState** (`types.ts`) — `guesses: string[]` shared across boards, plus per-board `feedback: Pattern[]` that must stay exactly the same length as `guesses`. `parseGameState` enforces that invariant; several call sites assume it.

`suggest()` (`solver.ts`) picks a guess in three phases, in order:
1. **opener** — replay `src/openers.json[<lang>-<len>x<boards>]` while the game has followed it exactly.
2. **endgame** — when the joint candidate product across unsolved boards fits `opts.endgameJointLimit`, `endgameSearch` does an exact memoized EV search (win prob first, expected guesses second) under a `timeBudgetMs` deadline; returns `null` on timeout and falls through.
3. **entropy** — `suggestEntropy` scores every word by weighted Shannon entropy across all unsolved boards × an urgency factor × a solve bonus. In deep mode the top-K are re-ranked by a sampled 2-ply lookahead (`refineTwoPly`).

**Opening book** (`book.ts`) — precomputed `entropyOf` results for the two positions that
dominate cost: the empty board (move 0, every config) and each pattern reachable from the fixed
opener (move 1, word lengths ≤ 6). `bookLookup` returns an `EntropyLookup` that replaces *only*
the `entropyOf` call inside `scoreWordAgainst`; urgency, the solve bonus, `isCandidateFor` and
sorting all run unchanged, which is why move-0 output is bit-exact. Guards fall back to live
scoring on a `dictHash` mismatch, a first guess other than the book's opener, any unsolved board
with `tier !== 1`, or a board pattern absent from the book. The tier check runs *before* the
pattern loop, so it is the one that actually catches a genuinely T2-widened board; the
pattern-absence check is the redundant defensive one (`rowOf`'s keys are exactly the patterns T1
words produce, so a tier-1 board's pattern is always present). Assets live in `dict/assets/` and
are listed in `books.json`.

**Deep mode requires a `PatternTable`** (`buildPatternTable(dict)`, a precomputed guess×answer matrix). Without a table passed to `suggest`, 2-ply is silently skipped and scoring falls back to live `scoreGuess`. `buildPatternTable` returns `null` when even the words×T1 fallback exceeds the byte budget — callers must degrade to lite.

**Determinism is a hard invariant.** Simulations, 2-ply sampling and opener building must reproduce exactly for a given seed: use `mulberry32`/`djb2`/`pickDistinct` from `random.ts`, never `Math.random()` or `Date.now()` inside `src/`. The one accepted nondeterminism is `endgame.ts`'s `performance.now()` deadline (machine-speed dependent); regression floors carry headroom for it.

Support modules layered on the same primitives: `rate.ts` (retro-scores each played row vs. what the solver would have played), `repair.ts` (when a board has zero candidates, proposes single-tile color flips that make it consistent again), `gamefile.ts` (the CLI's plain-text format, contradiction/unknown-word detection).

### Dictionaries and openers

`dict/raw/*` is vendored (`dict/download.sh` re-fetches + checksums; see `dict/SOURCES.md`). `npx tsx dict/build.ts` compiles them into `dict/assets/<lang>-<len>.txt`. EN caps T1 at 3,500; RU has **no cap** (base list is nouns-only, so every ranked noun is answer-priority) — `T1_CAP` in `dict/build.ts`. The build asserts calibration words are present and refuses suspiciously small outputs.

After changing dictionaries *or* entropy/endgame scoring, regenerate openers: `npx tsx bin/build-openers.ts --config all --games 200`. A stale `openers.json` silently overrides a now-better first move. Then re-run benchmarks and update `BENCHMARKS.md`.

Then regenerate the opening book: `npx tsx bin/build-book.ts --config all`. The pipeline is
strictly ordered — `dict/build.ts` → `bin/build-openers.ts` → `bin/build-book.ts` — because the
book stores `entropyOf` results computed from the dictionary *and* the current scoring constants.
A stale `*.m0.bin` / `*.m1.bin.gz` is a second way, alongside a stale `openers.json`, to silently
override current scoring. `dictHash` in each asset catches dictionary changes but **not** edits to
`SOLVE_BONUS`, `URGENCY_WEIGHT`, `answerWeight` or `entropyOf`; the equivalence tests in
`src/book.test.ts` are what catch those.

### screen-reader (`packages/screen-reader`)

Reads a screenshot of a Wordle-like game: pixels in, words and colours out. Pure TS, no DOM, no network, no OCR library.
`tiles.ts` finds areas of one colour and builds the grids from them (it reads rows that were not found from their
expected place), `letters.ts` recognises single letters with a tiny network per alphabet (`letters/*.json`, 14 KB each),
`read.ts` adds up the evidence for a word over all boards and picks it from the dictionary, `colours.ts` decides what the
colours mean, `combine.ts` joins several pictures, `game.ts` turns the result into a `GameState`. Whatever is not certain
must be marked (`sure`, `coloursSure`): a wrong tile that the user is not told about is the worst outcome.
After any change run `npx tsx tools/check.ts` with a new seed (see `tools/README.md`); the pictures in `test/pictures` are
generated, never real screenshots.

### Web app (`apps/web`)

React + Vite + vite-plugin-pwa. Three screens, chosen by the address (`App.tsx`): the list (`SetupScreen`), `#/game/<id>` (`GameScreen`) and `#/contexto` (`SemanticScreen`), with settings/i18n via context. UI strings live in `src/i18n/{en,ru}.ts` — both files must stay key-identical; `t(key, values)` fills `{name}`, `n(key, count)` picks the plural form (`one|other`, `one|few|many`).

The game screen is built for a phone held upright and never scrolls: boards on top (`Board.tsx`; more than four become small colour maps), below them either advice + entry + our own keyboard (`Advice.tsx`, `Entry.tsx`) or, while a word has no confirmed colours, the large tiles of `PaintPanel.tsx`. Colours of tiles are edited only there. Everything else opens in a `Sheet` (native `<dialog>`). `e2e/solver.spec.ts` checks that it fits on six screen sizes: run it after any change of `app.css`. What the advice line says comes from `state/position.ts`.

Icons and the link preview are drawn by `node scripts/make-icons.mjs` from `public/favicon.svg`. The manifest `id` identifies installed apps and must never change.

Solving runs in a Web Worker (`src/worker/`). The protocol is request/reply keyed by a monotonically increasing `id`: the worker drops queued requests older than `latest`, and `useSolver` ignores replies whose id isn't current. The worker caches dictionaries, opening books, pattern tables and per-row ratings per language+length across requests, so it is stateful and long-lived; `useSolver` respawns it once on crash and replays the last request.

`gameReducer.ts` owns the board-editing rules:
- A new word counts as `uncoloured`. Until the user confirms its colours, no advice is requested and no other word can be entered.
- Once a board's row is all-green (its *solve row*), **every later row on that board is derived** — recomputed via `scoreGuess` against the solved word and locked against editing. The user's own colours for those rows stay in `covered` and return if the solve row changes; rows played after the solve never had any, so they are flagged in `recheck`.

Screenshots arrive by file, paste or Android's share menu (`public/share.js` is part of the service worker), are read in `reader.worker.ts` (one worker per picture, so its memory is returned) and are always shown in `ReadSheet` before anything changes.

Saved data (`state/storage.ts`, `sessionStore.ts`, `semanticSession.ts`) outlives every version of the app, so keep it readable by older and newer ones: new `Session` fields are optional, unknown or newer entries stay untouched, and the storage keys, `storageVersion 1`, `schemaVersion 1` and the cache names never change. `useAutosave` saves every change at once and takes over what another window saved instead of overwriting it.

A solver reply belongs to one exact `GameState` (`replyState` in `useSolver`): never combine its board data with another state.

Deployment base path is derived at build time from `GITHUB_REPOSITORY` (`pagesBase()` in `vite.config.ts`): `/` for `*.github.io`, `/<repo>/` otherwise. Never hardcode a base; use `import.meta.env.BASE_URL` (see `dictUrlFor`).

## Docs

Design specs and plans under `docs/superpowers/` describe intent behind each phase (solver-core, solve CLI, web UI, quality batch). `packages/solver-core/README.md` is the API-level reference; keep it and `BENCHMARKS.md` current when solver behavior changes.
