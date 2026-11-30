# 79. Run history crosses Replicas in the order it landed, without private paths

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The exchange copies run history between Replicas. A run can move to another Walker ("Move
to …"). A Space that moves to another Replica can take its Person under another id there: a
Device's local owner is the same Person on its Home Host. Some fields of an event name a
place on the disk of the run's Walker: its worktree, its transcripts and its command logs.
`seq` is the order of events on one Replica only.

## Decision

1. **Every event type lists the fields of its payload that name a Person** (`PERSON_FIELDS`).
   When a Space moves, every one of these fields is rewritten, and no other field is. Types
   without a Person are listed too, so a new event type does not compile until it says. A
   field that cannot hold a Person's id (a fixed set of words, a number) does not compile.
2. **Every event type lists the fields that name a path on its Walker's disk**
   (`PATH_FIELDS`), by the same rule of the compiler. These paths are private to the
   Walker's owner. The exchange keeps them with that Person's Replicas
   (`withoutPrivatePaths`). An event of no run (`ProjectAdded`, `CloneAdded`,
   `WorktreeRemoved`) never leaves its Replica, and its paths are listed all the same.
3. **A row without its paths keeps its shape.** A path becomes `""`. A path that is null (a
   step without a command log) stays null, so the row still says whether the step has a log.
4. **History is served in the order its events landed on this Replica.** That order keeps
   each Walker's order per Space. It is also the only order that knows the Walkers of a moved
   run apart: the new Walker wrote nothing before the move landed. A receiver that adds the
   batch in this order stores the run as it happened.
5. **Each Walker's events go in that Walker's order.** A cursor counts in the Walker's order.
   An event that landed here out of that order waits for the next batch, with every later
   event of its Walker.
6. **Kept values and memories are saved only from events that are new here.** The ingest
   takes the writes of kept variables and the memory of Since last run nodes from the new
   `StepEnded` events of a batch. An event this Replica has already is left out. So a kept
   value or a memory that a person reset here stays reset.
7. **A copy stamp counts the openings of a step, not `seq`.** A step opens when it starts,
   and again at each reopen or second start. The stamp is the number of that opening and
   whether it had ended when the copy was taken. The Run Log gives both, the same on every
   Replica that has the run's events. A run that moves keeps its stamps. A reader keeps or
   serves a copy only when its stamp holds (`stampHolds`). Else it reads the step again once
   the right copy lands.
8. **This computer reads a step's transcript under its own data folder** (`transcriptPath`).
   It writes it there, also for a step that another Walker started. The path in the step's
   row names the data folder of the Walker that started the step. Only a file that is at the
   row's path alone, from a run moved before this rule, is read there.

## Consequences

- A new event type must add its lines to `PERSON_FIELDS` and `PATH_FIELDS`. The compiler
  refuses it until then.
- A Person field that is not listed keeps an old id after a Space moves. A path field that is
  not listed leaves its owner's Replicas.
- A path that becomes null when it is taken out changes what the row says about the log.
- History served by time or by `seq` of another Replica can mix the Walkers of a moved run.
- A stamp built on `seq` differs on each Replica, and a moved run would lose its copies.
- The read at the row's path in point 8 can go when no run from before the rule remains.

## Where

- `packages/engine/src/log/events/person-fields.ts`
- `packages/engine/src/log/history/private-paths.ts`
- `packages/engine/src/log/history/history.ts`
- `packages/engine/src/log/history/history-ingest.ts`
- `packages/engine/src/log/state/copy-stamp.ts`
- `packages/engine/src/log/transcript/transcripts.ts`
