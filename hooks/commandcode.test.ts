/**
 * @author Shakib
 * @since 19/11/26
 */
import { expect, test } from 'claude-code/testing'
import type { EngineInterface } from 'claude-code'
import { commandcodeEfforts, findEnvFile, PROJECT_DENY, retryNetwork, runRound, runRoundAt, SEARCH_DENY, sessionReport, TEMP_RULE } from './engines/commandcode'
import { resetPlatform } from './lib/platform'
import { runRounds } from './lib/rounds'

/** A process whose output is delivered as Command Code's JSON lines. */
const stream = (lines: object[], after?: () => void, idle = false) => {
  let wake: (() => void) | undefined
  const child = {
    index: 0,
    result: Promise.resolve({ code: 0 }),
    async next() {
      if (this.index < lines.length) return { done: false, value: { stream: 'stdout', text: JSON.stringify(lines[this.index++]) + '\n' } }
      after?.()
      if (idle) {
        wake?.()
        return new Promise<never>(() => undefined)
      }
      return { done: true, value: undefined }
    },
    async return() { return { done: true, value: undefined } },
  }
  return { clock: { now: async () => 0, sleep: (_ms: number, { signal }: { signal: AbortSignal }) => new Promise<void>((resolve, reject) => { wake = resolve; signal.addEventListener('abort', reject, { once: true }) }) }, env: { get: async () => undefined }, process: { run: async () => ({ stdout: 'Darwin\n', exitCode: 0 }), spawn: () => child } } as unknown as EngineInterface
}

const args = { prompt: 'task', model: 'm', maxTurns: 10, cwd: '/p', addDirs: [] }
const start = (id: string) => ({ type: 'event', event: { type: 'run_start', sessionId: id } })
const end = (text: string) => ({ type: 'event', event: { type: 'run_end', result: { finalText: text } } })

test('each round maps requested effort and remembers a model fallback', () => {
  const efforts = commandcodeEfforts()
  expect(efforts.get(efforts.requested('medium'))).toBe('high')
  efforts.set('high', 'max')
  expect(efforts.get(efforts.requested('medium'))).toBe('max')
  expect(efforts.get(efforts.requested('low'))).toBe('low')
})

test('an unsupported effort on resume retries in the same session', async () => {
  resetPlatform()
  const $ = stream([])
  const calls: string[][] = []
  $.process.spawn = ((options: { argv: readonly string[] }) => {
    calls.push([...options.argv])
    const first = calls.length === 1
    let sent = false
    return {
      result: Promise.resolve({ code: first ? 1 : 0 }),
      next: async () => sent ? { done: true } : (sent = true, { done: false, value: { stream: first ? 'stderr' : 'stdout', text: first ? 'Unknown effort "medium". Supported: off, low, high, max.' : JSON.stringify(end('HEAD DONE')) + '\n' } }),
      return: async () => ({ done: true }),
    }
  }) as unknown as typeof $.process.spawn
  const result = await runRoundAt($, { ...args, effort: 'medium', resume: 'own' }, new AbortController().signal, async () => undefined, async () => undefined)
  expect(result.effort).toBe('high')
  expect(calls.map(call => call[call.indexOf('--resume') + 1])).toEqual(['own', 'own'])
  expect(calls.map(call => call[call.indexOf('--effort') + 1])).toEqual(['medium', 'high'])
  resetPlatform()
})

test('network failures resume twice with backoff and remaining turns', async () => {
  const calls: { prompt: string; maxTurns: number; resume?: string }[] = []
  const delays: number[] = []
  let turns = 0
  let retries = 0
  const result = await retryNetwork({ prompt: 'task', maxTurns: 10 }, new AbortController().signal, () => turns, async round => {
    calls.push(round)
    turns++
    return { code: calls.length < 3 ? 6 : 0, sessionId: 'own', finalText: '', errors: calls.length < 3 ? 'Error: Unable to connect to the API. Please check your network connection.' : '' }
  }, async ms => { delays.push(ms) }, () => { retries++ })
  expect(result.code).toBe(0)
  expect(delays).toEqual([30_000, 60_000])
  expect(calls.map(call => [call.resume, call.maxTurns])).toEqual([[undefined, 10], ['own', 9], ['own', 8]])
  expect(calls[1]!.prompt).toContain('network cut you off')
  expect(retries).toBe(2)
  expect(TEMP_RULE).toContain('never the engine scratchpad or /tmp')
})

test('network retries ignore other failures and respect aborts', async () => {
  for (const failure of [
    { code: 6, signal: undefined, errors: 'another error' },
    { code: 6, signal: 'idle', errors: 'Unable to connect to the API' },
  ]) {
    let calls = 0
    await retryNetwork({ prompt: 'task', maxTurns: 2 }, new AbortController().signal, () => 0, async () => {
      calls++
      return { ...failure, sessionId: 'own', finalText: '' }
    }, async () => undefined, () => undefined)
    expect(calls).toBe(1)
  }
  const controller = new AbortController()
  let calls = 0
  await retryNetwork({ prompt: 'task', maxTurns: 2 }, controller.signal, () => 0, async () => {
    calls++
    return { code: 6, sessionId: 'own', finalText: '', errors: 'Unable to connect to the API' }
  }, async () => { controller.abort() }, () => undefined)
  expect(calls).toBe(1)
})

test('idle watchdog retains the session and names the running shell command', async () => {
  resetPlatform()
  const tool = { type: 'event', event: { type: 'tool_running', toolCallId: 'call', toolName: 'Shell', input: { command: 'find ~/.gradle -name x' } } }
  const round = await runRound(stream([start('own'), tool], undefined, true), args, new AbortController().signal, async () => undefined)
  expect(round.signal).toBe('idle')
  expect(round.sessionId).toBe('own')
  expect(round.errors).toContain('stalled: no output for 10 min while running $ find ~/.gradle -name x')
  resetPlatform()
})

test('idle watchdog reports silence without an in-flight call', async () => {
  resetPlatform()
  const round = await runRound(stream([start('own')], undefined, true), args, new AbortController().signal, async () => undefined)
  expect(round.signal).toBe('idle')
  expect(round.sessionId).toBe('own')
  expect(round.errors).toBe('stalled: no output for 10 min')
  resetPlatform()
})

test('parallel streams retain their own session and text even when the result names another session', async () => {
  resetPlatform()
  const seen: string[] = []
  const run = (id: string, other: string) => runRound(stream([start(id), end(`report ${id}`), { type: 'result', sessionId: other, finalText: `report ${other}`, subtype: 'success' }]), args, new AbortController().signal, async () => undefined, async session => { seen.push(session) })
  const [a, b] = await Promise.all([run('a', 'b'), run('b', 'a')])
  expect([a.sessionId, a.finalText, b.sessionId, b.finalText]).toEqual(['a', 'report a', 'b', 'report b'])
  expect(seen.sort()).toEqual(['a', 'b'])
  const unknown = await runRound(stream([{ type: 'result', sessionId: 'other', finalText: 'other report' }]), args, new AbortController().signal, async () => undefined)
  expect([unknown.sessionId, unknown.finalText]).toEqual([undefined, ''])
  resetPlatform()
})

test('a timeout retains the streamed session and resumes it for a handoff', async () => {
  resetPlatform()
  const outer = new AbortController()
  let timeout: (() => void) | undefined
  const resumes: (string | undefined)[] = []
  const ended = await runRounds({
    task: 'task', maxTurns: 10, minutes: 30, outer: outer.signal, turns: () => 0, calls: () => 0, denied: () => [],
    sleep: (_ms, signal) => new Promise<void>((resolve, reject) => { if (!timeout) timeout = resolve; signal.addEventListener('abort', reject, { once: true }) }),
    runRound: async (round, signal) => {
      resumes.push(round.resume)
      if (round.resume) return { finalText: 'handoff', sessionId: round.resume, code: 0, subtype: 'success', errors: '' }
      return runRound(stream([start('own')], () => timeout?.()), { ...args, ...round }, signal, async () => undefined)
    },
  })
  expect(ended.ending).toBe('timeout')
  expect(ended.sessionId).toBe('own')
  expect(ended.round.finalText).toBe('handoff')
  expect(resumes).toEqual([undefined, 'own'])
  resetPlatform()
})

test('session reports request the named transcript and preserve its cost, edits and denials', async () => {
  resetPlatform()
  const requests: string[][] = []
  const $ = { plugin: { root: '/plugin' }, env: { get: async () => undefined }, process: { run: async (argv: string[]) => {
    if (argv[0] === 'uname') return { stdout: 'Darwin\n', exitCode: 0 }
    if (argv.includes('--version')) return { stdout: 'Python 3.12.0', stderr: '', exitCode: 0 }
    requests.push(argv)
    return { stdout: JSON.stringify({ usd: 0.25, files: ['strings.xml'], denied: [{ tool: 'edit_file', target: '.env', text: 'Blocked by permission deny rule' }], toolCalls: 2 }), exitCode: 0 }
  } } } as unknown as EngineInterface
  const report = await sessionReport($, 'own', 123)
  expect(requests[0]?.slice(-3)).toEqual(['--report', 'own', '123'])
  expect(report).toMatchObject({ usd: 0.25, files: ['strings.xml'], denied: [{ target: '.env' }] })
  resetPlatform()
})

test('only exact environment templates leave search enabled', async () => {
  let names = ['.env.example', '.env.sample', '.env.template', '.env.dist']
  const $ = { process: { run: async (argv: string[]) => {
    const excluded = argv.flatMap((arg, i) => arg === '!' && argv[i + 1] === '-name' ? [argv[i + 2]] : [])
    const found = names.find(name => (name === '.env' || name.startsWith('.env.')) && !excluded.includes(name))
    return { stdout: found ? `/p/${found}\n` : '', exitCode: 0 }
  } } } as unknown as EngineInterface
  expect(await findEnvFile($, ['/p'])).toBeUndefined()
  for (const name of ['.env', '.env.local', '.env.production', '.env.example.local']) {
    names = [name]
    expect(await findEnvFile($, ['/p'])).toBe(`/p/${name}`)
  }
  expect(PROJECT_DENY).toContain('Read(.env.*)')
  expect(SEARCH_DENY).toBe('Grep')
})
