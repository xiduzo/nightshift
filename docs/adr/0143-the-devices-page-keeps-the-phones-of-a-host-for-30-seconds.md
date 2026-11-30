# 143. The Devices page keeps the phones of a Host for 30 seconds

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The Devices page lists the phones that are signed in on each Host this
computer joined. The list comes from the Host, over the link. The page asks
every few seconds. A phone signs in rarely.

## Decision

This computer keeps the phones of each Host as the Host last said, for
`PHONES_FOR_MS` (30 000 ms). A call within that time gets the kept list. A
list that failed is not kept. When a person signs a phone out on this page,
the kept list goes, and the next call asks the Host again.

## Consequences

- A Host gets one call for its phones each 30 s for each computer with the
  page open, not one every few seconds.
- A phone that signs in can take up to 30 s to show on the page.
- A new action on this page that changes the phones of a Host must drop the
  kept list too.

## Where

- `packages/devices/src/devices/host/adapters/in/devices-page.ts`
