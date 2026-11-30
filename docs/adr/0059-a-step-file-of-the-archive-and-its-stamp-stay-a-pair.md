# 59. A step file of the archive and its stamp stay a pair

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The archive of a Space keeps the files of steps. A step file has a stamp beside it,
`<file>.stamp`, that says how far the file goes. A Host can get the same step twice at once: a
push, and the same push again after the link came back. A step can also open again and grow
after a copy was taken.

## Decision

1. **The changes of one file run one at a time, in the order they came.** The queue is for each
   process, not for each archive. A file has one queue, whoever writes it. So a file of a step
   and its stamp stay a pair.
2. **A write goes in a fixed order: the old stamp goes, then the content, then the new stamp.**
   A reader reads the stamp first. So it never takes a copy of an earlier end for a later one.
3. **The walk state reads the stamps before the files.** A file that is read after a reopen
   holds more than its stamp says, never less.

## Consequences

- A reader can find a file with no stamp, in the middle of a write. It then has no copy.
- A second process that writes the same archive folder is outside the queue. The archive has
  one writer process.
- A change of the write order or of the read order can give a reader a stamp that says more
  than the file holds.

## Where

- `packages/engine/src/archive/space-archive.ts`
- `packages/engine/src/graph/checkpoints/walk-state.ts`
