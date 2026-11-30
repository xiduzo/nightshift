# 74. The export to monitoring sends only what its docs list

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The export to monitoring sends the runs of this computer as spans. Bun has no working
auto-instrumentation, so Night Shift writes each run span by hand, with ids that come from the
run and step ids (`docs/steering/TECH.md`).

The API requests get spans from oRPC's own instrumentation (`@orpc/otel`). oRPC reads the
global tracer provider and the global context. Other libraries use the OpenTelemetry API too:
Better Auth traces each session lookup. On Bun, `AsyncHooksContextManager` loses the spans of a
request across awaits.

While the export is on, a Claude Code or Codex session of a step sends its own telemetry to the
same endpoint. The endpoint can need headers: an API key, a tenant. A session runs commands, and
a command must not read those headers.

- The exporter of Claude Code reads `OTEL_EXPORTER_OTLP_HEADERS`. From 2.1.128 on, the commands
  that Claude Code runs (Bash, hooks, MCP servers) do not inherit its `OTEL_*` variables. This
  was checked on 2.1.316: Bash sees none of them.
- Codex sets its telemetry in its config, with one exporter per signal and the whole path. Its
  OTLP exporters read `OTEL_EXPORTER_OTLP_HEADERS` from the environment.
- Codex reports tokens, not dollars.

`docs/deploy/monitoring.md` tells an operator what each session sends.

## Decision

The spans:

1. **A run span names its parent itself.** So the run spans need no context manager and nothing
   global.
2. **While the export is on, its tracer provider is the global one.** Only the request spans of
   oRPC use the globals. One export at a time owns them: the last one to start.
3. **An `AsyncLocalStorageContextManager` nests the spans of one request.** It keeps them across
   awaits on Bun, where `AsyncHooksContextManager` does not.
4. **The global provider gives a tracer to oRPC only.** Every other library gets a tracer that
   records nothing. The export sends what its docs list, no more.
5. **Propagation stays off.** No propagator is registered. A `traceparent` of a caller starts no
   trace here, and a request to a Host carries none.

The sessions:

6. **The headers of a Claude Code session go in `OTEL_EXPORTER_OTLP_HEADERS`.** The harness
   leaves the headers out for a Claude Code older than 2.1.128, which would pass them on to its
   commands.
7. **A Command step never gets this environment.**
8. **Content stays out.** `OTEL_LOG_USER_PROMPTS`, `OTEL_LOG_ASSISTANT_RESPONSES`,
   `OTEL_LOG_TOOL_DETAILS` and `OTEL_LOG_TOOL_CONTENT` are set to `0`, whatever the environment
   of this computer says. For Codex, `otel.log_user_prompt` is `false`.
9. **The endpoints of a Codex session go in as `--config` overrides.** One override for each
   signal: `otel.exporter` (`/v1/logs`), `otel.trace_exporter` (`/v1/traces`) and
   `otel.metrics_exporter` (`/v1/metrics`).
10. **The headers of a Codex session stay off the command line.** They go in
    `OTEL_EXPORTER_OTLP_HEADERS`, and the harness keeps `OTEL_*` from the commands that Codex
    runs.
11. **The engine prices the tokens of Codex.** `nightshift.run.cost_usd` counts a Codex step as
    `estimated`.
12. **A session gets the span of its step as its parent.** `TRACEPARENT` and
    `OTEL_RESOURCE_ATTRIBUTES` carry the step, the run and the Device. That Codex reads them is
    not verified. Without them its spans land in a trace of their own, with `service.name`
    `codex_exec`.

## Consequences

- A new library that uses the OpenTelemetry API sends nothing through the export. To send its
  spans is a decision: add its scope beside `@orpc/otel`, and add its spans to the docs of the
  export.
- A run span that names no parent does not hang under the run. No context finds the parent for
  it.
- A trace does not cross from a Device to its Host.
- With a Claude Code older than 2.1.128, the session's own export goes without headers. The
  answer is an update of Claude Code.
- A new harness that runs commands gets the headers only when it keeps `OTEL_*` from those
  commands.
- A new content switch of Claude Code or Codex must be set off here.
- Point 12 needs a check on Codex before a dashboard relies on it.
- Point 3 can change when `AsyncHooksContextManager` works on Bun.

## Where

- `packages/telemetry/src/otlp/providers.ts`
- `packages/telemetry/src/requests/requests.ts`
- `packages/telemetry/src/sessions/env.ts`
