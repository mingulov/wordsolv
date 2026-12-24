import { execFile, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'

// The commands as a user runs them: from another folder, with real files, output and exit codes.
const dir = mkdtempSync(join(tmpdir(), 'wordsolv-cli-'))
afterAll(() => rmSync(dir, { recursive: true }))
const tsx = createRequire(import.meta.url).resolve('tsx/cli')

const { FORCE_COLOR: _, ...env } = process.env

function run(tool: string, args: string[], input = '', more: NodeJS.ProcessEnv = {}): Promise<{ code: number; out: string; err: string }> {
  return new Promise((resolve) => {
    const child = execFile(process.execPath, [tsx, join(import.meta.dirname, tool), ...args], { cwd: dir, env: { ...env, ...more } }, (error, out, err) =>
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
  it('reads several games from one file and counts the lines of the whole file', async () => {
    const { code, out, err } = await run('solve.ts', [file('two.txt', `${HEAD}терка +++++\n=====\n${HEAD}пилон ++++\n===\n${HEAD}\n`)])
    expect(code).toBe(1)
    expect(out).toMatch(/game 1.*solved all 1 board.*game 2.*game 3.*best next guesses/s)
    expect(err).toMatch(/^error: game 2: line 9: /)
  })
  it('--write puts the advice into the file, and replaces it the next time', async () => {
    const mine = `${HEAD}терка ----- # my note`
    const name = file('written.txt', `${mine}\n\n`)
    const read = (): string => readFileSync(join(dir, name), 'utf8')
    expect(await run('solve.ts', [name, '--write'])).toMatchObject({ code: 0 })
    const first = read()
    expect(first.startsWith(`${mine}\n\n#> `)).toBe(true)
    expect(first).toMatch(/\n#> best next guesses:\n#> +1\. [а-я]{5} /)
    expect(first).not.toContain('\x1b')
    await run('solve.ts', [name, '--write'])
    expect(read()).toBe(first)
    file(name, `${first}пилон +++++\n`) // a new guess below the advice
    await run('solve.ts', [name, '--write'])
    expect(read().startsWith(`${mine}\n\nпилон +++++\n\n#> `)).toBe(true)
    expect(read()).toContain('#> solved all 1 board')
    expect(read().match(/#> .*best next/g)).toBeNull()
  })
  it('--write never touches a file that it cannot read', async () => {
    const bytes = Buffer.from([...Buffer.from(HEAD), 0xf2, 0xe5, 0xf0, 0xea, 0xe0]) // Windows-1251
    expect(await run('solve.ts', [file('old.txt', bytes), '--write'])).toMatchObject({ code: 1, err: expect.stringContaining('UTF-8') })
    expect(readFileSync(join(dir, 'old.txt'))).toEqual(bytes)
    expect(await run('solve.ts', ['-', '--write'], HEAD)).toMatchObject({ code: 1, err: expect.stringContaining('--write') })
  })
  it('--watch --write answers every change once, also when the editor saves in several steps', async () => {
    const name = file('watched.txt', HEAD)
    const child = spawn(process.execPath, [tsx, join(import.meta.dirname, 'solve.ts'), name, '--watch', '--write', '--delay', '2'], { cwd: dir, env })
    let out = ''
    child.stdout.on('data', (d: Buffer) => { out += d.toString() })
    const answers = (): number => out.split('watching watched.txt').length - 1
    try {
      await vi.waitFor(() => expect(answers()).toBe(1), { timeout: 20_000 })
      file(name, `${HEAD}терка --`)
      await new Promise((resolve) => setTimeout(resolve, 1200))
      file(name, `${HEAD}терка -----\n`)
      await vi.waitFor(() => expect(answers()).toBe(2), { timeout: 20_000 })
      await new Promise((resolve) => setTimeout(resolve, 3500)) // its own change of the file is no reason to answer again
      expect(answers()).toBe(2)
      expect(readFileSync(join(dir, name), 'utf8')).toMatch(/^lang ru.*терка -----\n\n#> /s)
    } finally {
      child.kill()
    }
  }, 60_000)
  it('has orange and blue, and signs for old terminals', async () => {
    const text = `${HEAD}терка +*---\n`
    const colours = (args: string[]) => run('solve.ts', ['-', ...args], text, { FORCE_COLOR: '1' }).then((r) => r.out)
    expect(await colours([])).toContain('\x1b[42;30mт\x1b[0m\x1b[43;30mе')
    expect(await colours(['--colorblind'])).toContain('\x1b[48;5;208;30mт\x1b[0m\x1b[48;5;75;30mе')
    const done = `${HEAD}терка +*---\nпилон +++++\n`
    expect((await run('solve.ts', ['-'], done)).out).toMatch(/[→✓🎉]/u)
    expect((await run('solve.ts', ['-', '--ascii'], done)).out).toMatch(/^[\x20-\x7eа-я\n]+$/)
  })
  it.each([
    ['no file', [], /usage: solve/], ['an unknown option', ['new.txt', '--top', '3'], /--top/], ['two files', ['a.txt', 'b.txt'], /b\.txt/],
    ['a missing file', ['nothing.txt'], /nothing\.txt.*--init/s], ['a wrong kind of game', ['x.txt', '--init', 'ru-12x4'], /ru-12x4/],
    ['a wrong delay', ['new.txt', '--watch', '--delay', 'x'], /--delay/], ['a delay without --watch', ['new.txt', '--delay', '1'], /--watch/],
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
