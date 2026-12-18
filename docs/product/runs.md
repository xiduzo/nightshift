# Runs: product decisions

This page holds the decisions about what a run gives and shows: its report, a test run,
the cleanup of its copy, the group it counts in, how long its history stays, how long
the copies of the database stay, and two hints that the flow row reads from the runs. PD n was ADR n until 2026-11-30.

## PD 26. The report of a run

Decided 2026-11-12. Built, 2026-11-12, in wave 2, lanes E1 to E4
([the record](../research/any-domain-2026-11.md), Q15, Q21, Q38).

Night Shift now serves any domain. A flow for research or monitoring produces text that
a person reads. A flow for code produces a pull request, which has a home on GitHub.
The other flows had no home for their result. The text stayed in the transcript of a
step or in an artifact on one Device.

An End node ends a run with a result (`done`, `nothing-to-do`, `failed`) and one line
(`message`). The runs list, the run page and the finished-run push show that line. One
line is too short for a result.

On 2026-11-11 the owner decided that a run can end with a report. It shows on the run
page, on the card of the flow and on Home. Night Shift never pushes it, and the digest
stays removed (Q15, Q21). The urgency of a Gate, not a Notify node, decides what pushes
(Q38).

1. **The End node writes the report.** It takes an optional
   `report: { kind: "text", text }`. The text is a template that renders to Markdown.
   The union stays open: a later kind reads the report from a file that the run wrote.
2. **The outputs of the End step keep it.** The report is the output `report` of the
   End step (`StepEnded.outputs`). It replicates as any other output does. There is no
   new event, no artifact, and no change to `RunEnded`. The flow format stays 9,
   because the field is additive.
3. **The cap is 64 KB.** A report keeps at most `MAX_REPORT_BYTES` (64 KB in UTF-8),
   the same cap as the memory of a Since last run node. A longer report is cut at the
   last line break within the cap, never inside a character. The step then logs a
   warning of the kind `report`. The `end` entry of the transcript says
   `report: { cut: true }`.
4. **The report of the run is the report of the End that ended the run.** That is when
   an End node ended the run (`RunEnded.result`). The report is that of the newest End
   step of the own flow of the run that ended at or before the end of the run. A rerun
   that ends at another End replaces it. A run that failed, stopped or ended any other
   way has none.
5. **A summary carries only a glance.** `RunSummary.report` is the End step, at most
   600 characters of the Markdown cut at a line break, and whether there is more. The
   full text stays in the outputs of the step (`RunDetail.steps`). Derived views
   outlive the logs that the run log drops, so they never hold the full text. The
   dashboard gives the newest report per flow of the runs that started in a range of
   days (`NightsRange.reports`). A Flow health row gives the newest report of the flow
   of any day (`FlowHealthRow.report`).
6. **A Subflow passes the report on.** A Subflow node without `each` gives the report
   of the End that its flow ended at as `end_report`, next to `ended` and
   `end_message`. A Subflow with `each` gives none, to keep its outputs small. Only the
   report of the own flow of the run counts for the run, the card of the flow and Home.
7. **Night Shift never pushes a report.** The notifications do not change. The
   finished-run push stays "A run finished". The MCP `get_run` tool can return the
   report, because a person or an agent asks for it.

Rejected:

- **An artifact.** An artifact stays on the Device that ran its step and never
  replicates. A Host or a phone could not show the report of a run that a laptop
  walked.
- **A new event (`RunReported`) or a field of `RunEnded`.** A new event type needs a
  new reader on every Replica. The outputs of the step already replicate, and the rule
  of decision 4 finds the step without an event change.
- **The full text in the run summary.** The run list and the dashboard read summaries
  of hundreds of runs. A 64 KB text in each would make every list heavy. Derived views
  would also keep it after the log is dropped.

Consequences:

- An End event of up to 64 KB replicates to every Replica of the Space. The
  `end_report` of a Subflow copies it once more. The idle budget of the run log counts
  events, not bytes, so the memory it keeps can grow (PLAN, run log).
- A Walker of an older build drops `report` from the End node without a word: the run
  ends without a report.
- The API of an older Host refuses the warning kind `report`. The Host updates first,
  as for the warning kind `shape`.
- Every Member who can read the run reads its report, on the web and on the phone.
  Agents often write it from web content. Thus the screens show raw HTML as text and an
  image as a link: nothing loads from another server.
- Every new API field is optional. A screen hides the report when an older Host sends
  none.

## PD 27. A test run carries its pins and skips, the flow does not

Decided 2026-11-12. Built, 2026-11-12, in wave 3, lanes L1 to L4
([the record](../research/any-domain-2026-11.md), Q39).

A Builder who tests one part of a flow runs the full flow again. An Agent that worked
for an hour works again. A Gate asks again. An approval Gate sends, publishes or merges
for real when a person answers it.

The editor shows the last output of each node already. TouchDesigner has Lock (a node
keeps its last output) and Bypass (a node lets its input through). On 2026-11-11 the
owner asked for the same ideas for tests (Q39). The flags could live in the flow
document, or in the start of one run.

1. **The start carries them.** A test run is the start of a saved flow by a person,
   with pins and skips (`StartRunInput.test`). A pin names a step of an earlier run
   (`runId`, `stepId`). A skip names an outcome. The flow document never holds them, so
   the flow format stays 9. Only `runs.start` of the API takes `test`
   (`startRunRequestSchema`). The schema of every other start stays without it.
2. **Only a person starts one.** Run start refuses `test` for a schedule, a webhook and
   a quick run. A start takes at most 50 pins and skips.
3. **The Walker resolves each pin from its own log.** The step must be of a run of the
   same project in the same Space. It must be at the top level, of the same node,
   ended, and not skipped. A pin of a pinned step pins the output that step gave, and
   names the step it first came from. A pinned output holds at most 1 MiB of JSON. When
   the plan has the flow, each node must be in it, have the type of the pinned step,
   and have the outcome. A refusal ends in what to do, for example "Pin a newer
   output."
4. **`RunStarted.test` records the outputs.** It holds each pin as
   `{runId, stepId, endedAt, outcome, outputs}` and each skip as its outcome. Event
   payloads travel as text, so every Replica keeps them as written. A Walker that takes
   the run over reads them from the log.
5. **A node stands in for itself.** At a visit at the top level, a pinned or skipped
   node runs a stand-in through the step runner. The step has `StepStarted.test`
   (`pinned` or `skipped`), and no Device, no timers and no rung. A pinned step gives
   the pinned outputs with its own visit. A skipped step gives its outcome, and each
   output field is null. The `set` writes of the node apply, and the normal route
   follows. A stand-in costs nothing, scores nothing and opens no pull request.
6. **An End, a Join, a Lease and a Service always run.** An End ends the run. A Join
   waits for its branches. A Lease and a Service hold something for the steps after
   them.
7. **The plan places no stand-in.** The plan of the run leaves the stand-ins out, and
   the flows that only they call. A pinned Agent needs no harness and no profile.
8. **A test run keeps nothing that lasts.** Its steps write no kept values, no memory
   of a Since last run node and no shapes. They still read them. Its cost counts.
   `RunSummary.test` names the pinned and skipped nodes. `StepSummary.test` and
   `pinnedFrom` say how a step stood in.

Rejected:

- **Flags in the flow document (format 10).** Each Device and each Host would have to
  update first, because a Device refuses a flow of a newer format. A pinned output can
  be large. It would sit in every revision, in "Export as file", in shared flows, and
  in what agents read of the flow. Every way a run starts would need a rule. A
  forgotten pin would change the runs of a schedule for days.
- **A Bypass that passes the input through.** A Night Shift node has no single input. A
  skip with an outcome says which way the run continues.
- **Pin a typed value by hand.** A Value node made by a rule does that already.

Consequences:

- A pinned output restores the outputs of a step, not the files it changed. A later
  step that reads those files does not find them.
- A skipped approval Gate asks nobody. The steps after it run for real.
- A pinned node in a loop gives the same output on each visit. The step cap stops the
  run.
- A pinned branch always wins a Join that waits for the first branch.
- The start of a Host drops `test` without a word. Until a Host takes a test run on its
  own procedure, a start in a Space that a Host keeps refuses a test run. A Walker move
  of a test run waits for the same check.
- An older phone or web app shows a stand-in as a step that ended at once.

## PD 28. A run's copy goes a day after the run, and its unsaved work stays out of sight

Decided 2026-11-12. Built, 2026-11-12.

Each run works in its own worktree, `<repo>.nightshift/<short>`, on the branch
`nightshift/<short>`. The cleanup removed a worktree and its local branches only when
nothing was lost, and only `cleanUpAfterDays` (90 days) after the run ended. A person
removed the rest by hand on the Branches page of the project.

Thus clones filled with hundreds of worktrees and branches. Nobody opened the Branches
page. On 2026-11-12 the owner asked to remove the page. Night Shift must clean worktrees
and branches on its own, every day.

Two facts made the old rule keep too much:

- A pull request that GitHub merges by a squash or a rebase gives the default branch
  new commits. `git rev-list` then counts the commits of the run as "only here". A real
  run (`nightshift/0c34f1b1`, two commits) kept its branch for this reason, although
  its pull request was merged.
- An agent can check out a branch of its own in the worktree of the run (a real run was
  on `tune/1110`). The worktree is of the run, the branch is not.

The owner chose two policies: hide, then expire, and rebuild the copy.

1. **The copy and the branches of a run go a day after the run ended.** The sweep runs
   every 6 hours, the first a minute after the engine is ready
   (`packages/engine/src/runs/cleanup/adapters/in/cleanup-timer.ts`). It removes the
   worktree and deletes the local branches of each run that ended one day ago or more
   (`RUN_COPY_DAYS`). It never touches a run that runs, waits at a Gate or sleeps. It
   never touches a branch on origin, and it never pushes.
2. **Work that is only here goes out of sight first.** Before the removal, the sweep
   writes kept refs under `refs/nightshift/kept/<short>/` (`keptRefsOf`). `git branch`
   does not list them.
   - `copy` holds the state of the worktree when it has work that is only here. Changes
     that are not committed become one commit on top of HEAD. Night Shift makes that
     commit through an index of its own, so no branch moves.
   - `heads/<branch>` holds each run branch, or Item Branch, with commits that are only
     here.
3. **The kept refs go `cleanUpAfterDays` after the run ended.** The setting keeps its
   default of 90 days. It now counts for kept work and for run folders. A kept ref of a
   run that this computer does not know stays, because nothing tells when that run
   ended.
4. **Merged work counts as saved, also after a squash or a rebase.** Git alone tells
   it, with no `gh` and no service. `git cherry` finds commits whose change the default
   branch has (a rebase merge). For a squash merge, a throwaway commit with the tree of
   the branch on the merge base goes to `git cherry`. The default branch counts on
   origin and locally.
5. **A branch that the run made itself stays.** Only `nightshift/<short>` and
   `nightshift/<short>-…` are run branches. The worktree goes when its state is saved,
   or after the sweep kept it in `copy`. A run branch that another worktree has checked
   out stays, because a person works on it. A worktree that git does not know stays, as
   before.
6. **Resume and Run again make the copy again.** A step that works in the copy asks the
   Device that has the work (`Device.restoreWorktree`), with the folder that the log of
   the run names there. When that folder is gone, the Device makes the worktree again
   at its place, on the branch of the run, from the first of these:
   1. The branch of the run on this computer. When the kept `copy` descends from it,
      the kept `copy`, because it has the uncommitted changes too.
   2. The kept `copy`, else the kept run branch.
   3. The branch of the run on origin, after a fetch. A Hand-off pushes it too.
   4. The commit the run started from.

   Each kept run branch becomes a local branch again. A kept ref that a local branch
   has again goes. The run warns where the copy came from (`RunWarned`, `base-ref`).
   Each drive asks each Device once. The work relay has the call `restoreWorktree`. A
   Device of an older version cannot read it, and the step works as before.
7. **The Branches page goes.** Its API procedures (`projects.runCopies`,
   `removeRunCopy`, `deleteRunBranches`) and its engine methods go with it.
   `WorktreeRemoved` stays the record of each removal. It names the kept refs it wrote
   (`kept`) and the kept refs it deleted (`expired`).

Consequences:

- A clone keeps only the runs of the last day in sight. `git branch` shows no old run
  branches.
- Unsaved work stays for `cleanUpAfterDays`. A person gets it back with Resume or Run
  again, or with `git branch <name> refs/nightshift/kept/<short>/copy`.
- A copy made again from the commit the run started from does not have the changes of
  earlier steps. The run warns about it. This occurs only when the work was merged and
  its branch is gone from origin, or when there was no work.
- The daemon still does not resume an interrupted run on its own when its copy is gone.
  A Resume by a person makes the copy again.
- Kept refs of a run that this computer does not know stay until a person deletes them.

## PD 30. A run counts in one group

Decided 2026-11-12. Built, 2026-11-12, in architecture series 3, lane L3 (391b2482,
71b424d3, 3fb679e5) and lane F1 (6492a933, aa423265).

Each screen put the status of a run in a group of its own. Six or seven copies decided
the groups: the Runs chips, the Watch tiles and Running now of the phone, Running now
of web Home, the web run details and the progress groups of the client. They disagreed
in two places.

- **Failed.** The Watch tile "Failed" of the phone counted failed and interrupted runs.
  A tap on it opened the Runs chip "Failed", which showed failed runs only. The
  interrupted runs showed under the Stopped chip. The Failed lane of web Home, the
  project page and Flow health count `failed` only, because the dashboard of the engine
  does.
- **Running now.** Web Home showed running and asleep runs. Watch on the phone showed
  running runs and runs at a Gate. Its "Runs" link opened the Running chip, which shows
  running and asleep runs.

The history of the Failed tile:

1. On 2026-10-23 the first chips put interrupted runs under Failed (f4074560). The tile
   followed the chip (2d55090b): "as the Failed filter of Runs does".
2. On 2026-10-31 the night watch added a Stopped chip and a Stopped tile (3d7883d2).
   The chip moved interrupted runs under Stopped: "An interrupted run stopped before
   its work was done." The tile kept failed and interrupted runs, with its old comment.

`docs/research/mobile.md` records the state of 2026-10-23: the Failed tile and the
Failed chip count interrupted runs, and "a stopped run shows only under All". The
record is older than the Stopped chip. Its second half is false since 3d7883d2.

1. **One table decides the group.** `statusOf` in `@nightshift/client`
   (`packages/client/src/runs/status/status.ts`) gives the word of a run, its look, its
   group and whether it ended. `groupStatuses` and `groupCounts` read the same table.
   Web Home, the web run pages, the Runs chips of the phone, Watch and every list of
   runs read it. Only the look (icons and colors) stays in each app.

   | Group | Statuses |
   | --- | --- |
   | Running | running, sleeping |
   | Needs you | waiting |
   | Failed | failed |
   | Stopped | stopped, interrupted |
   | Finished | finished |

2. **An interrupted run counts as stopped.** Night Shift stopped during a step, so the
   run stopped before its work was done. The newest stated intent says so (3d7883d2),
   and the dashboard of the engine counts `failed` only. On this point,
   `docs/research/mobile.md` is history.
3. **Running now is running and asleep, everywhere.** An asleep run is on its way: it
   waits for a time, a check or a Signal, and then continues. A run at a Gate counts
   where the person acts: Waiting for you on web Home, Needs you on the phone.
4. **A tile and the chip it opens count the same runs.** The Failed tile of the phone
   counts failed runs. Its Stopped tile counts stopped and interrupted runs. The tile
   hints say so.
5. **The screen of a run reads one answer.** `runNow(run, live)` in
   `@nightshift/client` (`packages/client/src/runs/status/run-now.ts`) serves both run
   screens. It gives the status to show, what the run allows and why not, and its
   notice as parts. The Gate a run waits at is its oldest open Gate, on every screen.

Rejected:

- **An interrupted run counts as failed.** This follows `docs/research/mobile.md` and
  the first chips. But Failed on the phone would then differ from the Failed lane of
  web Home and from Flow health. Night Shift also resumes an interrupted run by itself,
  so it is not a failure of the flow. To change it, edit one row of `status.ts`, its
  test and two tile hints.
- **Running now holds the runs at a Gate too.** This was Watch on the phone. But a run
  at a Gate already shows where the person answers it. It would count twice on one
  screen.

Consequences:

- A new status needs one row in the table. The type system then asks each app for its
  look (`Record<StatusKey, …>`).
- A run that waits for a Signal is asleep, so it counts in Running now. Its page offers
  to send the Signal. To count it under Needs you, each row of a list needs the reason
  of its wait.
- The fallback count of Watch ("N runs are at work") comes from the dashboard of the
  engine (`open.running`). It counts running and asleep runs (lane F1, aa423265). A
  phone of build 6 or older reads the same field, so its hint also counts asleep runs.
- The lock screen, the Dynamic Island, the Android notification and the widgets read
  the word from `statusOf`. Thus a run that had nothing to do says "Nothing to do"
  there too (lane F1, 6492a933).

## PD 54. Old runs go, and the newest runs of each flow stay

Decided 2026-12-01 by the owner, for issue #238. Built 2026-12-02.

Night Shift kept every run forever: its rows, its events, its walk files, its transcripts
and its logs. Nobody had decided how long they stay, so they grew without a limit.

1. **Every run of the window stays.** The window is twice the longest day range that a
   view offers, and at least 180 days. The views offer 7, 30 and 90 days today, so the
   window is 180 days. The window follows `DAY_RANGES` of the views.
2. **The newest runs of each flow stay, whatever their age.** The setting "Runs to keep
   per flow" (`runsToKeepPerFlow`, default 20) sets how many. A flow is a flow name in
   a project. The runs without a flow name of a project count as one flow.
3. **A run that did not end stays.** A run at work, a run that waits for a time or a
   Signal, and a run at an open Gate stay at any age. A run ended when its last start,
   resume or end is an end with the status finished, stopped, failed or interrupted.
4. **Everything else goes, with no backup.** The run row goes with its steps, agent
   sessions, events, commands, notifications, leases and checkpoints. Its transcripts,
   its logs, its walk files and its artifacts go too. To remove old history is the point
   of the rule. The cleanup logs how many runs and how many runs' files it removed, and
   how many runs' artifacts with their bytes. The artifacts go since 2026-12-08 (owner,
   perf round 6). Before that date they stayed.
5. **Files of a run that is gone go too.** A transcript, a log, a walk file or an
   artifact folder whose run row no longer exists goes once it has not changed for a day.
6. **Each place cleans its own history.** The cleanup job of the engine runs a minute
   after the start and then every 6 hours, on each Device and on the Host. Nothing tells
   a peer to delete a run. The switch `cleanUpRuns` does not turn this rule off: it is
   for the copies and the run folders.

Two runs stay that the rule would remove:

- **A run that has not reached its Host.** On a Device, a run of a Space on a Host
  stays while one of its events by this Device is past the push cursor of that Host.
- **A run that holds the last event of a walker.** The next event of a walker takes
  the number after its last one. If that event went, the numbers would repeat, and a
  peer would drop the new events as known.

Consequences:

- A Device does not bring back the runs it removed. The sync of history reads after
  the cursors in `sync_cursor`, and the cleanup does not change them.
- A Device can keep a run that its Host removed, or the reverse. Each place keeps what
  its own rule and setting say.
- Run folders keep their own cleanup (`cleanUpAfterDays`). When the run row goes first,
  that cleanup removes the folder after its days from its last change.

## PD 59. A running run shows a time only when earlier runs back it

Decided 2026-12-03 by the owner, from the run page designs v13 and v14. Built 2026-12-03.
Completed to the v13 design 2026-12-17. The bar follows the calm side (v15) since 2026-12-17.

A run page shows when a running run is likely ready, and the routes ahead of it. A guess
must never look like a promise. So the page shows a time only when finished runs of the
same flow back it.

1. **The basis is the finished runs of the flow.** Night Shift reads the newest 20 runs
   of the flow that finished before this run started. Test runs, and runs that failed,
   stopped or were interrupted, do not count.
2. **No earlier run: only facts.** The page shows the step, the time so far and "5 of 8
   steps". The 8 is the shortest way through the flow. Each route shows its steps. The
   page says that times show after 3 runs.
3. **1 or 2 earlier runs: the last run.** The page shows what the last run took, what
   the current step took in it, and which routes it took ("last: 2nd try", "last: 1×").
   It does not show a guess.
4. **3 to 9 earlier runs: a range.** The page shows the shortest and the longest time,
   and how many runs the range comes from.
5. **10 or more earlier runs: one time.** The page shows one time, the median, with "≈".
6. **A changed flow keeps its old times, with a warning.** When fewer than 3 finished
   runs used the current version of the flow, the older runs count. The page says when
   the flow changed and how many of the runs are from before it. From 3 runs of the
   current version, only those count.
7. **The time of a person does not count.** The time that a Gate waited for an answer
   is left out of every duration.
8. **Routes start at the next branch.** From the current step, Night Shift follows the
   flow to the first node with outcomes that lead to different nodes. Each outcome is a
   route. A route back to a node that the run already passed shows the time one more
   pass adds. A route ahead shows the time to the end, or "ready" when no Gate waits on
   it. A Gate for you on a route ahead gets its own row, with "you" as its time.
9. **The step shows its own usual time.** Next to the time in the current step, the page
   shows what this step took in the earlier runs.
10. **The bar shows steps.** The bar has one part per step the run ran, in the color of
    that step. A part is longer when its step took longer. The usual steps ahead show in
    grey. Click a part to show its step. The time shows in words above the bar.

## PD 60. A step's changed files open only when they are few

Decided 2026-12-08 by the owner (perf round 6, from the round 5 audit). Built 2026-12-08.

The run page showed every changed file of every step, with all folders open. A run whose
steps changed hundreds of files built most of its page from these rows, so it opened slowly.

1. **20 files or fewer: the folders open.** A step that changed 20 files or fewer shows
   its tree with every folder open, as before.
2. **More than 20 files: the folders start closed.** The heading and the count stay. One
   click opens a folder.
3. **The phone does not change.** Its changes screen is a flat list per step, with no
   folders.

Consequences:

- At 300 changed files a step, a run of 40 steps opens about 2.6 times faster, with a
  third of the page elements.
- A person who wants a file of a large step clicks its folders first.

## PD 61. Night Shift keeps the newest 3 copies of the database

Decided 2026-12-08 by the owner (perf round 6). Built 2026-12-08.

Before a migration that changes or removes data, and before a merge or a split of a
personal Space, Night Shift copies the database to `backups/` beside it. Nothing removed
these copies, so each one added the size of the database for ever.

1. **The newest 3 copies stay.** After each new copy, Night Shift removes the older ones.
   The newest is the one with the latest time in its name.
2. **Only its own copies count.** A file in `backups/` that Night Shift did not name
   `before-<reason>-<time>.db` stays.
   The copy before the one-time correction of session costs has the name
   `held-<reason>-<time>.db` until the correction is done. Then it gets the usual name and
   counts.
3. **The removal logs what it removed.** One line names the count, the bytes and the
   copies that stay.

Consequences:

- The folder holds at most 3 times the size of the database.
- A merge or a split names its copy in its record and in its words. After 3 newer copies,
  that file is gone.


## PD 63. Run now opens the run page at once, and getting ready is the run's first part

Decided 2026-12-09 by the owner (perf round 7, from the round 6 audit). Built 2026-12-09.

Run now waited until Night Shift had checked the project and made the run's own copy of
it. On a project of 5,800 files that took about 1 s, and the start form waited all that
time. A problem in the check showed as a message on the form, and no run was made.

1. **The run page opens at once.** Night Shift makes the run and answers. The run page
   opens before the project is checked and copied.
2. **Getting ready is the run's first part.** The run checks the project and makes its own
   copy before its first step. A project without a folder gets its run folder here. While
   it works, the run page shows "Getting ready" where the steps come.
3. **A problem there fails the first part.** The run ends as failed before any step. The
   run page shows "Could not get ready" and the reason, with the same actions as any
   failed run. The start form shows no message for it.
4. **A Device that is offline is the same as before.** Its run gets its copy when the
   Device is back, at the first step that needs it.
5. **A stop waits for the copy.** A stop while the copy is made waits for it, then stops
   the run before its first step.

Consequences:

- A run that cannot start because of its project is a failed run in the list. Before, it
  was a message on the form and nothing else.
- Every start of a schedule, a webhook and the phone works the same way.
- The phone shows such a run as failed, with its reason. It has no "Getting ready" part.

## PD 68. The flow row names a step that gets the same question again, and a Gate that nobody answers

Decided 2026-12-12 by the owner (decision D20 of the performance series). Built 2026-12-12.
The audit behind it is in `docs/research/perf-2026-12.md`.

An opened flow row shows the next change to try. It did not see two kinds of waste. A step
can get the same question in run after run and give the same outcome each time. And a Gate
can wait for hours until its deadline answers, in run after run. Both cost money or time,
and no run fails.

1. **A step that gets the same question again.** For each agent step, Night Shift keeps a
   fingerprint of the prompt that the step got, and its outcome. It compares the steps of
   one node across the runs of the flow in the range of the row. A repeat is a step that
   got a prompt that the node had before, and ended on the same outcome as that time.
2. **The hint shows from 5 repeats that are one third of the steps.** With fewer repeats,
   or a smaller share, the row says nothing. The hint tells the author to put what changes
   into the prompt of the step, and to let a rule skip what did not change. It shows what
   the repeats cost.
3. **Night Shift never uses an earlier outcome again by itself.** The same prompt can need
   another outcome, because an agent reads more than its prompt. The author decides.
4. **A Gate that nobody answers.** Night Shift counts the Gates of one node across the same
   runs. A Gate that its deadline answered counts as not answered. So does a Gate that was
   open when its run ended. The hint shows from 3 such Gates that are half of the Gates of
   the node. An Ask of a Value node does not count.
5. **The hint names what to try.** For a Gate with a deadline: let a rule or a model
   choose, or remove the Gate. To keep it, answer from your phone, or set a longer or a
   shorter deadline. For a Gate without a deadline: give it one, or let a rule or a model
   choose.
6. **Both hints are items of the next change to try.** They have the same shape, the same
   order by weight and the same two actions as each other item. The phone does not show
   the next change to try, so it does not show these.
7. **The fingerprint is not the prompt.** It is a short hash. Night Shift stores it with
   the list facts of the run, and old runs get it at the first start after the update.
   It stays on the computer: no reply to a screen carries it.

Rejected:

- **Use the earlier outcome when the prompt is the same.** In the audit, 18% of the repeats
  ended on another outcome with the same prompt.
- **A node setting "Skip when nothing changed".** The author names the values that decide.
  It waits until authors ask for it.
- **Count only the last 30 runs.** A flow that runs each hour has too few Gates and too few
  repeats in 30 runs. These two hints read each run of the range.

Consequences:

- The hint "Give a Gate a deadline, or remove it" for runs that ended while a Gate waited
  is gone. The new Gate hint counts those runs, and the Gates that a deadline answered.
- When the row shows that nobody answers a Gate, it does not also show the hint to give
  that Gate a deadline because runs waited for you.
- A Gate inside a loop or a subflow counts. The other Gate hints still read only the steps
  outside loops.
- A test run does not count.

## PD 70. A step that stops without a result gets one more turn in the same session

Decided 2026-12-12 by the owner (decision D19 of the performance series). Built 2026-12-12.
The audit behind it is in `docs/research/perf-2026-12.md`.

An agent step can stop without a result when its work is done, or almost done. Night Shift
cannot read its report, the agent goes silent, or the agent makes the same call again and
again. The step failed, and often the run failed with it. The session still held the
work. A person who continued such a step by hand got the result in a few minutes.

1. **Three stops get one more turn.**
   - Night Shift cannot use the report of the step. The step has no report and its node
     needs one, the report cannot be read, its outcome is not an outcome of the node, or
     its data does not match the output schema.
   - The agent does nothing for the Idle limit of the step.
   - The agent makes the same call with the same input 3 times in a row.
2. **The turn continues the same session.** The agent keeps what it read and did. For a
   silent agent and for a repeated call, Night Shift ends the agent first, the same way a
   stop ends it. Then it continues the session.
3. **Night Shift writes the message of that turn.** For a report:
   "Night Shift could not use your report. (What is wrong.) Send your report again."
   For a silent agent and for a repeated call:
   "You stopped without a result. Continue, and end with your report. If something blocks
   you, send no report and say what blocks you."
   After a silent agent or a repeated call, the second turn counts only when it ends with
   a report. Without a report, the step fails as the first stop does. Its reason adds "It
   got one more turn and gave no report." and what the agent said. This holds also for a
   node that needs no report: a step that stopped never passes without a report.
4. **One more turn each time a step runs, not one for each kind of stop.** A second stop of
   any kind ends the step as before: the same outcome, the same reason and the same
   warning. A step that runs again later gets one more turn again. That is a step that a
   person continues, and a step that continues after a wait.
5. **Some stops get no second turn.** A stop by a person. The time budget of the step. The
   Turns limit. The Budget of the run. A usage limit, a network failure and a failure of
   the agent keep their own rules.
6. **The second turn counts for the step.** The cost of the step is the cost of both
   turns. The time budget of the step runs over both turns. The second turn can spend
   only what the Budget of the run has left.
7. **The run page shows both turns.** The second turn is a second session of the step, and
   the message of Night Shift is its prompt. A step that gets its result in the second
   turn has no warning.
8. **A report that Night Shift asked for again does not replace the answer.** The output
   of the step stays the last message of the first turn. The outcome, the summary and the
   data come from the new report.
9. **Only on Claude Code, for now.** There a continue keeps the session, or it fails. On
   the other agents a continue is not sure to keep the session. An agent that cannot open
   its session again can start a new one without a word, and then the message of Night
   Shift would be its whole task. Those agents keep the behaviour from before.
10. **A session that cannot continue ends the step as before.** Night Shift does not start
    the step from its beginning.
11. **A node with an output schema that is not valid gets no second turn for its data.**
    The agent cannot repair the schema.

Rejected:

- **A second turn only for the report.** It is the smallest change, and it keeps half of
  the lost work of the audit.
- **One more turn for each kind of stop.** A step could then take three more turns, and a
  step that is stuck would cost three times as much before it fails.
- **Start the step again when the session cannot continue.** A whole step costs much more
  than one turn, and it runs in a copy of the project that the first try already changed.
- **Use the report that came before a silent stop.** It would be a new rule for a result,
  not one more turn. The step asks again, and the agent answers from the same session.

Consequences:

- The output of a step can be older than its data. After a report that Night Shift asked
  for again, `output` is the text of the first turn, and the summary and the data are from
  the second turn. A later step that reads the output gets the first text, also when the
  agent did the work again.
- A step that went silent now fails after 2 times its Idle limit, not after 1 time.
- A step that repeats a call can make 3 more calls before it fails.
- A step that Night Shift finds idle after a restart ends as before, with no second turn.
- A run that failed on one of these stops in the past now mostly goes on. In the audit
  that was 4 runs in 30 nights.

## PD 71. A run starts again with the newest flow, and keeps the finished steps that did not change

Decided 2026-12-12 by the owner (decision D21 of the performance series). Built 2026-12-12,
as the small version that is always right. The rule for steps that work in the files of the
project became stricter on the same day (decision 8). The audit behind it is in
`docs/research/perf-2026-12.md`.

A run fails at step 5. The author fixes step 5 in the flow. A resume does not help, because
a run walks its own copy of the flow. So the author starts a new run, and pays for steps 1
to 4 again and waits for them. In 30 nights this occurred in 12 runs, and in 7 of them the
flow had changed.

1. **The action is "Start again with the newest flow".** It shows on the page of a run of
   a saved flow that failed, was stopped or was interrupted, on the computer that walks the
   run. One line below the button says how many steps the new run keeps and where it goes
   on. It does not show on a finished run, a test run or a Quick Run. A finished run has no
   step to do again: start a new run.
2. **It is a new run.** It has a new id, the newest flow, the inputs of the run before, and
   the person who started it. The run before stays as it ended. Each person who may start a
   run may start one again (`run: ["start"]`).
3. **The new run keeps an unbroken chain from the first node.** The chain ends at the first
   node that changed, did not finish or cannot be told. That node runs, and each step after
   it runs. In doubt a step runs: a wrong result is worse than a step that costs again.
4. **A step is kept only when all of this holds.**
   - Its node is equal in the flow of the run before and in the newest flow, in each field
     but its place on the canvas.
   - Each step before it on the chain is kept, so it read the same values.
   - The node ran one time at the top level of the run, and ended well: on an outcome
     that the node still has and on which a flow can end as finished (`endsFlow`). A step
     that ended on `fail` (a Tool, a Web request, a Value, a Convert, the ladder of a
     Decision) or on `timeout` (a Wait) runs again, also when an edge leaves it on that
     outcome. So does a step that was stopped, was interrupted, ended in an error or did
     not end.
   - The edge that the run took from it is the only edge for that outcome, and it is equal
     in both flows.
   - The node reads no value of the run itself (`{{run.branch}}`, `{{run.worktree}}`,
     `{{run.due_at}}`). The name of the flow is the exception.
   - Its output is at most 1 MiB, and the kept outputs are at most 4 MiB together.
5. **Some changes keep nothing.** The first node of the flow, the declared variables, or
   the inputs as the newest flow reads them are not the same. Or the flow has a Kept
   variable: its value at the start can be another one now.
6. **Some nodes always run.** An End, a Join, a Lease and a Service run, as in a test run.
   A Subflow and an Each run again: the chain ends at the first one. A node that ran more
   than one time (a loop) ends the chain. A node that fans out is kept, and each branch
   after it runs.
7. **A Gate keeps the answer that a person gave.** In an unbroken chain the person saw the
   same question. A Gate that its deadline answered asks again. So does a Gate whose answer
   had a file, because the new run does not have that file.
8. **A step that works in the files of the project always runs again.** A kept step must
   never leave the copy of the project in another state than a real run of it. Night Shift
   cannot tell that for a step that works in the copy. Its records hold the files that git
   sees, not a file that git ignores: an installed package, build output, a cache. So the
   chain ends at the first of these, and each step after it runs:
   - An Agent node, in each permission mode. No mode is a guarantee. Claude Code in `plan`
     still runs shell commands that the settings of the person allow, and its hooks. Codex
     and Grok Build in `plan` or `default` keep writes out with their own sandbox, and Night
     Shift cannot check that it is on. An ACP agent and OpenCode ask, and what an ask does
     is the choice of the agent. The tools of a connection run outside each of them.
   - A Command node, a Wait for a command, a Service.
   The steps that can be kept are the ones that never get the copy: a Gate, a Decision (by
   a person, a rule or a model), a Value, a Convert, a Since last run, a Tool, a Web
   request, and a Wait for a time, a Signal or a URL. The new run starts from the branch
   that the run before started from.
9. **A kept step stands in for the first visit of its node only.** A loop back to the node,
   or "Run again from here", runs the node.
10. **The run page shows what was kept.** A kept step has the mark "Kept step" and the line
    "Kept from the run of <time>", with a link to the step it came from. The new run has
    the mark "Started again from the run of <time>". A kept step has no session, no
    transcript and no cost: the spend of the new run counts only what it ran.

The format:

- `RunStarted.kept` is `{ runId, endedAt, steps }`. `steps` holds, for each kept node, the
  step it came from (`runId`, `stepId`, `endedAt`) and its `outcome` and `outputs`. A kept
  step of a kept step names the first step. A run that started again and keeps no step has
  an empty `steps`.
- `StepStarted.kept: true` marks a step that stood in. It names the Run's Device and no
  Rung, as a Pinned output does.
- `RunSummary.keptFrom` and `StepSummary.keptFrom` carry both to a screen.
- The API has `runs.startAgain` and `runs.againPreview`. Both take a `runId`.

Rejected:

- **Give the new run the files that the kept steps changed.** No record holds the commit
  that the copy of the run was on after a step, and the copy also holds what the failed
  step changed. Files that git ignores are in no record. A new call of a Device must make a
  copy from a commit and a tree, and each step must record its commit. See "Left for later"
  in the research record.
- **Keep a step that changed no file that git sees.** The first version did this, with the
  trees that each step records. A step that only wrote a file that git ignores was kept, and
  the new run did not have that file. In doubt a step runs.
- **Keep an Agent node in `plan` mode.** See decision 8: no driver gives a guarantee that
  Night Shift can check.
- **Start on the branch of the run before.** That branch also has the commits of the step
  that failed, and not the changes that no step committed.
- **A test run with pins made for the person.** A test run keeps nothing that lasts and
  does not count in the numbers of the flow. This run is a real run.
- **Offer it on a finished run.** Each step finished, so "start again" is a new run.

Consequences:

- A flow that starts with an Agent or a Command node keeps no step. The action then gives
  a new run with the same inputs in one click, and the line says why. A flow keeps its
  first Gates, Decisions, Waits, Tool steps and Web requests: the answers of a person, the
  time of a Wait, and the calls to other services.
- A kept step did its work outside Night Shift one time only: a message that it sent is
  not sent again.
- A profile or a setting that changed outside the flow does not make a step run again.
  Night Shift compares the flow.
- An artifact that a kept step saved stays on the page of the run before.
- A run that kept a step is no usual run of its flow (`isUsualRun`). It is not in the usual
  run of the Spend page, the forecast, the usual energy, the rows of "Since your change",
  and the rate and the cost of a flow row. It gives a flow no level and no signal for cost
  or length. It does count where the fact is its own: its cost in the spend, its failure or
  its finish in the failing signal, each time a person stepped in, its report, its place in
  the last runs of the flow, and the learnings from the steps that ran.
- The run before stays as it ended, and a person can still resume it. Its page says "A newer
  run started again from this run." with a link to the newest one, when that run is among
  the newest 30 runs of the project. Open: ask before a resume of a run that has a newer
  run, and do not resume such a run by itself after a restart. Until then two runs can do
  the same work, each in its own copy.
- A kept result has no age limit. A Web request, a Tool, a Wait for a URL and a Decision by
  a model are kept from a run of any age, and the page shows from which run. The world can
  have changed since.
- A secret, a connection or a profile that changed is not in the node. The node is equal,
  so its old result is kept. To run such a step again, use "Run again from here" on it in
  the new run, or start a new run.
- The new run does not take the stop time of the run before, and Night Shift chooses its
  Device as for each new run.
- On a run that another Device walks, the action does not show. "Run again from here" has
  the same limit.
- The phone shows the mark "Kept step". It does not have the action.
- An older Host, Device or phone build does not read the new fields. It shows a kept step
  as a step that ended at once.

## PD 72. How predictable a flow is comes from the runs that did work

Decided 2026-12-17 by the owner, from the Spend page. Built 2026-12-17.

Many flows start with a quick check, and most runs end there with nothing to do. These runs
took seconds, while a run that did work took minutes. In one group, a usual run was a check,
and every run that did work looked like an outlier.

1. **The flow says which runs had nothing to do.** A run that ends on an End node with
   "nothing to do" had nothing to do. Every other finished run did work. Night Shift does not
   guess from the time or the cost.
2. **Only runs that did work count in the score.** Steady, Varies and Hard to predict, the
   usual cost, the usual time and the usual tokens and energy come from them. A costly run is
   costly next to them. The same holds for the flow row: its strips, its usual length and the
   signals for cost and length.
3. **Runs with nothing to do count on their own.** The hover of the score says how many runs
   found nothing to do, and how long they took. They still count in what a flow spent, its
   energy, its run time and its number of runs. Two or more of them that cost money are a way
   to save, as before.
4. **No run that did work: no score.** The row says "Found nothing to do".
5. **A quick check must end with "nothing to do".** A flow that ends its check with "done"
   mixes the two groups again. Open: a hint in the editor or from the Learner for such a flow.

## PD 73. The flow sidebar answers three questions, each with handles

Decided 2026-12-18 by the owner, from the pen boards "Flow sidebar · what to show about
runs", "Three questions · in depth" and "Three questions · with handles". Built
2026-12-18.

The sidebar next to the Map showed totals of the runs, and "Worth a look" at the end. A
person read numbers, but did not learn what to change. "Needs you" sat far down, yet it
was the biggest cost of some flows.

1. **Three questions, each with a plain answer.** "Does it work?", "What does it cost?" and
   "When does it need you?" Each answer comes from the numbers by rule, not from a model.
   The same numbers always give the same sentence, so a change stands out.
2. **Evidence under each answer.** How runs end and where failed runs stop. Cost and
   ≈ energy per run, starts by hour with the cleaner hours in green, and where the money
   goes. The time a run waits for you, and a row per Gate with your answers. The spend
   per station leaves the Map and goes under "Where the money goes".
3. **A handle under its evidence.** A handle is one change to the flow. The first one
   shows, the others fold under "more changes to try". The handles are the next moves of
   the flow (`dashboard.changes`), a time limit for a step that has none, and a wait for a
   cleaner hour for scheduled starts that mostly miss them.
4. **The last change gets a verdict.** "Your last change" sits at the top: better, about
   the same, worse, or too few runs. A change that made the flow worse also leads the
   answer to "Does it work?".
5. **Night Shift does not use a handle on its own.** A change to the flow stays the
   person's choice.

Not built yet: a trial on 5 runs for a new profile or a rule, Undo from the verdict, and
"Not now" on a handle.
