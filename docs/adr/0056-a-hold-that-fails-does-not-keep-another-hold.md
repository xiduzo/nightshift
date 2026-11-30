# 56. A hold that fails does not keep another hold

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A run can hold several things at once: a lease (ADR 7) and a service (ADR 9). The engine lets
them go when the run ends, and takes them again when the run resumes. One of them can fail. The
Host that keeps the leases can be out of reach.

## Decision

1. **Several kinds of holds act as one, and each part runs, also when another part throws.** A
   lease that cannot be released must not keep a service running. The first error is thrown
   after all parts ran.
2. **A resume takes the holds again in order, each after the last.** A run that cannot take its
   lease back does not start its service either. A part that refuses lets the parts before it go
   again, and the run does not resume.
3. **A Host that cannot be reached is not `busy`.** Nobody knows who holds the lease. The Lease
   step waits for the Host, also past `waitMinutes`. This makes decision 2 of ADR 7 exact.

## Consequences

- The order of the parts in `combineHolds` has a meaning: the lease comes before the service.
- A Lease step can wait longer than `waitMinutes` while the Host is out of reach. The time
  limits of the step still hold.
- A new kind of hold must let go without the help of the other kinds.

## Where

- `packages/engine/src/graph/runner/holds.ts`
- `packages/engine/src/graph/nodes/hold/lease.ts`
