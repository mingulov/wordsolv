# Changes

## 1.0.0 (2026-12-25)

The app:
- A new screen for phones held upright: all boards, the advice and the keyboard are visible without scrolling, and colours are
  marked on large tiles.
- Reads a game from a screenshot, on the device itself, and says so when something looks wrong. On Android a screenshot can be shared to the installed app.
- Your own opening words with one tap; terka, pilon, sudya («терка», «пилон», «судья») for Russian games with 5 letters.
  You can choose others: the app then suggests your first word instead of its own.
- Remembers words that your game refuses and doesn't suggest them again, also in Contexto, and learns answers that were missing
  in the dictionary. All can be changed under "My words", and those of Contexto on its page.
- The advice says why a word is good, a review shows how good the played words were, and the app points to the colour that is
  probably wrong.
- Never loses a game: every change is saved at once, several open windows don't overwrite each other, damaged entries are kept.
- Games can be saved as text and loaded on another device; all data can be downloaded, restored and deleted.
- New kinds of game: practice (the app chooses the words), hard mode, boards that open one after another, words of 9 to 11
  letters, and up to 32 boards.
- A link can contain a whole game.
- Games with 4 to 8 letters and Contexto work offline after the first visit, longer words after their first use.
- Contexto says when the numbers of a finished game no longer fit our language model, and when the browser has no room to keep
  the data.
- Colours for colour-blind people, screen reader texts, light and dark theme, Russian and English.

The advice:
- 426 words that are answers in the real games were added, and 43 that «Квордли» refuses moved to the end.
- The end of a game is calculated exactly, also when not all boards can be solved any more.
- Advice for Contexto suggests only common nouns, and no names, places or abbreviations.

For developers:
- Every pull request is tested, in a browser too, with exactly the files that get published.
- The terminal tools check their options and never leave half a file.
- `npm run solve` can write the advice into the game file, reads several games from one file, waits while an editor saves, and
  has colours for colour-blind people and plain signs for old Windows terminals.
- `docs/moved` is ready for the day when the site gets another address.
- The file format of saved games has a number, `format 1`. Older files still load.
- Removed: the slow "deep" mode (it didn't win more), and unused options of the Contexto advice.
