# 70. A reconcile keeps an order, and a Host costs one bounded wait

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Knowledge belongs to the Space (ADR 4). A reconcile brings a Device's knowledge folder and the
Space's document in line. A Host keeps the document and the content. A Host can be slow or
not answer. A new Replica starts with an empty document. Yjs keeps a deleted entry for ever.

## Decision

1. **Removals come before writes, never side by side.** A removal also removes the folders it
   leaves empty. A write at the same time may need one of them. A moved file would then wait
   for the next reconcile.
2. **A document that never had an update is not one whose entries were removed.** That is a
   new Replica. The reconcile ignores its saved state, so the folder's files are published
   again and not deleted.
3. **This Device's changes reach the Host before the step ends.** After a reconcile that set
   or deleted entries, the step waits for the Host for a bounded time (`IN_STEP_AFTER_MS`).
   The next step on another Device reads those changes.
4. **The Knowledge page waits for a reconcile for a bounded time** (`pageWaitMs`). The
   reconcile goes on when the wait ends. While a step writes the folder, the page lists the
   document as it is. The count of the waiting notes asks no Host (`WaitingNotes`). So a
   Host that does not answer never holds the page longer than `pageWaitMs`.
5. **A Host that fails once is not asked again in the same read of proposed learnings.** Many
   files do not each wait for it. The notes it could not read are null. With `onlyHere`, the
   Host is not asked at all.
6. **Content that any Replica may still fetch stays.** The daily collection lists every hash
   that the knowledge documents of the Space's Projects name. That includes a removed Project
   and an entry that no reconcile reads. It reads the documents after the archive's list, so
   content kept since then is younger than the grace period.
7. **Night Shift measures the size of each knowledge document** this Replica keeps, for the
   anonymous usage (ADR 11). Because Yjs keeps deleted entries, the size shows the growth.

## Consequences

- Removals and writes in parallel bring back the moved file that waits one reconcile.
- Without point 2, a Device that joins a Space could lose its folder's files.
- A read of the Knowledge page or of the proposed learnings stays bounded with a dead Host.
  New code on those reads must not add a second call to the Host.
- The collection must keep its read order. Documents read before the archive's list could
  drop content that was just kept.
- The measurement can go when the documents no longer grow with deleted entries.

## Where

- `packages/engine/src/knowledge/sync/application/reconcile-folder.ts`
- `packages/engine/src/knowledge/files/application/list-knowledge-files.ts`
- `packages/engine/src/knowledge/learnings/domain/proposed.ts`
- `packages/engine/src/knowledge/sync/application/collect-unlisted-content.ts`
- `packages/engine/src/knowledge/sync/application/measure-knowledge-documents.ts`
