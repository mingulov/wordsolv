# How the reader was made, and how to check it

`letters/ru.json` and `letters/en.json` are two very small neural networks (400 inputs, 32 hidden units, one byte per
weight). They were trained only on letters drawn by a browser in about 40 free fonts; no screenshot of anyone's game was used.

Check the reader after any change. It draws made-up games in many layouts, colours and compressions, with fonts that
were never used for training, and prints every mistake:

```bash
cd packages/screen-reader
npx tsx tools/check.ts --seed 1                                # with the fonts of this computer
npx tsx tools/check.ts --seed 2 --fonts <fonts> --save <out>   # with downloaded fonts; keeps the pictures that were read wrongly
```

Always look at a seed that you did not use while changing the code. Last result: 52 of 52 (seeds 18 and 19, 26 games each).

Train again (only needed for a new alphabet; the fonts are packages of `@fontsource`, listed below):

```bash
npm install --prefix <somewhere> @fontsource/{arimo,comfortaa,commissioner,exo-2,fira-sans,geologica,golos-text,ibm-plex-sans,inter,jost,manrope,montserrat,mulish,noto-sans,nunito,onest,open-sans,oswald,play,pt-sans,pt-serif,raleway,roboto,roboto-condensed,roboto-mono,roboto-slab,rubik,russo-one,source-sans-3,wix-madefor-text}
npx tsx tools/draw-letters.mjs <somewhere>/node_modules/@fontsource <drawn>
npx tsx tools/train.ts <drawn> --lang ru
```
