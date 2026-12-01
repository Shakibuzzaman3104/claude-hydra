/**
 * @author Shakib
 * @since 15/10/26
 */
import type { EngineInterface } from 'claude-code'

import type { HeadRun } from '../../types'
import { accountEnv, accountId, accountsOf, cooldownKey, markUsed, pickAccount, pickUsable, readCooldowns, recordCooldown, recordSignedOut, recordUnavailable, rotateAccounts, switchNote } from '../lib/accounts'
import type { Account, EngineBound, Picked } from '../lib/accounts'
import { isHeadEffort } from '../lib/effort'
import { AGY_MODEL, DEFAULT_ENGINE, ENGINE_LABEL, FALLBACK_ORDER, agyBaseOf, modelAlternates, modelFor, modelOn, usagePoolOf, workbuddyEnv } from '../lib/engines'
import type { Engine, Routing } from '../lib/engines'
import { checkHead, checkMinutesOf, checkNote, runCheck, withSummary } from '../lib/check'
import { RESUMABLE, addTokens, attributeFiles, canonical, editedCount, expectedFiles, formatReport, overlappingHeads, priorEditStats, relativeTo, scopeLines, strings, withEditStats, withEdits, withOtherWrites, withOutsideFiles } from '../lib/format'
import { DEFAULT_MINUTES, SHELL_MARK, changedFileTimes, diffStat, forgetChangedFiles, gate, hasConsent, keepOwnEdits, notStarted, preflight, realPaths, refreshStatus, reportPaths, setRun, snapshotChangedFiles, stopReason } from '../lib/runtime'
import type { HeadResult, HeadSession } from '../lib/runtime'
import { homeOf, isWindowsPath } from '../lib/platform'
import { guardedPaths, ignoreChangedLine, ignoreChanges, snapshotIgnoreFiles } from '../lib/protect'
import type { Guarded } from '../lib/protect'
import { homeHeadRefusal, secretDirRefusal, union } from '../lib/safety'
import { readRuns, updateRuns, updateTick } from '../lib/state'
import { agyBlockedUntil, agyLivePool, readAgyUsage, runAgyHead } from './agy'
import { runBuddyHead } from './codebuddy'
import { runCodexHead } from './codex'
import { runCommandCodeHead } from './commandcode'
import { runOpenCodeHead } from './opencode'

// A hunt of 24 Heads with refuters and fix rounds must stay resumable to its end.
const RUN_HISTORY = 120
const MAX_MARKS = 12

// Codex and Antigravity number no model messages, so their turns are tool calls: a Head needs more of them for the same work.
// The cap is there to stop a runaway Head, not to size the task: one Head in twenty hit the old caps of 60 and 150 mid-work.
export const turnsOn = (engine: Engine, given: unknown) => Number(given ?? (engine === 'codex' || engine === 'agy' ? 200 : 100))

/** The first task of each session a Head started, by session id: what a resume that hits a usage limit starts again from. */
const firstTasks = new Map<string, string>()

/** The task with `{name}` and `<your-head-name>` filled in, and a line telling the Head the name Hydra tracks it by. */
export const withHeadName = (task: string, id: string) =>
  `Your Head name in this run is "${id}".\n\n${task.replace(/\{name\}|<your-head-name>/g, id)}`

/** An earlier Head's session, as the Head tool's hook resolved it from the Lead's `resume`. */
const sessionOf = (value: unknown): HeadSession | undefined => {
  const session = value as Partial<HeadSession> | undefined
  return session && typeof session.id === 'string' && typeof session.engine === 'string' && typeof session.model === 'string' ? (session as HeadSession) : undefined
}

export async function runHead($: EngineInterface, input: Record<string, unknown>, headModel: string, signal: AbortSignal, id: string, engine: Engine = DEFAULT_ENGINE, routing?: Routing) {
  const task = String(input.task ?? '').trim()
  const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : await $.session.root()
  const requested = typeof input.model === 'string' && input.model ? input.model : headModel
  const model = engine === 'agy' ? (agyBaseOf(requested) ?? agyBaseOf(headModel) ?? AGY_MODEL) : modelFor(engine, requested)
  const maxTurns = turnsOn(engine, input.maxTurns)
  const addDirs = strings(input.addDirs)
  const writeDirs = strings(input.writeDirs)
  const shell = input.shell === true || strings(input.allowShell).length > 0
  const minutes = Number(input.maxMinutes ?? DEFAULT_MINUTES)
  const effort = isHeadEffort(input.effort) ? input.effort : undefined
  const check = typeof input.check === 'string' ? input.check.trim() : ''
  const checkMinutes = checkMinutesOf(input.checkMinutes)
  const resume = sessionOf(input.resumeSession)
  if (resume) keepOwnEdits(id, strings(input.resumeFiles))

  const expected = expectedFiles(cwd, strings(input.files))
  const queued: HeadRun = { id, task: task.slice(0, 200), model, state: 'queued', turns: 0, maxTurns, activity: 'waiting for a slot', cwd, engine, addDirs, writeDirs, shell, ...(typeof input.hunt === 'string' && input.hunt ? { hunt: input.hunt } : {}), ...(expected.length > 0 ? { expected } : {}), ...(typeof input.tool_use_id === 'string' && input.tool_use_id ? { callId: input.tool_use_id } : {}) }
  await updateRuns($, list => [...list, queued].slice(-RUN_HISTORY))
  await refreshStatus($)
  await gate.enter(Boolean(input.resume || resume), id)
  try {
    if (signal.aborted) {
      await setRun($, id, { state: 'failed', endedAt: await $.clock.now(), activity: stopReason(signal) })
      await refreshStatus($)
      return {
        text: formatReport({ id, model, cwd, finished: false, rounds: 0, turns: 0, usd: 0, files: [], denied: [], finalText: '', exit: stopReason(signal), engine }),
        isDone: false,
      }
    }
    const startedAt = await $.clock.now()
    await setRun($, id, { state: 'running', startedAt, activity: 'starting' })
    await updateTick($, () => startedAt)
    const dirs = [cwd, ...writeDirs]
    const before = await snapshotChangedFiles($, id, dirs)
    const checked: Record<string, number> = {}
    const ran = await runHeadInside($, { task, cwd, model, maxTurns, addDirs, writeDirs, shell, minutes, effort, engine, check, checkMinutes, files: strings(input.files), turnsGiven: input.maxTurns, resume, since: resume ? startedAt : undefined }, signal, id, routing, checked)
    const times = await changedFileTimes($, startedAt, dirs)
    const entry = (await readRuns($)).find(run => run.id === id)
    const touched = entry?.touched ?? []
    const timeFiles = Object.keys(times)
    const checkFiles = Object.keys(checked)
    const files = ran.files ?? []
    const absolute = (file: string) => canonical(file.startsWith('/') || isWindowsPath(file) ? file : `${cwd}/${file}`)
    const paths = await reportPaths($, [cwd, ...writeDirs, ...touched.map(absolute), ...timeFiles.map(absolute), ...checkFiles.map(absolute), ...files.map(absolute)])
    const realCwd = paths.shift() ?? cwd
    const realDirs = paths.splice(0, writeDirs.length)
    const realTouched = paths.splice(0, touched.length)
    const realTimes = paths.splice(0, timeFiles.length)
    const realChecked = paths.splice(0, checkFiles.length)
    const relativeTimes = Object.fromEntries(realTimes.map((file, index) => [relativeTo(realCwd, file), times[timeFiles[index]!]!]))
    const relativeChecked = Object.fromEntries(realChecked.map((file, index) => [relativeTo(realCwd, file), checked[checkFiles[index]!]!]))
    const attributed = attributeFiles(realCwd, realTouched, [...realTimes, ...paths], relativeTimes, relativeChecked)
    const stats = priorEditStats(cwd, await diffStat($, cwd, attributed.edits), before)
    await setRun($, id, { files: attributed.edits, touched: attributed.edits, stats })
    const report = withOutsideFiles(ran.text, realCwd, editedCount(ran.text) ? paths : [], realDirs)
    const result = { ...ran, files: attributed.edits, text: withOtherWrites(withEdits(report, realCwd, attributed.edits, stats), attributed.check, attributed.folder) }
    // A Head that never got to write says nothing about the files it was given.
    const beside = expected.length > 0 ? overlappingHeads(await readRuns($), { id, cwd, startedAt, endedAt: await $.clock.now() }) : []
    const scope = result.isDone || (result.files?.length ?? 0) > 0 ? scopeLines(cwd, expected, result.files ?? [], beside) : []
    return scope.length > 0 ? { ...result, text: withSummary(result.text, scope) } : result
  } catch (error) {
    await setRun($, id, { state: 'failed', endedAt: await $.clock.now().catch(() => Date.now()), activity: String(error) }).catch(() => undefined)
    await refreshStatus($).catch(() => undefined)
    throw error
  } finally {
    forgetChangedFiles(id)
    gate.leave()
  }
}

/**
 * Where a Head is started on an engine's account (see `startHead` and `runOnAccounts`). To add an engine: write `engines/<name>.ts` (its stream fold,
 * command line, lockdown settings and a `run<Name>Head` function, as `codex.ts` does), name it in `lib/engines.ts`, and add one line to `startHead`.
 * An engine that can hold several accounts also gets an entry in `ACCOUNT_SUPPORT` (lib/accounts.ts).
 */
async function runHeadInside(
  $: EngineInterface,
  head: { task: string; cwd: string; model: string; maxTurns: number; addDirs: string[]; writeDirs: string[]; shell: boolean; minutes: number; effort?: string; engine: Engine; check: string; checkMinutes: number; files?: string[]; turnsGiven?: unknown; resume?: HeadSession; since?: number },
  outer: AbortSignal,
  id: string,
  routing?: Routing,
  checked: Record<string, number> = {},
) {
  const { task, cwd, model, maxTurns, addDirs, writeDirs, shell, minutes, effort, engine, check, checkMinutes, turnsGiven, resume, since } = head
  const home = await homeOf($)
  const [realCwd, realHome] = await realPaths($, home ? [cwd, home] : [cwd])
  const granted = await realPaths($, union(addDirs, writeDirs))
  const refusal = homeHeadRefusal(realCwd ?? cwd, realHome ?? '') ?? secretDirRefusal(granted, realHome ?? '', 'addDirs/writeDirs')
  if (refusal) {
    await setRun($, id, { state: 'failed', endedAt: await $.clock.now(), activity: refusal })
    await refreshStatus($)
    return notStarted(id, model, cwd, `${refusal} A Head never runs where Hydra's rules cannot keep it inside a project.`, engine)
  }
  const given = union([cwd, ...writeDirs], addDirs)
  const reals = await realPaths($, given)
  const guarded = await guardedPaths($, given.map((path, index) => ({ path, real: reals[index] })))
  if ('refusal' in guarded) {
    await setRun($, id, { state: 'failed', endedAt: await $.clock.now(), activity: guarded.refusal })
    await refreshStatus($)
    return notStarted(id, model, cwd, guarded.refusal, engine)
  }
  const named = withHeadName(task, id)
  const spec: HeadSpec = { task: check ? named + checkNote(check) : named, originalTask: task, files: head.files, cwd, model, maxTurns, addDirs, writeDirs, shell, minutes, effort, engine, guarded, resume, since }
  // A resumed Head stays where its session lives; a fresh one may move across accounts and engines.
  const run = async (head: HeadSpec): Promise<HeadResult> => {
    if (!head.resume) {
      const fresh = await runRoutes($, head, turnsGiven, routing, outer, id)
      if (fresh.session && !firstTasks.has(fresh.session.id)) firstTasks.set(fresh.session.id, task)
      return fresh
    }
    const resumed = await runResumed($, head, head.resume, outer, id)
    const original = firstTasks.get(head.resume.id)
    if (resumed.isDone || !resumed.engineBound || !routing?.fallback || !original || outer.aborted) return resumed
    // The session cannot move off its engine, so the work starts again elsewhere from the first brief and this follow-up.
    const moved = await runRoutes($, { ...head, resume: undefined, task: `${withHeadName(original, id)}\n\nFollow-up from the Lead, after your earlier session on ${ENGINE_LABEL[head.resume.engine]} stopped ${BOUND_WHY[resumed.engineBound]}:\n${head.task.replace(/^Your Head name in this run is "[^"]*"\.\n\n/, '')}` }, turnsGiven, routing, outer, id)
    return { ...moved, text: `fallback: resumed ${head.resume.engine} ${head.resume.model} session (${BOUND_TEXT[resumed.engineBound]}) → a fresh run with the first task\n${moved.text}` }
  }
  // Not every engine can stop a delete or a new spelling, so every run ends by comparing each `.hydraignore` with how it started.
  const before = await snapshotIgnoreFiles($, guarded.ignoreFiles)
  const result = check ? await runChecked($, spec, check, checkMinutes, run, outer, id, checked) : await run(spec)
  const changed = ignoreChanges(before, await snapshotIgnoreFiles($, guarded.ignoreFiles))
  return changed.length > 0 ? { ...result, text: withSummary(result.text, [ignoreChangedLine(changed)]) } : result
}

/** A Head with an acceptance check (`checkHead` in lib/check.ts), wired to the engine, the run record and the views. */
async function runChecked(
  $: EngineInterface,
  spec: HeadSpec,
  check: string,
  checkMinutes: number,
  run: (head: HeadSpec) => Promise<HeadResult>,
  outer: AbortSignal,
  id: string,
  checked: Record<string, number>,
): Promise<HeadResult> {
  // Each fix round reports its own tokens; the Head used all of them.
  let spent: string | undefined
  const tokensNow = async () => (await readRuns($)).find(entry => entry.id === id)?.tokens
  let last: HeadResult | undefined
  // The views show the check as its own phase, and the timeline where each try and fix round began.
  const markPhase = async (kind: 'check' | 'fix') => {
    const entry = (await readRuns($)).find(run => run.id === id)
    const tries = (entry?.check?.tries ?? 0) + (kind === 'check' ? 1 : 0)
    await setRun($, id, { check: { tries, state: kind === 'check' ? 'running' : 'fixing' }, marks: [...(entry?.marks ?? []), { at: await $.clock.now(), kind }].slice(-MAX_MARKS) })
  }
  const { result, outcome } = await checkHead<HeadResult>({
    check,
    cwd: spec.cwd,
    minutes: spec.minutes,
    effort: spec.effort,
    task: spec.originalTask ?? spec.task,
    files: spec.files,
    run: async change => {
      if (!change) return (last = await run(spec))
      await markPhase('fix')
      spent = addTokens(spent, await tokensNow())
      // A fix round continues the session that wrote the code, where the engine can: the Head keeps what it read and did.
      const session = last?.session && RESUMABLE.has(last.session.engine) ? last.session : undefined
      const again = { effort: change.effort, minutes: change.minutes }
      let ran = session ? await run({ ...spec, ...again, engine: session.engine, model: session.model, task: change.note.trim(), resume: session }) : undefined
      if (!ran || isLostSession(ran)) ran = await run({ ...spec, ...again, task: spec.task + change.note, resume: undefined })
      await setRun($, id, { tokens: addTokens(spent, await tokensNow()) })
      return (last = ran)
    },
    runCheck: async () => {
      await markPhase('check')
      const dirs = [spec.cwd, ...spec.writeDirs]
      const before = await changedFileTimes($, 0, dirs)
      try {
        return await runCheck($, check, spec.cwd, checkMinutes, { signal: outer, onWait: async () => {
          await setRun($, id, { activity: 'waiting for another Head’s check' })
          await refreshStatus($)
        }, onStart: async () => {
          await setRun($, id, { activity: `check: ${check}`.slice(0, 80) })
          await refreshStatus($)
        } })
      } finally {
        const after = await changedFileTimes($, 0, dirs)
        for (const [file, time] of Object.entries(after)) if (before[file] !== time) checked[file] = time
      }
    },
    now: () => $.clock.now(),
    isAborted: () => outer.aborted,
    onStep: async activity => {
      await setRun($, id, { state: 'running', endedAt: undefined, activity: activity.slice(0, 80) })
      await refreshStatus($)
    },
  })
  if (outcome) {
    // A pass settles it either way; a check that could not judge leaves the Head as it ended.
    const isOk = outcome.kind === 'passed' || (outcome.kind === 'unknown' && result.isDone)
    const tries = (await readRuns($)).find(run => run.id === id)?.check?.tries ?? 1
    await setRun($, id, { check: { tries, state: outcome.kind } })
    await setRun($, id, { state: isOk ? 'done' : 'failed', endedAt: await $.clock.now(), activity: outcome.kind === 'passed' ? 'check passed' : outcome.kind === 'failed' ? `check failed (exit ${outcome.exitCode})` : 'check could not run' })
    await refreshStatus($)
  }
  return result
}

/** A resumed run the engine never got going (no session, or a limit, a lost sign-in): the work starts again in a fresh session. */
const isLostSession = (result: HeadResult) => !result.isDone && (result.engineBound !== undefined || !result.sessionId)

type HeadSpec = { task: string; originalTask?: string; files?: string[]; cwd: string; model: string; maxTurns: number; addDirs: string[]; writeDirs: string[]; shell: boolean; minutes: number; effort?: string; engine: Engine; guarded: Guarded; /** An earlier Head's session to continue, on the engine and account it lives on. */ resume?: HeadSession; /** When a Head that continues another's session started: what it reports begins there. */ since?: number }

/** Continues `session` where it lives: the same engine and account, with no rotation or fallback, since no other can open it. */
async function runResumed($: EngineInterface, head: HeadSpec, session: HeadSession, outer: AbortSignal, id: string): Promise<HeadResult> {
  const account = session.account ? (await accountsOf($, session.engine)).find(entry => accountId(entry) === session.account) : undefined
  return startHead($, { ...head, engine: session.engine, model: session.model }, account?.dir ? account : undefined, outer, id)
}

/**
 * The change a new attempt makes to the run record before it starts: its turns are its own, and so is its usage. The caller
 * that moved the Head (`runRoutes`, `runOnAccounts`, `runChecked`) adds the earlier attempts' tokens back once it ends, so a
 * route that reports none leaves the total as it was rather than keeping or recounting the last route's.
 */
export const attemptStart = (before: HeadRun | undefined): Partial<HeadRun> => ({
  ...(before && before.turns > 0 ? { earlierTurns: (before.earlierTurns ?? 0) + before.turns, turns: 0 } : {}),
  tokens: undefined,
})

/** Starts one Head run on `account` (undefined: the CLI's own config): its engine's run function, with the account's env or token folder. */
async function startHead($: EngineInterface, head: HeadSpec, account: Account | undefined, outer: AbortSignal, id: string): Promise<HeadResult> {
  // A fix round or a move to another account starts the engine again: its turns and files add to the Head's, they do not replace them.
  const before = (await readRuns($)).find(run => run.id === id)
  if (before) await setRun($, id, attemptStart(before))
  const ran = await startOn($, head, account, outer, id)
  if (head.engine === 'commandcode' || head.engine === 'codebuddy' || head.engine === 'workbuddy') {
    await setRun($, id, run => ({ touched: [...new Set([...(run.touched ?? []), ...(ran.files ?? []).map(file => relativeTo(head.cwd, file))])] }))
  }
  const earlier = before?.files ?? []
  if (earlier.length > 0) await setRun($, id, run => ({ files: [...new Set([...earlier, ...(run.files ?? [])])] }))
  const files = ran.files ?? []
  const stats = files.length > 0 ? await diffStat($, head.cwd, files) : {}
  if (Object.keys(stats).length > 0) await setRun($, id, run => ({ stats: { ...run.stats, ...stats } }))
  const result = files.length > 0 ? { ...ran, text: withEditStats(ran.text, head.cwd, files, stats) } : ran
  if (!result.sessionId) return result
  return { ...result, session: { id: result.sessionId, engine: head.engine, model: head.model, ...(account ? { account: accountId(account) } : {}) } }
}

async function startOn($: EngineInterface, head: HeadSpec, account: Account | undefined, outer: AbortSignal, id: string): Promise<HeadResult> {
  const { cwd, model, maxTurns, addDirs, writeDirs, shell, minutes, effort, engine, guarded } = head
  const task = head.task + (shell && engine === 'codex' ? SHELL_MARK : '')
  const env = accountEnv(account)
  const resume = head.resume?.id
  // An Antigravity conversation lives in the Head's own HOME, which is gone once it ends: a follow-up there starts fresh.
  if (engine === 'agy') return runAgyHead($, { task, cwd, model, maxTurns, addDirs, writeDirs, shell, minutes, effort, tokenDir: account?.dir, guarded }, outer, id)
  if (engine === 'codex') return runCodexHead($, { task, cwd, model, maxTurns, addDirs: union(addDirs, writeDirs), writeDirs, minutes, effort, env, guarded, resume }, outer, id)
  if (engine === 'codebuddy') return runBuddyHead($, { task, cwd, model, maxTurns, addDirs: union(addDirs, writeDirs), writeDirs, shell, minutes, effort, env, guarded, resume }, outer, id)
  if (engine === 'workbuddy') {
    const buddyEnv = { ...workbuddyEnv(await homeOf($)), ...(env ?? {}) }
    return runBuddyHead($, { task, cwd, model, maxTurns, addDirs: union(addDirs, writeDirs), writeDirs, shell, minutes, effort, env: buddyEnv, engine: 'workbuddy', guarded, resume }, outer, id)
  }
  // OpenCode never gets a shell (it does not check a command's paths) and takes no effort level.
  if (engine === 'opencode') return runOpenCodeHead($, { task, cwd, model, maxTurns, addDirs, writeDirs, minutes, env, guarded, resume }, outer, id)
  return runCommandCodeHead($, { task, cwd, model, maxTurns, addDirs, writeDirs, shell, minutes, effort, guarded, resume, since: head.since }, outer, id)
}

/** Why a route stopped, as the report's fallback line says it. */
const BOUND_TEXT: Record<EngineBound, string> = { quota: 'usage limit', 'signed out': 'not signed in', unavailable: 'could not start here' }
const BOUND_WHY: Record<EngineBound, string> = { quota: 'at a usage limit', 'signed out': 'because its sign-in failed', unavailable: 'because it could not start there' }

/** The engine's own first error line for a route that could not start, cut for the fallback line. */
export const unavailableWhy = (failure: string | undefined) => (failure ?? '').split('\n').map(line => line.trim()).find(Boolean)?.slice(0, 120) ?? ''

export type Route = { engine: Engine; model: string }
const routeKey = (route: Route) => `${route.engine}:${route.model}`
const routeText = (route: Route) => `${route.engine} ${route.model}`
const MAX_ROUTES = 4
const MAX_MODELS_PER_ENGINE = 2

/**
 * Runs a Head on its engine and model and, when the engine stops it (`engineBound`: every account at its limit, signed out, a
 * setup this engine cannot run), on the next route that is free: another model of the same engine first (its own usage pool),
 * then the other engines in `FALLBACK_ORDER`, as far as `routing` allows. Each move carries a note naming the files already
 * changed, and the report starts with the routes taken. At most `MAX_ROUTES` runs.
 */
async function runRoutes($: EngineInterface, head: HeadSpec, turnsGiven: unknown, routing: Routing | undefined, outer: AbortSignal, id: string): Promise<HeadResult> {
  const startedAt = await $.clock.now()
  const tried = new Set([routeKey(head)])
  const trail: string[] = []
  const edited: string[] = []
  let spent: string | undefined
  const tokensNow = async () => (await readRuns($)).find(run => run.id === id)?.tokens
  let current: HeadSpec = head
  let result = await runOnAccounts($, current, outer, id)
  let ending = ''
  while (!result.isDone && !outer.aborted && result.engineBound && routing?.fallback) {
    for (const file of result.files ?? []) if (!edited.includes(file)) edited.push(file)
    const why = result.engineBound === 'unavailable' ? unavailableWhy(result.failure) : ''
    if (result.engineBound === 'unavailable') await recordUnavailable($, current.engine, current.model, why || 'no reason given').catch(() => undefined)
    trail.push(`${routeText(current)} (${BOUND_TEXT[result.engineBound]}${why ? `: ${why}` : ''})`)
    const next = tried.size < MAX_ROUTES ? await nextRoute($, head, current, result.engineBound, routing, tried) : undefined
    if (!next) {
      ending = tried.size < MAX_ROUTES ? 'no other engine or model is free' : `stopped after ${MAX_ROUTES} routes`
      break
    }
    tried.add(routeKey(next))
    spent = addTokens(spent, await tokensNow())
    const where = next.engine === current.engine ? `${current.model} on ${ENGINE_LABEL[current.engine]}` : ENGINE_LABEL[current.engine]
    const note = `\n\n${switchNote(edited.map(file => relativeTo(head.cwd, file)), where, BOUND_WHY[result.engineBound])}`
    const minutes = Math.max(1, head.minutes - Math.floor(((await $.clock.now()) - startedAt) / 60_000))
    await setRun($, id, { engine: next.engine, model: next.model, account: undefined, state: 'running', endedAt: undefined, activity: `moved to ${routeText(next)}` })
    current = { ...head, ...next, maxTurns: turnsOn(next.engine, turnsGiven), task: head.task + note, minutes }
    result = await runOnAccounts($, current, outer, id)
  }
  if (spent) await setRun($, id, { tokens: addTokens(spent, await tokensNow()) })
  // The last attempt's report lists its own edits only: the files of the attempts before a move are the Head's too.
  const all = [...edited, ...(result.files ?? []).filter(file => !edited.includes(file))]
  if (all.length > editedCount(result.text)) result = { ...result, files: all, text: withEdits(result.text, head.cwd, all, await diffStat($, head.cwd, all)) }
  if (trail.length === 0) return result
  const line = `fallback: ${trail.join(' → ')}${ending ? ` (${ending})` : ` → ${routeText(current)}`}`
  const offline = lostSearch(head, current) ? `\n⚠ asked for ${routeText(head)}, which searches the web; it ran on ${routeText(current)}, which may not: check any sources it cites` : ''
  return { ...result, text: `${line}${offline}\n${result.text}` }
}

/** Whether a web research task moved from Antigravity to another engine. */
export const lostSearch = (asked: Route & { task?: string }, ran: Route) => asked.engine === 'agy' && ran.engine !== 'agy' && /\b(?:web research|web search|research(?:ing)? (?:the )?web|search(?:ing)? (?:the )?web|https?:\/\/\S+)\b/i.test(asked.task ?? '')

/** Where a Head may go next, nearest first, before any check: `current`'s models in other pools (not for a lost sign-in), then the engines in `first`'s fallback order. */
export const fallbackRoutes = (first: Engine, current: Route, bound: EngineBound, routing: Routing): Route[] => {
  const routes: Route[] = []
  if (bound !== 'signed out') for (const model of modelAlternates(current.engine, current.model)) routes.push({ engine: current.engine, model: modelOn(current.engine, model, routing.headModel, routing.configured) })
  for (const engine of FALLBACK_ORDER[first]) {
    if (engine === current.engine || (routing.pool && !routing.pool.includes(engine))) continue
    routes.push({ engine, model: modelOn(engine, routing.model, routing.headModel, routing.configured) })
  }
  return routes
}

/**
 * The next route for a Head the engine stopped: on a usage limit or a model this engine cannot start, the same engine's models in
 * other pools first; then each engine in the first engine's fallback order that the auto pool allows, passes its checks, has the
 * person's saved consent and has an account free for that model.
 */
async function nextRoute($: EngineInterface, head: HeadSpec, current: HeadSpec, bound: EngineBound, routing: Routing, tried: ReadonlySet<string>): Promise<Route | undefined> {
  const candidates = fallbackRoutes(head.engine, current, bound, routing)
  const now = await $.clock.now()
  const cooldowns = await readCooldowns($)
  // An engine's other models often share the account's exhausted credits: after two of them the Head moves to another engine.
  const onEngine = [...tried].filter(key => key.startsWith(`${current.engine}:`)).length
  for (const route of candidates) {
    if (tried.has(routeKey(route))) continue
    if (route.engine === current.engine && onEngine >= MAX_MODELS_PER_ENGINE) continue
    if (route.engine !== current.engine && ((await preflight($, route.engine)).problems.length > 0 || !(await hasConsent($, route.model, false, route.engine)))) continue
    const routeAccounts = await accountsOf($, route.engine)
    const picked = pickAccount(route.engine, routeAccounts, cooldowns, now, 'fill', {}, [], await livePoolOf($, route.engine, route.model, routeAccounts))
    if (picked.account) return route
  }
  return undefined
}

/**
 * A Head on its engine's accounts: `rotateAccounts` (lib/accounts.ts) runs it on the strategy's pick and, when it stops at a usage
 * limit or its sign-in fails, on the next free account. With one account it still records the limit, so the next Head goes
 * elsewhere at once. Antigravity accounts are checked against `agy /usage` before a Head starts on one. Here the steps are wired
 * to the store, the run record and the engine.
 */
async function runOnAccounts($: EngineInterface, head: HeadSpec, outer: AbortSignal, id: string): Promise<HeadResult> {
  const { engine, cwd, model } = head
  const accounts = await accountsOf($, engine)
  const pool = await livePoolOf($, engine, model, accounts)
  const named = (name: string) => accounts.find(account => accountId(account) === name)
  // This route starts its own usage record, even when no account is free to start it; `runRoutes` adds the routes before it back.
  await setRun($, id, { tokens: undefined })
  // Each account's run reports its own tokens; a Head that switched used every one of them.
  let spent: string | undefined
  const tokensNow = async () => (await readRuns($)).find(run => run.id === id)?.tokens
  const result = await rotateAccounts<HeadResult>({
    count: accounts.length,
    minutes: head.minutes,
    cwd,
    engine,
    pool,
    isAborted: () => outer.aborted,
    pick: tried => pickWithQuota($, engine, model, accounts, tried, pool),
    now: () => $.clock.now(),
    begin: async (name, isSwitch) => {
      if (isSwitch) spent = addTokens(spent, await tokensNow())
      await markUsed($, name, await $.clock.now())
      if (accounts.length > 1) await setRun($, id, { account: name, ...(isSwitch ? { state: 'running' as const, endedAt: undefined, activity: `switched to ${name}` } : {}) })
    },
    run: (account, note, minutes) => startHead($, { ...head, task: head.task + note, minutes }, account.dir ? account : undefined, outer, id),
    cooled: async (key, until) => {
      // Antigravity says exactly when each bucket refills; its error text may not.
      const account = engine === 'agy' ? named(key.split('#')[0]!) : undefined
      const exact = account ? agyBlockedUntil(await readAgyUsage($, account.dir, true), model) : undefined
      await recordCooldown($, key, exact ?? until)
    },
    signedOut: name => recordSignedOut($, name),
    refuse: async reason => {
      await setRun($, id, { state: 'failed', endedAt: await $.clock.now(), activity: reason })
      await refreshStatus($)
      return notStarted(id, model, cwd, reason, engine)
    },
  })
  if (spent) await setRun($, id, { tokens: addTokens(spent, await tokensNow()) })
  return result
}

/** The usage pool a limit on `model` cools: for Antigravity the group its own `/usage` lists the model in, so a split group cools only its models. */
async function livePoolOf($: EngineInterface, engine: Engine, model: string, accounts: readonly Account[]): Promise<string | undefined> {
  if (engine !== 'agy') return usagePoolOf(engine, model)
  return agyLivePool(await readAgyUsage($, accounts[0]?.dir).catch(() => []), model)
}

/** `pickUsable`, and for Antigravity a look at the account's quota first: a spent bucket is recorded as a cooldown and the next account picked. */
async function pickWithQuota($: EngineInterface, engine: Engine, model: string, accounts: readonly Account[], tried: readonly string[], pool?: string): Promise<Picked> {
  for (let left = accounts.length; ; left--) {
    const picked = await pickUsable($, engine, accounts, tried, pool)
    if (engine !== 'agy' || !picked.account || left <= 0) return picked
    const until = agyBlockedUntil(await readAgyUsage($, picked.account.dir), model)
    if (until === undefined || until <= (await $.clock.now())) return picked
    await recordCooldown($, cooldownKey(accountId(picked.account), pool), until)
  }
}
