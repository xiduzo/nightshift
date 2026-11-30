# 200. A Space move is a capability of its own

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

`scripts/capabilities.ts` names every vertical: a capability, a mechanism
or the wiring. The engine moves projects to another Space as one operation
(`Engine.moveProjects`). The code of the move imports `projects`, `flows`
and `runs`. No cycle may exist between verticals.

## Decision

`space-move` is a capability in the engine, with its own folder and its
own name in the map.

1. **It is a capability, not a mechanism.** It holds the order of a move
   and what a move refuses. A mechanism imports no capability, and this
   code imports three.
2. **It is not a part of `projects`, `flows` or `runs`.** It imports all
   three. Inside `projects`, it would close a cycle with `runs`.

## Consequences

- A rule about what a move refuses, or about the order of a move, goes in
  `space-move`.
- `projects`, `flows` and `runs` do not import `space-move`. An import
  would close the cycle that this decision avoids.
- Another package gives its rows to a move through a port of the engine
  (`MoveRows`), as the delivery log of the notifications does.

## Where

- `scripts/capabilities/packages-engine.ts`
- `packages/engine/src/space-move/`
