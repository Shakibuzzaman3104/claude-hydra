import { expect, test } from 'claude-code/testing'
import type { EngineInterface } from 'claude-code'

import { runControl } from './lib/control'
import { editedLine, listRuns, outsideFiles, relativeTo, withOutsideFiles } from './lib/format'
import { runRounds } from './lib/rounds'
import { createGate, gate, reportPaths, SHELL_MARK } from './lib/runtime'
import type { HeadRun } from '../types'

test('resumed Heads pass fresh Heads while keeping their own order', async () => {
  const gate = createGate(1)
  await gate.enter()
  const started: string[] = []
  const enter = (id: string, priority: boolean) => gate.enter(priority, id).then(() => { started.push(id) })
  const fresh = enter('fresh', false)
  const first = enter('resume1', true)
  const second = enter('resume2', true)
  expect(gate.position('fresh')).toBe(3)
  gate.leave()
  await first
  gate.leave()
  await second
  gate.leave()
  await fresh
  gate.leave()
  expect(started).toEqual(['resume1', 'resume2', 'fresh'])
  expect(gate.active).toBe(0)
})

test('list rows show the actual queue position and hunt', () => {
  const run = { id: 'fix', task: 'work', model: 'm', state: 'queued', turns: 0, hunt: 'issue-fix' } as HeadRun
  const text = listRuns([run], 0, () => true, () => 3, 10)
  expect(text).toContain('queued · 3rd in line, 10 slots all busy')
  expect(text).toContain('hunt issue-fix')
})

test('control list names the slot cap and the hunt report path', async () => {
  const $ = { state: { get: async (ref: { key: string }) => ({ value: ref.key === 'runs' ? [] : null, version: 1 }) }, clock: { now: async () => 0 }, env: { get: async (name: string) => name === 'HOME' ? '/home/test' : undefined }, session: { id: async () => 'session' } } as unknown as EngineInterface
  const result = await runControl($, { action: 'list' }, { defaultEngine: 'commandcode', defaultHead: 'm', defaultEffort: 'auto', isAutoDefault: false })
  expect('result' in result && result.result).toContain(`${gate.limit} slots`)
  expect('result' in result && result.result).toContain('/.claude/hydra/hunts/session/<hunt>/<head>.md')
})

test('path normalization removes duplicate spellings and resolves parent segments', () => {
  expect(relativeTo('/hydra-test/project', '/hydra-test/project/src/../file')).toBe('file')
  expect(outsideFiles('/hydra-test/project', ['/hydra-test/project/src/../file'])).toEqual([])
  expect(editedLine('/hydra-test/project', ['/hydra-test/project/file', '/hydra-test/project/src/../file'])).toBe('edited (1): file')
})

test('real paths unify aliases and missing children in reports', async () => {
  const $ = { fs: { stat: async (path: string) => {
    if (path.toLowerCase() === '/project') return { realPath: '/Project' }
    if (path.toLowerCase() === '/project/file') return { realPath: '/Project/File' }
    throw new Error('missing')
  } } } as unknown as EngineInterface
  const [root, first, second, missing] = await reportPaths($, ['/Project', '/project/file', '/Project/File', '/project/missing/file'])
  expect(relativeTo(root!, missing!)).toBe('missing/file')
  expect(outsideFiles(root!, [first!, second!, missing!])).toEqual([])
  expect(editedLine(root!, [first!, second!])).toBe('edited (1): File')
  const report = '⚠ WROTE OUTSIDE THE PROJECT (1): /project/file\nedited (1): file\n--- head report ---\n⚠ WROTE OUTSIDE THE PROJECT (1): keep'
  expect(withOutsideFiles(report, root!, [first!], [])).toBe('edited (1): file\n--- head report ---\n⚠ WROTE OUTSIDE THE PROJECT (1): keep')
  expect(withOutsideFiles('edited (1): a', root!, ['/Else/file'], [])).toContain('WROTE OUTSIDE THE PROJECT (1): /Else/file')
})

test('case-sensitive paths remain distinct', async () => {
  const $ = { fs: { stat: async (path: string) => ({ realPath: path }) } } as unknown as EngineInterface
  const [root, inside, outside] = await reportPaths($, ['/Project', '/Project/file', '/project/file'])
  expect(outsideFiles(root!, [inside!, outside!])).toEqual(['/project/file'])
  expect(editedLine(root!, [inside!, outside!])).toBe('edited (2): file, /project/file')
})

test('shell rules apply to both first and resumed rounds', async () => {
  for (const resume of [undefined, 'session']) {
    let prompt = ''
    await runRounds({
      task: `work${SHELL_MARK}`, maxTurns: 10, minutes: 1, outer: new AbortController().signal, resume,
      runRound: async round => { prompt = round.prompt; return { finalText: 'HEAD DONE', code: 0, subtype: 'success', sessionId: 'session', errors: '' } },
      turns: () => 1, calls: () => 1, denied: () => [], sleep: (_ms, signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))),
    })
    expect(prompt).toContain('writing files through the shell inside your folders is allowed')
    expect(prompt).not.toContain('never through shell redirection')
    expect(prompt).not.toContain(SHELL_MARK)
  }
})
