# 175. A write goes also when the phone thinks it is offline

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A phone without a network is offline. Its reads wait and do not fail, and
they go when the network is back.

iOS can miss the "back online" event while the app sleeps. The app then stays
offline until it restarts. In that state a paused write kept "Sending…" on the
screen forever and never reached the Host.

## Decision

1. **The phone asks the network state again each time the app comes to the
   front.** It also asks once at start and follows the network events. The
   reason: iOS can miss the "back online" event while the app sleeps.
2. **A write always goes, also when the phone thinks it is offline.** A write
   is an answer or a retry. The reason: the offline state can be wrong. The
   write goes or it fails, and the screen says why.

## Consequences

- Reads still wait while the phone is offline. Only writes ignore that state.
- A write on a phone that is really offline fails at once. The screen must
  show that error.
- A change that lets a write pause while offline brings the endless "Sending…"
  back.

## Where

- `apps/mobile/src/shared/api/query-client.ts`
- `apps/mobile/src/shared/api/query-defaults.ts`
