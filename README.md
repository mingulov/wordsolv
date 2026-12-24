# wordsolv

Suggests the best next word in Wordle, in games with several boards at once (Quordle, «Квордли») and in Contexto. You play in
your usual app and mark the words and colours here, or upload a screenshot.

**Open it: <https://mingulov.github.io/wordsolv/>.** It works on a phone and on a computer, without an account, and after the
first visit also without internet. Games and pictures never leave your device.

English and Russian, 4 to 11 letters, 1 to 32 boards, also in hard mode or with boards that open one after another. Without
another game at hand, the app can choose the words itself for practice. Made above all for «Квордли» (Russian, 5 letters, 4 boards): in 1000
simulated games it won 999, with 7.2 guesses of 9 on average ([all measurements](packages/solver-core/BENCHMARKS.md)).

## Как пользоваться

1. Откройте <https://mingulov.github.io/wordsolv/>. Чтобы приложение было под рукой, выберите в меню браузера «Добавить на
   главный экран».
2. Выберите игру или нажмите «Со снимка экрана»: слова и цвета прочитаются с картинки сами. Проверьте их, особенно слова в
   пунктирной рамке. На Android снимок можно отправить в установленное приложение кнопкой «Поделиться».
3. Нажмите на предложенное слово или введите своё, сыграйте его в игре и отметьте здесь цвета: нажимайте на буквы, потом
   «Готово». Появится следующий совет.
4. Ошиблись? Нажмите на строку, чтобы исправить цвета. Если к цветам не подходит ни одно слово, приложение подскажет, какой из
   них, скорее всего, неверен.
5. Всегда начинаете с одних и тех же слов? Кнопка «Мои слова» введёт их сразу, а в меню игры их можно поменять. Первое из них приложение и посоветует вместо «терки».
6. Игра не принимает слово? Нажмите «Отмена», а затем «Игра его не принимает»: больше оно не появится в советах.
7. Для Contexto вводите слово и номер, который назвала игра, или вставьте всю страницу игры целиком.

Игры сохраняются сами. «Сохранить текстом» в меню игры и «Загрузить сохранённую игру» на первой странице переносят игру на
другое устройство; там же можно отправить ссылку, которая сразу откроет игру.

В «Другой игре» есть слова из 4–11 букв, до 32 полей, сложный режим, поля, которые открываются по очереди, и тренировка: в
ней слова загадывает само приложение, а совет показывает, только если попросить.

## How to use it

1. Open the address above. "Add to Home screen" in the browser's menu makes it an app.
2. Choose a game, or load a screenshot: words and colours are read from the picture. Check them, above all the words in a
   dashed frame.
3. Tap a suggested word or type your own, play it in the game, and mark its colours here: tap the letters, then "Done".
4. Tap a row to correct its colours. If no word fits, the app says which colour is probably wrong.
5. You always start with the same words? "My words" enters them all at once. Change them in the game menu; the app then
   suggests the first of them instead of its own first word.
6. The game refuses a word? Press "Cancel", then "The game refuses it": it will not be suggested again.
7. For Contexto, enter a word and the number that the game gave, or paste the whole page of the game.

The language of the app is in the settings.

## For developers

Needs Node 22.22.2 or newer (we use the version in `.nvmrc`).

```bash
npm install
npm run dev                            # the app on http://localhost:5173
npm test                               # all unit tests, about a minute
npm run typecheck
npm run e2e -w @wordsolv/web           # builds the app and tests it in a browser (once: npx playwright install chromium)
npm run solve -- game.txt              # advice in a terminal
npm run solve-semantic -- game.txt     # the same for Contexto
npm run bench -- --lang ru --len 5 --boards 4 --games 100 --seed 1
```

| Folder | |
|---|---|
| [`packages/solver-core`](packages/solver-core/README.md) | chooses the next word; dictionaries; terminal tools; format of saved games |
| [`packages/semantic-core`](packages/semantic-core/README.md) | the same for Contexto |
| [`packages/screen-reader`](packages/screen-reader/tools/README.md) | reads screenshots, without a server and without an OCR library |
| `apps/web` | the app: React, Vite, Web Workers, installable and offline |

[CLAUDE.md](CLAUDE.md) describes the architecture and the rules that a change must keep, [UPDATING.md](UPDATING.md) how to
update dependencies and publish, [CHANGELOG.md](CHANGELOG.md) what changed. The documents in `docs/superpowers/specs` are the
original designs; where they differ from the code, the code is right.

### Your own copy

Fork the repository and choose "GitHub Actions" in Settings → Pages. Every push to `main` is tested and published. The address
inside the app follows from the name of the repository.

## Licence

The program is under the [MIT licence](LICENSE). The data has its own licences: the game dictionaries are CC BY-SA 4.0, the
Contexto model CC BY 4.0. Authors and details: [dictionaries](packages/solver-core/dict/SOURCES.md),
[Contexto](packages/semantic-core/dict/SOURCES.md).
