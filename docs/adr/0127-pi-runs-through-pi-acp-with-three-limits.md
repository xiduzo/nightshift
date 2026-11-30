# 127. pi runs through pi-acp, with three limits

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

pi has no ACP mode of its own. pi-acp runs pi and speaks ACP for it. Three facts of pi and
pi-acp do not fit the shared ACP harness:

- pi-acp drops the MCP servers that it gets over ACP.
- pi asks no permission before it edits a file or runs a command. pi-acp starts the pi that
  `PI_ACP_PI_COMMAND` names, and it takes no arguments from Night Shift.
- pi-acp asks pi for its thinking levels. On a pi that is too old, pi-acp waits forever.

## Decision

1. **pi reports a step with a text line.** The ACP agent of pi has `mcp: false`. The agent
   cannot call the bridged `report_step` tool, so it reports in text. A node with
   connections cannot run on pi.
2. **A read-only pi session starts pi through a script.** A read-only session cannot refuse
   a permission request that pi never makes. `piReadOnly` writes a script in a private temp
   folder. The script starts `pi` with `--tools read,grep,find,ls` and passes every argument
   on. `PI_ACP_PI_COMMAND` gets the path of the script. The cleanup removes the folder.
3. **Night Shift checks the version of pi first.** `PI_MIN_VERSION` is `0.81.0`. `piCheck`
   reads `pi --version` and names an older pi as a problem. The message asks the person to
   update pi.

## Consequences

- A person who wants connections on a node must choose another harness.
- When pi gets a new tool that only reads, add it to `PI_READ_TOOLS`. A tool that writes
  must never be on the list.
- Without the version check, a session on an old pi hangs with no message.
- Point 1 can go when pi-acp passes MCP servers on. Point 2 can go when pi asks permission
  or pi-acp takes arguments.

## Where

- `packages/agents/src/harness-drivers/acp/harness.ts`
- `packages/agents/src/harness-drivers/acp/pi.ts`
