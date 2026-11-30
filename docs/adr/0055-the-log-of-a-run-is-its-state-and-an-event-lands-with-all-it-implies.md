# 55. The log of a run is its state, and an event lands with all it implies

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The engine appends every fact of a run to the event log. A daemon can die at any moment, and
`bun --hot` can start a new one beside it. Timers of a process do not outlive the process. A
daemon that died can still land a late write.

An event has a count in the order of its Walker (`walker_seq`). Some events imply rows: a
step row, a session row, a kept value. The same events also arrive from other Walkers through
the exchange. A Command can come to a Walker more than once. A watcher of a run reads the
transcript from disk and then follows the bus.

A kept variable (`keep: "project"`) holds its value between runs. There is one value for each
project, flow and variable name. The walk reads the values when a flow starts (`vars__init`).
Steps in parallel branches, or in two runs, can write the same variable at once.

## Decision

The log:

1. **One fold of a run's log gives its state.** Status, reasons, step summaries, edge counts
   and node outputs are never stored anywhere else.
2. **The checkpoint rule.** A fact goes into the log as soon as it happens. A step is closed
   (`StepEnded` with its outcome and outputs) before the walk picks the next node. A daemon
   that dies can always continue from the log. Else a step can run twice after a restart.
3. **Transcript chunks never go in the log.** Text deltas, tool calls and command output live
   in the NDJSON transcript files.
4. **A step's time budget is in `StepStarted` and `StepReopened`.** It outlives the timers of
   the process that runs the step (`deriveStepClocks`). Each field is set only when the step
   has that limit.
5. **An open Gate is a fact, not a timer.** The step stays open until a person answers or
   stops the run. An open Gate makes the run `waiting`, and it survives a daemon restart.
6. **A wait is a fact, not a timer.** A step waits for a usage limit to reset or for the
   network, or a Wait node waits for what it was told to. The step stays open and the run
   sleeps. A new daemon builds the timer again from the fact.
7. **The fold ignores the late write of a daemon that died.** A `WaitStarted` on a step that
   ended makes nothing sleep, in the fold of the run and in the fold of the step. Else a run
   that ended looks asleep. A `WaitStarted` logged again in the same sleep comes from a new
   daemon: the sleep goes on.

An append:

8. **The Walker's count is taken in the statement that inserts the event.** Two appends
   cannot get one number. The event's Space is read in the same statement: its run's, or for
   a fact of no run its project's (`payload.projectId`).
9. **The rows an event implies are written in the batch of its append.** These are the step row
   of `StepStarted`, the session row of `SessionStarted` and the harness id of
   `HarnessSessionAssigned`. The kept values and the memory that a `StepEnded` names are such
   rows too. A row and the event that names it land together or not at all.
10. **The step runner appends the event and never touches the rows.** The rows of another
    Walker's events come the same way, with the batch of the exchange. A row that is there
    already stays. The engine appends through its run log, never through `append.ts` directly.
11. **A Command stamps its id on the first event it writes to its run** (`commandId`). The log
    says which Commands this Replica applied, also after a restart. A Command that comes again
    is not applied twice.
12. **The id reaches the event through the call chain** (`asCommand`), not through the
    arguments of each action. The events of an answer, a signal, a stop and a move are written
    deep in the runner. A write of another run, or of a drive that the Command did not start,
    gets nothing. A Command that writes nothing leaves no trace, and applying it again writes
    nothing again.
13. **Each transcript entry is one synchronous write.** An entry is on disk before the engine
    publishes it on the bus. `watchRun` relies on that to replay from disk without gaps.
14. **A follower subscribes before it reads the file.** Every entry is then on disk or in the
    follower's queue.

Kept variables:

15. **The variables a step writes are in its `StepEnded`.** A write of a kept variable is saved
    in the batch of that event. A step never ends without its writes, and no write lands
    without the end.
16. **The last step to end wins.** Two steps that write at once each save their value.
17. **A resume reads the log, never the table.** The history of the values of a run stays in
    its events: `VariablesSet` and `StepEnded.variables`.
18. **A person can reset a kept variable.** The next run then starts from `initial` again.

ADR 56 says
how another Replica saves the kept values from the events that the exchange brings.

## Consequences

- A table or a field that stores a run's status beside the log breaks point 1.
- A wait or a Gate that lives only in a timer is lost when the daemon restarts.
- Code that writes a step row, a session row or a kept value outside the append can leave a
  row without its event.
- An asynchronous or buffered transcript write lets a follower miss an entry.
- A new action of a Command needs no id argument. It must run inside `asCommand`.
- A flow that needs each of two parallel writes cannot use one kept variable for both.
- The table of kept values can be built again from the events. The events cannot be built
  from the table.

## Where

- `packages/engine/src/log/events/events.ts`
- `packages/engine/src/log/events/step/step-payloads.ts`
- `packages/engine/src/log/events/wait-payloads.ts`
- `packages/engine/src/log/state/fold-run.ts`
- `packages/engine/src/log/state/fold-step.ts`
- `packages/engine/src/log/run-log/append.ts`
- `packages/engine/src/log/run-log/event-rows.ts`
- `packages/engine/src/log/run-log/command-stamp.ts`
- `packages/engine/src/log/transcript/transcripts.ts`
- `packages/engine/src/log/transcript/follow.ts`
- `packages/engine/src/variables/kept.ts`
