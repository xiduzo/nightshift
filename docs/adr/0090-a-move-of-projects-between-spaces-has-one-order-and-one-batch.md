# 90. A move of Projects between Spaces has one order and one batch

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Projects move from one Space to others: for Devices, a merge, a split and the move of a
person. The rows of a Project, its schedules, its documents and its knowledge all follow. A
move can stop halfway. Schedules can fire and runs can start while it works. The exchange
cursor counts the events of a Walker for each Space, and `walkerSeq` is unique for a Walker.

## Decision

1. **A move runs in a fixed order.**
   1. Hold the schedules and the starts in the Space the Projects leave.
   2. Plan, under the hold.
   3. Change the schedules of the moved Projects, before any row moves.
   4. Commit one batch with every row.
   5. Read the moved runs again in the run log and the landed feed.
   6. Move the Space documents, then the knowledge.
2. **The schedules change before any row moves.** A move that stops there goes on from its last
   state, and a schedule changes once.
3. **One batch holds every row.** It holds the rows of the moved Projects, the rows of the
   packages above the engine and the rows of the caller. Every row lands in its new Space, or
   none does.
4. **A failure of step 6 is logged, and the move is done.**
5. **The `space_id` column takes no null, and that is the guard.** When every Project of a
   Space must move, the batch sets `space_id` to null for any row that is left. Such a row
   fails the batch, so nothing moves.
6. **The moved events of this computer take the numbers after its latest one.** So they reach
   the Host of the Space they move into. A lower number would stay below the cursor.
7. **The new numbers come in two steps.** First each moved event gets its place among the
   moved events, below zero, so no number meets one in use. Then it gets the number after the
   latest event that stays.
8. **The move of a person takes the hold of the target Space only around the batch.** Two moves
   across each other then wait for the holds of neither.

## Consequences

- A new kind of row that belongs to a Project must join the batch, or it stays behind.
- A change that makes `space_id` nullable removes the guard of decision 5.
- A direct renumber in one step can break the unique key in the middle of the batch.
- A hold of the target Space around the whole move can deadlock two moves across each other.

## Where

- `packages/engine/src/space-move/application/move-projects.ts`
- `packages/engine/src/space-move/application/move-project.ts`
- `packages/engine/src/space-move/domain/move.ts`
- `packages/engine/src/space-move/adapters/out/drizzle-move-batch.ts`
- `packages/engine/src/space-move/adapters/out/drizzle-move-store.ts`
