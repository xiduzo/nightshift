# 72. A step report is a tool call, or a text line where no tool call can be seen

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

An agent tells the harness whether its step passed. The best channel is a tool call:
`report_step`, bridged into the session over MCP. Not every harness and mode can use it:

- Plan mode on Claude Code denies every MCP tool, also an allowed one. The bridge cannot
  mark a tool as read-only.
- The `streaming-json` output of Grok Build has no tool-call events. Grok tells about its
  tool use in its thoughts, so a `report_step` call is invisible.
- OpenCode 2.x runs MCP tools inside its own `execute` tool. The stream never names
  `report_step`.
- pi-acp drops the MCP servers that it gets over ACP.
- Most harnesses do not hold a tool call to its schema.
- A failed `report_step` result can mean two things: the report was refused, or the report
  was lost on the way. No harness marks a denial apart from other failures.

## Decision

1. **Two channels.** The tool channel is `report_step`. Claude Code sees it as
   `mcp__tanstack__report_step`, and the harness adds that name to `--allowedTools`. The
   text channel is a `NIGHTSHIFT-REPORT: {...}` line at the end of the final message.
2. **Plan mode uses the text line.** Every other permission mode uses the tool.
3. **Grok Build uses the text line, over `streaming-json`.** The ACP mode of Grok has tool
   events, but it always approves every action. It cannot keep a permission mode, so Night
   Shift does not use it.
4. **pi uses the text line.** The ACP agent of pi has `mcp: false`. A node with
   connections cannot run on pi.
5. **A nested `report_step` counts.** For OpenCode 2.x, the profile reads the calls that
   `execute` made from its result (`nestedToolCalls`). A completed nested report is the step
   report. `name` is the name of the bridged tool itself, `report_step`.
6. **The tool checks `data` itself.** It uses the check of the engine, `outputDataProblem`.
   Data that does not match gets an error result that says what is wrong. The agent calls
   again in the same session. The engine still judges the data of the last report.
7. **A valid tool report counts when its delivery fails, unless it was refused.**
   `isRefusedReport` reads the words of the result. Refused means one of three things:
   - The check of Night Shift itself refused the report.
   - The harness rejected the input before the call: the `InputValidationError` of Claude
     Code, or MCP error -32602.
   - A deny rule, a hook or a person denied the permission.

   A failure that says none of this is a lost delivery. Examples are a bridge that cannot be
   reached, a bridge that rejects the credentials of the session, and a timeout. The
   translator emits the tool events with `isError`, and the `report` event follows them.

## Consequences

- Both channels are read in every mode. The last report counts.
- `REFUSED_REPORT` is a list of words. A harness that words a denial in a new way needs a
  new entry, or a refused report counts.
- A harness without visible tool calls must use the text line.
- A person who wants connections on a node must choose another harness than pi.
- Point 2 can go when the bridge can mark a tool as read-only. Point 4 can go when pi-acp
  passes MCP servers on.
- The Grok Build harness is unverified: the `grok` CLI was not installed when it was
  written.

## Where

- `packages/agents/src/session/step-report.ts`
- `packages/agents/src/session/step-report-parse.ts`
- `packages/agents/src/session/harness-profile.ts`
- `packages/agents/src/session/translate.ts`
- `packages/agents/src/harness-drivers/grok-build/harness.ts`
- `packages/agents/src/harness-drivers/acp/harness.ts`
