# 201. An agent session gets the headers of the export only in its environment

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

While the export to monitoring is on, a Claude Code or Codex session of a
step sends its own telemetry to the same endpoint. The endpoint can need
headers: an API key, a tenant. A session runs commands, and a command must
not read those headers.

- The exporter of Claude Code reads `OTEL_EXPORTER_OTLP_HEADERS`. From
  2.1.128 on, the commands that Claude Code runs (Bash, hooks, MCP servers)
  do not inherit its `OTEL_*` variables. This was checked on 2.1.316: Bash
  sees none of them.
- Codex sets its telemetry in its config, with one exporter per signal
  and the whole path. Its OTLP exporters read `OTEL_EXPORTER_OTLP_HEADERS`
  from the environment.
- Codex reports tokens, not dollars.

`docs/deploy/monitoring.md` tells an operator what each session sends.

## Decision

1. **The headers of a Claude Code session go in
   `OTEL_EXPORTER_OTLP_HEADERS`.** The harness leaves the headers out for a
   Claude Code older than 2.1.128, which would pass them on to its commands.
2. **A Command step never gets this environment.**
3. **Content stays out.** `OTEL_LOG_USER_PROMPTS`,
   `OTEL_LOG_ASSISTANT_RESPONSES`, `OTEL_LOG_TOOL_DETAILS` and
   `OTEL_LOG_TOOL_CONTENT` are set to `0`, whatever the environment of this
   computer says. For Codex, `otel.log_user_prompt` is `false`.
4. **The endpoints of a Codex session go in as `--config` overrides.** One
   override for each signal: `otel.exporter` (`/v1/logs`),
   `otel.trace_exporter` (`/v1/traces`) and `otel.metrics_exporter`
   (`/v1/metrics`).
5. **The headers of a Codex session stay off the command line.** They go in
   `OTEL_EXPORTER_OTLP_HEADERS`, and the harness keeps `OTEL_*` from the
   commands that Codex runs.
6. **The engine prices the tokens of Codex.** `nightshift.run.cost_usd`
   counts a Codex step as `estimated`.
7. **A session gets the span of its step as its parent.** `TRACEPARENT` and
   `OTEL_RESOURCE_ATTRIBUTES` carry the step, the run and the Device. That
   Codex reads them is not verified. Without them its spans land in a trace
   of their own, with `service.name` `codex_exec`.

## Consequences

- With a Claude Code older than 2.1.128, the session's own export goes
  without headers. The answer is an update of Claude Code.
- A new harness that runs commands gets the headers only when it keeps
  `OTEL_*` from those commands.
- A new content switch of Claude Code or Codex must be set off here.
- Point 7 needs a check on Codex before a dashboard relies on it.

## Where

- `packages/telemetry/src/sessions/env.ts`
