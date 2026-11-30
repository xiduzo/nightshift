# 207. The client reads again what no stream item announces

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The web app and the phone keep what they read in one query cache. A stream
of items from the Host tells the live cache what changed, and the live
cache reads that again. Some changes come with no item:

- A step writes a file in the middle of its work.
- A schedule skips a start, so its next start moves on.
- The Gate of a run changes while only the run has an item.
- The person changes the active Space, and the Space is not in the query
  keys.

A run's stream also brings thousands of entries, and it can arrive while
no screen watches the run.

## Decision

1. **The files of a run are read again every 15 s while the run runs.** The
   files are its artifacts and the files in its run folder. A step writes a
   file in the middle of its work, and no stream item says so.
2. **A list of schedules is read again every 60 s.** The next start moves
   on when a schedule skips a start, and no item says so. A schedule that
   fires starts a run. The live cache then reads the schedules again with
   the runs, so that case needs no poll.
3. **A change of a run reads the open Gates when the run holds an open
   Gate on this screen.** The Gate can change without a Gate item. An
   answer is on its way to the Device that walks the run (`answerPending`).
   That Device refused an answer. The other branch of the run ended
   (`branchesWork`).
4. **A change of the active Space resets every query of the Host, except
   the open Gates.** The Space is not in the query keys. A query kept from
   before would show the old Space for a moment. The open Gates span every
   Space the person is in, so they stay. The queries of the app itself (its
   session) stay too.
5. **The kept run query has no structural sharing.** It holds thousands of
   entries. To compare them on each batch costs more than it saves.
6. **The kept run query is built in the cache with its own `gcTime`.**
   `keepRunBatch` builds the query before it writes the batch. So the kept
   data lives for `KEPT_RUN_MS` (5 minutes), also when no screen watches the
   query.

## Consequences

- A poll stays as long as no stream item tells of the change. When the
  Host sends an item for a file that a step wrote, or for a skipped start,
  that poll can go.
- A new query of the Host is reset on a Space change without more code. A
  query that spans every Space must be left out by name, as the open Gates
  are.
- When the Space becomes part of the query keys, the reset can go.
- Without the build in `keepRunBatch`, the cache makes the query with its
  default lifetime, and the kept run does not live for the set time.
- A screen that reads the kept run gets a new object on each batch. It must
  not depend on equal references between batches.

## Where

- `packages/client/src/live/cache.ts`
- `packages/client/src/live/kept-run.ts`
- `packages/client/src/runs/queries.ts`
- `packages/client/src/schedules/queries.ts`
- `packages/client/src/spaces/space-changed.ts`
