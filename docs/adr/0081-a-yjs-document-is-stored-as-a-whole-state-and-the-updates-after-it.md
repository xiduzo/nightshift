# 81. A Yjs document is stored as a whole state and the updates after it

Status: accepted. Decided 2026-12-04 in the performance series (lane P12).

## Context

Each Yjs document of a Replica (`flows:`, `flows-history:`, `knowledge:`, `space:`,
`device:` and `device-copy:`) was one row of the `ydoc` table. At each update, the
daemon encoded the whole document again and wrote the whole row. A write waited only
while an earlier write of the same document was busy.

So each update cost the size of the document. The history of the flows of a project gets
one revision at each save, and it never gets smaller: Night Shift keeps every revision. After 300
saves of a flow of 150 nodes, the history was 12 MB, and a save took about 140 ms. Each
save wrote about 11 MB to the write-ahead log.

## Decision

1. **The `ydoc` row holds the whole state of a document.** It is the state at the last
   fold. A document has a `ydoc` row from its first write. The rows that were there before
   this change are the first whole states, so no data changes.
2. **Each write after it appends one row to `ydoc_update`.** The row holds the Yjs update
   of the write: `Y.mergeUpdates` of the updates that came while the earlier write was busy.
   The id of the row (`AUTOINCREMENT`) gives the order.
3. **An open reads the whole state and its updates in one batch**, and applies them in one
   Yjs transaction. `documentRows().fetch` gives the same document as one update
   (`Y.mergeUpdates`).
4. **A write folds instead of appending when the updates reach a bound**: 500 rows, or
   4 MiB of updates (`COMPACT_AFTER` in `packages/engine/src/documents/ydoc.ts`). The fold
   writes `Y.encodeStateAsUpdate` of the open document to `ydoc` and deletes the update rows
   up to the last one it applied, in one transaction. An append that fails, for example
   because the `ydoc` row is gone, folds instead. A fold that fails makes the next write a
   fold.
5. **The delete of a `ydoc` row deletes its updates** (`ON DELETE CASCADE`). An update row
   cannot exist without its whole state.
6. **`documentRows().store` replaces the whole state and deletes the updates.** The Host
   uses it for the Device documents it keeps for other Devices.
7. **One process opens a document once.** `SyncedDocuments` keeps that rule. The fold
   trusts that its open document has every update row up to the last one it applied.

## Consequences

- A save writes only its change: about 33 KB for a revision of a flow of 150 nodes,
  instead of the whole history. After 300 saves, a save takes about 13 ms instead of about
  140 ms.
- About once in 120 saves of such a flow, a save also folds the history (about 90 ms).
- A crash between an append and a fold loses nothing. The next open applies the whole
  state and the rows. Yjs ignores an update that it already has, so a row that is also in
  the whole state does not repeat its content.
- The open of a document costs the same. The rows add the bytes of their updates, and the
  whole state has the same content.
- The database keeps up to 4 MiB more for each document between two folds.
  `documentRows().sizes` counts the whole state and its rows, so the measured size of a
  knowledge document grows between folds and drops after one.
- The devices protocol does not change. A Link and the Host exchange Yjs updates, never
  rows. Each Replica stores the documents in its own way.
- The order of the keys of a `Y.Map` after an open can differ from the order before it.
  It differed before this change too. Code must not depend on it.

## When to look at this again

- Two processes must write the same document.
- A document gets updates that are larger than the bound.

## Where

- `packages/engine/src/documents/ydoc.ts`
- `packages/db/src/schema/device-config.ts`
