# Changes

## 1.0.0 (not released yet)

The app:
- A new screen for phones held upright: all boards, the advice and the keyboard are visible without scrolling, and colours are
  marked on large tiles.
- Reads a game from a screenshot, on the device itself. On Android a screenshot can be shared to the installed app.
- Your own opening words with one tap; terka, pilon, sudya («терка», «пилон», «судья») for Russian games with 5 letters.
- The advice says why a word is good, a review shows how good the played words were, and the app points to the colour that is
  probably wrong.
- Never loses a game: every change is saved at once, several open windows don't overwrite each other, damaged entries are kept.
- Games can be saved as text and loaded on another device; all data can be downloaded, restored and deleted.
- Every kind of game works offline after the first visit.
- Colours for colour-blind people, screen reader texts, light and dark theme, Russian and English.

The advice:
- 426 words that are answers in the real games were added, and 43 that «Квордли» refuses moved to the end.
- The end of a game is calculated exactly, also when not all boards can be solved any more.
- Advice for Contexto suggests only common nouns, and no names, places or abbreviations.

For developers:
- Every pull request is tested, in a browser too, with exactly the files that get published.
- The terminal tools check their options and never leave half a file.
- The file format of saved games has a number, `format 1`. Older files still load.
- Removed: the slow "deep" mode (it didn't win more), and unused options of the Contexto advice.
