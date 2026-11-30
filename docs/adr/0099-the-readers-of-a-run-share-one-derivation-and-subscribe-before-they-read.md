# 99. The readers of a run share one derivation and subscribe before they read

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Many readers follow one run at the same time: the run list, each watcher of the run, the run
page and the reader of each open step. Each of them asks again on each change of the run. A
reader that folds the log by itself does the same work as every other reader. A reader that
reads first and subscribes second can miss a change in between.

The steps of a run write their transcript entries in turns. The Call step of a For Each and
its body steps do so. A crash can cut a line short. An archive can be slow.

## Decision

1. **Every read of the derived state of a run goes through `derive` of the run log.** The run
   list, each watcher and the run page share one derivation for each append.
2. **The step stamps follow the same rule.** The run log derives them once for each append,
   for the readers of all open steps.
3. **A watched run keeps its log in memory while it is open.** Each change then derives from
   memory, not from a read of every event.
4. **A reader copies the derived steps before it changes them.** The steps that the run log
   keeps are shared between readers.
5. **A reader subscribes to the bus before its first read of the log.** The watch of a run and
   the transcript of a run both do so. No change of a step is missed.
6. **A watch ends when its engine is disposed.** A disposed engine publishes nothing more on
   its bus. The watcher then reconnects to the next engine.
7. **The last activity of a run is one SQL expression with the rule of `RunState.lastAt`.** It
   is the time of the latest event that is not feedback (`Scored`), else the start of the run.
   So the order of a list agrees with the `lastActivityAt` of its summaries. The index on the
   run of an event reads the latest row first: one row for each run.
8. **The transcript of a run goes out in `seq` order, each entry once.** An entry that comes
   before a lower seq of another step waits. It waits until the lower seq comes, until no
   followed step could still bring it, or for `holdMs` (default 5 seconds).
9. **The hold clock starts once the steps that had ended at the start are read.** A slow
   archive then does not cut the replay short. Ended steps are read at most 4 at a time.
10. **An entry that comes after its hold ran out is dropped in this read only.** A new read
    shows it. This happens only when the copy of a step walked elsewhere is more than `holdMs`
    late.

## Consequences

- A reader that changes the derived steps in place changes them for every other reader.
- A read that goes around `derive` costs one fold of the log for each reader and each append.
- A change of `RunState.lastAt` needs the same change in the SQL, or lists sort wrongly.
- A watch that outlives its engine stays silent for good.
- A transcript can miss a late entry of a step walked elsewhere until the next read.

## Where

- `packages/engine/src/runs/views/adapters/out/drizzle-run-views.ts`
- `packages/engine/src/runs/views/adapters/out/run-watch.ts`
- `packages/engine/src/runs/views/adapters/out/run-transcript.ts`
- `packages/engine/src/space.ts`
- `packages/engine/src/wire-peers.ts`
