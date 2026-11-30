# 87. The editor owns the draft, and the canvas is a view of it

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The flow page loads a flow and gives it to the editor. From then on the person changes a draft
that is not saved yet. A test run carries its pins and skips, and the flow does not (ADR 27):
the browser keeps them for each flow.

The flow canvas is React Flow (`@xyflow/react`). The flow file holds the nodes with their
positions, the edges, and the Sections with their members. The canvas draws more than that. It
draws the box of a Section, one line for several edges, and the routes of "Lay out". It also
draws the lines that show which node reads which. Each of these could become flow data, or
state of React Flow. The canvas reports a node "moved" to where it is: a new draft object of
the same flow.

An id that the canvas makes must never be equal to a node id, and it must read back into its
parts. A node id and an outcome cannot hold a colon.

## Decision

The draft:

1. **The flow query never goes stale and does not refetch on window focus.** A refetch would
   replace the draft with the saved flow, and the person loses work.
2. **Undo compares the draft by content, not by identity** (`JSON.stringify`). Undo of a change
   can act while the draft is the flow after that change, or holds the same flow. A new object
   of the same flow does not end Undo. A real change since does: Undo would throw it away.
3. **A mark of a node that the draft lost stays in the browser.** An undo of the removal brings
   the pin or skip back. The next change of a mark drops it. The editor shows only the marks of
   nodes that the draft has.

The canvas:

4. **The canvas derives its nodes and edges from the flow.** It keeps no state of React Flow.
   React Flow reports the sizes it measured as `dimensions` changes, and the canvas hands them
   back on every node (`useMeasured`). React Flow hides a node without sizes.
5. **The place of a Section is not stored.** The box sits at the top-left corner of its
   members. The box follows its members, and moving the box moves the members. Positions in
   the flow file stay per node. The bounds round outward to the grid, so a member that snapped
   by half a grid step stays inside.
6. **A Section is one React Flow node with the id `section:<id>`.** That is its frame, or its
   box when it is folded. "Lay out" gives the same id, so its boxes, handles and routes line up
   with the canvas. The prefix never meets a node id.
7. **The exit handle of a folded Section is `<node id>:<outcome>`.** Neither part holds a
   colon, so the id reads back.
8. **A node that two Sections hold stays with the first.** Flow validation reports the double
   hold and picks the same one.
9. **The canvas draws one edge for each pair of nodes.** Two outcomes of a node that lead to
   the same node are one line, with one label that lists both ("pass · changes"). The flow
   file keeps every edge.
10. **A data link is no edge of the flow.** It is a dotted line from a node to a node that
    reads it in a template or a rule (`useDataLinks`). A person cannot select, focus or delete
    it, because a delete would not change the flow. It lies under the outcome edges. It leaves
    the bottom of the node that is read and enters the top of the reader. React Flow draws an
    edge only between handles (error #008), so a node with no outcome, such as an End, starts
    no data link.
11. **A route of "Lay out" lives in memory and in the browser, never in the flow file.** The
    browser keeps the routes, so a reload and the run page of the same flow draw them too. A
    route holds only while both of its nodes stay where the layout put them. Each end must also
    be drawn as it was: a node, or the box of its folded Section. Else the edge draws as a
    plain step path until the next "Lay out". Storage can be full or blocked: the routes then
    hold until a reload.

## Consequences

- A change by another person does not reach an open editor through the flow query.
- A compare by identity ends Undo on each click that moves nothing.
- Marks of removed nodes stay in the browser's storage until the person changes a mark.
- A Section, a grouped edge, a data link and a route add nothing to the flow file.
- A new canvas that derives its nodes must use `useMeasured`, or its nodes do not show.
- The id formats hold only while node ids and outcomes refuse a colon. A change of that rule
  must change the formats.
- A change that moves a handle of a node makes the kept routes miss it.

## Where

- `apps/web/src/features/flows/flow-page.tsx`
- `apps/web/src/features/flows/assistant/draft-undo.ts`
- `apps/web/src/features/flows/test-run/use-test-marks.ts`
- `apps/web/src/features/flows/canvas/nodes/use-measured.ts`
- `apps/web/src/features/flows/canvas/sections/section-geometry.ts`
- `apps/web/src/features/flows/canvas/sections/section-ids.ts`
- `apps/web/src/features/flows/canvas/sections/folded-edges.ts`
- `apps/web/src/features/flows/canvas/layout/layout-graph.ts`
- `apps/web/src/features/flows/canvas/layout/flow-layout.ts`
- `apps/web/src/features/flows/canvas/edges/edge-groups.ts`
- `apps/web/src/features/flows/canvas/edges/route-cache.ts`
- `apps/web/src/features/flows/canvas/data-links/data-links.ts`
- `apps/web/src/features/flows/canvas/data-links/data-edge.tsx`
