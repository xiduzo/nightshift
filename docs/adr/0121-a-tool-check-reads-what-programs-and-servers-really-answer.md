# 121. A tool check reads what programs and servers really answer

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Night Shift reads the help of a CLI tool for an agent session, and it tests an MCP server
for the person. Programs and servers that Night Shift does not control answer in their own
ways:

- Many programs print their help to stderr. Some exit non-zero after it.
- Servers from before the 2025 MCP protocol answer `callTool` with `toolResult`, not with
  `content`.
- The error text of a failed MCP test can hold a secret value.

## Decision

1. **Help counts when it has a usage line.** `cliHelpAt` tries `--help`, then `-h`. It
   reads stdout, or stderr when stdout is empty. The text counts when the exit code is 0,
   or when the text has a usage line. When neither flag answers with help, the result is
   null.
2. **A tool result is read in both shapes.** `toolResultText` reads `content`. Without it,
   it reads `toolResult`.
3. **A secret value is taken out of the error text, from 4 characters on.** A value under
   4 characters is not redacted: it would mangle the text.

## Consequences

- A program that prints an error with the word "usage" after a non-zero exit counts as
  help.
- A secret of 1 to 3 characters can show in the error text of an MCP test.
- Point 2 is not an old shape of Night Shift (ADR 43). It can go when the MCP SDK no
  longer returns `toolResult`.

## Where

- `packages/agents/src/tools/cli-tools.ts`
- `packages/agents/src/tools/mcp.ts`
- `packages/agents/src/tools/mcp-test.ts`
- `packages/agents/src/tools/mcp-test.test.ts`
