# 177. The app stops its streams in the background

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

iOS ends the streams of an app that is in the background.

## Decision

The app knows whether it is in front (`useInFront`). It stops its streams
itself when it goes to the background. It follows on when it comes back to the
front.

## Consequences

- Code that opens a stream, such as the live log of a run, reads `useInFront`
  and stops when it is false.
- iOS ends a stream that ignores it, at a moment the app does not choose.
- The app gets no live data from a stream in the background.

## Where

- `apps/mobile/src/shared/in-front/use-in-front.ts`
