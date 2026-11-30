# 81. The index of a knowledge folder stays small

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Night Shift writes an `INDEX.md` in each knowledge folder. An agent reads the index first, so
its size costs every step. The index can show the headings of a markdown file. Reading files
for headings costs time at each write of the index, and a step waits for it at its start.

On macOS, `index.md` and `INDEX.md` are one file.

## Decision

1. **Only the largest markdown files show their headings.** The index shows headings for the
   100 largest markdown files (`MAX_OUTLINED_FILES`). Structure helps most there.
2. **The index reads at most 256 KB of a file** for its headings (`OUTLINE_BYTES`). So each
   write reads at most 100 files, at 256 KB each.
3. **The headings stay short.** With the limits of the code, the headings add about 30 000
   characters to the index at most.
4. **No PDF or Word file is read for headings.** A step's start does not wait for a document
   read.
5. **The name of the index is refused in any letter case.** A knowledge path that equals the
   index name without regard to case is not a knowledge path. On macOS it is the index.

## Consequences

- A change of `MAX_OUTLINED_FILES`, `OUTLINE_BYTES` or the limits for each file changes the
  size of what every agent reads first. Calculate the new maximum before the change.
- Headings for PDF or Word files need a read that a step's start must not wait for.
- A file named `index.md` from another Device never enters the folder.

## Where

- `packages/engine/src/knowledge/files/domain/index-text.ts`
- `packages/engine/src/knowledge/files/domain/paths.ts`
