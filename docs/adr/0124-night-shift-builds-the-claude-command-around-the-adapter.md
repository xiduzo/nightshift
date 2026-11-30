# 124. Night Shift builds the claude command around the limits of the adapter

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The Claude Code adapter of TanStack AI takes one executable string. It splits that string
on spaces into argv, without a shell, and puts it before its own flags. The adapter has
limits, and Claude Code differs by version:

- The adapter maps `chat({ reasoning })` only for the models it knows.
- The adapter passes its own tool bridge with `--mcp-config`.
- `claude -p` sends its thinking empty unless `--thinking-display summarized` asks for it.
  Versions before 2.1.94 exit on that flag.
- Claude Code exits 0 on `<unknown flag> --version`. A probe of the flag tells nothing.
- From 2.1.128 on, the commands that Claude Code runs (Bash, hooks, MCP servers) do not
  inherit its `OTEL_*` variables. The headers of the export then reach only the telemetry
  of Claude Code itself.
- The MCP config of a session may hold secrets.

## Decision

1. **Effort for an unknown model goes through the environment.** For a model that the
   adapter does not know, for example a newer id, `effortEnv` sets
   `CLAUDE_CODE_EFFORT_LEVEL`.
2. **The MCP servers of the session go in a second `--mcp-config`.** The flag is variadic,
   and Claude Code loads the servers of both configs.
3. **Thinking is asked for as summaries, by version.** `claudeCommand` adds
   `--thinking-display summarized` only for Claude Code 2.1.94 and later.
4. **Night Shift reads the version, and probes no flag.** It runs `<executable> --version`
   once for each executable and keeps the answer for the process. No version means no
   newer behavior.
5. **A Claude Code before 2.1.128 gets no OTLP header variables.** It would hand them on to
   every command it runs.
6. **The MCP config is a private temp file outside the worktree.** The file has mode 0600
   in its own temp folder. The cleanup removes the folder.
7. **A temp path with a space is refused.** The adapter would split the path in two
   arguments. The session ends with an error that names the path.

## Consequences

- A model id that the adapter learns later needs no change: the adapter then maps it.
- On a Claude Code before 2.1.94 the transcript shows no thinking.
- On a Claude Code before 2.1.128 the session sends no telemetry with headers.
- On a computer whose temp directory has a space, a node with connections cannot run on
  Claude Code.
- Points 2 and 7 can go when the adapter takes arguments as a list. Points 3 to 5 can go
  when Night Shift no longer supports those versions.

## Where

- `packages/agents/src/harness-drivers/claude-code/harness.ts`
- `packages/agents/src/harness-drivers/claude-code/version.ts`
