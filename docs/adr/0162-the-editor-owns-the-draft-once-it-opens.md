# 162. The editor owns the draft once it opens

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The flow page loads a flow and gives it to the editor. From then on the person changes a
draft that is not saved yet. The canvas makes a new object of the same flow when a node
"moves" to where it is. A test run carries its pins and skips, and the flow does not
(ADR 27): the browser keeps them for each flow.

## Decision

1. **The flow query never goes stale and does not refetch on window focus.** A refetch must
   not reset the draft.
2. **Undo compares the draft by content, not by identity.** Undo of a change can still act
   while the draft is the flow after that change, or holds the same flow
   (`JSON.stringify`). A new object of the same flow does not end Undo. A real change since
   does: Undo would throw it away.
3. **A mark of a node that the draft lost stays in the browser.** An undo of the removal
   brings the pin or skip back. The next change of a mark drops it. The editor shows only
   the marks of nodes that the draft has.

## Consequences

- A change by another person does not reach an open editor through this query.
- A refetch on focus would replace the draft with the saved flow, and the person loses work.
- A compare by identity ends Undo on each click that moves nothing.
- Marks of removed nodes stay in the browser's storage until the person changes a mark.

## Where

- `apps/web/src/features/flows/flow-page.tsx`
- `apps/web/src/features/flows/assistant/draft-undo.ts`
- `apps/web/src/features/flows/test-run/use-test-marks.ts`
