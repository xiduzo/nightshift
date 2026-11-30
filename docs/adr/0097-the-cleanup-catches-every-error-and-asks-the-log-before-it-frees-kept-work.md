# 97. The cleanup catches every error and asks the log before it frees kept work

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The scheduled cleanup sweeps the run copies and then the run folders (ADR 28). It runs on a
timer: one sweep a short while after the engine is ready, then one every 6 hours. Under
`bun --hot` one unhandled error stops every timer of the process. A sweep runs git for every
run, so its length depends on the load of the computer.

The kept work of a run expires. The cleanup finds kept work by its refs in the repository. A
merge or a move can take a run out of the list of runs of its project.

## Decision

1. **The cleanup timer catches and logs every error of a sweep.** No error leaves the timer.
   So a sweep that fails does not keep the next one from its work.
2. **Sweeps never overlap, and `swept` is told when a round ends.** A caller cannot know the
   length of a sweep in advance.
3. **Expiry also asks about a run that the runs of the project do not list.** A merge or a
   move can have moved it, and its log can still have it open. The cleanup asks `keeps(runId)`
   before it deletes a ref.
4. **Only a run that is due is asked.** The log is read for a run only when its kept work
   would expire by its times.

## Consequences

- An error that leaves the timer under `bun --hot` stops the scheduler and every other timer
  of the daemon.
- A cleanup that trusts only the list of runs of the project can free the work of an open run.
- Decision 1 stays while a development daemon runs under `bun --hot`.

## Where

- `packages/engine/src/runs/cleanup/adapters/in/cleanup-timer.ts`
- `packages/engine/src/runs/cleanup/application/sweep-run-copies.ts`
