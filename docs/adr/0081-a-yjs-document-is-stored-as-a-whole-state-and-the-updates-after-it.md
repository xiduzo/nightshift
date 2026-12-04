# 81. A Yjs document is stored as a whole state and the updates after it

Status: accepted. Decided 2026-12-04 in the performance series (lane P12). Decision 9
(a part fold) added on 2026-12-04 in round 2 of the series (lane Q3).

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
3. **A write never replaces a whole state that it did not read.** The first write inserts
   the whole state only when there is no `ydoc` row. When the row is there, the write
   appends its state as an update row. An append that fails, for example because the
   `ydoc` row is gone, writes the whole state in the same way.
4. **An open reads the whole state and its updates in one batch**, and applies them in one
   Yjs transaction. `documentRows().fetch` gives the same document as one update
   (`Y.mergeUpdates`).
5. **The fold works from the stored rows.** When the update rows of a document reach a
   bound (500 rows, or 4 MiB: `COMPACT_AFTER` in `packages/engine/src/documents/ydoc.ts`),
   the write that reached it folds. The fold reads the whole state and the update rows in
   one batch. It writes the new whole state and deletes the rows up to the last row it
   read, in one transaction. That transaction changes nothing when a row it read is gone,
   because another fold took them first.
6. **The new whole state comes from the open document only when that is the same.** The
   open document holds everything stored when the stored whole state is the one it read or
   wrote last (a hash), and every update row is one that it read or appended. Then the fold
   encodes the open document. If not, the fold applies the stored rows to a new `Y.Doc` and
   encodes that. `Y.encodeStateAsUpdate` drops the content of deleted entries.
   `Y.mergeUpdates` keeps it, so it is not used for the fold.
7. **The delete of a `ydoc` row deletes its updates** (`ON DELETE CASCADE`). An update row
   cannot exist without its whole state.
8. **`documentRows().store` replaces the whole state and deletes the updates.** The Host
   uses it for the Device documents it keeps for other Devices.
9. **A fold writes a part when the rows are smaller than the whole state.** The fold of
   decision 5 then keeps the whole state. It appends one row with `folded` set: the Yjs
   update of the open document since the last fold (`Y.encodeStateAsUpdate` with the state
   vector of the whole state and the folded rows). It deletes the other rows up to the last
   row it read, in the same transaction, with the same guard. A part fold needs the same
   condition as decision 6, so a document that does not hold every stored row folds the
   whole state from the stored rows. When the rows, folded rows included, reach the size of
   the whole state, the fold writes the whole state again and deletes every row it read.
   An open applies the whole state and the folded rows first, then the other rows. The
   bounds of decision 5 count only the rows that are not folded. Migration
   `20261204220213_ydoc_update_folded` adds the column. The rows of before are not folded.

## Consequences

- A save writes only its change: about 33 KB for a revision of a flow of 150 nodes,
  instead of the whole history. After 300 saves, a save takes about 13 ms instead of about
  140 ms.
- About once in 120 saves of such a flow, a save also folds the history. A part fold
  encodes and writes only the last 4 MiB: such a save takes about 70 ms at any size of the
  history. A whole fold encodes the whole history: about 190 ms at 12 MB, 340 ms at 30 MB.
  It comes once each time the history doubles, because the part folds before it add up to
  the size of the whole state.
- The content of an entry that is deleted after a part fold stays in that folded row until
  the next whole fold. The stored rows of a document are at most about twice its whole
  state.
- Two openers of one document in one process, or two processes, lose no update. Each
  appends its own rows, and a fold takes only the rows it read. When another opener wrote
  rows, the fold works from the stored rows, and that takes about 350 ms for a history of
  12 MB.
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

- The fold from the stored rows is too slow for a document that more than one opener
  writes often.
- A document gets updates that are larger than the bound.
- A document deletes much of its content, so that its folded rows keep a lot of deleted
  content between two whole folds.

## Where

- `packages/engine/src/documents/ydoc.ts`
- `packages/db/src/schema/device-config.ts`
