/**
 * @author Shakib
 * @since 11/11/26
 */
import type { Schema } from './schema'
import { schemaProblem } from './schema'
import { relativeTo } from './format'

export const HUNT_MAX_HEADS = 24
export const HUNT_MAX_LENSES = 3
export const DEFAULT_LENS = 'correctness'
export const VERDICT_SCHEMA: Schema = { type: 'object', properties: { verdict: { type: 'string', enum: ['holds', 'broken', 'unsure'] }, problems: { type: 'array', maxItems: 15, items: { type: 'object', properties: { file: { type: 'string' }, line: { type: 'integer' }, problem: { type: 'string' }, severity: { type: 'string', enum: ['blocker', 'high', 'medium', 'low'] } }, required: ['problem', 'severity'] } }, checked: { type: 'array', items: { type: 'string' } } }, required: ['verdict', 'problems', 'checked'] }

export type HuntHead = { name: string; task: string; engine?: string; model?: string; effort?: string; files?: string[]; check?: string; checkMinutes?: number; shell?: boolean; cwd?: string; addDirs?: string[]; writeDirs?: string[]; maxTurns?: number; maxMinutes?: number }
export type HuntRefute = { lenses: string[]; fix: boolean }
export type HuntPlan = { name: string; shared: string; schema?: Schema; heads: HuntHead[]; refute?: HuntRefute; fresh: boolean }
export type Problem = { file?: string; line?: number; problem: string; severity: string }
export type Verdict = 'holds' | 'broken' | 'unsure' | 'none'
export type HeadStatus = 'done' | 'partial' | 'blocked' | 'unfinished' | 'failed' | 'invalid' | 'stopped'
export type HeadCall = HuntHead & { schema?: Schema; resume?: string }
/** What a Head was asked to run on, before Hydra moved it. */
export type HeadAsked = { engine: string; model?: string }
export type HeadRan = { id?: string; cwd?: string; engine: string; model?: string; isDone: boolean; ending?: string; check?: 'passed' | 'failed' | 'unknown'; files: string[]; summary: string; data?: unknown; dataErrors?: string[]; reportPath?: string; cost?: string; minutes?: number; turns?: number; /** The route trail from the report's `fallback:` line, when Hydra moved the Head. */ fallback?: string; /** The engine and model the Head was asked for, kept when it ended somewhere else. */ asked?: HeadAsked; isResumable: boolean }
export type HeadOutcome = { name: string; cwd?: string; namedFiles?: string[]; engine: string; model?: string; status: HeadStatus; isCached: boolean; check?: 'passed' | 'failed' | 'unknown'; files: string[]; summary: string; data?: unknown; dataErrors?: string[]; reportPath?: string; cost?: string; /** Why a Head that did not finish still counts as done, e.g. `out of time, check passed`. */ note?: string; /** The files a reading Head changed in its fix round, though it was told not to. */ readingChanged?: string[]; /** The route trail from the report's `fallback:` line, when Hydra moved the Head. */ fallback?: string; /** The engine and model the Head was asked for, kept when it ended somewhere else. */ asked?: HeadAsked; refute?: { verdict: Verdict; by: string[]; problems: Problem[]; fixRounds: number; edited: string[] } }
export type HuntResult = { name: string; outcomes: HeadOutcome[]; missing: string[] }
export type HuntSteps = { plan: HuntPlan; cache: Readonly<Record<string, HeadOutcome>>; runHead: (call: HeadCall) => Promise<HeadRan>; refuterEngine: (author: string, index: number) => string | undefined; save: (key: string, outcome: HeadOutcome) => Promise<void>; isAborted: () => boolean }

const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
const strings = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').map(item => item.trim()).filter(Boolean) : []
const slug = (value: string, max: number) => value.length <= max && /^[a-z0-9][a-z0-9-]*$/.test(value)

export const parseHunt = (input: Readonly<Record<string, unknown>>, root?: string): { plan: HuntPlan; notes?: string[] } | { deny: string } => {
  const name = typeof input.name === 'string' ? input.name.trim().toLowerCase() : ''
  if (!slug(name, 30)) return { deny: 'A hunt needs a `name`: lowercase letters, digits and dashes, up to 30 (it names the Heads and the cache).' }
  if (Array.isArray(input.heads) && input.heads.length > HUNT_MAX_HEADS) return { deny: `A hunt takes at most ${HUNT_MAX_HEADS} Heads; split it into two hunts.` }
  if (!Array.isArray(input.heads) || input.heads.length === 0 || !input.heads.every(object)) return { deny: `\`heads\` must list 1 to ${HUNT_MAX_HEADS} Heads, each with a \`task\`.` }
  const heads: HuntHead[] = []
  const notes: string[] = []
  const declared = new Set(input.heads.flatMap(entry => typeof entry.name === 'string' && entry.name.trim() ? [entry.name.trim().toLowerCase()] : []))
  for (const [index, entry] of input.heads.entries()) {
    if (typeof entry.task !== 'string' || !entry.task.trim()) return { deny: `Head ${index + 1} has no \`task\`.` }
    let headName = entry.name === undefined ? `${name.slice(0, 16)}-${index + 1}` : typeof entry.name === 'string' ? entry.name.trim().toLowerCase() : ''
    if (!slug(headName, 20)) return { deny: `Head ${index + 1}: \`name\` must be lowercase letters, digits and dashes, up to 20.` }
    if (/-fix$|-r\d+$|-json\d*$/.test(headName)) {
      const old = headName
      const base = (headName.length > 18 ? headName.slice(0, 18).replace(/-+$/, '') : headName) || 'head'
      let renamed = `${base}-h`
      for (let n = 2; heads.some(head => head.name === renamed) || declared.has(renamed); n++) {
        const suffix = `-${n}-h`
        renamed = `${base.slice(0, 20 - suffix.length).replace(/-+$/, '')}${suffix}`
      }
      headName = renamed
      notes.push(`note: Head ${index + 1} renamed ${old} → ${headName} (names ending -fix, -rN or -jsonN are kept for Hydra's follow-up Heads)`)
    }
    if (heads.some(head => head.name === headName)) return { deny: `Two Heads are named "${headName}"; names must differ.` }
    const head: HuntHead = { name: headName, task: entry.task.trim() }
    for (const key of ['engine', 'model', 'effort', 'check', 'cwd'] as const) if (typeof entry[key] === 'string' && entry[key].trim()) head[key] = entry[key].trim()
    for (const key of ['files', 'addDirs', 'writeDirs'] as const) { const values = strings(entry[key]); if (values.length) head[key] = values }
    for (const key of ['checkMinutes', 'maxTurns', 'maxMinutes'] as const) { const value = entry[key]; if (typeof value === 'number' && Number.isFinite(value) && value > 0) head[key] = value }
    if (!head.cwd && typeof input.cwd === 'string' && input.cwd.trim()) head.cwd = input.cwd.trim()
    if (entry.shell === true) head.shell = true
    heads.push(head)
  }
  const normalize = (path: string) => '/' + path.split('/').reduce<string[]>((parts, part) => { if (part === '..') parts.pop(); else if (part && part !== '.') parts.push(part); return parts }, []).join('/')
  const absolute = (path: string, base: string) => normalize(path.startsWith('/') ? path : `${base}/${path}`)
  const rootHeads = heads.filter(head => (head.cwd || root) && absolute(head.cwd || root!, root || '/') === '/')
  if (rootHeads.length) return { deny: `Heads ${rootHeads.map(head => head.name).join(', ')}: / is the root of the disk; pass a project folder in cwd.` }
  let schema: Schema | undefined
  if (input.schema !== undefined && input.schema !== null) {
    const problem = schemaProblem(input.schema)
    if (problem !== undefined) return { deny: `\`schema\`: ${problem}.` }
    schema = input.schema as Schema
  }
  let refute: HuntRefute | undefined
  if (input.refute === true) refute = { lenses: [DEFAULT_LENS], fix: true }
  else if (object(input.refute)) {
    const lenses = [...new Set(strings(input.refute.lenses))]
    if (lenses.length > HUNT_MAX_LENSES) return { deny: `\`refute.lenses\` takes at most ${HUNT_MAX_LENSES}.` }
    refute = { lenses: lenses.length ? lenses : [DEFAULT_LENS], fix: input.refute.fix !== false }
  } else if (input.refute !== undefined && input.refute !== null && input.refute !== false) return { deny: '`refute` must be true or { lenses, fix }.' }
  return { plan: { name, shared: typeof input.shared === 'string' ? input.shared.trim() : '', ...(schema !== undefined ? { schema } : {}), heads, ...(refute ? { refute } : {}), fresh: input.fresh === true }, ...(notes.length ? { notes } : {}) }
}

/** Notes for paths named in the plan that exist but sit outside every Head's folders. */
export const outsidePathNotes = async (plan: HuntPlan, root: string | undefined, exists: (path: string) => Promise<boolean>): Promise<string[]> => {
  const normalize = (path: string) => '/' + path.split('/').reduce<string[]>((parts, part) => { if (part === '..') parts.pop(); else if (part && part !== '.') parts.push(part); return parts }, []).join('/')
  const absolute = (path: string, base: string) => normalize(path.startsWith('/') ? path : `${base}/${path}`)
  const folders = plan.heads.flatMap(head => { const cwd = absolute(head.cwd || root || '/', root || '/'); return [cwd, ...(head.addDirs ?? []).map(dir => absolute(dir, cwd)), ...(head.writeDirs ?? []).map(dir => absolute(dir, cwd))] })
  const inside = (path: string) => folders.some(folder => folder === '/' || normalize(path) === folder || normalize(path).startsWith(`${folder}/`))
  const isThere = (path: string) => exists(path).catch(() => false)
  const text = `${plan.shared}\n${plan.heads.map(head => head.task).join('\n')}`
  const found = new Set<string>()
  const pattern = /(?:^|[\s`"'(])\/(?!\/)[^\s`"'(),;:]+/g
  for (let match = pattern.exec(text); match !== null; match = pattern.exec(text)) {
    const token = match[0].trim().replace(/^[`"'(]/, '')
    if (!token.startsWith('/') || /[*?]/.test(token)) continue
    const line = text.slice((match.index ?? 0) + match[0].length).split('\n')[0]!.split(/[`"']/)[0]!
    let chosen = token
    if (/^\s+\S/.test(line)) {
      const words = line.trim().split(/\s+/)
      for (let count = words.length; count >= 1; count--) {
        const longer = `${token} ${words.slice(0, count).join(' ')}`.replace(/[.,;:!?]+$/, '')
        if (await isThere(longer)) { chosen = longer; break }
      }
    }
    const path = chosen.replace(/[.,;:!?]+$/, '')
    const normalized = normalize(path)
    if (found.has(path) || /\/\.claude\/hydra\/(hunts|heads)\//.test(normalized) || normalized.split('/').filter(Boolean).length <= 1 || normalized === '/private/tmp' || ['/dev', '/proc', '/sys', '/etc', '/usr', '/bin', '/sbin', '/opt', '/System', '/Library', '/Applications', '/private/var', '/var'].some(dir => normalized === dir || normalized.startsWith(`${dir}/`)) || inside(path) || !(await isThere(path))) continue
    found.add(path)
  }
  return [...found].map(path => `note: ${path} is outside every Head's folders; pass it in addDirs to let them read it`)
}

export const headKey = (plan: HuntPlan, head: HuntHead): string => {
  const text = JSON.stringify([plan.shared, plan.schema ?? null, plan.refute ?? null, head.name, head.task, head.engine ?? '', head.model ?? '', head.effort ?? '', head.files ?? [], head.check ?? '', head.cwd ?? '', head.shell === true])
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0
  return `${head.name}:${hash.toString(16).padStart(8, '0')}`
}

export const refuteTask = (head: HuntHead, shared: string, author: Pick<HeadRan, 'summary' | 'files' | 'data' | 'reportPath'>, lens: string): string => {
  const result = author.data !== undefined ? JSON.stringify(author.data, null, 1) : author.summary
  const cut = author.data === undefined && /characters cut by Hydra|… cut: read the full report/i.test(result)
  const paths = new Set(author.files)
  const collect = (value: unknown) => {
    if (typeof value === 'string' && !/\s/.test(value) && (/^(?:\.\.?\/|\/|[\w.-]+\/)\S*$/.test(value) || /^[\w.-]+\.[a-zA-Z0-9]{1,10}(?::\d+)?$/.test(value))) paths.add(value.replace(/:\d+$/, ''))
    else if (Array.isArray(value)) value.forEach(collect)
    else if (object(value)) Object.values(value).forEach(collect)
  }
  if (!head.files?.length) collect(author.data)
  return [
  `You are a refuter. Another agent just did the task below. Your job is to find what is wrong with its result, through the lens of ${lens}. Change no files. Read the code as it is now and check each claim against it.`,
  shared ? `Context:\n${shared}` : '',
  `The task it was given:\n${head.task}`,
  paths.size ? `Read these files first; do not re-read whole files you have already read:\n${[...paths].map(file => `- ${file}`).join('\n')}` : 'Do not re-read whole files you have already read.',
  result && (result.length > 40000 || cut) && author.reportPath ? `The full result is in the saved report file ${author.reportPath}; read it there.` : result ? `Its ${author.data !== undefined ? 'result' : 'report'}${cut ? ' (shortened by Hydra; truncation is not a problem to report)' : ''}:\n${result}` : '',
  'Answer "broken" only for a concrete problem you can point to (file and line where there is one), "holds" when you checked and found none, and "unsure" when you could not check. Never invent a problem to have one. List what you actually checked.',
  ].filter(Boolean).join('\n\n')
}

export const fixTask = (problems: readonly Problem[], isReading = false): string => `A reviewer checked your work and reports these problems:\n${problems.slice(0, 15).map(p => `- [${p.severity}] ${p.file ? `${p.file}${p.line ? `:${p.line}` : ''}: ` : ''}${p.problem}`).join('\n')}\n${isReading ? 'This is a reading job: change no files, revise only your result (the report, or the JSON).\n' : ''}For each one: fix it if it is real, or say in one line why it is not. Then give your full result again.`

const ENDINGS = ['blocked', 'capped', 'timeout', 'stalled']
/** Why a Head that did not finish still counts as done, when its check passed. */
const doneNote = (ran: HeadRan): string | undefined => {
  if (ran.isDone || ran.check !== 'passed') return undefined
  if (ran.ending === 'timeout') return 'out of time, check passed'
  if (ran.ending === 'capped') return 'out of turns, check passed'
  if (ran.ending === 'stalled') return 'stalled, check passed'
  return undefined
}

export const statusOf = (ran: HeadRan, hasSchema: boolean): HeadStatus => {
  if (ran.ending === 'stopped') return 'stopped'
  if (ran.ending === 'blocked') return 'blocked'
  if (ran.check === 'failed') return ran.ending === 'blocked' ? 'blocked' : 'failed'
  if (!ran.isDone && ran.check === 'passed' && ENDINGS.includes(ran.ending ?? '')) return 'done'
  if (ran.isDone && hasSchema && ran.data === undefined) return 'invalid'
  if (ran.isDone) return 'done'
  if (ran.data !== undefined && ENDINGS.includes(ran.ending ?? '')) return 'partial'
  if (ran.ending === 'blocked') return 'blocked'
  if (ran.ending === 'capped' || ran.ending === 'timeout' || ran.ending === 'stalled') return 'unfinished'
  return 'failed'
}

const usable = (value: unknown): value is Record<string, unknown> => object(value) && (value.verdict === 'holds' || value.verdict === 'broken' || value.verdict === 'unsure')
export const verdictOf = (answers: readonly unknown[]): { verdict: Verdict; problems: Problem[] } => {
  const valid = answers.filter(usable)
  if (!valid.length) return { verdict: 'none', problems: [] }
  const problems: Problem[] = []
  const seen = new Set<string>()
  for (const answer of valid) if (answer.verdict === 'broken' && Array.isArray(answer.problems)) for (const item of answer.problems) {
    if (!object(item) || typeof item.problem !== 'string') continue
    const file = typeof item.file === 'string' ? item.file : undefined
    const line = typeof item.line === 'number' && Number.isInteger(item.line) ? item.line : undefined
    const key = `${file ?? ''}:${line ?? ''}:${item.problem}`
    if (!seen.has(key) && problems.length < 15) { seen.add(key); problems.push({ ...(file !== undefined ? { file } : {}), ...(line !== undefined ? { line } : {}), problem: item.problem, severity: typeof item.severity === 'string' ? item.severity : 'medium' }) }
  }
  if (problems.length) return { verdict: 'broken', problems }
  return { verdict: valid.every(answer => answer.verdict === 'holds') ? 'holds' : 'unsure', problems: [] }
}

const union = (a: string[], b: string[]) => [...new Set([...a, ...b])]
const outcomeOf = (name: string, ran: HeadRan, hasSchema: boolean): HeadOutcome => { const note = doneNote(ran); return ({ name, engine: ran.engine, ...(ran.model !== undefined ? { model: ran.model } : {}), status: statusOf(ran, hasSchema), isCached: false, ...(ran.check !== undefined ? { check: ran.check } : {}), files: ran.files, summary: ran.summary, ...(ran.data !== undefined ? { data: ran.data } : {}), ...(ran.dataErrors !== undefined ? { dataErrors: ran.dataErrors } : {}), ...(ran.reportPath !== undefined ? { reportPath: ran.reportPath } : {}), ...(ran.cost !== undefined ? { cost: ran.cost } : {}), ...(note !== undefined ? { note } : {}), ...(ran.fallback !== undefined ? { fallback: ran.fallback } : {}), ...(ran.asked !== undefined ? { asked: ran.asked } : {}) }) }

export async function runHunt(steps: HuntSteps): Promise<HuntResult> {
  const { plan } = steps
  const outcomes = await Promise.all(plan.heads.map(async head => {
    const failure = (summary: string): HeadOutcome => ({ name: head.name, engine: head.engine ?? '', status: 'failed', isCached: false, files: [], summary })
    try {
      const key = headKey(plan, head)
      const cached = steps.cache[key]
      if (!plan.fresh && cached?.status === 'done' && cached.refute?.verdict !== 'broken') return { ...cached, isCached: true }
      if (steps.isAborted()) return failure('not started: the hunt was stopped')
      let ran: HeadRan
      try { ran = await steps.runHead({ ...head, task: plan.shared ? `${plan.shared}\n\n${head.task}` : head.task, ...(plan.schema ? { schema: plan.schema } : {}) }) } catch (error) { return failure(`could not run: ${String(error).slice(0, 300)}`) }
      let outcome: HeadOutcome = { ...outcomeOf(ran.id ?? head.name, ran, plan.schema !== undefined), namedFiles: head.files, cwd: ran.cwd ?? head.cwd }
      const review = async (author: HeadRan, suffix: string) => {
        const answers = await Promise.all((plan.refute?.lenses ?? []).map(async (lens, index) => {
          const engine = steps.refuterEngine(ran.engine, index)
          if (engine === undefined) return undefined
          const reportDir = author.reportPath?.slice(0, author.reportPath.lastIndexOf('/'))
          const addDirs = union(head.addDirs ?? [], reportDir ? [reportDir] : [])
          try { const result = await steps.runHead({ name: `${head.name}-r${index + 1}${suffix}`, task: refuteTask(head, plan.shared, author, lens), engine, effort: 'medium', schema: VERDICT_SCHEMA, ...(head.cwd ? { cwd: head.cwd } : {}), ...(addDirs.length ? { addDirs } : {}), ...(author.minutes !== undefined ? { maxMinutes: Math.min(15, Math.max(5, Math.ceil(author.minutes * 3))) } : {}), ...(author.turns !== undefined ? { maxTurns: Math.min(80, Math.max(30, Math.ceil(author.turns * 1.5))) } : {}) }); return { engine, result } } catch { return undefined }
        }))
        const present = answers.filter((answer): answer is { engine: string; result: HeadRan } => answer !== undefined)
        return { ...verdictOf(present.map(answer => answer.result.data)), by: present.filter(answer => usable(answer.result.data)).map(answer => answer.engine), edited: [...new Set(present.flatMap(answer => answer.result.files))] }
      }
      if (plan.refute && outcome.status === 'done' && !steps.isAborted()) {
        const isReading = !head.files?.length
        const first = await review(ran, '')
        outcome.refute = { ...first, fixRounds: 0 }
        if (first.verdict === 'broken' && plan.refute.fix && ran.isResumable && !steps.isAborted()) {
          let fixed: HeadRan | undefined
          try { fixed = await steps.runHead({ ...head, name: `${head.name}-fix`, resume: head.name, task: fixTask(first.problems, isReading), ...(plan.schema ? { schema: plan.schema } : {}) }) } catch { /* Keep the original result. */ }
          if (fixed) {
            const updated: HeadOutcome = { ...outcomeOf(ran.id ?? head.name, fixed, plan.schema !== undefined), namedFiles: head.files, cwd: ran.cwd ?? head.cwd }
            updated.engine = ran.engine
            if (ran.model !== undefined) updated.model = ran.model
            else delete updated.model
            // The fix continues the author's session, so the route that moved it is the author's too.
            if (ran.fallback !== undefined) updated.fallback = ran.fallback
            if (ran.asked !== undefined) updated.asked = ran.asked
            if (isReading && fixed.files.length) updated.readingChanged = fixed.files
            updated.files = union(ran.files, fixed.files)
            if (ran.cost !== undefined && fixed.cost !== undefined) updated.cost = `${ran.cost} + ${fixed.cost}`
            else if (ran.cost !== undefined) updated.cost = ran.cost
            const second = await review(fixed, 'b')
            updated.refute = { ...second, by: union(first.by, second.by), edited: union(first.edited, second.edited), fixRounds: 1 }
            outcome = updated
          }
        }
      }
      if (outcome.status === 'done') try { await steps.save(key, outcome) } catch { /* Saving must not fail the hunt. */ }
      return outcome
    } catch (error) { return failure(`could not run: ${String(error).slice(0, 300)}`) }
  }))
  return { name: plan.name, outcomes, missing: outcomes.filter(outcome => outcome.status !== 'done' && outcome.status !== 'partial' && !(outcome.status === 'blocked' && outcome.check === 'passed')).map(outcome => outcome.name) }
}

/** The engine and model a Head started on, read from the first route of its `fallback:` trail (`engine model (why) → …`). */
const askedOf = (fallback: string) => {
  const first = fallback.split(' → ')[0]!.replace(/\s*\(.*\)$/, '').trim()
  const [engine, ...model] = first.split(/\s+/)
  return engine ? { engine, model: model.join(' ') || undefined } : undefined
}

export const formatHunt = (result: HuntResult, limit = 14000): string => {
  const done = result.outcomes.filter(outcome => outcome.status === 'done').length
  const partial = result.outcomes.filter(outcome => outcome.status === 'partial').length
  const cached = result.outcomes.filter(outcome => outcome.isCached).length
  const broken = result.outcomes.filter(outcome => outcome.refute?.verdict === 'broken').length
  const first = `hunt ${result.name} · ${result.outcomes.length} Head(s) · ${done} done${cached ? ` (${cached} from cache)` : ''}${partial ? ` · ${partial} partial` : ''}${broken ? ` · ${broken} refuted` : ''}${result.missing.length ? ` · missing: ${result.missing.join(', ')}` : ''}`
  const share = Math.max(0, Math.floor((limit - first.length - 2 * result.outcomes.length) / (result.outcomes.length || 1)))
  const blocks = result.outcomes.map(outcome => {
    const refute = outcome.refute
    const lines = [`## ${outcome.name} · ${outcome.engine || 'no engine'} · ${outcome.status}${outcome.status === 'blocked' && outcome.check === 'passed' ? ' (check passed)' : outcome.note ? ` (${outcome.note})` : outcome.check ? ` · check ${outcome.check}` : ''}${outcome.isCached ? ' (cached)' : ''}${refute ? ` · refute: ${refute.verdict}${refute.by.length ? ` by ${refute.by.join(', ')}` : ''}${refute.fixRounds ? ' after a fix' : ''}` : ''}${outcome.cost ? ` · ${outcome.cost}` : ''}`]
    if (outcome.status === 'blocked') {
      const parts = outcome.summary.split('\n').map(line => line.trim()).filter(Boolean)
      const index = parts.findIndex(line => /HEAD BLOCKED/i.test(line))
      const reason = index >= 0 ? parts[index]!.replace(/^.*?HEAD BLOCKED\s*:?\s*/i, '') || parts[index - 1] : parts[0]
      if (reason) lines.push(`BLOCKED: ${reason}`)
    }
    if (outcome.status === 'done') {
      let section = false
      for (const line of outcome.summary.split('\n')) {
        if (/^\s*#{1,6}\s+/.test(line) || /^\s*(?:notes|unverified)\s*(?::|$)/i.test(line)) section = /^\s*(?:#{1,6}\s*)?(?:notes|unverified)\b/i.test(line)
        if (section && /\b(not (yet )?(met|done|implemented|complete)|incomplete|remain(s)? incomplete|could not (finish|complete))\b/i.test(line)) { lines.push(`⚠ the Head says: ${line.trim()}`); break }
      }
    }
    if (outcome.status === 'blocked' && outcome.check === 'passed') {
      const before = outcome.summary.split(/HEAD BLOCKED/i)[0]!.trim().split('\n').filter(Boolean).slice(-3).join('\n')
      if (before) lines.push(`decision: ${before.slice(-600)}`)
    }
    if (outcome.readingChanged?.length) lines.push(`⚠ a reading Head changed files in its fix round: ${outcome.readingChanged.join(', ')}`)
    if (outcome.fallback) {
      const asked = outcome.asked ?? askedOf(outcome.fallback)
      if (asked && (asked.engine !== outcome.engine || (asked.model !== undefined && asked.model !== outcome.model))) lines.push(`  asked: ${asked.engine}${asked.model !== undefined ? ` · ${asked.model}` : ''}`)
      lines.push(`  fallback: ${outcome.fallback}`)
    }
    if (outcome.files.length) lines.push(`edited: ${outcome.files.slice(0, 12).join(', ')}${outcome.files.length > 12 ? ` and ${outcome.files.length - 12} more` : ''}`)
    if (outcome.namedFiles?.length) {
      const cwd = outcome.cwd ?? ''
      const named = outcome.namedFiles.map(file => relativeTo(cwd, file))
      const extra = [...new Set(outcome.files.map(file => relativeTo(cwd, file)))].filter(file => !named.includes(file))
      if (extra.length) lines.push(`⚠ beyond its files (${extra.length}): ${extra.join(', ')}`)
    }
    if (refute?.edited.length) lines.push(`⚠ a refuter changed files though told not to: ${refute.edited.join(', ')}`)
    if (refute?.problems.length) lines.push('open problems:', ...refute.problems.map(p => `- [${p.severity}] ${p.file ? `${p.file}${p.line ? `:${p.line}` : ''}: ` : ''}${p.problem}`))
    if (outcome.data !== undefined) lines.push(`${outcome.status === 'blocked' ? 'data (from a blocked Head, not a result)' : 'data'}: ${JSON.stringify(outcome.data)}`)
    else if (outcome.dataErrors?.length) lines.push(`no usable JSON: ${outcome.dataErrors.slice(0, 3).join('; ')}`, outcome.summary)
    else if (outcome.summary) lines.push(outcome.summary)
    if (outcome.reportPath) lines.push(`full report: ${outcome.reportPath}`)
    const block = lines.join('\n')
    if (block.length <= share) return block
    const all = block.split('\n')
    let kept = all.length
    let marker = ''
    do { kept--; marker = `… cut (${all.length - kept} more lines): read the full report${outcome.reportPath ? ` at ${outcome.reportPath}` : ''}` } while (kept > 0 && all.slice(0, kept).join('\n').length + marker.length + 1 > share)
    if (kept === 0 && all[0]!.length + marker.length + 1 > share) {
      const part = all[0]!.slice(0, Math.max(0, share - marker.length - 1)).replace(/\s+\S*$/, '')
      return [part, marker].filter(Boolean).join('\n')
    }
    const room = share - all.slice(0, kept).join('\n').length - marker.length - 2
    if (kept > 0 && room > 0 && all[kept]!.length > share - marker.length - 1) {
      const part = all[kept]!.slice(0, room).replace(/\s+\S*$/, '')
      if (part && /\s/.test(all[kept]!)) return [...all.slice(0, kept), part, marker].join('\n')
    }
    return [...all.slice(0, kept), marker].join('\n')
  })
  return [first, ...blocks].join('\n\n')
}
