/**
 * @author Shakib
 * @since 11/11/26
 */
import { expect, test } from 'claude-code/testing'

import { DEFAULT_LENS, HUNT_MAX_HEADS, VERDICT_SCHEMA, fixTask, formatHunt, headKey, outsidePathNotes, parseHunt, refuteTask, runHunt, statusOf, verdictOf } from './lib/hunt'
import { untilStopped } from './lib/launch'
import type { HeadCall, HeadOutcome, HeadRan, HuntPlan, HuntSteps } from './lib/hunt'

const ran = (extra: Partial<HeadRan> = {}): HeadRan => ({ engine: 'author', isDone: true, files: [], summary: 'done', isResumable: true, ...extra })
const plan = (extra: Partial<HuntPlan> = {}): HuntPlan => ({ name: 'hunt', shared: '', heads: [{ name: 'one', task: 'work' }], fresh: false, ...extra })
const outcome = (extra: Partial<HeadOutcome> = {}): HeadOutcome => ({ name: 'one', engine: 'author', status: 'done', isCached: false, files: [], summary: 'done', ...extra })
const fake = (p: HuntPlan, answers: Record<string, HeadRan | Promise<HeadRan> | Error> = {}) => {
  const calls: HeadCall[] = []
  const saved: string[] = []
  const steps: HuntSteps = {
    plan: p, cache: {},
    runHead: async call => { calls.push(call); const answer = answers[call.name]; if (answer instanceof Error) throw answer; return answer ? await answer : ran() },
    refuterEngine: () => 'reviewer',
    save: async key => { saved.push(key) },
    isAborted: () => false,
  }
  return { steps, calls, saved }
}
const broken = { verdict: 'broken', problems: [{ file: 'a', line: 2, problem: 'wrong', severity: 'high' }], checked: ['a'] }

test('the parser reports invalid hunt names and head lists', async () => {
  expect(parseHunt({ heads: [] })).toEqual({ deny: 'A hunt needs a `name`: lowercase letters, digits and dashes, up to 30 (it names the Heads and the cache).' })
  expect(parseHunt({ name: 'bad!', heads: [] })).toEqual({ deny: 'A hunt needs a `name`: lowercase letters, digits and dashes, up to 30 (it names the Heads and the cache).' })
  expect(parseHunt({ name: 'x', heads: [] })).toEqual({ deny: '`heads` must list 1 to 24 Heads, each with a `task`.' })
  expect(parseHunt({ name: 'x', heads: [null] })).toEqual({ deny: '`heads` must list 1 to 24 Heads, each with a `task`.' })
  expect(parseHunt({ name: 'x', heads: Array.from({ length: HUNT_MAX_HEADS + 1 }, () => ({})) })).toEqual({ deny: 'A hunt takes at most 24 Heads; split it into two hunts.' })
  expect(parseHunt({ name: 'x', heads: [{ task: ' ' }] })).toEqual({ deny: 'Head 1 has no `task`.' })
})

test('head names are normalized unique and avoid reserved endings', async () => {
  expect(parseHunt({ name: 'x', heads: [{ task: 'x', name: 'bad!' }] })).toEqual({ deny: 'Head 1: `name` must be lowercase letters, digits and dashes, up to 20.' })
  expect(parseHunt({ name: 'x', heads: [{ task: 'x', name: 'X-1' }, { task: 'y' }] })).toEqual({ plan: { name: 'x', shared: '', heads: [{ name: 'x-1', task: 'x' }, { name: 'x-2', task: 'y' }], fresh: false } })
  expect(parseHunt({ name: 'x', heads: [{ task: 'x' }, { task: 'y', name: 'X-1' }] })).toEqual({ deny: 'Two Heads are named "x-1"; names must differ.' })
  for (const name of ['a-fix', 'a-r12', 'a-json', 'a-json2']) expect(parseHunt({ name: 'x', heads: [{ name, task: 'x' }] })).toEqual({ plan: { name: 'x', shared: '', heads: [{ name: `${name}-h`, task: 'x' }], fresh: false }, notes: [`note: Head 1 renamed ${name} → ${name}-h (names ending -fix, -rN or -jsonN are kept for Hydra's follow-up Heads)`] })
  expect(parseHunt({ name: 'x', heads: [{ name: 'abcdefghijklmnop-fix', task: 'x' }] })).toMatchObject({ plan: { heads: [{ name: 'abcdefghijklmnop-f-h' }] } })
  expect(parseHunt({ name: 'x', heads: [{ name: 'a-fix', task: 'x' }, { name: 'a-fix', task: 'y' }] })).toMatchObject({ plan: { heads: [{ name: 'a-fix-h' }, { name: 'a-fix-2-h' }] } })
  expect(parseHunt({ name: 'abcdefghijklmnopq', heads: [{ task: 'x' }] })).toMatchObject({ plan: { heads: [{ name: 'abcdefghijklmnop-1' }] } })
})

test('the parser copies usable fields and handles refute and fresh', async () => {
  const input = { name: ' X ', shared: ' context ', heads: [{ task: ' work ', engine: ' e ', model: ' ', effort: ' high ', check: ' test ', cwd: ' /p ', files: [' a ', '', 1], addDirs: [' '], writeDirs: [' b '], shell: true, checkMinutes: 2, maxTurns: -1, maxMinutes: 3 }], refute: { lenses: [' a ', 'a', 'b'], fix: false }, fresh: true }
  expect(parseHunt(input)).toEqual({ plan: { name: 'x', shared: 'context', heads: [{ name: 'x-1', task: 'work', engine: 'e', effort: 'high', check: 'test', cwd: '/p', files: ['a'], writeDirs: ['b'], shell: true, checkMinutes: 2, maxMinutes: 3 }], refute: { lenses: ['a', 'b'], fix: false }, fresh: true } })
  expect(parseHunt({ name: 'x', heads: [{ task: 'x' }], refute: true })).toMatchObject({ plan: { refute: { lenses: [DEFAULT_LENS], fix: true } } })
  expect(parseHunt({ name: 'x', heads: [{ task: 'x' }], refute: {} })).toMatchObject({ plan: { refute: { lenses: [DEFAULT_LENS], fix: true } } })
  expect(parseHunt({ name: 'x', heads: [{ task: 'x' }], refute: false })).toEqual({ plan: { name: 'x', shared: '', heads: [{ name: 'x-1', task: 'x' }], fresh: false } })
  expect(parseHunt({ name: 'x', heads: [{ task: 'x' }], refute: 1 })).toEqual({ deny: '`refute` must be true or { lenses, fix }.' })
  expect(parseHunt({ name: 'x', heads: [{ task: 'x' }], refute: { lenses: ['a', 'b', 'c', 'd'] } })).toEqual({ deny: '`refute.lenses` takes at most 3.' })
  expect(parseHunt({ name: 'x', heads: [{ task: 'x' }], schema: 2 })).toEqual({ deny: '`schema`: schema must be an object.' })
})

test('hunt cwd defaults Heads and root folders are refused before launch', async () => {
  expect(parseHunt({ name: 'x', heads: [{ task: 'a' }, { task: 'b', cwd: '/repo' }] }, '/')).toEqual({ deny: 'Heads x-1: / is the root of the disk; pass a project folder in cwd.' })
  expect(parseHunt({ name: 'x', cwd: '/repo', heads: [{ task: 'a' }, { task: 'b', cwd: '/other' }] }, '/')).toMatchObject({ plan: { heads: [{ cwd: '/repo' }, { cwd: '/other' }] } })
})

test('paths outside all Head folders produce notes only when they exist', async () => {
  const p = plan({ shared: 'Read /brief/spec.md and /repo/a', heads: [{ name: 'one', task: 'See /assets/icon.png', addDirs: ['/assets'] }] })
  const notes = await outsidePathNotes(p, '/repo', async path => path === '/brief/spec.md' || path === '/repo/a')
  expect(notes).toEqual(["note: /brief/spec.md is outside every Head's folders; pass it in addDirs to let them read it"])
})

test('outside path notes skip globs and punctuation and follow spaces to a real file', async () => {
  const p = plan({ shared: 'Use /** and /repo/*.ts and /v1/me/photo and /e and "/bin/sh" and /Volumes/My Files/x.' })
  const paths = new Set(['/repo/*.ts', '/bin/sh', '/Volumes/My Files/x'])
  expect(await outsidePathNotes(p, '/repo', async path => paths.has(path))).toEqual([
    "note: /Volumes/My Files/x is outside every Head's folders; pass it in addDirs to let them read it",
  ])
})

test('outside path notes report nothing for a path inside a Head folder', async () => {
  expect(await outsidePathNotes(plan({ shared: 'Read /repo/a' }), '/repo', async () => true)).toEqual([])
})

test('job keys are stable and include the task context schema and engine', async () => {
  const p = plan()
  const h = p.heads[0]!
  const key = headKey(p, h)
  expect(key).toEqual(headKey(plan(), { ...h }))
  expect(/^one:[0-9a-f]{8}$/.test(key)).toBe(true)
  for (const other of [headKey(p, { ...h, task: 'other' }), headKey({ ...p, shared: 'context' }, h), headKey({ ...p, schema: { type: 'object' } }, h), headKey(p, { ...h, engine: 'e' })]) expect(other === key).toBe(false)
})

test('status distinguishes all endings and invalid results', async () => {
  expect(statusOf(ran({ check: 'failed' }), false)).toBe('failed')
  expect(statusOf(ran(), true)).toBe('invalid')
  expect(statusOf(ran({ data: {} }), true)).toBe('done')
  expect(statusOf(ran({ isDone: false, ending: 'blocked' }), false)).toBe('blocked')
  for (const ending of ['capped', 'timeout', 'stalled']) expect(statusOf(ran({ isDone: false, ending }), false)).toBe('unfinished')
  expect(statusOf(ran({ isDone: false }), false)).toBe('failed')
  expect(statusOf(ran({ isDone: false, ending: 'blocked', data: {} }), true)).toBe('blocked')
  for (const ending of ['capped', 'timeout', 'stalled']) expect(statusOf(ran({ isDone: false, ending, data: {} }), true)).toBe('partial')
})

test('a Head that did not finish but passed its check is done with a note', async () => {
  const notes = { capped: 'out of turns, check passed', timeout: 'out of time, check passed', stalled: 'stalled, check passed' }
  for (const [ending, note] of Object.entries(notes)) {
    expect(statusOf(ran({ isDone: false, ending, check: 'passed' }), false)).toBe('done')
    const result = await runHunt(fake(plan(), { one: ran({ isDone: false, ending, check: 'passed' }) }).steps)
    expect(result.outcomes[0]).toMatchObject({ status: 'done', note })
    expect(result.missing).toEqual([])
    expect(formatHunt(result)).toContain(`done (${note})`)
  }
})

test('a blocked Head with a passing check shows its decision and is not missing', async () => {
  const result = await runHunt(fake(plan(), { one: ran({ isDone: false, ending: 'blocked', check: 'passed', summary: 'Please choose an engine.\nHEAD BLOCKED', data: { ok: true } }) }).steps)
  expect(result.missing).toEqual([])
  expect(formatHunt(result)).toContain('blocked (check passed)')
  expect(formatHunt(result)).toContain('decision: Please choose an engine.')
})

test('refuters receive the whole result or its report, reading list and proportional limits', async () => {
  const big = { areas_read: ['src/a.ts'], text: 'x'.repeat(41000) }
  const author = ran({ files: ['src/b.ts'], data: big, reportPath: '/home/me/.claude/hydra/hunts/s1/a/one.md', minutes: 4, turns: 25 })
  const p = plan({ refute: { lenses: ['correctness'], fix: false } })
  const f = fake(p, { one: author })
  await runHunt(f.steps)
  const call = f.calls[1]!
  expect(call.maxMinutes).toBe(12)
  expect(call.maxTurns).toBe(38)
  expect(call.addDirs).toEqual(['/home/me/.claude/hydra/hunts/s1/a'])
  expect(call.task).toContain('src/a.ts')
  expect(call.task).toContain('src/b.ts')
  expect(call.task).toContain('full result is in the saved report')
  expect(refuteTask(p.heads[0]!, '', { ...author, reportPath: undefined }, 'correctness')).toContain(big.text)
  expect(refuteTask(p.heads[0]!, '', ran({ summary: 'z'.repeat(7000) }), 'correctness')).toContain('z'.repeat(7000))
})

test('a stopped Head remains distinct from a failure', async () => {
  const result = await runHunt(fake(plan(), { one: ran({ isDone: false, ending: 'stopped', files: ['a.ts'], summary: 'Stopped by the Lead · 2.0 min · 4 turns' }) }).steps)
  expect(formatHunt(result)).toContain('stopped')
  expect(formatHunt(result)).toContain('a.ts')
  expect(formatHunt(result)).toContain('2.0 min · 4 turns')
})

test('an unavailable engine fails its Head while another Head runs', async () => {
  const p = plan({ heads: [{ name: 'one', task: 'work', engine: 'codex' }, { name: 'two', task: 'work', engine: 'codebuddy' }] })
  const f = fake(p, { one: new Error('Codex is not ready here: The Codex CLI is not installed'), two: ran() })
  const result = await runHunt(f.steps)
  expect(result.outcomes[0]!.status).toBe('failed')
  expect(result.outcomes[0]!.summary).toContain('Codex is not ready here')
  expect(result.outcomes[1]!.status).toBe('done')
})

test('partial Heads keep their data are not missing and are counted', async () => {
  const p = plan({ heads: [{ name: 'one', task: 'a' }, { name: 'two', task: 'b' }] })
  const result = await runHunt(fake(p, { one: ran({ isDone: false, ending: 'capped', data: { x: 1 } }), two: ran({ isDone: false, ending: 'timeout', data: { y: 2 } }) }).steps)
  expect(result.outcomes.map(item => item.status)).toEqual(['partial', 'partial'])
  expect(result.missing).toEqual([])
  const text = formatHunt(result)
  expect(text).toContain('· 2 partial')
  expect(text).toContain('data: {"x":1}')
  expect(text).toContain('data: {"y":2}')
})

test('verdicts require usable answers and concrete problems', async () => {
  expect(verdictOf([undefined, {}])).toEqual({ verdict: 'none', problems: [] })
  expect(verdictOf([{ verdict: 'broken', problems: [] }])).toEqual({ verdict: 'unsure', problems: [] })
  expect(verdictOf([{ verdict: 'holds' }, undefined])).toEqual({ verdict: 'holds', problems: [] })
  expect(verdictOf([{ verdict: 'holds' }, { verdict: 'unsure' }])).toEqual({ verdict: 'unsure', problems: [] })
  const problems = Array.from({ length: 20 }, (_, i) => ({ problem: `p${i}` }))
  const result = verdictOf([{ verdict: 'broken', problems: [...problems, problems[0]] }])
  expect(result.verdict).toBe('broken')
  expect(result.problems.length).toBe(15)
  expect(verdictOf([broken, broken]).problems).toEqual(broken.problems)
  expect(result.problems[0]).toEqual({ problem: 'p0', severity: 'medium' })
})

test('prompts describe the work and concrete review problems', async () => {
  expect(refuteTask({ name: 'a', task: 'work' }, 'context', ran({ files: ['a'], data: { x: 1 } }), 'security')).toContain('Context:\ncontext\n\nThe task it was given:\nwork')
  expect(fixTask(broken.problems)).toContain('- [high] a:2: wrong')
  expect(fixTask(broken.problems)).not.toContain('reading job')
  expect(fixTask(broken.problems, true)).toContain('This is a reading job: change no files')
})

test('heads run independently and return in plan order', async () => {
  let finish: (value: HeadRan) => void = () => {}
  const slow = new Promise<HeadRan>(resolve => { finish = resolve })
  const p = plan({ heads: [{ name: 'slow', task: 's' }, { name: 'fast', task: 'f' }], refute: { lenses: ['correctness'], fix: false } })
  const f = fake(p, { slow, 'fast-r1': ran({ data: { verdict: 'holds' } }) })
  const pending = runHunt(f.steps)
  await Promise.resolve()
  await Promise.resolve()
  expect(f.calls.map(call => call.name)).toContain('fast-r1')
  finish(ran())
  const result = await pending
  expect(result.outcomes.map(item => item.name)).toEqual(['slow', 'fast'])
  expect(f.calls.find(call => call.name === 'fast-r1')).toMatchObject({ engine: 'reviewer', schema: VERDICT_SCHEMA, effort: 'medium' })
})

test('failures are isolated and only done results are saved', async () => {
  const p = plan({ heads: [{ name: 'one', task: 'a' }, { name: 'two', task: 'b' }] })
  const f = fake(p, { one: new Error('oops') })
  f.steps.save = async key => { f.saved.push(key); throw new Error('save') }
  const result = await runHunt(f.steps)
  expect(result.missing).toEqual(['one'])
  expect(result.outcomes[0]?.summary).toContain('could not run: Error: oops')
  expect(result.outcomes[1]?.status).toBe('done')
  expect(f.saved.length).toBe(1)
})

test('a stopped silent Head does not hold up the hunt', async () => {
  const controller = new AbortController()
  const f = fake(plan())
  f.steps.runHead = () => untilStopped(() => new Promise<HeadRan>(() => {}), controller.signal)
  const pending = runHunt(f.steps)
  controller.abort()
  const result = await pending
  expect(result.missing).toEqual(['one'])
  expect(result.outcomes[0]?.status).toBe('failed')
})

test('cache hits skip calls while fresh and broken entries run again', async () => {
  const p = plan()
  const key = headKey(p, p.heads[0]!)
  const f = fake(p)
  f.steps.cache = { [key]: outcome() }
  expect((await runHunt(f.steps)).outcomes[0]?.isCached).toBe(true)
  expect(f.calls.length).toBe(0)
  f.steps.plan = { ...p, fresh: true }
  await runHunt(f.steps)
  expect(f.calls.length).toBe(1)
  f.steps.plan = p
  f.steps.cache = { [key]: outcome({ refute: { verdict: 'broken', by: [], problems: [], fixRounds: 0, edited: [] } }) }
  await runHunt(f.steps)
  expect(f.calls.length).toBe(2)
})

test('the author receives shared context and schema and an abort starts nothing', async () => {
  const p = plan({ shared: 'context', schema: { type: 'object' } })
  const f = fake(p, { one: ran({ data: {} }) })
  await runHunt(f.steps)
  expect(f.calls[0]).toMatchObject({ task: 'context\n\nwork', schema: p.schema })
  const stopped = fake(p)
  stopped.steps.isAborted = () => true
  expect((await runHunt(stopped.steps)).missing).toEqual(['one'])
  expect(stopped.calls.length).toBe(0)
})

test('missing refuters produce no verdict', async () => {
  const f = fake(plan({ refute: { lenses: ['x'], fix: true } }))
  f.steps.refuterEngine = () => undefined
  expect((await runHunt(f.steps)).outcomes[0]?.refute).toEqual({ verdict: 'none', by: [], problems: [], fixRounds: 0, edited: [] })
})

test('a broken result is fixed once and reviewed again', async () => {
  const p = plan({ heads: [{ name: 'one', task: 'work', check: 'test' }], refute: { lenses: ['x'], fix: true } })
  const f = fake(p, { one: ran({ files: ['a'], cost: '1' }), 'one-r1': ran({ data: broken, files: ['bad'] }), 'one-fix': ran({ files: ['b'], cost: '2' }), 'one-r1b': ran({ data: broken, files: ['bad2'] }) })
  const result = await runHunt(f.steps)
  expect(f.calls.map(call => call.name)).toEqual(['one', 'one-r1', 'one-fix', 'one-r1b'])
  expect(f.calls[2]).toMatchObject({ resume: 'one', check: 'test' })
  expect(result.outcomes[0]).toMatchObject({ files: ['a', 'b'], cost: '1 + 2', refute: { verdict: 'broken', fixRounds: 1, by: ['reviewer'], edited: ['bad', 'bad2'] } })
})

test('a reading Head is told not to change files and a change is flagged first', async () => {
  const p = plan({ heads: [{ name: 'one', task: 'work' }], refute: { lenses: ['x'], fix: true } })
  const f = fake(p, { one: ran({ files: [] }), 'one-r1': ran({ data: broken }), 'one-fix': ran({ files: ['a'] }) })
  const result = await runHunt(f.steps)
  expect(f.calls.find(call => call.name === 'one-fix')?.task).toContain('This is a reading job: change no files')
  expect(result.outcomes[0]?.readingChanged).toEqual(['a'])
  const text = formatHunt(result)
  const warning = '⚠ a reading Head changed files in its fix round: a'
  expect(text).toContain(warning)
  expect(text.indexOf(warning)).toBeLessThan(text.indexOf('edited: a'))
})

test('fixing requires permission and a resumable author', async () => {
  for (const [fix, isResumable] of [[false, true], [true, false]] as const) {
    const f = fake(plan({ refute: { lenses: ['x'], fix } }), { one: ran({ isResumable }), 'one-r1': ran({ data: broken }) })
    await runHunt(f.steps)
    expect(f.calls.map(call => call.name)).toEqual(['one', 'one-r1'])
  }
})

test('the formatter reports counts data errors and review findings', async () => {
  const text = formatHunt({ name: 'x', outcomes: [outcome({ isCached: true, data: { ok: true }, refute: { verdict: 'broken', by: ['r'], problems: broken.problems, fixRounds: 1, edited: ['oops'] } }), outcome({ name: 'two', status: 'invalid', dataErrors: ['bad'], summary: 'report' })], missing: ['two'] })
  expect(text).toContain('hunt x · 2 Head(s) · 1 done (1 from cache) · 1 refuted · missing: two')
  expect(text).toContain('data: {"ok":true}')
  expect(text).toContain('no usable JSON: bad\nreport')
  expect(text).toContain('⚠ a refuter changed files though told not to: oops')
  expect(text).toContain('open problems:\n- [high] a:2: wrong')
})

test('a fallback route carries into the merged result', async () => {
  const fallback = 'codebuddy glm-5.3 (usage limit) → commandcode glm-5.3'
  const f = fake(plan(), { one: ran({ engine: 'commandcode', model: 'glm-5.3', fallback }) })
  const result = await runHunt(f.steps)
  expect(result.outcomes[0]?.fallback).toBe(fallback)
  expect(formatHunt(result)).toContain(`  fallback: ${fallback}`)
})

test('a moved Head shows what it was asked for and why it moved', async () => {
  const text = formatHunt({
    name: 'x',
    outcomes: [outcome({ engine: 'commandcode', model: 'glm-5.3', cost: '$0.0123', fallback: 'codebuddy glm-5.3 (usage limit) → commandcode glm-5.3' })],
    missing: [],
  })
  expect(text).toContain('  asked: codebuddy · glm-5.3')
  expect(text).toContain('  fallback: codebuddy glm-5.3 (usage limit) → commandcode glm-5.3')
  expect(text).toContain('· $0.0123')
  const model = formatHunt({ name: 'x', outcomes: [outcome({ engine: 'codebuddy', model: 'glm-5.3', fallback: 'codebuddy deepseek-v4.1-flash (usage limit) → codebuddy glm-5.3' })], missing: [] })
  expect(model).toContain('  asked: codebuddy · deepseek-v4.1-flash')
  // A Head asked for an engine only: its model was Hydra's pick, so the asked line names no model.
  const engineOnly = formatHunt({ name: 'x', outcomes: [outcome({ engine: 'commandcode', model: 'glm-5.3', fallback: 'codebuddy deepseek-v4.1-flash (usage limit) → commandcode glm-5.3', asked: { engine: 'codebuddy' } })], missing: [] })
  expect(engineOnly).toContain('  asked: codebuddy\n')
})

test('a Head that stayed where it started shows no asked line', async () => {
  const text = formatHunt({ name: 'x', outcomes: [outcome({ engine: 'codebuddy', model: 'glm-5.3', fallback: 'codebuddy glm-5.3 (usage limit) (no other engine or model is free)' })], missing: [] })
  expect(text).toContain('  fallback: codebuddy glm-5.3 (usage limit) (no other engine or model is free)')
  expect(text).not.toContain('asked:')
})

test('long formatted results fit and point to the full report', async () => {
  const text = formatHunt({ name: 'x', outcomes: [outcome({ data: 'x'.repeat(5000), reportPath: '/report' })], missing: [] }, 200)
  expect(text.length).toBeLessThanOrEqual(200)
  expect(text).toContain('… cut (2 more lines): read the full report at /report')
})

test('blocked data, actual names, file scope and admissions appear in the hunt', async () => {
  const p = plan({ heads: [{ name: 'one', task: 'work', cwd: '/repo', files: ['a'] }] })
  const blocked = await runHunt(fake(p, { one: ran({ id: 'one-2', cwd: '/repo', isDone: false, ending: 'blocked', summary: 'Missing credentials\nHEAD BLOCKED', data: {}, files: ['/repo/a', '/repo/b'] }) }).steps)
  const text = formatHunt(blocked)
  expect(text).toContain('## one-2 · author · blocked')
  expect(text).toContain('BLOCKED: Missing credentials')
  expect(text).toContain('data (from a blocked Head, not a result): {}')
  expect(text).toContain('⚠ beyond its files (1): b')
  const report = (summary: string) => formatHunt({ name: 'x', outcomes: [outcome({ summary })], missing: [] })
  expect(report('## Notes\nAcceptance criteria are not yet met')).toContain('⚠ the Head says: Acceptance criteria are not yet met')
  expect(report('## Unverified\nnothing')).not.toContain('⚠ the Head says:')
  expect(report('Notes: not relevant')).not.toContain('⚠ the Head says:')
})

test('system paths do not trigger outside path advice', async () => {
  expect(await outsidePathNotes(plan({ shared: 'Read /tmp, /dev/fd and /etc/hosts, /Users and /private/tmp' }), '/repo', async path => ['/tmp', '/dev/fd', '/etc/hosts', '/Users', '/private/tmp'].includes(path))).toEqual([])
  expect(await outsidePathNotes(plan({ shared: 'Read /private/tmp/x/spec.md' }), '/repo', async path => path === '/private/tmp/x/spec.md')).toEqual(["note: /private/tmp/x/spec.md is outside every Head's folders; pass it in addDirs to let them read it"])
})

test('cuts whole lines and counts omitted lines', async () => {
  const text = formatHunt({ name: 'x', outcomes: [outcome({ summary: 'First complete line\nSecond complete line\nThird complete line\nFourth complete line\nFifth complete line', reportPath: '/report' })], missing: [] }, 140)
  expect(text).toContain('First complete line\n… cut (')
  expect(text).not.toContain('Second complete line')
})

test('outside path notes leave Hydra report folders to the per-Head addDirs', async () => {
  const p = plan({ heads: [{ name: 'one', task: 'read /Users/me/.claude/hydra/hunts/s/old/a.md' }] })
  expect(await outsidePathNotes(p, '/repo', async () => true)).toEqual([])
})
