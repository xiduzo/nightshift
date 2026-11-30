# 204. Rows that travel or must stay have no foreign key

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The database of a daemon is SQLite. One daemon may write to it at a time.
Rows of a Space travel between Replicas by sync, and they do not arrive in
a fixed order. The event log is the record of what happened: one row for
each fact that changed.

The tests of every package need a migrated database. Bun gives each test
file its own modules.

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
4. **The epoch of the daemon lease grows by one on every acquisition.** The
   lease is one row, held by the one daemon that may write to the database.
   So a daemon that lost the lease finds out on its next heartbeat. A null
   `owner` means released.
5. **The test database keeps its migrated text on the process.**
   `migratedDb` runs the migrations once in a process and keeps the result
   as one text on `globalThis`. A module variable would not do: each test
   file has its own modules, so each file would run the migrations again.

## Consequences

- The database does not guard that the Space of a row exists. The code
  that reads must accept a row whose Space is not there yet.
- A `seq` of one database means nothing on another. Code that compares
  events between Replicas uses `(walker_id, walker_seq)`.
- No code may delete or change a row of the event log.
- The lease must never be taken without a new epoch. Without it, two
  daemons can each think that they hold the lease.
- Point 5 can go when Bun shares modules between test files.

## Where

- `packages/db/src/schema/columns.ts`
- `packages/db/src/schema/runs.ts`
- `packages/db/src/schema/daemon.ts`
- `packages/db/src/testing/migrated-db.ts`
