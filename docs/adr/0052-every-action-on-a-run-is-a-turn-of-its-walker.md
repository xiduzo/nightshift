# 52. Every action on a run is a Turn of its Walker

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Every run is one LangGraph thread. The thread id is the run id. One Device walks a run: its
Walker. Other Devices show the run and let a person act on it. A run can also move to another
Device (ADR 17).

Many callers act on a run. They are a start, an answer to a Gate, a wake, a resume, a restart of
a step and a run again. A stop and the end of a step past its time act on it too. Two of them at
once can start two drives for one run, or pass a full run cap together. Two writers of the events
of one run leave a log that no reader can trust.

`bun --hot` makes a new engine in the same process. Without a handover, the old drives run on
beside the runs that the new engine resumes. Their timers and their late writes then end steps
that are not theirs.

## Decision

1. **The Walker is the only writer of the events of its run.** An action on a run that another
   Device walks travels to its Walker as a Command through the Host (`Relay.command`). The
   Walker applies it.
2. **The runner has one entry: `take(runId, intent)`.** Every action on a run that this computer
   walks is a Turn. `hold(runId, fn)` is a Turn that drives nothing: a stop after the step, or a
   move. The caller says what it wants. The runner knows the order: the queue, the run cap, the
   slot, `RunResumed` or `WaitEnded`, then the drive.
3. **How a drive ends.** A drive that parks at a `wait` schedules the wake timer. A drive that
   parks at a `gate` needs nothing, because the Gate node logged `GateOpened`. `parked` appends
   `RunEnded` with its status and reason. A stream that ends with `state.ended` appends
   `RunEnded finished`. A stream that throws appends `RunEnded failed` with
   `The engine failed: …`.
4. **A stop waits for nothing.** It closes the fence of the drive and ends the open work of the
   run itself. A step past the time limits in the log ends the same way, from the sweep of the
   runner.
5. **A rule that reads the log runs inside the Turn of the run, as its `check`.** No other Turn
   comes between the rule and the action. The rules for an answer to a Gate are the example.
   Each rule reads the shape of the run that it needs. The fold of the run log fits.
6. **A prompt that no session takes is refused for a person.** The run stays as it was, and the
   person still has their text. The same prompt is not refused when it came as a Command.
   Nobody reads the refusal of a Command, so the run continues. The door of the actor
   (`command`) decides which.
7. **The arrival of a moved run ends with `WalkerArrived`, in a Turn of an arrival.** No answer,
   wake or resume comes in between. Until `WalkerArrived` is in the log, the run still arrives.
   A take-over that fails, or that a restart cuts short, is done again. So every step of a
   take-over must be safe to repeat. A take-over of a run that already arrived does nothing.
8. **The invariants I1 to I12.** Each has a test in `runner.test.ts`.
   - I1: One Turn at a time for each run. `take` and `hold` share one first-in-first-out queue
     for each run id. Every change to the slot, the drive and the open work of a run happens in a
     Turn. The one writer outside a Turn is the drive, through its fence. When the drive ends, it
     frees its slot only while the slot is still its own.
   - I2: The check of the run cap and the reservation are one synchronous step. Two Turns cannot
     both pass a full cap.
   - I3: A "starting" slot lives only inside the Turn that reserved it. Every other Turn of the
     run waits behind it. Only `isActive` and the cap count see it.
   - I4: A drive begins only inside a Turn that holds a "starting" slot of its run, and takes
     the slot over.
   - I5: `RunResumed` and `WaitEnded` are appended in the Turn, after the slot is reserved and
     before the drive begins. A full cap never leaves one of them without a drive.
   - I6: A Turn that takes a running drive closes its fence and waits for its writes in flight
     before it reads the log again. A restart keeps the slot for the drive that continues the
     run.
   - I7: After `release()`, `take` and `hold` reject, and queued Turns that have not begun
     reject. The cap queue, the sweep and the wake timers stop, and the fence of every drive
     closes. A Turn in flight may finish, but it begins no drive.
   - I8: A Turn waits on no harness and no timer. The one wait is that of an answer: until the
     Gate closed, or no drive holds the run.
   - I9: A Turn reads the row of the run and refuses a run that another Device walks now, with
     the refusal `walked-elsewhere`. The actions of a person ask the same rule before they
     queue. The read in the Turn is for a move that came between.
   - I10: One cap queue, first in first out, one entry for each run. A freed slot runs every
     queued retry once. Each retry is a new Turn that checks again.
   - I11: No Turn waits for a Turn of its own run, because that is a deadlock. A `take` or a
     `hold` of a run from inside a Turn of that run throws.
   - I12: A Turn of a run that moved here and has not arrived is refused with `arriving`. The
     run has no `WalkerArrived` yet and no checkpoint here. Only its take-over holds it. The
     overdue check and the prune leave it. Its test, `move.test.ts`, moves a run between two
     computers.
9. **`release()` lets go of every drive and writes nothing.** It is for the handover to a new
   engine in the same process, under `bun --hot`. The fence of
   each drive closes, so its late writes are dropped. Its harness is aborted, and its writes in
   flight settle. `release` waits for the Turns in flight up to `RELEASE_WAIT_MS` (5 s). So a
   start in flight has written what it writes before the recovery of the next engine reads the
   log. That recovery ends the open work `interrupted`, as after a restart.

## Consequences

- A Device that is not the Walker never appends an event of that run. It sends a Command.
- A new action on a run is a new intent of `take`. It is never a second door to the drive.
- A new rule for an answer that reads the log goes in the Turn, not in the caller. Outside the
  Turn, it can act on a state that another Turn changed.
- A new step in `arriveRun` that is not safe to repeat can damage a run after a restart.
- A change that breaks an invariant turns its test in `runner.test.ts` red. A new invariant gets
  a test there.
- After a `bun --hot` reload, a step that ran ends `interrupted`. A person resumes the run.

## Where

- `packages/engine/src/graph/runner/runner.ts`
- `packages/engine/src/graph/runner/runner.test.ts`
- `packages/engine/src/graph/runner/run-slots.ts`
- `packages/engine/src/graph/runner/drive.ts`
- `packages/engine/src/graph/runner/turns.ts`
- `packages/engine/src/gates/domain/answer.ts`
- `packages/engine/src/runs/walk/adapters/out/relay-walkers.ts`
- `packages/engine/src/runs/walk/application/ports.ts`
- `packages/engine/src/runs/actions/application/resume-run.ts`
- `packages/engine/src/runs/move/application/arrive-run.ts`
