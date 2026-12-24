# Updating dependencies

On the first days of a month, Dependabot opens a pull request with all compatible updates, and separate ones for new major
versions and for the GitHub Actions.

1. **Compatible updates:** wait for the checks `check` and `app`. If both are green, merge. The site is published by itself a
   few minutes later; open it once and look at a game.
2. **A new major version:** read its notes for removed options first. Then the same.
3. Merge by hand. A merge made by a workflow does not start the publication.

The checks build the app exactly as it is published and try it in a browser: both kinds of advice, reading a picture, all data
files, offline use, the change from one version to the next, and a broken version that is replaced by a good one.

## If something fails

- **An update breaks a check:** close the pull request with the comment `@dependabot ignore this major version` (or `minor`),
  and try again with the next one. Never delete `package-lock.json`: that updates everything at once.
- **"Cannot find module … linux-x64" after `npm ci`:** a download failed silently. Run the job again.
- **`games.test.ts` in solver-core fails:** an update must never change the advice. Do not accept the new snapshot.
- **The published site is broken:** `git revert` the merge and push. Open apps take the good version with the next visit.
- **`npm audit` complains:** the check fails only for packages that users get. Alerts of build tools can wait for the next
  update. Never run `npm audit fix --force`: it goes back to old versions.
- **Dependabot is silent:** it stops when its pull requests stay untouched for 90 days. Merge or close them, and it goes on.

## What needs a hand one day

| When | What |
|---|---|
| before April 2028 | Node 24 loses support: change `.nvmrc`, and `engines` in `package.json` |
| when GitHub announces the end of `ubuntu-26.04` | the three `runs-on` lines in `.github/workflows/deploy-pages.yml` |
| when a new Vite refuses a browser version | `build.target` in `apps/web/vite.config.ts`; older phones then lose the app |

The dictionaries, the Contexto model and the letter networks are finished files in the repository. No update rebuilds them.

## If the site gets another address

Installed apps and saved games belong to the old address, and no browser moves them. So let the old address say goodbye:

1. Publish the app at the new address.
2. Put that address into the link in `docs/moved/index.html`.
3. Publish only the two files of `docs/moved` at the old address, for at least a year. They remove the stored app, offer the
   saved games as a file, and lead to the new address, where "Load a saved game" reads that file.

A browser test installs the app and then puts these two files in its place, so they are known to work.

## Publishing a version

1. Change `version` in `apps/web/package.json` (the app shows it in "О программе") and run `npm install`.
2. Add the changes to `CHANGELOG.md`, and merge.
3. `gh release create v1.0.1 --title 1.0.1 --notes "Updated dependencies."`
