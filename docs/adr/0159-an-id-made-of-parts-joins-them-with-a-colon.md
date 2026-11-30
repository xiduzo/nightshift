# 159. An id made of parts joins them with a colon

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The web app makes ids and values from parts: a prefix and an id, a node and an outcome, a
kind and a run. Such a value must never be equal to a plain name, and it must read back into
its parts. Node ids, outcomes and profile names cannot hold a colon.

## Decision

1. **The frame or the folded box of a Section has the canvas id `section:<id>`.** A node id
   has no colon, so the two never meet.
2. **The exit handle of a folded Section is `<node id>:<outcome>`.** Neither part holds a
   colon, so the id reads back.
3. **The profile radio uses `:help` and `:none`** for the profile for help and for no
   profile. A profile name cannot hold a colon.
4. **A chat link is `<kind>:<runId>[:<step>]`.** The step comes last, because it is the only
   part that can hold a colon. The step is all that follows the second colon.

## Consequences

- These formats hold only while node ids, outcomes and profile names refuse a colon. A
  change of one of those rules must change the format that leans on it.
- A new part of a chat link goes before the step.

## Where

- `apps/web/src/features/flows/canvas/layout/layout-graph.ts`
- `apps/web/src/features/flows/canvas/edges/edge-groups.ts`
- `apps/web/src/features/flows/assistant/profile-group.tsx`
- `apps/web/src/features/flows/chat/chat-link.ts`
