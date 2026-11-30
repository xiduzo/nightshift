# 128. The Codex sandbox decides what a command may do

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Codex never asks before it runs a shell command. Its sandbox decides what the command may
do. Every sandbox mode reads any folder.

Codex hands its environment on to the shell commands it runs, after its
`shell_environment_policy`. The default excludes take out names with KEY, SECRET or TOKEN.
They do not take out `OTEL_EXPORTER_OTLP_HEADERS`. A session reads those headers for its
own telemetry.

## Decision

1. **The CLI tools of a session change nothing on Codex.** `input.clis` adds no rule. The
   run checks that the tools are installed.
2. **The extra folders of a session change nothing on Codex.** `input.addDirs` is not
   passed. The agent can read them already, and `--add-dir` would let it write there too.
3. **A session with OTLP headers excludes `OTEL_*` from its commands.** `otelKept` sets
   `shell_environment_policy.exclude` to `["OTEL_*"]`. That replaces an `exclude` list of
   the config of the person, for this session.

## Consequences

- On Codex, the permission mode is the sandbox policy and nothing more.
- A person with an `exclude` list of their own loses it in a session that sends telemetry
  with headers.
- Point 3 can go when the default excludes of Codex cover the OTLP header variables.

## Where

- `packages/agents/src/harness-drivers/codex/harness.ts`
