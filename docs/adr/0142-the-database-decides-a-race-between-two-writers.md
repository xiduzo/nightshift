# 142. The database decides a race between two writers

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Two paths in `devices` can write the same rows at the same time.

- At the first start, two starts can run at once. Each finds no row for this
  computer's own Device and adds one.
- The walk of a Host's Space list runs again with each answer of the Host.
  The writes of one walk run beside the writes of another.

## Decision

1. **A unique index on `self` keeps one row.** `ensureSelfDevice` adds the
   row and then reads again. No check in the code decides the race. The
   index does.
2. **The walk of a Host's Space list writes without a transaction.** Every
   write is an upsert. It runs with each answer of the Host, beside the
   walk's own writes.

## Consequences

- The unique index on `self` must stay in the schema. Without it, two first
  starts make two Devices of one computer.
- Every write of the Space walk must stay an upsert. A plain insert or a
  write that depends on an earlier read needs a transaction.

## Where

- `packages/devices/src/devices/registry/application/ensure-self-device.ts`
- `packages/devices/src/links/host-spaces.ts`
