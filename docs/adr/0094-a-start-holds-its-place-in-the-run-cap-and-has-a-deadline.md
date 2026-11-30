# 94. A start holds its place in the run cap and has a deadline

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A computer runs a limited number of runs at once: the run cap. A start plans the run, checks
it, has a Device make the worktree and writes the row. Those steps wait on other work. Two
starts at the same moment could both pass the cap. A start that hangs could keep its place for
good.

One incident shaped the restart of a step. An agent was done, but its session never ended and
ignored the abort.

## Decision

1. **All of a start is the Turn of the start (`turns.take`).** The slot is held before the
   first await. So two starts cannot both pass the run cap. A stop that comes meanwhile waits
   for the walk to begin.
2. **A start has one deadline of 4 minutes (`START_DEADLINE_MS`), from its plan to its row.**
   Each call to a Device has its own, shorter limit. Copying the project takes the longest.
   The deadline catches any other wait.
3. **A start that passes its deadline is refused with `START_TOO_LONG`.** It frees its place in
   the run cap and tells the person. The work sees its signal aborted, so it writes nothing
   after the deadline.
4. **An offline Device makes the worktree when it is back.** Until then the row keeps the base
   the person asked for, and no branch (ADR 1, decision 11).
5. **A restart of a step keeps the slot of the run.** It aborts the old session and fences it.
   The same session continues with the new prompt. When the old session ends much later, it
   writes nothing.

## Consequences

- An await before the slot is held lets two starts pass a run cap of one.
- A step of a start that ignores the deadline signal can write a row for a start that was
  refused.
- The test "a session that hangs after its work restarts in one action" holds decision 5, with
  a run cap of one.

## Where

- `packages/engine/src/runs/start/application/start-run-here.ts`
- `packages/engine/src/runs/start/domain/start-deadline.ts`
- `packages/engine/test/engine/engine.test.ts`
