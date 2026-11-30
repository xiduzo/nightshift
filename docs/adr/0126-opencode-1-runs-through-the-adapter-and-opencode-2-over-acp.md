# 126. OpenCode 1.x runs through the adapter, and OpenCode 2.x over ACP

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

`@tanstack/ai-opencode` 1.0 speaks the OpenCode 1.x server API, through `@opencode-ai/sdk`
1.x. OpenCode 2.x replaced that API:

- `opencode serve` prints `server listening on …`, not `opencode server listening on …`.
- It serves its API under `/api/…` behind a generated password.
- It answers the 1.x routes (`/session`, `/event`) with its web app.
- A 1.x server refuses a data directory that a 2.x server already migrated.

The adapter has limits of its own:

- It starts `opencode serve` with a fixed command: `opencode` on the PATH, port 4096, all
  interfaces. It puts its own tool bridge in `OPENCODE_CONFIG_CONTENT`.
- It answers only the legacy `permission.updated` events of OpenCode.
- It opens a tool call on the first, empty update of OpenCode.
- It holds `RUN_FINISHED` until its event subscription sees one more server event. That is
  a heartbeat, about every 10 s.

OpenCode 2.x asks no permission by default. It runs MCP tools inside its own `execute`
tool ("Code Mode").

## Decision

1. **Each session first asks the executable for its version.** 2.x runs over ACP with
   `opencode acp`, on the shared ACP harness. 1.x, or a version that Night Shift cannot
   tell, runs through the adapter.
2. **The harness rewrites the serve command of the adapter.** It wraps the sandbox so that
   the fixed command runs the configured executable.
3. **The config of the session goes in `OPENCODE_CONFIG_CONTENT`.** The harness merges in
   the permission rules of the mode, the MCP servers of the node, no auto-update and no
   sharing. It is the highest config tier, so it wins over the config of the user and the
   project. It lives only in the environment of the server: no config file is written.
4. **No permission ever asks.** A rule that resolves to `ask` could leave an unattended
   session waiting. Every mode sets each permission to `allow` or `deny`.
5. **On 1.x the report always uses the tool.** `report_step` is allowed in every mode,
   plan mode too.
6. **On 2.x the rules of the mode go in the 2.x shape, and `execute` is allowed.** Without
   the `execute` permission, every MCP tool is out of reach. 2.x takes the model over ACP,
   as a session config option.
7. **A settled turn does not wait for the source.** The raw `done` settles the session at
   once. The source shuts down in the background.
8. **The server is not killed at once on an abort.** An abort reaches the server as a
   session abort, the turn ends, and the teardown of the adapter stops the server. A server
   killed at once can leave the event subscription of the adapter retrying. A server that
   is still alive after `killAfterAbortMs` (10 s) is killed.
9. **The raw events tell the echoed prompt apart.** OpenCode echoes the prompt as a text
   part.

## Consequences

- A person can install either OpenCode. Night Shift picks the path by version.
- The config of the person cannot make a session ask, and cannot turn sharing on.
- When `@tanstack/ai-opencode` speaks the 2.x API, the ACP path can go. When the 1.x path
  goes, points 2, 5, 7, 8 and 9 go with it.
- An update of the adapter can change these limits. Check each point then.

## Where

- `packages/agents/src/harness-drivers/opencode/harness.ts`
- `packages/agents/src/harness-drivers/opencode/acp.ts`
- `packages/agents/src/harness-drivers/opencode/serve.ts`
- `packages/agents/src/session/session-stream.ts`
