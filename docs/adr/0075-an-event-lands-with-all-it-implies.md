# 75. An event lands with all it implies

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

An event has a count in the order of its Walker (`walker_seq`). Some events imply rows: a
step row, a session row, a kept value. The same events also arrive from other Walkers through
the exchange. A Command can come to a Walker more than once. A watcher of a run reads the
transcript from disk and then follows the bus.

## Decision

1. **The Walker's count is taken in the statement that inserts the event.** Two appends
   cannot get one number. The event's Space is read in the same statement: its run's, or for
   a fact of no run its project's (`payload.projectId`).
2. **The rows an event implies are written in the batch of its append.** These are the step
   row of `StepStarted`, the session row of `SessionStarted`, the harness id of
   `HarnessSessionAssigned`, and the kept values and the memory that a `StepEnded` names. A
   row and the event that names it land together or not at all.
3. **The step runner appends the event and never touches the rows.** The rows of another
   Walker's events come the same way, with the batch of the exchange. A row that is there
   already stays. The engine appends through its run log, never through `append.ts` directly.
4. **A Command stamps its id on the first event it writes to its run** (`commandId`). The log
   says which Commands this Replica applied, also after a restart. A Command that comes again
   is not applied twice.
5. **The id reaches the event through the call chain** (`asCommand`), not through the
   arguments of each action. The events of an answer, a signal, a stop and a move are written
   deep in the runner. A write of another run, or of a drive that the Command did not start,
   gets nothing. A Command that writes nothing leaves no trace, and applying it again writes
   nothing again.
6. **Each transcript entry is one synchronous write.** An entry is on disk before the engine
   publishes it on the bus. `watchRun` relies on that to replay from disk without gaps.
7. **A follower subscribes before it reads the file.** Since an entry is on disk before it is
   published, every entry is then on disk or in the follower's queue.

## Consequences

- A count read in one statement and written in another lets two events share a number.
- Code that writes a step row or a session row outside the append can leave a row without
  its event.
- An asynchronous or buffered transcript write lets a follower miss an entry.
- A follower that reads first and subscribes after can miss the entries between the two.
- A new action of a Command needs no id argument. It must run inside `asCommand`.

## Where

- `packages/engine/src/log/run-log/append.ts`
- `packages/engine/src/log/run-log/event-rows.ts`
- `packages/engine/src/log/run-log/command-stamp.ts`
- `packages/engine/src/log/transcript/transcripts.ts`
- `packages/engine/src/log/transcript/follow.ts`
