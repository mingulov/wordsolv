import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

// The commands as a user runs them: from another folder, with real files, output and exit codes.
const dir = mkdtempSync(join(tmpdir(), 'wordsolv-cli-'))
afterAll(() => rmSync(dir, { recursive: true }))
const tsx = createRequire(import.meta.url).resolve('tsx/cli')

function run(tool: string, args: string[], input = ''): Promise<{ code: number; out: string; err: string }> {
  return new Promise((resolve) => {
    const child = execFile(process.execPath, [tsx, join(import.meta.dirname, tool), ...args], { cwd: dir }, (error, out, err) =>
      resolve({ code: error ? Number(error.code) : 0, out, err }))
    child.stdin?.end(input)
  })
}
const file = (name: string, text: string | Uint8Array): string => {
  writeFileSync(join(dir, name), text)
  return name
}
const HEAD = 'lang ru\nlen 5\nboards 1\n'

describe.concurrent('solve', () => {
  it('writes a template into the current folder and suggests the first word', async () => {
    expect(await run('solve.ts', ['new.txt', '--init', 'ru-5x4'])).toMatchObject({ code: 0, out: expect.stringContaining('new.txt') })
    expect(readFileSync(join(dir, 'new.txt'), 'utf8')).toContain('boards 4')
    const { code, out } = await run('solve.ts', ['new.txt'])
    expect(code).toBe(0)
    expect(out).toMatch(/best next guesses:\n {3}1\. [а-я]{5} {2}opener/)
    expect(out).not.toContain('\x1b') // no colour codes in files and pipes
  })
  it('reads the game from standard input', async () => {
    expect(await run('solve.ts', ['-'], `${HEAD}терка +++++\n`)).toMatchObject({ code: 0, out: expect.stringContaining('solved all 1 board') })
  })
  it('names the row with the wrong colours, suggests nothing and fails', async () => {
    const { code, out } = await run('solve.ts', [file('wrong.txt', `${HEAD}терка ++++-\n`)])
    expect(code).toBe(1)
    expect(out).toMatch(/board 1: CONTRADICTION.*line 4/)
    expect(out).not.toContain('best next guesses')
  })
  it('never replaces a file with guesses', async () => {
    const text = `${HEAD}терка -----\n`
    expect(await run('solve.ts', [file('mine.txt', text), '--init', 'ru-5x4'])).toMatchObject({ code: 1, err: expect.stringContaining('already contains guesses') })
    expect(readFileSync(join(dir, 'mine.txt'), 'utf8')).toBe(text)
  })
  it.each([
    ['no file', [], /usage: solve/], ['an unknown option', ['new.txt', '--top', '3'], /--top/], ['two files', ['a.txt', 'b.txt'], /b\.txt/],
    ['a missing file', ['nothing.txt'], /nothing\.txt.*--init/s], ['a wrong kind of game', ['x.txt', '--init', 'ru-12x4'], /ru-12x4/],
    ['a missing folder', ['no/such/x.txt', '--init', 'ru-5x4'], /no\/such/],
  ])('explains %s in a few lines', async (_, args, message) => {
    const { code, err } = await run('solve.ts', args)
    expect(code).toBe(1)
    expect(err).toMatch(message)
    expect(err.split('\n').length).toBeLessThan(12) // no stack trace
    expect(existsSync(join(dir, 'x.txt'))).toBe(false)
  })
  it('--help is no error', async () => {
    for (const flag of ['--help', '-h']) expect(await run('solve.ts', [flag])).toMatchObject({ code: 0, out: expect.stringContaining('usage: solve') })
  })
})

describe.concurrent('bench and the build scripts check their options before they do anything', () => {
  it('plays the wanted number of games', async () => {
    expect(await run('simulate.ts', ['--lang=ru', '--len=4', '--boards=1', '--games=2', '--seed=1'])).toMatchObject({ code: 0, out: expect.stringContaining('games=2 seed=1') })
  })
  it.each([
    ['simulate.ts', ['--games', '0'], /--games/], ['simulate.ts', ['--lang', 'de'], /--lang.*en or ru/], ['simulate.ts', ['--boards', '33'], /--boards.*1.*32/],
    ['build-openers.ts', ['--games', 'abc'], /--games/], ['build-openers.ts', ['--config', 'ru-5'], /--config/], ['build-book.ts', ['--config', 'xx'], /--config/],
    ['calibrate-endgame.ts', ['--positions', 'none'], /--positions/],
  ])('%s %s', async (tool, args, message) => {
    const { code, err } = await run(tool, args)
    expect(code).toBe(1)
    expect(err).toMatch(message)
    expect(err.split('\n').length).toBeLessThan(12)
  })
})
