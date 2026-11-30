# 168. The tests of the web app share one DOM and measure work, not time

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The tests of the web app run under Bun, in a DOM (happy-dom). Bun runs the test files in one
process, in no fixed order. A module that reads `window` at import sees the window of that
moment.

The canvas has a performance test. It checks that the cost of a step grows with the size of
the flow as a line. A measurement on a busy machine, such as CI, changes with the other work
of the machine.

## Decision

1. **The DOM is registered before any test file.** `bunfig.toml` preloads
   `test/happy-dom.ts`. Every module sees the same `window`, whichever test loads it first.
2. **A render test imports `@testing-library/react` from `src`.** happy-dom is then
   registered first, so `document` exists before the first query.
3. **The performance test measures the CPU time of its thread** (`process.threadCpuUsage`,
   user and system). The time that the machine gives to other work does not count.
4. **It takes the lowest of five rounds.** A disturbance only adds to a measurement, so the
   lowest one is the nearest to the cost.

## Consequences

- A test that registers its own DOM gives some modules another `window`. Do not add one.
- A measurement in wall time fails on a busy machine without a fault in the code.
- A mean or a median of the rounds lets one disturbed round move the result.

## Where

- `apps/web/test/happy-dom.ts`
- `apps/web/bunfig.toml`
- `apps/web/src/features/runs/transcript/tool-calls/tool-call-row.test.tsx`
- `apps/web/src/features/flows/canvas/canvas.perf.test.ts`
