# 72. A run hears once that it lost a lease

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A run holds leases, and this computer renews them (ADR 7). Two renewals can run at once: the
one of each minute, and one for a Host whose link comes online. Both can learn that the same
lease is lost.

## Decision

The renewal tells a run of a lost lease once. After the answer of the Host, a renewal counts
a lease as lost only when this computer still holds it. What another renewal told the run of
is no longer held here. The renewal forgets the lease before it tells the run.

## Consequences

- A run does not get two notices of one lost lease, so it does not react twice.
- A renewal that reports every name of the Host's answer, without the check, tells the run
  twice when two renewals overlap.

## Where

- `packages/engine/src/leases/keeper.ts`
