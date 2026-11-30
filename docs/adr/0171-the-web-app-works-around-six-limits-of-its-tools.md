# 171. The web app works around six limits of its tools

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The web app is built on React, Tailwind, Recharts and the browser. Each has a behaviour that
breaks a small piece of the UI when the code does the plain thing. Each workaround is one or
two lines, and looks like a mistake without its reason.

## Decision

1. **Recharts: the 16 px donut sets its margin to 0.** Recharts keeps a 5 px margin by
   default. At 16 px that leaves a dot.
2. **Tailwind: the styles of the outcome colours are literal class strings.** Tailwind finds
   a class only when the source holds it whole.
3. **`content-visibility`: a result card of the transcript has an inset ring.** Transcript
   items skip painting offscreen, which clips an outer ring.
4. **React strict mode: the chat link acts from a timer, not from the effect itself.** The
   effect sets the timer after the first render. A strict-mode remount clears it, so the
   first message goes once.
5. **Browser drag: the node grid hides a moment after a drag starts** (`setTimeout`, 0 ms).
   Hiding the source of the drag at once ends the drag.
6. **Menu key: a right-click at `clientX` 0 and `clientY` 0 opens the menu at the node.** The
   browser turns the menu key into a right-click without a place.

## Consequences

- A class name that code builds from parts gets no style. Keep the strings whole.
- An outer ring on a transcript item is cut. A new card in the transcript uses `ring-inset`.
- To start the chat in the effect itself sends the first message twice in development.
- Each point can go when its tool changes: a Recharts without a default margin, a transcript
  without `content-visibility`, a browser that gives the menu key a place.

## Where

- `apps/web/src/features/dashboard/runs-donut-chart.tsx`
- `apps/web/src/features/flows/canvas/outcomes/outcome-badge.tsx`
- `apps/web/src/features/runs/transcript/items/parts.tsx`
- `apps/web/src/features/flows/chat/use-chat-panel.ts`
- `apps/web/src/features/flows/editor/add-node/node-grid.tsx`
- `apps/web/src/features/flows/test-run/node-menu.tsx`
