# 194. The mcp command gives an agent MCP on stdout, and no secret

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

`nightshift mcp` serves the flow and run tools of Night Shift to an agent in a
terminal, over MCP on stdio. The agent reads stdout as MCP. Any other text there
breaks the protocol.

The tools list the profiles of this Device. A model profile can have an address
(ADR 5): a base URL, an optional API key and optional headers with `${NAME}`
secrets.

## Decision

1. **The mcp command prints its usage on stderr.** On stdout an agent reads MCP
   only.
2. **A profile shows only the server of its address.** The tool answers the base
   URL. The secrets of an address stay names, so no key and no header reaches
   the agent.

## Consequences

- Any new text that the mcp command prints must go to stderr.
- A new field of an address does not reach the agent until the tool names it.
- An agent can see which server a profile uses, and cannot call that server
  with the profile's key.

## Where

- `apps/server/src/features/cli/mcp.ts`
