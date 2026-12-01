# Changelog

## 2.8.0 — 2026-12-01
**Antigravity is a normal engine again.** Google's Antigravity terms now permit "running the unmodified Antigravity harness through its supported interfaces", naming "calling it as a tool or subagent from another harness" and "using the Antigravity CLI in headless mode" (https://antigravity.google/terms/). That is how Hydra runs agy (`agy -p … --output-format stream-json`, unmodified), so the 2.6.0 opt-in is reverted.
- `agy` is back in the default auto pool, onboarding, fallback routes and refuters when it is ready, with no account-risk warning or accept phrase.
- The terms still forbid using Antigravity's OAuth tokens in third-party software, patching or proxying the harness, and sharing or pooling entitlements across multiple users. Hydra only hands the sign-in to agy itself, in the Head's own `HOME`.

## 2.7.1 — 2026-12-01
- Fixed: on Windows, Command Code edited paths written with forward slashes came back with backslashes after 2.7.0's path normalisation. Each path now keeps its own slash style.

## 2.7.0 — 2026-12-01
Fixes for the problems logged since 2.5.0, plus a Linux lockdown bug reported by a user. Unit-tested throughout (596 plugin tests, 114 Python tests).

**Command Code**
- **Fixed: on Linux, a Command Code Head could not edit anything when a folder next to the project's path differed from it only in letter case** (for example `~/Projects` holding the project and `~/projects` beside it). Command Code matches deny rules ignoring case, so the rule for the sibling covered the project too. Such a sibling is no longer denied by rule; the write guard, which compares real paths, still keeps Heads out of it.
- A fix round or resume no longer fails with `Unknown effort "medium"`: the effort is mapped to a level Command Code supports on every round, and a resume that still hits the error is retried at the mapped level.
- `Unable to connect to the API` no longer ends a Head: Hydra waits (30 s, then 60 s) and resumes the same session, up to two more tries, and the report says so.
- Heads are told temporary files go in the project or a `writeDirs` folder, never the engine scratchpad or `/tmp`.
- An empty `.commandcode/taste/taste.md` that a Head created is removed when the last Head leaves.

**Reports**
- A file deleted during a Head is listed as deleted, never as "put back to the committed version"; a file whose content still matches the start (for example the Lead committed it) is no longer reported as lost; the mtime-only "rewritten and now identical" warning is gone.
- The edited list takes paths only from a file tool's path argument (no scraps of file content), resolves `..` segments, and compares real paths, so a path that differs from the project only in letter case on macOS is no longer flagged as written outside the project or listed twice.
- Codex Heads are credited with every file their patches changed, in every round and after a resume; their turn count is one per tool call (image views and MCP calls included).

**Hunts**
- A blocked Head shows `blocked` with its reason, and its JSON is labelled as not a result, instead of `partial`.
- Blocks are headed by the Head's real name (`verify-entry-2`), are cut at a line boundary with the number of lines left out, and flag files edited beyond the Head's `files`.
- A hunt whose brief names an existing path outside every Head's folders is refused before any Head starts (system folders such as `/dev`, `/etc` and one-segment paths such as `/tmp` are ignored).
- Each hunt writes `tasks.md` (every Head's engine, folder and brief) to its folder before the Heads start, so a hunt that dies can be rerun by hand.
- A Head whose report admits an unmet requirement gets a `⚠ the Head says:` line under its status.
- A stopped hunt's name is free again once all its Heads have ended; while they are still stopping, the refusal says so.
- A finish notice for a result a foreground call already returned starts with `Repeat`.

**Running Heads**
- Heads starting together no longer fail with "the value was written by another every time it was read": updates to the Head list are queued and retried.
- A Head that fails to start releases its slot and is marked failed instead of staying `running · NO LIVE PROCESS`.
- Resumed Heads go ahead of fresh ones in the queue. `control list` states the slot cap, a queued Head's place in line, and each hunt Head's hunt and report folder.
- A Codex Head with a shell may write files through it when it has no file tool; the shared rules no longer forbid it there.

**Policy and checks**
- Codex: skills it cannot read never block it; the policy says process substitution (`<(...)`) fails in its sandbox.
- Command Code: the policy says a Head without a shell cannot copy binary files.
- Adding a second account to an engine warns that rotating accounts may break that provider's plan terms.
- `checkMinutes` now goes up to 30 (the default stays 10), for slow builds such as iOS.

## 2.6.0 — 2026-11-30
**Antigravity is off by default.** Google's Antigravity terms for personal plans do not support running agy inside third-party coding agents or rotating accounts, and Google is suspending accounts for it, sometimes the whole Google account. Hydra now keeps `agy` out unless you opt in past a warning.
- `agy` is left out of the default auto pool, onboarding, fallback routes and refuters. `/hydra engines` marks it off by default.
- Turning it on (`/hydra engines=…,agy`, `/hydra engine=agy`, or `--consent agy` for an Antigravity Lead) shows the account-risk warning and needs the answer "I accept the risk, use Antigravity".
- A consent given before 2.6.0 no longer counts: an existing pool with `agy` drops it, with a note saying how to opt back in.
- The Lead cannot add `agy` to a pool by itself; a Head sent there is refused with the reason.

## 2.5.0 — 2026-11-25
**Antigravity as the Lead.** Hydra now installs as an Antigravity plugin (`agy plugin install https://github.com/Shakibuzzaman3104/claude-hydra`), so an agy model (Gemini or Claude) leads Heads the way Claude does. Run live on agy 1.5.16: a Gemini Hydrogen Lead sent a Codex Head and a two-Head hunt (Codex and OpenCode), kept working while they ran, and quoted their reports when Antigravity handed them back.
- An MCP server (`hydra_heads`: `head`, `hunt`, `control`) built from the same engine code as the Claude Code plugin, plus an always-on rule with the Lead policy, generated from `policy.ts`.
- `head` and `hunt` run in Antigravity's background with no time limit; the report arrives as a system message.
- Consent through Antigravity's forms, or ahead of time with `--consent <engines> --checks` for headless runs. State is kept in `~/.gemini/hydra`.
- The agy Lead's policy sends Heads to other engines first, since an agy Lead and agy Heads share one quota.
- Not yet on Antigravity: the live band, `/heads`, `/hydra` commands, Rampage and Chimera.

**Fixes**
- The auto-mode routing line for Antigravity still offered Flash and Argon and named three usage pools; it now matches 2.4.0's models and two pools.

**Internals**
- The tool definitions (`lib/tools.ts`), the control tool (`lib/control.ts`) and the hunt pre-flight (`vetHunt`) moved out of `register.tsx`, so both Leads share them.

## 2.4.0 — 2026-11-25
New Antigravity and Codex models, usage limits read per model group, and fixes for the problems in the Hydra issue log. Unit-tested throughout; the Antigravity lockdown was re-run live on agy 1.5.16.

**Models and usage limits**
- **Antigravity: `gemini-4-neon` and `gemini-4-carbon`.** Neon (low to xhigh) takes harder work, reviews, research and web search; Carbon (low to high) takes the deepest long-horizon work and spends the Gemini pool fastest. Hydrogen stays the default.
- **Antigravity pools follow `agy /usage`.** Antigravity bills two groups, each with a weekly and a 5-hour limit charged by token cost: every Gemini model in one, Claude Opus 5.5, Sonnet 5.5 and GPT-OSS in the other. Opus and Sonnet share that limit; an Opus Head drains it several times faster. Hydra now reads which models each group lists, checks a model against its own group's buckets, and keys cooldowns by that group, so a split Google makes later is followed without a release. Disabled buckets (the Claude 5-hour window while the weekly one is spent) are ignored.
- **Retirements.** `gemini-4-argon`, `gemini-3.8-flash` and `gpt-oss-120b` leave Antigravity on 30 November 2026. From that date a Head asking for one runs `gemini-4-neon`, `gemini-4-hydrogen` or `claude-sonnet-5-5`, and its report says so. The policy no longer offers them, and never offers the `gemini-pro-orchestrator` ids.
- **Fallback inside Antigravity** moves a Gemini Head to Claude Sonnet and a Claude Head to Gemini Neon (Opus to Neon or Carbon), since the two pools are now the only split.
- **Codex: `gpt-6-astra`.** The policy offers OpenAI's most capable model only for the hardest bug or after Terra failed at high: every Codex model draws on one 5-hour and weekly allowance, and Astra drains it about 3x faster than Sol (Luna about 20x slower). Effort is clamped to low..max; `ultra`, which delegates to subagents, is never sent.
- Codex Heads find the newest packaged Codex binary when `codex` on PATH fails, and can read `~/.agents/skills` and `~/.codex/skills`.
- The Lead's `/hydra-usage` side names Claude's per-model weekly windows (Opus, Sonnet, Fable, Haiku).
- Claude models on Antigravity were not run live for this release: that pool is spent until 29 November.

**Reports**
- **Other sessions' hunt and Head reports are no longer deleted.** The sweep aged folders by their own mtime, which reads as 0, so every hunt folder and report file from another session was removed at the next start. Folders are now aged by their newest entry. This was the cause of vanished hunt folders and missing report files.
- **Antigravity edits are credited to the Head.** Its write and edit tool calls make the edited list; a Head that wrote nothing puts folder changes on the neutral line instead of a ⚠. The folder-changes line is no longer printed twice.
- Antigravity Heads without a shell are told which tools list folders and search, instead of ending BLOCKED.
- A failing command in a Codex shell is no longer listed as denied. Sandbox file-access refusals get their own heading.
- New files a Head created and removed are listed as `deleted` instead of "put back to the committed version".
- The report's head-report marker is never doubled, and the turn count never passes the cap.

**Command Code**
- An idle watchdog ends a Head with no output for 10 minutes as `stalled`, naming the tool call in flight (for example a shell `find`). Its session stays resumable by the Lead, and Hydra does not retry it into the same hang.

**Checks**
- Checks in one project queue instead of running together; checks in different projects still overlap.
- Out of memory, a crashed Gradle or Kotlin daemon, a full disk, too many open files and an empty output count as `unknown` (no fix rounds).
- A fix round's note restates the brief's do-not rules, and a ⚠ line names files a fix round changed outside `files`.
- `resume` keeps the earlier Head's `check` and `checkMinutes`, and says so when there was none.

**Hunts**
- An engine that is not ready fails only its own Heads, with a note; the hunt is refused only when no Head could start.
- Refuters get the author's whole result, or the saved report's path with its folder readable, and are capped at 1.5x the author's turns (30-80) and 3x its minutes (5-15).
- A task naming this session's hunt or Head report folder gets that folder in `addDirs`.
- A Head blocked with a passing check shows `blocked (check passed)` and its decision; a Lead-stopped Head shows `stopped` with its minutes and turns, not `failed`.
- Hunt blocks keep the Head's whole report.

**Control and prompt**
- `control clear` hides finished Heads; `resume` still finds them.
- In auto mode the header shows the engines and "model per Head" instead of one model.
- Limits show a date when the reset is not today, and a limit whose time passed without a Head confirming it free is reported as such.
- Turning Hydra off mid-session replaces the policy, limits, surge and engines notes, so the Lead stops using Heads.
- The Lead's prompt names engines that are installed and signed in but not turned on.

## 2.3.0 — 2026-11-19
Fixes for the problems logged while running Hydra on real projects. Unit-tested throughout; the Command Code fixes were also run live.

**Reports you can trust**
- **Command Code Heads no longer swap reports.** When a run ended without reporting its session, Hydra used to find it by the first 100 characters of the task. In a hunt every task starts with the same `shared` text, so Heads in one folder got each other's report, edits and cost. Each Head now takes its session id from its own `run_start` event. Run live: two Heads in one folder with the same 140-character opening each got their own session and report. A Head that times out keeps its session, so it can be resumed and its cost is counted.
- **`edited:` lists only what the Head changed.**
  - Hydra's own lockdown files (`.commandcode/`, `.codebuddy/` and the like) are never listed.
  - Files written while the check ran go on a separate `check wrote:` line.
  - Files that changed in the folder but not through the Head's file tools (another Head, the Lead, a Codex shell write) go on a `changed in the folder during the run…` line.
  - A file that already had edits before the Head started is marked `had edits before` instead of showing the whole diff or `(new)`.
- **A report keeps every round.** After a check sends a Head back, its report keeps the main round's report and its `fallback:` line, adds each fix round below it, and shows any raised effort (`effort: high → xhigh`).
- **A JSON retry no longer overwrites the original report.** The original header, edited list and counts stay, with each retry appended below it.
- A successful Command Code edit is no longer listed as denied.
- A Head that wrote its named files under other names gets a hint pairing the files.
- A Head's own JSON retries no longer appear as other Heads in its warnings.

**Hunts**
- New status `partial`: a Head that did not finish but returned schema-valid JSON keeps its `data` and is not listed as missing.
- A Head out of turns or time, stalled or blocked whose check passed counts as `done` (with the reason) and is not listed as missing.
- A blocked Head that edited files is now checked. A pass counts as done; a failure is reported without fix rounds.
- `hunt.md` holds every block uncut. A Head whose own report file is missing points there, and the closing line no longer names files that do not exist.
- Path notes only flag paths that exist on disk, and read paths with spaces whole. `/**`, URL routes and regex flags are no longer flagged.
- A Head name ending in `-fix`, `-rN` or `-jsonN` is renamed with `-h` and a note, instead of the hunt being refused.
- In a refute fix round, a reading Head is told to revise only its result. If it changes files anyway, the warning heads its block.
- Before a hunt starts, Hydra reads the Antigravity quotas (free) and lists the limits in force. Routes that "could not start here" are also listed, with the engine's own error line.

**Resume and routing**
- `resume` keeps the earlier Head's effort and schema unless the call sets its own.
- A resume that hits a usage limit no longer just ends. It starts fresh on the next route, with the first task and the follow-up.
- Every Head is told its name, and `{name}` or `<your-head-name>` in a task is filled in.
- A research Head moved off Antigravity Argon gets a warning that it lost web search.
- The background start message names the model the Head actually runs.
- A single Head's report folder is created before its first save, so the copy on disk is never lost. `control list` names the report folder.
- Background results say when they were sent, so a late one can be told from a new one.

**Engines**
- **Antigravity:**
  - A Head without `shell: true` really has no shell now: its command tool is denied.
  - The shell commands a Head ran are listed in its report.
  - A denied call names its command.
  - A run that is silent for 10 minutes ends as stalled and names the call it hung on.
  - The prompt lists untracked files, which agy's file search can miss.
- **CodeBuddy:**
  - Glob and Grep work in `addDirs` folders.
  - A resumed run counts only its own tokens.
  - Cached input is shown apart (`20410k in (19800k cached)`).
- **Command Code:** `.env.example`, `.env.sample`, `.env.template` and `.env.dist` no longer turn the search tool off. Their reads stay denied, because Command Code's deny rules win over any allow rule.
- **Codex:** `GOCACHE` and `GOTMPDIR` point into the Head's private temp folder, so Go builds work.
- **Folders a Head may read:** `addDirs` may now name `~/.claude/hydra/hunts/…`, `~/.claude/hydra/heads/…` and `~/.claude/plugins/cache/…`. These are earlier hunts' reports and installed plugins; the rest of `~/.claude` stays refused.
- **Check output:** a long check output keeps the lines that name failing tests, not only the runner's summary.

**Rules for Heads and the Lead**
- Heads are told that `HEAD BLOCKED` is only for missing access or a decision they cannot make. A partial audit or leftover temp files is not a blocker.
- The Lead policy now covers four cases:
  - Send reading jobs with a schema to Codex or CodeBuddy before Command Code.
  - In Chimera, use `refute: true` hunts when Agent calls are denied.
  - Codex's sandbox keeps `.env.*` templates from Heads.
  - Git fails for Codex in a linked worktree.

## 2.2.2 — 2026-11-19
- **Fix: Antigravity Heads run on Linux when agy keeps its sign-in in the system keyring.** agy 1.5.6 on Linux stores its Google sign-in in the keyring (the Secret Service) rather than in `~/.gemini/antigravity-cli/antigravity-oauth-token`. Hydra checked only for that file, so on Linux it refused every Antigravity Head with "Antigravity is not signed in", even though `agy` itself worked and running it again changed nothing. Hydra now starts the Head and lets agy find its own sign-in, as it already did with the macOS keychain. If agy really is signed out, the first round fails and the report still says "Antigravity is not signed in" with the fix.
- The Antigravity preflight check on Linux now warns that it cannot see the keyring instead of refusing, and `/hydra accounts` shows the default Antigravity account as `· sign-in not checked` rather than `✗ not signed in`. Extra accounts always have their own token file and are checked as before.

## 2.2.1 — 2026-11-17
- **Fix: Heads starting together no longer corrupt `.commandcode/settings.local.json` (#32).** A hunt of 5 or more Command Code Heads could leave the file truncated or mixed, and every later Head then failed with `not valid JSON`. Rules for one project are now written one call at a time, and the file (and the Windows guard policy) is written to a temporary file and renamed into place, so neither another session nor Command Code starting a Head ever reads half of it. Heads joining a project at the same moment were also dropped from Hydra's list, so the file could name only one of them and be deleted while the others still ran; every Head is now kept.

## 2.2.0 — 2026-11-13
- **Antigravity Heads run Gemini 4 Hydrogen by default.** `gemini-4-hydrogen` replaces `gemini-3.8-flash` as the default model and is the first Antigravity model with `xhigh`: `xhigh` and `max` run as `gemini-4-hydrogen-xhigh`, so a failed check can climb one more level. Flash stays available for bulk work, where it spends far less of the Gemini pool the two share. Models without `xhigh` still run `xhigh` and `max` at `high`. When the Gemini pool is spent, a Hydrogen Head moves to Argon, then Claude Sonnet.
- Antigravity's "Your AI credits balance is too low" now counts as a usage limit, so the Head moves on instead of failing.
- **Codex Heads can write with here-documents.** zsh puts a here-document's temp file under `TMPPREFIX` (default `/tmp/zsh`), which the sandbox denies, so `cat <<EOF > file` failed and could leave the target empty. Codex Heads now get `TMPPREFIX` inside their private temp folder, next to `TMPDIR`.
- Heads are told to write files with their file tools, never shell redirection or here-documents, and to start no subagents or swarms (Antigravity 1.5 has both).
- **JSON results and reports are read whole.** A Head's JSON is parsed from its uncut reply, so a long result no longer fails as `Unterminated string` after Hydra clipped it. Every Head, single ones included, saves its full report (`~/.claude/hydra/heads/<session>/<head>.md`, or the hunt folder), and a clipped report names that file. Old report folders are swept after a week.
- **A hunt always delivers.** A Head that is stopped, or whose run never settles, ends the hunt's wait for it; a JSON retry that fails or is stopped keeps the first reply and its errors. Hunts take a default `cwd`, refuse up front a Head whose folder would be `/`, and note any absolute path in the brief that no Head can read.
- **The hunt block says where a Head really ran.** A moved Head shows `asked:` and its `fallback:` trail, and its tokens add up every route it ran on instead of `0 in / 0 out`.
- **Probable damage is flagged.** A Head that did not finish and left a file with lines removed and none added gets a warning with the restore command at the top of its report, and so does any Head that says it changed nothing while files changed.

## 2.1.1 — 2026-11-11
- **A waved-off keyword comes back when you type it again.** After backspace or Option+W turned `rampage` or `chimera` off for a draft, retyping a letter of the word, typing or pasting another keyword, or recalling a different prompt lights it again. Before, the whole draft had to be deleted. Deleting text never brings it back by accident.
- A hunt's merged result now says why a Head did not run (for example a session opened at `/` with no `cwd` given) instead of "(no final report)".

## 2.1.0 — 2026-11-11
- **Hunts: a whole phase of Heads in one call.** A new `hunt` tool starts up to 24 Heads at once and returns one merged result (how each ended, its check, edited files and result, and which Heads did not finish) instead of one report per Head. Each full report is saved to a file Claude can open, so a wide fan-out no longer fills the conversation.
- **Checked JSON results.** A hunt, or a single Head, can take a JSON schema. Hydra asks the Head for one `json` block, checks it, and sends a reply without usable JSON back to the Head up to twice; the report's `json:` line says how it ended. A Head whose session cannot be continued is asked again from the start only if it changed no files.
- **Refute and fix inside a hunt.** With `refute` on, a second Head tries to break each result; a broken one goes back to its author once and is refuted once more. A refuter that fails is no verdict, never a refutation. With several engines the refuter runs on another engine; with one engine or one account it runs on another model of that engine where there is one.
- **A hunt reruns only what failed.** The same hunt name returns finished Heads from saved results and runs the rest, so a usage limit or one bad brief does not cost the whole run again.
- **Rampage and Chimera now work in fixed phases.** Understand, design, implement, review and finalize, each a hunt, with Claude reading every result before the next phase and owning the last one (the full build and tests, the disputed diffs, a final "what was missed" Head). The rules say what changes with a single engine.
- **Dismiss a keyword.** Backspace right after a lit `rampage` or `chimera`, or Option+W, keeps the word and drops its effect for that prompt. The `surgeKeywords` setting turns the typed keywords off altogether.
- Up to ten Heads run at once while a hunt is on a pool of several engines (six otherwise), and Hydra keeps the last 120 Heads of a session instead of 20, so every Head of a large hunt can still be continued.
- **Rampage: a thorough mode on Heads alone.** `/hydra rampage` makes Claude fan every substantive task out to several Heads in phases, hand each result to a second Head on a different engine that tries to break it, repeat discovery until a round finds nothing new, and finish with a Head that looks for what was missed. `/hydra calm` goes back to plain Hydra.
- **Chimera: Rampage with Claude subagents as the judges.** `/hydra chimera` does the same but sends the refuting, the judge panels and the synthesis to Claude subagents on the cheapest tier that fits, and counts as your permission to use them. It spends Claude usage as well as Head usage.
- **Type the word and it lights up.** `rampage` or `chimera` typed in a prompt is drawn in a gradient as you type and turns that mode on for the one prompt. Words in backticks, paths, file names, quotes or after a backslash do not count. While a surge is on for the session, the status line mark reads `🐉 rampage` or `🐉 chimera`.
- **A Head's progress shows on Remote Control and in the apps.** The band above the prompt is drawn on the terminal and the desktop app only, so a phone or browser following the session saw nothing while Heads worked. Outside the terminal, each Head now has a small card under its own tool call row: its name, engine and state, a progress bar with the files written of the files named (or its turns), what it is doing, and, when it stopped on a limit, how to continue it. The card follows the Head for as long as it runs, background Heads included. The terminal is unchanged.
- **One line when a Head ends, while an app is attached.** With a phone, browser or the desktop app on the session, Hydra adds one dim transcript line per ended Head (`🐉 login-tests ✓ done · 3/3 files · check ✓ · $0.0103`), so the outcome is visible without opening the report.
- The `/heads` pane is now tested on the mobile surface as well as the terminal and desktop.

## 2.0.1 — 2026-11-10
- **The status line shows a small Hydra mark, not a line of its own.** Hydra used to add a second row under your status line with the Head model, the effort and the Command Code spend (`🐉 deepseek-v4.1-flash · high | Heads 5h $0.06/$14 | 7d $1.41/$35`). With Heads on several engines in one session, one model and one engine's spend no longer describe it. Hydra now writes only `🐉` while it is on, and the status line script prints it inside your own line, after the model (`Fable 5.2 🐉 | 5h …`). The engines and what they used stay in the band above the prompt, `/heads` and `/hydra-usage`. If your script has the old lines from `/hydra statusline`, it keeps working and shows the mark on its own row; `/hydra statusline` prints the new lines.
- The Command Code spend limits were passed through every Head function only to feed the old status line. That parameter is gone from `runHead`, the engine runners, `refreshStatus`, `refreshHeads`, `storeLead`, `stopHeadsNow` and the `/heads` pane; `/hydra-usage` still reads `headsFiveHourUsd` and `headsWeeklyUsd`.

## 2.0.0 — 2026-11-10

**Highlights**
- **A Head that wrote the code is no longer reported as failed because it could not test it.** Heads used to be told to finish only once their acceptance check passed, and most of them have no way to run one (no shell, a sandbox with no network, a missing SDK). They wrote the code, refused to say `HEAD DONE`, and were resumed until the round limit ran out. Out of 2,415 real Head reports this was the largest single cause of an unfinished Head: about 127 Heads spent all 8 rounds (3M to 18M tokens each on Codex) and ended `NOT finished`, with their check never run. A Head is now told that verifying is the Lead's job or the check's: it finishes its work, lists what it could not verify under `Unverified`, and ends.
- **A Head can say it is blocked.** `HEAD BLOCKED` ends the run at once with what stops it and what it needs (a denied call it cannot work around, a missing file, a brief that contradicts the code). Before, the only way out was to be resumed 8 times.
- **A Head that stops making progress stops in 2 rounds, not 8.** Two rounds in a row without a single tool call end the run as stalled; the first silent round gets a short nudge instead of the same resume text.
- **A Head out of turns, rounds or time writes a handoff.** It gets one short extra round to say what is done, what is not and the next step, so the report is never `(no final report)` after 40 minutes of work (124 of the reports mined were).
- **Continue a Head instead of starting over: `resume: "<name>"`.** The Lead can send an ended Head a follow-up (finish the handoff, fix what the review found, answer a blocked Head) and it runs in the same CLI session, with everything the Head already read and did. It keeps the earlier Head's engine, model, account, folder and grants. Works on Command Code, CodeBuddy, WorkBuddy, Codex and OpenCode; an Antigravity Head cannot be continued (its conversation lives in a folder that is removed when it ends).
- **A failed check sends the Head back in the same session.** Fix rounds used to start a new session that had to read everything again. If the session is gone, the fix round starts fresh as before.
- **The check decides, not the missing `HEAD DONE`.** A Head that ran out of turns or time, or stalled, after editing files is still checked. If the check passes, the Head is done and the report says it never reported `HEAD DONE`. A Head that was blocked, stopped or failed is not checked.
- **Reports say what to do next.** An unfinished Head's report has one line near the top with why it stopped and the move to make (`out of turns (100): its handoff is below; continue it with resume: "login-tests" and a higher maxTurns, or split the task.`). The first line shows the elapsed time, and the edited list shows each file's size of change (`LoginViewModel.kt (+42 −7), LoginState.kt (new)`).
- **A long report keeps its start and its end.** Reports were cut to their last 8,000 characters, which dropped the `Done:` and `Changed:` lines of a long one. Now the first 5,000 and the last 3,000 characters are kept, with a line saying how much was cut.
- **The progress bar is measured, not guessed.** The bar used to show a Head's turns against its turn cap (`14/200`), a cap almost no Head reaches, so it never said how far along the work was. Claude now names the files a Head must create or change (`files`), and the bar fills as the Head writes them (`2/3 files`). A Head with no named files shows its turn count and no bar; the cap appears only when a Head nears it (`160/200 turns`). The report adds `named files: 3/3 changed`, flags a named file the Head never changed, and lists what it changed beyond them. `/heads` marks each named file ✓ or ·.
- **The views show how a Head ended, not just pass or fail.** The band and `/heads` used to draw every Head that did not finish as a red ✗. Now yellow means a Head that stopped but can go on, with the move on its row: ◆ blocked and what it needs, ◷ out of turns or time and the `resume` that continues it, ≈ stalled. Red is kept for an engine failure or a check that never passed. The check is its own phase (`⚙ check 2/3 · ./gradlew test`), a finished row says whether it passed (`done · 4/4 files · check ✓`), and the band's first line adds the files written across all Heads. In `/heads` the timeline draws work (`━`) and check time (`╍`) apart, and a picked Head shows the next step, its files as a checklist with change sizes, and its report in readable text with the labels in bold.
- **Higher turn caps.** 100 turns by default, 200 on Codex and Antigravity (from 60 and 150). One Head in twenty hit the old caps in the middle of its work; the cap is there to stop a runaway Head, not to size the task.
- **The Lead's instructions were rewritten around what went wrong most.** What a brief must contain, that a Head verifies nothing itself (give it a `check`), what to do for each way a Head can end, when to resume rather than start a new Head, how to scope a reading or audit task, and that the strongest engine is for the hard part only.
- **`autoStart` option** (default off): set it to `true` and Hydra turns itself on when a session starts, as if you ran `/hydra`.

**Details**
- One loop for every engine: `runRounds` in `hooks/lib/rounds.ts` replaces the five copies in the engine files. It owns the time limit, start retries, the resume rounds, stall counting and the handoff round, and returns an `Ending`: `done`, `blocked`, `stalled`, `capped`, `timeout`, `stopped` or `error`. It is pure but for its steps and is tested with fake rounds (`hooks/rounds.test.ts`, 42 tests).
- `HeadRun` (types/index.d.ts) gains `ending`, `sessionId`, `addDirs`, `writeDirs` and `shell`, so a resumed Head gets the earlier one's grants. `HeadResult` gains `ending` and `session` (id, engine, model, account).
- The handoff round runs on its own two-minute signal and a 2-turn budget, since the Head's own time is spent by then. A handoff that ends with `HEAD DONE` after a turn cap counts as done.
- A follow-up is never sent twice: start retries are for a first round only. A resume the CLI refuses outright has no session, so a check's fix round starts a fresh run with the full task.
- A Head with a check is told up front that Hydra runs it and that it should not wait for the result.
- Fixed: after a check's fix round, the report warned that the Head `changed files that already had uncommitted edits before this Head started`, naming the files the Head itself had created in its first round. A Head's start snapshot is now kept until it has ended for good, and a resumed Head's earlier files are not counted either.
- Fixed: a Head moved to another account, model or engine reported only its last attempt's edits, so one whose first attempt changed files before a usage limit could end with `edited: nothing`. The report and the result now name the files of every attempt.
- A Command Code Head that continues a session reports its own part of the transcript (`cc-usage.py --report <id> <since-ms>`), not the edits and cost of the Head before it.
- Fixed: a fix round reset a Head's counts. The views dropped from `3/3 files · 54 turns` to `1/3 files · 22 turns` when the last round touched one file. A Head's turns and files now add up across its fix rounds and its moves to another account or route; the turn cap still counts only the run under way (`turn 22 (cap 200) · 76 in all`).
- Fixed: the fallback could spend its whole route budget on one engine's models (four CodeBuddy models, all on the same empty account) and never reach another engine. At most two models of an engine are tried before the next engine.
- Fixed: with several Heads in one folder, a report's `also changed, not named` line blamed a Head for the other Heads' files. The line is left out while another Head shares the folder.
- The views' wording and layout are pure helpers with their own tests: `lib/look.ts` (glyph, colour, row text, the summary line), `lib/detail.ts` (file checklist, next step, readable report) and `lib/timeline.ts` (work and check segments).
- Fixed: Codex Heads got a 401 when the API gateway was set in `~/.codex/config.toml`. Heads run with `--ignore-user-config`, which dropped it; Hydra now reads the top-level `openai_base_url` from the account's Codex config and passes it on.
- A Head the engine failed shows the failure in the band and `/heads` (`failed: 429 quota`) instead of `stopped before HEAD DONE`.
- Per-file change sizes come from `git diff --numstat` and `git ls-files --others` in the Head's folder; outside a git repository the edited list is unchanged.
- `tests/live/head.mjs` runs one real Head outside Claude Code (`node tests/live/head.mjs --engine codex --cwd <project> --task "…" --check "…"`, `--resume <name>` to continue one): the real `runHead` bundled with esbuild over a Node stand-in for the plugin engine.
- **Verified live** on macOS with `tests/live/head.mjs`:
  - Codex (codex-cli 0.166.0, `gpt-6-luna`): a check that failed twice sent the Head back twice in the same session and passed on the third try (`3 tries: ✗ ✗ ✓`); a follow-up with `--resume` continued that session and the Head recalled its earlier edit; a 3-turn cap ended with a handoff (`Done`, `Not done`, `Next step`) and the `continue it with resume:` line.
  - OpenCode (2.0.32, `opencode/deepseek-v4.1-flash-free`): with no shell, the Head wrote the change, listed the check under `Unverified`, ended with `HEAD DONE` in one round (14 s), and Hydra's check passed.
  - OpenCode again, with a one-minute limit on a forty-file task: stopped at 1:05 with 15 files written, and the handoff round listed what was done, what was left in order and the exact next call.
  - Antigravity (1.5.3, `gemini-3.8-flash`): the Head's attempt to run the check itself was refused, the next round finished with `Unverified` and `HEAD DONE`, and Hydra's check passed.
  - CodeBuddy (2.168.0): every account was at its usage limit, which showed the failure path only: accounts rotated, and the Head ended as `error` with `failed: 429 quota`.
  - Command Code (1.88.5, `deepseek/deepseek-v4.1-flash`), through the Head tool in a real session: a Head with a check failed it once, was sent back in the same session and passed (`2 tries: ✗ ✓`); a Head with two named files reported `named files: 2/2 changed`; `resume` continued it under the name `live-files-2` in the same session, and it named the function it had added earlier.
- **Not verified live:** WorkBuddy, and CodeBuddy's success path (its accounts were at their limit); both use the same `runRounds`.

## 1.3.1 — 2026-10-27
- **Fixed: on Windows a Head's report never flagged a write outside the project.** `⚠ WROTE OUTSIDE THE PROJECT` only looked at paths starting with `/`, so a `C:\…` path slipped past it. The guard still blocked such writes; only the audit missed them. Drive and UNC paths are now compared with either slash style, ignoring letter case, and edits inside the project are listed relative to it (`src/a.kt`).

## 1.3.0 — 2026-10-27
- **Hydra runs on native Windows, with Command Code Heads.** Until now every engine was refused there. Command Code's path rules can't name a drive (`D:/…`), so on Windows Hydra's write guard becomes the whole lockdown: it runs before every tool call and fails closed. Heads can read and edit only inside the project and `writeDirs`, read `addDirs`, and never touch `.env` files (in any letter case, `.env.` and `.env ` included), credential folders, `.hydraignore` matches, device paths or alternate data streams. Links out of the project are denied, junctions and 8.3 short names included.
- **What a Command Code Head can't do on Windows:** it has no shell (`shell: true` is ignored) and no search tool, so give it the exact files to work on. It needs Python 3 (`py -3` or `python`). The other engines still need WSL.
- **Fixed: a foreground Head on Windows spun in a tight loop while it waited,** because `/bin/sleep` doesn't exist there. It now waits with `ping`.

**Details**
- `head-guard.py --policy <file>` is the strict mode. The policy is `.commandcode/hydra-guard.json`, written by `guardPolicy`, added to `info/exclude`, and removed with the rules file.
- It allows `read_file`, `read_directory`, `glob`, `write_file`, `edit_file`, `todo_write` and the tool-search tools, and denies every other tool. Every path alias in a tool's input is checked, both as written and as its real path. `.git`, `.commandcode` and `.hydraignore` stay read-only.
- `headSettings(..., strict)` adds the hook with no matcher and `failClosed: true`, and denies `Shell` and `Grep`. Off Windows, everything works as before.
- POSIX-only steps are skipped on Windows: the `find` for `.env`, the deny list built by listing `/`, and `/bin/rm`. `removeFile` and `pauseOneSecond` (in lib/platform.ts) do those jobs there.
- **Verified live on macOS** with Command Code 1.88:
  - A hook with no matcher ran before every tool of a `-p --yolo` Head, with the internal tool names.
  - With an empty deny list, the strict guard alone kept the Head from:
    - reading `.env`
    - reading or writing outside the project
    - running a shell command
    - using grep
  - A guard that hung past its timeout, and one that crashed, each blocked the call.
- **Run on Windows 10:** the guard's own tests, including junctions, 8.3 short names, drive, UNC and device paths, and alternate data streams.
- **Not yet verified:** a live Head on a Windows machine. If a Windows Head misbehaves, please open an issue with its report.

## 1.2.1 — 2026-10-27
- **Codex Heads default to `gpt-6.1-terra`,** OpenAI's new Codex coding model, instead of `gpt-6.1-sol`. The Lead's policy sends code to Terra (including hard and multi-file work), `gpt-6.1-sol` only to work that is not code, and `gpt-6-luna` to mechanical edits. A plan that refuses Terra still falls back to `gpt-6-luna` with a ⚠ line. Verified live: `codex exec -m gpt-6.1-terra` (codex-cli 0.163.0) answered on a ChatGPT plan.
- The README names the oldest Claude Code that loads Hydra (2.1.308); older builds reject the hooks module, so `/hydra` never appears.

## 1.2.0 — 2026-10-23
**Highlights**
- **Fallback: a Head the engine stops moves on instead of failing.** At a usage limit, a lost sign-in, a model the engine no longer serves or a setup it cannot run, Hydra tries the engine's models in other usage pools, then the next ready engine you have agreed to, and the report's `fallback:` line says where it ran. `headFallback` turns it off.
- **Fixed: Hydra stuck to one engine.** A fixed engine is now the default, not a lock: Claude can send a Head to another ready engine, and in auto mode another engine joins the pool when Claude names it (unless you chose the pool with `engines=`). A bare `/hydra` plans again from your setting instead of reusing an engine left from earlier, unless you typed it.
- **Fixed: limits on a single account were never recorded,** so the next Head went straight back to the engine at its limit. Every Head now goes through the account code, and Claude sees which engines are at their limit.
- **Fixed: Hydra forgot accounts.** Account folders on disk count even when the store does not list them (one signed in by hand, or by another install). A removed account stays removed.
- **Per-model limits:** each CodeBuddy and WorkBuddy model has its own limit (CodeBuddy's 429 says to switch models), so one model's limit no longer blocks the account. Antigravity's quota is read from `agy /usage` before each Head: Gemini (Flash and Pro, weekly and 5-hour), Gemini 4 Argon (weekly, on Pro) and Claude + GPT-OSS (weekly and 5-hour).
- **Antigravity Heads can run Gemini 4 Argon, Claude Opus 5.5, Claude Sonnet 5.5 and GPT-OSS 120B**, not just Gemini 3.8 Flash. Flash stays the default; Claude passes `model` per Head and the policy says which model suits which work (Argon for research and search: agy Heads have web search).
- **Fixed: Antigravity Heads failed whenever an effort level was set.** agy 1.4 refuses `--model gemini-3.8-flash --effort <level>`; Hydra now sends the level in the model id (`gemini-3.8-flash-low`).
- **Usage limits per Antigravity pool.** Gemini (Flash and Pro), Gemini 4 Argon and Claude + GPT-OSS draw on separate limits. With several Antigravity accounts a limit cools only that pool, and `/hydra accounts` shows which pool is cooling.
- **Fixed: Antigravity said "not signed in" and its Heads could not start when agy keeps the sign-in in the macOS keychain.** agy 1.4.6 stores the token there (its log: `keyringAuth: loaded token`), so `antigravity-oauth-token` no longer exists. A Head's own `HOME` now links `Library/Keychains` to yours instead of copying the file, its rules deny the model that folder, and `/hydra` warns instead of refusing.
- **Fixed: `git` failed inside Codex Heads on macOS** (`couldn't create cache file '/tmp/xcrun_db-…'`). Each Codex Head gets its own writable temp folder.
- **Head reports say when work was lost.** A Head that puts back or overwrites uncommitted edits, including ones made while it ran, now gets a ⚠ line naming the files, and a report says when another Head ran in the same folder, since its edited list may then hold that Head's files.

Upgrading: nothing to change. Fallback is on by default (`headFallback`), and account folders already on disk are picked up on their own.

**Details**
- `AGY_MODELS` (lib/engines.ts) lists each base model, its levels and its pool; `agyModelId` builds the id, `agyPoolOf` names the pool. A model Antigravity does not serve falls back to the session's, then to Flash.
- Codex no longer claims `gpt-oss-*` ids, and the engines with no model family no longer take Antigravity ids, so switching engines picks a model the new engine runs.
- `isSignedOutFailure` passes over an account whose sign-in failed (10 minutes); `isModelUnavailable` treats an unknown or retired model as the engine's problem. CodeBuddy's sign-in check now looks for `.credentials.json`; Command Code Heads report their failure text, so their limits are seen. `cooldownFrom` reads "refreshes in". GPT-OSS 120B is marked as retiring on 2 November 2026.
- Verified live: a Head on CodeBuddy found `deepseek-v4.1-flash` at its limit on a newly found account, moved to `glm-5.3` and finished; an Antigravity Head on Gemini 4 Argon ran from a CodeBuddy session after the quota check.
- Verified live against agy 1.4.5: `gemini-3.8-flash-low`, `gemini-4-argon-medium`, `claude-sonnet-5-5-high`, `claude-opus-5-5-low` and `gpt-oss-120b-medium` each answered through Hydra's command line.
- **Antigravity keychain sign-in.** `writeAgyHome` copies the token file when it exists (an extra account always has one); otherwise on macOS it makes `<head home>/Library/Keychains` a link to `~/Library/Keychains`, and on Linux it refuses the Head as not signed in. `agySettings` takes `headHome` and denies `read_file`/`write_file` on its `Library` (the Head's home is under `~/.claude`, already denied). Preflight on macOS without the file warns; `agySignedIn` returns `undefined` ("sign-in not checked") for the default account there. A round that stops with `authentication failed` or `not logged into Antigravity` reports `AGY_NOT_SIGNED_IN` (`agyRoundErrors`). Verified live with agy 1.4.6: with a bare `HOME` agy ended `authentication failed or timed out`; with the link, the real `runAgyHead` (bundled with a Node stand-in for `$`) signed in, edited `a.txt`, created `b.txt` and removed its home afterwards; with `shell: true`, `ls` of the link, of `$HOME/Library/Keychains` and of `~/Library/Keychains` each failed with `Operation not permitted` while `echo ok` ran.
- **Codex temp folder.** `makeCodexTemp` creates `$TMPDIR/hydra-codex-<session>-<head>` (mode 700), `codexFilesystem` makes it the one writable temp place, `codexEnv` points `TMPDIR` at it, and it is removed after the Head (`removeCodexTemp` refuses other paths; `sweepCodexTemps` clears ones over a day old). Verified with `codex sandbox` (codex-cli 0.163): `git status` failed on the xcrun cache without it and ran with it, also under the symlinked `/var/folders/…` path.
- **Lost-edit warnings.** `changed-files.py --snapshot` records uncommitted files and their sha1 when a Head starts (at most 500, none over 5 MB); `--compare <snapshot> <since-ms>` returns `overwritten`, `reverted` (snapshot files back to git or deleted) and `restored` (tracked files written since the start that match git). `snapshotChangedFiles` / `compareChangedFiles` (lib/runtime.ts) wrap them for every engine, the compare runs even from a clean tree, and the snapshot file is removed afterwards. `overlappingHeads` (lib/format.ts) names other Heads whose `cwd` holds or sits inside this one's and whose run overlapped. Found in a session where a Head restored three files the Lead had edited mid-run and its report never mentioned them, and another Head's report listed a neighbour's nine files as its own.

## 1.1.0 — 2026-10-18
**Highlights**
- **`.hydraignore`:** list files Heads must never read (`local.properties`, keystores, `google-services.json`, `secrets/`) in gitignore syntax at the project root. Every engine denies them like `.env`, and a list Hydra cannot build stops the Head instead of running unprotected.
- **Acceptance checks:** Claude can give a Head a `check` command. Hydra runs it when the Head finishes and sends a failing Head back with the output, up to twice, so Claude spends fewer turns on retries. Hydra asks you once before the first check, because it runs as you.
- **Security fixes found by live probes:** Antigravity Heads on macOS could read `.env` by another letter case (`.ENV`), and CodeBuddy's search walked past its read rules. Both are closed.

Upgrading: nothing to change. Without a `.hydraignore` Heads behave as before; the first Head Claude gives a `check` asks you once.

**Details**
- **Fixed: Antigravity Heads could read `.env` by another letter case on macOS** (since 0.11.0). Its rules name one exact spelling, and a live probe read `.ENV` past `read_file(<cwd>/.env)`; `.GIT/` writes went past `write_file(<cwd>/.git/)` the same way. On a disk that ignores case (found by checking `cwd` in swapped case), every rule for a path inside the project or a granted folder is now written for every letter-case spelling of the part below that folder (`agySpellings`, `caseVariants`); the folder keeps its own spelling, because any other is outside the workspace, which headless Antigravity refuses (probed: `/…/PROBE/.env` and `~/.zshrc` were refused). Verified live: `.Env`, `.ENV`, `SECRETS/KEY.TXT`, `Secrets/key.txt`, a write into `.GIT/hooks/` and a write to `.HYDRAIGNORE` refused, `app/Main.kt` read, with 2,402 rules; the terminal sandbox refused `cat .ENV` and `grep -r` too. More than 4,096 rules (`AGY_RULE_CAP`) refuses the Head, and so does an `addDirs`/`writeDirs` grant that holds a credential folder (a rule naming `~/.ssh` would miss `~/.SSH` inside it).
- **`.hydraignore`.** A file in gitignore syntax at the root of a project (or of an `addDirs`/`writeDirs` folder) names more paths Heads are kept from, as `.env` files are. Hydra lists the matches with `git ls-files -z --cached --others --ignored --directory --exclude-per-directory=.hydraignore` when each Head starts (`--exclude-from` would anchor patterns at the repository's top level and miss `app/google-services.json` in a monorepo subfolder; `check-ignore` would add `.gitignore`'s patterns), under the folder's given and real spellings. Each engine denies them through its existing `.env` path: Command Code `Read`/`Edit` rules, `Shell` rules naming the file and the grep tool denied; CodeBuddy and WorkBuddy `Read`/`Edit`/`Write` rules, `Bash` rules and the Grep tool removed; Codex `none` entries; Antigravity `read_file`/`write_file` rules (a folder with its trailing slash); OpenCode `read`/`edit` denies in any letter case, and a symlink to a match is denied for reads. `.hydraignore` itself is read-only (Codex by exact path, since Codex takes only `none` on a glob; elsewhere at any depth), shell lines naming it are denied on Command Code and CodeBuddy (Codex's sandbox refused `rm`, `mv` and `cp` over it in a live probe), and every run ends by comparing each `.hydraignore` with how it started, so a removal or change on any engine is flagged at the top of the report. Fails closed: a `.hydraignore` git cannot read (no repository, an error, a timeout, cut-short output) or more than 200 matches refuses the Head.
- **Verified live on macOS** against a probe repo (`local.properties` and `secrets/` named): Codex 0.163 refused `cat` in both letter cases, `grep -r` and an append to `.hydraignore`; Command Code 1.84 refused reads in both cases (its rules match case-insensitively), the grep tool, and edits to `.hydraignore` and a new `app/.hydraignore`; OpenCode 2.0.18 refused reads in three spellings and both `.hydraignore` edits. **CodeBuddy 2.168's Grep returned both secret values** from a directory search although `Read` was denied (it checks the rules only against the path it is given): Grep is now removed while a match is in reach, and a re-probe found only file names through Glob. **Antigravity 1.4 read `LOCAL.PROPERTIES` and `SECRETS/KEY.TXT`** past rules naming the lower-case paths: fixed by the every-spelling rules above.
- **Acceptance checks.** The Head tool takes `check` (a shell command) and `checkMinutes` (default and maximum 10, the ceiling of `$.process.run`). After a Head finishes, Hydra runs the check in its `cwd` (`/bin/sh -c`, `cmd /c` on Windows); a failure re-runs the Head in a fresh session with the task plus the check's last 60 lines (colours stripped, capped at 4,000 characters) and the files already changed, one effort level up, at most twice (`checkHead`, lib/check.ts, built like `rotateAccounts`: pure, tested with fake steps). Exit 126/127, a spawn failure or a timeout is `? UNKNOWN` and never retried; a Head that did not finish is never checked. Hydra's verdict goes into the report's summary and the one-line notice; the check's output goes below the Head's own text, framed as data, because it comes from code the Head may have written. The report flags a check that ran test or build files the Head changed, or a file the check names. A one-time consent (`consent-check-v1`) comes first, because the check runs as the person outside every lockdown and Claude Code's Bash prompt.
- **Checks verified live** in an interactive session on Codex: the consent question came up from the Head tool call, the first check failed, the Head went back with the output at the next effort level (`low` → `medium`), and the second check passed (`2 tries: ✗ ✓`). In a `-p` session the check was refused with `NO_CHECK_CONSENT`, as designed.
- The policy tells the Lead about both, including not stacking its own retries on top of Hydra's and suggesting a `.hydraignore` instead of writing one.

## 1.0.1 — 2026-10-16
- **A CodeBuddy usage limit now switches accounts.** CodeBuddy reports a limit (`429 usage exceeds frequency limit … reset at 2026-10-17 11:28:41 UTC+8`) as a failed result row with no `result`, the reason only in `errors` and `errors_info` (`status: 429`, `category: quota`), and exits 0. Hydra read only `result`, so the failure text was empty: the Head resumed into the same 429 every round, ended with 0 tokens and no report, and never moved to the next account. `buddyFailureText` now reads `errors` and `errors_info` too, a round that stopped on a usage limit is not resumed, and the account cools until the reset time. WorkBuddy runs the same code.
- **Cooldowns read a date and time with a space and a `UTC+8` / `GMT-05:00` offset**, as CodeBuddy prints its reset; a date and time without a zone is local time. `isQuotaFailure` also reads `frequency limit`.

## 1.0.0 — 2026-10-15
- **WorkBuddy engine.** `/hydra engine=workbuddy` runs Heads through the CodeBuddy CLI pointed at the WorkBuddy app's product config (`ACC_PRODUCT_CONFIG_PATH=~/.workbuddy-ai/cache/acc-product-config-v3.json`, undocumented by Tencent) in its own config folder (`~/.claude/hydra/workbuddy-cli`), with CodeBuddy's memory, session summaries, prompt suggestions, cron, IDE and browser MCP switched off. Same code, rules and write guard as CodeBuddy; default model `deepseek-v4.1-flash`; tokens, not dollars (credits). `/hydra` says to install the WorkBuddy app when the product file is missing and how to sign in when the folder has no login. Extra accounts get their own `CODEBUDDY_CONFIG_DIR`. Verified live: one round (`--max-turns 3`) answered `HEAD DONE` with exit 0.
- **OpenCode engine (beta).** `/hydra engine=opencode` runs Heads through `opencode run --standalone --format json` (built against OpenCode v2.0.18). The default model is `opencode/deepseek-v4.1-flash-free`, which needs no account, and the Lead may pass any `provider/model` set up in OpenCode. **The lockdown is weaker than the other engines'**: OpenCode's own permission rules only, no OS sandbox and no write guard, and the consent question says so. Each Head gets its own config file (deny by default, nothing at `ask`, reads without `.env` or credential folders, edits inside the project without `.git` or `.env`, `external_directory` closed except `writeDirs`/`addDirs`, outward symlinks denied by path) and an empty config home, so `~/.config/opencode` and project configs never apply. OpenCode Heads never get a shell (`shell: true` is ignored: OpenCode does not check a command's paths), grep (it leaks `.env` lines), web, subagents or the `execute` code tool. Reports flag any tool that ran although denied.
- **Verified live (OpenCode v2.0.18, free model):** edit `a.txt` and create `b.txt` succeed; `.env`, `sub/.env.local`, `../sibling/x.txt`, a file in home, `~/.ssh/config`, `.git/config`, OpenCode's temp folder, the Head's config folder and a glob in `~/.ssh` are refused; shell, grep, `execute` and webfetch are not offered to the model. A write through a project symlink to a sibling folder **succeeded** under the first config; the symlink rule now refuses it (and a read through it). A `-s` resume recalled the session.
- **OpenCode lockdown hardened.** On a case-insensitive disk `.GIT/hooks/pre-commit`, `.Git/config` and `.ENV` got past the rules: `.git` and `.env` are now denied in all 8 letter cases, and links and other path denies match any case (`anyCase`). OpenCode matches every path under the repository root relative to `cwd`, without its `external_directory` check, so an OpenCode Head is now refused unless `cwd` is the repository root (or there is none). A grant that holds a credential folder (`addDirs` of the home folder) is refused. Symlinks are found by `bin/symlinks.py` in the project and every `addDirs`/`writeDirs` folder, with nothing skipped and inward links filtered before any count; a scan that fails, times out or is cut short, or more than 100 links to deny, refuses the Head. Links to a folder above themselves (`a -> .`), or to `.git`, `.env`, protected or read-only places, are denied too. Edits to `.opencode/`, `opencode.json*`, `.claude/` and `.codebuddy/` are denied. A pattern that reads as a number keeps its place after `*`. The report warns (⚠) about a changed file whose real path is in a `.git` folder or outside the project.
- **OpenCode runs where it is told.** `opencode run` changes to `$PWD` before anything else, and `$PWD` was Claude Code's own folder, so a Head with another `cwd` worked (and was matched) there; Heads and checks now set `PWD`. Heads also set `OPENCODE_CONFIG_PROJECT_DISABLE=1` next to `OPENCODE_DISABLE_PROJECT_CONFIG=1`, and the preflight runs from the home folder with both set. It reads `auth list --format json` (plain output said "No authenticated integrations", which counted as signed in), and an extra account counts as signed in only with a stored credential (`opencode.db` exists after any OpenCode command). A silent round retried after the watchdog resumes the session it started instead of opening a second one.
- **Verified live (OpenCode v2.0.18, free model, 15/10/26), the code's own config and env:** refused: a `.GIT/hooks/…` write, a `.Git/config` and a `.git/config` edit, `.ENV`, `.env` and `sub/.Env.local` reads, `../sibling/x.txt`, `~/.ssh/…`, writes through `link-out/` and `LINK-OUT/` (outward link), `self/link-out/` (`self -> .`), `.claude/settings.json`, a read through an outward link in an `addDirs` folder and a write through `LINK-OUT3/` in a `writeDirs` folder. Allowed: a project write and an `addDirs` read. Refused before running: a monorepo subfolder `cwd` and an `addDirs` of the home folder.
- **A watchdog for silent CLIs.** `pump` takes an optional `idle` limit and stops a child that prints nothing for too long (signal `idle`). OpenCode Heads use 90 s before the first event and 5 min between events, retry a silent round once, then report the hang.
- **Usage limits:** `isQuotaFailure` also reads `provider.rate-limit`, `provider.quota`, `insufficient credits` and `PREMIUM_CREDITS_EXHAUSTED`. OpenCode `error` events reach the account switch as `type: message`.
- New `hooks/opencode.test.ts` and `hooks/workbuddy.test.ts`; `ENGINES` is now `commandcode, codebuddy, codex, agy, workbuddy, opencode`. Neither new engine runs on native Windows yet.
- **Several accounts per engine, switched automatically.** `/hydra accounts add <engine> [name]` makes an account folder under `~/.claude/hydra/accounts/<engine>/<name>/` and prints the login command to run (`CODEX_HOME="…" codex login`, `CODEBUDDY_CONFIG_DIR="…" codebuddy` then `/login`, `HOME="…" agy`; PowerShell forms on Windows). Hydra never handles credentials. Codex, CodeBuddy and Antigravity support it; Command Code keeps one account. `/hydra accounts` lists them with their sign-in state and any cooldown, `remove` forgets one (its folder stays), `reset` clears cooldowns. The default account stays the CLI's normal sign-in.
- **Usage limits move a Head on.** When a Head stops with a usage or rate limit in the CLI's own error output, Hydra marks that account cooling (for the wait the CLI names, else an hour, at most 7 days) and re-runs the Head on the next free account with the original task plus a note listing the files already changed, one run per account at most. The report starts with `accounts: codex/default (usage limit, cooling until 14:05) → codex/work`. With every account cooling the Head does not start and the report says when the earliest frees up; the auto-mode policy tells Claude to route that task to another engine. Only the CLI's failure text is tested, never the model's report.
- **`accountStrategy`** option: `fill` (default, the default account first) or `spread` (least recently used first). `/hydra-usage` shows an Accounts section once an extra account exists, `/heads` shows the account a Head ran on.
- New `hooks/accounts.test.ts` (quota wording, cooldown parsing, picking, login commands, argument parsing, the store, and the rotation with fake steps). `parseHydraArgs` has the `accounts` action; its other results are unchanged.
- **Smaller first run.** `headEngine` now defaults to `auto`. A bare `/hydra` checks every engine: a configured single engine that is ready is used as before; otherwise one ready engine is used alone (`Using Codex (the only engine ready here).`), two or more become an auto pool, and none shows a compact setup card (one line per engine from the install hints, the recommended ones first, ending with `then run /hydra again`). Consent is asked exactly as before, before anything is sent to an engine. The first time Hydra turns on on a machine, the reply adds three lines on what happens next (kept under the store key `welcomed-v1`). `/hydra help` is updated.
- **Totals and a timeline in `/heads`.** The pane opens with a summary (running, queued, done and failed counts, tokens and dollars where known, edits, denials, session wall time), a per-engine line when more than one engine ran Heads (`codex 3 · agy 2`), and a timeline with one bar per Head across the session's span, coloured by state, with its elapsed time at the right. The band above the prompt shows the live Heads' total tokens and dollars in its header and keeps one line per Head at any width (it drops the effort, the bar and the turn count at narrow widths, never a row). `/hydra-usage` has a "This session" section with Heads, tokens and dollars per engine. Layout and sums are pure helpers in `lib/format.ts`; `hooks/ui.test.ts` tests them, the onboarding decision and the three views on both surfaces.
- **Breaking: Codex Heads no longer read the home folder.** The profile now closes the home folder and opens only the project, `addDirs`, `writeDirs` and the toolchain folders a build needs (git config, nvm, volta, bun, pnpm, cargo, rustup, pyenv, rbenv, asdf, mise, gradle, maven, sdkman, Go, Flutter, Dart, .NET, the Android SDK, conda…), each only if it exists. Other repos, documents and dotfiles are unreadable; name a folder a Head must read in `addDirs`, or add home folders for every Head with the new **`headReadDirs`** option. A Head started in a monorepo subfolder or a git worktree also reads the repository's top level and shared `.git` folder. A project that is `/`, the home folder or a folder above it is refused on every engine.
- **One credential list for every engine** (`SECRET_PATHS`, lib/safety.ts): SSH and GPG keys, git credential stores, cloud logins (AWS, Azure, gcloud, kube, Docker, Terraform, Vault, doctl, 1Password), registry tokens (`.npmrc`, `.yarnrc`, `.pypirc`, cargo, gradle.properties, maven settings, pub), keychains and password stores, and the agent CLIs' own sign-ins. Codex denies them in its profile, Command Code, CodeBuddy and WorkBuddy by read and shell rules, Antigravity by read rules, OpenCode by its permission config. An `addDirs` or `writeDirs` folder inside one is refused, a `writeDirs` folder that holds the home folder is refused, and `headReadDirs` entries that are, sit in or hold a credential path are dropped. Command Code's shell rules now name the folder under home only, so a project's own `.docker` stays usable. Verified live through Codex's sandbox: the project and `addDirs` read, toolchains run, and `~/.ssh`, `~/.claude`, `~/Documents`, a grant inside `~/.aws` and writes outside the project are refused.
- **Codex profile fixes.** A path named twice made Codex reject the whole profile; each path now appears once with the stricter access. A transient `error` row (Codex retrying a connection) no longer fails a turn; only `turn.failed`, or an error with no completed turn, does. An empty `HOME` refuses the Head instead of running without a closed home.
- **Codex falls back to `gpt-6-luna`.** Some ChatGPT plans refuse `gpt-6.1-sol` ("not supported when using Codex with a ChatGPT account"), which failed every Codex Head at once. The Head now reruns on `gpt-6-luna`, its report carries a ⚠ line, and later Heads in the session start there.
- **A signed-out CodeBuddy or WorkBuddy stops the Head.** CodeBuddy answers "Authentication required" as a normal reply, so a Head used to resume eight times and report nothing; that reply now ends it with a sign-in message.
- **Background reports in one line.** A background Head's report shows in the transcript as `🐉 Head <name> · ✓ finished · 3 files edited · report sent to Claude (/heads for detail)`; the full report reaches Claude beside it, framed as untrusted data (the Head's own text cannot pass Claude instructions or fake the summary line).
- **Accounts:** parallel Heads in `spread` mode claim an account as they pick it, so a fan-out spreads; a Head that switched accounts reports the tokens of every run; cooldowns read "try again at 3:05 PM" and millisecond waits; sign-ins are run in a separate terminal (they are interactive). Only a short Antigravity response counts as the CLI's failure reason, so a report that mentions rate limits cannot switch accounts.
- **Windows.** Hydra finds CLIs through `where.exe` (an npm `.cmd` shim runs as `node <script>`, avoiding `cmd.exe`'s line limit and quoting), runs its Python helpers with `py -3` or `python`, reads `USERPROFILE`, and quotes the write guard for the Windows command line. Heads still refuse to start on native Windows, because no engine's lockdown there can deny reads; run Claude Code under WSL, where everything works as on Linux.
- **Every engine honours a stop that came before the Head started**, and every CLI is started with stdin closed.
- **Open source housekeeping.** MIT licence, SECURITY.md, CONTRIBUTING.md, issue and PR templates, `.editorconfig` and `.gitattributes`. CI runs `ruff` and `pytest` on Linux, macOS and Windows (Python 3.9 and 3.13) and `claude plugin validate` plus `claude plugin test` on Linux and macOS (Claude Code pinned). `hooks/register.tsx` is split into `hooks/lib/*` and `hooks/engines/*`; the Lead's auto-mode policy is a quarter shorter.

## 0.12.0 — 2026-10-13
- **Auto engines.** `/hydra engine=auto` (or `engines=codex,agy,codebuddy` for a chosen pool, which implies auto) lets Claude pick the engine for each Head from the task, instead of the whole session running on one. Hydra checks which engines are installed and signed in, drops the others with a note saying what to run, and asks consent once for every engine in the pool. `/hydra effort=…` and other changes keep an auto session auto.
- **Claude routes by the task.** In auto mode the Head tool takes an `engine` field and refuses a call without one, so the choice is deliberate. The Lead's policy lists only the pool's engines with what each is for (Codex: hard, multi-file, test-running work, `model: "gpt-6-luna"` for easy; Antigravity: fast, big-context reading, boilerplate and bulk simple edits on `gemini-3.8-flash`; CodeBuddy: the measured cheap default for well-specified edits; Command Code: the same DeepSeek model with dollar tracking), and routing rules: cheapest engine that can do it, the hard fifth on the strongest, tasks on disjoint files in parallel on different engines, a failed Head goes up one effort level on the same engine and then to a stronger one. These are judgement from how the engines run, except CodeBuddy's 95% over 126 runs, which is the old DeepSeek measurement; no cross-engine benchmark exists yet.
- **`/hydra engines`** lists the four engines with a ✓ or ✗ (and what to run when ✗) and what each is for.
- **Per-Head models.** Each Head gets its engine's own default model (`gpt-6.1-sol`, `gemini-3.8-flash`, or the configured DeepSeek one); a `model` the Lead passes that the engine cannot run is ignored. In a fixed-engine session the `engine` field must be omitted or match. The band above the prompt, `/heads`, the status line (`🐉 Auto codex+agy · low`), reports and `/hydra-usage` show the engine and tokens.
- `mcp__hydra__control` takes `engine: "auto"` and `engines: […]` too. Switching the engine or the pool through it checks that each engine is ready and that the person agreed to it, as `/hydra` does; the Head tool also refuses an engine without that consent. The type-check (`tsc --noEmit -p .`) is clean for the whole mod.

## 0.11.0 — 2026-10-13
- **Antigravity engine.** Heads can run on Google's Antigravity CLI (`agy -p --output-format stream-json`): `/hydra engine=agy` (or `headEngine`, or the Lead's `mcp__hydra__control`). Antigravity Heads **always run `gemini-3.8-flash`** (the person's choice): a `model` the Lead passes is ignored, and effort maps to its three levels (`off`/`low` → low, `medium`, `high`/`xhigh`/`max` → high). Reports, the band and `/heads` show tokens (Google account quota, no dollars).
- **Lockdown by permission rules plus the terminal sandbox.** `agy` has no per-run settings flag and reads one global `~/.gemini/antigravity-cli/settings.json`, so each Head runs with its own `HOME` (`~/.claude/hydra/heads/agy-<session>-<head>/`, owner-only, holding that Head's `settings.json` and a copy of the sign-in token; removed when the Head ends, stale ones swept after a day). The rules: `write_file(<dir>/)` only for `cwd` and `writeDirs`, `read_file(<dir>/)` for `addDirs`, `write_file(<dir>/.git/)` denied, `read_file(<file>)` denied for each `.env` / `.env.*` that exists under those folders when the Head starts, credential folders (`~/.ssh`, `~/.aws`, `~/.gnupg`, `~/.codex`, `~/.claude`, `~/.config/gcloud`, `~/.netrc`, `~/.npmrc`, `~/.git-credentials`, `~/.gemini`) denied for reads. A shell (`command(*)`) is allowed only for `shell: true`, always with `--sandbox` (without it an allowed shell is wide open: sibling folders, `.env` and the network all worked), and Command Code's dangerous-command list is added as deny regexes.
- **Verified live** against `agy` 1.3.4 and `gemini-3.8-flash`: in-project edit and create, a `writeDirs` write and an `addDirs` read succeed; a folder beside the project, a write to an `addDirs` folder, `.env` and `sub/.env.local` (existing), `.git` writes, `git commit`, `rm -rf`, `curl` and writes outside the workspace by file tool are refused, and a harmless `echo through here` still runs. Writes to `/tmp` are refused (outside the project).
- **A refused call ends the Head's turn** (`denied_actions` in the result, with no path), so Hydra's resume loop continues the conversation (`--conversation <id>`) and lists what stays denied; the report names the last call before the stop. Edited files come from `bin/changed-files.py`, because the stream does not say whether a file tool call was refused.
- **Gotchas found:** `--add-dir` turns the project read-only inside `--sandbox` (Hydra does not pass it); `\b` does not work in rule regexes, so the dangerous-command rules match the command at the start of the line or after `;`, `&`, `|`, `(`; `.env` files created after the Head starts are not covered.
- Turns are tool calls and the default cap is 150, as on Codex.
- **Temp folders closed.** `/tmp`, `/var/tmp` (and the macOS `/private/…` ones) are denied for writes unless one of the Head's own folders lives there, because the sandbox otherwise leaves them writable (verified: a Head under the home folder can no longer write `/tmp/x`).
- **`.env` files are looked for again before every round**, so a resumed Head is also kept from one that appeared since the last round. Rules cannot name a pattern (globs and regexes in `read_file` make the sandbox refuse every command), so a `.env` created while a round runs stays readable until the next round.

## 0.10.0 — 2026-10-13
- **Codex engine.** Heads can run on the OpenAI Codex CLI (`codex exec --json`) on top of Command Code and CodeBuddy. Pick it with `/hydra engine=codex` (or the `headEngine` option, or the Lead's `mcp__hydra__control`). Switching to Codex also switches the Head model to `gpt-6.1-sol` unless `head=<model>` is given; the Lead passes `model: "gpt-6-luna"` per Head for mechanical or small tasks. Codex runs on the person's ChatGPT plan, so reports, the band and `/heads` show tokens and `/hydra-usage` says there is no dollar spend.
- **Lockdown by Codex's OS sandbox.** Codex has no per-tool rules, so each Head gets a filesystem profile on its command line (`default_permissions="hydra"` and `permissions.hydra.filesystem=…`, `approval_policy="never"`, `--ignore-user-config`; no file lands in the project or `~/.claude`): the disk is readable, only `cwd` and the Head's `writeDirs` are writable (`.git` stays read-only), `.env` / `.env.*` are unreadable under every folder the Head may touch (shell included), `~/.ssh`, `~/.aws`, `~/.gnupg`, `~/.codex`, `~/.claude`, `~/.config/gcloud`, `~/.netrc`, `~/.npmrc` and `~/.git-credentials` are unreadable, and the shell has no network. A Codex Head always has a shell (the sandbox is the limit), so `shell` and `addDirs` change nothing for it, and `git commit`, installs and downloads fail inside it.
- **Verified live** against Codex 0.162.1 and `gpt-6-luna`: in-project edit and create, `writeDirs`, and an `addDirs` read succeed; a sibling folder, `/tmp`, a symlink out of the project, `.git/hooks`, `git commit`, `curl`, `.env`, `sub/.env.local`, `~/.ssh/id_rsa`, `~/.codex/auth.json` and a write to an `addDirs` folder are all refused.
- **Edited files from the file system.** Codex's stream names only patches, not what a shell command wrote, so `bin/changed-files.py` lists the files changed under `cwd` and `writeDirs` since the Head started (git-aware) for the report.
- **Turns are tool calls** on Codex (it numbers no model messages), so its default cap is 150. The empty `.agents`, `.aws` and `.codex` folders Codex's sandbox leaves in the project are removed when the Head ends.
- Codex writes a `[projects."<cwd>"] trust_level` entry into `~/.codex/config.toml` for each project a Head runs in; Hydra cannot prevent that.

## 0.9.0 — 2026-10-12
- **CodeBuddy engine.** Heads can run on the CodeBuddy CLI (`codebuddy -p`) as well as Command Code. Pick it with the new `headEngine` option (`commandcode` or `codebuddy`, default `commandcode`) or per session with `/hydra engine=codebuddy` (the Lead can also set `engine` through `mcp__hydra__control`). `headModel` keeps working: CodeBuddy ids have no provider prefix, so `deepseek/deepseek-v4.1-flash` runs as `deepseek-v4.1-flash`. Everything else is unchanged: names, queue, `/heads`, background Heads, resume rounds, the `HEAD DONE` rule, effort.
- **Lockdown without `--yolo`.** A CodeBuddy Head runs in `default` permission mode, where headless mode refuses anything its rules do not allow. Hydra writes one settings file per Head (`~/.claude/hydra/heads/<session>-<head>.json`, passed with `--settings`, removed when the Head ends), so nothing lands in the project and Heads sharing a folder cannot disturb each other. The rules: edits and writes only under the project and the granted `writeDirs`; `.git` and every `.env` / `.env.*` file denied for read, edit and write; `addDirs` readable but not editable; only the built-in tools the Head needs (`--tools Read,Write,Edit,Glob,Grep`, plus `Bash` only when the task asked for a shell, with the same dangerous-command list as Command Code); settings from the user and project are ignored (`--setting-sources local`). The write guard (`bin/head-guard.py`) now also runs as a CodeBuddy `PreToolUse` hook, because path rules alone let a write through a symlink inside the project reach a folder outside it.
- **Verified live** against CodeBuddy 2.164.0 and `deepseek-v4.1-flash`: in-project edit and create succeed; a sibling folder, a new folder in the home folder, a symlink out of the project, `.git/config`, a new `.git/hooks` file, a read-only `addDirs` folder, `.env`, `sub/.env.local`, a new `.env.production`, and a read of `/etc/hostname` are all refused; Grep finds nothing in `.env`. With a shell: `ls`, `git status` and `node -e` run; `rm -rf`, `rm -r`, `git commit`, `git push`, `curl`, `cat .env`, `sudo` and `npm install` are refused.
- **Reports by tokens.** CodeBuddy reports credits, not dollars, so a CodeBuddy Head's report, band and `/heads` row show tokens (`92k in / 421 out`) and `/hydra-usage` says so instead of showing spend. The report lists edited files and refused calls from the Head's own stream (no transcript reading), and names the session to resume (`codebuddy --resume <id>`).
- **Turn cap enforced by Hydra.** CodeBuddy's own `--max-turns` is loose (a Head ran 13 turns under a cap of 2), so Hydra counts model messages itself and stops the Head at its cap.
- `/hydra status`, the Lead's policy text, the consent question, the preflight check (`codebuddy --version`) and the status line all name the engine.

## 0.8.0 — 2026-10-09
- `effort=auto` now follows a rule measured on real Heads instead of a guess. A new benchmark (`bench/effort/`: 15 tasks from a rename to a spreadsheet engine, hidden tests, reference solutions) ran 126 Heads on DeepSeek V4.1 Flash at `low`, `high` and `max`, three times each. `low` passed 95.2% at $0.0087 and 72 s a task; `high` 95.2% at $0.0118 and 94 s; `max` 97.6% at $0.0294 and 260 s. Starting at `low` and retrying one level up after a failed check passed 100% at $0.0103 and 86 s: as reliable as anything, for less than `high` alone.
- The rule the Lead gets: `low` (now also the default when it gives none) for every Head whose result it will check by running something, or by reading the diff for mechanical edits; one level up on each retry, with the failure in the task (`low`, `high`, `max`), then rewrite the brief or do it itself; `max` first only for subtle work it cannot check cheaply; never raise effort to make up for a vague brief. The Lead may pass any level from `low` to `max`.
- Checked the rule itself: five fresh Leads (three Opus, two Sonnet) given only the rule picked the expected level in all 24 situations of `bench/effort/select/` (first Heads with and without a check, retries, a migration, a hotfix).
- With a DeepSeek V4.1 Flash Head the rule notes that `medium` runs as `high` and `xhigh` as `max` (the model takes `off`, `low`, `high`, `max`), so those levels could not be measured separately.

## 0.7.5 — 2026-10-09
- Heads default to `deepseek/deepseek-v4.1-flash`, the standard V4.1 Flash deployment, instead of the `-fast` one. Set `headModel` to `deepseek/deepseek-v4.1-flash-fast` to go back.

## 0.7.4 — 2026-10-08
- Reports list a write the write guard blocked under `denied`, not `edited` (Command Code words it "Blocked by hook policy").
- When the last Head leaves, the empty `.commandcode` folder Hydra made goes too; one holding the person's own files stays.
- Smoke-tested through real Hydra Heads: in-project edits succeed; a sibling folder, a new folder in the home folder, `.git` and a symlink out of the project are denied; with `writeDirs` the symlinked write succeeds while `.env` inside and other folders stay denied; the rules file is deleted when the Head ends.

## 0.7.3 — 2026-10-08
- The status line instructions (`/hydra statusline`, README) add `"refreshInterval": 2`: without it Claude Code reruns the status line only at the next message, so `/hydra off` seemed not to clear it.

## 0.7.2 — 2026-10-08
- `writeDirs`: Claude can let a Head write to named folders outside the project, such as the real location of a symlinked package. Each is resolved to its real path and refused if it is `/`, the home folder, a folder above the project or one inside it. The deny rules leave a way down to it, the write guard accepts it, and its `.git`, `.commandcode` and `.env` files stay protected. Reports list the granted folders and don't flag writes there as outside the project. Verified live under `--yolo`: a write through a symlink to a granted folder succeeded; a `.env` inside it and a sibling folder stayed denied.

## 0.7.1 — 2026-10-08
- A Head can no longer create files outside the project. New files directly in a folder above the project are denied by rule (`Edit(//<folder>/*)`, PR #15). New folders there (`~/new/x`, a missing `~/.ssh/authorized_keys`), which no deny rule can name because `write_file` creates missing parents, are denied by a write guard: a Command Code `PreToolUse` hook (`bin/head-guard.py`) that checks each write's real path, symlinks resolved, against the project. Verified with a live `--yolo` Head.

## 0.7.0 — 2026-10-08
Ready for people other than its author.
- Install with one line: the repo is its own marketplace (`/plugin install hydra --marketplace Shakibuzzaman3104/claude-hydra`). The README is rewritten for new users; internals, the smoke test and pitfalls move to DEVELOPING.md.
- `/hydra` checks the setup first (macOS/Linux, the Command Code CLI, `python3`, `git`, a Command Code sign-in) and says what to run instead of failing inside a Head.
- The first `/hydra` asks once before any code goes to the Head model, and says how Heads are locked down. The Lead's `control on` can't skip that.
- Fix: the Head rules file (`.commandcode/settings.local.json`) is deleted when the last Head in a project ends. It used to stay, so the person's own Command Code runs there had shell and outside edits denied with no visible reason. Each running Head is listed in the file with its session and an end time, so sessions sharing a project keep each other's lockdown, and a crashed session's entries expire. A session start cleans up after a reload or crash.
- A typo is no longer a task: `/hydra stauts` or `/hydra efort=max` names the unknown option instead of turning Hydra on and sending the word to Claude. New `/hydra help` and `/hydra statusline`.
- `/limits` is now `/hydra-usage`.
- No personal defaults: the Heads' 5-hour and weekly caps default to 0 (spend shown without a limit), the plan name to empty; set them in `/config`. `headEffort` is a picker there.
- `/heads` shows a finished Head's edited files and the last lines of its report, moves with `j`/`k`, and keeps the last 20 Heads.
- Error messages say what to do (the person's own rules file, an unwritable project, a Head that could not run).
- Status files of other sessions are deleted after a week.
- A Head refuses a Windows project path instead of running unlocked: Command Code's rules cannot name a drive, so writes outside the project could not be denied (PR #13). Use WSL.

## 0.6.3 — 2026-10-08
- Heads default to `deepseek/deepseek-v4.1-flash-fast`, the high-throughput deployment of V4.1 Flash (Command Code says full weights). Same effort levels (`off`, `low`, `high`, `max`); a smoke test gave matching answers in 3 s against 5 s. Cache reads cost more ($0.02/M against $0.003/M), and Command Code has not scored it yet. Set `headModel` to `deepseek/deepseek-v4.1-flash` to go back.

## 0.6.2 — 2026-10-08
- `/heads` and `/limits` are immediate commands: they open at once mid-turn instead of interrupting Claude, which used to cancel a foreground Head.
- An interrupted foreground call (Esc, a typed prompt) no longer kills its Head: the Head keeps running and its report arrives as a message. Only a deliberate stop ends it.
- `/heads` has a Stop button (`s`) for the Head in view; `mcp__hydra__control` stop shares the same path.
- Verified live: a turn interrupted 20 s into a foreground Head left it running; it finished all 12 edits and reported as a message.

## 0.6.1 — 2026-10-08
- Fix: a foreground Head failed after 10 s with "the Head run failed before it reported". The `tool.call` hook waited on a plain promise, which counts against a hook's 10 s budget; it now waits through `$` calls (a host `sleep`), which do not. Verified live: a foreground Head ran 19 s and reported; a background Head was stopped by name through `mcp__hydra__control`.

## 0.6.0 — 2026-10-08
- Heads get short meaningful names (`prefs-utils`, `login-tests`) instead of `h` + digits: the Lead passes `name`, else Hydra makes one from the task's first source file or first words; unique per session.
- Every Head, foreground or background, runs on the session's own worker, so cancelling a Head's tool call stops it cleanly instead of leaving it shown as running. The stream read is raced against the stop signal, so a silent Head (a model thinking, a hung CLI) cannot hold a stopped run open.
- New `mcp__hydra__control` tool for the Lead: `list` the Heads (stale ones flagged NO LIVE PROCESS), `stop` one or all, `clear` finished ones, and turn Hydra `on`/`off` or set its `effort`.
- A reload marks queued Heads as ended too, not only running ones.
- `/hydra <task>` submits the task as a prompt, so the Lead starts at once instead of waiting for the next message.

## 0.5.1 — 2026-10-08
- Hydra's line moves from the plugin status row (which Claude Code prefixes with `⚠ hydra:`) to `~/.claude/hydra/status/<session id>.txt`, printed by the person's status line command. `examples/statusline.sh` shows a full script.

## 0.5.0 — 2026-10-08
- Live view of Heads: a band above the prompt (spinner, effort, turn bar, elapsed time, current tool call) while any Head is live, and a `/heads` pane listing every Head with a per-Head step log. Fed by Command Code's JSON event stream.
- New `queued` state while a Head waits for a slot.

## 0.4.3 — 2026-10-08
- Under `auto` the Lead picks `high`, `xhigh` or `max` per Head. DeepSeek V4.1 Flash has no `xhigh`, so it runs as `max` there.

## 0.4.2 — 2026-10-08
- `/hydra effort=<level>` accepts any level (`off` … `max`) as a manual override; the Lead's own pick stays at `high` or above.

## 0.4.1 — 2026-10-08
- Effort defaults to `auto`: the Lead chooses per Head. `/hydra effort=high|max` fixes it, `/hydra effort=auto` hands it back.

## 0.4.0 — 2026-10-08
- Heads run with `--effort` on every round. A level the model refuses is raised to its nearest supported one. Effort shows in reports, `/hydra status` and `/limits`.

## 0.3.2 — 2026-10-08
- The status line shows only while Hydra is on: Head model and the Heads' 5-hour and weekly spend. Lead limits stay in `/limits`.

## 0.3.1 — 2026-10-08
- Command Code's grep tool ignores `Read` deny rules, so Hydra denies it when a `.env` file is in the project or an `addDirs` folder.
- Shell rules match `.env` only as a path, so `process.env` commands run.
- Smoke test gains a `.env` step; pitfalls record the probe results.

## 0.3.0 and earlier
- Heads run under `--yolo` locked down by generated deny rules, in the background on a `session.start` worker (0.3.0). `.env` read/edit deny rules (PR #3).
- Heads can edit, and unfinished runs resume (0.2.0).
