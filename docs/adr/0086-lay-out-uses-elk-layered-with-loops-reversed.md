# 86. Lay out uses ELK Layered, with loops reversed

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

"Lay out" arranges a flow and routes its edges, the way a person would draw it by hand. A
flow is a layered graph. It has crossings to keep down, ports in a fixed order, labels that
need room and loops to route around the nodes. That is not a few lines of our own code.
`docs/research/flow-canvas-layout.md` holds the research.

ELK has limits. Its own cycle breaking drops some loops when it wraps a flow into rows. With
`hierarchyHandling: SEPARATE_CHILDREN`, an edge that crosses the frame of a Section gets no
route. Its wrapping can leave the route of a loop short of its handles. elkjs is big.

## Decision

1. **The layout is ELK Layered** (`elkjs`), with orthogonal edge routing.
2. **elkjs loads on the first "Lay out", in a Web Worker, once.** It does not load with the
   editor. The page stays responsive while it lays out. A failed load is tried again the
   next time.
3. **A loop goes to ELK reversed.** The graph that ELK sees has no cycle, and ELK ranks the
   target of the loop first. The cycle breaking strategy is `MODEL_ORDER`: if a cycle is
   left, the nodes keep the order of our walk.
4. **An open Section is a compound node with `SEPARATE_CHILDREN`.** ELK lays out its members
   first, always left to right, then the top level in the direction of the candidate.
   `splitEdges` cuts an edge that crosses a frame in up to three pieces. The pieces are node
   to a port on the frame, port to port on the top level, and port to node inside the other
   Section. `readLayout` joins the pieces into one route under the id of the edge. A loop
   keeps its `back` hint on the top-level piece, or ELK may put a later Section first.
5. **The direction is the one whose nodes show biggest, and left to right wins a near tie.**
   `layoutBest` lays out each candidate: left to right, top to bottom, and wrapped into
   rows. Another direction must make the nodes 10 % bigger in the viewport (`GAIN = 1.1`),
   because a flow reads best left to right. Without a viewport, the direction is left to
   right.
6. **A route ends on the handles where React Flow draws them.** The layout snaps the nodes to
   the grid after it routes, so an end can be a few pixels off. The end moves onto its
   handle, and the bend next to it moves with it. Every segment stays horizontal or
   vertical. A route that still does not meet its handles is dropped: the edge draws as a
   plain step path.

## Consequences

- Each edge that reaches ELK must keep its `back` hint. Without the reversal, a wrapped flow
  loses loops.
- A change of `hierarchyHandling` changes which edges get a route, so `splitEdges` and the
  join in `readLayout` change with it.
- A route is a view of the flow, not flow data:
  ADR 87 says where it
  lives.
- When ELK routes a wrapped loop whole, or breaks cycles without loss, the reversal and the
  drop of a short route can go.

## Where

- `apps/web/src/features/flows/canvas/layout/flow-layout.ts`
- `apps/web/src/features/flows/canvas/layout/elk.ts`
- `apps/web/src/features/flows/canvas/layout/elk-graph.ts`
- `apps/web/src/features/flows/canvas/layout/layout-best.ts`
- `apps/web/src/features/flows/canvas/layout/read-layout.ts`
- `apps/web/src/features/flows/canvas/edges/edge-route.ts`
