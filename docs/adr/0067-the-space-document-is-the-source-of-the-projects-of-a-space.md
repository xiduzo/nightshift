# 67. The Space document is the source of the Projects of a Space

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A Space has one Yjs document, named `space:<id>`, that holds its definitions: projects, clones,
devices, offers, members and policy. Members change it only through the engine. The relay
serves it to them read-only. The engine asks its questions in SQL. A Host can keep a Space. A
document lives long, and `bun --hot` builds a store again in the same process.

## Decision

1. **The document is the source of the Projects of the Space, and the `project` rows are its
   projection.** After every change, ours or synced, the rows follow the document
   (`projectSpace`). So the queries of the engine stay in SQL.
2. **A projection never deletes a row and never takes a row of another Space.** A Project
   changes Space only by a move, which updates the rows itself.
3. **The document says that a Device has a Clone, never where.** The path stays in the data of
   the Device: its `clone` row and its Device document. The `clone` rows stay those of this
   Device.
4. **An entry without a field is not read, and stays in the document.**
5. **A Space that a Host keeps is the document of the Host.** This Replica receives it over
   its Link and projects it, but never writes it. It has no import and no mirror of members:
   its Members are those of the Host.
6. **`mapView` registers nothing on the document.** It reads a value from a map of the
   document, and reads it again only after the map changes. A view that is made again leaves
   nothing behind.

## Consequences

- A write to a `project` row that does not go through the document or a move is lost, or
  comes back.
- A removed Project keeps its row. The document marks it with `removedAt`.
- No Device learns the paths of another Device from the Space document.
- A view that registers an observer on the document leaks one listener at each hot reload.

## Where

- `packages/engine/src/documents/space/space-document.ts`
- `packages/engine/src/documents/device-document.ts`
