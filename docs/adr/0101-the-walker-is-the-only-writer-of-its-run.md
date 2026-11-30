# 101. The Walker is the only writer of its run

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

One Device walks a run: its Walker. Other Devices show the run and let a person act on it. A
run can also move to another Device (ADR 17). Two writers of the events of one run, or two
actions that meet inside one run, would leave a log that no reader can trust.

## Decision

1. **The Walker is the only writer of the events of its run.** An action on a run that another
   Device walks travels to its Walker as a Command through the Host (`Relay.command`). The
   Walker applies it.
2. **A run has one Turn at a time, first in first out.** A rule that reads the log runs inside
   the Turn, as its `check`. So no other Turn comes between the rule and the action.
3. **A prompt that no session takes is refused for a person.** The run stays as it was, and the
   person still has their text.
4. **The same prompt is not refused when it came as a Command.** Nobody reads the refusal of a
   Command, so the run continues.
5. **The arrival of a moved run ends with `WalkerArrived`, in a Turn of an arrival.** No answer,
   wake or resume comes in between.
6. **Until `WalkerArrived` is in the log, the run still arrives.** A take-over that fails, or
   that a restart cuts short, is done again. So every step of a take-over must be safe to
   repeat. A take-over of a run that already arrived does nothing.

## Consequences

- A Device that is not the Walker never appends an event of that run. It sends a Command.
- A rule that reads the log outside the Turn can act on a state that another Turn changed.
- A new step in `arriveRun` that is not safe to repeat can damage a run after a restart.
- A resume with a prompt behaves in two ways. The door of the actor (`command`) decides which.

## Where

- `packages/engine/src/runs/walk/adapters/out/relay-walkers.ts`
- `packages/engine/src/runs/walk/application/ports.ts`
- `packages/engine/src/runs/actions/application/resume-run.ts`
- `packages/engine/src/runs/move/application/arrive-run.ts`
