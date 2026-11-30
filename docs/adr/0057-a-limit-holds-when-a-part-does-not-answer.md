# 57. A limit holds when a part does not answer

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A run has limits: the time budget of a step, its idle limit, the stop time of the run, the
deadline of a Gate and the length of a Wait. Timers in the process that runs the step hold
them. That is the fast path. A process whose timers stop firing, or that dies, takes the timers
along.

Other parts can also hold a limit back. A harness or a decider can ignore its abort signal. A
compiled thread can stay in memory for days, while a run is at a Gate or asleep. `setTimeout`
cannot wait longer than 2^31 - 1 ms. The MCP SDK ends a request after its own timeout of a
minute.

## Decision

1. **The log keeps the limits of a step (`StepBudget`).** The runner can check a running step
   against them at any time (`findOverdue`). The periodic sweep of the daemon does that, and so
   does startup recovery for a step that a dead daemon left open.
2. **The idle clock reads the last entry of the transcript of the step.** Every harness event
   resets the idle timer and is a transcript entry with its time. That file is on disk already
   and survives a restart. A log event for each activity would add one database write for each
   harness event, for this check alone.
3. **The read of a harness stream waits for the cleanup of the stream, up to `graceMs` after an
   abort.** At cleanup, the Device removes the knowledge view of the step and publishes what the
   step wrote. The step ends after that. A harness that does not end in `graceMs` is abandoned,
   and so is its cleanup. A stuck harness cannot hold a stop.
4. **A decider is awaited at most `STOP_GRACE_MS` (5 s) after an abort.** Then the call settles
   with `late()`. A decider that ignores its signal cannot hold the run. The Decision chooser
   and the Value producer share this.
5. **The policy of a run is resolved at each use, as `settings()` is.** A thread that stays
   compiled across a change of the settings plans its waits and checks the step cap with the
   current numbers. That holds in bodies too.
6. **A body reads the stop time of its caller.** `runBody` puts it in `configurable.stopAt` on
   every invoke. So a stop time that a resume cleared at the root reaches a body that resumes
   from its own checkpoint. The root reads its own state. No graph has a stop time while it
   wraps the run up after a `stopped` edge.
7. **A wake timer waits at most 2^31 - 1 ms.** A longer wait checks the clock and waits again.
8. **The abort signal bounds an MCP tool call, not the timeout of the SDK.** The call gives the
   SDK a timeout of 2 147 483 647 ms. The default of a minute is too short for a tool that
   works.

## Consequences

- A harness event must stay a transcript entry with its time. If it does not, the idle clock of
  the sweep is wrong.
- A stop can leave a harness or a decider that still runs. Its late result is dropped.
- A cleanup that takes longer than `graceMs` after an abort does not finish. The knowledge view
  of that step can stay.
- Code that reads the policy once and keeps it breaks decision 5.
- Decision 8 can go when the MCP SDK lets a caller turn its request timeout off.

## Where

- `packages/engine/src/graph/runner/deadlines.ts`
- `packages/engine/src/graph/runner/wake.ts`
- `packages/engine/src/graph/nodes/agent/consume.ts`
- `packages/engine/src/graph/nodes/decide/choosers/model.ts`
- `packages/engine/src/graph/context/context.ts`
- `packages/engine/src/device/tool-call.ts`
