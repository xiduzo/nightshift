# 144. What must outlive a hot reload is handed to the next runtime

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

In development, `bun --hot` calls `startDevices` again in the same process
after each save. A Device's link, a pairing code and a session outlive that
reload. State that the old runtime keeps in memory does not, unless the
runtime hands it on.

Two saves in a row reload twice. If both starts take over the same runtime,
the one that sets its `release` first is never released. Its Links then pull
from the Host beside the Links of the next runtime, and its engine's copy of
the runs takes the rows first.

## Decision

1. **A handover carries what must outlive the reload.** The runtime before
   lets go first. Then the next runtime takes the parts over and binds them
   to its own engine.
2. **The Devices online now are handed over.** The presence map (Device id
   to the time its link last answered) goes to the next engine's registry.
   A Device that was online before the reload is online after it, and
   nothing is logged.
3. **The pairings in progress are handed over.** They live in memory, so a
   pairing outlives no Host restart. A reload hands the map on, so a Device
   that asked for a code before the reload still joins under its own name.
4. **The Offers in use are handed over.** The sessions under each Offer
   (`slots`) and the calls under each (`calls`) outlive an admission. A
   session that runs on through the reload still counts against the session
   cap of its Offer.
5. **One start at a time.** `startDevices` queues each start behind the one
   before it. The second start waits until the first one ends. A start that
   failed ends its turn too.
6. **What can fail comes first.** `startNow` reads and checks the reach, the
   listen address and the certificate before it takes over. A start that
   fails then leaves the runtime before in place, and it keeps running.

## Consequences

- New in-memory state of a Host or a Device that a link, a code or a session
  depends on must join the handover. Else a save in development loses it.
- A check that can throw must stay before `takeOver` in `startNow`.
- The start queue must stay. Without it, a runtime that is never released
  pulls from the Host beside the new one.
- A full restart of the daemon still loses the pairings in progress. That is
  intended.

## Where

- `packages/devices/src/wire.ts`
- `packages/devices/src/handover.ts`
- `packages/devices/src/devices/host/domain/pending.ts`
- `packages/devices/src/devices/registry/domain/paired-device.ts`
- `packages/devices/src/devices/offers/domain/offer-use.ts`
