import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const tsx = createRequire(import.meta.url).resolve('tsx/cli')

/** Runs the command with the game on standard input. */
function run(args: string[], input = ''): Promise<{ code: number; out: string; err: string }> {
  return new Promise((resolve) => {
    const child = execFile(process.execPath, [tsx, join(import.meta.dirname, 'solve-semantic.ts'), ...args], (error, out, err) =>
      resolve({ code: error ? Number(error.code) : 0, out, err }))
    child.stdin?.end(input)
  })
}

describe.concurrent('solve-semantic', () => {
  it('uses lines with notes, names the ignored ones and gives the wanted number of words', async () => {
    const { code, out, err } = await run(['-', '--top', '3'], 'вода 299 # my note\nснег 206\nпросто текст\n')
    expect(code).toBe(0)
    expect(out).toContain('words: 2   best number: 206')
    expect(out.match(/^ \d\. /gm)).toHaveLength(3)
    expect(err).toContain('3: просто текст')
  })
  it('says solved only when it is', async () => {
    expect((await run(['-'], 'вода 1\n')).out).toContain('solved')
    expect((await run(['-'], 'вода 2\n')).out).not.toContain('solved')
  })
  it.each([
    [['-', '--top', 'abc'], '', /--top/], [['-', '--top', '0'], '', /--top/], [['-', '--provider', 'other'], '', /--provider.*contextno-ru/],
    [['nothing.txt'], '', /nothing\.txt/], [[], '', /usage: solve-semantic/],
    [['-'], '{"schemaVersion":1,"providerId":"other","observations":[],"rejected":[]}', /saved for "other"/],
  ])('%j is an error', async (args, input, message) => {
    const { code, err } = await run(args, input)
    expect(code).toBe(1)
    expect(err).toMatch(message)
    expect(err.split('\n').length).toBeLessThan(10)
  })
})
