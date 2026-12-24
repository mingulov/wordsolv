## What this is

A solver *assistant* for Wordle-family games (the user plays elsewhere and types guesses + colors in here). npm-workspaces monorepo: `packages/solver-core` (pure TS engine), `packages/semantic-core` (Contexto: the player types a word, the game answers with its place in a list of similar words), `packages/screen-reader` (reads screenshots) and `apps/web` (React/Vite PWA). Primary target config is **RU 5-letter × 4 boards (Quordle)**; see `packages/solver-core/BENCHMARKS.md`.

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
npm run bench -- --lang ru --len 5 --boards 4 --games 1000 --seed 7
```

`npm test` at the root runs all fast suites (about a minute). `games.test.ts` in solver-core pins 19 whole games: any change to a dictionary, a scoring constant or the endgame search changes some guess there. If the change is intended, run `npx vitest run -u` and read the diff. Win rates are measured by hand with `npm run bench`. `quality.test.ts` in semantic-core plays 40 recorded Contexto puzzles and fails when the advice gets worse.

CI (`.github/workflows/deploy-pages.yml`) runs two jobs on every pull request and every push to `main`: `check` (types, unit tests) and `app` (build, then Playwright on exactly the files that get deployed). Only `main` deploys to Pages.

`apps/web/public/dict/` is **generated and gitignored** — `scripts/copy-assets.mjs` copies it from solver-core via `predev`/`prebuild`/`pretest` hooks. If dictionaries look stale or missing in the app, run that script.

## Architecture

### solver-core (`packages/solver-core`)

Consumed as raw TypeScript (`"main": "src/index.ts"`) — there is no compile step; Vite/tsx transpile it in place. Everything is re-exported from `src/index.ts`; keep that barrel in sync when adding public API. No DOM, no Node-only APIs in `src/` (it runs in a Web Worker).

Core data model:
- **Pattern** (`pattern.ts`) — one guess's colors packed base-3 into a number, digit `i` = position `i`, `GRAY=0 YELLOW=1 GREEN=2`. `allGreen(len) = 3**len - 1` is how "solved" is detected everywhere.
- **Dictionary** (`dictionary.ts`) — one flat `words` array with **T1** (frequency-ranked answer-priority words) first and **T2** (the rest, alphabetical) after; `t1Count` is the boundary. `boardView` filters T1 only and *transparently widens* to T1+T2 when T1 has no survivors. `answerWeight(index, t1Count)` is the frequency prior driving entropy weighting (T2 gets a flat 0.05 discount). Asset format is a one-line header + one word per line (`parseDictAsset`/`serializeDict`). `withOwnWords` makes the dictionary of one user: `refused` words are never suggested and never count as possible answers, and own answers are appended at the very end (`ownCount`), so indexes, `t1Count` and `dictHash` stay valid for the book.
- **GameState** (`types.ts`) — `guesses: string[]` shared across boards, plus per-board `feedback: Pattern[]` that must stay exactly the same length as `guesses`. `parseGameState` enforces that invariant; several call sites assume it. Optional: `hard` (one board; `allowedIn` in `filter.ts` limits the words) and `open` (boards that open one after another: the feedback of closed boards is unknown and stored as 0, so advice must always get `openPart(state)`).

`suggest()` (`solver.ts`) picks a guess in three phases, in order:
1. **opener** — the user's own first word (`opts.firstWord`), or else replay `src/openers.json[<lang>-<len>x<boards>]` while the game has followed it exactly. The review of the moves (`rate.ts`) never uses `firstWord`: it compares with our own best word.
2. **endgame** — when the joint candidate product across unsolved boards fits `opts.endgameJointLimit`, `endgameSearch` does an exact memoized search: win probability first, expected guesses second, and the expected number of solved boards when the game can't be won any more. It returns `null` when it runs out of nodes or time and falls through.
3. **entropy** — `suggestEntropy` scores every word by weighted Shannon entropy across all unsolved boards × an urgency factor, plus a solve bonus. On the last guess only the chance to be an answer counts.

**Opening book** (`book.ts`) — precomputed `entropyOf` results for the empty board, one `<lang>-<len>.m0.bin` per dictionary: computing them live takes seconds. `bookLookup` returns an `EntropyLookup` that replaces *only* the `entropyOf` call inside `scoreWordAgainst`, so the result is bit-exact. A book for another dictionary (`dictHash`) is ignored.

**Determinism is a hard invariant.** Simulations and opener building must reproduce exactly for a given seed: use `mulberry32`/`djb2`/`pickDistinct` from `random.ts`, never `Math.random()` or `Date.now()` inside `src/`. The one accepted nondeterminism is `endgame.ts`'s `performance.now()` deadline, which only a very slow machine reaches.

Support modules layered on the same primitives: `rate.ts` (retro-scores each played row vs. what the solver would have played), `repair.ts` (when a board has zero candidates, proposes single-tile color flips that make it consistent again), `gamefile.ts` (the CLI's plain-text format, contradiction/unknown-word detection).

### Dictionaries and openers

`dict/raw/*` is vendored (`dict/download.sh` downloads again and stops if a list has changed; `--accept` takes the new version), except our own lists: `ru_extra.txt` and `en_extra.txt` (answers of the real games that the sources lack, always in T1) and `ru_refused.txt` (words the game refuses, put at the very end). See `dict/SOURCES.md`. EN caps T1 at 3,500 (`T1_CAP` in `dict/build.ts`); RU has **no cap** (the base list is nouns only, so every ranked noun is answer-priority). The build checks everything before it writes a file; `dict/build.test.ts` fails when the committed dictionaries are not what the lists give.

After a change of the word lists or of the scoring (`SOLVE_BONUS`, `URGENCY_WEIGHT`, `answerWeight`, `entropyOf`, endgame), run in `packages/solver-core`, in this order:

```bash
npx tsx dict/build.ts                              # word lists -> dict/assets/<lang>-<len>.txt
npx tsx bin/build-openers.ts --config all --games 200   # first words -> src/openers.json (an hour; one process per config is faster)
npx tsx bin/build-book.ts --config all             # empty-board scores -> dict/assets/*.m0.bin
npx vitest run -u                                  # pinned games: read the diff
```

A stale `openers.json` or book silently overrides the current scoring; `dictHash` notices a changed dictionary but not a changed formula, which only `src/book.test.ts` catches. Then measure with `npm run bench` and update `BENCHMARKS.md`.

### semantic-core (`packages/semantic-core`)

`suggest.ts` leads with fixed probe words until one of the player's words is near, then with the words that fit the numbers best (`fit.ts`). Its data files belong together (`dictHash`), and the README says how to build them. Don't do that without a reason: every new `ru.vec.bin` adds 23 MB to the git history and to every user's next visit, and a new `ru.probes.json` has words that were never tried in the real game. `dict/recorded` holds answers of the real game for tests and measurements.

### screen-reader (`packages/screen-reader`)

Reads a screenshot of a Wordle-like game: pixels in, words and colours out. Pure TS, no DOM, no network, no OCR library.
`tiles.ts` finds areas of one colour and builds the grids from them (it reads rows that were not found from their
expected place), `letters.ts` recognises single letters with a tiny network per alphabet (`letters/*.json`, 14 KB each),
`read.ts` adds up the evidence for a word over all boards and picks it from the dictionary, `colours.ts` decides what the
colours mean, `combine.ts` joins several pictures, `game.ts` turns the result into a `GameState`. Whatever is not certain
must be marked (`sure`, `coloursSure`, `shortBoards`): a wrong tile that the user is not told about is the worst outcome.
After any change run `npx tsx tools/check.ts` with a new seed (see `tools/README.md`); the pictures in `test/pictures` are
generated, never real screenshots.

### Web app (`apps/web`)

React + Vite + vite-plugin-pwa. Three screens, chosen by the address (`App.tsx`): the list (`SetupScreen`), `#/game/<id>` (`GameScreen`) and `#/contexto` (`SemanticScreen`), with settings/i18n via context. UI strings live in `src/i18n/{en,ru}.ts` — both files must stay key-identical; `t(key, values)` fills `{name}`, `n(key, count)` picks the plural form (`one|other`, `one|few|many`).

The game screen is built for a phone held upright and never scrolls: boards on top (`Board.tsx`; more than four become small colour maps), below them either advice + entry + our own keyboard (`Advice.tsx`, `Entry.tsx`) or, while a word has no confirmed colours, the large tiles of `PaintPanel.tsx`. Colours of tiles are edited only there. Everything else opens in a `Sheet` (native `<dialog>`). `e2e/solver.spec.ts` checks that it fits on six screen sizes: run it after any change of `app.css`. What the advice line says comes from `state/position.ts`.

Icons and the link preview are drawn by `node scripts/make-icons.mjs` from `public/favicon.svg`. The manifest `id` identifies installed apps and must never change.

The button that installs a new release is part of the app, so a release that crashes would block its own replacement. That's why `index.html` (nothing starts) and `CrashPage` (crash later) activate a waiting release themselves; `pages.spec.ts` tests both.

Solving runs in Web Workers (`src/worker/`, protocol in `protocol.ts`). Every request has an increasing `id`; the worker works only on the newest one and looks for a newer one between its steps. It answers twice: `result` (the advice) and then `details` (ratings of the played words, repairs), so the advice never waits. It keeps dictionaries and ratings between requests; `useSolver` restarts it once after a crash and repeats the last request.

Data files: all dictionaries and books are copied to `public/dict`. The service worker precaches the dictionaries for 4 to 8 letters and the books for 5, so these games work offline after one visit; the rest is kept once it was used (cache `first-moves`). The Contexto files (28 MB) are imported from semantic-core with `?url` (`state/semanticAssets.ts`), so their names contain a content hash; `semantic.worker.ts` downloads them with progress and keeps them itself in the cache `semantic-vectors`, because the service worker doesn't control the first visit.

`gameReducer.ts` owns the board-editing rules:
- A new word counts as `uncoloured`. Until the user confirms its colours, no advice is requested and no other word can be entered.
- A practice game (`Session.answers`) gets its colours from the reducer, and nothing can be edited. `quiet` keeps the advice and the number of words that fit hidden until the user asks.
- With `state.open`, the next board opens when all open ones are solved, and then all words get their colours on it (`opening`).
- Once a board's row is all-green (its *solve row*), **every later row on that board is derived** — recomputed via `scoreGuess` against the solved word and locked against editing. The user's own colours for those rows stay in `covered` and return if the solve row changes; rows confirmed after the solve never had any, so they are flagged in `recheck`.
- `confirmed(session)` is the game without words and boards that still wait for colours. Use it for everything that leaves the screen (text, links, comparison with a picture): those rows are stored as gray. `ready(session)` puts a loaded game into order.

Screenshots arrive by file, paste or Android's share menu (`public/sw-extra.js` is part of the service worker), are read in `reader.worker.ts` (one worker per picture, so its memory is returned) and are always shown in `ReadSheet` before anything changes.

Saved data (`state/storage.ts`, `sessionStore.ts`, `semanticSession.ts`) outlives every version of the app, so keep it readable by older and newer ones: new `Session` fields are optional, unknown or newer entries stay untouched, and the storage keys, `storageVersion 1`, `schemaVersion 1` and the cache names never change. `useAutosave` saves every change at once and takes over what another window saved instead of overwriting it.

Several windows share the settings, too: `update` in `App.tsx` changes what is stored now, not what this window once read, and keeps objects that did not change, because a new `refused` or `learned` list starts new advice.

What the user's games taught us is in the settings (`refused`, `learned`, `contextoRefused`) and goes to the workers with every request. `GameScreen` looks at each word once per visit (`seen`), so a word that the user removed from "My words" does not come back.

A solver reply belongs to one exact `GameState` (`replyState` in `useSolver`): never combine its board data with another state.

Deployment base path is derived at build time from `GITHUB_REPOSITORY` (`pagesBase()` in `vite.config.ts`): `/` for `*.github.io`, `/<repo>/` otherwise. Never hardcode a base; use `import.meta.env.BASE_URL` (see `dictUrlFor`).

Games leave and enter the app as text (`ExportSheet`, `ImportSheet`, `state/importText.ts`), or inside a link (`#/load/<text>`, `state/link.ts`; a link may only open a game, never restore other data). The import must go on reading everything that the app has ever written: the text format, the JSON of older versions and the file of "Download my data".

The command-line tools in `*/bin` and `*/tools` share `solver-core/bin/cli.ts`: it checks all options before anything runs, and `replaceFile` never leaves half a file. `solve --write` owns only the lines that begin with `#>`.

`AboutDialog` names the authors of all data, which their licences demand. "Copy for a bug report" there (`state/report.ts`) has the version, the last errors and the open game; nothing is ever sent by itself.

## Docs

`README.md` is for users, `UPDATING.md` for dependency updates and releases, `CHANGELOG.md` for every change that a user can notice. Each package has its own reference; keep it and `BENCHMARKS.md` current when the advice changes. `docs/moved` is the page for the old address if the site ever moves (tested in `pages.spec.ts`). `docs/superpowers/specs` holds the original designs. They explain why something was built and are not updated.
