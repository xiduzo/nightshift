# 83. The state of a run is one fold of its log

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The engine appends every fact of a run to the event log. A daemon can die at any moment, and
`bun --hot` can start a new one beside it. Timers of a process do not outlive the process. A
daemon that died can still land a late write. A scheduler ticks later than the cron time, and
anyone may send a webhook.

## Decision

1. **One fold of a run's log gives its state.** Status, reasons, step summaries, edge counts
   and node outputs are never stored anywhere else.
2. **The checkpoint rule.** A fact goes into the log as soon as it happens. A step is closed
   (`StepEnded` with its outcome and outputs) before the walk picks the next node. A daemon
   that dies can always continue from the log.
3. **Transcript chunks never go in the log.** Text deltas, tool calls and command output live
   in the NDJSON transcript files.
4. **The variables a step writes are in its `StepEnded`.** A step never ends without its
   writes, and no write lands without the end.
5. **A step's time budget is in `StepStarted` and `StepReopened`.** It outlives the timers of
   the process that runs the step (`deriveStepClocks`). Each field is set only when the step
   has that limit.
6. **An open Gate is a fact, not a timer.** The step stays open until a person answers or
   stops the run. An open Gate makes the run `waiting`, and it survives a daemon restart.
7. **A wait is a fact, not a timer.** A step waits for a usage limit to reset or for the
   network, or a Wait node waits for what it was told to. The step stays open and the run
   sleeps. A new daemon builds the timer again from the fact.
8. **The fold ignores the late write of a daemon that died.** A `WaitStarted` on a step that
   ended makes nothing sleep, in the fold of the run and in the fold of the step. A
   `WaitStarted` logged again in the same sleep comes from a new daemon: the sleep goes on.
9. **A schedule fires at its cron time.** `at` of the fact is the cron time, not the moment
   of the tick. So no cron time of a schedule fires twice.
10. **A refused webhook is never logged.** Anyone may send one. Only a webhook whose secret
    checked out leaves a fact: `accepted` or `filtered`.

## Consequences

- A table or a field that stores a run's status beside the log breaks point 1.
- A walk that picks the next node before `StepEnded` can run a step twice after a restart.
- A wait or a Gate that lives only in a timer is lost when the daemon restarts.
- A fold that lets a late `WaitStarted` count makes a run that ended look asleep.
- A schedule fact with the tick's time lets one cron time start two runs.
- Logging refused webhooks lets any sender fill the log.

## Where

- `packages/engine/src/log/events/events.ts`
- `packages/engine/src/log/events/step/step-payloads.ts`
- `packages/engine/src/log/events/wait-payloads.ts`
- `packages/engine/src/log/events/space-payloads.ts`
- `packages/engine/src/log/state/fold-run.ts`
- `packages/engine/src/log/state/fold-step.ts`
