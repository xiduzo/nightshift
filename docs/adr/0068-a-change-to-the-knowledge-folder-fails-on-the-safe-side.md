# 68. A change to the knowledge folder fails on the safe side

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Several operations change the knowledge folder in more than one step: a note moves between
files, a source goes with its files, a sync fills a folder. Each can fail between two steps.
A path inside the folder can also pass through a symbolic link that leads out of it.

## Decision

1. **A note moves by add first, remove after.** The move adds the note, with the lines under
   it, to the new file. Then it takes the note out of the old file. A failure between the two
   leaves the note twice, never lost. A file with no note left goes.
2. **A source is removed in a fixed order.** Every check comes first. Then the files of its
   folders go, then its schedules (cron and webhook), then its flow. A step that fails leaves
   the source in place, so the person can try again.
3. **Each source has its own knowledge folder.** A folder that another flow fills is refused
   for a new source, because each sync replaces its folder.
4. **Every folder of a path is a real folder inside the knowledge folder** before a write or
   a removal. A link among them could lead a write or a removal out of the knowledge folder.
   The working-copy port has this check, and the file-system adapter does it.

## Consequences

- A move that fails can leave a note in two files. A reader of notes must accept that.
- A change of the order in point 2 can leave a flow gone while its files stay, with no way to
  try again.
- Two sources that share a folder would remove the files of each other at each sync.
- A new adapter of the working copy must keep the check of point 4.

## Where

- `packages/engine/src/knowledge/kept/domain/kept.ts`
- `packages/engine/src/knowledge/sources/application/remove-knowledge-source.ts`
- `packages/engine/src/knowledge/sources/domain/source-flows.ts`
- `packages/engine/src/knowledge/sync/application/ports.ts`
- `packages/engine/src/knowledge/sync/adapters/out/fs-working-copy.ts`
