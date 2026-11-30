# 94. Rows that travel or must stay have no foreign key

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The database of a daemon is SQLite. One daemon may write to it at a time.
Rows of a Space travel between Replicas by sync, and they do not arrive in
a fixed order. The event log is the record of what happened: one row for
each fact that changed.

## Decision

1. **`space_id` has no foreign key.** The column holds the id of the Space
   a row belongs to (the tenant id, the id of an organization). The rows of
   a Space may reach a Replica before the Space does.
2. **The event log is append-only and has no foreign keys.** Nothing may
   delete a row there, so no delete of another row may cascade into it.
3. **An event has two orders.** `seq` is the order in which rows landed in
   this database. The read model and the stream cursors use it.
   `(walker_id, walker_seq)` is the identity of the event everywhere: the
   Walker that wrote it and its count of the events it wrote. Sync asks a
   Device for the events of a Walker after a `walker_seq`.

ADR 85
holds the row of the daemon lease.

## Consequences

- The database does not guard that the Space of a row exists. The code
  that reads must accept a row whose Space is not there yet.
- A `seq` of one database means nothing on another. Code that compares
  events between Replicas uses `(walker_id, walker_seq)`.
- No code may delete or change a row of the event log.

## Where

- `packages/db/src/schema/columns.ts`
- `packages/db/src/schema/runs.ts`
