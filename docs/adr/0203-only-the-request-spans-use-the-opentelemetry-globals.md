# 203. Only the request spans use the OpenTelemetry globals

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The export to monitoring sends the runs of this computer as spans. Bun has
no working auto-instrumentation, so each run span is written by hand, with
ids that come from the run and step ids (`docs/steering/TECH.md`).

The API requests get spans from oRPC's own instrumentation (`@orpc/otel`).
oRPC reads the global tracer provider and the global context. Other
libraries use the OpenTelemetry API too: Better Auth traces each session
lookup. On Bun, `AsyncHooksContextManager` loses the spans of a request
across awaits.

## Decision

1. **A run span names its parent itself.** So the run spans need no
   context manager and nothing global.
2. **While the export is on, its tracer provider is the global one.** Only
   the request spans of oRPC use the globals. One export at a time owns
   them: the last one to start.
3. **An `AsyncLocalStorageContextManager` nests the spans of one request.**
   It keeps them across awaits on Bun, where `AsyncHooksContextManager`
   does not.
4. **The global provider gives a tracer to oRPC only.** Every other library
   gets a tracer that records nothing. The export sends what its docs list,
   no more.
5. **Propagation stays off.** No propagator is registered. A `traceparent`
   of a caller starts no trace here, and a request to a Host carries none.
6. **A test of the export starts its run at a real date.** The test uses
   1 700 000 000 000 as epoch ms. The OpenTelemetry SDK reads a small number
   as time since the process started.

## Consequences

- A new library that uses the OpenTelemetry API sends nothing through the
  export. To send its spans is a decision: add its scope beside
  `@orpc/otel`, and add its spans to the docs of the export.
- A run span that names no parent does not hang under the run. No context
  finds the parent for it.
- A trace does not cross from a Device to its Host.
- A test that gives the SDK a small time gets spans at a wrong date.
- Point 3 can change when `AsyncHooksContextManager` works on Bun.

## Where

- `packages/telemetry/src/otlp/providers.ts`
- `packages/telemetry/src/requests/requests.ts`
- `packages/telemetry/src/wire.test.ts`
