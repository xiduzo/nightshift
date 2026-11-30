# 88. A daemon that starts renews its leases at once and resumes only with the scheduler on

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A daemon can stop in the middle of a step. The next daemon recovers that work. The runs held
leases (ADR 7), and the last daemon renewed them up to a minute before it stopped. A lease can
last 2 minutes. A development daemon can run on a copy of the database of a real install.

## Decision

1. **Only a daemon with the scheduler on resumes a run it stopped in the middle of a step.**
   A dev daemon is made with `scheduler: false`. On a copy of the database it never continues
   the runs of the night on real repos.
2. **A fact that throws is a reason not to resume, not a crash.** `resumeBlock` returns the
   reason as text, or null.
3. **The engine tracks the held leases before recovery.** Recovery lets go of the leases of
   the runs that do not continue.
4. **The engine renews those leases at once, after recovery.** A renewal a minute later would
   come after a lease of 2 minutes expired. It comes after recovery so that a run that ended
   interrupted takes back a lease it lost when it continues.
5. **The start does not wait for a Host that answers late.** A Host whose link is not up yet
   gets the renewal when it is (`hostBack`).

## Consequences

- The start order of the engine is fixed: leases tracked, recovery, lease renewal, Space
  documents, remotes, the owner, the resumes.
- A renewal that waits for the first timer tick can lose a lease that a live run still needs.
- A dev daemon with the scheduler on would continue real runs. The check on `schedulerOn` must
  stay first in `resumeBlock`.

## Where

- `packages/engine/src/runs/recovery/domain/resume-block.ts`
- `packages/engine/src/wire.ts`
