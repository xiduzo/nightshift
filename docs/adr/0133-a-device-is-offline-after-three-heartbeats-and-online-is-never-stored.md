# 133. A Device is offline after three heartbeats, and online is never stored

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A Host answers "is this Device online?" in two places. The registry's sweep
answers it for people. The work hub answers it for placement. Two windows
would let a Device be online for a person and offline for a run.

A Host can also stop while a Device is online. If the Host stored "online",
the log would say that the Device stayed online while the Host was down.

## Decision

1. **One window: 45 s.** A paired Device whose Link says nothing for
   `OFFLINE_AFTER_MS` (45 000 ms) is offline. That is three heartbeats,
   which come every 15 s. The registry's sweep and the work hub use the same
   constant.
2. **Online is derived, never stored.** A Device is online while its link
   answers, and for the window after. `last_seen_at` is the fact.
3. **A Host that starts again starts with every Device offline.** A Device
   whose last word in the log was `DeviceOnline` gets `DeviceOffline`. So
   the log never says that a Device stayed online across a Host that was
   down.
4. **A `bun --hot` reload is no new start.** The registry before the reload
   hands its presence (`DevicePresence`) to the next one.

## Consequences

- A change of the heartbeat interval needs a change of the window, and the
  reverse.
- A new answer to "is it online?" must use `OFFLINE_AFTER_MS`. A second
  number makes the Devices page and placement disagree.
- No column or document may store "online". A reader derives it.

## Where

- `packages/devices/src/contract/presence.ts`
- `packages/devices/src/devices/registry/domain/paired-device.ts`
