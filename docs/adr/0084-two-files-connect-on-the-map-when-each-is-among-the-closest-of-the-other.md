# 84. Two files connect on the Map when each is among the closest of the other

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The Map draws an edge between two files of the knowledge that are close in meaning (ADR 16).
Each measured embedding model has a line for this, `closeAt`. A line alone gives too many
edges: on this repository's docs, 382 pairs were over the line. Each pair is an exact scan on
the daemon's one thread, so the cost grows with the square of the number of files.

## Decision

1. **The closeness of two files is the middle of their section vectors.** The middle says what
   a file is about. The best pair of two sections says less, and it favours long files. On
   this repository's docs, 8 of the top 40 pairs by best section shared a subject by name.
   For the middle, 19 of the top 40 did.
2. **Two files connect only when each has the other among its 3 closest** (`CLOSEST_FILES`),
   and the closeness is at `closeAt` or more. On this repository's docs that kept 38 of the
   382 pairs over the line, and the Map stays readable.
3. **The Map compares 400 files at most** (`MAX_CLOSE_FILES`). The first files by path get
   edges. The others stand without them.

## Consequences

- A project with more than 400 knowledge files shows files without edges of meaning.
- A larger `MAX_CLOSE_FILES` holds the daemon's thread longer, with the square of the number.
  It can go up when the comparison leaves that thread or stops being an exact scan.
- A change of `CLOSEST_FILES` or of the measure needs a new measurement on real docs.

## Where

- `packages/engine/src/knowledge/map/domain/map.ts`
