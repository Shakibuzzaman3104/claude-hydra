/**
 * @author Shakib
 * @since 15/10/26
 */
import type { EngineInterface } from 'claude-code'

import { effortModeOf, headEffort, nearestEffort, supportedEfforts } from '../lib/effort'
import { applyEvent, describeTool, formatReport, relativeTo } from '../lib/format'
import type { SessionReport, StreamEvent } from '../lib/format'
import { createCallCounter, endActivity, exitOf, runRounds } from '../lib/rounds'
import type { RoundSpec } from '../lib/rounds'
import { compareChangedFiles, pump, refreshHeads, refreshStatus, setRun, snapshotChangedFiles, stopReason, summaryOf } from '../lib/runtime'
import type { IdleLimits, Round, RoundArgs } from '../lib/runtime'
import { DANGEROUS_SHELL, SECRET_PATHS, guardCommand, isWithin, strictGuardCommand, trimSlash, union } from '../lib/safety'
import type { HeadNeeds } from '../lib/safety'
import { homeOf, isWindowsPath, platformOf, pythonOf, removeFile, runScript, writeAtomically } from '../lib/platform'
import { baseName } from '../lib/protect'
import type { Guarded } from '../lib/protect'
import { readMode } from '../lib/state'

const RULES_FILE = '.commandcode/settings.local.json'
/** The write guard's policy on native Windows, where the guard is the whole lockdown (see `guardPolicy`). */
const POLICY_FILE = '.commandcode/hydra-guard.json'
const OWNER = 'hydra'

const WATCHED = new Set(['turn_end', 'thinking_start', 'tool_queued', 'tool_running', 'tool_completed', 'tool_denied'])
export const COMMANDCODE_WATCHDOG: IdleLimits = { firstMs: 600_000, idleMs: 600_000 }

/** A session's cost, edits and denials from its transcript; with `since`, only from then on: a Head that continues a session reports its own part. */
export async function sessionReport($: EngineInterface, sessionId: string, since?: number): Promise<SessionReport> {
  try {
    const ran = await runScript($, 'cc-usage.py', ['--report', sessionId, ...(since ? [String(since)] : [])])
    return JSON.parse(ran.stdout) as SessionReport
  } catch {
    return { usd: null, files: [], denied: [], toolCalls: 0 }
  }
}

/**
 * Inside the project a Head may edit anything except the repo's history, Hydra's own rules and secret files.
 * Shell rules match `.env` only as a path (after a space, `/` or `=`), so `process.env` still runs.
 */
export const PROJECT_DENY = [
  'Edit(/.git/**)', 'Edit(/.commandcode/**)', 'Edit(.hydraignore)', 'Shell(* .hydraignore*)', 'Shell(*/.hydraignore*)', 'Shell(*=.hydraignore*)',
  'Read(.env)', 'Read(.env.*)', 'Edit(.env)', 'Edit(.env.*)', 'Shell(* .env*)', 'Shell(*/.env*)', 'Shell(*=.env*)',
]

/** The grep tool ignores Read rules and has no path-scoped deny, so it is denied whole when a `.env` file is in reach. */
export const SEARCH_DENY = 'Grep'

type Permissions = { allow?: string[]; deny?: string[]; additionalDirectories?: string[] }
type GuardHook = { matcher?: string; hooks: { type: 'command'; command: string; timeout: number; failClosed?: boolean }[] }

/** A running Head the rules file is kept for: `key` is `<session id>/<head id>`, `until` when it must have ended. */
export type HeadEntry = HeadNeeds & { key: string; until: number }
type HeadSettings = { managedBy?: string; hydraHeads?: HeadEntry[]; hydraTasteExisted?: boolean; permissions?: Permissions; hooks?: { PreToolUse: GuardHook[] } }

/**
 * Hydra's rules for Heads run under --yolo: deny rules are the only thing yolo honours, so every write outside the
 * project is denied path by path, and shell is denied outright unless a running Head in this project asked for it.
 */
/** The folders outside the project that the running Heads may write to, from every Head's `writeDirs`. */
export const writeDirsOf = (heads: readonly HeadNeeds[]) => heads.reduce<string[]>((dirs, head) => union(dirs, head.writeDirs ?? []), [])

/** What stays protected inside a folder a Head may write to: its history, its Command Code settings and its secrets. */
export const writeDirDeny = (dir: string) => [
  `Edit(/${dir}/.git/**)`, `Edit(/${dir}/.commandcode/**)`, `Edit(/${dir}/**/.hydraignore)`,
  `Edit(/${dir}/**/.env)`, `Edit(/${dir}/**/.env.*)`, `Read(/${dir}/**/.env)`, `Read(/${dir}/**/.env.*)`,
]

/**
 * The person's credential folders, denied to the read tool (and to shell commands that name them): under --yolo a
 * Command Code Head can otherwise read any file on the disk. Its grep tool ignores Read rules, which is why it is
 * denied whole whenever a `.env` file is in reach; a credential folder outside the project is beyond its search root.
 * The shell rules name the folder under home (`/Users/me/.aws`, `~/.aws`, `$HOME/.aws`), so a project's own `.docker`
 * folder stays usable.
 */
export const secretReadDeny = (home: string) => {
  const base = trimSlash(home)
  if (!base || base === '/') return []
  return SECRET_PATHS.flatMap(dir => [
    `Read(/${base}/${dir})`, `Read(/${base}/${dir}/**)`, `Shell(*${base}/${dir}*)`, `Shell(*~/${dir}*)`, `Shell(*$HOME/${dir}*)`, `Shell(*\${HOME}/${dir}*)`,
  ])
}

/** The paths `.hydraignore` names, kept from every tool as `.env` files are: read, edit, and shell lines that name them. */
export const guardedDeny = (paths: readonly string[]) => [
  ...paths.flatMap(path => [`Read(/${path})`, `Read(/${path}/**)`, `Edit(/${path})`, `Edit(/${path}/**)`]),
  ...[...new Set(paths.map(baseName))].flatMap(name => [`Shell(* ${name}*)`, `Shell(*/${name}*)`, `Shell(*=${name}*)`]),
]

/** Every running Head's `.hydraignore` matches. */
export const guardedOf = (heads: readonly HeadNeeds[]) => heads.reduce<string[]>((paths, head) => union(paths, head.guarded?.paths ?? []), [])

export const headSettings = (heads: readonly HeadNeeds[], outsideDeny: readonly string[], hasEnvFile = false, guard?: string, home = '', strict = false): HeadSettings => {
  const shell = !strict && heads.some(head => head.shell)
  const writeDirs = writeDirsOf(heads)
  const guarded = guardedOf(heads)
  return {
    managedBy: OWNER,
    permissions: {
      deny: [
        ...outsideDeny, ...PROJECT_DENY, ...writeDirs.flatMap(writeDirDeny), ...secretReadDeny(home), ...guardedDeny(guarded),
        ...(shell ? DANGEROUS_SHELL : ['Shell']), ...(strict || hasEnvFile || guarded.length > 0 ? [SEARCH_DENY] : []),
      ],
      additionalDirectories: heads.reduce<string[]>((dirs, head) => union(dirs, [...head.addDirs, ...(head.writeDirs ?? [])]), []),
    },
    ...(guard
      ? {
          hooks: {
            PreToolUse: [
              strict
                ? { hooks: [{ type: 'command' as const, command: guard, timeout: 10, failClosed: true }] }
                : { matcher: 'write|edit', hooks: [{ type: 'command' as const, command: guard, timeout: 10 }] },
            ],
          },
        }
      : {}),
  }
}

/**
 * The write guard's policy on native Windows, where Command Code's path rules cannot name a drive and so cannot keep a
 * --yolo Head in: the guard runs before every tool call (no matcher, fail-closed), allows only the file tools it knows,
 * and keeps them inside `write` (the project and `writeDirs`) and `read` (plus `addDirs`), away from credential folders
 * under `home` and `.hydraignore` matches. Shell and search stay denied by rule as well.
 */
export const guardPolicy = (cwd: string, heads: readonly HeadNeeds[], home: string) => ({
  write: [cwd, ...writeDirsOf(heads)],
  read: heads.reduce<string[]>((dirs, head) => union(dirs, head.addDirs), []),
  guarded: guardedOf(heads),
  home,
  secrets: SECRET_PATHS,
})

/** Each folder above one of `roots` (and not inside any), with the names that lead down to a root from it. */
export const waysDown = (roots: readonly string[]) => {
  const ways = new Map<string, Set<string>>()
  for (const root of roots) {
    let base = ''
    for (const part of root.split('/').filter(Boolean)) {
      if (roots.some(other => base && isWithin(base, other))) break
      ways.set(base, (ways.get(base) ?? new Set()).add(part))
      base += `/${part}`
    }
  }
  return ways
}

/**
 * Deny rules for every folder above the project and the `writeDirs`: each entry but the ways down, and any new
 * file directly in it. A new subfolder of an ancestor can't be named by a rule; the write guard denies those.
 * Command Code matches rules ignoring case, so a sibling named like a way down in another case is left to the guard.
 */
export const ancestorDenyRules = (roots: readonly string[], entriesOf: (dir: string) => readonly string[]) => {
  const rules: string[] = []
  for (const [base, names] of waysDown(roots)) {
    rules.push(`Edit(/${base}/*)`)
    const down = new Set([...names].map(name => name.toLowerCase()))
    for (const name of entriesOf(base || '/')) {
      if (down.has(name.toLowerCase())) continue
      const path = `${base}/${name}`.slice(1)
      rules.push(`Edit(//${path})`, `Edit(//${path}/**)`)
    }
  }
  return rules
}

async function outsideDenyRules($: EngineInterface, roots: readonly string[]) {
  const listings = new Map<string, string[]>()
  for (const base of waysDown(roots).keys()) listings.set(base || '/', (await $.fs.list(base || '/')).map(entry => entry.name))
  return ancestorDenyRules(roots, dir => listings.get(dir) ?? [])
}

/** This session's running Heads plus other sessions' still in time; this session's own come from `mine` alone. */
export const mergeHeads = (inFile: readonly HeadEntry[], mine: readonly HeadEntry[], sessionId: string, now: number) => [
  ...inFile.filter(entry => !entry.key.startsWith(`${sessionId}/`) && entry.until > now),
  ...mine,
]

const projects = new Map<string, Map<string, HeadEntry>>()
const searchOff = new Map<string, string>()
const UNTIL_SLACK_MS = 5 * 60_000

/** The first `.env` file under `dirs`, or why the check failed; a failed check counts as found. */
export async function findEnvFile($: EngineInterface, dirs: readonly string[]): Promise<string | undefined> {
  const found = await $.process.run([
    'find', ...dirs, '(', '-name', '.git', '-o', '-name', 'node_modules', ')', '-prune', '-o',
    '-type', 'f', '(', '-name', '.env', '-o', '-name', '.env.*', ')',
    '!', '-name', '.env.example', '!', '-name', '.env.sample', '!', '-name', '.env.template', '!', '-name', '.env.dist', '-print', '-quit',
  ]).catch(() => null)
  if (!found) return 'the .env check could not run'
  const first = found.stdout.split('\n')[0]?.trim()
  if (first) return first
  return found.exitCode === 0 ? undefined : 'the .env check could not read every folder'
}

const rulesPath = (cwd: string) => `${cwd.replace(/\/$/, '')}/${RULES_FILE}`
const policyPath = (cwd: string) => `${cwd.replace(/\/$/, '')}/${POLICY_FILE}`

/** Why a Command Code Head has no search tool on native Windows, in place of the `.env` file that turns it off elsewhere. */
export const WINDOWS_SEARCH_OFF = 'windows'

export const RULES_INVALID = `${RULES_FILE} is not valid JSON. Fix or delete it, then run the Head again.`
export const RULES_TAKEN = `${RULES_FILE} holds your own Command Code rules, and Hydra needs that file to lock Heads down. Move your rules to .commandcode/settings.json (Command Code reads both), then run the Head again.`

/**
 * Writes the project's rules for the Heads running in it, from this session and any other, and deletes the file
 * once none is left, so the person's own Command Code runs never inherit them. Returns why it refused, if it did.
 * Calls for one project run one at a time: each reads the file, awaits slow checks, then rewrites it, so Heads of a
 * hunt starting together would otherwise read each other's half-written file or write over each other's entries.
 */
export function writeRules($: EngineInterface, cwd: string): Promise<string | undefined> {
  const key = rulesPath(cwd)
  const next = (rulesWrites.get(key) ?? Promise.resolve()).then(() => writeRulesNow($, cwd))
  const settled = next.catch(() => undefined)
  rulesWrites.set(key, settled)
  void settled.then(() => {
    if (rulesWrites.get(key) === settled) rulesWrites.delete(key)
  })
  return next
}

/** The last `writeRules` queued per rules file; the next one waits for it. */
const rulesWrites = new Map<string, Promise<unknown>>()

async function writeRulesNow($: EngineInterface, cwd: string): Promise<string | undefined> {
  const path = rulesPath(cwd)
  const strict = (await platformOf($)) === 'windows'
  let inFile: HeadEntry[] = []
  let tasteExisted: boolean | undefined
  if (await $.fs.exists(path)) {
    let existing: HeadSettings
    try {
      existing = JSON.parse(await $.fs.read(path)) as HeadSettings
    } catch {
      return RULES_INVALID
    }
    if (existing.managedBy !== OWNER) return RULES_TAKEN
    inFile = Array.isArray(existing.hydraHeads) ? existing.hydraHeads : []
    tasteExisted = existing.hydraTasteExisted
  }
  const heads = mergeHeads(inFile, [...(projects.get(cwd)?.values() ?? [])], await $.session.id(), await $.clock.now())
  if (heads.length === 0) {
    searchOff.delete(cwd)
    if (await $.fs.exists(path)) await removeFile($, path)
    if (strict) await removeFile($, policyPath(cwd)).catch(() => undefined)
    const taste = `${cwd.replace(/\/$/, '')}/.commandcode/taste`
    const tasteFile = `${taste}/taste.md`
    if (tasteExisted === false) {
      const contents = await $.fs.read(tasteFile).catch(() => undefined)
      if (contents === '') await removeFile($, tasteFile).catch(() => undefined)
      await removeFile($, taste, true).catch(() => undefined)
    }
    await removeFile($, `${cwd.replace(/\/$/, '')}/.commandcode`, true).catch(() => undefined)
    return undefined
  }
  const writeDirs = writeDirsOf(heads)
  tasteExisted ??= await $.fs.exists(`${cwd.replace(/\/$/, '')}/.commandcode/taste`)
  const home = await homeOf($)
  let settings: HeadSettings
  if (strict) {
    // Search is always off here (the guard cannot filter what grep reads), and the guard replaces the outside deny list.
    const python = await pythonOf($)
    if (!python) return 'Python 3 is missing, and on Windows the write guard (a Python script) is the whole lockdown. Install it from python.org, then run the Head again.'
    searchOff.set(cwd, WINDOWS_SEARCH_OFF)
    await writeAtomically($, policyPath(cwd), JSON.stringify(guardPolicy(cwd, heads, home), null, 2) + '\n')
    settings = headSettings(heads, [], true, strictGuardCommand($.plugin.root, policyPath(cwd), python), home, true)
  } else {
    const envFile = (await findEnvFile($, [cwd, ...heads.reduce<string[]>((dirs, head) => union(dirs, head.addDirs), []), ...writeDirs])) ?? guardedOf(heads)[0]
    if (envFile) searchOff.set(cwd, envFile)
    else searchOff.delete(cwd)
    const outsideDeny = await outsideDenyRules($, [cwd, ...writeDirs])
    settings = headSettings(heads, outsideDeny, Boolean(envFile), guardCommand($.plugin.root, cwd, writeDirs), home)
  }
  await writeAtomically($, path, JSON.stringify({ ...settings, hydraHeads: heads, hydraTasteExisted: tasteExisted }, null, 2) + '\n')
  const exclude = await $.process.run(['git', '-C', cwd, 'rev-parse', '--git-path', 'info/exclude']).catch(() => null)
  if (exclude?.exitCode === 0) {
    const file = exclude.stdout.trim().replace(/\\/g, '/')
    const excludePath = file.startsWith('/') || isWindowsPath(file) ? file : `${cwd.replace(/\/$/, '')}/${file}`
    const current = (await $.fs.exists(excludePath)) ? await $.fs.read(excludePath) : ''
    const missing = [RULES_FILE, ...(strict ? [POLICY_FILE] : [])].filter(entry => !current.split(/\r?\n/).includes(entry))
    if (missing.length > 0) await $.fs.write(excludePath, `${current.replace(/\n?$/, '\n')}${missing.join('\n')}\n`)
  }
  return undefined
}

/**
 * Command Code 1.65 anchors a path rule at `/` or the project, so no rule can name `D:/…`: on a Windows path the
 * outside-the-project deny list cannot be written and a --yolo Head could write anywhere (verified with a live Head).
 * On native Windows the strict write guard takes over (`guardPolicy`); a Windows path anywhere else is still refused.
 */
export const windowsPathRefusal = (cwd: string) =>
  /^[A-Za-z]:|^\\\\|\\/.test(cwd)
    ? `${cwd} is a Windows path, and Command Code cannot deny writes to one (its rules cannot name a drive), so Hydra cannot lock a Head into it. Run Claude Code under WSL instead.`
    : undefined

export async function joinProject($: EngineInterface, cwd: string, id: string, needs: HeadNeeds, minutes: number) {
  const unsupported = (await platformOf($)) === 'windows' ? undefined : windowsPathRefusal(cwd)
  if (unsupported) return unsupported
  const until = (await $.clock.now()) + minutes * 60_000 + UNTIL_SLACK_MS
  const key = `${await $.session.id()}/${id}`
  // Looked up after the awaits, with no await before the set: Heads joining at once must share one map.
  const heads = projects.get(cwd) ?? new Map<string, HeadEntry>()
  heads.set(id, { ...needs, key, until })
  projects.set(cwd, heads)
  const refusal = await writeRules($, cwd).catch(error => `Hydra could not write ${RULES_FILE} (${String(error).slice(0, 160)}). Check that the project folder is writable, then run the Head again.`)
  if (refusal) heads.delete(id)
  return refusal
}

export async function leaveProject($: EngineInterface, cwd: string, id: string) {
  projects.get(cwd)?.delete(id)
  await writeRules($, cwd).catch(() => undefined)
}

/** Runs one process and keeps its own streamed session and response. */
export async function runRound(
  $: EngineInterface,
  argv: RoundArgs,
  signal: AbortSignal,
  onEvent: (event: StreamEvent) => Promise<void>,
  onSession: (sessionId: string) => Promise<void> = async () => undefined,
): Promise<Round> {
  const args = ['commandcode', '-p', argv.prompt, '-m', argv.model, '--max-turns', String(argv.maxTurns),
    '--output-format', 'json', '--skip-onboarding', '--yolo', '--trust']
  for (const dir of argv.addDirs) args.push('--add-dir', dir)
  if (argv.effort) args.push('--effort', argv.effort)
  if (argv.resume) args.push('--resume', argv.resume)
  let result: Record<string, unknown> | null = null
  let started: string | undefined
  let streamedText: string | undefined
  let pending: StreamEvent | undefined
  const { errors, exit } = await pump($, args, argv.cwd, signal, async line => {
    if (!line.trim().startsWith('{')) return false
    try {
      const row = JSON.parse(line) as { type?: string; sessionId?: string; event?: StreamEvent & { sessionId?: string; result?: { finalText?: string } } }
      if (!started && row.event?.type === 'run_start' && typeof row.event.sessionId === 'string' && row.event.sessionId) {
        started = row.event.sessionId
        await onSession(started)
      }
      if (row.event?.type === 'run_end' && typeof row.event.result?.finalText === 'string') streamedText = row.event.result.finalText
      if (row.event?.type === 'tool_queued' || row.event?.type === 'tool_running') {
        pending = { ...(pending?.toolCallId === row.event.toolCallId ? pending : {}), ...row.event, input: row.event.input ?? (pending && pending.toolCallId === row.event.toolCallId ? pending.input : undefined) }
      }
      if ((row.event?.type === 'tool_completed' || row.event?.type === 'tool_denied') && (!row.event.toolCallId || row.event.toolCallId === pending?.toolCallId)) pending = undefined
      if (row.type === 'result') result = row as Record<string, unknown>
      if (row.event && WATCHED.has(row.event.type)) await onEvent(row.event)
    } catch {
      // A partial or non-JSON line from the CLI; the final result line is what counts.
    }
    return false
  }, undefined, COMMANDCODE_WATCHDOG)
  const final = result as Record<string, unknown> | null
  const own = started ?? argv.resume
  const matched = own && final?.sessionId === own
  return {
    finalText: streamedText ?? (matched ? String(final?.finalText ?? '') : ''),
    sessionId: own,
    startedSession: started,
    subtype: matched && typeof final?.subtype === 'string' ? final.subtype : undefined,
    code: exit.code,
    signal: exit.signal,
    errors: [errors, exit.signal === 'idle' ? commandcodeStall(pending, argv.cwd) : ''].filter(Boolean).join('\n'),
  }
}

export const commandcodeStall = (call?: StreamEvent, cwd = '') =>
  `stalled: no output for 10 min${call ? ` while running ${describeTool(call.toolName === 'Shell' ? 'shell_command' : call.toolName ?? 'tool', call.input, cwd)}` : ''}`

/** Runs a round at `effort`; if the model refuses that level, reruns once at its nearest supported one. */
export async function runRoundAt(
  $: EngineInterface,
  argv: RoundArgs,
  signal: AbortSignal,
  onEvent: (event: StreamEvent) => Promise<void>,
  onSession: (sessionId: string) => Promise<void>,
): Promise<Round & { effort?: string }> {
  const round = await runRound($, argv, signal, onEvent, onSession)
  if (round.startedSession || !argv.effort || signal.aborted || round.signal === 'idle') return { ...round, effort: argv.effort }
  if (/no reasoning effort/i.test(round.errors)) return { ...(await runRound($, { ...argv, effort: undefined }, signal, onEvent, onSession)), effort: undefined }
  const effort = /Unknown effort/i.test(round.errors) ? nearestEffort(argv.effort, supportedEfforts(round.errors)) : undefined
  if (!effort || effort === argv.effort) return { ...round, effort: argv.effort }
  return { ...(await runRound($, { ...argv, effort }, signal, onEvent, onSession)), effort }
}

export const TEMP_RULE = '\nTemporary files go in the project (cwd) or a writeDirs folder, never the engine scratchpad or /tmp, which are denied.'
const NETWORK_ERROR = 'Unable to connect to the API'

export const commandcodeEfforts = () => {
  const mapped = new Map<string, string | undefined>()
  return {
    requested: (effort: string) => nearestEffort(effort, ['off', 'low', 'high', 'max'])!,
    get: (effort: string) => mapped.has(effort) ? mapped.get(effort) : effort,
    set: (effort: string, actual: string | undefined) => mapped.set(effort, actual),
  }
}

export async function retryNetwork(
  round: RoundSpec, signal: AbortSignal, turns: () => number,
  run: (round: RoundSpec) => Promise<Round & { effort?: string }>,
  sleep: (ms: number, signal: AbortSignal) => Promise<unknown>,
  retried: () => void,
) {
  const before = turns()
  let result = await run(round)
  for (let attempt = 1; attempt <= 2 && result.code === 6 && result.signal !== 'idle' && result.errors.includes(NETWORK_ERROR) && result.sessionId && !signal.aborted && turns() - before < round.maxTurns; attempt++) {
    await Promise.resolve(sleep(attempt * 30_000, signal)).catch(() => undefined)
    if (signal.aborted || turns() - before >= round.maxTurns) break
    retried()
    result = await run({ ...round, prompt: 'The network cut you off; continue where you stopped.', maxTurns: round.maxTurns - (turns() - before), resume: result.sessionId })
  }
  return result
}

/** A Head on Command Code: the project's shared rules file, then rounds until it reports HEAD DONE. */
export async function runCommandCodeHead(
  $: EngineInterface,
  head: { task: string; cwd: string; model: string; maxTurns: number; addDirs: string[]; writeDirs: string[]; shell: boolean; minutes: number; effort?: string; guarded?: Guarded; resume?: string; since?: number },
  outer: AbortSignal,
  id: string,
) {
  const { task, cwd, model, maxTurns, addDirs, writeDirs, minutes, effort, guarded } = head
  const strict = (await platformOf($)) === 'windows'
  const shell = head.shell && !strict
  const refusal = await joinProject($, cwd, id, { addDirs, writeDirs, shell, guarded }, minutes)
  if (refusal) {
    await setRun($, id, { state: 'failed', endedAt: await $.clock.now(), activity: refusal })
    await refreshStatus($)
    return {
      text: formatReport({
        id, model, cwd, finished: false, rounds: 0, turns: 0, usd: 0, files: [], denied: [], finalText: '',
        exit: 'not started', rulesNote: `${refusal} The Head runs with --yolo, so it never starts without Hydra's rules.`,
      }),
      isDone: false,
    }
  }
  const envFile = searchOff.get(cwd)
  const rulesNote = strict
    ? `native Windows: the write guard checks every call; no shell${head.shell ? ' (shell: true ignored)' : ''}, no search tool`
    : envFile ? `search tool denied because ${relativeTo(cwd, envFile)} is in reach` : undefined
  try {
    return await runLockedHead($, { task, cwd, model, maxTurns, addDirs: union(addDirs, writeDirs), writeDirs, minutes, rulesNote, effort, resume: head.resume, since: head.since }, outer, id)
  } finally {
    await leaveProject($, cwd, id)
  }
}

async function runLockedHead(
  $: EngineInterface,
  head: { task: string; cwd: string; model: string; maxTurns: number; addDirs: string[]; writeDirs: string[]; minutes: number; rulesNote?: string; effort?: string; resume?: string; /** When the Head that continues this session started: its report covers the transcript from then on. */ since?: number },
  outer: AbortSignal,
  id: string,
) {
  const { task, cwd, model, maxTurns, addDirs, minutes, rulesNote } = head
  // Read each round, so a /hydra effort change reaches a running Head at its next round.
  const effortNow = async () => headEffort(effortModeOf(await readMode($)), head.effort)

  let turns = 0
  const labels = new Map<string, string>()
  const counter = createCallCounter()
  const mapped = commandcodeEfforts()
  let networkRetries = 0
  const onEvent = async (event: StreamEvent) => {
    counter.see(event)
    if (event.type === 'turn_end') turns++
    await setRun($, id, run => applyEvent(run, event, labels, cwd))
  }
  const runRound = async (round: RoundSpec, signal: AbortSignal) => {
    const requested = mapped.requested(await effortNow())
    return retryNetwork(round, signal, () => turns, async spec => {
      const effort = mapped.get(requested)
      await setRun($, id, { effort })
      const ran = await runRoundAt($, { ...spec, prompt: spec.prompt + TEMP_RULE, model, cwd, addDirs, effort }, signal, onEvent, sessionId => setRun($, id, { sessionId }))
      if (ran.effort !== effort) {
        mapped.set(requested, ran.effort)
        await setRun($, id, { effort: ran.effort })
      }
      return ran
    }, (ms, retrySignal) => $.clock.sleep(ms, { signal: retrySignal }), () => { networkRetries++ })
  }

  const startedAt = await $.clock.now()
  await snapshotChangedFiles($, id, [cwd, ...head.writeDirs])
  const ended = await runRounds({
    task, maxTurns, minutes, outer, resume: head.resume, runRound,
    turns: () => turns,
    calls: () => counter.calls,
    denied: async sessionId => (await sessionReport($, sessionId)).denied.map(d => `${d.tool} ${relativeTo(cwd, d.target)}`),
    mayResume: round => round.signal !== 'idle',
    mayRetryStart: round => round.signal !== 'idle',
    sleep: (ms, signal) => $.clock.sleep(ms, { signal }),
    onStep: activity => setRun($, id, { activity }),
  })
  const { round, rounds, sessionId } = ended
  const ending = round.signal === 'idle' ? 'stalled' : ended.ending

  const report = sessionId ? await sessionReport($, sessionId, head.since) : { usd: null, files: [], denied: [], toolCalls: 0 }
  const endedAt = await $.clock.now()
  const edits = await compareChangedFiles($, id, { cwd, startedAt, endedAt }, [cwd, ...head.writeDirs])
  const isDone = ending === 'done'
  const stopped = outer.aborted ? stopReason(outer) : undefined
  await setRun($, id, {
    state: isDone ? 'done' : 'failed', turns, costUsd: report.usd ?? undefined, endedAt, ending, sessionId,
    files: report.files.map(file => relativeTo(cwd, file)), summary: summaryOf(round.finalText),
    activity: round.signal === 'idle' ? round.errors.split('\n').at(-1) : endActivity(ended, { maxTurns, minutes, stopped }),
  })
  void refreshHeads($)

  const text = formatReport({
    id, model, effort: round.effort, cwd, sessionId, finished: isDone, ending, cap: ended.cap, maxTurns, startedAt, endedAt, rounds, turns, usd: report.usd, files: report.files, denied: report.denied,
    finalText: round.finalText, exit: exitOf({ ...ended, ending }, { minutes, stopped }), errors: round.errors,
    rulesNote, writeDirs: head.writeDirs,
    reverted: edits.reverted, deleted: edits.deleted, restored: edits.restored, overwritten: edits.overwritten, alsoRan: edits.alsoRan,
  }) + (networkRetries ? `\nnetwork: retried ${networkRetries} time(s) after 'Unable to connect to the API'` : '')
  return { text, fullText: round.finalText, isDone, failure: isDone ? undefined : round.errors, files: report.files, ending, sessionId }
}
