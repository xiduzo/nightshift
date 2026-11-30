# 158. A Section opens and closes by zoom, and its box follows its members

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A Section shows on the canvas as one box. A person zooms in on the box to open it, and zooms
out to close it. Two thresholds that are near each other make a box open and close in turns.
A trackpad keeps sending wheel events after the gesture: it glides on. React Flow zooms on
the same wheel events.

## Decision

1. **The place of a Section is not stored.** The box sits at the top-left corner of its
   members. The box follows its members, and moving the box moves the members. Positions in
   the flow file stay per node.
2. **A box opens at 90 %, closes at 40 % and shows at 55 %.** A box that fills 90 % of the
   canvas in either direction opens on the next zoom in (`OPEN_SHARE`). An open Section
   closes below 40 % of the zoom that fits it (`CLOSE_SHARE`). After it closes, the box
   shows at 55 % (`CLOSED_SHARE`). The shares are far enough apart that a box that just
   closed does not open again on the next step in, and the other way round.
3. **After a zoom closes a Section, the wheel does nothing until it is still for 200 ms**
   (`QUIET_MS`). The rest of the gesture does not zoom the whole flow out past the box.
4. **The wheel listener is in the capture phase, and not passive.** It runs before React
   Flow zooms on the same event, so it can hold the wheel. When it does not hold the wheel,
   React Flow zooms as usual.

## Consequences

- A Section adds no position to the flow file. A Section with members that are far apart
  has its box where its members are.
- A change of one share must keep the distance to the other two, or a box flickers.
- A listener in the bubble phase, or a passive one, cannot stop the zoom of React Flow.

## Where

- `apps/web/src/features/flows/canvas/sections/section-geometry.ts`
- `apps/web/src/features/flows/canvas/sections/section-focus.ts`
- `apps/web/src/features/flows/canvas/sections/section-zoom.tsx`
