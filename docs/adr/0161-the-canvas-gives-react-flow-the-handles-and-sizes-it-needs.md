# 161. The canvas gives React Flow the handles and the sizes it needs

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The flow canvas is React Flow (`@xyflow/react`). The canvas derives its nodes and edges from
the flow, and does not keep React Flow's own state. React Flow then has rules that the canvas
must meet, or a node or an edge does not show.

## Decision

1. **A data link is drawn only between nodes that have the handles.** React Flow draws an
   edge only from a source handle to a target handle. A node with no outcome, such as an
   End, has none to leave from. React Flow would refuse the line (error #008).
2. **The node card asks React Flow to measure its handles when its outcomes change.** Options
   come and go. Without `updateNodeInternals`, an edge on a renamed handle does not find it.
   React Flow measures the handles on mount, so only a change after the mount counts.
3. **The canvas hands the measured sizes back on every node.** React Flow reports the sizes
   as `dimensions` changes. It treats a node without sizes as unmeasured and hides it.
4. **The text of a node is hidden in the overview, not removed.** The node keeps its size, so
   the layout and the edges stay where they are.
5. **A box drawn with Shift selects nodes only.** React Flow selects the edges in the box
   too. The editor ignores them while the box is drawn: the selection stays the nodes.

## Consequences

- A new canvas that derives its nodes must use `useMeasured`, or its nodes do not show.
- A new kind of handle that can change after the mount needs the same new measure.
- When the overview removes the text, each node shrinks and the routes of "Lay out" no
  longer fit.
- An upgrade of React Flow can change these rules. Check the five points with it.

## Where

- `apps/web/src/features/flows/canvas/data-links/data-links.ts`
- `apps/web/src/features/flows/canvas/nodes/flow-node.tsx`
- `apps/web/src/features/flows/canvas/nodes/use-measured.ts`
- `apps/web/src/features/flows/editor/editing-canvas/canvas-changes.ts`
